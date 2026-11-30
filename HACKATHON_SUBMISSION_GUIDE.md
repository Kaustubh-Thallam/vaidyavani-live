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

### Ready-to-Record Shot-by-Shot Script (2m 45s)
**Setup:** Open **Tab 1:** `http://localhost:4000` (or `:5173`), **Tab 2:** `/display?token=VV-DEMO-DISPLAY`, and have **Wispr Flow** active (or use the built-in 1-click EN / हिन्दी / తెలుగు Quick Voice Test chips).

- **0:00 – 0:20 — Hook & Architecture (`/login`):**
  - Show `/login`, click **How Wispr Flow Powers VaidyaVani** briefly.
  - Voiceover: *"In Indian outpatient clinics, staff spend minutes per patient typing and tapping across disconnected forms. With VaidyaVani and Wispr Flow, they speak once — in English, Hindi, or Telugu — to drive all 6 desks while keeping every clinical safety check deterministic."*
  - Click **Admin** -> **Sign in**.
- **0:20 – 0:55 — Reception with Wispr Flow (`/reception`):**
  - Press **`W`** to arm Wispr Flow -> hold **Caps Lock** and speak (or click **EN Sample** / **हिन्दी Sample**):  
    `"Rahul Sharma, age 42, male, phone 9876543210, allergic to penicillin, fever and headache for 3 days"`
  - Highlight multi-field population, live **Extracted** entity pills, and **`X fields · Y taps saved`**.
  - Submit **Register patient**, then type `"Rahul"` into **Full name** to flash 1-click **Returning Patient UHID** (`VV-XXXXXX`) matching.
- **0:55 – 1:05 — Triage Auto-Priority (`/triage`):**
  - Open **Triage**, pick Rahul, click **URGENT Sample** (`"BP 158 over 96, pulse 108, temp 101.6, SpO2 92, weight 72 kg"`), show **URGENT** auto-badge, click **Save vitals**.
- **1:05 – 1:15 — Waiting Room Display (`/display`, 10 sec):**
  - Switch to **Tab 2 (`/display`)**, point to **Now Serving** / **Next in Queue**, and toggle **Voice Callouts On**.
  - Voiceover (~22 words): *"In the waiting room, patients see only their token and initial — zero private data — while live queue updates and voice callouts run in three languages."*
- **1:15 – 1:55 — Doctor Safety Guard, Templates & A4 Print (`/doctor`):**
  - Select Rahul (`TRIAGED -> WITH_DOCTOR`). Point out **Allergies: penicillin**, **Vitals**, and **Prior visits** history accordion.
  - Add **Amoxicillin 500mg** -> hit **Save draft** -> demonstrate the **`422` Allergy BLOCK** (*allergic to penicillin class*).
  - Clear/replace with **Acute Viral Fever** order template chip -> flash **Print A4 Rx** -> approve to Pharmacy.
- **1:55 – 2:05 — Pharmacy FEFO & Billing Tariff (`/pharmacy` -> `/billing`, 10 sec):**
  - In **Pharmacy**, point out **FEFO batch lot & near-expiry badge** -> click **Dispense**.
  - In **Billing**, show authoritative hospital tariffs + simulated **UPI QR** -> settle payment -> open **Care Card**.
- **2:05 – 2:15 — Care Card: Pictures & Listen Aloud (`/care-card`, 10 sec):**
  - Switch **English / हिन्दी / తెలుగు**, tap **Large text**, point to **Morning / Afternoon / Night** icons, and tap **Listen aloud**.
  - Voiceover (~22 words): *"Patients get a private QR Care Card in English, Hindi, or Telugu, showing clear morning, afternoon, and night icons plus tap-to-listen voice audio."*
- **2:15 – 2:25 — Care Card: Voice Teach-Back & Calendar (`/care-card`, 10 sec):**
  - Tap **Answer by Voice** (or select a **Quick check** timing button) to show green confirmation, then point to **Add to calendar (.ics)**.
  - Voiceover (~22 words): *"They check they understood their dose using the quick voice Teach-Back quiz and save their follow-up date right to their phone calendar."*
- **2:25 – 2:45 — ROI Metrics, Tamper-Evident Audit & Summary (`/insights`, `/admin/audit`):**
  - Open **Insights** -> show **"Forms replaced by voice"** (taps & minutes saved) and EN/HI/TE voice accuracy metrics.
  - Open **Audit log** -> click **Verify Integrity Chain** (`SHA-256 Chain Intact`). Wrap up cleanly.

### Simple 10-Second Spoken Lines Cheat Sheet (Waiting Display & Care Card)
> Keep ~20–24 simple words per 10 seconds at a calm speaking pace.

| Timestamp | Screen | What to Click / Point At | Exact 10-Second Line (Simple Wording) |
|---|---|---|---|
| **1:05 – 1:15** | **Waiting Room Display** (`/display`) | Switch to Tab 2, point to **Now Serving** & **Next in Queue**, tap **Voice Callouts On** | *"In the waiting room, patients see only their token and initial — zero private details — while live updates and voice callouts play in three languages."* |
| **2:05 – 2:15** | **Patient Care Card** (`/care-card` Top + Schedule) | Switch **English / हिन्दी / తెలుగు**, tap **Large text**, tap **Listen aloud** | *"Patients get a private QR Care Card in their own language, with clear morning, afternoon, and night pictures and one-tap voice reading."* |
| **2:15 – 2:25** | **Patient Care Card** (`/care-card` Teach-Back + Calendar) | Tap **Answer by Voice** (or pick an option), show **Add to calendar (.ics)** | *"Before leaving, they confirm when to take medicines with the quick voice Teach-Back check and save their follow-up date to their calendar."* |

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
