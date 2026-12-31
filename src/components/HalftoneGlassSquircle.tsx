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
uniform vec2 u_pointer;

const float TAU = 6.28318530718;
const float INV_SQRT2 = 0.70710678118;

void main() {
  vec2 uv = gl_FragCoord.xy / u_resolution.xy;
  vec2 p = (uv - 0.5) * 2.0;

  if (u_resolution.x > u_resolution.y) {
    p.x *= u_resolution.x / u_resolution.y;
  } else {
    p.y *= u_resolution.y / u_resolution.x;
  }

  // Exact pillowed CRT squircle SDF
  vec2 boxHalf = vec2(0.92);
  float cornerRadius = 0.27;
  vec2 q = abs(p) - boxHalf + cornerRadius;
  float d = min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - cornerRadius;

  float px = 2.0 / min(u_resolution.x, u_resolution.y);
  float shapeMask = 1.0 - smoothstep(-px * 1.25, px * 1.25, d);

  if (shapeMask <= 0.0001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Smooth C-infinity continuous-curvature outward bevel normal
  vec2 gradD = normalize(sign(p) * pow(abs(p) + 0.0001, vec2(3.0)));
  float edgeDist = max(-d, 0.0);
  float vignette = smoothstep(0.0, 0.095, edgeDist) * shapeMask;
  float bevelZone = 1.0 - smoothstep(0.0, 0.30, edgeDist);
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
  speed?: number;
  dotScale?: number;
  dispersion?: number;
  bevel?: number;
  intensity?: number;
  style?: React.CSSProperties;
}

export function HalftoneGlassSquircle({
  size = 248,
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
    const ptrLoc = gl.getUniformLocation(program, 'u_pointer');

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxSize = Math.round(size * dpr);
    canvas.width = pxSize;
    canvas.height = pxSize;

    let elapsed = 0;
    let last = performance.now();
    let rafId = 0;

    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      elapsed = (elapsed + dt * speed) % 5.0;

      curPtr.current.x += (targetPtr.current.x - curPtr.current.x) * 0.08;
      curPtr.current.y += (targetPtr.current.y - curPtr.current.y) * 0.08;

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
      gl.uniform2f(ptrLoc, curPtr.current.x, curPtr.current.y);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(draw);
    };

    draw(performance.now());
    return () => {
      cancelAnimationFrame(rafId);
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
        width: size,
        height: size,
        display: 'block',
        filter: 'drop-shadow(0 24px 48px rgba(0, 0, 0, 0.55))',
        transformOrigin: 'center center',
        ...style,
      }}
    />
  );
}
