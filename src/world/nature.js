import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Sector 10 Dwarka — Signature Lush Emerald Canopy, Stylized Faceted Multi-Tier
 * Delhi Trees (Baked Vertex Colors), Manicured Parks, Dwarka Sector 11 Sports Complex
 * (Butter-Yellow DDA Wall + Cascading Bougainvillea + Tennis Courts), & Golden Motes
 */

// ---------------------------------------------------------------------------
// Deterministic PRNG & Node-safe CanvasTexture helper
// ---------------------------------------------------------------------------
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

function makeCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext ? canvas.getContext('2d') : null;
  return ctx ? { canvas, ctx } : null;
}

function makeFallbackTexture(r = 90, g = 128, b = 60, a = 255) {
  const data = new Uint8Array([r, g, b, a]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// 2D Polygon Helpers ([x, z] space)
// ---------------------------------------------------------------------------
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
  if (pts.length >= 2 && pts[0].distanceTo(pts[pts.length - 1]) < 0.05) {
    pts.pop();
  }
  if (pts.length < 3) return null;
  if (THREE.ShapeUtils.isClockWise(pts)) {
    pts.reverse();
  }
  return new THREE.Shape(pts);
}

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
  const newArea = polygonArea(out);
  if (newArea * sign <= Math.abs(area) * 0.12) return null;
  return out;
}

// ---------------------------------------------------------------------------
// Spatial Clearance Index (OSM roads, buildings, sports/parking, Metro,
// AND all curated heroLandmarks, centralMarketPlazas, missing buildings & compounds)
// ---------------------------------------------------------------------------
const FALLBACK_CURATED_OBBS = [
  // Ramlila Mela mainGround & westGround
  { cx: -242, cz: 310, w: 182, d: 118, angle: 0.65, pad: 4.5 },
  { cx: -472, cz: 134, w: 196, d: 92, angle: 0.65, pad: 4.5 },
  // Metro Station + Parking
  { cx: -18.9, cz: 362.2, w: 138, d: 23.5, angle: 0.65, pad: 11.0 },
  { cx: -66, cz: 428, w: 94, d: 58, angle: 0.65, pad: 4.5 },
  // District Centre Hero Landmarks
  { cx: -285, cz: 466, w: 116, d: 78, angle: 0.65, pad: 5.0 },
  { cx: -158.6, cz: 544.6, w: 88, d: 78, angle: 0.65, pad: 5.0 },
  { cx: -555, cz: 224, w: 96, d: 68, angle: 0.65, pad: 5.0 },
  { cx: 168, cz: 378, w: 122, d: 94, angle: 0.65, pad: 5.0 },
  // Hero Society, Venkteshwara School track, Golok Dham
  { cx: 48, cz: 226, w: 116, d: 92, angle: 0.65, pad: 4.5 },
  { cx: 57.1, cz: -24.2, w: 146, d: 118, angle: 0.65, pad: 3.5 },
  { cx: -60.6, cz: -213.8, w: 36, d: 32, angle: 0.65, pad: 4.0 },
];

function makeOBB(cx, cz, w, d, angle = 0.65, pad = 4.0) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const hw = w * 0.5 + pad;
  const hd = d * 0.5 + pad;
  const extX = Math.abs(cos) * hw + Math.abs(sin) * hd;
  const extZ = Math.abs(sin) * hw + Math.abs(cos) * hd;
  return {
    cx,
    cz,
    cos,
    sin,
    hw,
    hd,
    minX: cx - extX,
    maxX: cx + extX,
    minZ: cz - extZ,
    maxZ: cz + extZ,
  };
}

