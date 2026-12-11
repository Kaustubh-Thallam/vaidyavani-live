# Phase 4 Crew Review — UI and Motion (Motion Artistry & Polish)

**Phase:** Phase 4 (Unified Light + Dark motion kit, `SilkTransition` / `SilkHeroReveal`, `PourText`, accessible 4-page `BookFlip` with `inert` + arrow keys + compact fallback, sparse Voronoi `GlassShatter` suppressed during voice capture, bare-`three` 3D Reception `LobbyScene` with automatic 2.5D fallback, lazy `matter-js` 404 `PillJarPhysics`, admin `/dev/motion` gallery, modal focus trapping, persistent Calm Mode, and Light/Dark WCAG 2.2 AA polish)  
**Target Workspace:** `c:\Users\pydir\OneDrive\Desktop\vaidyavaniR`  
**Audit Reference:** [docs/v2-audit.md](../v2-audit.md) | **Prior Reviews:** [phase-1.md](./phase-1.md) · [phase-2.md](./phase-2.md) · [phase-3.md](./phase-3.md)

> [!NOTE]
> Phase 4 verification is **complete** after final code edits:
> - `pnpm build`: **0 errors** across `@vaidyavani/shared`, `@vaidyavani/api`, and `@vaidyavani/web`; lazy-loaded chunk sizes well within budgets: [TrackerPage.tsx](../../apps/web/src/pages/TrackerPage.tsx) **`17.98 kB` (`5.97 kB` gzip)**, [MedicineHubPage.tsx](../../apps/web/src/pages/MedicineHubPage.tsx) **`18.73 kB` (`6.32 kB` gzip)**, [BookFlip.tsx](../../apps/web/src/motion/BookFlip.tsx) **`5.61 kB` (`1.96 kB` gzip)**, [PillJarPhysics.tsx](../../apps/web/src/motion/PillJarPhysics.tsx) **`89.07 kB` (`28.95 kB` gzip)**, and bare-`three` [LobbyScene.tsx](../../apps/web/src/motion/LobbyScene.tsx) **`530.74 kB` (`133.38 kB` gzip, `<= 300 KB` budget)**.
> - `pnpm lint -- --quiet`: **0 errors** across all `.ts` / `.tsx` workspace files.
> - `pnpm sim:queue`: **PASS — `81%`** (`94/116` simulated patients called within `P80`; `meanAbsErrorMin: 6`).
> - `pnpm test` (Vitest): **2/2 shared files (`10/10` tests)** + **11/11 API files (`167/167` tests)** passed.
> - `pnpm exec playwright test`: **13/13 E2E & WCAG 2.2 AA Axe tests passed (`4.4m`)**, including Test 13 covering non-admin `403` guard on `/dev/motion`, Reception `LobbyScene` fallback & Collapse/Show & persistent Calm Mode without blocking intake fields, Light + Dark `@axe-core/playwright` on `/reception`, `/dev/motion`, `/care-card/:token`, `/m/:code`, and `/nonexistent-route-404`, desktop 4-page `BookFlip` tab/arrow navigation and vertical switch, 404 physics pill jar, OS `prefers-reduced-motion: reduce` fallback verification, and zero `pageerror`s.
> - `pnpm seed`: Cleanly seeded `10` demo accounts (`Demo@1234`), `42` formulary items, and `26` synthetic EN/HI/TE visits.
>
> Ready for user sign-off (`"go"`) before starting **Phase 5 (Hardening, Scale, Performance & Privacy)**.

---

## 1. Hospital Owner

- **What I checked:** Reception intake throughput, zero-blocking arrival transitions, bundle weight on low-end clinic tablets, and persistent low-motion preference per staff browser.
- **What is broken or weak (remaining post-Phase 4):**
  - Production multi-instance scaling (`Socket.IO` Redis adapter, cursor pagination, Prometheus `/metrics`, webhook replay window, and AES-256-GCM PII encryption) remains scheduled in Phase 5.
