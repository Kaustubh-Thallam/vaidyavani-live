# VaidyaVani: Product Brief for AI Design Tools

**How to use this file:** paste it (or upload it) at the very start of a new ChatGPT conversation, before any image prompt. Save a copy in the repo as `docs/design-refs/PRODUCT_BRIEF.md` so Antigravity reads the same context. Section 14 has a short version for tools with small input limits.

---

## 0. Instructions to the AI reading this

1. Read the whole brief. It describes a real, working software product and who uses it. Your images and designs must fit this product, these users and these places, not a generic "hospital app".
2. Before generating anything, ask me **up to 5 short questions** about anything unclear or missing. Do not guess on important points. When I answer, start.
3. Never invent features, statistics, certifications or logos. If you are unsure whether something exists in the product, ask.
4. Images must contain **no readable text and no numbers** unless I ask. Leave text areas as clean blank shapes. The software draws the real text.
5. If I attach a reference image, match its material, lighting and character style exactly.

## 1. What VaidyaVani is, in one paragraph

**VaidyaVani** (Sanskrit: *"Doctor's Voice"*) is a voice-first, paperless outpatient department (OPD) operating system for busy Indian clinics, polyclinics and nursing homes. Staff speak once, in **English, Hindi (हिन्दी), Telugu (తెలుగు) or mixed Hinglish/Tenglish**, and the system fills in the forms at every desk. All clinical safety decisions come from deterministic rules, not from AI. Patients get a live **Turn Tracker** that tells them roughly when they will be seen, and a **medicine kit and audio hub** that helps elderly and low-literacy patients take the right tablet at the right time. Tagline: **"Speak Once. Care Safely."**

It started as a hackathon project (Scaler × Wispr Flow "Build for Bharat", team *The Illusioners*) and is now being developed as a capstone, startup and product.

**It is not:** a consumer health-tracking app, a telemedicine app, a hospital-chain booking app, or an AI doctor. It never diagnoses or decides treatment. Every clinical output carries "decision support only; a clinician must approve".

## 2. Who uses it and where (the people your designs must serve)

| Person | Where and on what | What they need from the screen | Constraints |
| --- | --- | --- | --- |
| **Receptionist** | Front desk, shared Windows PC, noisy, patients in front of them | Register a patient fast by voice, see the queue, hand over a printed token slip | Pressure, interruptions, many languages |
| **Triage nurse** | Small vitals room, PC | Record BP, pulse, weight, temperature, SpO2, set urgency | Fast, minimal typing |
| **Floor marshal / attendant** | Walks the waiting hall, tablet or PC | See who is missing, recall absentees, move patients between cabins, announce delays | Always standing and moving |
| **Doctor** | Own cabin, 60 to 90 seconds per patient on busy days | See vitals and history at a glance, dictate the prescription, get calm safety alerts | Zero time to waste; alert fatigue |
| **Lab technician** | Lab counter | Enter results, see abnormal flags | Accuracy |
| **Pharmacist** | Pharmacy counter, thermal printer | Dispense the right stock, pack medicines into time-of-day bags, check the patient understood | Queue at the window |
| **Billing clerk** | Cash counter | Server-computed bill, follow-up waivers, UPI QR | Money must be right |
| **Clinic owner / admin** | Office, laptop | Setup in under 30 minutes, insights, staff accounts, honest ROI | Needs trust and numbers |
| **Patient (general)** | Mid-range Android phone, often on 4G, or no smartphone at all | Know when they will be seen, where to go, what to take | Anxious, tired, may not read well |
| **Elderly or low-literacy patient** | Keeps the envelope, may lose the tablets | Instructions that do not require reading | Vision, memory, language |
| **Caregiver / family member** | Their phone | Get the plan and missed-dose alerts | Sometimes the only smartphone owner |
| *Secondary audience* | Demo screens, pitch decks | Judges, investors and hospital owners decide in minutes whether it looks like a real product | Must look credible |

**Environment:** crowded waiting halls, wall-mounted TVs, power cuts and weak internet, 80 mm thermal receipt printers, shared computers, mid-range phones, a mix of English, Hindi and Telugu. Demo clinic: *VaidyaVani Demo Hospital*, Jubilee Hills, Hyderabad, Telangana. Cabins 1 to 3 with Dr. Kumar, Dr. Rao and Dr. Nair.

## 3. The two real problems this redesign must express

These were observed first-hand by the product owner in a hospital. The visuals should make them obvious.

**Problem 1: "I have an OP number, but I don't know when I'll be seen."**
Patients take their OP token early and then sit for hours near the doctor's room, afraid to leave for food, a washroom or a walk. Consultation length is unpredictable, emergencies and children or elders get seen sooner, and the TV only helps people standing in front of it. **Solution:** the Turn Tracker on the patient's own phone (or an SMS/WhatsApp/voice call) shows a time *range*, how many people are ahead, a kind explanation when an emergency causes a delay, and a "step out for 20 minutes / I'm here" button.

