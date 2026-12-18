import * as THREE from 'three';

/**
 * Hero Delhi Metro Blue Line Builder for Sector 10 Dwarka 1:1 3D Replica
 * Builds:
 *  - Dual-track elevated precast concrete viaduct (exact OSM centerlines)
 *  - Flared DMRC cylindrical piers & hammerhead pier caps (InstancedMesh)
 *  - Broad-gauge steel rails, instanced sleepers, and 25 kV AC catenary portals
 *  - Hero Dwarka Sector 10 Metro Station (curved steel truss vaulted roof,
 *    glazed concourse, side platforms, Gate 1 & 2 stair/escalator shafts,
 *    high-res backlit DMRC Blue bilingual signage)
 *  - Cohesive Dwarka Sector 11 Station pavilion at real OSM coordinates
 *  - Two animated articulated 6-coach Delhi Metro Blue Line trains
 */

// Shared vertical constants (meters, +Y up)
const DECK_TOP_Y = 8.95;
const RAIL_TOP_Y = 9.24;
const PLATFORM_Y = 9.65;
const CONCOURSE_FLOOR_Y = 4.6;
const CONCOURSE_TOP_Y = 8.65;

// Station positions from OSM
const S10_POS = [-18.9, 362.2];
const S11_POS = [-810.0, -241.2];

// Helper: deterministic pseudo-random
function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

// -----------------------------------------------------------------------------
// Procedural CanvasTexture Generators
// -----------------------------------------------------------------------------

