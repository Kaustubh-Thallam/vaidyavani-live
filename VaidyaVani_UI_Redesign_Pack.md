# VaidyaVani UI Redesign Pack

Contents: (A) why the current UI fails, (B) the workflow, (C) the design bible, (D) image prompts for ChatGPT, (E) motion specs, (F) the Phase 8 prompt for Antigravity.

---

## A. Why the current UI looks weak (from your screenshots)

| Problem | Where you can see it | Fix |
| --- | --- | --- |
| It is a generic admin dashboard: cream cards, green buttons, same layout everywhere. No visual identity. | Overview, Pilot report, Settings, Outbox | One brand idea used consistently (section C). |
| The "3D reception" is grey boxes and balls on a flat beige plane. It looks like a placeholder, not a lobby. | Reception "Live Lobby View" | Replace with a **designed illustrated lobby** (section D, prompt 2). Primitive 3D shapes will never look good without real modelled assets. |
| The animations are demonstrated in a "Motion Lab" but are not part of a designed experience. Pour is a faint tint, BookFlip looks like tabs. | /dev/motion, Care Card | Each effect gets a storyboard and a specific job (sections D and E). |
| Effects are spread everywhere or nowhere. Nothing feels like a hero moment. | whole app | Three tiers: hero surfaces get full art, patient pages get warm polish, staff screens stay calm and fast. |
| Minor craft issues | TV shows initials like "A. K. ( C. D." (name parsing bug); "~0m" and "0" stat tiles look empty; legacy Care Card URL still shows a long token | List in F.5 for the tool to fix. |

I could not see the `/t/:code` Tracker or `/m/:code` Medicine Hub screens. Send screenshots of those before you finalise prompts 8 and 9.

## B. Workflow (what to do, in order)

1. **Generate the style anchor first** (prompt 1). Do not continue until you love it. Every later prompt reuses it, which keeps all images consistent.
2. **Generate the key frames** (prompts 2 to 13) in the same ChatGPT conversation, attaching the style anchor each time. Ask for 3 variations of each, pick the best.
3. **Be realistic about "animated images".** ChatGPT image generation makes still pictures, not working animation. For motion, ask for **storyboard strips** (4 frames on one sheet), as the prompts below do. The coding tool plays between the frames using the timings in section E.
4. **Save everything into the repo** at `docs/design-refs/` with the file names given in each prompt, plus `docs/design-refs/DESIGN_BIBLE.md` (section C).
5. **Run the Phase 8 prompt** (section F) in Antigravity. It reads the images, builds, takes screenshots, compares to the references and repeats up to 3 rounds.
6. **For the illustrated lobby and any looping character or droplet animation, use Rive or Lottie** (vector animation formats) instead of hand-coded 3D. The coding tool can embed them. If you cannot author one, use the layered-parallax version described in prompt 2 and the Phase 8 prompt.
7. Judge each result by looking at it on your screen, not by the tool's report. If it does not match the reference, send the reference and a screenshot back and say "close the gap on X".

Honest limit: AI-generated reference images set the *look*. They will not give you pixel-perfect code. Expect to iterate.

## C. Design bible (save as `docs/design-refs/DESIGN_BIBLE.md`)

**Concept: "Modern Vaidya".** A warm, editorial, tactile healthcare product that feels Indian and human, not cold and clinical. *Vaidya* is the traditional physician, *Vani* is voice.

**One recurring motif ties every effect together: the droplet and the ripple.**

- A patient token is a **droplet**.
- A voice capture is **concentric ripples** that settle into the filled form fields.
- The queue is a **stream of droplets** moving toward the doctor's door and filling a vessel.
- Medicine slots (Morning, Afternoon, Night) are **liquid in a glass vial** at three fill levels and three colours.
- Emergencies (P1) are a **coral droplet that cuts the stream**.

**Materials:** handloom **silk** (visible weave and soft sheen), **frosted glass** (thin bright edge, soft blur), **liquid** (gentle caustics, meniscus), **cream paper** (subtle grain, like a prescription pad).

**Palette** (keep the existing tokens, add two):

