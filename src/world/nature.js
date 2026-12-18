import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Seeded PRNG (mulberry32) for deterministic placement across Sector 10.
 */
function createRng(seed = 110075) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Convert [x, z] OSM polygon points into a closed, CCW THREE.Shape in (x, -z) space.
 * Rotating the resulting geometry by -Math.PI/2 around X maps:
 *   (x, -z, 0) -> (x, 0, z)   and   +extrudeZ -> +y Up
 * with upward-facing normals and zero Z mirroring.
 */
function makeShape(points) {
  if (!Array.isArray(points) || points.length < 3) return null;
  const pts = [];
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    if (i > 0) {
      const [px, pz] = points[i - 1];
      if (Math.hypot(x - px, z - pz) < 0.05) continue;
    }
    pts.push(new THREE.Vector2(x, -z));
  }
  // Drop duplicated closing point if present
  if (pts.length >= 2 && pts[0].distanceTo(pts[pts.length - 1]) < 0.05) {
    pts.pop();
  }
  if (pts.length < 3) return null;

  // Ensure CCW winding for upward normals after rotateX(-PI/2)
  if (THREE.ShapeUtils.isClockWise(pts)) {
    pts.reverse();
  }
  const shape = new THREE.Shape(pts);
  return shape;
}

/**
 * Clean open/closed polygon ring in [x, z] without duplicated closing point.
 */
function cleanRing(points) {
  const out = [];
  if (!Array.isArray(points)) return out;
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    if (out.length > 0) {
      const [px, pz] = out[out.length - 1];
      if (Math.hypot(x - px, z - pz) < 0.05) continue;
    }
    out.push([x, z]);
  }
  if (out.length >= 2) {
    const [fx, fz] = out[0];
    const [lx, lz] = out[out.length - 1];
    if (Math.hypot(fx - lx, fz - lz) < 0.05) out.pop();
  }
  return out;
}

/**
 * Signed area in [x, z] space.
 */
function polygonArea(ring) {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [x1, z1] = ring[i];
    const [x2, z2] = ring[(i + 1) % n];
    a += x1 * z2 - x2 * z1;
  }
  return a * 0.5;
}

function polygonBounds(ring) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ, w: maxX - minX, h: maxZ - minZ };
}

function polygonCentroid(ring) {
  let cx = 0, cz = 0;
  const n = ring.length;
  if (!n) return [0, 0];
  for (let i = 0; i < n; i++) {
    cx += ring[i][0];
    cz += ring[i][1];
  }
  return [cx / n, cz / n];
}

function pointInPolygon(x, z, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], zi = ring[i][1];
    const xj = ring[j][0], zj = ring[j][1];
    const intersect = (zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distSqToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) {
    const ex = px - ax, ez = pz - az;
    return ex * ex + ez * ez;
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = ax + t * dx;
  const cz = az + t * dz;
  const ex = px - cx, ez = pz - cz;
  return ex * ex + ez * ez;
}

function minDistToPolygonEdge(px, pz, ring) {
  let best = Infinity;
  for (let i = 0, n = ring.length; i < n; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % n];
    const d2 = distSqToSegment(px, pz, ax, az, bx, bz);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

/**
 * Simple mitered inward offset of a polygon ring in [x, z] space.
 * Returns null if polygon degenerates.
 */
function insetPolygon(ring, inset) {
  const n = ring.length;
  if (n < 3) return null;
  const area = polygonArea(ring);
  const sign = area >= 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = ring[(i - 1 + n) % n];
    const curr = ring[i];
    const next = ring[(i + 1) % n];

    const e1x = curr[0] - prev[0], e1z = curr[1] - prev[1];
    const e2x = next[0] - curr[0], e2z = next[1] - curr[1];
    const l1 = Math.hypot(e1x, e1z) || 1;
    const l2 = Math.hypot(e2x, e2z) || 1;

    // Inward normals depending on winding sign
    const n1x = (-e1z / l1) * sign, n1z = (e1x / l1) * sign;
    const n2x = (-e2z / l2) * sign, n2z = (e2x / l2) * sign;

    let bx = n1x + n2x;
    let bz = n1z + n2z;
    const bl = Math.hypot(bx, bz);
    if (bl < 1e-4) {
      out.push([curr[0] + n1x * inset, curr[1] + n1z * inset]);
    } else {
      bx /= bl;
      bz /= bl;
      const dot = Math.max(0.42, bx * n1x + bz * n1z);
      const dist = Math.min(inset / dot, inset * 2.4);
      out.push([curr[0] + bx * dist, curr[1] + bz * dist]);
    }
  }
  // Sanity check that inset polygon kept same winding sign and reasonable area
  const newArea = polygonArea(out);
  if (newArea * sign <= Math.abs(area) * 0.12) return null;
  return out;
}

/**
 * Spatial hash grid for fast road segment & building clearance queries.
 */
