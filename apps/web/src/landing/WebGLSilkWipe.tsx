import { useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';

interface WebGLSilkWipeProps {
  className?: string;
  reduced?: boolean;
  dark?: boolean;
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform float u_dark;

void main() {
  float wave = sin(v_uv.x * 5.2 + u_time * 0.55 + cos(v_uv.y * 3.8 - u_time * 0.3)) * 0.5 + 0.5;
  float sheen = pow(clamp(sin((v_uv.x + v_uv.y * 0.65) * 6.5 - u_time * 0.4), 0.0, 1.0), 3.0);
  vec3 deepTeal = mix(vec3(0.043, 0.310, 0.267), vec3(0.032, 0.145, 0.125), u_dark);
  vec3 mint = mix(vec3(0.078, 0.722, 0.604), vec3(0.180, 0.831, 0.749), u_dark);
  vec3 col = mix(deepTeal, deepTeal * 1.38 + mint * 0.16, wave) + mint * sheen * 0.22;
  float edgeFade = smoothstep(0.0, 0.18, v_uv.y) * smoothstep(1.0, 0.82, v_uv.y);
  gl_FragColor = vec4(col, 0.92 * edgeFade);
}
`;

/**
 * Lightweight raw WebGL forest-silk shader band (<8 KB, zero Three.js)
 * that automatically falls back to woven silk CSS art on low-end / reduced-motion devices.
 */
export function WebGLSilkWipe({ className = '', reduced = false, dark = false }: WebGLSilkWipeProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(reduced);

  useEffect(() => {
    if (reduced) {
      setFallback(true);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') {
      setFallback(true);
      return;
    }

    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) {
      setFallback(true);
      return;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      setFallback(true);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      setFallback(true);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    const timeLoc = gl.getUniformLocation(prog, 'u_time');
    const darkLoc = gl.getUniformLocation(prog, 'u_dark');

    let inView = true;
    const io = new IntersectionObserver((entries) => {
      inView = entries[0]?.isIntersecting ?? true;
    });
    io.observe(canvas);

    let rafId = 0;
    const start = performance.now();

    const draw = (now: number) => {
      if (inView && !document.hidden) {
        const dpr = Math.min(1.5, window.devicePixelRatio || 1);
        const w = Math.max(2, Math.floor(canvas.clientWidth * dpr));
        const h = Math.max(2, Math.floor(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(prog);
        gl.enableVertexAttribArray(posLoc);
        gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
        gl.uniform1f(timeLoc, (now - start) * 0.001);
        gl.uniform1f(darkLoc, dark ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      io.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [reduced, dark]);

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        data-silk-renderer="css-fallback"
        className={clsx(
          'relative h-24 w-full overflow-hidden rounded-3xl bg-gradient-to-r from-[#0B4F44] via-[#126B5D] to-[#0B4F44] dark:from-[#0E2620] dark:via-[#163D34] dark:to-[#0E2620]',
          className,
        )}
      >
        <img
          src="/landing/landing-silk-1024.webp"
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover opacity-55 mix-blend-overlay"
        />
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-silk-renderer="webgl"
      className={clsx('block h-24 w-full rounded-3xl shadow-card', className)}
    />
  );
}
