// ══════════════════════════════════════════════
// Synthetic Demo Seed Data (Non-Production Only)
// 1 hospital, 7 roles, 40 drugs, 25 synthetic patients across all states
// ══════════════════════════════════════════════
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import {
  DEFAULT_HOSPITAL_TIMEZONE,
  formatShortOpToken,
  getHospitalDateKey,
  normalizePriorityLevel,
  type DosageForm,
  type DosageUnit,
  type Language,
  type PatientAccessibilityFlagsInput,
  type PillColour,
  type PillShape,
  type Priority,
  type ReadingHelpLevel,
  type StockUnit,
  type VisitState,
} from '@vaidyavani/shared';
import { Hospital } from '../models/Hospital.js';
import { User } from '../models/User.js';
import { Drug } from '../models/Drug.js';
import { Patient } from '../models/Patient.js';
import { Visit } from '../models/Visit.js';
import { Vitals } from '../models/Vitals.js';
import { Consultation } from '../models/Consultation.js';
import { ConsultationTemplate } from '../models/ConsultationTemplate.js';
import { LabResult } from '../models/LabResult.js';
import { Dispense } from '../models/Dispense.js';
import { DoseReminder } from '../models/DoseReminder.js';
import { Bill } from '../models/Bill.js';
import { VoiceEvent } from '../models/VoiceEvent.js';
import { AuditLog } from '../models/AuditLog.js';
import { Notification } from '../models/Notification.js';
import { EtaSnapshot } from '../models/EtaSnapshot.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { Appointment } from '../models/Appointment.js';
import { writeAudit } from '../services/audit.js';
import crypto from 'node:crypto';
import {
  allocateUniqueMedicineCode,
  allocateUniqueTrackerCode,
  buildTrackerShortUrl,
} from '../services/short-code.js';
import { recomputeHospitalQueueEtas } from '../services/eta-tracker.js';
import { buildVendorPayload, formatTurnMessage } from '../services/notification-orchestrator.js';
import { formatNameInitials } from '../sockets/index.js';

export const DEMO_PASSWORD = 'Demo@1234';