function buildClearanceIndex(osmData) {
  const CELL = 40;
  const keyOf = (cx, cz) => `${cx},${cz}`;

  // 1. Road segments
  const roadBuckets = new Map();
  const roads = Array.isArray(osmData?.roads) ? osmData.roads : [];
  for (const r of roads) {
    const pts = r.points;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    const halfW = (r.width || 6) * 0.5;
    const pad = halfW + 10;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const seg = { ax, az, bx, bz, halfW };
      const minCX = Math.floor((Math.min(ax, bx) - pad) / CELL);
      const maxCX = Math.floor((Math.max(ax, bx) + pad) / CELL);
      const minCZ = Math.floor((Math.min(az, bz) - pad) / CELL);
      const maxCZ = Math.floor((Math.max(az, bz) + pad) / CELL);
      for (let cx = minCX; cx <= maxCX; cx++) {
        for (let cz = minCZ; cz <= maxCZ; cz++) {
          const k = keyOf(cx, cz);
          let arr = roadBuckets.get(k);
          if (!arr) {
            arr = [];
            roadBuckets.set(k, arr);
          }
          arr.push(seg);
        }
      }
    }
  }

  // 2. Building footprints
  const bldgBuckets = new Map();
  const buildings = Array.isArray(osmData?.buildings) ? osmData.buildings : [];
  for (const b of buildings) {
    const ring = cleanRing(b.points);
    if (ring.length < 3) continue;
    const bb = polygonBounds(ring);
    const pad = 8;
    const entry = { ring, bb };
    const minCX = Math.floor((bb.minX - pad) / CELL);
    const maxCX = Math.floor((bb.maxX + pad) / CELL);
    const minCZ = Math.floor((bb.minZ - pad) / CELL);
    const maxCZ = Math.floor((bb.maxZ + pad) / CELL);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const k = keyOf(cx, cz);
        let arr = bldgBuckets.get(k);
        if (!arr) {
          arr = [];
          bldgBuckets.set(k, arr);
        }
        arr.push(entry);
      }
    }
  }

  // 3. No-tree park sub-zones (sports courts, parking, marketplace)
  const blockedZones = [];
  const parks = Array.isArray(osmData?.parks) ? osmData.parks : [];
  for (const p of parks) {
    const kind = p.kind || '';
    if (kind === 'sports' || kind === 'parking' || kind === 'marketplace') {
      const ring = cleanRing(p.points);
      if (ring.length < 3) continue;
      // Keep the outer edge of huge sports complexes plantable, block actual courts and smaller lots
      const area = p.area || Math.abs(polygonArea(ring));
      if (kind === 'sports' && area > 20000) continue;
      blockedZones.push({ ring, bb: polygonBounds(ring), margin: kind === 'sports' ? 2.8 : 2.2 });
    }
  }

  // 4. Metro track polylines
  const metroSegs = [];
  const tracks = osmData?.metro?.tracks || [];
  for (const tr of tracks) {
    const pts = tr.points;
    if (!Array.isArray(pts)) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      metroSegs.push({
        ax: pts[i][0],
        az: pts[i][1],
        bx: pts[i + 1][0],
        bz: pts[i + 1][1],
      });
    }
  }

  function isNearRoad(x, z, extraMargin = 2.6) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const arr = roadBuckets.get(keyOf(cx, cz));
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      const req = s.halfW + extraMargin;
      if (distSqToSegment(x, z, s.ax, s.az, s.bx, s.bz) < req * req) return true;
    }
    return false;
  }

  function isNearBuilding(x, z, margin = 3.8) {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    const arr = bldgBuckets.get(keyOf(cx, cz));
    if (!arr) return false;
    for (let i = 0; i < arr.length; i++) {
      const b = arr[i];
      if (
        x < b.bb.minX - margin ||
        x > b.bb.maxX + margin ||
        z < b.bb.minZ - margin ||
        z > b.bb.maxZ + margin
      ) {
        continue;
      }
      if (pointInPolygon(x, z, b.ring)) return true;
      if (margin > 0 && minDistToPolygonEdge(x, z, b.ring) < margin) return true;
    }
    return false;
  }

  function isInBlockedZone(x, z) {
    for (let i = 0; i < blockedZones.length; i++) {
      const z0 = blockedZones[i];
      const m = z0.margin;
      if (
        x < z0.bb.minX - m ||
        x > z0.bb.maxX + m ||
        z < z0.bb.minZ - m ||
        z > z0.bb.maxZ + m
      ) {
        continue;
      }
      if (pointInPolygon(x, z, z0.ring)) return true;
      if (minDistToPolygonEdge(x, z, z0.ring) < m) return true;
    }
    return false;
  }

  function isNearMetro(x, z, clearance = 14.5) {
    const c2 = clearance * clearance;
    for (let i = 0; i < metroSegs.length; i++) {
      const s = metroSegs[i];
      if (distSqToSegment(x, z, s.ax, s.az, s.bx, s.bz) < c2) return true;
    }
    return false;
  }

  // Metro station Dwarka Sector 10 hero box clearance
  const stations = osmData?.metro?.stations || [];
  const stationClear = [];
  for (const st of stations) {
    if (st.kind === 'station_node' && st.pos) {
      stationClear.push({ x: st.pos[0], z: st.pos[1], r: 34 });
    } else if (st.kind === 'entrance' && st.pos) {
      stationClear.push({ x: st.pos[0], z: st.pos[1], r: 10 });
    }
  }

  function isNearStation(x, z) {
    for (let i = 0; i < stationClear.length; i++) {
      const s = stationClear[i];
      const dx = x - s.x, dz = z - s.z;
      if (dx * dx + dz * dz < s.r * s.r) return true;
    }
    return false;
  }

  // Tree spacing grid to prevent trunks overlapping awkwardly
  const TREE_CELL = 10;
  const treeGrid = new Map();
  function canPlaceTree(x, z, minSpacing) {
    const cx = Math.floor(x / TREE_CELL);
    const cz = Math.floor(z / TREE_CELL);
    const s2 = minSpacing * minSpacing;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const arr = treeGrid.get(keyOf(cx + ox, cz + oz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const t = arr[i];
          const dx = x - t[0], dz = z - t[1];
          if (dx * dx + dz * dz < s2) return false;
        }
      }
    }
    return true;
  }
  function registerTree(x, z) {
    const k = keyOf(Math.floor(x / TREE_CELL), Math.floor(z / TREE_CELL));
    let arr = treeGrid.get(k);
    if (!arr) {
      arr = [];
      treeGrid.set(k, arr);
    }
    arr.push([x, z]);
  }

  return {
    isNearRoad,
    isNearBuilding,
    isInBlockedZone,
    isNearMetro,
    isNearStation,
    canPlaceTree,
    registerTree,
  };
}

/**
 * Procedural CanvasTexture generators.
 */
function createGrassTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(4041);

  // Warm sunlit Delhi olive-emerald grass base (never neon green)
  ctx.fillStyle = '#5c783b';
  ctx.fillRect(0, 0, size, size);

  // Subtle diagonal mowing stripes
  for (let i = -size; i < size * 2; i += 48) {
    ctx.fillStyle = i % 96 === 0 ? 'rgba(130, 158, 82, 0.085)' : 'rgba(48, 68, 30, 0.065)';
    ctx.save();
    ctx.translate(i, 0);
    ctx.rotate(Math.PI / 10);
    ctx.fillRect(0, -size, 24, size * 3);
    ctx.restore();
  }

  // Soft dappled warm/cool turf patches
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 8 + rng() * 34;
    const warm = rng() > 0.45;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (warm) {
      grad.addColorStop(0, `rgba(116, 138, 64, ${0.06 + rng() * 0.07})`);
    } else {
      grad.addColorStop(0, `rgba(52, 76, 36, ${0.06 + rng() * 0.07})`);
    }
    grad.addColorStop(1, 'rgba(92, 120, 59, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine blades & tiny sunlit soil specks
  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const c = rng();
    if (c < 0.45) ctx.fillStyle = 'rgba(72, 98, 42, 0.35)';
    else if (c < 0.85) ctx.fillStyle = 'rgba(128, 150, 74, 0.32)';
    else ctx.fillStyle = 'rgba(146, 128, 86, 0.24)'; // subtle dry Delhi grass fleck
    ctx.fillRect(x, y, 1.5, 2.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.032, 0.032);
  tex.anisotropy = 4;
  return tex;
}

function createTrackTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(9123);

  ctx.fillStyle = '#a87059';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle =
      rng() > 0.5 ? 'rgba(205, 160, 134, 0.16)' : 'rgba(110, 62, 46, 0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle concrete paver grid
  ctx.strokeStyle = 'rgba(85, 52, 40, 0.16)';
  ctx.lineWidth = 1;
  for (let y = 0; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  for (let x = 0; x < size; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.18, 0.18);
  tex.anisotropy = 4;
  return tex;
}

function createPlazaPaverTexture(baseHex = '#b5a38d', altHex = '#9e705c', lineAlpha = 0.22) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(7711);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  const step = 32;
  for (let y = 0; y < size; y += step) {
    const off = (y / step) % 2 === 0 ? 0 : step / 2;
    for (let x = -step; x < size + step; x += step) {
      if (rng() < 0.36) {
        ctx.fillStyle = altHex;
        ctx.globalAlpha = 0.32 + rng() * 0.25;
        ctx.fillRect(x + off + 1, y + 1, step - 2, step - 2);
      }
    }
  }
  ctx.globalAlpha = 1.0;

  ctx.strokeStyle = `rgba(60, 52, 46, ${lineAlpha})`;
  ctx.lineWidth = 1.5;
  for (let y = 0; y < size; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
    const off = (y / step) % 2 === 0 ? 0 : step / 2;
    for (let x = -step; x < size + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x + off, y);
      ctx.lineTo(x + off, y + step);
      ctx.stroke();
    }
  }

  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.08)' : 'rgba(40,35,30,0.08)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.16, 0.16);
  tex.anisotropy = 4;
  return tex;
}

function createParkingTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rng = createRng(5150);

  ctx.fillStyle = '#5c5e61';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(220,220,215,0.06)' : 'rgba(30,32,34,0.08)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  // Painted parking bay stripes
  ctx.strokeStyle = 'rgba(226, 224, 215, 0.45)';
  ctx.lineWidth = 3;
  for (let x = 0; x < size; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 108);
    ctx.moveTo(x, 148);
    ctx.lineTo(x, 244);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.08, 0.08);
  tex.anisotropy = 4;
  return tex;
}

function createCourtTexture(variant = 'blue') {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Apron
  ctx.fillStyle = variant === 'blue' ? '#9e5443' : '#4a6e4c';
  ctx.fillRect(0, 0, w, h);

  // Inner acrylic playing court
  const padX = 52;
  const padY = 28;
  ctx.fillStyle = variant === 'blue' ? '#2c618e' : '#b25d45';
  ctx.fillRect(padX, padY, w - padX * 2, h - padY * 2);

  // Subtle surface grain
  const rng = createRng(variant === 'blue' ? 303 : 606);
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(rng() * w, rng() * h, 2, 2);
  }

  // Crisp white court lines
  ctx.strokeStyle = 'rgba(245, 244, 240, 0.92)';
  ctx.lineWidth = 4;
  ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);

  // Doubles sidelines
  const innerY = padY + 22;
  const innerH = h - (padY + 22) * 2;
  ctx.beginPath();
  ctx.moveTo(padX, innerY);
  ctx.lineTo(w - padX, innerY);
  ctx.moveTo(padX, h - innerY);
  ctx.lineTo(w - padX, h - innerY);
  ctx.stroke();

  // Center net line
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(w / 2, padY - 6);
  ctx.lineTo(w / 2, h - padY + 6);
  ctx.stroke();

  // Service lines
  ctx.lineWidth = 3.5;
  const svcOffset = 88;
  ctx.beginPath();
  ctx.moveTo(w / 2 - svcOffset, innerY);
  ctx.lineTo(w / 2 - svcOffset, h - innerY);
  ctx.moveTo(w / 2 + svcOffset, innerY);
  ctx.lineTo(w / 2 + svcOffset, h - innerY);
  ctx.moveTo(w / 2 - svcOffset, h / 2);
  ctx.lineTo(w / 2 + svcOffset, h / 2);
  ctx.stroke();

  // Center marks
  ctx.beginPath();
  ctx.moveTo(padX, h / 2);
  ctx.lineTo(padX + 10, h / 2);
  ctx.moveTo(w - padX, h / 2);
  ctx.lineTo(w - padX - 10, h / 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDustSpriteTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255, 244, 210, 1.0)');
  g.addColorStop(0.28, 'rgba(255, 218, 150, 0.72)');
  g.addColorStop(0.65, 'rgba(244, 178, 102, 0.18)');
  g.addColorStop(1.0, 'rgba(244, 178, 102, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Helper to create a jittered organic foliage lobe geometry (non-indexed for merging).
 */
function makeOrganicLobe(radius, detail, scaleX, scaleY, scaleZ, tx, ty, tz, seed = 1) {
  const safeDetail = Math.min(detail, 1);
  const g = new THREE.IcosahedronGeometry(radius, safeDetail);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Deterministic gentle organic wobble so canopies aren't smooth balls
    const n =
      Math.sin(x * 1.7 + seed * 3.1) *
      Math.cos(y * 1.9 + seed * 1.7) *
      Math.sin(z * 1.5 + seed * 2.3);
    const f = 1 + n * 0.16;
    pos.setXYZ(i, x * scaleX * f + tx, y * scaleY * f + ty, z * scaleZ * f + tz);
  }
  g.computeVertexNormals();
  return g.index ? g.toNonIndexed() : g;
}

/**
 * Helper to create a tapered trunk/branch segment (non-indexed for merging).
 */
function makeTrunkSeg(rTop, rBot, h, radialSegs, tx = 0, ty = 0, tz = 0, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, radialSegs, 1);
  if (rx !== 0) g.rotateX(rx);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(tx, ty, tz);
  g.computeVertexNormals();
  return g.index ? g.toNonIndexed() : g;
}

/**
 * Build 4 distinct authentic Delhi tree species geometries (trunk + canopy + optional blossoms).
 */