**Problem 2: "The elderly patient keeps the envelope, loses the tablets, and takes them wrong."**
The pharmacy hands over medicines in a printed envelope with tick boxes (before/after food; morning/afternoon/night). Older, often non-literate patients remember the envelope but not the medicines. If the tablets leave the envelope, they guess, which is dangerous. **Solution ("Dawa Saathi"):** instructions travel with the medicine itself, in colour-coded time-of-day bags with pictogram labels, an audio-first Medicine Hub, a tablet finder, voice reminders and caregiver alerts. Designed so that if any one item is lost, others still work.

## 4. The patient journey and the six desks

```
Register (Reception)  →  Vitals (Triage)  →  Doctor  →  [Lab]  →  Pharmacy  →  Billing  →  Done
        ↓                                                              ↓
   Turn Tracker (patient phone) + Lobby TV                  Medicine Hub, Care Card, slot bags
```

1. **Reception** `/reception`: voice intake (name, age, sex, phone, allergies, language, caregiver, reading help, chief complaint), returning-patient lookup, consent, fee estimate, token slip with QR.
2. **Triage** `/triage`: vitals and a suggested urgency level that a nurse confirms.
3. **Doctor** `/doctor`: queue, vitals, history, prescription by voice, safety alerts, call next patient, "running late" broadcast.
4. **Lab** `/lab`: pending tests, result entry, abnormal and critical flags.
5. **Pharmacy** `/pharmacy`: stock by expiry, per-batch tablet appearance, a kit level (A, B or C), a pack plan for the colour-coded bags, printing, and a spoken "teach-back" check for high-risk patients.
6. **Billing** `/billing`: itemised bill from clinic tariffs, free follow-up within 7 days, UPI QR or cash.

**Other screens:** Overview (live pipeline board), Floor Marshal `/attendant`, Patient Records `/patients`, Insights, Pilot Report, Onboarding Wizard, Outbox and simulator, Users, Settings, Audit log, Known Limits, Motion Lab.

**Patient-facing screens (public, no login):** Turn Tracker `/t/:code`, Medicine Hub `/m/:code` (4-digit PIN), Care Card `/care-card`, Lobby TV `/display`.

## 5. Key screens in more detail (what appears on each)

**Reception header (hero band at the top of `/reception`).** Shows the live waiting room: one glowing droplet per waiting patient flowing toward the doctor's door, one coral droplet for an emergency overtaking, voice rings when the receptionist is speaking. Collapsible, with a Calm mode.

**Registered-today list.** Cards with an OP number (e.g. "OP 25"), patient name, priority chip ("P2 · High"), age ("1y 6m"), waiting time.

**Turn Tracker (patient phone).** Big token number, cabin and doctor, time-window pill, a glass vessel that fills as the turn nears, a 7-step journey bar (Registered, Vitals, Doctor, Lab, Pharmacy, Billing, Done), a warm delay banner, large "Step out 10/20 min" and "I'm here" buttons, a "Why am I in this order?" explainer, language switch (EN/हिन्दी/తెలుగు), Large Text toggle. **No names, no medical data.**

