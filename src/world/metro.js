import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Hero Delhi Metro Blue Line, Photo-Matched Dwarka Sector 10 Metro Station,
 * Packed Metro Parking Lot & Dwarka Sector 11 Pavilion
 *
 * Visual ground-truth matched to real Wikimedia photography (`metro_station.jpg`)
 * and Zoom-17 Esri satellite imagery (`SAT_Z17_GRID.jpg`):
 *  - Pale seafoam-cyan (#8EC6CF) 3-part curved barrel vault roof with slate-grey (#52646D)
 *    3D structural arch ribs every ~8m, stepped raised central span (+1.2m), and 4 ridge skylight monitors
 *  - Monumental crisp cream (#EDE9DF) central portal box on BOTH long facades with 11 real 3D recessed
 *    vertical dark-glass bay windows, 3D cream piers & horizontal transoms, and centered cream lintel sign:
 *    `द्वारका सेक्टर 10` [Red DMRC Roundel] `Dwarka Sector 10`
 *  - Dark charcoal-slate (#3F4950) concourse side wings over cream ground plinths, covered Gates 1–4
 *    escalator/stair shafts, illuminated platforms, tactile strips, benches & direction signs
 *  - Packed SW Metro Parking Lot (~180 instanced beveled low-poly Delhi cars in 4 parallel rows,
 *    ~100 instanced two-wheelers, median planter curbs, entry toll booth with animated boom barrier,
 *    floodlight poles) + drop-off curb queue of green-yellow CNG autos & blue e-rickshaws
 *  - Elevated precast concrete U-girder viaduct, chamfered flared piers, broad-gauge rails,
 *    instanced sleepers & 25kV catenary portals, and 2 animated 6-coach stainless-steel Blue Line trains
 */

// Shared vertical constants (meters, +Y up)
const DECK_TOP_Y = 8.95;
const RAIL_TOP_Y = 9.24;
const PLATFORM_Y = 9.65;
const CONCOURSE_FLOOR_Y = 4.6;
const CONCOURSE_TOP_Y = 9.45;

// Real OSM station centers
const S10_DEFAULT_POS = [-18.9, 362.2];
const S11_DEFAULT_POS = [-810.0, -241.2];

// -----------------------------------------------------------------------------
// Deterministic Hash & Geometry Merging Utilities
// -----------------------------------------------------------------------------

function hash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

/**
 * Normalizes a BufferGeometry (non-indexed, position + normal + uv only)
 * and bakes an optional transform so mergeGeometries() never fails.
 */
function prepGeo(geo, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  if (
    tx !== 0 ||
    ty !== 0 ||
    tz !== 0 ||
    rx !== 0 ||
    ry !== 0 ||
    rz !== 0 ||
    sx !== 1 ||
    sy !== 1 ||
    sz !== 1
  ) {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    m.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m);
  }
  return g;
}

function safeMerge(geos) {
  if (!geos || geos.length === 0) return null;
  if (geos.length === 1) return geos[0];
  const merged = mergeGeometries(geos, false);
  for (let i = 0; i < geos.length; i++) geos[i].dispose();
  return merged;
}

function addBoxToList(list, w, h, d, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0) {
  const b = new THREE.BoxGeometry(w, h, d);
  list.push(prepGeo(b, tx, ty, tz, rx, ry, rz));
  b.dispose();
}

// -----------------------------------------------------------------------------
// Procedural CanvasTexture Generators
// -----------------------------------------------------------------------------

function createConcreteTexture() {
  const canvas = makeCanvas(512, 512);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const w = 512;
  const h = 512;

  ctx.fillStyle = '#C4BEB2';
  ctx.fillRect(0, 0, w, h);

  // Subtle Delhi weathering blotches
  for (let i = 0; i < 360; i++) {
    const x = hash2(i, 1.3) * w;
    const y = hash2(i, 4.7) * h;
    const r = 10 + hash2(i, 9.1) * 40;
    ctx.fillStyle = hash2(i, 2.9) > 0.5 ? 'rgba(225,219,208,0.08)' : 'rgba(115,109,99,0.06)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Precast segment joints
  ctx.strokeStyle = 'rgba(85, 80, 72, 0.22)';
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

  // Fine aggregate grain
  for (let i = 0; i < 1800; i++) {
    const x = Math.floor(hash2(i, 12.1) * w);
    const y = Math.floor(hash2(i, 15.6) * h);
    ctx.fillStyle = hash2(i, 18.2) > 0.5 ? 'rgba(255,252,244,0.06)' : 'rgba(62,58,50,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCreamPortalTexture() {
  const canvas = makeCanvas(512, 512);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const w = 512;
  const h = 512;

  // Crisp warm cream architectural stucco/ACP (#EDE9DF)
  ctx.fillStyle = '#EDE9DF';
  ctx.fillRect(0, 0, w, h);

  // Subtle architectural panel grid
  ctx.strokeStyle = 'rgba(155, 148, 134, 0.22)';
  ctx.lineWidth = 2;
  for (let y = 0; y < h; y += 64) {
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

  // Soft tonal variation across panels
  for (let gy = 0; gy < 8; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const v = hash2(gx + 3.1, gy + 7.7);
      ctx.fillStyle = v > 0.5 ? 'rgba(255,253,246,0.08)' : 'rgba(180,172,158,0.06)';
      ctx.fillRect(gx * 128 + 2, gy * 64 + 2, 124, 60);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createSeafoamRoofTexture() {
  const canvas = makeCanvas(512, 256);
  const emCanvas = makeCanvas(512, 256);
  if (!canvas || !emCanvas) return { map: null, emissiveMap: null };

  const ctx = canvas.getContext('2d');
  const ectx = emCanvas.getContext('2d');
  const w = 512;
  const h = 256;

  // Authentic pale seafoam-cyan metallic-polycarbonate roof (#8EC6CF) from metro_station.jpg
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#85BFC9');
  grad.addColorStop(0.5, '#96CDD6');
  grad.addColorStop(1, '#85BFC9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Fine standing-seam standing ribs along the vault curve
  ctx.fillStyle = 'rgba(66, 98, 108, 0.16)';
  for (let x = 0; x < w; x += 16) {
    ctx.fillRect(x, 0, 2, h);
  }
  ctx.fillStyle = 'rgba(230, 248, 252, 0.18)';
  for (let x = 2; x < w; x += 16) {
    ctx.fillRect(x, 0, 2, h);
  }

  // Subtle horizontal purlin lap lines
  ctx.fillStyle = 'rgba(72, 104, 114, 0.20)';
  for (let y = 32; y < h; y += 64) {
    ctx.fillRect(0, y, w, 2);
  }

  // Soft translucent interior skylight band glow at dusk/night
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);
  const egrad = ectx.createLinearGradient(0, 0, 0, h);
  egrad.addColorStop(0, '#0C1A20');
  egrad.addColorStop(0.25, '#3E7A8C');
  egrad.addColorStop(0.5, '#72B8CC');
  egrad.addColorStop(0.75, '#3E7A8C');
  egrad.addColorStop(1, '#0C1A20');
  ectx.fillStyle = egrad;
  ectx.fillRect(0, 0, w, h);

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.repeat.set(4, 1);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

function createPortalGlassTexture() {
  const canvas = makeCanvas(512, 512);
  const emCanvas = makeCanvas(512, 512);
  if (!canvas || !emCanvas) return { map: null, emissiveMap: null };

  const ctx = canvas.getContext('2d');
  const ectx = emCanvas.getContext('2d');
  const w = 512;
  const h = 512;

  // Deep reflective dark blue-teal architectural glass
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#2C4959');
  grad.addColorStop(0.32, '#1E3440');
  grad.addColorStop(0.68, '#28414F');
  grad.addColorStop(1, '#16242D');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Diagonal subtle sky reflection sheen
  const sheen = ctx.createLinearGradient(0, 0, w * 0.8, h * 0.6);
  sheen.addColorStop(0, 'rgba(185, 224, 238, 0.22)');
  sheen.addColorStop(0.45, 'rgba(140, 190, 210, 0.06)');
  sheen.addColorStop(1, 'rgba(185, 224, 238, 0.14)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // Faint dark interior slab line behind glass
  ctx.fillStyle = 'rgba(12, 18, 22, 0.45)';
  ctx.fillRect(0, h * 0.48, w, 24);
  ctx.fillRect(0, h * 0.76, w, 16);

  // Warm interior architectural concourse glow for dusk/night
  ectx.fillStyle = '#080C10';
  ectx.fillRect(0, 0, w, h);

  // Upper concourse warm ceiling wash & mid-level hall glow
  const upperGlow = ectx.createLinearGradient(0, 24, 0, h * 0.46);
  upperGlow.addColorStop(0, '#FFF1D2');
  upperGlow.addColorStop(0.35, '#FFD38A');
  upperGlow.addColorStop(1, '#8C6234');
  ectx.fillStyle = upperGlow;
  ectx.fillRect(10, 26, w - 20, h * 0.42);

  const lowerGlow = ectx.createLinearGradient(0, h * 0.54, 0, h - 18);
  lowerGlow.addColorStop(0, '#FFE8BD');
  lowerGlow.addColorStop(0.45, '#F2B86A');
  lowerGlow.addColorStop(1, '#7A542B');
  ectx.fillStyle = lowerGlow;
  ectx.fillRect(10, h * 0.54, w - 20, h * 0.40);

  // Fine interior aluminium sub-mullion grid
  ctx.fillStyle = 'rgba(195, 206, 212, 0.35)';
  ectx.fillStyle = '#000000';
  for (let x = 0; x <= w; x += 128) {
    ctx.fillRect(x - 2, 0, 4, h);
    ectx.fillRect(x - 3, 0, 6, h);
  }
  for (let y = 0; y <= h; y += 128) {
    ctx.fillRect(0, y - 2, w, 4);
    ectx.fillRect(0, y - 3, w, 6);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.repeat.set(3, 1);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.repeat.set(3, 1);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

/**
 * Exact photo-matched Dwarka Sector 10 cream lintel sign:
 * `द्वारका सेक्टर 10`  [Red DMRC Roundel]  `Dwarka Sector 10`
 * Dark slate/navy lettering directly on crisp cream facade (#EDE9DF),
 * softly backlit at dusk/night.
 */
function createCreamLintelSignTexture(hindi, english) {
  const canvas = makeCanvas(2048, 256);
  const emCanvas = makeCanvas(2048, 256);
  if (!canvas || !emCanvas) return { map: null, emissiveMap: null };

  const ctx = canvas.getContext('2d');
  const ectx = emCanvas.getContext('2d');
  const w = 2048;
  const h = 256;

  // Crisp cream architectural fascia face (#F0ECE2) matching portal stone
  ctx.fillStyle = '#F0ECE2';
  ctx.fillRect(0, 0, w, h);

  // Subtle top & bottom architectural accent rules
  ctx.fillStyle = '#0B2240';
  ctx.fillRect(28, 12, w - 56, 6);
  ctx.fillRect(28, h - 18, w - 56, 6);

  // Restrained warm cream night backlight plate (kept dark where letters sit so text reads crisply!)
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);
  const halo = ectx.createLinearGradient(0, 14, 0, h - 14);
  halo.addColorStop(0, '#4E4436');
  halo.addColorStop(0.5, '#96876F');
  halo.addColorStop(1, '#4E4436');
  ectx.fillStyle = halo;
  ectx.fillRect(28, 18, w - 56, h - 36);

  const cx = w * 0.5;
  const cy = h * 0.51;
  const r = 92;

  // Vivid authentic DMRC red & white circular roundel (#D32F2F) dead-center
  const drawRoundel = (c, isEm) => {
    c.save();
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = isEm ? '#E6DDD0' : '#FFFFFF';
    c.fill();

    // Crisp outer ring
    c.lineWidth = r * 0.23;
    c.strokeStyle = isEm ? '#E53935' : '#D32F2F';
    c.beginPath();
    c.arc(cx, cy, r * 0.77, 0, Math.PI * 2);
    c.stroke();

    // Twin horizontal bars + iconic diagonal slash
    c.fillStyle = isEm ? '#E53935' : '#D32F2F';
    c.fillRect(cx - r * 0.64, cy - r * 0.25, r * 1.28, r * 0.15);
    c.fillRect(cx - r * 0.64, cy + r * 0.10, r * 1.28, r * 0.15);
    c.beginPath();
    c.moveTo(cx - r * 0.30, cy + r * 0.18);
    c.lineTo(cx + r * 0.08, cy - r * 0.19);
    c.lineTo(cx + r * 0.30, cy - r * 0.19);
    c.lineTo(cx - r * 0.08, cy + r * 0.18);
    c.closePath();
    c.fill();
    c.restore();
  };

  drawRoundel(ctx, false);
  drawRoundel(ectx, true);

  // Crisp bold dark navy (#0B2240) typography with subtle optical stroke for crisp distance legibility
  const drawBilingualText = (c, fillColor, strokeColor, strokeW) => {
    c.save();
    c.fillStyle = fillColor;
    c.strokeStyle = strokeColor;
    c.lineWidth = strokeW;
    c.lineJoin = 'round';
    c.textBaseline = 'middle';

    // Left: Hindi `द्वारका सेक्टर 10`
    c.textAlign = 'right';
    c.font = '900 118px "Noto Sans Devanagari", "Segoe UI", Arial, sans-serif';
    c.strokeText(hindi, cx - r - 38, cy + 4);
    c.fillText(hindi, cx - r - 38, cy + 4);

    // Right: English `Dwarka Sector 10`
    c.textAlign = 'left';
    c.font = '900 108px "Inter", "Segoe UI", Arial, sans-serif';
    c.strokeText(english, cx + r + 38, cy + 2);
    c.fillText(english, cx + r + 38, cy + 2);
    c.restore();
  };

  drawBilingualText(ctx, '#0B2240', '#0B2240', 3.5);
  // Keep letters deep dark silhouette on the softly backlit night panel so they never wash out!
  drawBilingualText(ectx, '#061224', '#061224', 4.0);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const emissiveMap = new THREE.CanvasTexture(emCanvas);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.anisotropy = 4;

  return { map, emissiveMap };
}

function createDirectionSignTexture(arrowLeft, line1, line2) {
  const canvas = makeCanvas(512, 128);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const w = 512;
  const h = 128;

  ctx.fillStyle = '#0055A4';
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

function createParkingSignTexture() {
  const canvas = makeCanvas(512, 128);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1D334A';
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = '#8EC6CF';
  ctx.fillRect(0, 0, 512, 10);
  ctx.fillRect(0, 118, 512, 10);
  // Blue P icon
  ctx.fillStyle = '#0066B8';
  ctx.fillRect(24, 24, 80, 80);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 58px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', 64, 66);
  ctx.textAlign = 'left';
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.fillText('DMRC PARKING', 124, 52);
  ctx.font = '600 24px Arial, sans-serif';
  ctx.fillStyle = '#CFE4EC';
  ctx.fillText('DWARKA SEC-10  •  ENTRY', 124, 92);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createParkingApronTexture(lotW, lotD) {
  const canvas = makeCanvas(1024, 768);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const w = 1024;
  const h = 768;

  // Weathered Delhi concrete-asphalt parking surface
  ctx.fillStyle = '#50555B';
  ctx.fillRect(0, 0, w, h);

  // Subtle concrete/asphalt surface mottling
  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 3.3) * w;
    const y = hash2(i, 6.7) * h;
    const r = 8 + hash2(i, 11.1) * 32;
    ctx.fillStyle = hash2(i, 5.1) > 0.5 ? 'rgba(135,138,142,0.06)' : 'rgba(34,37,42,0.08)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Helper to convert lot-local (lx, lz) to canvas pixels
  const toPx = (lx, lz) => [
    ((lx + lotW * 0.5) / lotW) * w,
    ((lz + lotD * 0.5) / lotD) * h,
  ];

  // Subtle lighter concrete tint on the two-wheeler zone (east section x: +24.5..+36.5)
  const [twX0, twY0] = toPx(24.5, -26.5);
  const [twX1, twY1] = toPx(36.5, 26.5);
  ctx.fillStyle = 'rgba(165, 168, 172, 0.14)';
  ctx.fillRect(twX0, twY0, twX1 - twX0, twY1 - twY0);

  // Crisp painted white parking bay lines
  ctx.strokeStyle = 'rgba(232, 232, 224, 0.58)';
  ctx.lineWidth = 2;

  const bayStrips = [
    { x0: -45.0, x1: -40.2 }, // West perimeter single row
    { x0: -33.2, x1: -28.4 }, // Paired Row A left
    { x0: -27.2, x1: -22.4 }, // Paired Row A right
    { x0: -16.0, x1: -11.2 }, // Paired Row B left
    { x0: -10.0, x1: -5.2 },  // Paired Row B right
    { x0: 1.2, x1: 6.0 },     // Paired Row C left
    { x0: 7.2, x1: 12.0 },    // Paired Row C right
  ];

  for (const strip of bayStrips) {
    const [sx0, sy0] = toPx(strip.x0, -25.2);
    const [sx1, sy1] = toPx(strip.x1, 25.2);
    // Longitudinal bay boundaries
    ctx.beginPath();
    ctx.moveTo(sx0, sy0);
    ctx.lineTo(sx0, sy1);
    ctx.moveTo(sx1, sy0);
    ctx.lineTo(sx1, sy1);
    ctx.stroke();

    // Individual parking stall cross-ticks every 2.55m
    for (let z = -25.2; z <= 25.21; z += 2.52) {
      const [bx0, by] = toPx(strip.x0, z);
      const [bx1] = toPx(strip.x1, z);
      ctx.beginPath();
      ctx.moveTo(bx0, by);
      ctx.lineTo(bx1, by);
      ctx.stroke();
    }
  }

  // Painted yellow border box around two-wheeler zone
  ctx.strokeStyle = 'rgba(235, 196, 62, 0.72)';
  ctx.lineWidth = 3;
  ctx.strokeRect(twX0, twY0, twX1 - twX0, twY1 - twY0);

  // Subtle dashed centerlines in driving aisles
  ctx.strokeStyle = 'rgba(225, 225, 218, 0.34)';
  ctx.lineWidth = 2;
  ctx.setLineDash([12, 12]);
  for (const ax of [-36.7, -19.2, -2.0, 14.2]) {
    const [px, py0] = toPx(ax, -27.0);
    const [, py1] = toPx(ax, 27.0);
    ctx.beginPath();
    ctx.moveTo(px, py0);
    ctx.lineTo(px, py1);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // North station-facing pedestrian crosswalk bars
  ctx.fillStyle = 'rgba(238, 236, 228, 0.62)';
  for (let x = -12; x <= 12; x += 2.4) {
    const [cx0, cy0] = toPx(x, -28.2);
    const [cx1, cy1] = toPx(x + 1.1, -26.0);
    ctx.fillRect(cx0, cy0, cx1 - cx0, cy1 - cy0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createTrainSideTexture() {
  const canvas = makeCanvas(1024, 256);
  const emCanvas = makeCanvas(1024, 256);
  if (!canvas || !emCanvas) return { map: null, emissiveMap: null };

  const ctx = canvas.getContext('2d');
  const ectx = emCanvas.getContext('2d');
  const w = 1024;
  const h = 256;

  // Sleek stainless steel body (#D0D6DC)
  const bodyGrad = ctx.createLinearGradient(0, 0, 0, h);
  bodyGrad.addColorStop(0, '#DCE1E6');
  bodyGrad.addColorStop(0.28, '#D0D6DC');
  bodyGrad.addColorStop(0.75, '#BDC4CC');
  bodyGrad.addColorStop(1, '#9FA7B0');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, w, h);

  // Fine brushed stainless streaks
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 1);
  }

  // Crisp DMRC royal-blue Blue Line livery band (#0066B8)
  ctx.fillStyle = '#0066B8';
  ctx.fillRect(0, 56, w, 18);
  ctx.fillRect(0, 166, w, 24);

  // Subtle crimson lower accent pinstripe
  ctx.fillStyle = '#C83232';
  ctx.fillRect(0, 192, w, 6);

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  // 4 sliding door pairs
  const doorPositions = [110, 345, 580, 815];
  for (const dx of doorPositions) {
    ctx.fillStyle = '#A7AFB8';
    ctx.fillRect(dx, 68, 86, 174);
    ctx.fillStyle = '#2B3138';
    ctx.fillRect(dx + 42, 68, 2, 174);
    ctx.fillStyle = '#18222B';
    ctx.fillRect(dx + 10, 86, 26, 70);
    ctx.fillRect(dx + 50, 86, 26, 70);
    // Warm cozy interior train glow at dusk/night
    ectx.fillStyle = '#FFE4AE';
    ectx.fillRect(dx + 11, 87, 24, 68);
    ectx.fillRect(dx + 51, 87, 24, 68);
    ctx.fillStyle = '#C83232';
    ctx.fillRect(dx + 4, 192, 78, 6);
  }

  // Large flush dark passenger windows between doors
  const winSpans = [
    [22, 86],
    [216, 108],
    [452, 108],
    [686, 108],
    [920, 82],
  ];
  for (const [wx, ww] of winSpans) {
    ctx.fillStyle = '#162029';
    ctx.fillRect(wx, 82, ww, 76);
    ctx.fillStyle = 'rgba(155,195,220,0.20)';
    ctx.fillRect(wx + 4, 86, ww - 8, 16);
    // Warm golden-white cabin glow at dusk/night
    const wg = ectx.createLinearGradient(0, 86, 0, 154);
    wg.addColorStop(0, '#FFF5DC');
    wg.addColorStop(0.55, '#FFDC9C');
    wg.addColorStop(1, '#E0A862');
    ectx.fillStyle = wg;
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
  const canvas = makeCanvas(512, 96);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#121518';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#FFB338';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftGlowDiscTexture() {
  const canvas = makeCanvas(128, 128);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 232, 175, 0.55)');
  g.addColorStop(0.45, 'rgba(255, 214, 138, 0.22)');
  g.addColorStop(1, 'rgba(255, 196, 110, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// -----------------------------------------------------------------------------
// Swept Profile Geometry Helper along a Curve
// -----------------------------------------------------------------------------

function buildSweptProfile(curve, profilePts, segments, uvScaleAlong = 0.04) {
  const nProf = profilePts.length;
  const positions = [];
  const uvs = [];
  const indices = [];

  const totalLen = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const right = new THREE.Vector3();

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
// Road Avoidance Helper for Viaduct Piers
// -----------------------------------------------------------------------------

function buildRoadSegments(roads) {
  const segs = [];
  if (!Array.isArray(roads)) return segs;
  for (const r of roads) {
    if (!r || !Array.isArray(r.points) || r.points.length < 2) continue;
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
    if (hw < 6.0) continue;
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
// Barrel Vault & Arch Rib Geometry Builders (Photo-Matched Profile)
// -----------------------------------------------------------------------------

/**
 * Evaluates the graceful slightly-flattened elliptical barrel vault profile
 * seen on Dwarka Sector 10 Metro Station in `metro_station.jpg`.
 */
function vaultHeightAt(z, halfSpan, archRise) {
  const norm = Math.max(-1, Math.min(1, z / halfSpan));
  // Smooth arch curve that curves down cleanly at the eaves
  return archRise * Math.pow(Math.max(0, 1 - norm * norm), 0.72);
}

function createBarrelVaultShell(x0, x1, spanWidth, baseY, archRise, segX = 8, segZ = 20) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const halfW = spanWidth * 0.5;
  const len = x1 - x0;

  for (let ix = 0; ix <= segX; ix++) {
    const ux = ix / segX;
    const x = x0 + ux * len;
    for (let iz = 0; iz <= segZ; iz++) {
      const vz = iz / segZ;
      const z = -halfW + vz * spanWidth;
      const y = baseY + vaultHeightAt(z, halfW, archRise);
      positions.push(x, y, z);
      uvs.push((x / 24), vz);
    }
  }

  const stride = segZ + 1;
  for (let ix = 0; ix < segX; ix++) {
    for (let iz = 0; iz < segZ; iz++) {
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
  return prepGeo(geo);
}

/**
 * Creates a clean vertical arched bulkhead/gable plate closing the end of a vault
 * or the vertical step between the raised central span and side wings.
 */
function createVaultEndBulkhead(xPos, spanWidth, bottomY, topBaseY, archRise, flipNormal, segZ = 18) {
  const halfW = spanWidth * 0.5;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const z = -halfW + vz * spanWidth;
    const yTop = topBaseY + vaultHeightAt(z, halfW, archRise);
    const yBot = Math.min(bottomY, yTop - 0.15);
    positions.push(xPos, yBot, z);
    uvs.push(vz, 0);
    positions.push(xPos, yTop, z);
    uvs.push(vz, 1);
  }

  for (let iz = 0; iz < segZ; iz++) {
    const a = iz * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    if (flipNormal) {
      indices.push(a, b, c);
      indices.push(b, d, c);
    } else {
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return prepGeo(geo);
}

/**
 * Builds a crisp 3D rectangular-section structural arch rib wrapping cleanly OVER
 * the curved barrel vault so it reads unmistakably like the slate rib bands in `metro_station.jpg`.
 */
function createExternalArchRib(xCenter, ribWidthX, ribRadialH, spanWidth, baseY, archRise, segZ = 20) {
  const halfW = spanWidth * 0.5;
  const halfX = ribWidthX * 0.5;
  const outOff = ribRadialH * 0.72; // proud above the seafoam shell
  const inOff = -ribRadialH * 0.45; // seats cleanly into/under the shell

  // Compute profile points along the arch + approximate outward normal
  const innerPts = [];
  const outerPts = [];
  for (let i = 0; i <= segZ; i++) {
    const t = i / segZ;
    const z = -halfW + t * spanWidth;
    const y = baseY + vaultHeightAt(z, halfW, archRise);
    // Tangent along arch via finite difference
    const dz = 0.08;
    const zA = Math.max(-halfW, z - dz);
    const zB = Math.min(halfW, z + dz);
    const yA = baseY + vaultHeightAt(zA, halfW, archRise);
    const yB = baseY + vaultHeightAt(zB, halfW, archRise);
    const tz = zB - zA;
    const ty = yB - yA;
    const tLen = Math.hypot(tz, ty) || 1;
    // Outward normal in (z, y) plane: (-ty, tz) -> points up at crown
    const nz = -ty / tLen;
    const ny = tz / tLen;
    innerPts.push([z + nz * inOff, y + ny * inOff]);
    outerPts.push([z + nz * outOff, y + ny * outOff]);
  }

  const positions = [];
  const uvs = [];
  const indices = [];

  // Push quad helper
  function pushQuad(p0, p1, p2, p3) {
    const base = positions.length / 3;
    positions.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2]
    );
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const xL = xCenter - halfX;
  const xR = xCenter + halfX;

  for (let i = 0; i < segZ; i++) {
    const [iz0, iy0] = innerPts[i];
    const [iz1, iy1] = innerPts[i + 1];
    const [oz0, oy0] = outerPts[i];
    const [oz1, oy1] = outerPts[i + 1];

    // Outer top ribbon face
    pushQuad([xL, oy0, oz0], [xL, oy1, oz1], [xR, oy1, oz1], [xR, oy0, oz0]);
    // Inner underside ribbon face
    pushQuad([xR, iy0, iz0], [xR, iy1, iz1], [xL, iy1, iz1], [xL, iy0, iz0]);
    // Left flank (-X)
    pushQuad([xL, iy0, iz0], [xL, iy1, iz1], [xL, oy1, oz1], [xL, oy0, oz0]);
    // Right flank (+X)
    pushQuad([xR, oy0, oz0], [xR, oy1, oz1], [xR, iy1, iz1], [xR, iy0, iz0]);
  }

  // Cap both eave ends
  const [izS, iyS] = innerPts[0];
  const [ozS, oyS] = outerPts[0];
  pushQuad([xL, oyS, ozS], [xR, oyS, ozS], [xR, iyS, izS], [xL, iyS, izS]);

  const [izE, iyE] = innerPts[segZ];
  const [ozE, oyE] = outerPts[segZ];
  pushQuad([xL, iyE, izE], [xR, iyE, izE], [xR, oyE, ozE], [xL, oyE, ozE]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return prepGeo(geo);
}

// -----------------------------------------------------------------------------
// Photo-Matched Metro Station Builder (Hero Sec-10 & Cohesive Sec-11)
// -----------------------------------------------------------------------------

function buildPhotoMatchedStation({
  name,
  pos,
  angleY,
  length,
  width,
  hindi,
  english,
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

  // Geometry buckets merged by material -> keeps draw calls super low!
  const creamGeos = [];
  const charcoalGeos = [];
  const slateRibGeos = [];
  const seafoamGeos = [];
  const concreteGeos = [];
  const concreteDarkGeos = [];
  const glassGeos = [];
  const transomGeos = [];
  const louverDarkGeos = [];

  // --- 1. Ground-Level Station Plaza Apron & Drop-off Curb ---
  const plazaW = width + (isHero ? 15.0 : 8.0);
  addBoxToList(concreteDarkGeos, length + 14, 0.22, plazaW, 0, 0.11, 0);
  // Slightly raised pedestrian sidewalk apron right along the station walls
  addBoxToList(concreteGeos, length + 8, 0.30, width + 5.6, 0, 0.15, 0);

  // --- 2. Monumental Crisp Cream Central Portal Box (#EDE9DF) on BOTH Long Facades ---
  // Hero: 34m wide, rising from y=0 to y=13.8m, 11 real 3D recessed dark-glass bay windows
  const portalW = isHero ? 34.0 : 24.0;
  const portalHalfW = portalW * 0.5;
  const portalH = isHero ? 13.8 : 13.2;
  const portalOutZ = halfW + (isHero ? 1.85 : 1.1); // projects symmetrically proud of wings!
  const bayCount = isHero ? 11 : 7;
  const winTotalW = isHero ? 26.4 : 16.8;
  const bayW = winTotalW / bayCount; // 2.4m per bay!
  const cheekW = (portalW - winTotalW) * 0.5; // 3.8m crisp cream side cheeks on hero
  const winBotY = 0.65;
  const winTopY = isHero ? 10.15 : 9.75;
  const winH = winTopY - winBotY;
  const lintelH = portalH - winTopY; // 3.65m crisp cream header framing the 1.7x larger bilingual sign!
  const recessD = 0.65;

  // Core interior portal massing between both facades (kept open through track zone above PLATFORM_Y!)
  // Below concourse top: full enclosure behind the recessed glass
  addBoxToList(charcoalGeos, portalW - 0.8, CONCOURSE_TOP_Y - 0.2, (portalOutZ - recessD) * 2 - 0.4, 0, (CONCOURSE_TOP_Y - 0.2) * 0.5, 0);

  for (const side of [-1, 1]) {
    const s = side;
    const faceZ = s * portalOutZ;
    const depthPortal = 2.4;
    const blockCenterZ = s * (portalOutZ - depthPortal * 0.5);

    // Left & right monumental solid cream framing cheeks (y = 0 .. portalH)
    for (const sx of [-1, 1]) {
      addBoxToList(
        creamGeos,
        cheekW,
        portalH,
        depthPortal,
        sx * (portalHalfW - cheekW * 0.5),
        portalH * 0.5,
        blockCenterZ
      );
    }

    // Solid cream lintel header box above the 11 bays (y = winTopY .. portalH)
    addBoxToList(
      creamGeos,
      winTotalW + 0.1,
      lintelH,
      depthPortal,
      0,
      winTopY + lintelH * 0.5,
      blockCenterZ
    );

    // Subtle crisp coping cap along top of portal box
    addBoxToList(
      creamGeos,
      portalW + 0.55,
      0.34,
      depthPortal + 0.32,
      0,
      portalH + 0.12,
      blockCenterZ
    );

    // Ground cream/concrete plinth sill beneath the 11 bays
    addBoxToList(
      creamGeos,
      winTotalW + 0.2,
      winBotY,
      depthPortal,
      0,
      winBotY * 0.5,
      blockCenterZ
    );

    // 12 Real 3D Vertical Cream Piers framing the 11 recessed glass bays
    const pierW = 0.44;
    const pierD = recessD + 0.14;
    for (let i = 0; i <= bayCount; i++) {
      const px = -winTotalW * 0.5 + i * bayW;
      addBoxToList(
        creamGeos,
        pierW,
        winH + 0.1,
        pierD,
        px,
        winBotY + winH * 0.5,
        s * (portalOutZ - pierD * 0.5 + 0.02)
      );
    }

    // 3 Horizontal 3D Transom Bars across all 11 bays (recessed slightly inside piers)
    const transomYs = isHero ? [3.15, 5.65, 8.0] : [3.3, 6.4];
    for (const ty of transomYs) {
      addBoxToList(
        transomGeos,
        winTotalW,
        0.26,
        0.34,
        0,
        ty,
        s * (portalOutZ - recessD * 0.62)
      );
    }
    // Top & bottom window reveal frames
    addBoxToList(transomGeos, winTotalW, 0.22, recessD, 0, winTopY - 0.11, s * (portalOutZ - recessD * 0.5));
    addBoxToList(transomGeos, winTotalW, 0.18, recessD, 0, winBotY + 0.09, s * (portalOutZ - recessD * 0.5));

    // Recessed Tall Vertical Dark-Glass Pane spanning all 11 bays
    addBoxToList(
      glassGeos,
      winTotalW - 0.1,
      winH - 0.08,
      0.14,
      0,
      winBotY + winH * 0.5,
      s * (portalOutZ - recessD)
    );

    // Subtle dark recessed shadow clerestory band between portal crown (13.8m) and raised barrel roof eave (15.3m)
    addBoxToList(
      louverDarkGeos,
      portalW - 0.6,
      1.6,
      0.55,
      0,
      portalH + 0.78,
      s * (portalOutZ - 0.9)
    );

    // Ground-level main entrance glass canopy & granite entry steps in center 3 bays
    if (isHero) {
      addBoxToList(slateRibGeos, bayW * 3 + 0.8, 0.18, 2.2, 0, 3.32, faceZ + s * 1.1);
      addBoxToList(concreteDarkGeos, bayW * 3 + 1.4, 0.36, 1.8, 0, 0.18, faceZ + s * 0.9);
    }
  }

  // --- 3. Centered Cream Lintel Bilingual Sign (`द्वारका सेक्टर 10` [Red DMRC Roundel] `Dwarka Sector 10`) ---
  const { map: signMap, emissiveMap: signEmMap } = createCreamLintelSignTexture(hindi, english);
  const signMat = new THREE.MeshStandardMaterial({
    name: `${name}_CreamLintelSign`,
    map: signMap || null,
    color: '#FFFFFF',
    emissive: new THREE.Color('#FFF2DA'),
    emissiveMap: signEmMap || null,
    emissiveIntensity: 0.0,
    roughness: 0.48,
    metalness: 0.04,
  });
  nightTargets.push({ mat: signMat, day: 0.0, dusk: 0.34, night: 0.72 });

  // 1.7x larger crisp mounted fascia board on BOTH front & back portal parapets
  const signW = isHero ? 31.8 : 22.4;
  const signH = isHero ? 3.18 : 2.52;
  const signY = winTopY + lintelH * 0.51;
  const signGeo = new THREE.PlaneGeometry(signW, signH);
  for (const side of [-1, 1]) {
    // Thin projecting architectural fascia backing bezel (gives real 3D sign thickness!)
    addBoxToList(slateRibGeos, signW + 0.36, signH + 0.24, 0.14, 0, signY, side * (portalOutZ + 0.06));
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.position.set(0, signY, side * (portalOutZ + 0.14));
    if (side < 0) signMesh.rotation.y = Math.PI;
    station.add(signMesh);
  }

  // --- 4. Dark Charcoal-Slate Concourse Side Wings (#3F4950) & Cream Ground Plinths ---
  const centerRoofHalfL = isHero ? 24.0 : 16.0;
  const wingOuterHalfL = halfL;
  const wingZ = halfW - 0.15; // sits recessed ~1.85m behind the monumental cream portal!

  for (const xSide of [-1, 1]) {
    // 4a. Inner stepped concourse wing (between portal edge and raised central roof step)
    const innerX0 = portalHalfW;
    const innerX1 = centerRoofHalfL;
    const innerLen = innerX1 - innerX0;
    const innerMidX = xSide * (innerX0 + innerLen * 0.5);

    // Ground cream/concrete plinth & pier enclosure (y = 0 .. 4.6m)
    addBoxToList(creamGeos, innerLen + 0.3, 4.4, (wingZ - 0.5) * 2, innerMidX, 2.2, 0);
    // Bold dark charcoal-slate upper concourse wing (y = 4.5 .. 13.0m on outer walls, clear over tracks!)
    for (const zSide of [-1, 1]) {
      addBoxToList(charcoalGeos, innerLen + 0.25, 8.3, 3.6, innerMidX, 8.75, zSide * (wingZ - 1.8));
      // Recessed dark horizontal window ribbon on inner charcoal wing
      addBoxToList(glassGeos, innerLen - 1.2, 2.1, 0.18, innerMidX, 7.2, zSide * (wingZ + 0.02));
      addBoxToList(transomGeos, innerLen - 1.0, 0.18, 0.28, innerMidX, 8.3, zSide * (wingZ + 0.05));
      addBoxToList(transomGeos, innerLen - 1.0, 0.18, 0.28, innerMidX, 6.1, zSide * (wingZ + 0.05));
      // Crisp horizontal cream slab cornice dividing ground plinth & charcoal upper concourse
      addBoxToList(creamGeos, innerLen + 0.5, 0.45, 0.65, innerMidX, 4.55, zSide * (wingZ + 0.06));
      // Upper light concrete slab trim at platform deck level
      addBoxToList(creamGeos, innerLen + 0.5, 0.38, 0.55, innerMidX, 9.65, zSide * (wingZ + 0.04));
    }

    // 4b. Outer concourse wings (beneath the lower side barrel vaults: x from centerRoofHalfL to halfL)
    const outerLen = wingOuterHalfL - centerRoofHalfL;
    const outerMidX = xSide * (centerRoofHalfL + outerLen * 0.5);

    // Continuous concourse deck slab (y = 4.6m)
    addBoxToList(concreteGeos, outerLen + 0.4, 0.58, width - 0.4, outerMidX, CONCOURSE_FLOOR_Y, 0);

    // Outer wing charcoal-slate concourse side walls + recessed ribbon glass + platform acoustic parapet
    for (const zSide of [-1, 1]) {
      // Concourse wall (y = 4.8 .. 9.5m)
      addBoxToList(charcoalGeos, outerLen, 4.5, 2.2, outerMidX, 7.15, zSide * (wingZ - 1.1));
      // Recessed dark glazing strip running along the charcoal concourse wing
      addBoxToList(glassGeos, outerLen - 3.0, 1.85, 0.18, outerMidX, 7.15, zSide * (wingZ + 0.02));
      // Crisp projecting cream concrete slab bands at concourse floor (4.6m) and platform edge (9.65m)
      addBoxToList(creamGeos, outerLen + 0.4, 0.48, 0.72, outerMidX, 4.68, zSide * (wingZ + 0.08));
      addBoxToList(creamGeos, outerLen + 0.4, 0.44, 0.68, outerMidX, 9.68, zSide * (wingZ + 0.08));
      // Low charcoal-slate platform parapet wall (y = 9.9 .. 11.6m) leaving open airy gallery above!
      addBoxToList(charcoalGeos, outerLen, 1.75, 0.45, outerMidX, 10.75, zSide * (wingZ - 0.22));
      // Subtle top cream/slate coping rail on parapet
      addBoxToList(creamGeos, outerLen + 0.2, 0.22, 0.58, outerMidX, 11.68, zSide * (wingZ - 0.22));
    }

    // Ground support colonnade columns & cream plinths along outer wings (y = 0 .. 4.6m)
    const colStart = centerRoofHalfL + 5.5;
    const colStep = isHero ? 10.5 : 12.5;
    for (let cx = colStart; cx <= wingOuterHalfL - 3.0; cx += colStep) {
      const px = xSide * cx;
      // Low cream concrete perimeter wall / plinth bays along outer base
      for (const zSide of [-1, 1]) {
        const colGeo = new THREE.CylinderGeometry(0.56, 0.64, CONCOURSE_FLOOR_Y, 10);
        concreteGeos.push(prepGeo(colGeo, px, CONCOURSE_FLOOR_Y * 0.5, zSide * (wingZ - 1.2)));
        colGeo.dispose();
        addBoxToList(creamGeos, 1.65, 0.72, 1.65, px, 0.36, zSide * (wingZ - 1.2));
      }
      // Center track-line pier under concourse
      const midCol = new THREE.CylinderGeometry(0.68, 0.78, CONCOURSE_FLOOR_Y, 10);
      concreteGeos.push(prepGeo(midCol, px, CONCOURSE_FLOOR_Y * 0.5, 0));
      midCol.dispose();
      addBoxToList(concreteDarkGeos, 1.85, 0.55, 1.85, px, 0.275, 0);
    }

    // Ground-level cream utility/ticket plinth blocks tucked cleanly under the inner wing edges
    addBoxToList(creamGeos, 9.0, 3.8, width - 3.6, xSide * (centerRoofHalfL + 5.5), 1.9, 0);
  }

  // --- 5. Pale Seafoam-Cyan 3-Part Stepped Curved Barrel Roof (#8EC6CF) + Slate Arch Ribs (#52646D) ---
  const wingSpanW = width + 2.2;        // ~25.7m
  const wingRoofBaseY = 14.15;
  const wingArchRise = isHero ? 3.65 : 3.1;

  const centerSpanW = width + (isHero ? 4.4 : 3.2); // wider raised central span (~27.9m on hero!)
  const centerRoofBaseY = wingRoofBaseY + (isHero ? 1.2 : 0.85); // stepped UP ~1.2m!
  const centerArchRise = isHero ? 3.85 : 3.25;

  const roofEndX = halfL + 1.8;

  // 5a. Pale seafoam-cyan curved roof shells (Left Wing, Raised Center, Right Wing)
  seafoamGeos.push(
    createBarrelVaultShell(-roofEndX, -centerRoofHalfL, wingSpanW, wingRoofBaseY, wingArchRise, 6, 18),
    createBarrelVaultShell(-centerRoofHalfL, centerRoofHalfL, centerSpanW, centerRoofBaseY, centerArchRise, 6, 20),
    createBarrelVaultShell(centerRoofHalfL, roofEndX, wingSpanW, wingRoofBaseY, wingArchRise, 6, 18)
  );

  // Vertical arched step bulkheads closing the 1.2m roof step at x = ±centerRoofHalfL
  // and clean end-gable fascia rims at x = ±roofEndX
  slateRibGeos.push(
    createVaultEndBulkhead(-centerRoofHalfL, centerSpanW, wingRoofBaseY - 0.1, centerRoofBaseY, centerArchRise, true, 18),
    createVaultEndBulkhead(centerRoofHalfL, centerSpanW, wingRoofBaseY - 0.1, centerRoofBaseY, centerArchRise, false, 18),
    createVaultEndBulkhead(-roofEndX, wingSpanW, wingRoofBaseY - 0.45, wingRoofBaseY, wingArchRise, true, 16),
    createVaultEndBulkhead(roofEndX, wingSpanW, wingRoofBaseY - 0.45, wingRoofBaseY, wingArchRise, false, 16)
  );

  // 5b. Slate-grey 3D Structural Arch Ribs (#52646D) wrapping over the vault every ~8m!
  const ribSpacing = 8.0;
  // Left & Right wing ribs
  for (const xSide of [-1, 1]) {
    for (let rx = centerRoofHalfL + 4.5; rx <= roofEndX - 0.6; rx += ribSpacing) {
      slateRibGeos.push(
        createExternalArchRib(xSide * rx, 0.56, 0.34, wingSpanW + 0.16, wingRoofBaseY, wingArchRise, 18)
      );
    }
    // Terminal end rib right on the gable edge
    slateRibGeos.push(
      createExternalArchRib(xSide * (roofEndX - 0.3), 0.62, 0.38, wingSpanW + 0.18, wingRoofBaseY, wingArchRise, 18)
    );
  }
  // Raised central span ribs (every 8m: -23.6, -16, -8, 0, +8, +16, +23.6)
  const centerRibXs = isHero ? [-23.6, -16.0, -8.0, 0, 8.0, 16.0, 23.6] : [-15.6, -7.8, 0, 7.8, 15.6];
  for (const rx of centerRibXs) {
    slateRibGeos.push(
      createExternalArchRib(rx, 0.64, 0.38, centerSpanW + 0.18, centerRoofBaseY, centerArchRise, 20)
    );
  }

  // Crisp slate-grey longitudinal eave fascia beams & underside purlins
  for (const zSide of [-1, 1]) {
    // Wing eaves
    const wingLenSeg = roofEndX - centerRoofHalfL;
    const wingMid = centerRoofHalfL + wingLenSeg * 0.5;
    addBoxToList(slateRibGeos, wingLenSeg, 0.42, 0.42, -wingMid, wingRoofBaseY - 0.06, zSide * (wingSpanW * 0.5));
    addBoxToList(slateRibGeos, wingLenSeg, 0.42, 0.42, wingMid, wingRoofBaseY - 0.06, zSide * (wingSpanW * 0.5));
    // Raised central span eaves
    addBoxToList(slateRibGeos, centerRoofHalfL * 2, 0.48, 0.48, 0, centerRoofBaseY - 0.06, zSide * (centerSpanW * 0.5));
    // Slender vertical slate struts linking platform outer wall up to barrel roof eaves
    for (let sx = -halfL + 4; sx <= halfL - 4; sx += 8.0) {
      if (Math.abs(sx) < portalHalfW + 0.5) continue;
      const isCenter = Math.abs(sx) <= centerRoofHalfL;
      const topY = isCenter ? centerRoofBaseY : wingRoofBaseY;
      const botY = 11.4;
      const strutH = topY - botY;
      addBoxToList(slateRibGeos, 0.34, strutH, 0.34, sx, botY + strutH * 0.5, zSide * (wingZ - 0.2));
    }
  }
  // Underside longitudinal steel purlins
  for (const frac of [-0.55, 0, 0.55]) {
    const zW = frac * wingSpanW * 0.5;
    const yW = wingRoofBaseY + vaultHeightAt(zW, wingSpanW * 0.5, wingArchRise) - 0.16;
    const wingLenSeg = roofEndX - centerRoofHalfL;
    const wingMid = centerRoofHalfL + wingLenSeg * 0.5;
    addBoxToList(slateRibGeos, wingLenSeg, 0.24, 0.24, -wingMid, yW, zW);
    addBoxToList(slateRibGeos, wingLenSeg, 0.24, 0.24, wingMid, yW, zW);

    const zC = frac * centerSpanW * 0.5;
    const yC = centerRoofBaseY + vaultHeightAt(zC, centerSpanW * 0.5, centerArchRise) - 0.18;
    addBoxToList(slateRibGeos, centerRoofHalfL * 2, 0.28, 0.28, 0, yC, zC);
  }

  // 5c. 4 Crisp Rectangular Skylight / Ventilation Monitor Boxes on Raised Central Ridge!
  // Exact signature silhouette from `metro_station.jpg`!
  const monitorXs = isHero ? [-17.4, -5.8, 5.8, 17.4] : [-7.2, 7.2];
  const monL = isHero ? 6.8 : 6.0;
  const monW = isHero ? 4.2 : 3.6;
  const monH = isHero ? 1.18 : 0.95;
  const ridgeY = centerRoofBaseY + centerArchRise;

  for (const mx of monitorXs) {
    // Dark recessed ventilation louver monitor box sitting on the ridge
    addBoxToList(louverDarkGeos, monL, monH, monW, mx, ridgeY + monH * 0.34, 0);
    // Crisp overhanging pale seafoam-cyan monitor lid cap
    addBoxToList(seafoamGeos, monL + 0.55, 0.22, monW + 0.55, mx, ridgeY + monH * 0.86, 0);
    // Slate trim rim beneath the cap
    addBoxToList(slateRibGeos, monL + 0.28, 0.14, monW + 0.28, mx, ridgeY + monH * 0.72, 0);
  }

  // Subtle slender rooftop telecom mast on the left step edge (exact detail in metro_station.jpg)
  if (isHero) {
    addBoxToList(slateRibGeos, 0.28, 5.2, 0.28, -centerRoofHalfL - 1.6, wingRoofBaseY + 3.2, wingSpanW * 0.42);
    addBoxToList(creamGeos, 0.22, 1.3, 0.36, -centerRoofHalfL - 1.3, wingRoofBaseY + 5.1, wingSpanW * 0.42);
    addBoxToList(creamGeos, 0.22, 1.3, 0.36, -centerRoofHalfL - 1.9, wingRoofBaseY + 4.4, wingSpanW * 0.42);
  }

  // --- 6. Covered Gates 1–4 Escalator / Stair Shafts (Hero Station) ---
  if (isHero) {
    const gateDefs = [
      { along: -45.5, side: 1 },  // Gate 1 (SW)
      { along: -45.5, side: -1 }, // Gate 2 (NE)
      { along: 45.5, side: 1 },   // Gate 3 (SW)
      { along: 45.5, side: -1 },  // Gate 4 (NE)
    ];

    for (const g of gateDefs) {
      const s = g.side;
      const dirSign = g.along < 0 ? -1 : 1;
      const slopeAngle = g.along < 0 ? 0.33 : -0.33;
      const shaftZ = s * (halfW + 2.55);

      // Angled charcoal-slate & glazed escalator shaft
      addBoxToList(charcoalGeos, 11.4, 2.7, 3.6, g.along, 2.95, shaftZ, 0, 0, slopeAngle);
      addBoxToList(glassGeos, 9.6, 1.55, 3.72, g.along, 3.15, shaftZ, 0, 0, slopeAngle);
      // Sloped pale seafoam-cyan steel canopy roof over escalator shaft
      addBoxToList(seafoamGeos, 12.2, 0.28, 4.3, g.along, 4.42, shaftZ, 0, 0, slopeAngle);
      addBoxToList(slateRibGeos, 12.3, 0.16, 4.38, g.along, 4.24, shaftZ, 0, 0, slopeAngle);

      // Ground-level cream concrete entry kiosk + seafoam canopy cap
      const kioskX = g.along + dirSign * 6.8;
      addBoxToList(creamGeos, 5.4, 3.3, 4.2, kioskX, 1.65, shaftZ);
      addBoxToList(glassGeos, 4.2, 2.2, 4.32, kioskX, 1.4, shaftZ);
      addBoxToList(seafoamGeos, 6.2, 0.34, 4.85, kioskX, 3.48, shaftZ);
      addBoxToList(slateRibGeos, 6.3, 0.24, 4.92, kioskX, 3.24, shaftZ);

      // Glass & slate elevator core tower flanking Gates 1 & 2
      if (g.along < 0) {
        const liftX = g.along - 5.4;
        const liftZ = s * (halfW + 1.9);
        addBoxToList(charcoalGeos, 3.6, 11.4, 3.6, liftX, 5.7, liftZ);
        addBoxToList(glassGeos, 2.6, 9.6, 3.72, liftX, 5.6, liftZ);
        addBoxToList(seafoamGeos, 4.1, 0.55, 4.1, liftX, 11.65, liftZ);
      }
    }
  }

  // --- 7. Side Platforms, Yellow Tactile Safety Lines, Edge Lights & Benches ---
  const platW = (width - 8.6) * 0.5;
  const platGeos = [];
  const tactileGeos = [];
  const edgeLightGeos = [];
  const benchGeos = [];

  for (const side of [-1, 1]) {
    const pz = side * (4.3 + platW * 0.5);
    addBoxToList(platGeos, length - 0.6, 0.9, platW, 0, PLATFORM_Y - 0.45, pz);
    // Bright yellow tactile safety strip along track edge
    addBoxToList(tactileGeos, length - 2.0, 0.05, 0.44, 0, PLATFORM_Y + 0.025, side * 4.78);
    // Subtle platform edge LED warning strip
    addBoxToList(edgeLightGeos, length - 4.0, 0.06, 0.14, 0, PLATFORM_Y + 0.02, side * 4.38);

    // Stainless steel platform benches (merged -> 1 draw call!)
    if (isHero) {
      for (let bx = -48; bx <= 48; bx += 16) {
        // Bench seat + backrest + twin legs
        addBoxToList(benchGeos, 3.2, 0.12, 0.62, bx, PLATFORM_Y + 0.44, side * (halfW - 2.55));
        addBoxToList(benchGeos, 3.2, 0.42, 0.08, bx, PLATFORM_Y + 0.72, side * (halfW - 2.25));
        addBoxToList(benchGeos, 0.14, 0.44, 0.52, bx - 1.25, PLATFORM_Y + 0.22, side * (halfW - 2.55));
        addBoxToList(benchGeos, 0.14, 0.44, 0.52, bx + 1.25, PLATFORM_Y + 0.22, side * (halfW - 2.55));
      }
    }
  }

  // Commit merged station meshes
  function commitMerged(geos, mat, castShadow = true, receiveShadow = true) {
    const merged = safeMerge(geos);
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    station.add(mesh);
    return mesh;
  }

  commitMerged(creamGeos, sharedMats.portalCream, true, true);
  commitMerged(charcoalGeos, sharedMats.concourseCharcoal, true, true);
  commitMerged(slateRibGeos, sharedMats.roofSlateRib, true, true);
  commitMerged(seafoamGeos, sharedMats.roofSeafoam, true, true);
  commitMerged(concreteGeos, sharedMats.concrete, true, true);
  commitMerged(concreteDarkGeos, sharedMats.concreteDark, false, true);
  commitMerged(glassGeos, sharedMats.portalGlass, false, true);
  commitMerged(transomGeos, sharedMats.portalTransom, true, true);
  commitMerged(louverDarkGeos, sharedMats.louverDark, true, true);

  commitMerged(platGeos, sharedMats.platformDeck, true, true);
  commitMerged(tactileGeos, sharedMats.tactileYellow, false, true);
  commitMerged(edgeLightGeos, sharedMats.platformEdgeLight, false, false);
  commitMerged(benchGeos, sharedMats.steelLight, true, true);

  // --- 8. Suspended Platform Direction Signs & Interior Overhead LED Light Strips ---
  if (isHero) {
    const dirEastMat = new THREE.MeshStandardMaterial({
      map: createDirectionSignTexture(false, 'Noida Elec. City', 'Vaishali  •  Platform 1') || null,
      emissive: new THREE.Color('#4B96E8'),
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    const dirWestMat = new THREE.MeshStandardMaterial({
      map: createDirectionSignTexture(true, 'Dwarka Sector 21', 'Airport Exp.  •  Platform 2') || null,
      emissive: new THREE.Color('#4B96E8'),
      emissiveIntensity: 0.15,
      roughness: 0.3,
    });
    nightTargets.push({ mat: dirEastMat, day: 0.0, dusk: 0.45, night: 1.0 });
    nightTargets.push({ mat: dirWestMat, day: 0.0, dusk: 0.45, night: 1.0 });

    const dirGeo = new THREE.BoxGeometry(5.6, 1.32, 0.16);
    for (const dx of [-26, 26]) {
      const s1 = new THREE.Mesh(dirGeo, dirEastMat);
      s1.position.set(dx, 13.05, -7.2);
      station.add(s1);
      const s2 = new THREE.Mesh(dirGeo, dirWestMat);
      s2.position.set(dx, 13.05, 7.2);
      station.add(s2);
    }
  }

  // Linear interior platform light strips suspended under barrel vault
  const lightStripGeos = [];
  for (const side of [-1, 1]) {
    addBoxToList(lightStripGeos, length - 10, 0.16, 0.34, 0, wingRoofBaseY - 0.55, side * 6.9);
  }
  commitMerged(lightStripGeos, sharedMats.platformTubeLight, false, false);

  // Subtle station interior PointLights (activate smoothly at dusk/night)
  if (isHero) {
    for (const lx of [-30, 30]) {
      const pl = new THREE.PointLight('#FFE8C4', 0, 62, 1.55);
      pl.position.set(lx, 12.8, 0);
      station.add(pl);
      nightTargets.push({ light: pl, day: 0, dusk: 18, night: 52 });
    }
  }

  return station;
}

// -----------------------------------------------------------------------------
// Stylized Low-Poly Vehicle Geometry Builders (InstancedMesh)
// -----------------------------------------------------------------------------

/**
 * Crafted beveled 2-piece stylized low-poly Delhi car:
 *  - bodyGeo: sculpted beveled lower body with sloped hood, trunk deck & fenders
 *  - cabinGeo: dark tinted greenhouse cabin + windshield + 4 recessed wheels
 * Oriented along +X (length ~4.15m, width ~1.72m, height ~1.44m).
 */
function createStylizedCarGeometries() {
  // 1. Beveled car body via 2D side silhouette ExtrudeGeometry (extruded along Z, centered at 0)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.02, 0.30); // rear bumper bottom
  bodyShape.lineTo(2.04, 0.30);  // front bumper bottom
  bodyShape.lineTo(2.10, 0.56);  // front nose tip
  bodyShape.lineTo(1.98, 0.86);  // front hood lip
  bodyShape.lineTo(0.88, 0.94);  // hood base at windshield
  bodyShape.lineTo(0.46, 1.38);  // front roof pillar top
  bodyShape.lineTo(-0.98, 1.38); // rear roof pillar top
  bodyShape.lineTo(-1.46, 0.94); // rear window base
  bodyShape.lineTo(-1.98, 0.88); // trunk edge
  bodyShape.lineTo(-2.08, 0.58); // rear bumper upper
  bodyShape.closePath();

  const bodyExtrude = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.50,
    bevelEnabled: true,
    bevelThickness: 0.11,
    bevelSize: 0.08,
    bevelSegments: 1,
    curveSegments: 1,
  });
  bodyExtrude.translate(0, 0, -0.75);
  const bodyGeo = prepGeo(bodyExtrude);
  bodyExtrude.dispose();

  // 2. Dark tinted cabin window band + 4 wheels merged into one crisp dark-slate geometry
  const darkParts = [];
  // Greenhouse window wrap (slightly proud of upper pillar sides & front/rear glass)
  const cabShape = new THREE.Shape();
  cabShape.moveTo(-1.38, 0.94);
  cabShape.lineTo(0.84, 0.94);
  cabShape.lineTo(0.46, 1.33);
  cabShape.lineTo(-0.96, 1.33);
  cabShape.closePath();

  const cabExtrude = new THREE.ExtrudeGeometry(cabShape, {
    depth: 1.58,
    bevelEnabled: false,
    curveSegments: 1,
  });
  cabExtrude.translate(0, 0, -0.79);
  darkParts.push(prepGeo(cabExtrude));
  cabExtrude.dispose();

  // Front grille & dark bumper trim
  addBoxToList(darkParts, 0.12, 0.24, 1.28, 2.10, 0.50, 0);
  // 4 stylized hexagonal low-poly wheels
  const wheelGeo = new THREE.CylinderGeometry(0.31, 0.31, 0.24, 6);
  wheelGeo.rotateX(Math.PI * 0.5);
  for (const wx of [-1.24, 1.24]) {
    for (const wz of [-0.76, 0.76]) {
      darkParts.push(prepGeo(wheelGeo, wx, 0.31, wz));
    }
  }
  wheelGeo.dispose();

  const cabinGeo = safeMerge(darkParts);
  return { bodyGeo, cabinGeo };
}

/**
 * Stylized low-poly Delhi scooter / motorbike (Activa / Splendor silhouette)
 * Oriented along +X (length ~1.82m, width ~0.64m, height ~1.06m).
 */
function createStylizedTwoWheelerGeometries() {
  const bodyParts = [];
  // Rear body fairing + front leg-shield cowl + headlight nacelle
  addBoxToList(bodyParts, 0.88, 0.36, 0.44, -0.34, 0.56, 0);
  addBoxToList(bodyParts, 0.24, 0.62, 0.42, 0.46, 0.64, 0, 0, 0, 0.22);
  addBoxToList(bodyParts, 0.28, 0.16, 0.36, 0.54, 0.98, 0);
  const bodyGeo = safeMerge(bodyParts);

  const darkParts = [];
  // Seat + floorboard + handlebar + twin wheels
  addBoxToList(darkParts, 0.76, 0.14, 0.36, -0.32, 0.78, 0);
  addBoxToList(darkParts, 0.52, 0.08, 0.36, 0.14, 0.34, 0);
  addBoxToList(darkParts, 0.08, 0.08, 0.68, 0.44, 0.98, 0);
  const wheel = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 6);
  wheel.rotateX(Math.PI * 0.5);
  darkParts.push(prepGeo(wheel, -0.58, 0.24, 0));
  darkParts.push(prepGeo(wheel, 0.58, 0.24, 0));
  wheel.dispose();
  const darkGeo = safeMerge(darkParts);

  return { bodyGeo, darkGeo };
}

/**
 * Iconic Delhi Green-and-Yellow CNG Auto-Rickshaw (2 InstancedMesh parts)
 * Oriented along +X (length ~2.65m, width ~1.32m, height ~1.72m).
 */
function createAutoRickshawGeometries() {
  // Lower green body + nose cowl
  const greenParts = [];
  addBoxToList(greenParts, 1.95, 0.62, 1.24, -0.15, 0.58, 0);
  addBoxToList(greenParts, 0.62, 0.72, 0.98, 0.96, 0.64, 0, 0, 0, -0.18);
  const greenGeo = safeMerge(greenParts);

  // Upper signature Delhi taxi-yellow curved canopy hood + windshield frame
  const yellowParts = [];
  addBoxToList(yellowParts, 1.85, 0.22, 1.26, -0.18, 1.62, 0);
  addBoxToList(yellowParts, 0.14, 0.78, 1.18, -1.04, 1.22, 0);
  addBoxToList(yellowParts, 0.14, 0.76, 1.14, 0.66, 1.22, 0, 0, 0, 0.16);
  const yellowGeo = safeMerge(yellowParts);

  // Dark seats + 3 wheels + interior frame
  const darkParts = [];
  addBoxToList(darkParts, 0.55, 0.38, 1.06, -0.55, 0.92, 0);
  const wGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 6);
  wGeo.rotateX(Math.PI * 0.5);
  darkParts.push(prepGeo(wGeo, 0.98, 0.24, 0));
  darkParts.push(prepGeo(wGeo, -0.78, 0.24, -0.56));
  darkParts.push(prepGeo(wGeo, -0.78, 0.24, 0.56));
  wGeo.dispose();
  const darkGeo = safeMerge(darkParts);

  return { greenGeo, yellowGeo, darkGeo };
}

/**
 * Iconic Delhi Electric-Blue E-Rickshaw (2 InstancedMesh parts)
 * Oriented along +X (length ~2.75m, width ~1.18m, height ~1.76m).
 */
function createERickshawGeometries() {
  const blueParts = [];
  // Open passenger chassis + front cowl + blue roof canopy
  addBoxToList(blueParts, 2.1, 0.42, 1.12, -0.15, 0.48, 0);
  addBoxToList(blueParts, 0.48, 0.76, 0.92, 0.98, 0.66, 0, 0, 0, -0.12);
  addBoxToList(blueParts, 2.25, 0.14, 1.18, -0.08, 1.70, 0);
  const blueGeo = safeMerge(blueParts);

  // Slender roof pillars + seats + 3 wheels
  const darkParts = [];
  for (const px of [-1.05, 0.1, 0.88]) {
    for (const pz of [-0.52, 0.52]) {
      addBoxToList(darkParts, 0.07, 1.05, 0.07, px, 1.18, pz);
    }
  }
  addBoxToList(darkParts, 1.1, 0.24, 0.96, -0.42, 0.78, 0);
  const wGeo = new THREE.CylinderGeometry(0.23, 0.23, 0.15, 6);
  wGeo.rotateX(Math.PI * 0.5);
  darkParts.push(prepGeo(wGeo, 1.02, 0.23, 0));
  darkParts.push(prepGeo(wGeo, -0.82, 0.23, -0.52));
  darkParts.push(prepGeo(wGeo, -0.82, 0.23, 0.52));
  wGeo.dispose();
  const darkGeo = safeMerge(darkParts);

  return { blueGeo, darkGeo };
}

// -----------------------------------------------------------------------------
// Packed Metro Parking Lot + Drop-Off Auto/E-Rickshaw Stand
// -----------------------------------------------------------------------------

function buildMetroParkingAndDropoff({
  parkingSpec,
  stationPos,
  stationAngleY,
  sharedMats,
  nightTargets,
}) {
  const root = new THREE.Group();
  root.name = 'MetroParkingAndDropoff';

  const lotW = parkingSpec?.width || 94;
  const lotD = parkingSpec?.depth || 58;
  const center = parkingSpec?.center || [-66, 428];

  const lot = new THREE.Group();
  lot.name = 'PackedMetroParkingLot';
  lot.position.set(center[0], 0, center[1]);
  lot.rotation.y = stationAngleY;

  // --- 1. Concrete/Asphalt Parking Apron at y = 0.045 (cleanly below OSM roads at y = 0.054!) ---
  const apronTex = createParkingApronTexture(lotW, lotD);
  const apronMat = new THREE.MeshStandardMaterial({
    name: 'MetroParkingApron',
    map: apronTex || null,
    color: '#D2D4D6',
    roughness: 0.88,
    metalness: 0.03,
  });
  const apronGeo = new THREE.PlaneGeometry(lotW, lotD);
  apronGeo.rotateX(-Math.PI * 0.5);
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.y = 0.045;
  apron.receiveShadow = true;
  lot.add(apron);

  // --- 2. Sandstone Perimeter Curbing, Concrete Median Planters, Shrubs & Pedestrian Bollards ---
  const curbGeos = [];
  const sandstoneGeos = [];
  const hedgeGeos = [];
  const blossomGeos = [];
  const trunkGeos = [];

  // Stepped low warm-sandstone curbing wrapping parking perimeter (clear of OSM aisles x=+19.7 & x=+41.6!)
  // West edge sandstone curb + outer planter border softening the parkland edge
  addBoxToList(sandstoneGeos, 0.82, 0.34, lotD + 1.2, -lotW * 0.5 - 0.1, 0.17, 0);
  addBoxToList(sandstoneGeos, 1.55, 0.26, lotD + 0.6, -lotW * 0.5 - 1.15, 0.13, 0);
  // East edge sandstone curb
  addBoxToList(sandstoneGeos, 0.78, 0.34, lotD + 1.2, lotW * 0.5 + 0.1, 0.17, 0);
  // South edge sandstone curb + outer planter strip (west of OSM aisle x = +15.8)
  addBoxToList(sandstoneGeos, 63.2, 0.34, 0.82, -15.8, 0.17, lotD * 0.5 + 0.1);
  addBoxToList(sandstoneGeos, 62.4, 0.24, 1.35, -15.8, 0.12, lotD * 0.5 + 1.05);
  // South edge sandstone curb between the two OSM aisles (two-wheeler zone border x: 24..37)
  addBoxToList(sandstoneGeos, 13.4, 0.34, 0.76, 30.5, 0.17, lotD * 0.5 + 0.1);
  // North station-facing sandstone curb & planter corners (clear of crosswalk -12..+12 & OSM aisles)
  addBoxToList(sandstoneGeos, 34.0, 0.34, 0.82, -30.2, 0.17, -lotD * 0.5 - 0.1);
  addBoxToList(sandstoneGeos, 32.5, 0.24, 1.35, -30.2, 0.12, -lotD * 0.5 - 1.05);
  addBoxToList(sandstoneGeos, 13.4, 0.34, 0.76, 30.5, 0.17, -lotD * 0.5 - 0.1);

  // Lush low faceted Delhi planter shrubs along west, north & south sandstone perimeter borders
  const shrubBaseGeo = new THREE.DodecahedronGeometry(0.72, 0);
  const blossomDotGeo = new THREE.DodecahedronGeometry(0.24, 0);
  // West perimeter green buffer shrubs
  for (let sz = -lotD * 0.5 + 2.0; sz <= lotD * 0.5 - 2.0; sz += 3.4) {
    const sc = 0.82 + hash2(sz, 1.9) * 0.42;
    hedgeGeos.push(prepGeo(shrubBaseGeo, -lotW * 0.5 - 1.18, 0.52, sz, 0, hash2(sz, 3.1) * 3.14, 0, sc * 1.15, sc * 0.85, sc * 1.35));
    if (hash2(sz, 8.7) > 0.58) {
      blossomGeos.push(prepGeo(blossomDotGeo, -lotW * 0.5 - 1.05, 0.88, sz + 0.25));
    }
  }
  // North & south perimeter planter shrubs
  for (let sx = -45.5; sx <= -14.5; sx += 3.6) {
    const scN = 0.78 + hash2(sx, 2.3) * 0.38;
    hedgeGeos.push(prepGeo(shrubBaseGeo, sx, 0.50, -lotD * 0.5 - 1.08, 0, hash2(sx, 5.1) * 3.14, 0, scN * 1.25, scN * 0.82, scN));
    if (hash2(sx, 7.4) > 0.62) blossomGeos.push(prepGeo(blossomDotGeo, sx, 0.84, -lotD * 0.5 - 1.02));
  }
  for (let sx = -45.5; sx <= 13.5; sx += 3.8) {
    const scS = 0.80 + hash2(sx, 4.7) * 0.38;
    hedgeGeos.push(prepGeo(shrubBaseGeo, sx, 0.50, lotD * 0.5 + 1.08, 0, hash2(sx, 6.9) * 3.14, 0, scS * 1.25, scS * 0.82, scS));
    if (hash2(sx, 9.2) > 0.64) blossomGeos.push(prepGeo(blossomDotGeo, sx + 0.2, 0.84, lotD * 0.5 + 1.05));
  }

  // 3 Concrete & Sandstone-Capped Median Planter Islands between paired car rows
  const medianXs = [-27.8, -10.6, 6.6];
  for (const mx of medianXs) {
    addBoxToList(curbGeos, 1.12, 0.26, 48.0, mx, 0.15, 0);
    addBoxToList(sandstoneGeos, 1.24, 0.10, 48.2, mx, 0.30, 0);
    // Low faceted emerald hedge strip along median
    for (let hz = -21; hz <= 21; hz += 4.2) {
      const hScale = 0.85 + hash2(mx, hz) * 0.35;
      addBoxToList(hedgeGeos, 0.78, 0.56 * hScale, 3.6, mx, 0.48, hz);
    }
    // Compact Delhi parking shade saplings along the medians (matches lush green strip in metro_station.jpg!)
    for (const tz of [-16.5, 0, 16.5]) {
      const trunk = new THREE.CylinderGeometry(0.14, 0.2, 2.4, 6);
      trunkGeos.push(prepGeo(trunk, mx, 1.35, tz));
      trunk.dispose();
      const crown1 = new THREE.DodecahedronGeometry(1.75, 0);
      hedgeGeos.push(prepGeo(crown1, mx, 3.45, tz, 0, hash2(mx, tz) * 3.1, 0, 1.05, 0.82, 1.05));
      crown1.dispose();
      const crown2 = new THREE.DodecahedronGeometry(1.25, 0);
      hedgeGeos.push(prepGeo(crown2, mx + 0.35, 4.35, tz - 0.25, 0.3, 1.1, 0, 1.0, 0.78, 1.0));
      crown2.dispose();
    }
  }
  // Median curb separating two-wheeler zone from OSM aisles at +19.7 & +41.6
  addBoxToList(sandstoneGeos, 0.68, 0.28, 50.0, 24.3, 0.15, 0);
  addBoxToList(sandstoneGeos, 0.68, 0.28, 50.0, 36.8, 0.15, 0);
  // Subtle accent shrubs at the north & south ends of the two-wheeler zone curbs
  for (const tz of [-25.8, 25.8]) {
    hedgeGeos.push(prepGeo(shrubBaseGeo, 24.3, 0.46, tz, 0, 0.7, 0, 0.9, 0.78, 0.9));
    hedgeGeos.push(prepGeo(shrubBaseGeo, 36.8, 0.46, tz, 0, 1.9, 0, 0.9, 0.78, 0.9));
  }
  shrubBaseGeo.dispose();
  blossomDotGeo.dispose();

  const curbMesh = new THREE.Mesh(safeMerge(curbGeos), sharedMats.concrete);
  curbMesh.castShadow = true;
  curbMesh.receiveShadow = true;
  lot.add(curbMesh);

  const sandstoneLotMesh = new THREE.Mesh(safeMerge(sandstoneGeos), sharedMats.sandstoneCurb);
  sandstoneLotMesh.castShadow = true;
  sandstoneLotMesh.receiveShadow = true;
  lot.add(sandstoneLotMesh);

  const hedgeMat = new THREE.MeshStandardMaterial({
    name: 'ParkingPlanterFoliage',
    color: '#345E2A',
    roughness: 0.88,
    metalness: 0.0,
    flatShading: true,
  });
  const hedgeMesh = new THREE.Mesh(safeMerge(hedgeGeos), hedgeMat);
  hedgeMesh.castShadow = true;
  hedgeMesh.receiveShadow = true;
  lot.add(hedgeMesh);

  if (blossomGeos.length > 0) {
    const blossomMat = new THREE.MeshStandardMaterial({
      name: 'PlanterBougainvillea',
      color: '#D14A6E',
      roughness: 0.76,
      metalness: 0.0,
      flatShading: true,
    });
    const blossomMesh = new THREE.Mesh(safeMerge(blossomGeos), blossomMat);
    lot.add(blossomMesh);
  }

  const trunkMat = new THREE.MeshStandardMaterial({
    name: 'ParkingSaplingTrunk',
    color: '#5C4838',
    roughness: 0.94,
    metalness: 0.0,
  });
  const trunkMesh = new THREE.Mesh(safeMerge(trunkGeos), trunkMat);
  trunkMesh.castShadow = true;
  lot.add(trunkMesh);

  // Pedestrian Bollards along Parking Lot north crosswalk & two-wheeler walkway edges
  const lotBollardPts = [];
  for (let bx = -13.0; bx <= 13.0; bx += 2.6) {
    if (Math.abs(bx) < 3.0) continue; // open central pedestrian pass-through
    lotBollardPts.push([bx, -lotD * 0.5 + 0.35]);
  }
  for (let bx = 25.4; bx <= 35.6; bx += 2.55) {
    lotBollardPts.push([bx, -lotD * 0.5 + 0.35]);
  }
  const bollardBodyGeo = new THREE.CylinderGeometry(0.09, 0.10, 0.90, 6);
  const bollardRingGeo = new THREE.CylinderGeometry(0.096, 0.096, 0.14, 6);
  const lotBollardBodies = new THREE.InstancedMesh(bollardBodyGeo, sharedMats.roofSlateRib, lotBollardPts.length);
  const lotBollardRings = new THREE.InstancedMesh(bollardRingGeo, sharedMats.tactileYellow, lotBollardPts.length);
  const bDummy = new THREE.Object3D();
  lotBollardPts.forEach(([bx, bz], i) => {
    bDummy.position.set(bx, 0.49, bz);
    bDummy.rotation.set(0, 0, 0);
    bDummy.scale.set(1, 1, 1);
    bDummy.updateMatrix();
    lotBollardBodies.setMatrixAt(i, bDummy.matrix);
    bDummy.position.set(bx, 0.78, bz);
    bDummy.updateMatrix();
    lotBollardRings.setMatrixAt(i, bDummy.matrix);
  });
  lotBollardBodies.castShadow = true;
  lot.add(lotBollardBodies, lotBollardRings);

  // --- 3. Entry Toll Booth & Yellow-Black Striped Boom Barrier ---
  const boothGroup = new THREE.Group();
  boothGroup.position.set(14.5, 0, -26.2);

  const boothBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.45, 2.2), sharedMats.portalCream);
  boothBody.position.y = 1.28;
  boothBody.castShadow = true;
  boothBody.receiveShadow = true;
  boothGroup.add(boothBody);

  const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.24, 3.0), sharedMats.roofSeafoam);
  boothRoof.position.y = 2.62;
  boothRoof.castShadow = true;
  boothGroup.add(boothRoof);

  const boothWinMat = new THREE.MeshStandardMaterial({
    color: '#253947',
    emissive: new THREE.Color('#FFD996'),
    emissiveIntensity: 0.2,
    roughness: 0.18,
    metalness: 0.5,
  });
  nightTargets.push({ mat: boothWinMat, day: 0.0, dusk: 0.9, night: 1.8 });
  const boothWin = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.95, 1.55), boothWinMat);
  boothWin.position.y = 1.65;
  boothGroup.add(boothWin);

  const parkSignMat = new THREE.MeshStandardMaterial({
    map: createParkingSignTexture() || null,
    emissive: new THREE.Color('#8CC6E8'),
    emissiveIntensity: 0.1,
    roughness: 0.35,
  });
  nightTargets.push({ mat: parkSignMat, day: 0.0, dusk: 0.5, night: 1.1 });
  const parkSign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.72, 0.18), parkSignMat);
  parkSign.position.set(0, 3.12, -1.15);
  boothGroup.add(parkSign);

  // Boom barrier pedestal & yellow-black striped pivot arm spanning the entry lane (+X)
  const pedestal = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.05, 0.42), sharedMats.tactileYellow);
  pedestal.position.set(1.55, 0.56, 0);
  pedestal.castShadow = true;
  boothGroup.add(pedestal);

  const boomPivot = new THREE.Group();
  boomPivot.position.set(1.55, 0.96, 0);
  const boomYelGeos = [];
  const boomBlkGeos = [];
  for (let s = 0; s < 8; s++) {
    const segLen = 0.55;
    const bx = 0.28 + s * segLen;
    if (s % 2 === 0) addBoxToList(boomYelGeos, segLen, 0.10, 0.08, bx, 0, 0);
    else addBoxToList(boomBlkGeos, segLen, 0.10, 0.08, bx, 0, 0);
  }
  const boomYel = new THREE.Mesh(safeMerge(boomYelGeos), sharedMats.tactileYellow);
  const boomBlk = new THREE.Mesh(safeMerge(boomBlkGeos), sharedMats.louverDark);
  boomPivot.add(boomYel, boomBlk);
  boothGroup.add(boomPivot);
  lot.add(boothGroup);

  // --- 4. Parking Floodlight Poles (InstancedMesh + Night Ground Pools) ---
  const polePositions = [];
  for (const px of [-46.2, -27.8, -10.6, 6.6, 24.3, 46.2]) {
    for (const pz of [-15.0, 15.0]) {
      polePositions.push([px, pz]);
    }
  }
  const poleH = 9.0;
  const poleGeo = new THREE.CylinderGeometry(0.09, 0.14, poleH, 6);
  const poleCapGeo = new THREE.BoxGeometry(1.35, 0.18, 0.42);
  const poolGeo = new THREE.PlaneGeometry(14.5, 14.5);
  poolGeo.rotateX(-Math.PI * 0.5);

  const floodLampMat = new THREE.MeshStandardMaterial({
    color: '#FFF6E0',
    emissive: new THREE.Color('#FFDD99'),
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  nightTargets.push({ mat: floodLampMat, day: 0.05, dusk: 1.6, night: 3.4 });

  const glowDiscTex = createSoftGlowDiscTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowDiscTex || null,
    color: '#FFD996',
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  nightTargets.push({ matOpacity: poolMat, day: 0.0, dusk: 0.28, night: 0.58 });

  const poleInst = new THREE.InstancedMesh(poleGeo, sharedMats.steelLight, polePositions.length);
  const lampInst = new THREE.InstancedMesh(poleCapGeo, floodLampMat, polePositions.length);
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, polePositions.length);
  const dummy = new THREE.Object3D();

  polePositions.forEach(([px, pz], i) => {
    dummy.position.set(px, poleH * 0.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, poleH + 0.08, pz);
    dummy.updateMatrix();
    lampInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, 0.085, pz);
    dummy.updateMatrix();
    poolInst.setMatrixAt(i, dummy.matrix);
  });
  poleInst.castShadow = true;
  lot.add(poleInst, lampInst, poolInst);

  // --- 5. ~180 Instanced Stylized Low-Poly Parked Cars (4 Parallel Rows/Blocks!) ---
  const { bodyGeo: carBodyGeo, cabinGeo: carCabinGeo } = createStylizedCarGeometries();

  // Authentic Delhi parking color palette (heavily white & silver, matching metro_station.jpg!)
  const carPalette = [
    { color: new THREE.Color('#F0EFEA'), weight: 0.34 }, // Pearl white
    { color: new THREE.Color('#E6E4DC'), weight: 0.13 }, // Warm white
    { color: new THREE.Color('#C6CBD0'), weight: 0.16 }, // Metallic silver
    { color: new THREE.Color('#B4BAC1'), weight: 0.08 }, // Cool silver
    { color: new THREE.Color('#6C737B'), weight: 0.10 }, // Granite grey
    { color: new THREE.Color('#4B525A'), weight: 0.05 }, // Charcoal grey
    { color: new THREE.Color('#B83B35'), weight: 0.07 }, // Crimson/Maruti red
    { color: new THREE.Color('#2B4C7E'), weight: 0.07 }, // Deep royal blue
  ];

  function pickCarColor(seed) {
    let acc = 0;
    for (let i = 0; i < carPalette.length; i++) {
      acc += carPalette[i].weight;
      if (seed <= acc) return carPalette[i].color;
    }
    return carPalette[0].color;
  }

  // Car lanes: 4 neat parallel rows (1 west perimeter + 3 double-sided paired rows)
  // Strictly inside the 94m x 58m apron and clear of OSM aisles at x = +19.7 (16.0..23.5) & x = +41.6 (37.8..45.4)!
  const carColumns = [
    { x: -42.6, yaw: 0 },        // West perimeter row (facing +X into Aisle 1)
    { x: -30.8, yaw: Math.PI },  // Paired Row A - Left (facing -X)
    { x: -24.8, yaw: 0 },        // Paired Row A - Right (facing +X)
    { x: -13.6, yaw: Math.PI },  // Paired Row B - Left (facing -X)
    { x: -7.6, yaw: 0 },         // Paired Row B - Right (facing +X)
    { x: 3.6, yaw: Math.PI },    // Paired Row C - Left (facing -X)
    { x: 9.6, yaw: 0 },          // Paired Row C - Right (facing +X)
  ];

  const carSlots = [];
  let carSeed = 1;
  for (const col of carColumns) {
    for (let z = -25.0; z <= 25.0; z += 2.24) {
      carSeed++;
      // Leave ~5% natural empty parking bays for realism
      if (hash2(carSeed, col.x) < 0.05) continue;
      // Leave clean crosswalk clearance at north entry
      if (z < -23.6 && Math.abs(col.x) < 11) continue;
      carSlots.push({
        x: col.x + (hash2(carSeed, 1.7) - 0.5) * 0.32,
        z: z + (hash2(carSeed, 4.3) - 0.5) * 0.14,
        // Mix of nose-in and backed-in cars
        yaw: col.yaw + (hash2(carSeed, 8.9) > 0.62 ? Math.PI : 0) + (hash2(carSeed, 2.3) - 0.5) * 0.08,
        sx: 0.90 + hash2(carSeed, 6.1) * 0.16, // hatchback to sedan/SUV mix
        sy: 0.94 + hash2(carSeed, 9.7) * 0.20,
        sz: 0.93 + hash2(carSeed, 3.9) * 0.10,
        color: pickCarColor(hash2(carSeed, 14.2)),
      });
    }
  }
  // Neat mid-aisle parked queue along Aisle 1 (signature detail visible in metro_station.jpg!)
  for (let z = -23.0; z <= 23.0; z += 4.5) {
    carSeed++;
    if (hash2(carSeed, 77.1) < 0.12) continue;
    carSlots.push({
      x: -36.8 + (hash2(carSeed, 2.1) - 0.5) * 0.22,
      z,
      yaw: Math.PI * 0.5 + (hash2(carSeed, 5.5) - 0.5) * 0.05,
      sx: 0.92 + hash2(carSeed, 3.1) * 0.14,
      sy: 0.95 + hash2(carSeed, 4.9) * 0.18,
      sz: 0.95,
      color: pickCarColor(hash2(carSeed, 19.3)),
    });
  }
  // Additional short-stay parallel parked cars along Aisle 2 & south edge inside apron
  for (let z = -18.0; z <= 21.0; z += 5.2) {
    carSeed++;
    if (hash2(carSeed, 91.3) < 0.25) continue;
    carSlots.push({
      x: -19.2 + (hash2(carSeed, 3.4) - 0.5) * 0.20,
      z,
      yaw: Math.PI * 0.5 + (hash2(carSeed, 6.2) - 0.5) * 0.04,
      sx: 0.92 + hash2(carSeed, 2.8) * 0.14,
      sy: 0.94 + hash2(carSeed, 5.1) * 0.18,
      sz: 0.95,
      color: pickCarColor(hash2(carSeed, 23.7)),
    });
  }
  for (const sx of [-42.5, -31.0, -24.8, -13.6, -7.6, 3.6, 9.6]) {
    carSeed++;
    carSlots.push({
      x: sx,
      z: 27.1,
      yaw: (hash2(carSeed, 8.1) > 0.5 ? 0 : Math.PI) + (hash2(carSeed, 1.4) - 0.5) * 0.06,
      sx: 0.92 + hash2(carSeed, 4.4) * 0.14,
      sy: 0.95 + hash2(carSeed, 7.2) * 0.16,
      sz: 0.94,
      color: pickCarColor(hash2(carSeed, 31.1)),
    });
  }

  const carBodyMat = new THREE.MeshStandardMaterial({
    name: 'ParkedCarBody',
    color: '#FFFFFF',
    roughness: 0.34,
    metalness: 0.28,
  });
  const carCabinMat = new THREE.MeshStandardMaterial({
    name: 'ParkedCarCabinDark',
    color: '#222930',
    roughness: 0.22,
    metalness: 0.55,
  });

  const carBodies = new THREE.InstancedMesh(carBodyGeo, carBodyMat, carSlots.length);
  const carCabins = new THREE.InstancedMesh(carCabinGeo, carCabinMat, carSlots.length);

  carSlots.forEach((c, i) => {
    dummy.position.set(c.x, 0.045, c.z);
    dummy.rotation.set(0, c.yaw, 0);
    dummy.scale.set(c.sx, c.sy, c.sz);
    dummy.updateMatrix();
    carBodies.setMatrixAt(i, dummy.matrix);
    carBodies.setColorAt(i, c.color);
    carCabins.setMatrixAt(i, dummy.matrix);
  });
  carBodies.instanceMatrix.needsUpdate = true;
  if (carBodies.instanceColor) carBodies.instanceColor.needsUpdate = true;
  carCabins.instanceMatrix.needsUpdate = true;
  carBodies.castShadow = true;
  carBodies.receiveShadow = true;
  lot.add(carBodies, carCabins);

  // --- 6. ~100 Instanced Stylized Low-Poly Scooters / Motorbikes (Dedicated Two-Wheeler Zone) ---
  const { bodyGeo: bikeBodyGeo, darkGeo: bikeDarkGeo } = createStylizedTwoWheelerGeometries();
  const bikeColors = [
    new THREE.Color('#2B2F34'), // Matte black (most common)
    new THREE.Color('#3D444C'), // Dark metallic grey
    new THREE.Color('#BFC5CC'), // Silver Activa
    new THREE.Color('#EAE8E2'), // Pearl white Activa
    new THREE.Color('#9E2D2B'), // Maroon red
    new THREE.Color('#264A78'), // Navy blue
  ];

  const bikeSlots = [];
  let bikeSeed = 100;
  // 4 tight neat rows in x ∈ [+25.6, +35.6], z ∈ [-24.5, +24.5] (between the two OSM aisles!)
  const bikeRowXs = [26.2, 29.0, 32.2, 35.0];
  for (let r = 0; r < bikeRowXs.length; r++) {
    const bx = bikeRowXs[r];
    const baseYaw = r % 2 === 0 ? 0.12 : Math.PI - 0.12;
    for (let z = -24.0; z <= 24.0; z += 1.68) {
      bikeSeed++;
      if (hash2(bikeSeed, bx) < 0.08) continue;
      bikeSlots.push({
        x: bx + (hash2(bikeSeed, 1.9) - 0.5) * 0.22,
        z: z + (hash2(bikeSeed, 3.7) - 0.5) * 0.12,
        yaw: baseYaw + (hash2(bikeSeed, 6.2) - 0.5) * 0.18,
        color: bikeColors[Math.floor(hash2(bikeSeed, 9.4) * bikeColors.length)],
      });
    }
  }

  const bikeBodyMat = new THREE.MeshStandardMaterial({
    name: 'ParkedTwoWheelerBody',
    color: '#FFFFFF',
    roughness: 0.38,
    metalness: 0.25,
  });
  const bikeDarkMat = new THREE.MeshStandardMaterial({
    name: 'ParkedTwoWheelerDark',
    color: '#1E2125',
    roughness: 0.72,
    metalness: 0.15,
  });

  const bikeBodies = new THREE.InstancedMesh(bikeBodyGeo, bikeBodyMat, bikeSlots.length);
  const bikeDarks = new THREE.InstancedMesh(bikeDarkGeo, bikeDarkMat, bikeSlots.length);
  bikeSlots.forEach((b, i) => {
    dummy.position.set(b.x, 0.045, b.z);
    dummy.rotation.set(0, b.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bikeBodies.setMatrixAt(i, dummy.matrix);
    bikeBodies.setColorAt(i, b.color);
    bikeDarks.setMatrixAt(i, dummy.matrix);
  });
  bikeBodies.instanceMatrix.needsUpdate = true;
  if (bikeBodies.instanceColor) bikeBodies.instanceColor.needsUpdate = true;
  bikeDarks.instanceMatrix.needsUpdate = true;
  bikeBodies.castShadow = true;
  lot.add(bikeBodies, bikeDarks);

  root.add(lot);

  // --- 7. Station Drop-Off Curb Queue: Green-and-Yellow CNG Autos & Blue E-Rickshaws ---
  const dropoff = new THREE.Group();
  dropoff.name = 'StationDropoffStand';
  dropoff.position.set(stationPos[0], 0, stationPos[1]);
  dropoff.rotation.y = stationAngleY;

  const { greenGeo: autoGreenGeo, yellowGeo: autoYellowGeo, darkGeo: autoDarkGeo } =
    createAutoRickshawGeometries();
  const { blueGeo: erickBlueGeo, darkGeo: erickDarkGeo } = createERickshawGeometries();

  const autoGreenMat = new THREE.MeshStandardMaterial({
    name: 'CNGAutoGreen',
    color: '#1F7A3E',
    roughness: 0.42,
    metalness: 0.18,
  });
  const autoYellowMat = new THREE.MeshStandardMaterial({
    name: 'CNGAutoYellow',
    color: '#F2C230',
    roughness: 0.46,
    metalness: 0.12,
  });
  const erickBlueMat = new THREE.MeshStandardMaterial({
    name: 'ERickshawBlue',
    color: '#1B78C8',
    roughness: 0.38,
    metalness: 0.22,
  });

  // Queue CNG autos neatly along the SW drop-off curb (+Z = +16.8) flanking the central entrance!
  const autoXs = [-56, -51.5, -47, -42.5, -37.8, -33.2, -28.6, -23.8, 22.5, 27.2, 32.0, 36.8, 41.5];
  const autoGreens = new THREE.InstancedMesh(autoGreenGeo, autoGreenMat, autoXs.length);
  const autoYellows = new THREE.InstancedMesh(autoYellowGeo, autoYellowMat, autoXs.length);
  const autoDarks = new THREE.InstancedMesh(autoDarkGeo, bikeDarkMat, autoXs.length);

  autoXs.forEach((ax, i) => {
    const jitterZ = (hash2(i, 4.1) - 0.5) * 0.45;
    const jitterYaw = (hash2(i, 7.3) - 0.5) * 0.12;
    dummy.position.set(ax, 0.06, 16.9 + jitterZ);
    dummy.rotation.set(0, jitterYaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    autoGreens.setMatrixAt(i, dummy.matrix);
    autoYellows.setMatrixAt(i, dummy.matrix);
    autoDarks.setMatrixAt(i, dummy.matrix);
  });
  autoGreens.castShadow = true;
  autoYellows.castShadow = true;
  dropoff.add(autoGreens, autoYellows, autoDarks);

  // Queue Blue E-Rickshaws along the adjacent drop-off lane (+Z = +20.4 & NE Gate 2 drop-off -Z = -16.8)
  const erickSpots = [
    [-34.0, 20.5, 0.04],
    [-29.2, 20.4, -0.05],
    [-24.4, 20.6, 0.06],
    [24.0, 20.5, -0.04],
    [28.8, 20.3, 0.05],
    [33.6, 20.6, -0.03],
    [46.8, 17.0, 0.08],
    [51.6, 16.9, -0.04],
    [-26.5, -16.8, Math.PI + 0.04],
    [-31.5, -16.9, Math.PI - 0.05],
    [26.5, -16.8, Math.PI - 0.03],
  ];
  const erickBlues = new THREE.InstancedMesh(erickBlueGeo, erickBlueMat, erickSpots.length);
  const erickDarks = new THREE.InstancedMesh(erickDarkGeo, bikeDarkMat, erickSpots.length);

  erickSpots.forEach(([ex, ez, eyaw], i) => {
    dummy.position.set(ex, 0.06, ez);
    dummy.rotation.set(0, eyaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    erickBlues.setMatrixAt(i, dummy.matrix);
    erickDarks.setMatrixAt(i, dummy.matrix);
  });
  erickBlues.castShadow = true;
  dropoff.add(erickBlues, erickDarks);

  // --- 8. Station Drop-Off Plaza Sandstone Curbing, Portal Planter Shrubs & Pedestrian Bollards ---
  const plazaCurbGeos = [];
  const plazaShrubGeos = [];
  const plazaBlossomGeos = [];
  const pShrub = new THREE.DodecahedronGeometry(0.68, 0);
  const pBlossom = new THREE.DodecahedronGeometry(0.22, 0);

  for (const side of [-1, 1]) {
    // Continuous low warm-sandstone plaza border curbing along SW (+Z) & NE (-Z) drop-off edges
    addBoxToList(plazaCurbGeos, 54.0, 0.34, 0.62, -43.5, 0.17, side * 14.85);
    addBoxToList(plazaCurbGeos, 54.0, 0.34, 0.62, 43.5, 0.17, side * 14.85);
    // Low sandstone planter boxes flanking the central 11-bay cream portal entrance
    for (const px of [-14.2, -9.2, 9.2, 14.2]) {
      addBoxToList(plazaCurbGeos, 3.6, 0.48, 1.35, px, 0.24, side * 14.45);
      for (const ox of [-1.05, 0, 1.05]) {
        const sc = 0.76 + hash2(px + ox, side * 3.1) * 0.32;
        plazaShrubGeos.push(prepGeo(pShrub, px + ox, 0.66, side * 14.45, 0, hash2(px, ox) * 3.1, 0, sc, sc * 0.8, sc));
      }
      if (Math.abs(px) > 10) {
        plazaBlossomGeos.push(prepGeo(pBlossom, px - 0.3, 0.96, side * 14.45));
        plazaBlossomGeos.push(prepGeo(pBlossom, px + 0.6, 0.92, side * 14.45));
      }
    }
    // Subtle sandstone planter clusters flanking outer Gates 1–4 kiosks
    for (const gx of [-62.0, -34.0, 34.0, 62.0]) {
      addBoxToList(plazaCurbGeos, 4.2, 0.44, 1.30, gx, 0.22, side * 15.1);
      for (const ox of [-1.2, 0, 1.2]) {
        const sc = 0.8 + hash2(gx + ox, side * 7.1) * 0.3;
        plazaShrubGeos.push(prepGeo(pShrub, gx + ox, 0.62, side * 15.1, 0, hash2(gx, ox) * 3.1, 0, sc, sc * 0.82, sc));
      }
    }
  }
  pShrub.dispose();
  pBlossom.dispose();

  const plazaCurbMesh = new THREE.Mesh(safeMerge(plazaCurbGeos), sharedMats.sandstoneCurb);
  plazaCurbMesh.castShadow = true;
  plazaCurbMesh.receiveShadow = true;
  dropoff.add(plazaCurbMesh);

  const plazaShrubMesh = new THREE.Mesh(safeMerge(plazaShrubGeos), hedgeMat);
  plazaShrubMesh.castShadow = true;
  plazaShrubMesh.receiveShadow = true;
  dropoff.add(plazaShrubMesh);

  if (plazaBlossomGeos.length > 0) {
    const plazaBlossomMat = new THREE.MeshStandardMaterial({
      name: 'PlazaBougainvillea',
      color: '#D14A6E',
      roughness: 0.76,
      metalness: 0.0,
      flatShading: true,
    });
    dropoff.add(new THREE.Mesh(safeMerge(plazaBlossomGeos), plazaBlossomMat));
  }

  // Pedestrian Bollards protecting the SW & NE station drop-off plaza edge from the auto/e-rickshaw stand
  const plazaBollardPts = [];
  for (const side of [-1, 1]) {
    for (let bx = -58; bx <= 58; bx += 3.2) {
      // Keep central 3-bay entry steps cleanly open
      if (Math.abs(bx) < 5.2) continue;
      plazaBollardPts.push([bx, side * 15.22]);
    }
  }
  const stBollardBodies = new THREE.InstancedMesh(bollardBodyGeo, sharedMats.roofSlateRib, plazaBollardPts.length);
  const stBollardRings = new THREE.InstancedMesh(bollardRingGeo, sharedMats.tactileYellow, plazaBollardPts.length);
  plazaBollardPts.forEach(([bx, bz], i) => {
    bDummy.position.set(bx, 0.49, bz);
    bDummy.rotation.set(0, 0, 0);
    bDummy.scale.set(1, 1, 1);
    bDummy.updateMatrix();
    stBollardBodies.setMatrixAt(i, bDummy.matrix);
    bDummy.position.set(bx, 0.78, bz);
    bDummy.updateMatrix();
    stBollardRings.setMatrixAt(i, bDummy.matrix);
  });
  stBollardBodies.castShadow = true;
  dropoff.add(stBollardBodies, stBollardRings);

  root.add(dropoff);

  return {
    group: root,
    boomPivot,
    counts: {
      cars: carSlots.length,
      twoWheelers: bikeSlots.length,
      autos: autoXs.length,
      eRickshaws: erickSpots.length,
    },
  };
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
    map: createTrainDestTexture(destText) || null,
    emissive: new THREE.Color('#FFAA28'),
    emissiveIntensity: 0.7,
    roughness: 0.25,
  });
  nightTargets.push({ mat: destMat, day: 0.35, dusk: 0.9, night: 1.5 });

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
  nightTargets.push({ mat: headlightMat, day: 0.65, dusk: 2.0, night: 3.4 });
  nightTargets.push({ mat: taillightMat, day: 0.45, dusk: 1.4, night: 2.5 });

  const bodyGeo = new THREE.BoxGeometry(coachLen, coachH, coachW);
  const bodyMats = [
    sharedTrainMats.end,
    sharedTrainMats.end,
    sharedTrainMats.roof,
    sharedTrainMats.under,
    sharedTrainMats.side,
    sharedTrainMats.side,
  ];

  // Shared merged static trim per middle coach (bogie skirt + 2 roof AC pods) to minimize draw calls
  const midTrimUnderGeos = [];
  addBoxToList(midTrimUnderGeos, coachLen - 0.6, 0.55, coachW - 0.22, 0, 0.36, 0);
  addBoxToList(midTrimUnderGeos, gap + 0.25, coachH - 0.55, coachW - 0.42, -pitch * 0.5, coachH * 0.5 + 0.6, 0);
  const midTrimUnderGeo = safeMerge(midTrimUnderGeos);

  const rearTrimUnderGeos = [];
  addBoxToList(rearTrimUnderGeos, coachLen - 0.6, 0.55, coachW - 0.22, 0, 0.36, 0);
  const rearTrimUnderGeo = safeMerge(rearTrimUnderGeos);

  const roofPodsGeos = [];
  addBoxToList(roofPodsGeos, 3.8, 0.38, 1.9, -5.2, coachH + 0.78, 0);
  addBoxToList(roofPodsGeos, 3.8, 0.38, 1.9, 5.2, coachH + 0.78, 0);
  const roofPodsGeo = safeMerge(roofPodsGeos);

  const pantoGeos = [];
  addBoxToList(pantoGeos, 1.6, 0.14, 1.4, 0, coachH + 0.69, 0);
  addBoxToList(pantoGeos, 0.18, 0.08, 1.9, 0, coachH + 1.38, 0);
  addBoxToList(pantoGeos, 0.95, 0.08, 0.12, -0.35, coachH + 1.04, 0, 0, 0, 0.68);
  addBoxToList(pantoGeos, 0.95, 0.08, 0.12, 0.35, coachH + 1.04, 0, 0, 0, -0.68);
  const pantoGeo = safeMerge(pantoGeos);

  const noseGeo = new THREE.BoxGeometry(1.5, coachH - 0.22, coachW - 0.08);
  const glassGeo = new THREE.BoxGeometry(0.2, 1.32, coachW - 0.38);
  const blueBandGeo = new THREE.BoxGeometry(0.22, 0.36, coachW - 0.06);
  const destGeo = new THREE.PlaneGeometry(1.75, 0.34);

  const hlGeos = [];
  addBoxToList(hlGeos, 0.14, 0.22, 0.42, coachLen * 0.5 + 1.28, 1.15, -0.95);
  addBoxToList(hlGeos, 0.14, 0.22, 0.42, coachLen * 0.5 + 1.28, 1.15, 0.95);
  const hlMergedGeo = safeMerge(hlGeos);

  const tlGeos = [];
  addBoxToList(tlGeos, 0.14, 0.20, 0.38, -coachLen * 0.5 - 1.28, 1.15, -0.95);
  addBoxToList(tlGeos, 0.14, 0.20, 0.38, -coachLen * 0.5 - 1.28, 1.15, 0.95);
  const tlMergedGeo = safeMerge(tlGeos);

  for (let i = 0; i < coachCount; i++) {
    const cg = new THREE.Group();
    cg.name = `${name}_Coach${i + 1}`;

    const body = new THREE.Mesh(bodyGeo, bodyMats);
    body.position.y = coachH * 0.5 + 0.62;
    body.castShadow = true;
    body.receiveShadow = true;
    cg.add(body);

    const under = new THREE.Mesh(i < coachCount - 1 ? midTrimUnderGeo : rearTrimUnderGeo, sharedTrainMats.under);
    cg.add(under);

    const pods = new THREE.Mesh(roofPodsGeo, sharedTrainMats.roofPod);
    cg.add(pods);

    if (i === 1 || i === 4) {
      cg.add(new THREE.Mesh(pantoGeo, sharedTrainMats.under));
    }

    // Front driver cab (coach 0, facing +X)
    if (i === 0) {
      const nose = new THREE.Mesh(noseGeo, sharedTrainMats.end);
      nose.position.set(coachLen * 0.5 + 0.55, coachH * 0.5 + 0.56, 0);
      nose.castShadow = true;
      cg.add(nose);

      const glass = new THREE.Mesh(glassGeo, sharedTrainMats.windshield);
      glass.position.set(coachLen * 0.5 + 1.24, coachH * 0.65 + 0.58, 0);
      glass.rotation.z = 0.14;
      cg.add(glass);

      const blueBand = new THREE.Mesh(blueBandGeo, sharedTrainMats.dmrcBlue);
      blueBand.position.set(coachLen * 0.5 + 1.24, 1.72, 0);
      cg.add(blueBand);

      const dest = new THREE.Mesh(destGeo, destMat);
      dest.position.set(coachLen * 0.5 + 1.28, 3.68, 0);
      dest.rotation.y = Math.PI * 0.5;
      cg.add(dest);

      cg.add(new THREE.Mesh(hlMergedGeo, headlightMat));
    }

    // Rear cab (coach 5, facing -X)
    if (i === coachCount - 1) {
      const nose = new THREE.Mesh(noseGeo, sharedTrainMats.end);
      nose.position.set(-coachLen * 0.5 - 0.55, coachH * 0.5 + 0.56, 0);
      cg.add(nose);

      const glass = new THREE.Mesh(glassGeo, sharedTrainMats.windshield);
      glass.position.set(-coachLen * 0.5 - 1.24, coachH * 0.65 + 0.58, 0);
      glass.rotation.z = -0.14;
      cg.add(glass);

      const blueBand = new THREE.Mesh(blueBandGeo, sharedTrainMats.dmrcBlue);
      blueBand.position.set(-coachLen * 0.5 - 1.24, 1.72, 0);
      cg.add(blueBand);

      cg.add(new THREE.Mesh(tlMergedGeo, taillightMat));
    }

    root.add(cg);
    coaches.push(cg);
  }

  return { root, coaches, pitch };
}

// -----------------------------------------------------------------------------
// Main Export: buildMetro(osmData, ctx)
// -----------------------------------------------------------------------------

export function buildMetro(osmData, ctx = {}) {
  const group = new THREE.Group();
  group.name = 'DelhiMetroBlueLine';

  const nightTargets = [];

  const tracks = osmData?.metro?.tracks || [];
  if (tracks.length < 2) {
    return { group, update() {} };
  }

  // Pull curated coordinates if provided via ctx.curated
  const heroStationSpec = ctx?.curated?.heroLandmarks?.metroStation || {};
  const s10Pos = heroStationSpec.center || S10_DEFAULT_POS;
  const s10Length = heroStationSpec.length || 138;
  const s10Width = heroStationSpec.width || 23.5;
  const s11Pos = S11_DEFAULT_POS;

  // Convert OSM track arrays to smooth Vector3 curves at rail level
  const rawT0 = tracks[0].points.map(([x, z]) => new THREE.Vector3(x, RAIL_TOP_Y, z));
  const rawT1 = tracks[1].points.map(([x, z]) => new THREE.Vector3(x, RAIL_TOP_Y, z));

  const track0Curve = new THREE.CatmullRomCurve3(rawT0, false, 'centripetal', 0.25);
  const track1Curve = new THREE.CatmullRomCurve3(rawT1, false, 'centripetal', 0.25);

  // Unified centerline curve between both parallel tracks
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

  function getNearestTrackInfo(targetXZ) {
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
      angleY: -Math.atan2(tan.z, tan.x),
    };
  }

  const s10Info = getNearestTrackInfo(s10Pos);
  const s11Info = getNearestTrackInfo(s11Pos);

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
  const t0S10U = findStationU(track0Curve, s10Pos);
  const t1S10U = findStationU(track1Curve, s10Pos);

  // --- Shared PBR Materials (Photo-Matched Palette) ---
  const concreteTex = createConcreteTexture();
  const portalCreamTex = createCreamPortalTexture();
  const seafoamRoofTex = createSeafoamRoofTexture();
  const portalGlassTex = createPortalGlassTexture();
  const trainSideTex = createTrainSideTexture();

  const sharedMats = {
    concrete: new THREE.MeshStandardMaterial({
      name: 'MetroConcrete',
      map: concreteTex || null,
      color: '#D2CCC0',
      roughness: 0.86,
      metalness: 0.02,
    }),
    concreteDark: new THREE.MeshStandardMaterial({
      name: 'MetroConcreteDark',
      color: '#8E8980',
      roughness: 0.90,
      metalness: 0.02,
    }),
    sandstoneCurb: new THREE.MeshStandardMaterial({
      name: 'MetroSandstoneCurb',
      color: '#C4956E',
      roughness: 0.84,
      metalness: 0.02,
    }),
    portalCream: new THREE.MeshStandardMaterial({
      name: 'MetroPortalCream',
      map: portalCreamTex || null,
      color: '#EDE9DF',
      roughness: 0.72,
      metalness: 0.04,
    }),
    concourseCharcoal: new THREE.MeshStandardMaterial({
      name: 'MetroConcourseCharcoal',
      color: '#3F4950',
      roughness: 0.68,
      metalness: 0.14,
    }),
    roofSeafoam: new THREE.MeshStandardMaterial({
      name: 'MetroRoofSeafoamCyan',
      map: seafoamRoofTex.map || null,
      color: '#8EC6CF',
      emissive: new THREE.Color('#7AC4D2'),
      emissiveMap: seafoamRoofTex.emissiveMap || null,
      emissiveIntensity: 0.0,
      roughness: 0.44,
      metalness: 0.24,
      side: THREE.DoubleSide,
    }),
    roofSlateRib: new THREE.MeshStandardMaterial({
      name: 'MetroRoofSlateRib',
      color: '#52646D',
      roughness: 0.48,
      metalness: 0.46,
    }),
    louverDark: new THREE.MeshStandardMaterial({
      name: 'MetroLouverDark',
      color: '#2B363E',
      roughness: 0.72,
      metalness: 0.22,
    }),
    portalGlass: new THREE.MeshStandardMaterial({
      name: 'MetroPortalGlass',
      map: portalGlassTex.map || null,
      color: '#FFFFFF',
      emissive: new THREE.Color('#FFD996'),
      emissiveMap: portalGlassTex.emissiveMap || null,
      emissiveIntensity: 0.0,
      roughness: 0.14,
      metalness: 0.65,
    }),
    portalTransom: new THREE.MeshStandardMaterial({
      name: 'MetroPortalTransom',
      color: '#D4D0C6',
      roughness: 0.42,
      metalness: 0.35,
    }),
    dmrcBlue: new THREE.MeshStandardMaterial({
      name: 'DMRCBlueLineBand',
      color: '#0066B8',
      emissive: new THREE.Color('#0B4E94'),
      emissiveIntensity: 0.0,
      roughness: 0.36,
      metalness: 0.20,
    }),
    steelTruss: new THREE.MeshStandardMaterial({
      name: 'MetroCatenarySteel',
      color: '#8F9AA2',
      roughness: 0.40,
      metalness: 0.62,
    }),
    steelLight: new THREE.MeshStandardMaterial({
      name: 'MetroSteelLight',
      color: '#C2C8CE',
      roughness: 0.34,
      metalness: 0.62,
    }),
    platformDeck: new THREE.MeshStandardMaterial({
      name: 'MetroPlatformDeck',
      color: '#C9C4BA',
      roughness: 0.80,
      metalness: 0.04,
    }),
    tactileYellow: new THREE.MeshStandardMaterial({
      name: 'MetroTactileYellow',
      color: '#E2B834',
      roughness: 0.62,
      metalness: 0.04,
    }),
    platformEdgeLight: new THREE.MeshStandardMaterial({
      name: 'MetroPlatformEdgeLight',
      color: '#FFF6DE',
      emissive: new THREE.Color('#FFE4A8'),
      emissiveIntensity: 0.1,
      roughness: 0.28,
    }),
    platformTubeLight: new THREE.MeshStandardMaterial({
      name: 'MetroPlatformTubeLight',
      color: '#F5FAFF',
      emissive: new THREE.Color('#FFEAC2'),
      emissiveIntensity: 0.1,
      roughness: 0.2,
    }),
  };

  nightTargets.push({ mat: sharedMats.roofSeafoam, day: 0.0, dusk: 0.22, night: 0.62 });
  nightTargets.push({ mat: sharedMats.portalGlass, day: 0.0, dusk: 0.65, night: 1.28 });
  nightTargets.push({ mat: sharedMats.dmrcBlue, day: 0.0, dusk: 0.16, night: 0.38 });
  nightTargets.push({ mat: sharedMats.platformEdgeLight, day: 0.05, dusk: 0.8, night: 2.0 });
  nightTargets.push({ mat: sharedMats.platformTubeLight, day: 0.05, dusk: 1.1, night: 2.8 });

  // =========================================================================
  // 1. ELEVATED PRECAST CONCRETE VIADUCT (Swept U-Girder + Parapets + Rails)
  // =========================================================================
  const viaductGroup = new THREE.Group();
  viaductGroup.name = 'MetroViaduct';

  const sweepSegs = 210;
  const deckProfile = [
    [-2.75, 6.95], // bottom-left girder soffit
    [2.75, 6.95],  // bottom-right girder soffit
    [4.45, 8.45],  // flared wing right
    [5.15, 8.45],  // slab edge right
    [5.35, 10.22], // parapet outer top right
    [4.88, 10.22], // parapet inner top right
    [4.68, 8.95],  // inner deck right
    [-4.68, 8.95], // inner deck left
    [-4.88, 10.22],// parapet inner top left
    [-5.35, 10.22],// parapet outer top left
    [-5.15, 8.45], // slab edge left
    [-4.45, 8.45], // flared wing left
    [-2.75, 6.95], // close loop
  ];
  const deckGeo = buildSweptProfile(centerCurve, deckProfile, sweepSegs, 0.025);
  const deckMesh = new THREE.Mesh(deckGeo, sharedMats.concrete);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  viaductGroup.add(deckMesh);

  // Clean subtle DMRC royal-blue stripe along both exterior viaduct parapets (merged into 1 mesh!)
  const stripeRight = buildSweptProfile(
    centerCurve,
    [
      [5.31, 9.52],
      [5.37, 9.52],
      [5.39, 9.90],
      [5.33, 9.90],
    ],
    sweepSegs,
    0.02
  );
  const stripeLeft = buildSweptProfile(
    centerCurve,
    [
      [-5.33, 9.90],
      [-5.39, 9.90],
      [-5.37, 9.52],
      [-5.31, 9.52],
    ],
    sweepSegs,
    0.02
  );
  viaductGroup.add(
    new THREE.Mesh(safeMerge([prepGeo(stripeRight), prepGeo(stripeLeft)]), sharedMats.dmrcBlue)
  );
  stripeRight.dispose();
  stripeLeft.dispose();

  // Broad-gauge steel rails (1.676m gauge) on both tracks (merged into 1 draw call!)
  const railMat = new THREE.MeshStandardMaterial({
    name: 'MetroSteelRails',
    color: '#6E747C',
    roughness: 0.35,
    metalness: 0.85,
  });
  const halfGauge = 0.838;
  const railGeos = [];
  for (const tc of [track0Curve, track1Curve]) {
    for (const side of [-1, 1]) {
      const off = side * halfGauge;
      const rg = buildSweptProfile(
        tc,
        [
          [off - 0.06, RAIL_TOP_Y - 0.14],
          [off + 0.06, RAIL_TOP_Y - 0.14],
          [off + 0.05, RAIL_TOP_Y],
          [off - 0.05, RAIL_TOP_Y],
        ],
        160,
        0.04
      );
      railGeos.push(prepGeo(rg));
      rg.dispose();
    }
  }
  viaductGroup.add(new THREE.Mesh(safeMerge(railGeos), railMat));

  // Instanced concrete sleepers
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
  // 2. CHAMFERED FLARED PIERS & 25kV CATENARY PORTALS (InstancedMesh)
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

    const distS10 = Math.hypot(p.x - s10Pos[0], p.z - s10Pos[1]);
    const distS11 = Math.hypot(p.x - s11Pos[0], p.z - s11Pos[1]);
    const inStation = distS10 < s10Length * 0.5 + 3 || distS11 < 56;

    if (!inStation) {
      let px = p.x;
      let pz = p.z;
      if (isInsideMajorRoad(px, pz, roadSegs, 3.0)) {
        const altU = Math.min(0.99, (d + 11) / centerLen);
        const ap = centerCurve.getPointAt(altU);
        if (!isInsideMajorRoad(ap.x, ap.z, roadSegs, 2.5)) {
          px = ap.x;
          pz = ap.z;
        } else {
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

      dummy.position.set(px, 0.34, pz);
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

  // Chamfered octagonal flared DMRC pier shaft + sculpted tapered hammerhead cap
  const pierShaftGeo = new THREE.CylinderGeometry(1.18, 1.02, 6.1, 8);
  pierShaftGeo.rotateY(Math.PI / 8);

  const capShape = new THREE.Shape();
  capShape.moveTo(-1.35, -0.58);
  capShape.lineTo(1.35, -0.58);
  capShape.lineTo(3.35, 0.15);
  capShape.lineTo(3.35, 0.58);
  capShape.lineTo(-3.35, 0.58);
  capShape.lineTo(-3.35, 0.15);
  capShape.closePath();
  const pierCapExtrude = new THREE.ExtrudeGeometry(capShape, {
    depth: 2.4,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.1,
    bevelSegments: 1,
  });
  pierCapExtrude.translate(0, 0, -1.2);
  pierCapExtrude.rotateY(Math.PI * 0.5); // span transverse across viaduct (local Z)

  const pierPlinthGeo = new THREE.CylinderGeometry(1.42, 1.62, 0.68, 8);
  pierPlinthGeo.rotateY(Math.PI / 8);

  if (pierMatrices.length > 0) {
    const piers = new THREE.InstancedMesh(pierShaftGeo, sharedMats.concrete, pierMatrices.length);
    const caps = new THREE.InstancedMesh(pierCapExtrude, sharedMats.concrete, capMatrices.length);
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
  // 3. HERO DWARKA SECTOR 10 METRO STATION & COHESIVE SECTOR 11 PAVILION
  // =========================================================================
  const heroStation = buildPhotoMatchedStation({
    name: 'DwarkaSector10Station',
    pos: s10Pos,
    angleY: s10Info.angleY,
    length: s10Length,
    width: s10Width,
    hindi: 'द्वारका सेक्टर 10',
    english: 'Dwarka Sector 10',
    isHero: true,
    sharedMats,
    nightTargets,
  });
  group.add(heroStation);

  const sec11Station = buildPhotoMatchedStation({
    name: 'DwarkaSector11Station',
    pos: s11Pos,
    angleY: s11Info.angleY,
    length: 108,
    width: 21.8,
    hindi: 'द्वारका सेक्टर 11',
    english: 'Dwarka Sector 11',
    isHero: false,
    sharedMats,
    nightTargets,
  });
  group.add(sec11Station);

  // =========================================================================
  // 4. PACKED SW METRO PARKING LOT + DROP-OFF AUTO / E-RICKSHAW QUEUE
  // =========================================================================
  const parkingAndDropoff = buildMetroParkingAndDropoff({
    parkingSpec: heroStationSpec.parking,
    stationPos: s10Pos,
    stationAngleY: s10Info.angleY,
    sharedMats,
    nightTargets,
  });
  group.add(parkingAndDropoff.group);

  // =========================================================================
  // 5. TWO ANIMATED 6-COACH STAINLESS-STEEL BLUE LINE TRAINS
  // =========================================================================
  const sharedTrainMats = {
    side: new THREE.MeshStandardMaterial({
      name: 'MetroTrainStainlessSide',
      map: trainSideTex.map || null,
      color: '#FFFFFF',
      emissive: new THREE.Color('#FFE0A0'),
      emissiveMap: trainSideTex.emissiveMap || null,
      emissiveIntensity: 0.15,
      roughness: 0.24,
      metalness: 0.74,
    }),
    end: new THREE.MeshStandardMaterial({
      name: 'MetroTrainStainlessEnd',
      color: '#D0D6DC',
      roughness: 0.24,
      metalness: 0.78,
    }),
    roof: new THREE.MeshStandardMaterial({
      name: 'MetroTrainRoof',
      color: '#B8BFC7',
      roughness: 0.40,
      metalness: 0.56,
    }),
    roofPod: new THREE.MeshStandardMaterial({
      name: 'MetroTrainRoofPod',
      color: '#9BA2AA',
      roughness: 0.48,
      metalness: 0.45,
    }),
    under: new THREE.MeshStandardMaterial({
      name: 'MetroTrainUnder',
      color: '#2A2E34',
      roughness: 0.76,
      metalness: 0.28,
    }),
    windshield: new THREE.MeshStandardMaterial({
      name: 'MetroTrainWindshield',
      color: '#162028',
      roughness: 0.08,
      metalness: 0.52,
    }),
    dmrcBlue: sharedMats.dmrcBlue,
  };
  nightTargets.push({ mat: sharedTrainMats.side, day: 0.05, dusk: 0.72, night: 1.65 });

  const trainA = buildMetroTrain(
    'BlueLineTrain_Eastbound',
    'NOIDA ELEC CITY',
    sharedTrainMats,
    nightTargets
  );
  group.add(trainA.root);

  const trainB = buildMetroTrain(
    'BlueLineTrain_Westbound',
    'DWARKA SEC-21',
    sharedTrainMats,
    nightTargets
  );
  group.add(trainB.root);

  const t0Len = track0Curve.getLength();
  const t1Len = track1Curve.getLength();

  const t0MinD = 420;
  const t0MaxD = Math.min(t0Len - 220, 2600);
  const t1MinD = t1Len - 2600;
  const t1MaxD = t1Len - 420;

  // Frame Train A right as it glides into Dwarka Sector 10 on initial render!
  let trainADist = t0S10U * t0Len - 38;
  let trainBDist = t1S10U * t1Len + 118;

  const trainPosTmp = new THREE.Vector3();
  const trainTanTmp = new THREE.Vector3();

  function placeArticulatedTrain(train, curve, totalLen, leadDist) {
    for (let i = 0; i < train.coaches.length; i++) {
      const d = Math.max(2, Math.min(totalLen - 2, leadDist - i * train.pitch));
      const u = d / totalLen;
      curve.getPointAt(u, trainPosTmp);
      curve.getTangentAt(u, trainTanTmp);
      const cg = train.coaches[i];
      cg.position.set(trainPosTmp.x, RAIL_TOP_Y + 0.04, trainPosTmp.z);
      cg.rotation.set(0, -Math.atan2(trainTanTmp.z, trainTanTmp.x), 0);
    }
  }

  placeArticulatedTrain(trainA, track0Curve, t0Len, trainADist);
  placeArticulatedTrain(trainB, track1Curve, t1Len, trainBDist);

  // Smooth station deceleration curve through Dwarka Sector 10
  function computeSpeed(currentD, totalLen, stationU) {
    const cruise = 22.0; // m/s (~79 km/h)
    const minSpeed = 4.2; // gentle glide through platform
    const stationD = stationU * totalLen;
    const delta = Math.abs(currentD - stationD);
    if (delta > 185) return cruise;
    const k = delta / 185;
    const smooth = k * k * (3 - 2 * k);
    return minSpeed + (cruise - minSpeed) * smooth;
  }

  let lastNightAmount = -1;

  function applyLighting(nightAmount) {
    const n = Math.max(0, Math.min(1, nightAmount ?? 0.35));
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
      if (t.matOpacity) t.matOpacity.opacity = val;
      if (t.light) t.light.intensity = val;
    }
  }

  const initialNight = ctx?.getLightingState?.()?.nightAmount ?? 0.2;
  applyLighting(initialNight);
  lastNightAmount = initialNight;

  return {
    group,
    update(dt, elapsed, lightingState) {
      const safeDt = Math.min(dt || 0, 0.1);

      // Update articulated train motion
      const vA = computeSpeed(trainADist, t0Len, t0S10U);
      const vB = computeSpeed(trainBDist, t1Len, t1S10U);
      trainADist += vA * safeDt;
      trainBDist += vB * safeDt;

      if (trainADist > t0MaxD) trainADist = t0MinD;
      if (trainBDist > t1MaxD) trainBDist = t1MinD;

      placeArticulatedTrain(trainA, track0Curve, t0Len, trainADist);
      placeArticulatedTrain(trainB, track1Curve, t1Len, trainBDist);

      // Gentle periodic parking boom-barrier lift cycle (every 18s)
      if (parkingAndDropoff.boomPivot) {
        const cyc = (elapsed || 0) % 18;
        let lift = 0;
        if (cyc > 2 && cyc < 5) lift = (cyc - 2) / 3;
        else if (cyc >= 5 && cyc < 8) lift = 1;
        else if (cyc >= 8 && cyc < 11) lift = 1 - (cyc - 8) / 3;
        const smoothLift = lift * lift * (3 - 2 * lift);
        parkingAndDropoff.boomPivot.rotation.z = smoothLift * 1.18;
      }

      // Update dusk/night emissives & lights when lighting changes
      const nAmt = lightingState?.nightAmount ?? 0.35;
      if (Math.abs(nAmt - lastNightAmount) > 0.005) {
        lastNightAmount = nAmt;
        applyLighting(nAmt);
      }
    },
  };
}