- **What I fixed (Phase 4):**
  - Integrated lazy-loaded [LobbyScene.tsx](../../apps/web/src/motion/LobbyScene.tsx) (`133.38 kB` gzip) cleanly above the 3-column desk grid in [ReceptionPage.tsx](../../apps/web/src/pages/ReceptionPage.tsx) with a pointer-non-blocking once-per-session silk curtain intro (`1.8 s`), `Collapse` / `Show lobby` button, and a persistent **Calm mode** (`localStorage` `vv-calm-mode`) toggle shared across [LobbyScene.tsx](../../apps/web/src/motion/LobbyScene.tsx) and [Sidebar.tsx](../../apps/web/src/components/Sidebar.tsx).
  - Stabilized orb props and WebGL lifecycle so typing in intake inputs never blocks or resets form entry and pauses animation frames automatically when `document.hidden` is true.

## 2. Doctor

- **What I checked:** Preservation of dictation focus during Wispr Flow multi-field entry, P1 queue visibility, clinical safety alert legibility, and longitudinal patient timeline readability.
- **What is broken or weak (remaining post-Phase 4):**
  - Patient-facing timeline PDF export remains JSON/FHIR R4 download rather than formatted A4 longitudinal summary.
- **What I fixed (Phase 4):**
  - Replaced `useVoiceCaptureActive` coupling out of layout route transitions in [tokens.ts](../../apps/web/src/motion/tokens.ts) and [SilkTransition.tsx](../../apps/web/src/motion/SilkTransition.tsx) so dictation focus and extraction in [VoiceConsole.tsx](../../apps/web/src/components/VoiceConsole.tsx) never unmount child forms, while `GlassShatter` ([DoctorPage.tsx](../../apps/web/src/pages/DoctorPage.tsx)) strictly suppresses burst shards during voice capture and Calm Mode.
  - Wrapped visit timelines in [PatientsPage.tsx](../../apps/web/src/pages/PatientsPage.tsx) with accessible [BookFlip.tsx](../../apps/web/src/motion/BookFlip.tsx) defaulting to stacked chronological scroll (`defaultMode="vertical"`).

## 3. Patient and Family

- **What I checked:** Mobile vs desktop readability on public `/care-card/:token` and `/m/:code`, keyboard accessibility, screen-reader safety across flipped sheets, and friendly 404 recovery.
- **What is broken or weak (remaining post-Phase 4):**
  - Public `/care-card/:token` and `/m/:code` still rely on device speech voices for instant client read-aloud alongside server IVR EN/HI/TE recovery.
- **What I fixed (Phase 4):**
  - Built 4-page CSS 3D [BookFlip.tsx](../../apps/web/src/motion/BookFlip.tsx) (`Summary`, `Medicines`, `Follow-up`, `Teach-Back` on [CareCardPage.tsx](../../apps/web/src/pages/CareCardPage.tsx); `Summary`, `My Medicines`, `Pill Finder`, `My Records` on desktop [MedicineHubPage.tsx](../../apps/web/src/pages/MedicineHubPage.tsx)) supporting click tabs, swipe gestures, `ArrowLeft`/`ArrowRight`/`Home`/`End` navigation, and manual `Scroll all pages` switching, while setting `inert` and `aria-hidden` on inactive sheets and degrading automatically to stacked scroll on compact viewports (`< 480 px`), Large Text, Calm Mode, or `prefers-reduced-motion: reduce`.
  - Added scroll-follow `<PourText>` backdrop tint headers (`0.12–0.18` wash preserving foreground contrast) and lazy `matter-js` physics medicine jar ([PillJarPhysics.tsx](../../apps/web/src/motion/PillJarPhysics.tsx)) on 404 [ErrorPages.tsx](../../apps/web/src/pages/ErrorPages.tsx) with a static SVG jar fallback in reduced-motion / Calm Mode.

## 4. Clinical Safety

- **What I checked:** WCAG 2.2 AA text contrast during active animations, non-blocking burst overlays, and zero interference with `422` safety gates or voice capture.
- **What is broken or weak (remaining post-Phase 4):**
  - Reduced-motion hardware acceleration behaviour depends on browser/OS accessibility flags or the clinic's explicit `Calm mode` toggle.
- **What I fixed (Phase 4):**
  - Fixed a real mid-transition contrast drop (`3.56:1` flagged by `@axe-core/playwright` on Care Card Page 2) by raising [BookFlip.tsx](../../apps/web/src/motion/BookFlip.tsx) sheet entrance/exit minimum opacity (`0.88–0.92`) and upgrading secondary instructions in [CareCardPage.tsx](../../apps/web/src/pages/CareCardPage.tsx) to `text-ink/80 dark:text-dark-ink/80`.
  - Enforced `pointer-events: none` and pre-computed Voronoi `clip-path` shards in [GlassShatter.tsx](../../apps/web/src/motion/GlassShatter.tsx) across safety `BLOCK` alerts ([DoctorPage.tsx](../../apps/web/src/pages/DoctorPage.tsx)), P1 emergency alerts ([WaitingDisplayPage.tsx](../../apps/web/src/pages/WaitingDisplayPage.tsx)), and sign-in confirmation ([LoginPage.tsx](../../apps/web/src/pages/LoginPage.tsx)).

