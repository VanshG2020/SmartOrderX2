# SmartOrderX2 on Vercel

Adapted from [manu-ngowda/SmartOrderX2](https://github.com/manu-ngowda/SmartOrderX2). This deployment uses the web directory, Supabase Auth and row-level security. For conversational requests, TF-IDF cosine similarity compares word and phrase features to example intents. SmolLM2 adds a vote to resolve close matches. TF-IDF can run alone when inference is unavailable. FastAPI validates commands and extracts quantities, order references, dates and notes with Python rules. Explicit commands take precedence when they disagree. Inferred changes require confirmation and recognition can fail on unfamiliar wording. Signed-in order requests go through the FastAPI backend and use the caller’s token under Supabase row-level security. No external language model or admin credential is used.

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

FastAPI runs [SmolLM2-135M-Instruct](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct) on CPU. The [quantized conversion](https://huggingface.co/onnx-community/SmolLM2-135M-Instruct-ONNX) is downloaded by fetch_model.py on the first inference per server instance, which can delay the first response. The model uses the [Apache 2.0 license](https://www.apache.org/licenses/LICENSE-2.0). The download is pinned and verified. No inference API, private key or client model download is required. For local setup run python fetch_model.py from this directory before starting FastAPI. Keep weights out of Git.
