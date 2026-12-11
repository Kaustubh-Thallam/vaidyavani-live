import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Vitals } from '../models/Vitals.js';
import { Consultation } from '../models/Consultation.js';
import { LabResult } from '../models/LabResult.js';
import { Dispense } from '../models/Dispense.js';
import { Bill } from '../models/Bill.js';
import { Hospital } from '../models/Hospital.js';
import { Notification } from '../models/Notification.js';
import { buildFhirBundleForVisit } from '../services/fhir.js';
import { signCareCardToken, getPublicCareCardData, verifyCareCardToken } from '../services/care-card.js';
import { abhaAdapter, smsAdapter, upiAdapter } from '../services/adapters.js';
import { writeAudit } from '../services/audit.js';
import { createError } from '../middleware/error-handler.js';
import { buildPublicUrl } from '../services/short-code.js';
import { buildCareCardSvg, renderSvgToPng } from '../services/png-card-renderer.js';

const SendCareCardSchema = z.object({
  phone: z.string().min(7).max(20).optional(),
  channel: z.enum(['sms', 'whatsapp']).default('whatsapp'),
});

const LinkAbhaSchema = z.object({
  abhaId: z.string().min(4).max(50),
});

const TeachBackSchema = z.object({
  token: z.string().min(1),
  selectedAnswer: z.string().min(1),
});

// ── FHIR R4 Bundle Export ──
export async function getVisitFhirBundle(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = req.params.id as string;
    const bundle = await buildFhirBundleForVisit(visitId, hospitalId);

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'EXPORT',
      entityType: 'Visit',
      entityId: visitId,
      after: { format: 'FHIR_R4_BUNDLE', resourceCount: bundle.entry.length },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json(bundle);
  } catch (err) { next(err); }
}

// ── Generate Signed Expiring Care Card Link ──
export async function generateCareCardLink(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = req.params.id as string;
    const visit = await Visit.findOne({ _id: visitId, hospitalId }).lean();
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    const { token, expiresAt } = signCareCardToken({
      visitId: visit._id.toString(),
      patientId: visit.patientId.toString(),
      hospitalId,
    });

    res.json({
      token,
      url: `/care-card?token=${encodeURIComponent(token)}`,
      expiresAt,
    });
  } catch (err) { next(err); }
}

// ── Send Care Card via Simulated SMS / WhatsApp Adapter ──
export async function sendCareCardViaMessaging(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = req.params.id as string;
    const { phone, channel } = SendCareCardSchema.parse(req.body || {});

    const visit = await Visit.findOne({ _id: visitId, hospitalId }).lean();
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    const patient = await Patient.findOne({ _id: visit.patientId, hospitalId }).lean();
    if (!patient) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } }); return; }

    const targetPhone = phone || patient.phone;
    if (!targetPhone) {
      throw createError(400, 'NO_PHONE', 'Patient has no phone number recorded. Enter one to dispatch.');
    }

    const { token, expiresAt } = signCareCardToken({
      visitId: visit._id.toString(),
      patientId: patient._id.toString(),
      hospitalId,
    });

    const relUrl = `/care-card?token=${encodeURIComponent(token)}`;
    const url = buildPublicUrl(relUrl);
    const pngUrl = buildPublicUrl(`/api/v1/care-card/card.png?token=${encodeURIComponent(token)}`);
    const message = `Namaste ${patient.name} (Token: ${patient.token}). Your VaidyaVani Care Card is ready: ${url}`;

    const delivery = await smsAdapter.send({
      to: targetPhone,
      message,
      channel,
      mediaUrl: channel === 'whatsapp' ? pngUrl : undefined,
    });

    await Notification.create({
      targetRole: req.user!.role as any,
      type: 'info',
      message: `[${delivery.badge} · ${channel.toUpperCase()}] Care card sent to ${patient.name} (${targetPhone})`,
      entityType: 'Visit',
      entityId: visit._id,
      hospitalId,
    });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'EXPORT',
      entityType: 'Visit',
      entityId: visitId,
      after: { channel, provider: delivery.provider, simulated: delivery.simulated, to: targetPhone, expiresAt },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({ url: relUrl, publicUrl: url, pngUrl, expiresAt, delivery });
  } catch (err) { next(err); }
}

// ── Public Care Card Lookup (Signed Token Only) ──
export async function getPublicCareCard(req: Request, res: Response, next: NextFunction) {
  try {
    const token = (req.query.token as string) || (req.params.token as string);
    if (!token) {
      res.status(400).json({ error: { code: 'TOKEN_REQUIRED', message: 'A signed care card token is required.' } });
      return;
    }
    const card = await getPublicCareCardData(token);
    res.json(card);
  } catch (err) { next(err); }
}

// ── Public Care Card Raster PNG (WhatsApp Media Attachment) ──
export async function getPublicCareCardPng(req: Request, res: Response, next: NextFunction) {
  try {
    const token = (req.query.token as string) || (req.params.token as string);
    if (!token) {
      res.status(400).json({ error: { code: 'TOKEN_REQUIRED', message: 'A signed care card token is required.' } });
      return;
    }
    const card = await getPublicCareCardData(token);
    const svg = buildCareCardSvg(card);
    const png = renderSvgToPng(svg, 1200);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(png);
  } catch (err) { next(err); }
}

