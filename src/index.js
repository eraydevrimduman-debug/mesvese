
async function hashPassword(password, salt) {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 310000,
      hash: "SHA-256"
    },
    key,
    256
  );

  return Array.from(new Uint8Array(bits))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function toHex(bytes) {
  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);

  for (let i = 0; i < length; i++) {
    difference |= (a.charCodeAt(i) || 0) ^
      (b.charCodeAt(i) || 0);
  }

  return difference === 0;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      try {
        const result = await env.DB
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
          )
          .all();

        return Response.json({
          status: "ok",
          service: "Mesvese",
          database: "connected",
          tables: result.results.map(table => table.name)
        });
      } catch {
        return Response.json({
          status: "error",
          message: "Database connection failed"
        }, { status: 500 });
      }
    }

    if (url.pathname === "/api/setup/editor") {
      if (request.method !== "POST") {
        return Response.json(
          { error: "Method not allowed" },
          { status: 405 }
        );
      }

      if (!env.SETUP_SECRET) {
        return Response.json(
          { error: "Setup is not configured" },
          { status: 503 }
        );
      }

      try {
        const existing = await env.DB
          .prepare(
            "SELECT COUNT(*) AS total FROM users WHERE role = 'editor'"
          )
          .first();

        if (existing.total > 0) {
          return Response.json(
            { error: "Initial setup is already completed" },
            { status: 403 }
          );
        }

        const suppliedSecret = request.headers.get("x-setup-secret");

        if (!safeEqual(suppliedSecret, env.SETUP_SECRET)) {
          return Response.json(
            { error: "Invalid setup key" },
            { status: 403 }
          );
        }

        if (!request.headers.get("content-type")?.includes("application/json")) {
          return Response.json(
            { error: "JSON content type required" },
            { status: 415 }
          );
        }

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
          return Response.json(
            { error: "Name, email or password is invalid" },
            { status: 400 }
          );
        }

        const salt = crypto.getRandomValues(new Uint8Array(16));
        const passwordSalt = toHex(salt);
        const passwordHash = await hashPassword(password, salt);
        const userId = crypto.randomUUID();

        await env.DB.prepare(`
          INSERT INTO users (
            id, name, email, password_hash, password_salt,
            role, status
          )
          VALUES (?, ?, ?, ?, ?, 'editor', 'active')
        `).bind(
          userId,
          name,
          email,
          passwordHash,
          passwordSalt
        ).run();

        return Response.json({
          status: "created",
          message: "Initial editor account created successfully"
        }, { status: 201 });

      } catch (error) {
        if (error.message?.includes("UNIQUE constraint failed")) {
          return Response.json(
            { error: "This email is already registered" },
            { status: 409 }
          );
        }

        return Response.json(
          { error: "Editor setup failed" },
          { status: 500 }
        );
      }
    }

    return env.ASSETS.fetch(request);
  }
};
// Mesvese Worker deployment test
