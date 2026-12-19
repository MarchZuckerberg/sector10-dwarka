import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Sector 10 Dwarka — Lush Park-Emerald Base Terrain, Stylized DDA Roads,
 * Black-White & Yellow-Black Curbs, Octagonal Streetlights, 6 DTC Bus Shelters,
 * & Sculpted Low-Poly Left-Hand-Drive Indian Traffic
 *
 * Coordinate system: +x East, +z South (North is -z), +y Up, meters.
 * Layering (strictly separated to avoid z-fighting):
 *   BaseGroundPlane (main.js) : y = -0.18
 *   Base Terrain              : y =  0.00
 *   Service roads             : y =  0.052
 *   Residential / unclass.    : y =  0.054
 *   Secondary link            : y =  0.055
 *   Tertiary roads            : y =  0.056
 *   Secondary roads           : y =  0.058
 *   Footways / paths          : y =  0.062
 *   Sidewalks (outer offset)  : y =  0.080 (with skirt down to y = 0.0)
 *   Markings / lane lines     : y =  tierY + 0.007
 *   Streetlight ground pools  : y =  0.095
 */

// ---------------------------------------------------------------------------
// Deterministic seeded PRNG
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Node-safe CanvasTexture helper (runs cleanly in browser & headless Node)
// ---------------------------------------------------------------------------
function makeCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext ? canvas.getContext('2d') : null;
  return ctx ? { canvas, ctx } : null;
}

function makeFallbackTexture(r = 128, g = 128, b = 128, a = 255, isColor = true) {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// Normalize BufferGeometry for safe mergeGeometries (non-indexed, position+normal only)
function prepGeo(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  // Strip UV so heterogeneous primitives merge cleanly without attribute mismatch
  if (g.attributes.uv) g.deleteAttribute('uv');
  return g;
}

function safeMerge(geos) {
  const prepped = geos.map(prepGeo);
  const merged = mergeGeometries(prepped, false);
  for (const g of prepped) g.dispose();
  return merged;
}

// ---------------------------------------------------------------------------
// Fast flat geometry builder (guaranteed consistent normals/UVs/indices)
// ---------------------------------------------------------------------------
class GeoBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.indices = [];
  }

  get vertexCount() {
    return this.positions.length / 3;
  }

  addVertex(x, y, z, nx, ny, nz, u, v) {
    const idx = this.positions.length / 3;
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    return idx;
  }

  addUpQuad(lx0, lz0, rx0, rz0, lx1, lz1, rx1, rz1, y, u0, v0, u1, v1) {
    const i0 = this.addVertex(lx0, y, lz0, 0, 1, 0, u0, v0);
    const i1 = this.addVertex(rx0, y, rz0, 0, 1, 0, u1, v0);
    const i2 = this.addVertex(lx1, y, lz1, 0, 1, 0, u0, v1);
    const i3 = this.addVertex(rx1, y, rz1, 0, 1, 0, u1, v1);
    this.indices.push(i0, i1, i2, i1, i3, i2);
  }

  addSideQuad(ax, az, bx, bz, yBot, yTop, nx, ny, nz, u0, v0, u1, v1) {
    const i0 = this.addVertex(ax, yBot, az, nx, ny, nz, u0, v0);
    const i1 = this.addVertex(bx, yBot, bz, nx, ny, nz, u1, v0);
    const i2 = this.addVertex(ax, yTop, az, nx, ny, nz, u0, v1);
    const i3 = this.addVertex(bx, yTop, bz, nx, ny, nz, u1, v1);
    this.indices.push(i0, i1, i2, i1, i3, i2);
  }

  addDisc(cx, cz, radius, y, segments = 8, uvScale = 0.08) {
    const center = this.addVertex(cx, y, cz, 0, 1, 0, 0.5, 0.5);
    const ring = [];
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      ring.push(
        this.addVertex(
          cx + dx * radius,
          y,
          cz + dz * radius,
          0,
          1,
          0,
          0.5 + dx * radius * uvScale,
          0.5 + dz * radius * uvScale
        )
      );
    }
    for (let i = 0; i < segments; i++) {
      this.indices.push(center, ring[i + 1], ring[i]);
    }
  }

  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geo.setIndex(this.indices);
    geo.computeBoundingSphere();
    return geo;
  }
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures
// ---------------------------------------------------------------------------

/**
 * Sunlit Delhi warm-sage & dusty-earth procedural mosaic varying organically between
 * warm park grass, sunlit sage turf, dry Delhi ochre earth, and subtle urban parcel grain.
 */
