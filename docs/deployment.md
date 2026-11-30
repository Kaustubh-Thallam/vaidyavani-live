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

