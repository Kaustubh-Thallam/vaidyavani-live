import { api } from './api-client';

/** Fetch CSRF token before state-changing requests */
export async function ensureCsrf() {
  await api.fetchCsrf();
}

// ── Patient ──
export async function registerPatient(data: any) {
  await ensureCsrf();
  return api.post('/patients', data);
}

export async function lookupPatients(params: { phone?: string; q?: string }) {
  const qs = new URLSearchParams();
  if (params.phone) qs.set('phone', params.phone);
  if (params.q) qs.set('q', params.q);
  return api.get<any[]>(`/patients/lookup?${qs}`);
}

export async function getFeeEstimate(patientId?: string) {
  const qs = patientId ? `?patientId=${encodeURIComponent(patientId)}` : '';
  return api.get<{
    consultationFee: number;
    triageFee: number;
    estimatedTotal: number;
    followUpWaived: boolean;
    followUpFreeDays: number;
    daysSinceLastVisit: number | null;
    currency: string;
    taxRatePercent: number;
  }>(`/patients/fee-estimate${qs}`);
}

export async function createVisitForExistingPatient(patientId: string, data: any) {
  await ensureCsrf();
  return api.post(`/patients/${patientId}/visits`, data);
}

export async function listPatients(search?: string, page = 1) {
  const params = new URLSearchParams({ page: String(page), limit: '20' });
  if (search) params.set('search', search);
  return api.get(`/patients?${params}`);
}

// ── Visits ──
export async function listVisits(params?: Record<string, string>) {
  const qs = new URLSearchParams(params);
  return api.get(`/visits?${qs}`);
}

export async function getVisit(id: string) {
  return api.get(`/visits/${id}`);
}

export async function getQueue(
  state: string,
  params?: { assignedDoctor?: string; unassigned?: boolean; includeCarryover?: boolean },
) {
  const qs = new URLSearchParams();
  if (params?.assignedDoctor) qs.set('assignedDoctor', params.assignedDoctor);
  if (params?.unassigned) qs.set('unassigned', 'true');
  if (params?.includeCarryover === false) qs.set('includeCarryover', 'false');
  const suffix = qs.toString() ? `?${qs}` : '';
  return api.get(`/visits/queue/${state}${suffix}`);
}

export async function getDisplayQueue(token?: string) {
  const url = token
    ? `/api/v1/visits/display-queue?token=${encodeURIComponent(token)}`
    : '/api/v1/visits/display-queue';
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Unable to load waiting display queue.');
  }
  return res.json();
}

export async function getPipeline() {
  return api.get('/visits/pipeline');
}

export async function transitionVisit(id: string, targetState: string, version: number, previousState?: string) {
  await ensureCsrf();
  return api.post(`/visits/${id}/transition`, { targetState, version, previousState });
}

export async function undoVisitTransition(id: string) {
  await ensureCsrf();
  return api.post(`/visits/${id}/undo`, {});
}

export async function updateVisitPriority(
  id: string,
  data: { priority: string; reason: string; version?: number },
) {
  await ensureCsrf();
  return api.post(`/visits/${id}/priority`, data);
}

// ── Clinical ──
export async function recordVitals(data: any) {
  await ensureCsrf();
  return api.post('/clinical/vitals', data);
}

export async function getVitals(visitId: string) {
  return api.get(`/clinical/vitals/${visitId}`);
}

export async function saveConsultation(data: any) {
  await ensureCsrf();
  return api.post('/clinical/consultations', data);
}

export async function getConsultation(visitId: string) {
  return api.get(`/clinical/consultations/${visitId}`);
}

export async function approveConsultation(id: string, version?: number) {
  await ensureCsrf();
  return api.post(`/clinical/consultations/${id}/approve`, { version });
}

export async function listTemplates() {
  return api.get<any[]>('/clinical/templates');
}

export async function createTemplate(data: any) {
  await ensureCsrf();
  return api.post('/clinical/templates', data);
}

export async function deleteTemplate(id: string) {
  await ensureCsrf();
  return api.delete(`/clinical/templates/${id}`);
}

export async function recordLabResult(data: any) {
  await ensureCsrf();
  return api.post('/clinical/lab-results', data);
}

