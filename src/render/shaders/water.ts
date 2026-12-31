export const WATER_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  uniform float uTime;
  uniform float uBass;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float wave = sin(pos.x * 1.4 + uTime * 1.1) * 0.032
               + cos(pos.y * 1.7 + uTime * 0.85) * 0.022;
    pos.z += wave * (1.0 + uBass * 1.2);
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
  uniform sampler2D uHeightMap;
  uniform float uSeaLevel;
  uniform float uWorldSize;
  uniform float uTime;
  uniform float uBass;
  uniform float uEnergy;
  uniform float uOpacity;

  void main() {
    // Map world XZ coordinate into heightmap UV [0..1]
    vec2 hUv = vWorldPos.xz / uWorldSize + 0.5;
    float inBounds = step(0.0, hUv.x) * step(hUv.x, 1.0) * step(0.0, hUv.y) * step(hUv.y, 1.0);
    float landH = texture2D(uHeightMap, clamp(hUv, 0.0, 1.0)).r;

    float r = length(vUv - 0.5) * 2.0;
    float ripple = sin(vWorldPos.x * 2.8 + uTime * 1.5) * cos(vWorldPos.z * 2.4 - uTime * 1.15);
    float glint = smoothstep(0.66, 1.0, ripple) * (0.07 + uEnergy * 0.1 + uBass * 0.1);

    // Depth tint near coastlines
    float shallowFactor = inBounds * smoothstep(uSeaLevel - 0.18, uSeaLevel, landH);
    vec3 col = mix(uDeepColor, uShallowColor, max(shallowFactor * 0.85, (1.0 - smoothstep(0.28, 0.96, r)) * 0.55));

    // Animated shoreline foam ring
    float shoreDist = abs(landH - uSeaLevel);
    float foamPulse = 0.55 + 0.45 * sin(uTime * 2.3 + shoreDist * 110.0 + ripple * 2.0);
    float foam = inBounds * smoothstep(0.048, 0.004, shoreDist) * foamPulse;
    col = mix(col, vec3(0.92, 0.97, 1.0), foam * 0.7);

    col += vec3(0.85, 0.95, 1.0) * glint;
    gl_FragColor = vec4(col, 0.94 * uOpacity);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
