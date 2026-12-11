// ══════════════════════════════════════════════
// Multilingual Raster PNG Card Renderer
// Converts SVG Care Cards & Medicine Cards to high-DPI binary image/png
// required by Meta WhatsApp Cloud API v21.0 and Twilio WhatsApp MediaUrl.
// ══════════════════════════════════════════════

import zlib from 'node:zlib';
import { Resvg } from '@resvg/resvg-js';
import type { getPublicCareCardData } from './care-card.js';

export type CareCardRenderInput = Awaited<ReturnType<typeof getPublicCareCardData>>;

function escXml(s: string | number | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

/** Zero-dependency minimal solid/header PNG fallback if native SVG rasterizer ever fails. */
function createFallbackPngBuffer(width = 640, height = 320): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    const isHeader = y < 68;
    const r = isHeader ? 11 : 255;
    const g = isHeader ? 79 : 252;
    const b = isHeader ? 68 : 232;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makePngChunk('IHDR', ihdr),
    makePngChunk('IDAT', idat),
    makePngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function renderSvgToPng(svg: string, widthPx = 1200): Buffer {
  try {
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'width', value: widthPx },
      font: {
        loadSystemFonts: true,
        defaultFontFamily: 'Nirmala UI',
        sansSerifFamily: 'Segoe UI',
        serifFamily: 'Georgia',
      },
      background: '#FFFCE8',
    });
    const rendered = resvg.render();
    return Buffer.from(rendered.asPng());
  } catch {
    return createFallbackPngBuffer();
  }
}

