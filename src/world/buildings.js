import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Deterministic PRNG & Geometry Utilities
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

function makeCanvas(w, h) {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

function configureTexture(canvas, isColor = true, repeat = true) {
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Cleans and simplifies OSM building footprints: removes degenerate micro-edges
 * and nearly-collinear vertices while keeping architectural corners sharp.
 * Ensures CCW winding in THREE.Shape space (x, -z) so outward normals are exact.
 */
function cleanPolygon(rawPoints, minEdge = 1.45, colinearCos = 0.985) {
  if (!Array.isArray(rawPoints) || rawPoints.length < 3) return null;
  const pts = [];
  for (let i = 0; i < rawPoints.length; i++) {
    const p = rawPoints[i];
    if (!p || p.length < 2) continue;
    const x = Number(p[0]);
    const z = Number(p[1]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev[0], z - prev[1]) > minEdge) {
      pts.push([x, z]);
    }
  }
  if (pts.length > 1) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < minEdge) {
      pts.pop();
    }
  }
  if (pts.length < 3) return null;

  // Remove nearly-collinear vertices along straight facade runs
  const simplified = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n];
    const b = pts[i];
    const c = pts[(i + 1) % n];
    const dx1 = b[0] - a[0];
    const dz1 = b[1] - a[1];
    const dx2 = c[0] - b[0];
    const dz2 = c[1] - b[1];
    const l1 = Math.hypot(dx1, dz1);
    const l2 = Math.hypot(dx2, dz2);
    if (l1 < 1e-4 || l2 < 1e-4) continue;
    const dot = (dx1 * dx2 + dz1 * dz2) / (l1 * l2);
    if (dot < colinearCos) simplified.push(b);
  }
  const out = simplified.length >= 3 ? simplified : pts;

  // Signed area in THREE.Shape space (x, -z)
  let area2 = 0;
  for (let i = 0; i < out.length; i++) {
    const a = out[i];
    const b = out[(i + 1) % out.length];
    area2 += a[0] * -b[1] - b[0] * -a[1];
  }
  if (Math.abs(area2) < 1.5) return null;
  if (area2 < 0) out.reverse();
  return out;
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
  return { minX, maxX, minZ, maxZ, width: maxX - minX, depth: maxZ - minZ, cx, cz };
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
 * Converts a local (lx, lz) point in a compound rotated by `rotation.y = -angle`
 * around `(cx, cz)` into world `[wx, wz]`.
 */
function localToWorldXZ(cx, cz, angle, lx, lz) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Matches THREE.Object3D rotation.y = -angle:
  // x' = x*cos(-a) + z*sin(-a) = x*cos(a) - z*sin(a)
  // z' = -x*sin(-a) + z*cos(-a) = x*sin(a) + z*cos(a)
  return [cx + lx * cos - lz * sin, cz + lx * sin + lz * cos];
}

/**
 * Inverse transform: world `[wx, wz]` -> local `[lx, lz]` for `rotation.y = -angle`.
 */
function worldToLocalXZ(cx, cz, angle, wx, wz) {
  const dx = wx - cx;
  const dz = wz - cz;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return [dx * cos + dz * sin, -dx * sin + dz * cos];
}

/**
 * Returns CCW world polygon points for a rotated rectangle centered at (cx, cz).
 */
function makeRotatedRectPolygon(cx, cz, angle, localCx, localCz, w, d) {
  const hw = w * 0.5;
  const hd = d * 0.5;
  // CCW in (x, -z) means clockwise in (x, z): (-hw,+hd) -> (+hw,+hd) -> (+hw,-hd) -> (-hw,-hd)
  const corners = [
    [localCx - hw, localCz + hd],
    [localCx + hw, localCz + hd],
    [localCx + hw, localCz - hd],
    [localCx - hw, localCz - hd],
  ];
  const pts = corners.map(([lx, lz]) => localToWorldXZ(cx, cz, angle, lx, lz));
  return cleanPolygon(pts, 0.1);
}

/**
 * Helper to create a non-indexed transformed BoxGeometry for clean static merging.
 */
function createBoxPart(w, h, d, x, y, z, rotY = 0, rotX = 0, rotZ = 0) {
  const raw = new THREE.BoxGeometry(w, h, d);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (geo !== raw) raw.dispose();
  if (rotX) geo.rotateX(rotX);
  if (rotZ) geo.rotateZ(rotZ);
  if (rotY) geo.rotateY(rotY);
  if (x || y || z) geo.translate(x, y, z);
  return geo;
}

/**
 * Helper to create a non-indexed transformed CylinderGeometry for static merging.
 */
function createCylinderPart(rt, rb, h, segs, x, y, z, openEnded = false) {
  const raw = new THREE.CylinderGeometry(rt, rb, h, segs, 1, openEnded);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  if (geo !== raw) raw.dispose();
  if (x || y || z) geo.translate(x, y, z);
  return geo;
}

/**
 * Extracts non-indexed wall & roof geometries for an extruded footprint polygon
 * with exact meter-aligned UVs.
 */
function buildExtrudedParts(pts, height, tileW, tileH, roofTile = 14, bottomY = 0) {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }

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

function computeMiteredOffsetPolygon(pts, outset) {
  const n = pts.length;
  const edgeNormals = new Array(n);
  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const len = Math.hypot(dx, dz);
    edgeNormals[i] = len < 1e-5 ? [0, 1] : [-dz / len, dx / len];
  }

  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const nPrev = edgeNormals[(i - 1 + n) % n];
    const nNext = edgeNormals[i];
    const bx = nPrev[0] + nNext[0];
    const bz = nPrev[1] + nNext[1];
    const bLen = Math.hypot(bx, bz);
    const ux = bLen < 1e-4 ? nNext[0] : bx / bLen;
    const uz = bLen < 1e-4 ? nNext[1] : bz / bLen;
    const cosHalf = ux * nNext[0] + uz * nNext[1];
    const scale = outset / Math.max(0.55, cosHalf);
    out[i] = [pts[i][0] + ux * scale, pts[i][1] + uz * scale];
  }
  return out;
}

function createFlatAcc() {
  return { pos: [], norm: [], uv: [] };
}

function finalizeFlatAcc(acc) {
  if (!acc || acc.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(acc.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(acc.norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uv, 2));
  return g;
}

function pushQuadToAcc(acc, a, b, c, d, nx, ny, nz, uLen, vLen) {
  acc.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  acc.pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  for (let k = 0; k < 6; k++) acc.norm.push(nx, ny, nz);
  acc.uv.push(0, 0, uLen, 0, uLen, vLen, 0, 0, uLen, vLen, 0, vLen);
}

/**
 * Appends crisp rooftop parapet walls (outer + top coping, rendered DoubleSide for full inner+outer coverage at 4 tris/edge).
 */
function appendParapet(acc, pts, roofY, parapetH = 0.92, thickness = 0.28, minEdge = 1.75) {
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const len = Math.hypot(dx, dz);
    if (len < minEdge) continue;

    const ox = -dz / len;
    const oz = dx / len;
    const ix0 = p0[0] - ox * thickness;
    const iz0 = p0[1] - oz * thickness;
    const ix1 = p1[0] - ox * thickness;
    const iz1 = p1[1] - oz * thickness;
    const y0 = roofY;
    const y1 = roofY + parapetH;

    pushQuadToAcc(acc, [p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p1[0], y1, p1[1]], [p0[0], y1, p0[1]], ox, 0, oz, len / 8, 0.25);
    pushQuadToAcc(acc, [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [ix1, y1, iz1], [ix0, y1, iz0], 0, 1, 0, len / 8, 0.15);
  }
}

/**
 * Appends a 3D projecting horizontal perimeter architectural band (plinth or cornice/floor-ledge) directly to a flat accumulator.
 */
function appendPerimeterBand(acc, pts, yBottom, yTop, outset = 0.28, minEdge = 1.75, includeTop = true) {
  if (!pts || pts.length < 3 || yTop <= yBottom) return;
  const outPts = computeMiteredOffsetPolygon(pts, outset);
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
    if (len < minEdge) continue;

    const ox = -dz / len;
    const oz = dx / len;

    pushQuadToAcc(acc, [o0[0], yBottom, o0[1]], [o1[0], yBottom, o1[1]], [o1[0], yTop, o1[1]], [o0[0], yTop, o0[1]], ox, 0, oz, len / 6, 0.25);
    if (includeTop) {
      pushQuadToAcc(acc, [o0[0], yTop, o0[1]], [o1[0], yTop, o1[1]], [p1[0], yTop, p1[1]], [p0[0], yTop, p0[1]], 0, 1, 0, len / 6, outset);
    }
  }
}

/**
 * Appends a ground-level soft Contact AO shadow skirt directly to a flat accumulator (y = 0.018).
 */
function appendContactAOSkirt(acc, pts, skirtWidth = 1.65, y = 0.018, minEdge = 1.85) {
  if (!pts || pts.length < 3) return;
  const outPts = computeMiteredOffsetPolygon(pts, skirtWidth);
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const iNext = (i + 1) % n;
    const p0 = pts[i];
    const p1 = pts[iNext];
    if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < minEdge) continue;
    const o0 = outPts[i];
    const o1 = outPts[iNext];

    acc.pos.push(
      p0[0], y, p0[1],
      o0[0], y, o0[1],
      o1[0], y, o1[1],
      p0[0], y, p0[1],
      o1[0], y, o1[1],
      p1[0], y, p1[1]
    );
    for (let k = 0; k < 6; k++) acc.norm.push(0, 1, 0);
    acc.uv.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
  }
}

/**
 * Crisp 6-sided Sintex rooftop water tank (open bottom + closed top lid = 18 tris per tank).
 */
function createSintexTankGeometry() {
  const sideRaw = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 6, 1, true);
  const side = sideRaw.toNonIndexed();
  sideRaw.dispose();

  const topRaw = new THREE.CircleGeometry(1.0, 6);
  topRaw.rotateX(-Math.PI / 2);
  topRaw.translate(0, 0.5, 0);
  const top = topRaw.toNonIndexed();
  topRaw.dispose();

  const merged = mergeGeometries([side, top], false);
  side.dispose();
  top.dispose();
  return merged;
}

// ---------------------------------------------------------------------------
// Stylized Low-Poly Architectural PBR Material Kit (Clean, Crisp, Zero Noise!)
// ---------------------------------------------------------------------------
function createContactAOMaterial() {
  const c = makeCanvas(4, 64);
  if (c) {
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 64, 0, 0);
    grad.addColorStop(0.0, 'rgba(18, 16, 13, 0.46)');
    grad.addColorStop(0.32, 'rgba(20, 18, 14, 0.24)');
    grad.addColorStop(0.68, 'rgba(20, 18, 14, 0.08)');
    grad.addColorStop(1.0, 'rgba(20, 18, 14, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 4, 64);
  }
  const tex = configureTexture(c, true, false);
  if (tex) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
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

function createRoofConcreteMaterial() {
  const c = makeCanvas(256, 256);
  if (c) {
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#CFC7B9';
    ctx.fillRect(0, 0, 256, 256);
    // Clean stylized terrace tile joints
    ctx.strokeStyle = 'rgba(110, 100, 88, 0.22)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 256; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'StylizedTerraceRoof',
    map: configureTexture(c, true, true),
    roughness: 0.9,
    metalness: 0.0,
  });
}

/**
 * Clean, art-directed stylized low-poly CGHS architectural facade material.
 * Crisp cream/sandstone/terracotta plaster, sharp vertical piers, clean recessed
 * balcony & window bays, glossy glass roughnessMap, warm tungsten/cream/cool night emissiveMap.
 * Tile = 16m wide × 12.8m tall (4 bays × 4 floors of 3.2m).
 */