const DRUGS: Array<{
  code: string;
  name: string;
  class?: string;
  dosageForm?: DosageForm;
  strengthLabel?: string;
  unit?: DosageUnit;
  stockUnit?: StockUnit;
  packSize?: number;
  highAlert?: boolean;
  maxSingleDoseMg?: number;
  maxDailyDoseMg?: number;
  maxSingleMgPerKg?: number;
  maxDailyMgPerKg?: number;
  minAgeYears?: number;
  allergyClasses: string[];
  interactions: string[];
  stock: number;
  reorderLevel: number;
  unitPrice: number;
}> = [
  { code: 'PARA500',  name: 'Paracetamol 500mg',         class: 'Analgesic',       maxSingleDoseMg: 1000, maxDailyDoseMg: 4000, maxSingleMgPerKg: 15, maxDailyMgPerKg: 60, allergyClasses: [],            interactions: [],            stock: 500, reorderLevel: 50, unitPrice: 2 },
  { code: 'PARA_SYR', name: 'Paracetamol Syrup 125mg/5ml', class: 'Analgesic',     dosageForm: 'syrup',   strengthLabel: '125mg/5ml', unit: 'ml',   stockUnit: 'bottle',  packSize: 60,  maxSingleDoseMg: 500, maxDailyDoseMg: 2000, maxSingleMgPerKg: 15, maxDailyMgPerKg: 60, allergyClasses: [], interactions: [], stock: 40, reorderLevel: 8, unitPrice: 35 },
  { code: 'SALB_INH', name: 'Salbutamol Inhaler 100mcg', class: 'Bronchodilator',  dosageForm: 'inhaler', strengthLabel: '100mcg',    unit: 'puff', stockUnit: 'inhaler', packSize: 200, maxSingleDoseMg: 400, maxDailyDoseMg: 1600, allergyClasses: [], interactions: [], stock: 25, reorderLevel: 5, unitPrice: 140 },
  { code: 'IBU400',   name: 'Ibuprofen 400mg',           class: 'NSAID',           maxSingleDoseMg: 800,  maxDailyDoseMg: 3200, maxSingleMgPerKg: 10, maxDailyMgPerKg: 40, allergyClasses: ['nsaid'],     interactions: ['ASPIRIN'],   stock: 300, reorderLevel: 30, unitPrice: 5 },
  { code: 'ASPIRIN',  name: 'Aspirin 300mg',             class: 'NSAID',           maxSingleDoseMg: 600,  maxDailyDoseMg: 4000, minAgeYears: 12, allergyClasses: ['nsaid'],     interactions: ['IBU400'],    stock: 200, reorderLevel: 20, unitPrice: 3 },
  { code: 'DICLO50',  name: 'Diclofenac 50mg',           class: 'NSAID',           maxSingleDoseMg: 100,  maxDailyDoseMg: 150,  allergyClasses: ['nsaid'],     interactions: [],            stock: 250, reorderLevel: 25, unitPrice: 4 },
  { code: 'AMOX500',  name: 'Amoxicillin 500mg',         class: 'Penicillin',      maxSingleDoseMg: 1000, maxDailyDoseMg: 3000, maxSingleMgPerKg: 25, maxDailyMgPerKg: 50, allergyClasses: ['penicillin'], interactions: [],           stock: 400, reorderLevel: 40, unitPrice: 8 },
  { code: 'AZITH250', name: 'Azithromycin 250mg',        class: 'Macrolide',       maxSingleDoseMg: 500,  maxDailyDoseMg: 500,  maxSingleMgPerKg: 10, maxDailyMgPerKg: 10, allergyClasses: ['macrolide'], interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 15 },
  { code: 'CIPRO500', name: 'Ciprofloxacin 500mg',       class: 'Fluoroquinolone', maxSingleDoseMg: 750,  maxDailyDoseMg: 1500, minAgeYears: 12, allergyClasses: ['quinolone'], interactions: [],            stock: 200, reorderLevel: 20, unitPrice: 10 },
  { code: 'CEPH500',  name: 'Cephalexin 500mg',          class: 'Cephalosporin',   maxSingleDoseMg: 1000, maxDailyDoseMg: 4000, allergyClasses: ['cephalosporin', 'penicillin'], interactions: [], stock: 250, reorderLevel: 25, unitPrice: 12 },
  { code: 'METRO400', name: 'Metronidazole 400mg',       class: 'Nitroimidazole',  maxSingleDoseMg: 800,  maxDailyDoseMg: 2400, allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 6 },
  { code: 'DOXY100',  name: 'Doxycycline 100mg',         class: 'Tetracycline',    maxSingleDoseMg: 200,  maxDailyDoseMg: 200,  allergyClasses: ['tetracycline'], interactions: [],         stock: 200, reorderLevel: 20, unitPrice: 7 },
  { code: 'OMEP20',   name: 'Omeprazole 20mg',           class: 'PPI',             maxSingleDoseMg: 40,   maxDailyDoseMg: 40,   allergyClasses: [],            interactions: [],            stock: 400, reorderLevel: 40, unitPrice: 5 },
  { code: 'PANTO40',  name: 'Pantoprazole 40mg',         class: 'PPI',             maxSingleDoseMg: 40,   maxDailyDoseMg: 80,   allergyClasses: [],            interactions: [],            stock: 350, reorderLevel: 35, unitPrice: 6 },
  { code: 'RANT150',  name: 'Ranitidine 150mg',          class: 'H2Blocker',       maxSingleDoseMg: 300,  maxDailyDoseMg: 600,  allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 4 },
  { code: 'DOMPE10',  name: 'Domperidone 10mg',          class: 'Antiemetic',      maxSingleDoseMg: 20,   maxDailyDoseMg: 30,   allergyClasses: [],            interactions: [],            stock: 250, reorderLevel: 25, unitPrice: 3 },
  { code: 'ONDANS4',  name: 'Ondansetron 4mg',           class: 'Antiemetic',      maxSingleDoseMg: 8,    maxDailyDoseMg: 24,   allergyClasses: [],            interactions: [],            stock: 200, reorderLevel: 20, unitPrice: 8 },
  { code: 'METF500',  name: 'Metformin 500mg',           class: 'Biguanide',       maxSingleDoseMg: 1000, maxDailyDoseMg: 2500, allergyClasses: [],            interactions: [],            stock: 400, reorderLevel: 40, unitPrice: 4 },
  { code: 'GLIM1',    name: 'Glimepiride 1mg',           class: 'Sulfonylurea',    highAlert: true, maxSingleDoseMg: 4, maxDailyDoseMg: 8, allergyClasses: ['sulfa'], interactions: [], stock: 300, reorderLevel: 30, unitPrice: 6 },
  { code: 'AMLO5',    name: 'Amlodipine 5mg',            class: 'CCB',             maxSingleDoseMg: 10,   maxDailyDoseMg: 10,   allergyClasses: [],            interactions: [],            stock: 350, reorderLevel: 35, unitPrice: 5 },
  { code: 'ENAL5',    name: 'Enalapril 5mg',             class: 'ACEInhibitor',    maxSingleDoseMg: 20,   maxDailyDoseMg: 40,   allergyClasses: ['ace_inhibitor'], interactions: [],       stock: 300, reorderLevel: 30, unitPrice: 7 },
  { code: 'LOSAR50',  name: 'Losartan 50mg',             class: 'ARB',             maxSingleDoseMg: 100,  maxDailyDoseMg: 100,  allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 8 },
  { code: 'ATEN50',   name: 'Atenolol 50mg',             class: 'BetaBlocker',     maxSingleDoseMg: 100,  maxDailyDoseMg: 200,  allergyClasses: [],            interactions: [],            stock: 250, reorderLevel: 25, unitPrice: 4 },
  { code: 'HYDRO25',  name: 'Hydrochlorothiazide 25mg',  class: 'Diuretic',        maxSingleDoseMg: 50,   maxDailyDoseMg: 50,   allergyClasses: ['sulfa'],     interactions: [],            stock: 250, reorderLevel: 25, unitPrice: 3 },
  { code: 'CETIR10',  name: 'Cetirizine 10mg',           class: 'Antihistamine',   maxSingleDoseMg: 10,   maxDailyDoseMg: 10,   allergyClasses: [],            interactions: [],            stock: 400, reorderLevel: 40, unitPrice: 3 },
  { code: 'MONTE10',  name: 'Montelukast 10mg',          class: 'LTRA',            maxSingleDoseMg: 10,   maxDailyDoseMg: 10,   allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 10 },
  { code: 'CHLOR4',   name: 'Chlorpheniramine 4mg',      class: 'Antihistamine',   maxSingleDoseMg: 4,    maxDailyDoseMg: 24,   allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 2 },
  { code: 'PRED5',    name: 'Prednisolone 5mg',          class: 'Corticosteroid',  maxSingleDoseMg: 60,   maxDailyDoseMg: 60,   allergyClasses: [],            interactions: ['IBU400', 'ASPIRIN'], stock: 200, reorderLevel: 20, unitPrice: 5 },
  { code: 'DEXA4',    name: 'Dexamethasone 4mg',         class: 'Corticosteroid',  maxSingleDoseMg: 20,   maxDailyDoseMg: 20,   allergyClasses: [],            interactions: [],            stock: 150, reorderLevel: 15, unitPrice: 8 },
  { code: 'SALB2',    name: 'Salbutamol 2mg',            class: 'Bronchodilator',  maxSingleDoseMg: 4,    maxDailyDoseMg: 16,   allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 4 },
  { code: 'AMB30',    name: 'Ambroxol 30mg',             class: 'Mucolytic',       maxSingleDoseMg: 60,   maxDailyDoseMg: 120,  allergyClasses: [],            interactions: [],            stock: 250, reorderLevel: 25, unitPrice: 5 },
  { code: 'BCOMP',    name: 'Vitamin B Complex',         class: 'Vitamin',         maxSingleDoseMg: undefined, maxDailyDoseMg: undefined, allergyClasses: [],  interactions: [],            stock: 500, reorderLevel: 50, unitPrice: 2 },
  { code: 'VITD3',    name: 'Vitamin D3 60000IU',        class: 'Vitamin',         maxSingleDoseMg: undefined, maxDailyDoseMg: undefined, allergyClasses: [],  interactions: [],            stock: 200, reorderLevel: 20, unitPrice: 30 },
  { code: 'IRON',     name: 'Ferrous Sulphate 200mg',    class: 'Iron',            maxSingleDoseMg: 200,  maxDailyDoseMg: 600,  allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 3 },
  { code: 'CALCI',    name: 'Calcium + Vitamin D',       class: 'Supplement',      maxSingleDoseMg: undefined, maxDailyDoseMg: undefined, allergyClasses: [],  interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 5 },
  { code: 'THIO4',    name: 'Thiocolchicoside 4mg',      class: 'MuscleRelaxant',  maxSingleDoseMg: 8,    maxDailyDoseMg: 16,   allergyClasses: [],            interactions: [],            stock: 200, reorderLevel: 20, unitPrice: 10 },
  { code: 'FLUC150',  name: 'Fluconazole 150mg',         class: 'Antifungal',      maxSingleDoseMg: 400,  maxDailyDoseMg: 400,  allergyClasses: [],            interactions: [],            stock: 150, reorderLevel: 15, unitPrice: 15 },
  { code: 'ALPRA25',  name: 'Alprazolam 0.25mg',         class: 'Benzodiazepine',  highAlert: true, maxSingleDoseMg: 1, maxDailyDoseMg: 4, allergyClasses: [], interactions: [], stock: 100, reorderLevel: 10, unitPrice: 5 },
  { code: 'CLOP75',   name: 'Clopidogrel 75mg',          class: 'Antiplatelet',    highAlert: true, maxSingleDoseMg: 75, maxDailyDoseMg: 75, allergyClasses: [], interactions: ['ASPIRIN'], stock: 200, reorderLevel: 20, unitPrice: 12 },
  { code: 'ATOR10',   name: 'Atorvastatin 10mg',         class: 'Statin',          maxSingleDoseMg: 80,   maxDailyDoseMg: 80,   allergyClasses: [],            interactions: [],            stock: 300, reorderLevel: 30, unitPrice: 8 },
  { code: 'THYR50',   name: 'Levothyroxine 50mcg',       class: 'ThyroidHormone',  maxSingleDoseMg: undefined, maxDailyDoseMg: undefined, allergyClasses: [],  interactions: ['CALCI', 'IRON'], stock: 300, reorderLevel: 30, unitPrice: 6 },
  { code: 'TRAMAD',   name: 'Tramadol 50mg',             class: 'Opioid',          highAlert: true, maxSingleDoseMg: 100, maxDailyDoseMg: 400, allergyClasses: [], interactions: [], stock: 5, reorderLevel: 10, unitPrice: 10 },
];