export function buildCareCardSvg(card: CareCardRenderInput): string {
  const meds = (card.medications || []).slice(0, 6);
  const vitalsItems: string[] = [];
  if (card.vitals?.systolic && card.vitals?.diastolic) {
    vitalsItems.push(`BP ${card.vitals.systolic}/${card.vitals.diastolic}`);
  }
  if (card.vitals?.spo2) vitalsItems.push(`SpO2 ${card.vitals.spo2}%`);
  if (card.vitals?.temperatureF) vitalsItems.push(`Temp ${card.vitals.temperatureF}°F`);
  if (card.vitals?.pulse) vitalsItems.push(`Pulse ${card.vitals.pulse}`);

  const rowH = 56;
  const medsHeight = Math.max(76, meds.length * rowH + 20);
  const height = 270 + medsHeight + 70;
  const firstName = String(card.patient.name || 'Patient').split(/\s+/)[0];

  const medRows = meds.length > 0
    ? meds.map((m, idx) => {
        const y = 248 + idx * rowH;
        const timing = [
          m.schedule.morning ? 'Morning' : '',
          m.schedule.noon ? 'Afternoon' : '',
          m.schedule.night ? 'Night' : '',
          m.schedule.asNeeded ? 'SOS' : '',
        ].filter(Boolean).join(' · ') || m.frequency;
        const food = m.foodRelation === 'before_food' || m.foodRelation === 'empty_stomach'
          ? 'Before food'
          : 'After food';

        return `
  <rect x="24" y="${y}" width="672" height="48" rx="12" fill="#FFFFFF" stroke="#D1E4DC" stroke-width="1.5"/>
  <circle cx="48" cy="${y + 24}" r="12" fill="#0B4F44"/>
  <text x="48" y="${y + 29}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="12" font-weight="bold" fill="#FFFCE8">${idx + 1}</text>
  <text x="72" y="${y + 21}" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="15" font-weight="bold" fill="#17201D">${escXml(m.name)}${m.doseMg ? ` (${escXml(m.doseMg)}mg)` : ''}</text>
  <text x="72" y="${y + 39}" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="12" fill="#0B4F44" font-weight="bold">${escXml(timing)} · ${escXml(food)} · ${escXml(m.days)} days</text>`;
      }).join('\n')
    : `
  <rect x="24" y="248" width="672" height="52" rx="12" fill="#FFFFFF" stroke="#D1E4DC" stroke-width="1.5"/>
  <text x="44" y="279" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="14" fill="#475569">No active prescription medications recorded for this visit.</text>`;

  const footerY = 250 + medsHeight;
  const followUpText = card.visit.followUpDays
    ? `Follow-up in ${card.visit.followUpDays} days`
    : 'Follow doctor instructions and drink plenty of water';
  const hubHint = card.visit.medicineCode ? ` · Audio Medicine Hub: /m/${card.visit.medicineCode}` : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="720" height="${height}" viewBox="0 0 720 ${height}">
  <rect width="720" height="${height}" rx="22" fill="#FFFCE8"/>
  <rect x="0" y="0" width="720" height="92" rx="22" fill="#0B4F44"/>
  <text x="28" y="38" font-family="Georgia,serif" font-size="24" font-weight="bold" fill="#FFFCE8">${escXml(card.hospital.name)} · Digital Care Card</text>
  <text x="28" y="68" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="14" fill="#C0E8E0">${escXml(firstName)} (${escXml(card.patient.ageDisplay)}, ${escXml(card.patient.sex)}) · ${escXml(card.visit.shortToken)}${card.visit.doctorName ? ` · ${escXml(card.visit.doctorName)}` : ''}</text>

  <rect x="24" y="108" width="672" height="62" rx="14" fill="#EEF7F4" stroke="#B7D7CC" stroke-width="1.5"/>
  <text x="40" y="133" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="13" font-weight="bold" fill="#0B4F44">CLINICAL SUMMARY${card.visit.roomNumber ? ` · CABIN ${escXml(card.visit.roomNumber)}` : ''}</text>
  <text x="40" y="156" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="15" font-weight="bold" fill="#17201D">${escXml(card.visit.diagnosis || card.visit.complaint || 'OPD Consultation')}</text>

  <rect x="24" y="182" width="672" height="36" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1"/>
  <text x="40" y="205" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="13" font-weight="bold" fill="#334155">Vitals: ${escXml(vitalsItems.length ? vitalsItems.join('   |   ') : 'Recorded at Triage Desk')}</text>

  <text x="28" y="238" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="13" font-weight="bold" fill="#0B4F44">PRESCRIPTION &amp; TIMING GUIDE</text>
  ${medRows}

  <rect x="24" y="${footerY}" width="672" height="44" rx="12" fill="#0F1A17"/>
  <text x="40" y="${footerY + 27}" font-family="Segoe UI,Nirmala UI,Arial,sans-serif" font-size="13" font-weight="bold" fill="#5FD4C0">${escXml(followUpText)}${escXml(hubHint)}</text>
</svg>`;
}

export function buildTestSampleWhatsAppCardSvg(hospitalName = 'VaidyaVani Clinic'): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="680" height="340" viewBox="0 0 680 340">
  <rect width="680" height="340" rx="22" fill="#FFFCE8"/>
  <rect x="0" y="0" width="680" height="86" rx="22" fill="#0B4F44"/>
  <text x="28" y="38" font-family="Georgia,serif" font-size="24" font-weight="bold" fill="#FFFCE8">${escXml(hospitalName)} · Live WhatsApp Test</text>
  <text x="28" y="64" font-family="Segoe UI,Arial,sans-serif" font-size="14" fill="#C0E8E0">Dawa Saathi Pictorial Medicine &amp; Care Card Verification</text>
  <rect x="26" y="108" width="628" height="72" rx="14" fill="#FEF9C3" stroke="#CA8A04" stroke-width="2"/>
  <text x="44" y="138" font-family="Segoe UI,Arial,sans-serif" font-size="16" font-weight="bold" fill="#17201D">MORNING (8–10 AM) · Paracetamol 500mg</text>
  <text x="44" y="162" font-family="Segoe UI,Arial,sans-serif" font-size="13" fill="#0B4F44" font-weight="bold">1 White Tablet · After food · 3 days</text>
  <rect x="26" y="196" width="628" height="72" rx="14" fill="#E0E7FF" stroke="#4338CA" stroke-width="2"/>
  <text x="44" y="226" font-family="Segoe UI,Arial,sans-serif" font-size="16" font-weight="bold" fill="#17201D">NIGHT (8–9:30 PM) · Cetirizine 10mg</text>
  <text x="44" y="250" font-family="Segoe UI,Arial,sans-serif" font-size="13" fill="#0B4F44" font-weight="bold">1 Small Tablet · After dinner · 5 days</text>
  <text x="340" y="308" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="12" fill="#17201D" font-weight="bold">End-to-End Live WhatsApp + PNG Delivery Confirmed</text>
</svg>`;
}