function createConcreteTexture() {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Warm weathered Delhi concrete base
  ctx.fillStyle = '#B8B1A5';
  ctx.fillRect(0, 0, w, h);

  // Subtle blotchy weathering
  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 1.3) * w;
    const y = hash2(i, 4.7) * h;
    const r = 10 + hash2(i, 9.1) * 44;
    const shade = hash2(i, 2.9) > 0.5 ? 'rgba(205,198,186,0.08)' : 'rgba(110,104,95,0.07)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Board-form horizontal & vertical segment joints
  ctx.strokeStyle = 'rgba(85, 80, 72, 0.24)';
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 128) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  for (let x = 0; x < w; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Subtle vertical rain/dust streaks
  for (let i = 0; i < 65; i++) {
    const x = hash2(i, 7.2) * w;
    const len = 60 + hash2(i, 3.5) * 180;
    const grad = ctx.createLinearGradient(x, 0, x, len);
    grad.addColorStop(0, 'rgba(92,86,78,0.12)');
    grad.addColorStop(1, 'rgba(92,86,78,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 0, 2 + hash2(i, 8.8) * 5, len);
  }

  // Fine aggregate grain
  for (let i = 0; i < 2400; i++) {
    const x = Math.floor(hash2(i, 12.1) * w);
    const y = Math.floor(hash2(i, 15.6) * h);
    ctx.fillStyle = hash2(i, 18.2) > 0.5 ? 'rgba(255,250,240,0.06)' : 'rgba(60,55,48,0.07)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createStationSignTexture(hindi, english, stationCode = '') {
  const w = 1024;
  const h = 256;

  // Color canvas
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Emissive canvas (so only text & roundel softly glow at night)
  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Authentic DMRC Blue gradient fascia
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#0056B3');
  grad.addColorStop(0.5, '#004B9B');
  grad.addColorStop(1, '#003B7A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle top & bottom silver trim bars
  ctx.fillStyle = '#DCE3EC';
  ctx.fillRect(0, 0, w, 10);
  ctx.fillRect(0, h - 10, w, 10);

  // Subtle backlit blue tint for emissive
  ectx.fillStyle = '#0C3E7A';
  ectx.fillRect(0, 12, w, h - 24);

  // DMRC circular red/white roundel logo (left side)
  const drawRoundel = (c, cx, cy, r, isEm) => {
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = '#FFFFFF';
    c.fill();

    c.lineWidth = r * 0.22;
    c.strokeStyle = isEm ? '#FF4040' : '#D62828';
    c.beginPath();
    c.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
    c.stroke();

    // Horizontal twin bars & diagonal slash
    c.fillStyle = isEm ? '#FF4040' : '#D62828';
    c.fillRect(cx - r * 0.62, cy - r * 0.24, r * 1.24, r * 0.14);
    c.fillRect(cx - r * 0.62, cy + r * 0.10, r * 1.24, r * 0.14);
    c.beginPath();
    c.moveTo(cx - r * 0.28, cy + r * 0.16);
    c.lineTo(cx + r * 0.08, cy - r * 0.18);
    c.lineTo(cx + r * 0.28, cy - r * 0.18);
    c.lineTo(cx - r * 0.08, cy + r * 0.16);
    c.closePath();
    c.fill();
    c.restore();
  };

  drawRoundel(ctx, 118, h / 2, 62, false);
  drawRoundel(ectx, 118, h / 2, 62, true);

  // Bilingual station name
  const drawText = (c, color) => {
    c.fillStyle = color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    // Line 1: Hindi
    c.font = 'bold 64px "Noto Sans Devanagari", "Segoe UI", Arial, sans-serif';
    c.fillText(hindi, w / 2 + 52, h * 0.36);

    // Line 2: English
    c.font = '700 54px "Inter", "Segoe UI", Arial, sans-serif';
    c.fillText(english, w / 2 + 52, h * 0.70);
  };

  drawText(ctx, '#F7F9FC');
  drawText(ectx, '#FFFFFF');

  // Subtle station code pill on far right
  if (stationCode) {
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(w - 118, h / 2 - 26, 86, 52);
    ctx.fillStyle = '#F7F9FC';
    ctx.font = '700 28px "Inter", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stationCode, w - 75, h / 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, emissiveMap };
}

function createDirectionSignTexture(arrowLeft, line1, line2) {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#004B9B';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#DCE3EC';
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h - 6, w, 6);

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px Arial, sans-serif';
  if (arrowLeft) {
    ctx.textAlign = 'left';
    ctx.fillText('←', 22, h / 2);
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText(line1, 68, h * 0.36);
    ctx.font = '600 22px Arial, sans-serif';
    ctx.fillStyle = '#DCE8F5';
    ctx.fillText(line2, 68, h * 0.68);
  } else {
    ctx.textAlign = 'right';
    ctx.fillText('→', w - 22, h / 2);
    ctx.font = 'bold 26px Arial, sans-serif';
    ctx.fillText(line1, w - 68, h * 0.36);
    ctx.font = '600 22px Arial, sans-serif';
    ctx.fillStyle = '#DCE8F5';
    ctx.fillText(line2, w - 68, h * 0.68);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createConcourseGlassTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Tinted blue-grey glass base
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#4E6B7E');
  grad.addColorStop(0.55, '#5C7688');
  grad.addColorStop(1, '#3D5260');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Interior warm/cool concourse glow strips (emissive at dusk/night)
  for (let i = 0; i < 4; i++) {
    const x = i * 128 + 10;
    const g = ectx.createLinearGradient(0, 28, 0, h - 22);
    g.addColorStop(0, '#E8F3FF');
    g.addColorStop(0.4, '#FFDFA8');
    g.addColorStop(1, '#B88952');
    ectx.fillStyle = g;
    ectx.fillRect(x, 28, 108, h - 50);

    // Subtle interior band hint on color map
    ctx.fillStyle = 'rgba(230,240,250,0.10)';
    ctx.fillRect(x + 8, 36, 92, 22);
  }

  // Brushed aluminum curtain wall mullions
  ctx.fillStyle = '#B8BEC4';
  ectx.fillStyle = '#000000';
  for (let x = 0; x <= w; x += 64) {
    ctx.fillRect(x - 3, 0, 6, h);
    ectx.fillRect(x - 4, 0, 8, h);
  }
  for (const y of [0, 86, 172, h - 6]) {
    ctx.fillRect(0, y, w, 7);
    ectx.fillRect(0, y, w, 7);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(5, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.repeat.set(5, 1);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

function createRoofPanelTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Alternating silver corrugated sheets and frosted sky-blue polycarbonate skylight bays
  const bays = 8;
  const bayW = w / bays;
  for (let i = 0; i < bays; i++) {
    const x = i * bayW;
    const isSkylight = i % 2 === 1;
    if (isSkylight) {
      ctx.fillStyle = '#B8D4E6';
      ctx.fillRect(x, 0, bayW, h);
      // Night backlit cool-white platform glow
      ectx.fillStyle = '#8CC4F0';
      ectx.fillRect(x + 4, 8, bayW - 8, h - 16);
    } else {
      ctx.fillStyle = '#C8CCD0';
      ctx.fillRect(x, 0, bayW, h);
      // Fine corrugation lines
      ctx.fillStyle = 'rgba(120,126,132,0.22)';
      for (let rx = x; rx < x + bayW; rx += 8) {
        ctx.fillRect(rx, 0, 2, h);
      }
    }
    // Bay seam
    ctx.fillStyle = '#7D868E';
    ctx.fillRect(x, 0, 3, h);
  }

  // Longitudinal purlin seams
  ctx.fillStyle = 'rgba(90,98,106,0.28)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(0, y, w, 3);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(3, 1);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

function createTrainSideTexture() {
  const w = 1024;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const emCanvas = document.createElement('canvas');
  emCanvas.width = w;
  emCanvas.height = h;
  const ectx = emCanvas.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // Brushed stainless steel silver body
  const bodyGrad = ctx.createLinearGradient(0, 0, 0, h);
  bodyGrad.addColorStop(0, '#D4D9DF');
  bodyGrad.addColorStop(0.28, '#C7CDD4');
  bodyGrad.addColorStop(0.75, '#B7BFC7');
  bodyGrad.addColorStop(1, '#9BA3AC');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle brushed metal horizontal streaks
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1);
  }

  // Iconic DMRC Blue Line royal blue livery stripe above & below windows
  ctx.fillStyle = '#0066B8';
  ctx.fillRect(0, 56, w, 18);
  ctx.fillRect(0, 166, w, 24);

  // Subtle crimson/orange accent pinstripe on lower flank
  ctx.fillStyle = '#C83232';
  ctx.fillRect(0, 192, w, 7);

  // 4 sets of sliding passenger doors with dark tinted glass
  const doorPositions = [110, 345, 580, 815];
  for (const dx of doorPositions) {
    // Door frame
    ctx.fillStyle = '#9EA6AF';
    ctx.fillRect(dx, 68, 86, 174);
    // Center seam
    ctx.fillStyle = '#2B3138';
    ctx.fillRect(dx + 42, 68, 2, 174);
    // Twin door windows
    ctx.fillStyle = '#1E2A33';
    ctx.fillRect(dx + 10, 86, 26, 70);
    ctx.fillRect(dx + 50, 86, 26, 70);
    ectx.fillStyle = '#DCEEFF';
    ectx.fillRect(dx + 11, 87, 24, 68);
    ectx.fillRect(dx + 51, 87, 24, 68);
    // Subtle crimson DMRC door stripe
    ctx.fillStyle = '#C83232';
    ctx.fillRect(dx + 4, 192, 78, 7);
  }

  // Large flush tinted passenger windows between doors
  const winSpans = [
    [22, 86],
    [216, 108],
    [452, 108],
    [686, 108],
    [920, 82],
  ];
  for (const [wx, ww] of winSpans) {
    ctx.fillStyle = '#1A242D';
    ctx.fillRect(wx, 82, ww, 76);
    // Subtle sky sheen inside glass
    ctx.fillStyle = 'rgba(130,170,200,0.18)';
    ctx.fillRect(wx + 4, 86, ww - 8, 16);
    // Warm/cool bright interior glow at dusk/night
    ectx.fillStyle = '#E8F4FF';
    ectx.fillRect(wx + 4, 86, ww - 8, 68);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

function createTrainDestTexture(text) {
  const w = 512;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#121518';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#FFB338';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -----------------------------------------------------------------------------
// Swept Geometry Helper along a Curve
// -----------------------------------------------------------------------------

function buildSweptProfile(curve, profilePts, segments, uvScaleAlong = 0.04) {
  // profilePts: array of [offsetAcross (+right/-left), heightY] closed or open
  const nProf = profilePts.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  const totalLen = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();

  // Compute cumulative perimeter for clean V mapping
  const vPerim = [0];
  let acc = 0;
  for (let j = 1; j < nProf; j++) {
    const da = profilePts[j][0] - profilePts[j - 1][0];
    const dy = profilePts[j][1] - profilePts[j - 1][1];
    acc += Math.hypot(da, dy);
    vPerim.push(acc);
  }
  const totalPerim = Math.max(acc, 1);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tangent).normalize();
    right.crossVectors(tangent, up).normalize();

    const u = t * totalLen * uvScaleAlong;
    for (let j = 0; j < nProf; j++) {
      const [off, py] = profilePts[j];
      positions.push(p.x + right.x * off, py, p.z + right.z * off);
      uvs.push(u, vPerim[j] / totalPerim);
    }
  }

  for (let i = 0; i < segments; i++) {
    const row0 = i * nProf;
    const row1 = (i + 1) * nProf;
    for (let j = 0; j < nProf - 1; j++) {
      const a = row0 + j;
      const b = row1 + j;
      const c = row1 + j + 1;
      const d = row0 + j + 1;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// -----------------------------------------------------------------------------
// Build Road Avoidance Helper for Viaduct Piers
// -----------------------------------------------------------------------------

function buildRoadSegments(roads) {
  const segs = [];
  if (!Array.isArray(roads)) return segs;
  for (const r of roads) {
    if (!r || !Array.isArray(r.points) || r.points.length < 2) continue;
    // Skip tiny footways/paths for pier avoidance
    if (r.type === 'footway' || r.type === 'path' || r.type === 'cycleway') continue;
    const hw = (r.width || 10) * 0.5;
    for (let i = 1; i < r.points.length; i++) {
      const [x1, z1] = r.points[i - 1];
      const [x2, z2] = r.points[i];
      if (Math.max(Math.abs(x1), Math.abs(z1), Math.abs(x2), Math.abs(z2)) > 1400) continue;
      segs.push([x1, z1, x2, z2, hw]);
    }
  }
  return segs;
}

function isInsideMajorRoad(x, z, segs, pad = 2.5) {
  for (let i = 0; i < segs.length; i++) {
    const [x1, z1, x2, z2, hw] = segs[i];
    if (hw < 6.0) continue; // only avoid major/arterial carriageways
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / lenSq));
    const px = x1 + t * dx;
    const pz = z1 + t * dz;
    const distSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    const thresh = hw + pad;
    if (distSq < thresh * thresh) return true;
  }
  return false;
}

// -----------------------------------------------------------------------------
// Build Curved Vaulted Metro Station
// -----------------------------------------------------------------------------

function createVaultedRoofGeometry(length, width, archRise, segmentsZ = 20) {
  // Smooth barrel arch vault in local space (length along X, span along Z)
  const positions = [];
  const uvs = [];
  const indices = [];
  const halfL = length * 0.5;
  const halfW = width * 0.5;

  const xs = [-halfL, halfL];
  // Use 24 segments along X for clean curvature lighting
  const segX = 16;
  for (let ix = 0; ix <= segX; ix++) {
    const ux = ix / segX;
    const x = -halfL + ux * length;
    for (let iz = 0; iz <= segmentsZ; iz++) {
      const vz = iz / segmentsZ;
      const z = -halfW + vz * width;
      // Parabolic arch (graceful DMRC roof profile)
      const norm = (z / halfW);
      const y = archRise * (1 - norm * norm);
      positions.push(x, y, z);
      uvs.push(ux, vz);
    }
  }

  const stride = segmentsZ + 1;
  for (let ix = 0; ix < segX; ix++) {
    for (let iz = 0; iz < segmentsZ; iz++) {
      const a = ix * stride + iz;
      const b = (ix + 1) * stride + iz;
      const c = (ix + 1) * stride + iz + 1;
      const d = ix * stride + iz + 1;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildHeroStation({
  name,
  pos,
  angleY,
  length,
  width,
  hindi,
  english,
  code,
  isHero,
  sharedMats,
  nightTargets,
}) {
  const station = new THREE.Group();
  station.name = name;
  station.position.set(pos[0], 0, pos[1]);
  station.rotation.y = angleY;

  const halfL = length * 0.5;
  const halfW = width * 0.5;

  // --- 1. Ground-level station plaza apron ---
  const plazaMat = new THREE.MeshStandardMaterial({
    color: '#9C968E',
    roughness: 0.88,
    metalness: 0.02,
  });
  const plazaGeo = new THREE.BoxGeometry(length + 14, 0.24, width + (isHero ? 16 : 8));
  const plaza = new THREE.Mesh(plazaGeo, plazaMat);
  plaza.position.set(0, 0.12, 0);
  plaza.receiveShadow = true;
  station.add(plaza);

  // --- 2. Ground Support Columns (lifting concourse cleanly from y=0) ---
  const colPositionsX = [];
  const colSpacing = isHero ? 15.5 : 18;
  for (let x = -halfL + 8; x <= halfL - 8; x += colSpacing) {
    colPositionsX.push(x);
  }
  const colGeo = new THREE.CylinderGeometry(0.68, 0.78, CONCOURSE_FLOOR_Y + 0.1, 12);
  const plinthGeo = new THREE.BoxGeometry(1.9, 0.55, 1.9);
  for (const cx of colPositionsX) {
    for (const cz of [-halfW + 3.2, 0, halfW - 3.2]) {
      const col = new THREE.Mesh(colGeo, sharedMats.concrete);
      col.position.set(cx, CONCOURSE_FLOOR_Y * 0.5, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      station.add(col);

      const plinth = new THREE.Mesh(plinthGeo, sharedMats.concreteDark);
      plinth.position.set(cx, 0.275, cz);
      plinth.receiveShadow = true;
      station.add(plinth);
    }
  }

  // --- 3. Concourse Level (L1: y = 4.6 .. 8.65) ---
  const concourseW = width - 1.2;
  const concourseH = CONCOURSE_TOP_Y - CONCOURSE_FLOOR_Y;
  const concourseFloorGeo = new THREE.BoxGeometry(length + 1.0, 0.55, concourseW + 1.2);
  const concourseFloor = new THREE.Mesh(concourseFloorGeo, sharedMats.concrete);
  concourseFloor.position.set(0, CONCOURSE_FLOOR_Y, 0);
  concourseFloor.castShadow = true;
  concourseFloor.receiveShadow = true;
  station.add(concourseFloor);

  // Glazed curtain wall box
  const concourseGlassGeo = new THREE.BoxGeometry(length - 1.5, concourseH - 0.6, concourseW);
  const concourseGlass = new THREE.Mesh(concourseGlassGeo, sharedMats.concourseGlass);
  concourseGlass.position.set(0, CONCOURSE_FLOOR_Y + concourseH * 0.5, 0);
  concourseGlass.receiveShadow = true;
  station.add(concourseGlass);

  // Corner & rhythm ACP cladding pilasters
  const acpGeo = new THREE.BoxGeometry(2.6, concourseH + 0.3, concourseW + 0.55);
  for (const px of [-halfL + 1.4, -halfL * 0.34, halfL * 0.34, halfL - 1.4]) {
    const pilaster = new THREE.Mesh(acpGeo, sharedMats.acpCream);
    pilaster.position.set(px, CONCOURSE_FLOOR_Y + concourseH * 0.5, 0);
    pilaster.castShadow = true;
    pilaster.receiveShadow = true;
    station.add(pilaster);
  }

  // --- 4. Signature DMRC Blue Fascia Band & Bilingual Signage ---
  const fasciaH = 1.65;
  const fasciaY = CONCOURSE_TOP_Y + 0.38;
  const fasciaGeo = new THREE.BoxGeometry(length + 2.2, fasciaH, width + 0.6);
  const fascia = new THREE.Mesh(fasciaGeo, sharedMats.dmrcBlue);
  fascia.position.set(0, fasciaY, 0);
  fascia.castShadow = true;
  fascia.receiveShadow = true;
  station.add(fascia);

  // Upper slim silver trim line above fascia
  const trimGeo = new THREE.BoxGeometry(length + 2.6, 0.22, width + 0.85);
  const trim = new THREE.Mesh(trimGeo, sharedMats.steelLight);
  trim.position.set(0, fasciaY + fasciaH * 0.5 + 0.11, 0);
  station.add(trim);

  // Crisp high-res bilingual signage boards on BOTH long sides
  const { map: signMap, emissiveMap: signEmMap } = createStationSignTexture(hindi, english, code);
  const signMat = new THREE.MeshStandardMaterial({
    map: signMap,
    emissive: new THREE.Color('#7EC0FF'),
    emissiveMap: signEmMap,
    emissiveIntensity: 0.35,
    roughness: 0.32,
    metalness: 0.12,
  });
  nightTargets.push({ mat: signMat, day: 0.0, dusk: 0.55, night: 1.45 });

  const signW = isHero ? 26 : 22;
  const signH = 5.4; // generous readable billboard scale above fascia
  const signBoardGeo = new THREE.PlaneGeometry(signW, signH);
  const signFrameGeo = new THREE.BoxGeometry(signW + 0.6, signH + 0.5, 0.45);
  const signOffsetsX = isHero ? [-34, 0, 34] : [0];

  for (const side of [-1, 1]) {
    for (const sx of signOffsetsX) {
      const zPos = side * (halfW + 0.42);
      const board = new THREE.Mesh(signBoardGeo, signMat);
      board.position.set(sx, fasciaY + 0.15, zPos + side * 0.24);
      if (side < 0) board.rotation.y = Math.PI;
      station.add(board);

      // Clean blue backing frame
      if (sx === 0 || isHero) {
        const frame = new THREE.Mesh(signFrameGeo, sharedMats.dmrcBlueDark);
        frame.position.set(sx, fasciaY + 0.15, zPos);
        frame.scale.set(1, 0.46, 1);
        station.add(frame);
        // Fit sign vertically into clean DMRC fascia band proportion
        board.scale.set(1, 0.42, 1);
      }
    }
  }

  // Prominent rooftop/upper-edge hero sign billboards on both sides (Dwarka Sec 10)
  if (isHero) {
    const roofSignGeo = new THREE.BoxGeometry(28, 3.6, 0.55);
    const roofSignFaceGeo = new THREE.PlaneGeometry(27.2, 3.2);
    for (const side of [-1, 1]) {
      const rz = side * (halfW + 0.85);
      const box = new THREE.Mesh(roofSignGeo, sharedMats.dmrcBlueDark);
      box.position.set(0, 14.3, rz);
      box.castShadow = true;
      station.add(box);

      const face = new THREE.Mesh(roofSignFaceGeo, signMat);
      face.position.set(0, 14.3, rz + side * 0.29);
      if (side < 0) face.rotation.y = Math.PI;
      station.add(face);
    }
  }

  // --- 5. Side Platforms (L2: y = 9.65) ---
  const platW = (width - 8.6) * 0.5;
  const platDeckMat = new THREE.MeshStandardMaterial({
    color: '#C7C3BB',
    roughness: 0.78,
    metalness: 0.04,
  });
  const tactileMat = new THREE.MeshStandardMaterial({
    color: '#D9AE38',
    roughness: 0.65,
    metalness: 0.02,
  });
  const edgeLightMat = new THREE.MeshStandardMaterial({
    color: '#FFF6DE',
    emissive: new THREE.Color('#FFE4A8'),
    emissiveIntensity: 0.4,
    roughness: 0.3,
  });
  nightTargets.push({ mat: edgeLightMat, day: 0.05, dusk: 0.8, night: 2.0 });

  for (const side of [-1, 1]) {
    const pz = side * (4.3 + platW * 0.5);
    const platMesh = new THREE.Mesh(new THREE.BoxGeometry(length - 0.5, 0.9, platW), platDeckMat);
    platMesh.position.set(0, PLATFORM_Y - 0.45, pz);
    platMesh.receiveShadow = true;
    platMesh.castShadow = true;
    station.add(platMesh);

    // Outer acoustic low parapet screen along platform edges
    const wallH = 1.9;
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(length - 0.5, wallH, 0.35),
      sharedMats.concrete
    );
    screen.position.set(0, PLATFORM_Y + wallH * 0.5, side * (halfW - 0.3));
    screen.castShadow = true;
    screen.receiveShadow = true;
    station.add(screen);

    // Yellow tactile safety strip along track edge
    const tac = new THREE.Mesh(new THREE.BoxGeometry(length - 2, 0.05, 0.42), tactileMat);
    tac.position.set(0, PLATFORM_Y + 0.025, side * 4.78);
    station.add(tac);

    // Subtle platform edge warning light strip
    const edgeL = new THREE.Mesh(new THREE.BoxGeometry(length - 4, 0.06, 0.14), edgeLightMat);
    edgeL.position.set(0, PLATFORM_Y + 0.02, side * 4.38);
    station.add(edgeL);

    // Platform benches (hero station)
    if (isHero) {
      const benchMat = new THREE.MeshStandardMaterial({
        color: '#8D959C',
        roughness: 0.38,
        metalness: 0.65,
      });
      const benchGeo = new THREE.BoxGeometry(3.2, 0.48, 0.65);
      for (let bx = -42; bx <= 42; bx += 21) {
        const bench = new THREE.Mesh(benchGeo, benchMat);
        bench.position.set(bx, PLATFORM_Y + 0.24, side * (halfW - 2.6));
        bench.castShadow = true;
        station.add(bench);
      }
    }
  }

  // Suspended direction signs inside hero station
  if (isHero) {
    const dirEast = new THREE.MeshStandardMaterial({
      map: createDirectionSignTexture(false, 'Noida Elec. City', 'Vaishali  •  Platform 1'),
      emissive: new THREE.Color('#4B96E8'),
      emissiveIntensity: 0.2,
      roughness: 0.3,
    });
    const dirWest = new THREE.MeshStandardMaterial({
      map: createDirectionSignTexture(true, 'Dwarka Sector 21', 'Airport Exp.  •  Platform 2'),
      emissive: new THREE.Color('#4B96E8'),
      emissiveIntensity: 0.2,
      roughness: 0.3,
    });
    nightTargets.push({ mat: dirEast, day: 0.0, dusk: 0.4, night: 0.9 });
    nightTargets.push({ mat: dirWest, day: 0.0, dusk: 0.4, night: 0.9 });
    const dirGeo = new THREE.BoxGeometry(5.6, 1.35, 0.16);
    for (const dx of [-24, 24]) {
      const s1 = new THREE.Mesh(dirGeo, dirEast);
      s1.position.set(dx, 13.0, -7.2);
      station.add(s1);
      const s2 = new THREE.Mesh(dirGeo, dirWest);
      s2.position.set(dx, 13.0, 7.2);
      station.add(s2);
    }
  }

  // --- 6. Iconic Curved Steel Truss & Translucent Polycarbonate Vaulted Roof ---
  const roofBaseY = 14.0;
  const roofRise = isHero ? 4.4 : 3.4;
  const roofSpanW = width + 2.8;
  const roofLen = length + 5.0;

  // Vaulted polycarbonate/corrugated cladding shell (DoubleSide so inside shows glow!)
  const roofGeo = createVaultedRoofGeometry(roofLen, roofSpanW, roofRise, 22);
  const roofMesh = new THREE.Mesh(roofGeo, sharedMats.roofCladding);
  roofMesh.position.y = roofBaseY;
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  station.add(roofMesh);

  // Curved steel arch truss ribs spanning across the tracks
  const archCount = isHero ? 17 : 11;
  const archPoints = [];
  const halfSpan = roofSpanW * 0.5;
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const z = -halfSpan + t * roofSpanW;
    const n = z / halfSpan;
    const y = roofBaseY + roofRise * (1 - n * n) - 0.18;
    archPoints.push(new THREE.Vector3(0, y, z));
  }
  const archCurve = new THREE.CatmullRomCurve3(archPoints);
  const archTubeGeo = new THREE.TubeGeometry(archCurve, 22, 0.24, 6, false);

  for (let i = 0; i < archCount; i++) {
    const ax = -roofLen * 0.5 + 1.0 + (i / (archCount - 1)) * (roofLen - 2.0);
    const rib = new THREE.Mesh(archTubeGeo, sharedMats.steelTruss);
    rib.position.x = ax;
    rib.castShadow = true;
    station.add(rib);

    // Side eaves steel columns anchoring the arch down to the platform outer wall
    if (i % 2 === 0 || i === archCount - 1) {
      const colH = roofBaseY - PLATFORM_Y + 0.2;
      const eaveColGeo = new THREE.CylinderGeometry(0.22, 0.24, colH, 8);
      for (const side of [-1, 1]) {
        const ec = new THREE.Mesh(eaveColGeo, sharedMats.steelTruss);
        ec.position.set(ax, PLATFORM_Y + colH * 0.5, side * (halfW - 0.25));
        ec.castShadow = true;
        station.add(ec);
      }
    }
  }

  // Longitudinal steel purlin beams & skylight edge girders
  const purlinGeo = new THREE.BoxGeometry(roofLen, 0.28, 0.28);
  for (const frac of [-0.95, -0.58, 0, 0.58, 0.95]) {
    const z = frac * halfSpan;
    const y = roofBaseY + roofRise * (1 - frac * frac) - 0.12;
    const purlin = new THREE.Mesh(purlinGeo, sharedMats.steelTruss);
    purlin.position.set(0, y, z);
    station.add(purlin);
  }

  // Interior linear platform light tubes suspended under the roof
  const tubeMat = new THREE.MeshStandardMaterial({
    color: '#F4FAFF',
    emissive: new THREE.Color('#DCEEFF'),
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  nightTargets.push({ mat: tubeMat, day: 0.0, dusk: 1.0, night: 2.8 });
  const tubeGeo = new THREE.BoxGeometry(length - 8, 0.16, 0.32);
  for (const side of [-1, 1]) {
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    tube.position.set(0, roofBaseY - 0.45, side * 6.8);
    station.add(tube);
  }

  // Subtle station interior PointLights (active mainly at dusk/night)
  if (isHero) {
    for (const lx of [-28, 28]) {
      const pl = new THREE.PointLight('#D4EBFF', 0, 58, 1.6);
      pl.position.set(lx, 12.6, 0);
      station.add(pl);
      nightTargets.push({ light: pl, day: 0, dusk: 16, night: 48 });
    }
  }

  // --- 7. Gate 1 & Gate 2 Stair / Escalator Shafts (exact OSM alignment on hero) ---
  if (isHero) {
    // Real OSM gates lie around along ≈ -44.4m, across ≈ ±12.6m
    const gateDefs = [
      { label: 'GATE 1', along: -44.4, side: 1 },
      { label: 'GATE 2', along: -44.4, side: -1 },
      { label: 'GATE 3', along: 44.4, side: 1 },
      { label: 'GATE 4', along: 44.4, side: -1 },
    ];
    for (const g of gateDefs) {
      const shaft = new THREE.Group();
      const s = g.side;
      // Angled escalator/stairway enclosure projecting out beside the station
      const rampGeo = new THREE.BoxGeometry(11.5, 2.8, 3.8);
      const ramp = new THREE.Mesh(rampGeo, sharedMats.concourseGlass);
      ramp.position.set(g.along, 2.85, s * (halfW + 2.8));
      ramp.rotation.z = g.along < 0 ? 0.34 : -0.34;
      ramp.castShadow = true;
      shaft.add(ramp);

      // Sloped blue-trimmed steel canopy roof over gate entrance
      const canopyGeo = new THREE.BoxGeometry(12.2, 0.32, 4.5);
      const canopy = new THREE.Mesh(canopyGeo, sharedMats.dmrcBlue);
      canopy.position.set(g.along, 4.35, s * (halfW + 2.8));
      canopy.rotation.z = g.along < 0 ? 0.34 : -0.34;
      canopy.castShadow = true;
      shaft.add(canopy);

      // Ground-level glass entry portal kiosk
      const kioskGeo = new THREE.BoxGeometry(5.6, 3.4, 4.4);
      const dirSign = g.along < 0 ? -1 : 1;
      const kiosk = new THREE.Mesh(kioskGeo, sharedMats.acpCream);
      kiosk.position.set(g.along + dirSign * 6.8, 1.7, s * (halfW + 2.8));
      kiosk.castShadow = true;
      kiosk.receiveShadow = true;
      shaft.add(kiosk);

      const portalFascia = new THREE.Mesh(
        new THREE.BoxGeometry(6.0, 0.72, 4.75),
        sharedMats.dmrcBlue
      );
      portalFascia.position.set(g.along + dirSign * 6.8, 3.55, s * (halfW + 2.8));
      shaft.add(portalFascia);

      // Lift core tower flanking main Gates 1 & 2
      if (g.along < 0) {
        const liftGeo = new THREE.BoxGeometry(3.8, 12.2, 3.8);
        const lift = new THREE.Mesh(liftGeo, sharedMats.concourseGlass);
        lift.position.set(g.along - 5.2, 6.1, s * (halfW + 2.2));
        lift.castShadow = true;
        shaft.add(lift);
        const liftCap = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.85, 4.2), sharedMats.dmrcBlue);
        liftCap.position.set(g.along - 5.2, 12.4, s * (halfW + 2.2));
        shaft.add(liftCap);
      }

      station.add(shaft);
    }
  }

  return station;
}

// -----------------------------------------------------------------------------
// Build Articulated 6-Coach Delhi Metro Blue Line Train
// -----------------------------------------------------------------------------

function buildMetroTrain(name, destText, sharedTrainMats, nightTargets) {
  const coachCount = 6;
  const coachLen = 21.0;
  const coachW = 3.12;
  const coachH = 3.65;
  const gap = 0.55;
  const pitch = coachLen + gap;

  const coaches = [];
  const root = new THREE.Group();
  root.name = name;

  const destMat = new THREE.MeshStandardMaterial({
    map: createTrainDestTexture(destText),
    emissive: new THREE.Color('#FFAA28'),
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  nightTargets.push({ mat: destMat, day: 0.35, dusk: 0.85, night: 1.4 });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: '#FFF8E8',
    emissive: new THREE.Color('#FFE8B0'),
    emissiveIntensity: 1.4,
    roughness: 0.1,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: '#FF3B30',
    emissive: new THREE.Color('#E02020'),
    emissiveIntensity: 1.1,
    roughness: 0.15,
  });
  nightTargets.push({ mat: headlightMat, day: 0.6, dusk: 1.8, night: 3.2 });
  nightTargets.push({ mat: taillightMat, day: 0.4, dusk: 1.3, night: 2.4 });

  const bodyGeo = new THREE.BoxGeometry(coachLen, coachH, coachW);
  const skirtGeo = new THREE.BoxGeometry(coachLen - 0.6, 0.55, coachW - 0.22);
  const roofPodGeo = new THREE.BoxGeometry(3.8, 0.38, 1.9);
  const bellowGeo = new THREE.BoxGeometry(gap + 0.25, coachH - 0.55, coachW - 0.42);
  const noseGeo = new THREE.BoxGeometry(1.5, coachH - 0.22, coachW - 0.08);

  for (let i = 0; i < coachCount; i++) {
    const cg = new THREE.Group();
    cg.name = `${name}_Coach${i + 1}`;

    // Main coach shell (sides carry brushed steel + blue stripe + emissive windows)
    const bodyMats = [
      sharedTrainMats.end,
      sharedTrainMats.end,
      sharedTrainMats.roof,
      sharedTrainMats.under,
      sharedTrainMats.side,
      sharedTrainMats.side,
    ];
    const body = new THREE.Mesh(bodyGeo, bodyMats);
    body.position.y = coachH * 0.5 + 0.62;
    body.castShadow = true;
    body.receiveShadow = true;
    cg.add(body);

    // Undercarriage bogie skirt
    const skirt = new THREE.Mesh(skirtGeo, sharedTrainMats.under);
    skirt.position.y = 0.36;
    cg.add(skirt);

    // Dual rooftop AC pods
    for (const ax of [-5.2, 5.2]) {
      const pod = new THREE.Mesh(roofPodGeo, sharedTrainMats.roofPod);
      pod.position.set(ax, coachH + 0.78, 0);
      cg.add(pod);
    }

    // Pantograph frame on coaches 2 and 5
    if (i === 1 || i === 4) {
      const pantoBase = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 0.14, 1.4),
        sharedTrainMats.under
      );
      pantoBase.position.y = coachH + 0.69;
      cg.add(pantoBase);
      const pantoBar = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.08, 1.9),
        sharedTrainMats.under
      );
      pantoBar.position.y = coachH + 1.38;
      cg.add(pantoBar);
    }

    // Inter-coach rubber gangway bellows (behind coaches 0..4)
    if (i < coachCount - 1) {
      const bellow = new THREE.Mesh(bellowGeo, sharedTrainMats.bellow);
      bellow.position.set(-pitch * 0.5, coachH * 0.5 + 0.6, 0);
      cg.add(bellow);
    }

    // Front driver cab (coach 0, facing +X)
    if (i === 0) {
      const nose = new THREE.Mesh(noseGeo, sharedTrainMats.end);
      nose.position.set(coachLen * 0.5 + 0.55, coachH * 0.5 + 0.56, 0);
      nose.castShadow = true;
      cg.add(nose);

      // Sloped dark windshield
      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 1.32, coachW - 0.38),
        sharedTrainMats.windshield
      );
      glass.position.set(coachLen * 0.5 + 1.24, coachH * 0.65 + 0.58, 0);
      glass.rotation.z = 0.14;
      cg.add(glass);

      // Blue nose livery band
      const blueBand = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.36, coachW - 0.06),
        sharedTrainMats.dmrcBlue
      );
      blueBand.position.set(coachLen * 0.5 + 1.24, 1.72, 0);
      cg.add(blueBand);

      // Amber destination matrix above windshield
      const dest = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 0.34), destMat);
      dest.position.set(coachLen * 0.5 + 1.28, 3.68, 0);
      dest.rotation.y = Math.PI * 0.5;
      cg.add(dest);

      // Twin LED headlights
      const hlGeo = new THREE.BoxGeometry(0.14, 0.22, 0.42);
      for (const hz of [-0.95, 0.95]) {
        const hl = new THREE.Mesh(hlGeo, headlightMat);
        hl.position.set(coachLen * 0.5 + 1.28, 1.15, hz);
        cg.add(hl);
      }
    }

    // Rear cab (coach 5, facing -X)
    if (i === coachCount - 1) {
      const nose = new THREE.Mesh(noseGeo, sharedTrainMats.end);
      nose.position.set(-coachLen * 0.5 - 0.55, coachH * 0.5 + 0.56, 0);
      cg.add(nose);

      const glass = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 1.32, coachW - 0.38),
        sharedTrainMats.windshield
      );
      glass.position.set(-coachLen * 0.5 - 1.24, coachH * 0.65 + 0.58, 0);
      glass.rotation.z = -0.14;
      cg.add(glass);

      const tlGeo = new THREE.BoxGeometry(0.14, 0.2, 0.38);
      for (const tz of [-0.95, 0.95]) {
        const tl = new THREE.Mesh(tlGeo, taillightMat);
        tl.position.set(-coachLen * 0.5 - 1.28, 1.15, tz);
        cg.add(tl);
      }
    }

    root.add(cg);
    coaches.push(cg);
  }

  return { root, coaches, pitch };
}

