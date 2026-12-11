# 0. CONTEXT: WHAT EXISTS, WHAT CHANGED

**VaidyaVani** ("Doctor's Voice", tagline *Speak Once. Care Safely.*) is a working voice-first OPD system. The repo is a pnpm monorepo (`apps/web`, `apps/api`, `packages/shared`, `e2e`, `docs`) with React 18 + TypeScript + Vite + Tailwind + Framer Motion on the front, Express + Mongoose + Socket.IO + Zod on the back, and MongoDB. It already has: six desks (Reception, Triage, Doctor, Lab, Pharmacy, Billing), a 9-state visit FSM with optimistic locking and 60 s undo, a deterministic safety rules engine (including allergy, interaction, adult dose, pediatric `mg/kg`/`minAgeYears`, and formulary governance), `ConsultationTemplate` order sets, returning-patient `UHID` (`VV-XXXXXX`) lookup, Wispr Flow / browser / server voice capture in EN/HI/TE (plus Indic numerals & native dictionaries), FEFO `Drug.batches` pharmacy, server-side tariffs with follow-up waivers, A4 Rx & 80 mm thermal print views, `QueuePatientItem` wait badges, a non-PII Lobby TV (`/display`), a signed bilingual Care Card (`/care-card`) with audio & Teach-Back, pluggable HTTP adapters (`HttpMessagingAdapter`, `AbdmHttpAdapter`, `LivePspUpiAdapter`) + HMAC webhooks, a SHA-256 hash-chained audit log, FHIR R4 export, Insights and Pilot report pages, 152 API tests and 9 Playwright tests.

**What changed:** the hackathon is over. VaidyaVani is now the owner's **capstone, startup and long-term product**. Judge for this standard: a hospital owner deciding to pay, a doctor deciding to use it daily, an investor doing due diligence, a patient's grandmother using it with no help, and a developer inheriting the code.

**Hard rules**

- **Do not rewrite what works.** Extend it. Keep the existing design tokens (light cream `#FFFCE8`, ink `#17201D`, forest green `#0B4F44`, lilac, coral, amber; dark `#0F1A17` bg, `#5FD4C0` primary, `#E8E2C4` ink; Fraunces + Inter), the responsive sidebar shell, the FSM, the rules engine, `adapters.ts`, and the audit chain. Keep `docker compose up --build` working cleanly out of the box with zero required `.env` keys.
- **Preserve backward API & test compatibility.** Legacy priority values (`CRITICAL`/`URGENT`/`ROUTINE`) and existing signed `/care-card` links must keep working alongside `P1`–`P5` and short tracker/medicine links. All existing tests must still pass at the end of every phase.
- **AI proposes, a named human approves, every approval is audited.** AI never makes a safety decision. Medicine instructions, meal guidance, and red-flag warnings shown to patients come from deterministic templates reviewed by a clinician, never free LLM text at runtime.
- **Honesty over demo-gloss.** Simulated adapters are labelled simulated in code and UI. A number that cannot be measured shows "Needs more data". Never invent a metric. Never claim certification (ABDM, DPDP, CDSCO).
- Synthetic patient data only. Keep the "Decision support only. A clinician must approve." notice wherever clinical content appears.
- No placeholder text, no dead buttons, no TODOs in delivered code. Every screen has loading, empty, error and success states.
- Ask at most 3 questions in total, and only if truly blocked. Otherwise decide, state it in one line, continue.

**Verified engineering gap-fills (Phase 0 baseline refinements)**

- **Clinic-day timezone (`Hospital.settings.timezone`, default `'Asia/Kolkata'`):** Daily OP token resets (`OP 1..N` / `YYYYMMDD-NNN`), Tracker end-of-day link expiry, and medication reminder quiet hours (`21:00–07:00`, `HS` ceiling `22:00`) must compute clinic dates in the hospital's configured timezone rather than UTC (`toISOString().slice(0, 10)`), preventing midnight rollover bugs between `00:00` and `05:30 IST`.
- **Pack-unit vs. dose-unit accounting (`Drug.packSize` & `Drug.stockUnit`):** Non-tablet drugs (syrups in `ml`, drops, inhalers in `puffs`, creams, vials) store `stockUnit` (e.g., `'bottle' | 'tube' | 'inhaler' | 'tablet' | 'capsule'`) and `packSize` (default `1`; e.g., `60` ml per bottle). Dispensing and server billing compute whole packs via `Math.ceil((quantityPerDose * dosesPerDay * days) / packSize)` instead of multiplying dose count directly by `unitPrice`.
- **Deterministic 2nd-factor fallback for no-phone patients:** Store optional `birthYear` on `Patient` (never guessed silently at unlock time) and print a 4-digit unlock PIN (phone last-4, caregiver phone last-4, or `birthYear`) on the Reception/Pharmacy paper slip whenever neither patient nor caregiver has a phone number.
- **`NO_SHOW` state & Doctor pre-brief compatibility:** Add `'NO_SHOW'` cleanly to `VISIT_STATES` (recoverable via Reception/Attendant `"Re-queue"` back to `'TRIAGED'`, excluded from active doctor queues and ETA counts) while keeping the 8-column Overview Kanban layout clean and preserving existing `TRIAGED -> WITH_DOCTOR` test contracts alongside explicit Doctor **Call next / Absent / Recall** controls.
- **DPDP-safe `AuditLog` & Clinic-Edge LAN cookies:** Never write raw `patient.name` or `phone` into new immutable `AuditLog.before`/`after` payloads (log IDs, `uhid`, `token`, or initials only so DPDP erasure remains complete without breaking the SHA-256 chain); include `caregiverPhoneHash` alongside `phoneHash` for encrypted IVR lookups; set `cookie.secure` only when `NODE_ENV === 'production' && (CLIENT_ORIGIN.startsWith('https://') || COOKIE_SECURE === 'true')` so Clinic-Edge LAN HTTP (`http://192.168.x.x:4000`) works in production builds.

# 1. HOW YOU WORK: THE CREW

Work as a crew of eight reviewers. You may run them as parallel agents if your tool supports it, otherwise adopt each hat in turn. At the end of every phase, produce one consolidated review file `docs/reviews/phase-N.md` with eight named sections (writing separate deep-dive files only for Critical blockers). Each reviewer section records: **what I checked, what is broken or weak (ranked), what I fixed, what remains.** A phase is not done until every "Critical" and "High" finding from every reviewer is fixed or explicitly deferred with a reason.

