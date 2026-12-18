import * as THREE from 'three';

const MAX_ACTIVE_ZOMBIES = 48;
const EYE_HEIGHT = 1.7;
const DEFAULT_SPAWN = [-10, EYE_HEIGHT, 396];
const WORLD_LIMIT_X = 770;
const WORLD_LIMIT_Z = 810;
const PLAYER_RADIUS = 0.55;
const GRID_CELL_SIZE = 40;

const WEAPONS = [
  {
    id: 'm1911',
    name: 'M1911 Pistol',
    unlockPts: 0,
    auto: false,
    fireInterval: 0.185,
    damage: 38,
    headshotMult: 2.4,
    pellets: 1,
    spread: 0.006,
    magSize: 12,
    reloadTime: 1.2,
    range: 145,
    recoilZ: 0.065,
    recoilPitch: 0.1,
    flashScale: 0.24,
    muzzleOffset: new THREE.Vector3(0.0, 0.045, -0.34),
  },
  {
    id: 'mp5',
    name: 'MP5 SMG',
    unlockPts: 400,
    auto: true,
    fireInterval: 0.092,
    damage: 26,
    headshotMult: 2.2,
    pellets: 1,
    spread: 0.018,
    magSize: 32,
    reloadTime: 1.5,
    range: 135,
    recoilZ: 0.042,
    recoilPitch: 0.055,
    flashScale: 0.22,
    muzzleOffset: new THREE.Vector3(0.0, 0.038, -0.49),
  },
  {
    id: 'spas',
    name: 'SPAS Shotgun',
    unlockPts: 750,
    auto: false,
    fireInterval: 0.66,
    damage: 28,
    headshotMult: 2.0,
    pellets: 6,
    spread: 0.056,
    magSize: 8,
    reloadTime: 1.85,
    range: 78,
    recoilZ: 0.13,
    recoilPitch: 0.19,
    flashScale: 0.42,
    muzzleOffset: new THREE.Vector3(0.0, 0.042, -0.64),
  },
];

const ARCHETYPES = [
  {
    id: 'walker',
    label: 'WALKER',
    coatColor: new THREE.Color('#5a5f52'),
    skinColor: new THREE.Color('#7f8978'),
    limbColor: new THREE.Color('#474b41'),
    eyeColor: new THREE.Color(1.9, 1.35, 0.48), // glowing pale amber
    scaleX: 1.0,
    scaleY: 1.0,
    scaleZ: 1.0,
    hpMult: 1.0,
    baseSpeed: 3.4,
    speedPerRound: 0.22,
    maxSpeedBonus: 2.2,
    damage: 18,
    attackRange: 2.05,
    radius: 0.54,
    headRadius: 0.34,
    killPts: 60,
    headshotPts: 100,
    roadkillPts: 80,
  },
  {
    id: 'sprinter',
    label: 'SPRINTER',
    coatColor: new THREE.Color('#4b3a38'),
    skinColor: new THREE.Color('#7c6b66'),
    limbColor: new THREE.Color('#3b2d2c'),
    eyeColor: new THREE.Color(2.2, 0.58, 0.16), // glowing orange-red
    scaleX: 0.9,
    scaleY: 0.97,
    scaleZ: 0.9,
    hpMult: 0.78,
    baseSpeed: 6.4,
    speedPerRound: 0.24,
    maxSpeedBonus: 2.5,
    damage: 15,
    attackRange: 2.0,
    radius: 0.5,
    headRadius: 0.33,
    killPts: 60,
    headshotPts: 100,
    roadkillPts: 80,
  },
  {
    id: 'brute',
    label: 'BRUTE',
    coatColor: new THREE.Color('#3d2c31'),
    skinColor: new THREE.Color('#6f5d60'),
    limbColor: new THREE.Color('#2c2024'),
    eyeColor: new THREE.Color(2.5, 0.14, 0.28), // glowing crimson
    scaleX: 1.44,
    scaleY: 1.38,
    scaleZ: 1.44,
    hpMult: 3.0,
    baseSpeed: 2.65,
    speedPerRound: 0.14,
    maxSpeedBonus: 1.35,
    damage: 32,
    attackRange: 2.55,
    radius: 0.78,
    headRadius: 0.44,
    killPts: 180,
    headshotPts: 260,
    roadkillPts: 160,
  },
];

function toRoman(num) {
  if (num > 20 || num < 1) return String(num);
  const map = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = num;
  let out = '';
  for (let i = 0; i < map.length; i++) {
    while (n >= map[i][0]) {
      out += map[i][1];
      n -= map[i][0];
    }
  }
  return out;
}

/**
 * Spatial AABB grid for fast building collision & line-of-sight checks.
 */
function buildBuildingGrid(osmData) {
  const boxes = [];
  const grid = new Map();
  const buildings = osmData?.buildings || [];

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b || !Array.isArray(b.points) || b.points.length < 3) continue;
    if ((b.area || 0) < 15) continue;
    if (b.type === 'train_station' || b.type === 'roof') continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let j = 0; j < b.points.length; j++) {
      const pt = b.points[j];
      const x = pt[0];
      const z = pt[1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    // Slight inward shrink (0.35m) so AABB matches polygon footprint comfortably
    const pad = 0.35;
    if (maxX - minX < 2.2 || maxZ - minZ < 2.2) continue;
    const box = {
      minX: minX + pad,
      maxX: maxX - pad,
      minZ: minZ + pad,
      maxZ: maxZ - pad,
      height: b.height || 10,
    };
    const idx = boxes.length;
    boxes.push(box);

    const cx0 = Math.floor(box.minX / GRID_CELL_SIZE);
    const cx1 = Math.floor(box.maxX / GRID_CELL_SIZE);
    const cz0 = Math.floor(box.minZ / GRID_CELL_SIZE);
    const cz1 = Math.floor(box.maxZ / GRID_CELL_SIZE);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = `${cx},${cz}`;
        let arr = grid.get(key);
        if (!arr) {
          arr = [];
          grid.set(key, arr);
        }
        arr.push(idx);
      }
    }
  }

  function isInsideBuilding(x, z, pad = 0.8) {
    const cx = Math.floor(x / GRID_CELL_SIZE);
    const cz = Math.floor(z / GRID_CELL_SIZE);
    const cell = grid.get(`${cx},${cz}`);
    if (!cell) return false;
    for (let i = 0; i < cell.length; i++) {
      const b = boxes[cell[i]];
      if (x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad) {
        return true;
      }
    }
    return false;
  }

  function resolveCircleCollision(pos, radius) {
    const cx = Math.floor(pos.x / GRID_CELL_SIZE);
    const cz = Math.floor(pos.z / GRID_CELL_SIZE);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cell = grid.get(`${cx + dx},${cz + dz}`);
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const b = boxes[cell[i]];
          const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
          const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
          const vx = pos.x - closestX;
          const vz = pos.z - closestZ;
          const distSq = vx * vx + vz * vz;
          if (distSq < radius * radius) {
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              const push = radius - dist;
              pos.x += (vx / dist) * push;
              pos.z += (vz / dist) * push;
            } else {
              // Inside box: push out via nearest edge
              const dLeft = Math.abs(pos.x - b.minX);
              const dRight = Math.abs(b.maxX - pos.x);
              const dTop = Math.abs(pos.z - b.minZ);
              const dBottom = Math.abs(b.maxZ - pos.z);
              const m = Math.min(dLeft, dRight, dTop, dBottom);
              if (m === dLeft) pos.x = b.minX - radius;
              else if (m === dRight) pos.x = b.maxX + radius;
              else if (m === dTop) pos.z = b.minZ - radius;
              else pos.z = b.maxZ + radius;
            }
          }
        }
      }
    }
  }

  function rayBlockedDist(ox, oz, dx, dz, maxDist) {
    const steps = Math.ceil(maxDist / 24);
    const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;
    let bestT = maxDist;
    const checked = new Set();

    for (let s = 0; s <= steps; s++) {
      const t = (s / steps) * maxDist;
      const cx = Math.floor((ox + dx * t) / GRID_CELL_SIZE);
      const cz = Math.floor((oz + dz * t) / GRID_CELL_SIZE);
      const key = `${cx},${cz}`;
      if (checked.has(key)) continue;
      checked.add(key);
      const cell = grid.get(key);
      if (!cell) continue;
      for (let i = 0; i < cell.length; i++) {
        const b = boxes[cell[i]];
        const t1 = (b.minX - ox) * invDx;
        const t2 = (b.maxX - ox) * invDx;
        const t3 = (b.minZ - oz) * invDz;
        const t4 = (b.maxZ - oz) * invDz;
        const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4));
        const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4));
        if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < bestT) {
          bestT = tmin;
        }
      }
    }
    return bestT;
  }

  return { isInsideBuilding, resolveCircleCollision, rayBlockedDist };
}

/**
 * Extract valid road & park spawn coordinates from OSM data.
 */