// ── Public Teach-Back Check (Token Scoped) ──
export async function checkCareCardTeachBack(req: Request, res: Response, next: NextFunction) {
  try {
    const { token, selectedAnswer } = TeachBackSchema.parse(req.body);
    verifyCareCardToken(token);
    const card = await getPublicCareCardData(token);

    let isCorrect = false;
    if (card.teachBack.type === 'medicine') {
      const tb = card.teachBack;
      const expectedSlots = [
        tb.expectedMorning ? 'morning' : '',
        tb.expectedNoon ? 'noon' : '',
        tb.expectedNight ? 'night' : '',
        tb.expectedAsNeeded ? 'sos' : '',
      ].filter(Boolean).join('+');
      isCorrect = selectedAnswer === expectedSlots;
    } else {
      isCorrect = selectedAnswer === String(card.teachBack.followUpDays);
    }

    res.json({ correct: isCorrect, teachBack: card.teachBack });
  } catch (err) { next(err); }
}

// ── Link ABHA ID via Simulated Adapter ──
export async function linkPatientAbha(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { abhaId: abhaInput } = LinkAbhaSchema.parse(req.body);

    const patient = await Patient.findOne({ _id: req.params.id, hospitalId });
    if (!patient) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } }); return; }

    const beforeAbha = patient.abhaId;
    const result = await abhaAdapter.linkPatient({ abhaInput, patientName: patient.name });
    patient.abhaId = result.abhaId;
    await patient.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Patient',
      entityId: patient._id.toString(),
      before: { abhaId: beforeAbha },
      after: { abhaId: result.abhaId, simulated: true },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({ patient, abha: result });
  } catch (err) { next(err); }
}

// ── Patient Full Record & Visit Timeline ──
export async function getPatientTimeline(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const patient = await Patient.findOne({ _id: req.params.id, hospitalId }).lean();
    if (!patient) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } }); return; }

    const visits = await Visit.find({ patientId: patient._id, hospitalId })
      .populate('assignedDoctor', 'name')
      .sort({ createdAt: -1 })
      .lean();

    const visitIds = visits.map((v) => v._id);
    const [vitalsList, consultations, labResults, dispenses, bills] = await Promise.all([
      Vitals.find({ visitId: { $in: visitIds } }).lean(),
      Consultation.find({ visitId: { $in: visitIds } }).populate('approvedBy', 'name').lean(),
      LabResult.find({ visitId: { $in: visitIds } }).lean(),
      Dispense.find({ visitId: { $in: visitIds } }).lean(),
      Bill.find({ visitId: { $in: visitIds } }).lean(),
    ]);

    const timeline = visits.map((v) => {
      const vid = v._id.toString();
      return {
        visit: v,
        vitals: vitalsList.find((x) => x.visitId.toString() === vid) || null,
        consultation: consultations.find((x) => x.visitId.toString() === vid) || null,
        labResults: labResults.filter((x) => x.visitId.toString() === vid),
        dispense: dispenses.find((x) => x.visitId.toString() === vid) || null,
        bill: bills.find((x) => x.visitId.toString() === vid) || null,
      };
    });

    res.json({ patient, timeline });
  } catch (err) { next(err); }
}

// ── Admin DPDP Patient Data Export ──
export async function exportPatientRecord(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const patient = await Patient.findOne({ _id: req.params.id, hospitalId }).lean();
    if (!patient) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } }); return; }

    const visits = await Visit.find({ patientId: patient._id, hospitalId }).lean();
    const visitIds = visits.map((v) => v._id);
    const [vitals, consultations, labResults, dispenses, bills] = await Promise.all([
      Vitals.find({ visitId: { $in: visitIds } }).lean(),
      Consultation.find({ visitId: { $in: visitIds } }).lean(),
      LabResult.find({ visitId: { $in: visitIds } }).lean(),
      Dispense.find({ visitId: { $in: visitIds } }).lean(),
      Bill.find({ visitId: { $in: visitIds } }).lean(),
    ]);

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'EXPORT',
      entityType: 'Patient',
      entityId: patient._id.toString(),
      after: { exportType: 'DPDP_PATIENT_DATA', visitCount: visits.length },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({
      exportedAt: new Date().toISOString(),
      patient,
      visits,
      vitals,
      consultations,
      labResults,
      dispenses,
      bills,
    });
  } catch (err) { next(err); }
}

// ── Admin DPDP Patient Erasure / Anonymization ──
export async function deletePatientRecord(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const patient = await Patient.findOne({ _id: req.params.id, hospitalId });
    if (!patient) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } }); return; }

    const beforeSnap = { token: patient.token, uhid: patient.uhid };
    patient.name = `Erased Patient (${patient.token})`;
    patient.phone = undefined;
    patient.caregiver = undefined;
    patient.abhaId = undefined;
    patient.allergies = [];
    await patient.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'DELETE',
      entityType: 'Patient',
      entityId: patient._id.toString(),
      before: beforeSnap,
      after: { anonymized: true },
      reason: 'Admin DPDP erasure request',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({ message: 'Patient PII anonymized and logged in audit trail.', patientId: patient._id });
  } catch (err) { next(err); }
}

// ── Simulated UPI Payment QR Intent ──
export async function getBillUpiQr(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const bill = await Bill.findOne({ _id: req.params.id, hospitalId }).lean();
    if (!bill) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bill not found.' } }); return; }

    const [visit, hospital] = await Promise.all([
      Visit.findById(bill.visitId).populate('patientId', 'token').lean(),
      Hospital.findById(hospitalId).lean(),
    ]);

    const payload = await upiAdapter.createPaymentIntent({
      billId: bill._id.toString(),
      hospitalName: hospital?.name || 'VaidyaVani Hospital',
      amount: bill.total,
      token: (visit?.patientId as any)?.token || '',
    });

    res.json(payload);
  } catch (err) { next(err); }
}

