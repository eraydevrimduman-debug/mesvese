const ITERATIONS = 100000;
const SESSION_DAYS = 7;
const COOKIE_NAME = "mesvese_session";
const POST_CATEGORIES = ["Mesele", "Vesvese", "Kurmaca", "İnceleme"];

function json(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function hex(bytes) {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

async function sha256(value) {
  const result = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return hex(new Uint8Array(result));
}

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: ITERATIONS,
      hash: "SHA-256"
    },
    key,
    256
  );

  return hex(new Uint8Array(bits));
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;

  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }

  return diff === 0;
}

function getCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";

  for (const part of cookie.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }

  return null;
}

function sessionCookie(token) {
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}

function clearCookie() {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function slugify(value) {
  return value
    .toLocaleLowerCase("tr-TR")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ş/g, "s")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

function validOrigin(request) {
  return [
    "https://mesvese.com",
    "https://www.mesvese.com"
  ].includes(request.headers.get("Origin"));
}

async function readJSON(request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new Error("JSON_REQUIRED");
  }
  return request.json();
}

async function getUser(request, env) {
  const token = getCookie(request, COOKIE_NAME);

  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;

  const tokenHash = await sha256(token);

  const session = await env.DB.prepare(`
    SELECT
      users.id,
      users.name,
      users.email,
      users.role,
      users.status
    FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
      AND sessions.expires_at > ?
      AND users.status = 'active'
  `).bind(
    tokenHash,
    new Date().toISOString()
  ).first();

  return session || null;
}

async function createSession(user, env) {
  const token = randomToken();
  const tokenHash = await sha256(token);

  const expires = new Date(
    Date.now() + SESSION_DAYS * 86400000
  ).toISOString();

  await env.DB.prepare(`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (?, ?, ?)
  `).bind(tokenHash, user.id, expires).run();

  return token;
}

function requireEditor(user) {
  return user && user.role === "editor";
}

