import * as THREE from 'three';

/**
 * Curated lighting presets tuned for New Delhi / Sector 10 Dwarka atmosphere.
 * Golden Hour (~17:20) is the default hero preset.
 */
export const LIGHTING_PRESETS = {
  'Golden Hour': 17.33,
  Midday: 12.5,
  'Blue Hour': 18.75,
  Night: 21.5,
};

const KEYFRAMES = [
  {
    hour: 0.0,
    skyZenith: '#081020',
    skyMid: '#111d36',
    horizonColor: '#1b2640',
    sunColor: '#6f8fd6',
    sunIntensity: 0.28,
    hemiSky: '#24365c',
    hemiGround: '#1a1512',
    hemiIntensity: 0.42,
    rimColor: '#5678bd',
    rimIntensity: 0.22,
    fogDensity: 0.00055,
    exposure: 0.96,
    bloomStrength: 0.36,
    bloomThreshold: 0.72,
    mieStrength: 0.22,
    hazeStrength: 0.52,
    nightAmount: 1.0,
    envIntensity: 0.34,
  },
  {
    hour: 5.5,
    skyZenith: '#162545',
    skyMid: '#3d4c72',
    horizonColor: '#be8a74',
    sunColor: '#ffb178',
    sunIntensity: 0.55,
    hemiSky: '#586d94',
    hemiGround: '#3d3028',
    hemiIntensity: 0.58,
    rimColor: '#c48f78',
    rimIntensity: 0.32,
    fogDensity: 0.00062,
    exposure: 1.02,
    bloomStrength: 0.28,
    bloomThreshold: 0.78,
    mieStrength: 0.85,
    hazeStrength: 0.72,
    nightAmount: 0.72,
    envIntensity: 0.55,
  },
  {
    hour: 7.5,
    skyZenith: '#2a6298',
    skyMid: '#7da5c4',
    horizonColor: '#f2c89c',
    sunColor: '#ffe0b5',
    sunIntensity: 2.35,
    hemiSky: '#a8cbe6',
    hemiGround: '#7a634e',
    hemiIntensity: 0.85,
    rimColor: '#ffd4a6',
    rimIntensity: 0.42,
    fogDensity: 0.00046,
    exposure: 1.04,
    bloomStrength: 0.16,
    bloomThreshold: 0.88,
    mieStrength: 0.82,
    hazeStrength: 0.58,
    nightAmount: 0.08,
    envIntensity: 0.92,
  },
  {
    hour: 12.5,
    skyZenith: '#2466a8',
    skyMid: '#68a2d4',
    horizonColor: '#d7e3ea',
    sunColor: '#fff6e8',
    sunIntensity: 3.15,
    hemiSky: '#b8d7f0',
    hemiGround: '#877867',
    hemiIntensity: 0.96,
    rimColor: '#cfe2f5',
    rimIntensity: 0.45,
    fogDensity: 0.00032,
    exposure: 0.98,
    bloomStrength: 0.11,
    bloomThreshold: 0.94,
    mieStrength: 0.42,
    hazeStrength: 0.34,
    nightAmount: 0.0,
    envIntensity: 1.05,
  },
  {
    hour: 16.0,
    skyZenith: '#2b6196',
    skyMid: '#7ca0bc',
    horizonColor: '#edd0b0',
    sunColor: '#ffdfb0',
    sunIntensity: 2.75,
    hemiSky: '#b3cce0',
    hemiGround: '#7d6852',
    hemiIntensity: 0.86,
    rimColor: '#f7c999',
    rimIntensity: 0.44,
    fogDensity: 0.0004,
    exposure: 1.02,
    bloomStrength: 0.15,
    bloomThreshold: 0.89,
    mieStrength: 0.72,
    hazeStrength: 0.52,
    nightAmount: 0.0,
    envIntensity: 0.98,
  },
  {
    hour: 17.33,
    skyZenith: '#1a3b6e',
    skyMid: '#7d6c88',
    horizonColor: '#f29b57',
    sunColor: '#ffac59',
    sunIntensity: 3.55,
    hemiSky: '#637aa3',
    hemiGround: '#4a3222',
    hemiIntensity: 0.56,
    rimColor: '#ff964f',
    rimIntensity: 0.42,
    fogDensity: 0.00034,
    exposure: 1.12,
    bloomStrength: 0.28,
    bloomThreshold: 0.76,
    mieStrength: 1.32,
    hazeStrength: 0.74,
    nightAmount: 0.26,
    envIntensity: 0.92,
  },
  {
    hour: 18.75,
    skyZenith: '#0c1a38',
    skyMid: '#243563',
    horizonColor: '#995c64',
    sunColor: '#ff8a5c',
    sunIntensity: 0.78,
    hemiSky: '#3b5185',
    hemiGround: '#241b1a',
    hemiIntensity: 0.48,
    rimColor: '#6684c7',
    rimIntensity: 0.36,
    fogDensity: 0.00042,
    exposure: 1.12,
    bloomStrength: 0.38,
    bloomThreshold: 0.68,
    mieStrength: 0.72,
    hazeStrength: 0.6,
    nightAmount: 0.84,
    envIntensity: 0.52,
  },
  {
    hour: 21.5,
    skyZenith: '#050b18',
    skyMid: '#0c162d',
    horizonColor: '#162138',
    sunColor: '#6d8fd8',
    sunIntensity: 0.36,
    hemiSky: '#21345c',
    hemiGround: '#18120e',
    hemiIntensity: 0.38,
    rimColor: '#5275bf',
    rimIntensity: 0.24,
    fogDensity: 0.0004,
    exposure: 1.08,
    bloomStrength: 0.46,
    bloomThreshold: 0.62,
    mieStrength: 0.18,
    hazeStrength: 0.42,
    nightAmount: 1.0,
    envIntensity: 0.36,
  },
  {
    hour: 24.0,
    skyZenith: '#081020',
    skyMid: '#111d36',
    horizonColor: '#1b2640',
    sunColor: '#6f8fd6',
    sunIntensity: 0.28,
    hemiSky: '#24365c',
    hemiGround: '#1a1512',
    hemiIntensity: 0.42,
    rimColor: '#5678bd',
    rimIntensity: 0.22,
    fogDensity: 0.00055,
    exposure: 0.96,
    bloomStrength: 0.36,
    bloomThreshold: 0.72,
    mieStrength: 0.22,
    hazeStrength: 0.52,
    nightAmount: 1.0,
    envIntensity: 0.34,
  },
];

