import * as THREE from 'three';

const SKY_VERT = /* glsl */ `
  varying vec3 vWorldDirection;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldDirection = normalize(worldPosition.xyz - cameraPosition);
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;

  varying vec3 vWorldDirection;

  uniform vec3 uSunDirection;
  uniform vec3 uZenithColor;
  uniform vec3 uMidSkyColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunColor;
  uniform float uMieStrength;
  uniform float uSunIntensity;
  uniform float uHazeStrength;
  uniform float uNightAmount;
  uniform float uTime;

  // Deterministic hash for subtle night starfield
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float stars(vec3 dir) {
    vec3 p = dir * 240.0;
    vec3 cell = floor(p);
    vec3 f = fract(p) - 0.5;
    float h = hash31(cell);
    if (h < 0.992) return 0.0;
    float dist = length(f);
    float twinkle = 0.72 + 0.28 * sin(uTime * 1.8 + h * 62.83);
    float core = smoothstep(0.28, 0.04, dist);
    return core * twinkle * smoothstep(0.992, 0.999, h);
  }

  void main() {
    vec3 dir = normalize(vWorldDirection);
    vec3 sunDir = normalize(uSunDirection);

    float elev = dir.y;
    float upFactor = clamp(elev, 0.0, 1.0);
    float cosTheta = max(dot(dir, sunDir), 0.0);

    // Rayleigh-like vertical atmospheric gradient
    vec3 sky = mix(uHorizonColor, uMidSkyColor, pow(upFactor, 0.42));
    sky = mix(sky, uZenithColor, pow(upFactor, 1.18));

    // Delhi warm-dusty low-altitude atmospheric band near horizon
    float horizonBand = exp(-abs(elev) * (5.2 - uHazeStrength * 2.0));
    sky = mix(sky, uHorizonColor * (1.0 + 0.12 * uMieStrength), horizonBand * (0.48 + 0.28 * uHazeStrength));

    // Forward Mie scattering halo around sun (soft golden-rose glow)
    float sunHeightGlow = smoothstep(-0.18, 0.35, sunDir.y);
    float mieBroad = pow(cosTheta, 5.0) * 0.42 * uMieStrength;
    float mieMid = pow(cosTheta, 28.0) * 0.58 * uMieStrength;
    float mieTight = pow(cosTheta, 220.0) * 1.15 * uSunIntensity;
    sky += uSunColor * (mieBroad + mieMid + mieTight) * (0.25 + 0.75 * sunHeightGlow);

    // Anti-solar rose/amber belt of Venus during golden/blue hour
    float oppositeFactor = pow(max(dot(dir, -sunDir), 0.0), 2.5);
    float twilightWindow = smoothstep(0.35, 0.02, abs(sunDir.y - 0.06));
    sky += mix(vec3(0.45, 0.26, 0.30), vec3(0.22, 0.24, 0.42), uNightAmount) * oppositeFactor * horizonBand * twilightWindow * 0.35;

    // Crisp sun disk softened by atmospheric haze
    float sunDisk = smoothstep(0.99945, 0.99982, dot(dir, sunDir));
    float sunCorona = pow(cosTheta, 900.0) * 1.6;
    sky += uSunColor * (sunDisk * 12.0 + sunCorona) * uSunIntensity * smoothstep(-0.04, 0.06, sunDir.y);

    // Subtle stars at dusk & night
    if (uNightAmount > 0.15 && elev > 0.02) {
      float starMask = smoothstep(0.15, 0.85, uNightAmount) * smoothstep(0.02, 0.28, elev);
      float s = stars(dir);
      sky += vec3(0.82, 0.88, 1.0) * s * starMask * 0.95;
    }

    // Subtle high-altitude cirrus wisps lit by the sun
    if (elev > 0.03) {
      vec2 cloudUv = dir.xz / (elev + 0.18) * 0.6;
      float wisp =
        sin(cloudUv.x * 2.1 + uTime * 0.008) * cos(cloudUv.y * 1.7 - uTime * 0.005) * 0.5 + 0.5;
      float wisp2 =
        sin(cloudUv.x * 4.7 - cloudUv.y * 2.9 + uTime * 0.01) * 0.5 + 0.5;
      float cloud = smoothstep(0.62, 0.94, wisp * 0.65 + wisp2 * 0.35);
      cloud *= smoothstep(0.03, 0.22, elev) * (1.0 - smoothstep(0.6, 0.98, elev));
      vec3 cloudColor = mix(uHorizonColor * 1.15, uSunColor * 1.35, pow(cosTheta, 3.0) * 0.65);
      sky = mix(sky, cloudColor, cloud * (0.09 + 0.08 * (1.0 - uNightAmount)));
    }

    // Seamless horizon mist transition below eye-level so ground & fog merge invisibly
    if (elev < 0.0) {
      vec3 horizGlow = uHorizonColor * (1.0 + 0.08 * uMieStrength);
      float gMix = smoothstep(0.0, 0.22, -elev);
      sky = mix(horizGlow, uGroundColor, gMix);
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/**
 * Procedural Rayleigh + Mie atmospheric scattering sky dome
 * with dynamic PMREM environment map baking for crisp reflections.
 */
export function createSkySystem(scene, renderer) {
  const uniforms = {
    uSunDirection: { value: new THREE.Vector3(0.7, 0.22, -0.68).normalize() },
    uZenithColor: { value: new THREE.Color('#2c5c8a') },
    uMidSkyColor: { value: new THREE.Color('#7c9eb8') },
    uHorizonColor: { value: new THREE.Color('#f0b684') },
    uGroundColor: { value: new THREE.Color('#4a3c31') },
    uSunColor: { value: new THREE.Color('#ffd39b') },
    uMieStrength: { value: 1.0 },
    uSunIntensity: { value: 1.0 },
    uHazeStrength: { value: 0.65 },
    uNightAmount: { value: 0.15 },
    uTime: { value: 0 },
  };

  const skyGeo = new THREE.SphereGeometry(4200, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    name: 'DwarkaSkyMaterial',
    uniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(skyGeo, skyMat);
  mesh.name = 'SkyDome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  scene.add(mesh);

  // Separate mini scene for clean PMREM baking (avoids capturing huge geometry)
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 20), skyMat);
  envScene.add(envDome);

  let currentEnvRT = null;
  let lastBakeKey = '';

  function bakeEnvironment(force = false, stateKey = '') {
    if (!force && stateKey && stateKey === lastBakeKey) return;
    lastBakeKey = stateKey;
    const prevRT = currentEnvRT;
    currentEnvRT = pmremGenerator.fromScene(envScene, 0.035);
    scene.environment = currentEnvRT.texture;
    if (prevRT) {
      prevRT.dispose();
    }
  }

  function applyState(state, forceEnvBake = false) {
    uniforms.uSunDirection.value.copy(state.sunDirection);
    uniforms.uZenithColor.value.copy(state.skyZenith);
    uniforms.uMidSkyColor.value.copy(state.skyMid);
    uniforms.uHorizonColor.value.copy(state.horizonColor);
    uniforms.uGroundColor.value.copy(state.groundBounce);
    uniforms.uSunColor.value.copy(state.sunColor);
    uniforms.uMieStrength.value = state.mieStrength;
    uniforms.uSunIntensity.value = state.sunIntensity;
    uniforms.uHazeStrength.value = state.hazeEnabled ? state.hazeStrength : 0.12;
    uniforms.uNightAmount.value = state.nightAmount;

    const bakeKey = `${Math.round(state.hour * 12)}-${state.hazeEnabled ? 1 : 0}`;
    bakeEnvironment(forceEnvBake, bakeKey);
  }

  function update(elapsed, cameraPosition) {
    uniforms.uTime.value = elapsed;
    if (cameraPosition) {
      mesh.position.copy(cameraPosition);
    }
  }

  function dispose() {
    if (currentEnvRT) currentEnvRT.dispose();
    pmremGenerator.dispose();
    skyGeo.dispose();
    envDome.geometry.dispose();
    skyMat.dispose();
  }

  return {
    mesh,
    uniforms,
    applyState,
    bakeEnvironment,
    update,
    dispose,
  };
}
