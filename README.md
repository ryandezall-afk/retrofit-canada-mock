# Retrofit Canada Web Platform (Exact Clone)

A high-fidelity, complete web clone of **[Retrofit Canada](https://retrofitcanada.com/)**, built from the ground up as a modern **Next.js (App Router)** project in **TypeScript** and **Tailwind CSS**.

---

## 🏗️ Architecture & School Tech Stack

| Layer | Technology | Description |
| :--- | :--- | :--- |
| **Framework** | **Next.js (App Router)** | Static site generation (SSG) with file-based routing |
| **Language** | **TypeScript** | Strict type definitions (`types/index.ts`) for data modeling |
| **Styling** | **Tailwind CSS** | Responsive styling aligned with Retrofit Canada branding |
| **Icons** | **Lucide React** | Clean, accessible SVG iconography |
| **Components** | **React 18** | Modular client & server components |

---

## 📁 Project Directory Structure

```
retrofit-canada-mock/
├── app/
│   ├── layout.tsx                     # Global Root Layout (Navbar & Footer wrapper)
│   ├── page.tsx                       # Homepage (Hero, Roadmap preview, Featured Case Studies)
│   ├── case-studies/
│   │   ├── page.tsx                   # Case Study Library (loads from Supabase; UI in components/case-studies/)
│   │   └── [id]/
│   │       └── page.tsx               # Dynamic individual case study breakdown with HOT2000 specs
│   ├── retrofit-ai/
│   │   └── page.tsx                   # Retrofit AI homeowner assessment wizard & report
│   ├── the-retrofit-roadmap/
│   │   └── page.tsx                   # The Retrofit Roadmap 6-step phased implementation guide
│   ├── learn/
│   │   └── page.tsx                   # Deep Retrofits 101 educational hub & FAQs
│   ├── news/
│   │   └── page.tsx                   # News & policy articles
│   ├── events/
│   │   └── page.tsx                   # Conferences, technical webinars & workshops
│   ├── about/
│   │   └── page.tsx                   # About us, 2050 decarbonization challenge, leadership & partners
│   ├── contact/
│   │   └── page.tsx                   # Contact form & API research access request
│   ├── submit-project/
│   │   └── page.tsx                   # Intake form for contractors, advisors, and owners
│   ├── api/
│   │   ├── advisor/route.ts           # Retrofit AI advisor endpoint (Gemini + rule-based fallback)
│   │   └── cron/
│   │       ├── sync-case-studies/route.ts # Monthly sync: Retrofit Canada API -> Supabase (Vercel Schedules)
│   │       └── sync-rebates/route.ts      # Monthly sync: Official Canadian rebate pages + Gemini -> Supabase
│   └── globals.css                    # Tailwind CSS directives
├── components/
│   ├── layout/                        # Global shell (Navbar.tsx, Footer.tsx)
│   ├── case-studies/                  # CaseStudy browser & detail view
│   └── retrofit-ai/                   # Assessment wizard, question cards, review & results report
├── data/
│   ├── questions/                     # Retrofit AI questionnaire split by section + validation helpers
│   ├── roadmap.ts                     # Detailed 6-step Retrofit Roadmap data
│   ├── events.json                    # Conferences & workshops
│   ├── learn.json                     # Educational topics & FAQs
│   ├── news.json                      # Articles & policy reports
│   └── team.json                      # Leadership & team profiles
├── lib/
│   ├── db/
│   │   └── supabase.ts                # Supabase clients (publishable key = read, secret key = sync)
│   ├── case-studies/                  # Retrofit Canada API client, mapper, sync, queries, matching & options
│   ├── rebates/                       # Modular rebate queries, trusted sources, scraper, Gemini extractor & sync
│   ├── advisor/                       # Input validation, Gemini advisor & rule-based fallback assessment
│   └── utils.ts                       # Shared UI formatting helpers
├── public/images/retrofit-ai/         # Custom SVG guide illustrations for Retrofit AI cards + CREDITS.md
├── scripts/                           # Manual CLI triggers for case-study & rebate syncs
├── supabase/migrations/               # SQL to create case_studies, sync_runs & rebate_programs tables
├── tests/                             # npm test: database RLS rules + sync & rebate pipelines (no keys needed)
├── types/
│   └── index.ts                       # TypeScript interfaces for questionnaire & advisor entities
├── tailwind.config.js                 # Tailwind design tokens
├── tsconfig.json                      # Next.js TypeScript compiler options with `@/*` aliases
├── package.json                       # Dependencies & scripts (`dev`, `build`, `start`, `lint`, `test`)
└── README.md                          # Project documentation
```

---

## 🌐 Pages & Features Included

1. **Homepage (`/`)**:
   - Hero banner: *"Accelerating Deep Retrofits Across Canada"*, 2050 building decarbonization mission.
   - What is a Deep Energy Retrofit? (Piecemeal swaps vs. Whole-building approach).
   - Featured Case Studies grid.
   - The Retrofit Roadmap 4-step preview.
   - Partner strip: Natural Resources Canada (NRCan GNPP), SAIT Applied Research, SSRIA, Sundance Housing Co-op, Alberta Ecotrust.

2. **Case Study Library (`/case-studies`)**:
   - Search bar across cities, contractors, and building types.
   - Live filters by Province (AB, BC, ON, NS), Building Type (Bungalow, Split-level, Townhome, Heritage), Retrofit Type (Envelope & Mechanical, Panelization, Mechanical), and Performance Level (Net-Zero, Net-Zero Ready).
   - Empirical stats on each card: Baseline GJ/yr vs. Post-Retrofit GJ/yr, airtightness (ACH@50), and % energy reduction.

3. **Single Case Study Detail View (`/case-studies/[id]`)**:
   - Statically generated routes for all 8 Canadian case studies.
   - Empirical metrics: Energy consumption pre vs. post, airtightness pre vs. post, financial breakdown (gross cost, grants, net cost), annual utility savings.
   - Technical specifications: Attic RSI, Wall RSI, Foundation, Windows, Space Heating, Backup Heating, DHW, and Solar PV.
   - Project narrative & key lessons learned from practitioners.

4. **The Retrofit Roadmap (`/the-retrofit-roadmap`)**:
   - Step 1: Get a Ballpark Estimate
   - Step 2: Choose a Project Team
   - Step 3: Conduct Energy Audit & Baseline Modeling
   - Step 4: Envelope First Sequencing
   - Step 5: Electrify & Clean Mechanicals
   - Step 6: On-Site Renewables & Verification
   - Interactive expandable cards with action items, tips for success, and common pitfalls.

5. **Learn / Deep Retrofits 101 (`/learn`)**:
   - The 4 pillars: Airtightness & Stack Effect, Cold-Climate Heat Pumps (-30°C), Thermal Bridging & Continuous Insulation, and Economics & Financing.
   - Interactive FAQs accordion.

6. **News (`/news`)**:
   - National research announcements, policy shifts, and database updates.

7. **Events (`/events`)**:
   - Annual Retrofit Canada Conference, technical sizing webinars, and contractor workshops.

8. **About Us (`/about`)**:
   - Mission statement and Canada's 2050 building stock challenge.
   - Leadership & founders: Dr. Rebecca Pinto, P.Eng. (Executive Director) and Peter Amerongen (Co-Founder).
   - Founding partners and applied research supporters.

9. **Contact & Submit Project (`/contact`, `/submit-project`)**:
   - General communication, media requests, and API / research credentials.
   - Detailed project submission form for building owners and energy advisors.

---

## 🗄️ Case studies: Retrofit Canada API → Supabase → this site

Case studies are **not** stored in the repo. They come from Retrofit Canada's public API
(`https://portal.retrofitcanada.com/api/v1`, Swagger at `/api/documentation`, no key needed):

```
Vercel Schedules (daily, vercel.json) ──> /api/cron/sync-case-studies ──> Retrofit Canada API (only if last sync ≥ 30 days ago)
                                                                       └──> Supabase table case_studies
Vercel Schedules (daily, vercel.json) ──> /api/cron/sync-rebates      ──> Official gov/utility pages + Gemini (every 30 days)
                                                                       └──> Supabase table rebate_programs
Website pages + AI advisor ──> Supabase (publishable key, read-only) ──> cached by Next.js for a day
```

- The sync downloads the list (`GET /caseStudies`) and then every case study in full
  (`GET /caseStudies/lookup/{slug}`), because the list leaves out most fields.
- New case studies are added, changed ones updated, and ones the API stops listing are hidden
  (`is_active = false`), not deleted. Each run is logged in `sync_runs`.
- If any download fails, nothing is changed and the next day's cron tries again.
- `raw` keeps each record exactly as the API sent it; the detail page is built from it by
  `lib/case-studies/mapper.ts`, using the same labels and number formats as retrofitcanada.com.

### One-time setup

1. **Supabase**: create a project (region Canada (Central)). In **SQL Editor → New query**, paste
   `supabase/migrations/20261127130000_case_studies.sql` and click **Run**, then do the same for
   `supabase/migrations/20261127140000_rebate_programs.sql` (for the monthly rebate programs table).
2. **Keys**: copy `.env.example` to `.env.local` and fill in `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (Project Settings → API Keys), `GEMINI_API_KEY`,
   and a `CRON_SECRET` you make up. **Never commit `.env.local` or share the secret key.**
3. **Vercel**: add the same variables in Project → Settings → Environment Variables, then redeploy.
4. **First fill**: Vercel → Project → Schedules → **Run** on both `sync-case-studies` and `sync-rebates`
   (or locally: `npm run dev`, then in a second terminal `npm run sync:case-studies` and
   `npm run sync:rebates`). Supabase now has every case study and active Canadian rebate program.

After that both schedules run automatically at most once every 30 days. To refresh early:
`npm run sync:case-studies` / `npm run sync:rebates` (local) or
`npm run sync:rebates -- https://<your-app>.vercel.app`.

### Tests (no keys or network needed)

```bash
npm test   # database security rules on real Postgres (PGlite) + the whole sync pipeline with a fake API
```

---

## 🚀 How to Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Run the development server
npm run dev

# 3. Open in your browser
http://localhost:3000

# 4. Production build
npm run build
npm run start
```