| Reviewer | Looks at | Typical question |
| --- | --- | --- |
| **Hospital owner** | ROI, onboarding effort, staff resistance, cost per patient, what happens when the internet drops | "Why would I pay, and what does it cost me to switch on?" |
| **Doctor** | Seconds added to a consultation, alert fatigue, trust in the voice fill | "Does this slow me down or interrupt me?" |
| **Patient and family** | Literacy, language, age, no smartphone, anxiety while waiting | "Can my grandmother use this alone?" |
| **Clinical safety** | Wrong-dose paths, misread instructions, unverified formulary | "How can this hurt someone, and what stops it?" |
| **Investor** | Market, moat, metrics, unit economics, scalability | "What is defensible and what is the proof?" |
| **Judge** | Demo reliability, honesty, depth of answers to hard questions | "Where does it break, and do they know?" |
| **Security and compliance** | PII, consent, links, tenant isolation, DPDP alignment | "What leaks if someone guesses a URL?" |
| **Developer and QA** | Tests, performance, observability, maintainability | "Can a new engineer ship safely on day 3?" |

# 2. PHASE 0 FIRST: AUDIT BEFORE YOU BUILD

Before writing feature code, read the repo and run the app. Then produce `docs/v2-audit.md`:

1. **Verify the suspected defects below** in code and UI (they were spotted from screenshots or code review; confirm exact root causes, do not assume). Add any others you find, including a full `hospitalId` tenant-isolation audit matrix across every route.
2. **Failure-mode table** (FMEA style) of the top 25+ ways the product breaks or disappoints: failure, who is affected, severity, likelihood, current mitigation, planned mitigation, owning phase. Seed it with section 9.
3. **Competitor and existing-practice scan** (short, cite sources, mark anything unverified): how Indian hospitals handle queues today (token counters, TV displays, hospital apps, SMS), and medicine instructions today (printed envelope/label, pharmacist counselling, pictogram labels, reminder apps, blister or pouch packing). For each, one line on what we copy, what we beat, and what we skip.
4. A **phase plan** with risks. Then wait for my "go" before Phase 1.

**Suspected defects to verify (found in the current build)**

| # | Where | Suspicion / Code Finding | Why a judge or customer would notice |
| --- | --- | --- | --- |
| D1 | Queue cards & `seed` (`QueuePatientItem.tsx`, `demo-data.ts`) | Waiting timers show values like `190h 45m` when a seeded DB ages across days, because seed visits stay active in stale queues alongside live "Avg queue wait" KPIs. | Looks broken; contradicts Insights "Avg queue wait". Separate stale/carryover (>24 h) visits cleanly, anchor wait time strictly to current-state entry (`visit.timestamps[visit.state]`), and provide a live timestamp-refresh / day-rollover flow. |
| D2 | Overview and Insights (`insights.ts`, `demo-data.ts`) | Seeded demo `VoiceEvent` rows inflate "form taps saved" (~176 taps) while "Wispr Flow sessions" may read 0 or mix synthetic rows with live usage. | Telemetry looks invented. Tag seeded rows clearly (`isDemoSeed`), give Insights a "Live clinic vs. Include demo seed" toggle, derive every metric strictly from `VoiceEvent` logs, and show "Needs more data" below sample thresholds. |
| D3 | Lobby TV `/display` (`WaitingDisplayPage.tsx`, `visit.controller.ts`) | Shows full date-prefixed token (`20261129-020`), staff state labels ("Doctor Review", "Pharmacy Counter"), no wait estimate, and no phone tracker QR. | Patients cannot read or use it from 5 m; staff jargon leaks to patients. |
| D4 | Doctor queue (`QueuePatientItem.tsx`, `User.ts`, `demo-data.ts`) | Names truncate (`Rajender Go...`) in the narrow sidebar, `User` has no `roomNumber`/`cabin`, and only one doctor is seeded. | Real hospitals have several doctors and rooms, and clipping names risks wrong-patient errors. |
| D5 | Care Card (`care-card.ts`, `visit.routes.ts`) | Often opened only after billing (showing `Doctor: Attending Doctor` or empty meds if opened pre-consult), and uses a long query JWT that breaks SMS limits. | Medicine confusion happens at pharmacy before billing, and 300-char links fail SMS/feature phones. |
| D6 | Pharmacy desk (`PharmacyPage.tsx`) | Only offers digital "Preview Care Card" / SMS; nothing physical, pictorial, or slot-grouped travels with the actual medicine strips. | This is the root of problem 2 (section 4). |
| D7 | Formulary (`Drug.ts`, `demo-data.ts`) | Seeded formulary entries start as `demo_unverified` with no visible pharmacist verification gate on patient outputs. | Clinical governance looks unfinished. Needs pharmacist sign-off workflow, verified % tracking, and a visible unverified badge/gate on kit printing. |
| D8 | Messaging, ABHA, payments (`adapters.ts`) | `HttpMessagingAdapter`, `AbdmHttpAdapter`, and `LivePspUpiAdapter` already exist behind simulated defaults, but lack vendor templates (Meta/Twilio/MSG91 DLT, IVR), a persistent retry outbox, and an admin dry-run inspector UI. | Fine for a demo, not for a pilot. Needs `notificationOutbox` + vendor payload formatting + dry-run viewer and inbound tester. |
| D9 | Infra (`server.ts`, `sockets/index.ts`, `Dockerfile`) | Single-node Mongo (sequential writes without ACID transactions), in-memory Socket.IO, in-process `setInterval`, and Docker Compose not yet verified on a clean Docker host. | "How does it scale to 50 hospitals?" needs replica-set transaction support, Redis socket adapter, dedicated worker entrypoint, and k6 benchmarks. |
| D10 | Reception (`ReceptionPage.tsx`, `Patient.ts`) | Phone is optional; no separate notification/caregiver consents; no reading-help flag or caregiver details; infant age stored only in whole years (`ageYears`, missing `ageMonths`). | Tracker, reminders, and pediatric `mg/kg` safety depend on reachable numbers, explicit consent, caregiver info, and exact age/weight. |
| D11 | Clinical endpoints (`clinical.controller.ts`, `interop.controller.ts`) | Verify in Phase 0 that every single visit-child endpoint (`getVitals`, `getConsultation`, `getLabResults`, tracker, kit print, reminders) rejects cross-hospital ObjectIds (`404`). | Tenant leaks via guessed IDs fail security due diligence immediately. |
| D12 | Non-tablet drug forms (`Drug.ts`, `Consultation.ts`) | Prescriptions assume `doseMg` integers (no `dosageForm` like syrup/ml, drops, inhaler/puff, insulin/units, or fractional `0.5` tablets). | Common OPD medicines (syrups, drops, inhalers, half-tabs) cannot be safely labelled or scheduled without form-aware units. |

# 3. PROBLEM 1: "I HAVE AN OP NUMBER, BUT I DON'T KNOW WHEN I WILL BE SEEN"

**Real-world problem (observed by the owner in a hospital):** patients get their OP token early, then sit for hours near the doctor's room because nobody knows when their turn comes. They cannot go for food, a washroom or a walk in case they miss it. The Lobby TV helps only if you are standing in front of it. Delays are caused by (a) consultations of unpredictable length, (b) emergencies and priority cases pre-empting the line, (c) children and elders being seen sooner, (d) patients who step out and miss their turn.

