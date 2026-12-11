// ══════════════════════════════════════════════
// Public Medicine & Care Hub Controller (/m/:code)
// ══════════════════════════════════════════════

import type { Request, Response, NextFunction } from 'express';
import {
  MedicineHubUnlockSchema,
  PillFinderQuerySchema,
  DoseAckSchema,
} from '@vaidyavani/shared';
import {
  getMedicineHubTeaser,
  unlockMedicineHub,
  queryMedicinePillFinder,
  acknowledgeMedicineDose,
} from '../services/care-card.js';
import { buildMedicineCardSvgForCode, verifyMedicineCardPreviewToken } from '../services/whatsapp-journey.js';
import { renderSvgToPng } from '../services/png-card-renderer.js';
import type { Language } from '@vaidyavani/shared';

export async function getTeaser(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getMedicineHubTeaser(String(req.params.code || ''));
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postUnlock(req: Request, res: Response, next: NextFunction) {
  try {
    const { pin } = MedicineHubUnlockSchema.parse(req.body);
    const data = await unlockMedicineHub(String(req.params.code || ''), pin);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postPillFinder(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = PillFinderQuerySchema.parse(req.body);
    const data = await queryMedicinePillFinder(String(req.params.code || ''), parsed);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function postDoseAck(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = DoseAckSchema.parse(req.body);
    const data = await acknowledgeMedicineDose(String(req.params.code || ''), parsed);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

async function authorizeAndBuildMedicineCardSvg(req: Request): Promise<string | null> {
  const code = String(req.params.code || '');
  const token = typeof req.query.token === 'string'
    ? req.query.token
    : typeof req.query.preview === 'string'
      ? req.query.preview
      : '';
  const pin = typeof req.query.pin === 'string' ? req.query.pin : '';
  const langRaw = typeof req.query.lang === 'string' ? req.query.lang : 'en';
  const lang: Language = langRaw === 'hi' || langRaw === 'te' ? langRaw : 'en';

  const { svg, hospitalId } = await buildMedicineCardSvgForCode(code, lang);
  let authorized = false;
  if (token && verifyMedicineCardPreviewToken(code, hospitalId, token)) {
    authorized = true;
  } else if (/^\d{4}$/.test(pin)) {
    await unlockMedicineHub(code, pin);
    authorized = true;
  }

  return authorized ? svg : null;
}

export async function getMedicineCardSvg(req: Request, res: Response, next: NextFunction) {
  try {
    const svg = await authorizeAndBuildMedicineCardSvg(req);
    if (!svg) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Valid PIN or signed card token required.' } });
      return;
    }

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(svg);
  } catch (err) {
    next(err);
  }
}

export async function getMedicineCardPng(req: Request, res: Response, next: NextFunction) {
  try {
    const svg = await authorizeAndBuildMedicineCardSvg(req);
    if (!svg) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Valid PIN or signed card token required.' } });
      return;
    }

    const png = renderSvgToPng(svg, 1200);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(png);
  } catch (err) {
    next(err);
  }
}