function createGroundTexture() {
  const size = 512;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(114, 134, 84, 255, true);
  const { canvas, ctx } = surface;
  const rng = mulberry32(10109);

  // Sunlit warm Delhi sage base (never dark muddy olive)
  ctx.fillStyle = '#6E854F';
  ctx.fillRect(0, 0, size, size);

  // Subtle urban parcel & meadow mosaic quilt (warm park grass + sage + dry ochre earth)
  const cell = 64;
  const parcelTones = ['#637C47', '#748B54', '#7E8E5D', '#8C8962', '#69824C', '#948B68'];
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      ctx.fillStyle = parcelTones[Math.floor(rng() * parcelTones.length)];
      ctx.globalAlpha = 0.36;
      ctx.fillRect(x, y, cell, cell);
    }
  }
  ctx.globalAlpha = 1.0;

  // Soft sunlit warm grass, dusty Delhi ochre earth & leafy shade dapples
  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 20 + rng() * 58;
    const tone = rng();
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (tone < 0.38) {
      grad.addColorStop(0, `rgba(124, 152, 84, ${0.16 + rng() * 0.11})`); // sunlit warm park grass
    } else if (tone < 0.72) {
      grad.addColorStop(0, `rgba(166, 148, 106, ${0.15 + rng() * 0.11})`); // dry Delhi ochre earth
    } else {
      grad.addColorStop(0, `rgba(78, 104, 56, ${0.13 + rng() * 0.09})`); // lush shaded sage
    }
    grad.addColorStop(1, 'rgba(110, 133, 79, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle sunlit urban parcel mowing & terrain contour bands
  ctx.save();
  for (let i = -size; i < size * 2; i += 32) {
    ctx.fillStyle = i % 64 === 0 ? 'rgba(170, 184, 122, 0.05)' : 'rgba(62, 78, 44, 0.04)';
    ctx.save();
    ctx.translate(i, 0);
    ctx.rotate(Math.PI / 8);
    ctx.fillRect(0, -size, 16, size * 3);
    ctx.restore();
  }
  ctx.restore();

  // Warm sandstone dust & grass micro-grain
  for (let i = 0; i < 4800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1.2 + rng() * 2.0;
    const r = rng();
    if (r < 0.38) ctx.fillStyle = 'rgba(182, 168, 124, 0.13)'; // sunlit dusty ochre speck
    else if (r < 0.74) ctx.fillStyle = 'rgba(138, 168, 92, 0.12)'; // warm grass highlight
    else ctx.fillStyle = 'rgba(60, 76, 42, 0.10)'; // fine earth shade
    ctx.fillRect(x, y, s, s);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(96, 96);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Crisp charcoal-slate DDA asphalt (#383C42) with subtle polished tire-track roughness sheen.
 */
function createAsphaltTextures(
  baseHex = '#383C42',
  trackRoughness = 0.48,
  shoulderRoughness = 0.84
) {
  const size = 512;
  const colSurf = makeCanvas(size, size);
  const rghSurf = makeCanvas(size, size);
  if (!colSurf || !rghSurf) {
    return {
      map: makeFallbackTexture(56, 60, 66, 255, true),
      roughnessMap: makeFallbackTexture(180, 180, 180, 255, false),
    };
  }
  const { canvas: colorCanvas, ctx } = colSurf;
  const { canvas: roughCanvas, ctx: rctx } = rghSurf;
  const rng = mulberry32(baseHex === '#383C42' ? 20207 : 30309);

  // Clean charcoal-slate asphalt base
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle cross-road crown tone
  const crownGrad = ctx.createLinearGradient(0, 0, size, 0);
  crownGrad.addColorStop(0, 'rgba(68, 73, 80, 0.22)');
  crownGrad.addColorStop(0.22, 'rgba(50, 54, 60, 0.06)');
  crownGrad.addColorStop(0.5, 'rgba(64, 69, 76, 0.12)');
  crownGrad.addColorStop(0.78, 'rgba(50, 54, 60, 0.06)');
  crownGrad.addColorStop(1, 'rgba(68, 73, 80, 0.22)');
  ctx.fillStyle = crownGrad;
  ctx.fillRect(0, 0, size, size);

  const baseRoughVal = Math.round(Math.max(0, Math.min(1, shoulderRoughness)) * 255);
  rctx.fillStyle = `rgb(${baseRoughVal}, ${baseRoughVal}, ${baseRoughVal})`;
  rctx.fillRect(0, 0, size, size);

  // Longitudinal tire-track sheen bands
  const trackRoughVal = Math.round(Math.max(0, Math.min(1, trackRoughness)) * 255);
  const tracks = [0.22, 0.36, 0.64, 0.78];
  for (const frac of tracks) {
    const cx = frac * size;
    const halfBand = 36;
    const grad = ctx.createLinearGradient(cx - halfBand, 0, cx + halfBand, 0);
    grad.addColorStop(0, 'rgba(28, 31, 36, 0)');
    grad.addColorStop(0.35, 'rgba(30, 34, 40, 0.20)');
    grad.addColorStop(0.5, 'rgba(26, 29, 35, 0.28)');
    grad.addColorStop(0.65, 'rgba(30, 34, 40, 0.20)');
    grad.addColorStop(1, 'rgba(28, 31, 36, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - halfBand, 0, halfBand * 2, size);

    const rgrad = rctx.createLinearGradient(cx - halfBand, 0, cx + halfBand, 0);
    rgrad.addColorStop(0, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0)`);
    rgrad.addColorStop(0.35, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0.70)`);
    rgrad.addColorStop(0.5, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0.94)`);
    rgrad.addColorStop(0.65, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0.70)`);
    rgrad.addColorStop(1, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0)`);
    rctx.fillStyle = rgrad;
    rctx.fillRect(cx - halfBand, 0, halfBand * 2, size);
  }

  // Crisp fine aggregate bitumen micro-grain
  for (let i = 0; i < 6200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 1.5;
    const light = rng() > 0.48;
    ctx.fillStyle = light ? 'rgba(156, 162, 170, 0.075)' : 'rgba(22, 24, 29, 0.12)';
    ctx.fillRect(x, y, s, s);
    rctx.fillStyle = light ? 'rgba(235, 235, 235, 0.08)' : 'rgba(105, 105, 105, 0.09)';
    rctx.fillRect(x, y, s, s);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return { map, roughnessMap };
}

/**
 * Interlocking grey-terracotta DDA concrete paver footpath texture.
 */
function createPaverTexture() {
  const size = 256;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(162, 148, 138, 255, true);
  const { canvas, ctx } = surface;
  const rng = mulberry32(40404);

  // Clean grout base
  ctx.fillStyle = '#6c6862';
  ctx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 12;
  const cw = size / cols;
  const ch = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw + ((r % 2) * cw) / 2;
      const y = r * ch;
      const isTerracotta = (r + c) % 3 === 0;
      const base = isTerracotta ? [174, 106, 86] : [168, 165, 158];
      const jitter = Math.floor((rng() - 0.5) * 12);
      ctx.fillStyle = `rgb(${base[0] + jitter}, ${base[1] + jitter}, ${base[2] + jitter})`;
      const px = x % size;
      ctx.fillRect(px + 1.5, y + 1.5, cw - 3, ch - 3);
      if (px + cw > size) {
        ctx.fillRect(px - size + 1.5, y + 1.5, cw - 3, ch - 3);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Authentic Dwarka alternating concrete curb stripes:
 *   variant 'bw': crisp white (#EAE8E2) & charcoal-black (#242629)
 *   variant 'yb': warm Delhi yellow (#E2B13C) & charcoal-black (#242629)
 */
function createCurbStripeTexture(variant = 'bw') {
  const surface = makeCanvas(128, 256);
  if (!surface) {
    return variant === 'bw'
      ? makeFallbackTexture(234, 232, 226, 255, true)
      : makeFallbackTexture(226, 177, 60, 255, true);
  }
  const { canvas, ctx } = surface;
  const rng = mulberry32(variant === 'bw' ? 50501 : 50509);

  const stripeH = canvas.height / 2;
  ctx.fillStyle = variant === 'bw' ? '#EAE8E2' : '#E2B13C';
  ctx.fillRect(0, 0, canvas.width, stripeH);
  ctx.fillStyle = '#242629';
  ctx.fillRect(0, stripeH, canvas.width, stripeH);

  // Subtle concrete micro-texture
  for (let i = 0; i < 500; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255, 252, 244, 0.10)' : 'rgba(20, 22, 26, 0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp curbstone mortar joint
  ctx.fillStyle = 'rgba(28, 28, 30, 0.42)';
  ctx.fillRect(0, stripeH - 2, canvas.width, 4);
  ctx.fillRect(0, 0, canvas.width, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Crisp backlit DTC Bus Queue Shelter fascia signage texture.
 */
function createBusShelterSignTexture() {
  const surface = makeCanvas(512, 96);
  if (!surface) return makeFallbackTexture(30, 90, 168, 255, true);
  const { canvas, ctx } = surface;

  // Royal DTC Blue fascia
  ctx.fillStyle = '#1B559C';
  ctx.fillRect(0, 0, 512, 96);

  // Crisp cyan-white top & bottom trim lines
  ctx.fillStyle = '#56A4E6';
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillStyle = '#E8EEF5';
  ctx.fillRect(0, 88, 512, 8);

  // Yellow bus badge on left
  ctx.fillStyle = '#F2C230';
  ctx.fillRect(18, 20, 56, 56);
  ctx.fillStyle = '#163B6B';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DTC', 46, 49);

  // Main stop label
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SECTOR 10 DWARKA', 92, 42);
  ctx.fillStyle = '#C9E2FA';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('DELHI TRANSPORT CORP. · BUS QUEUE SHELTER', 92, 70);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createLightPoolTexture() {
  const size = 128;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(255, 195, 110, 120, true);
  const { canvas, ctx } = surface;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 208, 134, 0.85)');
  grad.addColorStop(0.32, 'rgba(255, 178, 88, 0.42)');
  grad.addColorStop(0.68, 'rgba(255, 150, 62, 0.12)');
  grad.addColorStop(1, 'rgba(255, 140, 50, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createLampHaloTexture() {
  const size = 128;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(255, 210, 140, 128, true);
  const { canvas, ctx } = surface;
  const c = size * 0.5;

  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 250, 232, 1.0)');
  grad.addColorStop(0.11, 'rgba(255, 224, 158, 0.92)');
  grad.addColorStop(0.28, 'rgba(255, 184, 88, 0.56)');
  grad.addColorStop(0.54, 'rgba(255, 146, 52, 0.20)');
  grad.addColorStop(0.80, 'rgba(240, 112, 32, 0.045)');
  grad.addColorStop(1.0, 'rgba(235, 98, 22, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHeadlightBeamTexture() {
  const w = 128;
  const h = 256;
  const surface = makeCanvas(w, h);
  if (!surface) return makeFallbackTexture(255, 240, 200, 96, true);
  const { canvas, ctx } = surface;

  const origins = [0.34 * w, 0.66 * w];
  ctx.globalCompositeOperation = 'lighter';

  for (const ox of origins) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox - w * 0.08, 0);
    ctx.lineTo(ox + w * 0.08, 0);
    ctx.lineTo(ox + w * 0.34, h);
    ctx.lineTo(ox - w * 0.34, h);
    ctx.closePath();

    ctx.translate(ox, h * 0.06);
    ctx.scale(0.36, 1.0);
    const r = h * 0.92;
    const grad = ctx.createRadialGradient(0, 0, 2, 0, h * 0.14, r);
    grad.addColorStop(0.0, 'rgba(255, 246, 220, 0.64)');
    grad.addColorStop(0.18, 'rgba(255, 238, 198, 0.45)');
    grad.addColorStop(0.50, 'rgba(255, 224, 168, 0.19)');
    grad.addColorStop(0.82, 'rgba(255, 210, 146, 0.04)');
    grad.addColorStop(1.0, 'rgba(255, 200, 130, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-r, -h * 0.06, r * 2, r + h * 0.06);
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'destination-in';
  const fadeV = ctx.createLinearGradient(0, 0, 0, h);
  fadeV.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  fadeV.addColorStop(0.05, 'rgba(255,255,255,1.0)');
  fadeV.addColorStop(0.75, 'rgba(255,255,255,0.85)');
  fadeV.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = fadeV;
  ctx.fillRect(0, 0, w, h);

  const fadeH = ctx.createLinearGradient(0, 0, w, 0);
  fadeH.addColorStop(0.0, 'rgba(255,255,255,0.0)');
  fadeH.addColorStop(0.12, 'rgba(255,255,255,1.0)');
  fadeH.addColorStop(0.88, 'rgba(255,255,255,1.0)');
  fadeH.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = fadeH;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ---------------------------------------------------------------------------
// Road Classification & Geometry Helpers
// ---------------------------------------------------------------------------

// Key Metro Station & District Centre frontage residential roads upgraded with curbs & lamps
const HERO_FRONTAGE_ROAD_IDS = new Set([1081313168, 189447697, 1136379365, 39451643]);

function getRoadSpec(road) {
  const type = road.type || 'residential';
  const oneway = road.oneway === 'yes' || road.oneway === true;
  const rawW = Number(road.width) || 7.5;
  const isHeroFrontage = HERO_FRONTAGE_ROAD_IDS.has(road.id);

  switch (type) {
    case 'primary':
    case 'secondary':
      return {
        tier: 'major',
        y: 0.058,
        width: oneway ? Math.min(rawW, 10.6) : Math.min(rawW, 13.8),
        lanes: Math.max(2, Number(road.lanes) || (oneway ? 3 : 4)),
        oneway,
        curbStyle: 'bw', // Authentic Dwarka black-and-white curbs on main boulevards
        sidewalk: true,
        sidewalkWidth: 2.4,
        markings: true,
        streetlights: true,
      };
    case 'tertiary':
      return {
        tier: 'tertiary',
        y: 0.056,
        width: oneway ? Math.min(rawW, 8.2) : Math.min(rawW, 10.4),
        lanes: Math.max(2, Number(road.lanes) || 2),
        oneway,
        curbStyle: 'yb', // Authentic Dwarka yellow-black curbs on sector avenues
        sidewalk: true,
        sidewalkWidth: 2.0,
        markings: true,
        streetlights: true,
      };
    case 'secondary_link':
      return {
        tier: 'major',
        y: 0.055,
        width: Math.min(rawW, 6.8),
        lanes: 1,
        oneway: true,
        curbStyle: null,
        sidewalk: false,
        sidewalkWidth: 0,
        markings: false,
        streetlights: false,
      };
    case 'residential':
    case 'unclassified':
    case 'living_street':
      return {
        tier: 'local',
        y: 0.054,
        width: isHeroFrontage ? Math.max(rawW, 8.4) : rawW,
        lanes: 2,
        oneway,
        curbStyle: isHeroFrontage ? 'yb' : null,
        sidewalk: isHeroFrontage,
        sidewalkWidth: isHeroFrontage ? 1.85 : 0,
        markings: (type === 'residential' && rawW >= 7.0) || isHeroFrontage,
        streetlights: isHeroFrontage,
      };
    case 'service':
      return {
        tier: 'service',
        y: 0.052,
        width: rawW,
        lanes: 1,
        oneway,
        curbStyle: null,
        sidewalk: false,
        sidewalkWidth: 0,
        markings: false,
        streetlights: false,
      };
    case 'footway':
    case 'path':
    case 'steps':
      return {
        tier: 'footway',
        y: 0.062,
        width: rawW,
        lanes: 1,
        oneway: false,
        curbStyle: null,
        sidewalk: false,
        sidewalkWidth: 0,
        markings: false,
        streetlights: false,
      };
    default:
      return {
        tier: 'local',
        y: 0.053,
        width: Math.min(rawW, 6.5),
        lanes: 1,
        oneway,
        curbStyle: null,
        sidewalk: false,
        sidewalkWidth: 0,
        markings: false,
        streetlights: false,
      };
  }
}

function appendRibbon(builder, pts, halfW, y, uvLenScale = 0.06, addJointDiscs = true) {
  if (!pts || pts.length < 2) return;
  let distAcc = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const tx = dx / len;
    const tz = dz / len;
    const lx = tz * halfW;
    const lz = -tx * halfW;

    const v0 = distAcc * uvLenScale;
    const v1 = (distAcc + len) * uvLenScale;
    distAcc += len;

    builder.addUpQuad(
      ax + lx, az + lz,
      ax - lx, az - lz,
      bx + lx, bz + lz,
      bx - lx, bz - lz,
      y,
      0, v0, 1, v1
    );

    if (addJointDiscs && i > 0) {
      builder.addDisc(ax, az, halfW * 0.995, y - 0.0004, 8, 0.05);
    }
  }

  if (addJointDiscs) {
    const last = pts[pts.length - 1];
    builder.addDisc(pts[0][0], pts[0][1], halfW * 0.995, y - 0.0004, 8, 0.05);
    builder.addDisc(last[0], last[1], halfW * 0.995, y - 0.0004, 8, 0.05);
  }
}

function appendOffsetStrip(builder, pts, offsetFromCenter, stripWidth, y, uvLenScale = 0.2, skirtY = null) {
  if (!pts || pts.length < 2) return;
  const halfS = stripWidth * 0.5;
  let distAcc = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.08) continue;

    const tx = dx / len;
    const tz = dz / len;
    const rx = -tz;
    const rz = tx;

    const cAx = ax + rx * offsetFromCenter;
    const cAz = az + rz * offsetFromCenter;
    const cBx = bx + rx * offsetFromCenter;
    const cBz = bz + rz * offsetFromCenter;

    const v0 = distAcc * uvLenScale;
    const v1 = (distAcc + len) * uvLenScale;
    distAcc += len;

    const laX = cAx - rx * halfS;
    const laZ = cAz - rz * halfS;
    const raX = cAx + rx * halfS;
    const raZ = cAz + rz * halfS;
    const lbX = cBx - rx * halfS;
    const lbZ = cBz - rz * halfS;
    const rbX = cBx + rx * halfS;
    const rbZ = cBz + rz * halfS;

    builder.addUpQuad(laX, laZ, raX, raZ, lbX, lbZ, rbX, rbZ, y, 0, v0, 1, v1);

    if (skirtY !== null) {
      builder.addSideQuad(laX, laZ, lbX, lbZ, skirtY, y, -rx, 0, -rz, 0, v0, 1, v1);
      builder.addSideQuad(rbX, rbZ, raX, raZ, skirtY, y, rx, 0, rz, 0, v0, 1, v1);
    }
  }
}

function appendDashedStrip(builder, pts, offsetFromCenter, lineWidth, y, dashLen = 3.2, gapLen = 4.2) {
  if (!pts || pts.length < 2) return;
  const halfL = lineWidth * 0.5;
  const cycle = dashLen + gapLen;
  let globalDist = 0;

  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const az = pts[i][1];
    const bx = pts[i + 1][0];
    const bz = pts[i + 1][1];
    const dx = bx - ax;
    const dz = bz - az;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 0.4) continue;

    const tx = dx / segLen;
    const tz = dz / segLen;
    const rx = -tz;
    const rz = tx;

    let d = 0;
    let guard = 0;
    while (d < segLen && guard++ < 4000) {
      const phase = (globalDist + d) % cycle;
      if (phase < dashLen) {
        const step = Math.max(0.05, dashLen - phase);
        const endD = Math.min(segLen, d + step);
        if (endD - d > 0.35) {
          const sAx = ax + tx * d + rx * offsetFromCenter;
          const sAz = az + tz * d + rz * offsetFromCenter;
          const sBx = ax + tx * endD + rx * offsetFromCenter;
          const sBz = az + tz * endD + rz * offsetFromCenter;
          builder.addUpQuad(
            sAx - rx * halfL, sAz - rz * halfL,
            sAx + rx * halfL, sAz + rz * halfL,
            sBx - rx * halfL, sBz - rz * halfL,
            sBx + rx * halfL, sBz + rz * halfL,
            y,
            0, 0, 1, 1
          );
        }
        d = endD;
      } else {
        d += Math.max(0.05, cycle - phase);
      }
    }
    globalDist += segLen;
  }
}

function appendZebraCrosswalk(builder, cx, cz, tx, tz, roadWidth, y, stopBarDir = 0) {
  const rx = -tz;
  const rz = tx;
  const zebraHalfLen = 1.65;
  const usableW = Math.max(3.4, roadWidth - 0.9);
  const stripeW = 0.5;
  const gapW = 0.48;
  const pitch = stripeW + gapW;
  const nStripes = Math.max(3, Math.floor((usableW + gapW) / pitch));
  const totalW = nStripes * stripeW + (nStripes - 1) * gapW;
  const halfS = stripeW * 0.5;

  for (let k = 0; k < nStripes; k++) {
    const off = -totalW * 0.5 + k * pitch + halfS;
    const scx = cx + rx * off;
    const scz = cz + rz * off;
    const ax = scx - tx * zebraHalfLen;
    const az = scz - tz * zebraHalfLen;
    const bx = scx + tx * zebraHalfLen;
    const bz = scz + tz * zebraHalfLen;

    builder.addUpQuad(
      ax - rx * halfS, az - rz * halfS,
      ax + rx * halfS, az + rz * halfS,
      bx - rx * halfS, bz - rz * halfS,
      bx + rx * halfS, bz + rz * halfS,
      y,
      0, 0, 1, 1
    );
  }

  if (stopBarDir !== 0) {
    const barDist = zebraHalfLen + 1.15;
    const barHalfT = 0.18;
    const halfBarW = usableW * 0.5;
    const bcx = cx + tx * stopBarDir * barDist;
    const bcz = cz + tz * stopBarDir * barDist;
    const ax = bcx - tx * barHalfT;
    const az = bcz - tz * barHalfT;
    const bx = bcx + tx * barHalfT;
    const bz = bcz + tz * barHalfT;

    builder.addUpQuad(
      ax - rx * halfBarW, az - rz * halfBarW,
      ax + rx * halfBarW, az + rz * halfBarW,
      bx - rx * halfBarW, bz - rz * halfBarW,
      bx + rx * halfBarW, bz + rz * halfBarW,
      y,
      0, 0, 1, 1
    );
  }
}

function appendNetworkCrosswalks(markingBuilder, roads) {
  const METRO_X = -18.9;
  const METRO_Z = 362.2;
  const placed = [];

  function canPlace(x, z, minSep) {
    const minSepSq = minSep * minSep;
    for (let i = 0; i < placed.length; i++) {
      const dx = placed[i][0] - x;
      const dz = placed[i][1] - z;
      if (dx * dx + dz * dz < minSepSq) return false;
    }
    return true;
  }

  function placeAt(sampler, dist, spec, stopBarDir = 0, minSep = 11.5) {
    if (dist < 3.0 || dist > sampler.length - 3.0) return false;
    const s = sampler.sample(dist);
    if (!canPlace(s.x, s.z, minSep)) return false;
    placed.push([s.x, s.z]);
    appendZebraCrosswalk(markingBuilder, s.x, s.z, s.tx, s.tz, spec.width, spec.y + 0.0085, stopBarDir);
    return true;
  }

  // 1) Pedestrian crosswalks around Dwarka Sector 10 Metro Station
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r.points || r.points.length < 2) continue;
    const spec = getRoadSpec(r);
    if (spec.tier !== 'major' && spec.tier !== 'tertiary' && !(spec.tier === 'local' && spec.width >= 6.5)) {
      continue;
    }

    let bestDistSq = Infinity;
    let bestAlong = 0;
    let accLen = 0;
    for (let k = 0; k < r.points.length - 1; k++) {
      const ax = r.points[k][0];
      const az = r.points[k][1];
      const bx = r.points[k + 1][0];
      const bz = r.points[k + 1][1];
      const dx = bx - ax;
      const dz = bz - az;
      const segLen = Math.hypot(dx, dz);
      if (segLen > 1e-4) {
        let t = ((METRO_X - ax) * dx + (METRO_Z - az) * dz) / (segLen * segLen);
        t = Math.max(0, Math.min(1, t));
        const px = ax + dx * t;
        const pz = az + dz * t;
        const dSq = (px - METRO_X) * (px - METRO_X) + (pz - METRO_Z) * (pz - METRO_Z);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestAlong = accLen + t * segLen;
        }
      }
      accLen += segLen;
    }

    if (bestDistSq < 82 * 82 && accLen >= 10) {
      const sampler = buildPolylineSampler(r.points);
      const clamped = Math.max(3.5, Math.min(sampler.length - 3.5, bestAlong));
      placeAt(sampler, clamped, spec, 0, 14.0);
    }
  }

  // 2) Crosswalks at major & tertiary avenue junctions
  const majorRoads = [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r.points || r.points.length < 2) continue;
    const spec = getRoadSpec(r);
    if (spec.tier !== 'major' && spec.tier !== 'tertiary') continue;
    if (r.type === 'secondary_link') continue;
    const sampler = buildPolylineSampler(r.points);
    if (sampler.length < 22) continue;

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < r.points.length; k++) {
      const x = r.points[k][0];
      const z = r.points[k][1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    majorRoads.push({ pts: r.points, spec, sampler, minX, maxX, minZ, maxZ });
  }

  const maxJunctions = 48;
  let junctionCount = 0;

  for (let i = 0; i < majorRoads.length && junctionCount < maxJunctions; i++) {
    const a = majorRoads[i];
    for (let j = i + 1; j < majorRoads.length && junctionCount < maxJunctions; j++) {
      const b = majorRoads[j];
      if (a.maxX + 6 < b.minX || b.maxX + 6 < a.minX || a.maxZ + 6 < b.minZ || b.maxZ + 6 < a.minZ) {
        continue;
      }

      for (let sa = 0; sa < a.pts.length - 1; sa++) {
        const ax0 = a.pts[sa][0], az0 = a.pts[sa][1];
        const ax1 = a.pts[sa + 1][0], az1 = a.pts[sa + 1][1];
        const dax = ax1 - ax0, daz = az1 - az0;
        const aLen = Math.hypot(dax, daz);
        if (aLen < 0.2) continue;

        for (let sb = 0; sb < b.pts.length - 1; sb++) {
          const bx0 = b.pts[sb][0], bz0 = b.pts[sb][1];
          const bx1 = b.pts[sb + 1][0], bz1 = b.pts[sb + 1][1];
          const dbx = bx1 - bx0, dbz = bz1 - bz0;
          const bLen = Math.hypot(dbx, dbz);
          if (bLen < 0.2) continue;

          const cosAng = Math.abs((dax * dbx + daz * dbz) / (aLen * bLen));
          if (cosAng > 0.86) continue;

          const denom = dax * dbz - daz * dbx;
          if (Math.abs(denom) < 1e-5) continue;

          const qpx = bx0 - ax0;
          const qpz = bz0 - az0;
          const t = (qpx * dbz - qpz * dbx) / denom;
          const u = (qpx * daz - qpz * dax) / denom;

          if (t >= -0.05 && t <= 1.05 && u >= -0.05 && u <= 1.05) {
            const ct = Math.max(0, Math.min(1, t));
            const cu = Math.max(0, Math.min(1, u));
            const ix = ax0 + dax * ct;
            const iz = az0 + daz * ct;
            if (Math.abs(ix) > 1050 || Math.abs(iz) > 1100) continue;

            const distA = a.sampler.cumLen[sa] + ct * aLen;
            const distB = b.sampler.cumLen[sb] + cu * bLen;
            const setA = Math.min(11.5, Math.max(7.2, b.spec.width * 0.5 + 3.4));
            const setB = Math.min(11.5, Math.max(7.2, a.spec.width * 0.5 + 3.4));

            let added = false;
            added = placeAt(a.sampler, distA - setA, a.spec, -1, 11.0) || added;
            added = placeAt(a.sampler, distA + setA, a.spec, 1, 11.0) || added;
            added = placeAt(b.sampler, distB - setB, b.spec, -1, 11.0) || added;
            added = placeAt(b.sampler, distB + setB, b.spec, 1, 11.0) || added;
            if (added) junctionCount++;
          }
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Path Sampling Helper
// ---------------------------------------------------------------------------
function buildPolylineSampler(pts) {
  const cumLen = [0];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    cumLen.push(total);
  }
  return {
    pts,
    cumLen,
    length: total,
    sample(dist) {
      const d = Math.max(0, Math.min(total, dist));
      let lo = 0;
      let hi = cumLen.length - 2;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumLen[mid + 1] < d) lo = mid + 1;
        else hi = mid;
      }
      const segStart = cumLen[lo];
      const segLen = Math.max(1e-5, cumLen[lo + 1] - segStart);
      const t = (d - segStart) / segLen;
      const a = pts[lo];
      const b = pts[lo + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.max(1e-5, Math.hypot(dx, dz));
      const tx = dx / l;
      const tz = dz / l;
      return {
        x: a[0] + dx * t,
        z: a[1] + dz * t,
        tx,
        tz,
        rx: -tz,
        rz: tx,
        angle: Math.atan2(tx, tz),
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Sculpted Stylized Low-Poly Indian Vehicle Geometries (Forward = +Z)
// ---------------------------------------------------------------------------

/**
 * Sleek low-poly hatchback/sedan body + tapered greenhouse cabin + 4 wheels.
 */
function buildCarGeometries() {
  // Side profile extruded along X (width 1.76m), forward = +Z
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-2.06, 0.24);
  bodyShape.lineTo(2.06, 0.24);
  bodyShape.lineTo(2.08, 0.56);
  bodyShape.lineTo(1.88, 0.78);  // front nose
  bodyShape.lineTo(0.94, 0.86);  // hood cowl
  bodyShape.lineTo(0.42, 1.38);  // windshield slope
  bodyShape.lineTo(-0.98, 1.38); // roofline
  bodyShape.lineTo(-1.58, 0.90); // rear hatch slope
  bodyShape.lineTo(-2.02, 0.84); // trunk lip
  bodyShape.lineTo(-2.08, 0.48);
  bodyShape.closePath();

  const bodyRaw = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 1.66,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 1,
    curveSegments: 1,
  });
  // ExtrudeGeometry extrudes along +Z from 2D (x, y). Map 2D x -> +Z (forward), extrude z -> X (width).
  bodyRaw.translate(0, 0, -0.83);
  bodyRaw.rotateY(-Math.PI / 2);
  const body = prepGeo(bodyRaw);
  bodyRaw.dispose();

  // Slightly proud dark-tinted greenhouse glass wrap (side windows + windshield + rear hatch)
  const glassShape = new THREE.Shape();
  glassShape.moveTo(0.92, 0.87);
  glassShape.lineTo(0.42, 1.35);
  glassShape.lineTo(-0.96, 1.35);
  glassShape.lineTo(-1.54, 0.89);
  glassShape.closePath();

  const glassRaw = new THREE.ExtrudeGeometry(glassShape, {
    depth: 1.80,
    bevelEnabled: false,
  });
  glassRaw.translate(0, 0, -0.90);
  glassRaw.rotateY(-Math.PI / 2);
  const cabin = prepGeo(glassRaw);
  glassRaw.dispose();

  // 4 sculpted wheels + lower chassis dark trim
  const wheelGeo = () => {
    const w = new THREE.CylinderGeometry(0.31, 0.31, 0.24, 8);
    w.rotateZ(Math.PI / 2);
    return w;
  };
  const trimParts = [
    wheelGeo().translate(-0.82, 0.31, 1.24),
    wheelGeo().translate(0.82, 0.31, 1.24),
    wheelGeo().translate(-0.82, 0.31, -1.22),
    wheelGeo().translate(0.82, 0.31, -1.22),
    new THREE.BoxGeometry(1.64, 0.14, 3.85).translate(0, 0.22, 0),
  ];
  const trim = safeMerge(trimParts);
  for (const g of trimParts) g.dispose();

  return { body, cabin, trim };
}

/**
 * Iconic Delhi CNG Auto-Rickshaw: tapered bottle-green lower body, rounded yellow
 * canvas canopy, front cowl + windshield visor, and 3 wheels.
 */
function buildAutoGeometries() {
  // Lower bottle-green chassis + sloped nose cowl + rear passenger tub
  const lowerParts = [
    new THREE.BoxGeometry(1.32, 0.62, 1.75).translate(0, 0.56, -0.32),
    new THREE.BoxGeometry(1.18, 0.52, 0.78).translate(0, 0.54, 0.82),
    new THREE.BoxGeometry(0.92, 0.36, 0.42).translate(0, 0.44, 1.24), // tapered front nose
    new THREE.BoxGeometry(0.42, 0.22, 0.52).translate(0, 0.36, 1.38), // front mudguard
  ];
  const lower = safeMerge(lowerParts);
  for (const g of lowerParts) g.dispose();

  // Yellow waist band + iconic rounded/beveled canvas canopy + rear hood
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-1.18, 0.86);
  roofShape.lineTo(1.06, 0.86);
  roofShape.lineTo(0.86, 1.66);
  roofShape.lineTo(0.35, 1.76);
  roofShape.lineTo(-0.88, 1.74);
  roofShape.lineTo(-1.16, 1.48);
  roofShape.closePath();

  const canopyRaw = new THREE.ExtrudeGeometry(roofShape, {
    depth: 1.26,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  canopyRaw.translate(0, 0, -0.63);
  canopyRaw.rotateY(-Math.PI / 2);

  // Yellow waist stripe around lower body
  const waistBand = new THREE.BoxGeometry(1.36, 0.16, 2.15).translate(0, 0.84, -0.10);
  const roof = safeMerge([canopyRaw, waistBand]);
  canopyRaw.dispose();
  waistBand.dispose();

  // 3 wheels + dark windshield glass + side cutout frame
  const wheelGeo = () => {
    const w = new THREE.CylinderGeometry(0.24, 0.24, 0.18, 8);
    w.rotateZ(Math.PI / 2);
    return w;
  };
  const trimParts = [
    wheelGeo().translate(0, 0.24, 1.18),        // single front wheel
    wheelGeo().translate(-0.62, 0.24, -0.78),   // rear left
    wheelGeo().translate(0.62, 0.24, -0.78),    // rear right
    new THREE.BoxGeometry(1.12, 0.48, 0.08).rotateX(-0.22).translate(0, 1.26, 0.98), // windshield
    new THREE.BoxGeometry(1.34, 0.56, 0.92).translate(0, 1.22, -0.12), // dark open cabin recess
  ];
  const trim = safeMerge(trimParts);
  for (const g of trimParts) g.dispose();

  return { lower, roof, trim };
}

/**
 * Iconic Red AC & Green Non-AC DTC Low-Floor Bus: beveled body, panoramic dark windows,
 * rooftop AC pod, LED destination display, and 4 heavy wheels.
 */
function buildBusGeometries() {
  const busShape = new THREE.Shape();
  busShape.moveTo(-5.85, 0.42);
  busShape.lineTo(5.85, 0.42);
  busShape.lineTo(5.96, 1.05);
  busShape.lineTo(5.78, 3.06);
  busShape.lineTo(5.45, 3.22);
  busShape.lineTo(-5.65, 3.22);
  busShape.lineTo(-5.90, 2.95);
  busShape.lineTo(-5.92, 0.65);
  busShape.closePath();

  const bodyRaw = new THREE.ExtrudeGeometry(busShape, {
    depth: 2.48,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 1,
  });
  bodyRaw.translate(0, 0, -1.24);
  bodyRaw.rotateY(-Math.PI / 2);
  const body = prepGeo(bodyRaw);
  bodyRaw.dispose();

  // Panoramic wrap-around dark glass band + front windshield
  const winParts = [
    new THREE.BoxGeometry(2.60, 1.16, 10.75).translate(0, 2.08, 0.12),
    new THREE.BoxGeometry(2.38, 1.48, 0.14).rotateX(-0.08).translate(0, 1.98, 5.88),
  ];
  const windows = safeMerge(winParts);
  for (const g of winParts) g.dispose();

  // Rooftop AC pod + 4 wheels + dark bumper skirt
  const wheelGeo = () => {
    const w = new THREE.CylinderGeometry(0.48, 0.48, 0.34, 8);
    w.rotateZ(Math.PI / 2);
    return w;
  };
  const trimParts = [
    new THREE.BoxGeometry(1.92, 0.38, 4.4).translate(0, 3.42, -0.55), // AC pod
    new THREE.BoxGeometry(2.58, 0.24, 11.7).translate(0, 0.44, 0),    // lower bumper skirt
    wheelGeo().translate(-1.18, 0.48, 3.55),
    wheelGeo().translate(1.18, 0.48, 3.55),
    wheelGeo().translate(-1.18, 0.48, -3.45),
    wheelGeo().translate(1.18, 0.48, -3.45),
  ];
  const trim = safeMerge(trimParts);
  for (const g of trimParts) g.dispose();

  return { body, windows, trim };
}

/**
 * Iconic Dwarka Blue E-Rickshaw: royal-blue front cowl & open passenger frame,
 * light silver-white canopy on slender corner pillars, 3 wheels.
 */
function buildERickshawGeometries() {
  // Blue metallic body (front shield, floor deck, rear bench box)
  const bodyParts = [
    new THREE.BoxGeometry(1.16, 0.46, 1.68).translate(0, 0.50, -0.24), // rear passenger box
    new THREE.BoxGeometry(0.96, 0.64, 0.58).translate(0, 0.62, 0.86),  // front blue cowl
    new THREE.BoxGeometry(0.36, 0.18, 0.44).translate(0, 0.36, 1.20),  // front fender
  ];
  const body = safeMerge(bodyParts);
  for (const g of bodyParts) g.dispose();

  // Light silver/white canopy roof + slender corner stanchions
  const roofParts = [
    new THREE.BoxGeometry(1.24, 0.11, 2.24).translate(0, 1.72, -0.04),
    new THREE.BoxGeometry(1.16, 0.08, 0.38).rotateX(0.25).translate(0, 1.66, 1.06), // front visor
    new THREE.BoxGeometry(0.06, 0.96, 0.06).translate(-0.54, 1.24, -0.98),
    new THREE.BoxGeometry(0.06, 0.96, 0.06).translate(0.54, 1.24, -0.98),
    new THREE.BoxGeometry(0.06, 0.96, 0.06).translate(-0.46, 1.24, 0.78),
    new THREE.BoxGeometry(0.06, 0.96, 0.06).translate(0.46, 1.24, 0.78),
  ];
  const roof = safeMerge(roofParts);
  for (const g of roofParts) g.dispose();

  // 3 wheels + front windshield
  const wheelGeo = () => {
    const w = new THREE.CylinderGeometry(0.23, 0.23, 0.15, 8);
    w.rotateZ(Math.PI / 2);
    return w;
  };
  const trimParts = [
    wheelGeo().translate(0, 0.23, 1.08),
    wheelGeo().translate(-0.56, 0.23, -0.74),
    wheelGeo().translate(0.56, 0.23, -0.74),
    new THREE.BoxGeometry(0.88, 0.50, 0.06).rotateX(-0.18).translate(0, 1.22, 0.96),
  ];
  const trim = safeMerge(trimParts);
  for (const g of trimParts) g.dispose();

  return { body, roof, trim };
}

// ---------------------------------------------------------------------------
// Traffic System Builder (Left-Hand Drive)
// ---------------------------------------------------------------------------
function buildTrafficSystem(roads, rng) {
  const group = new THREE.Group();
  group.name = 'DelhiTraffic';

  const candidateRoutes = [];
  const metroAreaRoutes = [];
  for (const r of roads) {
    if (!r.points || r.points.length < 3) continue;
    const isMajor = r.type === 'secondary' || r.type === 'tertiary';
    const isRes = r.type === 'residential';
    if (!isMajor && !isRes) continue;

    let inZone = false;
    let nearHub = false;
    for (const p of r.points) {
      if (Math.abs(p[0]) < 850 && Math.abs(p[1]) < 900) inZone = true;
      // Near Metro Station [-19, 362] or Central Market [92, -618]
      if (Math.hypot(p[0] + 18.9, p[1] - 362.2) < 280 || Math.hypot(p[0] - 92, p[1] + 618) < 260) {
        nearHub = true;
      }
    }
    if (!inZone) continue;

    const sampler = buildPolylineSampler(r.points);
    const minLen = isMajor ? 200 : nearHub ? 140 : 260;
    if (sampler.length < minLen) continue;

    const spec = getRoadSpec(r);
    const entry = {
      road: r,
      spec,
      sampler,
      weight: isMajor ? 3 : 1,
      nearHub,
    };
    candidateRoutes.push(entry);
    if (nearHub) metroAreaRoutes.push(entry);
  }

  candidateRoutes.sort((a, b) => b.sampler.length * b.weight - a.sampler.length * a.weight);
  const routes = candidateRoutes.slice(0, 34);
  const eRickRoutes = metroAreaRoutes.length >= 4 ? metroAreaRoutes.slice(0, 18) : routes;

  if (routes.length === 0) {
    return { group, update() {} };
  }

  // Shared traffic materials
  const headMat = new THREE.MeshStandardMaterial({
    color: '#fff6de',
    emissive: '#ffe09c',
    emissiveIntensity: 0.7,
    roughness: 0.2,
    metalness: 0.1,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#cc2020',
    emissive: '#ff2828',
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.1,
  });
  const busLedMat = new THREE.MeshStandardMaterial({
    color: '#ffd066',
    emissive: '#ffaa2b',
    emissiveIntensity: 1.1,
    roughness: 0.3,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#1b2733',
    roughness: 0.14,
    metalness: 0.58,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: '#222428',
    roughness: 0.78,
    metalness: 0.15,
  });

  // 1) Sleek Hatchbacks & Sedans (46 instances)
  const carCount = 46;
  const carGeos = buildCarGeometries();
  const carBodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.26,
    metalness: 0.44,
    flatShading: true,
  });
  const carHeadGeo = new THREE.BoxGeometry(0.32, 0.14, 0.09);
  const carTailGeo = new THREE.BoxGeometry(0.36, 0.14, 0.09);

  const carBodies = new THREE.InstancedMesh(carGeos.body, carBodyMat, carCount);
  const carCabins = new THREE.InstancedMesh(carGeos.cabin, glassMat, carCount);
  const carTrims = new THREE.InstancedMesh(carGeos.trim, darkTrimMat, carCount);
  const carHeads = new THREE.InstancedMesh(carHeadGeo, headMat, carCount * 2);
  const carTails = new THREE.InstancedMesh(carTailGeo, tailMat, carCount * 2);
  carBodies.castShadow = true;
  carBodies.receiveShadow = true;
  carBodies.name = 'TrafficCars';
  group.add(carBodies, carCabins, carTrims, carHeads, carTails);

  const carPalette = [
    '#F0EFE9', '#F0EFE9', '#F0EFE9', // Pearl White (dominant in Delhi)
    '#C4CBD2', '#C4CBD2',            // Metallic Silver
    '#525861',                       // Graphite Grey
    '#243B5E',                       // Deep Navy
    '#782C34',                       // Wine Maroon
    '#DDD6C7',                       // Warm Champagne
  ];
  const tmpColor = new THREE.Color();
  const cars = [];
  for (let i = 0; i < carCount; i++) {
    const route = routes[Math.floor(rng() * routes.length)];
    const dir = route.spec.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
    const maxLaneOffset = Math.max(1.2, route.spec.width * 0.34);
    const laneOffset = route.spec.oneway
      ? (rng() - 0.5) * maxLaneOffset * 1.4
      : -dir * (1.3 + rng() * Math.max(0.4, maxLaneOffset - 1.3));
    tmpColor.set(carPalette[Math.floor(rng() * carPalette.length)]);
    carBodies.setColorAt(i, tmpColor);
    cars.push({
      route,
      dir,
      laneOffset,
      dist: rng() * route.sampler.length,
      speed: 7.8 + rng() * 6.4,
    });
  }
  carBodies.instanceColor.needsUpdate = true;

  // 2) Delhi CNG Auto-Rickshaws (28 instances)
  const autoCount = 28;
  const autoGeos = buildAutoGeometries();
  const autoLowerMat = new THREE.MeshStandardMaterial({
    color: '#1B6E3A',
    roughness: 0.40,
    metalness: 0.16,
    flatShading: true,
  });
  const autoRoofMat = new THREE.MeshStandardMaterial({
    color: '#F2C230',
    roughness: 0.48,
    metalness: 0.08,
    flatShading: true,
  });
  const autoHeadGeo = new THREE.BoxGeometry(0.22, 0.18, 0.09);
  const autoTailGeo = new THREE.BoxGeometry(0.18, 0.14, 0.09);

  const autoLowers = new THREE.InstancedMesh(autoGeos.lower, autoLowerMat, autoCount);
  const autoRoofs = new THREE.InstancedMesh(autoGeos.roof, autoRoofMat, autoCount);
  const autoTrims = new THREE.InstancedMesh(autoGeos.trim, darkTrimMat, autoCount);
  const autoHeads = new THREE.InstancedMesh(autoHeadGeo, headMat, autoCount);
  const autoTails = new THREE.InstancedMesh(autoTailGeo, tailMat, autoCount * 2);
  autoLowers.castShadow = true;
  autoRoofs.castShadow = true;
  autoLowers.name = 'TrafficAutoRickshaws';
  group.add(autoLowers, autoRoofs, autoTrims, autoHeads, autoTails);

  const autos = [];
  for (let i = 0; i < autoCount; i++) {
    const route = routes[Math.floor(rng() * routes.length)];
    const dir = route.spec.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
    const laneOffset = route.spec.oneway
      ? -route.spec.width * 0.25 + (rng() - 0.5) * 1.4
      : -dir * Math.max(1.5, route.spec.width * 0.30);
    autos.push({
      route,
      dir,
      laneOffset,
      dist: rng() * route.sampler.length,
      speed: 5.5 + rng() * 3.8,
    });
  }

  // 3) Iconic Red AC & Green Non-AC DTC Low-Floor Buses (12 instances)
  const majorRoutes = routes.filter((rt) => rt.spec.tier === 'major' || rt.spec.tier === 'tertiary');
  const busRoutes = majorRoutes.length > 0 ? majorRoutes : routes;
  const busCount = 12;
  const busGeos = buildBusGeometries();
  const busBodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.32,
    metalness: 0.22,
    flatShading: true,
  });
  const busHeadGeo = new THREE.BoxGeometry(0.42, 0.22, 0.11);
  const busTailGeo = new THREE.BoxGeometry(0.42, 0.26, 0.11);
  const busLedGeo = new THREE.BoxGeometry(1.55, 0.26, 0.08);

  const busBodies = new THREE.InstancedMesh(busGeos.body, busBodyMat, busCount);
  const busWindows = new THREE.InstancedMesh(busGeos.windows, glassMat, busCount);
  const busTrims = new THREE.InstancedMesh(busGeos.trim, darkTrimMat, busCount);
  const busLeds = new THREE.InstancedMesh(busLedGeo, busLedMat, busCount);
  const busHeads = new THREE.InstancedMesh(busHeadGeo, headMat, busCount * 2);
  const busTails = new THREE.InstancedMesh(busTailGeo, tailMat, busCount * 2);
  busBodies.castShadow = true;
  busBodies.receiveShadow = true;
  busBodies.name = 'TrafficDTCBuses';
  group.add(busBodies, busWindows, busTrims, busLeds, busHeads, busTails);

  const buses = [];
  for (let i = 0; i < busCount; i++) {
    const route = busRoutes[i % busRoutes.length];
    const dir = route.spec.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
    const laneOffset = route.spec.oneway
      ? -route.spec.width * 0.22
      : -dir * Math.max(1.9, route.spec.width * 0.28);
    const isRedAC = i % 2 === 0;
    tmpColor.set(isRedAC ? '#C92A2A' : '#2B8236');
    busBodies.setColorAt(i, tmpColor);
    buses.push({
      route,
      dir,
      laneOffset,
      dist: rng() * route.sampler.length,
      speed: 6.6 + rng() * 2.8,
    });
  }
  busBodies.instanceColor.needsUpdate = true;

  // 4) Iconic Blue E-Rickshaws (20 instances, concentrated near Metro & Central Market)
  const eRickCount = 20;
  const eRickGeos = buildERickshawGeometries();
  const eRickBodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.34,
    metalness: 0.32,
    flatShading: true,
  });
  const eRickRoofMat = new THREE.MeshStandardMaterial({
    color: '#E6ECF2',
    roughness: 0.45,
    metalness: 0.20,
    flatShading: true,
  });
  const eRickHeadGeo = new THREE.BoxGeometry(0.20, 0.14, 0.08);
  const eRickTailGeo = new THREE.BoxGeometry(0.16, 0.12, 0.08);

  const eRickBodies = new THREE.InstancedMesh(eRickGeos.body, eRickBodyMat, eRickCount);
  const eRickRoofs = new THREE.InstancedMesh(eRickGeos.roof, eRickRoofMat, eRickCount);
  const eRickTrims = new THREE.InstancedMesh(eRickGeos.trim, darkTrimMat, eRickCount);
  const eRickHeads = new THREE.InstancedMesh(eRickHeadGeo, headMat, eRickCount);
  const eRickTails = new THREE.InstancedMesh(eRickTailGeo, tailMat, eRickCount * 2);
  eRickBodies.castShadow = true;
  eRickRoofs.castShadow = true;
  eRickBodies.name = 'TrafficERickshaws';
  group.add(eRickBodies, eRickRoofs, eRickTrims, eRickHeads, eRickTails);

  const eRickBlues = ['#1D6FB8', '#257FCC', '#175F9E', '#2D8BD6'];
  const eRicks = [];
  for (let i = 0; i < eRickCount; i++) {
    const route = eRickRoutes[i % eRickRoutes.length];
    const dir = route.spec.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
    const laneOffset = route.spec.oneway
      ? -route.spec.width * 0.32 + (rng() - 0.5) * 0.8
      : -dir * Math.max(1.6, route.spec.width * 0.34);
    tmpColor.set(eRickBlues[i % eRickBlues.length]);
    eRickBodies.setColorAt(i, tmpColor);
    eRicks.push({
      route,
      dir,
      laneOffset,
      dist: rng() * route.sampler.length,
      speed: 4.0 + rng() * 2.4, // ~14–23 km/h
    });
  }
  eRickBodies.instanceColor.needsUpdate = true;

  // 5) Warm-white additive headlight cones on asphalt at dusk/night
  const totalVehicles = carCount + autoCount + busCount + eRickCount;
  const beamTex = createHeadlightBeamTexture();
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const beamGeo = new THREE.PlaneGeometry(1, 1);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 0.5);
  const headlightBeams = new THREE.InstancedMesh(beamGeo, beamMat, totalVehicles);
  headlightBeams.name = 'TrafficHeadlightBeams';
  headlightBeams.frustumCulled = false;
  headlightBeams.visible = false;
  group.add(headlightBeams);

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();

  function setInstanceAtLocal(mesh, idx, wx, wy, wz, angle, lx, ly, lz, sx = 1, sy = 1, sz = 1) {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const rx = wx + lx * cos + lz * sin;
    const rz = wz - lx * sin + lz * cos;
    q.setFromAxisAngle(up, angle);
    dummy.position.set(rx, wy + ly, rz);
    dummy.quaternion.copy(q);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
  }

  function update(dt, _elapsed, lightingState) {
    const night = lightingState?.nightAmount ?? 0;
    headMat.emissiveIntensity = 0.25 + night * 2.6;
    tailMat.emissiveIntensity = 0.35 + night * 2.3;
    busLedMat.emissiveIntensity = 0.65 + night * 2.1;

    const showBeams = night > 0.22;
    headlightBeams.visible = showBeams;
    if (showBeams) {
      const beamRamp = Math.max(0, Math.min(1, (night - 0.22) / 0.55));
      beamMat.opacity = beamRamp * 0.46;
    }

    let beamIdx = 0;

    // Cars
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      c.dist += c.speed * c.dir * dt;
      const len = c.route.sampler.length;
      if (c.dist > len) c.dist -= len;
      if (c.dist < 0) c.dist += len;

      const s = c.route.sampler.sample(c.dist);
      const y = c.route.spec.y;
      const wx = s.x + s.rx * c.laneOffset;
      const wz = s.z + s.rz * c.laneOffset;
      const angle = c.dir > 0 ? s.angle : s.angle + Math.PI;

      setInstanceAtLocal(carBodies, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(carCabins, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(carTrims, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(carHeads, i * 2, wx, y, wz, angle, -0.58, 0.58, 2.11);
      setInstanceAtLocal(carHeads, i * 2 + 1, wx, y, wz, angle, 0.58, 0.58, 2.11);
      setInstanceAtLocal(carTails, i * 2, wx, y, wz, angle, -0.58, 0.64, -2.09);
      setInstanceAtLocal(carTails, i * 2 + 1, wx, y, wz, angle, 0.58, 0.64, -2.09);
      if (showBeams) {
        setInstanceAtLocal(headlightBeams, beamIdx++, wx, y, wz, angle, 0, 0.025, 2.0, 3.4, 1, 7.2);
      }
    }
    carBodies.instanceMatrix.needsUpdate = true;
    carCabins.instanceMatrix.needsUpdate = true;
    carTrims.instanceMatrix.needsUpdate = true;
    carHeads.instanceMatrix.needsUpdate = true;
    carTails.instanceMatrix.needsUpdate = true;

    // CNG Auto-Rickshaws
    for (let i = 0; i < autos.length; i++) {
      const a = autos[i];
      a.dist += a.speed * a.dir * dt;
      const len = a.route.sampler.length;
      if (a.dist > len) a.dist -= len;
      if (a.dist < 0) a.dist += len;

      const s = a.route.sampler.sample(a.dist);
      const y = a.route.spec.y;
      const wx = s.x + s.rx * a.laneOffset;
      const wz = s.z + s.rz * a.laneOffset;
      const angle = a.dir > 0 ? s.angle : s.angle + Math.PI;

      setInstanceAtLocal(autoLowers, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(autoRoofs, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(autoTrims, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(autoHeads, i, wx, y, wz, angle, 0, 0.58, 1.44);
      setInstanceAtLocal(autoTails, i * 2, wx, y, wz, angle, -0.44, 0.58, -1.21);
      setInstanceAtLocal(autoTails, i * 2 + 1, wx, y, wz, angle, 0.44, 0.58, -1.21);
      if (showBeams) {
        setInstanceAtLocal(headlightBeams, beamIdx++, wx, y, wz, angle, 0, 0.025, 1.32, 2.4, 1, 5.8);
      }
    }
    autoLowers.instanceMatrix.needsUpdate = true;
    autoRoofs.instanceMatrix.needsUpdate = true;
    autoTrims.instanceMatrix.needsUpdate = true;
    autoHeads.instanceMatrix.needsUpdate = true;
    autoTails.instanceMatrix.needsUpdate = true;

    // DTC Buses
    for (let i = 0; i < buses.length; i++) {
      const b = buses[i];
      b.dist += b.speed * b.dir * dt;
      const len = b.route.sampler.length;
      if (b.dist > len) b.dist -= len;
      if (b.dist < 0) b.dist += len;

      const s = b.route.sampler.sample(b.dist);
      const y = b.route.spec.y;
      const wx = s.x + s.rx * b.laneOffset;
      const wz = s.z + s.rz * b.laneOffset;
      const angle = b.dir > 0 ? s.angle : s.angle + Math.PI;

      setInstanceAtLocal(busBodies, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(busWindows, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(busTrims, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(busLeds, i, wx, y, wz, angle, 0, 2.86, 5.85);
      setInstanceAtLocal(busHeads, i * 2, wx, y, wz, angle, -0.84, 0.88, 5.98);
      setInstanceAtLocal(busHeads, i * 2 + 1, wx, y, wz, angle, 0.84, 0.88, 5.98);
      setInstanceAtLocal(busTails, i * 2, wx, y, wz, angle, -0.84, 0.98, -5.94);
      setInstanceAtLocal(busTails, i * 2 + 1, wx, y, wz, angle, 0.84, 0.98, -5.94);
      if (showBeams) {
        setInstanceAtLocal(headlightBeams, beamIdx++, wx, y, wz, angle, 0, 0.025, 5.85, 4.2, 1, 8.5);
      }
    }
    busBodies.instanceMatrix.needsUpdate = true;
    busWindows.instanceMatrix.needsUpdate = true;
    busTrims.instanceMatrix.needsUpdate = true;
    busLeds.instanceMatrix.needsUpdate = true;
    busHeads.instanceMatrix.needsUpdate = true;
    busTails.instanceMatrix.needsUpdate = true;

    // Blue E-Rickshaws
    for (let i = 0; i < eRicks.length; i++) {
      const e = eRicks[i];
      e.dist += e.speed * e.dir * dt;
      const len = e.route.sampler.length;
      if (e.dist > len) e.dist -= len;
      if (e.dist < 0) e.dist += len;

      const s = e.route.sampler.sample(e.dist);
      const y = e.route.spec.y;
      const wx = s.x + s.rx * e.laneOffset;
      const wz = s.z + s.rz * e.laneOffset;
      const angle = e.dir > 0 ? s.angle : s.angle + Math.PI;

      setInstanceAtLocal(eRickBodies, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(eRickRoofs, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(eRickTrims, i, wx, y, wz, angle, 0, 0, 0);
      setInstanceAtLocal(eRickHeads, i, wx, y, wz, angle, 0, 0.72, 1.18);
      setInstanceAtLocal(eRickTails, i * 2, wx, y, wz, angle, -0.38, 0.56, -1.10);
      setInstanceAtLocal(eRickTails, i * 2 + 1, wx, y, wz, angle, 0.38, 0.56, -1.10);
      if (showBeams) {
        setInstanceAtLocal(headlightBeams, beamIdx++, wx, y, wz, angle, 0, 0.025, 1.12, 2.0, 1, 4.8);
      }
    }
    eRickBodies.instanceMatrix.needsUpdate = true;
    eRickRoofs.instanceMatrix.needsUpdate = true;
    eRickTrims.instanceMatrix.needsUpdate = true;
    eRickHeads.instanceMatrix.needsUpdate = true;
    eRickTails.instanceMatrix.needsUpdate = true;

    if (showBeams) {
      headlightBeams.instanceMatrix.needsUpdate = true;
    }
  }

  update(0, 0, { nightAmount: 0.35 });
  return { group, update };
}

// ---------------------------------------------------------------------------
// 6 Stylized Stainless/Blue DTC Bus Shelters along Sector 10 Avenues
// ---------------------------------------------------------------------------
function buildDTCBusShelters(roads) {
  const group = new THREE.Group();
  group.name = 'DTCBusShelters';

  // Target anchor points across Sector 10: Metro Station, District Court, Welcomhotel/PNB,
  // Hero Society/Ramlila Avenue, Central Market, and Sports Complex
  const anchorTargets = [
    { label: 'Metro Station Gate', x: -30, z: 377, allowLocal: true },
    { label: 'District Court Ave', x: 255, z: 443, allowLocal: false },
    { label: 'PNB HQ / Welcomhotel', x: -336, z: 533, allowLocal: false },
    { label: 'Sector 10 Divider / Hero CGHS', x: 52, z: 164, allowLocal: false },
    { label: 'Central Market Road', x: 140, z: -681, allowLocal: false },
    { label: 'Sports Complex Road 221', x: -124, z: -641, allowLocal: false },
  ];

  const placements = [];
  for (const target of anchorTargets) {
    let best = null;
    let bestDistSq = Infinity;

    for (const r of roads) {
      if (!r.points || r.points.length < 2) continue;
      const spec = getRoadSpec(r);
      const okType =
        spec.tier === 'major' ||
        spec.tier === 'tertiary' ||
        (target.allowLocal && spec.tier === 'local' && spec.width >= 7.0);
      if (!okType) continue;

      for (let i = 0; i < r.points.length - 1; i++) {
        const ax = r.points[i][0], az = r.points[i][1];
        const bx = r.points[i + 1][0], bz = r.points[i + 1][1];
        const dx = bx - ax, dz = bz - az;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 16) continue;
        let t = ((target.x - ax) * dx + (target.z - az) * dz) / lenSq;
        t = Math.max(0.15, Math.min(0.85, t));
        const px = ax + dx * t;
        const pz = az + dz * t;
        const dSq = (px - target.x) * (px - target.x) + (pz - target.z) * (pz - target.z);
        if (dSq < bestDistSq) {
          const len = Math.sqrt(lenSq);
          const tx = dx / len;
          const tz = dz / len;
          bestDistSq = dSq;
          best = { px, pz, tx, tz, halfW: spec.width * 0.5 };
        }
      }
    }

    if (best) {
      // Place on outer sidewalk edge facing the carriageway
      const rx = -best.tz;
      const rz = best.tx;
      const side = 1; // right curb outer edge
      const offset = best.halfW + 1.55;
      const sx = best.px + rx * offset * side;
      const sz = best.pz + rz * offset * side;
      // Local +Z faces inward toward the road (-rx, -rz)
      const faceAngle = Math.atan2(-rx * side, -rz * side);
      placements.push({ x: sx, z: sz, angle: faceAngle });
    }
  }

  const count = placements.length;
  if (count === 0) return { group, update() {} };

  // Sculpted stainless-steel structure: 4 vertical columns, crossbars, rear frame, perforated bench
  const steelParts = [
    new THREE.CylinderGeometry(0.075, 0.09, 2.75, 8).translate(-2.7, 1.45, -0.78),
    new THREE.CylinderGeometry(0.075, 0.09, 2.75, 8).translate(2.7, 1.45, -0.78),
    new THREE.CylinderGeometry(0.065, 0.075, 2.65, 8).translate(-0.9, 1.40, -0.78),
    new THREE.CylinderGeometry(0.065, 0.075, 2.65, 8).translate(0.9, 1.40, -0.78),
    // Cantilever roof struts
    new THREE.BoxGeometry(0.09, 0.12, 2.15).translate(-2.7, 2.78, 0.15),
    new THREE.BoxGeometry(0.09, 0.12, 2.15).translate(0.0, 2.78, 0.15),
    new THREE.BoxGeometry(0.09, 0.12, 2.15).translate(2.7, 2.78, 0.15),
    // Stainless bench seat + backrest + legs
    new THREE.BoxGeometry(3.5, 0.08, 0.48).translate(-0.55, 0.54, -0.40),
    new THREE.BoxGeometry(3.5, 0.34, 0.06).translate(-0.55, 0.88, -0.62),
    new THREE.BoxGeometry(0.08, 0.48, 0.44).translate(-2.0, 0.30, -0.40),
    new THREE.BoxGeometry(0.08, 0.48, 0.44).translate(0.9, 0.30, -0.40),
    // Concrete plinth pad
    new THREE.BoxGeometry(6.3, 0.14, 2.25).translate(0, 0.07, 0.05),
  ];
  const steelGeo = safeMerge(steelParts);
  for (const g of steelParts) g.dispose();

  // Curved cantilevered royal-blue DTC roof canopy
  const canopyParts = [
    new THREE.BoxGeometry(6.4, 0.14, 2.35).rotateX(-0.08).translate(0, 2.94, 0.14),
    new THREE.BoxGeometry(6.4, 0.28, 0.12).translate(0, 2.86, 1.24), // front blue lip
    new THREE.BoxGeometry(0.14, 2.72, 1.35).translate(2.78, 1.44, -0.18), // right lightbox cabinet frame
  ];
  const canopyGeo = safeMerge(canopyParts);
  for (const g of canopyParts) g.dispose();

  // Tinted glass rear windbreak panel
  const backGlassGeo = new THREE.BoxGeometry(5.2, 1.95, 0.06).translate(-0.05, 1.56, -0.76);

  // Glowing illuminated route-map & ad panel lightbox + underside ceiling tube
  const lightboxParts = [
    new THREE.BoxGeometry(0.18, 1.72, 1.18).translate(2.78, 1.46, -0.18), // side ad lightbox
    new THREE.BoxGeometry(2.6, 0.06, 0.18).translate(-0.3, 2.82, 0.15),   // warm ceiling light strip
  ];
  const lightboxGeo = safeMerge(lightboxParts);
  for (const g of lightboxParts) g.dispose();

  // Front fascia DTC route signboard (UV-mapped plane facing carriageway +Z)
  const signGeo = new THREE.PlaneGeometry(5.9, 0.56);
  signGeo.translate(0, 3.12, 1.28);

  const steelMat = new THREE.MeshStandardMaterial({
    color: '#D2D9E0',
    roughness: 0.28,
    metalness: 0.78,
  });
  const blueCanopyMat = new THREE.MeshStandardMaterial({
    color: '#1E5AA8',
    roughness: 0.36,
    metalness: 0.26,
  });
  const backGlassMat = new THREE.MeshStandardMaterial({
    color: '#8BB3CC',
    roughness: 0.16,
    metalness: 0.45,
    transparent: true,
    opacity: 0.52,
  });
  const lightboxMat = new THREE.MeshStandardMaterial({
    color: '#FFF6E2',
    emissive: '#FFE4A8',
    emissiveIntensity: 0.55,
    roughness: 0.22,
  });
  const signTex = createBusShelterSignTexture();
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: '#a8d0ff',
    emissiveIntensity: 0.25,
    roughness: 0.42,
  });

  const steelMesh = new THREE.InstancedMesh(steelGeo, steelMat, count);
  const canopyMesh = new THREE.InstancedMesh(canopyGeo, blueCanopyMat, count);
  const glassMesh = new THREE.InstancedMesh(backGlassGeo, backGlassMat, count);
  const lightboxMesh = new THREE.InstancedMesh(lightboxGeo, lightboxMat, count);
  const signMesh = new THREE.InstancedMesh(signGeo, signMat, count);

  steelMesh.castShadow = true;
  steelMesh.receiveShadow = true;
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const p = placements[i];
    dummy.position.set(p.x, 0.08, p.z);
    dummy.rotation.set(0, p.angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    steelMesh.setMatrixAt(i, dummy.matrix);
    canopyMesh.setMatrixAt(i, dummy.matrix);
    glassMesh.setMatrixAt(i, dummy.matrix);
    lightboxMesh.setMatrixAt(i, dummy.matrix);
    signMesh.setMatrixAt(i, dummy.matrix);
  }
  steelMesh.instanceMatrix.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;
  glassMesh.instanceMatrix.needsUpdate = true;
  lightboxMesh.instanceMatrix.needsUpdate = true;
  signMesh.instanceMatrix.needsUpdate = true;

  group.add(steelMesh, canopyMesh, glassMesh, lightboxMesh, signMesh);

  function update(lightingState) {
    const night = lightingState?.nightAmount ?? 0;
    lightboxMat.emissiveIntensity = 0.28 + night * 2.15;
    signMat.emissiveIntensity = 0.12 + night * 1.35;
  }

  return { group, update, count };
}

// ---------------------------------------------------------------------------
// Octagonal Galvanized Streetlights + Volumetric Halos + Ground Pools
// ---------------------------------------------------------------------------
function buildStreetlights(roads) {
  const group = new THREE.Group();
  group.name = 'Streetlights';

  const lampEntries = [];
  const boundX = 1150;
  const boundZ = 1200;

  for (const r of roads) {
    const spec = getRoadSpec(r);
    if (!spec.streetlights || !r.points || r.points.length < 2) continue;

    const sampler = buildPolylineSampler(r.points);
    const spacing = spec.tier === 'major' ? 36 : 42;
    const poleH = spec.tier === 'major' ? 8.0 : 7.0;
    const halfW = spec.width * 0.5;
    const offset = halfW + 0.58;

    let side = 1;
    for (let d = 14; d < sampler.length - 10; d += spacing) {
      const s = sampler.sample(d);
      if (Math.abs(s.x) > boundX || Math.abs(s.z) > boundZ) continue;

      const sSign = spec.oneway ? 1 : side;
      side = -side;

      const px = s.x + s.rx * offset * sSign;
      const pz = s.z + s.rz * offset * sSign;
      const armDirX = -s.rx * sSign;
      const armDirZ = -s.rz * sSign;
      const armAngle = Math.atan2(armDirX, armDirZ);

      lampEntries.push({
        px,
        pz,
        poleH,
        armAngle,
        lx: px + armDirX * 1.75,
        lz: pz + armDirZ * 1.75,
      });
    }
  }

  const maxLamps = Math.min(lampEntries.length, 480);
  if (maxLamps === 0) {
    return { group, update() {}, count: 0 };
  }

  // Tall silver galvanized octagonal pole + base concrete pedestal collar
  const poleParts = [
    new THREE.CylinderGeometry(0.075, 0.145, 1.0, 8).translate(0, 0.5, 0),
    new THREE.CylinderGeometry(0.19, 0.23, 0.065, 8).translate(0, 0.0325, 0),
  ];
  const poleGeo = safeMerge(poleParts);
  for (const g of poleParts) g.dispose();

  const armParts = [
    new THREE.BoxGeometry(0.085, 0.08, 1.95),
    new THREE.BoxGeometry(0.36, 0.11, 0.64).translate(0, 0.06, 0.92), // upper silver luminaire hood
  ];
  const armGeo = safeMerge(armParts);
  for (const g of armParts) g.dispose();

  const lampHeadGeo = new THREE.BoxGeometry(0.30, 0.08, 0.54);
  const poolGeo = new THREE.PlaneGeometry(14.5, 14.5);
  poolGeo.rotateX(-Math.PI / 2);
  const haloGeo = new THREE.PlaneGeometry(4.4, 4.4);

  const poleMat = new THREE.MeshStandardMaterial({
    color: '#A5AEB7',
    roughness: 0.34,
    metalness: 0.78,
    flatShading: true,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#ffe8c2',
    emissive: '#ffa63e',
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.1,
  });
  const poolTex = createLightPoolTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const haloTex = createLampHaloTexture();
  const haloMat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: haloTex },
      uOpacity: { value: 0.22 },
      uScale: { value: 0.78 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uScale;
      void main() {
        vUv = uv;
        #ifdef USE_INSTANCING
          vec4 worldCenter = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #else
          vec4 worldCenter = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        #endif
        vec4 mvCenter = viewMatrix * worldCenter;
        mvCenter.xy += position.xy * uScale;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float alpha = tex.a * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(tex.rgb, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });

  const poles = new THREE.InstancedMesh(poleGeo, poleMat, maxLamps);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, maxLamps);
  const heads = new THREE.InstancedMesh(lampHeadGeo, headMat, maxLamps);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, maxLamps);
  const halos = new THREE.InstancedMesh(haloGeo, haloMat, maxLamps);

  poles.name = 'StreetlightPoles';
  arms.name = 'StreetlightArms';
  heads.name = 'StreetlightHeads';
  pools.name = 'StreetlightPools';
  halos.name = 'StreetlightHalos';
  pools.frustumCulled = false;
  halos.frustumCulled = false;

  const dummy = new THREE.Object3D();
  for (let i = 0; i < maxLamps; i++) {
    const e = lampEntries[i];

    dummy.position.set(e.px, 0.06, e.pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, e.poleH, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set((e.px + e.lx) * 0.5, e.poleH - 0.14, (e.pz + e.lz) * 0.5);
    dummy.rotation.set(0.11, e.armAngle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    dummy.position.set(e.lx, e.poleH - 0.08, e.lz);
    dummy.rotation.set(0, e.armAngle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);

    dummy.position.set(e.lx, e.poleH - 0.12, e.lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    halos.setMatrixAt(i, dummy.matrix);

    dummy.position.set(e.lx, 0.095, e.lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
  }

  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  halos.instanceMatrix.needsUpdate = true;
  pools.instanceMatrix.needsUpdate = true;

  group.add(poles, arms, heads, pools, halos);

  function update(lightingState) {
    const night = lightingState?.nightAmount ?? 0;
    const active = Math.max(0, Math.min(1, (night - 0.10) / 0.90));
    const fadeIn = Math.max(0, Math.min(1, (night - 0.08) / 0.14));
    const gRaw = Math.max(0, Math.min(1, (night - 0.22) / 0.62));
    const gSmooth = gRaw * gRaw * (3 - 2 * gRaw);

    headMat.emissiveIntensity = active * 3.6;
    headMat.color.set(active > 0.05 ? '#ffe7bd' : '#d2cec6');

    poolMat.opacity = active * 0.48;
    pools.visible = active > 0.02;

    haloMat.uniforms.uOpacity.value = fadeIn * (0.24 + (0.96 - 0.24) * gSmooth);
    haloMat.uniforms.uScale.value = 0.72 + 0.60 * gSmooth;
    halos.visible = fadeIn > 0.01;
  }

  return { group, update, count: maxLamps };
}

// ---------------------------------------------------------------------------
// Main Export
// ---------------------------------------------------------------------------
export function buildRoads(osmData, ctx) {
  const group = new THREE.Group();
  group.name = 'RoadsAndGround';

  const roads = Array.isArray(osmData?.roads) ? osmData.roads : [];
  const rng = mulberry32(285843);

  // 1. Expansive sunlit Delhi warm-sage & dusty-earth circular terrain (radius 2650m at y = 0)
  // Circular horizon disc eliminates any visible square corner cutoff in aerial or low-angle views
  const groundTex = createGroundTexture();
  const groundGeo = new THREE.CircleGeometry(2650, 72);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    name: 'DwarkaTerrainMaterial',
    map: groundTex,
    roughness: 0.93,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.name = 'DwarkaTerrainPlane';
  groundMesh.position.y = 0.0;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // 2. Geometry builders per surface tier (minimal draw calls)
  const majorBuilder = new GeoBuilder();
  const tertiaryBuilder = new GeoBuilder();
  const localBuilder = new GeoBuilder();
  const serviceBuilder = new GeoBuilder();
  const footwayBuilder = new GeoBuilder();
  const sidewalkBuilder = new GeoBuilder();
  const bwCurbBuilder = new GeoBuilder();
  const ybCurbBuilder = new GeoBuilder();
  const markingBuilder = new GeoBuilder();

  for (let i = 0; i < roads.length; i++) {
    const road = roads[i];
    const pts = road.points;
    if (!pts || pts.length < 2) continue;

    const spec = getRoadSpec(road);
    const halfW = spec.width * 0.5;

    if (spec.tier === 'major') {
      appendRibbon(majorBuilder, pts, halfW, spec.y, 0.075, true);
    } else if (spec.tier === 'tertiary') {
      appendRibbon(tertiaryBuilder, pts, halfW, spec.y, 0.075, true);
    } else if (spec.tier === 'local') {
      appendRibbon(localBuilder, pts, halfW, spec.y, 0.08, true);
    } else if (spec.tier === 'service') {
      appendRibbon(serviceBuilder, pts, halfW, spec.y, 0.09, false);
    } else if (spec.tier === 'footway') {
      appendRibbon(footwayBuilder, pts, halfW, spec.y, 0.25, false);
    }

    // Authentic Dwarka black-and-white (#EAE8E2/#242629) & yellow-black (#E2B13C/#242629) curbs
    if (spec.curbStyle) {
      const curbW = 0.24;
      const curbH = 0.16;
      const curbOffset = halfW + curbW * 0.5;
      const cBuilder = spec.curbStyle === 'bw' ? bwCurbBuilder : ybCurbBuilder;
      appendOffsetStrip(cBuilder, pts, -curbOffset, curbW, curbH, 0.5, 0.0);
      appendOffsetStrip(cBuilder, pts, curbOffset, curbW, curbH, 0.5, 0.0);
    }

    // Interlocking grey-terracotta paver footpaths outside the curbs
    if (spec.sidewalk) {
      const swW = spec.sidewalkWidth;
      const swOffset = halfW + 0.24 + swW * 0.5;
      appendOffsetStrip(sidewalkBuilder, pts, -swOffset, swW, 0.08, 0.28, 0.0);
      appendOffsetStrip(sidewalkBuilder, pts, swOffset, swW, 0.08, 0.28, 0.0);
    }

    // Crisp lane markings & edge lines
    if (spec.markings) {
      const markY = spec.y + 0.007;
      if (spec.tier === 'major') {
        appendOffsetStrip(markingBuilder, pts, -(halfW - 0.32), 0.13, markY, 0.1, null);
        appendOffsetStrip(markingBuilder, pts, halfW - 0.32, 0.13, markY, 0.1, null);
        const laneCount = spec.oneway ? Math.min(spec.lanes, 3) : 2;
        if (laneCount === 3) {
          appendDashedStrip(markingBuilder, pts, -spec.width / 6, 0.14, markY, 3.2, 4.4);
          appendDashedStrip(markingBuilder, pts, spec.width / 6, 0.14, markY, 3.2, 4.4);
        } else {
          appendDashedStrip(markingBuilder, pts, 0, 0.14, markY, 3.2, 4.2);
        }
      } else if (spec.tier === 'tertiary') {
        appendOffsetStrip(markingBuilder, pts, -(halfW - 0.26), 0.11, markY, 0.1, null);
        appendOffsetStrip(markingBuilder, pts, halfW - 0.26, 0.11, markY, 0.1, null);
        appendDashedStrip(markingBuilder, pts, 0, 0.12, markY, 2.8, 4.0);
      } else if (spec.tier === 'local') {
        appendDashedStrip(markingBuilder, pts, 0, 0.10, markY, 2.2, 4.5);
      }
    }
  }

  // Zebra crosswalks near Dwarka Sector 10 Metro Station & major avenue junctions
  appendNetworkCrosswalks(markingBuilder, roads);

  // Materials
  const majorAsphalt = createAsphaltTextures('#383C42', 0.48, 0.84);
  const localAsphalt = createAsphaltTextures('#3F444B', 0.56, 0.86);
  const paverTex = createPaverTexture();
  const bwCurbTex = createCurbStripeTexture('bw');
  const ybCurbTex = createCurbStripeTexture('yb');

  const majorMat = new THREE.MeshStandardMaterial({
    name: 'MajorAsphaltMaterial',
    map: majorAsphalt.map,
    roughnessMap: majorAsphalt.roughnessMap,
    roughness: 1.0,
    metalness: 0.05,
    envMapIntensity: 1.12,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const localMat = new THREE.MeshStandardMaterial({
    name: 'LocalAsphaltMaterial',
    map: localAsphalt.map,
    roughnessMap: localAsphalt.roughnessMap,
    roughness: 1.0,
    metalness: 0.03,
    envMapIntensity: 0.98,
  });

  const paverMat = new THREE.MeshStandardMaterial({
    name: 'SidewalkPaverMaterial',
    map: paverTex,
    roughness: 0.86,
    metalness: 0.0,
  });

  const bwCurbMat = new THREE.MeshStandardMaterial({
    name: 'DwarkaBlackWhiteCurbMaterial',
    map: bwCurbTex,
    roughness: 0.80,
    metalness: 0.0,
  });

  const ybCurbMat = new THREE.MeshStandardMaterial({
    name: 'DwarkaYellowBlackCurbMaterial',
    map: ybCurbTex,
    roughness: 0.80,
    metalness: 0.0,
  });

  const markingMat = new THREE.MeshStandardMaterial({
    name: 'LaneMarkingMaterial',
    color: '#F2F0EA',
    roughness: 0.68,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  function addBuiltMesh(builder, mat, name, receiveShadow = true, castShadow = false) {
    if (builder.vertexCount === 0) return;
    const mesh = new THREE.Mesh(builder.build(), mat);
    mesh.name = name;
    mesh.receiveShadow = receiveShadow;
    mesh.castShadow = castShadow;
    group.add(mesh);
  }

  addBuiltMesh(majorBuilder, majorMat, 'RoadsMajorAsphalt', true, false);
  addBuiltMesh(tertiaryBuilder, majorMat, 'RoadsTertiaryAsphalt', true, false);
  addBuiltMesh(localBuilder, localMat, 'RoadsLocalAsphalt', true, false);
  addBuiltMesh(serviceBuilder, localMat, 'RoadsServiceAsphalt', true, false);
  addBuiltMesh(footwayBuilder, paverMat, 'RoadsFootways', true, false);
  addBuiltMesh(sidewalkBuilder, paverMat, 'SidewalksPavers', true, false);
  addBuiltMesh(bwCurbBuilder, bwCurbMat, 'DwarkaBlackWhiteCurbs', true, true);
  addBuiltMesh(ybCurbBuilder, ybCurbMat, 'DwarkaYellowBlackCurbs', true, true);
  addBuiltMesh(markingBuilder, markingMat, 'RoadLaneMarkings', true, false);

  // 3. Tall Silver Octagonal Streetlights + Halos + Pools
  const streetlights = buildStreetlights(roads);
  group.add(streetlights.group);

  // 4. 6 Stylized Stainless/Blue DTC Bus Shelters
  const shelters = buildDTCBusShelters(roads);
  group.add(shelters.group);

  // 5. Sculpted Low-Poly Indian Traffic (Autos, DTC Buses, Cars, Blue E-Rickshaws)
  const traffic = buildTrafficSystem(roads, rng);
  group.add(traffic.group);

  const initialState = ctx?.getLightingState?.() || { nightAmount: 0.35 };
  streetlights.update(initialState);
  shelters.update(initialState);
  traffic.update(0, 0, initialState);

  function update(dt, elapsed, lightingState) {
    streetlights.update(lightingState);
    shelters.update(lightingState);
    traffic.update(dt, elapsed, lightingState);
  }

  return { group, update };
}