export async function getLabResults(visitId: string) {
  return api.get(`/clinical/lab-results/${visitId}`);
}

export async function completeLabWork(visitId: string, version?: number) {
  await ensureCsrf();
  return api.post(`/clinical/lab-results/${visitId}/complete`, { version });
}

export async function dispenseItems(data: any) {
  await ensureCsrf();
  return api.post('/clinical/dispense', data);
}

export async function createBill(data: any) {
  await ensureCsrf();
  return api.post('/clinical/bills', data);
}

export async function previewBill(visitId: string) {
  return api.get(`/clinical/bills/preview/${visitId}`);
}

export async function settleBill(id: string, paymentMethod: string, version?: number) {
  await ensureCsrf();
  return api.post(`/clinical/bills/${id}/settle`, { paymentMethod, version });
}

export async function getBill(visitId: string) {
  return api.get(`/clinical/bills/${visitId}`);
}

export async function listDrugs() {
  return api.get('/clinical/drugs');
}

export async function reviewClinicalDrug(
  id: string,
  data: { clinicalStatus: 'verified' | 'demo_unverified' | 'deprecated'; formularySource?: string; reviewNotes?: string },
) {
  await ensureCsrf();
  return api.patch(`/clinical/drugs/${id}/review`, data);
}

// ── Voice / AI ──
export async function extractTranscript(data: {
  transcript: string;
  desk: string;
  language: string;
  patientName?: string;
}) {
  await ensureCsrf();
  return api.post('/voice/extract', data);
}

export async function logVoiceEvent(data: any) {
  await ensureCsrf();
  return api.post('/voice/events', data);
}

export async function updateVoiceEvent(id: string, data: { editedFields: string[]; finalJson?: Record<string, unknown> }) {
  await ensureCsrf();
  return api.patch(`/voice/events/${id}`, data);
}

export async function transcribeAudio(data: { audioBase64: string; mimeType: string; language: string }) {
  await ensureCsrf();
  return api.post('/voice/transcribe', data);
}

// ── Phase 4: Interop, FHIR, Care Card, ABHA, Patient Record ──
export async function getVisitFhir(visitId: string) {
  return api.get(`/visits/${visitId}/fhir`);
}

export async function generateCareCardLink(visitId: string) {
  await ensureCsrf();
  return api.post<{ token: string; url: string; expiresAt: string }>(`/visits/${visitId}/care-card-link`, {});
}

export async function sendCareCard(visitId: string, data?: { phone?: string; channel?: 'sms' | 'whatsapp' }) {
  await ensureCsrf();
  return api.post<{ url: string; expiresAt: string; delivery: any }>(`/visits/${visitId}/send-care-card`, data || {});
}

