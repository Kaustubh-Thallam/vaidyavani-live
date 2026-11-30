import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env.js';
import { openApiSpec, renderOpenApiHtml } from './config/openapi.js';
import { errorHandler } from './middleware/error-handler.js';
import routes from './routes/index.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();

// ── Security ──
const isHttpOrigin = env.CLIENT_ORIGIN.startsWith('http://');
app.use(helmet({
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
app.use(cors({
  origin: env.NODE_ENV === 'production'
    ? false // Served from same origin in production
    : env.CLIENT_ORIGIN,
  credentials: true,
}));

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

// ── Parsing ──
app.use('/api/v1/voice/transcribe', express.json({ limit: '10mb' }));
app.use(express.json({
  limit: '2mb',
  verify: (req: any, _res, buf) => {
    req.rawBody = buf;
  },
}));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ── Logging ──
if (env.NODE_ENV !== 'test') {
  app.use(morgan('short'));
}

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

// ── Serve web build in production (single-origin for cookies) ──
if (env.NODE_ENV === 'production') {
  const webDist = path.resolve(__dirname, '../../web/dist');
  app.use(express.static(webDist));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(webDist, 'index.html'));
  });
}

// ── Error handler (must be last) ──
app.use(errorHandler);

export default app;

