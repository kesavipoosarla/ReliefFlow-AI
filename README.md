# ReliefFlow AI – Intelligent Emergency Response & Supply Chain Coordination Platform

ReliefFlow AI coordinates disaster relief operations across emergencies, essential supplies, suppliers, vehicles, routes, and four collaborating deterministic TypeScript AI agents.

## Architecture & Tech Stack
- **Frontend**: React + TypeScript + Tailwind CSS (Vite)
- **Database**: Supabase PostgreSQL (direct database-backed user registration & sign-in verification via `profiles` + `pgcrypto`, with local preview fallback when env vars are unset)
- **Maps**: Leaflet + OpenStreetMap (zero API keys required)
- **AI Engine**: Four deterministic TypeScript rule-based agents (no external LLM APIs or keys required)
- **Deployment**: Vercel (`vercel.json` included)

## Supabase Setup & Migration Instructions
1. Create a free project on [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard and click **New query**.
3. Paste and run the contents of `supabase/migrations/001_initial_schema.sql` to create all 11 tables, direct database sign-up/login verification functions (`register_user_account` and `verify_user_login`), indexes, and Row Level Security policies.
4. Copy your Project URL and Anon Key from **Project Settings → API** into `.env`:
   ```env
   VITE_SUPABASE_URL="https://your-project.supabase.co"
   VITE_SUPABASE_ANON_KEY="your-anon-key"
   ```
5. No Supabase Email Auth configuration or verification codes are required—new accounts are stored directly in `public.profiles` and verified directly against the database on sign-in.

## Vercel Deployment
1. Push this repository to GitHub/GitLab.
2. Import the project in Vercel (`vercel.json` is pre-configured).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Environment Variables.
4. Deploy (`npm run build`).
