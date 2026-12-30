export const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;
  uniform float uBass;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float wave = sin(pos.x * 1.4 + uTime * 1.1) * 0.035
               + cos(pos.y * 1.7 + uTime * 0.85) * 0.025;
    pos.z += wave * (1.0 + uBass * 1.4);
    vec4 worldPosition = modelMatrix * vec4(pos, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform float uTime;
  uniform float uBass;
  uniform float uEnergy;

  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float ripple = sin(vWorldPos.x * 2.8 + uTime * 1.6) * cos(vWorldPos.z * 2.4 - uTime * 1.2);
    float glint = smoothstep(0.65, 1.0, ripple) * (0.08 + uEnergy * 0.12 + uBass * 0.12);
    vec3 col = mix(uShallowColor, uDeepColor, smoothstep(0.28, 0.96, r));
    col += vec3(0.85, 0.95, 1.0) * glint;
    gl_FragColor = vec4(col, 0.92);
  }
`;