| Role | Light | Dark |
| --- | --- | --- |
| Paper | `#FFFCE8` | `#0F1A17` |
| Ink | `#17201D` | `#EAF6F2` |
| Primary forest | `#0B4F44` | `#5FD4C0` |
| Morning (new) | turmeric `#E8A317` | `#F2C14E` |
| Afternoon | amber/orange `#E07B39` | `#F29A5B` |
| Night (new) | lilac-indigo `#4B3F9E` | `#B7ADF5` |
| Emergency | coral `#E5533D` | `#FF7A66` |

**Type:** Fraunces (display, headings), Inter (UI), Noto Sans Devanagari and Telugu for local scripts. Large, calm headings; generous spacing.

**Motion personality:** unhurried, liquid, soft. Ease-out curves, no bounce, no spin. Nothing moves faster than 700 ms unless it is a real alarm.

**Three tiers of effort:**

| Tier | Surfaces | Level |
| --- | --- | --- |
| 1 Hero | Login, Reception lobby header, Care Card book, Tracker, Medicine Hub, Lobby TV | Full art and motion |
| 2 Patient and family pages | Tracker, Medicine Hub details | Warm, large type, simple motion |
| 3 Staff work screens | Triage, Doctor, Lab, Pharmacy, Billing, Insights, Settings | Calm, fast, dense. Subtle texture and refined spacing only. No decorative motion near data entry. |

---

## D. Image prompts for ChatGPT

**How to use:** open one new ChatGPT conversation. Paste prompt 1. When you are happy, attach that image to every later prompt and add the line *"Use the attached style tile for exact palette, materials and mood."* Always ask for **no readable text except the words I give you**, because image tools garble text. Real text comes from code.

**Style anchor (paste into every prompt):**

