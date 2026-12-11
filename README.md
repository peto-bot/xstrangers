# xstarangers — Cloudflare deployment package

A live chat application with username or guest entry, online users, direct messages, group chats, and locally saved contacts. The backend uses a Cloudflare Worker, a Durable Object, and Workers Static Assets.

## Deploy without a Mac or Terminal

This project is prepared for Cloudflare Workers Builds / the **Deploy to Cloudflare** flow. You do not need to run commands locally.

1. Create or sign in to a GitHub account.
2. Create a **new public repository** named `xstarangers`.
3. Upload the contents of this project folder to the repository root. Make sure `wrangler.toml`, `package.json`, `src/`, and `public/` are at the top level (do not upload an extra enclosing `xstarangers/` folder).
4. Open the repository in GitHub and copy its URL.
5. Open this address in your browser, replacing `OWNER/REPO` with your GitHub repository path:
   `https://deploy.workers.cloudflare.com/?url=https://github.com/OWNER/REPO`
6. Sign in to Cloudflare, review the setup, and choose **Deploy**. Cloudflare Workers Builds reads `wrangler.toml` and provisions the Durable Object binding during deployment.
7. When deployment succeeds, open the `workers.dev` URL shown by Cloudflare and test guest entry, usernames, direct messages, group creation, and reconnecting.

## Custom domain

After a successful deployment, open Cloudflare Dashboard → Workers & Pages → `xstarangers` → Settings → Domains & Routes, then add a domain you own.

## Important public-launch limitations

- This version has no report/block workflow, moderator tools, or persistent abuse-review process. Add these before promoting an unrestricted public chat service.
- The 18+ checkbox-style statement is only a self-declaration; it does not verify age.
- Chat messages are relayed in real time and are not stored by the Worker. Saved contacts and the remembered username are stored locally in the visitor's browser.
- The project uses one Durable Object for the whole lobby. A larger audience may require sharding and load testing.
- Test the deployed site and review Cloudflare usage limits/pricing before sharing it widely.

## Project files

- `wrangler.toml` — Worker, static asset, and Durable Object configuration.
- `src/worker.js` — WebSocket chat relay.
- `public/index.html` — browser interface.
- `package.json` — Cloudflare Workers Builds deploy command and Wrangler dependency.