export async function getPublicCareCard(token: string) {
  const res = await fetch(`/api/v1/care-card?token=${encodeURIComponent(token)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Care card unavailable or expired.');
  }
  return res.json();
}

export async function submitCareCardTeachBack(token: string, selectedAnswer: string) {
  const res = await fetch('/api/v1/care-card/teach-back', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, selectedAnswer }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Failed to check answer.');
  }
  return res.json();
}

// ── Dawa Saathi: Counter Pack Plan, Stock Batch Appearance & Public Medicine Hub ──
export async function receiveDrugBatch(
  drugId: string,
  data: {
    batchNumber: string;
    expiryDate: string;
    qty: number;
    appearance?: { shape: string; colour: string };
  },
) {
  await ensureCsrf();
  return api.post(`/clinical/drugs/${drugId}/batches`, data);
}

export async function getDispensePlan(visitId: string) {
  return api.get<{
    visitId: string;
    medicineCode: string | null;
    medicineHubUrl: string | null;
    risk: any;
    schedulePlan: any;
    formulary: { allVerified: boolean; unverifiedDrugs: Array<{ code: string; name: string; clinicalStatus: string }> };
    existingDispense: any;
  }>(`/clinical/dispense/plan/${visitId}`);
}

export async function recordCounterTeachBack(
  visitId: string,
  data: {
    required: boolean;
    status: 'passed' | 'demonstrated' | 'skipped' | 'not_required';
    attempts: number;
    spokenTranscript?: string;
    overrideReason?: string;
  },
) {
  await ensureCsrf();
  return api.post(`/clinical/dispense/${visitId}/teach-back`, data);
}

export async function printDispenseKit(
  visitId: string,
  data?: { overrideUnverified?: boolean; overrideReason?: string },
) {
  await ensureCsrf();
  return api.post<{
    visitId: string;
    medicineCode: string;
    medicineHubUrl: string;
    hospital: any;
    patient: any;
    risk: any;
    schedulePlan: any;
    printedWithUnverifiedOverride: boolean;
    printedWithUnverifiedOverrideReason?: string;
    printedAt: string;
  }>(`/clinical/dispense/${visitId}/kit-print`, data || {});
}

export async function getMedicineHubTeaser(code: string) {
  const res = await fetch(`/api/v1/medicine-hub/${encodeURIComponent(code)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Unable to look up medicine hub code.');
  }
  return res.json();
}

export async function unlockMedicineHub(code: string, pin: string) {
  const res = await fetch(`/api/v1/medicine-hub/${encodeURIComponent(code)}/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const e: any = new Error(err?.error?.message || 'Unable to unlock medicine hub.');
    e.code = err?.error?.code;
    e.details = err?.error?.details;
    throw e;
  }
  return res.json();
}

export async function queryMedicinePillFinder(
  code: string,
  body: { pin: string; shape?: string; colour?: string },
) {
  const res = await fetch(`/api/v1/medicine-hub/${encodeURIComponent(code)}/pill-finder`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Unable to check pill appearance.');
  }
  return res.json();
}

export async function ackMedicineDose(
  code: string,
  body: { pin: string; slot?: string; drugCode?: string; actor?: 'patient' | 'caregiver'; reminderId?: string },
) {
  const res = await fetch(`/api/v1/medicine-hub/${encodeURIComponent(code)}/dose-ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || 'Unable to record dose.');
  }
  return res.json();
}

export async function getPatientTimeline(patientId: string) {
  return api.get(`/patients/${patientId}/timeline`);
}

export async function linkPatientAbha(patientId: string, abhaId: string) {
  await ensureCsrf();
  return api.post(`/patients/${patientId}/abha`, { abhaId });
}

export async function exportPatientData(patientId: string) {
  return api.get(`/patients/${patientId}/export`);
}

export async function deletePatientData(patientId: string) {
  await ensureCsrf();
  return api.delete(`/patients/${patientId}`);
}

export async function getBillUpiQr(billId: string) {
  await ensureCsrf();
  return api.post<{
    simulated: boolean;
    badge: string;
    provider?: string;
    upiUri: string;
    vpa: string;
    amount: number;
    referenceId: string;
    webhookEndpoint?: string;
  }>(
    `/clinical/bills/${billId}/upi-qr`,
    {},
  );
}

// ── Phase 5: Admin, Insights, Pilot Report, Audit Log, Notifications ──
export async function getInsights(params?: { from?: string; to?: string; telemetry?: 'live' | 'all'; branchCode?: string }) {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.telemetry) qs.set('telemetry', params.telemetry);
  if (params?.branchCode) qs.set('branchCode', params.branchCode);
  return api.get(`/admin/insights?${qs}`);
}

export function getInsightsCsvUrl(params?: { from?: string; to?: string; telemetry?: 'live' | 'all'; branchCode?: string }): string {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.telemetry) qs.set('telemetry', params.telemetry);
  if (params?.branchCode) qs.set('branchCode', params.branchCode);
  return `/api/v1/admin/insights/csv?${qs}`;
}

export async function getPilotReport(params?: { from?: string; to?: string; telemetry?: 'live' | 'all'; branchCode?: string }) {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.telemetry) qs.set('telemetry', params.telemetry);
  if (params?.branchCode) qs.set('branchCode', params.branchCode);
  return api.get(`/admin/pilot-report?${qs}`);
}

export async function updatePilotBaseline(data: Record<string, number | undefined>) {
  await ensureCsrf();
  return api.put('/admin/pilot-baseline', data);
}

export async function listAdminUsers(branchCode?: string) {
  const qs = new URLSearchParams();
  if (branchCode) qs.set('branchCode', branchCode);
  const query = qs.toString();
  return api.get(`/admin/users${query ? `?${query}` : ''}`);
}