// -----------------------------------------------------------------------------
// Main Export: buildMetro(osmData, ctx)
// -----------------------------------------------------------------------------

export function buildMetro(osmData) {
  const group = new THREE.Group();
  group.name = 'DelhiMetroBlueLine';

  const nightTargets = [];

  const tracks = osmData?.metro?.tracks || [];
  if (tracks.length < 2) {
    return { group, update() {} };
  }

  // Convert OSM track arrays to Vector3 curves (at rail level)
  const rawT0 = tracks[0].points.map(([x, z]) => new THREE.Vector3(x, RAIL_TOP_Y, z));
  const rawT1 = tracks[1].points.map(([x, z]) => new THREE.Vector3(x, RAIL_TOP_Y, z));

  const track0Curve = new THREE.CatmullRomCurve3(rawT0, false, 'centripetal', 0.25);
  const track1Curve = new THREE.CatmullRomCurve3(rawT1, false, 'centripetal', 0.25);

  // Build unified centerline curve between both parallel tracks
  const centerCount = 96;
  const centerPts = [];
  for (let i = 0; i <= centerCount; i++) {
    const t = i / centerCount;
    const p0 = track0Curve.getPointAt(t);
    const p1 = track1Curve.getPointAt(1 - t);
    centerPts.push(new THREE.Vector3((p0.x + p1.x) * 0.5, DECK_TOP_Y, (p0.z + p1.z) * 0.5));
  }
  const centerCurve = new THREE.CatmullRomCurve3(centerPts, false, 'centripetal', 0.25);
  const centerLen = centerCurve.getLength();

  // Compute exact track tangents at Dwarka Sector 10 and Sector 11
  function getNearestTrackAngle(targetXZ) {
    let bestT = 0.25;
    let bestD = Infinity;
    for (let i = 0; i <= 400; i++) {
      const t = i / 400;
      const p = centerCurve.getPointAt(t);
      const d = (p.x - targetXZ[0]) ** 2 + (p.z - targetXZ[1]) ** 2;
      if (d < bestD) {
        bestD = d;
        bestT = t;
      }
    }
    const tan = centerCurve.getTangentAt(bestT);
    return {
      t: bestT,
      distAlong: bestT * centerLen,
      // Rotate local +X to match (tan.x, tan.z)
      angleY: -Math.atan2(tan.z, tan.x),
    };
  }

  const s10Info = getNearestTrackAngle(S10_POS);
  const s11Info = getNearestTrackAngle(S11_POS);

  // Find station arc-length on each individual track curve for smooth deceleration
  function findStationU(curve, targetXZ) {
    let bestU = 0.3;
    let bestD = Infinity;
    for (let i = 0; i <= 400; i++) {
      const u = i / 400;
      const p = curve.getPointAt(u);
      const d = (p.x - targetXZ[0]) ** 2 + (p.z - targetXZ[1]) ** 2;
      if (d < bestD) {
        bestD = d;
        bestU = u;
      }
    }
    return bestU;
  }
  const t0S10U = findStationU(track0Curve, S10_POS);
  const t1S10U = findStationU(track1Curve, S10_POS);

  // --- Shared PBR Materials ---
  const concreteTex = createConcreteTexture();
  const concourseTex = createConcourseGlassTexture();
  const roofTex = createRoofPanelTexture();
  const trainSideTex = createTrainSideTexture();

  const sharedMats = {
    concrete: new THREE.MeshStandardMaterial({
      name: 'MetroConcrete',
      map: concreteTex,
      color: '#CCC6BA',
      roughness: 0.86,
      metalness: 0.02,
    }),
    concreteDark: new THREE.MeshStandardMaterial({
      name: 'MetroConcreteDark',
      color: '#958E83',
      roughness: 0.90,
      metalness: 0.02,
    }),
    dmrcBlue: new THREE.MeshStandardMaterial({
      name: 'DMRCBlueFascia',
      color: '#004B9B',
      emissive: new THREE.Color('#0C4B94'),
      emissiveIntensity: 0.12,
      roughness: 0.38,
      metalness: 0.18,
    }),
    dmrcBlueDark: new THREE.MeshStandardMaterial({
      name: 'DMRCBlueDark',
      color: '#003670',
      roughness: 0.42,
      metalness: 0.22,
    }),
    steelTruss: new THREE.MeshStandardMaterial({
      name: 'MetroSteelTruss',
      color: '#A4AAB0',
      roughness: 0.36,
      metalness: 0.62,
    }),
    steelLight: new THREE.MeshStandardMaterial({
      name: 'MetroSteelLight',
      color: '#CBD1D6',
      roughness: 0.32,
      metalness: 0.58,
    }),
    acpCream: new THREE.MeshStandardMaterial({
      name: 'MetroACPCream',
      color: '#D4D2CC',
      roughness: 0.45,
      metalness: 0.25,
    }),
    concourseGlass: new THREE.MeshStandardMaterial({
      name: 'MetroConcourseGlass',
      map: concourseTex.map,
      emissive: new THREE.Color('#FFE4B8'),
      emissiveMap: concourseTex.emissiveMap,
      emissiveIntensity: 0.30,
      roughness: 0.14,
      metalness: 0.35,
    }),
    roofCladding: new THREE.MeshStandardMaterial({
      name: 'MetroRoofCladding',
      map: roofTex.map,
      emissive: new THREE.Color('#B5DCFF'),
      emissiveMap: roofTex.emissiveMap,
      emissiveIntensity: 0.20,
      roughness: 0.34,
      metalness: 0.28,
      side: THREE.DoubleSide,
    }),
  };

  nightTargets.push({ mat: sharedMats.dmrcBlue, day: 0.0, dusk: 0.22, night: 0.48 });
  nightTargets.push({ mat: sharedMats.concourseGlass, day: 0.0, dusk: 0.62, night: 1.35 });
  nightTargets.push({ mat: sharedMats.roofCladding, day: 0.0, dusk: 0.42, night: 1.05 });

  // =========================================================================
  // 1. ELEVATED PRECAST CONCRETE VIADUCT (Swept U-Girder + Parapets)
  // =========================================================================
  const viaductGroup = new THREE.Group();
  viaductGroup.name = 'MetroViaduct';

  const sweepSegs = 220;
  // Closed cross-section profile of Delhi Metro double-track box girder + deck + parapet walls
  const deckProfile = [
    [-2.75, 6.95], // bottom-left girder soffit
    [2.75, 6.95],  // bottom-right girder soffit
    [4.45, 8.45],  // flared wing right
    [5.15, 8.45],  // slab edge right
    [5.35, 10.25], // parapet outer top right
    [4.88, 10.25], // parapet inner top right
    [4.68, 8.95],  // inner deck right
    [-4.68, 8.95], // inner deck left
    [-4.88, 10.25],// parapet inner top left
    [-5.35, 10.25],// parapet outer top left
    [-5.15, 8.45], // slab edge left
    [-4.45, 8.45], // flared wing left
    [-2.75, 6.95], // close loop
  ];
  const deckGeo = buildSweptProfile(centerCurve, deckProfile, sweepSegs, 0.025);
  const deckMesh = new THREE.Mesh(deckGeo, sharedMats.concrete);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  viaductGroup.add(deckMesh);

  // Signature DMRC Blue horizontal trim stripes along both exterior parapet walls
  const stripeRight = buildSweptProfile(
    centerCurve,
    [
      [5.31, 9.45],
      [5.37, 9.45],
      [5.39, 9.92],
      [5.33, 9.92],
    ],
    sweepSegs,
    0.02
  );
  const stripeLeft = buildSweptProfile(
    centerCurve,
    [
      [-5.33, 9.92],
      [-5.39, 9.92],
      [-5.37, 9.45],
      [-5.31, 9.45],
    ],
    sweepSegs,
    0.02
  );
  viaductGroup.add(new THREE.Mesh(stripeRight, sharedMats.dmrcBlue));
  viaductGroup.add(new THREE.Mesh(stripeLeft, sharedMats.dmrcBlue));

  // Broad-gauge steel rails (1.676m gauge) on both tracks
  const railMat = new THREE.MeshStandardMaterial({
    color: '#6E747C',
    roughness: 0.35,
    metalness: 0.85,
  });
  const halfGauge = 0.838;
  for (const tc of [track0Curve, track1Curve]) {
    for (const side of [-1, 1]) {
      const off = side * halfGauge;
      const railGeo = buildSweptProfile(
        tc,
        [
          [off - 0.06, RAIL_TOP_Y - 0.14],
          [off + 0.06, RAIL_TOP_Y - 0.14],
          [off + 0.05, RAIL_TOP_Y],
          [off - 0.05, RAIL_TOP_Y],
        ],
        180,
        0.04
      );
      viaductGroup.add(new THREE.Mesh(railGeo, railMat));
    }
  }

  // Instanced concrete sleepers within main visual corridor (fast & crisp)
  const sleeperGeo = new THREE.BoxGeometry(2.55, 0.12, 0.24);
  const sleeperMatrices = [];
  const dummy = new THREE.Object3D();
  const tmpTan = new THREE.Vector3();
  for (const tc of [track0Curve, track1Curve]) {
    const tLen = tc.getLength();
    const step = 2.6;
    for (let d = 0; d < tLen; d += step) {
      const p = tc.getPointAt(d / tLen);
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 1100) continue;
      tc.getTangentAt(d / tLen, tmpTan);
      dummy.position.set(p.x, DECK_TOP_Y + 0.06, p.z);
      dummy.rotation.set(0, -Math.atan2(tmpTan.z, tmpTan.x) + Math.PI * 0.5, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      sleeperMatrices.push(dummy.matrix.clone());
    }
  }
  if (sleeperMatrices.length > 0) {
    const sleepers = new THREE.InstancedMesh(
      sleeperGeo,
      sharedMats.concreteDark,
      sleeperMatrices.length
    );
    sleeperMatrices.forEach((m, i) => sleepers.setMatrixAt(i, m));
    sleepers.instanceMatrix.needsUpdate = true;
    sleepers.receiveShadow = true;
    viaductGroup.add(sleepers);
  }

  // =========================================================================
  // 2. FLARED CONCRETE PIERS & HAMMERHEAD PIER CAPS (InstancedMesh)
  // =========================================================================
  const roadSegs = buildRoadSegments(osmData?.roads);
  const pierMatrices = [];
  const capMatrices = [];
  const plinthMatrices = [];
  const mastMatrices = [];
  const portalBarMatrices = [];

  const pierStep = 26.5;
  let mastCounter = 0;
  for (let d = 14; d < centerLen - 14; d += pierStep) {
    const u = d / centerLen;
    const p = centerCurve.getPointAt(u);
    centerCurve.getTangentAt(u, tmpTan);
    const ry = -Math.atan2(tmpTan.z, tmpTan.x);

    // Skip piers inside Dwarka Sector 10 & Sector 11 station boxes
    const distS10 = Math.hypot(p.x - S10_POS[0], p.z - S10_POS[1]);
    const distS11 = Math.hypot(p.x - S11_POS[0], p.z - S11_POS[1]);
    const inStation = distS10 < 64 || distS11 < 56;

    if (!inStation) {
      let px = p.x;
      let pz = p.z;
      // Nudge slightly forward/back if sitting directly on a major carriageway center
      if (isInsideMajorRoad(px, pz, roadSegs, 3.0)) {
        const altU = Math.min(0.99, (d + 11) / centerLen);
        const ap = centerCurve.getPointAt(altU);
        if (!isInsideMajorRoad(ap.x, ap.z, roadSegs, 2.5)) {
          px = ap.x;
          pz = ap.z;
        } else {
          // Skip pier to maintain clean road span
          continue;
        }
      }

      dummy.position.set(px, 3.05, pz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pierMatrices.push(dummy.matrix.clone());

      dummy.position.set(px, 6.45, pz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      capMatrices.push(dummy.matrix.clone());

      dummy.position.set(px, 0.3, pz);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      plinthMatrices.push(dummy.matrix.clone());
    }

    // Overhead 25kV catenary H-frame portals every ~53m outside stations
    mastCounter++;
    if (!inStation && mastCounter % 2 === 0 && Math.max(Math.abs(p.x), Math.abs(p.z)) < 1250) {
      const rx = -tmpTan.z;
      const rz = tmpTan.x;
      for (const side of [-1, 1]) {
        dummy.position.set(p.x + rx * side * 4.9, 12.6, p.z + rz * side * 4.9);
        dummy.rotation.set(0, ry, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mastMatrices.push(dummy.matrix.clone());
      }
      dummy.position.set(p.x, 14.95, p.z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      portalBarMatrices.push(dummy.matrix.clone());
    }
  }

  const pierShaftGeo = new THREE.CylinderGeometry(1.02, 1.12, 6.1, 14);
  const pierCapGeo = new THREE.BoxGeometry(2.6, 1.15, 6.4);
  const pierPlinthGeo = new THREE.CylinderGeometry(1.45, 1.58, 0.6, 8);

  if (pierMatrices.length > 0) {
    const piers = new THREE.InstancedMesh(pierShaftGeo, sharedMats.concrete, pierMatrices.length);
    const caps = new THREE.InstancedMesh(pierCapGeo, sharedMats.concrete, capMatrices.length);
    const plinths = new THREE.InstancedMesh(
      pierPlinthGeo,
      sharedMats.concreteDark,
      plinthMatrices.length
    );
    pierMatrices.forEach((m, i) => piers.setMatrixAt(i, m));
    capMatrices.forEach((m, i) => caps.setMatrixAt(i, m));
    plinthMatrices.forEach((m, i) => plinths.setMatrixAt(i, m));
    piers.castShadow = true;
    piers.receiveShadow = true;
    caps.castShadow = true;
    caps.receiveShadow = true;
    plinths.receiveShadow = true;
    viaductGroup.add(piers, caps, plinths);
  }

  if (mastMatrices.length > 0) {
    const mastGeo = new THREE.BoxGeometry(0.24, 5.2, 0.24);
    const barGeo = new THREE.BoxGeometry(0.22, 0.26, 10.2);
    const masts = new THREE.InstancedMesh(mastGeo, sharedMats.steelTruss, mastMatrices.length);
    const bars = new THREE.InstancedMesh(barGeo, sharedMats.steelTruss, portalBarMatrices.length);
    mastMatrices.forEach((m, i) => masts.setMatrixAt(i, m));
    portalBarMatrices.forEach((m, i) => bars.setMatrixAt(i, m));
    viaductGroup.add(masts, bars);
  }

  group.add(viaductGroup);

  // =========================================================================
  // 3. HERO DWARKA SECTOR 10 METRO STATION & SECTOR 11 PAVILION
  // =========================================================================
  const heroStation = buildHeroStation({
    name: 'DwarkaSector10Station',
    pos: S10_POS,
    angleY: s10Info.angleY,
    length: 124,
    width: 24.4,
    hindi: 'द्वारका सेक्टर-10',
    english: 'DWARKA SECTOR-10',
    code: 'DST',
    isHero: true,
    sharedMats,
    nightTargets,
  });
  group.add(heroStation);

  const sec11Station = buildHeroStation({
    name: 'DwarkaSector11Station',
    pos: S11_POS,
    angleY: s11Info.angleY,
    length: 108,
    width: 21.8,
    hindi: 'द्वारका सेक्टर-11',
    english: 'DWARKA SECTOR-11',
    code: 'DS11',
    isHero: false,
    sharedMats,
    nightTargets,
  });
  group.add(sec11Station);

  // =========================================================================
  // 4. ANIMATED 6-COACH DELHI METRO BLUE LINE TRAINS
  // =========================================================================
  const sharedTrainMats = {
    side: new THREE.MeshStandardMaterial({
      map: trainSideTex.map,
      emissive: new THREE.Color('#DCEEFF'),
      emissiveMap: trainSideTex.emissiveMap,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.72,
    }),
    end: new THREE.MeshStandardMaterial({
      color: '#C7CDD4',
      roughness: 0.26,
      metalness: 0.78,
    }),
    roof: new THREE.MeshStandardMaterial({
      color: '#B6BDC4',
      roughness: 0.42,
      metalness: 0.55,
    }),
    roofPod: new THREE.MeshStandardMaterial({
      color: '#9DA4AC',
      roughness: 0.48,
      metalness: 0.45,
    }),
    under: new THREE.MeshStandardMaterial({
      color: '#2B2F35',
      roughness: 0.75,
      metalness: 0.3,
    }),
    bellow: new THREE.MeshStandardMaterial({
      color: '#22262C',
      roughness: 0.9,
      metalness: 0.1,
    }),
    windshield: new THREE.MeshStandardMaterial({
      color: '#18222B',
      roughness: 0.08,
      metalness: 0.45,
    }),
    dmrcBlue: sharedMats.dmrcBlue,
  };
  nightTargets.push({ mat: sharedTrainMats.side, day: 0.05, dusk: 0.65, night: 1.55 });

  // Train A on Track 0 (Eastbound / Southbound -> Noida Elec. City)
  const trainA = buildMetroTrain(
    'BlueLineTrain_Eastbound',
    'NOIDA ELEC CITY',
    sharedTrainMats,
    nightTargets
  );
  group.add(trainA.root);

  // Train B on Track 1 (Westbound / Northbound -> Dwarka Sec-21)
  const trainB = buildMetroTrain(
    'BlueLineTrain_Westbound',
    'DWARKA SEC-21',
    sharedTrainMats,
    nightTargets
  );
  group.add(trainB.root);

  const t0Len = track0Curve.getLength();
  const t1Len = track1Curve.getLength();

  // Keep trains operating smoothly inside visible corridor spanning Sector 11 -> Sector 10 -> South curve
  const t0MinD = 420;
  const t0MaxD = Math.min(t0Len - 220, 2600);
  const t1MinD = t1Len - 2600;
  const t1MaxD = t1Len - 420;

  // Start Train A right as it approaches Dwarka Sector 10 so initial frame looks iconic!
  let trainADist = t0S10U * t0Len - 45;
  let trainBDist = t1S10U * t1Len + 115;

  function placeArticulatedTrain(train, curve, totalLen, leadDist) {
    const pos = new THREE.Vector3();
    const tan = new THREE.Vector3();
    for (let i = 0; i < train.coaches.length; i++) {
      const d = Math.max(2, Math.min(totalLen - 2, leadDist - i * train.pitch));
      const u = d / totalLen;
      curve.getPointAt(u, pos);
      curve.getTangentAt(u, tan);
      const cg = train.coaches[i];
      cg.position.set(pos.x, RAIL_TOP_Y + 0.04, pos.z);
      cg.rotation.set(0, -Math.atan2(tan.z, tan.x), 0);
    }
  }

  // Initial placement
  placeArticulatedTrain(trainA, track0Curve, t0Len, trainADist);
  placeArticulatedTrain(trainB, track1Curve, t1Len, trainBDist);

  // Smooth station deceleration curve (slows gently inside Dwarka Sector 10 without freezing)
  function computeSpeed(currentD, totalLen, stationU) {
    const cruise = 22.0; // m/s (~79 km/h)
    const minSpeed = 4.5; // gentle glide through platform
    const stationD = stationU * totalLen;
    const delta = Math.abs(currentD - stationD);
    if (delta > 180) return cruise;
    const k = delta / 180;
    const smooth = k * k * (3 - 2 * k);
    return minSpeed + (cruise - minSpeed) * smooth;
  }

  let lastNightAmount = -1;

  function applyLighting(nightAmount) {
    const n = Math.max(0, Math.min(1, nightAmount ?? 0.35));
    // Smooth interpolation: day (0) -> dusk (0.5) -> night (1.0)
    for (let i = 0; i < nightTargets.length; i++) {
      const t = nightTargets[i];
      let val;
      if (n <= 0.5) {
        const k = n / 0.5;
        val = t.day + (t.dusk - t.day) * k;
      } else {
        const k = (n - 0.5) / 0.5;
        val = t.dusk + (t.night - t.dusk) * k;
      }
      if (t.mat) t.mat.emissiveIntensity = val;
      if (t.light) t.light.intensity = val;
    }
  }

  applyLighting(0.35);

  return {
    group,
    update(dt, _elapsed, lightingState) {
      // Update articulated train motion
      const vA = computeSpeed(trainADist, t0Len, t0S10U);
      const vB = computeSpeed(trainBDist, t1Len, t1S10U);
      trainADist += vA * dt;
      trainBDist += vB * dt;

      if (trainADist > t0MaxD) trainADist = t0MinD;
      if (trainBDist > t1MaxD) trainBDist = t1MinD;

      placeArticulatedTrain(trainA, track0Curve, t0Len, trainADist);
      placeArticulatedTrain(trainB, track1Curve, t1Len, trainBDist);

      // Update dusk/night emissives & platform lights only when changed meaningfully
      const nAmt = lightingState?.nightAmount ?? 0.35;
      if (Math.abs(nAmt - lastNightAmount) > 0.005) {
        lastNightAmount = nAmt;
        applyLighting(nAmt);
      }
    },
  };
}
