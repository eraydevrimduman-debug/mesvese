
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      try {
        const result = await env.DB
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
          .all();

        return Response.json({
          status: "ok",
          service: "Mesvese",
          database: "connected",
          tables: result.results.map(table => table.name)
        });
      } catch (error) {
        return Response.json({
          status: "error",
          message: "Database connection failed"
        }, { status: 500 });
      }
    }

    return env.ASSETS.fetch(request);
  }
};