export async function createAdminUser(data: {
  name: string;
  email: string;
  password: string;
  role: string;
  roomNumber?: string;
  department?: string;
  branchCode?: string;
}) {
  await ensureCsrf();
  return api.post('/admin/users', data);
}

export async function updateAdminUser(
  id: string,
  data: { name?: string; role?: string; active?: boolean; roomNumber?: string; department?: string; branchCode?: string },
) {
  await ensureCsrf();
  return api.patch(`/admin/users/${id}`, data);
}

export async function importFormularyCsv(data: { csv: string; formularySource?: string }) {
  await ensureCsrf();
  return api.post<{ importedCount: number; createdCount: number; updatedCount: number; skippedCount: number; errors: any[] }>(
    '/admin/drugs/import-csv',
    data,
  );
}

export async function completeClinicOnboarding() {
  await ensureCsrf();
  return api.post<{ ok: boolean; onboardingCompletedAt: string; displayToken: string; staffCount: number; drugCount: number }>(
    '/admin/onboarding/complete',
    {},
  );
}

export async function getHospitalSettings() {
  return api.get('/admin/settings');
}

export async function updateHospitalSettings(data: Record<string, unknown>) {
  await ensureCsrf();
  return api.put('/admin/settings', data);
}

export async function updateDrugStock(id: string, data: { stock?: number; reorderLevel?: number; unitPrice?: number }) {
  await ensureCsrf();
  return api.patch(`/admin/drugs/${id}`, data);
}

export async function createAdminDrug(data: Record<string, unknown>) {
  await ensureCsrf();
  return api.post('/admin/drugs', data);
}

export async function reviewAdminDrug(
  id: string,
  data: { clinicalStatus: 'verified' | 'demo_unverified' | 'deprecated'; formularySource?: string; reviewNotes?: string },
) {
  await ensureCsrf();
  return api.patch(`/admin/drugs/${id}/review`, data);
}

export async function listAuditLogs(params?: Record<string, string | number>) {
  const qs = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== '' && v !== undefined) qs.set(k, String(v));
    }
  }
  return api.get(`/admin/audit?${qs}`);
}

export async function getNotifications() {
  return api.get('/notifications');
}

export async function markNotificationRead(id: string) {
  await ensureCsrf();
  return api.patch(`/notifications/${id}/read`, {});
}

export async function resetDemoData() {
  await ensureCsrf();
  return api.post('/admin/reset-demo', {});
}

export async function refreshDemoTimestamps() {
  await ensureCsrf();
  return api.post<{ ok: boolean; updatedVisits: number; updatedVoiceEvents: number; refreshedAt: string }>(
    '/admin/refresh-demo-timestamps',
    {},
  );
}

export async function verifyAuditChain() {
  return api.get<{ intact: boolean; verifiedCount: number; brokenAtSeq?: number; latestHash?: string }>('/admin/audit/verify');
}

export async function runFollowUpReminders() {
  await ensureCsrf();
  return api.post<{ checkedCount: number; sentCount: number; skippedNoPhone: number; dispatched: any[] }>('/admin/followups/run', {});
}

export async function getDisplayToken() {
  return api.get<{ displayToken: string; hospitalName: string }>('/admin/display-token');
}

// ── Phase 2: Turn Tracker, Call-Next Queue Operations, Marshal, Outbox & Chaos Day ──
export async function getPublicTracker(code: string) {
  const res = await fetch(`/api/v1/tracker/${encodeURIComponent(code.trim().toUpperCase())}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Tracker code unavailable or expired.');
  }
  return res.json();
}

export async function stepOutTracker(code: string, minutes = 20) {
  const res = await fetch(`/api/v1/tracker/${encodeURIComponent(code.trim().toUpperCase())}/step-out`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ minutes }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Unable to pause queue position.');
  }
  return res.json();
}

export async function rejoinTracker(code: string) {
  const res = await fetch(`/api/v1/tracker/${encodeURIComponent(code.trim().toUpperCase())}/rejoin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Unable to resume queue position.');
  }
  return res.json();
}