**Medicine Hub (patient phone).** A 4-digit PIN screen with a 5-attempt lockout. Then three big cards: **Morning** (turmeric, sun), **Afternoon** (amber, noon sun), **Night** (indigo, moon). Each shows tablet pictures, a plate icon (empty plate with a clock = before food; plate with food = after food), a large "Listen" button and a "Taken" button. Also "Which tablet is this?" (pick shape and colour; only matches the patient's own prescription), past records, follow-up calendar.

**Care Card.** A bilingual visit summary, intended to feel like a prescription book. Pages: Summary, Medicine schedule, Follow-up visit, Quick check ("did everything make sense?").

**Lobby TV.** Dark mode, readable from 8 metres. "Now serving" cards (OP number, two-letter initials, cabin or counter, priority tag) and "Next in queue" rows with time windows. Calm banner for emergencies and doctor delays. A QR code to open the Turn Tracker. **No full names or medical info ever.**

**Printables.** 80 mm thermal token slip (with QR), 80 mm slot-bag labels, A4 prescription.

**Doctor desk.** Left: patient queue with priority stripes and vitals chips. Right: vitals, voice console, medication table, lab orders, previous visits with a "Repeat Rx" button. A blocked prescription shows a calm coral guardrail card above the row with "replace" or "clinical override with a reason".

**Staff Overview.** Queue-health strip (waiting, oldest wait, P1 active, delays), KPI cards, an 8-column live pipeline board.

## 6. Vocabulary (so you use the right words)

| Term | Meaning |
| --- | --- |
| **OP number / token** | Short daily number a patient gets at reception, e.g. "OP 23". |
| **UHID** | Unique patient ID, format `VV-XXXXXX`. |
| **Priority P1 to P5** | P1 Critical, P2 High, P3 Moderate (default), P4 Low, P5 Planning. Emergencies (P1) go first. |
| **Turn Tracker** | The public live "where am I in the queue" page and messages. |
| **Wispr Flow / Voice Console** | The dictation system: press `W`, speak once, fields fill with per-field confidence. |
| **Safety block** | The system refuses an unsafe prescription (allergy, child dose, max dose) until fixed or overridden with a reason. |
| **Dawa Saathi** ("medicine companion") | The medicine-safety system for patients. |
| **Kit A / B / C** | Risk tiers: A standard; B colour-coded slot bags plus voice notes; C adds mandatory teach-back, voice-call reminders and caregiver alerts. |
| **Slot bags** | Zip bags per time of day (morning, afternoon, night, only-if-needed) with pictogram labels. |
| **Teach-back** | The pharmacist asks the patient to say, in their own words, when they will take each medicine. |
| **Pill Finder** | "Which tablet is this?" tool, limited to the patient's own prescription. |
| **Care Card** | The bilingual summary a patient receives after the visit. |
| **Chaos Day** | A demo button that injects an emergency and a delayed doctor to show the system reacting live. |
| **Clinic-Edge mode** | The clinic keeps working on its own local network if the internet drops. |

## 7. Brand and emotional goals

- **Name meaning:** Vaidya = traditional physician; Vani = voice.
- **Feeling:** calm, trustworthy, warm, unhurried, Indian, human. Technology that gets out of the way. The opposite of the stressful, paper-heavy clinic.
- **Tone of copy:** kind, short, plain words. Never blame the patient. Explain delays honestly.
- **Never:** cold blue "clinical" gradients, neon, stock-photo doctors with stethoscopes, cartoon mascots, scary red warnings, crowded dashboards, fake certification badges.

## 8. Current visual identity and what is wrong with it

**Today:** cream background (`#FFFCE8`), forest green (`#0B4F44`), Fraunces serif headings, Inter UI text, rounded white cards, light and dark themes.

**Problems (confirmed in screenshots):** looks like a generic admin template; yellow-tinted inputs inside white cards feel disabled; the "3D lobby" is plain grey boxes and spheres; the effects look like demos; a heavy scrollbar sits in the sidebar; some stat tiles show "0".

**Decided direction:** *Warm Studio 3D*: smooth matte clay-like 3D miniatures, soft rounded forms, bright diffused daylight, alabaster and white surfaces, forest teal accents, luminous mint voice glow. A friendly Indian clinic coordinator character appears on **three** hero surfaces only (Reception, Login, empty states). Everything else uses objects, materials and flat UI.

**Palette:**

| Role | Light | Dark |
| --- | --- | --- |
| Canvas | `#FBF9F1` | `#0D1815` |
| Card | `#FFFFFF` (border `#EAE4D3`) | `#142420` (border `#233B34`) |
| Primary teal | `#0B4F44` | `#5FD4C0` |
| Voice mint | `#14B89A` | `#2DD4BF` |
| Morning (sun) | `#F59E0B` | `#FBBF24` |
| Afternoon (noon) | `#EA580C` | `#FB923C` |
| Night (moon) | `#4F46E5` | `#A5B4FC` |
| Emergency P1 | `#DC2626` | `#F87171` |

Rule: slot colours only appear together with a sun, noon or moon icon. Priority never relies on colour alone (stripe plus text).

**Brand motif:** a **droplet** is a patient token; **ripples** are voice; the queue is a **stream of droplets**; medicine slots are **vials of liquid** in three colours; an emergency is a **coral droplet** that cuts ahead.

## 9. Motion effects requested (and where each belongs)

| Effect | Where | Why | Limits |
| --- | --- | --- | --- |
| **Silk page** | Sign-in success; first open of patient pages (Tracker, Medicine Hub, Care Card) | Marks "entering a calm world" | Not between staff desks; 520 ms; never blocks input |
| **Pour scroll-follow text** | Care Card and Medicine Hub: a glass "dose river" and filled headings that follow scrolling through Morning, Afternoon, Night; Tracker vessel fills with progress | Shows time of day and progress | Text stays readable at every point |
| **Book flip** | Care Card on desktop (two-page prescription book) | Makes the card feel like a real prescription book | Plain vertical cards for large text, small screens, Calm mode |
| **Glass shatter** | Only sign-in success and a P1 emergency appearing on the Reception header and TV banner | A rare, meaningful moment | Never over clinical data; never during voice capture |
| **Voice ripple** | Any voice console while listening | Shows the system is listening, then fields fill | Only there |
| **Droplet queue stream** | Reception header, TV, Tracker | Shows the queue as flow | Pauses in Calm mode |

Staff desks (Triage, Doctor, Lab, Pharmacy, Billing) stay calm and fast: no decorative motion near data entry. Every effect needs a designed still alternative for reduced-motion and Calm mode.

## 10. Technical constraints designers must respect

- Web app: React, TypeScript, Tailwind, Framer Motion. Light and dark themes. WCAG 2.2 AA, Lighthouse Accessibility 100 on key pages.
- Patient pages must be light: the Tracker and Medicine Hub code is under 60 KB gzip; images lazy-loaded and small.
- Images are **layers**, not full-page backgrounds: separated background and foreground so the code can add parallax and live overlays.
- Mid-range Android phones and old clinic PCs; some clinics offline. No heavy 3D engine, no video dependency.
- Indic scripts (Devanagari, Telugu) must look good and not be cut off; allow 30 to 40 percent longer text than English.
- Touch targets at least 44 px; large-text mode must not break layouts.

## 11. What is real, what is simulated (do not misrepresent)

**Real:** the six-desk workflow, deterministic safety rules, queue ordering and time-window estimates, medicine kits and PIN-protected hub, encryption of patient phone numbers, audit trail, multi-branch setup, Lobby TV, Care Card, tests.
**Simulated by default:** SMS, WhatsApp and voice-call sending, ABHA health-ID linking, UPI payment settlement. All demo patients and the formulary are synthetic.
**Not done:** no medical-device or government certification, no clinical trial. Do not show badges or claims of any approval, accuracy percentage or "AI diagnosis".

## 12. Realistic sample content (for mockups where text is allowed)

- Hospital: *VaidyaVani Demo Hospital*. Doctors: Dr. Kumar (Cabin 1), Dr. Rao (Cabin 2), Dr. Nair (Cabin 3).
- Tokens: OP 11, OP 15, OP 23, OP 25. Priority chips: P1 Critical, P2 High, P3 Moderate.
- Patients (synthetic): Bhavana Joshi 30 F; Maheshwari P 45 F; Baby Aarav Reddy 1 y 6 m M.
- Voice example: "Rahul Sharma, age 42, male, phone nine eight seven six five four three two one zero, allergic to penicillin, fever for 3 days."
- Medicines: Paracetamol 500 mg, Azithromycin 500 mg, paracetamol syrup, salbutamol inhaler.
- Fees: consultation ₹300, triage ₹50, lab ₹150, free follow-up within 7 days.
- Time windows: "about 11:40 to 12:10".
- Languages: English, हिन्दी, తెలుగు.

## 13. Do and don't (for images)

**Do:** modern Indian clinic details (warm wood, plants, light, cotton, subtle regional touches); diverse, respectful, realistic-looking staff; calm empty space for overlays; objects with soft shadows; consistent character and lighting.
**Don't:** readable text or numbers inside images; logos or brand names; watermarks; real people's faces; exaggerated or caricatured features; blood, sparks, red flashing alarms; Western hospital clichés; sad or sick patients as a visual hook; cluttered scenes.

## 14. Short version (paste into tools with small limits)

> VaidyaVani is a voice-first, paperless OPD operating system for Indian clinics. Staff speak once in English, Hindi or Telugu and forms fill at six desks (Reception, Triage, Doctor, Lab, Pharmacy, Billing). Safety checks are deterministic, not AI. Patients get a live Turn Tracker on their phone (time range, step-out button, kind delay explanations) and a medicine system for elderly and low-literacy patients (colour-coded Morning/Afternoon/Night bags, pictogram labels, audio hub, PIN-protected, tablet finder). Users: receptionists, nurses, doctors with 60 to 90 seconds per patient, pharmacists, clinic owners, anxious patients, elderly patients, caregivers. Environment: crowded Indian waiting halls, mid-range Android phones, wall TVs, 80 mm thermal printers, weak internet. Brand: calm, warm, trustworthy, Indian, human; tagline "Speak Once. Care Safely." Style: Warm Studio 3D clay miniatures, alabaster and white surfaces, forest teal #0B4F44, mint #14B89A, with morning #F59E0B, afternoon #EA580C, night #4F46E5, emergency #DC2626. A friendly Indian clinic coordinator character appears on Reception, Login and empty states only. Motif: droplet = patient token, ripples = voice. No readable text or numbers inside images, no logos or watermarks, no stock-doctor clichés, no cold blue gradients. Ask me up to 5 questions before generating.

## 15. Things the team still needs to decide (answer these when the AI asks)

1. Final logo or wordmark (currently text only).
2. Character name, age and look, once the reference sheet is approved.
3. Whether the Hindi and Telugu screens should show a regional visual cue (for example a Telangana-specific detail in the Telugu variant).
4. Whether to show a second character (for example a patient) anywhere beyond the three hero surfaces.
