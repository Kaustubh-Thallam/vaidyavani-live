# VaidyaVani — Architecture

## System Overview

VaidyaVani is a single-repo pnpm workspace with three packages:

1. **`packages/shared`**: Single source of truth for domain constants (`ROLES`, `VISIT_STATES`, `VISIT_TRANSITIONS`, `LOINC`, `DESKS`), Zod request/response schemas, and shared TypeScript types consumed by both API and Web.
2. **`apps/api`**: Express 4 + Mongoose 8 + Socket.IO 4 REST & WebSocket server. Handles JWT cookie auth, double-submit CSRF, RBAC, hospital-scoped queries, deterministic clinical safety rules, PII-redacted voice extraction, FHIR R4 bundle generation, and append-only audit logs.
3. **`apps/web`**: React 18 + TypeScript + Vite + Tailwind CSS + Framer Motion UI serving every hospital desk, live pipeline board, Admin insights/pilot report/audit tools, and public signed Patient Care Cards.

## Key Design Decisions

### 1. Single-Capture Visit State Machine

```
REGISTERED -> TRIAGED -> WITH_DOCTOR -> LAB_PENDING -> DOCTOR_REVIEW -> PHARMACY -> BILLING -> COMPLETED
                                   \________________________________________^ (if labOrders.length === 0)
```

- Every pre-completion state may transition to `ABANDONED` if a patient leaves before finishing.
- All transitions validate `(currentState -> targetState)` in `VISIT_TRANSITIONS`, verify caller role in `ROLE_TRANSITION_MAP`, and enforce optimistic locking via `version` (`409 VERSION_CONFLICT` on stale writes).
- Reversible transitions support a 60-second clinician undo (`POST /api/v1/visits/:id/undo`) surfaced via a 10-second Undo Toast and voice `"undo"`.

### 2. Deterministic Safety Separation

- AI extraction never evaluates clinical safety. It only populates draft inputs accompanied by per-field confidence (`0..1`).
- Every prescription and vitals submission runs through `apps/api/src/rules/index.ts` (allergy class matching, single/daily dose ceilings, known interacting drug pairs, critical/urgent vitals thresholds, lab reference ranges, implausible number detection, and inventory stock checks).
- Blocking flags reject saves (`422 SAFETY_BLOCK`) unless a doctor/admin submits a typed `overrideReason` (`>= 5` chars), which creates an `AuditLog` (`action: "OVERRIDE"`) entry.

### 3. Cookie Auth, CSRF & Single-Origin Production Serving

- Access (15 min) and refresh (7 days) JWTs sit in `httpOnly` cookies paired with a double-submit `X-CSRF-Token` cookie/header check.
- In development, Vite proxies `/api` and `/socket.io` to `http://localhost:4000` so cookies stay same-origin.
- In production (`NODE_ENV=production`), `apps/api` serves `apps/web/dist` directly on the same origin.

### 4. Socket.IO & Offline Resilience

- Socket.IO authenticates cookies during the WebSocket handshake and subscribes sockets solely to server-derived rooms (`hospital:{hospitalId}` and `hospital:{hospitalId}:{role}`).
- When browser connectivity drops, `apps/web/src/lib/offline-queue.ts` preserves intake/vitals drafts in IndexedDB (+ `localStorage` fallback) and retries safe queue submissions with exponential backoff on reconnect. Clinical prescription approvals are intentionally excluded from offline queuing.

### 5. Pre-Arrival Booking, Edge Caching, Observability & Mobile APK (V2.1)

- Pre-arrival QR & Voice Calling Agent bookings live in an isolated encrypted `Appointment` collection (`PENDING_CHECKIN -> BOOKED -> CHECKED_IN`) so off-site pre-registrations never skew live `VISIT_STATES` queue ETAs until Reception scans QR / Code128B barcode (protected by an atomic `409` double-scan lock).
- Doctor Cabin controls (`AVAILABLE` / `ON_BREAK` / `STOPPED`), Triage Queue Broadcasts, Batch Queue Reassignment, Strip-to-Bag Mismatch Guard, and E2E WhatsApp Journey + Visual Medicine Card SVG render seamlessly alongside `/showcase` (read-only) and `/architecture`.
- HTTP Brotli/Gzip compression, Redis/TTL caching (`apps/api/src/services/cache.ts`), immutable Vite asset headers, W3C `traceparent` + `Server-Timing` + optional OTLP flush (`apps/api/src/middleware/request-context.ts`), and `apps/mobile/vaidyavani-mobile.html` (stateless Bearer JWT mobile WebView client) support multi-instance horizontal scaling (`docker-compose.scale.yml`).