> Visual language: "Modern Vaidya", a warm editorial Indian healthcare product. Cream paper background (#FFFCE8), deep forest green (#0B4F44) primary, mint (#5FD4C0) glow, turmeric (#E8A317) morning accent, amber (#E07B39) afternoon, lilac-indigo (#4B3F9E) night, coral (#E5533D) for emergencies. Materials: handloom silk with visible weave and soft sheen, frosted glass with a thin bright edge highlight, liquid with gentle caustics and meniscus, cream paper with fine grain. Soft top-left light, long soft shadows. Serif display typography (Fraunces-like) paired with clean sans (Inter-like). Recurring motif: a water droplet represents a patient token; concentric ripples represent voice. Avoid: stock-photo doctors, stethoscope clichés, cold blue clinical gradients, neon, cartoon mascots, clutter, garbled text, logos.

### Prompt 1: Style tile (generate first) → `docs/design-refs/01-style-tile.png`

> Create a 16:9 UI style tile for a healthcare product called VaidyaVani. [Style anchor]. Show, on one board: the colour palette as large soft swatches; a headline "Speak Once. Care Safely." in the serif display font; a primary button, a secondary button and a P1 coral emergency chip; a frosted-glass card; a swatch of silk fabric; a glass vial filled with turmeric liquid, one with amber, one with indigo; a droplet with concentric ripples; a sheet of cream prescription paper with a small "Rx" stamp. Calm, premium, lots of breathing room. No other text.

### Prompt 2: Reception lobby hero (replaces the grey 3D boxes) → `02-reception-lobby.png`

Where it goes: a header band (about 1400 × 260 px) at the top of `/reception`, above the registration form.

> Create a wide 5:1 illustrated 2.5D isometric hospital reception lobby scene, painterly vector style. [Style anchor]. Elements, left to right: a curved cream-and-forest-green reception desk with a glass top and a small soft lamp; a row of waiting chairs; a glowing mint stream (a path made of small droplets) flowing from the desk across the floor toward a tall arched doctor's door on the right with a warm light. On the stream are 5 droplets of different sizes (patient tokens), one coral droplet slightly ahead of the others (an emergency). Layered depth: foreground plant leaves with soft blur, mid-ground furniture, background wall with silk curtains in forest green. Soft floor reflections. No people, no text, no logos. Compose it so the foreground, mid-ground and background could be split into separate layers for parallax.

Hand-off: this is built as layered SVG or Rive with a gentle parallax and live droplets driven by the queue. Do not rebuild it as boxes in three.js.

### Prompt 3: Login hero with silk and glass → `03-login-hero.png`

> Create a 16:9 hero image for a sign-in screen. [Style anchor]. A flowing sheet of forest-green handloom silk with visible weave and soft highlights fills the background in slow waves, fading into cream at the bottom. In the centre-right, a frosted-glass panel with a thin bright edge, empty inside (leave space for a form). A single mint droplet with ripples floats above the panel. Elegant, quiet, premium. No text.

### Prompt 4: Silk page transition storyboard → `04-silk-transition.png`

> Create a storyboard sheet of 4 frames in a single row, each 16:9. [Style anchor]. It shows a page transition in a web app: Frame 1: a plain cream dashboard page. Frame 2: a sheet of forest-green silk sweeps in diagonally from the bottom-left, with visible weave and a bright specular sheen along the fold. Frame 3: the silk covers the screen, rippling. Frame 4: the silk lifts away toward the top-right, revealing a new cream page. Same camera, same framing in all four. No text.

### Prompt 5: Glass shatter storyboard → `05-glass-shatter.png`

> Create a storyboard sheet of 4 frames in a single row, each 16:9. [Style anchor]. A frosted-glass panel on a dark forest-green background shatters. Frame 1: intact glass with a small bright impact point at the centre. Frame 2: radial hairline cracks spread from the impact point. Frame 3: the glass breaks into triangular shards that begin to separate and tilt, with soft blur on the edges. Frame 4: the shards have fallen away, revealing a clean calm dashboard behind. Elegant, not violent, no sparks, no blood-red. No text.

### Prompt 6: Pour scroll-follow storyboard (Care Card, Morning → Night) → `06-pour-scroll.png`

> Create a mobile UI storyboard of 4 phone screens side by side (9:19.5 each) showing one scrolling page. [Style anchor]. A tall thin glass tube runs down the left edge of the page like a progress river. As the user scrolls, liquid fills the tube: Screen 1 (top of page, heading "Morning"): the tube has a little turmeric liquid at the top. Screen 2: more liquid, now amber, heading "Afternoon". Screen 3: indigo liquid, heading "Night". Screen 4: the tube is full and calm, a gentle "all done" mark. Each heading is large serif; the heading letters themselves are softly filled by the same coloured liquid up to the scroll level, with a wave edge, while staying fully readable. Next to each heading, a glass vial icon with the matching liquid colour and a clear sun, noon-sun or moon icon. No other text.

### Prompt 7: Care Card as a real book → `07-book-spread.png` and `07b-book-flip.png`

> Create a 16:9 image of an open prescription book viewed slightly from above on a cream desk. [Style anchor]. Cream paper pages with fine grain and very faint ruled lines, a deep forest-green cloth spine with a gold-pressed "Rx". The left page has three large pictograms in a column (a sun, a noon sun, a moon) each above a glass vial of matching coloured liquid. The right page has soft blank lines where text would go. Page thickness visible at the edges, soft shadow in the gutter. No readable text.

> Second image: the same book mid page-turn, the right page lifted and curling with realistic curved shading and a soft cast shadow, 16:9.

### Prompt 8: Turn Tracker (patient phone) → `08-tracker-phone.png`

> Create a sheet showing three phone screens side by side (9:19.5), mobile app for patients waiting in a hospital. [Style anchor]. Hero element on each: a large drinking glass (steel-rim, clear) filling with mint liquid as the patient's turn approaches: Screen 1 glass about 20 percent full, Screen 2 about 65 percent, Screen 3 full with a gentle glow and a ripple. Above the glass, a very large token number, a short line for the estimated time window, and a calm row of five small journey dots below. Screen 2 has a soft coral-tinted banner for an emergency delay explaining the new estimate, in kind wording. Big touch targets, large type, lots of white space, trustworthy and calm. Use placeholder text only (lorem-style short words).

### Prompt 9: Medicine Hub (patient phone, low-literacy first) → `09-medicine-hub.png`

> Create 3 phone screens side by side (9:19.5). [Style anchor]. A medicine schedule app for elderly users who cannot read. Screen 1: a PIN entry with four big round dots and a big friendly number pad. Screen 2: three huge cards stacked, Morning (turmeric, sun icon), Afternoon (amber, noon icon), Night (indigo, moon icon), each with a row of illustrated tablets (round white, oval yellow, capsule half-pink) and a clear picture of a plate (empty plate with a clock for before food, plate with food for after food), plus a very large round "Listen" speaker button. Screen 3: "Which tablet is this?" with a grid of pill shapes and colours to tap. High contrast, thick shapes, almost no text, colour never the only signal (every card also has an icon). Placeholder text only.

### Prompt 10: Lobby TV (10-foot UI) → `10-lobby-tv.png`

> Create a 16:9 television display for a hospital waiting room, designed to be read from 8 metres. [Style anchor], dark mode (deep green #0F1A17 background). Left 60 percent: "Now serving" with four large cards, each with a huge token number in mint, a small cabin name, and a priority chip. Right 40 percent: a vertical list of the next six tokens with estimated time windows. Top: a calm amber banner for an emergency in progress. Bottom right: a QR code placeholder with a droplet in the middle. A slim stream of droplets flows along the bottom edge, one coral. Very large type, strong contrast, uncluttered. Placeholder text only.

### Prompt 11: Physical medicine kit (slot bags and labels) → `11-slot-bags.png`

> Create a clean product photograph style image (4:3) on a cream surface, soft daylight. Three zip bags side by side: a turmeric-yellow bag with a printed sun icon, an orange bag with a noon-sun icon, an indigo bag with a moon icon. Each bag has a white thermal label (80 mm wide) with a large icon, three rows of tablet pictograms, a food pictogram (plate), a QR code and a number "1". A grey fourth bag marked with a question-mark icon for "only if needed". Tablet strips partly visible inside. No readable text, no brand names.

### Prompt 12: Staff Overview, redesigned (Tier 3) → `12-staff-overview.png`

> Create a 16:9 desktop dashboard UI for hospital staff. [Style anchor]. Calm and dense but airy. A left sidebar in cream with simple line icons and a small droplet logo. Main area: a greeting, then a wide "Queue health" band shown as a horizontal stream of droplets flowing left to right toward a doorway icon, with a coral droplet cutting ahead, plus six small stat tiles beneath it with large serif numbers. Below, a "Live pipeline" as a quiet kanban of soft rounded cards. Subtle paper grain, no gradients on data tiles, thin 1 px borders. Placeholder text only.

### Prompt 13: Empty, 404 and loading states → `13-empty-states.png`

> Create a sheet of 6 small illustrations on cream (3 × 2 grid). [Style anchor]. 1: a pill jar with pills falling in (404). 2: an empty glass vial (no patients yet). 3: a silk ribbon being threaded (loading). 4: a droplet with a ripple (voice listening). 5: a closed book with a Rx stamp (no records). 6: a quiet teacup (all caught up). Consistent line weight, soft fills, no text.

---

## E. Motion specs (give these to the coding tool)

| Effect | Job | Trigger | Timing and easing | Fallback |
| --- | --- | --- | --- | --- |
| **Silk** | Mark a change of "world" | Login success, first open of a patient page. **Not** between every staff desk (use a 150 ms fade-slide there) | 520 ms in, 320 ms hold, 420 ms out. Ease-out. A woven silk sheet with moving specular highlight, diagonal sweep. | Static gradient wipe 200 ms |
| **Glass shatter** | Mark something that truly matters | Safety BLOCK, P1 emergency appears, successful sign-in | 0 to 120 ms radial cracks from the impact point; 120 to 760 ms shards separate, tilt up to 12°, fall and blur; reveals content under. Never during voice capture. Non-blocking. | Crack lines fade, no shards |
| **Pour** | Show time of day and progress | Scroll on Care Card and Medicine Hub; Tracker glass fills with queue progress | Liquid level = scroll progress (0 to 1) with eased follow (150 ms lag), wave amplitude 4 px, colour interpolates turmeric → amber → indigo. Headings are filled by liquid via SVG mask, text always passes contrast. | Static coloured band |
| **Book flip** | Make the Care Card feel like a prescription book | Tap, swipe, arrow keys | 620 ms page turn, ease-in-out, page curl with moving shadow, spine shading, visible page thickness. | Vertical scroll in large-text, small screens, Calm mode, reduced motion |
| **Voice ripple** | Show listening | While capturing | Concentric rings expand from the mic at 1.2 s intervals, ring opacity 0.4 → 0; on extraction, droplets travel into each filled field (300 ms stagger) | Static mic glow |
| **Token droplet stream** | Show the queue as flow | Reception header, Overview, TV, Tracker | New droplet enters at the desk (400 ms), moves along the path at a rate proportional to queue pace; P1 droplet pulses coral and overtakes with a gentle arc | Static droplets with numbers |

Global rules: honour `prefers-reduced-motion` and the in-app Calm mode with a *designed* still equivalent; pause when the tab is hidden; frame budget 16 ms; no decorative motion on forms, tables or while a user is typing or dictating.

---

## F. Phase 8 prompt for Antigravity (paste after saving the images)

```
Read SPEC_V2.md, README.md, docs/design-refs/DESIGN_BIBLE.md and every image in docs/design-refs/. This is Phase 8: UI Redesign. Do not change business logic, APIs, data models or permissions. Keep all existing tests green; update selectors only where the DOM changes and say so.

GOAL
The current UI looks generic and the animations look like demos. Rebuild the look and feel so the app matches the reference images and the design bible: "Modern Vaidya", with the droplet and ripple motif, silk, frosted glass, liquid and paper.

TIERS (do them in this order; stop and report after each)
Tier 1 Hero: Login (03), Reception lobby header (02), Care Card book (07), Lobby TV (10).
Tier 2 Patient pages: Tracker (08), Medicine Hub (09), slot-bag print views (11), empty/404 states (13).
Tier 3 Staff screens: Overview, Triage, Doctor, Lab, Pharmacy, Billing, Insights, Pilot report, Settings, Outbox (12). Calm refinement only: spacing, typography, paper grain, thin borders, iconography, consistent cards. No decorative motion near data entry.

RULES
1. Extract design tokens from the images into the existing Tailwind/CSS tokens (colours, radii, shadows, type scale, spacing). Add the Morning/Night colours. Do not hard-code colours in components.
2. Replace the primitive three.js LobbyScene with the illustrated lobby from reference 02. Build it as layered SVG with parallax, or Rive/Lottie if I supply a file. Droplets are driven by live queue data (existing Socket.IO events): one droplet per waiting visit, P1 coral overtaking, speed from the ETA engine. Remove the three dependency if it becomes unused and report the bundle change. Keep Calm mode and a static fallback.
3. Implement the motion exactly as in section E of the redesign pack (timings, triggers, fallbacks). Silk only on login and first open of patient pages; staff desk changes use a 150 ms fade-slide.
4. Care Card becomes a real book per reference 07: spine, page thickness, curl, shading, 620 ms turn. Keep keyboard, swipe, inert on hidden pages, vertical fallback for large text, small screens, Calm mode and reduced motion.
5. Pour: a vertical glass-tube river along the left of the Care Card and Medicine Hub that fills with scroll in the three time-of-day colours; headings are liquid-filled via SVG mask with contrast kept AA. Tracker uses the filling glass from reference 08.
6. Voice ripple on every voice console: rings while listening, droplets travel into the fields on extraction.
7. Lobby TV per reference 10: tokens readable from 8 m, droplet stream along the bottom, calm emergency banner.
8. Fix: TV/queue initials like "A. K. ( C. D." (parse names safely, strip parentheticals), empty-looking "0" and "~0m" stat tiles (show an honest empty state with guidance), long JWT in the legacy care-card URL (redirect to the short /m/:code flow where possible).
9. Performance and accessibility: Tracker and Medicine Hub keep their gzip budgets; WCAG 2.2 AA in Light and Dark; reduced-motion and Calm mode always have a designed static state; no layout shift from animation; pause animation when the tab is hidden.
10. No fake data, no new claims in the UI text.

LOOP (mandatory)
After each tier: run the app, take Playwright screenshots of every changed screen at 1440 px desktop and 390 px mobile in Light and Dark, put them in docs/design-refs/results/tier-N/, and compare each against its reference image. Write docs/design-refs/results/tier-N/gap-list.md listing every visible difference (layout, colour, type, material, motion). Fix the gaps. Repeat up to 3 rounds, then report what still differs. Run pnpm build, lint, test and playwright before reporting.

Start with Tier 1 only.
```

---

## G. If results still disappoint

- Send the tool the **reference image plus your screenshot of the result** with: "Match reference at this region; list what differs first, then fix."
- Fix one screen at a time. "Make the whole app beautiful" will not work.
- Consider a design-first step in a tool built for it (Figma, or an AI UI generator) for the Tier 1 screens, then give the exported frames to Antigravity as references. Dedicated design tools handle layout and spacing better than image generators.
- If a real 3D lobby is a must, it needs an actual modelled asset (a GLB from a designer or a 3D tool). Without one, the illustrated parallax version will look better.
