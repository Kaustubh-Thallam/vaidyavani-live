export interface NormalizedPoint {
  x: number; // percentage 0..100 within the 1536x1024 scene plane
  y: number; // percentage 0..100 within the 1536x1024 scene plane
}

/**
 * Editable spatial configuration for Stage 1 ReceptionScene (`02b-reception-selected-scene.webp`).
 * All percentages are relative to the aspect-locked 3:2 (1536x1024) image plane so
 * overlays remain pixel-accurate across desktop expanded/collapsed sidebars and mobile viewports.
 */
export const RECEPTION_HOTSPOTS = {
  imageDimensions: {
    width: 1536,
    height: 1024,
  },
  breakpoints: {
    desktopFocal: { x: 0.54, y: 0.24 }, // Keeps queue, receptionist, mic & monitor visible in top ~34vh window
    mobileTopWindowVh: 38,              // Full-width top window (~38vh), zero horizontal cover-crop below 768px
  },
  parallax: {
    farPx: 4,
    midPx: 8,
    nearPx: 14,
    tiltDeg: 1.5,
  },
  mic: {
    head: { x: 58.2, y: 56.8 } as NormalizedPoint,
    base: { x: 64.6, y: 73.8 } as NormalizedPoint,
  },
  // 4-corner active monitor screen quad inside 02b (excluding dark monitor bezel)
  monitorCorners: {
    tl: { x: 80.1, y: 45.2 },
    tr: { x: 97.6, y: 44.7 },
    bl: { x: 77.2, y: 66.8 },
    br: { x: 94.3, y: 68.0 },
  },
  signalTarget: { x: 80.2, y: 55.8 } as NormalizedPoint,
  successCheckAnchor: { x: 87.3, y: 56.5 } as NormalizedPoint,
  windowShimmerBox: {
    leftPct: 0,
    topPct: 10,
    widthPct: 26,
    heightPct: 35,
  },
  // Ordered front-to-back above real queue persons in 02b (max 5 + overflow chip)
  queueSlots: [
    { x: 49.0, y: 29.0 },
    { x: 34.5, y: 35.0 },
    { x: 22.8, y: 34.8 },
    { x: 13.0, y: 33.0 },
    { x: 4.6, y: 30.0 },
  ] as NormalizedPoint[],
  p1OvertakeAnchor: { x: 54.0, y: 24.5 } as NormalizedPoint,
  queueOverflowChip: { x: 2.2, y: 22.0 } as NormalizedPoint,
} as const;

/**
 * Solves the 8-DOF planar perspective transform mapping a rectangle (0,0)-(w,h)
 * cleanly onto 4 pixel corner points (tl, tr, bl, br) as a CSS matrix3d() string.
 */
export function computeHomographyMatrix3d(
  w: number,
  h: number,
  corners: {
    tl: NormalizedPoint;
    tr: NormalizedPoint;
    bl: NormalizedPoint;
    br: NormalizedPoint;
  },
): string {
  const src: Array<[number, number]> = [
    [0, 0],
    [w, 0],
    [0, h],
    [w, h],
  ];
  const dst: Array<[number, number]> = [
    [corners.tl.x, corners.tl.y],
    [corners.tr.x, corners.tr.y],
    [corners.bl.x, corners.bl.y],
    [corners.br.x, corners.br.y],
  ];

  // Build 8x9 augmented matrix for H coefficients [a, b, c, d, e, f, g, h] (h33 = 1)
  const A: number[][] = [];
  for (let i = 0; i < 4; i += 1) {
    const [xs, ys] = src[i];
    const [xd, yd] = dst[i];
    A.push([xs, ys, 1, 0, 0, 0, -xs * xd, -ys * xd, xd]);
    A.push([0, 0, 0, xs, ys, 1, -xs * yd, -ys * yd, yd]);
  }

  // Gaussian elimination with partial pivoting
  const n = 8;
  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r += 1) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivotRow][col])) {
        pivotRow = r;
      }
    }
    [A[col], A[pivotRow]] = [A[pivotRow], A[col]];
    const div = A[col][col] || 1e-12;
    for (let c = col; c <= n; c += 1) A[col][c] /= div;
    for (let r = 0; r < n; r += 1) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let c = col; c <= n; c += 1) A[r][c] -= factor * A[col][c];
    }
  }

  const [a, b, c, d, e, f, g, hh] = A.map((row) => row[n]);
  // Column-major 4x4 CSS matrix3d representation of 2D projective homography
  const m = [
    a, d, 0, g,
    b, e, 0, hh,
    0, 0, 1, 0,
    c, f, 0, 1,
  ];
  return `matrix3d(${m.map((v) => Number(v.toFixed(7))).join(',')})`;
}
