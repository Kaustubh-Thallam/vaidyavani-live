# VaidyaVani — Round 2 Hackathon Submission Guide

> **Scaler × Wispr Flow ("Build for Bharat") — Round 2 Submission Checklist & Playbook**  
> Deadline: **30 Nov 2026, 11:59 PM** (one-time submission per team)

---

## 1. Pre-Submission Readiness Audit

### Packaging & Build Fixes Applied
- **`.dockerignore` created:** Excludes `**/node_modules`, `**/dist`, `.git`, `.env`, `.env.*` (while keeping `.env.example`), `test-results`, `playwright-report`, and build caches so Windows host binaries/secrets never enter Docker builds.
- **`apps/api/Dockerfile` hardened:** Pinned `pnpm@9.15.4` (matching `pnpm-lock.yaml` `lockfileVersion: '9.0'`) and included `apps/web/package.json` alongside `--filter @vaidyavani/api... --prod` in the production `runner` stage so `pnpm install --frozen-lockfile` succeeds cleanly inside Linux Alpine Docker.
- **`.gitignore` updated:** Added `.vite/`, `test-results/`, `playwright-report/`, and `.eslintcache` so temporary test traces are not committed to GitHub.
- **`packages/shared/package.json` fixed:** Added `--passWithNoTests` so root `pnpm test` passes cleanly across `@vaidyavani/shared` and `@vaidyavani/api`.
- **`.env.example` & `README.md` updated:** Documented accurate env var placeholders and one-command `docker compose up --build` launch on port `4000`.

### Verified Results & Rule Compliance
| Build Requirement | Status | Verified Details |
| --- | --- | --- |
| Full monorepo build | **Pass** | `pnpm build` exited with code `0` (`@vaidyavani/shared`, `@vaidyavani/api`, `@vaidyavani/web`) |
| Monorepo automated test suite | **Pass** | `pnpm test`: `@vaidyavani/shared` exited `0`; `@vaidyavani/api` passed **8/8 files, 152/152 tests** |
| Playwright E2E + WCAG 2.2 AA | **Pass** | **9/9 Playwright tests passed** across 13 Light/Dark routes + unauthenticated `/display` *(run prior to packaging/doc updates)* |
| Runs **without `.env`** & **zero secret keys** | **Pass** | Verified `node apps/api/dist/server.js` (`NODE_ENV=production`, `AUTO_SEED_DEMO=true` on a clean DB): `HEALTH=ok`, HTML served at `/`, auto-seeded `admin@demo.vaidyavani` sign-in returned `200 OK` |
| `docker-compose.yml` single-command startup | **Configured** | Exposes `ports: - "4000:4000"`, boots `mongo:7` with healthcheck, auto-seeds demo data, defaults to zero-key `EXTRACTION_PROVIDER: rule`, `SPEECH_PROVIDER: browser`, and simulated adapters *(test `docker compose up --build` on a Docker-enabled PC before submitting, since `docker` CLI is not installed on this machine)* |
| Custom code (`>= 300` lines) | **Pass** | Full custom multi-package TypeScript clinical platform, rules engine, EN/HI/TE extraction, Socket.IO queues, and Playwright/Vitest test suites |

---

## 2. Step 1 — Push Your Code to a PUBLIC GitHub Repo

1. **Initialize Git and verify clean status** (in `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`):
   ```powershell
   git init -b main
   git status
   ```
   Confirm `.env`, `node_modules/`, and `test-results/` are **not** listed, while `.env.example`, `docker-compose.yml`, `.dockerignore`, and `apps/api/Dockerfile` **are** listed.

2. **Commit your code:**
   ```powershell
   git add .
   git commit -m "VaidyaVani: Voice-first Bharat OPD platform powered by Wispr Flow"
   ```

3. **Create a PUBLIC repository on GitHub:**
   - Open https://github.com/new
   - Set visibility to **Public** (mandatory per rules)
   - Do not initialize with an extra README/license if pushing an existing folder.

4. **Push to GitHub:**
   ```powershell
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
   git push -u origin main
   ```

5. **Run the "Friend / Fresh Clone" Docker Verification (Highly Recommended):**
   Ask your teammate (or run on a PC with Docker Desktop) to test the exact judge workflow:
   ```bash
   git clone https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
   cd <YOUR_REPO>
   docker compose up --build
   ```
   Open **http://localhost:4000** **without creating a `.env` file or adding any API keys** and confirm:
   - The VaidyaVani login screen loads (not a default server page).
   - Clicking **Admin** (`admin@demo.vaidyavani` / `Demo@1234`) signs in cleanly with seeded data.
   - `http://localhost:4000/display?token=VV-DEMO-DISPLAY` shows the live lobby queue.

