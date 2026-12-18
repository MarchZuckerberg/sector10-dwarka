import * as THREE from 'three';

const ROAD_Y = 0.06;
const PLAYABLE_BOUNDS = {
  minX: -780,
  maxX: 780,
  minZ: -820,
  maxZ: 820,
};

const DEFAULT_SPAWN = {
  x: 12,
  z: 405,
  heading: -2.41, // Aligned along the wide avenue near Dwarka Sector 10 Metro Station
};

const WHEEL_RADIUS = 0.36;
const WHEEL_WIDTH = 0.25;
const CAR_HALF_WIDTH = 0.96;
const CAR_HALF_LENGTH = 2.28;
const COLLISION_RADIUS = 1.18;
const COLLISION_OFFSET = 1.05; // Two-circle capsule approximation (front + rear)

// Physics tuning — crisp arcade-realistic feel
const PHYS = {
  maxForwardSpeed: 34.0, // ~122 km/h
  maxReverseSpeed: 11.5, // ~41 km/h
  accelForce: 19.5,
  reverseForce: 13.5,
  brakeDecel: 30.0,
  handbrakeDecel: 14.0,
  coastDrag: 2.2,
  aeroDrag: 0.014,
  baseGrip: 9.5,
  driftGrip: 2.35,
  maxSteerAngle: 0.54, // radians (~31 deg)
  steerSpeed: 7.5,
  steerReturn: 9.0,
  baseTurnRate: 2.35,
  driftTurnBoost: 1.52,
  bounceRestitution: 0.22,
};

const GRID_CELL_SIZE = 32;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampAngle(current, target, lambda, dt) {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

/**
 * Builds a fast 2D spatial hash grid of building AABBs from osmData.buildings.
 * Ignores tiny sheds (< 15 m^2) and metro station / roof track overhangs.
 */
function buildCollisionGrid(osmData) {
  const boxes = [];
  const cells = new Map();
  const buildings = osmData?.buildings || [];

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (!b) continue;

    // Ignore tiny sheds and metro station / roof overhangs
    const bType = String(b.type || b.building || '').toLowerCase();
    if (bType === 'train_station' || bType === 'roof' || bType === 'station' || bType === 'shed') {
      continue;
    }
    const bName = String(b.name || '').toLowerCase();
    if (bName.includes('metro station') || bName.includes('station')) {
      continue;
    }
    if (typeof b.area === 'number' && b.area < 15) {
      continue;
    }

    const pts = b.points || b.polygon || b.coords;
    if (!Array.isArray(pts) || pts.length < 3) continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let j = 0; j < pts.length; j++) {
      const p = pts[j];
      const x = Array.isArray(p) ? p[0] : p.x;
      const z = Array.isArray(p) ? p[1] : p.z;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }

    const w = maxX - minX;
    const d = maxZ - minZ;
    if (!Number.isFinite(w) || !Number.isFinite(d) || w * d < 15) continue;

    // Slightly inset AABB by 0.25m so diagonal polygons don't feel overly blocky
    const inset = Math.min(0.25, Math.min(w, d) * 0.12);
    const box = {
      id: boxes.length,
      minX: minX + inset,
      maxX: maxX - inset,
      minZ: minZ + inset,
      maxZ: maxZ - inset,
    };
    boxes.push(box);

    const cx0 = Math.floor(box.minX / GRID_CELL_SIZE);
    const cx1 = Math.floor(box.maxX / GRID_CELL_SIZE);
    const cz0 = Math.floor(box.minZ / GRID_CELL_SIZE);
    const cz1 = Math.floor(box.maxZ / GRID_CELL_SIZE);

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const key = `${cx},${cz}`;
        let list = cells.get(key);
        if (!list) {
          list = [];
          cells.set(key, list);
        }
        list.push(box);
      }
    }
  }

  // Reusable deduplication stamp to avoid allocating Sets per frame
  const stamps = new Int32Array(boxes.length);
  let queryId = 0;

  function queryCircle(x, z, radius, outHits) {
    outHits.length = 0;
    if (boxes.length === 0) return outHits;
    queryId++;
    if (queryId > 0x3fffffff) {
      stamps.fill(0);
      queryId = 1;
    }

    const cx0 = Math.floor((x - radius) / GRID_CELL_SIZE);
    const cx1 = Math.floor((x + radius) / GRID_CELL_SIZE);
    const cz0 = Math.floor((z - radius) / GRID_CELL_SIZE);
    const cz1 = Math.floor((z + radius) / GRID_CELL_SIZE);

    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const list = cells.get(`${cx},${cz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const box = list[i];
          if (stamps[box.id] === queryId) continue;
          stamps[box.id] = queryId;
          if (
            x + radius > box.minX &&
            x - radius < box.maxX &&
            z + radius > box.minZ &&
            z - radius < box.maxZ
          ) {
            outHits.push(box);
          }
        }
      }
    }
    return outHits;
  }

  function isPointBlocked(x, z, radius = 0.8) {
    const cx = Math.floor(x / GRID_CELL_SIZE);
    const cz = Math.floor(z / GRID_CELL_SIZE);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = cells.get(`${cx + ox},${cz + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          const nearX = clamp(x, b.minX, b.maxX);
          const nearZ = clamp(z, b.minZ, b.maxZ);
          const dx = x - nearX;
          const dz = z - nearZ;
          if (dx * dx + dz * dz < radius * radius) return true;
        }
      }
    }
    return false;
  }

  return { boxes, queryCircle, isPointBlocked };
}