const SEED_APPEARANCE_BY_CODE: Record<string, { shape: PillShape; colour: PillColour }> = {
  PARA500:  { shape: 'round',   colour: 'white' },
  PARA_SYR: { shape: 'liquid',  colour: 'pink' },
  SALB_INH: { shape: 'oblong',  colour: 'blue' },
  IBU400:   { shape: 'oval',    colour: 'pink' },
  AMOX500:  { shape: 'capsule', colour: 'two-tone' },
  AZITH250: { shape: 'oval',    colour: 'white' },
  OMEP20:   { shape: 'capsule', colour: 'orange' },
  PANTO40:  { shape: 'oval',    colour: 'yellow' },
  METF500:  { shape: 'oval',    colour: 'blue' },
  GLIM1:    { shape: 'round',   colour: 'green' },
  AMLO5:    { shape: 'round',   colour: 'yellow' },
  CETIR10:  { shape: 'oval',    colour: 'white' },
  BCOMP:    { shape: 'round',   colour: 'yellow' },
  IRON:     { shape: 'round',   colour: 'brown' },
  CLOP75:   { shape: 'round',   colour: 'pink' },
};

function resolveSeedAppearance(code: string, dosageForm?: DosageForm): { shape: PillShape; colour: PillColour } {
  if (SEED_APPEARANCE_BY_CODE[code]) return SEED_APPEARANCE_BY_CODE[code];
  if (dosageForm === 'syrup') return { shape: 'liquid', colour: 'orange' };
  if (dosageForm === 'drops') return { shape: 'dropper', colour: 'white' };
  if (dosageForm === 'inhaler') return { shape: 'oblong', colour: 'blue' };
  return { shape: 'round', colour: 'white' };
}

