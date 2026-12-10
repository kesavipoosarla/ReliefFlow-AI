# ReliefFlow AI – Intelligent Emergency Response & Supply Chain Coordination Platform

ReliefFlow AI coordinates disaster relief operations across emergencies, essential supplies, suppliers, vehicles, routes, and four collaborating deterministic TypeScript AI agents.

## Architecture & Tech Stack
- **Frontend**: React + TypeScript + Tailwind CSS (Vite)
- **Database & Auth**: Supabase PostgreSQL + Supabase Auth (with automatic offline/preview fallback using simulated demonstration data when Supabase keys are not set)
- **Maps**: Leaflet + OpenStreetMap (zero API keys required)
- **AI Engine**: Four deterministic TypeScript rule-based agents (no external LLM APIs or keys required)
- **Deployment**: Vercel (`vercel.json` included)

## Supabase Setup & Migration Instructions
1. Create a free project on [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard.
3. Paste and run the contents of `supabase/migrations/001_initial_schema.sql` to create all 11 tables (`profiles`, `emergencies`, `suppliers`, `resources`, `vehicles`, `relief_orders`, `order_items`, `deliveries`, `road_reports`, `agent_logs`, `notifications`), indexes, and Row Level Security policies.
4. Copy your Project URL and Anon Key from **Project Settings → API** into `.env`:
   ```env
   VITE_SUPABASE_URL="https://your-project.supabase.co"
   VITE_SUPABASE_ANON_KEY="your-anon-key"
   ```

## Vercel Deployment
1. Push this repository to GitHub/GitLab.
2. Import the project in Vercel (`vercel.json` is pre-configured).
3. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel Environment Variables.
4. Deploy (`npm run build`).