/**
 * Resolves a circle (x, z, radius) against an AABB.
 * Returns null if no overlap, or { nx, nz, pen } push-out normal and penetration depth.
 */
function resolveCircleAABB(x, z, radius, box) {
  const closestX = clamp(x, box.minX, box.maxX);
  const closestZ = clamp(z, box.minZ, box.maxZ);
  let dx = x - closestX;
  let dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= radius * radius) return null;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    return {
      nx: dx / dist,
      nz: dz / dist,
      pen: radius - dist,
    };
  }

  // Center is inside the AABB: push out along nearest edge
  const left = Math.abs(x - box.minX);
  const right = Math.abs(box.maxX - x);
  const top = Math.abs(z - box.minZ);
  const bottom = Math.abs(box.maxZ - z);
  const m = Math.min(left, right, top, bottom);

  if (m === left) return { nx: -1, nz: 0, pen: left + radius };
  if (m === right) return { nx: 1, nz: 0, pen: right + radius };
  if (m === top) return { nx: 0, nz: -1, pen: top + radius };
  return { nx: 0, nz: 1, pen: bottom + radius };
}

/**
 * Procedural soft radial textures (safe in headless / SSR environments).
 */
function createContactShadowTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 128, 256);
  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(1, 2.0);
  const grad = ctx.createRadialGradient(0, 0, 12, 0, 0, 58);
  grad.addColorStop(0.0, 'rgba(6, 8, 12, 0.88)');
  grad.addColorStop(0.55, 'rgba(6, 8, 12, 0.52)');
  grad.addColorStop(0.82, 'rgba(6, 8, 12, 0.16)');
  grad.addColorStop(1.0, 'rgba(6, 8, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createHeadlightBeamTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 256);

  // Soft cone expanding from bottom center (y=256) toward top (y=0)
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0.0, 'rgba(255, 248, 224, 0.85)');
  grad.addColorStop(0.25, 'rgba(255, 244, 212, 0.48)');
  grad.addColorStop(0.65, 'rgba(255, 238, 196, 0.14)');
  grad.addColorStop(1.0, 'rgba(255, 234, 185, 0.0)');

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(106, 256);
  ctx.lineTo(150, 256);
  ctx.lineTo(246, 0);
  ctx.lineTo(10, 0);
  ctx.closePath();
  ctx.filter = 'blur(14px)';
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGlowSpriteTexture(innerColor = 'rgba(255, 250, 230, 1)', outerColor = 'rgba(255, 220, 160, 0)') {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0.0, innerColor);
  grad.addColorStop(0.45, outerColor.replace(/0\)$/, '0.35)'));
  grad.addColorStop(1.0, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createLicensePlateTexture() {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 44;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#f4f6f8';
  ctx.fillRect(0, 0, 160, 44);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 18, 44);
  ctx.strokeStyle = '#1e2430';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 157, 41);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('IND', 9, 28);

  ctx.fillStyle = '#111622';
  ctx.font = 'bold 19px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DL 10 CA 2026', 89, 23);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle procedural Web Audio dual-tone Indian car horn (410 Hz + 515 Hz).
 */
function createCarHornAudio() {
  let audioCtx = null;
  let gainNode = null;
  let osc1 = null;
  let osc2 = null;
  let active = false;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function start() {
    if (active) return;
    try {
      const ctx = ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, now);
      filter.Q.setValueAtTime(1.2, now);

      gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(0.11, now + 0.025);

      osc1 = ctx.createOscillator();
      osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(410, now);
      osc2.frequency.setValueAtTime(515, now);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      active = true;
    } catch {
      // Ignore audio errors on restricted devices
    }
  }

  function stop() {
    if (!active || !audioCtx || !gainNode) return;
    try {
      const now = audioCtx.currentTime;
      const g = gainNode;
      const o1 = osc1;
      const o2 = osc2;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      o1?.stop(now + 0.085);
      o2?.stop(now + 0.085);
    } catch {
      // Ignore
    }
    active = false;
    osc1 = null;
    osc2 = null;
    gainNode = null;
  }

  function dispose() {
    stop();
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
    audioCtx = null;
  }

  return { start, stop, dispose };
}

/**
 * Builds the sleek pearl-white / silver Indian SUV-sedan 3D model.
 * Forward direction is +Z, Up is +Y.
 */