function createStylizedCGHSMaterial(palette, seed) {
  const W = 512;
  const H = 512;
  const cols = 4;
  const rows = 4;
  const cellW = W / cols;
  const cellH = H / rows;
  const rand = mulberry32(seed);

  const cMap = makeCanvas(W, H);
  const cRough = makeCanvas(W, H);
  const cEm = makeCanvas(W, H);

  if (cMap && cRough && cEm) {
    const ctx = cMap.getContext('2d');
    const rctx = cRough.getContext('2d');
    const em = cEm.getContext('2d');

    // Matte architectural plaster base (~0.88 roughness)
    ctx.fillStyle = palette.base;
    ctx.fillRect(0, 0, W, H);
    rctx.fillStyle = '#e0e0e0';
    rctx.fillRect(0, 0, W, H);
    em.fillStyle = '#000000';
    em.fillRect(0, 0, W, H);

    // Subtle warm vertical architectural band variation (clean diorama tone, zero grime)
    for (let c = 0; c < cols; c++) {
      const x0 = c * cellW;
      // Accent pier column strip between bays
      ctx.fillStyle = c % 2 === 0 ? palette.accent : palette.reveal;
      ctx.fillRect(x0, 0, 12, H);
      ctx.fillStyle = 'rgba(255, 250, 240, 0.25)';
      ctx.fillRect(x0 + 12, 0, 2, H);
    }

    const pickNightGlow = () => {
      const r = rand();
      if (r < 0.56) return { top: '#ffbe6b', bot: '#cf7d32' }; // warm tungsten
      if (r < 0.86) return { top: '#ffe4b3', bot: '#d4a664' }; // soft warm cream
      return { top: '#a2cfff', bot: '#6393c7' }; // occasional cool TV/study
    };

    for (let r = 0; r < rows; r++) {
      const y0 = r * cellH;

      // Crisp horizontal floor slab band + clean drop shadow
      ctx.fillStyle = palette.trim;
      ctx.fillRect(0, y0, W, 12);
      ctx.fillStyle = 'rgba(255, 252, 245, 0.35)';
      ctx.fillRect(0, y0, W, 2);
      ctx.fillStyle = 'rgba(32, 26, 22, 0.20)';
      ctx.fillRect(0, y0 + 12, W, 5);

      for (let c = 0; c < cols; c++) {
        const x0 = c * cellW;
        const isBalcony = c % 2 === 0;

        if (isBalcony) {
          // Clean recessed balcony shadow bay
          const bx = x0 + 16;
          const by = y0 + 18;
          const bw = cellW - 22;
          const bh = cellH - 22;

          // Deep clean architectural recess gradient
          const recGrad = ctx.createLinearGradient(0, by, 0, by + bh);
          recGrad.addColorStop(0.0, '#383430');
          recGrad.addColorStop(0.24, palette.shadow);
          recGrad.addColorStop(1.0, palette.reveal);
          ctx.fillStyle = recGrad;
          ctx.fillRect(bx, by, bw, bh);

          // Recessed balcony sliding glass door
          const dx = bx + 10;
          const dy = by + 9;
          const dw = bw - 20;
          const dh = bh - 38;
          ctx.fillStyle = '#20272E';
          ctx.fillRect(dx, dy, dw, dh);
          rctx.fillStyle = '#525252';
          rctx.fillRect(dx, dy, dw, dh);

          // Glossy low-E architectural glass pane (roughness ~0.12)
          const gGrad = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh);
          gGrad.addColorStop(0, '#506A7D');
          gGrad.addColorStop(0.5, '#2E4150');
          gGrad.addColorStop(1, '#1E2C36');
          ctx.fillStyle = gGrad;
          ctx.fillRect(dx + 3, dy + 3, dw - 6, dh - 6);
          rctx.fillStyle = '#1e1e1e';
          rctx.fillRect(dx + 3, dy + 3, dw - 6, dh - 6);

          // Clean center & transom mullions
          ctx.fillStyle = '#1D2329';
          ctx.fillRect(dx + dw * 0.5 - 2, dy, 4, dh);
          ctx.fillRect(dx, dy + dh * 0.68, dw, 3);
          rctx.fillStyle = '#5a5a5a';
          rctx.fillRect(dx + dw * 0.5 - 2, dy, 4, dh);

          // Night interior glow
          if (rand() < 0.48) {
            const g = pickNightGlow();
            const eg = em.createLinearGradient(0, dy, 0, dy + dh);
            eg.addColorStop(0, g.top);
            eg.addColorStop(0.8, g.bot);
            eg.addColorStop(1, '#331f0f');
            em.fillStyle = eg;
            em.globalAlpha = 0.54 + rand() * 0.42;
            em.fillRect(dx + 4, dy + 4, dw * 0.5 - 6, dh - 8);
            if (rand() < 0.78) {
              em.fillRect(dx + dw * 0.5 + 2, dy + 4, dw * 0.5 - 6, dh - 8);
            }
            em.globalAlpha = 1;
            em.fillStyle = '#070605';
            em.fillRect(dx + dw * 0.5 - 2, dy, 4, dh);
            em.fillRect(dx, dy + dh * 0.68, dw, 3);
          }

          // Clean stylized balcony parapet & dark iron rail
          const py = by + bh - 34;
          ctx.fillStyle = palette.trim;
          ctx.fillRect(bx - 2, py, bw + 4, 7);
          ctx.fillStyle = palette.base;
          ctx.fillRect(bx, py + 7, bw, 27);
          rctx.fillStyle = '#e2e2e2';
          rctx.fillRect(bx - 2, py, bw + 4, 34);

          ctx.fillStyle = '#252B31';
          ctx.fillRect(bx, py - 5, bw, 3);
          for (let rx = bx + 6; rx < bx + bw - 2; rx += 12) {
            ctx.fillRect(rx, py - 5, 2, 7);
          }
        } else {
          // Crisp stylized recessed window strip with projecting chajja shadow
          const wx = x0 + 22;
          const wy = y0 + 28;
          const ww = cellW - 36;
          const wh = cellH - 60;

          // Chajja hood + crisp shadow
          ctx.fillStyle = palette.trim;
          ctx.fillRect(wx - 6, wy - 6, ww + 12, 6);
          ctx.fillStyle = 'rgba(26, 20, 16, 0.28)';
          ctx.fillRect(wx - 4, wy, ww + 8, 5);

          // Charcoal window frame
          ctx.fillStyle = '#20262D';
          ctx.fillRect(wx, wy, ww, wh);
          rctx.fillStyle = '#545454';
          rctx.fillRect(wx, wy, ww, wh);

          // Glossy glass panes
          const wGrad = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
          wGrad.addColorStop(0, '#546F84');
          wGrad.addColorStop(0.55, '#2E404F');
          wGrad.addColorStop(1, '#1C2832');
          ctx.fillStyle = wGrad;
          ctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);
          rctx.fillStyle = '#1d1d1d';
          rctx.fillRect(wx + 4, wy + 4, ww - 8, wh - 8);

          // Cross mullions
          ctx.fillStyle = '#1E242B';
          ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
          ctx.fillRect(wx, wy + wh * 0.58, ww, 3);
          rctx.fillStyle = '#5a5a5a';
          rctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
          rctx.fillRect(wx, wy + wh * 0.58, ww, 3);

          // Window sill
          ctx.fillStyle = palette.trim;
          ctx.fillRect(wx - 4, wy + wh, ww + 8, 5);

          // Warm lit room at night
          if (rand() < 0.42) {
            const g = pickNightGlow();
            const eg = em.createLinearGradient(0, wy, 0, wy + wh);
            eg.addColorStop(0, g.top);
            eg.addColorStop(1, g.bot);
            em.fillStyle = eg;
            em.globalAlpha = 0.5 + rand() * 0.44;
            em.fillRect(wx + 5, wy + 5, ww - 10, wh - 10);
            em.globalAlpha = 1;
            em.fillStyle = '#070605';
            em.fillRect(wx + ww * 0.5 - 2, wy + 3, 4, wh - 6);
            em.fillRect(wx + 3, wy + wh * 0.58, ww - 6, 3);
          }
        }
      }
    }
  }

  return new THREE.MeshStandardMaterial({
    name: `StylizedCGHS_${palette.name}`,
    map: configureTexture(cMap, true, true),
    roughnessMap: configureTexture(cRough, false, true),
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: configureTexture(cEm, true, true),
    emissiveIntensity: 0.35,
    roughness: 1.0,
    metalness: 0.04,
    envMapIntensity: 1.45,
  });
}

/**
 * Clean stylized curtain-wall / institutional facade material for remaining non-CGHS OSM buildings.
 */
function createStylizedCivicMaterial(cfg, seed) {
  const W = 512;
  const H = 512;
  const cols = 4;
  const rows = 4;
  const cellW = W / cols;
  const cellH = H / rows;
  const rand = mulberry32(seed);

  const cMap = makeCanvas(W, H);
  const cRough = makeCanvas(W, H);
  const cEm = makeCanvas(W, H);

  if (cMap && cRough && cEm) {
    const ctx = cMap.getContext('2d');
    const rctx = cRough.getContext('2d');
    const em = cEm.getContext('2d');

    ctx.fillStyle = cfg.spandrel;
    ctx.fillRect(0, 0, W, H);
    rctx.fillStyle = '#d4d4d4';
    rctx.fillRect(0, 0, W, H);
    em.fillStyle = '#000000';
    em.fillRect(0, 0, W, H);

    for (let r = 0; r < rows; r++) {
      const y0 = r * cellH;
      const gy = y0 + 24;
      const gh = cellH - 44;

      // Continuous horizontal ribbon glass band
      const grad = ctx.createLinearGradient(0, gy, 0, gy + gh);
      grad.addColorStop(0, cfg.glassTop);
      grad.addColorStop(1, cfg.glassBot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, gy, W, gh);
      rctx.fillStyle = '#202020';
      rctx.fillRect(0, gy, W, gh);

      for (let c = 0; c < cols; c++) {
        const x0 = c * cellW;
        if (rand() < cfg.litProb) {
          em.fillStyle = rand() < 0.72 ? '#ffdb9e' : '#b7dcff';
          em.globalAlpha = 0.48 + rand() * 0.36;
          em.fillRect(x0 + 8, gy + 4, cellW - 16, gh - 8);
          em.globalAlpha = 1;
        }
        // Crisp structural mullion pier
        ctx.fillStyle = cfg.pier;
        ctx.fillRect(x0, y0, 12, cellH);
        rctx.fillStyle = '#cccccc';
        rctx.fillRect(x0, y0, 12, cellH);
        em.fillStyle = '#000000';
        em.fillRect(x0, y0, 12, cellH);
      }

      // Crisp horizontal ledge line
      ctx.fillStyle = cfg.trim;
      ctx.fillRect(0, y0, W, 8);
    }
  }

  return new THREE.MeshStandardMaterial({
    name: `StylizedCivic_${cfg.name}`,
    map: configureTexture(cMap, true, true),
    roughnessMap: configureTexture(cRough, false, true),
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: configureTexture(cEm, true, true),
    emissiveIntensity: 0.35,
    roughness: 1.0,
    metalness: cfg.metalness,
    envMapIntensity: 1.5,
  });
}

/**
 * Generates the signature royal-blue & red Hero Society overhead signboard texture:
 * "SHIV SHAKTI CGHS · PLOT 10, SEC-10 DWARKA"
 */
function createHeroGateSignMaterial() {
  const W = 1024;
  const H = 224;
  const c = makeCanvas(W, H);
  if (c) {
    const ctx = c.getContext('2d');
    // Royal blue main panel
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#123B7A');
    grad.addColorStop(0.5, '#174A96');
    grad.addColorStop(1, '#0F3268');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Signature terracotta-red top & bottom framing stripes (matching gandhi_ashram_cghs.jpg)
    ctx.fillStyle = '#B8362B';
    ctx.fillRect(0, 0, W, 24);
    ctx.fillRect(0, H - 24, W, 24);

    // Crisp gold inner border
    ctx.strokeStyle = '#F2C96B';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 30, W - 28, H - 60);

    // Subtle decorative emblem dots on left & right
    ctx.fillStyle = '#F2C96B';
    ctx.beginPath();
    ctx.arc(54, H * 0.5, 10, 0, Math.PI * 2);
    ctx.arc(W - 54, H * 0.5, 10, 0, Math.PI * 2);
    ctx.fill();

    // Main title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 62px "Segoe UI", system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SHIV SHAKTI CGHS', W * 0.5, H * 0.42);

    // Subtitle
    ctx.fillStyle = '#F6DFA4';
    ctx.font = '700 30px "Segoe UI", system-ui, -apple-system, sans-serif';
    ctx.fillText('PLOT 10, SEC-10 DWARKA  ·  NEW DELHI - 110075', W * 0.5, H * 0.74);
  }
  const tex = configureTexture(c, true, false);
  return new THREE.MeshStandardMaterial({
    name: 'HeroSocietyOverheadSign',
    map: tex,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: tex,
    emissiveIntensity: 0.25,
    roughness: 0.4,
    metalness: 0.1,
  });
}

/**
 * Generates a single packed Texture Atlas for ALL secondary society gate overhead signboards
 * (12 societyCompounds + 5 missing CGHS compounds = up to 20 slots in 2 cols × 10 rows -> 1 draw call!).
 */
function createSocietySignAtlasMaterial(entries) {
  const cols = 2;
  const rows = Math.max(1, Math.ceil(entries.length / cols));
  const cellW = 512;
  const cellH = 112;
  const W = cols * cellW;
  const H = rows * cellH;
  const c = makeCanvas(W, H);

  if (c) {
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#182C4C';
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < entries.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x0 = col * cellW;
      const y0 = row * cellH;
      const entry = entries[i];
      const isMaroon = i % 2 === 1;

      ctx.fillStyle = isMaroon ? '#6B1F26' : '#153463';
      ctx.fillRect(x0, y0, cellW, cellH);

      // Top/bottom accent strip
      ctx.fillStyle = isMaroon ? '#C97B4B' : '#B5382C';
      ctx.fillRect(x0, y0, cellW, 10);
      ctx.fillRect(x0, y0 + cellH - 10, cellW, 10);

      // Gold frame
      ctx.strokeStyle = '#EED089';
      ctx.lineWidth = 3;
      ctx.strokeRect(x0 + 8, y0 + 14, cellW - 16, cellH - 28);

      // Society Name
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 28px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(entry.title.toUpperCase(), x0 + cellW * 0.5, y0 + cellH * 0.42);

      // Plot & Sector subtitle
      ctx.fillStyle = '#F5DFAC';
      ctx.font = '600 17px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(entry.subtitle.toUpperCase(), x0 + cellW * 0.5, y0 + cellH * 0.72);
    }
  }

  const tex = configureTexture(c, true, false);
  const mat = new THREE.MeshStandardMaterial({
    name: 'SocietyGatesSignAtlas',
    map: tex,
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: tex,
    emissiveIntensity: 0.22,
    roughness: 0.42,
    metalness: 0.1,
  });

  return { mat, cols, rows };
}

/**
 * Builds a double-sided sign board quad pair mapped to slot `slotIdx` in the sign atlas.
 */
