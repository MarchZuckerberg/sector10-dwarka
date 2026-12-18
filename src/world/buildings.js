import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Deterministic PRNG & Geometry Helpers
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

function hashId(id, idx) {
  const n = Number(id);
  if (Number.isFinite(n)) return (Math.abs(Math.floor(n)) * 2654435761) >>> 0;
  return ((idx + 1) * 2246822519) >>> 0;
}

function cleanPolygon(rawPoints) {
  if (!Array.isArray(rawPoints) || rawPoints.length < 3) return null;
  const pts = [];
  for (let i = 0; i < rawPoints.length; i++) {
    const p = rawPoints[i];
    if (!p || p.length < 2) continue;
    const x = Number(p[0]);
    const z = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev[0], z - prev[1]) > 0.15) {
      pts.push([x, z]);
    }
  }
  if (pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.15) {
      pts.pop();
    }
  }
  if (pts.length < 3) return null;

  // Signed area in THREE.Shape space (x, -z)
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area2 += a[0] * -b[1] - b[0] * -a[1];
  }
  if (Math.abs(area2) < 1.0) return null;
  // Ensure CCW winding in (x, -z) shape space so normals face outward
  if (area2 < 0) pts.reverse();
  return pts;
}

function computeBounds2D(pts) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0];
    const z = pts[i][1];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    cx += x;
    cz += z;
  }
  cx /= pts.length;
  cz /= pts.length;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
    cx,
    cz,
  };
}

function pointInPolygon(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const zi = pts[i][1];
    const xj = pts[j][0];
    const zj = pts[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Extracts a clean non-indexed geometry split into:
 * - wallGeo: side walls with meter-aligned UVs (u = along wall, v = height above ground)
 * - capGeo: top roof cap with meter-aligned UVs (x, z)
 * Coordinate mapping: Shape(x, -z), extrude depth = height, rotateX(-PI/2) => exact world (x, 0..height, z).
 */
function buildExtrudedParts(pts, height, tileW, tileH, roofTile = 12, bottomY = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }

  // Side walls via ExtrudeGeometry
  const raw = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  });
  raw.rotateX(-Math.PI / 2);
  if (bottomY !== 0) raw.translate(0, bottomY, 0);

  const nonIdx = raw.index ? raw.toNonIndexed() : raw;
  const pos = nonIdx.attributes.position;
  const norm = nonIdx.attributes.normal;
  const uv = nonIdx.attributes.uv;

  const wallPos = [];
  const wallNorm = [];
  const wallUv = [];

  const triCount = pos.count / 3;
  for (let t = 0; t < triCount; t++) {
    const i0 = t * 3;
    const ny = (norm.getY(i0) + norm.getY(i0 + 1) + norm.getY(i0 + 2)) / 3;
    if (Math.abs(ny) > 0.5) continue;

    // Side wall: uv.x is already exact edge distance in meters from ExtrudeGeometry;
    // remap uv.y to exact height above ground (0 -> bottom, height -> top) so textures align right-side-up.
    for (let k = 0; k < 3; k++) {
      const idx = i0 + k;
      const x = pos.getX(idx);
      const y = pos.getY(idx);
      const z = pos.getZ(idx);
      wallPos.push(x, y, z);
      wallNorm.push(norm.getX(idx), norm.getY(idx), norm.getZ(idx));
      wallUv.push(uv.getX(idx) / tileW, (y - bottomY) / tileH);
    }
  }

  raw.dispose();
  if (nonIdx !== raw) nonIdx.dispose();

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wallNorm, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));

  // Guaranteed solid upward-facing top roof cap via ShapeGeometry
  const capRaw = new THREE.ShapeGeometry(shape);
  capRaw.rotateX(-Math.PI / 2);
  capRaw.translate(0, bottomY + height, 0);
  const capGeo = capRaw.index ? capRaw.toNonIndexed() : capRaw;
  if (capGeo !== capRaw) capRaw.dispose();

  const cPos = capGeo.attributes.position;
  const cNorm = capGeo.attributes.normal;
  const cUv = capGeo.attributes.uv;
  for (let i = 0; i < cPos.count; i++) {
    cNorm.setXYZ(i, 0, 1, 0);
    cUv.setXY(i, cPos.getX(i) / roofTile, cPos.getZ(i) / roofTile);
  }

  return { wallGeo, capGeo };
}

/**
 * Builds crisp rooftop parapet walls along the building perimeter.
 */
function buildParapetGeometry(pts, roofY, parapetH = 0.95, thickness = 0.28) {
  const positions = [];
  const normals = [];
  const uvs = [];

  const pushQuad = (a, b, c, d, nx, ny, nz, uLen, vLen) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    positions.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    for (let k = 0; k < 6; k++) normals.push(nx, ny, nz);
    uvs.push(0, 0, uLen, 0, uLen, vLen, 0, 0, uLen, vLen, 0, vLen);
  };

  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.8) continue;

    // Outward normal for CCW in (x, -z)
    const tx = dx / len;
    const tz = dz / len;
    const ox = -tz;
    const oz = tx;

    const ix0 = p0[0] - ox * thickness;
    const iz0 = p0[1] - oz * thickness;
    const ix1 = p1[0] - ox * thickness;
    const iz1 = p1[1] - oz * thickness;

    const y0 = roofY;
    const y1 = roofY + parapetH;

    // Outer face
    pushQuad(
      [p0[0], y0, p0[1]],
      [p1[0], y0, p1[1]],
      [p1[0], y1, p1[1]],
      [p0[0], y1, p0[1]],
      ox,
      0,
      oz,
      len / 8,
      parapetH / 4
    );
    // Inner face
    pushQuad(
      [ix1, y0, iz1],
      [ix0, y0, iz0],
      [ix0, y1, iz0],
      [ix1, y1, iz1],
      -ox,
      0,
      -oz,
      len / 8,
      parapetH / 4
    );
    // Top coping face
    pushQuad(
      [p0[0], y1, p0[1]],
      [p1[0], y1, p1[1]],
      [ix1, y1, iz1],
      [ix0, y1, iz0],
      0,
      1,
      0,
      len / 8,
      0.15
    );
  }

  if (positions.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

/**
 * Computes a clean, clamped-miter outward offset polygon for CCW points in (x, -z) space.
 * Prevents acute-corner spikes and NaNs.
 */
function computeMiteredOffsetPolygon(pts, outset) {
  const n = pts.length;
  const edgeNormals = new Array(n);
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) {
      edgeNormals[i] = [0, 1];
    } else {
      // Outward normal for CCW in (x, -z)
      edgeNormals[i] = [-dz / len, dx / len];
    }
  }

  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const nPrev = edgeNormals[(i - 1 + n) % n];
    const nNext = edgeNormals[i];
    let bx = nPrev[0] + nNext[0];
    let bz = nPrev[1] + nNext[1];
    const bLen = Math.hypot(bx, bz);
    let ux;
    let uz;
    if (bLen < 1e-4) {
      ux = nNext[0];
      uz = nNext[1];
    } else {
      ux = bx / bLen;
      uz = bz / bLen;
    }
    const cosHalf = ux * nNext[0] + uz * nNext[1];
    const scale = outset / Math.max(0.55, cosHalf);
    out[i] = [pts[i][0] + ux * scale, pts[i][1] + uz * scale];
  }
  return out;
}

/**
 * Builds a 3D projecting perimeter architectural band (ground-level plinth base or horizontal cornice/floor-slab ledge).
 */
function buildPerimeterBandGeometry(pts, yBottom, yTop, outset = 0.22, includeBottomFace = false) {
  if (!pts || pts.length < 3 || yTop <= yBottom) return null;
  const outPts = computeMiteredOffsetPolygon(pts, outset);
  const positions = [];
  const normals = [];
  const uvs = [];

  const pushQuad = (a, b, c, d, nx, ny, nz, uLen, vLen) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    positions.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    for (let k = 0; k < 6; k++) normals.push(nx, ny, nz);
    uvs.push(0, 0, uLen, 0, uLen, vLen, 0, 0, uLen, vLen, 0, vLen);
  };

  const bandH = yTop - yBottom;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const iNext = (i + 1) % n;
    const p0 = pts[i];
    const p1 = pts[iNext];
    const o0 = outPts[i];
    const o1 = outPts[iNext];

    const dx = o1[0] - o0[0];
    const dz = o1[1] - o0[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.25) continue;

    const ox = -dz / len;
    const oz = dx / len;

    // Outer vertical face
    pushQuad(
      [o0[0], yBottom, o0[1]],
      [o1[0], yBottom, o1[1]],
      [o1[0], yTop, o1[1]],
      [o0[0], yTop, o0[1]],
      ox,
      0,
      oz,
      len / 6,
      bandH / 2
    );

    // Top horizontal ledge face (catches raking golden-hour sunlight!)
    pushQuad(
      [o0[0], yTop, o0[1]],
      [o1[0], yTop, o1[1]],
      [p1[0], yTop, p1[1]],
      [p0[0], yTop, p0[1]],
      0,
      1,
      0,
      len / 6,
      outset
    );

    // Underside soffit face for elevated cornices
    if (includeBottomFace) {
      pushQuad(
        [p0[0], yBottom, p0[1]],
        [p1[0], yBottom, p1[1]],
        [o1[0], yBottom, o1[1]],
        [o0[0], yBottom, o0[1]],
        0,
        -1,
        0,
        len / 6,
        outset
      );
    }
  }

  if (positions.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

/**
 * Builds a soft ground-level Contact AO shadow skirt around a building's perimeter (y = 0.018).
 * UV.y maps 0 at building wall edge -> 1 at outer fade edge.
 */
function buildContactAOSkirtGeometry(pts, skirtWidth = 1.65, y = 0.018) {
  if (!pts || pts.length < 3) return null;
  const outPts = computeMiteredOffsetPolygon(pts, skirtWidth);
  const positions = [];
  const normals = [];
  const uvs = [];

  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const iNext = (i + 1) % n;
    const p0 = pts[i];
    const p1 = pts[iNext];
    const o0 = outPts[i];
    const o1 = outPts[iNext];

    // Upward-facing quad strip: inner (v=0) -> outer (v=1)
    positions.push(
      p0[0], y, p0[1],
      o0[0], y, o0[1],
      o1[0], y, o1[1],
      p0[0], y, p0[1],
      o1[0], y, o1[1],
      p1[0], y, p1[1]
    );
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
    uvs.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
  }

  if (positions.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return g;
}

function createContactAOMaterial() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 64;
  const ctx = c.getContext('2d');
  // Smooth ease-out shadow gradient from wall base (y=63 -> v=0) to outer skirt (y=0 -> v=1)
  const grad = ctx.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0.0, 'rgba(14, 11, 9, 0.52)');
  grad.addColorStop(0.28, 'rgba(16, 13, 10, 0.30)');
  grad.addColorStop(0.62, 'rgba(18, 15, 12, 0.11)');
  grad.addColorStop(1.0, 'rgba(18, 15, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  return new THREE.MeshBasicMaterial({
    name: 'BuildingContactAO',
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

// ---------------------------------------------------------------------------
// Procedural PBR Facade Texture Generators
// ---------------------------------------------------------------------------
function configureTexture(canvas, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addStuccoGrain(ctx, w, h, rand, alpha = 0.045) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rand() - 0.5) * 255 * alpha * 2;
    d[i] = Math.min(255, Math.max(0, d[i] + n));
    d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n));
    d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);
}