function buildPlayerCarMesh() {
  const root = new THREE.Group();
  root.name = 'PlayerVehicle';

  // Suspension-mounted body group (pitches & rolls around y = 0.45)
  const chassisPivot = new THREE.Group();
  chassisPivot.position.y = 0.45;
  root.add(chassisPivot);

  const chassis = new THREE.Group();
  chassis.position.y = -0.45;
  chassisPivot.add(chassis);

  // Materials
  const bodyPaintMat = new THREE.MeshPhysicalMaterial({
    name: 'CarPearlWhitePaint',
    color: '#eef2f7',
    metalness: 0.28,
    roughness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.1,
  });

  const trimDarkMat = new THREE.MeshStandardMaterial({
    name: 'CarDarkTrim',
    color: '#1b1f27',
    metalness: 0.25,
    roughness: 0.72,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    name: 'CarChromeAccent',
    color: '#d8e0ea',
    metalness: 0.9,
    roughness: 0.16,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    name: 'CarTintedGlass',
    color: '#101824',
    metalness: 0.15,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    name: 'CarHeadlightLED',
    color: '#ffffff',
    emissive: '#fff6de',
    emissiveIntensity: 1.2,
    roughness: 0.1,
    metalness: 0.1,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    name: 'CarTaillightLED',
    color: '#6b0a0a',
    emissive: '#ff1b1b',
    emissiveIntensity: 0.85,
    roughness: 0.18,
    metalness: 0.1,
  });

  const reverseLightMat = new THREE.MeshStandardMaterial({
    name: 'CarReverseLED',
    color: '#cbd5e1',
    emissive: '#ffffff',
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });

  const plateTex = createLicensePlateTexture();
  const plateMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: plateTex || null,
    roughness: 0.45,
    metalness: 0.1,
  });

  // 1. Lower dark underbody & rocker sill
  const sill = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.18, 4.38), trimDarkMat);
  sill.position.set(0, 0.31, 0);
  sill.castShadow = true;
  sill.receiveShadow = true;
  chassis.add(sill);

  // 2. Main sculpted lower body hull
  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.5, 4.46), bodyPaintMat);
  mainBody.position.set(0, 0.62, 0.0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  chassis.add(mainBody);

  // Subtle side character shoulder bevels (left + right)
  const shoulderGeo = new THREE.BoxGeometry(0.06, 0.18, 3.85);
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Mesh(shoulderGeo, bodyPaintMat);
    shoulder.position.set(side * 0.96, 0.72, -0.02);
    chassis.add(shoulder);

    // Chrome window beltline strip
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 2.32), chromeMat);
    belt.position.set(side * 0.955, 0.88, -0.22);
    chassis.add(belt);
  }

  // Sculpted hood (gently sloped forward)
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 1.48), bodyPaintMat);
  hood.position.set(0, 0.88, 1.42);
  hood.rotation.x = 0.085;
  hood.castShadow = true;
  chassis.add(hood);

  // 3. Fastback greenhouse / cabin
  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.46, 2.08), bodyPaintMat);
  cabinRoof.position.set(0, 1.12, -0.25);
  cabinRoof.castShadow = true;
  cabinRoof.receiveShadow = true;
  chassis.add(cabinRoof);

  // Panoramic dark sunroof panel
  const sunroof = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.025, 1.38), glassMat);
  sunroof.position.set(0, 1.355, -0.22);
  chassis.add(sunroof);

  // Shark-fin antenna
  const antenna = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 4), trimDarkMat);
  antenna.position.set(0, 1.41, -1.04);
  antenna.rotation.x = -0.35;
  chassis.add(antenna);

  // Sloped front windshield
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.56, 0.06), glassMat);
  windshield.position.set(0, 1.1, 0.86);
  windshield.rotation.x = -0.78;
  chassis.add(windshield);

  // Sloped fastback rear glass
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.64, 0.06), glassMat);
  rearGlass.position.set(0, 1.09, -1.42);
  rearGlass.rotation.x = 0.94;
  chassis.add(rearGlass);

  // Side windows (dark tinted glass)
  const sideWindowGeo = new THREE.BoxGeometry(0.04, 0.36, 1.92);
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(sideWindowGeo, glassMat);
    sw.position.set(side * 0.77, 1.11, -0.24);
    sw.rotation.z = side * 0.16;
    chassis.add(sw);

    // Side mirrors
    const mirrorArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.07), trimDarkMat);
    mirrorArm.position.set(side * 0.98, 0.94, 0.56);
    chassis.add(mirrorArm);

    const mirrorCap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.12), bodyPaintMat);
    mirrorCap.position.set(side * 1.06, 0.96, 0.54);
    chassis.add(mirrorCap);
  }

  // 4. Front fascia: grille, chrome trim, bumper, skid plate
  const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.28, 0.08), trimDarkMat);
  frontGrille.position.set(0, 0.6, 2.24);
  chassis.add(frontGrille);

  const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.035, 0.095), chromeMat);
  grilleBar.position.set(0, 0.66, 2.25);
  chassis.add(grilleBar);

  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 12), chromeMat);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(0, 0.66, 2.29);
  chassis.add(badge);

  const frontSkid = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.12, 0.12), chromeMat);
  frontSkid.position.set(0, 0.32, 2.24);
  chassis.add(frontSkid);

  // Front LED headlights + DRL brow
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.08), headlightMat);
    hl.position.set(side * 0.72, 0.67, 2.23);
    chassis.add(hl);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.035, 0.09), headlightMat);
    drl.position.set(side * 0.71, 0.74, 2.235);
    chassis.add(drl);
  }

  // 5. Rear fascia: sporty lip spoiler, continuous LED taillight bar, diffuser, dual exhausts, license plate
  const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.05, 0.2), trimDarkMat);
  spoiler.position.set(0, 0.91, -2.14);
  spoiler.rotation.x = 0.12;
  chassis.add(spoiler);

  // Full-width modern LED tail light bar
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.095, 0.06), taillightMat);
  tailBar.position.set(0, 0.72, -2.235);
  chassis.add(tailBar);

  // Corner tail clusters
  for (const side of [-1, 1]) {
    const cornerTail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), taillightMat);
    cornerTail.position.set(side * 0.74, 0.72, -2.23);
    chassis.add(cornerTail);

    const revLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.07), reverseLightMat);
    revLight.position.set(side * 0.44, 0.65, -2.24);
    chassis.add(revLight);
  }

  // Rear diffuser & dual chrome exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.18, 0.12), trimDarkMat);
  diffuser.position.set(0, 0.31, -2.22);
  chassis.add(diffuser);

  const exhaustGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 10);
  exhaustGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(exhaustGeo, chromeMat);
    tip.position.set(side * 0.56, 0.28, -2.28);
    chassis.add(tip);
  }

  // Rear & Front license plates
  const plateGeo = new THREE.PlaneGeometry(0.46, 0.125);
  const rearPlate = new THREE.Mesh(plateGeo, plateMat);
  rearPlate.position.set(0, 0.51, -2.242);
  rearPlate.rotation.y = Math.PI;
  chassis.add(rearPlate);

  const frontPlate = new THREE.Mesh(plateGeo, plateMat);
  frontPlate.position.set(0, 0.44, 2.242);
  chassis.add(frontPlate);

  // 6. Four wheels with alloy rims (front 2 inside steering pivots)
  const tireMat = new THREE.MeshStandardMaterial({
    name: 'CarTireRubber',
    color: '#181a1f',
    roughness: 0.86,
    metalness: 0.05,
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    name: 'CarAlloyRim',
    color: '#d4dce6',
    metalness: 0.85,
    roughness: 0.22,
  });

  const tireGeo = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, WHEEL_WIDTH, 18);
  tireGeo.rotateZ(Math.PI / 2);

  const rimDrumGeo = new THREE.CylinderGeometry(WHEEL_RADIUS * 0.64, WHEEL_RADIUS * 0.64, WHEEL_WIDTH + 0.012, 14);
  rimDrumGeo.rotateZ(Math.PI / 2);

  const spokeGeo = new THREE.BoxGeometry(WHEEL_WIDTH + 0.022, WHEEL_RADIUS * 1.15, 0.055);
  const hubGeo = new THREE.CylinderGeometry(0.08, 0.08, WHEEL_WIDTH + 0.03, 10);
  hubGeo.rotateZ(Math.PI / 2);

  const wheelSpins = [];
  const frontPivots = [];

  const wheelSpecs = [
    { x: 0.87, z: 1.36, front: true },
    { x: -0.87, z: 1.36, front: true },
    { x: 0.87, z: -1.36, front: false },
    { x: -0.87, z: -1.36, front: false },
  ];

  for (const spec of wheelSpecs) {
    const pivot = new THREE.Group();
    pivot.position.set(spec.x, WHEEL_RADIUS, spec.z);
    root.add(pivot);

    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(rimDrumGeo, trimDarkMat);
    spinGroup.add(rim);

    // 5-spoke star pattern (3 crossing bars at 60 deg gives crisp visible spin)
    for (let s = 0; s < 3; s++) {
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      spoke.rotation.x = (s * Math.PI) / 3;
      spinGroup.add(spoke);
    }

    const hub = new THREE.Mesh(hubGeo, alloyMat);
    spinGroup.add(hub);

    wheelSpins.push(spinGroup);
    if (spec.front) frontPivots.push(pivot);
  }

  // 7. Soft dark contact shadow underneath
  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex || null,
    color: '#000000',
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 5.25), shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.025, 0);
  root.add(shadowMesh);

  // 8. Ground headlight beam cones (additive decals projecting ahead on asphalt)
  const beamTex = createHeadlightBeamTexture();
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex || null,
    color: '#fff4d6',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamGeo = new THREE.PlaneGeometry(4.2, 14.5);
  const headlightBeams = [];
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.rotation.x = -Math.PI / 2;
    beam.position.set(side * 0.72, 0.04, 2.2 + 7.25);
    root.add(beam);
    headlightBeams.push(beam);
  }

  // 9. Subtle headlight & brake glow halos (additive sprites for extra dusk/night pop)
  const headHaloTex = createGlowSpriteTexture('rgba(255, 250, 232, 0.95)', 'rgba(255, 224, 150, 0)');
  const headHaloMat = new THREE.SpriteMaterial({
    map: headHaloTex || null,
    color: '#fff5da',
    transparent: true,
    opacity: 0.25,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const headHalos = [];
  for (const side of [-1, 1]) {
    const sp = new THREE.Sprite(headHaloMat);
    sp.position.set(side * 0.72, 0.68, 2.34);
    sp.scale.set(1.15, 0.75, 1);
    chassis.add(sp);
    headHalos.push(sp);
  }

  const brakeHaloTex = createGlowSpriteTexture('rgba(255, 65, 45, 0.95)', 'rgba(255, 20, 20, 0)');
  const brakeHaloMat = new THREE.SpriteMaterial({
    map: brakeHaloTex || null,
    color: '#ff2b2b',
    transparent: true,
    opacity: 0.15,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const brakeHalos = [];
  for (const side of [-1, 1]) {
    const sp = new THREE.Sprite(brakeHaloMat);
    sp.position.set(side * 0.74, 0.72, -2.35);
    sp.scale.set(1.05, 0.65, 1);
    chassis.add(sp);
    brakeHalos.push(sp);
  }

  return {
    root,
    chassisPivot,
    wheelSpins,
    frontPivots,
    headlightMat,
    taillightMat,
    reverseLightMat,
    beamMat,
    headHaloMat,
    brakeHaloMat,
  };
}

/**
 * Creates the Sector 10 Dwarka Drivable Car system.
 */
export function createVehicleSystem(scene, osmData, ctx = {}) {
  const grid = buildCollisionGrid(osmData);
  const mesh = buildPlayerCarMesh();
  const group = mesh.root;

  if (scene) {
    scene.add(group);
  }

  const hornAudio = createCarHornAudio();

  // State
  let driving = false;
  let posX = DEFAULT_SPAWN.x;
  let posZ = DEFAULT_SPAWN.z;
  let heading = DEFAULT_SPAWN.heading;
  let velX = 0;
  let velZ = 0;
  let steerAngle = 0;
  let visualPitch = 0;
  let visualRoll = 0;
  let prevForwardSpeed = 0;

  // Chase camera spring state
  const camPos = new THREE.Vector3();
  const camTarget = new THREE.Vector3();
  let camHeading = heading;
  let camInitialized = false;

  // Reusable scratch objects (zero per-frame allocations)
  const hitBoxes = [];
  const desiredCamPos = new THREE.Vector3();
  const desiredCamTarget = new THREE.Vector3();

  // Input state
  const keys = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    drift: false,
    horn: false,
  };

  const touch = {
    throttle: 0,
    brake: 0,
    steer: 0,
    drift: false,
    horn: false,
  };

  function isTypingInField(e) {
    const tag = e.target?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable;
  }

  function onKeyDown(e) {
    if (!driving || isTypingInField(e)) return;
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.backward = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = true;
        break;
      case 'Space':
        keys.drift = true;
        e.preventDefault();
        break;
      case 'KeyH':
        keys.horn = true;
        break;
      default:
        break;
    }
  }

  function onKeyUp(e) {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        keys.forward = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        keys.backward = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        keys.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        keys.right = false;
        break;
      case 'Space':
        keys.drift = false;
        break;
      case 'KeyH':
        keys.horn = false;
        break;
      default:
        break;
    }
  }

  function clearInputs() {
    keys.forward = false;
    keys.backward = false;
    keys.left = false;
    keys.right = false;
    keys.drift = false;
    keys.horn = false;
    touch.throttle = 0;
    touch.brake = 0;
    touch.steer = 0;
    touch.drift = false;
    touch.horn = false;
    hornAudio.stop();
  }

  function onBlur() {
    clearInputs();
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
  }

  function syncTransform() {
    group.position.set(posX, ROAD_Y, posZ);
    group.rotation.set(0, heading, 0);
  }

  /**
   * Resolves two-circle capsule (front + rear) against spatial-grid building AABBs.
   */
  function resolveCollisions() {
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);

    // Check front & rear collision spheres along car's longitudinal axis
    const offsets = [COLLISION_OFFSET, -COLLISION_OFFSET];
    for (let pass = 0; pass < 2; pass++) {
      for (let oi = 0; oi < offsets.length; oi++) {
        const off = offsets[oi];
        const sx = posX + fwdX * off;
        const sz = posZ + fwdZ * off;

        grid.queryCircle(sx, sz, COLLISION_RADIUS, hitBoxes);
        for (let i = 0; i < hitBoxes.length; i++) {
          const res = resolveCircleAABB(sx, sz, COLLISION_RADIUS, hitBoxes[i]);
          if (!res) continue;

          posX += res.nx * res.pen;
          posZ += res.nz * res.pen;

          // Slide smoothly along wall by removing/bouncing inward normal velocity
          const vn = velX * res.nx + velZ * res.nz;
          if (vn < 0) {
            const impulse = -(1 + PHYS.bounceRestitution) * vn;
            velX += res.nx * impulse;
            velZ += res.nz * impulse;
            // Subtle wall scrape friction
            velX *= 0.92;
            velZ *= 0.92;
          }
        }
      }
    }

    // Playable Sector 10 bounds clamp with gentle bounce
    if (posX < PLAYABLE_BOUNDS.minX) {
      posX = PLAYABLE_BOUNDS.minX;
      if (velX < 0) velX = -velX * 0.25;
    } else if (posX > PLAYABLE_BOUNDS.maxX) {
      posX = PLAYABLE_BOUNDS.maxX;
      if (velX > 0) velX = -velX * 0.25;
    }
    if (posZ < PLAYABLE_BOUNDS.minZ) {
      posZ = PLAYABLE_BOUNDS.minZ;
      if (velZ < 0) velZ = -velZ * 0.25;
    } else if (posZ > PLAYABLE_BOUNDS.maxZ) {
      posZ = PLAYABLE_BOUNDS.maxZ;
      if (velZ > 0) velZ = -velZ * 0.25;
    }
  }

  function resetNear(x, z, newHeading) {
    posX = clamp(Number.isFinite(x) ? x : DEFAULT_SPAWN.x, PLAYABLE_BOUNDS.minX + 10, PLAYABLE_BOUNDS.maxX - 10);
    posZ = clamp(Number.isFinite(z) ? z : DEFAULT_SPAWN.z, PLAYABLE_BOUNDS.minZ + 10, PLAYABLE_BOUNDS.maxZ - 10);
    if (Number.isFinite(newHeading)) {
      heading = normalizeAngle(newHeading);
    }
    velX = 0;
    velZ = 0;
    steerAngle = 0;
    visualPitch = 0;
    visualRoll = 0;
    prevForwardSpeed = 0;

    // Nudge out if spawned overlapping a building
    for (let iter = 0; iter < 5; iter++) {
      resolveCollisions();
    }

    camHeading = heading;
    camInitialized = false;
    syncTransform();
  }

  // Initial placement
  resetNear(DEFAULT_SPAWN.x, DEFAULT_SPAWN.z, DEFAULT_SPAWN.heading);

  function enter() {
    driving = true;
    camHeading = heading;
    camInitialized = false;
  }

  function exit() {
    driving = false;
    clearInputs();

    // Compute exit point next to driver door (Indian RHD = right side = local -X; fallback to left side if blocked)
    const rightX = -Math.cos(heading);
    const rightZ = Math.sin(heading);
    const exitDist = 2.25;

    let ex = posX + rightX * exitDist;
    let ez = posZ + rightZ * exitDist;
    if (grid.isPointBlocked(ex, ez, 0.7)) {
      ex = posX - rightX * exitDist;
      ez = posZ - rightZ * exitDist;
    }
    if (grid.isPointBlocked(ex, ez, 0.7)) {
      ex = posX - Math.sin(heading) * 3.0;
      ez = posZ - Math.cos(heading) * 3.0;
    }

    ex = clamp(ex, PLAYABLE_BOUNDS.minX + 2, PLAYABLE_BOUNDS.maxX - 2);
    ez = clamp(ez, PLAYABLE_BOUNDS.minZ + 2, PLAYABLE_BOUNDS.maxZ - 2);

    return new THREE.Vector3(ex, 1.7, ez);
  }

  function setTouchInput(input) {
    if (!input || typeof input !== 'object') return;
    if (input.throttle !== undefined) touch.throttle = clamp(Number(input.throttle) || 0, 0, 1);
    if (input.brake !== undefined) touch.brake = clamp(Number(input.brake) || 0, 0, 1);
    if (input.steer !== undefined) touch.steer = clamp(Number(input.steer) || 0, -1, 1);
    if (input.drift !== undefined) touch.drift = Boolean(input.drift);
    if (input.horn !== undefined) touch.horn = Boolean(input.horn);
  }

  function update(dt, elapsed, lightingState, camera) {
    const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);

    // Combine keyboard + touch inputs (only when driving)
    let throttle = 0;
    let brake = 0;
    let steerInput = 0;
    let drift = false;
    let horn = false;

    if (driving) {
      throttle = Math.max(keys.forward ? 1 : 0, touch.throttle);
      brake = Math.max(keys.backward ? 1 : 0, touch.brake);
      const keySteer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
      steerInput = clamp(keySteer + touch.steer, -1, 1);
      drift = keys.drift || touch.drift;
      horn = keys.horn || touch.horn;
    }

    // Horn audio
    if (horn && driving) {
      hornAudio.start();
    } else {
      hornAudio.stop();
    }

    // Local basis vectors (+Z forward, +X left)
    const fwdX = Math.sin(heading);
    const fwdZ = Math.cos(heading);
    const leftX = Math.cos(heading);
    const leftZ = -Math.sin(heading);

    // Decompose velocity into forward & lateral components
    let forwardSpeed = velX * fwdX + velZ * fwdZ;
    let lateralSpeed = velX * leftX + velZ * leftZ;
    const absFwd = Math.abs(forwardSpeed);

    // Speed-sensitive steering angle
    const speedFactor = clamp(absFwd / PHYS.maxForwardSpeed, 0, 1);
    const maxSteerAtSpeed = PHYS.maxSteerAngle * (1.0 - 0.56 * speedFactor);
    const targetSteer = steerInput * maxSteerAtSpeed;
    const steerLambda = Math.abs(steerInput) > 0.01 ? PHYS.steerSpeed : PHYS.steerReturn;
    steerAngle = damp(steerAngle, targetSteer, steerLambda, safeDt);

    // Longitudinal acceleration, braking, reverse, and drag
    let isBrakingVisual = false;
    let isReversingVisual = false;

    if (driving) {
      if (throttle > 0.01) {
        if (forwardSpeed < -0.5) {
          // Braking out of reverse
          forwardSpeed += PHYS.brakeDecel * throttle * safeDt;
          isBrakingVisual = true;
        } else {
          // Progressive torque curve: punchy low-end, smooth top-end taper
          const topEndTaper = 1.0 - 0.55 * clamp(forwardSpeed / PHYS.maxForwardSpeed, 0, 1);
          forwardSpeed += PHYS.accelForce * throttle * topEndTaper * safeDt;
        }
      }

      if (brake > 0.01) {
        if (forwardSpeed > 0.6) {
          forwardSpeed = Math.max(0, forwardSpeed - PHYS.brakeDecel * brake * safeDt);
          isBrakingVisual = true;
        } else {
          forwardSpeed -= PHYS.reverseForce * brake * safeDt;
          isReversingVisual = true;
        }
      }

      if (drift) {
        isBrakingVisual = true;
        if (absFwd > 0.5) {
          const sign = forwardSpeed >= 0 ? 1 : -1;
          forwardSpeed -= sign * PHYS.handbrakeDecel * safeDt;
          if (sign > 0 && forwardSpeed < 0) forwardSpeed = 0;
          if (sign < 0 && forwardSpeed > 0) forwardSpeed = 0;
        }
      }
    } else {
      // Parked: smoothly brake to a halt if exited while rolling
      if (absFwd > 0.05) {
        const sign = forwardSpeed >= 0 ? 1 : -1;
        forwardSpeed -= sign * 12.0 * safeDt;
        if (sign * forwardSpeed < 0) forwardSpeed = 0;
      } else {
        forwardSpeed = 0;
      }
    }

    // Coast & aerodynamic drag
    if (throttle < 0.01 && brake < 0.01) {
      const drag = (PHYS.coastDrag + PHYS.aeroDrag * absFwd * absFwd) * safeDt;
      if (absFwd <= drag) {
        forwardSpeed = 0;
      } else {
        forwardSpeed -= Math.sign(forwardSpeed) * drag;
      }
    } else {
      forwardSpeed -= Math.sign(forwardSpeed) * PHYS.aeroDrag * absFwd * absFwd * safeDt;
    }

    forwardSpeed = clamp(forwardSpeed, -PHYS.maxReverseSpeed, PHYS.maxForwardSpeed);

    // Steering yaw rate (scales smoothly from 0 at standstill; reverses when backing up)
    const steerAuthority = clamp(absFwd / 3.2, 0, 1);
    const reverseSign = forwardSpeed >= -0.05 ? 1 : -1;
    const driftActive = drift && absFwd > 6.0;
    const turnMultiplier = driftActive ? PHYS.driftTurnBoost : 1.0;

    if (steerAuthority > 0.001) {
      const yawRate = steerAngle * PHYS.baseTurnRate * turnMultiplier * steerAuthority * reverseSign;
      heading = normalizeAngle(heading + yawRate * safeDt);

      // Subtle rear yaw slip kick during handbrake drift
      if (driftActive && Math.abs(steerInput) > 0.1) {
        lateralSpeed -= steerInput * absFwd * 0.42 * safeDt;
      }
    }

    // Lateral grip (high normally for crisp cornering, loose during handbrake drift for slides!)
    const lateralGrip = driftActive ? PHYS.driftGrip : PHYS.baseGrip;
    lateralSpeed = damp(lateralSpeed, 0, lateralGrip, safeDt);

    // Reconstruct world velocity using updated heading
    const newFwdX = Math.sin(heading);
    const newFwdZ = Math.cos(heading);
    const newLeftX = Math.cos(heading);
    const newLeftZ = -Math.sin(heading);

    velX = newFwdX * forwardSpeed + newLeftX * lateralSpeed;
    velZ = newFwdZ * forwardSpeed + newLeftZ * lateralSpeed;

    // Integrate position
    posX += velX * safeDt;
    posZ += velZ * safeDt;

    // Lightweight building & boundary collision
    resolveCollisions();

    // Update car root transform
    syncTransform();

    // Subtle chassis pitch (nose-up on accel, nose-dive on brake) & body roll in turns
    const longitudinalAccel = (forwardSpeed - prevForwardSpeed) / safeDt;
    prevForwardSpeed = forwardSpeed;

    const targetPitch = clamp(-longitudinalAccel * 0.0042, -0.055, 0.068);
    const turnCentrifugal = steerAngle * clamp(forwardSpeed / 16.0, -1.2, 1.5);
    const targetRoll = clamp(turnCentrifugal * 0.11 + lateralSpeed * 0.008, -0.095, 0.095);

    visualPitch = damp(visualPitch, targetPitch, 9.5, safeDt);
    visualRoll = damp(visualRoll, targetRoll, 9.5, safeDt);

    mesh.chassisPivot.rotation.x = visualPitch;
    mesh.chassisPivot.rotation.z = visualRoll;

    // Wheel steering & spin animation
    const wheelSpinDelta = (forwardSpeed * safeDt) / WHEEL_RADIUS;
    for (let i = 0; i < mesh.wheelSpins.length; i++) {
      mesh.wheelSpins[i].rotation.x += wheelSpinDelta;
    }
    for (let i = 0; i < mesh.frontPivots.length; i++) {
      mesh.frontPivots[i].rotation.y = steerAngle;
    }

    // Lighting response: headlights, ground beam cones, taillights & brake flare
    const night = clamp(lightingState?.nightAmount ?? 0.25, 0, 1);
    const headlightBoost = driving ? 1.0 : 0.45;
    mesh.headlightMat.emissiveIntensity = (0.75 + night * 2.6) * headlightBoost;
    mesh.beamMat.opacity = clamp((0.04 + night * 0.56) * headlightBoost, 0, 0.65);
    mesh.headHaloMat.opacity = clamp((0.12 + night * 0.58) * headlightBoost, 0, 0.72);

    const baseTail = driving ? 0.85 + night * 1.65 : 0.35 + night * 0.85;
    mesh.taillightMat.emissiveIntensity = isBrakingVisual ? 4.4 : baseTail;
    mesh.brakeHaloMat.opacity = isBrakingVisual ? 0.78 : clamp(0.08 + night * 0.28, 0, 0.42);
    mesh.reverseLightMat.emissiveIntensity = isReversingVisual ? 2.8 : 0.0;

    // Dynamic spring-damped third-person chase camera when driving
    const activeCam = camera || ctx?.camera;
    if (driving && activeCam) {
      // Follow car heading smoothly (swings naturally around corners & drifts)
      const camFollowRate = driftActive ? 3.2 : 5.2;
      camHeading = dampAngle(camHeading, heading, camFollowRate, safeDt);

      const speedNorm = clamp(absFwd / PHYS.maxForwardSpeed, 0, 1);
      // Slight dynamic pullback at high speed for exhilarating sense of speed
      const camDist = 9.4 + speedNorm * 1.45;
      const camHeight = 3.75 + speedNorm * 0.35;

      const cFwdX = Math.sin(camHeading);
      const cFwdZ = Math.cos(camHeading);

      desiredCamPos.set(
        posX - cFwdX * camDist,
        ROAD_Y + camHeight,
        posZ - cFwdZ * camDist
      );

      // Look ahead down the road
      const lookAhead = 7.5 + speedNorm * 4.5;
      desiredCamTarget.set(
        posX + newFwdX * lookAhead,
        ROAD_Y + 1.35,
        posZ + newFwdZ * lookAhead
      );

      if (!camInitialized) {
        camPos.copy(desiredCamPos);
        camTarget.copy(desiredCamTarget);
        camInitialized = true;
      } else {
        // Spring-damped chase lag on acceleration & smooth corner tracking
        const posLambda = 6.8;
        const targetLambda = 11.5;
        camPos.x = damp(camPos.x, desiredCamPos.x, posLambda, safeDt);
        camPos.y = damp(camPos.y, desiredCamPos.y, posLambda, safeDt);
        camPos.z = damp(camPos.z, desiredCamPos.z, posLambda, safeDt);

        camTarget.x = damp(camTarget.x, desiredCamTarget.x, targetLambda, safeDt);
        camTarget.y = damp(camTarget.y, desiredCamTarget.y, targetLambda, safeDt);
        camTarget.z = damp(camTarget.z, desiredCamTarget.z, targetLambda, safeDt);
      }

      activeCam.position.copy(camPos);
      activeCam.lookAt(camTarget);
    }
  }

  function dispose() {
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    }
    hornAudio.dispose();
  }

  return {
    group,
    isDriving: () => driving,
    enter,
    exit,
    getPosition: () => new THREE.Vector3(posX, ROAD_Y, posZ),
    getVelocity: () => new THREE.Vector3(velX, 0, velZ),
    getSpeedKmh: () => Math.hypot(velX, velZ) * 3.6,
    getHeading: () => heading,
    setTouchInput,
    resetNear,
    update,
    dispose,
  };
}