## 5. Investor

- **What I checked:** Initial payload overhead on patient links (`/tracker/:code` and `/m/:code`) and GPU/memory safety on modest clinic hardware.
- **What is broken or weak (remaining post-Phase 4):**
  - Production gzip CDN caching / immutable cache headers & `/metrics` observability belong to Phase 5.
- **What I fixed (Phase 4):**
  - Kept bare `three` (zero `@react-three/drei`) isolated in lazy [LobbyScene.tsx](../../apps/web/src/motion/LobbyScene.tsx) (`133.38 kB` gzip) and kept public patient hubs ultra-lightweight ([TrackerPage.tsx](../../apps/web/src/pages/TrackerPage.tsx) `5.97 kB` gzip, [MedicineHubPage.tsx](../../apps/web/src/pages/MedicineHubPage.tsx) `6.32 kB` gzip).

## 6. Judge

- **What I checked:** Unified visual craftsmanship in both Light and Dark themes plus an inspectable showcase route for demo judges.
- **What is broken or weak (remaining post-Phase 4):**
  - Interactive walkthrough `/known-limits` and judge onboarding wizard belong to Phase 6.
- **What I fixed (Phase 4):**
  - Built admin-only `/dev/motion` Motion Lab gallery ([MotionGalleryPage.tsx](../../apps/web/src/pages/MotionGalleryPage.tsx)) linked in admin [navigation.ts](../../apps/web/src/lib/navigation.ts) so judges and reviewers can trigger and inspect `SilkTransition`, `SilkHeroReveal`, `PourText` fill slider, `BookFlip`, `GlassShatter`, `LobbyScene`, `PillJarPhysics`, and `Calm mode` side by side.

## 7. Security and Compliance

- **What I checked:** Admin RBAC boundary on `/dev/motion`, modal focus restoration, and zero unguarded WebGL crashes or console errors.
- **What is broken or weak (remaining post-Phase 4):**
  - PII blind-indexed field encryption, backup verify scripts, and TLS reverse-proxy hardening remain in Phase 5.
- **What I fixed (Phase 4):**
  - Guarded `/dev/motion` via `ProtectedRoute allowedDesks={['admin']}` in [App.tsx](../../apps/web/src/App.tsx) (verified `403 Access denied` for non-admin roles in Test 13).
  - Added full keyboard focus trapping (`Tab` / `Shift+Tab` loop, initial focus, and focus restoration on close) to [Modal.tsx](../../apps/web/src/components/Modal.tsx).

## 8. Developer and QA

- **What I checked:** Build budgets, zero-warning WebGL timer replacement, React tree preservation across Calm/Voice state changes, and automated Light/Dark Axe + reduced-motion E2E coverage.
- **Fixes verified post-final-edit:**
  - Isolated global `useVoiceCaptureActive` suppression strictly to `GlassShatter` ([tokens.ts](../../apps/web/src/motion/tokens.ts)) and kept stable wrapper nodes inside [SilkTransition.tsx](../../apps/web/src/motion/SilkTransition.tsx) so Wispr Flow dictation/burst extraction (`Tests 5 & 6`) never remounts child inputs.
  - Replaced deprecated `THREE.Clock` with `performance.now()` and stabilized orb dependency keys in [LobbyScene.tsx](../../apps/web/src/motion/LobbyScene.tsx) and [ReceptionPage.tsx](../../apps/web/src/pages/ReceptionPage.tsx).
  - Added E2E & Axe Test 13 in [vaidyavani.spec.ts](../../e2e/vaidyavani.spec.ts) verifying `/dev/motion`, `LobbyScene`, `BookFlip`, `PillJarPhysics`, `Calm mode` persistence, `prefers-reduced-motion: reduce`, and Light/Dark WCAG 2.2 AA (`13/13` passing).
- **Remaining:** Await user `"go"` to start **Phase 5 (Hardening, Scale, Performance & Privacy)**.