function buildSpawnCandidates(osmData, buildingGrid) {
  const candidates = [];

  const roads = osmData?.roads || [];
  for (let i = 0; i < roads.length; i++) {
    const pts = roads[i]?.points;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    for (let j = 0; j < pts.length - 1; j++) {
      const [x0, z0] = pts[j];
      const [x1, z1] = pts[j + 1];
      const segLen = Math.hypot(x1 - x0, z1 - z0);
      const divs = Math.max(1, Math.floor(segLen / 26));
      for (let k = 0; k < divs; k++) {
        const t = k / divs;
        const x = x0 + (x1 - x0) * t;
        const z = z0 + (z1 - z0) * t;
        if (
          Math.abs(x) < WORLD_LIMIT_X - 20 &&
          Math.abs(z) < WORLD_LIMIT_Z - 20 &&
          !buildingGrid.isInsideBuilding(x, z, 1.8)
        ) {
          candidates.push([x, z]);
        }
      }
    }
  }

  const parks = osmData?.parks || [];
  for (let i = 0; i < parks.length; i++) {
    const p = parks[i];
    if (Array.isArray(p?.centroid)) {
      const [x, z] = p.centroid;
      if (
        Math.abs(x) < WORLD_LIMIT_X - 20 &&
        Math.abs(z) < WORLD_LIMIT_Z - 20 &&
        !buildingGrid.isInsideBuilding(x, z, 1.8)
      ) {
        candidates.push([x, z]);
      }
    }
  }

  return candidates;
}

/**
 * Procedural Web Audio API sound effects (zero external assets).
 */
