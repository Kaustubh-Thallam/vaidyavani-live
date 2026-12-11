import { describe, it, expect } from 'vitest';
import { recommendSpecialist, pickBestAvailableDoctor } from '../src/specialist-recommender.js';

describe('Specialist Recommender & Auto Doctor Load Balancer', () => {
  const departments = ['General Medicine', 'Pediatrics', 'Cardiology', 'ENT', 'Orthopedics', 'Dermatology'];

  it('routes infants and children under 14 to Pediatrics by default', () => {
    const res = recommendSpecialist({
      complaint: 'High fever and cough since yesterday',
      ageYears: 4,
      availableDepartments: departments,
    });
    expect(res.department).toBe('Pediatrics');
    expect(res.confidence).toBeGreaterThanOrEqual(0.8);
  });

  it('routes multilingual chest/cardiac complaints to Cardiology', () => {
    const en = recommendSpecialist({
      complaint: 'Chest pain and breathlessness since morning',
      ageYears: 56,
      availableDepartments: departments,
    });
    expect(en.department).toBe('Cardiology');

    const te = recommendSpecialist({
      complaint: 'ఛాతీ నొప్పి మరియు ఆయాసం',
      ageYears: 60,
      availableDepartments: departments,
    });
    expect(te.department).toBe('Cardiology');
  });

  it('routes Hindi/Telugu ENT, skin, and ortho symptoms accurately', () => {
    const hiEnt = recommendSpecialist({
      complaint: 'गले में दर्द और जुकाम',
      ageYears: 29,
      availableDepartments: departments,
    });
    expect(hiEnt.department).toBe('ENT');

    const hiOrtho = recommendSpecialist({
      complaint: 'kamar dard and joint pain',
      ageYears: 52,
      availableDepartments: departments,
    });
    expect(hiOrtho.department).toBe('Orthopedics');

    const derm = recommendSpecialist({
      complaint: 'Severe skin rash and itching',
      ageYears: 25,
      availableDepartments: departments,
    });
    expect(derm.department).toBe('Dermatology');
  });

  it('selects lowest-wait AVAILABLE doctor in recommended department and skips STOPPED/ON_BREAK', () => {
    const picked = pickBestAvailableDoctor(
      [
        { _id: 'd1', name: 'Dr. Stopped Card', department: 'Cardiology', availabilityStatus: 'STOPPED', waitingCount: 0, p50Minutes: 0 },
        { _id: 'd2', name: 'Dr. Busy Card', department: 'Cardiology', availabilityStatus: 'AVAILABLE', waitingCount: 4, p50Minutes: 30 },
        { _id: 'd3', name: 'Dr. Fast Card', department: 'Cardiology', availabilityStatus: 'AVAILABLE', waitingCount: 1, p50Minutes: 8 },
        { _id: 'd4', name: 'Dr. Gen', department: 'General Medicine', availabilityStatus: 'AVAILABLE', waitingCount: 0, p50Minutes: 0 },
      ],
      'Cardiology',
    );
    expect(picked?._id).toBe('d3');
  });
});