function createAtlasSignBoardGeo(w, h, d, slotIdx, cols, rows) {
  const col = slotIdx % cols;
  const row = Math.floor(slotIdx / cols);
  const u0 = col / cols;
  const u1 = (col + 1) / cols;
  // Canvas Y=0 is top, Three.js UV V=1 is top
  const v1 = 1 - row / rows;
  const v0 = 1 - (row + 1) / rows;

  const hw = w * 0.5;
  const hh = h * 0.5;
  const hd = d * 0.5;

  const pos = [
    // Front (+Z)
    -hw, -hh, hd,  hw, -hh, hd,  hw, hh, hd,
    -hw, -hh, hd,  hw, hh, hd,  -hw, hh, hd,
    // Back (-Z)
     hw, -hh, -hd, -hw, -hh, -hd, -hw, hh, -hd,
     hw, -hh, -hd, -hw, hh, -hd,  hw, hh, -hd,
  ];
  const norm = [
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
  ];
  const uv = [
    u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1,
    u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

/**
 * Red-and-white diagonal striped texture for the Hero Society boom barrier arm.
 */
function createBoomBarrierMaterial() {
  const c = makeCanvas(256, 32);
  if (c) {
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#F5F3EE';
    ctx.fillRect(0, 0, 256, 32);
    ctx.fillStyle = '#CE2C26';
    for (let x = -32; x < 288; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 18, 0);
      ctx.lineTo(x + 6, 32);
      ctx.lineTo(x - 12, 32);
      ctx.closePath();
      ctx.fill();
    }
  }
  return new THREE.MeshStandardMaterial({
    name: 'BoomBarrierStriped',
    map: configureTexture(c, true, true),
    roughness: 0.42,
    metalness: 0.18,
  });
}

// ---------------------------------------------------------------------------
// 1. FLAGSHIP IN-DEPTH HERO CGHS SOCIETY ANCHOR
//    ("SHIV SHAKTI CGHS · PLOT 10, SEC-10 DWARKA" at [48, 226], angle 0.65)
// ---------------------------------------------------------------------------
function buildHeroSocietyAnchor(heroCfg, sharedMats) {
  const group = new THREE.Group();
  group.name = 'HeroCGHSSocietyAnchor';

  const cx = heroCfg?.center?.[0] ?? 48;
  const cz = heroCfg?.center?.[1] ?? 226;
  const angle = heroCfg?.angle ?? 0.65;
  const W = heroCfg?.width ?? 116;
  const D = heroCfg?.depth ?? 92;

  group.position.set(cx, 0, cz);
  group.rotation.y = -angle;

  const rand = mulberry32(10102026);

  // Dedicated Hero Society Material Set (clean stylized low-poly PBR)
  const creamMat = new THREE.MeshStandardMaterial({
    name: 'HeroCreamStucco',
    color: '#EDE6D8',
    roughness: 0.86,
    metalness: 0.02,
  });
  const terracottaMat = new THREE.MeshStandardMaterial({
    name: 'HeroTerracottaAccent',
    color: '#C26D54',
    roughness: 0.8,
    metalness: 0.02,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    name: 'HeroGuardBrick',
    color: '#A54839',
    roughness: 0.88,
    metalness: 0.02,
  });
  const marbleMat = new THREE.MeshStandardMaterial({
    name: 'HeroGateMarble',
    color: '#F2ECE0',
    roughness: 0.36,
    metalness: 0.06,
  });
  const charcoalMat = new THREE.MeshStandardMaterial({
    name: 'HeroCharcoalFrame',
    color: '#222830',
    roughness: 0.48,
    metalness: 0.55,
  });
  const recessWallMat = new THREE.MeshStandardMaterial({
    name: 'HeroBalconyRecess',
    color: '#CEC2AF',
    roughness: 0.9,
    metalness: 0.0,
  });
  const glassDarkMat = new THREE.MeshStandardMaterial({
    name: 'HeroWindowGlassDark',
    color: '#2C4252',
    roughness: 0.12,
    metalness: 0.35,
    envMapIntensity: 1.7,
  });
  const glassLitWarmMat = new THREE.MeshStandardMaterial({
    name: 'HeroWindowGlassWarm',
    color: '#3A4D5B',
    emissive: new THREE.Color('#FFB95E'),
    emissiveIntensity: 0.3,
    roughness: 0.14,
    metalness: 0.25,
    envMapIntensity: 1.4,
  });
  const glassLitCreamMat = new THREE.MeshStandardMaterial({
    name: 'HeroWindowGlassCream',
    color: '#3E5363',
    emissive: new THREE.Color('#FFE2AC'),
    emissiveIntensity: 0.28,
    roughness: 0.14,
    metalness: 0.25,
    envMapIntensity: 1.4,
  });
  const lobbyGlassMat = new THREE.MeshStandardMaterial({
    name: 'HeroLobbyGlass',
    color: '#3A586B',
    emissive: new THREE.Color('#FFCB7A'),
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0.3,
    envMapIntensity: 1.5,
  });
  const liftGlassMat = new THREE.MeshStandardMaterial({
    name: 'HeroLiftCoreGlass',
    color: '#3C6478',
    emissive: new THREE.Color('#FFE0A6'),
    emissiveIntensity: 0.2,
    roughness: 0.12,
    metalness: 0.45,
    envMapIntensity: 1.65,
  });
  const paverMat = new THREE.MeshStandardMaterial({
    name: 'HeroCompoundPaver',
    color: '#C7BFB2',
    roughness: 0.9,
    metalness: 0.0,
  });
  const drivewayMat = new THREE.MeshStandardMaterial({
    name: 'HeroRingDriveway',
    color: '#4B4E54',
    roughness: 0.86,
    metalness: 0.04,
  });
  const parkPathMat = new THREE.MeshStandardMaterial({
    name: 'HeroParkSandstone',
    color: '#D8C7AE',
    roughness: 0.86,
    metalness: 0.0,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    name: 'HeroPergolaTimber',
    color: '#7E5438',
    roughness: 0.78,
    metalness: 0.04,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    name: 'HeroSolarPanel',
    color: '#1C304D',
    roughness: 0.2,
    metalness: 0.75,
    envMapIntensity: 1.6,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    name: 'HeroPlanterFoliage',
    color: '#3A6B2D',
    roughness: 0.88,
    metalness: 0.0,
    flatShading: true,
  });
  const bougMagentaMat = new THREE.MeshStandardMaterial({
    name: 'HeroBougainvilleaMagenta',
    color: '#C6246A',
    roughness: 0.82,
    metalness: 0.0,
    flatShading: true,
  });
  const bougPinkMat = new THREE.MeshStandardMaterial({
    name: 'HeroBougainvilleaPink',
    color: '#E55294',
    roughness: 0.82,
    metalness: 0.0,
    flatShading: true,
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    name: 'HeroCompoundWarmLamp',
    color: '#FFF4DC',
    emissive: new THREE.Color('#FFBC5A'),
    emissiveIntensity: 0.5,
    roughness: 0.22,
    metalness: 0.0,
  });
  const heroSignMat = createHeroGateSignMaterial();
  const boomStripeMat = createBoomBarrierMaterial();

  // Geometry collectors (keeps Hero Society to crisp merged draw calls!)
  const geos = {
    cream: [],
    terracotta: [],
    brick: [],
    marble: [],
    charcoal: [],
    recess: [],
    glassDark: [],
    glassWarm: [],
    glassCream: [],
    lobbyGlass: [],
    liftGlass: [],
    paver: [],
    driveway: [],
    parkPath: [],
    lawn: [],
    wood: [],
    solar: [],
    foliage: [],
    bougMagenta: [],
    bougPink: [],
    lamp: [],
    tankBlue: [],
    tankBlack: [],
  };

  // Helper to push a box transformed from wing-local space into compound-local space
  const pushWingBox = (bucket, wx, wz, rotY, w, h, d, lx, ly, lz) => {
    const g = createBoxPart(w, h, d, lx, ly, lz);
    if (rotY) g.rotateY(rotY);
    g.translate(wx, 0, wz);
    bucket.push(g);
  };

  // -------------------------------------------------------------------------
  // A. Compound Base Pad, Internal Ring Driveway & Central Landscaped Park
  // -------------------------------------------------------------------------
  const innerW = W - 2.4;
  const innerD = D - 2.4;
  // Base paved apron
  geos.paver.push(createBoxPart(innerW, 0.08, innerD, 0, 0.04, 0));

  // Paved internal ring driveway loop + entrance driveway tongue to +Z gate
  // Outer driveway rectangle frame around courtyard
  geos.driveway.push(createBoxPart(58, 0.05, 6.8, 0, 0.095, 29.0)); // South driveway behind gate
  geos.driveway.push(createBoxPart(58, 0.05, 6.2, 0, 0.095, -15.5)); // North driveway in front of rear wings
  geos.driveway.push(createBoxPart(6.4, 0.05, 51.0, -25.8, 0.095, 6.8)); // West driveway lane
  geos.driveway.push(createBoxPart(6.4, 0.05, 51.0, 25.8, 0.095, 6.8)); // East driveway lane
  geos.driveway.push(createBoxPart(12.8, 0.05, 19.5, 0, 0.095, 39.5)); // Main entry throat through gate

  // Central Landscaped Courtyard Park (centered at x=0, z=+7, size 43m × 35m)
  const parkCx = 0;
  const parkCz = 6.8;
  const parkW = 42.5;
  const parkD = 34.5;
  geos.lawn.push(createBoxPart(parkW, 0.12, parkD, parkCx, 0.09, parkCz));
  // Sandstone park curb frame
  geos.parkPath.push(createBoxPart(parkW + 0.8, 0.16, 0.45, parkCx, 0.12, parkCz + parkD * 0.5));
  geos.parkPath.push(createBoxPart(parkW + 0.8, 0.16, 0.45, parkCx, 0.12, parkCz - parkD * 0.5));
  geos.parkPath.push(createBoxPart(0.45, 0.16, parkD + 0.8, parkCx - parkW * 0.5, 0.12, parkCz));
  geos.parkPath.push(createBoxPart(0.45, 0.16, parkD + 0.8, parkCx + parkW * 0.5, 0.12, parkCz));

  // Cross walking paths + central circular sandstone gazebo plaza
  geos.parkPath.push(createBoxPart(parkW, 0.05, 2.6, parkCx, 0.165, parkCz));
  geos.parkPath.push(createBoxPart(2.6, 0.05, parkD, parkCx, 0.165, parkCz));
  geos.parkPath.push(createCylinderPart(6.6, 6.8, 0.14, 12, parkCx, 0.18, parkCz));

  // Central Octagonal Stone Pavilion Gazebo at (parkCx, parkCz)
  geos.parkPath.push(createCylinderPart(4.3, 4.7, 0.34, 8, parkCx, 0.34, parkCz));
  geos.cream.push(createCylinderPart(3.8, 4.1, 0.24, 8, parkCx, 0.62, parkCz));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const px = parkCx + Math.cos(a) * 3.35;
    const pz = parkCz + Math.sin(a) * 3.35;
    geos.cream.push(createBoxPart(0.32, 3.1, 0.32, px, 2.25, pz));
    geos.terracotta.push(createBoxPart(0.42, 0.22, 0.42, px, 0.85, pz));
    geos.terracotta.push(createBoxPart(0.42, 0.22, 0.42, px, 3.72, pz));
  }
  // Overhanging pitched terracotta pavilion roof + finial + warm interior lantern
  geos.cream.push(createCylinderPart(4.3, 4.3, 0.28, 8, parkCx, 3.92, parkCz));
  geos.terracotta.push(createCylinderPart(0.35, 4.75, 2.1, 8, parkCx, 5.1, parkCz));
  geos.terracotta.push(createCylinderPart(0.18, 0.28, 0.65, 6, parkCx, 6.35, parkCz));
  geos.lamp.push(createCylinderPart(0.36, 0.36, 0.55, 8, parkCx, 3.35, parkCz));

  // 8 Courtyard Benches along walkways
  const benchCoords = [
    [-9.5, parkCz - 1.9, 0],
    [9.5, parkCz - 1.9, 0],
    [-9.5, parkCz + 1.9, Math.PI],
    [9.5, parkCz + 1.9, Math.PI],
    [-1.9, parkCz - 8.5, Math.PI * 0.5],
    [1.9, parkCz - 8.5, -Math.PI * 0.5],
    [-1.9, parkCz + 8.5, Math.PI * 0.5],
    [1.9, parkCz + 8.5, -Math.PI * 0.5],
  ];
  for (const [bx, bz, brot] of benchCoords) {
    const seat = createBoxPart(2.1, 0.1, 0.55, 0, 0.52, 0);
    seat.rotateY(brot);
    seat.translate(bx, 0, bz);
    geos.wood.push(seat);

    const back = createBoxPart(2.1, 0.42, 0.08, 0, 0.82, -0.24);
    back.rotateY(brot);
    back.translate(bx, 0, bz);
    geos.wood.push(back);

    for (const s of [-0.85, 0.85]) {
      const leg = createBoxPart(0.12, 0.5, 0.48, s, 0.26, 0);
      leg.rotateY(brot);
      leg.translate(bx, 0, bz);
      geos.charcoal.push(leg);
    }
  }

  // 14 Warm Courtyard Garden Bollard Lamps
  const bollardCoords = [
    [-16, parkCz - 2.0], [-7.5, parkCz - 2.0], [7.5, parkCz - 2.0], [16, parkCz - 2.0],
    [-16, parkCz + 2.0], [-7.5, parkCz + 2.0], [7.5, parkCz + 2.0], [16, parkCz + 2.0],
    [-2.0, parkCz - 13], [2.0, parkCz - 13], [-2.0, parkCz + 13], [2.0, parkCz + 13],
    [-21, parkCz - 16], [21, parkCz - 16],
  ];
  for (const [lx, lz] of bollardCoords) {
    geos.charcoal.push(createCylinderPart(0.11, 0.13, 0.82, 6, lx, 0.56, lz));
    geos.lamp.push(createCylinderPart(0.1, 0.1, 0.26, 6, lx, 1.08, lz));
    geos.charcoal.push(createCylinderPart(0.15, 0.15, 0.06, 6, lx, 1.24, lz));
  }

  // Stylized Faceted Ornamental Courtyard Trees & Hedges (4 quadrants)
  const quadTrees = [
    [-13.5, parkCz - 9.5, 1.15],
    [13.5, parkCz - 9.5, 1.05],
    [-13.5, parkCz + 9.5, 1.0],
    [13.5, parkCz + 9.5, 1.12],
    [-17.2, parkCz + 12.2, 0.82],
    [17.2, parkCz + 12.2, 0.85],
  ];
  for (const [tx, tz, sc] of quadTrees) {
    geos.wood.push(createCylinderPart(0.16 * sc, 0.24 * sc, 2.7 * sc, 6, tx, 1.45 * sc, tz));
    const c1 = new THREE.IcosahedronGeometry(2.1 * sc, 0);
    c1.scale(1.15, 0.72, 1.15);
    c1.translate(tx, 3.6 * sc, tz);
    geos.foliage.push(c1);
    const c2 = new THREE.IcosahedronGeometry(1.45 * sc, 0);
    c2.scale(1.1, 0.76, 1.1);
    c2.translate(tx + 0.6 * sc, 4.7 * sc, tz - 0.35 * sc);
    geos.foliage.push(c2);
  }
  // Neat low perimeter hedges inside the 4 park corners
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      geos.foliage.push(createBoxPart(12.5, 0.68, 0.75, parkCx + sx * 12.0, 0.48, parkCz + sz * 15.8));
    }
  }

  // -------------------------------------------------------------------------
  // B. 4 Deeply Crafted 8-Storey Residential Wings Around the Central Courtyard
  //    Open-Courtyard U-Composition so Hero Camera sees Gate -> Courtyard -> All 4 Wings!
  // -------------------------------------------------------------------------
  const wings = [
    { name: 'WingA_NW', x: -24.5, z: -29.0, rotY: 0, len: 39.0, dep: 13.6, floors: 8 },
    { name: 'WingB_NE', x: 24.5, z: -29.0, rotY: 0, len: 39.0, dep: 13.6, floors: 8 },
    { name: 'WingC_W', x: -41.5, z: 6.8, rotY: Math.PI * 0.5, len: 42.0, dep: 13.6, floors: 8 },
    { name: 'WingD_E', x: 41.5, z: 6.8, rotY: -Math.PI * 0.5, len: 42.0, dep: 13.6, floors: 8 },
  ];

  // Instanced dark-iron balcony railing verticals (super crisp, tiny draw call!)
  const railingMatrices = [];
  const dummy = new THREE.Object3D();

  for (const wing of wings) {
    const stiltH = 3.6;
    const floorH = 3.2;
    const upperFloors = wing.floors - 1; // 7 residential floors above stilt = 8 storeys total
    const roofY = stiltH + upperFloors * floorH; // 26.0m
    const hw = wing.len * 0.5;
    const hd = wing.dep * 0.5;

    // 1. Ground-level Stilt Parking Colonnade (recessed core + 3D perimeter structural pillars)
    pushWingBox(geos.recess, wing.x, wing.z, wing.rotY, wing.len - 2.4, stiltH, wing.dep - 2.6, 0, stiltH * 0.5, 0);
    // Dark asphalt stilt parking deck slab
    pushWingBox(geos.driveway, wing.x, wing.z, wing.rotY, wing.len + 0.6, 0.14, wing.dep + 0.6, 0, 0.08, 0);

    const bayCount = 6; // 3 left + 3 right around central lift tower
    const bayW = (wing.len - 6.0) / bayCount;
    const bayCenters = [];
    for (let b = 0; b < bayCount; b++) {
      const side = b < 3 ? -1 : 1;
      const idx = b < 3 ? b : b - 3;
      const bx = side < 0 ? -hw + bayW * (idx + 0.5) : 3.0 + bayW * (idx + 0.5);
      bayCenters.push(bx);
    }

    // Stilt structural colonnade columns along both long facades + corners
    const colXs = [-hw + 0.5, -hw + bayW, -hw + bayW * 2, -3.2, 3.2, hw - bayW * 2, hw - bayW, hw - 0.5];
    for (const cxCol of colXs) {
      for (const sz of [-1, 1]) {
        pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 0.72, stiltH, 0.72, cxCol, stiltH * 0.5, sz * (hd - 0.45));
        pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 0.84, 0.55, 0.84, cxCol, 0.3, sz * (hd - 0.45));
      }
    }

    // Double-height Glazed Entrance Lobby Porch (centered on courtyard-facing +Z facade!)
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 7.6, 0.42, 3.2, 0, 5.4, hd + 1.5);
    pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 7.8, 0.18, 3.35, 0, 5.66, hd + 1.5);
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 0.55, 5.2, 0.55, -3.3, 2.6, hd + 2.75);
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 0.55, 5.2, 0.55, 3.3, 2.6, hd + 2.75);
    pushWingBox(geos.charcoal, wing.x, wing.z, wing.rotY, 5.6, 4.9, 0.35, 0, 2.55, hd + 0.35);
    pushWingBox(geos.lobbyGlass, wing.x, wing.z, wing.rotY, 5.0, 4.4, 0.42, 0, 2.45, hd + 0.35);
    // Entrance sandstone steps
    pushWingBox(geos.parkPath, wing.x, wing.z, wing.rotY, 6.2, 0.24, 1.8, 0, 0.14, hd + 2.6);

    // 2. Main Recessed Core Upper Massing (indented 1.1m on front/back so balconies are TRULY 3D RECESSED!)
    const upperH = roofY - stiltH;
    const coreMidY = stiltH + upperH * 0.5;
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, wing.len - 0.4, upperH, wing.dep - 2.2, 0, coreMidY, 0);

    // Full-height Warm Terracotta Vertical Accent Piers framing every balcony bay & corners!
    for (const px of colXs) {
      for (const sz of [-1, 1]) {
        const isCorner = Math.abs(px) > hw - 1.2 || Math.abs(px) < 3.6;
        const pierW = isCorner ? 1.1 : 0.72;
        const pierD = isCorner ? 1.45 : 1.3;
        pushWingBox(
          isCorner ? geos.terracotta : geos.cream,
          wing.x,
          wing.z,
          wing.rotY,
          pierW,
          upperH + 1.1,
          pierD,
          px,
          coreMidY + 0.5,
          sz * (hd - 0.55)
        );
      }
    }
    // End-gable terracotta vertical accent fins
    for (const sx of [-1, 1]) {
      pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 0.45, upperH, 3.4, sx * (hw - 0.05), coreMidY, 0);
    }

    // 3. Cantilevered 3D Floor Slabs + TRUE 3D Recessed Balconies, Railings, Chajjas & Glazed Doors!
    for (let f = 0; f <= upperFloors; f++) {
      const fy = stiltH + f * floorH;
      // Full cantilevered floor slab projecting 1.45m outward beyond the recessed wall!
      pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, wing.len + 0.4, 0.28, wing.dep + 0.65, 0, fy, 0);
      // Terracotta drip-edge accent strip on alternate floor slabs
      if (f === 0 || f === upperFloors || f % 2 === 0) {
        pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, wing.len + 0.46, 0.1, wing.dep + 0.72, 0, fy + 0.14, 0);
      }

      if (f === upperFloors) continue; // Roof slab doesn't get another floor of balconies above it

      // Per-bay 3D Balcony OR Chajja Window on BOTH courtyard (+Z) and outer (-Z) facades
      for (const sz of [1, -1]) {
        for (let b = 0; b < bayCenters.length; b++) {
          const bx = bayCenters[b];
          const isBalconyBay = b % 2 === 0 || b === 5;
          const wallZ = sz * (hd - 1.1);
          const slabEdgeZ = sz * (hd + 0.22);

          if (isBalconyBay) {
            const bw = bayW - 0.9;
            // Side wing privacy walls inside balcony cavity
            pushWingBox(geos.recess, wing.x, wing.z, wing.rotY, 0.22, floorH - 0.28, 1.25, bx - bw * 0.5, fy + floorH * 0.5, sz * (hd - 0.48));
            pushWingBox(geos.recess, wing.x, wing.z, wing.rotY, 0.22, floorH - 0.28, 1.25, bx + bw * 0.5, fy + floorH * 0.5, sz * (hd - 0.48));

            // 3D Balcony lower dwarf parapet + top coping
            pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, bw, 0.56, 0.18, bx, fy + 0.42, slabEdgeZ);
            // 3D Dark-iron top railing handrail bar
            pushWingBox(geos.charcoal, wing.x, wing.z, wing.rotY, bw + 0.06, 0.07, 0.08, bx, fy + 1.06, slabEdgeZ);

            // Subtle terracotta balcony planter box + lush foliage on ~55% of courtyard/visible balconies
            if (rand() < 0.55) {
              const pOff = (rand() - 0.5) * (bw * 0.34);
              const pxPlanter = bx + pOff;
              const pzPlanter = slabEdgeZ - sz * 0.16;
              pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 1.05, 0.24, 0.26, pxPlanter, fy + 0.78, pzPlanter);
              pushWingBox(geos.foliage, wing.x, wing.z, wing.rotY, 1.12, 0.22, 0.32, pxPlanter, fy + 0.98, pzPlanter);
              if (rand() < 0.42) {
                pushWingBox(
                  rand() < 0.5 ? geos.bougMagenta : geos.bougPink,
                  wing.x,
                  wing.z,
                  wing.rotY,
                  0.52,
                  0.16,
                  0.24,
                  pxPlanter + (rand() - 0.5) * 0.22,
                  fy + 1.1,
                  pzPlanter + sz * 0.06
                );
              }
            }
            // Instanced vertical iron balusters (3 crisp bars per balcony!)
            for (const rv of [-1, 0, 1]) {
              const rx = bx + rv * (bw * 0.3);
              const cosR = Math.cos(wing.rotY);
              const sinR = Math.sin(wing.rotY);
              const gx = wing.x + rx * cosR + slabEdgeZ * sinR;
              const gz = wing.z - rx * sinR + slabEdgeZ * cosR;
              dummy.position.set(gx, fy + 0.86, gz);
              dummy.rotation.set(0, wing.rotY, 0);
              dummy.scale.set(0.055, 0.42, 0.055);
              dummy.updateMatrix();
              railingMatrices.push(dummy.matrix.clone());
            }

            // Recessed glazed balcony door + dark charcoal frame
            const doorW = bw * 0.68;
            const doorH = 2.3;
            pushWingBox(geos.charcoal, wing.x, wing.z, wing.rotY, doorW + 0.24, doorH + 0.18, 0.16, bx, fy + 1.32, wallZ + sz * 0.04);
            const litRoll = rand();
            const glassBucket = litRoll < 0.34 ? geos.glassWarm : litRoll < 0.54 ? geos.glassCream : geos.glassDark;
            pushWingBox(glassBucket, wing.x, wing.z, wing.rotY, doorW, doorH, 0.12, bx, fy + 1.32, wallZ + sz * 0.09);
          } else {
            // Bedroom Window Bay with Projecting 3D Concrete Chajja Sunshade!
            const winW = bayW * 0.56;
            const winH = 1.48;
            const winY = fy + 1.65;
            // Projecting chajja sunshade hood
            pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, winW + 0.65, 0.14, 0.72, bx, winY + winH * 0.5 + 0.14, wallZ + sz * 0.32);
            // Window sill
            pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, winW + 0.32, 0.12, 0.28, bx, winY - winH * 0.5 - 0.08, wallZ + sz * 0.12);
            // Dark charcoal window frame + recessed glass
            pushWingBox(geos.charcoal, wing.x, wing.z, wing.rotY, winW + 0.18, winH + 0.16, 0.16, bx, winY, wallZ + sz * 0.05);
            const litRoll = rand();
            const glassBucket = litRoll < 0.30 ? geos.glassWarm : litRoll < 0.48 ? geos.glassCream : geos.glassDark;
            pushWingBox(glassBucket, wing.x, wing.z, wing.rotY, winW, winH, 0.12, bx, winY, wallZ + sz * 0.09);
          }
        }
      }
    }

    // 4. Protruding Central Glazed Vertical Lift / Staircore Tower (rising 3.4m above roof!)
    const liftH = roofY + 3.4;
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 5.4, liftH, 3.6, 0, liftH * 0.5, hd - 0.1);
    pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 0.58, liftH + 0.2, 3.85, -2.55, liftH * 0.5, hd - 0.05);
    pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 0.58, liftH + 0.2, 3.85, 2.55, liftH * 0.5, hd - 0.05);
    // Vertical glazed stairwell curtain strip (from above lobby to top!)
    pushWingBox(geos.charcoal, wing.x, wing.z, wing.rotY, 3.4, liftH - 6.6, 0.28, 0, 5.8 + (liftH - 6.6) * 0.5, hd + 1.65);
    pushWingBox(geos.liftGlass, wing.x, wing.z, wing.rotY, 3.0, liftH - 7.0, 0.22, 0, 5.8 + (liftH - 6.6) * 0.5, hd + 1.72);
    // Cantilevered lift machine-room cap overhang
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 6.4, 0.42, 4.6, 0, liftH + 0.2, hd - 0.1);
    pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 6.55, 0.16, 4.75, 0, liftH + 0.46, hd - 0.1);

    // 5. Detailed Rooftop: Terracotta-Capped Parapet, Pergola, Solar Panels & Sintex Water Tanks!
    const parH = 1.05;
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, wing.len + 0.2, parH, 0.34, 0, roofY + parH * 0.5, hd + 0.12);
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, wing.len + 0.2, parH, 0.34, 0, roofY + parH * 0.5, -hd - 0.12);
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 0.34, parH, wing.dep + 0.5, -hw, roofY + parH * 0.5, 0);
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 0.34, parH, wing.dep + 0.5, hw, roofY + parH * 0.5, 0);
    // Terracotta coping rim
    pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, wing.len + 0.35, 0.16, 0.46, 0, roofY + parH + 0.08, hd + 0.12);
    pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, wing.len + 0.35, 0.16, 0.46, 0, roofY + parH + 0.08, -hd - 0.12);

    // Rooftop Timber Pergola shading terrace corner on each wing
    const pgX = -hw + 7.5;
    for (const px of [pgX - 3.6, pgX + 3.6]) {
      for (const pz of [-2.4, 2.4]) {
        pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 0.34, 2.6, 0.34, px, roofY + 1.3, pz);
      }
    }
    pushWingBox(geos.wood, wing.x, wing.z, wing.rotY, 8.2, 0.22, 0.28, pgX, roofY + 2.62, -2.4);
    pushWingBox(geos.wood, wing.x, wing.z, wing.rotY, 8.2, 0.22, 0.28, pgX, roofY + 2.62, 2.4);
    for (let s = -3.4; s <= 3.4; s += 1.36) {
      pushWingBox(geos.wood, wing.x, wing.z, wing.rotY, 0.16, 0.14, 5.4, pgX + s, roofY + 2.78, 0);
    }

    // Tilted Rooftop Solar Array
    for (let sp = 0; sp < 3; sp++) {
      const sx = hw - 13.0 + sp * 3.6;
      const g = createBoxPart(3.1, 0.1, 2.4, 0, 0, 0, 0, 0.34, 0);
      g.translate(sx, roofY + 0.9, -1.6);
      if (wing.rotY) g.rotateY(wing.rotY);
      g.translate(wing.x, 0, wing.z);
      geos.solar.push(g);
      pushWingBox(geos.charcoal, wing.x, wing.z, wing.rotY, 0.12, 0.85, 0.12, sx, roofY + 0.45, -2.3);
    }

    // Sculpted Rooftop Stairhead Mumty Cap (secondary stairhead core with cantilevered terracotta overhang!)
    const mmX = hw - 5.2;
    const mmZ = -2.2;
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 4.4, 2.75, 3.8, mmX, roofY + 1.38, mmZ);
    pushWingBox(geos.cream, wing.x, wing.z, wing.rotY, 5.2, 0.26, 4.6, mmX, roofY + 2.86, mmZ);
    pushWingBox(geos.terracotta, wing.x, wing.z, wing.rotY, 5.36, 0.16, 4.76, mmX, roofY + 3.06, mmZ);
    pushWingBox(geos.charcoal, wing.x, wing.z, wing.rotY, 1.35, 1.9, 0.18, mmX, roofY + 1.05, mmZ + 1.92);

    // Prominent Cluster of Iconic Blue & Black Sintex Water Tanks on Raised White Concrete Plinth
    const tkBaseX = hw - 11.4;
    pushWingBox(geos.marble, wing.x, wing.z, wing.rotY, 6.2, 0.42, 3.9, tkBaseX, roofY + 0.21, 2.1);
    for (let t = 0; t < 6; t++) {
      const tx = tkBaseX - 1.9 + (t % 3) * 1.9;
      const tz = 1.25 + Math.floor(t / 3) * 1.7;
      const isBlack = t % 3 === 1;
      const tGeo = createCylinderPart(0.68, 0.72, 1.68, 6, tx, roofY + 1.24, tz);
      const lidGeo = createCylinderPart(0.32, 0.34, 0.18, 6, tx, roofY + 2.16, tz);
      if (wing.rotY) {
        tGeo.rotateY(wing.rotY);
        lidGeo.rotateY(wing.rotY);
      }
      tGeo.translate(wing.x, 0, wing.z);
      lidGeo.translate(wing.x, 0, wing.z);
      (isBlack ? geos.tankBlack : geos.tankBlue).push(tGeo, lidGeo);
    }
  }

  // -------------------------------------------------------------------------
  // C. Complete Authentic Perimeter Compound Wall + Iron Grille Panels
  // -------------------------------------------------------------------------
  const wallHalfX = W * 0.5 - 0.9;
  const wallHalfZ = D * 0.5 - 0.9;
  const gateOpenHalf = 7.4;

  const addBoundaryWallRun = (x0, z0, x1, z1) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1.0) return;
    const mx = (x0 + x1) * 0.5;
    const mz = (z0 + z1) * 0.5;
    const rotY = Math.atan2(dx, dz) - Math.PI * 0.5;

    // Cream stucco wall + basalt plinth + terracotta coping + upper iron grille rail
    const plinth = createBoxPart(len, 0.36, 0.42, 0, 0.18, 0, rotY);
    plinth.translate(mx, 0, mz);
    geos.charcoal.push(plinth);

    const wall = createBoxPart(len, 1.35, 0.32, 0, 1.04, 0, rotY);
    wall.translate(mx, 0, mz);
    geos.cream.push(wall);

    const cap = createBoxPart(len + 0.08, 0.14, 0.42, 0, 1.78, 0, rotY);
    cap.translate(mx, 0, mz);
    geos.terracotta.push(cap);

    // Top iron grille frame bars above the wall
    const topRail = createBoxPart(len, 0.07, 0.07, 0, 2.52, 0, rotY);
    topRail.translate(mx, 0, mz);
    geos.charcoal.push(topRail);
    const midRail = createBoxPart(len, 0.05, 0.05, 0, 2.16, 0, rotY);
    midRail.translate(mx, 0, mz);
    geos.charcoal.push(midRail);

    // Repeating terracotta boundary pilasters every 8.5m + vertical grille pickets
    const count = Math.max(2, Math.round(len / 8.5));
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      geos.cream.push(createBoxPart(0.56, 2.58, 0.56, px, 1.29, pz));
      geos.terracotta.push(createBoxPart(0.68, 0.18, 0.68, px, 2.66, pz));
    }

    // Iron vertical pickets via instanced 6-tri railing bars (clean & light!)
    const picketCount = Math.floor(len / 1.65);
    for (let p = 1; p < picketCount; p++) {
      const t = p / picketCount;
      dummy.position.set(x0 + dx * t, 2.18, z0 + dz * t);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(0.05, 0.72, 0.05);
      dummy.updateMatrix();
      railingMatrices.push(dummy.matrix.clone());
    }
  };

  // Front (+Z) wall left & right of entrance gate
  addBoundaryWallRun(-wallHalfX, wallHalfZ, -gateOpenHalf, wallHalfZ);
  addBoundaryWallRun(gateOpenHalf, wallHalfZ, wallHalfX, wallHalfZ);
  // Back (-Z), West (-X), East (+X) perimeter walls
  addBoundaryWallRun(-wallHalfX, -wallHalfZ, wallHalfX, -wallHalfZ);
  addBoundaryWallRun(-wallHalfX, -wallHalfZ, -wallHalfX, wallHalfZ);
  addBoundaryWallRun(wallHalfX, -wallHalfZ, wallHalfX, wallHalfZ);

  // Lush Magenta & Pink Bougainvillea Clusters Draping Over the Cream/Terracotta Compound Wall!
  const addBougainvilleaDrape = (bx, bz, spreadX, spreadZ, outX, outZ) => {
    // Deep green foliage base mound straddling the wall top coping
    const base = new THREE.IcosahedronGeometry(1.15, 0);
    base.scale(spreadX, 0.85, spreadZ);
    base.translate(bx, 2.25, bz);
    geos.foliage.push(base);

    // Cascading vibrant magenta & pink blossom puffs draping outward over the coping
    for (let k = 0; k < 4; k++) {
      const ox = (rand() - 0.5) * spreadX * 1.45 + outX * (0.25 + rand() * 0.55);
      const oz = (rand() - 0.5) * spreadZ * 1.45 + outZ * (0.25 + rand() * 0.55);
      const oy = 1.75 + rand() * 1.05;
      const puff = new THREE.IcosahedronGeometry(0.55 + rand() * 0.34, 0);
      puff.scale(1.15, 0.85, 1.15);
      puff.translate(bx + ox, oy, bz + oz);
      (k % 2 === 0 ? geos.bougMagenta : geos.bougPink).push(puff);
    }
  };

  // Prominent bougainvillea cascades along front (+Z) compound wall flanking the entrance gate
  for (const bx of [-48, -36, -24, -14.5, 14.5, 25, 37, 49]) {
    addBougainvilleaDrape(bx, wallHalfZ, 1.85, 0.95, 0, 1);
  }
  // Side perimeter bougainvillea accents
  for (const bz of [32, 14, -12, -32]) {
    addBougainvilleaDrape(-wallHalfX, bz, 0.95, 1.75, -1, 0);
    addBougainvilleaDrape(wallHalfX, bz, 0.95, 1.75, 1, 0);
  }

  // -------------------------------------------------------------------------
  // D. Signature Entrance Gate (Exact match to gandhi_ashram_cghs.jpg!)
  //    Facing +Z toward Metro Avenue & hero-cghs camera!
  // -------------------------------------------------------------------------
  const gz = wallHalfZ;

  // Main monumental marble-tiled & terracotta-red square gate pillars
  for (const sx of [-1, 1]) {
    const px = sx * 7.2;
    geos.marble.push(createBoxPart(1.55, 4.7, 1.55, px, 2.35, gz));
    geos.terracotta.push(createBoxPart(1.68, 0.72, 1.68, px, 0.36, gz));
    geos.terracotta.push(createBoxPart(1.68, 0.36, 1.68, px, 2.35, gz));
    geos.terracotta.push(createBoxPart(1.82, 0.34, 1.82, px, 4.82, gz));
    // Glowing frosted globe lamp atop each main pillar
    geos.charcoal.push(createCylinderPart(0.18, 0.24, 0.22, 6, px, 5.1, gz));
    geos.lamp.push(createCylinderPart(0.32, 0.32, 0.44, 6, px, 5.42, gz));

    // Secondary outer wicket pillars
    const ox = sx * 10.6;
    geos.marble.push(createBoxPart(1.05, 3.2, 1.05, ox, 1.6, gz));
    geos.terracotta.push(createBoxPart(1.22, 0.24, 1.22, ox, 3.3, gz));
    geos.lamp.push(createCylinderPart(0.24, 0.24, 0.34, 6, ox, 3.6, gz));
  }

  // Royal-Blue & Red Overhead Society Signboard Arch ("SHIV SHAKTI CGHS · PLOT 10, SEC-10 DWARKA")
  geos.terracotta.push(createBoxPart(16.6, 0.34, 1.05, 0, 4.72, gz));
  geos.terracotta.push(createBoxPart(16.6, 0.26, 1.05, 0, 6.46, gz));
  const heroSignBox = new THREE.Mesh(new THREE.BoxGeometry(15.4, 1.56, 0.56), heroSignMat);
  heroSignBox.position.set(0, 5.6, gz);
  heroSignBox.castShadow = true;
  heroSignBox.receiveShadow = true;
  group.add(heroSignBox);

  // White-and-Terracotta Slatted Sliding Gate (partially retracted on left half for welcoming depth)
  geos.charcoal.push(createBoxPart(6.4, 0.14, 0.14, -3.6, 2.15, gz - 0.15));
  geos.charcoal.push(createBoxPart(6.4, 0.14, 0.14, -3.6, 0.35, gz - 0.15));
  geos.charcoal.push(createBoxPart(0.16, 1.95, 0.16, -6.7, 1.25, gz - 0.15));
  geos.charcoal.push(createBoxPart(0.16, 1.95, 0.16, -0.5, 1.25, gz - 0.15));
  for (let sy = 0.58; sy <= 1.96; sy += 0.26) {
    const slatBucket = Math.round(sy * 4) % 2 === 0 ? geos.marble : geos.terracotta;
    slatBucket.push(createBoxPart(6.1, 0.15, 0.08, -3.6, sy, gz - 0.15));
  }

  // Red-and-White Striped Motorized Boom Barrier (on right entry lane, gently animated!)
  const boomPedestal = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.15, 0.55),
    new THREE.MeshStandardMaterial({ color: '#E2A829', roughness: 0.45, metalness: 0.3 })
  );
  boomPedestal.position.set(5.9, 0.58, gz - 1.15);
  boomPedestal.castShadow = true;
  group.add(boomPedestal);

  const boomPivot = new THREE.Group();
  boomPivot.position.set(5.9, 0.98, gz - 1.15);
  const boomArm = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.13, 0.09), boomStripeMat);
  boomArm.position.set(-2.8, 0, 0);
  boomArm.castShadow = true;
  boomPivot.add(boomArm);
  // Reflective red tip cap
  const boomTip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.15, 0.11), terracottaMat);
  boomTip.position.set(-5.6, 0, 0);
  boomPivot.add(boomTip);
  boomPivot.rotation.z = -0.32; // Slightly raised welcoming angle (animates smoothly)
  group.add(boomPivot);

  // Red-Brick Security Guard Cabin (right inside gate on +X side)
  const gcX = 9.4;
  const gcZ = gz - 2.6;
  geos.brick.push(createBoxPart(3.8, 2.75, 3.0, gcX, 1.38, gcZ));
  geos.cream.push(createBoxPart(4.5, 0.28, 3.7, gcX, 2.86, gcZ));
  geos.terracotta.push(createBoxPart(4.62, 0.16, 3.82, gcX, 3.06, gcZ));
  // Guard observation windows (facing gate & driveway)
  geos.charcoal.push(createBoxPart(2.2, 1.15, 0.16, gcX, 1.65, gcZ + 1.52));
  geos.lobbyGlass.push(createBoxPart(1.96, 0.95, 0.14, gcX, 1.65, gcZ + 1.56));
  geos.charcoal.push(createBoxPart(0.16, 1.15, 1.65, gcX - 1.92, 1.65, gcZ + 0.15));
  geos.lobbyGlass.push(createBoxPart(0.14, 0.95, 1.45, gcX - 1.96, 1.65, gcZ + 0.15));

  // Row of 14 Terracotta Potted Plants flanking both sides of the entrance gate apron
  for (const sx of [-1, 1]) {
    for (let p = 0; p < 7; p++) {
      const px = sx * (8.4 + p * 2.35);
      const pz = gz + 1.35;
      geos.terracotta.push(createCylinderPart(0.42, 0.28, 0.62, 6, px, 0.31, pz));
      const bush = new THREE.IcosahedronGeometry(0.54, 0);
      bush.scale(1.0, 1.15, 1.0);
      bush.translate(px, 0.88, pz);
      geos.foliage.push(bush);
    }
  }

  // Merge all static Hero Society geometries by material
  const addMerged = (name, bucket, mat, castShadow = true) => {
    if (bucket.length === 0) return null;
    const merged = mergeGeometries(bucket, false);
    for (const g of bucket) g.dispose();
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  addMerged('Hero_CreamStucco', geos.cream, creamMat);
  addMerged('Hero_Terracotta', geos.terracotta, terracottaMat);
  addMerged('Hero_GuardBrick', geos.brick, brickMat);
  addMerged('Hero_GateMarble', geos.marble, marbleMat);
  addMerged('Hero_CharcoalFrames', geos.charcoal, charcoalMat);
  addMerged('Hero_BalconyRecess', geos.recess, recessWallMat);
  addMerged('Hero_GlassDark', geos.glassDark, glassDarkMat, false);
  addMerged('Hero_GlassWarm', geos.glassWarm, glassLitWarmMat, false);
  addMerged('Hero_GlassCream', geos.glassCream, glassLitCreamMat, false);
  addMerged('Hero_LobbyGlass', geos.lobbyGlass, lobbyGlassMat, false);
  addMerged('Hero_LiftGlass', geos.liftGlass, liftGlassMat, false);
  addMerged('Hero_CompoundPaver', geos.paver, paverMat, false);
  addMerged('Hero_RingDriveway', geos.driveway, drivewayMat, false);
  addMerged('Hero_ParkPaths', geos.parkPath, parkPathMat, false);
  addMerged('Hero_CourtyardLawn', geos.lawn, sharedMats.lawnMat, false);
  addMerged('Hero_PergolaWood', geos.wood, woodMat);
  addMerged('Hero_SolarPanels', geos.solar, solarMat, false);
  addMerged('Hero_PlanterFoliage', geos.foliage, foliageMat);
  addMerged('Hero_BougainvilleaMagenta', geos.bougMagenta, bougMagentaMat);
  addMerged('Hero_BougainvilleaPink', geos.bougPink, bougPinkMat);
  addMerged('Hero_WarmLamps', geos.lamp, lampGlowMat, false);
  addMerged('Hero_TanksBlue', geos.tankBlue, sharedMats.tankBlueMat);
  addMerged('Hero_TanksBlack', geos.tankBlack, sharedMats.tankBlackMat);

  // Instanced dark iron railing balusters & perimeter grille pickets (6-tri triangular prism bars!)
  if (railingMatrices.length > 0) {
    const railGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.0, 3, 1, true);
    const railInst = new THREE.InstancedMesh(railGeo, charcoalMat, railingMatrices.length);
    railInst.name = 'Hero_IronRailings';
    railInst.castShadow = false;
    railInst.receiveShadow = true;
    for (let i = 0; i < railingMatrices.length; i++) {
      railInst.setMatrixAt(i, railingMatrices[i]);
    }
    railInst.instanceMatrix.needsUpdate = true;
    group.add(railInst);
  }

  // -------------------------------------------------------------------------
  // E. Instanced Parked Cars along Internal Ring Driveway (26 stylized cars!)
  // -------------------------------------------------------------------------
  const carSpots = [
    // South driveway bays (facing courtyard)
    [-21, 31.6, 0], [-16.5, 31.6, 0], [-12, 31.6, 0],
    [12, 31.6, 0], [16.5, 31.6, 0], [21, 31.6, 0],
    // North driveway bays in front of Wing A & B
    [-20, -18.5, Math.PI], [-15.5, -18.5, Math.PI], [-11, -18.5, Math.PI],
    [-6.5, -18.5, Math.PI], [6.5, -18.5, Math.PI], [11, -18.5, Math.PI],
    [15.5, -18.5, Math.PI], [20, -18.5, Math.PI],
    // West wing apron parking bays
    [-31.8, -6.5, Math.PI * 0.5], [-31.8, -1.5, Math.PI * 0.5], [-31.8, 3.5, Math.PI * 0.5],
    [-31.8, 10.5, Math.PI * 0.5], [-31.8, 15.5, Math.PI * 0.5], [-31.8, 20.5, Math.PI * 0.5],
    // East wing apron parking bays
    [31.8, -6.5, -Math.PI * 0.5], [31.8, -1.5, -Math.PI * 0.5], [31.8, 3.5, -Math.PI * 0.5],
    [31.8, 10.5, -Math.PI * 0.5], [31.8, 15.5, -Math.PI * 0.5], [31.8, 20.5, -Math.PI * 0.5],
  ];

  const carPalette = ['#F2F1EC', '#C8CDD3', '#49515C', '#8C2F31', '#2B4A6F', '#D4C8B4'];
  const carBodyInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.75, 0.72, 4.05),
    new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.32, metalness: 0.42 }),
    carSpots.length
  );
  carBodyInst.name = 'Hero_ParkedCarBodies';
  carBodyInst.castShadow = true;
  carBodyInst.receiveShadow = true;

  const carCabinInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.52, 0.56, 2.05),
    new THREE.MeshStandardMaterial({ color: '#263440', roughness: 0.16, metalness: 0.5 }),
    carSpots.length
  );
  carCabinInst.name = 'Hero_ParkedCarCabins';

  for (let i = 0; i < carSpots.length; i++) {
    const [px, pz, rot] = carSpots[i];
    const jitter = (rand() - 0.5) * 0.08;
    dummy.position.set(px, 0.52, pz);
    dummy.rotation.set(0, rot + jitter, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    carBodyInst.setMatrixAt(i, dummy.matrix);
    carBodyInst.setColorAt(i, new THREE.Color(carPalette[Math.floor(rand() * carPalette.length)]));

    dummy.position.set(px - Math.sin(rot) * 0.15, 1.08, pz - Math.cos(rot) * 0.15);
    dummy.updateMatrix();
    carCabinInst.setMatrixAt(i, dummy.matrix);
  }
  carBodyInst.instanceMatrix.needsUpdate = true;
  if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
  carCabinInst.instanceMatrix.needsUpdate = true;
  group.add(carBodyInst, carCabinInst);

  return {
    group,
    update(elapsed, night) {
      glassLitWarmMat.emissiveIntensity = night * 1.65;
      glassLitCreamMat.emissiveIntensity = night * 1.48;
      lobbyGlassMat.emissiveIntensity = 0.12 + night * 1.85;
      liftGlassMat.emissiveIntensity = 0.06 + night * 1.1;
      lampGlowMat.emissiveIntensity = 0.2 + night * 2.45;
      heroSignMat.emissiveIntensity = 0.15 + night * 1.35;
      // Subtle realistic motorized boom barrier gate cycle (lifts gently every ~16s)
      const cycle = (elapsed * 0.38) % 6.283;
      const lift = Math.pow(Math.max(0, Math.sin(cycle)), 4);
      boomPivot.rotation.z = -(0.18 + lift * 1.02);
    },
  };
}