---

## 3. Step 2 — Record & Upload the YouTube Demo Video (`<= 3:00`)

**Requirements:** Public or Unlisted YouTube link, **3 minutes or less** (aim for **2:30–2:45**).

### Ready-to-Record Shot-by-Shot Script (Strict 2m 45s — Simple Wording)
**Target pace:** Speak calmly (~2 words/sec). Total spoken length is ~320 words across **2m 45s**, leaving a safe **15-second cushion under 3:00**.  
**Setup before hitting Record:**
- **Tab 1:** `http://localhost:4000` (or `:5173`) on `/login`
- **Tab 2:** `/display?token=VV-DEMO-DISPLAY`
- Have **Wispr Flow** running (or just click the 1-click **EN / हिन्दी / తెలుగు Sample** chips inside Voice Console to stay fast and on time).

- **0:00 – 0:20 (20s) — Login & Hook (`/login`):**
  - **Click:** Flash **How Wispr Flow Powers VaidyaVani** (2s) -> close -> click **Admin** -> **Sign in**.
  - **Say:** *"Hi, I'm showing VaidyaVani, a voice-first clinic app built with Wispr Flow. Instead of typing on six separate screens, clinic staff just speak once — in English, Hindi, or Telugu — and safety rules check every order."*
- **0:20 – 0:50 (30s) — Reception Voice Intake (`/reception`):**
  - **Click:** Open **Reception** -> press **`W`** + speak via **Caps Lock** (or tap **EN Sample** chip). Point to filled boxes + **`X fields · Y taps saved`**. Click **Register patient**, then type `"Rahul"` in **Full name** to flash the returning ID match.
  - **Say:** *"At Reception, I just speak or tap a sample sentence once. Watch it fill name, age, phone, allergy, and fever symptoms automatically — saving multiple taps and clicks. When I register Rahul, he gets a daily token and QR code. Next time Rahul visits, typing his name brings up his ID in one click."*
- **0:50 – 1:05 (15s) — Triage Auto-Urgency (`/triage`):**
  - **Click:** Open **Triage** -> select Rahul -> tap **URGENT Sample** chip -> point at **URGENT** -> click **Record vitals and send to doctor**.
  - **Say:** *"In Triage, one spoken line fills blood pressure, pulse, temperature, and oxygen. Because his oxygen is 92, VaidyaVani marks him Urgent automatically and moves him straight to the doctor."*
- **1:05 – 1:15 (10s) — Waiting Room Display (`/display`):**
  - **Click:** Switch to **Tab 2 (`/display`)** -> point to **Now Serving** & **Next in Queue** -> tap **Voice Callouts On**.
  - **Say:** *"In the waiting room, patients see only their token and initial — zero private details — while live updates and voice callouts play in three languages."*
- **1:15 – 1:50 (35s) — Doctor Safety Guard & Print (`/doctor`):**
  - **Click:** Return to Tab 1 -> **Doctor** -> pick Rahul. Point to **Allergies: penicillin** & **Prior visits**. Add **Amoxicillin 500mg** -> click **Save draft** -> point at red block banner -> remove it -> click **Acute Viral Fever** template chip -> **Save draft** -> flash **Print A4 Rx** -> **Approve and send to pharmacy**.
  - **Say:** *"At the Doctor desk, Rahul's allergy alert and past visits appear right on the side. If a doctor tries Amoxicillin by mistake, VaidyaVani blocks it right away because Rahul is allergic to penicillin. With one click on the Viral Fever template, the safe prescription is ready to print in A4 and goes straight to Pharmacy."*
- **1:50 – 2:10 (20s) — Pharmacy & Billing QR (`/pharmacy` -> `/billing`):**
  - **Click (10s):** Open **Pharmacy** -> pick Rahul -> point to Lot/Expiry badge -> **Dispense and send to billing**.
  - **Click (10s):** Open **Billing** -> pick Rahul -> **Create bill** -> tap **UPI (Simulated)** -> **Settle bill** -> **Open Care Card**.
  - **Say:** *"In Pharmacy, staff see the earliest expiry batch first and dispense with one click. At Billing, the fee schedule builds the total automatically, shows a UPI QR code, settles payment, and opens the patient Care Card."*
