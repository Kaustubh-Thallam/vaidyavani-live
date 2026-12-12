export type LandingLang = 'en' | 'hi' | 'te';

export interface LandingCopy {
  langLabel: string;
  needsNativeReview: boolean;
  nav: {
    problem: string;
    voice: string;
    tracker: string;
    medicine: string;
    doctor: string;
    proof: string;
    enterDemo: string;
    menu: string;
  };
  acts: Array<{ id: string; time: string; label: string }>;
  hero: {
    eyebrow: string;
    headline: string;
    subheadline: string;
    primaryCta: string;
    secondaryCta: string;
    trustItems: string[];
    demoBadge: string;
    demoTrySample: string;
    demoMicBtn: string;
    demoListening: string;
    demoSynced: string;
    demoReviewHint: string;
    sampleSentence: string;
    sampleFields: {
      name: string;
      age: string;
      sex: string;
      phone: string;
      allergy: string;
      complaint: string;
    };
  };
  problem: {
    badge: string;
    beat1Time: string;
    beat1Title: string;
    beat1Body: string;
    beat2Time: string;
    beat2Title: string;
    beat2Body: string;
    beat1Tab: string;
    beat2Tab: string;
  };
  desks: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: Array<{
      id: string;
      name: string;
      time: string;
      promise: string;
      claySrc: string;
      shotSrc: string;
    }>;
  };
  voiceAgent: {
    eyebrow: string;
    statusChip: string;
    title: string;
    subtitle: string;
    replay: string;
    listen: string;
    speaking: string;
    lines: Array<{ who: 'patient' | 'agent'; text: string }>;
    slots: { name: string; doctor: string; date: string; time: string; phone: string };
    whatsappNote: string;
  };
  appointment: {
    eyebrow: string;
    statusChip: string;
    title: string;
    subtitle: string;
    tapPrompt: string;
    checkedInLabel: string;
    expiredLabel: string;
    tickets: Array<{ id: string; label: string; slot: string }>;
  };
  tracker: {
    eyebrow: string;
    title: string;
    subtitle: string;
    windowPrefix: string;
    normalWindow: string;
    shiftedWindow: string;
    emergencyBanner: string;
    stepOutBtn: string;
    steppedOutActive: string;
    queueTvLabel: string;
  };
  medicine: {
    eyebrow: string;
    title: string;
    subtitle: string;
    slots: Array<{ key: 'morning' | 'afternoon' | 'night' | 'sos'; title: string; subtitle: string; pills: string; colorClass: string }>;
    matcherTitle: string;
    matcherSubtitle: string;
    shapes: Array<{ id: string; label: string; bag: string }>;
    swappedTrigger: string;
    swappedWarning: string;
    listenLabel: string;
  };
  book: {
    eyebrow: string;
    title: string;
    subtitle: string;
    pages: Array<{ id: string; title: string; subtitle: string; badge: string; body: string }>;
  };
  doctorSafety: {
    eyebrow: string;
    title: string;
    subtitle: string;
    banner: string;
    safeLabel: string;
    safeNote: string;
    blockCode: string;
    blockTitle: string;
    blockReason: string;
    decideBtn: string;
  };
  journey: {
    eyebrow: string;
    title: string;
    subtitle: string;
    stations: Array<{ step: string; title: string; actor: string; channel: string; note: string }>;
  };
  proof: {
    eyebrow: string;
    title: string;
    subtitle: string;
    cards: Array<{ metric: string; label: string; source: string; tag: string }>;
  };
  personas: {
    eyebrow: string;
    title: string;
    items: Array<{ id: string; role: string; pain: string; answer: string }>;
  };
  honesty: {
    eyebrow: string;
    title: string;
    realTitle: string;
    realItems: string[];
    protoTitle: string;
    protoItems: string[];
    simTitle: string;
    simItems: string[];
    knownLimitsCta: string;
  };
  cta: {
    eyebrow: string;
    title: string;
    subtitle: string;
    enterBtn: string;
    qrTitle: string;
    qrHint: string;
    architectureLink: string;
    calmToggle: string;
    themeToggle: string;
    teamLine: string;
    indicReviewNote: string;
  };
}

export const LANDING_HERO_HEADLINES: Array<{ lang: LandingLang; script: string; text: string }> = [
  { lang: 'en', script: 'English', text: 'Speak once. Care safely.' },
  { lang: 'hi', script: 'हिन्दी', text: 'एक बार बोलिए। सुरक्षित इलाज पाइए।' },
  { lang: 'te', script: 'తెలుగు', text: 'ఒక్కసారి చెప్పండి. సురక్షితంగా చికిత్స పొందండి.' },
];