const cA = new THREE.Color();
const cB = new THREE.Color();

function lerpColor(hexA, hexB, t, out) {
  cA.set(hexA);
  cB.set(hexB);
  return out.copy(cA).lerp(cB, t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function computeSunDirection(hour, out) {
  // Sunrise ~06:15 (East +X), Noon ~12:30 (South/overhead), Sunset ~18:10 (West -X)
  const clamped = ((hour % 24) + 24) % 24;
  if (clamped >= 5.2 && clamped <= 19.2) {
    const progress = (clamped - 6.0) / 12.2; // 0 at sunrise, 1 at sunset
    const azimuth = THREE.MathUtils.lerp(Math.PI * 0.42, -Math.PI * 0.48, progress);
    const arc = Math.sin(THREE.MathUtils.clamp(progress, -0.08, 1.08) * Math.PI);
    const elevation = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(arc * 68, -6, 68));
    const cosEl = Math.cos(elevation);
    out.set(Math.sin(azimuth) * cosEl, Math.sin(elevation), Math.cos(azimuth) * cosEl * 0.65).normalize();
  } else {
    // Moon direction for subtle night shadows & blue rim
    out.set(-0.42, 0.58, -0.69).normalize();
  }
  return out;
}

/**
 * Physically harmonious time-of-day lighting controller.
 * Emits `nightAmount` (0..1) so world builders can dynamically drive streetlights,
 * apartment windows, metro signage, shop neons, and vehicle headlights.
 */
export function createLightingSystem(scene) {
  const sunLight = new THREE.DirectionalLight('#ffbf75', 2.85);
  sunLight.name = 'PrimarySunLight';
  sunLight.castShadow = true;
  const isMobile =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(max-width: 780px)').matches ||
      window.matchMedia?.('(pointer: coarse)').matches);
  const shadowRes = isMobile ? 2048 : 4096;
  sunLight.shadow.mapSize.set(shadowRes, shadowRes);
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = isMobile ? 0.06 : 0.045;
  sunLight.shadow.radius = isMobile ? 1.8 : 2.2;

  const frustum = isMobile ? 360 : 480;
  sunLight.shadow.camera.left = -frustum;
  sunLight.shadow.camera.right = frustum;
  sunLight.shadow.camera.top = frustum;
  sunLight.shadow.camera.bottom = -frustum;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 1800;

  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight('#a89eb8', '#6b4c36', 0.76);
  hemiLight.name = 'HemisphereSkyBounce';
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight('#ffae6e', 0.55);
  rimLight.name = 'AtmosphericRimFill';
  rimLight.castShadow = false;
  scene.add(rimLight);

  const fog = new THREE.FogExp2('#f0a66c', 0.0005);
  scene.fog = fog;

  const listeners = new Set();

  const state = {
    hour: LIGHTING_PRESETS['Golden Hour'],
    preset: 'Golden Hour',
    hazeEnabled: true,
    nightAmount: 0.18,
    sunDirection: new THREE.Vector3(0.7, 0.22, -0.68).normalize(),
    skyZenith: new THREE.Color('#234a78'),
    skyMid: new THREE.Color('#8a7e91'),
    horizonColor: new THREE.Color('#f0a66c'),
    groundBounce: new THREE.Color('#6b4c36'),
    sunColor: new THREE.Color('#ffbf75'),
    sunIntensity: 2.85,
    mieStrength: 1.18,
    hazeStrength: 0.78,
    fogDensity: 0.0005,
    exposure: 1.08,
    bloomStrength: 0.24,
    bloomThreshold: 0.8,
    envIntensity: 0.88,
  };

  const shadowCenter = new THREE.Vector3(0, 0, 0);

  function evaluate(hour) {
    const h = ((hour % 24) + 24) % 24;
    let k0 = KEYFRAMES[0];
    let k1 = KEYFRAMES[KEYFRAMES.length - 1];
    for (let i = 0; i < KEYFRAMES.length - 1; i++) {
      if (h >= KEYFRAMES[i].hour && h <= KEYFRAMES[i + 1].hour) {
        k0 = KEYFRAMES[i];
        k1 = KEYFRAMES[i + 1];
        break;
      }
    }
    const span = Math.max(0.0001, k1.hour - k0.hour);
    const t = THREE.MathUtils.clamp((h - k0.hour) / span, 0, 1);

    state.hour = h;
    lerpColor(k0.skyZenith, k1.skyZenith, t, state.skyZenith);
    lerpColor(k0.skyMid, k1.skyMid, t, state.skyMid);
    lerpColor(k0.horizonColor, k1.horizonColor, t, state.horizonColor);
    lerpColor(k0.hemiGround, k1.hemiGround, t, state.groundBounce);
    lerpColor(k0.sunColor, k1.sunColor, t, state.sunColor);

    state.sunIntensity = lerp(k0.sunIntensity, k1.sunIntensity, t);
    state.mieStrength = lerp(k0.mieStrength, k1.mieStrength, t);
    state.hazeStrength = lerp(k0.hazeStrength, k1.hazeStrength, t);
    state.fogDensity = lerp(k0.fogDensity, k1.fogDensity, t);
    state.exposure = lerp(k0.exposure, k1.exposure, t);
    state.bloomStrength = lerp(k0.bloomStrength, k1.bloomStrength, t);
    state.bloomThreshold = lerp(k0.bloomThreshold, k1.bloomThreshold, t);
    state.nightAmount = lerp(k0.nightAmount, k1.nightAmount, t);
    state.envIntensity = lerp(k0.envIntensity, k1.envIntensity, t);

    computeSunDirection(h, state.sunDirection);

    // Apply lights
    sunLight.color.copy(state.sunColor);
    sunLight.intensity = state.sunIntensity;
    sunLight.target.position.copy(shadowCenter);
    sunLight.position.copy(shadowCenter).addScaledVector(state.sunDirection, 650);
    sunLight.target.updateMatrixWorld();

    lerpColor(k0.hemiSky, k1.hemiSky, t, hemiLight.color);
    hemiLight.groundColor.copy(state.groundBounce);
    hemiLight.intensity = lerp(k0.hemiIntensity, k1.hemiIntensity, t);

    lerpColor(k0.rimColor, k1.rimColor, t, rimLight.color);
    rimLight.intensity = lerp(k0.rimIntensity, k1.rimIntensity, t);
    rimLight.position.set(-state.sunDirection.x * 400, 220, -state.sunDirection.z * 400);

    // Atmospheric haze
    fog.color.copy(state.horizonColor);
    fog.density = state.hazeEnabled ? state.fogDensity : state.fogDensity * 0.14;

    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = state.envIntensity;
    }

    // Match closest preset label
    state.preset = null;
    for (const [name, pHour] of Object.entries(LIGHTING_PRESETS)) {
      if (Math.abs(h - pHour) < 0.08) {
        state.preset = name;
        break;
      }
    }
  }

  function notify(forceEnvBake = false) {
    listeners.forEach((cb) => cb(state, forceEnvBake));
  }

  function setHour(hour, forceEnvBake = false) {
    evaluate(hour);
    notify(forceEnvBake);
  }

  function setPreset(name) {
    if (name in LIGHTING_PRESETS) {
      setHour(LIGHTING_PRESETS[name], true);
      return true;
    }
    return false;
  }

  function setHazeEnabled(enabled) {
    state.hazeEnabled = Boolean(enabled);
    fog.density = state.hazeEnabled ? state.fogDensity : state.fogDensity * 0.14;
    notify(true);
  }

  /**
   * Smart shadow frustum tracking camera target so shadows stay razor-sharp
   * around whichever area of Sector 10 the user is inspecting.
   */
  function updateShadowTarget(targetPos) {
    if (!targetPos) return;
    // Quantize to shadow-texel grid (4096px over 960m = ~0.23m) to avoid shimmering
    const snap = 12;
    const tx = Math.round(targetPos.x / snap) * snap;
    const tz = Math.round(targetPos.z / snap) * snap;
    if (tx !== shadowCenter.x || tz !== shadowCenter.z) {
      shadowCenter.set(tx, 0, tz);
      sunLight.target.position.copy(shadowCenter);
      sunLight.position.copy(shadowCenter).addScaledVector(state.sunDirection, 650);
      sunLight.target.updateMatrixWorld();
    }
  }

  function onChange(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  evaluate(state.hour);

  return {
    state,
    sunLight,
    hemiLight,
    rimLight,
    fog,
    presets: LIGHTING_PRESETS,
    setHour,
    setPreset,
    setHazeEnabled,
    updateShadowTarget,
    onChange,
  };
}
