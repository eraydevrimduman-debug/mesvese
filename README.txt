MESVESE - Cloudflare Workers static assets

GitHub repository root must contain:
- wrangler.jsonc
- public/index.html
- public/styles.css
- public/script.js
- public/posts.json

Cloudflare Workers build settings:
- Build command: (leave empty / None)
- Deploy command: npx wrangler deploy
- Root directory: /

This configuration tells Wrangler to deploy the files in ./public as static assets.