export const LANDING_COPY: Record<LandingLang, LandingCopy> = {
  en: {
    langLabel: 'English',
    needsNativeReview: false,
    nav: {
      problem: 'Problem',
      voice: 'Voice',
      tracker: 'Tracker',
      medicine: 'Medicine',
      doctor: 'Doctor',
      proof: 'Proof',
      enterDemo: 'Enter live demo',
      menu: 'Menu',
    },
    acts: [
      { id: 'hero', time: '08:55', label: 'Start' },
      { id: 'problem', time: '09:40', label: 'The Wait' },
      { id: 'desks', time: '10:42', label: 'Six Desks' },
      { id: 'voice-agent', time: '09:02', label: 'Phone Call' },
      { id: 'tracker', time: '11:20', label: 'Turn Tracker' },
      { id: 'medicine', time: '11:55', label: 'Dawa Saathi' },
      { id: 'doctor', time: '11:30', label: 'Safety Rules' },
      { id: 'proof', time: '12:12', label: 'Proof & Demo' },
    ],
    hero: {
      eyebrow: 'Voice-First OPD Operating System · India',
      headline: 'Speak once. Care safely.',
      subheadline:
        'The voice-first clinic system that fills six desks from one natural utterance, tells families when their turn is coming, and packs every dose so elders never mix up pills.',
      primaryCta: 'Enter live demo',
      secondaryCta: 'Follow a patient’s day',
      trustItems: [
        'English · हिन्दी · తెలుగు',
        'Calm fallback on slow clinic PCs',
        'Deterministic 422 safety rules',
        'AES-256-GCM PII & no invented metrics',
      ],
      demoBadge: 'Interactive preview · Demo with sample data',
      demoTrySample: 'Try sample utterance',
      demoMicBtn: 'Speak sample',
      demoListening: 'Listening & parsing…',
      demoSynced: '6 fields synced',
      demoReviewHint: 'Amber = review phone/allergy before saving',
      sampleSentence: '"Lakshmi Devi, age 64, female, phone 9876543210, allergic to sulfa, dizziness for 2 days"',
      sampleFields: {
        name: 'Lakshmi Devi',
        age: '64 yrs',
        sex: 'Female',
        phone: '9876543210',
        allergy: 'Sulfa drugs',
        complaint: 'Dizziness × 2 days',
      },
    },
    problem: {
      badge: '09:40 · The Clinic Reality',
      beat1Time: '09:40 · Corridor uncertainty',
      beat1Title: 'Hours in the queue. No idea when it’s your turn.',
      beat1Body:
        'Patients and older caregivers stay anchored to wooden benches for fear of missing a shouted name, re-explaining symptoms at every counter.',
      beat2Time: '12:45 · Home confusion',
      beat2Title: 'The paper envelope goes home. The instructions go missing.',
      beat2Body:
        'Loose strips look identical when ink fades or reading English dosage lines is hard—turning recovery into guesswork after dark.',
      beat1Tab: '09:40 · The Queue',
      beat2Tab: '12:45 · Loose Pills',
    },
    desks: {
      eyebrow: '10:42 · Unified Outpatient Flow',
      title: 'One voice. Six desks. No re-typing.',
      subtitle: 'Live captures from the seeded VaidyaVani workspace—paired with our studio desk stations.',
      items: [
        { id: 'reception', name: 'Reception', time: '10:42', promise: '1 voice burst registers patient, UHID lookup & DPDP consent.', claySrc: '/landing/desk-tile-reception.webp', shotSrc: '/landing/shots/desk-reception.webp' },
        { id: 'triage', name: 'Triage', time: '10:49', promise: 'Spoken vitals compute deterministic P1–P5 urgency.', claySrc: '/landing/desk-tile-triage.webp', shotSrc: '/landing/shots/desk-triage.webp' },
        { id: 'doctor', name: 'Doctor', time: '11:20', promise: 'Clinical Assist drafts Rx; hard safety engine checks allergies & dose.', claySrc: '/landing/desk-tile-doctor.webp', shotSrc: '/landing/shots/desk-doctor.webp' },
        { id: 'lab', name: 'Lab', time: '11:38', promise: 'Structured results flow back directly to Doctor Review.', claySrc: '/landing/desk-tile-lab.webp', shotSrc: '/landing/shots/desk-lab.webp' },
        { id: 'pharmacy', name: 'Pharmacy', time: '11:55', promise: 'FEFO batch pickup + Risk-Stratified Slot Pouches & Teach-Back.', claySrc: '/landing/desk-tile-pharmacy.webp', shotSrc: '/landing/shots/desk-pharmacy.webp' },
        { id: 'billing', name: 'Billing', time: '12:12', promise: 'Automated follow-up waiver tariff + 80mm thermal token slip.', claySrc: '/landing/desk-tile-billing.webp', shotSrc: '/landing/shots/desk-billing.webp' },
      ],
    },
    voiceAgent: {
      eyebrow: '09:02 · Morning Call',
      statusChip: 'Prototype · Simulated call over the web',
      title: 'The hospital phone, answered. In your language.',
      subtitle: 'Inspect how multi-lingual call slots resolve calmly before a patient leaves home (audio only plays on click).',
      replay: 'Replay dialogue',
      listen: 'Listen (browser voice)',
      speaking: 'Playing sample…',
      lines: [
        { who: 'patient', text: 'Namaste, I want to book Dr. Rao tomorrow morning for Amma.' },
        { who: 'agent', text: 'I can help. May I confirm the patient’s full name and mobile number?' },
        { who: 'patient', text: 'Meenakshi Iyer, phone 98490 22110. Around 10:30 AM works.' },
        { who: 'agent', text: 'Reserved 10:30 AM with Dr. Rao. Check in at the kiosk upon arrival.' },
      ],
      slots: { name: 'Meenakshi Iyer', doctor: 'Dr. Kavita Rao', date: 'Tomorrow', time: '10:30 AM', phone: '98490 22110' },
      whatsappNote: 'Simulated booking QR pass dispatched · Scan at desk upon arrival',
    },
    appointment: {
      eyebrow: '10:15 · Zero Ghost Queues',
      statusChip: 'Prototype · Check-In Kiosk Concept',
      title: 'Anyone can book. Only people who arrive get queued.',
      subtitle: 'Tap a booking pass below to watch verified arrival convert into a live droplet while unclaimed holds expire automatically.',
      tapPrompt: 'Click a ticket to simulate physical kiosk check-in:',
      checkedInLabel: 'Token OP 19 active in lobby',
      expiredLabel: 'Released after grace window',
      tickets: [
        { id: 't1', label: '09:30 Hold · Unclaimed', slot: 'Expired' },
        { id: 't2', label: '10:15 Meenakshi I.', slot: 'Arrived' },
        { id: 't3', label: '10:30 Hold · Unclaimed', slot: 'Expired' },
        { id: 't4', label: '10:45 Hold · Unclaimed', slot: 'Expired' },
      ],
    },
    tracker: {
      eyebrow: '11:20 · Turn Tracker',
      title: 'Know when it is your turn. Walk, eat, breathe.',
      subtitle: 'Zero-PII live ETA windows shift honestly when P1 emergencies enter—so families never miss their consultation.',
      windowPrefix: 'Estimated turn:',
      normalWindow: '11:40 – 12:00 (2 ahead)',
      shiftedWindow: '11:55 – 12:20 (P1 emergency prioritized)',
      emergencyBanner: 'P1 priority patient safely prioritized ahead in queue',
      stepOutBtn: 'Step out for 20 minutes',
      steppedOutActive: 'Deferred +3 positions · Reply 1 via SMS to rejoin',
      queueTvLabel: 'Lobby Display (/display) — Zero PII',
    },
    medicine: {
      eyebrow: '11:55 · Dawa Saathi',
      title: 'The instructions travel with the medicine. Not the envelope.',
      subtitle: 'Colour-and-sunlight coded slot bags pair physical batch pictograms with your unlocked phone hub.',
      slots: [
        { key: 'morning', title: 'Morning · Sun', subtitle: 'After light breakfast', pills: 'Paracetamol 500mg (1 tab) · Amoxicillin 500mg', colorClass: 'border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/30' },
        { key: 'afternoon', title: 'Noon · High Sun', subtitle: 'With lunch water', pills: 'Electrolyte ORS Sachet', colorClass: 'border-orange-500/50 bg-orange-50/70 dark:bg-orange-950/30' },
        { key: 'night', title: 'Night · Moon', subtitle: 'Before sleep (cut-off 22:00)', pills: 'Cetirizine 10mg · Vitamin D3', colorClass: 'border-indigo-500/50 bg-indigo-50/70 dark:bg-indigo-950/30' },
        { key: 'sos', title: 'As Needed · SOS', subtitle: 'Ask pharmacist first', pills: 'Fever spike protocol note', colorClass: 'border-border bg-white/80 dark:bg-dark-card' },
      ],
      matcherTitle: 'Which tablet is this?',
      matcherSubtitle: 'Elders match colour & shape against only their active dispensed prescription:',
      shapes: [
        { id: 'white-round', label: 'White · Oblong', bag: 'morning' },
        { id: 'coral-cap', label: 'Coral Capsule', bag: 'morning' },
        { id: 'indigo-oval', label: 'Blue · Small Round', bag: 'night' },
      ],
      swappedTrigger: 'Simulate wrong-patient bag check',
      swappedWarning: 'GUARDRAIL ALERT: Bag token mismatch — DO NOT take. Confirm token with pharmacist.',
      listenLabel: 'Listen in browser',
    },
    book: {
      eyebrow: '12:05 · Bilingual Care Card',
      title: 'Your visit, as a book you can listen to.',
      subtitle: 'Clean tactile booklet summarizing diagnosis, morning-noon-night slots, follow-up date, and plain red flags.',
      pages: [
        { id: 'summary', title: 'Page 1 · Visit Summary', subtitle: 'OP 19 · Dr. Kavita Rao', badge: 'Verified Clinician Plan', body: 'Diagnosis documented clearly in simple patient vocabulary with direct phone/counter helpline fallback.' },
        { id: 'slots', title: 'Page 2 · Slot Schedule', subtitle: 'Sun · Noon · Moon', badge: 'Dawa Saathi Icons', body: 'Each dispensed medicine is grouped by time of day with exact after-food meal guidance templates.' },
        { id: 'followup', title: 'Page 3 · Follow-up & Diet', subtitle: 'Return after 5 days', badge: 'Calendar & SMS Ready', body: 'Hydration guidance and follow-up waiver eligibility carried automatically at billing.' },
        { id: 'teachback', title: 'Page 4 · Counter Teach-Back', subtitle: 'Patient repeats 3 points', badge: 'Kit C Required', body: 'High-risk regimens require confirmed verbal teach-back before pharmacy completes handover.' },
      ],
    },
    doctorSafety: {
      eyebrow: '11:30 · Deterministic Clinical Guardrails',
      title: 'AI suggests. Rules guard. Doctors decide.',
      subtitle: 'Voice parses draft text in seconds. Deterministic TypeScript rules block unsafe allergies, wrong pediatric doses, and deprecated items with HTTP 422.',
      banner: 'Decision support only. A licensed clinician must review and approve.',
      safeLabel: 'Paracetamol 500mg (1 tab BD × 3d)',
      safeNote: 'PASSED: No allergy match, within adult ceiling, formulary verified',
      blockCode: 'HTTP 422 · SAFETY_BLOCK',
      blockTitle: 'Amoxicillin 500mg blocked — matches recorded Sulfa / Penicillin class risk',
      blockReason: 'Cannot save or send to pharmacy without switching drug or recording audited override rationale.',
      decideBtn: 'Swap to safe alternative',
    },
    journey: {
      eyebrow: 'Architectural Flow',
      title: 'Every counter connected from morning ring to evening dose.',
      subtitle: 'Follow the mint token across all eight stations in a clean multi-tenant loop.',
      stations: [
        { step: '01', title: 'Phone Call', actor: 'Patient / Family', channel: 'Prototype / IVR concept', note: 'Optional booking context' },
        { step: '02', title: 'Check-In QR', actor: 'Front Kiosk', channel: 'Web / Token slip', note: 'Present patient receives OP number' },
        { step: '03', title: 'Reception', actor: 'Desk Staff', channel: 'Wispr / Mic (EN/HI/TE)', note: '1 sentence fills 6 fields + DPDP consent' },
        { step: '04', title: 'Queue Wait', actor: 'Waiters', channel: '/t/:code + /display TV', note: 'Zero-PII P50/P80 window updates' },
        { step: '05', title: 'Triage Vitals', actor: 'Nurse', channel: 'Voice + Vitals engine', note: 'P1–P5 deterministic urgency priority' },
        { step: '06', title: 'Doctor Consult', actor: 'Physician', channel: 'Clinical Rules Engine', note: '422 blocks unsafe allergies/peds dose' },
        { step: '07', title: 'Pharmacy Kit', actor: 'Pharmacist', channel: 'FEFO + Dawa Saathi', note: 'Morning/Noon/Night pouches + /m/:code' },
        { step: '08', title: 'Billing & Exit', actor: 'Desk / Patient', channel: '80mm slip + SHA-256 log', note: 'Audited tamper-evident handover' },
      ],
    },
    proof: {
      eyebrow: 'Verified Engineering Telemetry',
      title: 'We show our numbers and where they come from.',
      subtitle: 'No invented clinic counts or accuracy exaggerations—only measurements observed directly in our repository.',
      cards: [
        { metric: '186', label: 'Automated Shared & API Tests Passing', source: 'vitest (10 shared + 176 API across 14 suites) · 2026-12-10', tag: 'Measured Test Run' },
        { metric: '100 / 100', label: 'Lighthouse Accessibility Score (5 Routes)', source: 'docs/reviews/phase-7.md & Axe WCAG 2.2 AA Light/Dark · 2026-12-08', tag: 'Measured Audit' },
        { metric: '236.51 ms', label: 'Simulated 20-Clinic Burst API p95 (900 calls, 0% errors)', source: 'docs/reviews/phase-7.md · load:burst loopback · 2026-12-08', tag: 'Simulation' },
        { metric: '0.48 ms', label: 'Socket.IO Room Broadcast Lag p95 (<1000 ms)', source: 'docs/reviews/phase-7.md · display:{hospitalId} loopback · 2026-12-08', tag: 'Simulation' },
      ],
    },
    personas: {
      eyebrow: 'Built For Every Person In The Room',
      title: 'One coherent workflow, tailored to every hand it passes through.',
      items: [
        { id: 'receptionist', role: 'Receptionist', pain: 'Typing names while 12 queues wait behind a glass counter.', answer: 'Press W, speak once in Hindi/Telugu/English, verify highlighted fields.' },
        { id: 'nurse', role: 'Nurse', pain: 'Missing silent hypoxia or manually calculating P1 priority.', answer: 'Vitals engine flags critical thresholds and escalates queue position deterministically.' },
        { id: 'doctor', role: 'Doctor', pain: 'Alert fatigue vs missing an infant weight dose cap.', answer: 'Silent unless critical: hard HTTP 422 blocks prevent unsafe prescriptions cleanly.' },
        { id: 'pharmacist', role: 'Pharmacist', pain: 'Expired lots, look-alike generic pills, and rushed verbal advice.', answer: 'FEFO batch enforcement + colour-coded Day/Night pouches + Kit C Teach-Back.' },
        { id: 'owner', role: 'Clinic Owner', pain: 'Opaque bottlenecks and zero audit trail for staff overrides.', answer: 'Hospital feature flags, <30m onboarding CSV, and SHA-256 tamper-evident AuditLog.' },
        { id: 'patient', role: 'Patient', pain: 'Standing beside closed doors guessing if they missed their turn.', answer: 'Zero-PII Turn Tracker on any phone lets them step out and rejoin cleanly.' },
        { id: 'caregiver', role: 'Elder & Family', pain: 'Tiny English letters on strips mixed up late at night.', answer: 'Sunlight icons, colour bags, pill shape matcher, and spoken Medicine Hub guidance.' },
      ],
    },
    honesty: {
      eyebrow: 'Full Transparency',
      title: 'What is real, what is prototype, and what is simulated.',
      realTitle: 'Built & Verified Today',
      realItems: [
        '6-desk OPD workflow & optimistic-locked FSM',
        'Deterministic safety engine (allergy, adult cap, pediatric mg/kg)',
        'EN / HI / TE voice extraction & bundled offline fonts',
        'FEFO stock deductions, Dawa Saathi pouches, /t/:code & /m/:code',
        'AES-256-GCM PII encryption & SHA-256 AuditLog chain',
      ],
      protoTitle: 'Prototype Concept UI',
      protoItems: [
        'Automated telephonic inbound voice appointment booking flow (S3)',
        'Self-check-in lobby arrival ticket expiry kiosk interaction (S4)',
        'Interactive landing page sample mini-demo (no backend write)',
      ],
      simTitle: 'Simulated Default Adapters',
      simItems: [
        'SMS / WhatsApp / IVR Outbox delivery (SIMULATED adapter default)',
        'ABHA ID linking & verification stub (AbdmHttpAdapter)',
        'UPI settlement QR generator (LivePspUpiAdapter)',
      ],
      knownLimitsCta: 'Read full /known-limits disclosure',
    },
    cta: {
      eyebrow: 'Ready For Inspection',
      title: 'See it run.',
      subtitle: 'Sign in cleanly as Receptionist, Nurse, Doctor, Pharmacist, Billing, or Admin with seeded synthetic patients.',
      enterBtn: 'Enter live demo',
      qrTitle: 'Or inspect Turn Tracker',
      qrHint: 'Uses /login (Demo@1234 accounts listed on sign-in)',
      architectureLink: 'Read architecture & known limits',
      calmToggle: 'Calm mode',
      themeToggle: 'Theme',
      teamLine: 'VaidyaVani · Built with clinical safety discipline for Indian OPD clinics',
      indicReviewNote: 'English UI verified · Hindi & Telugu strings machine-drafted (`needs_native_review`) pending clinician native sign-off.',
    },
  },

  hi: {
    langLabel: 'हिन्दी',
    needsNativeReview: true,
    nav: {
      problem: 'समस्या',
      voice: 'वॉइस',
      tracker: 'टोकन ट्रैक',
      medicine: 'दवा साथी',
      doctor: 'डॉक्टर',
      proof: 'प्रमाण',
      enterDemo: 'लाइव डेमो देखें',
      menu: 'मेनू',
    },
    acts: [
      { id: 'hero', time: '08:55', label: 'प्रारंभ' },
      { id: 'problem', time: '09:40', label: 'प्रतीक्षा' },
      { id: 'desks', time: '10:42', label: 'छह डेस्क' },
      { id: 'voice-agent', time: '09:02', label: 'फ़ोन कॉल' },
      { id: 'tracker', time: '11:20', label: 'टर्न ट्रैकर' },
      { id: 'medicine', time: '11:55', label: 'दवा साथी' },
      { id: 'doctor', time: '11:30', label: 'सुरक्षा नियम' },
      { id: 'proof', time: '12:12', label: 'प्रमाण' },
    ],
    hero: {
      eyebrow: 'वॉइस-फर्स्ट OPD ऑपरेटिंग सिस्टम · भारत',
      headline: 'एक बार बोलिए। सुरक्षित इलाज पाइए।',
      subheadline:
        'वह वॉइस-फर्स्ट क्लिनिक प्रणाली जो एक वाक्य से छह डेस्क भरती है, परिवारों को बारी का सही समय बताती है, और हर खुराक को स्पष्ट बनाती है।',
      primaryCta: 'लाइव डेमो देखें',
      secondaryCta: 'मरीज़ का दिन देखें',
      trustItems: [
        'English · हिन्दी · తెలుగు',
        'धीमे क्लिनिक कंप्यूटर पर भी शांत प्रदर्शन',
        'निर्धारित 422 सुरक्षा नियम',
        'एन्क्रिप्टेड डेटा और ईमानदार आँकड़े',
      ],
      demoBadge: 'इंटरैक्टिव पूर्वावलोकन · सैंपल डेटा के साथ डेमो',
      demoTrySample: 'सैंपल वाक्य भरें',
      demoMicBtn: 'बोलकर देखें',
      demoListening: 'सुन और समझ रहे हैं…',
      demoSynced: '6 फ़ील्ड भरे गए',
      demoReviewHint: 'नारंगी बॉर्डर = सहेजने से पहले जांचें',
      sampleSentence: '"लक्ष्मी देवी, उम्र 64, महिला, फ़ोन 9876543210, सल्फा से एलर्जी, 2 दिन से चक्कर"',
      sampleFields: {
        name: 'लक्ष्मी देवी',
        age: '64 वर्ष',
        sex: 'महिला',
        phone: '9876543210',
        allergy: 'सल्फा दवाइयाँ',
        complaint: '2 दिन से चक्कर',
      },
    },
    problem: {
      badge: '09:40 · क्लिनिक की हकीकत',
      beat1Time: '09:40 · इंतज़ार की अनिश्चितता',
      beat1Title: 'घंटों कतार में। पता ही नहीं कब बारी आएगी।',
      beat1Body: 'नाम छूटने के डर से मरीज़ और बुज़ुर्ग बेंच से हिल भी नहीं पाते, और हर काउंटर पर वही बातें दोहरानी पड़ती हैं।',
      beat2Time: '12:45 · घर पर उलझन',
      beat2Title: 'कागज़ की पुड़िया घर जाती है। निर्देश खो जाते हैं।',
      beat2Body: 'स्याही मिटने या अंग्रेज़ी न पढ़ पाने पर एक जैसी गोलियाँ भ्रम पैदा करती हैं।',
      beat1Tab: '09:40 · कतार',
      beat2Tab: '12:45 · गोलियाँ',
    },
    desks: {
      eyebrow: '10:42 · एकीकृत OPD प्रवाह',
      title: 'एक आवाज़। छह डेस्क। बार-बार टाइपिंग नहीं।',
      subtitle: 'सीडेड VaidyaVani सिस्टम से लिए गए वास्तविक स्क्रीनशॉट और 3D डेस्क दृश्य।',
      items: [
        { id: 'reception', name: 'रिसेप्शन', time: '10:42', promise: 'एक वाक्य से पंजीकरण, UHID खोज व सहमति।', claySrc: '/landing/desk-tile-reception.webp', shotSrc: '/landing/shots/desk-reception.webp' },
        { id: 'triage', name: 'ट्राइएज', time: '10:49', promise: 'वाइटल्स बोलें और P1–P5 प्राथमिकता तय करें।', claySrc: '/landing/desk-tile-triage.webp', shotSrc: '/landing/shots/desk-triage.webp' },
        { id: 'doctor', name: 'डॉक्टर', time: '11:20', promise: 'AI सुझाव देता है; सुरक्षा नियम एलर्जी व खुराक रोकते हैं।', claySrc: '/landing/desk-tile-doctor.webp', shotSrc: '/landing/shots/desk-doctor.webp' },
        { id: 'lab', name: 'लैब', time: '11:38', promise: 'जांच रिपोर्ट सीधे डॉक्टर रिव्यू तक पहुँचती है।', claySrc: '/landing/desk-tile-lab.webp', shotSrc: '/landing/shots/desk-lab.webp' },
        { id: 'pharmacy', name: 'फार्मेसी', time: '11:55', promise: 'FEFO बैच और सुबह-दोपहर-रात के अलग पाउच।', claySrc: '/landing/desk-tile-pharmacy.webp', shotSrc: '/landing/shots/desk-pharmacy.webp' },
        { id: 'billing', name: 'बिलिंग', time: '12:12', promise: 'स्वचालित फॉलो-अप छूट व 80mm थर्मल पर्ची।', claySrc: '/landing/desk-tile-billing.webp', shotSrc: '/landing/shots/desk-billing.webp' },
      ],
    },
    voiceAgent: {
      eyebrow: '09:02 · सुबह की कॉल',
      statusChip: 'प्रोटोटाइप · वेब पर सिमुलेटेड कॉल',
      title: 'अस्पताल का फ़ोन, आपकी भाषा में जवाब।',
      subtitle: 'देखें कि बुकिंग विवरण कॉल पर कैसे भरते हैं (आवाज़ केवल बटन दबाने पर चलती है)।',
      replay: 'फिर से देखें',
      listen: 'सुनें (ब्राउज़र आवाज़)',
      speaking: 'सैंपल चल रहा है…',
      lines: [
        { who: 'patient', text: 'नमस्ते, कल सुबह डॉ. राव के साथ माँ का अपॉइंटमेंट चाहिए।' },
        { who: 'agent', text: 'ज़रूर। कृपया मरीज़ का नाम और मोबाइल नंबर बताएं?' },
        { who: 'patient', text: 'मीनाक्षी अय्यर, फ़ोन 98490 22110। सुबह 10:30 बजे।' },
        { who: 'agent', text: '10:30 बजे डॉ. राव के लिए समय दर्ज है। आने पर कियोस्क से चेक-इन करें।' },
      ],
      slots: { name: 'मीनाक्षी अय्यर', doctor: 'डॉ. कविता राव', date: 'कल', time: '10:30 AM', phone: '98490 22110' },
      whatsappNote: 'सिमुलेटेड QR पास तैयार · आने पर डेस्क पर दिखाएँ',
    },
    appointment: {
      eyebrow: '10:15 · खाली कतार से बचाव',
      statusChip: 'प्रोटोटाइप · चेक-इन कियोस्क विचार',
      title: 'बुक कोई भी करे। कतार में केवल आए हुए मरीज़।',
      subtitle: 'कियोस्क पर पुष्टि के लिए नीचे किसी टिकट पर क्लिक करें।',
      tapPrompt: 'चेक-इन देखने के लिए टिकट चुनें:',
      checkedInLabel: 'टोकन OP 19 सक्रिय',
      expiredLabel: 'समय बाद समाप्त',
      tickets: [
        { id: 't1', label: '09:30 होल्ड · अनुपस्थित', slot: 'समाप्त' },
        { id: 't2', label: '10:15 मीनाक्षी अ.', slot: 'आ गए' },
        { id: 't3', label: '10:30 होल्ड · अनुपस्थित', slot: 'समाप्त' },
        { id: 't4', label: '10:45 होल्ड · अनुपस्थित', slot: 'समाप्त' },
      ],
    },
    tracker: {
      eyebrow: '11:20 · टर्न ट्रैकर',
      title: 'अपनी बारी जानें। टहलें, खाएँ, आराम करें।',
      subtitle: 'आपातकालीन P1 आने पर समय-सीमा स्पष्ट और पारदर्शी रूप से अपडेट होती है।',
      windowPrefix: 'अनुमानित बारी:',
      normalWindow: '11:40 – 12:00 (2 मरीज़ आगे)',
      shiftedWindow: '11:55 – 12:20 (P1 आपातकाल प्राथमिकता)',
      emergencyBanner: 'गंभीर P1 मरीज़ को प्राथमिकता दी गई',
      stepOutBtn: '20 मिनट बाहर जाएँ',
      steppedOutActive: '+3 स्लॉट आगे खिसकाया गया · वापस आने हेतु 1 भेजें',
      queueTvLabel: 'लॉबी टीवी (/display) — बिना व्यक्तिगत पहचान',
    },
    medicine: {
      eyebrow: '11:55 · दवा साथी',
      title: 'सही निर्देश दवा के साथ चलते हैं, लिफ़ाफ़े में नहीं खोते।',
      subtitle: 'रंग व सूरज-चाँद चिह्नों वाले पाउच और सुरक्षित फ़ोन कार्ड।',
      slots: [
        { key: 'morning', title: 'सुबह · सूरज', subtitle: 'नाश्ते के बाद', pills: 'पैरासिटामोल 500mg · अमोक्सिसिलिन', colorClass: 'border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/30' },
        { key: 'afternoon', title: 'दोपहर · तेज़ धूप', subtitle: 'दोपहर भोजन के साथ', pills: 'इलेक्ट्रोलाइट ORS पैकेट', colorClass: 'border-orange-500/50 bg-orange-50/70 dark:bg-orange-950/30' },
        { key: 'night', title: 'रात · चाँद', subtitle: 'सोने से पहले', pills: 'सेटिरिज़ीन 10mg · विटामिन D3', colorClass: 'border-indigo-500/50 bg-indigo-50/70 dark:bg-indigo-950/30' },
        { key: 'sos', title: 'आवश्यकतानुसार · SOS', subtitle: 'फार्मासिस्ट से पूछें', pills: 'तेज़ बुखार निर्देश', colorClass: 'border-border bg-white/80 dark:bg-dark-card' },
      ],
      matcherTitle: 'यह गोली कौन-सी है?',
      matcherSubtitle: 'केवल आपकी जारी की गई दवा से रंग और आकार मिलाएँ:',
      shapes: [
        { id: 'white-round', label: 'सफ़ेद · लंबी गोली', bag: 'morning' },
        { id: 'coral-cap', label: 'कोरल कैप्सूल', bag: 'morning' },
        { id: 'indigo-oval', label: 'नीली · छोटी गोल', bag: 'night' },
      ],
      swappedTrigger: 'गलत बैग जांच सिमुलेट करें',
      swappedWarning: 'सुरक्षा चेतावनी: यह बैग दूसरे मरीज़ का है — दवा न लें।',
      listenLabel: 'सुनें',
    },
    book: {
      eyebrow: '12:05 · द्विभाषी केयर कार्ड',
      title: 'आपकी पूरी विज़िट, एक बोलती हुई किताब के रूप में।',
      subtitle: 'निदान, सुबह-दोपहर-रात दवाइयाँ और फॉलो-अप एक आसान पुस्तिका में।',
      pages: [
        { id: 'summary', title: 'पृष्ठ 1 · विज़िट सारांश', subtitle: 'OP 19 · डॉ. कविता राव', badge: 'चिकित्सक स्वीकृत', body: 'सरल भाषा में निदान और क्लिनिक सहायता संपर्क।' },
        { id: 'slots', title: 'पृष्ठ 2 · दवा समय-सारणी', subtitle: 'सुबह · दोपहर · रात', badge: 'दवा साथी चिह्न', body: 'भोजन से जुड़े सटीक निर्देश प्रत्येक पाउच अनुसार।' },
        { id: 'followup', title: 'पृष्ठ 3 · फॉलो-अप व परहेज़', subtitle: '5 दिन बाद पुनः जांच', badge: 'रीमाइंडर तैयार', body: 'पानी पीने व अगले फॉलो-अप छूट का विवरण।' },
        { id: 'teachback', title: 'पृष्ठ 4 · काउंटर टीच-बैक', subtitle: 'मरीज़ 3 मुख्य बिंदु दोहराता है', badge: 'Kit C अनिवार्य', body: 'अति-जोखिम दवाओं के लिए पुष्टि अनिवार्य।' },
      ],
    },
    doctorSafety: {
      eyebrow: '11:30 · निर्धारित सुरक्षा गार्डरेल',
      title: 'AI केवल सुझाव देता है। नियम रोकते हैं। निर्णय डॉक्टर लेते हैं।',
      subtitle: 'एलर्जी या अधिक बाल खुराक मिलने पर सिस्टम तुरंत HTTP 422 पर रोकता है।',
      banner: 'केवल निर्णय सहायता। डॉक्टर की स्वीकृति अनिवार्य है।',
      safeLabel: 'Paracetamol 500mg (दिन में दो बार × 3 दिन)',
      safeNote: 'सुरक्षित: एलर्जी नहीं, मानक खुराक, सत्यापित सूची',
      blockCode: 'HTTP 422 · SAFETY_BLOCK',
      blockTitle: 'Amoxicillin 500mg अवरुद्ध — दर्ज सल्फा/पेनिसिलिन एलर्जी जोखिम',
      blockReason: 'दवा बदले या लिखित कारण (ऑडिट लॉग) के बिना आगे नहीं बढ़ेगा।',
      decideBtn: 'सुरक्षित विकल्प चुनें',
    },
    journey: {
      eyebrow: 'संपूर्ण प्रणाली मार्ग',
      title: 'सुबह की कॉल से रात की खुराक तक हर चरण जुड़ा हुआ।',
      subtitle: 'सभी आठ स्टेशनों की यात्रा देखें।',
      stations: [
        { step: '01', title: 'फ़ोन कॉल', actor: 'मरीज़ / परिवार', channel: 'प्रोटोटाइप', note: 'प्राथमिक बुकिंग' },
        { step: '02', title: 'चेक-इन QR', actor: 'कियोस्क', channel: 'टोकन पर्ची', note: 'उपस्थिति पर OP नंबर' },
        { step: '03', title: 'रिसेप्शन', actor: 'स्टाफ', channel: 'Wispr / माइक', note: '1 वाक्य से 6 फ़ील्ड' },
        { step: '04', title: 'कतार प्रतीक्षा', actor: 'प्रतीक्षालय', channel: '/t/:code व टीवी', note: 'बिना PII समय अनुमान' },
        { step: '05', title: 'ट्राइएज', actor: 'नर्स', channel: 'वाइटल्स नियम', note: 'P1–P5 प्राथमिकता' },
        { step: '06', title: 'डॉक्टर परामर्श', actor: 'चिकित्सक', channel: 'सुरक्षा इंजन', note: '422 सुरक्षा अवरोध' },
        { step: '07', title: 'फार्मेसी किट', actor: 'फार्मासिस्ट', channel: 'FEFO + दवा साथी', note: 'रंगीन पाउच + /m/:code' },
        { step: '08', title: 'बिलिंग व प्रस्थान', actor: 'डेस्क', channel: '80mm व SHA-256', note: 'पूर्ण ऑडिट ट्रेल' },
      ],
    },
    proof: {
      eyebrow: 'सत्यापित इंजीनियरिंग रिपोर्ट',
      title: 'हम अपने वास्तविक आँकड़े और उनका स्रोत दिखाते हैं।',
      subtitle: 'कोई मनगढ़ंत संख्या नहीं—केवल हमारे रिपॉज़िटरी में मापे गए परीक्षण परिणाम।',
      cards: [
        { metric: '186', label: 'स्वचालित यूनिट एवं API टेस्ट पास', source: 'vitest (10 shared + 176 API, 14 फाइलें) · 2026-12-10', tag: 'मापा गया टेस्ट' },
        { metric: '100 / 100', label: 'लाइटहाउस एक्सेसिबिलिटी स्कोर (5 रूट)', source: 'docs/reviews/phase-7.md व Axe WCAG 2.2 AA · 2026-12-08', tag: 'मापा गया ऑडिट' },
        { metric: '236.51 ms', label: 'सिमुलेटेड 20-क्लिनिक बर्स्ट API p95 (0% त्रुटि)', source: 'docs/reviews/phase-7.md · load:burst लूपबैक · 2026-12-08', tag: 'सिमुलेशन' },
        { metric: '0.48 ms', label: 'Socket.IO रूम प्रसारण विलंब p95 (<1000 ms)', source: 'docs/reviews/phase-7.md · लोकल लूपबैक · 2026-12-08', tag: 'सिमुलेशन' },
      ],
    },
    personas: {
      eyebrow: 'कमरे के हर व्यक्ति के लिए',
      title: 'हर भूमिका के समय और सुरक्षा की रक्षा।',
      items: [
        { id: 'receptionist', role: 'रिसेप्शनिस्ट', pain: 'भीड़ में लगातार टाइपिंग।', answer: 'एक बार बोलें, तुरंत फ़ील्ड भरें।' },
        { id: 'nurse', role: 'नर्स', pain: 'गंभीर लक्षण देर से पकड़ में आना।', answer: 'तुरंत P1–P5 अलर्ट और कतार प्राथमिकता।' },
        { id: 'doctor', role: 'डॉक्टर', pain: 'गलत एलर्जी या खुराक चूक।', answer: 'तुरंत 422 सुरक्षा अवरोध।' },
        { id: 'pharmacist', role: 'फार्मासिस्ट', pain: 'एक्सपायर बैच व मरीज़ को गलत समझ।', answer: 'FEFO + दवा साथी पाउच + टीच-बैक।' },
        { id: 'owner', role: 'क्लिनिक संचालक', pain: 'कतार की देरी व रिकॉर्ड का अभाव।', answer: 'ऑडिट लॉग, फ़ीचर फ्लैग व मल्टी-ब्रांच व्यू।' },
        { id: 'patient', role: 'मरीज़', pain: 'दरवाज़े के बाहर अनिश्चित इंतज़ार।', answer: 'फ़ोन पर लाइव बिना-PII टर्न ट्रैकर।' },
        { id: 'caregiver', role: 'परिजन', pain: 'घर पर रात की दवा भूलना या बदल जाना।', answer: 'रंग, चित्र और ऑडियो मार्गदर्शन।' },
      ],
    },
    honesty: {
      eyebrow: 'पूर्ण पारदर्शिता',
      title: 'क्या वास्तविक है, क्या प्रोटोटाइप है, क्या सिमुलेटेड है।',
      realTitle: 'वर्तमान में निर्मित व सत्यापित',
      realItems: ['6-डेस्क OPD कार्यप्रवाह और FSM', '422 सुरक्षा नियम व बाल खुराक जाँच', 'EN/HI/TE वॉइस निष्कर्षण व ऑफ़लाइन फ़ॉन्ट', 'FEFO फार्मेसी, /t/:code व /m/:code', 'AES-256-GCM एन्क्रिप्शन व SHA-256 ऑडिट'],
      protoTitle: 'प्रोटोटाइप UI संकल्पना',
      protoItems: ['इनबाउंड फ़ोन वॉइस एजेंट कॉल प्रवाह (S3)', 'चेक-इन कियोस्क समय-समाप्ति डेमो (S4)', 'लैंडिंग पेज सैंपल मिनी-डेमो'],
      simTitle: 'सिमुलेटेड डिफ़ॉल्ट एडाप्टर',
      simItems: ['SMS / WhatsApp / IVR आउटबॉक्स', 'ABHA आईडी सैंडबॉक्स स्टब', 'सिमुलेटेड UPI QR भुगतान'],
      knownLimitsCta: 'पूरी /known-limits जानकारी पढ़ें',
    },
    cta: {
      eyebrow: 'परीक्षण के लिए तैयार',
      title: 'चलाकर देखें।',
      subtitle: 'सिंथेटिक मरीज़ों के साथ किसी भी भूमिका में तुरंत साइन इन करें।',
      enterBtn: 'लाइव डेमो में प्रवेश करें',
      qrTitle: 'या टर्न ट्रैकर देखें',
      qrHint: '/login पर डेमो खाते सूचीबद्ध हैं',
      architectureLink: 'आर्किटेक्चर और सीमाएँ पढ़ें',
      calmToggle: 'शांत मोड',
      themeToggle: 'थीम',
      teamLine: 'VaidyaVani · भारतीय OPD क्लिनिकों के लिए सुरक्षा-प्रथम निर्माण',
      indicReviewNote: 'अंग्रेज़ी UI सत्यापित · हिन्दी/तेलुगू पाठ प्रारंभिक अनुवाद (needs_native_review) हैं।',
    },
  },

  te: {
    langLabel: 'తెలుగు',
    needsNativeReview: true,
    nav: {
      problem: 'సమస్య',
      voice: 'వాయిస్',
      tracker: 'ట్రాకర్',
      medicine: 'దవా సాథి',
      doctor: 'వైద్యుడు',
      proof: 'రుజువు',
      enterDemo: 'లైవ్ డెమో చూడండి',
      menu: 'మెను',
    },
    acts: [
      { id: 'hero', time: '08:55', label: 'ప్రారంభం' },
      { id: 'problem', time: '09:40', label: 'నిరీక్షణ' },
      { id: 'desks', time: '10:42', label: 'ఆరు డెస్క్‌లు' },
      { id: 'voice-agent', time: '09:02', label: 'ఫోన్ కాల్' },
      { id: 'tracker', time: '11:20', label: 'టర్న్ ట్రాకర్' },
      { id: 'medicine', time: '11:55', label: 'దవా సాథి' },
      { id: 'doctor', time: '11:30', label: 'భద్రత' },
      { id: 'proof', time: '12:12', label: 'రుజువు' },
    ],
    hero: {
      eyebrow: 'వాయిస్-ఫస్ట్ OPD ఆపరేటింగ్ సిస్టమ్ · భారత్',
      headline: 'ఒక్కసారి చెప్పండి. సురక్షితంగా చికిత్స పొందండి.',
      subheadline:
        'ఒక్క వాక్యంతో ఆరు డెస్క్‌లను నింపే, రోగులకు వారి వంతు ఎప్పుడో చెప్పే, మరియు పెద్దవారు మందులను తప్పుగా వేసుకోకుండా కాపాడే వ్యవస్థ.',
      primaryCta: 'లైవ్ డెమో చూడండి',
      secondaryCta: 'రోగి రోజువారీ ప్రయాణం',
      trustItems: [
        'English · हिन्दी · తెలుగు',
        'నెమ్మదైన క్లినిక్ పీసీలలోనూ స్థిరంగా',
        'నిర్ధారిత 422 భద్రతా నియమాలు',
        'AES-256-GCM PII గోప్యత',
      ],
      demoBadge: 'ఇంటరాక్టివ్ ప్రివ్యూ · నమూనా డేటాతో డెమో',
      demoTrySample: 'నమూనా వాక్యం ప్రయత్నించండి',
      demoMicBtn: 'మాట్లాడి చూడండి',
      demoListening: 'విని విశ్లేషిస్తున్నాము…',
      demoSynced: '6 ఫీల్డ్‌లు నమోదయ్యాయి',
      demoReviewHint: 'ఆంబర్ రంగు = నిర్ధారించే ముందు సరిచూడండి',
      sampleSentence: '"లక్ష్మీ దేవి, వయసు 64, స్త్రీ, ఫోన్ 9876543210, సల్ఫా అలర్జీ, 2 రోజులుగా తలతిరుగుడు"',
      sampleFields: {
        name: 'లక్ష్మీ దేవి',
        age: '64 సం.',
        sex: 'స్త్రీ',
        phone: '9876543210',
        allergy: 'సల్ఫా మందులు',
        complaint: '2 రోజులుగా తలతిరుగుడు',
      },
    },
    problem: {
      badge: '09:40 · క్లినిక్ వాస్తవం',
      beat1Time: '09:40 · క్యూ అనిశ్చితి',
      beat1Title: 'గంటల తరబడి క్యూ. మీ వంతు ఎప్పుడో తెలియదు.',
      beat1Body: 'పేరు మిస్ అవుతామనే భయంతో కుటుంబాలు అక్కడే నిలబడి ఉండాలి, ప్రతి కౌంటర్‌లో మళ్ళీ చెప్పాలి.',
      beat2Time: '12:45 · ఇంటి వద్ద గందరగోళం',
      beat2Title: 'కవరు ఇంటికి వెళ్తుంది. సూచనలు మాయమవుతాయి.',
      beat2Body: 'సిరా మసకబారినప్పుడు లేదా ఆంగ్ల అక్షరాలు చదవలేనప్పుడు ఒకేలాంటి మాత్రలు తికమక పెడతాయి.',
      beat1Tab: '09:40 · క్యూ',
      beat2Tab: '12:45 · మాత్రలు',
    },
    desks: {
      eyebrow: '10:42 · సమీకృత ప్రవాహం',
      title: 'ఒకే మాట. ఆరు డెస్క్‌లు. మళ్ళీ టైపింగ్ లేదు.',
      subtitle: 'నిజమైన VaidyaVani యాప్ స్క్రీన్‌షాట్లు మరియు 3D డెస్క్ దృశ్యాలు.',
      items: [
        { id: 'reception', name: 'రిసెప్షన్', time: '10:42', promise: 'ఒకే మాటతో నమోదు, UHID శోధన & సమ్మతి.', claySrc: '/landing/desk-tile-reception.webp', shotSrc: '/landing/shots/desk-reception.webp' },
        { id: 'triage', name: 'ట్రయేజ్', time: '10:49', promise: 'వైటల్స్ ద్వారా P1–P5 ప్రాధాన్యత గణన.', claySrc: '/landing/desk-tile-triage.webp', shotSrc: '/landing/shots/desk-triage.webp' },
        { id: 'doctor', name: 'వైద్యుడు', time: '11:20', promise: 'AI సూచిస్తుంది; భద్రతా నియమాలు తప్పులను అడ్డుకుంటాయి.', claySrc: '/landing/desk-tile-doctor.webp', shotSrc: '/landing/shots/desk-doctor.webp' },
        { id: 'lab', name: 'ల్యాబ్', time: '11:38', promise: 'ఫలితాలు నేరుగా డాక్టర్ సమీక్షకు చేరుతాయి.', claySrc: '/landing/desk-tile-lab.webp', shotSrc: '/landing/shots/desk-lab.webp' },
        { id: 'pharmacy', name: 'ఫార్మసీ', time: '11:55', promise: 'FEFO బ్యాచ్ మరియు ఉదయం-మధ్యాహ్నం-రాత్రి పౌచ్‌లు.', claySrc: '/landing/desk-tile-pharmacy.webp', shotSrc: '/landing/shots/desk-pharmacy.webp' },
        { id: 'billing', name: 'బిల్లింగ్', time: '12:12', promise: 'స్వయంచాలక ఫాలో-అప్ రాయితీ & 80mm రసీదు.', claySrc: '/landing/desk-tile-billing.webp', shotSrc: '/landing/shots/desk-billing.webp' },
      ],
    },
    voiceAgent: {
      eyebrow: '09:02 · ఉదయం ఫోన్',
      statusChip: 'ప్రోటోటైప్ · వెబ్‌లో సిమ్యులేటెడ్ కాల్',
      title: 'ఆసుపత్రి ఫోన్, మీ భాషలోనే సమాధానం.',
      subtitle: 'కాల్ సంభాషణ ద్వారా బుకింగ్ వివరాలు ఎలా నమోదవుతాయో చూడండి (క్లిక్ చేస్తేనే ఆడియో).',
      replay: 'మళ్ళీ చూడండి',
      listen: 'వినండి',
      speaking: 'వినిపిస్తోంది…',
      lines: [
        { who: 'patient', text: 'నమస్తే, రేపు ఉదయం డా. రావు గారి అపాయింట్‌మెంట్ కావాలి.' },
        { who: 'agent', text: 'తప్పకుండా. రోగి పేరు మరియు ఫోన్ నంబర్ చెప్పగలరా?' },
        { who: 'patient', text: 'మీనాక్షి అయ్యర్, ఫోన్ 98490 22110. ఉదయం 10:30 కి.' },
        { who: 'agent', text: 'రేపు 10:30 కి నమోదు అయింది. క్లినిక్ కియోస్క్‌లో చెక్-ఇన్ చేయండి.' },
      ],
      slots: { name: 'మీనాక్షి అయ్యర్', doctor: 'డా. కవిత రావు', date: 'రేపు', time: '10:30 AM', phone: '98490 22110' },
      whatsappNote: 'సిమ్యులేటెడ్ QR పాస్ పంపబడింది · వచ్చినప్పుడు స్కాన్ చేయండి',
    },
    appointment: {
      eyebrow: '10:15 · నిజమైన క్యూ నియంత్రణ',
      statusChip: 'ప్రోటోటైప్ · చెక్-ఇన్ కియోస్క్ ఆలోచన',
      title: 'ఎవరైనా బుక్ చేయవచ్చు. వచ్చినవారికే టోకెన్.',
      subtitle: 'కింది టికెట్‌పై క్లిక్ చేసి చెక్-ఇన్ ప్రక్రియను చూడండి.',
      tapPrompt: 'టికెట్‌ను ఎంచుకోండి:',
      checkedInLabel: 'టోకెన్ OP 19 క్యూలో చేరింది',
      expiredLabel: 'సమయం ముగిసి రద్దయింది',
      tickets: [
        { id: 't1', label: '09:30 హోల్డ్ · రాలేదు', slot: 'ముగిసింది' },
        { id: 't2', label: '10:15 మీనాక్షి ఇ.', slot: 'వచ్చారు' },
        { id: 't3', label: '10:30 హోల్డ్ · రాలేదు', slot: 'ముగిసింది' },
        { id: 't4', label: '10:45 హోల్డ్ · రాలేదు', slot: 'ముగిసింది' },
      ],
    },
    tracker: {
      eyebrow: '11:20 · టర్న్ ట్రాకర్',
      title: 'మీ వంతు ఎప్పుడో తెలుసుకోండి. నిశ్చింతగా ఉండండి.',
      subtitle: 'అత్యవసర P1 వచ్చినప్పుడు అంచనా సమయం నిజాయితీగా మారుతుంది.',
      windowPrefix: 'అంచనా వంతు:',
      normalWindow: '11:40 – 12:00 (2 ముందున్నారు)',
      shiftedWindow: '11:55 – 12:20 (P1 అత్యవసర ప్రాధాన్యత)',
      emergencyBanner: 'P1 అత్యవసర రోగికి ప్రాధాన్యత కల్పించబడింది',
      stepOutBtn: '20 నిమిషాలు బయటకు వెళ్లండి',
      steppedOutActive: '+3 స్థానాలు వాయిదా · తిరిగి రావడానికి 1 పంపండి',
      queueTvLabel: 'లాబీ టీవీ (/display) — PII లేనిది',
    },
    medicine: {
      eyebrow: '11:55 · దవా సాథి',
      title: 'సూచనలు మందులతో పాటు ప్రయాణిస్తాయి. కవరులో పోవు.',
      subtitle: 'రంగు & సూర్య-చంద్ర గుర్తుల పౌచ్‌లు మరియు సులభమైన ఫోన్ హబ్.',
      slots: [
        { key: 'morning', title: 'ఉదయం · సూర్యుడు', subtitle: 'టిఫిన్ తర్వాత', pills: 'పారాసిటమాల్ 500mg · అమోక్సిసిలిన్', colorClass: 'border-amber-500/50 bg-amber-50/70 dark:bg-amber-950/30' },
        { key: 'afternoon', title: 'మధ్యాహ్నం', subtitle: 'భోజనంతో పాటు', pills: 'ORS ప్యాకెట్', colorClass: 'border-orange-500/50 bg-orange-50/70 dark:bg-orange-950/30' },
        { key: 'night', title: 'రాత్రి · చంద్రుడు', subtitle: 'నిద్రకు ముందు', pills: 'సెటిరిజైన్ 10mg · విటమిన్ D3', colorClass: 'border-indigo-500/50 bg-indigo-50/70 dark:bg-indigo-950/30' },
        { key: 'sos', title: 'అవసరమైనప్పుడు · SOS', subtitle: 'ఫార్మసిస్ట్‌ను అడగండి', pills: 'జ్వరం పెరిగినప్పుడు సూచన', colorClass: 'border-border bg-white/80 dark:bg-dark-card' },
      ],
      matcherTitle: 'ఈ మాత్ర ఏమిటి?',
      matcherSubtitle: 'మీకు ఇచ్చిన మందులతో రంగు మరియు ఆకారాన్ని సరిపోల్చండి:',
      shapes: [
        { id: 'white-round', label: 'తెలుపు · పొడవు', bag: 'morning' },
        { id: 'coral-cap', label: 'కోరల్ క్యాప్సూల్', bag: 'morning' },
        { id: 'indigo-oval', label: 'నీలం · చిన్న గుండ్రని', bag: 'night' },
      ],
      swappedTrigger: 'తప్పు బ్యాగ్ తనిఖీని చూడండి',
      swappedWarning: 'భద్రతా హెచ్చరిక: ఇది వేరే రోగి బ్యాగ్ — వేసుకోకండి.',
      listenLabel: 'వినండి',
    },
    book: {
      eyebrow: '12:05 · ద్విభాషా కేర్ కార్డు',
      title: 'మీ చికిత్స వివరాలు, వినిపించే పుస్తకంలా.',
      subtitle: 'రోగనిర్ధారణ, మందుల వేళలు మరియు తదుపరి పరీక్షల సులభ పుస్తకం.',
      pages: [
        { id: 'summary', title: 'పేజీ 1 · సారాంశం', subtitle: 'OP 19 · డా. కవిత రావు', badge: 'నిర్ధారిత ప్రణాళిక', body: 'సరళమైన భాషలో నిర్ధారణ మరియు సహాయక నంబర్లు.' },
        { id: 'slots', title: 'పేజీ 2 · వేళల పట్టిక', subtitle: 'ఉదయం · మధ్యాహ్నం · రాత్రి', badge: 'దవా సాథి గుర్తులు', body: 'ఆహారం మరియు మందుల మధ్య అంతరం వివరాలు.' },
        { id: 'followup', title: 'పేజీ 3 · ఫాలో-అప్', subtitle: '5 రోజుల తర్వాత', badge: 'రిమైండర్ సిద్ధం', body: 'తదుపరి రాకలో ఉచిత కన్సల్టేషన్ వివరాలు.' },
        { id: 'teachback', title: 'పేజీ 4 · కౌంటర్ టీచ్-బ్యాక్', subtitle: '3 ముఖ్యాంశాలు', badge: 'Kit C అవసరం', body: 'అధిక రిస్క్ మందులకు అవగాహన నిర్ధారణ.' },
      ],
    },
    doctorSafety: {
      eyebrow: '11:30 · నిర్ధారిత భద్రతా నియమాలు',
      title: 'AI సూచిస్తుంది. నియమాలు కాపాడుతాయి. వైద్యుడు నిర్ణయిస్తారు.',
      subtitle: 'అలర్జీ లేదా అధిక మోతాదు గుర్తించిన వెంటనే HTTP 422 నిరోధిస్తుంది.',
      banner: 'కేవలం సహాయక సమాచారం మాత్రమే. వైద్యుని ఆమోదం తప్పనిసరి.',
      safeLabel: 'Paracetamol 500mg',
      safeNote: 'సురక్షితం: అలర్జీ లేదు, మోతాదు సరిపోయింది',
      blockCode: 'HTTP 422 · SAFETY_BLOCK',
      blockTitle: 'Amoxicillin 500mg నిరోధించబడింది — సల్ఫా/పెన్సిలిన్ అలర్జీ ప్రమాదం',
      blockReason: 'మందు మార్చకుండా లేదా ఆడిట్ కారణం లేకుండా అనుమతించబడదు.',
      decideBtn: 'సురక్షిత మందుకు మార్చండి',
    },
    journey: {
      eyebrow: 'పూర్తి ప్రయాణ చిత్రం',
      title: 'ఉదయం ఫోన్ కాల్ నుండి రాత్రి మందుల వరకు ప్రతి దశ అనుసంధానం.',
      subtitle: 'ఎనిమిది కౌంటర్ల ప్రవాహాన్ని చూడండి.',
      stations: [
        { step: '01', title: 'ఫోన్ కాల్', actor: 'రోగి', channel: 'ప్రోటోటైప్', note: 'సమయ నమోదు' },
        { step: '02', title: 'QR చెక్-ఇన్', actor: 'కియోస్క్', channel: 'టోకెన్', note: 'వచ్చిన రోగికి OP' },
        { step: '03', title: 'రిసెప్షన్', actor: 'సిబ్బంది', channel: 'Wispr / మైక్', note: 'ఒక మాటలో 6 ఫీల్డ్‌లు' },
        { step: '04', title: 'క్యూ ట్రాకర్', actor: 'కుటుంబం', channel: '/t/:code టీవీ', note: 'P50/P80 సమయం' },
        { step: '05', title: 'ట్రయేజ్', actor: 'నర్సు', channel: 'వైటల్స్', note: 'P1–P5 ప్రాధాన్యత' },
        { step: '06', title: 'వైద్యుడు', actor: 'డాక్టర్', channel: 'నియమాల ఇంజిన్', note: '422 భద్రత' },
        { step: '07', title: 'ఫార్మసీ', actor: 'ఫార్మసిస్ట్', channel: 'FEFO + పౌచ్‌లు', note: 'దవా సాథి /m/:code' },
        { step: '08', title: 'బిల్లింగ్', actor: 'కౌంటర్', channel: '80mm రసీదు', note: 'SHA-256 ఆడిట్' },
      ],
    },
    proof: {
      eyebrow: 'కొలిచిన ఇంజనీరింగ్ ఫలితాలు',
      title: 'మా అంకెలు మరియు వాటి మూలాలను మేము స్పష్టంగా చూపుతాము.',
      subtitle: 'కల్పిత గణాంకాలు లేవు—కేవలం రిపోజిటరీలో పరీక్షించిన ఫలితాలు మాత్రమే.',
      cards: [
        { metric: '186', label: 'ఆటోమేటెడ్ యూనిట్ & API పరీక్షలు ఉత్తీర్ణం', source: 'vitest (10 shared + 176 API, 14 ఫైళ్లు) · 2026-12-10', tag: 'పరీక్షా ఫలితం' },
        { metric: '100 / 100', label: 'Lighthouse యాక్సెసిబిలిటీ స్కోర్ (5 పేజీలు)', source: 'docs/reviews/phase-7.md & Axe WCAG 2.2 AA · 2026-12-08', tag: 'ఆడిట్' },
        { metric: '236.51 ms', label: 'సిమ్యులేటెడ్ 20-క్లినిక్ బర్స్ట్ p95 (0% లోపాలు)', source: 'docs/reviews/phase-7.md · లోకల్ బర్స్ట్ · 2026-12-08', tag: 'సిమ్యులేషన్' },
        { metric: '0.48 ms', label: 'Socket.IO ప్రసార ఆలస్యం p95 (<1000 ms)', source: 'docs/reviews/phase-7.md · లోకల్ లూప్‌బ్యాక్ · 2026-12-08', tag: 'సిమ్యులేషన్' },
      ],
    },
    personas: {
      eyebrow: 'అందరి కోసమూ నిర్మించబడింది',
      title: 'ప్రతి పాత్రకు సులభమైన మరియు సురక్షితమైన అనుభవం.',
      items: [
        { id: 'receptionist', role: 'రిసెప్షనిస్ట్', pain: 'రద్దీలో టైపింగ్ భారం.', answer: 'ఒక్కసారి మాట్లాడితే ఫీల్డ్‌లు నిండుతాయి.' },
        { id: 'nurse', role: 'నర్సు', pain: 'అత్యవసర కేసులను వేగంగా గుర్తించడం.', answer: 'నిర్ధారిత P1–P5 ప్రాధాన్యత.' },
        { id: 'doctor', role: 'వైద్యుడు', pain: 'అలర్జీ మరియు మోతాదు ప్రమాదాలు.', answer: 'ఖచ్చితమైన HTTP 422 రక్షణ.' },
        { id: 'pharmacist', role: 'ఫార్మసిస్ట్', pain: 'గడువు ముగిసిన మందులు మరియు గందరగోళం.', answer: 'FEFO స్టాక్ + రంగుల పౌచ్‌లు.' },
        { id: 'owner', role: 'క్లినిక్ యజమాని', pain: 'ఆలస్యం మరియు ఆడిట్ లోపం.', answer: 'SHA-256 ఆడిట్ మరియు బహుళ బ్రాంచ్ వీక్షణ.' },
        { id: 'patient', role: 'రోగి', pain: 'గది బయట ఎదురుచూపు.', answer: 'ఫోన్‌లోనే లైవ్ టర్న్ ట్రాకర్.' },
        { id: 'caregiver', role: 'సంరక్షకులు', pain: 'రాత్రిపూట మందులు తారుమారు కావడం.', answer: 'గుర్తులు, రంగులు & ఆడియో సూచనలు.' },
      ],
    },
    honesty: {
      eyebrow: 'పూర్తి పారదర్శకత',
      title: 'ఏది నిజం, ఏది ప్రోటోటైప్, ఏది సిమ్యులేటెడ్.',
      realTitle: 'నిర్మితమైనవి & పరీక్షించినవి',
      realItems: ['6-డెస్క్‌ల OPD FSM వ్యవస్థ', '422 భద్రతా నియమాలు & పిల్లల మోతాదు తనిఖీ', 'EN/HI/TE వాయిస్ & ఆఫ్‌లైన్ ఫాంట్లు', 'FEFO ఫార్మసీ, /t/:code & /m/:code', 'AES-256-GCM & SHA-256 ఆడిట్ లాగ్'],
      protoTitle: 'ప్రోటోటైప్ UI నమూనాలు',
      protoItems: ['వాయిస్ ఫోన్ అపాయింట్‌మెంట్ డెమో (S3)', 'కియోస్క్ చెక్-ఇన్ ప్రవాహం (S4)', 'హీరో శాంపిల్ మినీ-డెమో'],
      simTitle: 'సిమ్యులేటెడ్ అడాప్టర్లు',
      simItems: ['SMS / WhatsApp / IVR అవుట్‌బాక్స్', 'ABHA శాండ్‌బాక్స్ అడాప్టర్', 'సిమ్యులేటెడ్ UPI QR'],
      knownLimitsCta: '/known-limits పూర్తి వివరాలు చూడండి',
    },
    cta: {
      eyebrow: 'పరిశీలనకు సిద్ధం',
      title: 'ఇప్పుడే నడిపి చూడండి.',
      subtitle: 'సింథటిక్ డేటాతో ఏ పాత్రలోనైనా సులభంగా సైన్ ఇన్ చేయండి.',
      enterBtn: 'లైవ్ డెమోలోకి వెళ్లండి',
      qrTitle: 'లేదా ట్రాకర్ చూడండి',
      qrHint: '/login లో డెమో ఖాతాలు అందుబాటులో ఉన్నాయి',
      architectureLink: 'ఆర్కిటెక్చర్ & పరిమితులు చదవండి',
      calmToggle: 'ప్రశాంత మోడ్',
      themeToggle: 'థీమ్',
      teamLine: 'VaidyaVani · భారతీయ OPD క్లినిక్ల భద్రత కోసం నిర్మితం',
      indicReviewNote: 'English UI ధృవీకరించబడింది · हिन्दी/తెలుగు పాఠం ప్రాథమిక అనువాదం (needs_native_review).',
    },
  },
};
