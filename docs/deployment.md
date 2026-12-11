# VaidyaVani — Deployment Guide

VaidyaVani compiles into a **single-origin Node.js application** (`apps/api` serving `apps/web/dist`), making it easy to host on any free-tier Node PaaS paired with MongoDB Atlas.

## Option A: Single-Origin Docker (`docker-compose`)

```bash
# Starts MongoDB + builds/runs single-origin VaidyaVani on port 4000
docker compose --profile full up --build -d
```

Seed initial data (run **only** on non-production staging/demo environments):

```bash
NODE_ENV=development MONGODB_URI=mongodb://localhost:27017/vaidyavani pnpm seed
```

## Option B: Free-Tier Host (Render / Railway / Fly.io) + MongoDB Atlas

1. **MongoDB Atlas (Free M0 Cluster)**
   - Create a cluster, add a database user, and copy the connection string `MONGODB_URI`.
   - Allow network access from your host (or `0.0.0.0/0` with strong TLS & credentials).

2. **Environment Variables**
   Set these secrets on your host:
   - `NODE_ENV=production`
   - `PORT=4000` (or host-provided `$PORT`)
   - `MONGODB_URI=<your-atlas-srv-uri>`
   - `JWT_ACCESS_SECRET=<random-64-hex>`
   - `JWT_REFRESH_SECRET=<random-64-hex>`
   - `CSRF_SECRET=<random-64-hex>`
   - `SPEECH_PROVIDER=browser` (or `server`)
   - `EXTRACTION_PROVIDER=rule` (or `llm` with `LLM_PROVIDER` & `LLM_API_KEY`)

3. **Build & Start Commands**
   - **Install**: `pnpm install --frozen-lockfile`
   - **Build**: `pnpm build` (builds `packages/shared`, `apps/api`, and `apps/web/dist`)
   - **Start**: `node apps/api/dist/server.js`

4. **Health & Readiness Probe**
   - Point your host health check to `GET /api/v1/health` (returns HTTP `200` when MongoDB is connected, `503` if degraded).
   - OpenAPI spec is served at `/api/docs` and `/api/docs.json`.

## Option C: Horizontal Scale (Nginx + Redis + Multiple API Instances)

```bash
docker compose -f docker-compose.scale.yml up --build --scale api=2
```

- Set `REDIS_URL=redis://redis:6379`, `ASSET_CDN_URL` (optional CDN origin), `OTEL_EXPORTER_OTLP_ENDPOINT` (optional distributed tracing), and `MOBILE_ALLOWED_ORIGINS` (for Android APK WebView clients).

## Option D: Standalone Mobile APK HTML (`apps/mobile/vaidyavani-mobile.html`)

- Self-contained single HTML file with configurable Backend Server URL (defaults to `http://localhost:4000`, `http://10.0.2.2:4000` for Android Emulator) and stateless Bearer JWT auth via `POST /api/v1/auth/mobile-login`.

## Option E: Real Phone Calling (Twilio Voice) & Live WhatsApp Cloud Setup

Out of the box (without keys), VaidyaVani uses zero-key simulated adapters. To answer real PSTN calls and deliver real WhatsApp updates & Care Card / Medicine Card PNG images to actual mobile phones:

1. **Expose your local API cleanly (zero manual webhook URL copy-paste):**
   - **Recommended local 1-command launcher (`PUBLIC_BASE_URL=auto`):**
     ```bash
     pnpm build
     pnpm dev:live
     ```
     `pnpm dev:live` opens an HTTPS tunnel automatically, injects `PUBLIC_BASE_URL` into the API, serves the built React app + `/mobile` + `/simulation` on that single HTTPS origin, and calls `syncTwilioWebhooksToBaseUrl()` on boot so Twilio Voice (`A Call Comes In`) stays synced automatically after every restart.
   - **Permanent Domain / Zero Restart Changes (Production or Cloudflare Named Tunnel):**
     - On **Render / Railway / Fly.io**, leave `PUBLIC_BASE_URL=auto` (VaidyaVani automatically reads `RENDER_EXTERNAL_URL`, `RAILWAY_PUBLIC_DOMAIN`, `FLY_APP_NAME`, or `X-Forwarded-Host` and auto-syncs Twilio Voice webhooks on boot).
     - Or with Cloudflare Zero Trust Named Tunnel, set a fixed subdomain `PUBLIC_BASE_URL=https://api.yourclinic.in` + `CLOUDFLARE_TUNNEL_TOKEN=<token>` and run `pnpm dev:live`.

2. **Real WhatsApp Updates & PNG Cards (choose one):**
   - **Meta WhatsApp Cloud API (`developers.facebook.com`, free dev test number):**
     ```env
     MESSAGING_PROVIDER=meta_whatsapp
     META_WA_ACCESS_TOKEN=...
     META_WA_PHONE_NUMBER_ID=...
     META_WA_VERIFY_TOKEN=vaidyavani-wa-verify
     META_WA_APP_SECRET=...   # Enforced in NODE_ENV=production
     ```
     Configure Meta Webhook callback URL as `https://<your-permanent-or-tunnel-domain>/api/v1/webhooks/meta-whatsapp`.
   - **Twilio WhatsApp Sandbox:**
     ```env
     MESSAGING_PROVIDER=twilio
     TWILIO_ACCOUNT_SID=AC...
     TWILIO_AUTH_TOKEN=...
     TWILIO_WHATSAPP_FROM=whatsapp:+14155238886
     ```
     Set Twilio Sandbox inbound URL to `POST https://<your-domain>/api/v1/webhooks/twilio/whatsapp`.

3. **Real Voice Calling Agent (Answers / Places Real Phone Calls via TwiML):**
   ```env
   TWILIO_ACCOUNT_SID=AC...
   TWILIO_AUTH_TOKEN=...
   TWILIO_VOICE_FROM=+1XXXXXXXXXX
   AUTO_SYNC_TWILIO_WEBHOOKS=true
   ```
   Every caller is routed through interactive EN/HI/TE speech recognition (`<Gather input="speech dtmf">`), books directly into `Appointment`, and receives their QR Pass & OTP via WhatsApp automatically. If you ever rotate tunnel domains at runtime, click **Sync Twilio Webhooks** in Admin -> Outbox.

4. **Verify Live:** Open **Admin -> Outbox & IVR Lab**, verify all badges show green, and click **Send Test WhatsApp + PNG Card**, **Place Live AI Voice Call**, or **Sync Twilio Webhooks**.