// ---------------------------------------------------------------------------
// 2. Society Compound Walls, Gates & Green Lawn Pads (Merged & Ultra-Fast!)
// ---------------------------------------------------------------------------
function appendCompoundEnclosure(
  compound,
  signSlotIdx,
  atlasInfo,
  collectors,
  osmPolysForWallCheck
) {
  const cx = compound.center[0];
  const cz = compound.center[1];
  const angle = compound.angle ?? 0.65;
  const W = compound.w;
  const D = compound.d;
  const hw = W * 0.5;
  const hd = D * 0.5;
  const rotY = -angle;

  const pushLocalBox = (bucket, w, h, d, lx, ly, lz) => {
    const g = createBoxPart(w, h, d, lx, ly, lz);
    g.rotateY(rotY);
    g.translate(cx, 0, cz);
    bucket.push(g);
  };

  // 1. Manicured Inner Green Compound Lawn Pad (y = 0.022)
  pushLocalBox(collectors.lawns, W - 1.4, 0.044, D - 1.4, 0, 0.022, 0);

  // Subtle paved entrance apron inside gate
  pushLocalBox(collectors.aprons, 11.5, 0.056, 12.0, 0, 0.028, hd - 6.0);

  // Helper to check if a local wall segment midpoint clips inside an existing OSM building
  const isSegmentClear = (lx, lz) => {
    if (!osmPolysForWallCheck || osmPolysForWallCheck.length === 0) return true;
    const [wx, wz] = localToWorldXZ(cx, cz, angle, lx, lz);
    for (let k = 0; k < osmPolysForWallCheck.length; k++) {
      const bp = osmPolysForWallCheck[k];
      if (
        wx >= bp.bounds.minX - 0.6 &&
        wx <= bp.bounds.maxX + 0.6 &&
        wz >= bp.bounds.minZ - 0.6 &&
        wz <= bp.bounds.maxZ + 0.6 &&
        pointInPolygon(wx, wz, bp.pts)
      ) {
        return false;
      }
    }
    return true;
  };

  // 2. Clean 3D Perimeter Compound Wall merging contiguous clear spans (omits any span clipped by an OSM building)
  const addWallEdge = (x0, z0, x1, z1) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const totalLen = Math.hypot(dx, dz);
    if (totalLen < 2.0) return;
    const segs = Math.max(1, Math.round(totalLen / 12.0));
    const localRot = Math.atan2(dx, dz) - Math.PI * 0.5;

    let runStart = -1;
    const flushRun = (sStart, sEnd) => {
      const t0 = sStart / segs;
      const t1 = sEnd / segs;
      const spanLen = totalLen * (t1 - t0);
      const mx = x0 + dx * (t0 + t1) * 0.5;
      const mz = z0 + dz * (t0 + t1) * 0.5;

      const wGeo = createBoxPart(spanLen, 1.72, 0.34, 0, 0.86, 0, localRot);
      wGeo.translate(mx, 0, mz);
      wGeo.rotateY(rotY);
      wGeo.translate(cx, 0, cz);
      collectors.wallCream.push(wGeo);

      const cGeo = createBoxPart(spanLen + 0.08, 0.16, 0.44, 0, 1.8, 0, localRot);
      cGeo.translate(mx, 0, mz);
      cGeo.rotateY(rotY);
      cGeo.translate(cx, 0, cz);
      collectors.wallTerracotta.push(cGeo);

      const pCount = Math.max(1, Math.round(spanLen / 22.0));
      for (let p = 0; p <= pCount; p++) {
        const tp = t0 + (t1 - t0) * (p / pCount);
        pushLocalBox(collectors.wallTerracotta, 0.56, 2.06, 0.56, x0 + dx * tp, 1.03, z0 + dz * tp);
      }
    };

    for (let s = 0; s < segs; s++) {
      const mx = x0 + dx * ((s + 0.5) / segs);
      const mz = z0 + dz * ((s + 0.5) / segs);
      if (isSegmentClear(mx, mz)) {
        if (runStart < 0) runStart = s;
      } else if (runStart >= 0) {
        flushRun(runStart, s);
        runStart = -1;
      }
    }
    if (runStart >= 0) flushRun(runStart, segs);
  };

  const gateHalf = 5.6;
  // Front (+Z) wall with centered entrance gate opening
  addWallEdge(-hw, hd, -gateHalf, hd);
  addWallEdge(gateHalf, hd, hw, hd);
  // Rear (-Z), West (-X), East (+X) walls
  addWallEdge(-hw, -hd, hw, -hd);
  addWallEdge(-hw, -hd, -hw, hd);
  addWallEdge(hw, -hd, hw, hd);

  // 3. Signature Society Entrance Gate at (0, +hd) with Navy/Maroon Overhead Signboard!
  for (const sx of [-1, 1]) {
    const px = sx * gateHalf;
    pushLocalBox(collectors.wallCream, 1.25, 4.15, 1.25, px, 2.08, hd);
    pushLocalBox(collectors.wallTerracotta, 1.4, 0.65, 1.4, px, 0.33, hd);
    pushLocalBox(collectors.wallTerracotta, 1.48, 0.28, 1.48, px, 4.26, hd);
    pushLocalBox(collectors.gateGlobes, 0.34, 0.36, 0.34, px, 4.58, hd);
    // Open iron gate leaf
    pushLocalBox(collectors.gateIron, 2.35, 1.85, 0.1, sx * (gateHalf - 1.45), 1.02, hd - 0.18);
  }
  // Arch crossbeam & overhead signboard frame
  pushLocalBox(collectors.wallTerracotta, gateHalf * 2 + 1.5, 0.28, 0.8, 0, 4.25, hd);
  pushLocalBox(collectors.wallTerracotta, gateHalf * 2 + 1.5, 0.22, 0.8, 0, 5.68, hd);

  // Atlas-mapped double-sided society name signboard
  const signGeo = createAtlasSignBoardGeo(gateHalf * 2 + 0.4, 1.24, 0.44, signSlotIdx, atlasInfo.cols, atlasInfo.rows);
  signGeo.translate(0, 4.96, hd);
  signGeo.rotateY(rotY);
  signGeo.translate(cx, 0, cz);
  collectors.gateSigns.push(signGeo);
}