const SYNTHETIC_PATIENTS: Array<{
  name: string; age: number; ageMonths?: number; sex: 'male' | 'female' | 'other'; lang: Language;
  phone: string; allergies: string[]; complaint: string; diagnosis?: string;
  state: VisitState; priority: Priority;
  bp: [number, number]; pulse: number; tempF: number; spo2: number; weight: number;
  voice: boolean; labs?: string[];
  readingHelp?: ReadingHelpLevel;
  caregiver?: { name: string; phone: string; relationship: string };
  accessibilityFlags?: Partial<PatientAccessibilityFlagsInput>;
}> = [
  // COMPLETED (8)
  { name: 'Ramesh Rao',      age: 48, sex: 'male',   lang: 'en', phone: '+919848011101', allergies: [],              complaint: 'Fever, body pain',       diagnosis: 'Viral Fever',         state: 'COMPLETED', priority: 'ROUTINE',  bp: [122, 80], pulse: 78, tempF: 100.1, spo2: 98, weight: 71, voice: true },
  { name: 'Suresh Verma',    age: 55, sex: 'male',   lang: 'hi', phone: '+919848011102', allergies: ['penicillin'],  complaint: 'Bukhar, khansi',         diagnosis: 'Acute Bronchitis',    state: 'COMPLETED', priority: 'URGENT',   bp: [144, 90], pulse: 96, tempF: 101.2, spo2: 95, weight: 74, voice: true, labs: ['CBC'] },
  { name: 'Lakshmi Devi',    age: 34, sex: 'female', lang: 'te', phone: '+919848011103', allergies: [],              complaint: 'Jwaram, tala noppi',     diagnosis: 'Upper Respiratory',   state: 'COMPLETED', priority: 'ROUTINE',  bp: [116, 74], pulse: 72, tempF: 99.6,  spo2: 99, weight: 58, voice: true },
  { name: 'Meenakshi Iyer',  age: 62, sex: 'female', lang: 'en', phone: '+919848011104', allergies: ['sulfa'],       complaint: 'Dizziness, headache',    diagnosis: 'Hypertension',        state: 'COMPLETED', priority: 'URGENT',   bp: [158, 96], pulse: 88, tempF: 98.4,  spo2: 97, weight: 63, voice: true, labs: ['Blood Sugar', 'Creatinine'], readingHelp: 'some' },
  { name: 'Abdul Rahim',     age: 41, sex: 'male',   lang: 'hi', phone: '+919848011105', allergies: [],              complaint: 'Pet dard, acidity',      diagnosis: 'Gastritis',           state: 'COMPLETED', priority: 'ROUTINE',  bp: [120, 78], pulse: 74, tempF: 98.6,  spo2: 98, weight: 69, voice: false },
  { name: 'Padma Reddy',     age: 29, sex: 'female', lang: 'te', phone: '+919848011106', allergies: [],              complaint: 'Balaveenam, fatigue',    diagnosis: 'Iron Deficiency',     state: 'COMPLETED', priority: 'ROUTINE',  bp: [110, 70], pulse: 82, tempF: 98.2,  spo2: 98, weight: 54, voice: true, labs: ['Hemoglobin'] },
  { name: 'Vikram Singh',    age: 37, sex: 'male',   lang: 'hi', phone: '+919848011107', allergies: ['aspirin'],     complaint: 'Kamar dard',             diagnosis: 'Lumbar Strain',       state: 'COMPLETED', priority: 'ROUTINE',  bp: [124, 82], pulse: 76, tempF: 98.4,  spo2: 99, weight: 78, voice: true },
  { name: 'Ananya Krishnan', age: 24, sex: 'female', lang: 'en', phone: '+919848011108', allergies: [],              complaint: 'Sore throat, cold',      diagnosis: 'Pharyngitis',         state: 'COMPLETED', priority: 'ROUTINE',  bp: [114, 72], pulse: 75, tempF: 99.4,  spo2: 99, weight: 55, voice: false },

  // BILLING (2)
  { name: 'Venkatesh Naidu', age: 52, sex: 'male',   lang: 'te', phone: '+919848011109', allergies: [],              complaint: 'Daggu, breathlessness',  diagnosis: 'Asthma Exacerbation', state: 'BILLING', priority: 'URGENT',     bp: [136, 86], pulse: 102, tempF: 99.1, spo2: 93, weight: 70, voice: true },
  { name: 'Kavita Deshmukh', age: 44, sex: 'female', lang: 'hi', phone: '+919848011110', allergies: [],              complaint: 'Sir dard, nausea',       diagnosis: 'Migraine',            state: 'BILLING', priority: 'ROUTINE',    bp: [122, 80], pulse: 76,  tempF: 98.6, spo2: 98, weight: 60, voice: true },

  // PHARMACY (3)
  { name: 'Gopalakrishna M', age: 66, sex: 'male',   lang: 'te', phone: '+919848011111', allergies: ['penicillin'],  complaint: 'Chest discomfort',       diagnosis: 'Stable Angina Follow', state: 'PHARMACY', priority: 'CRITICAL',  bp: [182, 102], pulse: 112, tempF: 98.8, spo2: 91, weight: 76, voice: true, readingHelp: 'yes', caregiver: { name: 'Savitri M', phone: '+919848099901', relationship: 'Spouse' }, accessibilityFlags: { mobilityOrSensory: true } },
  { name: 'Sunita Sharma',   age: 38, sex: 'female', lang: 'hi', phone: '+919848011112', allergies: [],              complaint: 'Zukaam, itching',        diagnosis: 'Allergic Rhinitis',   state: 'PHARMACY', priority: 'ROUTINE',    bp: [118, 76],  pulse: 74,  tempF: 98.6, spo2: 99, weight: 62, voice: true },
  { name: 'Arjun Malhotra',  age: 31, sex: 'male',   lang: 'en', phone: '+919848011113', allergies: [],              complaint: 'Diarrhea, vomiting',     diagnosis: 'Acute Gastroenteritis', state: 'PHARMACY', priority: 'URGENT',   bp: [108, 70],  pulse: 104, tempF: 99.8, spo2: 97, weight: 67, voice: false },

  // DOCTOR_REVIEW (2)
  { name: 'Haritha Kumari',  age: 46, sex: 'female', lang: 'te', phone: '+919848011114', allergies: [],              complaint: 'Weakness, thirst',       diagnosis: 'Hyperglycemia eval',  state: 'DOCTOR_REVIEW', priority: 'URGENT', bp: [142, 88], pulse: 86, tempF: 98.6, spo2: 98, weight: 68, voice: true, labs: ['Blood Sugar'] },
  { name: 'Prakash Tiwari',  age: 59, sex: 'male',   lang: 'hi', phone: '+919848011115', allergies: ['nsaid'],       complaint: 'Bukhar 4 din se',        diagnosis: 'Suspected Dengue',    state: 'DOCTOR_REVIEW', priority: 'CRITICAL', bp: [88, 60], pulse: 124, tempF: 103.2, spo2: 94, weight: 66, voice: true, labs: ['CBC'] },

  // LAB_PENDING (2)
  { name: 'Nandini Kulkarni', age: 33, sex: 'female', lang: 'en', phone: '+919848011116', allergies: [],             complaint: 'Weight gain, fatigue',   diagnosis: 'Thyroid screening',   state: 'LAB_PENDING', priority: 'ROUTINE',  bp: [118, 76], pulse: 68, tempF: 98.2, spo2: 99, weight: 65, voice: true, labs: ['TSH'] },
  { name: 'Srinivasulu K',    age: 50, sex: 'male',   lang: 'te', phone: '+919848011117', allergies: [],             complaint: 'Kaddupulo noppi',        diagnosis: 'UTI evaluation',      state: 'LAB_PENDING', priority: 'ROUTINE',  bp: [128, 84], pulse: 80, tempF: 100.2, spo2: 98, weight: 73, voice: false, labs: ['Urine'] },

  // WITH_DOCTOR (2)
  { name: 'Farhan Siddiqui', age: 27, sex: 'male',   lang: 'hi', phone: '+919848011118', allergies: [],              complaint: 'Khansi aur fever',       state: 'WITH_DOCTOR', priority: 'URGENT',  bp: [122, 78], pulse: 94, tempF: 101.0, spo2: 95, weight: 68, voice: true },
  { name: 'Deepika Menon',   age: 40, sex: 'female', lang: 'en', phone: '+919848011119', allergies: ['penicillin'],  complaint: 'Joint pain, swelling',   state: 'WITH_DOCTOR', priority: 'ROUTINE', bp: [126, 80], pulse: 76, tempF: 98.8,  spo2: 98, weight: 61, voice: true },

  // TRIAGED (3)
  { name: 'Rajender Goud',   age: 64, sex: 'male',   lang: 'te', phone: '+919848011120', allergies: [],              complaint: 'Breathlessness, dizziness', state: 'TRIAGED', priority: 'CRITICAL', bp: [188, 106], pulse: 118, tempF: 99.0, spo2: 88, weight: 72, voice: true, readingHelp: 'yes' },
  { name: 'Pooja Chauhan',   age: 22, sex: 'female', lang: 'hi', phone: '+919848011121', allergies: [],              complaint: 'Sir dard',               state: 'TRIAGED', priority: 'ROUTINE',  bp: [112, 72],  pulse: 74,  tempF: 98.4, spo2: 99, weight: 52, voice: true, readingHelp: 'some' },
  { name: 'Karthik Subram',  age: 35, sex: 'male',   lang: 'en', phone: '+919848011122', allergies: ['sulfa'],       complaint: 'Skin rash, itching',     state: 'TRIAGED', priority: 'ROUTINE',  bp: [120, 78],  pulse: 78,  tempF: 98.7, spo2: 98, weight: 71, voice: false },

  // REGISTERED (3 — includes pediatric sample with caregiver)
  { name: 'Bhavana Joshi',   age: 30, sex: 'female', lang: 'hi', phone: '+919848011123', allergies: [],              complaint: 'Bukhar aur kamzori',     state: 'REGISTERED', priority: 'ROUTINE', bp: [118, 76], pulse: 74, tempF: 98.6, spo2: 98, weight: 56, voice: true },
  { name: 'Maheshwari P',    age: 45, sex: 'female', lang: 'te', phone: '+919848011124', allergies: [],              complaint: 'Tala noppi, cold',       state: 'REGISTERED', priority: 'ROUTINE', bp: [120, 80], pulse: 76, tempF: 98.6, spo2: 98, weight: 60, voice: true },
  { name: 'Baby Aarav Reddy', age: 1, ageMonths: 6, sex: 'male', lang: 'te', phone: '+919848011126', allergies: [],   complaint: 'Fever 2 days, irritable', state: 'REGISTERED', priority: 'URGENT', bp: [96, 62], pulse: 122, tempF: 101.1, spo2: 97, weight: 10.5, voice: true, caregiver: { name: 'Kavya Reddy', phone: '+919848099902', relationship: 'Mother' } },

  // ABANDONED (1)
  { name: 'Rohan Kulkarni',  age: 28, sex: 'male',   lang: 'en', phone: '+919848011125', allergies: [],              complaint: 'Minor abrasion',         state: 'ABANDONED',  priority: 'ROUTINE', bp: [118, 76], pulse: 72, tempF: 98.4, spo2: 99, weight: 70, voice: false },
];