**Product answer: Turn Tracker.** The patient is told, on their own phone or a plain phone call, *where they are, roughly when they will be seen, and what to do next*. The system is honest about uncertainty and tells them *why* when it changes. Name it "Turn Tracker" in the UI. A person must be able to leave the building and come back at the right moment.

## 3.1 Priority model (upgrade, backward compatible)

Replace the 3-level priority with the 5-level scale the owner specified, keep old values working.

| Level | Name | Meaning | Maps to legacy |
| --- | --- | --- | --- |
| P1 | Critical | Highest urgency; handled immediately | CRITICAL |
| P2 | High | Major issue, fast resolution | URGENT |
| P3 | Moderate | Standard (default) | ROUTINE |
| P4 | Low | Minor, normal windows | ROUTINE |
| P5 | Planning | Non-urgent, scheduled or review visits | ROUTINE |

- Triage vitals still **suggest** a level (existing rules). A nurse or doctor **confirms or changes it with a one-tap reason**. Everything logged to the audit chain.
- Add deterministic **boosts** (configurable per hospital, defaults shown): child ≤ 5 years, elder ≥ 70 years, pregnancy, mobility or sensory impairment (`+40` pts once, capped at `+60` total so boosts elevate within a cohort without overriding an acute higher tier unless promoted).
- Add **anti-starvation aging** and explicit **band separation**: keep `P1` strictly head-of-line; give `P2`–`P5` base band offsets (`P2: 400, P3: 300, P4: 200, P5: 100`) plus `+2 pts/min` wait aging capped at `+90` so a waiting `P4` gradually leads `P4` and can catch an idle `P5` without leaping over fresh `P2`/`P3` urgency.
- Add a **bump limit**: track `bumpCount` on each visit; a patient cannot be pushed back by non-P1 reasons more than N times (default 3 — hitting the cap locks priority protection `+150` pts). P1 always pre-empts, always logged.
- Implement as a **pure function** `queuePolicy.score()` / `orderQueue()` in `packages/shared` with exhaustive unit tests, including fairness properties (no starvation, bump limit respected, P1 always first, stable ordering when nothing changed).
- **Stable-position rule:** re-order only at defined moments (patient added, priority changed, consult ended, step-out rejoin), not on every tick, so a patient's position does not flicker. When someone is moved back, record the reason and notify them.
- **Short daily OP token:** pair the existing daily token with a human-friendly short token (`OP 1`, `OP 23`) reset per hospital day so patients and TV boards never struggle with `YYYYMMDD-NNN`.

## 3.2 ETA engine (the core of the feature)

Pure, unit-tested module `etaEngine` (shared package), no I/O.

