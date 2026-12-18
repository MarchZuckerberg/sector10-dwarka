import * as THREE from 'three';

/**
 * Sector 10 Dwarka — Ground Plane, OSM Road Network, Curbs, Streetlights & Live Traffic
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
// Deterministic seeded PRNG for consistent procedural visuals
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

  /**
   * Adds a quad facing up (+y) given left/right endpoints at start and end.
   * For forward along (tx, tz), left = (tz, -tx), right = (-tz, tx).
   */
  addUpQuad(lx0, lz0, rx0, rz0, lx1, lz1, rx1, rz1, y, u0, v0, u1, v1) {
    const i0 = this.addVertex(lx0, y, lz0, 0, 1, 0, u0, v0);
    const i1 = this.addVertex(rx0, y, rz0, 0, 1, 0, u1, v0);
    const i2 = this.addVertex(lx1, y, lz1, 0, 1, 0, u0, v1);
    const i3 = this.addVertex(rx1, y, rz1, 0, 1, 0, u1, v1);
    this.indices.push(i0, i1, i2, i1, i3, i2);
  }

  /**
   * Adds a vertical side face quad from (ax, az) to (bx, bz) between yBot and yTop.
   */
  addSideQuad(ax, az, bx, bz, yBot, yTop, nx, ny, nz, u0, v0, u1, v1) {
    const i0 = this.addVertex(ax, yBot, az, nx, ny, nz, u0, v0);
    const i1 = this.addVertex(bx, yBot, bz, nx, ny, nz, u1, v0);
    const i2 = this.addVertex(ax, yTop, az, nx, ny, nz, u0, v1);
    const i3 = this.addVertex(bx, yTop, bz, nx, ny, nz, u1, v1);
    this.indices.push(i0, i1, i2, i1, i3, i2);
  }

  /**
   * Adds a horizontal disc facing +y (used for smooth intersection/joint caps).
   */
  addDisc(cx, cz, radius, y, segments = 10, uvScale = 0.08) {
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
      // CW in XZ gives +y normal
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

function createGroundTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(10101);

  // Warm olive / dusty Delhi earth base
  ctx.fillStyle = '#6f6c58';
  ctx.fillRect(0, 0, size, size);

  // Soft large soil & dry grass mottling
  for (let i = 0; i < 240; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 56;
    const tone = rng();
    if (tone < 0.4) {
      ctx.fillStyle = `rgba(94, 102, 70, ${0.12 + rng() * 0.14})`; // dusty olive grass
    } else if (tone < 0.78) {
      ctx.fillStyle = `rgba(128, 114, 90, ${0.10 + rng() * 0.12})`; // dry soil
    } else {
      ctx.fillStyle = `rgba(82, 78, 64, ${0.10 + rng() * 0.12})`; // shaded earth
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine mineral grain
  for (let i = 0; i < 4500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 2.2;
    const bright = rng() > 0.5;
    ctx.fillStyle = bright ? 'rgba(182, 168, 138, 0.08)' : 'rgba(54, 50, 40, 0.09)';
    ctx.fillRect(x, y, s, s);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(95, 95);
  tex.anisotropy = 4;
  return tex;
}

function createAsphaltTextures(
  baseHex = '#2d3036',
  dustEdge = true,
  trackRoughness = 0.46,
  shoulderRoughness = 0.82
) {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  const rng = mulberry32(baseHex === '#2d3036' ? 20202 : 30303);

  // Base deep charcoal-slate asphalt
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle cross-road crown tonal variation (slightly richer center, slightly weathered outer lanes)
  const crownGrad = ctx.createLinearGradient(0, 0, size, 0);
  crownGrad.addColorStop(0, 'rgba(58, 61, 69, 0.35)');
  crownGrad.addColorStop(0.25, 'rgba(45, 48, 54, 0.08)');
  crownGrad.addColorStop(0.5, 'rgba(54, 58, 66, 0.16)');
  crownGrad.addColorStop(0.75, 'rgba(45, 48, 54, 0.08)');
  crownGrad.addColorStop(1, 'rgba(58, 61, 69, 0.35)');
  ctx.fillStyle = crownGrad;
  ctx.fillRect(0, 0, size, size);

  // Base roughness (~0.82 on shoulders/unpolished asphalt)
  const baseRoughVal = Math.round(Math.max(0, Math.min(1, shoulderRoughness)) * 255);
  rctx.fillStyle = `rgb(${baseRoughVal}, ${baseRoughVal}, ${baseRoughVal})`;
  rctx.fillRect(0, 0, size, size);

  // Longitudinal polished tire-wear tracks (darker rubber sheen + ~0.46 roughness to catch golden sunset)
  const trackRoughVal = Math.round(Math.max(0, Math.min(1, trackRoughness)) * 255);
  const tracks = [0.21, 0.35, 0.65, 0.79];
  for (const frac of tracks) {
    const cx = frac * size;
    const halfBand = 38;
    const grad = ctx.createLinearGradient(cx - halfBand, 0, cx + halfBand, 0);
    grad.addColorStop(0, 'rgba(20, 22, 27, 0)');
    grad.addColorStop(0.35, 'rgba(24, 27, 33, 0.24)');
    grad.addColorStop(0.5, 'rgba(20, 23, 29, 0.34)');
    grad.addColorStop(0.65, 'rgba(24, 27, 33, 0.24)');
    grad.addColorStop(1, 'rgba(20, 22, 27, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - halfBand, 0, halfBand * 2, size);

    const rgrad = rctx.createLinearGradient(cx - halfBand, 0, cx + halfBand, 0);
    rgrad.addColorStop(0, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0)`);
    rgrad.addColorStop(0.35, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0.72)`);
    rgrad.addColorStop(0.5, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0.96)`);
    rgrad.addColorStop(0.65, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0.72)`);
    rgrad.addColorStop(1, `rgba(${trackRoughVal}, ${trackRoughVal}, ${trackRoughVal}, 0)`);
    rctx.fillStyle = rgrad;
    rctx.fillRect(cx - halfBand, 0, halfBand * 2, size);
  }

  // Subtle dusty Delhi curb shoulders (kept tight to outer 11% so main asphalt stays rich charcoal)
  if (dustEdge) {
    const leftDust = ctx.createLinearGradient(0, 0, size * 0.11, 0);
    leftDust.addColorStop(0, 'rgba(122, 112, 96, 0.42)');
    leftDust.addColorStop(1, 'rgba(122, 112, 96, 0)');
    ctx.fillStyle = leftDust;
    ctx.fillRect(0, 0, size * 0.11, size);

    const rightDust = ctx.createLinearGradient(size, 0, size * 0.89, 0);
    rightDust.addColorStop(0, 'rgba(122, 112, 96, 0.42)');
    rightDust.addColorStop(1, 'rgba(122, 112, 96, 0)');
    ctx.fillStyle = rightDust;
    ctx.fillRect(size * 0.89, 0, size * 0.11, size);

    // Extra matte grit along dusty curb shoulders
    const leftRough = rctx.createLinearGradient(0, 0, size * 0.11, 0);
    leftRough.addColorStop(0, 'rgba(232, 232, 232, 0.55)');
    leftRough.addColorStop(1, 'rgba(232, 232, 232, 0)');
    rctx.fillStyle = leftRough;
    rctx.fillRect(0, 0, size * 0.11, size);

    const rightRough = rctx.createLinearGradient(size, 0, size * 0.89, 0);
    rightRough.addColorStop(0, 'rgba(232, 232, 232, 0.55)');
    rightRough.addColorStop(1, 'rgba(232, 232, 232, 0)');
    rctx.fillStyle = rightRough;
    rctx.fillRect(size * 0.89, 0, size * 0.11, size);
  }

  // Fine stone aggregate micro-sparkle (balanced for realistic bitumen texture)
  for (let i = 0; i < 7500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 1 + rng() * 1.6;
    const light = rng() > 0.48;
    ctx.fillStyle = light ? 'rgba(148, 152, 160, 0.08)' : 'rgba(16, 18, 22, 0.14)';
    ctx.fillRect(x, y, s, s);
    rctx.fillStyle = light ? 'rgba(238, 238, 238, 0.09)' : 'rgba(95, 95, 95, 0.10)';
    rctx.fillRect(x, y, s, s);
  }

  // Subtle weathered tar-seal & transverse asphalt patches
  for (let i = 0; i < 14; i++) {
    const y = rng() * size;
    ctx.fillStyle = 'rgba(22, 24, 29, 0.10)';
    ctx.fillRect(rng() * size * 0.4, y, size * (0.2 + rng() * 0.4), 6 + rng() * 18);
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

function createPaverTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(40404);

  // Grout base
  ctx.fillStyle = '#6f6a61';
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
      const base = isTerracotta ? [156, 98, 82] : [158, 154, 146];
      const jitter = Math.floor((rng() - 0.5) * 14);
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

function createCurbStripeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(50505);

  // Alternating iconic Delhi yellow (#D4A12A) and black (#252629) concrete curb blocks
  const stripeH = canvas.height / 2;
  ctx.fillStyle = '#D4A12A';
  ctx.fillRect(0, 0, canvas.width, stripeH);
  ctx.fillStyle = '#252629';
  ctx.fillRect(0, stripeH, canvas.width, stripeH);

  // Light weathering speckle
  for (let i = 0; i < 650; i++) {
    const x = rng() * canvas.width;
    const y = rng() * canvas.height;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(215, 200, 175, 0.14)' : 'rgba(25, 24, 22, 0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Faint mortar joint line
  ctx.fillStyle = 'rgba(40, 38, 34, 0.35)';
  ctx.fillRect(0, stripeH - 2, canvas.width, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function createLightPoolTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 205, 130, 0.85)');
  grad.addColorStop(0.32, 'rgba(255, 176, 86, 0.42)');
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
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size * 0.5;

  // Soft photographic warm-amber radial halation (hot incandescent core -> rich sodium bloom -> atmospheric scatter)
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
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Top of canvas (y=0) sits at vehicle front bumper; bottom (y=h) reaches ~7m forward.
  // Draw twin soft warm-white cones that flare slightly and blend smoothly into the asphalt.
  const origins = [0.34 * w, 0.66 * w];
  ctx.globalCompositeOperation = 'lighter';

  for (const ox of origins) {
    // Save and clip to a soft cone trapezoid, then paint longitudinal gradient
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ox - w * 0.08, 0);
    ctx.lineTo(ox + w * 0.08, 0);
    ctx.lineTo(ox + w * 0.34, h);
    ctx.lineTo(ox - w * 0.34, h);
    ctx.closePath();

    // Radial-elliptical falloff stretched along the forward beam axis
    ctx.translate(ox, h * 0.06);
    ctx.scale(0.36, 1.0);
    const r = h * 0.92;
    const grad = ctx.createRadialGradient(0, 0, 2, 0, h * 0.14, r);
    grad.addColorStop(0.0, 'rgba(255, 246, 220, 0.62)');
    grad.addColorStop(0.18, 'rgba(255, 238, 198, 0.44)');
    grad.addColorStop(0.50, 'rgba(255, 224, 168, 0.18)');
    grad.addColorStop(0.82, 'rgba(255, 210, 146, 0.04)');
    grad.addColorStop(1.0, 'rgba(255, 200, 130, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(-r, -h * 0.06, r * 2, r + h * 0.06);
    ctx.restore();
  }

  // Soft fade at very top (bumper seam) and outer left/right edges so quad borders never show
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

function getRoadSpec(road) {
  const type = road.type || 'residential';
  const oneway = road.oneway === 'yes' || road.oneway === true;
  const rawW = Number(road.width) || 7.5;

  switch (type) {
    case 'primary':
    case 'secondary':
      return {
        tier: 'major',
        y: 0.058,
        width: oneway ? Math.min(rawW, 10.6) : Math.min(rawW, 13.8),
        lanes: Math.max(2, Number(road.lanes) || (oneway ? 3 : 4)),
        oneway,
        curbs: true,
        sidewalk: true,
        sidewalkWidth: 2.3,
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
        curbs: true,
        sidewalk: true,
        sidewalkWidth: 1.9,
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
        curbs: false,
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
        width: rawW,
        lanes: 2,
        oneway,
        curbs: false,
        sidewalk: false,
        sidewalkWidth: 0,
        markings: type === 'residential' && rawW >= 7.0,
        streetlights: false,
      };
    case 'service':
      return {
        tier: 'service',
        y: 0.052,
        width: rawW,
        lanes: 1,
        oneway,
        curbs: false,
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
        curbs: false,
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
        curbs: false,
        sidewalk: false,
        sidewalkWidth: 0,
        markings: false,
        streetlights: false,
      };
  }
}

/**
 * Adds a polyline ribbon with clamped miter joins and subtle joint discs.
 * Left vector = (tz, -tx), right vector = (-tz, tx) for +y up.
 */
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
    // Left = (tz, -tx), Right = (-tz, tx)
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

/**
 * Adds an offset horizontal strip (e.g. sidewalk, curb top, edge line, dashed line).
 * offsetFromCenter > 0 shifts to the RIGHT side; < 0 shifts to the LEFT side.
 */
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

    // Left edge of strip = center - right*halfS, right edge = center + right*halfS
    const laX = cAx - rx * halfS;
    const laZ = cAz - rz * halfS;
    const raX = cAx + rx * halfS;
    const raZ = cAz + rz * halfS;
    const lbX = cBx - rx * halfS;
    const lbZ = cBZOrSafe(cBz - rz * halfS);
    const rbX = cBx + rx * halfS;
    const rbZ = cBz + rz * halfS;

    builder.addUpQuad(laX, laZ, raX, raZ, lbX, lbZ, rbX, rbZ, y, 0, v0, 1, v1);

    if (skirtY !== null) {
      // Side walls for solid curb/sidewalk look
      builder.addSideQuad(laX, laZ, lbX, lbZ, skirtY, y, -rx, 0, -rz, 0, v0, 1, v1);
      builder.addSideQuad(rbX, rbZ, raX, raZ, skirtY, y, rx, 0, rz, 0, v0, 1, v1);
    }
  }
}

function cBZOrSafe(v) {
  return v;
}

/**
 * Adds dashed lane markings along an offset from the road centerline.
 */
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
    while (d < segLen && guard++ < 5000) {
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

/**
 * Adds a crisp white zebra crosswalk (plus optional stop bar) perpendicular to road tangent (tx, tz).
 */
function appendZebraCrosswalk(builder, cx, cz, tx, tz, roadWidth, y, stopBarDir = 0) {
  const rx = -tz;
  const rz = tx;
  const zebraHalfLen = 1.65; // 3.3m deep crossing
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

  // Crisp stop bar 1.15m behind the crosswalk on the approach side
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

/**
 * Places crisp white zebra crosswalks near Dwarka Sector 10 Metro Station ([-18.9, 362.2])
 * and at major/tertiary avenue junctions across Sector 10.
 */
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

  // 1) Pedestrian crosswalks immediately around Dwarka Sector 10 Metro Station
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

    if (bestDistSq < 78 * 78 && accLen >= 10) {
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

    // Bounding box for fast pair rejection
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

      // Check for segment intersection or close shared vertex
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

          // Ignore nearly parallel segments (e.g. dual carriageways running side-by-side)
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
// Path Sampling Helper (for Streetlights & Animated Traffic)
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
      // Binary search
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
// Traffic Builder (InstancedMesh CNG Autos, DTC Buses, Cars)
// ---------------------------------------------------------------------------
function buildTrafficSystem(roads, rng) {
  const group = new THREE.Group();
  group.name = 'DelhiTraffic';

  // Pick longest continuous roads intersecting the Sector 10 core area
  const candidateRoutes = [];
  for (const r of roads) {
    if (!r.points || r.points.length < 3) continue;
    const isMajor = r.type === 'secondary' || r.type === 'tertiary';
    const isRes = r.type === 'residential';
    if (!isMajor && !isRes) continue;

    // Check if polyline enters viewing zone
    let inZone = false;
    for (const p of r.points) {
      if (Math.abs(p[0]) < 850 && Math.abs(p[1]) < 900) {
        inZone = true;
        break;
      }
    }
    if (!inZone) continue;

    const sampler = buildPolylineSampler(r.points);
    if (sampler.length < (isMajor ? 220 : 280)) continue;

    const spec = getRoadSpec(r);
    candidateRoutes.push({
      road: r,
      spec,
      sampler,
      weight: isMajor ? 3 : 1,
    });
  }

  candidateRoutes.sort((a, b) => b.sampler.length * b.weight - a.sampler.length * a.weight);
  const routes = candidateRoutes.slice(0, 32);

  if (routes.length === 0) {
    return { group, update() {} };
  }

  // Materials shared by traffic vehicles
  const headMat = new THREE.MeshStandardMaterial({
    color: '#fff3d6',
    emissive: '#ffdf9e',
    emissiveIntensity: 0.7,
    roughness: 0.2,
    metalness: 0.1,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: '#c82020',
    emissive: '#ff2828',
    emissiveIntensity: 0.65,
    roughness: 0.25,
    metalness: 0.1,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#1b2630',
    roughness: 0.14,
    metalness: 0.55,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: '#202226',
    roughness: 0.75,
    metalness: 0.15,
  });

  // 1) Cars (Hatchbacks & Sedans)
  const carCount = 42;
  const carBodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.24,
    metalness: 0.42,
  });
  const carBodyGeo = new THREE.BoxGeometry(1.74, 0.72, 4.15);
  const carCabinGeo = new THREE.BoxGeometry(1.52, 0.56, 2.25);
  const carHeadGeo = new THREE.BoxGeometry(0.32, 0.16, 0.1);
  const carTailGeo = new THREE.BoxGeometry(0.36, 0.15, 0.1);

  const carBodies = new THREE.InstancedMesh(carBodyGeo, carBodyMat, carCount);
  const carCabins = new THREE.InstancedMesh(carCabinGeo, glassMat, carCount);
  const carHeads = new THREE.InstancedMesh(carHeadGeo, headMat, carCount * 2);
  const carTails = new THREE.InstancedMesh(carTailGeo, tailMat, carCount * 2);
  carBodies.castShadow = true;
  carBodies.receiveShadow = true;
  carBodies.name = 'TrafficCars';
  group.add(carBodies, carCabins, carHeads, carTails);

  const carPalette = [
    '#ebeae4', '#ebeae4', // Pearl White (dominant in Delhi)
    '#bcc2c8', '#bcc2c8', // Metallic Silver
    '#4f545b',            // Graphite Grey
    '#233754',            // Navy
    '#6e2930',            // Maroon
    '#d9d4c8',            // Warm Beige
  ];
  const carColor = new THREE.Color();
  const cars = [];
  for (let i = 0; i < carCount; i++) {
    const route = routes[Math.floor(rng() * routes.length)];
    const dir = route.spec.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
    const maxLaneOffset = Math.max(1.2, route.spec.width * 0.34);
    const laneOffset = route.spec.oneway
      ? (rng() - 0.5) * maxLaneOffset * 1.4
      : -dir * (1.3 + rng() * Math.max(0.4, maxLaneOffset - 1.3)); // India drives on LEFT
    carColor.set(carPalette[Math.floor(rng() * carPalette.length)]);
    carBodies.setColorAt(i, carColor);
    cars.push({
      route,
      dir,
      laneOffset,
      dist: rng() * route.sampler.length,
      speed: 7.5 + rng() * 6.5, // ~27–50 km/h
    });
  }
  carBodies.instanceColor.needsUpdate = true;

  // 2) Delhi CNG Auto-Rickshaws (Bottle green body, yellow canopy)
  const autoCount = 24;
  const autoLowerMat = new THREE.MeshStandardMaterial({
    color: '#1f6b3a',
    roughness: 0.42,
    metalness: 0.15,
  });
  const autoRoofMat = new THREE.MeshStandardMaterial({
    color: '#f0be2a',
    roughness: 0.52,
    metalness: 0.08,
  });
  const autoLowerGeo = new THREE.BoxGeometry(1.32, 0.78, 2.55);
  const autoRoofGeo = new THREE.BoxGeometry(1.36, 0.76, 2.15);
  const autoHeadGeo = new THREE.BoxGeometry(0.24, 0.18, 0.1);
  const autoTailGeo = new THREE.BoxGeometry(0.2, 0.14, 0.1);

  const autoLowers = new THREE.InstancedMesh(autoLowerGeo, autoLowerMat, autoCount);
  const autoRoofs = new THREE.InstancedMesh(autoRoofGeo, autoRoofMat, autoCount);
  const autoHeads = new THREE.InstancedMesh(autoHeadGeo, headMat, autoCount);
  const autoTails = new THREE.InstancedMesh(autoTailGeo, tailMat, autoCount);
  autoLowers.castShadow = true;
  autoRoofs.castShadow = true;
  autoLowers.name = 'TrafficAutoRickshaws';
  group.add(autoLowers, autoRoofs, autoHeads, autoTails);

  const autos = [];
  for (let i = 0; i < autoCount; i++) {
    const route = routes[Math.floor(rng() * routes.length)];
    const dir = route.spec.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
    const laneOffset = route.spec.oneway
      ? -route.spec.width * 0.25 + (rng() - 0.5) * 1.4 // Stay closer to left curb
      : -dir * Math.max(1.5, route.spec.width * 0.30);
    autos.push({
      route,
      dir,
      laneOffset,
      dist: rng() * route.sampler.length,
      speed: 5.5 + rng() * 3.8, // ~20–33 km/h
    });
  }

  // 3) Delhi DTC Low-Floor Buses (Red AC & Green Non-AC)
  const majorRoutes = routes.filter((rt) => rt.spec.tier === 'major' || rt.spec.tier === 'tertiary');
  const busRoutes = majorRoutes.length > 0 ? majorRoutes : routes;
  const busCount = 10;
  const busBodyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.32,
    metalness: 0.22,
  });
  const busBodyGeo = new THREE.BoxGeometry(2.55, 2.85, 11.8);
  const busWindowGeo = new THREE.BoxGeometry(2.60, 1.15, 10.6);
  const busAcGeo = new THREE.BoxGeometry(1.85, 0.38, 4.2);
  const busHeadGeo = new THREE.BoxGeometry(0.45, 0.24, 0.12);
  const busTailGeo = new THREE.BoxGeometry(0.45, 0.28, 0.12);

  const busBodies = new THREE.InstancedMesh(busBodyGeo, busBodyMat, busCount);
  const busWindows = new THREE.InstancedMesh(busWindowGeo, glassMat, busCount);
  const busAcUnits = new THREE.InstancedMesh(busAcGeo, darkTrimMat, busCount);
  const busHeads = new THREE.InstancedMesh(busHeadGeo, headMat, busCount * 2);
  const busTails = new THREE.InstancedMesh(busTailGeo, tailMat, busCount * 2);
  busBodies.castShadow = true;
  busBodies.receiveShadow = true;
  busBodies.name = 'TrafficDTCBuses';
  group.add(busBodies, busWindows, busAcUnits, busHeads, busTails);

  const buses = [];
  const busColor = new THREE.Color();
  for (let i = 0; i < busCount; i++) {
    const route = busRoutes[i % busRoutes.length];
    const dir = route.spec.oneway ? 1 : (rng() < 0.5 ? 1 : -1);
    const laneOffset = route.spec.oneway
      ? -route.spec.width * 0.22
      : -dir * Math.max(1.9, route.spec.width * 0.28);
    const isRedAC = i % 2 === 0;
    busColor.set(isRedAC ? '#c62828' : '#2e7d32');
    busBodies.setColorAt(i, busColor);
    buses.push({
      route,
      dir,
      laneOffset,
      dist: rng() * route.sampler.length,
      speed: 6.8 + rng() * 2.8,
    });
  }
  busBodies.instanceColor.needsUpdate = true;

  // 4) Warm-white additive headlight beam decals projecting ~7m ahead of moving vehicles at dusk/night
  const totalVehicles = carCount + autoCount + busCount;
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
  // Unit quad lying on XZ plane with z in [0, 1] so local +Z projects forward from bumper
  const beamGeo = new THREE.PlaneGeometry(1, 1);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 0.5);
  const headlightBeams = new THREE.InstancedMesh(beamGeo, beamMat, totalVehicles);
  headlightBeams.name = 'TrafficHeadlightBeams';
  headlightBeams.frustumCulled = false;
  headlightBeams.visible = false;
  group.add(headlightBeams);

  // Reusable math temporaries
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

  function update(dt, elapsed, lightingState) {
    const night = lightingState?.nightAmount ?? 0;
    headMat.emissiveIntensity = 0.25 + night * 2.4;
    tailMat.emissiveIntensity = 0.35 + night * 2.2;

    const showBeams = night > 0.25;
    headlightBeams.visible = showBeams;
    if (showBeams) {
      const beamRamp = Math.max(0, Math.min(1, (night - 0.25) / 0.55));
      beamMat.opacity = beamRamp * 0.44;
    }

    let beamIdx = 0;

    // Update Cars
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

      setInstanceAtLocal(carBodies, i, wx, y, wz, angle, 0, 0.62, 0);
      setInstanceAtLocal(carCabins, i, wx, y, wz, angle, 0, 1.2, -0.18);
      setInstanceAtLocal(carHeads, i * 2, wx, y, wz, angle, -0.58, 0.62, 2.08);
      setInstanceAtLocal(carHeads, i * 2 + 1, wx, y, wz, angle, 0.58, 0.62, 2.08);
      setInstanceAtLocal(carTails, i * 2, wx, y, wz, angle, -0.58, 0.64, -2.08);
      setInstanceAtLocal(carTails, i * 2 + 1, wx, y, wz, angle, 0.58, 0.64, -2.08);
      if (showBeams) {
        setInstanceAtLocal(headlightBeams, beamIdx++, wx, y, wz, angle, 0, 0.025, 1.95, 3.4, 1, 7.2);
      }
    }
    carBodies.instanceMatrix.needsUpdate = true;
    carCabins.instanceMatrix.needsUpdate = true;
    carHeads.instanceMatrix.needsUpdate = true;
    carTails.instanceMatrix.needsUpdate = true;

    // Update Auto-Rickshaws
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

      setInstanceAtLocal(autoLowers, i, wx, y, wz, angle, 0, 0.58, 0);
      setInstanceAtLocal(autoRoofs, i, wx, y, wz, angle, 0, 1.32, -0.1);
      setInstanceAtLocal(autoHeads, i, wx, y, wz, angle, 0, 0.68, 1.29);
      setInstanceAtLocal(autoTails, i, wx, y, wz, angle, 0, 0.62, -1.29);
      if (showBeams) {
        setInstanceAtLocal(headlightBeams, beamIdx++, wx, y, wz, angle, 0, 0.025, 1.18, 2.4, 1, 5.8);
      }
    }
    autoLowers.instanceMatrix.needsUpdate = true;
    autoRoofs.instanceMatrix.needsUpdate = true;
    autoHeads.instanceMatrix.needsUpdate = true;
    autoTails.instanceMatrix.needsUpdate = true;

    // Update DTC Buses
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

      setInstanceAtLocal(busBodies, i, wx, y, wz, angle, 0, 1.72, 0);
      setInstanceAtLocal(busWindows, i, wx, y, wz, angle, 0, 2.02, 0.05);
      setInstanceAtLocal(busAcUnits, i, wx, y, wz, angle, 0, 3.32, -0.6);
      setInstanceAtLocal(busHeads, i * 2, wx, y, wz, angle, -0.82, 0.92, 5.91);
      setInstanceAtLocal(busHeads, i * 2 + 1, wx, y, wz, angle, 0.82, 0.92, 5.91);
      setInstanceAtLocal(busTails, i * 2, wx, y, wz, angle, -0.82, 1.02, -5.91);
      setInstanceAtLocal(busTails, i * 2 + 1, wx, y, wz, angle, 0.82, 1.02, -5.91);
      if (showBeams) {
        setInstanceAtLocal(headlightBeams, beamIdx++, wx, y, wz, angle, 0, 0.025, 5.78, 4.2, 1, 8.2);
      }
    }
    busBodies.instanceMatrix.needsUpdate = true;
    busWindows.instanceMatrix.needsUpdate = true;
    busAcUnits.instanceMatrix.needsUpdate = true;
    busHeads.instanceMatrix.needsUpdate = true;
    busTails.instanceMatrix.needsUpdate = true;
    if (showBeams) {
      headlightBeams.instanceMatrix.needsUpdate = true;
    }
  }

  // Run one initial tick so positions are valid at frame 0
  update(0, 0, { nightAmount: 0.35 });

  return { group, update };
}

