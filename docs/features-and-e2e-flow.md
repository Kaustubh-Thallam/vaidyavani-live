# Complete End-to-End Flow & Application Feature Guide (V2.1)

For an interactive browser view, open `/architecture` (Judge E2E Flow & Feature List) and `/showcase` (read-only component-weighted walkthrough).

## 1. End-to-End Automated Outpatient Pipeline

1. **Pre-Arrival Booking (Patient `/book` or Mobile APK `vaidyavani-mobile.html`)**
   - **QR Self-Booking**: Scan clinic entrance QR -> fill Name, Mobile, Age & Symptoms (or quick emoji chips) -> deterministic Specialist Recommender (`packages/shared/src/specialist-recommender.ts`) routes by age (`<14y -> Pediatrics`) and EN/HI/TE symptom cues to the lowest-wait `AVAILABLE` doctor -> generates 4-digit OTP (locked after 5 bad tries) -> transitions `PENDING_CHECKIN -> BOOKED` and renders a QR + Code128B Barcode Pass (`/book/status/:code`).
   - **Voice Calling Agent**: Conversational EN/HI/TE voice workflow (`POST /api/v1/booking/public/voice-turn` + `POST /api/v1/webhooks/voice-agent`) extracts Name, Phone, Age, Symptoms & verbal consent, assigns specialist automatically, and sends WhatsApp OTP + Booking Pass.
2. **1-Scan Reception Confirmation (`/reception`)**
   - Staff scans QR URL or Code128B barcode (`VV-BK-...`) via USB scanner, camera (`BarcodeDetector`), or pre-booked queue chips (`GET /api/v1/booking/staff/scan/:code`).
   - Displays returning patient UHID match (if phone matches blind index), editable fields, and **Approve / Modify / Reject** actions (`POST /api/v1/booking/staff/:id/check-in`).
   - Atomic conditional lock rejects simultaneous double-scans with `409 ALREADY_PROCESSED` so duplicate OP tokens never occur.
3. **Triage & Fair Queue Automation (`/triage`, `/attendant`, `/display`)**
   - P1–P5 priority scoring with aging anti-starvation (`packages/shared/src/queue-policy.ts`) recomputes P50–P80 wait windows on every event.
   - Public Waiting TV Board (`/display`) shows anonymized initials, short OP token, and Doctor Availability pills (`AVAILABLE` / `ON_BREAK` / `STOPPED`) without disclosing PHI.
4. **Doctor Consultation, Cabin Controls & AI Advisor (`/doctor`)**
   - **Cabin Controls**: 1-tap `Available`, `Break (15m)`, and `Stop Consult` toggles (`POST /api/v1/visits/doctor-availability`). Server blocks `call-next` with `409 DOCTOR_NOT_AVAILABLE` when on break or stopped.
   - **Queue Broadcast & Transfer**: Doctors can broadcast messages to Triage Nurses + waiting patients' WhatsApp (`POST /api/v1/visits/triage-broadcast`) or batch-reassign waiting queues (`POST /api/v1/visits/reassign-batch`).
   - **AI Clinical Advisor**: Streams differential diagnoses, lab suggestions, in-stock/allergy-filtered Rx drafts & clinical advice via local Ollama (`OLLAMA_BASE_URL`) with instant zero-key deterministic fallback (`POST /api/v1/clinical/ai-suggest/stream`). Every manual or AI-assisted Rx MUST pass deterministic `422 SAFETY_BLOCK` before approval.
5. **Pharmacy Strip-to-Bag Guard & Pictorial Medicine Cards (`/pharmacy`, `/m/:code`)**
   - **1-Tap Strip-to-Bag Mismatch Guard** raises visual + Web Audio warnings whenever a strip is placed in the wrong Morning/Afternoon/Night/SOS bag before sealing Kit A/B/C.
   - Dispensing automatically generates a bilingual SVG **Pictorial Medicine Card** (`GET /api/v1/medicine-hub/:code/card.svg`, PIN or signed preview protected) and enqueues it on the patient's WhatsApp (`MEDICINE_CARD`).
6. **End-to-End WhatsApp Journey (`NotificationOutbox` + `WhatsAppThreadModal`)**
   - Timestamped updates fire at every step (`BOOKING_OTP`, `BOOKED`, `REGISTERED`, `TRIAGED`, `WITH_DOCTOR`, `LAB_PENDING`, `DOCTOR_REVIEW`, `PHARMACY`, `MEDICINE_CARD`, `BILLING`, `COMPLETED`, `TRIAGE_BROADCAST`, `DOCTOR_BREAK`, `NO_SHOW`), with inbound reply automation (`1` to rejoin missed turn, `TRACK <CODE>`, `STOP` to opt out).
