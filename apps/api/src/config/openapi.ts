// ══════════════════════════════════════════════
// OpenAPI 3.0.3 Specification + Zero-Dependency HTML Explorer
// Served at GET /api/docs and GET /api/docs.json
// ══════════════════════════════════════════════

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'VaidyaVani OPD API',
    version: '1.0.0',
    description:
      'Voice-first, paperless hospital outpatient department (OPD) workflow API with deterministic safety rules, FHIR R4 export, signed Care Cards, and append-only audit logging.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  tags: [
    { name: 'Health', description: 'Service and database health' },
    { name: 'Auth', description: 'Cookie-based JWT authentication and CSRF' },
    { name: 'Patients', description: 'Registration, search, timeline, ABHA, DPDP' },
    { name: 'Visits', description: 'State machine queues, pipeline, undo, FHIR, Care Cards' },
    { name: 'Clinical', description: 'Triage vitals, doctor consultations, labs, pharmacy dispense, billing' },
    { name: 'Voice', description: 'Speech-to-text, PII-redacted extraction, telemetry' },
    { name: 'CareCard', description: 'Public signed expiring patient Care Card links' },
    { name: 'Admin', description: 'Insights, Pilot Report, users, settings, formulary governance, audit log' },
    { name: 'Webhooks', description: 'HMAC-SHA256 verified callbacks for PSP payments and messaging delivery' },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Health check',
        responses: { 200: { description: 'OK with MongoDB connectivity and uptime' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Sign in with email and password (sets httpOnly cookies)',
        responses: { 200: { description: 'Authenticated user profile' }, 401: { description: 'Invalid credentials' } },
      },
    },
    '/auth/csrf': {
      get: {
        tags: ['Auth'],
        summary: 'Issue double-submit CSRF cookie and token',
        responses: { 200: { description: 'Returns { csrfToken }' } },
      },
    },
    '/auth/refresh': {
      post: { tags: ['Auth'], summary: 'Rotate refresh/access cookies', responses: { 200: { description: 'Refreshed' } } },
    },
    '/auth/logout': {
      post: { tags: ['Auth'], summary: 'Clear cookies and log audit event', responses: { 200: { description: 'Signed out' } } },
    },
    '/patients': {
      get: { tags: ['Patients'], summary: 'List/search hospital patients (paginated)', responses: { 200: { description: 'Paginated patients' } } },
      post: { tags: ['Patients'], summary: 'Register patient, capture DPDP consent, auto-create REGISTERED visit', responses: { 201: { description: 'Created patient + visit + duplicateWarnings' } } },
    },
    '/patients/{id}/timeline': {
      get: { tags: ['Patients'], summary: 'Patient record and complete visit timeline', responses: { 200: { description: 'Patient + timeline entries' } } },
    },
    '/patients/{id}/abha': {
      post: { tags: ['Patients'], summary: 'Link ABHA Health ID via ABHA adapter (simulated)', responses: { 200: { description: 'Linked ABHA summary' } } },
    },
    '/patients/{id}/export': {
      get: { tags: ['Patients'], summary: 'Admin DPDP patient data export (JSON)', responses: { 200: { description: 'Full patient record JSON' } } },
    },
    '/patients/{id}': {
      delete: { tags: ['Patients'], summary: 'Admin DPDP patient PII erasure / anonymization', responses: { 200: { description: 'Anonymized' } } },
    },
    '/visits/pipeline': {
      get: { tags: ['Visits'], summary: "Today's visits grouped by pipeline state", responses: { 200: { description: 'State map' } } },
    },
    '/visits/queue/{state}': {
      get: { tags: ['Visits'], summary: 'Priority-sorted queue for a visit state', responses: { 200: { description: 'Visit array' } } },
    },
    '/visits/{id}/transition': {
      post: { tags: ['Visits'], summary: 'Optimistically-locked role-gated state transition', responses: { 200: { description: 'Updated visit' }, 409: { description: 'Version conflict' } } },
    },
    '/visits/{id}/undo': {
      post: { tags: ['Visits'], summary: 'Undo recent reversible transition within 60s window', responses: { 200: { description: 'Restored state' } } },
    },
    '/visits/{id}/fhir': {
      get: { tags: ['Visits'], summary: 'Export visit as FHIR R4 Bundle', responses: { 200: { description: 'FHIR R4 Bundle (collection)' } } },
    },
    '/visits/{id}/care-card-link': {
      post: { tags: ['Visits'], summary: 'Generate signed expiring Patient Care Card URL', responses: { 200: { description: 'Signed token & URL' } } },
    },
    '/visits/{id}/send-care-card': {
      post: { tags: ['Visits'], summary: 'Send Care Card link via SMS/WhatsApp adapter (simulated)', responses: { 200: { description: 'Delivery receipt' } } },
    },
    '/clinical/vitals': {
      post: { tags: ['Clinical'], summary: 'Record triage vitals and transition REGISTERED -> TRIAGED', responses: { 201: { description: 'Vitals + computed priority' } } },
    },
    '/clinical/consultations': {
      post: { tags: ['Clinical'], summary: 'Save doctor consultation with deterministic safety checks & optional overrideReason', responses: { 200: { description: 'Saved consultation + warnings' }, 422: { description: 'Safety block' } } },
    },
    '/clinical/consultations/{id}/approve': {
      post: { tags: ['Clinical'], summary: 'Approve consultation (transitions to LAB_PENDING or skips to PHARMACY)', responses: { 200: { description: 'Approved' } } },
    },
    '/clinical/lab-results': {
      post: { tags: ['Clinical'], summary: 'Record lab result with automatic low/high/critical flagging', responses: { 201: { description: 'Result + flag' } } },
    },
    '/clinical/lab-results/{visitId}/complete': {
      post: { tags: ['Clinical'], summary: 'Transition LAB_PENDING -> DOCTOR_REVIEW', responses: { 200: { description: 'Completed' } } },
    },
    '/clinical/dispense': {
      post: { tags: ['Clinical'], summary: 'Dispense medications, deduct stock, transition PHARMACY -> BILLING', responses: { 201: { description: 'Dispense record' } } },
    },
    '/clinical/bills': {
      post: { tags: ['Clinical'], summary: 'Create itemized OPD bill', responses: { 201: { description: 'Bill created' } } },
    },
    '/clinical/bills/{id}/settle': {
      post: { tags: ['Clinical'], summary: 'Settle bill and transition BILLING -> COMPLETED', responses: { 200: { description: 'Settled bill' } } },
    },
    '/clinical/bills/{id}/upi-qr': {
      post: { tags: ['Clinical'], summary: 'Generate simulated UPI QR payment intent', responses: { 200: { description: 'UPI URI' } } },
    },
    '/voice/extract': {
      post: { tags: ['Voice'], summary: 'PII-redacted structured field extraction for a desk (rule or LLM + fallback)', responses: { 200: { description: 'Extracted fields + confidence' } } },
    },
    '/voice/transcribe': {
      post: { tags: ['Voice'], summary: 'Server speech-to-text endpoint (Whisper/OpenAI/Gemini)', responses: { 200: { description: 'Transcript' }, 503: { description: 'Unconfigured' } } },
    },
    '/voice/events': {
      post: { tags: ['Voice'], summary: 'Log VoiceEvent telemetry', responses: { 201: { description: 'Logged event' } } },
    },
    '/care-card': {
      get: { tags: ['CareCard'], summary: 'Public read-only Patient Care Card via signed token', responses: { 200: { description: 'Care card data' }, 401: { description: 'Invalid or expired token' } } },
    },
    '/admin/insights': {
      get: { tags: ['Admin'], summary: 'Real operational insights from MongoDB (supports ?from=&to=)', responses: { 200: { description: 'Insights metrics' } } },
    },
    '/admin/insights/csv': {
      get: { tags: ['Admin'], summary: 'Export Insights metrics as CSV', responses: { 200: { description: 'text/csv attachment' } } },
    },
    '/admin/pilot-report': {
      get: { tags: ['Admin'], summary: 'Measured desk durations vs admin paper baseline', responses: { 200: { description: 'Pilot comparison table' } } },
    },
    '/admin/drugs/{id}/review': {
      patch: { tags: ['Admin'], summary: 'Formulary governance: mark drug verified, demo_unverified, or deprecated (logged to AuditLog)', responses: { 200: { description: 'Updated Drug record' } } },
    },
    '/admin/audit': {
      get: { tags: ['Admin'], summary: 'Read-only paginated AuditLog search & filter', responses: { 200: { description: 'Audit logs with diffs' } } },
    },
    '/admin/reset-demo': {
      post: { tags: ['Admin'], summary: 'Reset demo hospital & synthetic data (non-production only)', responses: { 200: { description: 'Seed summary' } } },
    },
    '/webhooks/payments': {
      post: { tags: ['Webhooks'], summary: 'HMAC-SHA256 verified PSP callback (x-payment-signature) settling Bill & Visit idempotently', responses: { 200: { description: 'Settled or idempotent' }, 401: { description: 'Invalid HMAC signature' } } },
    },
    '/webhooks/messaging': {
      post: { tags: ['Webhooks'], summary: 'HMAC-SHA256 verified messaging delivery receipt callback (x-messaging-signature)', responses: { 200: { description: 'Recorded' }, 401: { description: 'Invalid HMAC signature' } } },
    },
  },
};

