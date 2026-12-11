import React, { useMemo } from 'react';

// Complete ITU/ISO-15417 Code128 width patterns (values 0..106)
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

function encodeCode128B(value: string): { bars: Array<{ x: number; w: number }>; totalModules: number } {
  const clean = (value || 'VV-BK').replace(/[^\x20-\x7E]/g, '-');
  const codes: number[] = [104]; // Start Code B
  let checksum = 104;
  for (let i = 0; i < clean.length; i++) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop

  const bars: Array<{ x: number; w: number }> = [];
  let cursor = 10; // Quiet zone = 10 modules
  for (const sym of codes) {
    const pattern = CODE128_PATTERNS[sym] || CODE128_PATTERNS[0];
    for (let j = 0; j < pattern.length; j++) {
      const width = Number(pattern[j]);
      if (j % 2 === 0) {
        bars.push({ x: cursor, w: width });
      }
      cursor += width;
    }
  }
  cursor += 10; // Trailing quiet zone
  return { bars, totalModules: cursor };
}

export interface BarcodeSvgProps {
  value: string;
  height?: number;
  className?: string;
  showLabel?: boolean;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = React.memo(function BarcodeSvg({
  value,
  height = 52,
  className = '',
  showLabel = true,
}) {
  const { bars, totalModules } = useMemo(() => encodeCode128B(value), [value]);

  return (
    <div
      className={`inline-flex flex-col items-center rounded-xl border border-slate-200 dark:border-white/15 bg-white px-3 py-2 text-slate-900 ${className}`}
      aria-label={`Barcode ${value}`}
    >
      <svg
        role="img"
        aria-label={`Code 128 barcode for ${value}`}
        viewBox={`0 0 ${totalModules} ${height}`}
        className="w-full max-w-[260px]"
        style={{ height }}
        preserveAspectRatio="none"
      >
        <rect x={0} y={0} width={totalModules} height={height} fill="#FFFFFF" />
        {bars.map((b, idx) => (
          <rect key={idx} x={b.x} y={2} width={b.w} height={height - 4} fill="#0F172A" />
        ))}
      </svg>
      {showLabel && (
        <span className="mt-1 font-mono text-[11px] font-semibold tracking-wider text-slate-800 select-all">
          {value}
        </span>
      )}
    </div>
  );
});
