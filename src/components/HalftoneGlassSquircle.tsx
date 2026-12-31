import { useEffect, useRef } from 'react';

const VERTEX_SHADER = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision highp float;

uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dotScale;
uniform float u_dispersion;
uniform float u_bevel;
uniform float u_intensity;
uniform float u_expand;
uniform float u_baseSize;
uniform vec2 u_pointer;

const float TAU = 6.28318530718;
const float INV_SQRT2 = 0.70710678118;

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 pScreen = (uv - 0.5) * 2.0;
  pScreen.x *= aspect;

  // Base centered squircle size in screen-height units, morphing cleanly to full viewport bounds
  float minDim = min(u_resolution.x, u_resolution.y);
  float baseHalf = (u_baseSize / max(1.0, minDim)) * (u_resolution.y / max(1.0, minDim));
  vec2 targetHalf = vec2(aspect, 1.0) * 1.08;
  vec2 boxHalf = mix(vec2(baseHalf * 0.92), targetHalf, u_expand);
  float cornerRadius = mix(baseHalf * 0.27, 0.0, pow(u_expand, 0.85));

  vec2 p = pScreen / max(0.001, mix(baseHalf, 1.0, u_expand));
  vec2 q = abs(pScreen) - boxHalf + cornerRadius;
  float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - cornerRadius;

  float px = 2.0 / max(1.0, minDim);
  float shapeMask = 1.0 - smoothstep(-px * 1.25, px * 1.25, d);

  if (shapeMask <= 0.0001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Smooth C-infinity continuous-curvature outward bevel normal
  vec2 gradD = normalize(sign(p) * pow(abs(p) + 0.0001, vec2(3.0)));
  float edgeDist = max(-d, 0.0);
  float edgeNorm = max(0.001, mix(baseHalf, 1.0, u_expand));
  float vignette = smoothstep(0.0, 0.095 * edgeNorm, edgeDist) * shapeMask;
  float bevelZone = 1.0 - smoothstep(0.0, 0.30 * edgeNorm, edgeDist);
  float bevelPull = pow(bevelZone, 2.1) * 0.42 * u_bevel;

  float tau = TAU * fract(u_time / 5.0);
  float orbitAngle = tau + 0.73;

  vec2 pSample = p - u_pointer * 0.14;
  vec2 pRefract = pSample + gradD * bevelPull;

  float kx = 1.95;
  float ky = 0.42 + 1.62 * cos(orbitAngle);

  vec2 orbitPos = vec2(cos(orbitAngle - 0.35), sin(orbitAngle + 0.45)) * 0.55;
  float distOrbit = length(pRefract - orbitPos);
  float liquidWarp = 0.28 * sin(pRefract.x * 2.1 - pRefract.y * 1.6 + tau)
                   + 0.22 * exp(-distOrbit * distOrbit * 2.2);

  float basePhi = kx * pRefract.x + ky * pRefract.y + liquidWarp - 3.0 * tau + 0.72;

  float disp = (0.055 + 0.46 * pow(bevelZone, 1.5)) * u_dispersion;
  float radialDisp = dot(gradD, vec2(0.35, 0.65)) * 0.16 * bevelZone * u_dispersion;

  float phiR = basePhi + disp + radialDisp;
  float phiG = basePhi;
  float phiB = basePhi - disp - radialDisp;

  vec3 wave = 0.5 + 0.5 * cos(vec3(phiR, phiG, phiB));
  vec3 lum = pow(wave, vec3(2.35));
  vec3 spec = pow(wave, vec3(7.5)) * 0.20;
  vec3 energy = clamp((lum * 0.86 + spec) * u_intensity, 0.0, 1.15);

  // Exact 45-degree rotated RGB phosphor halftone triad lattice
  vec2 g = vec2(
    (p.x - p.y) * INV_SQRT2,
    (p.x + p.y) * INV_SQRT2
  ) * u_dotScale;

  vec2 cell = fract(g) - 0.5;
  float aa = max(px * u_dotScale * 1.15, 0.045);

  float dR = length(cell - vec2(-0.105, -0.035));
  float dG = length(cell - vec2( 0.000,  0.055));
  float dB = length(cell - vec2( 0.105, -0.035));

  vec3 radii = mix(vec3(0.22), vec3(0.41), clamp(energy, 0.0, 1.0));
  vec3 dots = vec3(
    1.0 - smoothstep(radii.r - aa, radii.r + aa, dR),
    1.0 - smoothstep(radii.g - aa, radii.g + aa, dG),
    1.0 - smoothstep(radii.b - aa, radii.b + aa, dB)
  );

  vec3 interDotGlow = energy * 0.16;
  vec3 glassFloor = vec3(0.014, 0.015, 0.018) * smoothstep(0.0, 0.22, edgeDist);
  vec3 color = (dots * energy * 0.94 + interDotGlow + glassFloor) * vignette;

  color *= vec3(0.97, 0.98, 1.02);
  color = clamp(color, 0.0, 1.0);

  gl_FragColor = vec4(color * shapeMask, shapeMask);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

interface HalftoneGlassSquircleProps {
  size?: number;
  expand?: number;
  speed?: number;
  dotScale?: number;
  dispersion?: number;
  bevel?: number;
  intensity?: number;
  style?: React.CSSProperties;
}

export function HalftoneGlassSquircle({
  size = 248,
  expand = 0,
  speed = 1,
  dotScale = 40,
  dispersion = 1,
  bevel = 1,
  intensity = 1,
  style,
}: HalftoneGlassSquircleProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetPtr = useRef({ x: 0, y: 0 });
  const curPtr = useRef({ x: 0, y: 0 });
  const expandRef = useRef(expand);
  expandRef.current = expand;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    const resLoc = gl.getUniformLocation(program, 'u_resolution');
    const timeLoc = gl.getUniformLocation(program, 'u_time');
    const dotScaleLoc = gl.getUniformLocation(program, 'u_dotScale');
    const dispLoc = gl.getUniformLocation(program, 'u_dispersion');
    const bevelLoc = gl.getUniformLocation(program, 'u_bevel');
    const intensityLoc = gl.getUniformLocation(program, 'u_intensity');
    const expandLoc = gl.getUniformLocation(program, 'u_expand');
    const baseSizeLoc = gl.getUniformLocation(program, 'u_baseSize');
    const ptrLoc = gl.getUniformLocation(program, 'u_pointer');

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);

    let elapsed = 0;
    let last = performance.now();
    let rafId = 0;

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      elapsed = (elapsed + dt * speed) % 5.0;

      curPtr.current.x += (targetPtr.current.x - curPtr.current.x) * 0.08;
      curPtr.current.y += (targetPtr.current.y - curPtr.current.y) * 0.08;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(resLoc, canvas.width, canvas.height);
      gl.uniform1f(timeLoc, elapsed);
      gl.uniform1f(dotScaleLoc, dotScale);
      gl.uniform1f(dispLoc, dispersion);
      gl.uniform1f(bevelLoc, bevel);
      gl.uniform1f(intensityLoc, intensity);
      gl.uniform1f(expandLoc, Math.max(0, Math.min(1, expandRef.current)));
      gl.uniform1f(baseSizeLoc, size * dpr);
      gl.uniform2f(ptrLoc, curPtr.current.x, curPtr.current.y);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(draw);
    };

    draw(performance.now());
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [size, speed, dotScale, dispersion, bevel, intensity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      onPointerMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        targetPtr.current = {
          x: ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1,
          y: -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1),
        };
      }}
      onPointerLeave={() => {
        targetPtr.current = { x: 0, y: 0 };
      }}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        display: 'block',
        filter: 'drop-shadow(0 24px 48px rgba(0, 0, 0, 0.55))',
        transformOrigin: 'center center',
        pointerEvents: 'none',
        ...style,
      }}
    />
  );
}