export function renderOpenApiHtml(): string {
  const pathsHtml = Object.entries(openApiSpec.paths)
    .map(([path, methods]) =>
      Object.entries(methods as Record<string, any>)
        .map(
          ([method, meta]) => `
        <div class="ep">
          <span class="badge ${method}">${method.toUpperCase()}</span>
          <code>/api/v1${path}</code>
          <span class="tag">${(meta.tags || []).join(', ')}</span>
          <p>${meta.summary || ''}</p>
        </div>`,
        )
        .join(''),
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>VaidyaVani API Documentation (OpenAPI 3.0)</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #FFFCE8; color: #17201D; max-width: 920px; margin: 0 auto; padding: 32px 20px; }
    h1 { color: #0B4F44; margin-bottom: 4px; }
    .sub { color: #556; margin-bottom: 24px; }
    .bar { margin-bottom: 24px; }
    .bar a { display: inline-block; padding: 8px 14px; border-radius: 10px; background: #0B4F44; color: #fff; text-decoration: none; font-size: 14px; }
    .ep { background: #fff; border: 1px solid #E8E2C4; border-radius: 14px; padding: 14px 18px; margin-bottom: 10px; }
    .ep p { margin: 6px 0 0; font-size: 14px; color: #445; }
    .badge { display: inline-block; min-width: 62px; text-align: center; padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 700; margin-right: 10px; }
    .get { background: #e0f2fe; color: #0369a1; }
    .post { background: #dcfce7; color: #15803d; }
    .put, .patch { background: #fef3c7; color: #b45309; }
    .delete { background: #fee2e2; color: #b91c1c; }
    code { font-size: 14px; font-weight: 600; }
    .tag { float: right; font-size: 12px; color: #0B4F44; background: #0B4F4415; padding: 2px 8px; border-radius: 99px; }
  </style>
</head>
<body>
  <h1>VaidyaVani OPD API</h1>
  <p class="sub">${openApiSpec.info.description}</p>
  <div class="bar"><a href="/api/docs.json">Download OpenAPI 3.0.3 JSON</a></div>
  ${pathsHtml}
</body>
</html>`;
}