// ---------------------------------------------------------------------------
// Streetlight Builder (InstancedMesh + Soft Additive Ground Light Pools)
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
    const spacing = spec.tier === 'major' ? 38 : 44;
    const poleH = spec.tier === 'major' ? 7.8 : 6.8;
    const halfW = spec.width * 0.5;
    const offset = halfW + 0.55; // Outer edge beyond curb

    // On one-way divided carriageways, put poles on the outer (left/right) alternating cleanly
    let side = 1;
    for (let d = 14; d < sampler.length - 10; d += spacing) {
      const s = sampler.sample(d);
      if (Math.abs(s.x) > boundX || Math.abs(s.z) > boundZ) continue;

      const sSign = spec.oneway ? 1 : side;
      side = -side;

      const px = s.x + s.rx * offset * sSign;
      const pz = s.z + s.rz * offset * sSign;
      // Arm reaches inward across the road
      const armDirX = -s.rx * sSign;
      const armDirZ = -s.rz * sSign;
      const armAngle = Math.atan2(armDirX, armDirZ);

      lampEntries.push({
        px,
        pz,
        poleH,
        armAngle,
        lx: px + armDirX * 1.65,
        lz: pz + armDirZ * 1.65,
      });
    }
  }

  // Hard cap for guaranteed silky FPS
  const maxLamps = Math.min(lampEntries.length, 460);
  if (maxLamps === 0) {
    return { group, update() {} };
  }

  const poleMat = new THREE.MeshStandardMaterial({
    color: '#8f969e',
    roughness: 0.42,
    metalness: 0.72,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#ffe8c2',
    emissive: '#ffa947',
    emissiveIntensity: 0.9,
    roughness: 0.2,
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

  // Volumetric camera-facing warm-amber glow halo around each luminaire head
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

  const poleGeo = new THREE.CylinderGeometry(0.08, 0.14, 1, 6);
  const armGeo = new THREE.BoxGeometry(0.09, 0.08, 1.85);
  const lampHeadGeo = new THREE.BoxGeometry(0.32, 0.12, 0.58);
  const poolGeo = new THREE.PlaneGeometry(14.0, 14.0);
  poolGeo.rotateX(-Math.PI / 2);
  const haloGeo = new THREE.PlaneGeometry(4.2, 4.2);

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

    // Pole
    dummy.position.set(e.px, e.poleH * 0.5, e.pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, e.poleH, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    // Arm
    dummy.position.set((e.px + e.lx) * 0.5, e.poleH - 0.15, (e.pz + e.lz) * 0.5);
    dummy.rotation.set(0.12, e.armAngle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    // Luminaire head
    dummy.position.set(e.lx, e.poleH - 0.04, e.lz);
    dummy.rotation.set(0, e.armAngle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    heads.setMatrixAt(i, dummy.matrix);

    // Volumetric glow halo centered right on the luminaire head
    dummy.position.set(e.lx, e.poleH - 0.09, e.lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    halos.setMatrixAt(i, dummy.matrix);

    // Ground light pool decal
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
    // Ramp smoothly from soft golden glint at Golden Hour (nightAmount ~0.26-0.35 -> 0.22+)
    // to rich luminous amber halation at Blue Hour & Night (nightAmount >= 0.82 -> 0.95)
    const active = Math.max(0, Math.min(1, (night - 0.10) / 0.90));
    const fadeIn = Math.max(0, Math.min(1, (night - 0.08) / 0.14));
    const gRaw = Math.max(0, Math.min(1, (night - 0.22) / 0.62));
    const gSmooth = gRaw * gRaw * (3 - 2 * gRaw);

    headMat.emissiveIntensity = active * 3.4;
    headMat.color.set(active > 0.05 ? '#ffe7bd' : '#c8c4bc');

    poolMat.opacity = active * 0.48;
    pools.visible = active > 0.02;

    haloMat.uniforms.uOpacity.value = fadeIn * (0.22 + (0.95 - 0.22) * gSmooth);
    haloMat.uniforms.uScale.value = 0.72 + 0.58 * gSmooth;
    halos.visible = fadeIn > 0.01;
  }

  return { group, update };
}

// ---------------------------------------------------------------------------
// Main Export
// ---------------------------------------------------------------------------
export function buildRoads(osmData, ctx) {
  const group = new THREE.Group();
  group.name = 'RoadsAndGround';

  const roads = Array.isArray(osmData?.roads) ? osmData.roads : [];
  const rng = mulberry32(285843);

  // 1. Expansive base terrain (5400 x 5400 m at y = 0) covering all road bounds smoothly
  const groundTex = createGroundTexture();
  const groundGeo = new THREE.PlaneGeometry(5400, 5400);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    name: 'DwarkaTerrainMaterial',
    map: groundTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.name = 'DwarkaTerrainPlane';
  groundMesh.position.y = 0.0;
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // 2. Geometry builders per surface tier (keeps draw calls minimal!)
  const majorBuilder = new GeoBuilder();
  const tertiaryBuilder = new GeoBuilder();
  const localBuilder = new GeoBuilder();
  const serviceBuilder = new GeoBuilder();
  const footwayBuilder = new GeoBuilder();
  const sidewalkBuilder = new GeoBuilder();
  const curbBuilder = new GeoBuilder();
  const markingBuilder = new GeoBuilder();

  for (let i = 0; i < roads.length; i++) {
    const road = roads[i];
    const pts = road.points;
    if (!pts || pts.length < 2) continue;

    const spec = getRoadSpec(road);
    const halfW = spec.width * 0.5;

    // Select asphalt/paver ribbon builder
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

    // Yellow-black painted concrete curbs along major & tertiary avenues
    if (spec.curbs) {
      const curbW = 0.22;
      const curbH = 0.16;
      const curbOffset = halfW + curbW * 0.5;
      appendOffsetStrip(curbBuilder, pts, -curbOffset, curbW, curbH, 0.5, 0.0);
      appendOffsetStrip(curbBuilder, pts, curbOffset, curbW, curbH, 0.5, 0.0);
    }

    // Interlocking paver sidewalks outside the curbs
    if (spec.sidewalk) {
      const swW = spec.sidewalkWidth;
      const swOffset = halfW + 0.22 + swW * 0.5;
      appendOffsetStrip(sidewalkBuilder, pts, -swOffset, swW, 0.08, 0.28, 0.0);
      appendOffsetStrip(sidewalkBuilder, pts, swOffset, swW, 0.08, 0.28, 0.0);
    }

    // Lane markings & edge lines
    if (spec.markings) {
      const markY = spec.y + 0.007;
      if (spec.tier === 'major') {
        // Crisp edge lines
        appendOffsetStrip(markingBuilder, pts, -(halfW - 0.32), 0.13, markY, 0.1, null);
        appendOffsetStrip(markingBuilder, pts, halfW - 0.32, 0.13, markY, 0.1, null);
        // Dashed lane dividers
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

  // Crisp white zebra crosswalks near Dwarka Sector 10 Metro Station & major avenue junctions
  appendNetworkCrosswalks(markingBuilder, roads);

  // Materials
  const majorAsphalt = createAsphaltTextures('#2d3036', true, 0.46, 0.82);
  const localAsphalt = createAsphaltTextures('#373a42', true, 0.55, 0.84);
  const paverTex = createPaverTexture();
  const curbTex = createCurbStripeTexture();

  const majorMat = new THREE.MeshStandardMaterial({
    name: 'MajorAsphaltMaterial',
    map: majorAsphalt.map,
    roughnessMap: majorAsphalt.roughnessMap,
    roughness: 1.0,
    metalness: 0.06,
    envMapIntensity: 1.15,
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
    envMapIntensity: 1.0,
  });

  const paverMat = new THREE.MeshStandardMaterial({
    name: 'SidewalkPaverMaterial',
    map: paverTex,
    roughness: 0.86,
    metalness: 0.0,
  });

  const curbMat = new THREE.MeshStandardMaterial({
    name: 'DelhiCurbMaterial',
    map: curbTex,
    roughness: 0.82,
    metalness: 0.0,
  });

  const markingMat = new THREE.MeshStandardMaterial({
    name: 'LaneMarkingMaterial',
    color: '#ebe8e0',
    roughness: 0.72,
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
  addBuiltMesh(curbBuilder, curbMat, 'DelhiYellowBlackCurbs', true, true);
  addBuiltMesh(markingBuilder, markingMat, 'RoadLaneMarkings', true, false);

  // 3. Streetlights (InstancedMesh + Dusk/Night light pools + Volumetric glow halos)
  const streetlights = buildStreetlights(roads);
  group.add(streetlights.group);

  // 4. Live animated Delhi traffic (left-hand drive + dusk/night headlight beams)
  const traffic = buildTrafficSystem(roads, rng);
  group.add(traffic.group);

  // Apply initial lighting state if available
  const initialState = ctx?.getLightingState?.() || { nightAmount: 0.35 };
  streetlights.update(initialState);
  traffic.update(0, 0, initialState);

  function update(dt, elapsed, lightingState) {
    streetlights.update(lightingState);
    traffic.update(dt, elapsed, lightingState);
  }

  return { group, update };
}
