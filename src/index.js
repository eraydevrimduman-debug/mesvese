
async function hashPassword(password, salt) {
  try {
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
        salt: salt,
        iterations: 310000,
        hash: "SHA-256"
      },
      key,
      256
    );

    return Array.from(new Uint8Array(bits))
      .map(b => b.toString(16).padStart(2, "0"))
      .join("");

  } catch (error) {
    console.error("PASSWORD HASH ERROR", {
      name: error.name,
      message: error.message,
      stack: error.stack
    });

    throw error;
  }
}

function toHex(bytes) {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    diff |=
      (a.charCodeAt(i) || 0) ^
      (b.charCodeAt(i) || 0);
  }

  return diff === 0;
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // HEALTH CHECK
    if (url.pathname === "/api/health") {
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
        console.error("Health check failed:", error);
        return json({
          status: "error"
        }, 500);
      }
    }

    // INITIAL EDITOR SETUP
    if (url.pathname === "/api/setup/editor") {

      if (request.method !== "POST") {
        return json({
          error: "Method not allowed"
        }, 405);
      }

      const allowedOrigins = [
        "https://mesvese.com",
        "https://www.mesvese.com"
      ];

      if (!allowedOrigins.includes(request.headers.get("Origin"))) {
        return json({
          error: "Invalid origin"
        }, 403);
      }

      if (!env.SETUP_SECRET) {
        return json({
          error: "Setup is not configured"
        }, 503);
      }

      if (!request.headers.get("content-type")?.includes("application/json")) {
        return json({
          error: "JSON required"
        }, 415);
      }

      const suppliedSecret = request.headers.get("x-setup-secret");

      if (!safeEqual(suppliedSecret, env.SETUP_SECRET)) {
        return json({
          error: "Invalid setup key"
        }, 403);
      }

      try {
        const data = await request.json();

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

        // Generate password salt
        const salt = crypto.getRandomValues(
          new Uint8Array(16)
        );

        const passwordSalt = toHex(salt);

        // Hash password
        const passwordHash = await hashPassword(
          password,
          salt
        );

        const userId = crypto.randomUUID();

        // Create only one initial editor
        const result = await env.DB.prepare(`
          INSERT INTO users (
            id,
            name,
            email,
            password_hash,
            password_salt,
            role,
            status
          )
          SELECT ?, ?, ?, ?, ?, 'editor', 'active'
          WHERE NOT EXISTS (
            SELECT 1 FROM users WHERE role = 'editor'
          )
        `).bind(
          userId,
          name,
          email,
          passwordHash,
          passwordSalt
        ).run();

        if (result.meta.changes !== 1) {
          return json({
            error: "Initial editor setup is already completed"
          }, 403);
        }

        return json({
          status: "created",
          message: "Initial editor account created"
        }, 201);

      } catch (error) {
        console.error("Editor setup failed:", error);

        if (error.message?.includes("UNIQUE constraint failed")) {
          return json({
            error: "Email already registered"
          }, 409);
        }

        return json({
          error: "Editor setup failed",
          detail: error.message
        }, 500);
      }
    }

    // STATIC ASSETS
    return env.ASSETS.fetch(request);
  }
};
