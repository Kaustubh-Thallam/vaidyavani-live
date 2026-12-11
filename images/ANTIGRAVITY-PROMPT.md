# Antigravity — VaidyaVani Reception only

Read `README.md` and inspect both WebP assets plus `approved-reception-reference-original.png`.

Implement only the `/reception` page. Preserve all existing business logic, APIs, hooks, data models, permissions, validation, DPDP consent, returning-patient lookup, fee calculation, token issuance, Wispr Flow, Browser Mic and Server Audio behavior.

## Hero
- Use the approved original image as the exact composition/style reference.
- Use `02a-reception-background.webp` as an environment/material reference.
- The selected hero is a composite reference, not a transparent cutout. Do not stack it over the background image and create a duplicate room. Build the scene as separated layers in code where possible; if clean separation is not possible, use the selected hero as one image plane and keep the live overlays separate.
- Keep the hero band about 210–260px tall within the existing Reception workspace.
- Maintain warm alabaster `#FBF9F1`, white surfaces, forest teal `#0B4F44`, mint `#14B89A`, oak accents, matte rounded 3D style.

## Required scene and interaction
- A single-file patient queue behind a teal queue barrier.
- The front patient stands at the counter and faces the receptionist.
- Receptionist is seated behind a curved white-and-teal desk.
- Desktop microphone has a fixed base and a pivoting gooseneck/head. Rotate the mic head toward the active patient, not toward the receptionist. The base must remain fixed.
- Monitor is angled for both receptionist and patient to view the registration details. Render the actual UI fields in code; never bake names or text into the artwork.
- On patient call: front patient advances; queue shifts forward one position.
- On voice capture: mic turns toward patient; mint voice rings pulse for 1.2s; a mint signal travels from mic to monitor.
- On transcription: actual app values populate the existing form progressively. Give extracted fields an emerald border for 280ms. Preserve low-confidence amber review.
- On confirmation: show a restrained paperless success cue; no paper, clipboard or printer animation.
- Next patient: mic returns to neutral and turns toward the next patient.

## Motion and controls
- Pointer parallax max 12px; no camera shake or exaggerated zoom.
- Queue droplets must represent actual waiting visits from existing Socket.IO events; do not invent counts. P1 coral dot may overtake with a gentle arc.
- Add a compact sidebar collapse/expand toggle and a separate Registered Today collapse/expand toggle. When either is collapsed, reflow the workspace without breaking the voice console or registration form.
- Keep the existing Calm Mode and Collapse behavior. Pause animation when document is hidden, Calm Mode is on, `prefers-reduced-motion` applies, or `hospitalFeatures.lobby3d === false`. Show a designed still fallback.
- No Three.js, no video loop, no AI-generated motion loop. Use CSS/SVG/Framer Motion layers and overlays.

## Scope and verification
- Do not redesign other routes or change APIs, data models, permissions or business logic.
- Keep the existing registration form, voice console, patient list, fee estimate and token/short-link actions.
- Test 1440px and 390px in Light and Dark.
- Run existing lint, typecheck, build, tests and Playwright checks. Fix only reception-related regressions.
- Stop after Reception and report changed files, tests, bundle impact, and any remaining mismatch against the approved reference.