const STATE_ORDER: VisitState[] = [
  'REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING',
  'DOCTOR_REVIEW', 'PHARMACY', 'BILLING', 'COMPLETED',
];

function buildTimestamps(target: VisitState, hasLabs: boolean, baseTime: Date): Record<string, Date> {
  const ts: Record<string, Date> = {};
  let cursor = baseTime.getTime();
  ts.REGISTERED = new Date(cursor);
  if (target === 'REGISTERED') return ts;
  if (target === 'ABANDONED') {
    ts.ABANDONED = new Date(cursor + 120_000);
    return ts;
  }

  for (const s of STATE_ORDER.slice(1)) {
    if ((s === 'LAB_PENDING' || s === 'DOCTOR_REVIEW') && !hasLabs && target !== 'LAB_PENDING' && target !== 'DOCTOR_REVIEW') {
      continue;
    }
    const stepSeconds =
      s === 'TRIAGED' ? 95
        : s === 'WITH_DOCTOR' ? 180
          : s === 'LAB_PENDING' ? 140
            : s === 'DOCTOR_REVIEW' ? 420
              : s === 'PHARMACY' ? 110
                : s === 'BILLING' ? 85
                  : 75;
    cursor += stepSeconds * 1000;
    ts[s] = new Date(cursor);
    if (s === target) break;
  }
  return ts;
}