- **Inputs:** ordered queue ahead of the patient; per-doctor consult-duration history (last 30 completed consults, split new vs follow-up and by complaint group when ≥ 10 samples, else the doctor's overall median, else a cold-start hospital default of `8 min` new / `5 min` follow-up); elapsed time in the current consult (capped safely at `2.5x` median so forgotten clicks do not freeze all downstream ETAs); expected P1 inflow for this hour (from history).
- **Output:** a **range**, not a point: `{ p50Minutes, p80Minutes, confidence: low|medium|high, positionAhead }`. Round to 5 minutes. Display as "about 11:40 to 12:10". Never show false precision. Confidence is "low" with under 10 samples and the UI says so in plain words.
- **Re-estimate** on every transition and every 60 s. **Push** only when the range shifts by ≥ 10 min, a position milestone is hit, or the reason is an emergency (anti-spam).
- **Self-measure honesty:** store `etaSnapshots` only on patient-facing updates/transitions (not every 60 s tick, preventing DB bloat) paired with `actualCalledAt`. Add the metric **Wait-promise accuracy**: % of patients called within their shown P80, and mean absolute error. This is the single most credible number for investors and judges. Show it on Insights, and "Needs more data" until n ≥ 30.
- **Simulator:** `pnpm sim:queue` runs a seeded Monte-Carlo day (log-normal consult times, 5 to 10 % P1 inflow, 10 % no-shows, 2 doctors) and prints accuracy, no-show recovery and max wait. Acceptance: ≥ 80 % of simulated patients called within their shown P80. Wire the simulator to a **"Chaos Day" demo button** (admin only): it injects an emergency, a doctor running late, and a no-show live so the Tracker, TV and doctor desk react in front of the judge.

## 3.3 Patient-facing Tracker

- **Short, unguessable link** `/t/<8-char Crockford Base32>` (`40 bits` of entropy, unambiguous uppercase/numbers excluding `I,L,O,U`, matching Section 8 security bounds — never expose raw long JWTs in SMS). Rate-limited, expires at end of clinic day, shows **short OP number (`OP 23`) + initials + cabin only** and zero medical data. No login required.
- **Page content (phone first, works on 3G, first load < 60 KB gzip, no 3D):** big OP number; "Your turn is about 11:40 to 12:10"; people ahead; a **liquid-fill progress glass** (the glass fills as the turn nears; see section 6) plus the same information as plain text and numbers (never colour or animation alone); the last notification and *why* the estimate changed; buttons **"I'm stepping out for 20 min"**, **"I'm back / I'm here"**, **"Call the hospital"**; language switcher EN / हिन्दी / తెలుగు; large-text mode; "How we decide order" sheet explaining emergencies and priority in kind, neutral wording.
- **Step-out window & no-show ceiling:** a patient may declare they are away. At their turn the system does not drop them: they are deferred a few places (max 2 deferrals), notified, and can rejoin with "I'm here". If still absent past the max deferrals and configurable grace window (default 45 min), mark `NO_SHOW` cleanly (keeping history intact for 1-click **"Re-queue at Reception"**) so stale ghosts do not skew live ETAs.
- **Journey view:** one line showing the whole visit (Registered, Vitals, Doctor, Lab, Pharmacy, Bill) with the current step highlighted. ETA for lab and pharmacy steps comes from the same engine once data exists.

## 3.4 Notification orchestrator

A server module that decides *what to send, when, on which channel*, with idempotency and a quiet, honest tone.

| Moment | Message idea (English; translate EN/HI/TE with native review) |
| --- | --- |
| Registered | "Ramesh, your OP No. 23 at {hospital}. 8 patients ahead. Estimated about 11:40 to 12:10. Track live: {short link}. You may step out; we will alert you." |
| Heads-up (≈ 5 ahead or ≈ 25 min) | "5 patients ahead. Please be back near Cabin 2 by 11:25." |
| You are next | "You are next. Please come to Cabin 2 now." |
| Delay | "Delayed about 15 min because an emergency case came in. New estimate 12:05 to 12:35. Thank you for waiting." |
| Missed turn | "We could not find you at your turn. You are now 3rd in line. Tap or reply 1 when you are here." |
| After consult | link to the next step (lab or pharmacy) and the Care Card / Medicine Hub (section 4) |

- **Channels with fallback chain:** WhatsApp (approved templates) then SMS (DLT-registered templates with configurable `templateId`, short text) then **automated voice call in the patient's language** (for feature-phone users) then the Lobby TV and a floor attendant list. Extend existing `adapters.ts` interfaces (`simulated` default) with one real vendor webhook payload formatter plus a **dry-run outbox inspector & simulated inbound tester** (allowing a judge to simulate patient `"TRACK 4821"` SMS/WhatsApp reply, `"reply 1"`, or `"missed call"` IVR readout live).
- **Consent and opt-out:** ask at reception ("May we message you about your turn and medicines?"). Record in `consent`. Support `STOP` opt-out and quiet hours.
- **Reliability:** `notificationOutbox` collection (outbox pattern) with unique idempotency key `visitId:type:milestone`, retries with exponential backoff, delivery status webhook, and a worker runnable in-process (dev) or standalone process (`apps/api/src/worker.ts`). No duplicate messages; no lost messages on restart.
- **No phone or shared phone:** reception captures an attendant's number; print a slip with **OP number, short code and QR**; allow "TRACK 4821" by SMS or WhatsApp reply; a **missed-call IVR endpoint** (`/api/v1/webhooks/ivr-missed-call`) that looks up the caller and returns/reads their queue position in their preferred language.

## 3.5 Staff-side changes

- **Doctor desk:** one **Call next** button (also voice: "next patient") that updates the TV, pushes to the patient, and starts the consult timer; **Patient absent**, **Recall**; **"Running late by N min"** broadcast (voice or one tap) that updates every ETA; an **idle-consult watchdog** nudging after `25 min` if a doctor forgets to end/approve a visit; a **pre-brief card** for the next patient (age, allergies, vitals, last visit, complaint, alerts) so consults start faster. Consult duration is measured automatically from state timestamps; the doctor types nothing extra.
- **Floor marshal screen (attendant tablet):** waiting list with who has been notified, who has not responded, no-show candidates, **"Re-queue absent patient"**, and a **Call by name** action. Role `receptionist` or a new light role `attendant` (add `'attendant'` cleanly to `ROLES` and `ROLE_DESK_MAP`).
- **Queue health panel (reception and admin):** patients over the wait threshold, P1 count today, bump events, suggestion "Queue is building: open a second room?".
- **Per-doctor queues and rooms:** `User` carries optional `roomNumber` / `department`; seed 2–3 doctors across cabins (`Cabin 1`, `Cabin 2`); each doctor and room has its own queue, ETA and TV column. Patient can be re-assigned; they are told.

## 3.6 Lobby TV upgrade (`/display`)

Design for reading from 5 to 10 m (numbers ≥ 72 px at 1080p). Show **short OP numbers** ("OP 23"), not the date-prefixed token. Replace staff jargon with patient words ("Please go to Cabin 2", "Please wait", "Please be ready"). Show **ETA bands**, a delay banner when an emergency pre-empts, and a **QR to open the Tracker**. Keep zero PII (OP number and initials only). Rotate EN / हिन्दी / తెలుగు and keep optional voice callouts. Add a hospital-staff **"Emergency in progress"** state that appears calmly, not alarmingly.

# 4. PROBLEM 2: "THE ELDERLY PATIENT KEEPS THE ENVELOPE, LOSES THE TABLETS, AND TAKES THEM WRONG"

**Real-world problem (observed by the owner):** the hospital pharmacy hands over medicines in an envelope with two printed tick-box rows: *before food / after food* and *morning / afternoon / night*. Older, often non-literate patients listen carefully at the counter but only remember the envelope. If the tablets leave the envelope or the envelope is lost, they guess. Wrong use can be dangerous.

**Root cause:** the instructions are attached to the **envelope**, not to the **medicine**, and the only channel is **print that must be read**. One lost or unreadable artifact and the safety net is gone.

**Design principle: defence in depth.** No technology reaches 100 %, so the target is **no single point of failure**: if any one artifact is lost, at least two others still tell the patient what to do, and none of them requires reading.

## 4.1 Dose Schedule Engine (foundation, pure and tested)

`buildDoseSchedule(consultation, patientPrefs, dispenseTime)` in `packages/shared`:

- Add structured `dosageForm` (`'tablet' | 'capsule' | 'syrup' | 'drops' | 'cream' | 'inhaler' | 'injection' | 'other'`), `strengthLabel` (e.g. `"500 mg"`, `"100 mg/5 ml"`), and `unit` (`'tablet' | 'capsule' | 'ml' | 'drop' | 'puff' | 'unit'`) to `Drug` and `MedicationItem` (supporting decimal `quantityPerDose` such as `0.5` tablet or `5` ml alongside `doseMg` backward compatibility).
- Normalise frequency and instructions: `OD, BD, TDS, QID, HS, SOS, 1-0-1 notation, alternate-day, with/before/after food, minimum gap hours`. Default slot mapping is configurable per hospital (e.g. BD = morning + night; TDS = morning + afternoon + night; HS = night).
- Output: for each slot (morning, afternoon, night, as-needed) a list of `{drug, dosageForm, quantityPerDose, unit, foodRelation, mealGuidanceNote, startAt, endAt, daysLeft}`; the first dose is computed from the dispense time (dispensed at 6 pm: first dose is "tonight").
- **Meal-timing realism:** for `"after food"` / `"with food"` medicines, attach a clinician-reviewed guidance template (*"Have a small snack/biscuit before taking if you have not eaten a full meal; do not skip doses silently"* — never free LLM text).
- **Out-of-scope forms** (injectables, insulin units, tapering schedules, inhalers) are flagged **"Needs pharmacist counselling in person"**, never auto-simplified.
- `SOS` drugs always get their own **"Only if needed"** group with a clear daily maximum.
- Tests: every frequency, fractional doses (`0.5`), syrup `ml` vs tablet units, dispense-time edge cases (just before midnight), multi-drug overlaps, 1-day to 30-day courses.

## 4.2 Medication Risk Score and Kit Levels

Not every patient needs the heaviest kit (cost and pharmacist time matter). A pure function `computeMedicationRisk` adds points: age ≥ 65, infant/child (`< 5 y` or `ageMonths`), ≥ 4 drugs, a high-alert drug class (insulin, anticoagulant, antiepileptic, digoxin, opioids and similar, hospital-configurable), "needs reading help" = yes, lives alone or no caregiver, vision or hearing impairment.

| Kit | When | What the patient gets |
| --- | --- | --- |
| **A: Standard** | low score | Pictogram label per bag, Care Card / Medicine Hub link and QR, audio on demand |
| **B: Assisted** | medium | A + **colour-coded slot bags** (4.3) + audio reminders by WhatsApp voice note |
| **C: Guided** | high | B + **scheduled voice-call reminders** with "press 1 if taken", **caregiver loop**, mandatory **teach-back at the counter** |

Ask "Does the patient need reading help?" at reception as a single, respectful yes / some / no (voice-fillable), stored with consent. Never label anyone "illiterate" in the UI.

## 4.3 The physical kit (works with printers hospitals already have)

1. **Colour-coded slot bags.** The pharmacist gets a **Pack Plan** screen: for each slot, which strips/bottles and how many go into which bag, with a tap or voice "packed" check per bag. Bags are **Morning (yellow, sun icon)**, **Afternoon (orange, noon icon)**, **Night (indigo, moon icon)**, **Only if needed (grey)**. Each bag holds the *whole course* for that slot ("each morning: 1 of each") so the **instructions are on the container the tablets actually live in**. Colour always paired with an icon and a word (colour-blind safe).
2. **Pictogram label per bag** printed on the **existing 80 mm thermal printer** (no new hardware) and stuck on the bag. Bundle self-hosted WOFF2 **Noto Sans Devanagari** & **Noto Sans Telugu** subsets in `apps/web/public/fonts/` so Hindi/Telugu print previews never degrade to missing-glyph boxes offline. Layout, top to bottom: big slot icon plus the slot word in the patient's language; for each drug a **tablet/form picture tile** (shape and colour), the name in the local script, `"1 tablet"` or `"5 ml"` in large numerals with form icon, a **food pictogram** (plate empty with clock for "before food"; plate with food for "after food"; plate with spoon for "with food"), and a **days-left bar**; bottom: patient first name and age (prevents mix-ups), UHID short code, **QR plus short `/m/<8-char>` code**, hospital helpline. Optional 50 × 30 mm strip stickers for chronic patients. Also generate an A4 version and keep the existing envelope as a fallback.
3. **Tablet appearance is per batch, not per drug** (manufacturers differ). Add `appearance: { shape: 'round' | 'oval' | 'capsule' | 'oblong' | 'square' | 'liquid' | 'dropper', colour: 'white' | 'cream' | 'yellow' | 'orange' | 'pink' | 'blue' | 'green' | 'brown' | 'two-tone' }` enum to `Drug.batches`, add a **Receive Stock Batch** modal (`batchNumber`, `expiryDate`, `qty`, `appearance`) in Pharmacy/Admin so staff confirm appearance cleanly on intake and one-tap confirm at dispense. Tiles render strictly from deterministic inline SVGs — never unverified stock photos.
4. **Honest fit rule:** slot bags are default for courses ≤ 14 days and ≤ 5 drugs; for chronic or larger kits use strip stickers plus a suggested weekly organiser and Kit level C follow-up.

## 4.4 Voice and audio: instructions that do not need eyes

- **Unified Medicine & Care Hub (`/m/<8-char Crockford Base32>` + legacy `/care-card`):** scanning any bag QR or entering the short code opens a **large-type, audio-first Medicine & Care Hub** unlocked via light 2nd factor (last 4 digits of patient/caregiver phone, or birth year if phone absent). Listen aloud in EN / HI / TE, one big card per slot (sunrise, noon, moon), tablet tiles, food pictograms, "what to do if you miss a dose", "go to the hospital if…" warnings from clinician-reviewed templates.
- **Lost envelope or lost label recovery:** a **missed-call IVR endpoint** recognises the caller's phone (with opt-in) and reads active medicines in their language (`Simulated` default + live tester). Any hospital pharmacy can also look up active kits by UHID or short code.
- **Pill finder ("Which tablet is this?")**: the patient or caregiver picks colour and shape from the matching picture grid; the system matches **only against that patient's own active prescription** and answers "This is {drug}. Take it {slot}, {food}." If multiple batches match, show all matches distinctly ("White oval tablet could be A or B — check strip name/size with pharmacist"); if none match: "Do not take it. Ask a pharmacist." Safe by construction because it never identifies arbitrary pills.
- **Scheduled voice-call and WhatsApp voice-note reminders** (Kit B/C), in the patient's language, at the dose times, with "press 1 if taken". Unacknowledged doses raise a **caregiver SMS**. Respect explicit consent, **IST quiet hours (`21:00–07:00`, `HS` ceiling `22:00`)**, course-completion auto-stop (`approvedAt + days`), and DLT/WhatsApp template IDs in adapter config.
- **Caregiver loop:** reception captures "Who looks after your medicines?" (name, phone, relationship, consent). The caregiver gets the plan and missed-dose alerts, and can mark doses as taken on behalf of the patient.

## 4.5 Counter workflow and teach-back (pharmacist desk)

1. Doctor approves, prescription arrives (existing).
2. Pharmacist opens **Dispense**: FEFO lots (existing) + non-expired guard, batch appearance confirmation, **Pack Plan** with tap or voice confirm, **Print kit** (bags labels plus A4 plus slip).
3. **Teach-back by voice (Kit C required, A/B optional):** the pharmacist asks the patient or attendant "When will you take the white tablet?" The answer is captured by Wispr / browser mic, matched against the plan **deterministically** (slot, food relation, count), and shown as understood / unclear. If unclear after two tries, the system prompts the pharmacist for a physical demonstration and records it. Completing dispense without teach-back at Kit C needs a typed reason (audited).
4. **Safety checks at the counter:** existing interaction, allergy, pediatric and dose rules still run; add a **duplicate-therapy** warning (including active prescriptions dispensed to the same patient within the last 7 days!) and an optional **wrong-bag verification** check.
5. Everything above lands in the Care Card / Medicine Hub and the FHIR R4 export.

## 4.6 Measures for problem 2 (real, from data)

Teach-back first-attempt pass rate, kit level mix, voice-reminder acknowledgement rate, "lost envelope" recoveries, pharmacist time added per dispense (target: under 90 seconds for Kit A, measured). Show on Insights with sample sizes (`n=...`, showing `"Needs more data"` below threshold). State plainly in docs that adherence benefit is **a hypothesis to be measured in a pilot**, not a proven result.

# 5. OTHER PROBLEMS TO FIND AND FIX (you must go beyond the owner's list)

Treat each persona's lens as a mandate to find defects and fix **85 to 100 %** of them. Minimum coverage, each with a visible change in the product or a doc:

| Persona | Gaps to close |
| --- | --- |
| **Hospital owner** | Onboarding wizard (hospital profile, doctors & cabins/rooms, tariffs, formulary CSV import, languages, display TV pairing) completable in under 30 minutes; **ROI calculator** backed strictly by *measured* pilot data (never fabricated ROI); multi-branch admin view (`branches` filter/switcher); role-based access review; clear pricing tiers & unit-cost assumptions doc (cost per WhatsApp/SMS/IVR call modelled from cited public rate cards, marked as estimates). |
| **Doctor** | Pre-brief card; alert-fatigue controls (tier `WARN` notices, `"acknowledge for this visit"` where clinically safe, **never** suppress `BLOCK`); Repeat Rx favourites; idle-consult watchdog; full patient name display in queues (no `truncate` clipping, `line-clamp-2` + full tooltip). |
| **Patient** | Journey view; transparent **fee estimate before the consult** (shown at Reception & Tracker from server tariff, including auto-applied free follow-up window); "My records" section on verified Medicine Hub (`/m/<code>`) with past visits and lab reports; lab turn-tracking via the same engine; bundled offline HI/TE fonts for reliable reading & print. |
| **Clinical safety** | **Formulary verification workflow** (pharmacist/admin signs entries; Insights shows verified %; unverified items display a visible `"Unverified rules"` badge on every clinical & patient output and block kit bag printing unless admin override flag enabled); hazard log `docs/safety-case.md` (hazard, cause, control, residual risk, owner); clinician template review log for patient warnings. |
| **Investor** | Real **Impact dashboard**: wait-promise accuracy (within P80), no-show & recovery rate, minutes saved per desk, voice share (Wispr vs Browser vs Server), teach-back pass rate, modelled notification cost per visit. `docs/business-case.md` with market framing (cite verified sources, label estimates), moat (structured OPD telemetry, EN/HI/TE code-mixed workflows, FHIR R4), go-to-market across clinics vs polyclinics, and risks. |
| **Judge** | `docs/judge-qa.md`: at least 40 hard questions with honest answers (scalability, blind-indexed encryption, clinical liability, voice accuracy in noise, clinic LAN fallback, doctor overrides, regulatory path, why not use X) each pointing to the file, test or doc that proves it. A **"Known limits"** page (`/known-limits`) accessible in the app. Demo reliability: Chaos Day + 1-click live timestamp refresh so Overview is never stale or empty. |
| **Security and compliance** | See section 8. |
| **Developer and QA** | See section 8 & 10. |

# 6. UI AND UX DIRECTION

You are a top-tier product designer and front-end engineer. Design for the *real user in the real room*: a receptionist under pressure, a doctor with 90 seconds, a grandmother on a ₹8,000 Android phone, a TV across a lobby. **Beauty serves clarity.** Keep what already looks good (calm editorial cream and forest green, Fraunces headlines, rounded cards, pill navigation). Improve layout, hierarchy, density and feel where it helps. Arrange and compose the pieces with your own judgement; the effects below are the owner's requirements and must all appear, each in a place where it means something.

## 6.1 The four signature effects (required) and where they live

| Effect | Where it earns its place | Notes |
| --- | --- | --- |
| **Silk page** | **Sign-in / landing hero** (≤ 600 ms) and **desk route switches** (crisp `250–350 ms`, immediately interruptible on click so rapid clicks are never blocked): a subtle silk-fabric sweep in Light (`#FFFCE8` / `#0B4F44`) and Dark (`#0F1A17` / `#5FD4C0`) tokens reveals the next page. | Use the View Transitions API plus a lightweight CSS/SVG displacement overlay. Static gradient fallback. |
| **Pour scroll-follow text** | **Care Card / Medicine Hub** (`morning -> noon -> night` tint progression) and the **landing headline**: as the patient scrolls, a gentle liquid level rises cleanly through headers and dividers. | SVG mask plus a wave path driven by scroll progress (`0.08–0.18` tint behind high-contrast text so WCAG 2.2 AA holds in both Light and Dark themes); reduced-motion gets a static coloured band. |
| **Book flip** | The **Care Card / Medicine Hub** as a 4-page book (Cover, Medicines by time of day, Tests & Follow-up, Help & Pill Finder), and the **Patient record** timeline ("flip through past visits"). | CSS 3D `rotateY` with page-curl shading, `backface-visibility: hidden`, tap, swipe and arrow keys. Inactive pages must use `inert` / `aria-hidden` so keyboard/screen-reader focus stays strictly on the active sheet. **Large-text mode, screens `< 480 px`, and `prefers-reduced-motion` switch to a clean vertical scroll.** |
| **Glass shatter** | Used **sparingly for high-meaning moments only**: (1) a **safety BLOCK** (the prescription banner cracks cleanly as the block reason focuses), (2) a **P1 emergency pre-empting the queue** (the Lobby TV / Doctor header cracks softly while the queue re-orders), (3) a **successful sign-in** (login card reveals the dashboard). | Pre-computed Voronoi shards with `clip-path` and Framer Motion; no heavy library. 600 to 850 ms, pointer-events `none` (never blocks typing/clicking), never plays during active voice capture. |

## 6.2 The 3D reception (required)

When `/reception` opens, play a **once-per-session cinematic intro (≤ 2.5 s, skippable)**: silk curtains part, the camera glides into a stylised low-poly hospital lobby (glass desk, soft chairs, doorway to the doctor's room) and settles into a **compact "Lobby view" header (≈ 240–260 px)** above the registration form. The lobby is **live data, not decoration**: each registered patient spawns a glowing **token orb** with their OP number that travels toward the doctor's door; a P1 orb pulses coral and glides ahead of the others; the orb stream colour shows queue health (green, amber, coral). Pointer parallax adds subtle depth.

- Use bare `three` + minimal `@react-three/fiber` primitives only (**avoid importing heavy helper packs like `@react-three/drei`** so the **lazy-loaded** WebGL chunk stays compact at `≤ 300 KB gzip` — hard ceiling `400 KB gzip`). Cap DPR (`[1, 1.5]`), `≤ 150` draw calls, pause render loop on hidden tab (`document.hidden`), detect GPU/WebGL context loss or low-memory devices with automatic **degrade to a crisp 2.5D CSS/SVG version**, and provide a persistent **"Calm mode"** toggle (plus honoring `prefers-reduced-motion`).
- It must **never slow data entry**: the reception form is interactive from frame 0; the 3D header sits cleanly above/below in z-order, never steals focus, collapses smoothly, and works in headless Playwright via the 2.5D/Calm fallback when software WebGL is absent.

## 6.3 Optional delight (nice to have, after everything else)

A **404 and empty-state page with real physics** (pills and capsules that fall into a jar, draggable, shake to stir; lazy-loaded `matter-js`), inspired by interactive "sinking 404" pages, with a static SVG reduced-motion fallback. Original art and code only, no copied assets.

## 6.4 Motion and performance governance

- Motion is allowed at **hero moments** (sign-in, reception intro, Care Card, safety block, emergency pre-emption, visit complete) and in **state feedback** (fields fill, cards glide between columns, tracker progress). Motion is **forbidden** on dense data-entry fields, tables, during voice capture, and for anything a user must act on quickly.
- All 4 signature effects (`Silk`, `Pour`, `BookFlip`, `GlassShatter`) and `LobbyScene` must pass **both Light and Dark WCAG 2.2 AA contrast checks** with zero flicker.
- Respect `prefers-reduced-motion` everywhere with a **designed static equivalent** (not just broken half-rendered states).
- Budgets: staff pages interactive in < 2 s on a mid laptop; Tracker `/t/:code` chunk `< 60 KB` gzip and usable on 3G; lazy-load every heavy effect (`3D`, `matter-js`); test with 4x CPU throttle; no layout shift (`CLS < 0.05`) from animation.
- Build one **motion kit** (`apps/web/src/motion/`): tokens (durations, easings), `SilkTransition`, `PourText`, `BookFlip`, `GlassShatter`, `LobbyScene`, each with a reduced-motion variant and Storybook-style demo page at `/dev/motion` (admin only).

## 6.5 Surfaces and form factors

| Surface | Requirement |
| --- | --- |
| Staff desktop | Keep responsive sidebar/drawer shell. Fix truncation (`line-clamp-2` + full tooltip), add shimmer skeletons, preserve keyboard (`Ctrl+K`, `W`, `Space`) and voice shortcuts. |
| Lobby TV | 10-foot UI (section 3.6). |
| Patient phone | Tracker (`/t/<code>`) and Medicine Hub (`/m/<code>`), 360 px wide, one-hand use, ≥ 48 px touch targets, voice-first. |
| Print | 80 mm thermal (token, slot bag labels with bundled Noto Sans Devanagari/Telugu WOFF2 fonts, receipt), A4 (prescription, kit sheet). Test print CSS in browser print preview across EN/HI/TE. |
| Accessibility | WCAG 2.2 AA (Light + Dark), colour never the only signal, `inert`/reading order on BookFlip & Tracker, focus trapping on modals, captions or visible transcripts for any audio. |

# 7. ARCHITECTURE AND SCALE (answer "will it hold at 50 hospitals?" with evidence)

- **Database:** support MongoDB replica-set multi-document transactions (approve + transition + outbox + audit) automatically when connected to a replica set, with seamless fallback to optimistic locking (`version`) + atomic `findOneAndUpdate` for single-node dev/standalone Docker Compose. Review compound indexes (`{ hospitalId: 1, assignedDoctor: 1, state: 1, score: -1 }`).
- **Realtime:** integrate optional `@socket.io/redis-adapter` activated when `REDIS_URL` is configured, falling back gracefully to single-instance Socket.IO in zero-key dev/Docker. Isolate TV and Tracker rooms cleanly on sanitised channels (`display:{hospitalId}`, `tracker:{visitId}`); Tracker falls back to 15 s polling.
- **Jobs:** worker entrypoint (`apps/api/src/worker.ts`) draining `notificationOutbox`, ETA recompute, reminders and follow-ups with idempotency keys, exponential retries, dead-letter tracking, and an Admin **"Failed / Dry-Run Messages"** inspector. Runs in-process when `WORKER_INLINE=true` (default in dev/Docker Compose).
- **Multi-tenancy:** every new collection (`notificationOutbox`, `etaSnapshots`, kit records) carries `hospitalId`; verify `assertVisitInHospital` / `hospitalId` guards across every route (Tracker, Medicine Hub, kit printing, reminders, webhooks) with negative cross-tenant tests.
- **Observability:** structured request/job logging with `requestId` correlation (`pino`), internal `/api/v1/admin/metrics` endpoint (queue depth, ETA accuracy, outbox lag, notification failures), uncaught-error reporting hook, and `/api/v1/health` reporting DB, optional Redis, worker lag, and adapter status.
- **Offline and clinic-edge mode (real Tier-2/3 clinic resilience):** keep the PWA IndexedDB offline queue and bundle Noto WOFF2 fonts locally (zero CDN reliance). Add a documented **Clinic-Edge LAN mode** (`CLINIC_EDGE_MODE=true`): local reception/node box keeps Reception, Triage, Doctor, Pharmacy, Billing, Lobby TV, and 80 mm/A4 local printing running over clinic Wi-Fi LAN while queuing external SMS/WhatsApp/ABHA/webhook sync into `notificationOutbox` until WAN reconnects.
- **Load test:** reproducible `k6` script (`scripts/load/opd-burst.js`) simulating 20 hospitals × 300 visits/day burst load (morning OPD rush). Targets: API p95 `< 300 ms`, socket broadcast `< 1 s`, Tracker p95 `< 500 ms`. Record exact hardware/environment and results in `docs/scale-report.md`.
- **Config and flags:** per-hospital `settings.features` flags enabling/disabling Turn Tracker, Kit A/B/C workflows, IVR/Reminders, and 3D Lobby individually.

# 8. SECURITY, PRIVACY, COMPLIANCE

- **Links:** Tracker (`/t/<8-char Base32>`) and Medicine Hub (`/m/<8-char Base32>`) tokens use `>= 40 bits` entropy (`Crockford Base32`), IP + token rate limits with temporary lockout after failed guesses, and end-of-day/course expiry. `/t/<code>` displays OP number + initials + ETA only (zero medical data); `/m/<code>` requires a lightweight 2nd factor (last 4 digits of patient/caregiver phone, or birth year when no phone exists) before unlocking prescriptions or pill finder. Keep existing signed `/care-card?token=...` routes backward compatible for existing workflows.
- **PII & Searchable Blind-Indexed Encryption:** encrypt `phone` and `name` at rest using versioned `AES-256-GCM` (`v1:iv:tag:ct`, KMS-ready key provider interface with dev fallback) **paired with deterministic `HMAC-SHA256` blind indexes** (`phoneHash` for normalized last-10-digit lookup & exact duplicate check, plus normalized lowercase search tokens) so Returning Patient lookup and duplicate warnings continue working cleanly without plaintext queries! Redact PII in logs and before external LLM calls (`pii-redactor.ts`). Keep `docker compose up --build` working without manual key provisioning via explicit non-prod compose defaults (`ALLOW_DEMO_SECRETS=true`).
- **Consent:** separate, versioned, revocable consents recorded at intake for OPD clinical processing, Turn/Medicine notifications, caregiver sharing, and voice reminders. Support `STOP` opt-out and DPDP export/erasure (anonymizing PII and clearing blind indexes without breaking the SHA-256 `AuditLog` hash chain).
- **Abuse & Priority-Gaming Monitor:** rate limits per IP and per tenant on Tracker, Medicine Hub, IVR, and reminder endpoints; surface an admin security alert when any clinician exceeds `> 30% P1/P2` priority upgrades across `>= 10` visits in 24 h or triggers `>= 3` overrides in a shift; maintain HMAC-SHA256 webhook verification with timestamp replay protection (`<= 5 min` window).
- **Docs, not claims:** `docs/safety-case.md` (hazard log), `docs/privacy-and-compliance.md` (updated encrypted flows & data lifecycle), `docs/regulatory-notes.md` (what applies to clinical decision-support software in India, what certification would be needed, what we have not done). Zero certification claims anywhere.

# 9. FAILURE MODES TO DESIGN FOR (seed your FMEA)

Patient has no phone or shares one; SMS delayed or blocked; patient steps out past grace period / misses turn; doctor forgets to press "end consult" / approve; emergency storm (many P1 in a row); everyone claims urgency / priority gaming; ETA is inaccurate and trust drops; TV disconnects; internet or power fails mid-OPD; second doctor or room changes mid-queue; duplicate notifications; wrong person opens a Medicine link; caregiver phone changes; thermal label prints with missing Hindi/Telugu glyphs or wrong language; thermal printer out of paper (fallback to digital Care Card / A4); bag packed into wrong slot; tablet appearance differs by batch; fractional `0.5` tablet or non-tablet syrup/inhaler prescribed; patient told "after food" but eats irregularly; high-alert drug dispensed without counselling; formulary entry unverified; voice mishears a number; voice call reaches wrong recipient; reminder fatigue / quiet hours violation; hospital changes tariff mid-day; encrypted phone/name breaks returning lookup; stale seed wait timers (`190h+`); a demo that fails on stage.

For each, the audit must state the mitigation in the product (not only in docs), or mark it as a known limit with an owner.

# 10. TESTING AND DEFINITION OF DONE

- **Unit:** `queuePolicy` (bounds, aging, bump limit), `etaEngine` (cold start, intervals, consult cap), `buildDoseSchedule` (syrups, half-tabs, midnight edge, meal notes), `computeMedicationRisk`, notification orchestrator (idempotency, fallback chain, IST quiet hours), blind-indexed PII crypto + search preservation, label layout builder (EN/HI/TE glyph/snapshot checks), pill-finder multi-match disambiguation.
- **API:** cross-tenant `404` isolation on every clinical, tracker, medicine hub, kit-print, and reminder route; RBAC for `'attendant'` and pharmacist formulary review; short-link lockout & 2FA PIN validation; outbox exactly-once delivery; atomic batch restock & FEFO deduction; audit hash-chain verification after DPDP anonymization.
- **E2E (Playwright):** register with phone + reading-help + caregiver + consent, receive `/t/<code>` Tracker link, P1 emergency pre-empts and patient sees delay reason, step-out and rejoin (`NO_SHOW` ceiling check), Pharmacy batch restock with appearance + Kit C dispense with voice teach-back + printable labels, Care Card / Medicine Hub book flip (with keyboard + Dark/Light switch), reduced-motion static variants, 3D reception Calm-mode/WebGL-degrade path, offline/LAN buffer recovery, `@axe-core/playwright` WCAG 2.2 AA sweeps across all new routes.
- **Simulation & Load:** `pnpm sim:queue` passes ≥ 80 % within P80 accuracy; `k6` load test results published cleanly in `docs/scale-report.md`.
- **Done means:** all existing (`152`+ API, `9`+ E2E) and new tests pass; `pnpm build`, `pnpm dev`, `pnpm seed`, and `docker compose up --build` (fresh clean startup) succeed; bundle chunks respect performance budgets (`Tracker < 60 KB`, `3D Lobby <= 400 KB` gzip); zero console errors; Lighthouse accessibility ≥ 90 on Tracker, Medicine Hub, Reception, TV; every Critical and High reviewer finding is closed; `docs/` contains audit, phase reviews, safety case, business case, judge Q&A, scale report, regulatory notes, failure modes; final report states **what is real, what is simulated, known limits, and the next three improvements.**

# 11. PHASES (stop and report after each; crew reviews at each gate)

| Phase | Scope | Done when |
| --- | --- | --- |
| **0** | Audit, FMEA, competitor scan, full tenant-isolation matrix, phase plan | `docs/v2-audit.md` approved by me |
| **1** | **Truth and foundations:** fix D1–D12; relative-time / `isDemoSeed` cleanup; honest telemetry toggle; 5-level priority (`P1–P5`) with confirm-and-reason & legacy aliasing; short `OP` tokens; reception phone consent, caregiver, reading help, `ageMonths`; multi-doctor seeding & cabin numbers; queue name display fix | Numbers match everywhere; all V1 + Phase 1 tests green |
| **2** | **Turn Tracker:** `queuePolicy`, `etaEngine`, `pnpm sim:queue` & Chaos Day button, `notificationOutbox` & orchestrator + simulated IVR/SMS tester, `/t/<8-char>` Tracker page, Doctor Call next / absent / idle watchdog / running late, Attendant Marshal view, TV `/display` upgrade, queue health panel | Chaos Day works live; P80 simulation ≥ 80 %; tests green |
| **3** | **Dawa Saathi:** `dosageForm`-aware schedule engine + meal notes, `computeMedicationRisk` (Kit A/B/C), batch `appearance` enum + Receive Stock Batch modal + Pack Plan, 80 mm/A4 pictogram labels with bundled Noto HI/TE WOFF2 fonts, `/m/<8-char>` Medicine & Care Hub + phone-last-4 unlock + Pill Finder, call-in IVR recovery, IST quiet-hours reminders, caregiver loop, counter voice teach-back + 7-day duplicate check, formulary verification gate | Full Kit C visit completes end to end with printable labels, audio & passing tests |
| **4** | **UI and motion:** unified Light + Dark `apps/web/src/motion/` kit, interruptible `Silk`, `Pour`, accessible `BookFlip`, non-blocking `GlassShatter`, compact bare-`three` 3D Lobby with Calm/2.5D fallback, optional `matter-js` 404/empty state, `/dev/motion` gallery, WCAG 2.2 AA & `@axe-core/playwright` sweep | Effects meet size/FPS budgets; `prefers-reduced-motion` verified |
| **5** | **Scale and hardening:** replica-set transaction support (with optimistic fallback), optional Redis Socket.IO adapter, standalone worker process (`worker.ts`), pino logs & metrics endpoint, blind-indexed field-level PII encryption (`AES-256-GCM` + `HMAC-SHA256`), clinic-edge LAN mode, priority-gaming monitor, `k6` burst load test (`docs/scale-report.md`) | `k6` targets met; `docs/scale-report.md` published; tenant/encryption tests pass |
| **6** | **Product and business layer:** <30-min Onboarding Wizard, measured-ROI calculator, multi-branch filter, Impact dashboard, `docs/safety-case.md`, `docs/business-case.md`, `docs/regulatory-notes.md`, `docs/judge-qa.md` (40+ Q&As), in-app `/known-limits` page | A new admin can configure a clinic in <30 min cleanly |
| **7** | **Red-team and polish:** all 8 reviewer lenses attack the full build; close every Critical & High finding; clean-clone Docker verification; final handover report | All checks pass; Definition of Done verified |
