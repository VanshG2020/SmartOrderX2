# SmartOrderX2 on Vercel

Adapted from [manu-ngowda/SmartOrderX2](https://github.com/manu-ngowda/SmartOrderX2). This deployment uses the web directory, Supabase Auth and row-level security. For conversational requests, TF-IDF cosine similarity compares word and phrase features to example intents. An OpenRouter model adds a vote to resolve close matches. TF-IDF runs alone when the model is unavailable or rate limited. FastAPI validates commands and extracts quantities, order references, dates and notes with Python rules. Explicit commands take precedence when they disagree. Inferred changes require confirmation and recognition can fail on unfamiliar wording. Signed-in order requests go through the FastAPI backend and use the caller’s token under Supabase row-level security. The only external AI call is the intent vote to OpenRouter; no admin credential is used.

## Try it

Choose **Try sample workspace** for an in-memory session. Refreshing clears sample changes. Signed-in users can load the three samples once per account and save their own orders in Supabase.

- Create order for 20 bolts made of steel
- Set SOX-DEMO-01 to Accepted
- Log note for SOX-DEMO-01: Inspection complete
- What have I ordered?
- Please approve SOX-DEMO-01
- Save a comment on SOX-DEMO-02: Checked

Only accepted orders within the 30-day window can be cancelled. Never enter sensitive data in a demo.

## Build

Run `npm ci` and `npm run build` in this directory. The public directory contains static assets. Vercel also serves api/index.py with the dependencies in requirements.txt. Vercel uses web as its root. The browser uses a publishable key. For another Supabase instance, set the URL and publishable key in app.js and api/index.py, update the CSP in vercel.json and provision equivalent per-user tables, policies, sample RPC and history trigger. The legacy development schema disables row-level security and should not be used for this build.


## Inference

The intent vote calls OpenRouter from the server (`openrouter_client.py`). Set these in Vercel under Settings, then Environment Variables:

- `OPENROUTER_API_KEY` (required for the vote, keep it Sensitive and server-side only)
- `OPENROUTER_MODEL` (optional, defaults to `openrouter/free`, which picks a free model at random)

Without a key, or when OpenRouter is rate limited or down, the app keeps working with TF-IDF alone. `/api/health` shows `"ai": "openrouter"` or `"tf-idf"`. Free models are limited to about 50 requests a day without purchased credits, so the app remembers repeated messages and pauses model calls for two minutes after a rate-limit error. Free providers may log or train on what they receive, so avoid putting sensitive details in chat messages.