export async function seedHospitalData() {
  // Clear existing data
  await Promise.all([
    Hospital.deleteMany({}),
    User.deleteMany({}),
    Drug.deleteMany({}),
    Patient.deleteMany({}),
    Visit.deleteMany({}),
    Vitals.deleteMany({}),
    Consultation.deleteMany({}),
    ConsultationTemplate.deleteMany({}),
    LabResult.deleteMany({}),
    Dispense.deleteMany({}),
    DoseReminder.deleteMany({}),
    Bill.deleteMany({}),
    VoiceEvent.deleteMany({}),
    AuditLog.deleteMany({}),
    Notification.deleteMany({}),
    EtaSnapshot.deleteMany({}),
    NotificationOutbox.deleteMany({}),
    Appointment.deleteMany({}),
  ]);

  const hospital = await Hospital.create({
    name: 'VaidyaVani Demo Hospital',
    address: 'Jubilee Hills, Hyderabad, Telangana 500033',
    phone: '+91-40-2355-0000',
    settings: {
      consultationFee: 300,
      languagesEnabled: ['en', 'hi', 'te'],
      currency: 'INR',
      timezone: DEFAULT_HOSPITAL_TIMEZONE,
      displayToken: 'VV-DEMO-DISPLAY',
      branches: [
        { code: 'MAIN', name: 'Main OPD Campus', address: 'Jubilee Hills, Hyderabad', active: true },
        { code: 'EAST', name: 'East Annex Polyclinic', address: 'Madhapur, Hyderabad', active: true },
      ],
      tariff: {
        consultationFee: 300,
        triageFee: 50,
        defaultLabFee: 150,
        followUpFreeDays: 7,
        taxRatePercent: 0,
      },
      pilotBaselineSec: {
        receptionToTriage: 240,
        triageToDoctor: 420,
        doctorConsult: 360,
        labTurnaround: 900,
        pharmacyDispense: 300,
        billingSettlement: 240,
      },
    },
  });

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);

  const users = await User.insertMany([
    { name: 'Dr. Admin',        email: 'admin@demo.vaidyavani',     passwordHash, role: 'admin',          hospitalId: hospital._id },
    { name: 'Priya Sharma',     email: 'reception@demo.vaidyavani', passwordHash, role: 'receptionist',   hospitalId: hospital._id },
    { name: 'Nurse Lakshmi',    email: 'nurse@demo.vaidyavani',     passwordHash, role: 'nurse',          hospitalId: hospital._id },
    { name: 'Dr. Rajesh Kumar', email: 'doctor@demo.vaidyavani',    passwordHash, role: 'doctor',         roomNumber: 'Cabin 1', department: 'General Medicine', branchCode: 'MAIN', availabilityStatus: 'AVAILABLE', hospitalId: hospital._id },
    { name: 'Suresh Reddy',     email: 'lab@demo.vaidyavani',       passwordHash, role: 'lab_technician', hospitalId: hospital._id },
    { name: 'Anitha Devi',      email: 'pharmacy@demo.vaidyavani',  passwordHash, role: 'pharmacist',     hospitalId: hospital._id },
    { name: 'Ramesh Babu',      email: 'billing@demo.vaidyavani',   passwordHash, role: 'billing',        hospitalId: hospital._id },
    { name: 'Dr. Kavitha Rao',  email: 'doctor2@demo.vaidyavani',   passwordHash, role: 'doctor',         roomNumber: 'Cabin 2', department: 'Pediatrics', branchCode: 'MAIN', availabilityStatus: 'AVAILABLE', hospitalId: hospital._id },
    { name: 'Dr. Arjun Nair',   email: 'doctor3@demo.vaidyavani',   passwordHash, role: 'doctor',         roomNumber: 'Cabin 3', department: 'ENT', branchCode: 'EAST', availabilityStatus: 'AVAILABLE', hospitalId: hospital._id },
    { name: 'Dr. Meera Iyer',   email: 'doctor4@demo.vaidyavani',   passwordHash, role: 'doctor',         roomNumber: 'Cabin 4', department: 'Cardiology', branchCode: 'MAIN', availabilityStatus: 'AVAILABLE', hospitalId: hospital._id },
    { name: 'Floor Marshal Ravi', email: 'attendant@demo.vaidyavani', passwordHash, role: 'attendant',    roomNumber: 'OPD Hall', department: 'Floor Queue Marshal', hospitalId: hospital._id },
  ]);

  const [, receptionUser, nurseUser, doctorUser, labUser, pharmacistUser, billingUser, doctor2User, doctor3User, doctor4User] = users;
  const doctorsList = [doctorUser, doctor2User, doctor3User, doctor4User];

  const nearExpiryCodes = new Set(['PARA500', 'AMOX500', 'CETIR10', 'AZITH250']);
  const nowDate = Date.now();
  const verifiedSeedCodes = new Set(['PARA500', 'AMOX500', 'CETIR10', 'BCOMP', 'PARA_SYR']);
  await Drug.insertMany(
    DRUGS.map((d, idx) => {
      const firstLotQty = Math.min(d.stock, Math.max(1, Math.floor(d.stock * 0.25)));
      const secondLotQty = Math.max(0, d.stock - firstLotQty);
      const firstExpDays = nearExpiryCodes.has(d.code) ? 35 + idx : 110 + idx * 3;
      const appearance = resolveSeedAppearance(d.code, d.dosageForm);
      const batches = [
        {
          batchNumber: `LOT-${d.code.slice(0, 4)}-A`,
          expiryDate: new Date(nowDate + firstExpDays * 86400_000),
          qty: firstLotQty,
          receivedAt: new Date(nowDate - 45 * 86400_000),
          appearance,
        },
        ...(secondLotQty > 0
          ? [{
            batchNumber: `LOT-${d.code.slice(0, 4)}-B`,
            expiryDate: new Date(nowDate + 260 * 86400_000),
            qty: secondLotQty,
            receivedAt: new Date(nowDate - 10 * 86400_000),
            appearance,
          }]
          : []),
      ];
      return {
        ...d,
        dosageForm: d.dosageForm || 'tablet',
        unit: d.unit || 'tablet',
        stockUnit: d.stockUnit || 'tablet',
        packSize: d.packSize ?? 1,
        highAlert: Boolean(d.highAlert),
        clinicalStatus: verifiedSeedCodes.has(d.code) ? 'verified' : 'demo_unverified',
        formularySource: verifiedSeedCodes.has(d.code) ? 'Demo Clinical Review' : undefined,
        batches,
        hospitalId: hospital._id,
      };
    }),
  );

  await ConsultationTemplate.insertMany([
    {
      hospitalId: hospital._id,
      name: 'Acute Viral Fever',
      category: 'General OPD',
      complaint: 'Fever, body pain',
      diagnosis: 'Acute Viral Pyrexia',
      medications: [
        { drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, frequency: 'TDS', days: 3, instructions: 'After food if temp > 100°F' },
        { drugCode: 'BCOMP', name: 'Vitamin B Complex', doseMg: 100, frequency: 'OD', days: 5 },
      ],
      labOrders: [{ test: 'CBC' }],
      followUpDays: 5,
      createdBy: doctorUser._id,
    },
    {
      hospitalId: hospital._id,
      name: 'Upper Respiratory Infection',
      category: 'ENT / OPD',
      complaint: 'Cough, sore throat, cold',
      diagnosis: 'Acute Upper Respiratory Tract Infection',
      medications: [
        { drugCode: 'CETIR10', name: 'Cetirizine 10mg', doseMg: 10, frequency: 'OD', days: 5, instructions: 'At bedtime' },
        { drugCode: 'AMB30', name: 'Ambroxol 30mg', doseMg: 30, frequency: 'BD', days: 5 },
        { drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, frequency: 'BD', days: 3 },
      ],
      labOrders: [],
      followUpDays: 5,
      createdBy: doctorUser._id,
    },
    {
      hospitalId: hospital._id,
      name: 'Acute Gastritis',
      category: 'GI / OPD',
      complaint: 'Acidity, stomach pain',
      diagnosis: 'Acute Acid Peptic Gastritis',
      medications: [
        { drugCode: 'PANTO40', name: 'Pantoprazole 40mg', doseMg: 40, frequency: 'OD', days: 7, instructions: '30 mins before breakfast' },
        { drugCode: 'DOMPE10', name: 'Domperidone 10mg', doseMg: 10, frequency: 'BD', days: 5 },
      ],
      labOrders: [],
      followUpDays: 7,
      createdBy: doctorUser._id,
    },
    {
      hospitalId: hospital._id,
      name: 'Hypertension Follow-up',
      category: 'Chronic Care',
      complaint: 'Routine BP check',
      diagnosis: 'Essential Hypertension (Stable)',
      medications: [
        { drugCode: 'AMLO5', name: 'Amlodipine 5mg', doseMg: 5, frequency: 'OD', days: 30, instructions: 'Daily morning' },
      ],
      labOrders: [{ test: 'Creatinine' }, { test: 'Blood Sugar' }],
      followUpDays: 30,
      createdBy: doctorUser._id,
    },
  ]);

  const todayPrefix = getHospitalDateKey(new Date(), DEFAULT_HOSPITAL_TIMEZONE);
  const now = Date.now();

  for (let i = 0; i < SYNTHETIC_PATIENTS.length; i++) {
    const p = SYNTHETIC_PATIENTS[i];
    const isTerminal = p.state === 'COMPLETED' || p.state === 'ABANDONED' || p.state === 'NO_SHOW';
    // Keep terminal demo visits within today's shift and active queue waits within 3m..36m
    const offsetMinutes = isTerminal
      ? 45 + (SYNTHETIC_PATIENTS.length - i) * 3
      : Math.max(3, (SYNTHETIC_PATIENTS.length - i) * 2.5);
    const visitStart = new Date(now - offsetMinutes * 60_000);
    const opNumber = i + 1;
    const shortToken = formatShortOpToken(opNumber);
    const token = `${todayPrefix}-${String(opNumber).padStart(3, '0')}`;
    const uhid = `VV-${String(100001 + i).padStart(6, '0')}`;

    const patient = await Patient.create({
      token,
      uhid,
      name: p.name,
      age: p.age,
      ageMonths: p.ageMonths,
      birthYear: new Date().getFullYear() - p.age,
      sex: p.sex,
      phone: p.phone,
      preferredLanguage: p.lang,
      allergies: p.allergies,
      readingHelp: p.readingHelp || 'no',
      caregiver: p.caregiver,
      accessibilityFlags: p.accessibilityFlags,
      consent: { givenAt: visitStart, method: 'digital', version: '1.0' },
      consents: {
        clinical: { givenAt: visitStart, method: 'digital', version: '2.0' },
        notifications: { granted: false, method: 'digital', version: '2.0' },
        caregiverSharing: { granted: Boolean(p.caregiver), givenAt: p.caregiver ? visitStart : undefined, method: 'digital', version: '2.0' },
        voiceReminders: { granted: false, method: 'digital', version: '2.0' },
      },
      abhaId: i % 3 === 0 ? `91-1000-${String(2000 + i)}-${String(4000 + i)}` : undefined,
      hospitalId: hospital._id,
      createdAt: visitStart,
    });

    const timestamps = buildTimestamps(p.state, !!p.labs?.length, visitStart);
    const assignedDoc =
      p.state === 'TRIAGED' || p.state === 'REGISTERED' || p.state === 'ABANDONED'
        ? undefined
        : p.name === 'Farhan Siddiqui' || p.name === 'Haritha Kumari'
          ? doctorUser._id
          : p.name === 'Deepika Menon'
            ? doctor2User._id
            : doctorsList[i % doctorsList.length]._id;

    const [trackerCode, medicineCode] = await Promise.all([
      allocateUniqueTrackerCode(),
      allocateUniqueMedicineCode(),
    ]);
    const visit = await Visit.create({
      patientId: patient._id,
      hospitalId: hospital._id,
      dailyToken: token,
      opNumber,
      shortToken,
      trackerCode,
      medicineCode,
      state: p.state,
      priority: p.priority,
      priorityLevel: normalizePriorityLevel(p.priority),
      isDemoSeed: true,
      branchCode: i % 4 === 0 ? 'EAST' : 'MAIN',
      complaint: p.complaint,
      assignedDoctor: assignedDoc,
      timestamps,
      version: Math.max(0, Object.keys(timestamps).length - 1),
      createdAt: visitStart,
    });

    await writeAudit({
      actorId: receptionUser._id.toString(),
      role: 'receptionist',
      action: 'CREATE',
      entityType: 'Patient',
      entityId: patient._id.toString(),
      after: { initials: formatNameInitials(patient.name), token, shortToken, uhid },
      hospitalId: hospital._id.toString(),
    });

    if (p.voice) {
      const useWispr = i % 2 === 0;
      await VoiceEvent.create({
        visitId: visit._id,
        desk: 'reception',
        transcript: `${p.name} ${p.age} ${p.sex} ${p.complaint}`,
        language: p.lang,
        extractedJson: { name: p.name, age: p.age, sex: p.sex, complaint: p.complaint },
        confidenceByField: { name: 0.85, age: 0.9, sex: 0.95, complaint: 0.78 },
        editedFields: i % 4 === 0 ? ['complaint'] : [],
        latencyMs: 12 + (i % 15),
        provider: useWispr ? 'wispr-flow' : 'rule',
        inputSource: useWispr ? 'wispr_flow' : 'browser_stt',
        fieldsFilledCount: 4,
        estimatedTapsSaved: 8,
        isDemoSeed: true,
        userId: receptionUser._id,
        hospitalId: hospital._id,
        createdAt: visitStart,
      });
    }

    // Vitals for anything past REGISTERED & ABANDONED
    if (p.state !== 'REGISTERED' && p.state !== 'ABANDONED') {
      await Vitals.create({
        visitId: visit._id,
        systolic: p.bp[0],
        diastolic: p.bp[1],
        pulse: p.pulse,
        weightKg: p.weight,
        temperatureF: p.tempF,
        spo2: p.spo2,
        recordedBy: nurseUser._id,
        source: p.voice ? 'voice' : 'typed',
        createdAt: timestamps.TRIAGED || visitStart,
      });

      await writeAudit({
        actorId: nurseUser._id.toString(),
        role: 'nurse',
        action: 'TRANSITION',
        entityType: 'Visit',
        entityId: visit._id.toString(),
        before: { state: 'REGISTERED' },
        after: { state: 'TRIAGED', priority: p.priority },
        hospitalId: hospital._id.toString(),
      });
    }

    // Consultation for states after WITH_DOCTOR
    const pastDoctor = ['LAB_PENDING', 'DOCTOR_REVIEW', 'PHARMACY', 'BILLING', 'COMPLETED'].includes(p.state);
    if (pastDoctor) {
      const meds: any[] = p.name === 'Gopalakrishna M'
        ? [
            { drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 250, dosageForm: 'tablet', quantityPerDose: 0.5, unit: 'tablet', frequency: 'BD', days: 5, foodRelation: 'after_food' },
            { drugCode: 'GLIM1', name: 'Glimepiride 1mg', doseMg: 1, dosageForm: 'tablet', quantityPerDose: 1, unit: 'tablet', frequency: 'OD', days: 7, foodRelation: 'before_food' },
            { drugCode: 'SALB_INH', name: 'Salbutamol Inhaler 100mcg', doseMg: 200, dosageForm: 'inhaler', quantityPerDose: 2, unit: 'puff', frequency: 'SOS', days: 7, foodRelation: 'anytime' },
          ]
        : [
            { drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, dosageForm: 'tablet', quantityPerDose: 1, unit: 'tablet', frequency: 'BD', days: 5, foodRelation: 'after_food' },
          ];
      if (p.name !== 'Gopalakrishna M' && !p.allergies.includes('penicillin') && i % 2 === 0) {
        meds.push({ drugCode: 'AMOX500', name: 'Amoxicillin 500mg', doseMg: 500, dosageForm: 'tablet', quantityPerDose: 1, unit: 'tablet', frequency: 'TDS', days: 5, foodRelation: 'after_food' });
      }
      await Consultation.create({
        visitId: visit._id,
        complaint: p.complaint,
        diagnosis: p.diagnosis || 'Acute OPD presentation',
        medications: meds,
        labOrders: (p.labs || []).map((test) => ({ test })),
        followUpDays: 5,
        approvedBy: assignedDoc || doctorUser._id,
        approvedAt: timestamps.PHARMACY || timestamps.LAB_PENDING || visitStart,
        version: 1,
      });

      await writeAudit({
        actorId: doctorUser._id.toString(),
        role: 'doctor',
        action: 'APPROVE',
        entityType: 'Consultation',
        entityId: visit._id.toString(),
        after: { diagnosis: p.diagnosis, approved: true },
        hospitalId: hospital._id.toString(),
      });
    }

    // Lab Results for DOCTOR_REVIEW, PHARMACY, BILLING, COMPLETED if ordered
    if (p.labs?.length && ['DOCTOR_REVIEW', 'PHARMACY', 'BILLING', 'COMPLETED'].includes(p.state)) {
      for (const test of p.labs) {
        const val = test === 'Blood Sugar' ? 168 : test === 'CBC' ? 13.5 : 10.4;
        const flag = test === 'Blood Sugar' || test === 'CBC' ? 'high' : 'low';
        await LabResult.create({
          visitId: visit._id,
          test,
          value: val,
          unit: test === 'CBC' ? 'x10^3/uL' : test === 'Hemoglobin' ? 'g/dL' : 'mg/dL',
          refLow: test === 'CBC' ? 4.5 : test === 'Hemoglobin' ? 12.0 : 70,
          refHigh: test === 'CBC' ? 11.0 : test === 'Hemoglobin' ? 17.5 : 140,
          flag,
          recordedBy: labUser._id,
        });
      }
    }

    // Dispense & Bill for BILLING, COMPLETED
    if (p.state === 'BILLING' || p.state === 'COMPLETED') {
      const kitLevel = p.age >= 60 ? 'C' : p.readingHelp === 'some' ? 'B' : 'A';
      await Dispense.create({
        hospitalId: hospital._id,
        visitId: visit._id,
        items: [{ drugCode: 'PARA500', name: 'Paracetamol 500mg', qty: 10 }],
        batchAllocations: [{
          drugCode: 'PARA500',
          batchNumber: 'LOT-PARA-A',
          expiryDate: new Date(nowDate + 35 * 86400_000),
          qty: 10,
          appearance: SEED_APPEARANCE_BY_CODE.PARA500,
        }],
        dispensedBy: pharmacistUser._id,
        dispensedAt: timestamps.BILLING || visitStart,
        kitLevel,
        riskScore: kitLevel === 'C' ? 6 : kitLevel === 'B' ? 3 : 0,
        riskReasons: kitLevel === 'C' ? ['Elder patient >=60y', 'Needs reading help'] : [],
        packConfirmed: true,
        packConfirmedSlots: ['morning', 'night'],
        teachBack: kitLevel !== 'A'
          ? {
              required: kitLevel === 'C',
              status: 'passed',
              attempts: 1,
            }
          : undefined,
      });

      if (kitLevel !== 'A') {
        await DoseReminder.create([
          {
            hospitalId: hospital._id,
            visitId: visit._id,
            patientId: patient._id,
            idempotencyKey: `${visit._id.toString()}:seed:morning`,
            kitLevel,
            slot: 'morning',
            drugNames: ['Paracetamol 500mg'],
            language: p.lang || 'en',
            scheduledAt: new Date(nowDate - 4 * 3600_000),
            courseEndsAt: new Date(nowDate + 5 * 86400_000),
            status: 'acknowledged',
            sentAt: new Date(nowDate - 4 * 3600_000),
            ackedAt: new Date(nowDate - 3.5 * 3600_000),
            ackedBy: 'patient',
            isDemoSeed: true,
          },
          {
            hospitalId: hospital._id,
            visitId: visit._id,
            patientId: patient._id,
            idempotencyKey: `${visit._id.toString()}:seed:night`,
            kitLevel,
            slot: 'night',
            drugNames: ['Paracetamol 500mg'],
            language: p.lang || 'en',
            scheduledAt: new Date(nowDate + 3 * 3600_000),
            courseEndsAt: new Date(nowDate + 5 * 86400_000),
            status: 'pending',
            isDemoSeed: true,
          },
        ]);
      }

      await Bill.create({
        visitId: visit._id,
        hospitalId: hospital._id,
        items: [
          { description: 'Consultation fee', amount: 300, qty: 1 },
          { description: 'Vitals recording', amount: 50, qty: 1 },
          { description: 'Paracetamol 500mg × 10', amount: 20, qty: 1 },
        ],
        total: 370,
        status: p.state === 'COMPLETED' ? 'PAID' : 'PENDING',
        paymentMethod: p.state === 'COMPLETED' ? (i % 2 === 0 ? 'upi' : 'cash') : undefined,
        paidAt: p.state === 'COMPLETED' ? timestamps.COMPLETED : undefined,
      });

      if (p.state === 'COMPLETED') {
        await writeAudit({
          actorId: billingUser._id.toString(),
          role: 'billing',
          action: 'UPDATE',
          entityType: 'Bill',
          entityId: visit._id.toString(),
          before: { status: 'PENDING' },
          after: { status: 'PAID', total: 370 },
          hospitalId: hospital._id.toString(),
        });
      }
    }
  }

  // Compute initial Turn Tracker ETAs & insert sample dry-run Outbox entries for Inspector demo
  await recomputeHospitalQueueEtas({
    hospitalId: hospital._id.toString(),
    trigger: 'REGISTERED',
    sendNotifications: false,
  });

  const sampleWaiting = await Visit.find({ hospitalId: hospital._id, state: 'TRIAGED' }).sort({ opNumber: 1 }).limit(2).lean();
  if (sampleWaiting.length > 0) {
    const v1 = sampleWaiting[0];
    const url1 = buildTrackerShortUrl(v1.trackerCode || 'DEMO0001');
    const msg1 = formatTurnMessage({
      eventType: 'REGISTERED',
      language: 'en',
      shortToken: v1.shortToken || 'OP 1',
      hospitalName: hospital.name,
      roomNumber: 'Cabin 1',
      positionAhead: 2,
      p50Minutes: 15,
      p80Minutes: 25,
      trackerUrl: url1,
    });
    const payload1 = buildVendorPayload({
      channel: 'whatsapp',
      to: '+919876543210',
      language: 'en',
      message: msg1.message,
      templateId: msg1.templateId,
    });
    await NotificationOutbox.create({
      hospitalId: hospital._id,
      visitId: v1._id,
      patientId: v1.patientId,
      idempotencyKey: `${v1._id.toString()}:REGISTERED:seed`,
      eventType: 'REGISTERED',
      channel: 'whatsapp',
      recipientPhone: '+9198******10',
      recipientLabel: 'Seeded Demo Sample',
      language: 'en',
      message: msg1.message,
      templateId: msg1.templateId,
      vendorPayload: payload1,
      status: 'delivered',
      attempts: 1,
      externalMessageId: 'sim-wa-seed-001',
      sentAt: new Date(Date.now() - 4 * 60_000),
      isDemoSeed: true,
    });
  }

  // Seed 2 sample pre-arrival QR/Voice appointments for Reception fast-scan check-in demo (OTP: 1234)
  const todaySlotDate = getHospitalDateKey(new Date(), DEFAULT_HOSPITAL_TIMEZONE);
  const demoOtpHash = crypto.createHash('sha256').update('1234').digest('hex');
  await Appointment.create([
    {
      hospitalId: hospital._id,
      branchCode: 'MAIN',
      bookingCode: 'QRBK2026',
      barcodeValue: 'VV-BK-QRBK2026',
      bookingSource: 'qr',
      status: 'BOOKED',
      patientName: 'Sita Mahalakshmi',
      phone: '+919848022201',
      age: 49,
      sex: 'female',
      preferredLanguage: 'te',
      complaint: 'Chest discomfort and breathlessness since morning',
      readingHelp: 'some',
      department: 'Cardiology',
      recommendedDepartment: 'Cardiology',
      doctorId: doctor4User._id,
      slotDate: todaySlotDate,
      slotWindow: 'Next Available',
      consentMethod: 'digital',
      notifyConsent: true,
      otpHash: demoOtpHash,
      otpExpiresAt: new Date(Date.now() + 12 * 3600_000),
      otpVerifiedAt: new Date(),
      isDemoSeed: true,
    },
    {
      hospitalId: hospital._id,
      branchCode: 'MAIN',
      bookingCode: 'VCBK2026',
      barcodeValue: 'VV-BK-VCBK2026',
      bookingSource: 'voice_agent',
      status: 'PENDING_CHECKIN',
      patientName: 'Rohan Sharma',
      phone: '+919848022202',
      age: 6,
      sex: 'male',
      preferredLanguage: 'hi',
      complaint: 'Tej bukhar aur kaan mein dard',
      readingHelp: 'no',
      department: 'Pediatrics',
      recommendedDepartment: 'Pediatrics',
      doctorId: doctor2User._id,
      slotDate: todaySlotDate,
      slotWindow: '11:30 - 12:00',
      consentMethod: 'verbal',
      notifyConsent: true,
      otpHash: demoOtpHash,
      otpExpiresAt: new Date(Date.now() + 12 * 3600_000),
      isDemoSeed: true,
    },
  ]);

  // Notifications
  await Notification.insertMany([
    { targetRole: 'pharmacist', type: 'stock_alert', message: 'Tramadol 50mg stock low: 5 remaining (reorder at 10).', hospitalId: hospital._id },
    { targetRole: 'doctor', type: 'critical', message: 'Lab result for Prakash Tiwari (CBC) flagged CRITICAL/HIGH.', hospitalId: hospital._id },
    { targetRole: 'doctor', type: 'queue', message: 'Critical triage patient Rajender Goud (SpO2 88%) waiting.', hospitalId: hospital._id },
    { targetRole: 'admin', type: 'info', message: `${SYNTHETIC_PATIENTS.length} synthetic OPD visits seeded across all stages.`, hospitalId: hospital._id },
  ]);

  return {
    hospitalName: hospital.name,
    userCount: users.length,
    drugCount: DRUGS.length,
    patientCount: SYNTHETIC_PATIENTS.length,
  };
}