// ---------------------------------------------------------------------------
// 3. Distant Dwarka Horizon Skyline Ring (Sectors 6, 9, 11, 12, 19)
//    3 lean InstancedMesh batches (~172 7–10 storey CGHS silhouette blocks +
//    stepped parapet/mumty roof caps + companion L-wings) across r = 760..1180m
//    with subtle dotted warm night window lights!
// ---------------------------------------------------------------------------
function createHorizonSkylineMaterial() {
  const W = 256;
  const H = 256;
  const cols = 6;
  const rows = 8;
  const cellW = W / cols;
  const cellH = H / rows;
  const rand = mulberry32(609111219);

  const cMap = makeCanvas(W, H);
  const cEm = makeCanvas(W, H);

  if (cMap && cEm) {
    const ctx = cMap.getContext('2d');
    const em = cEm.getContext('2d');

    // Clean warm-white plaster base (tinted per-instance via instanceColor!)
    ctx.fillStyle = '#F2ECE2';
    ctx.fillRect(0, 0, W, H);
    em.fillStyle = '#000000';
    em.fillRect(0, 0, W, H);

    // Subtle vertical architectural shadow dividers
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = 'rgba(120, 105, 90, 0.14)';
      ctx.fillRect(c * cellW, 0, 3, H);
    }

    for (let r = 0; r < rows; r++) {
      const y0 = r * cellH;
      // Crisp horizontal floor slab band
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, y0, W, 4);
      ctx.fillStyle = 'rgba(42, 34, 28, 0.18)';
      ctx.fillRect(0, y0 + 4, W, 2);

      for (let c = 0; c < cols; c++) {
        const x0 = c * cellW;
        const wx = x0 + 7;
        const wy = y0 + 9;
        const ww = cellW - 14;
        const wh = cellH - 14;

        // Clean recessed slate-blue window bay
        ctx.fillStyle = '#384856';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = '#263440';
        ctx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);

        // Subtle dotted night apartment lights (34% lit, mostly warm tungsten/cream)
        if (rand() < 0.34) {
          const roll = rand();
          em.fillStyle = roll < 0.62 ? '#ffbe6b' : roll < 0.88 ? '#ffe2ad' : '#9ec8f5';
          em.globalAlpha = 0.45 + rand() * 0.45;
          em.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
          em.globalAlpha = 1;
        }
      }
    }
  }

  return new THREE.MeshStandardMaterial({
    name: 'DwarkaHorizonCGHS',
    color: '#FFFFFF',
    map: configureTexture(cMap, true, true),
    emissive: new THREE.Color('#FFFFFF'),
    emissiveMap: configureTexture(cEm, true, true),
    emissiveIntensity: 0.25,
    roughness: 0.86,
    metalness: 0.04,
  });
}