async function api(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  // Misafir beğenileri için tarayıcı kimliği
  const visitorHeader = request.headers.get("X-Visitor-ID") || "";
  const visitorId =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(visitorHeader)
      ? visitorHeader
      : "";

     // PUBLIC HEALTH CHECK
  if (path === "/api/health" && method === "GET") {
    try {
      const result = await env.DB.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
      ).all();

      return json({
        status: "ok",
        service: "Mesvese",
        database: "connected",
        tables: result.results.map(row => row.name)
      });
    } catch (error) {
      console.error("Health check:", error);
      return json({ error: "Database unavailable" }, 500);
    }
  }

  // PUBLIC SITE STATISTICS
  if (path === "/api/stats" && method === "GET") {
    const published = await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM posts
      WHERE status = 'published'
    `).first();

    const authors = await env.DB.prepare(`
      SELECT COUNT(*) AS total
      FROM users
      WHERE role = 'author'
        AND status = 'active'
    `).first();

    const likes = await env.DB.prepare(`
      SELECT
        (SELECT COUNT(*) FROM post_likes) +
        (SELECT COUNT(*) FROM guest_post_likes)
        AS total
    `).first();

    const categories = await env.DB.prepare(`
      SELECT category, COUNT(*) AS total
      FROM posts
      WHERE status = 'published'
      GROUP BY category
      ORDER BY total DESC
    `).all();

    return json({
      published_posts: published.total,
      active_authors: authors.total,
      total_likes: likes.total,
      categories: categories.results
    });
  }

  // PUBLIC PUBLISHED POSTS (latest first)

  // PUBLIC PUBLISHED POSTS (latest first)
  if (path === "/api/posts" && method === "GET") {
    const category = url.searchParams.get("category");

    if (category && !POST_CATEGORIES.includes(category)) {
      return json({ error: "Invalid category" }, 400);
    }

    const currentUser = await getUser(request, env);
    const userId = currentUser?.id || "";

    const select = `
      SELECT
        posts.id,
        posts.title,
        posts.slug,
        posts.category,
        posts.excerpt,
        posts.body,
        posts.published_at,
        users.id AS author_id,
        users.name AS author_name,
        (
          (SELECT COUNT(*)
           FROM post_likes
           WHERE post_likes.post_id = posts.id) +
          (SELECT COUNT(*)
           FROM guest_post_likes
           WHERE guest_post_likes.post_id = posts.id)
        ) AS like_count,
        (
          EXISTS(
            SELECT 1
            FROM post_likes
            WHERE post_likes.post_id = posts.id
              AND post_likes.user_id = ?
          )
          OR EXISTS(
            SELECT 1
            FROM guest_post_likes
            WHERE guest_post_likes.post_id = posts.id
              AND guest_post_likes.visitor_id = ?
          )
        ) AS liked_by_me
      FROM posts
      JOIN users ON users.id = posts.author_id
      WHERE posts.status = 'published'
    `;

    const result = category
      ? await env.DB.prepare(`
          ${select}
          AND posts.category = ?
          ORDER BY posts.published_at DESC
        `).bind(userId, visitorId, category).all()
      : await env.DB.prepare(`
          ${select}
          ORDER BY posts.published_at DESC
        `).bind(userId, visitorId).all();

    return json(result.results);
  }

  // PUBLIC MOST-LIKED POSTS
  if (path === "/api/posts/popular" && method === "GET") {
    const currentUser = await getUser(request, env);
    const userId = currentUser?.id || "";

    const result = await env.DB.prepare(`
      SELECT
        posts.id,
        posts.title,
        posts.slug,
        posts.category,
        posts.excerpt,
        posts.body,
        posts.published_at,
        users.id AS author_id,
        users.name AS author_name,
        (
          (SELECT COUNT(*)
           FROM post_likes
           WHERE post_likes.post_id = posts.id) +
          (SELECT COUNT(*)
           FROM guest_post_likes
           WHERE guest_post_likes.post_id = posts.id)
        ) AS like_count,
        (
          EXISTS(
            SELECT 1
            FROM post_likes
            WHERE post_likes.post_id = posts.id
              AND post_likes.user_id = ?
          )
          OR EXISTS(
            SELECT 1
            FROM guest_post_likes
            WHERE guest_post_likes.post_id = posts.id
              AND guest_post_likes.visitor_id = ?
          )
        ) AS liked_by_me
      FROM posts
      JOIN users ON users.id = posts.author_id
      WHERE posts.status = 'published'
      ORDER BY like_count DESC, posts.published_at DESC
      LIMIT 10
    `).bind(userId, visitorId).all();

    return json(result.results);
  }

  // LIKE / UNLIKE A PUBLISHED POST
  const likeMatch = path.match(/^\/api\/posts\/([^/]+)\/like$/);

  if (likeMatch && method === "POST") {
    if (!validOrigin(request)) {
      return json({ error: "Invalid origin" }, 403);
    }

    const user = await getUser(request, env);

    if (!user && !visitorId) {
      return json({ error: "Visitor ID required" }, 400);
    }

    const postId = decodeURIComponent(likeMatch[1]);

    const post = await env.DB.prepare(`
      SELECT id
      FROM posts
      WHERE id = ?
        AND status = 'published'
    `).bind(postId).first();

    if (!post) {
      return json({ error: "Post not found" }, 404);
    }

    let liked;

    // Giriş yapmış kullanıcı
    if (user) {
      const existingLike = await env.DB.prepare(`
        SELECT id
        FROM post_likes
        WHERE post_id = ?
          AND user_id = ?
      `).bind(postId, user.id).first();

      if (existingLike) {
        await env.DB.prepare(`
          DELETE FROM post_likes
          WHERE post_id = ?
            AND user_id = ?
        `).bind(postId, user.id).run();

        liked = false;
      } else {
        await env.DB.prepare(`
          INSERT OR IGNORE INTO post_likes (id, post_id, user_id)
          VALUES (?, ?, ?)
        `).bind(
          crypto.randomUUID(),
          postId,
          user.id
        ).run();

        liked = true;
      }
    } else {
      // Giriş yapmamış ziyaretçi
      const existingLike = await env.DB.prepare(`
        SELECT id
        FROM guest_post_likes
        WHERE post_id = ?
          AND visitor_id = ?
      `).bind(postId, visitorId).first();

      if (existingLike) {
        await env.DB.prepare(`
          DELETE FROM guest_post_likes
          WHERE post_id = ?
            AND visitor_id = ?
        `).bind(postId, visitorId).run();

        liked = false;
      } else {
        await env.DB.prepare(`
          INSERT OR IGNORE INTO guest_post_likes
            (id, post_id, visitor_id)
          VALUES (?, ?, ?)
        `).bind(
          crypto.randomUUID(),
          postId,
          visitorId
        ).run();

        liked = true;
      }
    }

    const count = await env.DB.prepare(`
      SELECT
        (SELECT COUNT(*) FROM post_likes WHERE post_id = ?) +
        (SELECT COUNT(*) FROM guest_post_likes WHERE post_id = ?)
        AS like_count
    `).bind(postId, postId).first();

    return json({
      liked,
      like_count: count?.like_count || 0
    });
  }

  // PUBLIC SINGLE POST
  if (path.startsWith("/api/posts/") && method === "GET") {
    const slug = decodeURIComponent(
      path.slice("/api/posts/".length)
    );

    const currentUser = await getUser(request, env);

    const post = await env.DB.prepare(`
      SELECT
        posts.id,
        posts.title,
        posts.slug,
        posts.category,
        posts.excerpt,
        posts.body,
        posts.published_at,
        users.id AS author_id,
        users.name AS author_name,
        (
          (SELECT COUNT(*)
           FROM post_likes
           WHERE post_likes.post_id = posts.id) +
          (SELECT COUNT(*)
           FROM guest_post_likes
           WHERE guest_post_likes.post_id = posts.id)
        ) AS like_count,
        (
          EXISTS(
            SELECT 1
            FROM post_likes
            WHERE post_likes.post_id = posts.id
              AND post_likes.user_id = ?
          )
          OR EXISTS(
            SELECT 1
            FROM guest_post_likes
            WHERE guest_post_likes.post_id = posts.id
              AND guest_post_likes.visitor_id = ?
          )
        ) AS liked_by_me
      FROM posts
      JOIN users ON users.id = posts.author_id
      WHERE posts.slug = ?
        AND posts.status = 'published'
    `).bind(
      currentUser?.id || "",
      visitorId,
      slug
    ).first();

    if (!post) {
      return json({ error: "Post not found" }, 404);
    }

    return json(post);
  }

  // REGISTRATION
  if (path === "/api/auth/register" && method === "POST") {
    if (!validOrigin(request)) {
      return json({ error: "Invalid origin" }, 403);
    }

    try {
      const data = await readJSON(request);

      const name = String(data.name || "").trim();
      const email = String(data.email || "").trim().toLowerCase();
      const password = String(data.password || "");

      if (
        name.length < 2 ||
        name.length > 100 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        email.length > 254 ||
        password.length < 12 ||
        password.length > 128
      ) {
        return json({
          error: "Invalid name, email or password"
        }, 400);
      }

      const salt = crypto.getRandomValues(new Uint8Array(16));
      const passwordSalt = hex(salt);
      const passwordHash = await hashPassword(password, salt);
      const userId = crypto.randomUUID();

      await env.DB.prepare(`
        INSERT INTO users (
          id, name, email, password_hash,
          password_salt, role, status
        )
        VALUES (?, ?, ?, ?, ?, 'author', 'active')
      `).bind(
        userId,
        name,
        email,
        passwordHash,
        passwordSalt
      ).run();

      return json({
        status: "created",
        message: "Account created"
      }, 201);

    } catch (error) {
      if (error.message?.includes("UNIQUE constraint failed")) {
        return json({ error: "Email already registered" }, 409);
      }

      if (error.message === "JSON_REQUIRED") {
        return json({ error: "JSON required" }, 415);
      }

      console.error("Registration failed:", error);
      return json({ error: "Registration failed" }, 500);
    }
  }

  // LOGIN
  if (path === "/api/auth/login" && method === "POST") {
    if (!validOrigin(request)) {
      return json({ error: "Invalid origin" }, 403);
    }

    try {
      const data = await readJSON(request);

      const email = String(data.email || "").trim().toLowerCase();
      const password = String(data.password || "");

      if (!email || !password) {
        return json({ error: "Email and password required" }, 400);
      }

      const user = await env.DB.prepare(`
        SELECT id, name, email, password_hash,
               password_salt, role, status
        FROM users
        WHERE email = ?
      `).bind(email).first();

      if (!user || user.status !== "active") {
        return json({ error: "Invalid email or password" }, 401);
      }

      const salt = new Uint8Array(
        user.password_salt.match(/.{2}/g).map(v => parseInt(v, 16))
      );

      const passwordHash = await hashPassword(password, salt);

      if (!safeEqual(passwordHash, user.password_hash)) {
        return json({ error: "Invalid email or password" }, 401);
      }

      const token = await createSession(user, env);

      return json({
        status: "ok",
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role
        }
      }, 200, {
        "Set-Cookie": sessionCookie(token)
      });

    } catch (error) {
      if (error.message === "JSON_REQUIRED") {
        return json({ error: "JSON required" }, 415);
      }

      console.error("Login failed:", error);
      return json({ error: "Login failed" }, 500);
    }
  }

  // CURRENT USER
  if (path === "/api/auth/me" && method === "GET") {
    const user = await getUser(request, env);

    if (!user) {
      return json({ user: null }, 200);
    }

    return json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  }

  // LOGOUT
  if (path === "/api/auth/logout" && method === "POST") {
    if (!validOrigin(request)) {
      return json({ error: "Invalid origin" }, 403);
    }

    const token = getCookie(request, COOKIE_NAME);

    if (token && /^[a-f0-9]{64}$/.test(token)) {
      await env.DB.prepare(
        "DELETE FROM sessions WHERE token_hash = ?"
      ).bind(await sha256(token)).run();
    }

    return json({ status: "logged_out" }, 200, {
      "Set-Cookie": clearCookie()
    });
  }

  // PUBLIC AUTHOR PROFILE AND PUBLISHED POSTS
  const authorMatch = path.match(/^\/api\/authors\/([^/]+)$/);

  if (authorMatch && method === "GET") {
    const authorId = decodeURIComponent(authorMatch[1]);

    const author = await env.DB.prepare(`
      SELECT id, name, bio
      FROM users
      WHERE id = ?
        AND role = 'author'
        AND status = 'active'
    `).bind(authorId).first();

    if (!author) {
      return json({ error: "Author not found" }, 404);
    }

    const posts = await env.DB.prepare(`
      SELECT title, slug, category, excerpt, published_at
      FROM posts
      WHERE author_id = ?
        AND status = 'published'
      ORDER BY published_at DESC
    `).bind(authorId).all();

    return json({
      author,
      posts: posts.results
    });
  }

  // AUTHENTICATED ROUTES
  const user = await getUser(request, env);

  // GET USER PROFILE
  if (path === "/api/account" && method === "GET") {
    if (!user) {
      return json({ error: "Unauthorized" }, 401);
    }

    const profile = await env.DB.prepare(`
      SELECT id, name, email, role, bio
      FROM users
      WHERE id = ?
    `).bind(user.id).first();

    return json({ user: profile });
  }

  // UPDATE USER PROFILE
  if (path === "/api/account" && method === "PUT") {
    if (!user) {
      return json({ error: "Unauthorized" }, 401);
    }

    if (!validOrigin(request)) {
      return json({ error: "Invalid origin" }, 403);
    }

    try {
      const data = await readJSON(request);

      const name = String(data.name || "").trim();
      const bio = String(data.bio || "").trim();

      if (name.length < 2 || name.length > 100) {
        return json({
          error: "Görünen ad 2-100 karakter olmalı."
        }, 400);
      }

      if (bio.length > 500) {
        return json({
          error: "Biyografi en fazla 500 karakter olabilir."
        }, 400);
      }

      await env.DB.prepare(`
        UPDATE users
        SET name = ?,
            bio = ?,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ?
      `).bind(name, bio, user.id).run();

      return json({
        status: "updated",
        message: "Profil güncellendi.",
        user: { name, bio }
      });

    } catch (error) {
      if (error.message === "JSON_REQUIRED") {
        return json({ error: "JSON required" }, 415);
      }

      console.error("Profile update failed:", error);
      return json({
        error: "Profil güncellenemedi."
      }, 500);
    }
  }

  // USER'S OWN POSTS
  if (path === "/api/my/posts" && method === "GET") {
    if (!user) {
      return json({ error: "Unauthorized" }, 401);
    }

    const result = await env.DB.prepare(`
      SELECT id, title, slug, category, excerpt,
             status, editor_note, published_at,
             created_at, updated_at
      FROM posts
      WHERE author_id = ?
      ORDER BY updated_at DESC
    `).bind(user.id).all();

    return json(result.results);
  }

  // SUBMIT POST FOR REVIEW
  if (path === "/api/posts" && method === "POST") {
    if (!user) {
      return json({ error: "Unauthorized" }, 401);
    }

    if (!validOrigin(request)) {
      return json({ error: "Invalid origin" }, 403);
    }

    try {
      const data = await readJSON(request);

      const title = String(data.title || "").trim();
      const category = String(data.category || "Mesele");
      const excerpt = String(data.excerpt || "").trim();
      const body = String(data.body || "").trim();

      if (
        title.length < 3 ||
        title.length > 200 ||
        body.length < 50 ||
        body.length > 100000 ||
        excerpt.length > 500 ||
        !POST_CATEGORIES.includes(category)
      ) {
        return json({ error: "Invalid post data" }, 400);
      }

      const id = crypto.randomUUID();
      const baseSlug = slugify(title) || "yazi";
      const slug = `${baseSlug}-${id.slice(0, 8)}`;

      await env.DB.prepare(`
        INSERT INTO posts (
          id, author_id, title, slug,
          category, excerpt, body, status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
      `).bind(
        id,
        user.id,
        title,
        slug,
        category,
        excerpt,
        body
      ).run();

      return json({
        status: "pending",
        message: "Your post has been submitted for editorial review",
        id
      }, 201);
    } catch (error) {
      if (error.message === "JSON_REQUIRED") {
        return json({ error: "JSON required" }, 415);
      }
      console.error("Post submission failed:", error);
      return json({ error: "Post submission failed" }, 500);
    }
  }
  // EDITOR ROUTES
  if (path.startsWith("/api/editor/")) {
    if (!requireEditor(user)) {
      return json({ error: "Editor access required" }, 403);
    }
    // LIST POSTS FOR REVIEW
    if (path === "/api/editor/posts" && method === "GET") {
      const status = url.searchParams.get("status");
      const allowedStatuses = [
        "pending", "published", "draft", "rejected"
      ];
      if (status && !allowedStatuses.includes(status)) {
        return json({ error: "Invalid status" }, 400);
      }
      const result = status
        ? await env.DB.prepare(`
            SELECT posts.*, users.name AS author_name,
                   users.email AS author_email
            FROM posts
            JOIN users ON users.id = posts.author_id
            WHERE posts.status = ?
            ORDER BY posts.created_at ASC
          `).bind(status).all()
        : await env.DB.prepare(`
            SELECT posts.*, users.name AS author_name,
                   users.email AS author_email
            FROM posts
            JOIN users ON users.id = posts.author_id
            ORDER BY posts.created_at DESC
          `).all();
      return json(result.results);
    }
    // REVIEW / PUBLISH / REJECT / REQUEST REVISION
    const postMatch = path.match(/^\/api\/editor\/posts\/([^/]+)$/);
    if (postMatch && method === "PATCH") {
      if (!validOrigin(request)) {
        return json({ error: "Invalid origin" }, 403);
      }
      try {
        const id = decodeURIComponent(postMatch[1]);
        const data = await readJSON(request);
        const status = String(data.status || "");
        const editorNote = String(data.editor_note || "").trim();
        const category = data.category === undefined
          ? null
          : String(data.category);
        if (!["published", "rejected", "draft"].includes(status)) {
          return json({ error: "Invalid status" }, 400);
        }
        if (category !== null && !POST_CATEGORIES.includes(category)) {
          return json({ error: "Invalid category" }, 400);
        }
        const post = await env.DB.prepare(
          "SELECT id FROM posts WHERE id = ?"
        ).bind(id).first();
        if (!post) {
          return json({ error: "Post not found" }, 404);
        }
        await env.DB.prepare(`
          UPDATE posts
          SET status = ?,
              editor_note = ?,
              category = COALESCE(?, category),
              published_at = CASE
                WHEN ? = 'published' THEN COALESCE(published_at, ?)
                ELSE NULL
              END,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
          WHERE id = ?
        `).bind(
          status,
          editorNote,
          category,
          status,
          new Date().toISOString(),
          id
        ).run();
        return json({
          status: "updated",
          post_id: id
        });
      } catch (error) {
        if (error.message === "JSON_REQUIRED") {
          return json({ error: "JSON required" }, 415);
        }
        console.error("Post review failed:", error);
        return json({ error: "Post review failed" }, 500);
      }
    }
    // DELETE POST
    const deleteMatch = path.match(/^\/api\/editor\/posts\/([^/]+)$/);
    if (deleteMatch && method === "DELETE") {
      if (!validOrigin(request)) {
        return json({ error: "Invalid origin" }, 403);
      }
      await env.DB.prepare(
        "DELETE FROM posts WHERE id = ?"
      ).bind(decodeURIComponent(deleteMatch[1])).run();
      return json({ status: "deleted" });
    }

    // USER MANAGEMENT
    if (path === "/api/editor/users" && method === "GET") {
      const result = await env.DB.prepare(`
        SELECT id, name, email, role, status, created_at
        FROM users
        ORDER BY created_at DESC
      `).all();

      return json(result.results);
    }

    return json({ error: "Not found" }, 404);
  }

  return null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        const response = await api(request, env, url);
        if (response) return response;
        return json({ error: "Not found" }, 404);
      } catch (error) {
        console.error("API error:", error);
        return json({ error: "Internal server error" }, 500);
      }
    }
     
const pageRoutes = {
  "/hakkimizda": "/hakkimizda.html",
  "/iletisim": "/iletisim.html",
  "/yayin-ilkeleri": "/yayin-ilkeleri.html",

  "/istatistikler": "/istatistikler.html",
  "/kullanim-kosullari": "/kullanim-kosullari.html",
  "/gizlilik-politikasi": "/gizlilik-politikasi.html",
  "/sss": "/sss.html",
  "/seffaflik-raporu": "/seffaflik-raporu.html",

  "/yazi": "/yazi.html",
  "/giris": "/giris.html",
  "/kayit": "/kayit.html",
  "/hesabim": "/hesabim.html",
  "/yazi-gonder": "/yazi-gonder.html",
  "/editor": "/editor.html",
  "/editor/onaylar": "/editor-onaylar.html"
};

    const assetPath = pageRoutes[url.pathname];
    if (assetPath) {
      const assetURL = new URL(assetPath, url.origin);
      return env.ASSETS.fetch(new Request(assetURL, request));
    }
    return env.ASSETS.fetch(request);
  }
};