function buildTreeSpeciesGeometries() {
  // 1. NEEM — broad, airy layered spreading canopy (10–14m tall)
  const neemTrunk = mergeGeometries([
    makeTrunkSeg(0.26, 0.42, 4.6, 6, 0, 2.3, 0, 0.02, -0.02),
    makeTrunkSeg(0.14, 0.22, 3.0, 5, 0.7, 5.1, 0.3, 0.22, -0.52),
    makeTrunkSeg(0.13, 0.21, 2.9, 5, -0.75, 5.0, -0.25, -0.18, 0.56),
    makeTrunkSeg(0.12, 0.18, 2.6, 5, 0.1, 5.3, -0.8, -0.5, 0.08),
  ]);
  const neemCanopy = mergeGeometries([
    makeOrganicLobe(2.9, 1, 1.15, 0.68, 1.1, 0.0, 7.6, 0.0, 1.1),
    makeOrganicLobe(2.35, 0, 1.12, 0.62, 1.0, 2.0, 6.8, 0.7, 2.3),
    makeOrganicLobe(2.4, 0, 1.08, 0.65, 1.05, -2.05, 6.65, -0.55, 3.7),
    makeOrganicLobe(2.1, 0, 1.05, 0.6, 1.12, 0.3, 6.75, -1.95, 4.9),
    makeOrganicLobe(2.0, 0, 1.0, 0.58, 1.05, -0.4, 6.5, 1.9, 6.2),
    makeOrganicLobe(1.75, 0, 1.1, 0.62, 0.95, 0.45, 8.95, -0.2, 7.4),
  ]);

  // 2. ASHOKA — tall slender columnar conical spire (8–12m tall)
  const ashokaTrunk = mergeGeometries([
    makeTrunkSeg(0.14, 0.24, 3.2, 5, 0, 1.6, 0),
  ]);
  const ashokaCanopy = mergeGeometries([
    makeOrganicLobe(1.65, 1, 0.95, 1.25, 0.95, 0.0, 3.7, 0.0, 1.3),
    makeOrganicLobe(1.48, 0, 0.92, 1.22, 0.92, 0.08, 5.4, -0.05, 2.5),
    makeOrganicLobe(1.25, 0, 0.9, 1.2, 0.9, -0.06, 7.0, 0.06, 3.9),
    makeOrganicLobe(0.95, 0, 0.88, 1.25, 0.88, 0.02, 8.5, 0.0, 5.1),
    makeOrganicLobe(0.62, 0, 0.85, 1.35, 0.85, 0.0, 9.85, 0.0, 6.4),
  ]);

  // 3. GULMOHAR — flat umbrella-like feathery crown + coral/orange-red blossom clusters
  const gulmoharTrunk = mergeGeometries([
    makeTrunkSeg(0.22, 0.36, 3.8, 6, 0, 1.9, 0, 0.04, 0.03),
    makeTrunkSeg(0.11, 0.18, 2.9, 5, 1.05, 4.4, 0.25, 0.12, -0.78),
    makeTrunkSeg(0.11, 0.18, 2.8, 5, -1.0, 4.35, -0.35, -0.18, 0.76),
    makeTrunkSeg(0.1, 0.16, 2.5, 5, 0.15, 4.5, 0.95, 0.72, 0.1),
  ]);
  const gulmoharCanopy = mergeGeometries([
    makeOrganicLobe(2.8, 1, 1.35, 0.42, 1.3, 0.0, 6.1, 0.0, 2.1),
    makeOrganicLobe(2.2, 0, 1.25, 0.38, 1.18, 2.25, 5.65, 0.4, 3.4),
    makeOrganicLobe(2.25, 0, 1.22, 0.4, 1.15, -2.15, 5.7, -0.55, 4.8),
    makeOrganicLobe(1.95, 0, 1.2, 0.38, 1.18, 0.3, 5.8, 1.95, 5.9),
    makeOrganicLobe(1.9, 0, 1.15, 0.38, 1.12, -0.45, 5.85, -1.85, 7.2),
  ]);
  const gulmoharBlossoms = mergeGeometries([
    makeOrganicLobe(1.05, 0, 1.3, 0.42, 1.1, 1.4, 6.6, 0.5, 8.1),
    makeOrganicLobe(0.95, 0, 1.2, 0.38, 1.05, -1.6, 6.5, -0.4, 8.9),
    makeOrganicLobe(0.9, 0, 1.15, 0.4, 1.15, 0.15, 6.85, 1.15, 9.7),
    makeOrganicLobe(0.85, 0, 1.2, 0.36, 1.0, -0.35, 6.75, -1.35, 10.3),
    makeOrganicLobe(0.8, 0, 1.25, 0.36, 1.15, 0.25, 7.1, -0.1, 11.1),
  ]);

  // 4. PEEPAL / JAMUN — wide stately multi-lobed shade tree (12–16m tall)
  const peepalTrunk = mergeGeometries([
    makeTrunkSeg(0.32, 0.55, 4.8, 6, 0, 2.4, 0, -0.02, 0.02),
    makeTrunkSeg(0.18, 0.26, 3.1, 5, 0.85, 5.3, -0.35, -0.22, -0.58),
    makeTrunkSeg(0.17, 0.25, 3.0, 5, -0.82, 5.2, 0.42, 0.24, 0.56),
  ]);
  const peepalCanopy = mergeGeometries([
    makeOrganicLobe(3.15, 1, 1.15, 0.78, 1.12, 0.0, 8.1, 0.0, 1.8),
    makeOrganicLobe(2.55, 0, 1.1, 0.72, 1.08, 2.4, 7.1, -0.6, 2.9),
    makeOrganicLobe(2.5, 0, 1.08, 0.74, 1.05, -2.35, 7.0, 0.75, 4.1),
    makeOrganicLobe(2.3, 0, 1.12, 0.68, 1.05, 0.65, 6.95, 2.25, 5.3),
    makeOrganicLobe(2.25, 0, 1.06, 0.7, 1.08, -0.55, 7.05, -2.15, 6.7),
    makeOrganicLobe(1.95, 0, 1.1, 0.72, 1.0, 0.2, 9.85, 0.15, 7.9),
  ]);

  return {
    neem: { trunk: neemTrunk, canopy: neemCanopy },
    ashoka: { trunk: ashokaTrunk, canopy: ashokaCanopy },
    gulmohar: { trunk: gulmoharTrunk, canopy: gulmoharCanopy, blossoms: gulmoharBlossoms },
    peepal: { trunk: peepalTrunk, canopy: peepalCanopy },
  };
}

/**
 * Inject lightweight GPU wind sway into foliage MeshStandardMaterial.
 * Uses instanceMatrix translation so every tree sways organically out of phase.
 */
