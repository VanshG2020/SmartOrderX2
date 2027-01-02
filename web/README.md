# SmartOrderX2 · architecture preview

Educational adaptation of [manu-ngowda/SmartOrderX2](https://github.com/manu-ngowda/SmartOrderX2), with an independent frontend design.

The Node.js/Express function manages authenticated order operations through Supabase using the caller's access token and existing row-level security policies. A separate Python/FastAPI function handles conversational intent classification using local SmolLM2 and TF-IDF. Vercel routes both functions under the same website. No external language model or admin credential is used. The browser sends order mutations only after interpreting the NLP response and confirming inferred changes where needed.

The guest workspace starts with fictional orders and stores changes only in memory. Signed-in users can load samples and manage their own Supabase records. The UI includes an order catalogue, a draft list and an order dashboard with the chat assistant. No payments are processed. Existing database tables and policies are unchanged.

Vercel root: web. npm ci and npm run build produce the static browser bundle. Vercel deploys the JavaScript Express and Python FastAPI functions separately. First model inference per Python instance may take longer because public, pinned SmolLM2 model weights are fetched and verified at runtime. TF-IDF remains available if local model inference fails. 