function buildDwarkaHorizonSkyline(osmData, curated, keptBuildingPolys) {
  const group = new THREE.Group();
  group.name = 'DwarkaHorizonSkylineRing';

  const rand = mulberry32(20261019);
  const angleGrid = 0.65;
  const metroPos = curated?.heroLandmarks?.metroStation?.center || [-18.9, 362.2];
  const bvCenter = curated?.heroLandmarks?.bharatVandanaEdge?.center || [35, 860];
  const bvRadius = (curated?.heroLandmarks?.bharatVandanaEdge?.radius ?? 240) - 10;
  const sportsCenter = [-230, -752];
  const sec11Center = [-810, -241.2];

  // Collect major road segments (secondary / secondary_link / tertiary) to avoid highway corridors
  const majorSegs = [];
  const roads = Array.isArray(osmData?.roads) ? osmData.roads : [];
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.type !== 'secondary' && r.type !== 'secondary_link' && r.type !== 'tertiary') continue;
    const pts = r.points;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k];
      const b = pts[k + 1];
      if (Math.hypot(a[0], a[1]) < 620 && Math.hypot(b[0], b[1]) < 620) continue;
      majorSegs.push([a[0], a[1], b[0], b[1]]);
    }
  }

  const distToSegSq = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    if (l2 < 1e-4) return (px - ax) * (px - ax) + (pz - az) * (pz - az);
    let t = ((px - ax) * dx + (pz - az) * dz) / l2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + t * dx;
    const cz = az + t * dz;
    return (px - cx) * (px - cx) + (pz - cz) * (pz - cz);
  };

  // Blue Line axis unit normal (corridor heading 0.65 rad from +X -> dir = (cos 0.65, sin 0.65))
  const blDirX = Math.cos(angleGrid);
  const blDirZ = Math.sin(angleGrid);

  const placed = [];
  const isClearForHorizonTower = (x, z) => {
    // Keep Blue Line viaduct corridor clear
    const rx = x - metroPos[0];
    const rz = z - metroPos[1];
    const perpBlueLine = Math.abs(-rx * blDirZ + rz * blDirX);
    if (perpBlueLine < 52) return false;

    // Keep Bharat Vandana Park central lotus rings, Sports Complex & Sec-11 Station clear
    if (Math.hypot(x - bvCenter[0], z - bvCenter[1]) < bvRadius) return false;
    if (Math.hypot(x - sportsCenter[0], z - sportsCenter[1]) < 105) return false;
    if (Math.hypot(x - sec11Center[0], z - sec11Center[1]) < 105) return false;

    // Keep major highway / sector divider road corridors clear
    for (let i = 0; i < majorSegs.length; i++) {
      const s = majorSegs[i];
      if (distToSegSq(x, z, s[0], s[1], s[2], s[3]) < 42 * 42) return false;
    }

    // Avoid existing OSM buildings (especially on NE/E/SE edges where OSM reaches r ~ 950m)
    for (let i = 0; i < keptBuildingPolys.length; i++) {
      const b = keptBuildingPolys[i].bounds;
      if (Math.hypot(x - b.cx, z - b.cz) < 54) return false;
    }

    // Maintain organic Dwarka sector spacing between horizon towers
    for (let i = 0; i < placed.length; i++) {
      if (Math.hypot(x - placed[i].x, z - placed[i].z) < 46) return false;
    }
    return true;
  };

  // Generate ~172 well-distributed Dwarka Sector 6, 9, 11, 12, 19 skyline blocks around r = 760..1180m
  // (plus extra density in the sparse W/SW/S/NNW horizon wedges so every camera view has a lush urban skyline!)
  const ringSpecs = [
    { rMin: 765, rMax: 910, samples: 120 },
    { rMin: 915, rMax: 1060, samples: 145 },
    { rMin: 1065, rMax: 1185, samples: 135 },
  ];

  const targetCount = 172;
  for (const ring of ringSpecs) {
    for (let i = 0; i < ring.samples && placed.length < targetCount; i++) {
      const theta = ((i + rand() * 0.75) / ring.samples) * Math.PI * 2;
      const r = ring.rMin + rand() * (ring.rMax - ring.rMin);
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (!isClearForHorizonTower(x, z)) continue;

      const rotY = -angleGrid + (rand() < 0.45 ? Math.PI * 0.5 : 0);
      const w = 22 + rand() * 14;
      const d = 14 + rand() * 8;
      const floors = 7 + Math.floor(rand() * 4); // 7 to 10 storeys
      const h = floors * 3.15 + 1.2;
      placed.push({ x, z, rotY, w, d, h });
    }
  }

  // Fallback fill behind Bharat Vandana South horizon & W/SW wedges if under target
  for (let attempt = 0; attempt < 260 && placed.length < targetCount; attempt++) {
    const theta = rand() * Math.PI * 2;
    const r = 780 + rand() * 420;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    if (!isClearForHorizonTower(x, z)) continue;
    const rotY = -angleGrid + (rand() < 0.45 ? Math.PI * 0.5 : 0);
    const w = 22 + rand() * 14;
    const d = 14 + rand() * 8;
    const h = (7 + Math.floor(rand() * 4)) * 3.15 + 1.2;
    placed.push({ x, z, rotY, w, d, h });
  }

  const horizonMat = createHorizonSkylineMaterial();
  const capMat = new THREE.MeshStandardMaterial({
    name: 'DwarkaHorizonRoofCaps',
    color: '#FFFFFF',
    roughness: 0.88,
    metalness: 0.02,
  });

  // Authentic Dwarka cream / sandstone / travertine / dusty terracotta skyline palette
  const bodyPalette = ['#EDE6D8', '#E3D5BF', '#DDD4C3', '#DFC1AC', '#E6D9B8', '#D7C7B2'];
  const capPalette = ['#C26D54', '#D6C7B2', '#B5634B', '#DFD5C5'];

  // Batch 1: Main horizon CGHS tower bodies
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  const bodyInst = new THREE.InstancedMesh(bodyGeo, horizonMat, placed.length);
  bodyInst.name = 'DwarkaHorizonTowers';
  bodyInst.castShadow = false;
  bodyInst.receiveShadow = true;

  // Batch 2: Stepped parapet cornice + off-center stairhead mumty cap (24 tris/instance)
  const capRim = createBoxPart(1.04, 0.85, 1.04, 0, 0.42, 0);
  const capMumty = createBoxPart(0.28, 2.35, 0.34, 0.22, 1.55, -0.14);
  const capGeo = mergeGeometries([capRim, capMumty], false);
  capRim.dispose();
  capMumty.dispose();

  const capInst = new THREE.InstancedMesh(capGeo, capMat, placed.length);
  capInst.name = 'DwarkaHorizonRoofCaps';
  capInst.castShadow = false;
  capInst.receiveShadow = true;

  // Batch 3: Companion L-wing annexes for ~50% of horizon blocks so societies feel multi-winged
  const wingEntries = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < placed.length; i++) {
    const t = placed[i];
    const bodyCol = new THREE.Color(bodyPalette[Math.floor(rand() * bodyPalette.length)]);
    const capCol = new THREE.Color(capPalette[Math.floor(rand() * capPalette.length)]);

    dummy.position.set(t.x, t.h * 0.5, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.w, t.h, t.d);
    dummy.updateMatrix();
    bodyInst.setMatrixAt(i, dummy.matrix);
    bodyInst.setColorAt(i, bodyCol);

    dummy.position.set(t.x, t.h, t.z);
    dummy.rotation.set(0, t.rotY, 0);
    dummy.scale.set(t.w, 1.0, t.d);
    dummy.updateMatrix();
    capInst.setMatrixAt(i, dummy.matrix);
    capInst.setColorAt(i, capCol);

    // Add companion L-wing block on half the clusters
    if (i % 2 === 0) {
      const cosR = Math.cos(t.rotY);
      const sinR = Math.sin(t.rotY);
      const side = rand() < 0.5 ? 1 : -1;
      const lx = side * (t.w * 0.42);
      const lz = t.d * 0.65;
      const wx = t.x + lx * cosR + lz * sinR;
      const wz = t.z - lx * sinR + lz * cosR;
      const wh = Math.max(18.5, t.h - (2.8 + rand() * 3.2));
      wingEntries.push({
        x: wx,
        z: wz,
        rotY: t.rotY,
        w: t.d * 0.92,
        d: t.w * 0.58,
        h: wh,
        color: bodyCol,
      });
    }
  }

  bodyInst.instanceMatrix.needsUpdate = true;
  if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  if (capInst.instanceColor) capInst.instanceColor.needsUpdate = true;
  group.add(bodyInst, capInst);

  if (wingEntries.length > 0) {
    const wingInst = new THREE.InstancedMesh(bodyGeo, horizonMat, wingEntries.length);
    wingInst.name = 'DwarkaHorizonWingAnnexes';
    wingInst.castShadow = false;
    wingInst.receiveShadow = true;
    for (let i = 0; i < wingEntries.length; i++) {
      const w = wingEntries[i];
      dummy.position.set(w.x, w.h * 0.5, w.z);
      dummy.rotation.set(0, w.rotY, 0);
      dummy.scale.set(w.w, w.h, w.d);
      dummy.updateMatrix();
      wingInst.setMatrixAt(i, dummy.matrix);
      wingInst.setColorAt(i, w.color);
    }
    wingInst.instanceMatrix.needsUpdate = true;
    if (wingInst.instanceColor) wingInst.instanceColor.needsUpdate = true;
    group.add(wingInst);
  }

  return {
    group,
    count: placed.length,
    wingsCount: wingEntries.length,
    update(night) {
      horizonMat.emissiveIntensity = night * 1.18;
    },
  };
}