function addRainWeathering(ctx, w, h, rand, count = 34, strength = 0.11) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const sw = 3 + rand() * 14;
    const sh = h * (0.12 + rand() * 0.45);
    const y = rand() * (h - sh * 0.3);
    const grad = ctx.createLinearGradient(0, y, 0, y + sh);
    grad.addColorStop(0, `rgba(60,52,44,${(strength * (0.4 + rand() * 0.7)).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(60,52,44,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, sw, sh);
  }
}

/**
 * Generates crisp CGHS residential society facade + paired PBR roughnessMap + warm night emissive window map.
 * Tile covers 16m wide × 12.8m tall (4 bays × 4 floors of 3.2m).
 */
function createCGHSFacadeMaterial(palette, seed) {
  const W = 512;
  const H = 512;
  const cols = 4;
  const rows = 4;
  const cellW = W / cols;
  const cellH = H / rows;
  const rand = mulberry32(seed);

  const cMap = document.createElement('canvas');
  cMap.width = W;
  cMap.height = H;
  const ctx = cMap.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = W;
  cRough.height = H;
  const rctx = cRough.getContext('2d');
  // Matte plaster / stucco walls (~0.90 roughness)
  rctx.fillStyle = '#e6e6e6';
  rctx.fillRect(0, 0, W, H);

  const cEm = document.createElement('canvas');
  cEm.width = W;
  cEm.height = H;
  const em = cEm.getContext('2d');
  em.fillStyle = '#000000';
  em.fillRect(0, 0, W, H);

  // Base stucco wall
  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, W, H);
  addStuccoGrain(ctx, W, H, rand, 0.04);

  // Vertical rainwater weathering subtly beneath floor slabs
  addRainWeathering(ctx, W, H, rand, 32, 0.09);

  // Rich, natural Delhi evening lighting palette: warm tungsten, soft cream, occasional cool daylight/TV
  const tungstenColors = ['#ffba6b', '#ffc478', '#ffad52'];
  const creamColors = ['#ffe1ad', '#ffebc8', '#ffd999'];
  const coolColors = ['#9ecbff', '#b6daff'];

  const pickFlatLight = () => {
    const roll = rand();
    if (roll < 0.52) {
      return {
        top: tungstenColors[Math.floor(rand() * tungstenColors.length)],
        bot: '#c4742a',
        isCool: false,
      };
    }
    if (roll < 0.84) {
      return {
        top: creamColors[Math.floor(rand() * creamColors.length)],
        bot: '#cfa160',
        isCool: false,
      };
    }
    return {
      top: coolColors[Math.floor(rand() * coolColors.length)],
      bot: '#5c8bc4',
      isCool: true,
    };
  };

  for (let r = 0; r < rows; r++) {
    const y0 = r * cellH;
    // Floor cornice / slab band
    ctx.fillStyle = palette.trim;
    ctx.fillRect(0, y0, W, 11);
    rctx.fillStyle = '#dcdcdc';
    rctx.fillRect(0, y0, W, 11);
    // Crisp shadow under slab overhang
    ctx.fillStyle = 'rgba(28,22,18,0.24)';
    ctx.fillRect(0, y0 + 11, W, 6);
    // Subtle drip edge highlight
    ctx.fillStyle = 'rgba(255,250,240,0.3)';
    ctx.fillRect(0, y0 + 1, W, 2);

    for (let c = 0; c < cols; c++) {
      const x0 = c * cellW;
      const isBalcony = c % 2 === 0;

      if (isBalcony) {
        // Recessed balcony opening
        const bx = x0 + 10;
        const by = y0 + 18;
        const bw = cellW - 20;
        const bh = cellH - 22;

        // Shaded recess interior (slightly rougher matte recess)
        const recessGrad = ctx.createLinearGradient(0, by, 0, by + bh);
        recessGrad.addColorStop(0, '#3D3732');
        recessGrad.addColorStop(0.28, palette.reveal);
        recessGrad.addColorStop(1, palette.base);
        ctx.fillStyle = recessGrad;
        ctx.fillRect(bx, by, bw, bh);
        rctx.fillStyle = '#ededed';
        rctx.fillRect(bx, by, bw, bh);

        // Sliding glass balcony door
        const dx = bx + 12;
        const dy = by + 10;
        const dw = bw - 24;
        const dh = bh - 34;
        ctx.fillStyle = '#252E35';
        ctx.fillRect(dx, dy, dw, dh);
        rctx.fillStyle = '#5c5c5c';
        rctx.fillRect(dx, dy, dw, dh);

        // Glossy glass panes (#1c1c1c roughness ~0.11 so Golden Hour sky shimmers!)
        const paneGrad = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
        paneGrad.addColorStop(0, '#445A6B');
        paneGrad.addColorStop(0.5, '#2B3B47');
        paneGrad.addColorStop(1, '#1B252E');
        ctx.fillStyle = paneGrad;
        ctx.fillRect(dx + 3, dy + 3, dw - 6, dh - 6);

        rctx.fillStyle = '#1c1c1c';
        rctx.fillRect(dx + 3, dy + 3, dw - 6, dh - 6);

        // Aluminum center & transom mullions
        ctx.fillStyle = '#1B2024';
        ctx.fillRect(dx + dw * 0.5 - 2, dy, 4, dh);
        ctx.fillRect(dx, dy + dh * 0.68, dw, 3);
        rctx.fillStyle = '#626262';
        rctx.fillRect(dx + dw * 0.5 - 2, dy, 4, dh);
        rctx.fillRect(dx, dy + dh * 0.68, dw, 3);

        // Night interior glow for balcony door with darker recessed mullions
        if (rand() < 0.48) {
          const light = pickFlatLight();
          const eg = em.createLinearGradient(0, dy, 0, dy + dh);
          eg.addColorStop(0, light.top);
          eg.addColorStop(0.75, light.bot);
          eg.addColorStop(1, '#2a1a0d');
          em.fillStyle = eg;
          em.globalAlpha = 0.52 + rand() * 0.44;
          em.fillRect(dx + 4, dy + 4, dw * 0.5 - 6, dh - 8);
          if (rand() < 0.76) {
            em.fillRect(dx + dw * 0.5 + 2, dy + 4, dw * 0.5 - 6, dh - 8);
          }
          em.globalAlpha = 1;
          // Recessed dark mullions & horizontal transom over lit glass
          em.fillStyle = '#080605';
          em.fillRect(dx + dw * 0.5 - 2, dy, 4, dh);
          em.fillRect(dx, dy + dh * 0.68, dw, 3);
        }

        // Security wrought-iron grille (full or half)
        const hasFullGrille = rand() < 0.48;
        if (hasFullGrille) {
          ctx.strokeStyle = 'rgba(38,42,46,0.5)';
          ctx.lineWidth = 1.6;
          for (let gx = bx + 6; gx < bx + bw - 3; gx += 9) {
            ctx.beginPath();
            ctx.moveTo(gx, by);
            ctx.lineTo(gx, by + bh - 34);
            ctx.stroke();
          }
        }

        // Balcony solid parapet wall + top railing bar
        const py = by + bh - 34;
        ctx.fillStyle = palette.trim;
        ctx.fillRect(bx - 2, py, bw + 4, 8);
        ctx.fillStyle = palette.base;
        ctx.fillRect(bx, py + 8, bw, 26);
        rctx.fillStyle = '#e6e6e6';
        rctx.fillRect(bx - 2, py, bw + 4, 34);
        // Wrought-iron top rail bars
        ctx.fillStyle = '#2B2F33';
        ctx.fillRect(bx, py - 4, bw, 3);
        for (let rx = bx + 4; rx < bx + bw; rx += 10) {
          ctx.fillRect(rx, py - 4, 2, 10);
        }

        // Occasional boxy Split AC outdoor condenser unit
        if (rand() < 0.45) {
          const ax = rand() < 0.5 ? bx + 4 : bx + bw - 26;
          const ay = py + 11;
          ctx.fillStyle = '#DBD8D0';
          ctx.fillRect(ax, ay, 22, 15);
          ctx.strokeStyle = '#9C988F';
          ctx.lineWidth = 1;
          ctx.strokeRect(ax, ay, 22, 15);
          ctx.fillStyle = '#383B3F';
          ctx.beginPath();
          ctx.arc(ax + 8, ay + 7.5, 5, 0, Math.PI * 2);
          ctx.fill();
          rctx.fillStyle = '#9a9a9a';
          rctx.fillRect(ax, ay, 22, 15);
        }
      } else {
        // Punched bedroom window bay with concrete chajja sunshade
        const wx = x0 + 22;
        const wy = y0 + 30;
        const ww = cellW - 44;
        const wh = cellH - 64;

        // Chajja sunshade ledge + shadow
        ctx.fillStyle = palette.trim;
        ctx.fillRect(wx - 7, wy - 7, ww + 14, 7);
        ctx.fillStyle = 'rgba(20,16,12,0.3)';
        ctx.fillRect(wx - 5, wy, ww + 10, 6);

        // Dark aluminum window frame
        ctx.fillStyle = '#20252A';
        ctx.fillRect(wx, wy, ww, wh);
        rctx.fillStyle = '#5c5c5c';
        rctx.fillRect(wx, wy, ww, wh);

        // Glossy glass pane (#1c1c1c roughness ~0.11)
        const wGrad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        wGrad.addColorStop(0, '#4A6274');
        wGrad.addColorStop(0.55, '#2B3B47');
        wGrad.addColorStop(1, '#1B232B');
        ctx.fillStyle = wGrad;
        ctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);

        rctx.fillStyle = '#1c1c1c';
        rctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);

        // Cross mullions
        ctx.fillStyle = '#1B2025';
        ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
        ctx.fillRect(wx, wy + wh * 0.55, ww, 3);
        rctx.fillStyle = '#606060';
        rctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
        rctx.fillRect(wx, wy + wh * 0.55, ww, 3);

        // Window sill
        ctx.fillStyle = palette.trim;
        ctx.fillRect(wx - 4, wy + wh, ww + 8, 6);

        // Natural lit window at night with recessed mullions & subtle curtain drape
        if (rand() < 0.4) {
          const light = pickFlatLight();
          const eg = em.createLinearGradient(0, wy, 0, wy + wh);
          eg.addColorStop(0, light.top);
          eg.addColorStop(1, light.bot);
          em.fillStyle = eg;
          em.globalAlpha = 0.46 + rand() * 0.48;
          em.fillRect(wx + 5, wy + 5, ww - 10, wh - 10);
          em.globalAlpha = 1;
          // Recessed dark cross mullions + subtle curtain shadow
          em.fillStyle = 'rgba(10, 7, 5, 0.35)';
          em.fillRect(wx + 5, wy + 5, 8, wh - 10);
          em.fillStyle = '#080605';
          em.fillRect(wx + ww * 0.5 - 2, wy + 3, 4, wh - 6);
          em.fillRect(wx + 3, wy + wh * 0.55, ww - 6, 3);
        }

        // Occasional AC unit below bedroom window
        if (rand() < 0.3) {
          const ax = wx + ww * 0.5 - 11;
          const ay = wy + wh + 10;
          ctx.fillStyle = '#D8D5CD';
          ctx.fillRect(ax, ay, 22, 14);
          ctx.fillStyle = '#383B3F';
          ctx.beginPath();
          ctx.arc(ax + 8, ay + 7, 4.5, 0, Math.PI * 2);
          ctx.fill();
          rctx.fillStyle = '#9a9a9a';
          rctx.fillRect(ax, ay, 22, 14);
        }
      }

      // Subtle vertical rainwater divider line between structural bays
      ctx.fillStyle = 'rgba(40,32,26,0.12)';
      ctx.fillRect(x0, y0, 2, cellH);
    }
  }

  // Slight bottom plinth band
  ctx.fillStyle = palette.reveal;
  ctx.fillRect(0, H - 10, W, 10);

  const map = configureTexture(cMap, true);
  const roughnessMap = configureTexture(cRough, false);
  const emissiveMap = configureTexture(cEm, true);

  return new THREE.MeshStandardMaterial({
    name: `CGHS_${palette.name}`,
    map,
    roughnessMap,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap,
    emissiveIntensity: 0.4,
    roughness: 1.0,
    metalness: 0.04,
    envMapIntensity: 1.55,
  });
}

/**
 * Generates Commercial / Central Market ACP Plaza facade texture + paired PBR roughnessMap + glowing shopfront emissive map.
 * Tile covers 16m wide × 13.6m tall (4 bays × 4 floors).
 */
function createCommercialFacadeMaterial(variant, seed) {
  const W = 512;
  const H = 512;
  const cols = 4;
  const cellW = W / cols;
  const rand = mulberry32(seed);

  const cMap = document.createElement('canvas');
  cMap.width = W;
  cMap.height = H;
  const ctx = cMap.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = W;
  cRough.height = H;
  const rctx = cRough.getContext('2d');
  // Satin ACP base cladding (~0.46 roughness)
  rctx.fillStyle = '#757575';
  rctx.fillRect(0, 0, W, H);

  const cEm = document.createElement('canvas');
  cEm.width = W;
  cEm.height = H;
  const em = cEm.getContext('2d');
  em.fillStyle = '#000000';
  em.fillRect(0, 0, W, H);

  // ACP base cladding
  ctx.fillStyle = variant.acp;
  ctx.fillRect(0, 0, W, H);

  // ACP panel grid seams
  ctx.strokeStyle = 'rgba(18,22,28,0.28)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= W; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Accent cornice piers (matte plaster/stone ~0.90)
  ctx.fillStyle = variant.pier;
  rctx.fillStyle = '#e6e6e6';
  for (let c = 0; c <= cols; c++) {
    ctx.fillRect(c * cellW - 8, 0, 16, H);
    rctx.fillRect(c * cellW - 8, 0, 16, H);
  }

  // Upper 3 storeys: continuous tinted ribbon windows
  const floorHeights = [0, 118, 236, 358];
  const signColors = ['#E6392E', '#1C5DA6', '#1B8A4B', '#D9531E', '#00849B', '#D4A12A'];

  for (let f = 0; f < 3; f++) {
    const fy = floorHeights[f] + 18;
    const fh = 76;

    // Accent spandrel band
    ctx.fillStyle = variant.accent;
    ctx.fillRect(0, floorHeights[f], W, 14);
    rctx.fillStyle = '#828282';
    rctx.fillRect(0, floorHeights[f], W, 14);

    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 14;
      const ww = cellW - 28;
      const wg = ctx.createLinearGradient(wx, fy, wx + ww, fy + fh);
      wg.addColorStop(0, '#527080');
      wg.addColorStop(0.5, '#30444F');
      wg.addColorStop(1, '#1E2C34');
      ctx.fillStyle = wg;
      ctx.fillRect(wx, fy, ww, fh);

      // Glossy glass pane (#1c1c1c roughness ~0.11)
      rctx.fillStyle = '#1c1c1c';
      rctx.fillRect(wx, fy, ww, fh);

      // Mullions
      ctx.fillStyle = '#B8BEC4';
      ctx.fillRect(wx + ww * 0.33, fy, 3, fh);
      ctx.fillRect(wx + ww * 0.66, fy, 3, fh);
      ctx.fillRect(wx, fy + fh * 0.62, ww, 3);
      rctx.fillStyle = '#555555';
      rctx.fillRect(wx + ww * 0.33, fy, 3, fh);
      rctx.fillRect(wx + ww * 0.66, fy, 3, fh);
      rctx.fillRect(wx, fy + fh * 0.62, ww, 3);

      // Emissive office / clinic glow with dark recessed mullions
      if (rand() < 0.6) {
        const roll = rand();
        const topCol = roll < 0.28 ? '#9ecbff' : roll < 0.68 ? '#ffe1ad' : '#ffba6b';
        const eg = em.createLinearGradient(0, fy, 0, fy + fh);
        eg.addColorStop(0, topCol);
        eg.addColorStop(1, roll < 0.28 ? '#618fc4' : '#c98038');
        em.fillStyle = eg;
        em.globalAlpha = 0.48 + rand() * 0.44;
        em.fillRect(wx + 3, fy + 3, ww - 6, fh - 6);
        em.globalAlpha = 1;
        // Dark mullions over lit glass
        em.fillStyle = '#090706';
        em.fillRect(wx + ww * 0.33, fy, 3, fh);
        em.fillRect(wx + ww * 0.66, fy, 3, fh);
        em.fillRect(wx, fy + fh * 0.62, ww, 3);
      }
    }
  }

  // Ground floor (bottom 154px): bright inviting shopfront bays + colorful backlit tenant fascia signs
  const gy = 358;
  ctx.fillStyle = '#1A2027';
  ctx.fillRect(0, gy, W, 38);
  rctx.fillStyle = '#4a4a4a';
  rctx.fillRect(0, gy, W, 38);
  for (let c = 0; c < cols; c++) {
    const sx = c * cellW + 6;
    const sw = cellW - 12;
    const sCol = signColors[(c + Math.floor(seed % 6)) % signColors.length];
    ctx.fillStyle = sCol;
    ctx.fillRect(sx, gy + 5, sw, 28);
    // Crisp white/gold backlit lettering bars & accent stripe
    ctx.fillStyle = '#FFF7E6';
    ctx.fillRect(sx + 10, gy + 11, sw - 20, 7);
    ctx.fillStyle = 'rgba(255,235,190,0.85)';
    ctx.fillRect(sx + 20, gy + 22, sw - 40, 4);

    // Vibrant backlit tenant signage glow
    em.fillStyle = sCol;
    em.globalAlpha = 0.92;
    em.fillRect(sx, gy + 5, sw, 28);
    em.fillStyle = '#FFF9EC';
    em.globalAlpha = 1.0;
    em.fillRect(sx + 10, gy + 11, sw - 20, 7);
    em.fillStyle = '#FFE3A8';
    em.fillRect(sx + 20, gy + 22, sw - 40, 4);
  }

  // Shop bays (inviting warm lit glazed retail & occasional rolling shutters)
  for (let c = 0; c < cols; c++) {
    const bx = c * cellW + 9;
    const bw = cellW - 18;
    const by = gy + 41;
    const bh = H - by - 4;

    if (rand() < 0.16) {
      // Half-drawn rolling steel shutter
      ctx.fillStyle = '#8C9196';
      ctx.fillRect(bx, by, bw, bh);
      rctx.fillStyle = '#858585';
      rctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = 'rgba(30,34,38,0.25)';
      for (let sy = by + 4; sy < by + bh; sy += 6) {
        ctx.fillRect(bx, sy, bw, 2);
      }
    } else {
      // Bright glazed shopfront with warm inviting retail interior
      const sg = ctx.createLinearGradient(0, by, 0, by + bh);
      sg.addColorStop(0, '#FFF4DA');
      sg.addColorStop(0.45, '#C2A88B');
      sg.addColorStop(1, '#3D4850');
      ctx.fillStyle = sg;
      ctx.fillRect(bx, by, bw, bh);
      // Gleaming retail glass (#1c1c1c)
      rctx.fillStyle = '#1c1c1c';
      rctx.fillRect(bx, by, bw, bh);

      ctx.strokeStyle = '#C8CFD4';
      ctx.lineWidth = 3;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillStyle = '#262C32';
      ctx.fillRect(bx + bw * 0.5 - 2, by, 4, bh);
      rctx.fillStyle = '#555555';
      rctx.fillRect(bx + bw * 0.5 - 2, by, 4, bh);

      // Rich warm tungsten-cream shop interior glow
      const shopGrad = em.createLinearGradient(0, by, 0, by + bh);
      shopGrad.addColorStop(0, '#fff2d2');
      shopGrad.addColorStop(0.35, '#ffe1ad');
      shopGrad.addColorStop(0.8, '#ffba6b');
      shopGrad.addColorStop(1, '#a66024');
      em.fillStyle = shopGrad;
      em.globalAlpha = 0.78 + rand() * 0.2;
      em.fillRect(bx + 3, by + 3, bw - 6, bh - 8);
      em.globalAlpha = 1;
      // Dark aluminum door mullion & display counter silhouette
      em.fillStyle = '#120c07';
      em.fillRect(bx + bw * 0.5 - 2, by, 4, bh);
      em.fillStyle = 'rgba(20, 12, 6, 0.38)';
      em.fillRect(bx + 4, by + bh * 0.72, bw - 8, bh * 0.22);
    }
  }

  addStuccoGrain(ctx, W, H, rand, 0.025);

  const map = configureTexture(cMap, true);
  const roughnessMap = configureTexture(cRough, false);
  const emissiveMap = configureTexture(cEm, true);

  return new THREE.MeshStandardMaterial({
    name: `Commercial_${variant.name}`,
    map,
    roughnessMap,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap,
    emissiveIntensity: 0.65,
    roughness: 1.0,
    metalness: 0.26,
    envMapIntensity: 1.55,
  });
}

/**
 * Generates modern reflective blue-teal glass curtain wall (for ITC Welcomhotel, offices, hospitals)
 * with paired PBR roughnessMap and high envMapIntensity (2.1) for golden-hour reflections.
 */
function createCurtainWallMaterial(variant, seed) {
  const W = 512;
  const H = 512;
  const cols = 8;
  const rows = 4;
  const cellW = W / cols;
  const cellH = H / rows;
  const rand = mulberry32(seed);

  const cMap = document.createElement('canvas');
  cMap.width = W;
  cMap.height = H;
  const ctx = cMap.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = W;
  cRough.height = H;
  const rctx = cRough.getContext('2d');
  // Spandrel roughness: matte stone/plaster for Hotel/Hospital, satin anodized for Office
  const spandrelRoughHex = variant.spandrelRough ?? '#d6d6d6';
  rctx.fillStyle = spandrelRoughHex;
  rctx.fillRect(0, 0, W, H);

  const cEm = document.createElement('canvas');
  cEm.width = W;
  cEm.height = H;
  const em = cEm.getContext('2d');
  em.fillStyle = '#000000';
  em.fillRect(0, 0, W, H);

  ctx.fillStyle = variant.spandrel;
  ctx.fillRect(0, 0, W, H);

  for (let r = 0; r < rows; r++) {
    const y0 = r * cellH;
    // Solid spandrel / slab band
    ctx.fillStyle = variant.spandrel;
    ctx.fillRect(0, y0, W, 26);
    rctx.fillStyle = spandrelRoughHex;
    rctx.fillRect(0, y0, W, 26);
    ctx.fillStyle = variant.mullion;
    ctx.fillRect(0, y0 + 24, W, 4);
    rctx.fillStyle = '#525252';
    rctx.fillRect(0, y0 + 24, W, 4);

    for (let c = 0; c < cols; c++) {
      const x0 = c * cellW;
      const g = ctx.createLinearGradient(x0, y0 + 28, x0 + cellW, y0 + cellH);
      const tint = (rand() - 0.5) * 16;
      g.addColorStop(0, variant.glassTop);
      g.addColorStop(0.6, variant.glassMid);
      g.addColorStop(1, variant.glassBot);
      ctx.fillStyle = g;
      ctx.fillRect(x0 + 3, y0 + 28, cellW - 6, cellH - 32);

      // Glossy glass pane (#181818 - #202020, roughness ~0.10-0.12) with subtle per-pane shimmer
      const paneR = Math.round(24 + rand() * 8);
      rctx.fillStyle = `rgb(${paneR},${paneR},${paneR})`;
      rctx.fillRect(x0 + 3, y0 + 28, cellW - 6, cellH - 32);

      // Subtle pane variation
      if (tint > 0) {
        ctx.fillStyle = `rgba(210,235,250,${(tint / 180).toFixed(3)})`;
        ctx.fillRect(x0 + 3, y0 + 28, cellW - 6, cellH - 32);
      } else {
        ctx.fillStyle = `rgba(10,24,38,${(-tint / 160).toFixed(3)})`;
        ctx.fillRect(x0 + 3, y0 + 28, cellW - 6, cellH - 32);
      }

      // Mullion border
      ctx.fillStyle = variant.mullion;
      ctx.fillRect(x0, y0, 3, cellH);
      rctx.fillStyle = '#525252';
      rctx.fillRect(x0, y0, 3, cellH);

      // Soft warm tungsten / cream / occasional cool interior glow at dusk/night
      if (rand() < variant.litProb) {
        const roll = rand();
        const col = roll < 0.22 ? '#9ecbff' : roll < 0.6 ? '#ffe1ad' : '#ffba6b';
        const eg = em.createLinearGradient(0, y0 + 28, 0, y0 + cellH);
        eg.addColorStop(0, col);
        eg.addColorStop(1, roll < 0.22 ? '#5d8bc2' : '#bd7630');
        em.fillStyle = eg;
        em.globalAlpha = 0.4 + rand() * 0.46;
        em.fillRect(x0 + 5, y0 + 31, cellW - 10, cellH - 38);
        em.globalAlpha = 1;
      }
    }
  }

  const map = configureTexture(cMap, true);
  const roughnessMap = configureTexture(cRough, false);
  const emissiveMap = configureTexture(cEm, true);

  return new THREE.MeshStandardMaterial({
    name: `CurtainWall_${variant.name}`,
    map,
    roughnessMap,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap,
    emissiveIntensity: 0.35,
    roughness: 1.0,
    metalness: variant.metalness ?? 0.72,
    envMapIntensity: 2.1,
  });
}

/**
 * Generates warm brick/terracotta & cream stucco facade for schools, sports halls & institutional blocks
 * with paired PBR roughnessMap (matte stucco/brick #e6e6e6, glossy window panes #1c1c1c).
 */
function createInstitutionalFacadeMaterial(seed) {
  const W = 512;
  const H = 512;
  const cols = 4;
  const rows = 3;
  const cellW = W / cols;
  const cellH = H / rows;
  const rand = mulberry32(seed);

  const cMap = document.createElement('canvas');
  cMap.width = W;
  cMap.height = H;
  const ctx = cMap.getContext('2d');

  const cRough = document.createElement('canvas');
  cRough.width = W;
  cRough.height = H;
  const rctx = cRough.getContext('2d');
  // Matte plaster / brick walls (~0.90)
  rctx.fillStyle = '#e6e6e6';
  rctx.fillRect(0, 0, W, H);

  const cEm = document.createElement('canvas');
  cEm.width = W;
  cEm.height = H;
  const em = cEm.getContext('2d');
  em.fillStyle = '#000000';
  em.fillRect(0, 0, W, H);

  ctx.fillStyle = '#DFD1BD';
  ctx.fillRect(0, 0, W, H);

  for (let r = 0; r < rows; r++) {
    const y0 = r * cellH;
    // Terracotta brick frieze band
    ctx.fillStyle = '#B56648';
    ctx.fillRect(0, y0, W, 24);
    ctx.fillStyle = '#EFE6D8';
    ctx.fillRect(0, y0 + 24, W, 8);
    rctx.fillStyle = '#dedede';
    rctx.fillRect(0, y0, W, 32);

    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 18;
      const wy = y0 + 48;
      const ww = cellW - 36;
      const wh = cellH - 84;

      // Arched top subtle recess
      ctx.fillStyle = '#C9B49A';
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      ctx.fillStyle = '#2B3A42';
      ctx.fillRect(wx, wy, ww, wh);
      rctx.fillStyle = '#5e5e5e';
      rctx.fillRect(wx, wy, ww, wh);

      // Glossy glass pane (#1c1c1c roughness ~0.11)
      ctx.fillStyle = '#475D6B';
      ctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
      rctx.fillStyle = '#1c1c1c';
      rctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);

      // Mullions
      ctx.fillStyle = '#D9D2C5';
      ctx.fillRect(wx + ww * 0.33, wy, 4, wh);
      ctx.fillRect(wx + ww * 0.66, wy, 4, wh);
      rctx.fillStyle = '#707070';
      rctx.fillRect(wx + ww * 0.33, wy, 4, wh);
      rctx.fillRect(wx + ww * 0.66, wy, 4, wh);

      if (rand() < 0.38) {
        const isCool = rand() < 0.25;
        em.fillStyle = isCool ? '#9ecbff' : rand() < 0.55 ? '#ffe1ad' : '#ffba6b';
        em.globalAlpha = 0.55;
        em.fillRect(wx + 5, wy + 5, ww - 10, wh - 10);
        em.globalAlpha = 1;
        // Recessed dark mullions
        em.fillStyle = '#090706';
        em.fillRect(wx + ww * 0.33, wy, 4, wh);
        em.fillRect(wx + ww * 0.66, wy, 4, wh);
      }
    }
  }

  addStuccoGrain(ctx, W, H, rand, 0.04);
  addRainWeathering(ctx, W, H, rand, 24, 0.07);

  return new THREE.MeshStandardMaterial({
    name: 'InstitutionalFacade',
    map: configureTexture(cMap, true),
    roughnessMap: configureTexture(cRough, false),
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: configureTexture(cEm, true),
    emissiveIntensity: 0.3,
    roughness: 1.0,
    metalness: 0.03,
    envMapIntensity: 1.55,
  });
}

/**
 * Generates weathered Delhi terrace concrete roof texture.
 */
function createRoofConcreteMaterial() {
  const W = 512;
  const H = 512;
  const rand = mulberry32(99117);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#B5ADA1';
  ctx.fillRect(0, 0, W, H);

  // Subtle expansion joint grid
  ctx.strokeStyle = 'rgba(72,66,58,0.22)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= W; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, H);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(W, i);
    ctx.stroke();
  }

  // Soft rainwater/dust patches
  for (let i = 0; i < 40; i++) {
    const x = rand() * W;
    const y = rand() * H;
    const r = 18 + rand() * 54;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const dark = rand() < 0.6;
    g.addColorStop(0, dark ? 'rgba(85,78,68,0.14)' : 'rgba(215,208,196,0.14)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  addStuccoGrain(ctx, W, H, rand, 0.055);

  return new THREE.MeshStandardMaterial({
    name: 'RoofConcrete',
    map: configureTexture(c, true),
    roughness: 0.93,
    metalness: 0.0,
  });
}

/**
 * Generates crisp Sector 10 Dwarka shopfront signboard texture atlas for Central Market.
 */
const SHOP_SIGNS = [
  { text: 'SBI', sub: 'STATE BANK OF INDIA', bg: '#1C5DA6', fg: '#FFFFFF', accent: '#00B5EF' },
  { text: 'HDFC BANK', sub: 'SECTOR 10 BRANCH', bg: '#004C8F', fg: '#FFFFFF', accent: '#ED232A' },
  { text: 'MANISH GAURI PLAZA', sub: 'PLOT NO. 17', bg: '#2B2D30', fg: '#F5D594', accent: '#C94A22' },
  { text: 'APRA PLAZA II', sub: 'CENTRAL MARKET', bg: '#1E3250', fg: '#F7F5EE', accent: '#D4A12A' },
  { text: 'ADITYA COMPLEX', sub: 'PLOT NO. 6', bg: '#6E2C2E', fg: '#FFF6E6', accent: '#E8B828' },
  { text: 'SHAHI DAHI BHALLE', sub: 'MANISH GAURI PLAZA', bg: '#C94A22', fg: '#FFF8E0', accent: '#FFD166' },
  { text: 'ROLLS KING', sub: 'FRESH KATHI ROLLS', bg: '#E6392E', fg: '#FFE156', accent: '#FFFFFF' },
  { text: 'BAAP OF ROLLS', sub: 'ADITYA COMPLEX', bg: '#1D1F22', fg: '#FFD000', accent: '#E6392E' },
  { text: 'SHAKE BABA', sub: 'SHAKES & WAFFLES', bg: '#A6216A', fg: '#FFFFFF', accent: '#FFD43B' },
  { text: 'CLOVE DENTAL', sub: 'MANISH ROYAL PLAZA', bg: '#007C92', fg: '#FFFFFF', accent: '#9BE7F0' },
  { text: 'MY JIO STORE', sub: 'CLASSIC AIRPORT TOWER', bg: '#D71920', fg: '#FFFFFF', accent: '#0F3CC9' },
  { text: 'APOLLO PHARMACY', sub: 'OPEN 24 HOURS', bg: '#1B8A4B', fg: '#FFFFFF', accent: '#F7A81B' },
  { text: 'MOTHER DAIRY', sub: 'FRESH MILK & BOOTH', bg: '#0D64B0', fg: '#FFFFFF', accent: '#8CC8FF' },
  { text: 'KAKE DA HOTEL', sub: 'NORTH INDIAN', bg: '#8C1D18', fg: '#FFE7A3', accent: '#E6392E' },
  { text: 'SARDAR JI PUNJABI', sub: 'FAMILY RESTAURANT', bg: '#9B3A1E', fg: '#FFF3D1', accent: '#F7B731' },
  { text: 'WELCOMHOTEL · ITC', sub: 'DWARKA · NEW DELHI', bg: '#26292E', fg: '#F5DFAD', accent: '#C8A45D' },
];

function createSignboardMaterial(def) {
  const W = 512;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = def.bg;
  ctx.fillRect(0, 0, W, H);
  // Crisp accent border bar
  ctx.fillStyle = def.accent;
  ctx.fillRect(0, 0, W, 12);
  ctx.fillRect(0, H - 10, W, 10);
  ctx.fillRect(0, 0, 14, H);

  ctx.fillStyle = def.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx.fillText(def.text, W / 2 + 6, H * 0.44);

  ctx.globalAlpha = 0.88;
  ctx.font = '600 18px system-ui, -apple-system, sans-serif';
  ctx.fillText(def.sub, W / 2 + 6, H * 0.77);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  return new THREE.MeshStandardMaterial({
    name: `Sign_${def.text}`,
    map: tex,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: tex,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.08,
  });
}

// ---------------------------------------------------------------------------
// Hero Landmark Builders
// ---------------------------------------------------------------------------
function buildGolokDhamTemple(posX, posZ, baseHeight = 9.0) {
  const temple = new THREE.Group();
  temple.name = 'Hero_GolokDhamTemple';
  temple.position.set(posX, 0, posZ);

  const sandstoneMat = new THREE.MeshStandardMaterial({
    name: 'TempleSandstone',
    color: '#D8B19C',
    roughness: 0.84,
    metalness: 0.02,
    emissive: new THREE.Color('#FFAA4F'),
    emissiveIntensity: 0.06,
  });
  const sandstoneTrimMat = new THREE.MeshStandardMaterial({
    name: 'TempleSandstoneTrim',
    color: '#C27C62',
    roughness: 0.8,
    metalness: 0.02,
    emissive: new THREE.Color('#FF9B3D'),
    emissiveIntensity: 0.05,
  });
  const marbleMat = new THREE.MeshStandardMaterial({
    name: 'TempleWhiteMarble',
    color: '#F1ECE2',
    roughness: 0.44,
    metalness: 0.05,
    envMapIntensity: 1.25,
    emissive: new THREE.Color('#FFD28A'),
    emissiveIntensity: 0.12,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    name: 'TempleGildedKalash',
    color: '#D9A73E',
    roughness: 0.22,
    metalness: 0.88,
    envMapIntensity: 1.8,
    emissive: new THREE.Color('#FFBE55'),
    emissiveIntensity: 0.18,
  });
  const flagMat = new THREE.MeshStandardMaterial({
    name: 'TempleSaffronFlag',
    color: '#E86B1F',
    roughness: 0.72,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#E86B1F'),
    emissiveIntensity: 0.1,
  });
  const uplightMat = new THREE.MeshStandardMaterial({
    name: 'TempleWarmGlow',
    color: '#FFE0A3',
    emissive: new THREE.Color('#FFBE63'),
    emissiveIntensity: 0.75,
    roughness: 0.38,
  });

  // Elevated sandstone courtyard plinth
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(24, 1.4, 24), sandstoneTrimMat);
  plinth.position.y = 0.7;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  temple.add(plinth);

  const upperPlinth = new THREE.Mesh(new THREE.BoxGeometry(20, 0.7, 20), marbleMat);
  upperPlinth.position.y = 1.75;
  upperPlinth.receiveShadow = true;
  temple.add(upperPlinth);

  // Corner courtyard sandstone uplight bollards
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bollard = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.15, 0.65), sandstoneTrimMat);
      bollard.position.set(sx * 10.6, 1.98, sz * 10.6);
      temple.add(bollard);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), uplightMat);
      lamp.position.set(sx * 10.6, 2.72, sz * 10.6);
      temple.add(lamp);
    }
  }

  // Main carved mandap hall (lower sandstone-peach base)
  const mandapH = Math.max(6.2, Math.min(8.2, baseHeight * 0.72));
  const mandap = new THREE.Mesh(new THREE.BoxGeometry(15.5, mandapH, 15.5), sandstoneMat);
  mandap.position.y = 2.1 + mandapH / 2;
  mandap.castShadow = true;
  mandap.receiveShadow = true;
  temple.add(mandap);

  // Cornice molding band
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.65, 16.6), sandstoneTrimMat);
  cornice.position.y = 2.1 + mandapH;
  cornice.castShadow = true;
  temple.add(cornice);

  // Pillared entrance portico facing East/South-East toward the camera
  const portico = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.2, 3.8), marbleMat);
  portico.position.set(0, 4.7, 9.2);
  portico.castShadow = true;
  temple.add(portico);
  const porticoRoof = new THREE.Mesh(new THREE.ConeGeometry(4.6, 2.8, 4), marbleMat);
  porticoRoof.rotation.y = Math.PI / 4;
  porticoRoof.position.set(0, 8.6, 9.2);
  porticoRoof.castShadow = true;
  temple.add(porticoRoof);

  // Subtle glowing archway niches on 4 sides
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const arch = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.6, 0.4), uplightMat);
    arch.position.set(Math.sin(a) * 7.75, 4.1, Math.cos(a) * 7.75);
    arch.rotation.y = a;
    temple.add(arch);
  }

  // Graceful Nagara marble Shikhara (central curved spire built via LatheGeometry)
  const spireBaseY = 2.1 + mandapH + 0.3;
  const lathePts = [];
  const segs = 16;
  const shikharaH = 14.5;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const r = 4.6 * Math.pow(1 - t * 0.88, 0.62) + (i % 2 === 0 ? 0.14 : 0);
    lathePts.push(new THREE.Vector2(Math.max(0.25, r), t * shikharaH));
  }
  const shikharaGeo = new THREE.LatheGeometry(lathePts, 8);
  const shikhara = new THREE.Mesh(shikharaGeo, marbleMat);
  shikhara.position.y = spireBaseY;
  shikhara.rotation.y = Math.PI / 8;
  shikhara.castShadow = true;
  temple.add(shikhara);

  // Miniature Urushringa spirelets around the base of the main shikhara
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const sub = new THREE.Mesh(new THREE.ConeGeometry(1.75, 5.8, 8), marbleMat);
    sub.position.set(Math.cos(a) * 4.4, spireBaseY + 2.9, Math.sin(a) * 4.4);
    sub.castShadow = true;
    temple.add(sub);
    const subTip = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), goldMat);
    subTip.position.set(Math.cos(a) * 4.4, spireBaseY + 5.95, Math.sin(a) * 4.4);
    temple.add(subTip);
  }

  // Four corner kalasha domes
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.65, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
        marbleMat
      );
      dome.position.set(sx * 5.8, spireBaseY + 0.2, sz * 5.8);
      dome.castShadow = true;
      temple.add(dome);
      const knob = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.9, 8), goldMat);
      knob.position.set(sx * 5.8, spireBaseY + 2.2, sz * 5.8);
      temple.add(knob);
    }
  }

  // Ribbed Amalaka disc + gilded brass Kalash finial
  const amalaka = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.6, 0.75, 12), marbleMat);
  amalaka.position.y = spireBaseY + shikharaH;
  temple.add(amalaka);

  const kalash = new THREE.Mesh(new THREE.SphereGeometry(0.65, 12, 12), goldMat);
  kalash.position.y = spireBaseY + shikharaH + 0.95;
  temple.add(kalash);
  const kalashTip = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.5, 10), goldMat);
  kalashTip.position.y = spireBaseY + shikharaH + 2.05;
  temple.add(kalashTip);

  // Flagpole + animated saffron dhwaja flag
  const mastH = 3.2;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, mastH, 6), goldMat);
  mast.position.y = spireBaseY + shikharaH + 2.0 + mastH / 2;
  temple.add(mast);

  const flagGeo = new THREE.BufferGeometry();
  const fw = 2.6;
  const fh = 1.25;
  flagGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [0, fh * 0.5, 0, fw, 0.1, 0.12, 0, -fh * 0.5, 0],
      3
    )
  );
  flagGeo.computeVertexNormals();
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0, spireBaseY + shikharaH + 2.0 + mastH - 0.55, 0);
  temple.add(flag);

  // Warm sandstone/marble architectural uplights (scale with nightAmount)
  const templeLight = new THREE.PointLight('#FFB85C', 0, 62, 1.5);
  templeLight.position.set(0, 11.5, 10.5);
  temple.add(templeLight);

  const spireLight = new THREE.PointLight('#FFD184', 0, 48, 1.5);
  spireLight.position.set(5.5, spireBaseY + 7.5, 5.5);
  temple.add(spireLight);

  return {
    group: temple,
    flag,
    sandstoneMat,
    sandstoneTrimMat,
    marbleMat,
    uplightMat,
    goldMat,
    templeLight,
    spireLight,
  };
}

function buildITCHotelAccents(bounds, hotelMat, limestoneMat, signMat) {
  const group = new THREE.Group();
  group.name = 'Hero_ITCWelcomhotelAccents';

  const cx = bounds.cx;
  const cz = bounds.cz;
  const upperW = Math.min(bounds.width * 0.62, 62);
  const upperD = Math.min(bounds.depth * 0.48, 36);

  // Stepped contemporary upper tower wing above podium
  const wing = new THREE.Mesh(new THREE.BoxGeometry(upperW, 18, upperD), [
    hotelMat,
    hotelMat,
    limestoneMat,
    limestoneMat,
    hotelMat,
    hotelMat,
  ]);
  wing.position.set(cx, 16.5 + 9, cz);
  wing.castShadow = true;
  wing.receiveShadow = true;
  group.add(wing);

  // Roof crown limestone fascia
  const crown = new THREE.Mesh(new THREE.BoxGeometry(upperW + 1.8, 1.4, upperD + 1.8), limestoneMat);
  crown.position.set(cx, 35.1, cz);
  crown.castShadow = true;
  group.add(crown);

  // Glowing roofline LED accent strip
  const accentMat = new THREE.MeshStandardMaterial({
    name: 'HotelRoofAccent',
    color: '#FFE5B4',
    emissive: new THREE.Color('#FFD28A'),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  const strip = new THREE.Mesh(new THREE.BoxGeometry(upperW + 2.0, 0.38, upperD + 2.0), accentMat);
  strip.position.set(cx, 34.4, cz);
  group.add(strip);

  // Entrance porte-cochère canopy projecting toward South-East
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(18, 0.65, 9), limestoneMat);
  canopy.position.set(cx, 5.4, bounds.maxZ + 4.2);
  canopy.castShadow = true;
  group.add(canopy);
  const canopyGlow = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.18, 6.8), accentMat);
  canopyGlow.position.set(cx, 5.02, bounds.maxZ + 4.2);
  group.add(canopyGlow);

  for (const sx of [-7.5, 7.5]) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 5.2, 8), limestoneMat);
    pillar.position.set(cx + sx, 2.6, bounds.maxZ + 7.6);
    pillar.castShadow = true;
    group.add(pillar);
  }

  // Illuminated WELCOMHOTEL sign on roof crown
  const signPlane = new THREE.Mesh(new THREE.BoxGeometry(18, 3.2, 0.45), signMat);
  signPlane.position.set(cx, 32.8, cz + upperD / 2 + 0.3);
  group.add(signPlane);

  return { group, accentMat };
}

// ---------------------------------------------------------------------------
// Iconic Sector 10 Dwarka CGHS Society Entry Gates
// ---------------------------------------------------------------------------
const CGHS_SOCIETY_GATES = [
  { name: 'MASS APARTMENTS', sub: 'CGHS · PLOT NO. 24 · SECTOR 10', bg: '#6E2B26', fg: '#FFF6E3', accent: '#E6B86A', matchName: 'mass' },
  { name: 'ROHIT CGHS', sub: 'APARTMENTS · PLOT NO. 30 · SEC 10', bg: '#1D4238', fg: '#FFF8EA', accent: '#DFB96E', matchName: 'rohit' },
  { name: 'GAYATRI CGHS', sub: 'PLOT NO. 2 · SECTOR 10 DWARKA', bg: '#7A3424', fg: '#FFF5E1', accent: '#E8BD70' },
  { name: 'PACIFIC APARTMENTS', sub: 'PLOT NO. 39 · SECTOR 10 DWARKA', bg: '#1E3552', fg: '#FFF9EC', accent: '#D8B165' },
  { name: 'AMBA CGHS', sub: 'PLOT NO. 5 · SECTOR 10 DWARKA', bg: '#5E2732', fg: '#FFF6E6', accent: '#E5B869' },
  { name: 'CHANDANWARI', sub: 'CGHS · PLOT NO. 8 · SECTOR 10', bg: '#2B4635', fg: '#FFF7E8', accent: '#DFBA72' },
  { name: 'PANCHSHEEL', sub: 'APARTMENTS · PLOT NO. 9 · SEC 10', bg: '#6B3A22', fg: '#FFF5E2', accent: '#E5BC74' },
  { name: 'ANTRIKSH SURUCHI', sub: 'CGHS · PLOT NO. 31 · SECTOR 10', bg: '#243447', fg: '#FFF7E6', accent: '#DFB668' },
];

function createSocietyNameplateMaterial(def) {
  const W = 512;
  const H = 112;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // Heritage painted signboard plaque
  ctx.fillStyle = def.bg;
  ctx.fillRect(0, 0, W, H);

  // Double ornate cream/gold frame border
  ctx.strokeStyle = def.accent;
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, W - 10, H - 10);
  ctx.lineWidth = 1.5;
  ctx.strokeRect(13, 13, W - 26, H - 26);

  // Society name
  ctx.fillStyle = def.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px Georgia, "Times New Roman", serif';
  ctx.fillText(def.name, W / 2, H * 0.43);

  // Plot / Sector subtitle
  ctx.fillStyle = def.accent;
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(def.sub, W / 2, H * 0.75);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  return new THREE.MeshStandardMaterial({
    name: `GateSign_${def.name}`,
    map: tex,
    emissive: new THREE.Color('#FFF2D6'),
    emissiveMap: tex,
    emissiveIntensity: 0.35,
    roughness: 0.42,
    metalness: 0.06,
  });
}

function buildSocietyEntryGate(def, x, z, rotY, sharedMats) {
  const gate = new THREE.Group();
  gate.name = `CGHSGate_${def.name.replace(/\s+/g, '_')}`;
  gate.position.set(x, 0, z);
  gate.rotation.y = rotY;

  const halfSpan = 3.55;
  const pillarH = 4.35;

  // Twin cream & terracotta stone gate pillars with dark plinths & warm globe lamps
  for (const side of [-1, 1]) {
    const px = side * halfSpan;

    // Dark granite plinth base
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.72, 1.24), sharedMats.plinthMat);
    base.position.set(px, 0.36, 0);
    base.castShadow = true;
    base.receiveShadow = true;
    gate.add(base);

    // Cream stucco main pillar shaft
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.92, pillarH, 0.92), sharedMats.creamMat);
    shaft.position.set(px, 0.72 + pillarH * 0.5, 0);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    gate.add(shaft);

    // Terracotta mid-pillar decorative collar & capital
    const collar = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.24, 1.04), sharedMats.terracottaMat);
    collar.position.set(px, 2.35, 0);
    gate.add(collar);

    const capital = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.32, 1.16), sharedMats.terracottaMat);
    capital.position.set(px, 0.72 + pillarH + 0.14, 0);
    capital.castShadow = true;
    gate.add(capital);

    // Wrought-iron lamp neck + warm frosted globe lamp atop each pillar
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.13, 0.28, 8), sharedMats.ironMat);
    neck.position.set(px, 0.72 + pillarH + 0.42, 0);
    gate.add(neck);

    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), sharedMats.globeMat);
    globe.position.set(px, 0.72 + pillarH + 0.72, 0);
    gate.add(globe);

    // Subtle open wrought-iron gate leaf flanking the driveway
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.85, 1.65), sharedMats.ironMat);
    leaf.position.set(px - side * 0.56, 1.12, -0.82);
    leaf.rotation.y = side * 0.14;
    leaf.castShadow = true;
    gate.add(leaf);
  }

  // Overhead pillared portal arch beam
  const beamW = halfSpan * 2 + 1.05;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(beamW, 0.98, 0.78), sharedMats.creamMat);
  beam.position.set(0, 4.42, 0);
  beam.castShadow = true;
  beam.receiveShadow = true;
  gate.add(beam);

  // Terracotta frieze & stepped cream cornice crown above the portal
  const frieze = new THREE.Mesh(new THREE.BoxGeometry(beamW + 0.28, 0.22, 0.94), sharedMats.terracottaMat);
  frieze.position.set(0, 4.98, 0);
  frieze.castShadow = true;
  gate.add(frieze);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(beamW + 0.54, 0.2, 1.12), sharedMats.creamMat);
  crown.position.set(0, 5.18, 0);
  crown.castShadow = true;
  gate.add(crown);

  // Decorative curved-feel corner corbels under the arch beam
  for (const side of [-1, 1]) {
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.62), sharedMats.terracottaMat);
    corbel.position.set(side * (halfSpan - 0.72), 3.72, 0);
    gate.add(corbel);
  }

  // Crisp backlit Society Nameplate mounted on front & back of the portal beam
  const signMat = createSocietyNameplateMaterial(def);
  const signGeo = new THREE.PlaneGeometry(5.6, 0.86);
  const frontSign = new THREE.Mesh(signGeo, signMat);
  frontSign.position.set(0, 4.42, 0.41);
  gate.add(frontSign);

  const backSign = new THREE.Mesh(signGeo, signMat);
  backSign.position.set(0, 4.42, -0.41);
  backSign.rotation.y = Math.PI;
  gate.add(backSign);

  // Compact cream & terracotta security guard booth beside the right pillar
  const booth = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.45, 1.65), sharedMats.creamMat);
  booth.position.set(halfSpan + 1.48, 1.225, -0.35);
  booth.castShadow = true;
  booth.receiveShadow = true;
  gate.add(booth);
  const boothRoof = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, 1.95), sharedMats.terracottaMat);
  boothRoof.position.set(halfSpan + 1.48, 2.54, -0.35);
  boothRoof.castShadow = true;
  gate.add(boothRoof);

  return { group: gate, signMat };
}

// ---------------------------------------------------------------------------
// Main Export
// ---------------------------------------------------------------------------
export function buildBuildings(osmData, _ctx) {
  const root = new THREE.Group();
  root.name = 'Sector10Buildings';

  const buildings = Array.isArray(osmData?.buildings) ? osmData.buildings : [];
  const parks = Array.isArray(osmData?.parks) ? osmData.parks : [];

  // Identify marketplace polygons
  const marketPolys = [];
  for (const p of parks) {
    if (p.kind === 'marketplace' || (p.name && p.name.toLowerCase().includes('market'))) {
      const cleaned = cleanPolygon(p.points);
      if (cleaned) marketPolys.push({ pts: cleaned, centroid: p.centroid || computeBounds2D(cleaned) });
    }
  }

  // Locate hero POIs
  const GOLOK_POS = [-60.6, -213.8];
  const ITC_POS = [-176.0, 539.6];
  const METRO10_POS = [-18.9, 362.2];
  const CENTRAL_MARKET_POS = [10.0, -655.0];

  // -------------------------------------------------------------------------
  // Build Shared Procedural PBR Materials
  // -------------------------------------------------------------------------
  const cghsPalettes = [
    { name: 'CreamTerracotta', base: '#E4D7C1', trim: '#B86A4B', reveal: '#C9B99F' },
    { name: 'SandstoneOchre', base: '#D8B884', trim: '#EFE5D3', reveal: '#B99562' },
    { name: 'DustyPeachMocha', base: '#DCAC92', trim: '#7A5648', reveal: '#C69278' },
    { name: 'ButterYellowBrick', base: '#E5D29A', trim: '#9E4B3A', reveal: '#CFC08C' },
    { name: 'SageMintWhite', base: '#C7D1C5', trim: '#EAE6DC', reveal: '#A9B5A7' },
    { name: 'StoneGreyCream', base: '#C6C5C0', trim: '#EFECE4', reveal: '#9F9E99' },
  ];
  const cghsMaterials = cghsPalettes.map((p, i) => createCGHSFacadeMaterial(p, 1001 + i * 137));

  const commercialVariants = [
    { name: 'GraphiteACP', acp: '#606469', pier: '#D8CBB8', accent: '#3F444B' },
    { name: 'NavyACP', acp: '#273A57', pier: '#DCE0E6', accent: '#1B283D' },
    { name: 'MaroonACP', acp: '#6E2C2E', pier: '#D8CBB8', accent: '#4C1E20' },
  ];
  const commercialMaterials = commercialVariants.map((v, i) =>
    createCommercialFacadeMaterial(v, 3001 + i * 211)
  );

  const glassOfficeMat = createCurtainWallMaterial(
    {
      name: 'LowEBlueTeal',
      glassTop: '#4A7B8F',
      glassMid: '#315768',
      glassBot: '#213B49',
      mullion: '#AEB6BE',
      spandrel: '#32383F',
      spandrelRough: '#6e6e6e',
      metalness: 0.75,
      litProb: 0.54,
    },
    5001
  );

  const hospitalMat = createCurtainWallMaterial(
    {
      name: 'HospitalClean',
      glassTop: '#6A8FA1',
      glassMid: '#4C6D7D',
      glassBot: '#39525E',
      mullion: '#E2E5E8',
      spandrel: '#E8E6E1',
      spandrelRough: '#dadada',
      metalness: 0.42,
      litProb: 0.62,
    },
    5501
  );

  const hotelMat = createCurtainWallMaterial(
    {
      name: 'ITCWelcomhotel',
      glassTop: '#3C6275',
      glassMid: '#264454',
      glassBot: '#1B303C',
      mullion: '#D9CEB8',
      spandrel: '#CBBFA6',
      spandrelRough: '#d6d6d6',
      metalness: 0.7,
      litProb: 0.68,
    },
    6001
  );

  const institutionalMat = createInstitutionalFacadeMaterial(7001);
  const roofMat = createRoofConcreteMaterial();
  const parapetMat = new THREE.MeshStandardMaterial({
    name: 'ParapetStucco',
    color: '#D5CBB9',
    roughness: 0.9,
    metalness: 0.0,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    name: 'BuildingPlinthBasalt',
    color: '#484540',
    roughness: 0.88,
    metalness: 0.04,
  });
  const corniceMat = new THREE.MeshStandardMaterial({
    name: 'BuildingCorniceTrim',
    color: '#DFD5C4',
    roughness: 0.84,
    metalness: 0.02,
  });
  const contactAOMat = createContactAOMaterial();
  const limestoneMat = new THREE.MeshStandardMaterial({
    name: 'HotelLimestone',
    color: '#D9CEB8',
    roughness: 0.68,
    metalness: 0.06,
  });
  const signMaterials = SHOP_SIGNS.map((def) => createSignboardMaterial(def));

  // Shared materials for Iconic Sector 10 CGHS Society Entry Gates
  const gateGlobeMat = new THREE.MeshStandardMaterial({
    name: 'SocietyGateGlobeLamp',
    color: '#FFF3DA',
    emissive: new THREE.Color('#FFBE63'),
    emissiveIntensity: 0.45,
    roughness: 0.25,
    metalness: 0.02,
  });
  const gateSharedMats = {
    plinthMat,
    creamMat: new THREE.MeshStandardMaterial({
      name: 'SocietyGateCream',
      color: '#EAE0CD',
      roughness: 0.86,
      metalness: 0.02,
    }),
    terracottaMat: new THREE.MeshStandardMaterial({
      name: 'SocietyGateTerracotta',
      color: '#B56347',
      roughness: 0.82,
      metalness: 0.02,
    }),
    ironMat: new THREE.MeshStandardMaterial({
      name: 'SocietyGateIron',
      color: '#25292E',
      roughness: 0.48,
      metalness: 0.65,
    }),
    globeMat: gateGlobeMat,
  };
  const gateSignMaterials = [];

  // Bucket collectors for merged BufferGeometries (ultra-fast draw calls!)
  const wallBuckets = new Map();
  const getWallBucket = (mat) => {
    if (!wallBuckets.has(mat)) wallBuckets.set(mat, []);
    return wallBuckets.get(mat);
  };
  const roofGeos = [];
  const parapetGeos = [];
  const plinthGeos = [];
  const corniceGeos = [];
  const contactAOGeos = [];

  // Candidates for Sector 10 CGHS Society Entry Gates & collision polygons
  const cghsGateCandidates = [];
  const allBuildingPolys = [];

  // Instanced rooftop detail transforms
  const tankBlueMatrices = [];
  const tankBlackMatrices = [];
  const mumtyMatrices = [];
  const mumtyColors = [];
  const acUnitMatrices = [];
  const solarMatrices = [];

  // Instanced market awnings
  const awningMatrices = [];
  const awningColors = [];

  // Signboards placed near Central Market & Sector 9 Market
  const signGroup = new THREE.Group();
  signGroup.name = 'MarketSignboards';

  const dummy = new THREE.Object3D();
  const awningPalette = ['#C94A22', '#1B6E42', '#7A2530', '#1D4E89', '#B36B1E'];
  const mumtyPalette = ['#E4D7C1', '#B86A4B', '#D8B884', '#C7D1C5', '#D2C8B8', '#9E4B3A'];

  let templeCtrl = null;
  let hotelCtrl = null;
  let builtCount = 0;

  // -------------------------------------------------------------------------
  // Iterate ALL real OSM buildings
  // -------------------------------------------------------------------------
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const pts = cleanPolygon(b.points);
    if (!pts) continue;

    const bounds = computeBounds2D(pts);
    const cx = bounds.cx;
    const cz = bounds.cz;
    const nameL = (b.name || '').toLowerCase();
    const type = b.type || 'yes';

    allBuildingPolys.push({ pts, bounds });

    // Skip duplicating Dwarka Sector 10 train station (metro-builder builds hero station)
    if (
      type === 'train_station' &&
      (nameL.includes('sector 10') || Math.hypot(cx - METRO10_POS[0], cz - METRO10_POS[1]) < 120)
    ) {
      continue;
    }

    const rand = mulberry32(hashId(b.id, i));
    const minDim = Math.min(bounds.width, bounds.depth);

    // Check proximity to landmarks / districts
    const distGolok = Math.hypot(cx - GOLOK_POS[0], cz - GOLOK_POS[1]);
    const isGolokBuilding = distGolok < 22 && (b.id === 351642577 || type === 'yes');

    const distITC = Math.hypot(cx - ITC_POS[0], cz - ITC_POS[1]);
    const isITCBuilding = distITC < 38 && (b.area > 2000 || b.id === 352568290);

    const distCentralMarket = Math.hypot(cx - CENTRAL_MARKET_POS[0], cz - CENTRAL_MARKET_POS[1]);
    let inMarketplace = false;
    for (const mp of marketPolys) {
      if (
        pointInPolygon(cx, cz, mp.pts) ||
        Math.hypot(cx - (mp.centroid[0] ?? mp.centroid.cx), cz - (mp.centroid[1] ?? mp.centroid.cz)) < 115
      ) {
        inMarketplace = true;
        break;
      }
    }

    const isSchoolOrSports =
      type === 'sports_hall' ||
      nameL.includes('school') ||
      nameL.includes('institute') ||
      nameL.includes('academy') ||
      nameL.includes('college') ||
      nameL.includes('board of examinations');

    const isHospital = type === 'hospital' || nameL.includes('hospital');
    const isOffice = type === 'office' || nameL.includes('chhabra') || nameL.includes('visitor');
    const isApartment =
      type === 'apartments' ||
      nameL.includes('apartment') ||
      nameL.includes('flat') ||
      nameL.includes('sfs');

    const isCommercialMarket =
      !isApartment &&
      !isSchoolOrSports &&
      !isHospital &&
      !isGolokBuilding &&
      !isITCBuilding &&
      (inMarketplace ||
        (distCentralMarket < 210 && b.height <= 14.5 && b.area < 2600) ||
        type === '3-4_floors' ||
        nameL.includes('restaurant') ||
        nameL.includes('bar') ||
        nameL.includes('plaza') ||
        nameL.includes('complex'));

    // Determine authentic height (guarding tiny polygon artifacts like 6m² hospital sheds!)
    let height = Math.max(4.2, Number(b.height) || (b.levels ? b.levels * 3.2 : 10.4));
    if (b.area < 60 || minDim < 4.0) {
      height = Math.min(height, 6.5);
    }
    if (isITCBuilding) {
      height = Math.max(height, 16.5);
    }
    if (isGolokBuilding) {
      // Build dedicated Golok Dham hero temple on this exact footprint
      templeCtrl = buildGolokDhamTemple(cx, cz, height);
      root.add(templeCtrl.group);
      builtCount++;
      continue;
    }

    // Select facade material + meter tile size
    let wallMat;
    let tileW = 16.0;
    let tileH = 12.8; // 4 floors × 3.2m
    let category = 'cghs';

    if (isITCBuilding) {
      wallMat = hotelMat;
      tileW = 24.0;
      tileH = 16.0;
      category = 'hotel';
    } else if (isHospital) {
      wallMat = hospitalMat;
      tileW = 22.0;
      tileH = 15.6;
      category = 'hospital';
    } else if (isOffice) {
      wallMat = glassOfficeMat;
      tileW = 20.0;
      tileH = 15.6;
      category = 'office';
    } else if (isSchoolOrSports) {
      wallMat = institutionalMat;
      tileW = 16.0;
      tileH = 11.4;
      category = 'institutional';
    } else if (isCommercialMarket) {
      wallMat = commercialMaterials[Math.floor(rand() * commercialMaterials.length)];
      tileW = 16.0;
      tileH = 13.6;
      category = 'market';
    } else {
      // Default Sector 10 fabric: authentic CGHS society residential stucco palettes
      wallMat = cghsMaterials[Math.floor(rand() * cghsMaterials.length)];
      tileW = 16.0;
      tileH = 12.8;
      category = 'cghs';
    }

    const { wallGeo, capGeo } = buildExtrudedParts(pts, height, tileW, tileH, 14.0, 0);
    getWallBucket(wallMat).push(wallGeo);
    roofGeos.push(capGeo);

    // -----------------------------------------------------------------------
    // 3D Architectural Depth: Ground Plinths, Contact AO Skirts & Cornice Bands
    // -----------------------------------------------------------------------
    if (b.area > 55 && minDim > 4.2) {
      // Dark ground-level architectural plinth base (y = 0 to 0.9m)
      const plinthGeo = buildPerimeterBandGeometry(pts, 0, 0.9, 0.16, false);
      if (plinthGeo) plinthGeos.push(plinthGeo);

      // Soft Contact AO ground shadow skirt (y = 0.018)
      const aoSkirt = buildContactAOSkirtGeometry(pts, height >= 20 ? 2.15 : 1.55, 0.018);
      if (aoSkirt) contactAOGeos.push(aoSkirt);
    }

    // Projecting 3D horizontal cornice / floor-slab bands (catch raking Golden Hour sun!)
    if (b.area > 95 && minDim > 5.5) {
      if (category === 'cghs' && height >= 11.5) {
        // First-floor podium belt course
        const belt1 = buildPerimeterBandGeometry(pts, 3.15, 3.43, 0.24, true);
        if (belt1) corniceGeos.push(belt1);
        // Mid-tower slab band on taller CGHS blocks
        if (height >= 19.5) {
          const midY = Math.round((height * 0.5) / 3.2) * 3.2;
          const beltMid = buildPerimeterBandGeometry(pts, midY - 0.14, midY + 0.14, 0.22, true);
          if (beltMid) corniceGeos.push(beltMid);
        }
        // Roofline crown cornice
        const crown = buildPerimeterBandGeometry(pts, height - 0.32, height - 0.02, 0.3, true);
        if (crown) corniceGeos.push(crown);
      } else if (category === 'market' && height >= 7.0) {
        // Bold commercial mezzanine/fascia cornice
        const belt1 = buildPerimeterBandGeometry(pts, 3.68, 3.98, 0.34, true);
        if (belt1) corniceGeos.push(belt1);
        const crown = buildPerimeterBandGeometry(pts, height - 0.32, height - 0.02, 0.36, true);
        if (crown) corniceGeos.push(crown);
      } else if (
        (category === 'office' || category === 'hospital' || category === 'institutional') &&
        height >= 9.0
      ) {
        const belt1 = buildPerimeterBandGeometry(pts, 3.48, 3.76, 0.26, true);
        if (belt1) corniceGeos.push(belt1);
        const crown = buildPerimeterBandGeometry(pts, height - 0.32, height - 0.02, 0.3, true);
        if (crown) corniceGeos.push(crown);
      }
    }

    // Track major CGHS residential clusters for iconic Society Entry Gate placement
    if (category === 'cghs' && b.area > 550 && height >= 12.0 && minDim > 10.0) {
      cghsGateCandidates.push({ pts, bounds, cx, cz, area: b.area, height, nameL });
    }

    // Parapet wall on roofs (skip ultra-tiny sheds)
    if (b.area > 75 && minDim > 5.0) {
      const parapet = buildParapetGeometry(pts, height, category === 'market' ? 1.05 : 0.9, 0.28);
      if (parapet) parapetGeos.push(parapet);
    }

    // ITC Welcomhotel hero accents (upper wing, porte-cochère, glowing roof strip & sign)
    if (isITCBuilding && !hotelCtrl) {
      hotelCtrl = buildITCHotelAccents(bounds, hotelMat, limestoneMat, signMaterials[signMaterials.length - 1]);
      root.add(hotelCtrl.group);
    }

    // -----------------------------------------------------------------------
    // Rooftop Authenticity: Mumties, Sintex Water Tanks, AC Chillers, Solar
    // -----------------------------------------------------------------------
    if (b.area > 120 && minDim > 7.5 && category !== 'hotel') {
      const roofY = height;

      // Stairhead / Lift Mumty box
      if (category === 'cghs' || category === 'market' || category === 'institutional') {
        const mw = Math.min(bounds.width * 0.28, 5.2);
        const md = Math.min(bounds.depth * 0.28, 4.4);
        const mh = category === 'cghs' ? 2.8 + rand() * 0.8 : 2.2 + rand() * 0.6;
        const mx = cx + (rand() - 0.5) * bounds.width * 0.22;
        const mz = cz + (rand() - 0.5) * bounds.depth * 0.22;
        if (pointInPolygon(mx, mz, pts)) {
          dummy.position.set(mx, roofY + mh / 2, mz);
          dummy.rotation.set(0, (rand() - 0.5) * 0.3, 0);
          dummy.scale.set(mw, mh, md);
          dummy.updateMatrix();
          mumtyMatrices.push(dummy.matrix.clone());
          mumtyColors.push(new THREE.Color(mumtyPalette[Math.floor(rand() * mumtyPalette.length)]));
        }
      }

      // Sintex rooftop water tank clusters (iconic blue & black cylinders!)
      if (category === 'cghs' || (category === 'market' && rand() < 0.6)) {
        const tankCount = category === 'cghs' ? Math.min(8, Math.max(2, Math.floor(b.area / 180))) : 2;
        const baseX = cx + (rand() - 0.5) * bounds.width * 0.3;
        const baseZ = cz + (rand() - 0.5) * bounds.depth * 0.3;
        for (let t = 0; t < tankCount; t++) {
          const ox = baseX + (t % 3) * 1.55 - 1.5;
          const oz = baseZ + Math.floor(t / 3) * 1.55 - 0.8;
          if (!pointInPolygon(ox, oz, pts)) continue;
          const tr = 0.55 + rand() * 0.18;
          const th = 1.25 + rand() * 0.32;
          dummy.position.set(ox, roofY + th / 2, oz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(tr, th, tr);
          dummy.updateMatrix();
          if (rand() < 0.66) {
            tankBlueMatrices.push(dummy.matrix.clone());
          } else {
            tankBlackMatrices.push(dummy.matrix.clone());
          }
        }
      }

      // Rooftop AC Chiller / Condenser boxes
      const acCount = category === 'market' || category === 'hospital' || category === 'office' ? 3 : 1;
      for (let a = 0; a < acCount; a++) {
        const ax = cx + (rand() - 0.5) * bounds.width * 0.42;
        const az = cz + (rand() - 0.5) * bounds.depth * 0.42;
        if (!pointInPolygon(ax, az, pts)) continue;
        dummy.position.set(ax, roofY + 0.55, az);
        dummy.rotation.set(0, rand() * Math.PI, 0);
        dummy.scale.set(1.2 + rand() * 0.9, 0.9 + rand() * 0.4, 0.8 + rand() * 0.4);
        dummy.updateMatrix();
        acUnitMatrices.push(dummy.matrix.clone());
      }

      // Occasional angled south-facing solar water heater panels on CGHS roofs
      if (category === 'cghs' && rand() < 0.45 && b.area > 220) {
        const sx = cx + (rand() - 0.5) * bounds.width * 0.3;
        const sz = cz + (rand() - 0.5) * bounds.depth * 0.3;
        if (pointInPolygon(sx, sz, pts)) {
          dummy.position.set(sx, roofY + 0.85, sz);
          dummy.rotation.set(0.38, 0, 0);
          dummy.scale.set(3.2, 0.12, 2.0);
          dummy.updateMatrix();
          solarMatrices.push(dummy.matrix.clone());
        }
      }
    }

    // -----------------------------------------------------------------------
    // Central Market Vibrant Shopfront Awnings & Backlit LED Signboards
    // -----------------------------------------------------------------------
    if (category === 'market') {
      let signsPlaced = 0;
      for (let e = 0; e < pts.length; e++) {
        const p0 = pts[e];
        const p1 = pts[(e + 1) % pts.length];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const len = Math.hypot(dx, dz);
        if (len < 7.0) continue;

        const mx = (p0[0] + p1[0]) * 0.5;
        const mz = (p0[1] + p1[1]) * 0.5;
        // Outward normal for CCW polygon in (x, -z)
        const ox = -dz / len;
        const oz = dx / len;
        const angleY = Math.atan2(ox, oz);

        // Colorful projecting awning at 3.2m height
        const awW = Math.min(len * 0.82, 11.0);
        dummy.position.set(mx + ox * 0.72, 3.25, mz + oz * 0.72);
        dummy.rotation.set(0.28, angleY, 0);
        dummy.scale.set(awW, 0.12, 1.45);
        dummy.updateMatrix();
        awningMatrices.push(dummy.matrix.clone());
        awningColors.push(new THREE.Color(awningPalette[Math.floor(rand() * awningPalette.length)]));

        // Real Sector 10 backlit shopfront signboard at 4.05m height
        if (signsPlaced < 2 && len >= 9.0) {
          const sMat = signMaterials[(i + e) % (signMaterials.length - 1)];
          const sW = Math.min(len * 0.56, 6.2);
          const signMesh = new THREE.Mesh(new THREE.BoxGeometry(sW, 1.25, 0.22), sMat);
          signMesh.position.set(mx + ox * 0.22, 4.15, mz + oz * 0.22);
          signMesh.rotation.y = angleY;
          signGroup.add(signMesh);
          signsPlaced++;
        }
      }
    }

    builtCount++;
  }

  // -------------------------------------------------------------------------
  // Place Iconic Sector 10 Dwarka CGHS Society Entry Gates
  // -------------------------------------------------------------------------
  const societyGatesGroup = new THREE.Group();
  societyGatesGroup.name = 'CGHSSocietyEntryGates';
  const placedGatePositions = [];

  const isPointClearOfBuildings = (gx, gz) => {
    for (let k = 0; k < allBuildingPolys.length; k++) {
      const bp = allBuildingPolys[k];
      if (
        gx >= bp.bounds.minX - 1.5 &&
        gx <= bp.bounds.maxX + 1.5 &&
        gz >= bp.bounds.minZ - 1.5 &&
        gz <= bp.bounds.maxZ + 1.5 &&
        pointInPolygon(gx, gz, bp.pts)
      ) {
        return false;
      }
    }
    return true;
  };

  const findGatePlacementForBuilding = (cand) => {
    let best = null;
    const pts = cand.pts;
    for (let e = 0; e < pts.length; e++) {
      const p0 = pts[e];
      const p1 = pts[(e + 1) % pts.length];
      const dx = p1[0] - p0[0];
      const dz = p1[1] - p0[1];
      const len = Math.hypot(dx, dz);
      if (len < 10.0) continue;

      const ox = -dz / len;
      const oz = dx / len;
      const gx = (p0[0] + p1[0]) * 0.5 + ox * 5.2;
      const gz = (p0[1] + p1[1]) * 0.5 + oz * 5.2;
      if (!isPointClearOfBuildings(gx, gz)) continue;

      // Prefer long frontage edges facing slightly South/East toward camera views
      const score = len + (oz * 4 + ox * 2);
      if (!best || score > best.score) {
        best = { x: gx, z: gz, rotY: Math.atan2(ox, oz), score };
      }
    }
    return best;
  };

  // Sort candidates by area descending so major societies get gates first
  cghsGateCandidates.sort((a, b) => b.area - a.area);
  const usedCandidates = new Set();

  for (const def of CGHS_SOCIETY_GATES) {
    let chosen = null;
    if (def.matchName) {
      chosen = cghsGateCandidates.find(
        (c) => !usedCandidates.has(c) && c.nameL.includes(def.matchName)
      );
    }
    if (!chosen) {
      chosen = cghsGateCandidates.find((c) => {
        if (usedCandidates.has(c)) return false;
        for (const p of placedGatePositions) {
          if (Math.hypot(c.cx - p[0], c.cz - p[1]) < 105) return false;
        }
        return true;
      });
    }
    if (!chosen) continue;

    const spot = findGatePlacementForBuilding(chosen);
    if (!spot) continue;

    usedCandidates.add(chosen);
    placedGatePositions.push([spot.x, spot.z]);
    const builtGate = buildSocietyEntryGate(def, spot.x, spot.z, spot.rotY, gateSharedMats);
    societyGatesGroup.add(builtGate.group);
    gateSignMaterials.push(builtGate.signMat);
  }
  root.add(societyGatesGroup);

  // -------------------------------------------------------------------------
  // Merge Geometries & Add to Scene
  // -------------------------------------------------------------------------
  for (const [mat, geos] of wallBuckets.entries()) {
    if (geos.length === 0) continue;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = `BuildingsWall_${mat.name}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  if (roofGeos.length > 0) {
    const mergedRoofs = mergeGeometries(roofGeos, false);
    for (const g of roofGeos) g.dispose();
    if (mergedRoofs) {
      const roofMesh = new THREE.Mesh(mergedRoofs, roofMat);
      roofMesh.name = 'BuildingsRoofs';
      roofMesh.receiveShadow = true;
      roofMesh.castShadow = true;
      root.add(roofMesh);
    }
  }

  if (parapetGeos.length > 0) {
    const mergedParapets = mergeGeometries(parapetGeos, false);
    for (const g of parapetGeos) g.dispose();
    if (mergedParapets) {
      const parapetMesh = new THREE.Mesh(mergedParapets, parapetMat);
      parapetMesh.name = 'BuildingsParapets';
      parapetMesh.castShadow = true;
      parapetMesh.receiveShadow = true;
      root.add(parapetMesh);
    }
  }

  if (plinthGeos.length > 0) {
    const mergedPlinths = mergeGeometries(plinthGeos, false);
    for (const g of plinthGeos) g.dispose();
    if (mergedPlinths) {
      const plinthMesh = new THREE.Mesh(mergedPlinths, plinthMat);
      plinthMesh.name = 'BuildingsPlinths';
      plinthMesh.castShadow = true;
      plinthMesh.receiveShadow = true;
      root.add(plinthMesh);
    }
  }

  if (corniceGeos.length > 0) {
    const mergedCornices = mergeGeometries(corniceGeos, false);
    for (const g of corniceGeos) g.dispose();
    if (mergedCornices) {
      const corniceMesh = new THREE.Mesh(mergedCornices, corniceMat);
      corniceMesh.name = 'BuildingsCornices';
      corniceMesh.castShadow = true;
      corniceMesh.receiveShadow = true;
      root.add(corniceMesh);
    }
  }

  if (contactAOGeos.length > 0) {
    const mergedAO = mergeGeometries(contactAOGeos, false);
    for (const g of contactAOGeos) g.dispose();
    if (mergedAO) {
      const aoMesh = new THREE.Mesh(mergedAO, contactAOMat);
      aoMesh.name = 'BuildingsContactAO';
      aoMesh.renderOrder = 1;
      root.add(aoMesh);
    }
  }

  root.add(signGroup);

  // -------------------------------------------------------------------------
  // Build InstancedMesh Rooftop & Market Details
  // -------------------------------------------------------------------------
  const addInstanced = (name, geo, mat, matrices, colors = null, castShadow = true) => {
    if (matrices.length === 0) return null;
    const inst = new THREE.InstancedMesh(geo, mat, matrices.length);
    inst.name = name;
    inst.castShadow = castShadow;
    inst.receiveShadow = true;
    for (let i = 0; i < matrices.length; i++) {
      inst.setMatrixAt(i, matrices[i]);
      if (colors && colors[i]) inst.setColorAt(i, colors[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    root.add(inst);
    return inst;
  };

  const tankGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 10);
  addInstanced(
    'RooftopSintexTanksBlue',
    tankGeo,
    new THREE.MeshStandardMaterial({ color: '#1B5DA8', roughness: 0.44, metalness: 0.05 }),
    tankBlueMatrices
  );
  addInstanced(
    'RooftopSintexTanksBlack',
    tankGeo,
    new THREE.MeshStandardMaterial({ color: '#24272B', roughness: 0.48, metalness: 0.05 }),
    tankBlackMatrices
  );

  addInstanced(
    'RooftopMumties',
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.9, metalness: 0.0 }),
    mumtyMatrices,
    mumtyColors
  );

  addInstanced(
    'RooftopACUnits',
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#D8D6CF', roughness: 0.55, metalness: 0.25 }),
    acUnitMatrices
  );

  addInstanced(
    'RooftopSolarPanels',
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#1D2E48', roughness: 0.22, metalness: 0.72, envMapIntensity: 1.6 }),
    solarMatrices,
    null,
    false
  );

  addInstanced(
    'MarketAwnings',
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.78, metalness: 0.02 }),
    awningMatrices,
    awningColors
  );

  root.userData.builtCount = builtCount;
  root.userData.societyGatesCount = placedGatePositions.length;

  // -------------------------------------------------------------------------
  // Dynamic Lighting & Animation Update
  // -------------------------------------------------------------------------
  function update(_dt, elapsed, lightingState) {
    const night = lightingState?.nightAmount ?? 0.35;

    // CGHS society warm lit apartment windows (tungsten / soft cream / occasional cool TV)
    for (let i = 0; i < cghsMaterials.length; i++) {
      const twinkle = 0.96 + 0.04 * Math.sin(elapsed * 0.4 + i * 1.7);
      cghsMaterials[i].emissiveIntensity = night * 1.62 * twinkle;
    }

    // Commercial plazas & inviting warm Central Market ground-floor shopfronts
    for (let i = 0; i < commercialMaterials.length; i++) {
      commercialMaterials[i].emissiveIntensity = 0.1 + night * 2.05;
    }

    // Central Market backlit LED signboards
    for (let i = 0; i < signMaterials.length; i++) {
      signMaterials[i].emissiveIntensity = 0.16 + night * 2.15;
    }

    // CGHS Society Entry Gate warm globe lamps & backlit society nameplates
    gateGlobeMat.emissiveIntensity = 0.18 + night * 2.35;
    for (let i = 0; i < gateSignMaterials.length; i++) {
      gateSignMaterials[i].emissiveIntensity = 0.12 + night * 1.35;
    }

    // Modern reflective glass curtain walls
    glassOfficeMat.emissiveIntensity = night * 1.28;
    hospitalMat.emissiveIntensity = night * 1.38;
    hotelMat.emissiveIntensity = night * 1.55;
    institutionalMat.emissiveIntensity = night * 1.02;

    // Hero ITC Welcomhotel roofline & canopy glow
    if (hotelCtrl) {
      hotelCtrl.accentMat.emissiveIntensity = 0.14 + night * 2.2;
    }

    // Hero Golok Dham Temple warm sandstone/marble uplighting + saffron dhwaja breeze
    if (templeCtrl) {
      templeCtrl.sandstoneMat.emissiveIntensity = night * 0.24;
      templeCtrl.sandstoneTrimMat.emissiveIntensity = night * 0.22;
      templeCtrl.marbleMat.emissiveIntensity = 0.05 + night * 0.36;
      templeCtrl.uplightMat.emissiveIntensity = 0.2 + night * 2.45;
      templeCtrl.goldMat.emissiveIntensity = 0.1 + night * 0.52;
      templeCtrl.templeLight.intensity = night * 58;
      templeCtrl.spireLight.intensity = night * 42;
      templeCtrl.flag.rotation.y = Math.sin(elapsed * 2.6) * 0.22 + 0.35;
      templeCtrl.flag.rotation.z = Math.sin(elapsed * 3.8) * 0.04;
    }
  }

  return { group: root, update };
}