function applyWindSwayShader(material, windUniform, strength = 0.22) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec2 wOrigin = vec2(0.0);
         #ifdef USE_INSTANCING
           wOrigin = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
         #endif
         float hFactor = smoothstep(2.6, 9.5, position.y);
         float phase = uWindTime * 1.15 + wOrigin.x * 0.09 + wOrigin.y * 0.07;
         float gust = sin(phase) * 0.7 + sin(phase * 2.13 + 1.4) * 0.3;
         transformed.x += gust * hFactor * ${strength.toFixed(3)};
         transformed.z += cos(phase * 0.87 + 0.8) * hFactor * ${(strength * 0.65).toFixed(3)};`
      );
  };
  material.customProgramCacheKey = () => `dwarka_wind_${strength.toFixed(3)}`;
}

/**
 * Build a low painted cream/terracotta pillared boundary curb around a park polygon.
 */
function buildParkCurbData(ring, step = 10) {
  const segments = [];
  const pillars = [];
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i];
    const [bx, bz] = ring[(i + 1) % ring.length];
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 1.2) continue;
    const angle = Math.atan2(dx, dz);
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    segments.push({ x: mx, z: mz, len, angle });

    const count = Math.max(1, Math.round(len / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      pillars.push({ x: ax + dx * t, z: az + dz * t, angle });
    }
  }
  return { segments, pillars };
}

/**
 * Main exported builder for Sector 10 Dwarka's parks, trees, shrubs, courts & golden atmosphere.
 */
export function buildNature(osmData, _ctx) {
  const group = new THREE.Group();
  group.name = 'Sector10Nature';

  const rng = createRng(10075);
  const windTimeUniform = { value: 0 };

  const parks = Array.isArray(osmData?.parks) ? osmData.parks : [];
  const roads = Array.isArray(osmData?.roads) ? osmData.roads : [];
  const clearance = buildClearanceIndex(osmData);

  // Shared procedural textures
  const grassTex = createGrassTexture();
  const trackTex = createTrackTexture();
  const plazaTex = createPlazaPaverTexture('#b8a792', '#9e6c58', 0.24);
  const parkingTex = createParkingTexture();
  const courtBlueTex = createCourtTexture('blue');
  const courtClayTex = createCourtTexture('clay');

  // Shared ground materials
  const grassMat = new THREE.MeshStandardMaterial({
    name: 'ParkGrassMaterial',
    map: grassTex,
    color: '#d4dfc0',
    roughness: 0.94,
    metalness: 0.0,
  });
  const greenfieldMat = new THREE.MeshStandardMaterial({
    name: 'GreenfieldGrassMaterial',
    map: grassTex,
    color: '#c8cca8',
    roughness: 0.95,
    metalness: 0.0,
  });
  const schoolLawnMat = new THREE.MeshStandardMaterial({
    name: 'SchoolLawnMaterial',
    map: grassTex,
    color: '#cbd4b6',
    roughness: 0.93,
    metalness: 0.0,
  });
  const trackMat = new THREE.MeshStandardMaterial({
    name: 'JoggingTrackMaterial',
    map: trackTex,
    color: '#d2b4a4',
    roughness: 0.88,
    metalness: 0.0,
  });
  const plazaMat = new THREE.MeshStandardMaterial({
    name: 'MarketplacePlazaMaterial',
    map: plazaTex,
    color: '#dcd2c4',
    roughness: 0.86,
    metalness: 0.0,
  });
  const parkingMat = new THREE.MeshStandardMaterial({
    name: 'ParkingLotMaterial',
    map: parkingTex,
    color: '#c9c9c6',
    roughness: 0.9,
    metalness: 0.0,
  });
  const sportsFieldMat = new THREE.MeshStandardMaterial({
    name: 'SportsComplexFieldMaterial',
    map: grassTex,
    color: '#bfd0a8',
    roughness: 0.92,
    metalness: 0.0,
  });
  const courtBlueMat = new THREE.MeshStandardMaterial({
    name: 'CourtBlueMaterial',
    map: courtBlueTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const courtClayMat = new THREE.MeshStandardMaterial({
    name: 'CourtClayMaterial',
    map: courtClayTex,
    roughness: 0.76,
    metalness: 0.02,
  });

  // ------------------------------------------------------------------
  // 1. REAL OSM PARKS, LAWNS, SPORTS COURTS, PARKING & MARKETPLAZAS
  // ------------------------------------------------------------------
  const surfacesGroup = new THREE.Group();
  surfacesGroup.name = 'ParkSurfaces';
  group.add(surfacesGroup);

  const curbSegInstances = [];
  const curbPillarInstances = [];
  const benchInstances = [];
  const bollardInstances = [];
  const parkPolygonsForTrees = [];

  for (let i = 0; i < parks.length; i++) {
    const p = parks[i];
    const kind = p.kind || 'park';
    const ring = cleanRing(p.points);
    if (ring.length < 3) continue;

    const area = p.area || Math.abs(polygonArea(ring));
    const shape = makeShape(p.points);
    if (!shape) continue;

    // Small rectangular tennis/sports courts get crisp painted court planes oriented to their long axis
    if (kind === 'sports' && area < 950 && ring.length >= 4) {
      const e0x = ring[1][0] - ring[0][0], e0z = ring[1][1] - ring[0][1];
      const e1x = ring[2][0] - ring[1][0], e1z = ring[2][1] - ring[1][1];
      const l0 = Math.hypot(e0x, e0z);
      const l1 = Math.hypot(e1x, e1z);
      const [cx, cz] = polygonCentroid(ring);
      const longLen = Math.max(l0, l1);
      const shortLen = Math.min(l0, l1);
      const angle = l0 >= l1 ? Math.atan2(e0z, e0x) : Math.atan2(e1z, e1x);

      const courtGeo = new THREE.PlaneGeometry(longLen, shortLen);
      courtGeo.rotateX(-Math.PI / 2);
      const courtMesh = new THREE.Mesh(courtGeo, i % 3 === 0 ? courtClayMat : courtBlueMat);
      courtMesh.position.set(cx, 0.044, cz);
      courtMesh.rotation.y = -angle;
      courtMesh.receiveShadow = true;
      courtMesh.name = `SportsCourt_${p.id ?? i}`;
      surfacesGroup.add(courtMesh);
      continue;
    }

    let mat = grassMat;
    let y = 0.025;
    if (kind === 'greenfield') {
      mat = greenfieldMat;
      y = 0.024;
    } else if (kind === 'school_ground') {
      mat = schoolLawnMat;
      y = 0.026;
    } else if (kind === 'sports') {
      mat = sportsFieldMat;
      y = 0.032;
    } else if (kind === 'marketplace') {
      mat = plazaMat;
      y = 0.029;
    } else if (kind === 'parking') {
      mat = parkingMat;
      y = 0.031;
    } else if (kind === 'grass') {
      mat = grassMat;
      y = 0.026;
    }

    const geo = new THREE.ShapeGeometry(shape, 1);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = y;
    mesh.receiveShadow = true;
    mesh.name = `ParkSurface_${kind}_${p.id ?? i}`;
    surfacesGroup.add(mesh);

    // Inner walking/jogging track loop on medium-to-large parks
    if ((kind === 'park' || kind === 'greenfield') && area >= 2200 && area <= 135000) {
      const outerTrack = insetPolygon(ring, 3.2);
      const innerLawn = outerTrack ? insetPolygon(outerTrack, 2.4) : null;
      if (outerTrack && innerLawn) {
        const trackShape = makeShape(outerTrack);
        const holeShape = makeShape(innerLawn);
        if (trackShape && holeShape) {
          const holePath = new THREE.Path(holeShape.getPoints());
          trackShape.holes.push(holePath);
          const trackGeo = new THREE.ShapeGeometry(trackShape, 1);
          trackGeo.rotateX(-Math.PI / 2);
          const trackMesh = new THREE.Mesh(trackGeo, trackMat);
          trackMesh.position.y = y + 0.009;
          trackMesh.receiveShadow = true;
          surfacesGroup.add(trackMesh);
        }
      }
    }

    // Low painted cream/terracotta pillared boundary curbs on proper parks
    if ((kind === 'park' || kind === 'school_ground') && area >= 1500 && area <= 160000) {
      const curbData = buildParkCurbData(ring, area > 20000 ? 18 : 11);
      for (const s of curbData.segments) {
        if (clearance.isNearRoad(s.x, s.z, 0.2)) continue;
        curbSegInstances.push(s);
      }
      for (const pil of curbData.pillars) {
        if (clearance.isNearRoad(pil.x, pil.z, 0.4)) continue;
        curbPillarInstances.push(pil);
      }
    }

    // Place benches inside larger parks along the perimeter track facing inward
    if (kind === 'park' && area >= 4000) {
      const benchRing = insetPolygon(ring, 5.9);
      if (benchRing) {
        const [cx, cz] = polygonCentroid(ring);
        for (let k = 0; k < benchRing.length; k++) {
          const [ax, az] = benchRing[k];
          const [bx, bz] = benchRing[(k + 1) % benchRing.length];
          const edgeLen = Math.hypot(bx - ax, bz - az);
          const numBenches = Math.min(3, Math.floor(edgeLen / 46));
          for (let b = 0; b < numBenches; b++) {
            const t = (b + 0.5) / numBenches;
            const px = ax + (bx - ax) * t;
            const pz = az + (bz - az) * t;
            if (clearance.isNearRoad(px, pz, 2.5) || clearance.isNearBuilding(px, pz, 3.0)) continue;
            const yaw = Math.atan2(cx - px, cz - pz);
            benchInstances.push({ x: px, z: pz, yaw });
          }
        }
      }
    }

    // Bollards along marketplace & larger park corners
    if ((kind === 'marketplace' || (kind === 'park' && area >= 6000)) && ring.length <= 16) {
      for (let k = 0; k < ring.length; k += Math.max(1, Math.floor(ring.length / 6))) {
        const [bx, bz] = ring[k];
        if (clearance.isNearRoad(bx, bz, 0.6)) continue;
        bollardInstances.push({ x: bx, z: bz });
      }
    }

    // Collect polygons eligible for trees & bougainvillea shrubs
    if (
      kind === 'park' ||
      kind === 'greenfield' ||
      kind === 'school_ground' ||
      kind === 'grass' ||
      (kind === 'sports' && area > 20000)
    ) {
      parkPolygonsForTrees.push({ ring, kind, area, name: p.name || '', bb: polygonBounds(ring) });
    }
  }

  // Batched low boundary curbs (cream base + terracotta coping caps on pillars)
  const dummy = new THREE.Object3D();
  if (curbSegInstances.length > 0) {
    const curbBaseGeo = new THREE.BoxGeometry(0.32, 0.34, 1.0);
    const curbBaseMat = new THREE.MeshStandardMaterial({
      name: 'ParkCurbCreamMaterial',
      color: '#dfd3bf',
      roughness: 0.88,
      metalness: 0.0,
    });
    const curbMesh = new THREE.InstancedMesh(curbBaseGeo, curbBaseMat, curbSegInstances.length);
    curbMesh.castShadow = false;
    curbMesh.receiveShadow = true;
    for (let i = 0; i < curbSegInstances.length; i++) {
      const s = curbSegInstances[i];
      dummy.position.set(s.x, 0.17, s.z);
      dummy.rotation.set(0, s.angle, 0);
      dummy.scale.set(1, 1, s.len);
      dummy.updateMatrix();
      curbMesh.setMatrixAt(i, dummy.matrix);
    }
    curbMesh.instanceMatrix.needsUpdate = true;
    surfacesGroup.add(curbMesh);
  }

  if (curbPillarInstances.length > 0) {
    const pilGeo = new THREE.BoxGeometry(0.46, 0.72, 0.46);
    const pilMat = new THREE.MeshStandardMaterial({
      name: 'ParkPillarMaterial',
      color: '#dfd3bf',
      roughness: 0.86,
    });
    const capGeo = new THREE.BoxGeometry(0.56, 0.11, 0.56);
    const capMat = new THREE.MeshStandardMaterial({
      name: 'ParkPillarCapMaterial',
      color: '#b4694d',
      roughness: 0.82,
    });
    const pilMesh = new THREE.InstancedMesh(pilGeo, pilMat, curbPillarInstances.length);
    const capMesh = new THREE.InstancedMesh(capGeo, capMat, curbPillarInstances.length);
    pilMesh.receiveShadow = true;
    for (let i = 0; i < curbPillarInstances.length; i++) {
      const pil = curbPillarInstances[i];
      dummy.position.set(pil.x, 0.36, pil.z);
      dummy.rotation.set(0, pil.angle, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pilMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(pil.x, 0.77, pil.z);
      dummy.updateMatrix();
      capMesh.setMatrixAt(i, dummy.matrix);
    }
    pilMesh.instanceMatrix.needsUpdate = true;
    capMesh.instanceMatrix.needsUpdate = true;
    surfacesGroup.add(pilMesh, capMesh);
  }

  // Batched DDA Park Benches (iron legs + wooden slats)
  if (benchInstances.length > 0) {
    const benchWoodGeo = mergeGeometries([
      new THREE.BoxGeometry(1.75, 0.08, 0.46).translate(0, 0.48, 0).toNonIndexed(),
      new THREE.BoxGeometry(1.75, 0.42, 0.07).translate(0, 0.78, -0.2).toNonIndexed(),
    ]);
    const benchIronGeo = mergeGeometries([
      new THREE.BoxGeometry(0.08, 0.48, 0.44).translate(-0.76, 0.24, 0).toNonIndexed(),
      new THREE.BoxGeometry(0.08, 0.48, 0.44).translate(0.76, 0.24, 0).toNonIndexed(),
    ]);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7a4b2a', roughness: 0.8 });
    const ironMat = new THREE.MeshStandardMaterial({ color: '#2b3a30', roughness: 0.55, metalness: 0.65 });
    const benchWoodMesh = new THREE.InstancedMesh(benchWoodGeo, woodMat, benchInstances.length);
    const benchIronMesh = new THREE.InstancedMesh(benchIronGeo, ironMat, benchInstances.length);
    benchWoodMesh.castShadow = true;
    benchWoodMesh.receiveShadow = true;
    for (let i = 0; i < benchInstances.length; i++) {
      const b = benchInstances[i];
      dummy.position.set(b.x, 0.03, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      benchWoodMesh.setMatrixAt(i, dummy.matrix);
      benchIronMesh.setMatrixAt(i, dummy.matrix);
    }
    benchWoodMesh.instanceMatrix.needsUpdate = true;
    benchIronMesh.instanceMatrix.needsUpdate = true;
    surfacesGroup.add(benchWoodMesh, benchIronMesh);
  }

  // Batched low bollards
  if (bollardInstances.length > 0) {
    const bolGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.82, 8);
    const bolMat = new THREE.MeshStandardMaterial({ color: '#c8a87e', roughness: 0.82 });
    const bolMesh = new THREE.InstancedMesh(bolGeo, bolMat, bollardInstances.length);
    for (let i = 0; i < bollardInstances.length; i++) {
      const b = bollardInstances[i];
      dummy.position.set(b.x, 0.41, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bolMesh.setMatrixAt(i, dummy.matrix);
    }
    bolMesh.instanceMatrix.needsUpdate = true;
    surfacesGroup.add(bolMesh);
  }

  // ------------------------------------------------------------------
  // 2. LUSH INSTANCED DELHI TREES (1,400–1,900 trees across Sector 10)
  // ------------------------------------------------------------------
  const treePlacements = {
    neem: [],
    ashoka: [],
    gulmohar: [],
    peepal: [],
  };
  const shrubPlacements = [];
  const TARGET_MAX_TREES = 1850;
  let totalTrees = 0;

  function pickSpecies(context) {
    const r = rng();
    if (context === 'avenue_major') {
      if (r < 0.48) return 'neem';
      if (r < 0.72) return 'peepal';
      if (r < 0.86) return 'gulmohar';
      return 'ashoka';
    }
    if (context === 'avenue_minor') {
      if (r < 0.44) return 'neem';
      if (r < 0.72) return 'ashoka';
      if (r < 0.88) return 'peepal';
      return 'gulmohar';
    }
    // park / grove
    if (r < 0.34) return 'neem';
    if (r < 0.56) return 'peepal';
    if (r < 0.76) return 'ashoka';
    return 'gulmohar';
  }

  function tryAddTree(x, z, species, minSpacing, scaleMin = 0.82, scaleMax = 1.24) {
    if (totalTrees >= TARGET_MAX_TREES) return false;
    if (Math.abs(x) > 830 || Math.abs(z) > 860) return false;
    if (clearance.isNearStation(x, z)) return false;
    if (clearance.isNearMetro(x, z, 14.5)) return false;
    if (clearance.isNearRoad(x, z, 2.8)) return false;
    if (clearance.isNearBuilding(x, z, 4.0)) return false;
    if (clearance.isInBlockedZone(x, z)) return false;
    if (!clearance.canPlaceTree(x, z, minSpacing)) return false;

    const scale = scaleMin + rng() * (scaleMax - scaleMin);
    const scaleY = scale * (0.9 + rng() * 0.22);
    const rotY = rng() * Math.PI * 2;
    treePlacements[species].push({ x, z, sx: scale, sy: scaleY, sz: scale * (0.92 + rng() * 0.16), rotY });
    clearance.registerTree(x, z);
    totalTrees++;
    return true;
  }

  // 2A. Avenue trees lining secondary, tertiary, and residential roads
  const avenueRoads = roads.filter(
    (r) => r.type === 'secondary' || r.type === 'tertiary' || r.type === 'residential'
  );
  // Process major avenues first so they get first dibs on spacing
  avenueRoads.sort((a, b) => (b.width || 7) - (a.width || 7));

  for (const r of avenueRoads) {
    const pts = r.points;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    const isMajor = r.type === 'secondary' || r.type === 'tertiary';
    const halfW = (r.width || 7.5) * 0.5;
    const offsetDist = halfW + (isMajor ? 4.4 : 3.7);
    const step = isMajor ? 16.5 : 22.0;

    let accum = rng() * 6;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const len = Math.hypot(dx, dz);
      if (len < 1) continue;
      const nx = -dz / len;
      const nz = dx / len;

      let d = accum;
      while (d < len) {
        const t = d / len;
        const px = ax + dx * t;
        const pz = az + dz * t;
        for (const side of [-1, 1]) {
          if (!isMajor && rng() < 0.25) continue;
          const tx = px + nx * side * offsetDist + (rng() - 0.5) * 0.9;
          const tz = pz + nz * side * offsetDist + (rng() - 0.5) * 0.9;
          const species = pickSpecies(isMajor ? 'avenue_major' : 'avenue_minor');
          const minSp = isMajor ? 11.5 : 13.0;
          tryAddTree(
            tx,
            tz,
            species,
            minSp,
            isMajor ? 0.92 : 0.78,
            isMajor ? 1.32 : 1.12
          );
        }
        d += step * (0.85 + rng() * 0.35);
      }
      accum = d - len;
    }
  }

  // 2B. Park groves & perimeter trees inside every eligible park / school / greenfield polygon
  for (const park of parkPolygonsForTrees) {
    const { ring, kind, area, name, bb } = park;
    const isSchool = kind === 'school_ground';
    const isOpenGround = /socio|ramlila|cultural|sports/i.test(name) || kind === 'greenfield';

    // Perimeter row of Ashoka/Neem along edges for classic Delhi DDA parks
    const edgeOffset = isSchool ? 4.5 : 4.2;
    const edgeInset = insetPolygon(ring, edgeOffset);
    if (edgeInset && area >= 1500) {
      for (let i = 0; i < edgeInset.length; i++) {
        const [ax, az] = edgeInset[i];
        const [bx, bz] = edgeInset[(i + 1) % edgeInset.length];
        const edgeLen = Math.hypot(bx - ax, bz - az);
        const step = isSchool ? 15 : 16;
        const count = Math.floor(edgeLen / step);
        for (let k = 0; k < count; k++) {
          if (rng() < 0.22) continue;
          const t = (k + 0.35 + rng() * 0.3) / Math.max(1, count);
          const px = ax + (bx - ax) * t;
          const pz = az + (bz - az) * t;
          const species = isSchool && rng() < 0.55 ? 'ashoka' : pickSpecies('park');
          tryAddTree(px, pz, species, 10.5, 0.85, 1.28);

          // Scatter bougainvillea shrub accents along select park edges
          if (!isSchool && rng() < 0.38 && shrubPlacements.length < 340) {
            const sx = px + (rng() - 0.5) * 4.5;
            const sz = pz + (rng() - 0.5) * 4.5;
            if (!clearance.isNearRoad(sx, sz, 2.0) && !clearance.isNearBuilding(sx, sz, 2.5)) {
              shrubPlacements.push({
                x: sx,
                z: sz,
                s: 0.85 + rng() * 0.75,
                rotY: rng() * Math.PI * 2,
                colorIdx: Math.floor(rng() * 3),
              });
            }
          }
        }
      }
    }

    // Interior grove scattering (denser in Nursery/District/DDA parks, airy in open grounds/schools)
    const density = isSchool
      ? 0.00055
      : isOpenGround
        ? 0.00065
        : area > 40000
          ? 0.0018
          : 0.0024;
    const target = Math.min(isSchool ? 22 : isOpenGround ? 38 : 110, Math.floor(area * density));
    const maxAttempts = target * 5;
    let placed = 0;
    for (let attempt = 0; attempt < maxAttempts && placed < target; attempt++) {
      const rx = bb.minX + rng() * bb.w;
      const rz = bb.minZ + rng() * bb.h;
      if (!pointInPolygon(rx, rz, ring)) continue;
      // Keep center of school fields / sports complexes / Ramlila grounds more open
      if (isSchool || isOpenGround) {
        const edgeDist = minDistToPolygonEdge(rx, rz, ring);
        if (edgeDist > 26 && rng() < 0.78) continue;
      }
      const species = pickSpecies('park');
      if (tryAddTree(rx, rz, species, area > 30000 ? 11.5 : 10.0, 0.82, 1.38)) {
        placed++;
      }
    }
  }

  // 2C. Build InstancedMesh per species (trunk + canopy + blossoms for Gulmohar)
  const treeGroup = new THREE.Group();
  treeGroup.name = 'DelhiTreeCanopy';
  group.add(treeGroup);

  const speciesGeos = buildTreeSpeciesGeometries();
  const barkMat = new THREE.MeshStandardMaterial({
    name: 'TreeBarkMaterial',
    color: '#5a4e42',
    roughness: 0.94,
    metalness: 0.0,
  });
  const paleBarkMat = new THREE.MeshStandardMaterial({
    name: 'PeepalBarkMaterial',
    color: '#766d63',
    roughness: 0.92,
    metalness: 0.0,
  });

  const speciesConfigs = [
    {
      key: 'neem',
      bark: barkMat,
      sway: 0.22,
      palette: ['#3c5e2e', '#466a35', '#345428', '#50723b'],
      roughness: 0.86,
    },
    {
      key: 'ashoka',
      bark: barkMat,
      sway: 0.16,
      palette: ['#2e4e28', '#264222', '#35582e', '#3c6233'],
      roughness: 0.78,
    },
    {
      key: 'gulmohar',
      bark: barkMat,
      sway: 0.26,
      palette: ['#4d7335', '#587e3c', '#456830', '#5f8541'],
      roughness: 0.84,
      blossomPalette: ['#c8432b', '#d94e2a', '#d65836'],
    },
    {
      key: 'peepal',
      bark: paleBarkMat,
      sway: 0.2,
      palette: ['#355529', '#3f642f', '#486e35', '#2f4c24'],
      roughness: 0.84,
    },
  ];

  const tmpColor = new THREE.Color();

  for (const cfg of speciesConfigs) {
    const list = treePlacements[cfg.key];
    if (!list.length) continue;
    const geos = speciesGeos[cfg.key];

    const trunkMesh = new THREE.InstancedMesh(geos.trunk, cfg.bark, list.length);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    trunkMesh.name = `Trees_${cfg.key}_Trunk`;

    const canopyMat = new THREE.MeshStandardMaterial({
      name: `TreeCanopy_${cfg.key}`,
      color: '#ffffff',
      roughness: cfg.roughness,
      metalness: 0.0,
    });
    applyWindSwayShader(canopyMat, windTimeUniform, cfg.sway);

    const canopyMesh = new THREE.InstancedMesh(geos.canopy, canopyMat, list.length);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    canopyMesh.name = `Trees_${cfg.key}_Canopy`;

    let blossomMesh = null;
    if (geos.blossoms && cfg.blossomPalette) {
      const blossomMat = new THREE.MeshStandardMaterial({
        name: `TreeBlossoms_${cfg.key}`,
        color: '#ffffff',
        roughness: 0.78,
        metalness: 0.0,
      });
      applyWindSwayShader(blossomMat, windTimeUniform, cfg.sway * 1.05);
      blossomMesh = new THREE.InstancedMesh(geos.blossoms, blossomMat, list.length);
      blossomMesh.castShadow = false;
      blossomMesh.receiveShadow = true;
      blossomMesh.name = `Trees_${cfg.key}_Blossoms`;
    }

    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      dummy.position.set(t.x, 0.02, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.set(t.sx, t.sy, t.sz);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      canopyMesh.setMatrixAt(i, dummy.matrix);
      if (blossomMesh) blossomMesh.setMatrixAt(i, dummy.matrix);

      // Sun-dappled organic per-instance tint variation
      const baseHex = cfg.palette[Math.floor(rng() * cfg.palette.length)];
      tmpColor.set(baseHex);
      tmpColor.offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.06, (rng() - 0.5) * 0.05);
      canopyMesh.setColorAt(i, tmpColor);

      if (blossomMesh) {
        const bHex = cfg.blossomPalette[Math.floor(rng() * cfg.blossomPalette.length)];
        tmpColor.set(bHex);
        tmpColor.offsetHSL((rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.04);
        blossomMesh.setColorAt(i, tmpColor);
      }
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
    treeGroup.add(trunkMesh, canopyMesh);

    if (blossomMesh) {
      blossomMesh.instanceMatrix.needsUpdate = true;
      if (blossomMesh.instanceColor) blossomMesh.instanceColor.needsUpdate = true;
      treeGroup.add(blossomMesh);
    }
  }

  // ------------------------------------------------------------------
  // 3. BOUGAINVILLEA SHRUB ACCENTS (Magenta / Deep Pink / Coral)
  // ------------------------------------------------------------------
  if (shrubPlacements.length > 0) {
    const shrubLeafGeo = mergeGeometries([
      makeOrganicLobe(1.15, 0, 1.25, 0.72, 1.05, 0, 0.7, 0, 2.2),
      makeOrganicLobe(0.85, 0, 1.1, 0.68, 1.0, 0.85, 0.55, 0.35, 3.1),
      makeOrganicLobe(0.8, 0, 1.05, 0.65, 1.1, -0.75, 0.52, -0.3, 4.4),
    ]);
    const shrubFlowerGeo = mergeGeometries([
      makeOrganicLobe(0.55, 0, 1.2, 0.55, 1.1, 0.35, 1.15, 0.2, 5.2),
      makeOrganicLobe(0.48, 0, 1.1, 0.52, 1.0, -0.55, 0.98, -0.25, 6.1),
      makeOrganicLobe(0.45, 0, 1.15, 0.5, 1.05, 0.75, 0.88, -0.15, 7.3),
    ]);
    const shrubLeafMat = new THREE.MeshStandardMaterial({
      color: '#34502b',
      roughness: 0.88,
    });
    const shrubFlowerMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.78,
    });
    const bougColors = ['#b8296b', '#d1427a', '#d85b35'];

    const leafMesh = new THREE.InstancedMesh(shrubLeafGeo, shrubLeafMat, shrubPlacements.length);
    const flowerMesh = new THREE.InstancedMesh(shrubFlowerGeo, shrubFlowerMat, shrubPlacements.length);
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    for (let i = 0; i < shrubPlacements.length; i++) {
      const sh = shrubPlacements[i];
      dummy.position.set(sh.x, 0.02, sh.z);
      dummy.rotation.set(0, sh.rotY, 0);
      dummy.scale.set(sh.s, sh.s * 0.9, sh.s);
      dummy.updateMatrix();
      leafMesh.setMatrixAt(i, dummy.matrix);
      flowerMesh.setMatrixAt(i, dummy.matrix);
      tmpColor.set(bougColors[sh.colorIdx]);
      flowerMesh.setColorAt(i, tmpColor);
    }
    leafMesh.instanceMatrix.needsUpdate = true;
    flowerMesh.instanceMatrix.needsUpdate = true;
    if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
    group.add(leafMesh, flowerMesh);
  }

  // ------------------------------------------------------------------
  // 4. GOLDEN HOUR FLOATING DUST MOTES / SUNLIT POLLEN
  // ------------------------------------------------------------------
  const MOTE_COUNT = 680;
  const motePositions = new Float32Array(MOTE_COUNT * 3);
  const moteSeeds = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    motePositions[i * 3] = (rng() - 0.5) * 1160;
    motePositions[i * 3 + 1] = 2.0 + rng() * 32.0;
    motePositions[i * 3 + 2] = (rng() - 0.5) * 1160;
    moteSeeds[i * 3] = rng() * Math.PI * 2;
    moteSeeds[i * 3 + 1] = 0.25 + rng() * 0.55;
    moteSeeds[i * 3 + 2] = motePositions[i * 3 + 1];
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteSprite = createDustSpriteTexture();
  const moteMat = new THREE.PointsMaterial({
    name: 'GoldenDustMotesMaterial',
    map: moteSprite,
    color: new THREE.Color('#ffd38a'),
    size: 2.35,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'GoldenDustMotes';
  motes.frustumCulled = false;
  group.add(motes);

  // Subtle ambient animation update
  const moteBaseColorGolden = new THREE.Color('#ffd284');
  const moteBaseColorDay = new THREE.Color('#fff1d2');
  const moteBaseColorBlue = new THREE.Color('#d9a48c');

  function update(_dt, elapsed = 0, lightingState = null) {
    // 1. GPU wind sway for all instanced canopies
    windTimeUniform.value = elapsed;

    // 2. Gentle drifting dust motes / sunlit pollen
    const posAttr = moteGeo.attributes.position;
    const arr = posAttr.array;
    for (let i = 0; i < MOTE_COUNT; i++) {
      const i3 = i * 3;
      const phase = moteSeeds[i3];
      const spd = moteSeeds[i3 + 1];
      const baseY = moteSeeds[i3 + 2];
      arr[i3] += Math.sin(elapsed * 0.22 * spd + phase) * 0.032;
      arr[i3 + 2] += Math.cos(elapsed * 0.18 * spd + phase * 1.3) * 0.028;
      arr[i3 + 1] = baseY + Math.sin(elapsed * 0.35 * spd + phase) * 1.15;
    }
    posAttr.needsUpdate = true;

    // 3. Modulate golden motes visibility & warmth with time-of-day
    const nightAmt = lightingState?.nightAmount ?? 0.35;
    const hour = lightingState?.hour ?? 17.33;
    const goldenPeak = Math.exp(-Math.pow((hour - 17.3) / 1.45, 2));
    const morningPeak = Math.exp(-Math.pow((hour - 7.3) / 1.4, 2));
    const warmth = Math.max(goldenPeak, morningPeak * 0.7);

    const targetOpacity = Math.max(0, (0.16 + warmth * 0.44) * (1.0 - nightAmt * 0.92));
    moteMat.opacity = targetOpacity;
    motes.visible = targetOpacity > 0.015;

    if (nightAmt > 0.55) {
      moteMat.color.copy(moteBaseColorBlue);
    } else if (warmth > 0.3) {
      moteMat.color.copy(moteBaseColorGolden);
    } else {
      moteMat.color.copy(moteBaseColorDay);
    }
  }

  return { group, update };
}