function createSoundEngine() {
  let audioCtx = null;
  let noiseBuffer = null;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
      const sampleRate = audioCtx.sampleRate;
      const length = Math.floor(sampleRate * 0.55);
      noiseBuffer = audioCtx.createBuffer(1, length, sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playNoise(duration, filterType, freqStart, freqEnd, gainPeak, delay = 0) {
    const ctx = ensureContext();
    if (!ctx || !noiseBuffer) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  function playTone(type, freqStart, freqEnd, duration, gainPeak, delay = 0) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    unlock() {
      ensureContext();
    },
    playGunshot(weaponId) {
      if (weaponId === 'spas') {
        playNoise(0.28, 'lowpass', 2400, 220, 0.42);
        playTone('triangle', 145, 38, 0.22, 0.38);
        playTone('square', 95, 32, 0.12, 0.16);
        // Subtle pump rack after shot
        playTone('triangle', 480, 320, 0.055, 0.07, 0.22);
        playTone('triangle', 360, 620, 0.055, 0.07, 0.31);
      } else if (weaponId === 'mp5') {
        playNoise(0.095, 'bandpass', 1800, 520, 0.26);
        playTone('sawtooth', 190, 68, 0.07, 0.18);
      } else {
        // M1911 punchy crack
        playNoise(0.14, 'bandpass', 2100, 420, 0.3);
        playTone('triangle', 220, 58, 0.1, 0.24);
      }
    },
    playReload() {
      playTone('triangle', 620, 340, 0.06, 0.12, 0.0);
      playTone('square', 420, 760, 0.055, 0.09, 0.24);
      playNoise(0.045, 'highpass', 1800, 1800, 0.08, 0.24);
    },
    playEmpty() {
      playTone('square', 920, 540, 0.03, 0.07);
    },
    playHit() {
      playTone('sine', 195, 68, 0.075, 0.2);
      playNoise(0.045, 'lowpass', 900, 260, 0.1);
    },
    playHeadshot() {
      playTone('sine', 1520, 1480, 0.14, 0.2);
      playTone('triangle', 2280, 2190, 0.11, 0.13);
      playTone('sine', 175, 72, 0.07, 0.14);
    },
    playHurt() {
      playTone('sine', 112, 36, 0.24, 0.34);
      playNoise(0.16, 'lowpass', 420, 110, 0.18);
    },
    playRoadkill() {
      playTone('sawtooth', 135, 42, 0.22, 0.28);
      playNoise(0.18, 'bandpass', 1100, 220, 0.24);
      playTone('sine', 880, 1180, 0.11, 0.11, 0.04);
    },
    playRoundStart() {
      // Eerie Black Ops-style bell toll + dark detuned synth swell
      playTone('sine', 196, 194, 1.45, 0.22, 0.0);
      playTone('triangle', 392, 388, 1.15, 0.12, 0.0);
      playTone('sine', 587, 581, 0.85, 0.07, 0.02);
      playTone('sawtooth', 98, 92, 1.6, 0.09, 0.12);
      playTone('sawtooth', 99.4, 93.2, 1.6, 0.08, 0.12);
    },
    playUnlock() {
      playTone('triangle', 523.25, 523.25, 0.12, 0.14, 0.0);
      playTone('triangle', 659.25, 659.25, 0.14, 0.14, 0.09);
      playTone('triangle', 783.99, 783.99, 0.22, 0.16, 0.18);
    },
  };
}

/**
 * Create combined dual-eye BufferGeometry so both glowing zombie eyes use 1 InstancedMesh.
 */
function createDualEyeGeometry() {
  const left = new THREE.BoxGeometry(0.068, 0.036, 0.025);
  left.translate(-0.072, 0.02, 0.152);
  const right = new THREE.BoxGeometry(0.068, 0.036, 0.025);
  right.translate(0.072, 0.02, 0.152);

  const posA = left.attributes.position.array;
  const posB = right.attributes.position.array;
  const pos = new Float32Array(posA.length + posB.length);
  pos.set(posA, 0);
  pos.set(posB, posA.length);

  const normA = left.attributes.normal.array;
  const normB = right.attributes.normal.array;
  const norm = new Float32Array(normA.length + normB.length);
  norm.set(normA, 0);
  norm.set(normB, normA.length);

  const idxA = left.index.array;
  const idxB = right.index.array;
  const vertOffset = posA.length / 3;
  const idx = new Uint16Array(idxA.length + idxB.length);
  idx.set(idxA, 0);
  for (let i = 0; i < idxB.length; i++) {
    idx[idxA.length + i] = idxB[i] + vertOffset;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  left.dispose();
  right.dispose();
  return geo;
}

/**
 * Create a crisp additive radial muzzle flash CanvasTexture.
 */
function createMuzzleFlashTexture() {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, cx);
  grad.addColorStop(0.0, 'rgba(255, 255, 235, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 210, 110, 0.92)');
  grad.addColorStop(0.55, 'rgba(255, 118, 28, 0.42)');
  grad.addColorStop(1.0, 'rgba(255, 80, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Sharp star spikes
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(255, 240, 185, 0.85)';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(56, 0);
    ctx.lineTo(0, 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Minimal, sleek first-person tactical weapon viewmodel for all 3 weapons.
 */
function createWeaponViewmodel(scene) {
  const root = new THREE.Group();
  root.name = 'ZombieWeaponRoot';
  root.visible = false;
  scene.add(root);

  const pivot = new THREE.Group();
  pivot.position.set(0.26, -0.24, -0.58);
  root.add(pivot);

  const gunmetal = new THREE.MeshStandardMaterial({
    color: '#252a33',
    roughness: 0.42,
    metalness: 0.72,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: '#16181d',
    roughness: 0.82,
    metalness: 0.15,
  });
  const brushed = new THREE.MeshStandardMaterial({
    color: '#5a6370',
    roughness: 0.34,
    metalness: 0.82,
  });
  const tritium = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.35, 2.2, 0.95),
    toneMapped: false,
  });

  function addPart(parent, geo, mat, x, y, z, rx = 0) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    parent.add(m);
    return m;
  }

  // 0: M1911 Pistol
  const m1911 = new THREE.Group();
  addPart(m1911, new THREE.BoxGeometry(0.056, 0.068, 0.3), gunmetal, 0, 0.04, -0.14); // slide
  addPart(m1911, new THREE.BoxGeometry(0.048, 0.036, 0.25), brushed, 0, 0.002, -0.12); // frame
  addPart(m1911, new THREE.BoxGeometry(0.046, 0.145, 0.072), polymer, 0, -0.065, -0.02, 0.22); // grip
  addPart(m1911, new THREE.CylinderGeometry(0.013, 0.013, 0.08, 8).rotateX(Math.PI / 2), brushed, 0, 0.045, -0.31); // barrel
  addPart(m1911, new THREE.BoxGeometry(0.009, 0.009, 0.009), tritium, -0.016, 0.078, -0.01); // rear sight L
  addPart(m1911, new THREE.BoxGeometry(0.009, 0.009, 0.009), tritium, 0.016, 0.078, -0.01); // rear sight R
  addPart(m1911, new THREE.BoxGeometry(0.009, 0.011, 0.011), tritium, 0, 0.08, -0.27); // front sight
  pivot.add(m1911);

  // 1: MP5 SMG
  const mp5 = new THREE.Group();
  mp5.visible = false;
  addPart(mp5, new THREE.BoxGeometry(0.066, 0.082, 0.42), gunmetal, 0, 0.035, -0.16); // upper receiver
  addPart(mp5, new THREE.BoxGeometry(0.056, 0.054, 0.22), polymer, 0, 0.018, -0.34); // handguard
  addPart(mp5, new THREE.CylinderGeometry(0.016, 0.016, 0.16, 10).rotateX(Math.PI / 2), brushed, 0, 0.038, -0.44); // barrel
  addPart(mp5, new THREE.BoxGeometry(0.036, 0.17, 0.048), gunmetal, 0, -0.085, -0.23, -0.18); // curved mag
  addPart(mp5, new THREE.BoxGeometry(0.048, 0.135, 0.066), polymer, 0, -0.068, -0.03, 0.24); // grip
  addPart(mp5, new THREE.BoxGeometry(0.012, 0.022, 0.012), tritium, 0, 0.088, -0.38); // front sight
  addPart(mp5, new THREE.BoxGeometry(0.01, 0.012, 0.01), tritium, -0.018, 0.084, -0.02);
  addPart(mp5, new THREE.BoxGeometry(0.01, 0.012, 0.01), tritium, 0.018, 0.084, -0.02);
  pivot.add(mp5);

  // 2: SPAS-12 Shotgun
  const spas = new THREE.Group();
  spas.visible = false;
  addPart(spas, new THREE.BoxGeometry(0.076, 0.095, 0.34), gunmetal, 0, 0.035, -0.12); // receiver
  addPart(spas, new THREE.BoxGeometry(0.062, 0.046, 0.38), brushed, 0, 0.058, -0.4); // heatshield
  addPart(spas, new THREE.CylinderGeometry(0.02, 0.02, 0.44, 10).rotateX(Math.PI / 2), gunmetal, 0, 0.048, -0.44); // barrel
  addPart(spas, new THREE.CylinderGeometry(0.017, 0.017, 0.38, 10).rotateX(Math.PI / 2), polymer, 0, 0.008, -0.41); // under-tube
  addPart(spas, new THREE.BoxGeometry(0.07, 0.058, 0.19), polymer, 0, 0.002, -0.35); // pump forend
  addPart(spas, new THREE.BoxGeometry(0.05, 0.14, 0.072), polymer, 0, -0.07, -0.01, 0.28); // grip
  addPart(spas, new THREE.BoxGeometry(0.014, 0.016, 0.014), tritium, 0, 0.092, -0.58); // bead sight
  pivot.add(spas);

  const models = [m1911, mp5, spas];

  // Muzzle flash sprite + warm point light
  const flashTex = createMuzzleFlashTexture();
  const flashMat = new THREE.SpriteMaterial({
    map: flashTex,
    color: 0xffd27a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const flashSprite = new THREE.Sprite(flashMat);
  flashSprite.scale.set(0.24, 0.24, 1);
  pivot.add(flashSprite);

  const flashLight = new THREE.PointLight(0xffb44c, 0, 11, 2);
  pivot.add(flashLight);

  let flashTimer = 0;
  let recoilZ = 0;
  let recoilPitch = 0;
  let bobPhase = 0;
  let activeIdx = 0;
  const tmpMuzzleWorld = new THREE.Vector3();

  return {
    root,
    setVisible(v) {
      root.visible = v;
      if (!v) {
        flashLight.intensity = 0;
        flashMat.opacity = 0;
      }
    },
    setWeapon(index) {
      activeIdx = index;
      for (let i = 0; i < models.length; i++) {
        models[i].visible = i === index;
      }
      const w = WEAPONS[index];
      flashSprite.position.copy(w.muzzleOffset);
      flashLight.position.copy(w.muzzleOffset);
    },
    triggerFire(weapon) {
      recoilZ = Math.min(0.18, recoilZ + weapon.recoilZ);
      recoilPitch = Math.min(0.32, recoilPitch + weapon.recoilPitch);
      flashTimer = 0.055;
      flashSprite.scale.setScalar(weapon.flashScale * (0.85 + Math.random() * 0.35));
      flashSprite.material.rotation = Math.random() * Math.PI * 2;
      flashMat.opacity = 1.0;
      flashLight.intensity = 3.8;
    },
    getMuzzleWorldPosition(out) {
      root.updateMatrixWorld(true);
      const w = WEAPONS[activeIdx];
      tmpMuzzleWorld.copy(w.muzzleOffset);
      pivot.localToWorld(tmpMuzzleWorld);
      return out.copy(tmpMuzzleWorld);
    },
    update(dt, elapsed, camera, moveSpeedRatio, reloading, reloadProgress) {
      if (!root.visible) return;
      root.position.copy(camera.position);
      root.quaternion.copy(camera.quaternion);

      recoilZ = THREE.MathUtils.lerp(recoilZ, 0, Math.min(1, dt * 16));
      recoilPitch = THREE.MathUtils.lerp(recoilPitch, 0, Math.min(1, dt * 14));

      if (flashTimer > 0) {
        flashTimer -= dt;
        const frac = Math.max(0, flashTimer / 0.055);
        flashMat.opacity = frac;
        flashLight.intensity = frac * 3.8;
      } else {
        flashMat.opacity = 0;
        flashLight.intensity = 0;
      }

      bobPhase += dt * (moveSpeedRatio > 0.1 ? 8.5 + moveSpeedRatio * 3.5 : 1.8);
      const bobAmp = moveSpeedRatio > 0.1 ? 0.015 * Math.min(1.3, moveSpeedRatio) : 0.0035;
      const bobX = Math.cos(bobPhase) * bobAmp;
      const bobY = Math.abs(Math.sin(bobPhase)) * bobAmp * 1.1;

      let reloadDipY = 0;
      let reloadRoll = 0;
      let reloadPitch = 0;
      if (reloading) {
        const s = Math.sin(reloadProgress * Math.PI);
        reloadDipY = -0.14 * s;
        reloadRoll = 0.45 * s;
        reloadPitch = -0.35 * s;
      }

      pivot.position.set(0.26 + bobX, -0.24 - bobY + reloadDipY, -0.58 + recoilZ);
      pivot.rotation.set(recoilPitch + reloadPitch, -0.025, reloadRoll);
    },
  };
}

/**
 * Pooled golden bullet tracers (fade in 90ms) + impact spark/blood-dust particles.
 */
function createCombatEffects(scene) {
  const fxGroup = new THREE.Group();
  fxGroup.name = 'ZombieCombatFX';
  fxGroup.visible = false;
  scene.add(fxGroup);

  // Bullet tracers (thin additive golden beams)
  const TRACER_COUNT = 14;
  const TRACER_LIFE = 0.09; // 90ms
  const tracerGeo = new THREE.BoxGeometry(0.018, 0.018, 1);
  const tracers = [];
  for (let i = 0; i < TRACER_COUNT; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 1.9, 0.72),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(tracerGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    fxGroup.add(mesh);
    tracers.push({ mesh, mat, life: 0 });
  }
  let tracerCursor = 0;
  const tmpMid = new THREE.Vector3();

  // Impact sparks & blood-dust particles (1 InstancedMesh)
  const PARTICLE_COUNT = 72;
  const particleGeo = new THREE.BoxGeometry(0.075, 0.075, 0.075);
  const particleMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const particleMesh = new THREE.InstancedMesh(particleGeo, particleMat, PARTICLE_COUNT);
  particleMesh.frustumCulled = false;
  fxGroup.add(particleMesh);

  const particles = [];
  const dummy = new THREE.Object3D();
  const hideMat = new THREE.Matrix4().makeScale(0, 0, 0);
  const sparkColor = new THREE.Color(2.3, 1.65, 0.45);
  const bloodColor = new THREE.Color(0.95, 0.1, 0.12);
  const headColor = new THREE.Color(2.4, 0.35, 0.18);

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 0.35,
      size: 1,
    });
    particleMesh.setMatrixAt(i, hideMat);
    particleMesh.setColorAt(i, sparkColor);
  }
  particleMesh.instanceMatrix.needsUpdate = true;
  if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
  let particleCursor = 0;

  return {
    setVisible(v) {
      fxGroup.visible = v;
      if (!v) {
        for (let i = 0; i < TRACER_COUNT; i++) {
          tracers[i].life = 0;
          tracers[i].mesh.visible = false;
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
          particles[i].active = false;
          particleMesh.setMatrixAt(i, hideMat);
        }
        particleMesh.instanceMatrix.needsUpdate = true;
      }
    },
    spawnTracer(start, end) {
      const t = tracers[tracerCursor];
      tracerCursor = (tracerCursor + 1) % TRACER_COUNT;
      const dist = start.distanceTo(end);
      if (dist < 0.2) return;
      tmpMid.addVectors(start, end).multiplyScalar(0.5);
      t.mesh.position.copy(tmpMid);
      t.mesh.lookAt(end);
      t.mesh.scale.set(1, 1, dist);
      t.mesh.visible = true;
      t.mat.opacity = 0.95;
      t.life = TRACER_LIFE;
    },
    spawnBurst(x, y, z, kind = 'blood', count = 7) {
      const col = kind === 'spark' ? sparkColor : kind === 'headshot' ? headColor : bloodColor;
      for (let n = 0; n < count; n++) {
        const p = particles[particleCursor];
        particleCursor = (particleCursor + 1) % PARTICLE_COUNT;
        const angle = Math.random() * Math.PI * 2;
        const speed = (kind === 'spark' ? 4.5 : 2.8) + Math.random() * 4.2;
        p.active = true;
        p.x = x;
        p.y = y;
        p.z = z;
        p.vx = Math.cos(angle) * speed;
        p.vy = 1.6 + Math.random() * 4.2;
        p.vz = Math.sin(angle) * speed;
        p.maxLife = 0.22 + Math.random() * 0.24;
        p.life = p.maxLife;
        p.size = kind === 'spark' ? 0.9 : 1.15;
        particleMesh.setColorAt(particleCursor === 0 ? PARTICLE_COUNT - 1 : particleCursor - 1, col);
      }
      if (particleMesh.instanceColor) particleMesh.instanceColor.needsUpdate = true;
    },
    update(dt) {
      if (!fxGroup.visible) return;
      for (let i = 0; i < TRACER_COUNT; i++) {
        const t = tracers[i];
        if (t.life > 0) {
          t.life -= dt;
          if (t.life <= 0) {
            t.mesh.visible = false;
            t.mat.opacity = 0;
          } else {
            t.mat.opacity = (t.life / TRACER_LIFE) * 0.95;
          }
        }
      }

      let anyDirty = false;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const p = particles[i];
        if (!p.active) continue;
        anyDirty = true;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          particleMesh.setMatrixAt(i, hideMat);
          continue;
        }
        p.vy -= 14.0 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.05, p.y + p.vy * dt);
        p.z += p.vz * dt;
        const s = (p.life / p.maxLife) * p.size;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.life * 8, p.life * 6, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        particleMesh.setMatrixAt(i, dummy.matrix);
      }
      if (anyDirty) {
        particleMesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

/**
 * Create the Black Ops-style Zombie Wave Survival Game for Sector 10 Dwarka.
 */
export function createZombieGame(scene, osmData, ctx = {}) {
  const buildingGrid = buildBuildingGrid(osmData);
  const spawnCandidates = buildSpawnCandidates(osmData, buildingGrid);
  const sound = createSoundEngine();
  const viewmodel = createWeaponViewmodel(scene);
  const fx = createCombatEffects(scene);

  // --- InstancedMesh Zombie Pool (8 draw calls total for up to 48 articulated zombies) ---
  const zombieGroup = new THREE.Group();
  zombieGroup.name = 'Sector10Zombies';
  zombieGroup.visible = false;
  scene.add(zombieGroup);

  const torsoGeo = new THREE.BoxGeometry(0.5, 0.72, 0.28);
  const headGeo = new THREE.BoxGeometry(0.3, 0.32, 0.3);
  const eyesGeo = createDualEyeGeometry();
  const armGeo = new THREE.BoxGeometry(0.14, 0.58, 0.14);
  armGeo.translate(0, -0.25, 0);
  const legGeo = new THREE.BoxGeometry(0.17, 0.68, 0.18);
  legGeo.translate(0, -0.34, 0);
  const shadowGeo = new THREE.CircleGeometry(0.48, 10);
  shadowGeo.rotateX(-Math.PI / 2);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.05,
  });
  const eyeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x050608,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  function makeInstanced(geo, mat, castShadow = false) {
    const im = new THREE.InstancedMesh(geo, mat, MAX_ACTIVE_ZOMBIES);
    im.frustumCulled = false;
    im.castShadow = castShadow;
    im.receiveShadow = false;
    zombieGroup.add(im);
    return im;
  }

  const torsoMesh = makeInstanced(torsoGeo, bodyMat, true);
  const headMesh = makeInstanced(headGeo, bodyMat, false);
  const eyesMesh = makeInstanced(eyesGeo, eyeMat, false);
  const leftArmMesh = makeInstanced(armGeo, bodyMat, false);
  const rightArmMesh = makeInstanced(armGeo, bodyMat, false);
  const leftLegMesh = makeInstanced(legGeo, bodyMat, false);
  const rightLegMesh = makeInstanced(legGeo, bodyMat, false);
  const shadowMesh = makeInstanced(shadowGeo, shadowMat, false);

  const hideMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const hitFlashColor = new THREE.Color('#ff8a6b');

  // Zombie slot pool
  const zombies = [];
  for (let i = 0; i < MAX_ACTIVE_ZOMBIES; i++) {
    zombies.push({
      active: false,
      state: 'dead', // 'alive' | 'dying' | 'launched' | 'dead'
      archetype: 0,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      hp: 0,
      maxHp: 65,
      speed: 3.4,
      phase: Math.random() * Math.PI * 2,
      attackCd: 0,
      hitFlash: 0,
      deathTimer: 0,
      deathSpin: 0,
      deathTiltDir: 1,
    });
    torsoMesh.setMatrixAt(i, hideMatrix);
    headMesh.setMatrixAt(i, hideMatrix);
    eyesMesh.setMatrixAt(i, hideMatrix);
    leftArmMesh.setMatrixAt(i, hideMatrix);
    rightArmMesh.setMatrixAt(i, hideMatrix);
    leftLegMesh.setMatrixAt(i, hideMatrix);
    rightLegMesh.setMatrixAt(i, hideMatrix);
    shadowMesh.setMatrixAt(i, hideMatrix);
  }

  // Reusable scratch objects for zero-GC updates
  const rootObj = new THREE.Object3D();
  const partObj = new THREE.Object3D();
  const worldMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpForward = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpMuzzle = new THREE.Vector3();
  const tmpHitPt = new THREE.Vector3();
  const tmpCarPos = new THREE.Vector3();
  const tmpPrevCarPos = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  let hasPrevCarPos = false;

  // --- Game State ---
  let active = false;
  let gameOver = false;
  let round = 1;
  let roundBanner = '';
  let roundBannerTimer = 0;
  let betweenRoundTimer = 0;
  let remainingToSpawn = 0;
  let spawnTimer = 0;

  let hp = 100;
  const maxHp = 100;
  let timeSinceDamage = 99;
  let hurtFlash = 0;

  let points = 0;
  let kills = 0;

  let weaponIndex = 0;
  const ammoByWeapon = WEAPONS.map((w) => w.magSize);
  const unlockedWeapons = [true, false, false];
  let reloading = false;
  let reloadTimer = 0;
  let fireCooldown = 0;
  let firingHeld = false;
  let semiAutoConsumed = false;

  let hitmarker = '';
  let hitmarkerTimer = 0;
  const killFeedEntries = []; // { text, expiresAt }
  let gameElapsed = 0;
  let stateEmitAccum = 0;
  let stateDirty = false;
  let inCarNow = false;

  // Player FPS state
  const playerPos = new THREE.Vector3(...DEFAULT_SPAWN);
  let playerVelY = 0;
  let isGrounded = true;
  let yaw = 0;
  let pitch = 0;
  let cameraShake = 0;
  let prevCameraNear = null;
  let lastCameraRef = ctx.camera || null;

  const keys = new Set();
  let touchForward = 0;
  let touchRight = 0;
  let dragLooking = false;
  let lastPointerX = 0;
  let lastPointerY = 0;

  const stateListeners = new Set();

  function getAliveCount() {
    let n = 0;
    for (let i = 0; i < MAX_ACTIVE_ZOMBIES; i++) {
      if (zombies[i].active && zombies[i].state === 'alive') n++;
    }
    return n;
  }

  function getStateSnapshot() {
    const w = WEAPONS[weaponIndex];
    return {
      active,
      gameOver,
      round,
      roundBanner,
      zombiesLeft: remainingToSpawn + getAliveCount(),
      hp: Math.ceil(hp),
      maxHp,
      points,
      kills,
      weapon: w.name,
      weaponIndex,
      ammo: ammoByWeapon[weaponIndex],
      maxAmmo: w.magSize,
      reloading,
      unlockedWeapons: [unlockedWeapons[0], unlockedWeapons[1], unlockedWeapons[2]],
      hitmarker,
      killFeed: killFeedEntries.map((e) => e.text),
      hurtFlash: Number(hurtFlash.toFixed(2)),
      inCar: inCarNow,
    };
  }

  function emitState() {
    stateDirty = false;
    stateEmitAccum = 0;
    const snap = getStateSnapshot();
    stateListeners.forEach((cb) => {
      try {
        cb(snap);
      } catch (err) {
        console.error('[zombies] onStateChange callback error:', err);
      }
    });
  }

  function pushKillFeed(text) {
    killFeedEntries.unshift({ text, expiresAt: gameElapsed + 3.2 });
    if (killFeedEntries.length > 3) killFeedEntries.length = 3;
    stateDirty = true;
  }

  function setHitmarker(kind) {
    hitmarker = kind;
    hitmarkerTimer = kind === 'headshot' || kind === 'roadkill' ? 0.28 : 0.18;
    stateDirty = true;
  }

  function addPoints(amount) {
    points += amount;
    // Check automatic weapon unlocks
    for (let i = 1; i < WEAPONS.length; i++) {
      if (!unlockedWeapons[i] && points >= WEAPONS[i].unlockPts) {
        unlockedWeapons[i] = true;
        sound.playUnlock();
        pushKillFeed(`UNLOCKED ${WEAPONS[i].name.toUpperCase()} [PRESS ${i + 1}]`);
      }
    }
    stateDirty = true;
  }

  function applyZombieColors(slotIdx, archIdx, flashAmount = 0) {
    const a = ARCHETYPES[archIdx];
    if (flashAmount > 0.01) {
      tmpColor.copy(a.coatColor).lerp(hitFlashColor, flashAmount);
      torsoMesh.setColorAt(slotIdx, tmpColor);
      tmpColor.copy(a.skinColor).lerp(hitFlashColor, flashAmount);
      headMesh.setColorAt(slotIdx, tmpColor);
      tmpColor.copy(a.limbColor).lerp(hitFlashColor, flashAmount);
      leftArmMesh.setColorAt(slotIdx, tmpColor);
      rightArmMesh.setColorAt(slotIdx, tmpColor);
      leftLegMesh.setColorAt(slotIdx, tmpColor);
      rightLegMesh.setColorAt(slotIdx, tmpColor);
    } else {
      torsoMesh.setColorAt(slotIdx, a.coatColor);
      headMesh.setColorAt(slotIdx, a.skinColor);
      leftArmMesh.setColorAt(slotIdx, a.limbColor);
      rightArmMesh.setColorAt(slotIdx, a.limbColor);
      leftLegMesh.setColorAt(slotIdx, a.limbColor);
      rightLegMesh.setColorAt(slotIdx, a.limbColor);
    }
    eyesMesh.setColorAt(slotIdx, a.eyeColor);
  }

  function clearAllZombies() {
    for (let i = 0; i < MAX_ACTIVE_ZOMBIES; i++) {
      zombies[i].active = false;
      zombies[i].state = 'dead';
      torsoMesh.setMatrixAt(i, hideMatrix);
      headMesh.setMatrixAt(i, hideMatrix);
      eyesMesh.setMatrixAt(i, hideMatrix);
      leftArmMesh.setMatrixAt(i, hideMatrix);
      rightArmMesh.setMatrixAt(i, hideMatrix);
      leftLegMesh.setMatrixAt(i, hideMatrix);
      rightLegMesh.setMatrixAt(i, hideMatrix);
      shadowMesh.setMatrixAt(i, hideMatrix);
    }
    markMatricesDirty();
  }

  function markMatricesDirty() {
    torsoMesh.instanceMatrix.needsUpdate = true;
    headMesh.instanceMatrix.needsUpdate = true;
    eyesMesh.instanceMatrix.needsUpdate = true;
    leftArmMesh.instanceMatrix.needsUpdate = true;
    rightArmMesh.instanceMatrix.needsUpdate = true;
    leftLegMesh.instanceMatrix.needsUpdate = true;
    rightLegMesh.instanceMatrix.needsUpdate = true;
    shadowMesh.instanceMatrix.needsUpdate = true;
  }

  function markColorsDirty() {
    if (torsoMesh.instanceColor) torsoMesh.instanceColor.needsUpdate = true;
    if (headMesh.instanceColor) headMesh.instanceColor.needsUpdate = true;
    if (eyesMesh.instanceColor) eyesMesh.instanceColor.needsUpdate = true;
    if (leftArmMesh.instanceColor) leftArmMesh.instanceColor.needsUpdate = true;
    if (rightArmMesh.instanceColor) rightArmMesh.instanceColor.needsUpdate = true;
    if (leftLegMesh.instanceColor) leftLegMesh.instanceColor.needsUpdate = true;
    if (rightLegMesh.instanceColor) rightLegMesh.instanceColor.needsUpdate = true;
  }

  function pickSpawnPoint(targetX, targetZ) {
    // Prefer real Sector 10 road/park coordinates 38-95m from player
    if (spawnCandidates.length > 0) {
      const tries = Math.min(48, spawnCandidates.length);
      for (let t = 0; t < tries; t++) {
        const pt = spawnCandidates[Math.floor(Math.random() * spawnCandidates.length)];
        const d = Math.hypot(pt[0] - targetX, pt[1] - targetZ);
        if (d >= 38 && d <= 95) {
          return pt;
        }
      }
    }
    // Fallback: radial ring 40-88m avoiding buildings
    for (let t = 0; t < 24; t++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 40 + Math.random() * 48;
      const x = THREE.MathUtils.clamp(targetX + Math.cos(angle) * dist, -WORLD_LIMIT_X + 15, WORLD_LIMIT_X - 15);
      const z = THREE.MathUtils.clamp(targetZ + Math.sin(angle) * dist, -WORLD_LIMIT_Z + 15, WORLD_LIMIT_Z - 15);
      if (!buildingGrid.isInsideBuilding(x, z, 1.5)) {
        return [x, z];
      }
    }
    return [
      THREE.MathUtils.clamp(targetX + 45, -WORLD_LIMIT_X + 15, WORLD_LIMIT_X - 15),
      THREE.MathUtils.clamp(targetZ + 45, -WORLD_LIMIT_Z + 15, WORLD_LIMIT_Z - 15),
    ];
  }

  function pickArchetypeForRound(r) {
    const roll = Math.random();
    if (r >= 3) {
      const bruteChance = Math.min(0.22, 0.1 + (r - 3) * 0.025);
      const sprinterChance = Math.min(0.42, 0.26 + (r - 2) * 0.03);
      if (roll < bruteChance) return 2;
      if (roll < bruteChance + sprinterChance) return 1;
      return 0;
    }
    if (r === 2) {
      return roll < 0.3 ? 1 : 0;
    }
    return 0;
  }

  function spawnOneZombie(targetX, targetZ) {
    let slot = -1;
    for (let i = 0; i < MAX_ACTIVE_ZOMBIES; i++) {
      if (!zombies[i].active) {
        slot = i;
        break;
      }
    }
    if (slot === -1) return false;

    const archIdx = pickArchetypeForRound(round);
    const a = ARCHETYPES[archIdx];
    const [sx, sz] = pickSpawnPoint(targetX, targetZ);
    const baseHp = 65 + (round - 1) * 18;
    const zMaxHp = Math.round(baseHp * a.hpMult);

    const z = zombies[slot];
    z.active = true;
    z.state = 'alive';
    z.archetype = archIdx;
    z.x = sx;
    z.y = 0;
    z.z = sz;
    z.vx = 0;
    z.vy = 0;
    z.vz = 0;
    z.yaw = Math.atan2(targetX - sx, targetZ - sz);
    z.hp = zMaxHp;
    z.maxHp = zMaxHp;
    z.speed = a.baseSpeed + Math.min((round - 1) * a.speedPerRound, a.maxSpeedBonus) + (Math.random() - 0.5) * 0.45;
    z.phase = Math.random() * Math.PI * 2;
    z.attackCd = 0.2;
    z.hitFlash = 0;
    z.deathTimer = 0;
    z.deathSpin = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 5);
    z.deathTiltDir = Math.random() > 0.5 ? 1 : -1;

    applyZombieColors(slot, archIdx, 0);
    markColorsDirty();
    remainingToSpawn = Math.max(0, remainingToSpawn - 1);
    return true;
  }

  function beginRound(r) {
    round = r;
    remainingToSpawn = 6 + round * 4;
    spawnTimer = 0.4;
    roundBanner = `ROUND ${toRoman(round)}`;
    roundBannerTimer = 3.2;
    sound.playRoundStart();
    emitState();
  }

  function selectWeapon(index) {
    if (!active || gameOver) return;
    const idx = Math.floor(index);
    if (idx < 0 || idx >= WEAPONS.length) return;
    if (!unlockedWeapons[idx]) {
      pushKillFeed(`${WEAPONS[idx].name.toUpperCase()} UNLOCKS AT ${WEAPONS[idx].unlockPts} PTS`);
      emitState();
      return;
    }
    if (idx === weaponIndex) return;
    weaponIndex = idx;
    reloading = false;
    reloadTimer = 0;
    fireCooldown = 0.14;
    viewmodel.setWeapon(weaponIndex);
    emitState();
  }

  function triggerReload() {
    if (!active || gameOver || inCarNow || reloading) return;
    const w = WEAPONS[weaponIndex];
    if (ammoByWeapon[weaponIndex] >= w.magSize) return;
    sound.unlock();
    sound.playReload();
    reloading = true;
    reloadTimer = w.reloadTime;
    emitState();
  }

  function killZombie(slotIdx, kind, launchVx = 0, launchVy = 0, launchVz = 0) {
    const z = zombies[slotIdx];
    const a = ARCHETYPES[z.archetype];
    kills++;

    if (kind === 'roadkill') {
      z.state = 'launched';
      z.vx = launchVx;
      z.vy = launchVy;
      z.vz = launchVz;
      z.deathTimer = 1.1;
      addPoints(a.roadkillPts);
      setHitmarker('roadkill');
      sound.playRoadkill();
      fx.spawnBurst(z.x, 1.0, z.z, 'spark', 10);
      fx.spawnBurst(z.x, 1.1, z.z, 'blood', 6);
      pushKillFeed(`+${a.roadkillPts} ROADKILL${a.id === 'brute' ? ' (BRUTE)' : ''}`);
    } else if (kind === 'headshot') {
      z.state = 'dying';
      z.deathTimer = 0.58;
      addPoints(a.headshotPts);
      setHitmarker('headshot');
      sound.playHeadshot();
      fx.spawnBurst(z.x, 1.55 * a.scaleY, z.z, 'headshot', 11);
      pushKillFeed(`+${a.headshotPts} HEADSHOT${a.id === 'brute' ? ' (BRUTE)' : ''}`);
    } else {
      z.state = 'dying';
      z.deathTimer = 0.58;
      addPoints(a.killPts);
      setHitmarker('kill');
      sound.playHit();
      fx.spawnBurst(z.x, 1.05 * a.scaleY, z.z, 'blood', 8);
      pushKillFeed(`+${a.killPts} ${a.label} KILL`);
    }
    emitState();
  }

  function fireSingleShot(camera) {
    const w = WEAPONS[weaponIndex];
    if (ammoByWeapon[weaponIndex] <= 0) {
      sound.playEmpty();
      triggerReload();
      return;
    }

    ammoByWeapon[weaponIndex]--;
    fireCooldown = w.fireInterval;
    viewmodel.triggerFire(w);
    sound.playGunshot(w.id);

    // Subtle upward recoil kick on pitch
    pitch = THREE.MathUtils.clamp(pitch + w.recoilPitch * 0.16, -1.25, 1.25);

    const origin = camera.position;
    camera.getWorldDirection(tmpForward);
    tmpRight.crossVectors(tmpForward, THREE.Object3D.DEFAULT_UP).normalize();
    tmpUp.crossVectors(tmpRight, tmpForward).normalize();

    viewmodel.getMuzzleWorldPosition(tmpMuzzle);

    let anyHeadshot = false;
    let anyHit = false;
    let anyKill = false;

    for (let p = 0; p < w.pellets; p++) {
      const sx = (Math.random() - 0.5) * 2 * w.spread;
      const sy = (Math.random() - 0.5) * 2 * w.spread;
      tmpDir
        .copy(tmpForward)
        .addScaledVector(tmpRight, sx)
        .addScaledVector(tmpUp, sy)
        .normalize();

      const maxRange = buildingGrid.rayBlockedDist(origin.x, origin.z, tmpDir.x, tmpDir.z, w.range);

      let bestIdx = -1;
      let bestT = maxRange;
      let bestIsHead = false;

      for (let i = 0; i < MAX_ACTIVE_ZOMBIES; i++) {
        const z = zombies[i];
        if (!z.active || z.state !== 'alive') continue;
        const a = ARCHETYPES[z.archetype];

        // 1) Headshot sphere check (upper y)
        const headY = 1.56 * a.scaleY;
        const hdx = z.x - origin.x;
        const hdy = headY - origin.y;
        const hdz = z.z - origin.z;
        const hProj = hdx * tmpDir.x + hdy * tmpDir.y + hdz * tmpDir.z;
        if (hProj > 0.3 && hProj < bestT) {
          const distSq = hdx * hdx + hdy * hdy + hdz * hdz - hProj * hProj;
          if (distSq <= a.headRadius * a.headRadius) {
            bestIdx = i;
            bestT = hProj;
            bestIsHead = true;
            continue;
          }
        }

        // 2) Generous body capsule/sphere-stack check
        const bodyMidY = 0.96 * a.scaleY;
        const bdx = z.x - origin.x;
        const bdy = bodyMidY - origin.y;
        const bdz = z.z - origin.z;
        const bProj = bdx * tmpDir.x + bdy * tmpDir.y + bdz * tmpDir.z;
        if (bProj > 0.3 && bProj < bestT) {
          const px = origin.x + tmpDir.x * bProj;
          const py = origin.y + tmpDir.y * bProj;
          const pz = origin.z + tmpDir.z * bProj;
          const horizSq = (px - z.x) * (px - z.x) + (pz - z.z) * (pz - z.z);
          const minY = 0.08;
          const maxY = 1.48 * a.scaleY;
          if (horizSq <= a.radius * a.radius && py >= minY && py <= maxY) {
            bestIdx = i;
            bestT = bProj;
            bestIsHead = false;
          }
        }
      }

      tmpHitPt.copy(origin).addScaledVector(tmpDir, bestT);
      fx.spawnTracer(tmpMuzzle, tmpHitPt);

      if (bestIdx !== -1) {
        const z = zombies[bestIdx];
        anyHit = true;
        if (bestIsHead) anyHeadshot = true;
        const dmg = bestIsHead ? w.damage * w.headshotMult : w.damage;
        z.hp -= dmg;
        z.hitFlash = 1.0;

        if (z.hp <= 0) {
          anyKill = true;
          killZombie(bestIdx, bestIsHead ? 'headshot' : 'kill');
        } else {
          // Non-lethal hit: +10 PTS (award once per shot for shotgun)
          if (p === 0) addPoints(10);
          fx.spawnBurst(tmpHitPt.x, tmpHitPt.y, tmpHitPt.z, bestIsHead ? 'headshot' : 'blood', 4);
        }
      } else if (maxRange < w.range) {
        // Bullet hit a building wall
        fx.spawnBurst(tmpHitPt.x, tmpHitPt.y, tmpHitPt.z, 'spark', 3);
      }
    }

    if (anyHit && !anyKill) {
      if (anyHeadshot) sound.playHeadshot();
      else sound.playHit();
      setHitmarker(anyHeadshot ? 'headshot' : 'hit');
    }

    if (ammoByWeapon[weaponIndex] === 0) {
      triggerReload();
    } else {
      emitState();
    }
  }

  function triggerFire(down) {
    sound.unlock();
    firingHeld = Boolean(down);
    if (!firingHeld) {
      semiAutoConsumed = false;
    }
  }

  function setTouchMove(fwd, right) {
    touchForward = THREE.MathUtils.clamp(Number(fwd) || 0, -1, 1);
    touchRight = THREE.MathUtils.clamp(Number(right) || 0, -1, 1);
  }

  function addLookDelta(dx, dy) {
    if (!active || gameOver || inCarNow) return;
    const sens = 0.0026;
    yaw -= dx * sens;
    pitch = THREE.MathUtils.clamp(pitch - dy * sens, -1.25, 1.25);
  }

  function applyDamage(amount) {
    if (gameOver || !active) return;
    hp = Math.max(0, hp - amount);
    timeSinceDamage = 0;
    hurtFlash = Math.min(1, hurtFlash + 0.72);
    cameraShake = Math.min(0.28, cameraShake + 0.16);
    sound.playHurt();

    if (hp <= 0) {
      gameOver = true;
      firingHeld = false;
      reloading = false;
      viewmodel.setVisible(false);
      if (typeof document !== 'undefined' && document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      pushKillFeed(`DOWNED ON ROUND ${round}`);
    }
    emitState();
  }

  // --- Input Event Listeners (active only while zombie mode is running on foot) ---
  function getCanvasEl() {
    return ctx?.renderer?.domElement || null;
  }

  function onKeyDown(e) {
    if (!active) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    sound.unlock();
    keys.add(e.code);

    if (gameOver || inCarNow) return;
    if (e.code === 'KeyR') {
      triggerReload();
    } else if (e.code === 'Digit1') {
      selectWeapon(0);
    } else if (e.code === 'Digit2') {
      selectWeapon(1);
    } else if (e.code === 'Digit3') {
      selectWeapon(2);
    } else if (e.code === 'Space' && isGrounded) {
      playerVelY = 6.2;
      isGrounded = false;
    }
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function onMouseDown(e) {
    if (!active || gameOver || inCarNow) return;
    const canvas = getCanvasEl();
    if (canvas && e.target !== canvas) return;
    if (e.button !== 0) return;

    sound.unlock();

    if (canvas && document.pointerLockElement !== canvas) {
      try {
        canvas.requestPointerLock?.();
      } catch (_) {
        // Fallback drag look if pointer lock blocked
      }
      dragLooking = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    }
    triggerFire(true);
  }

  function onMouseUp(e) {
    if (e.button === 0) {
      dragLooking = false;
      triggerFire(false);
    }
  }

  function onMouseMove(e) {
    if (!active || gameOver || inCarNow) return;
    const canvas = getCanvasEl();
    if (canvas && document.pointerLockElement === canvas) {
      addLookDelta(e.movementX || 0, e.movementY || 0);
    } else if (dragLooking) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      addLookDelta(dx * 1.4, dy * 1.4);
    }
  }

  function onBlur() {
    keys.clear();
    firingHeld = false;
    dragLooking = false;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('blur', onBlur);
  }

  // --- Public Lifecycle ---
  function start(spawnPos) {
    sound.unlock();
    active = true;
    gameOver = false;
    inCarNow = false;
    hp = maxHp;
    timeSinceDamage = 99;
    hurtFlash = 0;
    points = 0;
    kills = 0;
    weaponIndex = 0;
    for (let i = 0; i < WEAPONS.length; i++) {
      ammoByWeapon[i] = WEAPONS[i].magSize;
      unlockedWeapons[i] = i === 0;
    }
    reloading = false;
    reloadTimer = 0;
    fireCooldown = 0;
    firingHeld = false;
    semiAutoConsumed = false;
    hitmarker = '';
    hitmarkerTimer = 0;
    killFeedEntries.length = 0;
    betweenRoundTimer = 0;
    hasPrevCarPos = false;
    keys.clear();
    touchForward = 0;
    touchRight = 0;

    if (Array.isArray(spawnPos) && spawnPos.length >= 3) {
      playerPos.set(spawnPos[0], Math.max(EYE_HEIGHT, spawnPos[1]), spawnPos[2]);
    } else if (spawnPos && typeof spawnPos.x === 'number') {
      playerPos.set(spawnPos.x, Math.max(EYE_HEIGHT, spawnPos.y || EYE_HEIGHT), spawnPos.z);
    } else {
      playerPos.set(DEFAULT_SPAWN[0], DEFAULT_SPAWN[1], DEFAULT_SPAWN[2]);
    }
    playerVelY = 0;
    isGrounded = true;
    yaw = 0;
    pitch = 0.02;
    cameraShake = 0;

    if (lastCameraRef) {
      if (prevCameraNear === null) prevCameraNear = lastCameraRef.near;
      if (lastCameraRef.near > 0.15) {
        lastCameraRef.near = 0.15;
        lastCameraRef.updateProjectionMatrix();
      }
    }

    clearAllZombies();
    zombieGroup.visible = true;
    viewmodel.setWeapon(0);
    viewmodel.setVisible(true);
    fx.setVisible(true);

    beginRound(1);
  }

  function stop() {
    active = false;
    gameOver = false;
    firingHeld = false;
    dragLooking = false;
    reloading = false;
    keys.clear();
    touchForward = 0;
    touchRight = 0;

    clearAllZombies();
    zombieGroup.visible = false;
    viewmodel.setVisible(false);
    fx.setVisible(false);

    if (lastCameraRef && prevCameraNear !== null) {
      lastCameraRef.near = prevCameraNear;
      lastCameraRef.updateProjectionMatrix();
      prevCameraNear = null;
    }

    if (typeof document !== 'undefined' && document.pointerLockElement) {
      document.exitPointerLock?.();
    }

    emitState();
  }

  function updateZombieMatrices(elapsed, dt) {
    let colorDirty = false;
    for (let i = 0; i < MAX_ACTIVE_ZOMBIES; i++) {
      const z = zombies[i];
      if (!z.active) {
        torsoMesh.setMatrixAt(i, hideMatrix);
        headMesh.setMatrixAt(i, hideMatrix);
        eyesMesh.setMatrixAt(i, hideMatrix);
        leftArmMesh.setMatrixAt(i, hideMatrix);
        rightArmMesh.setMatrixAt(i, hideMatrix);
        leftLegMesh.setMatrixAt(i, hideMatrix);
        rightLegMesh.setMatrixAt(i, hideMatrix);
        shadowMesh.setMatrixAt(i, hideMatrix);
        continue;
      }

      const a = ARCHETYPES[z.archetype];

      if (z.hitFlash > 0) {
        z.hitFlash = Math.max(0, z.hitFlash - dt * 7.5);
        applyZombieColors(i, z.archetype, z.hitFlash);
        colorDirty = true;
      }

      const strideFreq = z.archetype === 1 ? 10.5 : z.archetype === 2 ? 5.2 : 6.4;
      const walkCycle = elapsed * strideFreq + z.phase;
      const legSwing = z.state === 'alive' ? Math.sin(walkCycle) * (z.archetype === 1 ? 0.68 : 0.45) : 0.2;
      const swayZ = z.state === 'alive' ? Math.sin(walkCycle * 0.5) * (z.archetype === 0 ? 0.11 : 0.05) : 0;
      const hunchX = z.archetype === 1 ? 0.24 : z.archetype === 2 ? 0.1 : 0.08;

      let rootPitch = hunchX;
      let rootRoll = swayZ;
      let rootY = z.y;

      if (z.state === 'dying') {
        const prog = 1 - Math.max(0, z.deathTimer / 0.58);
        rootPitch = -prog * 1.48;
        rootRoll = z.deathTiltDir * prog * 0.35;
        rootY = -prog * 0.25;
      } else if (z.state === 'launched') {
        const prog = 1 - Math.max(0, z.deathTimer / 1.1);
        rootPitch = prog * z.deathSpin;
        rootRoll = prog * z.deathSpin * 0.7;
      }

      rootObj.position.set(z.x, rootY, z.z);
      rootObj.rotation.set(rootPitch, z.yaw, rootRoll, 'YXZ');
      rootObj.scale.set(a.scaleX, a.scaleY, a.scaleZ);
      rootObj.updateMatrix();

      // Torso
      partObj.position.set(0, 1.02, 0);
      partObj.rotation.set(0, 0, 0);
      partObj.scale.set(1, 1, 1);
      partObj.updateMatrix();
      worldMat.multiplyMatrices(rootObj.matrix, partObj.matrix);
      torsoMesh.setMatrixAt(i, worldMat);

      // Head + Glowing Eyes
      partObj.position.set(0, 1.56, 0.03);
      partObj.rotation.set(Math.sin(walkCycle * 0.5) * 0.06, 0, swayZ * 0.5);
      partObj.scale.set(1, 1, 1);
      partObj.updateMatrix();
      worldMat.multiplyMatrices(rootObj.matrix, partObj.matrix);
      headMesh.setMatrixAt(i, worldMat);
      eyesMesh.setMatrixAt(i, z.state === 'alive' ? worldMat : hideMatrix);

      // Left & Right Arms (reaching forward menacingly)
      const armReach = z.archetype === 1 ? -1.15 : -1.32;
      const armBob = Math.sin(walkCycle) * 0.16;
      partObj.position.set(-0.33, 1.31, 0.04);
      partObj.rotation.set(armReach + armBob, 0, 0.08);
      partObj.scale.set(1, 1, 1);
      partObj.updateMatrix();
      worldMat.multiplyMatrices(rootObj.matrix, partObj.matrix);
      leftArmMesh.setMatrixAt(i, worldMat);

      partObj.position.set(0.33, 1.31, 0.04);
      partObj.rotation.set(armReach - armBob, 0, -0.08);
      partObj.scale.set(1, 1, 1);
      partObj.updateMatrix();
      worldMat.multiplyMatrices(rootObj.matrix, partObj.matrix);
      rightArmMesh.setMatrixAt(i, worldMat);

      // Left & Right Legs
      partObj.position.set(-0.14, 0.68, 0);
      partObj.rotation.set(legSwing, 0, 0);
      partObj.scale.set(1, 1, 1);
      partObj.updateMatrix();
      worldMat.multiplyMatrices(rootObj.matrix, partObj.matrix);
      leftLegMesh.setMatrixAt(i, worldMat);

      partObj.position.set(0.14, 0.68, 0);
      partObj.rotation.set(-legSwing, 0, 0);
      partObj.scale.set(1, 1, 1);
      partObj.updateMatrix();
      worldMat.multiplyMatrices(rootObj.matrix, partObj.matrix);
      rightLegMesh.setMatrixAt(i, worldMat);

      // Contact shadow disc
      if (z.state === 'alive') {
        partObj.position.set(z.x, 0.04, z.z);
        partObj.rotation.set(0, 0, 0);
        partObj.scale.set(a.scaleX, 1, a.scaleZ);
        partObj.updateMatrix();
        shadowMesh.setMatrixAt(i, partObj.matrix);
      } else {
        shadowMesh.setMatrixAt(i, hideMatrix);
      }
    }

    markMatricesDirty();
    if (colorDirty) markColorsDirty();
  }

  function update(dt, elapsed, lightingState, camera, vehicle) {
    if (!active) return;
    const clampedDt = Math.min(dt, 0.05);
    gameElapsed += clampedDt;

    if (camera) {
      lastCameraRef = camera;
      if (prevCameraNear === null) prevCameraNear = camera.near;
      if (camera.near > 0.15) {
        camera.near = 0.15;
        camera.updateProjectionMatrix();
      }
    }

    // Check car driving state
    const driving = Boolean(vehicle && typeof vehicle.isDriving === 'function' && vehicle.isDriving());
    if (driving !== inCarNow) {
      if (inCarNow && !driving && camera) {
        camera.getWorldDirection(tmpForward);
        yaw = Math.atan2(-tmpForward.x, -tmpForward.z);
        pitch = THREE.MathUtils.clamp(
          Math.asin(THREE.MathUtils.clamp(tmpForward.y, -0.9, 0.9)),
          -1.2,
          1.2
        );
      }
      inCarNow = driving;
      viewmodel.setVisible(!inCarNow && !gameOver);
      if (inCarNow && typeof document !== 'undefined' && document.pointerLockElement) {
        document.exitPointerLock?.();
      }
      stateDirty = true;
    }

    // Timers: round banner, hitmarker, hurt flash, kill feed expiry
    if (roundBannerTimer > 0) {
      roundBannerTimer -= clampedDt;
      if (roundBannerTimer <= 0 && roundBanner !== '') {
        roundBanner = '';
        stateDirty = true;
      }
    }
    if (hitmarkerTimer > 0) {
      hitmarkerTimer -= clampedDt;
      if (hitmarkerTimer <= 0 && hitmarker !== '') {
        hitmarker = '';
        stateDirty = true;
      }
    }
    if (hurtFlash > 0) {
      hurtFlash = Math.max(0, hurtFlash - clampedDt * 1.9);
      stateDirty = true;
    }
    for (let i = killFeedEntries.length - 1; i >= 0; i--) {
      if (gameElapsed >= killFeedEntries[i].expiresAt) {
        killFeedEntries.splice(i, 1);
        stateDirty = true;
      }
    }

    // Black Ops Health Regeneration (after 4.5s without taking damage)
    if (!gameOver) {
      timeSinceDamage += clampedDt;
      if (timeSinceDamage >= 4.5 && hp < maxHp) {
        hp = Math.min(maxHp, hp + 28 * clampedDt);
        stateDirty = true;
      }
    }

    // Target position & car velocity
    let targetX = playerPos.x;
    let targetZ = playerPos.z;
    let carSpeed = 0;
    let carVx = 0;
    let carVz = 0;
    let moveSpeedRatio = 0;

    if (inCarNow && vehicle) {
      const cp = vehicle.getPosition?.();
      if (cp) {
        tmpCarPos.copy(cp);
        targetX = cp.x;
        targetZ = cp.z;
        // Keep player synced to car so exiting car puts them right beside it
        playerPos.set(cp.x, EYE_HEIGHT, cp.z);

        const cv = vehicle.getVelocity?.();
        if (cv && typeof cv.x === 'number') {
          carVx = cv.x;
          carVz = cv.z;
          carSpeed = Math.hypot(carVx, carVz);
        } else if (hasPrevCarPos && clampedDt > 1e-4) {
          carVx = (cp.x - tmpPrevCarPos.x) / clampedDt;
          carVz = (cp.z - tmpPrevCarPos.z) / clampedDt;
          carSpeed = Math.hypot(carVx, carVz);
        } else if (typeof vehicle.getSpeedKmh === 'function') {
          carSpeed = Math.abs(vehicle.getSpeedKmh()) / 3.6;
        }
        tmpPrevCarPos.copy(cp);
        hasPrevCarPos = true;
      }
    } else {
      hasPrevCarPos = false;
      // On-foot FPS movement & camera orientation
      if (!gameOver && camera) {
        let moveFwd = touchForward;
        let moveRight = touchRight;
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveFwd += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveFwd -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) moveRight += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) moveRight -= 1;

        const len = Math.hypot(moveFwd, moveRight);
        if (len > 1) {
          moveFwd /= len;
          moveRight /= len;
        }

        const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const speed = (sprinting ? 10.6 : 6.9) * (reloading ? 0.85 : 1.0);
        moveSpeedRatio = len > 0.05 ? (sprinting ? 1.35 : 0.9) : 0;

        // Forward in XZ from yaw
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        const fx = -sinY;
        const fz = -cosY;
        const rx = cosY;
        const rz = -sinY;

        playerPos.x += (fx * moveFwd + rx * moveRight) * speed * clampedDt;
        playerPos.z += (fz * moveFwd + rz * moveRight) * speed * clampedDt;

        // Vertical jump-hop physics
        if (!isGrounded || playerVelY !== 0) {
          playerVelY -= 18.0 * clampedDt;
          playerPos.y += playerVelY * clampedDt;
          if (playerPos.y <= EYE_HEIGHT) {
            playerPos.y = EYE_HEIGHT;
            playerVelY = 0;
            isGrounded = true;
          }
        } else {
          playerPos.y = EYE_HEIGHT;
        }

        buildingGrid.resolveCircleCollision(playerPos, PLAYER_RADIUS);
        playerPos.x = THREE.MathUtils.clamp(playerPos.x, -WORLD_LIMIT_X, WORLD_LIMIT_X);
        playerPos.z = THREE.MathUtils.clamp(playerPos.z, -WORLD_LIMIT_Z, WORLD_LIMIT_Z);

        targetX = playerPos.x;
        targetZ = playerPos.z;

        // Camera transform with subtle hurt shake
        cameraShake = Math.max(0, cameraShake - clampedDt * 1.4);
        const shakeX = cameraShake > 0 ? (Math.random() - 0.5) * cameraShake * 0.25 : 0;
        const shakeY = cameraShake > 0 ? (Math.random() - 0.5) * cameraShake * 0.25 : 0;

        camera.position.set(playerPos.x + shakeX, playerPos.y + shakeY, playerPos.z);
        camera.rotation.order = 'YXZ';
        camera.rotation.set(pitch, yaw, 0);

        // Reloading & Firing
        if (reloading) {
          reloadTimer -= clampedDt;
          if (reloadTimer <= 0) {
            reloading = false;
            ammoByWeapon[weaponIndex] = WEAPONS[weaponIndex].magSize;
            emitState();
          }
        }

        if (fireCooldown > 0) fireCooldown -= clampedDt;

        if (firingHeld && !reloading && fireCooldown <= 0) {
          const w = WEAPONS[weaponIndex];
          if (w.auto || !semiAutoConsumed) {
            semiAutoConsumed = true;
            fireSingleShot(camera);
          }
        }
      }
    }

    // --- Wave Spawner & Round Progression ---
    if (!gameOver) {
      const aliveCount = getAliveCount();
      if (remainingToSpawn > 0) {
        spawnTimer -= clampedDt;
        if (spawnTimer <= 0 && aliveCount < MAX_ACTIVE_ZOMBIES) {
          spawnOneZombie(targetX, targetZ);
          spawnTimer = Math.max(0.28, 0.78 - round * 0.045);
          stateDirty = true;
        }
      } else if (aliveCount === 0) {
        if (betweenRoundTimer <= 0) {
          betweenRoundTimer = 2.6;
        } else {
          betweenRoundTimer -= clampedDt;
          if (betweenRoundTimer <= 0) {
            beginRound(round + 1);
          }
        }
      }
    }

    // --- Update Zombies (AI, Separation, Car Roadkill, Melee) ---
    for (let i = 0; i < MAX_ACTIVE_ZOMBIES; i++) {
      const z = zombies[i];
      if (!z.active) continue;

      if (z.state === 'dying') {
        z.deathTimer -= clampedDt;
        if (z.deathTimer <= 0) {
          z.active = false;
          z.state = 'dead';
        }
        continue;
      }

      if (z.state === 'launched') {
        z.deathTimer -= clampedDt;
        z.vy -= 19.5 * clampedDt;
        z.x += z.vx * clampedDt;
        z.y = Math.max(0, z.y + z.vy * clampedDt);
        z.z += z.vz * clampedDt;
        if (z.deathTimer <= 0) {
          z.active = false;
          z.state = 'dead';
        }
        continue;
      }

      // Alive zombie chasing player / car
      const a = ARCHETYPES[z.archetype];
      const dx = targetX - z.x;
      const dz = targetZ - z.z;
      const dist = Math.hypot(dx, dz) || 0.001;

      // Relocate stragglers if player drove far away (> 145m)
      if (dist > 145) {
        const [nx, nz] = pickSpawnPoint(targetX, targetZ);
        z.x = nx;
        z.z = nz;
        continue;
      }

      const nx = dx / dist;
      const nz = dz / dist;
      z.yaw = Math.atan2(nx, nz);

      // Soft separation from nearby zombies
      let sepX = 0;
      let sepZ = 0;
      for (let j = i + 1; j < MAX_ACTIVE_ZOMBIES; j++) {
        const o = zombies[j];
        if (!o.active || o.state !== 'alive') continue;
        const sdx = z.x - o.x;
        const sdz = z.z - o.z;
        const sSq = sdx * sdx + sdz * sdz;
        if (sSq > 0.0001 && sSq < 1.25) {
          const sDist = Math.sqrt(sSq);
          const push = (1.12 - sDist) * 2.2;
          const px = (sdx / sDist) * push;
          const pz = (sdz / sDist) * push;
          sepX += px;
          sepZ += pz;
          o.x -= px * clampedDt * 0.5;
          o.z -= pz * clampedDt * 0.5;
        }
      }

      // Move toward target if outside melee stop distance
      const stopDist = inCarNow ? 2.1 : a.attackRange * 0.78;
      if (dist > stopDist) {
        z.x += (nx * z.speed + sepX) * clampedDt;
        z.z += (nz * z.speed + sepZ) * clampedDt;
        tmpPos.set(z.x, 0, z.z);
        buildingGrid.resolveCircleCollision(tmpPos, a.radius);
        z.x = tmpPos.x;
        z.z = tmpPos.z;
      }

      // Car Roadkill Check (> 5 m/s)
      if (inCarNow && dist < 2.55) {
        if (carSpeed > 5.0) {
          const sideSign = Math.random() > 0.5 ? 1 : -1;
          const lvx = carVx * 1.15 + (-nz * sideSign) * (3 + Math.random() * 4);
          const lvz = carVz * 1.15 + (nx * sideSign) * (3 + Math.random() * 4);
          const lvy = 7.5 + Math.min(7.5, carSpeed * 0.35);
          killZombie(i, 'roadkill', lvx, lvy, lvz);
          continue;
        }
      }

      // Zombie Melee Attack
      if (!gameOver) {
        if (z.attackCd > 0) z.attackCd -= clampedDt;
        const reach = inCarNow ? 2.65 : a.attackRange;
        if (dist <= reach && z.attackCd <= 0) {
          z.attackCd = 1.05;
          const dmg = inCarNow ? Math.round(a.damage * 0.45) : a.damage;
          applyDamage(dmg);
        }
      }
    }

    updateZombieMatrices(elapsed, clampedDt);

    if (camera && !inCarNow && !gameOver) {
      const w = WEAPONS[weaponIndex];
      const reloadProg = reloading ? 1 - Math.max(0, reloadTimer / w.reloadTime) : 0;
      viewmodel.update(clampedDt, elapsed, camera, moveSpeedRatio, reloading, reloadProg);
    }

    fx.update(clampedDt);

    // Throttled state emission for smooth continuous changes (HP regen / hurtFlash)
    stateEmitAccum += clampedDt;
    if (stateDirty && stateEmitAccum >= 0.08) {
      emitState();
    }
  }

  return {
    start,
    stop,
    isActive: () => active,
    triggerFire,
    triggerReload,
    selectWeapon,
    setTouchMove,
    setTouchInput: setTouchMove,
    addLookDelta,
    onStateChange(cb) {
      if (typeof cb === 'function') {
        stateListeners.add(cb);
        cb(getStateSnapshot());
      }
      return () => stateListeners.delete(cb);
    },
    getState: getStateSnapshot,
    getPlayerPosition: () => playerPos.clone(),
    update,
  };
}