export async function callNextPatient(payload?: { visitId?: string; doctorId?: string }) {
  await ensureCsrf();
  return api.post<{ empty: boolean; visit: any; bumpedCount?: number; message?: string }>('/visits/call-next', payload || {});
}

export async function markPatientAbsent(visitId: string, version?: number) {
  await ensureCsrf();
  return api.post(`/visits/${visitId}/absent`, version !== undefined ? { version } : {});
}

export async function requeueVisit(visitId: string, version?: number) {
  await ensureCsrf();
  return api.post(`/visits/${visitId}/requeue`, version !== undefined ? { version } : {});
}

export async function recallVisit(visitId: string) {
  await ensureCsrf();
  return api.post<{ ok: boolean; shortToken: string; trackerUrl?: string; notificationQueued: boolean }>(`/visits/${visitId}/recall`, {});
}

export async function setDoctorDelay(data: { delayMinutes: number; reason?: string; doctorId?: string }) {
  await ensureCsrf();
  return api.post<{ ok: boolean; doctorId: string; doctorName: string; roomNumber?: string; delayMinutes: number; reason: string }>(
    '/visits/doctor-delay',
    data,
  );
}

export async function reassignVisitDoctor(visitId: string, doctorId: string, reason?: string) {
  await ensureCsrf();
  return api.post(`/visits/${visitId}/reassign`, { doctorId, reason });
}

export async function getQueueHealth() {
  return api.get<{
    waitingCount: number;
    triageWaitingCount: number;
    doctorWaitingCount: number;
    inConsultCount: number;
    steppedOutCount: number;
    noShowCount: number;
    oldestWaitMinutes: number;
    p1ActiveCount: number;
    bumpProtectedCount: number;
    idleConsults: Array<{ visitId: string; shortToken: string; doctorName: string; roomNumber: string; elapsedMinutes: number }>;
    doctors: Array<{ doctorId: string; name: string; roomNumber: string; runningLateMinutes: number; runningLateReason: string; queueLength: number; inConsultToken: string | null }>;
    outboxSummary: { pending: number; sent: number; delivered: number; failed: number; skipped: number };
    updatedAt: string;
  }>('/visits/health');
}

export async function getMarshalBoard() {
  return api.get<{
    waitingQueue: any[];
    steppedOutList: any[];
    noShowList: any[];
    doctors: Array<{ _id: string; name: string; roomNumber: string; department: string; runningLateMinutes: number; runningLateReason: string; waitingCount: number }>;
    updatedAt: string;
  }>('/visits/marshal');
}

export async function getAdminOutbox(params?: { status?: string; channel?: string; limit?: number }) {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.channel) qs.set('channel', params.channel);
  if (params?.limit) qs.set('limit', String(params.limit));
  return api.get<{ data: any[]; summary: Record<string, number> }>(`/admin/outbox?${qs}`);
}

export async function retryOutboxItem(id: string) {
  await ensureCsrf();
  return api.post(`/admin/outbox/${id}/retry`, {});
}

export async function triggerDryRunOutbox(data?: {
  visitId?: string;
  phone?: string;
  channel?: 'whatsapp' | 'sms' | 'voice';
  eventType?: string;
  language?: 'en' | 'hi' | 'te';
  reason?: string;
}) {
  await ensureCsrf();
  return api.post('/admin/outbox/dry-run', data || {});
}

export async function simulateInboundWebhook(data: {
  mode: 'sms' | 'ivr';
  from?: string;
  text?: string;
  trackerCode?: string;
  language?: 'en' | 'hi' | 'te';
}) {
  await ensureCsrf();
  return api.post('/admin/simulate-inbound', data);
}

export async function triggerChaosDay() {
  await ensureCsrf();
  return api.post<{
    ok: boolean;
    emergencyVisitId: string;
    emergencyShortToken: string;
    emergencyTrackerCode: string;
    emergencyTrackerUrl: string;
    doctorDelayMinutes: number;
    doctorName: string;
    affectedWaitingCount: number;
  }>('/admin/chaos-day', {});
}

export async function getSystemMetrics() {
  return api.get('/admin/metrics');
}