- **2:10 – 2:20 (10s) — Care Card: Pictures & Listen Aloud (`/care-card`):**
  - **Click:** Switch **English / हिन्दी / తెలుగు**, tap **Large text**, point to **Morning / Afternoon / Night** icons, tap **Listen aloud**.
  - **Say:** *"Patients get a private QR Care Card in their own language, with clear morning, afternoon, and night pictures and one-tap voice reading."*
- **2:20 – 2:30 (10s) — Care Card: Voice Teach-Back & Calendar (`/care-card`):**
  - **Click:** Tap **Answer by Voice** (or select a **Quick check** timing button) and point to **Add to calendar (.ics)**.
  - **Say:** *"Before leaving, they confirm when to take medicines with the quick voice Teach-Back check and save their follow-up date to their calendar."*
- **2:30 – 2:45 (15s) — Insights, Audit Check & Close (`/insights` -> `/admin/audit`):**
  - **Click:** Open **Insights** (point to **Forms replaced by voice**) -> open **Audit log** -> tap **Verify Integrity Chain** (`SHA-256 Chain Intact`).
  - **Say:** *"Finally, Insights tracks taps and minutes saved per language, and the Audit Log verifies every record hasn't been changed. VaidyaVani is zero-key, Docker-ready, and built for Bharat clinics. Thank you!"*

**YouTube Upload Check:** Visibility = **Unlisted** or **Public** (never Private); verify duration `<= 3:00` in an Incognito browser window.

---

## 4. Step 3 — Create the Pitch Deck PDF (`<= 30 pages`, `<= 10 MB`)

> **Important Portal Rule:** *"We read the words in your deck, not the pictures, so write your key points as text. Only the text is read, not the images."*  
> Build slides using **real selectable text boxes** in Google Slides, PowerPoint, or Canva before exporting to PDF. After exporting, verify pressing `Ctrl+A` selects all slide text cleanly.

### Recommended 9-Slide Outline (Covers All 4 Graded Criteria)

1. **Slide 1 — Title:**  
   **VaidyaVani: Voice-First Clinical Operating System for Bharat OPDs**  
   Team: *The Illusioners* | Healthcare Track | Built with Wispr Flow
2. **Slide 2 — Problem & Solution (Criterion 1):**  
   - **Who has the problem:** Doctors, nurses, receptionists, lab technicians, pharmacists, and billing staff at high-volume Indian outpatient clinics (OPDs). Today they either write on disconnected paper slips or spend minutes clicking/typing across slow multi-tab software.  
   - **How VaidyaVani solves it:** Staff press `W` / hold **Caps Lock (Wispr Flow)** and speak naturally in **English, Hindi, or Telugu**. One spoken sentence fills structured fields across all 6 OPD desks, advances workflow steps by voice, and prints/speaks discharge instructions in the patient's language.
3. **Slide 3 — How Wispr Flow Works in VaidyaVani:**  
   - **Layer 1 (Ambient Capture):** 3-mode `VoiceConsole` defaults to Wispr Flow (`Caps Lock`) with burst auto-extraction (`550ms`), plus **Browser Mic** and **Server Audio** modes.  
   - **Layer 2 (Privacy + Multilingual Parsing):** Strips phone numbers, ABHA IDs, and patient names (`redactPII`), normalizes Devanagari (`०–९`) and Telugu (`౦–౯`) numerals, and extracts Zod-validated JSON with per-field confidence.  
   - **Layer 3 (Zero-Hallucination Safety Guard):** Pure TypeScript clinical rules validate allergies, adult/pediatric (`mg/kg`) dosing, interactions, formulary status, and FEFO stock — blocking unsafe orders (`HTTP 422`) until an audited clinician override is typed.  
   - **Layer 4 (Closed-Loop Output):** Non-PII Lobby TV display (`/display`), A4/80mm printouts, bilingual audio Care Card (`/care-card`), and live **Forms Replaced by Voice** ROI telemetry.
4. **Slide 4 — Who It Is For & Addressable Market (Criterion 2):**  
   - **Target Users:** Small/mid independent clinics, multi-doctor polyclinics, Tier-2/3 nursing homes, diagnostic+pharmacy clinics, and outpatient departments serving English, Hindi, and Telugu-speaking patients across India.  
   - **Addressable Market Sizing:** *(Insert your verified/sourced India clinic & outpatient volume statistics cleanly as readable text — e.g., primary target segment across independent clinics/polyclinics & annual OPD visit volume.)*