// ---------------------------------------------------------------------------
// 4. Main Export: buildBuildings(osmData, ctx)
// ---------------------------------------------------------------------------
export function buildBuildings(osmData, ctx = {}) {
  const root = new THREE.Group();
  root.name = 'Sector10Buildings';

  const curated = ctx?.curated || {};
  const buildings = Array.isArray(osmData?.buildings) ? osmData.buildings : [];

  // Skip zones from curated_footprints.json & Sector 10 hero landmarks
  const skipIds = new Set(curated?.skipOsmBuildingIds || []);
  const heroSocCfg = curated?.heroLandmarks?.heroSociety || {
    center: [48, 226],
    angle: 0.65,
    width: 116,
    depth: 92,
    skipRadius: 62,
  };
  const heroSocCenter = heroSocCfg.center || [48, 226];
  const heroSocSkipR = heroSocCfg.skipRadius ?? 62;

  const METRO10_POS = curated?.heroLandmarks?.metroStation?.center || [-18.9, 362.2];
  const GOLOK_POS = curated?.heroLandmarks?.golokDham?.center || [-60.6, -213.8];
  const VENK_POS = curated?.heroLandmarks?.venkteshwaraSchool?.center || [57.1, -24.2];
  const centralMarketPlazas = Array.isArray(curated?.centralMarketPlazas) ? curated.centralMarketPlazas : [];
  const missingBlocks = Array.isArray(curated?.missingDistrictCentreBuildings)
    ? curated.missingDistrictCentreBuildings
    : [];
  const societyCompounds = Array.isArray(curated?.societyCompounds) ? curated.societyCompounds : [];

  // -------------------------------------------------------------------------
  // Shared Stylized Low-Poly Material Kit
  // -------------------------------------------------------------------------
  const cghsPalettes = [
    { name: 'CreamTerracotta', base: '#EDE6D8', trim: '#F4EFE4', accent: '#C26D54', reveal: '#DDD2BF', shadow: '#B5A894' },
    { name: 'SandstoneBeige', base: '#E4D8C4', trim: '#F1EAE0', accent: '#B87A62', reveal: '#CFC0A8', shadow: '#A8977E' },
    { name: 'WarmTravertine', base: '#DFD6C5', trim: '#EDE6D8', accent: '#A94D3E', reveal: '#C9BEA9', shadow: '#A39680' },
    { name: 'OchreCream', base: '#E4D3B6', trim: '#F2EADB', accent: '#C67B5A', reveal: '#CDB999', shadow: '#A89373' },
    { name: 'DustyTerracotta', base: '#DABAA4', trim: '#EFE8DC', accent: '#A85745', reveal: '#C2A089', shadow: '#9E7D68' },
  ];
  const cghsMaterials = cghsPalettes.map((p, idx) => createStylizedCGHSMaterial(p, 1101 + idx * 173));

  const officeMat = createStylizedCivicMaterial(
    { name: 'OfficeGlass', spandrel: '#DDD6C9', pier: '#E8E2D6', trim: '#C8BFA8', glassTop: '#4A7387', glassBot: '#294454', metalness: 0.45, litProb: 0.52 },
    4101
  );
  const hospitalMat = createStylizedCivicMaterial(
    { name: 'HospitalCivic', spandrel: '#ECEAE5', pier: '#F4F2EE', trim: '#C8B9AA', glassTop: '#5E859A', glassBot: '#395566', metalness: 0.3, litProb: 0.6 },
    4201
  );
  const institutionalMat = createStylizedCivicMaterial(
    { name: 'InstitutionalSandstone', spandrel: '#E3D5BF', pier: '#D6C3A8', trim: '#B86A50', glassTop: '#466173', glassBot: '#2A3E4C', metalness: 0.14, litProb: 0.35 },
    4301
  );

  const roofMat = createRoofConcreteMaterial();
  const parapetMat = new THREE.MeshStandardMaterial({
    name: 'StylizedParapet',
    color: '#DED5C4',
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const plinthMat = new THREE.MeshStandardMaterial({
    name: 'DarkBasaltPlinth',
    color: '#3F3D39',
    roughness: 0.88,
    metalness: 0.04,
  });
  const corniceMat = new THREE.MeshStandardMaterial({
    name: 'SandstoneCorniceLedge',
    color: '#EAE2D3',
    roughness: 0.82,
    metalness: 0.02,
  });
  const contactAOMat = createContactAOMaterial();

  const sharedMats = {
    lawnMat: new THREE.MeshStandardMaterial({
      name: 'SocietyCourtyardLawn',
      color: '#4B783B',
      roughness: 0.92,
      metalness: 0.0,
    }),
    apronMat: new THREE.MeshStandardMaterial({
      name: 'SocietyGateApron',
      color: '#B8B1A5',
      roughness: 0.9,
      metalness: 0.0,
    }),
    wallCreamMat: new THREE.MeshStandardMaterial({
      name: 'CompoundWallCream',
      color: '#EAE2D2',
      roughness: 0.88,
      metalness: 0.0,
    }),
    wallTerracottaMat: new THREE.MeshStandardMaterial({
      name: 'CompoundWallTerracotta',
      color: '#B96149',
      roughness: 0.82,
      metalness: 0.02,
    }),
    gateIronMat: new THREE.MeshStandardMaterial({
      name: 'CompoundGateIron',
      color: '#252B31',
      roughness: 0.48,
      metalness: 0.62,
    }),
    gateGlobeMat: new THREE.MeshStandardMaterial({
      name: 'CompoundGateGlobeLamp',
      color: '#FFF4DC',
      emissive: new THREE.Color('#FFBE62'),
      emissiveIntensity: 0.45,
      roughness: 0.24,
      metalness: 0.0,
    }),
    tankBlueMat: new THREE.MeshStandardMaterial({
      name: 'SintexTankBlue',
      color: '#1C62B0',
      roughness: 0.42,
      metalness: 0.05,
    }),
    tankBlackMat: new THREE.MeshStandardMaterial({
      name: 'SintexTankBlack',
      color: '#24282E',
      roughness: 0.46,
      metalness: 0.05,
    }),
  };

  // -------------------------------------------------------------------------
  // 1. Build FLAGSHIP IN-DEPTH HERO CGHS SOCIETY ANCHOR ([48, 226])
  // -------------------------------------------------------------------------
  const heroSocietyCtrl = buildHeroSocietyAnchor(heroSocCfg, sharedMats);
  root.add(heroSocietyCtrl.group);

  // -------------------------------------------------------------------------
  // Merged Geometry Collectors for All Real OSM Buildings + 5 Infill CGHS Blocks
  // -------------------------------------------------------------------------
  const wallBuckets = new Map();
  const getWallBucket = (mat) => {
    if (!wallBuckets.has(mat)) wallBuckets.set(mat, []);
    return wallBuckets.get(mat);
  };
  const roofGeos = [];
  const parapetAcc = createFlatAcc();
  const plinthAcc = createFlatAcc();
  const corniceAcc = createFlatAcc();
  const contactAOAcc = createFlatAcc();

  const tankBlueMatrices = [];
  const tankBlackMatrices = [];
  const mumtyMatrices = [];
  const mumtyColors = [];
  const solarMatrices = [];

  const dummy = new THREE.Object3D();
  const mumtyPalette = ['#EDE6D8', '#C26D54', '#E4D8C4', '#DFD6C5', '#B87A62'];
  const keptBuildingPolys = [];

  let osmBuiltCount = 0;
  let osmSkippedCount = 0;

  // Helper to emit a stylized low-poly building footprint into shared merged & instanced pools
  const emitStylizedBuilding = (pts, height, wallMat, tileW, tileH, category, rand, areaHint = null) => {
    const bounds = computeBounds2D(pts);
    const minDim = Math.min(bounds.width, bounds.depth);
    const area = areaHint ?? bounds.width * bounds.depth * 0.72;

    const { wallGeo, capGeo } = buildExtrudedParts(pts, height, tileW, tileH, 14.0, 0);
    getWallBucket(wallMat).push(wallGeo);
    roofGeos.push(capGeo);

    // Dark basalt plinth + Contact AO shadow skirt
    if (area > 125 && minDim > 5.2) {
      appendPerimeterBand(plinthAcc, pts, 0, 0.95, 0.2, 2.5, false);
      appendContactAOSkirt(contactAOAcc, pts, height >= 20 ? 2.0 : 1.45, 0.018, 2.8);
    }

    // Crisp 3D overhanging cornice + protruding floor-ledge band (catches raking Golden Hour sunlight!)
    if (area > 135 && minDim > 6.0 && height >= 9.5) {
      // Roofline overhanging crown cornice (outer overhang fascia; roof & parapet cap sits flush above)
      appendPerimeterBand(corniceAcc, pts, height - 0.36, height - 0.02, 0.34, 2.7, false);

      // Mid-tower horizontal floor ledge on tall 7+ storey CGHS towers (outer + sunlit top ledge)
      if (height >= 21.0) {
        const midY = Math.round((height * 0.5) / 3.2) * 3.2;
        appendPerimeterBand(corniceAcc, pts, midY - 0.16, midY + 0.16, 0.28, 2.9, true);
      }
    }

    // Crisp rooftop parapet rim (DoubleSide outer + coping = 4 tris/edge)
    if (area > 170 && minDim > 6.4) {
      appendParapet(parapetAcc, pts, height, 0.92, 0.28, 3.1);
    }

    // Rooftop details: Stairhead Mumty, Sintex Water Tanks & Solar Arrays
    if (area > 130 && minDim > 7.2) {
      const roofY = height;
      const cx = bounds.cx;
      const cz = bounds.cz;

      // Stairhead / Lift Mumty
      const mw = Math.min(bounds.width * 0.26, 4.8);
      const md = Math.min(bounds.depth * 0.26, 4.2);
      const mh = category === 'cghs' ? 2.6 + rand() * 0.7 : 2.1 + rand() * 0.5;
      const mx = cx + (rand() - 0.5) * bounds.width * 0.2;
      const mz = cz + (rand() - 0.5) * bounds.depth * 0.2;
      if (pointInPolygon(mx, mz, pts)) {
        dummy.position.set(mx, roofY + mh * 0.5, mz);
        dummy.rotation.set(0, -0.65, 0);
        dummy.scale.set(mw, mh, md);
        dummy.updateMatrix();
        mumtyMatrices.push(dummy.matrix.clone());
        mumtyColors.push(new THREE.Color(mumtyPalette[Math.floor(rand() * mumtyPalette.length)]));
      }

      // Iconic blue & black Sintex water tank clusters
      if (category === 'cghs' || rand() < 0.4) {
        const tankCount = Math.min(3, Math.max(1, Math.floor(area / 280)));
        const baseX = cx + (rand() - 0.5) * bounds.width * 0.28;
        const baseZ = cz + (rand() - 0.5) * bounds.depth * 0.28;
        for (let t = 0; t < tankCount; t++) {
          const ox = baseX + (t % 3) * 1.5 - 1.2;
          const oz = baseZ + Math.floor(t / 3) * 1.5 - 0.4;
          if (!pointInPolygon(ox, oz, pts)) continue;
          const tr = 0.56 + rand() * 0.16;
          const th = 1.25 + rand() * 0.28;
          dummy.position.set(ox, roofY + th * 0.5, oz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(tr, th, tr);
          dummy.updateMatrix();
          if (rand() < 0.65) {
            tankBlueMatrices.push(dummy.matrix.clone());
          } else {
            tankBlackMatrices.push(dummy.matrix.clone());
          }
        }
      }

      // Tilted rooftop solar panel arrays on ~45% of larger roofs
      if (area > 210 && rand() < 0.48) {
        const sx = cx + (rand() - 0.5) * bounds.width * 0.26;
        const sz = cz + (rand() - 0.5) * bounds.depth * 0.26;
        if (pointInPolygon(sx, sz, pts)) {
          dummy.position.set(sx, roofY + 0.72, sz);
          dummy.rotation.set(0.36, -0.65, 0);
          dummy.scale.set(3.4, 0.12, 2.2);
          dummy.updateMatrix();
          solarMatrices.push(dummy.matrix.clone());
        }
      }
    }
  };

  // -------------------------------------------------------------------------
  // 2. Process ALL Real OSM Buildings (With Strict Zero-Overlap Filtering)
  // -------------------------------------------------------------------------
  const heroSocAngle = heroSocCfg.angle ?? 0.65;
  const heroSocHalfW = (heroSocCfg.width ?? 116) * 0.5 + 14;
  const heroSocHalfD = (heroSocCfg.depth ?? 92) * 0.5 + 14;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    if (skipIds.has(b.id)) {
      osmSkippedCount++;
      continue;
    }

    const pts = cleanPolygon(b.points);
    if (!pts) {
      osmSkippedCount++;
      continue;
    }

    const bounds = computeBounds2D(pts);
    const cx = bounds.cx;
    const cz = bounds.cz;
    const type = b.type || 'yes';
    const nameL = (b.name || '').toLowerCase();

    // Check Hero Society rotated compound footprint + entrance camera foreground sightline
    const [hlx, hlz] = worldToLocalXZ(heroSocCenter[0], heroSocCenter[1], heroSocAngle, cx, cz);
    const insideHeroCompoundOrBuffer = Math.abs(hlx) <= heroSocHalfW && Math.abs(hlz) <= heroSocHalfD;
    const blocksHeroEntranceSightline = cx >= -24 && cx <= 14 && cz >= 255 && cz <= 302;

    // Strict overlap skips
    if (
      (type === 'train_station' && Math.hypot(cx - METRO10_POS[0], cz - METRO10_POS[1]) < 120) ||
      Math.hypot(cx - heroSocCenter[0], cz - heroSocCenter[1]) < heroSocSkipR ||
      insideHeroCompoundOrBuffer ||
      blocksHeroEntranceSightline ||
      Math.hypot(cx - METRO10_POS[0], cz - METRO10_POS[1]) < 58 ||
      Math.hypot(cx - GOLOK_POS[0], cz - GOLOK_POS[1]) < 30 ||
      Math.hypot(cx - VENK_POS[0], cz - VENK_POS[1]) < 40
    ) {
      osmSkippedCount++;
      continue;
    }

    let nearCuratedOverlay = false;
    for (let p = 0; p < centralMarketPlazas.length; p++) {
      const pl = centralMarketPlazas[p];
      if (Math.hypot(cx - pl.center[0], cz - pl.center[1]) < 22) {
        nearCuratedOverlay = true;
        break;
      }
    }
    if (!nearCuratedOverlay) {
      for (let m = 0; m < missingBlocks.length; m++) {
        const mb = missingBlocks[m];
        const [lx, lz] = worldToLocalXZ(mb.center[0], mb.center[1], mb.angle ?? 0.65, cx, cz);
        if (Math.abs(lx) <= mb.w * 0.54 && Math.abs(lz) <= mb.d * 0.54) {
          nearCuratedOverlay = true;
          break;
        }
      }
    }
    if (nearCuratedOverlay) {
      osmSkippedCount++;
      continue;
    }

    keptBuildingPolys.push({ pts, bounds });

    const rand = mulberry32(hashId(b.id, i));
    const minDim = Math.min(bounds.width, bounds.depth);

    // Authentic heights (guard tiny polygon artifacts)
    let height = Math.max(4.5, Number(b.height) || (b.levels ? b.levels * 3.2 : 12.8));
    if (b.area < 60 || minDim < 4.0) {
      height = Math.min(height, 6.4);
    }

    // Classify remaining OSM fabric cleanly into stylized diorama materials
    const isHospital = type === 'hospital' || nameL.includes('hospital');
    const isOffice = type === 'office';
    const isInstitutional =
      type === 'sports_hall' ||
      nameL.includes('school') ||
      nameL.includes('institute') ||
      nameL.includes('academy') ||
      nameL.includes('college');

    let wallMat;
    let tileW = 16.0;
    let tileH = 12.8;
    let category = 'cghs';

    if (isHospital) {
      wallMat = hospitalMat;
      tileW = 20.0;
      tileH = 14.4;
      category = 'hospital';
    } else if (isOffice) {
      wallMat = officeMat;
      tileW = 18.0;
      tileH = 14.4;
      category = 'office';
    } else if (isInstitutional) {
      wallMat = institutionalMat;
      tileW = 16.0;
      tileH = 12.0;
      category = 'institutional';
    } else {
      // If inside a named societyCompound, adopt its consistent society palette!
      let palIdx = Math.floor(rand() * cghsMaterials.length);
      for (let s = 0; s < societyCompounds.length; s++) {
        const sc = societyCompounds[s];
        const [lx, lz] = worldToLocalXZ(sc.center[0], sc.center[1], sc.angle ?? 0.65, cx, cz);
        if (Math.abs(lx) <= sc.w * 0.55 && Math.abs(lz) <= sc.d * 0.55) {
          palIdx = (sc.palette ?? s) % cghsMaterials.length;
          break;
        }
      }
      wallMat = cghsMaterials[palIdx];
      category = 'cghs';
    }

    emitStylizedBuilding(pts, height, wallMat, tileW, tileH, category, rand, b.area);
    osmBuiltCount++;
  }

  // -------------------------------------------------------------------------
  // 3. Fill EVERY Empty Residential Gap:
  //    A) 12 Society Compounds (Perimeter Walls + Overhead Signboard Gates + Courtyard Lawns)
  //    B) 5 Missing SW/West CGHS Blocks (4-Tower L/U-Shaped Modular CGHS Compounds!)
  // -------------------------------------------------------------------------
  const missingCghsBlocks = missingBlocks.filter((m) => m.style === 'cghs');
  const signAtlasEntries = [];
  for (const sc of societyCompounds) {
    signAtlasEntries.push({
      title: sc.name,
      subtitle: `${sc.plot || 'CGHS'}, SECTOR 10 DWARKA`,
    });
  }
  const missingNames = [
    { title: 'SHAKTI KUNJ CGHS', subtitle: 'SECTOR 10 WEST, DWARKA' },
    { title: 'NAV SANSAD VIHAR', subtitle: 'SECTOR 19 BORDER, DWARKA' },
    { title: 'GOKUL DHAM CGHS', subtitle: 'SECTOR 19 WEST, DWARKA' },
    { title: 'VANDANA APARTMENTS', subtitle: 'SECTOR 19 SOUTH, DWARKA' },
    { title: 'PALM COURT CGHS', subtitle: 'SECTOR 19 SOUTH, DWARKA' },
  ];
  for (let m = 0; m < missingCghsBlocks.length; m++) {
    signAtlasEntries.push(missingNames[m] || { title: missingCghsBlocks[m].name, subtitle: 'DWARKA, NEW DELHI' });
  }

  const atlasInfo = createSocietySignAtlasMaterial(signAtlasEntries);

  const compoundCollectors = {
    lawns: [],
    aprons: [],
    wallCream: [],
    wallTerracotta: [],
    gateIron: [],
    gateGlobes: [],
    gateSigns: [],
  };

  // A) All 12 curated societyCompounds
  for (let s = 0; s < societyCompounds.length; s++) {
    appendCompoundEnclosure(societyCompounds[s], s, atlasInfo, compoundCollectors, keptBuildingPolys);
  }

  // B) All 5 missing SW/West CGHS blocks -> 4-tower L/U-shaped modular low-poly CGHS compounds!
  let infillTowersBuilt = 0;
  for (let m = 0; m < missingCghsBlocks.length; m++) {
    const mb = missingCghsBlocks[m];
    const rand = mulberry32(9001 + m * 313);
    const cx = mb.center[0];
    const cz = mb.center[1];
    const angle = mb.angle ?? 0.65;
    const compW = mb.w;
    const compD = mb.d;
    const baseH = mb.h || 24.5;
    const wallMat = cghsMaterials[m % cghsMaterials.length];

    // Compound perimeter wall, entrance gate, signboard & inner green courtyard lawn
    appendCompoundEnclosure(
      { center: [cx, cz], w: compW, d: compD, angle },
      societyCompounds.length + m,
      atlasInfo,
      compoundCollectors,
      null
    );

    // 4-Tower U/L-Shaped Courtyard Composition matching our exact Sector 10 architectural kit
    const tW = Math.max(12, compW * 0.34);
    const tD = Math.max(10.5, compD * 0.25);
    const sideW = Math.max(10.5, compW * 0.22);
    const sideD = Math.max(15, compD * 0.42);
    const padX = compW * 0.5 - 3.6;
    const padZ = compD * 0.5 - 3.6;

    const towerDefs = [
      // Rear-left & Rear-right towers (forming U back)
      { lx: -padX + tW * 0.5, lz: -padZ + tD * 0.5, w: tW, d: tD, h: baseH },
      { lx: padX - tW * 0.5, lz: -padZ + tD * 0.5, w: tW, d: tD, h: baseH - 1.6 },
      // West & East flanking wings opening toward the front entrance gate (+Z)
      { lx: -padX + sideW * 0.5, lz: 3.5, w: sideW, d: sideD, h: baseH - 3.2 },
      { lx: padX - sideW * 0.5, lz: 3.5, w: sideW, d: sideD, h: baseH - 1.6 },
    ];

    for (const td of towerDefs) {
      const tPts = makeRotatedRectPolygon(cx, cz, angle, td.lx, td.lz, td.w, td.d);
      if (!tPts) continue;
      emitStylizedBuilding(tPts, td.h, wallMat, 16.0, 12.8, 'cghs', rand, td.w * td.d);
      infillTowersBuilt++;
    }
  }

  // -------------------------------------------------------------------------
  // 4. Distant Dwarka Horizon Skyline Ring (Sectors 6, 9, 11, 12, 19)
  // -------------------------------------------------------------------------
  const horizonCtrl = buildDwarkaHorizonSkyline(osmData, curated, keptBuildingPolys);
  root.add(horizonCtrl.group);

  // -------------------------------------------------------------------------
  // Merge All Static Geometries into Ultra-Tight Draw Calls
  // -------------------------------------------------------------------------
  const addMergedStatic = (name, geos, mat, castShadow = true, renderOrder = 0) => {
    if (!geos || geos.length === 0) return null;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return null;
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    if (renderOrder) mesh.renderOrder = renderOrder;
    root.add(mesh);
    return mesh;
  };

  const addAccMesh = (name, acc, mat, castShadow = true, renderOrder = 0) => {
    const geo = finalizeFlatAcc(acc);
    if (!geo) return null;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    if (renderOrder) mesh.renderOrder = renderOrder;
    root.add(mesh);
    return mesh;
  };

  for (const [mat, geos] of wallBuckets.entries()) {
    addMergedStatic(`BuildingsWall_${mat.name}`, geos, mat, true);
  }
  addMergedStatic('BuildingsRoofs', roofGeos, roofMat, true);
  addAccMesh('BuildingsParapets', parapetAcc, parapetMat, true);
  addAccMesh('BuildingsPlinths', plinthAcc, plinthMat, true);
  addAccMesh('BuildingsCornices', corniceAcc, corniceMat, true);
  addAccMesh('BuildingsContactAO', contactAOAcc, contactAOMat, false, 1);

  // Merged Society Compounds (Walls, Lawns, Gates, Atlas Signboards -> only 7 draw calls total!)
  addMergedStatic('SocietyCompoundLawns', compoundCollectors.lawns, sharedMats.lawnMat, false);
  addMergedStatic('SocietyCompoundAprons', compoundCollectors.aprons, sharedMats.apronMat, false);
  addMergedStatic('SocietyCompoundWallsCream', compoundCollectors.wallCream, sharedMats.wallCreamMat, true);
  addMergedStatic('SocietyCompoundWallsTerracotta', compoundCollectors.wallTerracotta, sharedMats.wallTerracottaMat, true);
  addMergedStatic('SocietyCompoundGateIron', compoundCollectors.gateIron, sharedMats.gateIronMat, true);
  addMergedStatic('SocietyCompoundGateGlobes', compoundCollectors.gateGlobes, sharedMats.gateGlobeMat, false);
  addMergedStatic('SocietyCompoundSignboards', compoundCollectors.gateSigns, atlasInfo.mat, true);

  // -------------------------------------------------------------------------
  // Instanced Rooftop Details (Sintex Water Tanks, Stairhead Mumties, Solar Arrays)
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

  // Crisp 6-sided Sintex tank cylinder (open bottom + closed top = 18 tris per tank)
  const tankGeo = createSintexTankGeometry();
  addInstanced('RooftopSintexTanksBlue', tankGeo, sharedMats.tankBlueMat, tankBlueMatrices);
  addInstanced('RooftopSintexTanksBlack', tankGeo, sharedMats.tankBlackMat, tankBlackMatrices);
  addInstanced(
    'RooftopMumties',
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ name: 'MumtyStucco', color: '#FFFFFF', roughness: 0.88, metalness: 0.0 }),
    mumtyMatrices,
    mumtyColors
  );
  addInstanced(
    'RooftopSolarPanels',
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      name: 'RooftopSolar',
      color: '#1C304D',
      roughness: 0.22,
      metalness: 0.72,
      envMapIntensity: 1.55,
    }),
    solarMatrices,
    null,
    false
  );

  root.userData = {
    osmBuiltCount,
    osmSkippedCount,
    societyCompoundsCount: societyCompounds.length,
    missingCghsCompoundsCount: missingCghsBlocks.length,
    infillTowersBuilt,
    heroSocietyWings: 4,
    horizonTowersCount: horizonCtrl.count,
    horizonWingsCount: horizonCtrl.wingsCount,
  };

  // -------------------------------------------------------------------------
  // Dynamic Dusk / Night Lighting & Hero Gate Animation Update
  // -------------------------------------------------------------------------
  function update(_dt, elapsed, lightingState) {
    const night = lightingState?.nightAmount ?? 0.35;

    // CGHS society warm/cream/cool lit apartment windows
    for (let i = 0; i < cghsMaterials.length; i++) {
      const twinkle = 0.96 + 0.04 * Math.sin(elapsed * 0.42 + i * 1.6);
      cghsMaterials[i].emissiveIntensity = night * 1.58 * twinkle;
    }

    // Remaining non-CGHS civic buildings
    officeMat.emissiveIntensity = night * 1.25;
    hospitalMat.emissiveIntensity = night * 1.38;
    institutionalMat.emissiveIntensity = night * 1.0;

    // Society entrance gate warm globe lamps & backlit overhead signboards
    sharedMats.gateGlobeMat.emissiveIntensity = 0.18 + night * 2.35;
    atlasInfo.mat.emissiveIntensity = 0.14 + night * 1.32;

    // Distant Dwarka Horizon Skyline Ring subtle night window glow
    horizonCtrl.update(night);

    // Hero CGHS Society Anchor dynamic window glow, bollard lamps, sign & boom barrier
    heroSocietyCtrl.update(elapsed, night);
  }

  return { group: root, update };
}