export async function getLiveCommsStatus(probe = false) {
  return api.get<{
    activeMessagingProvider: string;
    messagingSimulated: boolean;
    metaConfigured: boolean;
    twilioMessagingConfigured: boolean;
    twilioVoiceConfigured: boolean;
    publicBaseUrl: string;
    isPublicHttps: boolean;
    webhookUrls: {
      twilioVoiceInbound: string;
      twilioWhatsappInbound: string;
      metaWhatsappWebhook: string;
    };
    metaHealth?: {
      canSendMessage: string;
      displayPhoneNumber?: string;
      errors: Array<{ entityType: string; code: number; description: string }>;
    };
  }>(`/admin/live-comms/status${probe ? '?probe=true' : ''}`);
}

export async function sendLiveTestWhatsapp(data: {
  phone: string;
  language?: 'en' | 'hi' | 'te';
  message?: string;
  includeCardImage?: boolean;
}) {
  await ensureCsrf();
  return api.post<{ ok: boolean; delivery: any; pngUrl?: string; outboxId: string }>('/admin/live-comms/test-whatsapp', data);
}

export async function triggerLiveTestVoiceCall(data: {
  phone: string;
  language?: 'en' | 'hi' | 'te';
}) {
  await ensureCsrf();
  return api.post<{ ok: boolean; call: { callSid: string; status: string; to: string; from: string; webhookUrl: string } }>('/admin/live-comms/test-call', data);
}

export async function syncLiveWebhooks(baseUrl?: string) {
  await ensureCsrf();
  return api.post<{
    ok: boolean;
    skipped?: boolean;
    reason?: string;
    baseUrl: string;
    voiceNumber?: string;
    voiceUrl?: string;
    statusCallbackUrl?: string;
    whatsappInboundUrl?: string;
    metaWebhookUrl?: string;
  }>('/admin/live-comms/sync-webhooks', baseUrl ? { baseUrl } : {});
}

export async function runLiveSimulationStep(data: {
  scenarioId: 'fever_lab' | 'cardiac_p1' | 'pediatric_kitc';
  stepIndex: number;
  context: Record<string, any>;
  realWhatsappPhone?: string;
  preferredLanguage?: 'en' | 'hi' | 'te';
}) {
  return publicJson<{
    ok: boolean;
    scenarioId: 'fever_lab' | 'cardiac_p1' | 'pediatric_kitc';
    stepIndex: number;
    durationMs: number;
    todayKey: string;
    context: Record<string, any>;
    stageSummary: Record<string, any>;
    whatsappThread: Array<{
      _id?: string;
      eventType: string;
      channel: string;
      status: string;
      provider?: string;
      badge?: string;
      message: string;
      sentAt?: string;
      createdAt?: string;
      metadata?: Record<string, any>;
    }>;
  }>('/api/v1/simulation/step', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function resetLiveSimulation(createdIds?: {
  appointmentId?: string;
  visitId?: string;
  patientId?: string;
}) {
  return publicJson<{ ok: boolean; deletedCounts: number }>('/api/v1/simulation/reset', {
    method: 'POST',
    body: JSON.stringify({ createdIds }),
  });
}

// ── V2.1: QR/Voice Appointment Booking, Doctor Availability, AI Advisor & WhatsApp E2E ──

async function publicJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err?.error?.message || `Request failed (${res.status})`) as Error & {
      code?: string;
      status?: number;
      details?: unknown;
    };
    error.code = err?.error?.code;
    error.status = res.status;
    error.details = err?.error?.details;
    throw error;
  }
  return res.json() as Promise<T>;
}

export async function getPublicClinicRoster(hospitalId?: string) {
  const qs = hospitalId ? `?hospitalId=${encodeURIComponent(hospitalId)}` : '';
  return publicJson<{
    hospital: { id: string; name: string; address?: string; phone?: string; departments: string[] };
    doctors: Array<{
      id: string;
      _id: string;
      name: string;
      department: string;
      roomNumber?: string;
      availabilityStatus: 'AVAILABLE' | 'ON_BREAK' | 'STOPPED';
      breakUntil?: string;
      availabilityReason?: string;
      waitingCount: number;
      p50Minutes: number;
    }>;
    bookingUrl: string;
    telephony?: {
      voiceCallbackAvailable: boolean;
      twilioVoiceNumber: string | null;
      whatsappProvider: string;
      whatsappSimulated: boolean;
      whatsappSenderHint: string;
    };
  }>(`/api/v1/booking/public/roster${qs}`);
}

