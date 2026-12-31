import { useEffect, useRef } from 'react';
import { PipelineStage } from './GenesisLoader';

interface PrismCubeLoaderProps {
  stage: PipelineStage;
  /** 0 = full liquid glass cube, 1 = completely drained away revealing the real diorama */
  drainProgress?: number;
  size?: number;
}

function rgbPrism(x: number, y: number, time: number, intensity = 1): [number, number, number] {
  const tau = time * 1.35;
  const phi =
    2.0 * x +
    (0.45 + 1.45 * Math.cos(tau + 0.7)) * y +
    0.34 * Math.sin(x * 2.2 - y * 1.7 + tau) -
    2.3 * tau;
  const disp = 0.54;
  const wave = (ph: number) => Math.pow(0.5 + 0.5 * Math.cos(ph), 1.85);
  return [
    Math.min(255, Math.round(wave(phi + disp) * 255 * intensity)),
    Math.min(255, Math.round(wave(phi) * 255 * intensity)),
    Math.min(255, Math.round(wave(phi - disp) * 255 * intensity)),
  ];
}

export function PrismCubeLoader({
  stage,
  drainProgress = 0,
  size = 260,
}: PrismCubeLoaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef(stage);
  const drainRef = useRef(drainProgress);
  stageRef.current = stage;
  drainRef.current = drainProgress;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let time = 0;
    let morph = 0; // 0 = clean flat cube, 1 = organic morphing terrain top
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      time += dt;

      const curStage = stageRef.current;
      const targetMorph =
        curStage === 'reading' || curStage === 'sculpting' || curStage === 'done' ? 1 : 0;
      morph += (targetMorph - morph) * Math.min(1, dt * 2.4);

      const drain = Math.max(0, Math.min(1, drainRef.current));
      const liquidTop = 1 - drain * 2.15; // drains from +1 (top) down to -1.15 (bottom)

      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2 + 8;
      const s = size * 0.27;
      const ang = 0.72 + time * 0.42;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const tilt = 0.5;

      const proj = (x: number, y: number, z: number): [number, number] => {
        const rx = x * cosA - z * sinA;
        const rz = x * sinA + z * cosA;
        return [cx + rx * s, cy + rz * s * tilt - y * s];
      };

      // Ambient chromatic halo around the floating prism cube
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, s * 1.8);
      const [gr, gg, gb] = rgbPrism(0.2, 0.15, time, 0.85);
      const haloAlpha = 0.24 * (1 - drain * 0.85);
      glow.addColorStop(0, `rgba(${gr},${gg},${gb},${haloAlpha})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, size, size);

      // Clip side walls by draining liquid level `liquidTop`
      const yTop = Math.max(-1, Math.min(1, liquidTop));
      const sideFaces: Array<{
        pts: Array<[number, number, number]>;
        shade: number;
      }> = [
        { pts: [[-1, -1, 1], [1, -1, 1], [1, yTop, 1], [-1, yTop, 1]], shade: 0.94 },
        { pts: [[1, -1, 1], [1, -1, -1], [1, yTop, -1], [1, yTop, 1]], shade: 0.72 },
        { pts: [[1, -1, -1], [-1, -1, -1], [-1, yTop, -1], [1, yTop, -1]], shade: 0.86 },
        { pts: [[-1, -1, -1], [-1, -1, 1], [-1, yTop, 1], [-1, yTop, -1]], shade: 0.64 },
      ];

      const sortedSides = sideFaces
        .map((f) => ({
          ...f,
          depth: f.pts.reduce((acc, [x, , z]) => acc + x * sinA + z * cosA, 0) / 4,
        }))
        .sort((a, b) => a.depth - b.depth);

      // Draw translucent prism wireframe cage so the cube silhouette stays readable while draining
      const cageTop = [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]].map(([x, y, z]) => proj(x, y, z));
      const cageBot = [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]].map(([x, y, z]) => proj(x, y, z));
      ctx.save();
      ctx.globalAlpha = 0.22 * (1 - drain * 0.7);
      ctx.strokeStyle = 'rgba(236,225,212,0.75)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      cageTop.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      cageBot.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      for (let i = 0; i < 4; i++) {
        ctx.moveTo(cageTop[i][0], cageTop[i][1]);
        ctx.lineTo(cageBot[i][0], cageBot[i][1]);
      }
      ctx.stroke();
      ctx.restore();

      // Render halftone RGB phosphor liquid faces below `yTop`
      if (yTop > -0.98) {
        for (const f of sortedSides) {
          const sp = f.pts.map(([x, y, z]) => proj(x, y, z));
          ctx.save();
          ctx.beginPath();
          sp.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
          ctx.closePath();
          ctx.fillStyle = `rgba(9, 10, 14, ${0.86 * (1 - drain * 0.5)})`;
          ctx.fill();
          ctx.clip();

          const steps = 11;
          for (let u = 0; u <= steps; u++) {
            for (let v = 0; v <= steps; v++) {
              const fu = u / steps;
              const fv = v / steps;
              const lx =
                (f.pts[0][0] * (1 - fu) + f.pts[1][0] * fu) * (1 - fv) +
                (f.pts[3][0] * (1 - fu) + f.pts[2][0] * fu) * fv;
              const ly =
                (f.pts[0][1] * (1 - fu) + f.pts[1][1] * fu) * (1 - fv) +
                (f.pts[3][1] * (1 - fu) + f.pts[2][1] * fu) * fv;
              const lz =
                (f.pts[0][2] * (1 - fu) + f.pts[1][2] * fu) * (1 - fv) +
                (f.pts[3][2] * (1 - fu) + f.pts[2][2] * fu) * fv;
              const [dx, dy] = proj(lx, ly, lz);
              const [r, g, b] = rgbPrism(lx + lz * 0.35, ly, time, f.shade * 1.18);
              const lum = (r + g + b) / 765;
              const rad = 1.05 + 1.65 * lum;
              ctx.beginPath();
              ctx.arc(dx, dy, rad, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(${r},${g},${b},${0.88 * (1 - drain * 0.45)})`;
              ctx.fill();
            }
          }
          ctx.restore();
          ctx.strokeStyle = `rgba(255, 224, 165, ${0.28 * (1 - drain * 0.5)})`;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }

        // Morphing terrain surface sitting right on top of the draining liquid level!
        const grid = 12;
        const pts: Array<Array<[number, number, number]>> = [];
        for (let gz = 0; gz < grid; gz++) {
          const row: Array<[number, number, number]> = [];
          for (let gx = 0; gx < grid; gx++) {
            const nx = (gx / (grid - 1)) * 2 - 1;
            const nz = (gz / (grid - 1)) * 2 - 1;
            const ripple =
              Math.sin(nx * 2.8 + time * 1.5) * Math.cos(nz * 2.5 - time * 1.1) * 0.24 +
              Math.max(0, 0.72 - Math.hypot(nx, nz)) * 0.62 * (0.7 + 0.3 * Math.sin(time * 0.9));
            const ly = yTop + ripple * morph * (1 - drain * 0.45);
            const [px, py] = proj(nx, ly, nz);
            row.push([px, py, ly]);
          }
          pts.push(row);
        }

        for (let gz = 0; gz < grid; gz++) {
          ctx.beginPath();
          for (let gx = 0; gx < grid; gx++) {
            const [px, py] = pts[gz][gx];
            if (gx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          const [r, g, b] = rgbPrism(gz / grid - 0.5, 0.3, time, 1.25);
          ctx.strokeStyle = `rgba(${Math.min(255, r + 45)},${Math.min(255, g + 45)},${Math.min(255, b + 45)},${0.9 * (1 - drain * 0.4)})`;
          ctx.lineWidth = 1.15;
          ctx.stroke();
        }
        for (let gx = 0; gx < grid; gx++) {
          ctx.beginPath();
          for (let gz = 0; gz < grid; gz++) {
            const [px, py] = pts[gz][gx];
            if (gz === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = `rgba(255, 224, 150, ${0.42 * (1 - drain * 0.45)})`;
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size, pointerEvents: 'none', display: 'block' }}
      aria-hidden="true"
    />
  );
}