function buildClearanceIndex(osmData, curated) {
  const CELL = 40;
  const keyOf = (cx, cz) => `${cx},${cz}`;

  // 1. Road segments (including footpaths)
  const roadBuckets = new Map();
  const roads = Array.isArray(osmData?.roads) ? osmData.roads : [];
  for (const r of roads) {
    const pts = r.points;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    const isFoot = r.type === 'footway' || r.type === 'path' || r.type === 'steps';
    const isMajor = r.type === 'secondary' || r.type === 'primary' || r.type === 'tertiary';
    const halfW = (r.width || (isFoot ? 2.5 : 6.5)) * 0.5 + (isMajor ? 2.4 : 0.2);
    const pad = halfW + 9;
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

  // 2. OSM Building footprints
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

  // 3. No-tree park sub-zones (sports courts/fields, parking, marketplace)
  const blockedZones = [];
  const parks = Array.isArray(osmData?.parks) ? osmData.parks : [];
  for (const p of parks) {
    const kind = p.kind || '';
    if (kind === 'sports' || kind === 'parking' || kind === 'marketplace') {
      const ring = cleanRing(p.points);
      if (ring.length < 3) continue;
      const area = p.area || Math.abs(polygonArea(ring));
      // Keep outer grounds of the huge 79,860m² Sports Complex plantable, block individual courts & inner oval
      if (kind === 'sports' && area > 20000) continue;
      blockedZones.push({ ring, bb: polygonBounds(ring), margin: kind === 'sports' ? 3.2 : 2.5 });
    }
  }

  // 4. Curated Hero Landmarks, Central Market Plazas, Missing District Centre Buildings & Society Compounds
  const curatedOBBs = [];
  const curatedCircles = [];

  if (curated && curated.heroLandmarks) {
    const hl = curated.heroLandmarks;
    if (hl.ramlilaMela?.mainGround) {
      const g = hl.ramlilaMela.mainGround;
      curatedOBBs.push(makeOBB(g.center[0], g.center[1], g.width, g.depth, g.angle ?? 0.65, 4.5));
    }
    if (hl.ramlilaMela?.westGround) {
      const g = hl.ramlilaMela.westGround;
      curatedOBBs.push(makeOBB(g.center[0], g.center[1], g.width, g.depth, g.angle ?? 0.65, 4.5));
    }
    if (hl.metroStation) {
      const m = hl.metroStation;
      curatedOBBs.push(makeOBB(m.center[0], m.center[1], m.length, m.width, m.angle ?? 0.65, 11.0));
      if (m.parking) {
        const pk = m.parking;
        curatedOBBs.push(makeOBB(pk.center[0], pk.center[1], pk.width, pk.depth, pk.angle ?? 0.65, 4.5));
      }
    }
    for (const key of [
      'pnbHeadOffice',
      'welcomhotel',
      'maxHospital',
      'districtCourt',
      'heroSociety',
      'venkteshwaraSchool',
      'golokDham',
    ]) {
      const item = hl[key];
      if (!item || !item.center) continue;
      const pad = key === 'venkteshwaraSchool' ? 3.5 : 5.0;
      curatedOBBs.push(makeOBB(item.center[0], item.center[1], item.width, item.depth, item.angle ?? 0.65, pad));
      if (item.skipRadius) {
        curatedCircles.push({ x: item.center[0], z: item.center[1], r: item.skipRadius });
      }
    }
    if (hl.bharatVandanaEdge?.center) {
      curatedCircles.push({
        x: hl.bharatVandanaEdge.center[0],
        z: hl.bharatVandanaEdge.center[1],
        r: (hl.bharatVandanaEdge.radius || 240) * 0.78,
      });
    }
  } else {
    for (const f of FALLBACK_CURATED_OBBS) {
      curatedOBBs.push(makeOBB(f.cx, f.cz, f.w, f.d, f.angle, f.pad));
    }
  }

  if (Array.isArray(curated?.centralMarketPlazas)) {
    for (const pl of curated.centralMarketPlazas) {
      curatedOBBs.push(makeOBB(pl.center[0], pl.center[1], pl.w, pl.d, pl.angle ?? 0.65, 4.5));
    }
  }
  if (Array.isArray(curated?.missingDistrictCentreBuildings)) {
    for (const mb of curated.missingDistrictCentreBuildings) {
      curatedOBBs.push(makeOBB(mb.center[0], mb.center[1], mb.w, mb.d, mb.angle ?? 0.65, 4.5));
    }
  }
  if (Array.isArray(curated?.societyCompounds)) {
    for (const sc of curated.societyCompounds) {
      // Keep compound interiors clear of stray random trees so CGHS towers never get clipped
      curatedOBBs.push(makeOBB(sc.center[0], sc.center[1], sc.w, sc.d, sc.angle ?? 0.65, 2.5));
    }
  }

  // 5. Metro track polylines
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

  // 6. Metro station node clearance
  const stations = osmData?.metro?.stations || [];
  const stationClear = [];
  for (const st of stations) {
    if (st.kind === 'station_node' && st.pos) {
      stationClear.push({ x: st.pos[0], z: st.pos[1], r: 34 });
    } else if (st.kind === 'entrance' && st.pos) {
      stationClear.push({ x: st.pos[0], z: st.pos[1], r: 10 });
    }
  }

  function isNearRoad(x, z, extraMargin = 2.4) {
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

  function isNearBuilding(x, z, margin = 3.6) {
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

  function isInCuratedExclusion(x, z) {
    for (let i = 0; i < curatedOBBs.length; i++) {
      const o = curatedOBBs[i];
      if (x < o.minX || x > o.maxX || z < o.minZ || z > o.maxZ) continue;
      const dx = x - o.cx;
      const dz = z - o.cz;
      const lx = dx * o.cos + dz * o.sin;
      const lz = -dx * o.sin + dz * o.cos;
      if (Math.abs(lx) <= o.hw && Math.abs(lz) <= o.hd) return true;
    }
    for (let i = 0; i < curatedCircles.length; i++) {
      const c = curatedCircles[i];
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r) return true;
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

  function isNearStation(x, z) {
    for (let i = 0; i < stationClear.length; i++) {
      const s = stationClear[i];
      const dx = x - s.x, dz = z - s.z;
      if (dx * dx + dz * dz < s.r * s.r) return true;
    }
    return false;
  }

  // Fast spatial grid for tree-to-tree spacing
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
    isInCuratedExclusion,
    isInBlockedZone,
    isNearMetro,
    isNearStation,
    canPlaceTree,
    registerTree,
  };
}

// ---------------------------------------------------------------------------
// Procedural Canvas Textures
// ---------------------------------------------------------------------------
function createGrassTexture() {
  const size = 512;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(74, 110, 50, 255);
  const { canvas, ctx } = surface;
  const rng = createRng(4049);

  // Rich manicured Delhi park-emerald turf
  ctx.fillStyle = '#4B6E33';
  ctx.fillRect(0, 0, size, size);

  // Clean diagonal mowing stripes
  for (let i = -size; i < size * 2; i += 44) {
    ctx.fillStyle = i % 88 === 0 ? 'rgba(116, 154, 72, 0.11)' : 'rgba(34, 58, 24, 0.085)';
    ctx.save();
    ctx.translate(i, 0);
    ctx.rotate(Math.PI / 10);
    ctx.fillRect(0, -size, 22, size * 3);
    ctx.restore();
  }

  // Sunlit olive & deep emerald organic lawn dapples
  for (let i = 0; i < 380; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 36;
    const warm = rng() > 0.45;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    if (warm) {
      grad.addColorStop(0, `rgba(108, 144, 64, ${0.08 + rng() * 0.08})`);
    } else {
      grad.addColorStop(0, `rgba(40, 68, 28, ${0.08 + rng() * 0.08})`);
    }
    grad.addColorStop(1, 'rgba(75, 110, 51, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine stylized turf texture
  for (let i = 0; i < 5400; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const c = rng();
    if (c < 0.48) ctx.fillStyle = 'rgba(54, 84, 34, 0.32)';
    else ctx.fillStyle = 'rgba(124, 158, 76, 0.30)';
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
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(182, 108, 84, 255);
  const { canvas, ctx } = surface;
  const rng = createRng(9123);

  ctx.fillStyle = '#B56D54';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(218, 166, 138, 0.16)' : 'rgba(116, 62, 46, 0.16)';
    ctx.fillRect(x, y, 2, 2);
  }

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

function createDustyEarthTexture() {
  const size = 256;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(178, 156, 114, 255);
  const { canvas, ctx } = surface;
  const rng = createRng(8241);

  // Sun-baked Delhi sandy ochre earth
  ctx.fillStyle = '#B39E76';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 90; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 10 + rng() * 34;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(
      0,
      rng() > 0.45 ? 'rgba(196, 174, 130, 0.22)' : 'rgba(128, 122, 82, 0.18)'
    );
    grad.addColorStop(1, 'rgba(179, 158, 118, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 3200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(222, 206, 168, 0.18)' : 'rgba(104, 88, 60, 0.16)';
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.12, 0.12);
  tex.anisotropy = 4;
  return tex;
}

function createPlazaPaverTexture(baseHex = '#BFAEA0', altHex = '#A86E58', lineAlpha = 0.22) {
  const size = 256;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(190, 174, 158, 255);
  const { canvas, ctx } = surface;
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
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(92, 95, 100, 255);
  const { canvas, ctx } = surface;
  const rng = createRng(5150);

  ctx.fillStyle = '#56595F';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(220,220,215,0.06)' : 'rgba(30,32,34,0.08)';
    ctx.fillRect(rng() * size, rng() * size, 2, 2);
  }

  ctx.strokeStyle = 'rgba(232, 230, 222, 0.48)';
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
  const surface = makeCanvas(w, h);
  if (!surface) {
    return variant === 'blue'
      ? makeFallbackTexture(44, 97, 142, 255)
      : makeFallbackTexture(182, 92, 68, 255);
  }
  const { canvas, ctx } = surface;

  // Crisp terracotta/green outer apron
  ctx.fillStyle = variant === 'blue' ? '#B05B48' : '#3E6B47';
  ctx.fillRect(0, 0, w, h);

  // Inner vibrant acrylic playing surface
  const padX = 52;
  const padY = 28;
  ctx.fillStyle = variant === 'blue' ? '#26669B' : '#BF5C41';
  ctx.fillRect(padX, padY, w - padX * 2, h - padY * 2);

  const rng = createRng(variant === 'blue' ? 303 : 606);
  for (let i = 0; i < 1400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(rng() * w, rng() * h, 2, 2);
  }

  // Crisp white court markings
  ctx.strokeStyle = 'rgba(248, 247, 242, 0.94)';
  ctx.lineWidth = 4;
  ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);

  const innerY = padY + 22;
  ctx.beginPath();
  ctx.moveTo(padX, innerY);
  ctx.lineTo(w - padX, innerY);
  ctx.moveTo(padX, h - innerY);
  ctx.lineTo(w - padX, h - innerY);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(w / 2, padY - 6);
  ctx.lineTo(w / 2, h - padY + 6);
  ctx.stroke();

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

function createSportsGateSignTexture() {
  const surface = makeCanvas(512, 96);
  if (!surface) return makeFallbackTexture(28, 72, 46, 255);
  const { canvas, ctx } = surface;

  ctx.fillStyle = '#1E4D31';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#F2DF86';
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 86);

  ctx.fillStyle = '#FFF6D8';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('द्वारका खेल परिसर · DDA', 256, 36);
  ctx.fillStyle = '#F2DF86';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('DWARKA SPORTS COMPLEX', 256, 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDustSpriteTexture() {
  const size = 64;
  const surface = makeCanvas(size, size);
  if (!surface) return makeFallbackTexture(255, 224, 156, 128);
  const { canvas, ctx } = surface;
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

// ---------------------------------------------------------------------------
// Stylized Low-Poly Architectural Diorama Tree Builders (Baked Vertex Colors!)
// ---------------------------------------------------------------------------

/**
 * Emits a crisp, sculpted faceted polyhedron crown tier (non-indexed, position+normal).
 * Every rim vertex gets deterministic organic radial & height sculpture so canopies look
 * chiseled like Monument Valley / Cities: Skylines II / Pixar dioramas — zero blobby spheres!
 *
 * Triangles = 2 * sides (or 1 * sides if bottomCap = false).
 */
function makeFacetedCanopyTier({
  rx,
  rz,
  hDown,
  hUp,
  sides = 6,
  tx = 0,
  ty = 0,
  tz = 0,
  tiltX = 0,
  tiltZ = 0,
  rotY = 0,
  seed = 1,
  bottomCap = true,
  rimDroop = 0.0,
}) {
  const rim = [];
  for (let i = 0; i < sides; i++) {
    const a = rotY + (i / sides) * Math.PI * 2;
    const w1 = Math.sin(i * 2.17 + seed * 3.7);
    const w2 = Math.cos(i * 3.31 + seed * 1.9);
    const rMod = 1.0 + w1 * 0.13 + w2 * 0.06;
    const yMod = w2 * hUp * 0.16 - rimDroop;
    const lx = Math.cos(a) * rx * rMod;
    const lz = Math.sin(a) * rz * rMod;
    rim.push([lx, yMod, lz]);
  }

  // Slight artistic apex offset so crown peak feels natural
  const topApex = [
    Math.sin(seed * 2.3) * rx * 0.12,
    hUp,
    Math.cos(seed * 1.7) * rz * 0.12,
  ];
  const botApex = [0, -hDown, 0];

  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  for (let i = 0; i < sides; i++) {
    const p0 = rim[i];
    const p1 = rim[(i + 1) % sides];
    // Upper faceted crown plane (CCW viewed from above -> outward +Y normal)
    pushTri(topApex, p1, p0);
    // Shaded underside faceted plane (CCW viewed from below -> outward -Y normal)
    if (bottomCap) {
      pushTri(botApex, p0, p1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (tiltX !== 0) geo.rotateX(tiltX);
  if (tiltZ !== 0) geo.rotateZ(tiltZ);
  geo.translate(tx, ty, tz);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Emits a crisp tapered open-ended trunk/branch prism (non-indexed, position+normal, no UV).
 * Triangles = 2 * radialSegs.
 */
function makeSculptedTrunkSeg(rTop, rBot, h, radialSegs, tx = 0, ty = 0, tz = 0, rx = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, radialSegs, 1, true);
  if (rx !== 0) g.rotateX(rx);
  if (rz !== 0) g.rotateZ(rz);
  g.translate(tx, ty, tz);
  const nonIdx = g.index ? g.toNonIndexed() : g;
  if (nonIdx.attributes.uv) nonIdx.deleteAttribute('uv');
  nonIdx.computeVertexNormals();
  if (nonIdx !== g) g.dispose();
  return nonIdx;
}

/**
 * Emits a 3-sided flared buttress root fin (for Peepal / Banyan trees, only 4 tris!).
 */
function makeButtressRoot(angle, rOut, hTop) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const px = -s * 0.18;
  const pz = c * 0.18;

  const baseInL = [px, 0, pz];
  const baseInR = [-px, 0, -pz];
  const baseOut = [c * rOut, 0, s * rOut];
  const peak = [c * 0.22, hTop, s * 0.22];

  const pos = [];
  const push = (a, b, d) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
  push(baseInL, baseOut, peak);
  push(baseOut, baseInR, peak);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bakes art-directed stylized vertex colors onto a non-indexed faceted canopy geometry:
 *   - Sunlit top crown tips (`#668A3E` warm yellow-olive)
 *   - Rich mid canopy (`#345E2A` lush Delhi emerald)
 *   - Deep cool shaded underside (`#1F3D1D` forest green)
 * Plus subtle per-facet architectural plane variation so flat-shaded crowns sparkle!
 */
function bakeVertexGradient(geo, botHex, midHex, topHex, facetJitter = 0.032) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const spanY = Math.max(0.01, maxY - minY);

  const cBot = new THREE.Color(botHex);
  const cMid = new THREE.Color(midHex);
  const cTop = new THREE.Color(topHex);
  const tmp = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);

  // Process triangle-by-triangle so each facet gets clean directional + height gradient
  for (let i = 0; i < pos.count; i += 3) {
    // Deterministic subtle per-facet shading shift
    const jitter = (Math.sin(i * 1.73 + pos.getX(i) * 4.1) * 0.5) * facetJitter;

    for (let k = 0; k < 3; k++) {
      const vi = i + k;
      const y = pos.getY(vi);
      const ny = norm ? norm.getY(vi) : 0.4;
      const nx = norm ? norm.getX(vi) : 0;

      // Height factor [0..1] blended with upward normal & subtle sun-direction catchlight
      const hNorm = (y - minY) / spanY;
      const sunCatch = Math.max(0, ny * 0.55 + nx * 0.14 + 0.35);
      const t = Math.max(0, Math.min(1, hNorm * 0.62 + sunCatch * 0.48 - (ny < -0.15 ? 0.32 : 0)));

      if (t < 0.52) {
        tmp.copy(cBot).lerp(cMid, t / 0.52);
      } else {
        tmp.copy(cMid).lerp(cTop, (t - 0.52) / 0.48);
      }
      if (jitter !== 0) {
        tmp.offsetHSL(jitter * 0.25, 0, jitter);
      }
      colors[vi * 3] = tmp.r;
      colors[vi * 3 + 1] = tmp.g;
      colors[vi * 3 + 2] = tmp.b;
    }
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Build all 4 stylized low-poly architectural diorama Delhi tree species.
 * Budget: ~52–74 tris per tree -> ~155k tris total for ~2,600 trees (< 180k cap!).
 */
function buildTreeSpeciesGeometries() {
  // 1. NEEM — Broad layered faceted umbrella crown (~58 tris total)
  const neemTrunk = bakeVertexGradient(
    mergeGeometries([
      makeSculptedTrunkSeg(0.24, 0.42, 4.9, 5, 0, 2.45, 0, 0.02, -0.02),       // 10 tris
      makeSculptedTrunkSeg(0.11, 0.20, 2.8, 3, 0.72, 5.15, 0.24, 0.16, -0.54), // 6 tris
      makeSculptedTrunkSeg(0.10, 0.19, 2.7, 3, -0.68, 5.05, -0.26, -0.16, 0.52), // 6 tris
    ]),
    '#3E3228', '#5D4E40', '#736252', 0.015
  );
  const neemCanopy = bakeVertexGradient(
    mergeGeometries([
      // Broad lower faceted umbrella (7 sides = 14 tris)
      makeFacetedCanopyTier({ rx: 4.15, rz: 3.85, hDown: 1.05, hUp: 1.95, sides: 7, tx: 0.0, ty: 6.45, tz: 0.0, seed: 1.1 }),
      // Mid overlapping asymmetric wing (6 sides = 12 tris)
      makeFacetedCanopyTier({ rx: 3.15, rz: 2.85, hDown: 0.85, hUp: 1.65, sides: 6, tx: 1.55, ty: 7.45, tz: 0.55, tiltZ: -0.08, seed: 2.7 }),
      // Sunlit upper crown tier (5 sides = 10 tris)
      makeFacetedCanopyTier({ rx: 2.55, rz: 2.45, hDown: 0.70, hUp: 1.75, sides: 5, tx: -0.95, ty: 8.45, tz: -0.45, tiltX: 0.06, seed: 4.3 }),
    ]),
    '#1F3D1D', '#345E2A', '#668A3E', 0.036
  );

  // 2. ASHOKA — Tall slender tiered conical spire lining avenues & societies (~52 tris total)
  const ashokaTrunk = bakeVertexGradient(
    mergeGeometries([
      makeSculptedTrunkSeg(0.13, 0.23, 3.2, 5, 0, 1.6, 0), // 10 tris
    ]),
    '#3B3027', '#584B3E', '#6B5D4F', 0.012
  );
  const ashokaCanopy = bakeVertexGradient(
    mergeGeometries([
      // 4 crisp stacked 6-sided inverted-umbrella conical tiers (12 + 12 + 12 + 6 = 42 tris)
      makeFacetedCanopyTier({ rx: 1.85, rz: 1.85, hDown: 0.45, hUp: 2.85, sides: 6, ty: 3.35, rotY: 0.0, seed: 1.5, rimDroop: 0.25 }),
      makeFacetedCanopyTier({ rx: 1.52, rz: 1.52, hDown: 0.40, hUp: 2.75, sides: 6, ty: 5.25, rotY: 0.52, seed: 2.8, rimDroop: 0.22 }),
      makeFacetedCanopyTier({ rx: 1.18, rz: 1.18, hDown: 0.35, hUp: 2.55, sides: 6, ty: 7.15, rotY: 0.24, seed: 4.1, rimDroop: 0.18 }),
      makeFacetedCanopyTier({ rx: 0.80, rz: 0.80, hDown: 0.0, hUp: 2.35, sides: 6, ty: 8.95, rotY: 0.78, seed: 5.4, bottomCap: false }),
    ]),
    '#1A361A', '#2B5325', '#5B8238', 0.030
  );

  // 3. GULMOHAR — Wide flat layered umbrella canopy + vibrant coral-orange blossoms (~76 tris total)
  const gulmoharTrunk = bakeVertexGradient(
    mergeGeometries([
      makeSculptedTrunkSeg(0.21, 0.36, 4.0, 5, 0, 2.0, 0, 0.03, 0.02),         // 10 tris
      makeSculptedTrunkSeg(0.10, 0.17, 2.9, 3, 1.05, 4.55, 0.22, 0.12, -0.78), // 6 tris
      makeSculptedTrunkSeg(0.10, 0.17, 2.8, 3, -1.02, 4.50, -0.28, -0.15, 0.76), // 6 tris
    ]),
    '#41352A', '#5E5042', '#756657', 0.015
  );
  const gulmoharCanopy = bakeVertexGradient(
    mergeGeometries([
      // Signature wide, flat layered umbrella (7 + 5 + 5 = 34 tris)
      makeFacetedCanopyTier({ rx: 4.65, rz: 4.35, hDown: 0.78, hUp: 1.25, sides: 7, ty: 5.95, seed: 2.1 }),
      makeFacetedCanopyTier({ rx: 3.05, rz: 2.85, hDown: 0.62, hUp: 1.02, sides: 5, tx: 2.1, ty: 6.35, tz: 0.45, tiltZ: -0.05, seed: 3.4 }),
      makeFacetedCanopyTier({ rx: 2.95, rz: 2.75, hDown: 0.60, hUp: 0.98, sides: 5, tx: -1.95, ty: 6.45, tz: -0.55, tiltZ: 0.05, seed: 4.8 }),
    ]),
    '#23451E', '#3E6B2E', '#6E9441', 0.032
  );
  // Crisp faceted coral-orange blossom cushions perched on top of the flat canopy (4 * 5 = 20 tris)
  const gulmoharBlossoms = bakeVertexGradient(
    mergeGeometries([
      makeFacetedCanopyTier({ rx: 1.65, rz: 1.45, hDown: 0.0, hUp: 0.78, sides: 5, tx: 1.45, ty: 6.95, tz: 0.45, seed: 7.1, bottomCap: false }),
      makeFacetedCanopyTier({ rx: 1.50, rz: 1.35, hDown: 0.0, hUp: 0.72, sides: 5, tx: -1.55, ty: 6.95, tz: -0.40, seed: 8.3, bottomCap: false }),
      makeFacetedCanopyTier({ rx: 1.35, rz: 1.30, hDown: 0.0, hUp: 0.84, sides: 5, tx: 0.15, ty: 7.10, tz: 1.25, seed: 9.2, bottomCap: false }),
      makeFacetedCanopyTier({ rx: 1.30, rz: 1.20, hDown: 0.0, hUp: 0.80, sides: 5, tx: -0.20, ty: 7.15, tz: -1.25, seed: 10.4, bottomCap: false }),
    ]),
    '#B8361E', '#E05633', '#F57A42', 0.04
  );

  // 4. PEEPAL / BANYAN — Stately wide shade tree with sculpted buttress roots & multi-tier crown (~68 tris total)
  const peepalTrunk = bakeVertexGradient(
    mergeGeometries([
      makeSculptedTrunkSeg(0.32, 0.56, 5.1, 5, 0, 2.55, 0, -0.02, 0.02),         // 10 tris
      makeSculptedTrunkSeg(0.15, 0.24, 3.0, 3, 0.92, 5.45, -0.30, -0.18, -0.58), // 6 tris
      makeSculptedTrunkSeg(0.14, 0.23, 2.9, 3, -0.88, 5.35, 0.36, 0.20, 0.56),   // 6 tris
      makeButtressRoot(0.4, 1.15, 1.95),                                         // 2 tris
      makeButtressRoot(2.5, 1.10, 1.85),                                         // 2 tris
      makeButtressRoot(4.6, 1.18, 2.00),                                         // 2 tris
    ]),
    '#524A42', '#766D63', '#91887C', 0.015
  );
  const peepalCanopy = bakeVertexGradient(
    mergeGeometries([
      // Grand wide multi-tier shade canopy (14 + 10 + 10 + 10 = 44 tris -> 72 tris total)
      makeFacetedCanopyTier({ rx: 4.55, rz: 4.35, hDown: 1.25, hUp: 2.25, sides: 7, ty: 6.95, seed: 1.9 }),
      makeFacetedCanopyTier({ rx: 3.10, rz: 2.95, hDown: 0.95, hUp: 1.85, sides: 5, tx: 2.15, ty: 7.55, tz: -0.65, tiltZ: -0.07, seed: 3.1 }),
      makeFacetedCanopyTier({ rx: 3.00, rz: 2.90, hDown: 0.95, hUp: 1.80, sides: 5, tx: -2.05, ty: 7.45, tz: 0.70, tiltZ: 0.07, seed: 4.5 }),
      makeFacetedCanopyTier({ rx: 2.65, rz: 2.55, hDown: 0.85, hUp: 2.05, sides: 5, tx: 0.15, ty: 9.15, tz: 0.10, seed: 6.2 }),
    ]),
    '#1D3B1B', '#315A28', '#62883B', 0.036
  );

  return {
    neem: { trunk: neemTrunk, canopy: neemCanopy },
    ashoka: { trunk: ashokaTrunk, canopy: ashokaCanopy },
    gulmohar: { trunk: gulmoharTrunk, canopy: gulmoharCanopy, blossoms: gulmoharBlossoms },
    peepal: { trunk: peepalTrunk, canopy: peepalCanopy },
  };
}

/**
 * Lightweight GPU wind sway injected into foliage MeshStandardMaterial.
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
  material.customProgramCacheKey = () => `dwarka_wind_v2_${strength.toFixed(3)}`;
}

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
    segments.push({ x: mx, z: mz, len, angle, ax, az, bx, bz });

    const count = Math.max(1, Math.round(len / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      pillars.push({ x: ax + dx * t, z: az + dz * t, angle });
    }
  }
  return { segments, pillars };
}

// ---------------------------------------------------------------------------
// Main Export
// ---------------------------------------------------------------------------
export function buildNature(osmData, ctx) {
  const group = new THREE.Group();
  group.name = 'Sector10Nature';

  const rng = createRng(10075);
  const windTimeUniform = { value: 0 };

  const parks = Array.isArray(osmData?.parks) ? osmData.parks : [];
  const roads = Array.isArray(osmData?.roads) ? osmData.roads : [];
  const curated = ctx?.curated || null;
  const clearance = buildClearanceIndex(osmData, curated);

  // Shared procedural textures
  const grassTex = createGrassTexture();
  const trackTex = createTrackTexture();
  const plazaTex = createPlazaPaverTexture('#BFAEA0', '#A86E58', 0.24);
  const parkingTex = createParkingTexture();
  const courtBlueTex = createCourtTexture('blue');
  const courtClayTex = createCourtTexture('clay');

  // Rich lush park materials (never washed out or drab)
  const grassMat = new THREE.MeshStandardMaterial({
    name: 'ParkGrassMaterial',
    map: grassTex,
    color: '#d6e4c4',
    roughness: 0.93,
    metalness: 0.0,
  });
  const greenfieldMat = new THREE.MeshStandardMaterial({
    name: 'GreenfieldGrassMaterial',
    map: grassTex,
    color: '#c9d8b4',
    roughness: 0.94,
    metalness: 0.0,
  });
  const schoolLawnMat = new THREE.MeshStandardMaterial({
    name: 'SchoolLawnMaterial',
    map: grassTex,
    color: '#cde0b8',
    roughness: 0.92,
    metalness: 0.0,
  });
  const trackMat = new THREE.MeshStandardMaterial({
    name: 'JoggingTrackMaterial',
    map: trackTex,
    color: '#deb8a6',
    roughness: 0.88,
    metalness: 0.0,
  });
  const plazaMat = new THREE.MeshStandardMaterial({
    name: 'MarketplacePlazaMaterial',
    map: plazaTex,
    color: '#e2d7c8',
    roughness: 0.86,
    metalness: 0.0,
  });
  const parkingMat = new THREE.MeshStandardMaterial({
    name: 'ParkingLotMaterial',
    map: parkingTex,
    color: '#c8cacd',
    roughness: 0.89,
    metalness: 0.0,
  });
  const sportsFieldMat = new THREE.MeshStandardMaterial({
    name: 'SportsComplexFieldMaterial',
    map: grassTex,
    color: '#c4dcab',
    roughness: 0.91,
    metalness: 0.0,
  });
  const courtBlueMat = new THREE.MeshStandardMaterial({
    name: 'CourtBlueMaterial',
    map: courtBlueTex,
    roughness: 0.70,
    metalness: 0.04,
  });
  const courtClayMat = new THREE.MeshStandardMaterial({
    name: 'CourtClayMaterial',
    map: courtClayTex,
    roughness: 0.74,
    metalness: 0.02,
  });

  // ------------------------------------------------------------------
  // 1. PARKS, JOGGING LOOPS, SPORTS COMPLEX WALL & COURTS
  // ------------------------------------------------------------------
  const surfacesGroup = new THREE.Group();
  surfacesGroup.name = 'ParkSurfaces';
  group.add(surfacesGroup);

  const curbSegInstances = [];
  const curbPillarInstances = [];
  const yellowWallSegs = [];
  const yellowWallPillars = [];
  const benchInstances = [];
  const bollardInstances = [];
  const tennisNetInstances = [];
  const parkPolygonsForTrees = [];
  const shrubPlacements = [];

  for (let i = 0; i < parks.length; i++) {
    const p = parks[i];
    const kind = p.kind || 'park';
    const ring = cleanRing(p.points);
    if (ring.length < 3) continue;

    const area = p.area || Math.abs(polygonArea(ring));
    const shape = makeShape(p.points);
    if (!shape) continue;

    const isSportsComplexMain = p.id === 154160585 || /sports complex/i.test(p.name || '');

    // Blue & clay acrylic tennis / sports courts with 3D tennis nets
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

      if (shortLen >= 6.0 && longLen >= 12.0) {
        tennisNetInstances.push({ x: cx, z: cz, yaw: -angle, netWidth: shortLen * 0.72 });
      }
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

    // Crisp terracotta jogging loop on medium-to-large parks
    if ((kind === 'park' || kind === 'greenfield') && area >= 2000 && area <= 145000) {
      const outerTrack = insetPolygon(ring, 3.2);
      const innerLawn = outerTrack ? insetPolygon(outerTrack, 2.5) : null;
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

    // Iconic Pale Butter-Yellow DDA Boundary Wall (#F2DF86) + Cascading Bougainvillea
    // around Dwarka Sector 11 Sports Complex (exact match to sports_complex.jpg!)
    if (isSportsComplexMain) {
      const wallData = buildParkCurbData(ring, 9.5);
      for (const s of wallData.segments) {
        yellowWallSegs.push(s);
        // Cascade vibrant magenta & crimson bougainvillea right along the yellow DDA wall!
        const bougCount = Math.max(2, Math.floor(s.len / 11));
        for (let b = 0; b < bougCount; b++) {
          const t = (b + 0.25 + rng() * 0.5) / bougCount;
          const bx = s.ax + (s.bx - s.ax) * t;
          const bz = s.az + (s.bz - s.az) * t;
          // Perched spilling over the top of the butter-yellow wall (y ~ 1.72m) & at base
          shrubPlacements.push({
            x: bx,
            y: 1.62,
            z: bz,
            s: 0.95 + rng() * 0.65,
            rotY: rng() * Math.PI * 2,
            colorIdx: Math.floor(rng() * 3),
          });
        }
      }
      for (const pil of wallData.pillars) {
        yellowWallPillars.push(pil);
      }

      // Stylized dark-green Sports Complex entrance gate along SE Road 221 frontage
      const gateEdge = wallData.segments.reduce(
        (best, s) => (s.x > -200 && s.z > -760 && s.len > 40 ? s : best),
        wallData.segments[0]
      );
      if (gateEdge) {
        const gateGroup = new THREE.Group();
        gateGroup.name = 'SportsComplexEntranceGate';
        gateGroup.position.set(gateEdge.x, 0.04, gateEdge.z);
        gateGroup.rotation.y = gateEdge.angle + Math.PI * 0.5;

        const gatePillarMat = new THREE.MeshStandardMaterial({ color: '#F2DF86', roughness: 0.80 });
        const gateArchMat = new THREE.MeshStandardMaterial({ color: '#1E4D31', roughness: 0.45, metalness: 0.25 });
        const signTex = createSportsGateSignTexture();
        const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });

        const pL = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.8, 0.9), gatePillarMat);
        pL.position.set(-4.6, 1.9, 0);
        const pR = pL.clone();
        pR.position.set(4.6, 1.9, 0);
        const beam = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.35, 0.72), gateArchMat);
        beam.position.set(0, 4.15, 0);
        const signF = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.15), signMat);
        signF.position.set(0, 4.15, 0.37);
        const signB = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.15), signMat);
        signB.position.set(0, 4.15, -0.37);
        signB.rotation.y = Math.PI;
        gateGroup.add(pL, pR, beam, signF, signB);
        surfacesGroup.add(gateGroup);
      }
    } else if ((kind === 'park' || kind === 'school_ground') && area >= 1500 && area <= 160000) {
      // Low painted cream/terracotta pillared park boundary curbs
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

    // Park benches along perimeter walking paths
    if (kind === 'park' && area >= 3600) {
      const benchRing = insetPolygon(ring, 5.9);
      if (benchRing) {
        const [cx, cz] = polygonCentroid(ring);
        for (let k = 0; k < benchRing.length; k++) {
          const [ax, az] = benchRing[k];
          const [bx, bz] = benchRing[(k + 1) % benchRing.length];
          const edgeLen = Math.hypot(bx - ax, bz - az);
          const numBenches = Math.min(3, Math.floor(edgeLen / 42));
          for (let b = 0; b < numBenches; b++) {
            const t = (b + 0.5) / numBenches;
            const px = ax + (bx - ax) * t;
            const pz = az + (bz - az) * t;
            if (
              clearance.isNearRoad(px, pz, 2.4) ||
              clearance.isNearBuilding(px, pz, 3.0) ||
              clearance.isInCuratedExclusion(px, pz)
            ) {
              continue;
            }
            const yaw = Math.atan2(cx - px, cz - pz);
            benchInstances.push({ x: px, z: pz, yaw });
          }
        }
      }
    }

    if ((kind === 'marketplace' || (kind === 'park' && area >= 6000)) && ring.length <= 16) {
      for (let k = 0; k < ring.length; k += Math.max(1, Math.floor(ring.length / 6))) {
        const [bx, bz] = ring[k];
        if (clearance.isNearRoad(bx, bz, 0.6)) continue;
        bollardInstances.push({ x: bx, z: bz });
      }
    }

    if (
      kind === 'park' ||
      kind === 'greenfield' ||
      kind === 'school_ground' ||
      kind === 'grass' ||
      isSportsComplexMain
    ) {
      parkPolygonsForTrees.push({ ring, kind, area, name: p.name || '', isSportsComplexMain, bb: polygonBounds(ring) });
    }
  }

  const dummy = new THREE.Object3D();

  // Batched Pale Butter-Yellow DDA Boundary Wall (#F2DF86) for Sports Complex
  if (yellowWallSegs.length > 0) {
    const wallMat = new THREE.MeshStandardMaterial({
      name: 'SportsComplexButterYellowWallMat',
      color: '#F2DF86',
      roughness: 0.82,
      metalness: 0.0,
    });
    const copingMat = new THREE.MeshStandardMaterial({
      name: 'SportsComplexWallCopingMat',
      color: '#E5D59A',
      roughness: 0.78,
    });
    const grilleMat = new THREE.MeshStandardMaterial({
      name: 'SportsComplexWallGrilleMat',
      color: '#20452C',
      roughness: 0.5,
      metalness: 0.6,
    });

    const wallGeo = new THREE.BoxGeometry(0.36, 1.75, 1.0);
    const copingGeo = new THREE.BoxGeometry(0.46, 0.14, 1.0);
    const railGeo = new THREE.BoxGeometry(0.08, 0.42, 1.0);

    const wallMesh = new THREE.InstancedMesh(wallGeo, wallMat, yellowWallSegs.length);
    const copingMesh = new THREE.InstancedMesh(copingGeo, copingMat, yellowWallSegs.length);
    const railMesh = new THREE.InstancedMesh(railGeo, grilleMat, yellowWallSegs.length);
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    wallMesh.name = 'SportsComplexYellowDDAWall';

    for (let i = 0; i < yellowWallSegs.length; i++) {
      const s = yellowWallSegs[i];
      dummy.position.set(s.x, 0.88, s.z);
      dummy.rotation.set(0, s.angle, 0);
      dummy.scale.set(1, 1, s.len);
      dummy.updateMatrix();
      wallMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 1.80, s.z);
      dummy.updateMatrix();
      copingMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x, 2.08, s.z);
      dummy.updateMatrix();
      railMesh.setMatrixAt(i, dummy.matrix);
    }
    wallMesh.instanceMatrix.needsUpdate = true;
    copingMesh.instanceMatrix.needsUpdate = true;
    railMesh.instanceMatrix.needsUpdate = true;
    surfacesGroup.add(wallMesh, copingMesh, railMesh);

    if (yellowWallPillars.length > 0) {
      const pilGeo = new THREE.BoxGeometry(0.56, 2.25, 0.56);
      const pilMesh = new THREE.InstancedMesh(pilGeo, wallMat, yellowWallPillars.length);
      pilMesh.castShadow = true;
      pilMesh.receiveShadow = true;
      for (let i = 0; i < yellowWallPillars.length; i++) {
        const pil = yellowWallPillars[i];
        dummy.position.set(pil.x, 1.125, pil.z);
        dummy.rotation.set(0, pil.angle, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pilMesh.setMatrixAt(i, dummy.matrix);
      }
      pilMesh.instanceMatrix.needsUpdate = true;
      surfacesGroup.add(pilMesh);
    }
  }

  // Batched 3D Tennis Nets for Sports Complex Courts
  if (tennisNetInstances.length > 0) {
    const netGeo = new THREE.BoxGeometry(0.06, 0.92, 1.0);
    const netMat = new THREE.MeshStandardMaterial({
      color: '#F4F3EE',
      roughness: 0.7,
      transparent: true,
      opacity: 0.82,
    });
    const postGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.08, 6);
    const postMat = new THREE.MeshStandardMaterial({ color: '#1E4D31', roughness: 0.45, metalness: 0.5 });

    const netMesh = new THREE.InstancedMesh(netGeo, netMat, tennisNetInstances.length);
    const postMesh = new THREE.InstancedMesh(postGeo, postMat, tennisNetInstances.length * 2);
    for (let i = 0; i < tennisNetInstances.length; i++) {
      const n = tennisNetInstances[i];
      dummy.position.set(n.x, 0.50, n.z);
      dummy.rotation.set(0, n.yaw, 0);
      dummy.scale.set(1, 1, n.netWidth);
      dummy.updateMatrix();
      netMesh.setMatrixAt(i, dummy.matrix);

      const sinY = Math.sin(n.yaw);
      const cosY = Math.cos(n.yaw);
      const halfN = n.netWidth * 0.5;
      dummy.scale.set(1, 1, 1);
      dummy.position.set(n.x + sinY * halfN, 0.56, n.z + cosY * halfN);
      dummy.updateMatrix();
      postMesh.setMatrixAt(i * 2, dummy.matrix);

      dummy.position.set(n.x - sinY * halfN, 0.56, n.z - cosY * halfN);
      dummy.updateMatrix();
      postMesh.setMatrixAt(i * 2 + 1, dummy.matrix);
    }
    netMesh.instanceMatrix.needsUpdate = true;
    postMesh.instanceMatrix.needsUpdate = true;
    surfacesGroup.add(netMesh, postMesh);
  }

  // Batched low cream/terracotta park boundary curbs
  if (curbSegInstances.length > 0) {
    const curbBaseGeo = new THREE.BoxGeometry(0.32, 0.34, 1.0);
    const curbBaseMat = new THREE.MeshStandardMaterial({
      name: 'ParkCurbCreamMaterial',
      color: '#e2d7c3',
      roughness: 0.88,
      metalness: 0.0,
    });
    const curbMesh = new THREE.InstancedMesh(curbBaseGeo, curbBaseMat, curbSegInstances.length);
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
    const pilMat = new THREE.MeshStandardMaterial({ color: '#e2d7c3', roughness: 0.86 });
    const capGeo = new THREE.BoxGeometry(0.56, 0.11, 0.56);
    const capMat = new THREE.MeshStandardMaterial({ color: '#b4694d', roughness: 0.82 });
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

  // ------------------------------------------------------------------
  // 1B. AUTHENTIC METRO–MELA WILD SCRUB PLOT & DIRT PATHS
  //     (x: -185..-105, z: 340..460 — matching metro_station.jpg)
  // ------------------------------------------------------------------
  const scrubGroup = new THREE.Group();
  scrubGroup.name = 'MetroMelaWildScrubPlot';
  group.add(scrubGroup);

  const dustyEarthTex = createDustyEarthTexture();
  const dustyEarthMat = new THREE.MeshStandardMaterial({
    name: 'DelhiDustyEarthMaterial',
    map: dustyEarthTex,
    color: '#d8ccb2',
    roughness: 0.95,
    metalness: 0.0,
  });

  // Soft irregular dusty ochre clearings between Metro Parking & Ramlila Mela
  const scrubClearings = [
    { x: -162, z: 414, rx: 22, rz: 16, rot: 0.58 },
    { x: -136, z: 386, rx: 14, rz: 11, rot: 0.42 },
    { x: -116, z: 356, rx: 13, rz: 10, rot: 0.65 },
  ];
  for (const cl of scrubClearings) {
    if (clearance.isNearRoad(cl.x, cl.z, 2.0) || clearance.isInCuratedExclusion(cl.x, cl.z)) continue;
    const cGeo = new THREE.CircleGeometry(1, 14);
    cGeo.rotateX(-Math.PI / 2);
    cGeo.scale(cl.rx, 1, cl.rz);
    const cMesh = new THREE.Mesh(cGeo, dustyEarthMat);
    cMesh.position.set(cl.x, 0.017, cl.z);
    cMesh.rotation.y = cl.rot;
    cMesh.receiveShadow = true;
    scrubGroup.add(cMesh);
  }

  // Winding worn dirt footpaths across the Metro–Mela scrub plot
  const dirtPathWaypoints = [
    [-176, 428],
    [-162, 412],
    [-146, 396],
    [-132, 376],
    [-116, 355],
  ];
  for (let i = 0; i < dirtPathWaypoints.length - 1; i++) {
    const [ax, az] = dirtPathWaypoints[i];
    const [bx, bz] = dirtPathWaypoints[i + 1];
    const mx = (ax + bx) * 0.5;
    const mz = (az + bz) * 0.5;
    if (clearance.isNearRoad(mx, mz, 1.5) || clearance.isInCuratedExclusion(mx, mz)) continue;
    const len = Math.hypot(bx - ax, bz - az);
    const segGeo = new THREE.PlaneGeometry(2.3, len + 0.8);
    segGeo.rotateX(-Math.PI / 2);
    const segMesh = new THREE.Mesh(segGeo, dustyEarthMat);
    segMesh.position.set(mx, 0.023, mz);
    segMesh.rotation.y = Math.atan2(bx - ax, bz - az);
    segMesh.receiveShadow = true;
    scrubGroup.add(segMesh);
  }

  // Collect authentic Delhi wild keekar/neem scrub bushes & dry golden-grass tufts
  const wildScrubInstances = [];
  const dryTuftInstances = [];
  for (let gx = -184; gx <= -106; gx += 7.5) {
    for (let gz = 342; gz <= 456; gz += 7.5) {
      const sx = gx + (rng() - 0.5) * 6.2;
      const sz = gz + (rng() - 0.5) * 6.2;
      if (
        clearance.isInCuratedExclusion(sx, sz) ||
        clearance.isNearRoad(sx, sz, 2.2) ||
        clearance.isNearMetro(sx, sz, 13.0) ||
        clearance.isNearBuilding(sx, sz, 3.0)
      ) {
        continue;
      }
      if (rng() < 0.62) {
        wildScrubInstances.push({
          x: sx,
          z: sz,
          s: 0.72 + rng() * 0.92,
          sy: 0.62 + rng() * 0.78,
          rotY: rng() * Math.PI * 2,
        });
      } else {
        dryTuftInstances.push({
          x: sx,
          z: sz,
          s: 0.85 + rng() * 0.85,
          rotY: rng() * Math.PI * 2,
        });
      }
    }
  }

  // ------------------------------------------------------------------
  // 1C. LANDSCAPED DDA NEIGHBOURHOOD PARKS IN EMPTY GREEN POCKETS
  //     (a) North of Metro Viaduct:  x -340..-90, z 185..310
  //     (b) Central pocket:          x   20..125, z  25..155
  //     (c) Bharat Vandana buffer:   x -360..-90, z 500..650
  //     (d) West border behind Max:  x -760..-520, z  80..480
  // ------------------------------------------------------------------
  const neighbourhoodParksGroup = new THREE.Group();
  neighbourhoodParksGroup.name = 'DDANeighbourhoodParks';
  group.add(neighbourhoodParksGroup);

  const pocketParkSpecs = [
    // (a) North of Metro Viaduct
    { name: 'DDA_Park_NorthViaduct_East', cx: -158, cz: 196, radius: 24, hasGazebo: true },
    { name: 'DDA_Park_NorthViaduct_Mid', cx: -112, cz: 236, radius: 19, hasGazebo: false },
    { name: 'DDA_Park_NorthViaduct_West', cx: -322, cz: 244, radius: 15, hasGazebo: false },
    // (b) Central pocket between Venkteshwara School & Hero Society
    { name: 'DDA_Park_Central_Main', cx: 92, cz: 120, radius: 15.5, hasGazebo: true },
    { name: 'DDA_Park_Central_North', cx: 24, cz: 50, radius: 13.0, hasGazebo: false },
    // (c) South/West of Welcomhotel & PNB HQ (Bharat Vandana green buffer)
    { name: 'DDA_Park_BharatVandana_Buffer', cx: -264, cz: 640, radius: 13.0, hasGazebo: true },
    // (d) West border behind Max Hospital & West Mela
    { name: 'DDA_Park_WestBorder_North', cx: -732, cz: 135, radius: 26, hasGazebo: true },
    { name: 'DDA_Park_WestBorder_Mid', cx: -654, cz: 214, radius: 22, hasGazebo: false },
    { name: 'DDA_Park_WestBorder_South', cx: -735, cz: 395, radius: 26, hasGazebo: true },
  ];

  const parkPlazaNoTreeCircles = [];
  const hedgeInstances = [];
  const gazeboInstances = [];

  for (const pk of pocketParkSpecs) {
    const { cx, cz, radius, hasGazebo, name } = pk;
    const plazaR = Math.min(6.2, radius * 0.28);
    const trackOuter = radius - 1.8;
    const trackInner = Math.max(plazaR + 2.0, radius - 4.6);

    // Manicured emerald circular park lawn
    const lawnGeo = new THREE.CircleGeometry(radius, 24);
    lawnGeo.rotateX(-Math.PI / 2);
    const lawnMesh = new THREE.Mesh(lawnGeo, grassMat);
    lawnMesh.position.set(cx, 0.025, cz);
    lawnMesh.receiveShadow = true;
    lawnMesh.name = name;
    neighbourhoodParksGroup.add(lawnMesh);

    // Red-sandstone jogging path ring
    const ringGeo = new THREE.RingGeometry(trackInner, trackOuter, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMesh = new THREE.Mesh(ringGeo, trackMat);
    ringMesh.position.set(cx, 0.034, cz);
    ringMesh.receiveShadow = true;
    neighbourhoodParksGroup.add(ringMesh);

    // 4 radial red-sandstone garden spokes connecting jogging loop to central plaza
    const spokeLen = trackInner - plazaR + 0.6;
    if (spokeLen > 1.0) {
      const spokeMid = plazaR + spokeLen * 0.5 - 0.3;
      const spokeGeo = new THREE.PlaneGeometry(1.8, spokeLen);
      spokeGeo.rotateX(-Math.PI / 2);
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2 + 0.65;
        const sm = new THREE.Mesh(spokeGeo, trackMat);
        sm.position.set(cx + Math.sin(ang) * spokeMid, 0.035, cz + Math.cos(ang) * spokeMid);
        sm.rotation.y = ang;
        sm.receiveShadow = true;
        neighbourhoodParksGroup.add(sm);
      }
    }

    // Central paved sandstone plaza circle
    const plazaGeo = new THREE.CircleGeometry(plazaR, 20);
    plazaGeo.rotateX(-Math.PI / 2);
    const plazaMesh = new THREE.Mesh(plazaGeo, plazaMat);
    plazaMesh.position.set(cx, 0.039, cz);
    plazaMesh.receiveShadow = true;
    neighbourhoodParksGroup.add(plazaMesh);

    // Keep trees out of central plaza & gazebo; allow lush trees around the outer park lawn
    parkPlazaNoTreeCircles.push({ x: cx, z: cz, r: plazaR + 3.2 });

    if (hasGazebo) {
      gazeboInstances.push({ x: cx, z: cz, scale: radius >= 22 ? 1.05 : 0.88 });
    }

    // Park benches facing inward along the jogging ring
    const benchR = trackInner - 0.9;
    const nBenches = radius >= 20 ? 6 : 4;
    for (let k = 0; k < nBenches; k++) {
      const ang = (k / nBenches) * Math.PI * 2 + 0.32;
      const bx = cx + Math.sin(ang) * benchR;
      const bz = cz + Math.cos(ang) * benchR;
      if (clearance.isNearRoad(bx, bz, 2.0)) continue;
      benchInstances.push({ x: bx, z: bz, yaw: Math.atan2(cx - bx, cz - bz) });
    }

    // Low manicured emerald hedge arcs ringing the outer park perimeter
    const hedgeR = radius - 0.8;
    const nHedges = Math.max(8, Math.floor((Math.PI * 2 * hedgeR) / 9.5));
    for (let k = 0; k < nHedges; k++) {
      // Leave 4 clean walkway openings aligned with radial spokes
      const ang = (k / nHedges) * Math.PI * 2 + 0.65;
      const rem = (((ang - 0.65) % (Math.PI * 0.5)) + Math.PI * 0.5) % (Math.PI * 0.5);
      if (rem < 0.16 || rem > Math.PI * 0.5 - 0.16) continue;
      const hx = cx + Math.sin(ang) * hedgeR;
      const hz = cz + Math.cos(ang) * hedgeR;
      if (clearance.isNearRoad(hx, hz, 1.8) || clearance.isInCuratedExclusion(hx, hz)) continue;
      hedgeInstances.push({ x: hx, z: hz, yaw: ang + Math.PI * 0.5, len: 3.4 });
    }

    // Bougainvillea accents near the plaza perimeter
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + 1.05;
      const sx = cx + Math.sin(ang) * (plazaR + 1.8);
      const sz = cz + Math.cos(ang) * (plazaR + 1.8);
      if (!clearance.isNearRoad(sx, sz, 2.0) && !clearance.isInCuratedExclusion(sx, sz)) {
        shrubPlacements.push({
          x: sx,
          y: 0.02,
          z: sz,
          s: 0.72 + rng() * 0.42,
          rotY: rng() * Math.PI * 2,
          colorIdx: Math.floor(rng() * 3),
        });
      }
    }
  }

  // Batched Octagonal DDA Stone Gazebo Pavilions (3 draw calls total)
  if (gazeboInstances.length > 0) {
    const stoneParts = [
      new THREE.CylinderGeometry(3.2, 3.45, 0.34, 8).translate(0, 0.17, 0).toNonIndexed(),
    ];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      stoneParts.push(
        new THREE.CylinderGeometry(0.14, 0.17, 2.75, 6)
          .translate(Math.cos(a) * 2.55, 1.70, Math.sin(a) * 2.55)
          .toNonIndexed()
      );
    }
    const gazeboStoneGeo = mergeGeometries(stoneParts);
    for (const g of stoneParts) g.dispose();

    const gazeboRoofGeo = new THREE.ConeGeometry(3.85, 1.65, 8);
    gazeboRoofGeo.translate(0, 3.85, 0);

    const gazeboStoneMat = new THREE.MeshStandardMaterial({
      name: 'DDAGazeboSandstoneMat',
      color: '#DFC9AA',
      roughness: 0.84,
      flatShading: true,
    });
    const gazeboRoofMat = new THREE.MeshStandardMaterial({
      name: 'DDAGazeboRoofMat',
      color: '#B55540',
      roughness: 0.76,
      flatShading: true,
    });

    const gStoneMesh = new THREE.InstancedMesh(gazeboStoneGeo, gazeboStoneMat, gazeboInstances.length);
    const gRoofMesh = new THREE.InstancedMesh(gazeboRoofGeo, gazeboRoofMat, gazeboInstances.length);
    gStoneMesh.castShadow = true;
    gStoneMesh.receiveShadow = true;
    gRoofMesh.castShadow = true;
    gRoofMesh.receiveShadow = true;
    gStoneMesh.name = 'DDAParkGazebosStone';
    gRoofMesh.name = 'DDAParkGazebosRoof';

    for (let i = 0; i < gazeboInstances.length; i++) {
      const gz = gazeboInstances[i];
      dummy.position.set(gz.x, 0.04, gz.z);
      dummy.rotation.set(0, 0.35, 0);
      dummy.scale.set(gz.scale, gz.scale, gz.scale);
      dummy.updateMatrix();
      gStoneMesh.setMatrixAt(i, dummy.matrix);
      gRoofMesh.setMatrixAt(i, dummy.matrix);
    }
    gStoneMesh.instanceMatrix.needsUpdate = true;
    gRoofMesh.instanceMatrix.needsUpdate = true;
    neighbourhoodParksGroup.add(gStoneMesh, gRoofMesh);
  }

  // Batched Low Trimmed Park Hedges
  if (hedgeInstances.length > 0) {
    const hedgeGeo = new THREE.BoxGeometry(0.95, 0.78, 1.0);
    hedgeGeo.translate(0, 0.39, 0);
    const hedgeMat = new THREE.MeshStandardMaterial({
      name: 'DDAParkHedgeMat',
      color: '#2F5926',
      roughness: 0.88,
      flatShading: true,
    });
    const hedgeMesh = new THREE.InstancedMesh(hedgeGeo, hedgeMat, hedgeInstances.length);
    hedgeMesh.castShadow = true;
    hedgeMesh.receiveShadow = true;
    hedgeMesh.name = 'DDAParkHedges';
    for (let i = 0; i < hedgeInstances.length; i++) {
      const h = hedgeInstances[i];
      dummy.position.set(h.x, 0.02, h.z);
      dummy.rotation.set(0, h.yaw, 0);
      dummy.scale.set(1, 1, h.len);
      dummy.updateMatrix();
      hedgeMesh.setMatrixAt(i, dummy.matrix);
    }
    hedgeMesh.instanceMatrix.needsUpdate = true;
    neighbourhoodParksGroup.add(hedgeMesh);
  }

  // Batched Delhi Wild Keekar/Neem Scrub & Dry Wild Grass Tufts (Metro–Mela plot)
  if (wildScrubInstances.length > 0) {
    const scrubGeo = bakeVertexGradient(
      mergeGeometries([
        makeFacetedCanopyTier({ rx: 1.55, rz: 1.35, hDown: 0.25, hUp: 0.95, sides: 5, ty: 0.55, seed: 1.7 }),
        makeFacetedCanopyTier({ rx: 1.15, rz: 1.05, hDown: 0.20, hUp: 0.78, sides: 5, tx: 0.85, ty: 0.45, tz: 0.40, seed: 3.1 }),
        makeFacetedCanopyTier({ rx: 0.95, rz: 0.90, hDown: 0.18, hUp: 0.68, sides: 5, tx: -0.75, ty: 0.42, tz: -0.35, seed: 4.9 }),
      ]),
      '#2B421E', '#4C6B32', '#7C924B', 0.04
    );
    const scrubMat = new THREE.MeshStandardMaterial({
      name: 'DelhiWildScrubMaterial',
      color: '#ffffff',
      vertexColors: true,
      flatShading: true,
      roughness: 0.90,
    });
    const scrubMesh = new THREE.InstancedMesh(scrubGeo, scrubMat, wildScrubInstances.length);
    scrubMesh.castShadow = true;
    scrubMesh.receiveShadow = true;
    scrubMesh.name = 'DelhiWildScrubBushes';
    for (let i = 0; i < wildScrubInstances.length; i++) {
      const w = wildScrubInstances[i];
      dummy.position.set(w.x, 0.02, w.z);
      dummy.rotation.set(0, w.rotY, 0);
      dummy.scale.set(w.s, w.sy, w.s);
      dummy.updateMatrix();
      scrubMesh.setMatrixAt(i, dummy.matrix);
    }
    scrubMesh.instanceMatrix.needsUpdate = true;
    scrubGroup.add(scrubMesh);
  }

  if (dryTuftInstances.length > 0) {
    const tuftGeo = bakeVertexGradient(
      mergeGeometries([
        makeFacetedCanopyTier({ rx: 1.25, rz: 1.15, hDown: 0.0, hUp: 0.52, sides: 5, ty: 0.08, seed: 6.2, bottomCap: false }),
        makeFacetedCanopyTier({ rx: 0.90, rz: 0.85, hDown: 0.0, hUp: 0.44, sides: 5, tx: 0.55, ty: 0.06, tz: -0.32, seed: 7.4, bottomCap: false }),
      ]),
      '#7A7242', '#9D9256', '#C0B16D', 0.035
    );
    const tuftMat = new THREE.MeshStandardMaterial({
      name: 'DelhiDryGrassTuftMaterial',
      color: '#ffffff',
      vertexColors: true,
      flatShading: true,
      roughness: 0.94,
    });
    const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, dryTuftInstances.length);
    tuftMesh.receiveShadow = true;
    tuftMesh.name = 'DelhiWildGrassTufts';
    for (let i = 0; i < dryTuftInstances.length; i++) {
      const d = dryTuftInstances[i];
      dummy.position.set(d.x, 0.015, d.z);
      dummy.rotation.set(0, d.rotY, 0);
      dummy.scale.set(d.s, d.s, d.s);
      dummy.updateMatrix();
      tuftMesh.setMatrixAt(i, dummy.matrix);
    }
    tuftMesh.instanceMatrix.needsUpdate = true;
    scrubGroup.add(tuftMesh);
  }

  // Batched DDA Park Benches (includes benches from OSM parks + new neighbourhood parks)
  if (benchInstances.length > 0) {
    const benchWoodGeo = mergeGeometries([
      new THREE.BoxGeometry(1.75, 0.08, 0.46).translate(0, 0.48, 0).toNonIndexed(),
      new THREE.BoxGeometry(1.75, 0.42, 0.07).translate(0, 0.78, -0.2).toNonIndexed(),
    ]);
    const benchIronGeo = mergeGeometries([
      new THREE.BoxGeometry(0.08, 0.48, 0.44).translate(-0.76, 0.24, 0).toNonIndexed(),
      new THREE.BoxGeometry(0.08, 0.48, 0.44).translate(0.76, 0.24, 0).toNonIndexed(),
    ]);
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7d4d2c', roughness: 0.78 });
    const ironMat = new THREE.MeshStandardMaterial({ color: '#27382d', roughness: 0.52, metalness: 0.65 });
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
  // 2. DENSE LUSH DELHI TREE CANOPY (Core Sector 10 + Pocket Parks + ~900 Horizon Belt!)
  // ------------------------------------------------------------------
  const treePlacements = {
    neem: [],
    ashoka: [],
    gulmohar: [],
    peepal: [],
  };
  const CORE_MAX_TREES = 2820;
  const OUTER_BELT_TARGET = 900;
  let totalTrees = 0;

  function isInParkPlaza(x, z) {
    for (let i = 0; i < parkPlazaNoTreeCircles.length; i++) {
      const c = parkPlazaNoTreeCircles[i];
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz < c.r * c.r) return true;
    }
    return false;
  }

  function pickSpecies(context) {
    const r = rng();
    if (context === 'avenue_major') {
      if (r < 0.44) return 'neem';
      if (r < 0.66) return 'peepal';
      if (r < 0.82) return 'gulmohar';
      return 'ashoka';
    }
    if (context === 'avenue_minor') {
      if (r < 0.40) return 'neem';
      if (r < 0.72) return 'ashoka';
      if (r < 0.86) return 'peepal';
      return 'gulmohar';
    }
    if (context === 'boundary') {
      if (r < 0.56) return 'ashoka';
      if (r < 0.86) return 'neem';
      return 'gulmohar';
    }
    // park / grove / greenbelt / horizon
    if (r < 0.38) return 'neem';
    if (r < 0.60) return 'peepal';
    if (r < 0.84) return 'ashoka';
    return 'gulmohar';
  }

  function tryAddTree(
    x,
    z,
    species,
    minSpacing,
    scaleMin = 0.82,
    scaleMax = 1.24,
    maxCap = CORE_MAX_TREES,
    allowOuterRadius = false
  ) {
    if (totalTrees >= maxCap) return false;
    if (!allowOuterRadius && (Math.abs(x) > 890 || Math.abs(z) > 920)) return false;
    if (isInParkPlaza(x, z)) return false;
    if (clearance.isInCuratedExclusion(x, z)) return false;
    if (clearance.isNearStation(x, z)) return false;
    if (clearance.isNearMetro(x, z, allowOuterRadius ? 16.0 : 14.5)) return false;
    if (clearance.isNearRoad(x, z, allowOuterRadius ? 3.2 : 2.3)) return false;
    if (clearance.isNearBuilding(x, z, 3.6)) return false;
    if (clearance.isInBlockedZone(x, z)) return false;
    if (!clearance.canPlaceTree(x, z, minSpacing)) return false;

    const scale = scaleMin + rng() * (scaleMax - scaleMin);
    const scaleY = scale * (0.90 + rng() * 0.22);
    const rotY = rng() * Math.PI * 2;
    treePlacements[species].push({
      x,
      z,
      sx: scale,
      sy: scaleY,
      sz: scale * (0.92 + rng() * 0.16),
      rotY,
    });
    clearance.registerTree(x, z);
    totalTrees++;
    return true;
  }

  // Pass 2A: Dense Avenue & Median Trees along ALL Secondary, Tertiary & Residential Roads
  const avenueRoads = roads.filter(
    (r) => r.type === 'secondary' || r.type === 'tertiary' || r.type === 'residential'
  );
  avenueRoads.sort((a, b) => (b.width || 7) - (a.width || 7));

  for (const r of avenueRoads) {
    const pts = r.points;
    if (!Array.isArray(pts) || pts.length < 2) continue;
    const isMajor = r.type === 'secondary' || r.type === 'tertiary';
    const halfW = (r.width || 7.5) * 0.5;
    const offsetDist = halfW + (isMajor ? 5.2 : 3.6);
    const step = isMajor ? 12.2 : 16.5;

    let accum = rng() * 5;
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
      let guard = 0;
      while (d < len && guard++ < 800) {
        const t = d / len;
        const px = ax + dx * t;
        const pz = az + dz * t;
        for (const side of [-1, 1]) {
          if (!isMajor && rng() < 0.16) continue;
          const tx = px + nx * side * offsetDist + (rng() - 0.5) * 1.1;
          const tz = pz + nz * side * offsetDist + (rng() - 0.5) * 1.1;
          const species = pickSpecies(isMajor ? 'avenue_major' : 'avenue_minor');
          const minSp = isMajor ? 9.2 : 10.6;
          tryAddTree(tx, tz, species, minSp, isMajor ? 0.90 : 0.78, isMajor ? 1.32 : 1.14);
        }
        d += step * (0.85 + rng() * 0.30);
      }
      accum = d - len;
    }
  }

  // Pass 2B: Society Perimeter Ashoka/Neem Belts + Venkteshwara School Outer Frame
  const perimeterFrames = [];
  if (Array.isArray(curated?.societyCompounds)) {
    for (const sc of curated.societyCompounds) {
      perimeterFrames.push({ cx: sc.center[0], cz: sc.center[1], w: sc.w + 9, d: sc.d + 9, angle: sc.angle ?? 0.65, step: 11.5 });
    }
  }
  if (curated?.heroLandmarks?.venkteshwaraSchool) {
    const vs = curated.heroLandmarks.venkteshwaraSchool;
    perimeterFrames.push({ cx: vs.center[0], cz: vs.center[1], w: vs.width + 11, d: vs.depth + 11, angle: vs.angle ?? 0.65, step: 10.5 });
  }

  for (const fr of perimeterFrames) {
    const cos = Math.cos(fr.angle);
    const sin = Math.sin(fr.angle);
    const hw = fr.w * 0.5;
    const hd = fr.d * 0.5;
    const corners = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ].map(([lx, lz]) => [fr.cx + lx * cos - lz * sin, fr.cz + lx * sin + lz * cos]);

    for (let e = 0; e < 4; e++) {
      const [ax, az] = corners[e];
      const [bx, bz] = corners[(e + 1) % 4];
      const edgeLen = Math.hypot(bx - ax, bz - az);
      const count = Math.max(2, Math.floor(edgeLen / fr.step));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        const px = ax + (bx - ax) * t + (rng() - 0.5) * 1.4;
        const pz = az + (bz - az) * t + (rng() - 0.5) * 1.4;
        tryAddTree(px, pz, pickSpecies('boundary'), 8.8, 0.84, 1.24);
      }
    }
  }

  // Pass 2C: Priority Dense Groves inside the 4 DDA Neighbourhood Park Pockets + Metro–Mela Saplings
  // Scattered young neem saplings inside the Metro–Mela wild scrub plot
  for (let gx = -182; gx <= -108; gx += 15) {
    for (let gz = 345; gz <= 454; gz += 15) {
      if (rng() < 0.35) continue;
      const jx = gx + (rng() - 0.5) * 9;
      const jz = gz + (rng() - 0.5) * 9;
      tryAddTree(jx, jz, rng() < 0.78 ? 'neem' : 'peepal', 11.0, 0.56, 0.84);
    }
  }
  // Planted BEFORE generic grid infill so every empty pocket gets rich, intentional park canopy!
  const pocketGroveRects = [
    { x0: -340, x1: -90, z0: 185, z1: 310, step: 11.5, minSp: 8.6 }, // (a) North of Metro Viaduct
    { x0: 20, x1: 125, z0: 25, z1: 155, step: 10.8, minSp: 8.2 },    // (b) Central pocket
    { x0: -360, x1: -90, z0: 500, z1: 655, step: 11.2, minSp: 8.4 }, // (c) Bharat Vandana buffer
    { x0: -760, x1: -520, z0: 80, z1: 480, step: 12.2, minSp: 9.0 }, // (d) West border behind Max & Mela
  ];
  for (const rect of pocketGroveRects) {
    for (let gx = rect.x0; gx <= rect.x1; gx += rect.step) {
      for (let gz = rect.z0; gz <= rect.z1; gz += rect.step) {
        if (rng() < 0.14) continue;
        const jx = gx + (rng() - 0.5) * rect.step * 0.78;
        const jz = gz + (rng() - 0.5) * rect.step * 0.78;
        tryAddTree(jx, jz, pickSpecies('park'), rect.minSp, 0.86, 1.32);
      }
    }
  }

  // Pass 2D: Dense Park Groves, Sports Complex Canopy Belt & Bougainvillea Shrubs
  for (const park of parkPolygonsForTrees) {
    const { ring, kind, area, name, isSportsComplexMain, bb } = park;
    const isSchool = kind === 'school_ground';
    const isOpenGround = /socio|ramlila|cultural/i.test(name) || kind === 'greenfield';

    // Lush perimeter tree belt
    const edgeOffset = isSportsComplexMain ? 5.2 : 4.2;
    const edgeInset = insetPolygon(ring, edgeOffset);
    if (edgeInset && area >= 1200) {
      for (let i = 0; i < edgeInset.length; i++) {
        const [ax, az] = edgeInset[i];
        const [bx, bz] = edgeInset[(i + 1) % edgeInset.length];
        const edgeLen = Math.hypot(bx - ax, bz - az);
        const step = isSportsComplexMain ? 11.5 : 13.0;
        const count = Math.floor(edgeLen / step);
        for (let k = 0; k < count; k++) {
          if (rng() < 0.12) continue;
          const t = (k + 0.3 + rng() * 0.4) / Math.max(1, count);
          const px = ax + (bx - ax) * t;
          const pz = az + (bz - az) * t;
          const species = isSchool && rng() < 0.55 ? 'ashoka' : pickSpecies('park');
          tryAddTree(px, pz, species, 9.0, 0.86, 1.32);

          if (!isSchool && !isSportsComplexMain && rng() < 0.34 && shrubPlacements.length < 480) {
            const sx = px + (rng() - 0.5) * 4.5;
            const sz = pz + (rng() - 0.5) * 4.5;
            if (
              !clearance.isNearRoad(sx, sz, 2.0) &&
              !clearance.isNearBuilding(sx, sz, 2.5) &&
              !clearance.isInCuratedExclusion(sx, sz)
            ) {
              shrubPlacements.push({
                x: sx,
                y: 0.02,
                z: sz,
                s: 0.85 + rng() * 0.72,
                rotY: rng() * Math.PI * 2,
                colorIdx: Math.floor(rng() * 3),
              });
            }
          }
        }
      }
    }

    // Interior grove scattering (dense lush groves in DDA parks & Sports Complex green belts)
    const density = isSchool
      ? 0.0005
      : isSportsComplexMain
        ? 0.0022
        : isOpenGround
          ? 0.0008
          : area > 40000
            ? 0.0024
            : 0.0032;
    const target = Math.min(isSchool ? 18 : isSportsComplexMain ? 125 : isOpenGround ? 48 : 140, Math.floor(area * density));
    const maxAttempts = target * 5;
    let placed = 0;
    for (let attempt = 0; attempt < maxAttempts && placed < target; attempt++) {
      const rx = bb.minX + rng() * bb.w;
      const rz = bb.minZ + rng() * bb.h;
      if (!pointInPolygon(rx, rz, ring)) continue;
      if (isSchool || isOpenGround) {
        const edgeDist = minDistToPolygonEdge(rx, rz, ring);
        if (edgeDist > 26 && rng() < 0.76) continue;
      }
      const species = pickSpecies('park');
      if (tryAddTree(rx, rz, species, area > 30000 ? 9.6 : 8.8, 0.82, 1.38)) {
        placed++;
      }
    }
  }

  // Pass 2E: Zero-Empty-Space Core Sector 10 Green Belt Infill
  const GRID_STEP = 16.5;
  for (let gx = -820; gx <= 820 && totalTrees < CORE_MAX_TREES; gx += GRID_STEP) {
    for (let gz = -850; gz <= 820 && totalTrees < CORE_MAX_TREES; gz += GRID_STEP) {
      if (rng() < 0.20) continue;
      const jx = gx + (rng() - 0.5) * GRID_STEP * 0.82;
      const jz = gz + (rng() - 0.5) * GRID_STEP * 0.82;
      const species = pickSpecies('park');
      tryAddTree(jx, jz, species, 10.2, 0.80, 1.28);
    }
  }

  // Pass 2F: Dense Outer Perimeter Emerald Tree Belt (~900 horizon trees in r = 720..1120m)
  // Softens the distant Dwarka skyline on every side using existing instanced foliage batches!
  const outerMaxCap = totalTrees + OUTER_BELT_TARGET;
  let outerAdded = 0;
  const maxOuterAttempts = 3600;
  for (let attempt = 0; attempt < maxOuterAttempts && outerAdded < OUTER_BELT_TARGET; attempt++) {
    // Stratified golden-angle azimuth distribution for smooth 360° coverage around Sector 10
    const theta = (attempt * 2.399963229728653 + rng() * 0.14) % (Math.PI * 2);
    const rad = 720 + Math.sqrt(rng()) * 400; // 720m..1120m
    const hx = Math.cos(theta) * rad;
    const hz = Math.sin(theta) * rad;
    const species = pickSpecies('park');
    if (tryAddTree(hx, hz, species, 14.0, 0.96, 1.48, outerMaxCap, true)) {
      outerAdded++;
    }
  }

  // ------------------------------------------------------------------
  // 2E. InstancedMesh per Species (Vertex Colors + Crisp Stylized Shading!)
  // ------------------------------------------------------------------
  const treeGroup = new THREE.Group();
  treeGroup.name = 'DelhiTreeCanopy';
  group.add(treeGroup);

  const speciesGeos = buildTreeSpeciesGeometries();
  const trunkMat = new THREE.MeshStandardMaterial({
    name: 'StylizedTreeBarkMaterial',
    color: '#ffffff',
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0.0,
  });

  // Subtle near-white per-instance tint multipliers so baked vertex colors (#668A3E -> #345E2A -> #1F3D1D)
  // stay rich and luminous while giving natural canopy-to-canopy sun variation!
  const speciesConfigs = [
    {
      key: 'neem',
      sway: 0.22,
      tintPalette: ['#FFFFFF', '#F5FAE8', '#E9F4E2', '#FAF6E4', '#E0EED8'],
      roughness: 0.84,
    },
    {
      key: 'ashoka',
      sway: 0.16,
      tintPalette: ['#F7FBF2', '#E8F3E5', '#F0F7E8', '#DCEBD9'],
      roughness: 0.78,
    },
    {
      key: 'gulmohar',
      sway: 0.25,
      tintPalette: ['#FFFFFF', '#FAFBE8', '#EFF8E2', '#F4F7E0'],
      roughness: 0.82,
      blossomTints: ['#FFFFFF', '#FFF0E6', '#FFE5DA', '#FFEED8'],
    },
    {
      key: 'peepal',
      sway: 0.19,
      tintPalette: ['#FFFFFF', '#F0F7E6', '#E4F0DC', '#F8F6E5', '#DCEAD6'],
      roughness: 0.83,
    },
  ];

  const tmpColor = new THREE.Color();

  for (const cfg of speciesConfigs) {
    const list = treePlacements[cfg.key];
    if (!list.length) continue;
    const geos = speciesGeos[cfg.key];

    const trunkMesh = new THREE.InstancedMesh(geos.trunk, trunkMat, list.length);
    trunkMesh.castShadow = true;
    trunkMesh.receiveShadow = true;
    trunkMesh.name = `Trees_${cfg.key}_Trunk`;

    const canopyMat = new THREE.MeshStandardMaterial({
      name: `TreeCanopy_${cfg.key}`,
      color: '#ffffff',
      vertexColors: true,
      flatShading: true,
      roughness: cfg.roughness,
      metalness: 0.0,
    });
    applyWindSwayShader(canopyMat, windTimeUniform, cfg.sway);

    const canopyMesh = new THREE.InstancedMesh(geos.canopy, canopyMat, list.length);
    canopyMesh.castShadow = true;
    canopyMesh.receiveShadow = true;
    canopyMesh.name = `Trees_${cfg.key}_Canopy`;

    let blossomMesh = null;
    if (geos.blossoms && cfg.blossomTints) {
      const blossomMat = new THREE.MeshStandardMaterial({
        name: `TreeBlossoms_${cfg.key}`,
        color: '#ffffff',
        vertexColors: true,
        flatShading: true,
        roughness: 0.76,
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

      const tintHex = cfg.tintPalette[Math.floor(rng() * cfg.tintPalette.length)];
      tmpColor.set(tintHex);
      canopyMesh.setColorAt(i, tmpColor);

      if (blossomMesh) {
        const bHex = cfg.blossomTints[Math.floor(rng() * cfg.blossomTints.length)];
        tmpColor.set(bHex);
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
  // 3. FACETED BOUGAINVILLEA CASCADES & SHRUB ACCENTS (Magenta / Red / Coral)
  // ------------------------------------------------------------------
  if (shrubPlacements.length > 0) {
    const shrubLeafGeo = bakeVertexGradient(
      mergeGeometries([
        makeFacetedCanopyTier({ rx: 1.25, rz: 1.05, hDown: 0.35, hUp: 0.72, sides: 5, ty: 0.52, seed: 2.2 }),
        makeFacetedCanopyTier({ rx: 0.88, rz: 0.80, hDown: 0.25, hUp: 0.56, sides: 5, tx: 0.72, ty: 0.42, tz: 0.28, seed: 3.5 }),
      ]),
      '#1C3A1B', '#2F5726', '#527835', 0.03
    );
    const shrubFlowerGeo = mergeGeometries([
      makeFacetedCanopyTier({ rx: 0.78, rz: 0.68, hDown: 0.0, hUp: 0.52, sides: 5, tx: 0.25, ty: 0.85, tz: 0.15, seed: 5.1, bottomCap: false }),
      makeFacetedCanopyTier({ rx: 0.66, rz: 0.60, hDown: 0.0, hUp: 0.48, sides: 5, tx: -0.55, ty: 0.72, tz: -0.20, seed: 6.4, bottomCap: false }),
      makeFacetedCanopyTier({ rx: 0.60, rz: 0.54, hDown: 0.0, hUp: 0.42, sides: 5, tx: 0.78, ty: 0.68, tz: -0.10, seed: 7.7, bottomCap: false }),
    ]);

    const shrubLeafMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      flatShading: true,
      roughness: 0.86,
    });
    const shrubFlowerMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      flatShading: true,
      roughness: 0.74,
    });
    // Authentic vibrant Dwarka magenta, deep pink & crimson bougainvillea
    const bougColors = ['#C92166', '#E03B78', '#C92B38'];

    const leafMesh = new THREE.InstancedMesh(shrubLeafGeo, shrubLeafMat, shrubPlacements.length);
    const flowerMesh = new THREE.InstancedMesh(shrubFlowerGeo, shrubFlowerMat, shrubPlacements.length);
    leafMesh.castShadow = true;
    leafMesh.receiveShadow = true;
    leafMesh.name = 'BougainvilleaLeaves';
    flowerMesh.name = 'BougainvilleaBlossoms';

    for (let i = 0; i < shrubPlacements.length; i++) {
      const sh = shrubPlacements[i];
      dummy.position.set(sh.x, sh.y ?? 0.02, sh.z);
      dummy.rotation.set(0, sh.rotY, 0);
      dummy.scale.set(sh.s, sh.s * 0.9, sh.s);
      dummy.updateMatrix();
      leafMesh.setMatrixAt(i, dummy.matrix);
      flowerMesh.setMatrixAt(i, dummy.matrix);
      tmpColor.set(bougColors[sh.colorIdx % bougColors.length]);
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

  const moteBaseColorGolden = new THREE.Color('#ffd284');
  const moteBaseColorDay = new THREE.Color('#fff1d2');
  const moteBaseColorBlue = new THREE.Color('#d9a48c');

  function update(_dt, elapsed = 0, lightingState = null) {
    windTimeUniform.value = elapsed;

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