export async function requestPublicVoiceCallback(data: {
  phone: string;
  hospitalId?: string;
  language?: string;
}) {
  return publicJson<{
    ok: boolean;
    message: string;
    call: { callSid: string; status: string; to: string; from: string };
  }>('/api/v1/booking/public/voice-callback', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function recommendBookingSpecialist(data: {
  hospitalId?: string;
  complaint: string;
  age?: number;
  ageMonths?: number;
  sex?: string;
  language?: string;
}) {
  return publicJson<{
    recommendation: {
      department: string;
      confidence: number;
      reason: string;
      matchedKeywords: string[];
      source: string;
    };
    recommendedDoctor: any;
    doctors: any[];
  }>('/api/v1/booking/public/recommend', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function createPublicBooking(data: Record<string, unknown>) {
  return publicJson<{
    appointment: any;
    recommendation: any;
    qrPayload: string;
    barcodeValue: string;
    otpRequired: boolean;
    demoOtp?: string;
  }>('/api/v1/booking/public', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function verifyBookingOtp(code: string, otp: string) {
  return publicJson<{ ok: boolean; appointment: any }>(
    `/api/v1/booking/public/${encodeURIComponent(code)}/verify-otp`,
    { method: 'POST', body: JSON.stringify({ otp }) },
  );
}

export async function selfCheckInWithOtp(code: string, otp: string) {
  return publicJson<{
    ok: boolean;
    bookingCode: string;
    shortToken: string;
    trackerCode: string;
    trackerUrl: string;
  }>(`/api/v1/booking/public/${encodeURIComponent(code)}/self-check-in`, {
    method: 'POST',
    body: JSON.stringify({ otp }),
  });
}

export async function getPublicBookingStatus(code: string) {
  return publicJson<{
    hospital: { id: string; name: string; address?: string; phone?: string } | null;
    appointment: any;
    whatsappThread: any[];
  }>(`/api/v1/booking/public/${encodeURIComponent(code)}`);
}

export async function sendVoiceBookingTurn(data: {
  hospitalId?: string;
  language?: string;
  transcript: string;
  sessionState?: Record<string, unknown>;
  confirmBooking?: boolean;
  autoConfirmOtp?: boolean;
  doctorId?: string;
  readingHelp?: string;
}) {
  return publicJson<{
    status: 'COLLECTING' | 'AWAITING_CONSENT' | 'BOOKED';
    missingFields: string[];
    replyText: string;
    sessionState: Record<string, any>;
    recommendation?: any;
    recommendedDoctor?: any;
    appointment?: any;
    qrPayload?: string;
    barcodeValue?: string;
    demoOtp?: string;
  }>('/api/v1/booking/public/voice-turn', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function staffListAppointments(params?: {
  status?: string;
  q?: string;
  page?: number;
  limit?: number;
}) {
  const qs = new URLSearchParams();
  if (params?.status) qs.set('status', params.status);
  if (params?.q) qs.set('q', params.q);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));
  return api.get<{
    items: any[];
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  }>(`/booking/staff/appointments?${qs.toString()}`);
}

export async function staffScanLookup(code: string) {
  return api.get<{
    appointment: any;
    existingPatient: any;
    recommendation: any;
    doctors: any[];
  }>(`/booking/staff/scan/${encodeURIComponent(code)}`);
}

export async function staffCheckInAppointment(id: string, data: Record<string, unknown>) {
  await ensureCsrf();
  return api.post<{
    ok: boolean;
    bookingCode: string;
    patient: any;
    visit: any;
    dailyToken: string;
    shortToken: string;
    trackerCode: string;
    trackerUrl: string;
  }>(`/booking/staff/${encodeURIComponent(id)}/check-in`, data);
}

export async function staffRejectAppointment(id: string, reason: string) {
  await ensureCsrf();
  return api.post<{ ok: boolean; id: string; status: string; rejectedReason: string }>(
    `/booking/staff/${encodeURIComponent(id)}/reject`,
    { reason },
  );
}

export async function setDoctorAvailability(data: {
  status: 'AVAILABLE' | 'ON_BREAK' | 'STOPPED';
  breakMinutes?: number;
  reason?: string;
  doctorId?: string;
}) {
  await ensureCsrf();
  return api.post<{
    ok: boolean;
    doctorId: string;
    doctorName: string;
    roomNumber?: string;
    availabilityStatus: 'AVAILABLE' | 'ON_BREAK' | 'STOPPED';
    breakUntil?: string;
    availabilityReason?: string;
  }>('/visits/doctor-availability', data);
}

export async function broadcastToTriageQueue(data: {
  message: string;
  doctorId?: string;
  notifyTriageNurse?: boolean;
}) {
  await ensureCsrf();
  return api.post<{
    ok: boolean;
    doctorName: string;
    notifiedPatients: number;
    message: string;
    sentAt: string;
  }>('/visits/triage-broadcast', data);
}

export async function reassignDoctorQueueBatch(data: {
  fromDoctorId?: string;
  toDoctorId: string;
  reason?: string;
}) {
  await ensureCsrf();
  return api.post<{
    ok: boolean;
    reassignedCount: number;
    toDoctor: { id: string; name: string; roomNumber?: string; department?: string };
  }>('/visits/reassign-batch', data);
}

export async function getVisitWhatsappFeed(visitId: string) {
  return api.get<{
    visitId: string;
    shortToken: string;
    trackerCode?: string;
    medicineCode?: string;
    medicineCardSvgUrl?: string;
    bookingCode?: string;
    patient: any;
    items: any[];
  }>(`/visits/${encodeURIComponent(visitId)}/whatsapp-feed`);
}

export async function getOllamaModels(refresh = false) {
  return api.get<{
    available: boolean;
    baseUrl: string;
    models: Array<{ name: string; sizeBytes?: number; parameterSize?: string }>;
    configuredProvider?: string;
    configuredModel?: string | null;
  }>(`/voice/ollama-models${refresh ? '?refresh=1' : ''}`);
}

export async function aiSuggestConsultation(data: {
  visitId: string;
  complaint?: string;
  model?: string;
  preferOllama?: boolean;
}) {
  await ensureCsrf();
  return api.post<{
    differentialHints: Array<{ diagnosis: string; confidence: number; rationale: string }>;
    suggestedLabOrders: string[];
    suggestedMedications: Array<{
      drugCode: string;
      name: string;
      doseMg: number;
      frequency: string;
      days: number;
      instructions?: string;
      dosageForm?: string;
      quantityPerDose?: number;
      unit?: string;
      foodRelation?: string;
    }>;
    clinicalAdvice: string[];
    provider: string;
    model?: string;
    disclaimer: string;
  }>('/clinical/ai-suggest', data);
}

export async function streamAiSuggestConsultation(
  data: { visitId: string; complaint?: string; model?: string; preferOllama?: boolean },
  onToken: (tok: string) => void,
) {
  await ensureCsrf();
  const csrfMatch = typeof document !== 'undefined'
    ? document.cookie.match(/(?:^|;\s*)csrf_token=([^;]+)/)
    : null;
  const res = await fetch('/api/v1/clinical/ai-suggest/stream', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(csrfMatch ? { 'X-CSRF-Token': decodeURIComponent(csrfMatch[1]) } : {}),
    },
    body: JSON.stringify(data),
  });
  if (!res.ok || !res.body) {
    return aiSuggestConsultation(data);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: any = null;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    const value = chunk.value;
    if (!value) continue;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split('\n\n');
    buffer = frames.pop() || '';
    for (const frame of frames) {
      const evLine = frame.split('\n').find((l) => l.startsWith('event:'));
      const dataLine = frame.split('\n').find((l) => l.startsWith('data:'));
      if (!dataLine) continue;
      try {
        const parsed = JSON.parse(dataLine.slice(5).trim());
        const evName = evLine ? evLine.slice(6).trim() : 'message';
        if (evName === 'token' && parsed.text) onToken(parsed.text);
        if (evName === 'done') finalResult = parsed;
      } catch {
        // Ignore partial SSE JSON
      }
    }
  }
  return finalResult || aiSuggestConsultation(data);
}

export async function getHealthMetrics() {
  return publicJson<any>('/api/v1/health');
}
