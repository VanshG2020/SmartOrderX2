# SmartOrderX2 on Vercel

Adapted from [manu-ngowda/SmartOrderX2](https://github.com/manu-ngowda/SmartOrderX2). This deployment uses the web directory, Supabase Auth and row-level security. FastAPI extracts intents and entities with Python rules. Signed-in order requests go through the FastAPI backend and use the caller’s token under Supabase row-level security. No external language model or admin credential is used.

## Try it

Choose **Try sample workspace** for an in-memory session. Refreshing clears sample changes. Signed-in users can load the three samples once per account and save their own orders in Supabase.

- Create order for 20 bolts made of steel
- Set SOX-DEMO-01 to Accepted
- Log note for SOX-DEMO-01: Inspection complete
- List orders

Only accepted orders within the 30-day window can be cancelled. Never enter sensitive data in a demo.

## Build

Run `npm ci` and `npm run build` in this directory. The public directory contains static assets. Vercel also serves api/index.py with the dependencies in requirements.txt. Vercel uses web as its root. The browser uses a publishable key. For another Supabase instance, set the URL and publishable key in app.js and api/index.py, update the CSP in vercel.json and provision equivalent per-user tables, policies, sample RPC and history trigger. The legacy development schema disables row-level security and should not be used for this build.

