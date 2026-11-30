import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  label?: string;
  className?: string;
}

export function QrCodeSvg({ value, size = 160, label = 'QR Code', className }: QrCodeSvgProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    if (!value) {
      setSvgMarkup('');
      return;
    }
    QRCode.toString(value, {
      type: 'svg',
      width: size,
      margin: 1,
      color: { dark: '#17201D', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (!cancelled) setSvgMarkup(svg);
      })
      .catch(() => {
        if (!cancelled) setSvgMarkup('');
      });
    return () => { cancelled = true; };
  }, [value, size]);

  if (!svgMarkup) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl bg-white border border-border text-xs text-ink/40 ${className || ''}`}
        style={{ width: size, height: size }}
      >
        Generating QR…
      </div>
    );
  }

  return (
    <div
      className={`inline-block rounded-xl bg-white p-2 border border-border shadow-sm ${className || ''}`}
      role="img"
      aria-label={label}
      style={{ width: size + 16, height: size + 16 }}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}

