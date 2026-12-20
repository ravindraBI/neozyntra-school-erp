# NeoZyntra School ERP - Architecture & AI Coding Rules

## 1. Tech Stack
- Framework: Next.js (App Router, TypeScript)
- Styling: Tailwind CSS + Lucide React icons
- Backend/DB/Auth: Supabase (PostgreSQL + @supabase/ssr)
- Deployment: Vercel

## 2. Strict Multi-Tenancy & Security Rules
- Every school-scoped table MUST have `school_id` (and `academic_session_id` where applicable).
- NEVER expose `SUPABASE_SERVICE_ROLE_KEY` in client components (`'use client'`). Use it ONLY inside server-only files (`src/lib/supabase/admin.ts`) and Next.js Route Handlers (`src/app/api/**`) or Server Actions.
- ALWAYS verify the authenticated user's role on the server before executing privileged actions (like creating a school or user).
- NEVER bypass Row Level Security (RLS) for regular school queries. Use `createClient()` (anon key + user session cookies) for normal operations.

## 3. Code Organization
- `src/lib/supabase/client.ts` -> Browser Supabase client
- `src/lib/supabase/server.ts` -> Server Component / Route Handler Supabase client
- `src/lib/supabase/admin.ts` -> Service Role admin client (server-only, for Super Admin onboarding)
- `src/middleware.ts` -> Auth session refresh + role & subscription guard
- `_legacy_reference/` -> Read-only reference from old Apps Script project. NEVER import files from here and keep it in `.gitignore`.

## 4. UI/UX Standards
- Clean, fast, Indian school-friendly ERP aesthetic (dark navy sidebar `#0F172A`, crisp white/slate cards, clear status badges).
- Mobile-responsive layout.
- Clear loading states and real error messages (never silent failures).

## 5. Development Discipline
- Build ONLY the requested step. Do not hallucinate future phase tables or fake mock data when real Supabase queries are required.