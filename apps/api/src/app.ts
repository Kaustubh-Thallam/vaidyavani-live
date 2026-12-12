import express, { type Request, type Response, type NextFunction } from 'express';
import zlib from 'node:zlib';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { openApiSpec, renderOpenApiHtml } from './config/openapi.js';
import { errorHandler } from './middleware/error-handler.js';
import { requestContextMiddleware } from './middleware/request-context.js';
import { isClinicLanOrigin } from './sockets/index.js';
import { getPublicBaseUrl } from './services/short-code.js';
import routes from './routes/index.js';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.set('trust proxy', 1);

// ── Security ──
const isHttpOrigin = env.CLIENT_ORIGIN.startsWith('http://') && !getPublicBaseUrl().startsWith('https://');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: env.NODE_ENV === 'production'
    ? {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        'script-src': ["'self'"],
        'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
        'img-src': ["'self'", 'data:', 'blob:'],
        'connect-src': ["'self'", 'ws:', 'wss:'],
        'upgrade-insecure-requests': isHttpOrigin ? null : [],
      },
    }
    : false,
}));
const clientOrigins = env.CLIENT_ORIGIN.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
const mobileAllowedSet = new Set(
  env.MOBILE_ALLOWED_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
);

function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return true;
  if (origin === 'null') return true; // file:// Android WebView APK (uses cookieless public routes or Bearer header)
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (clientOrigins.includes(cleanOrigin)) return true;
  const pubOrigin = (process.env.PUBLIC_BASE_URL || env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  if (pubOrigin && pubOrigin.toLowerCase() !== 'auto' && cleanOrigin === pubOrigin) return true;
  if (mobileAllowedSet.has(cleanOrigin)) return true;
  if (env.CLINIC_EDGE_MODE === 'true' && isClinicLanOrigin(origin)) return true;
  return false;
}

app.use((req: Request, res: Response, next: NextFunction) => {
  const origin = req.headers.origin;
  const isFileOrigin = origin === 'null';
  const resolvedRequestPublicOrigin = getPublicBaseUrl(req);
  cors({
    origin: (o, cb) => {
      if (o && o === resolvedRequestPublicOrigin) return cb(null, true);
      if (env.NODE_ENV === 'production' && env.CLINIC_EDGE_MODE !== 'true') {
        return cb(null, isAllowedCorsOrigin(o));
      }
      return cb(null, !o || o === env.CLIENT_ORIGIN || isAllowedCorsOrigin(o));
    },
    // Never combine credentials:true with opaque null/file:// origins
    credentials: !isFileOrigin,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Client-Mode', 'X-Request-Id', 'traceparent'],
  })(req, res, next);
});

// Zero-dependency Brotli / Gzip response compression for API JSON & SVG payloads >= 1024 bytes (skips SSE streams)
app.use((req: Request, res: Response, next: NextFunction) => {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!accept || req.path.includes('/stream')) {
    next();
    return;
  }
  const origSend = res.send.bind(res);
  (res as any).send = (body: any) => {
    const contentType = String(res.getHeader('Content-Type') || '');
    const alreadyEncoded = Boolean(res.getHeader('Content-Encoding'));
    if (
      alreadyEncoded ||
      res.headersSent ||
      contentType.includes('text/event-stream') ||
      body == null
    ) {
      return origSend(body);
    }
    const buf = Buffer.isBuffer(body)
      ? body
      : typeof body === 'string'
        ? Buffer.from(body)
        : Buffer.from(JSON.stringify(body));

    if (buf.length < 1024) {
      return origSend(body);
    }
    if (!Buffer.isBuffer(body) && typeof body !== 'string' && !contentType) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    if (accept.includes('br')) {
      res.setHeader('Content-Encoding', 'br');
      res.setHeader('Vary', 'Accept-Encoding');
      return origSend(zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } }));
    }
    if (accept.includes('gzip')) {
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      return origSend(zlib.gzipSync(buf, { level: 5 }));
    }
    return origSend(body);
  };
  next();
});

// ── Rate limiting on auth and AI routes ──
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: env.NODE_ENV === 'production' ? 20 : 200,
  skip: () => env.NODE_ENV === 'test',
  message: { error: { code: 'RATE_LIMIT', message: 'Too many attempts. Try again later.' } },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/v1/auth/login', authLimiter);
app.use('/api/v1/auth/refresh', authLimiter);

const aiLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 min
  max: 60,
  skip: () => env.NODE_ENV === 'test',
  message: { error: { code: 'RATE_LIMIT', message: 'Too many voice/AI requests. Please wait a moment.' } },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/v1/voice', aiLimiter);

// D16 public route rate limiter for short-code tracker, care-card, TV board & webhooks
const publicTokenLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.NODE_ENV === 'production' ? 30 : 120,
  skip: () => env.NODE_ENV === 'test',
  message: { error: { code: 'RATE_LIMIT', message: 'Too many lookups. Please wait a minute before retrying.' } },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/v1/tracker', publicTokenLimiter);
app.use('/api/v1/booking', publicTokenLimiter);
app.use('/api/v1/care-card', publicTokenLimiter);
app.use('/api/v1/medicine-hub', publicTokenLimiter);
app.use('/api/v1/visits/display-queue', publicTokenLimiter);
app.use('/api/v1/webhooks', publicTokenLimiter);

// ── Parsing ──
app.use('/api/v1/voice/transcribe', express.json({ limit: '10mb' }));
app.use('/api/v1/booking/public/voice-transcribe', express.json({ limit: '6mb' }));
app.use(express.json({
  limit: '2mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  },
}));
app.use(express.urlencoded({
  extended: true,
  verify: (req: any, _res, buf) => {
    if (!req.rawBody) req.rawBody = buf;
  },
}));
app.use(cookieParser());

// ── Structured Logging & Request Correlation ──
app.use(requestContextMiddleware);

// ── OpenAPI Documentation ──
app.get('/api/docs.json', (_req, res) => {
  res.json(openApiSpec);
});
app.get('/api/docs', (_req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderOpenApiHtml());
});

// ── API Routes ──
app.use('/api/v1', routes);
app.use('/api', (req, res) => {
  res.status(404).json({
    error: {
      code: 'API_ROUTE_NOT_FOUND',
      message: `API endpoint ${req.method} ${req.originalUrl} does not exist. Check /api/docs for valid endpoints.`,
      requestId: res.locals.requestId,
    },
  });
});

// ── Mobile Single-HTML App Endpoint (/mobile) ──
const mobileHtmlPath = path.resolve(__dirname, '../../mobile/vaidyavani-mobile.html');
app.get('/mobile', (_req, res, next) => {
  if (fs.existsSync(mobileHtmlPath)) {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self' https:; script-src 'self' 'unsafe-inline'; script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' https: http: ws: wss:;",
    );
    res.sendFile(mobileHtmlPath);
    return;
  }
  next();
});

// ── Serve web build in single-origin / production / tunnel mode (never intercepts /api/*) ──
const webDist = path.resolve(__dirname, '../../web/dist');
const hasWebDist = env.NODE_ENV !== 'test' && fs.existsSync(path.join(webDist, 'index.html'));
if (env.NODE_ENV === 'production' || hasWebDist) {
  app.use('/assets', express.static(path.join(webDist, 'assets'), { maxAge: '365d', immutable: true }));
  app.use(express.static(webDist, {
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('index.html') || filePath.endsWith('sw.js')) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
    },
  }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

// ── Error handler (must be last) ──
app.use(errorHandler);

export default app;

