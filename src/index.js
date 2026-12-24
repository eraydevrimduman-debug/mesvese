
const ITERATIONS = 100000;
const SESSION_DAYS = 7;

const COOKIE_NAME = "mesvese_session";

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
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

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

    if (key === name) {
      return value.join("=");
    }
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

  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return null;
  }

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
  `).bind(
    tokenHash,
    user.id,
    expires
  ).run();

  return token;
}

function requireEditor(user) {
  return user && user.role === "editor";
}

async function api(request, env, url) {
  const path = url.pathname;
  const method = request.method;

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

  // PUBLIC PUBLISHED POSTS
  if (path === "/api/posts" && method === "GET") {
    const result = await env.DB.prepare(`
      SELECT
        posts.id,
        posts.title,
        posts.slug,
        posts.category,
        posts.excerpt,
        posts.body,
        posts.published_at,
        users.name AS author_name
      FROM posts
      JOIN users ON users.id = posts.author_id
      WHERE posts.status = 'published'
      ORDER BY posts.published_at DESC
    `).all();

    return json(result.results);
  }

  // PUBLIC SINGLE POST
  if (path.startsWith("/api/posts/") && method === "GET") {
    const slug = decodeURIComponent(path.slice("/api/posts/".length));

    const post = await env.DB.prepare(`
      SELECT
        posts.id,
        posts.title,
        posts.slug,
        posts.category,
        posts.excerpt,
        posts.body,
        posts.published_at,
        users.name AS author_name
      FROM posts
      JOIN users ON users.id = posts.author_id
      WHERE posts.slug = ?
        AND posts.status = 'published'
    `).bind(slug).first();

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

  // AUTHENTICATED ROUTES
  const user = await getUser(request, env);

  // USER PROFILE
  if (path === "/api/account" && method === "GET") {
    if (!user) return json({ error: "Unauthorized" }, 401);

    const profile = await env.DB.prepare(`
      SELECT id, name, email, role, bio
      FROM users
      WHERE id = ?
    `).bind(user.id).first();

    return json({ user: profile });
  }

  // UPDATE USER PROFILE
  if (path === "/api/account" && method === "PUT") {
    if (!user) return json({ error: "Unauthorized" }, 401);

    if (!validOrigin(request)) {
      return json({ error: "Invalid origin" }, 403);
    }

    try {
      const data = await readJSON(request);

      const name = String(data.name || "").trim();
      const bio = String(data.bio || "").trim();

      if (name.length < 2 || name.length > 100) {
        return json({ error: "Görünen ad 2-100 karakter olmalı." }, 400);
      }

      if (bio.length > 500) {
        return json({ error: "Biyografi en fazla 500 karakter olabilir." }, 400);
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
      return json({ error: "Profil güncellenemedi." }, 500);
    }
  }



2. public/account.js dosyasını güncelle
Şimdi mevcut dosyanın tamamını aşağıdaki kodla değiştir:

document.addEventListener('DOMContentLoaded', async () => {
  const userName = document.getElementById('userName');
  const myPosts = document.getElementById('myPosts');
  const accountMessage = document.getElementById('accountMessage');
  const logoutButton = document.getElementById('logoutButton');

  const profileForm = document.getElementById('profileForm');
  const profileName = document.getElementById('profileName');
  const profileBio = document.getElementById('profileBio');
  const profileMessage = document.getElementById('profileMessage');

  try {
    const response = await fetch('/api/auth/me', {
      credentials: 'same-origin'
    });

    if (!response.ok) {
      window.location.href = '/giris';
      return;
    }

    const result = await response.json();

    if (!result.user) {
      window.location.href = '/giris';
      return;
    }

    userName.textContent = result.user.name || 'Okur-Yazar';

    // PROFİL BİLGİLERİNİ YÜKLE
    const profileResponse = await fetch('/api/account', {
      credentials: 'same-origin'
    });

    if (!profileResponse.ok) {
      throw new Error('Profil bilgileri yüklenemedi.');
    }

    const profileResult = await profileResponse.json();
    const profile = profileResult.user;

    if (profileName) profileName.value = profile.name || '';
    if (profileBio) profileBio.value = profile.bio || '';

    // YAZILARI YÜKLE
    const postsResponse = await fetch('/api/my/posts', {
      credentials: 'same-origin'
    });

    if (!postsResponse.ok) {
      throw new Error('Yazılar yüklenemedi.');
    }

    const postsResult = await postsResponse.json();

    const posts = Array.isArray(postsResult)
      ? postsResult
      : (postsResult.posts || []);

    myPosts.replaceChildren();

    if (posts.length === 0) {
      myPosts.textContent = 'Henüz gönderilmiş bir yazın yok.';
    } else {
      posts.forEach(post => {
        const article = document.createElement('article');
        article.className = 'post';

        const title = document.createElement('h3');
        title.textContent = post.title || 'Başlıksız';

        const status = document.createElement('p');

        const statusLabels = {
          draft: 'Düzeltme bekliyor',
          pending: 'Editör onayında',
          published: 'Yayımlandı',
          rejected: 'Reddedildi'
        };

        status.textContent =
          'Durum: ' + (statusLabels[post.status] || post.status);

        const excerpt = document.createElement('p');
        excerpt.textContent = post.excerpt || '';

        article.append(title, status, excerpt);

        if (post.editor_note) {
          const note = document.createElement('p');
          note.textContent = 'Editör notu: ' + post.editor_note;
          article.appendChild(note);
        }

        myPosts.appendChild(article);
      });
    }

  } catch (error) {
    accountMessage.textContent = error.message;
  }

  // PROFİLİ KAYDET
  if (profileForm) {
    profileForm.addEventListener('submit', async event => {
      event.preventDefault();

      profileMessage.textContent = 'Kaydediliyor...';

      try {
        const response = await fetch('/api/account', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            name: profileName.value,
            bio: profileBio.value
          })
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || 'Profil kaydedilemedi.');
        }

        userName.textContent = result.user.name;
        profileMessage.textContent = 'Profilin başarıyla kaydedildi.';

      } catch (error) {
        profileMessage.textContent = error.message;
      }
    });
  }

  // ÇIKIŞ YAP
  if (logoutButton) {
    logoutButton.addEventListener('click', async event => {
      event.preventDefault();

      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'same-origin'
        });
      } finally {
        window.location.href = '/giris';
      }
    });
  }
});

  // USER'S OWN POSTS
  if (path === "/api/my/posts" && method === "GET") {
    if (!user) return json({ error: "Unauthorized" }, 401);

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
    if (!user) return json({ error: "Unauthorized" }, 401);
    if (!validOrigin(request)) return json({ error: "Invalid origin" }, 403);

    try {
      const data = await readJSON(request);

      const title = String(data.title || "").trim();
      const category = String(data.category || "Meseleler");
      const excerpt = String(data.excerpt || "").trim();
      const body = String(data.body || "").trim();

      if (
        title.length < 3 ||
        title.length > 200 ||
        body.length < 50 ||
        body.length > 100000 ||
        excerpt.length > 500 ||
        !["Meseleler", "Vesveseler", "Diğer"].includes(category)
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

        if (!["published", "rejected", "draft"].includes(status)) {
          return json({ error: "Invalid status" }, 400);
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
              published_at = CASE
                WHEN ? = 'published' THEN COALESCE(published_at, ?)
                ELSE NULL
              END,
              updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
          WHERE id = ?
        `).bind(
          status,
          editorNote,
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
      "/giris": "/giris.html",
      "/kayit": "/kayit.html",
      "/hesabim": "/hesabim.html",
      "/yazi-gonder": "/yazi-gonder.html",
      "/editor": "/editor.html",
      "/editor/onaylar": "/editor-onaylar.html"
    };

    const assetPath = pageRoutes[url.pathname];

    if (assetPath) {
      const assetRequest = new Request(
        new URL(assetPath, url.origin),
        request
      );

      return env.ASSETS.fetch(assetRequest);
    }

    return env.ASSETS.fetch(request);
  }
};