5. **Slide 5 — Third-Party Dependencies & Outage/Cost Plan (Criterion 3):**  
   - **Wispr Flow Desktop:** *Mitigation:* VaidyaVani's 3-mode `VoiceConsole` falls back cleanly to browser Web Speech API (`Browser Mic`), configurable Whisper/Gemini `Server Audio`, 1-click Order Templates, or manual keyboard input — clinics never halt if a desktop helper is absent.  
   - **Optional External LLMs (Gemini / OpenAI) & Server STT:** *Mitigation:* Cost spikes, rate limits, or lack of keys never break the app. By default (`EXTRACTION_PROVIDER=rule`), VaidyaVani uses a **zero-key** local deterministic EN/HI/TE rule parser (`₹0` marginal API cost). If LLM mode is enabled, PII is redacted first and failures auto-fallback to the rule engine after 1 retry.  
   - **SMS/WhatsApp, ABHA (ABDM) & UPI Gateways:** *Mitigation:* Pluggable adapters default to simulated mode and generate scannable offline-friendly QR links + 80mm/A4 printouts so operations continue seamlessly during telecom outages.  
   - **Database (MongoDB):** Self-hosted via Docker Compose (`mongo:7`) paired with IndexedDB offline queuing for safe Reception/Triage continuity.
6. **Slide 6 — Clinical Safety, Privacy & Security Architecture:**  
   - Strict 9-state role-gated visit workflow with 60s clinician undo and optimistic concurrency locking.  
   - Pediatric `mg/kg` & `minAgeYears` protection, atomic FEFO inventory allocation, and server-authoritative tariffs + follow-up waivers.  
   - Append-only **SHA-256 hash-chained `AuditLog`** with one-click integrity verification, DPDP consent/erasure, FHIR R4 export, and non-PII `/display` TV board.
7. **Slide 7 — Launch & Go-To-Market Plan (Criterion 4):**  
   - **Phase 1 (Clinic Pilots — First 30 Days):** Partner with 5–10 busy local clinics & polyclinics; run VaidyaVani's built-in **Pilot Baseline vs. Measured ROI** dashboard (`/pilot-report`, `/insights`) for 7 days to prove tangible minutes and taps saved per patient.  
   - **Phase 2 (Pharmacy & Polyclinic Wedge — Months 2–4):** Expand through integrated clinic+pharmacy owners where FEFO batch tracking, billing tariff enforcement, and bilingual Care Cards directly boost retention and reduce wastage.  
   - **Phase 3 (Regional Bharat Scale — Months 5+):** Add Tamil, Kannada, Marathi, and Bengali extraction packs driven by voice telemetry logs; monetize via clinic SaaS tiers while keeping zero-key rule extraction lightweight for Tier-3/rural clinics.
8. **Slide 8 — End-to-End Working Prototype Proof:**  
   - Docker one-command deployment (`docker compose up --build`), 6 synced live desks, 152 passing API & safety rule tests, 9 passing Playwright + WCAG 2.2 AA E2E tests.
9. **Slide 9 — Submission Links:**  
   - Public GitHub Repository URL  
   - YouTube Demo Video URL (Unlisted/Public)

---

## 5. Step 4 — Live Link (Optional) & Final Portal Checklist

- **Live Link:** Optional ("Not having one never counts against you"). Only include a live URL if you deploy a stable HTTPS + MongoDB instance cleanly without risking downtime; otherwise prioritize a rock-solid **GitHub + Docker + Video + Text PDF** submission.

### Final Checklist Right Before Submitting on HackOS (One-Time Submit!)
- [ ] GitHub repository is **Public** and opens in an Incognito browser tab.
- [ ] `.env` secrets are **NOT** in GitHub; `.env.example` and `docker-compose.yml` **are** present.
- [ ] Teammate verified `git clone` -> `docker compose up --build` opens **VaidyaVani** cleanly on `http://localhost:4000` with zero secret keys.
- [ ] YouTube demo plays in Incognito (**Public** or **Unlisted**) and is **<= 3:00**.
- [ ] Pitch Deck PDF is **<= 30 pages**, **<= 10 MB**, has **selectable text** covering Problem/Solution, Target Users/Market, Dependencies/Risks, and Launch Plan.
- [ ] Submit cleanly before **11:59 PM (30 Nov 2026)**.
