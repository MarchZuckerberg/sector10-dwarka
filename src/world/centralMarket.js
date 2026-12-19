import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import curatedFallback from '../data/curated_footprints.json' with { type: 'json' };

// ---------------------------------------------------------------------------
// Deterministic PRNG & Geometry Normalization Helpers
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

function hashStr(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeGeo(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position');
  if (!g.getAttribute('uv')) {
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) * 0.25;
      uvs[i * 2 + 1] = pos.getY(i) * 0.25;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  // Keep only position, normal, uv for clean mergeGeometries compatibility
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function createGeoBucket() {
  const buckets = new Map();
  return {
    push(key, geo, matrix) {
      let list = buckets.get(key);
      if (!list) {
        list = [];
        buckets.set(key, list);
      }
      const g = normalizeGeo(geo);
      if (matrix) g.applyMatrix4(matrix);
      list.push(g);
    },
    build(materialMap, shadowMap, parentGroup) {
      const meshes = [];
      for (const [key, list] of buckets.entries()) {
        if (!list.length) continue;
        const mat = materialMap[key];
        if (!mat) {
          for (const g of list) g.dispose();
          continue;
        }
        const merged = mergeGeometries(list, false);
        for (const g of list) g.dispose();
        if (!merged) continue;
        const mesh = new THREE.Mesh(merged, mat);
        mesh.name = `MarketBatch_${key}`;
        const sh = shadowMap[key] || { cast: true, receive: true };
        mesh.castShadow = sh.cast;
        mesh.receiveShadow = sh.receive;
        parentGroup.add(mesh);
        meshes.push(mesh);
      }
      return meshes;
    },
  };
}

function makeLocalMatrix(tx, ty, tz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  m.compose(new THREE.Vector3(tx, ty, tz), q, new THREE.Vector3(sx, sy, sz));
  return m;
}

function makeWorldTransform(cx, cz, angle) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle);
  m.compose(new THREE.Vector3(cx, 0, cz), q, new THREE.Vector3(1, 1, 1));
  return m;
}

function addBox(bucket, key, baseM, w, h, d, lx, ly, lz, ry = 0, uvScale = 0.25) {
  const geo = new THREE.BoxGeometry(w, h, d);
  // World-scaled box UVs so grooved stone & tiled glass never stretch awkwardly
  const uv = geo.getAttribute('uv');
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (ny > 0.5) {
      uv.setXY(i, (x + w * 0.5) * uvScale, (z + d * 0.5) * uvScale);
    } else if (nx > 0.5) {
      uv.setXY(i, (z + d * 0.5) * uvScale, (y + h * 0.5) * uvScale);
    } else {
      uv.setXY(i, (x + w * 0.5) * uvScale, (y + h * 0.5) * uvScale);
    }
  }
  const m = baseM.clone().multiply(makeLocalMatrix(lx, ly, lz, 0, ry, 0));
  bucket.push(key, geo, m);
  geo.dispose();
}

function addTiledPlaneBox(bucket, key, baseM, w, h, d, lx, ly, lz, ry = 0, repeatX = 1, repeatY = 1) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatY);
  }
  const m = baseM.clone().multiply(makeLocalMatrix(lx, ly, lz, 0, ry, 0));
  bucket.push(key, geo, m);
  geo.dispose();
}

// ---------------------------------------------------------------------------
// Canvas Texture Generators (Safe for headless Node tests when document absent)
// ---------------------------------------------------------------------------
function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeCanvasTexture(canvas, repeat = true, isSRGB = true) {
  if (!canvas) return null;
  const tex = new THREE.CanvasTexture(canvas);
  if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createGroovedSandstoneTextures(baseHex, grooveHex, highlightHex) {
  const c = makeCanvas(512, 512);
  const rc = makeCanvas(512, 512);
  if (!c || !rc) return { map: null, roughnessMap: null };

  const ctx = c.getContext('2d');
  const rctx = rc.getContext('2d');
  const rng = mulberry32(hashStr(baseHex) + 17);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal stone ashlar courses (grooved DDA sandstone look)
  const rows = 12;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const toneShift = (rng() - 0.5) * 12;
    ctx.fillStyle = toneShift > 0 ? `rgba(255,246,232,${toneShift / 220})` : `rgba(85,62,42,${-toneShift / 220})`;
    ctx.fillRect(0, y, 512, rowH);

    // Recessed horizontal shadow groove + lower warm bevel highlight
    ctx.fillStyle = grooveHex;
    ctx.fillRect(0, y, 512, 3.2);
    ctx.fillStyle = highlightHex;
    ctx.fillRect(0, y + 3.2, 512, 1.8);

    rctx.fillStyle = '#f2f2f2';
    rctx.fillRect(0, y, 512, 3.5);

    // Subtle vertical ashlar block seams
    const offset = (r % 2) * 64;
    ctx.fillStyle = 'rgba(110, 88, 66, 0.20)';
    for (let x = offset; x < 512; x += 128) {
      ctx.fillRect(x, y + 3, 1.5, rowH - 3);
    }
  }

  // Fine Delhi sandstone grain speckles
  for (let i = 0; i < 2400; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const sz = 1 + rng() * 2.2;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,248,236,0.08)' : 'rgba(92,70,50,0.08)';
    ctx.fillRect(x, y, sz, sz);
  }

  return {
    map: makeCanvasTexture(c, true, true),
    roughnessMap: makeCanvasTexture(rc, true, false),
  };
}

function createInterlockingPaverTextures() {
  const c = makeCanvas(512, 512);
  const rc = makeCanvas(512, 512);
  if (!c || !rc) return { map: null, roughnessMap: null };

  const ctx = c.getContext('2d');
  const rctx = rc.getContext('2d');
  const rng = mulberry32(4242);

  // Grout base
  ctx.fillStyle = '#6c665d';
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#eaeaea';
  rctx.fillRect(0, 0, 512, 512);

  const cols = 16;
  const rows = 16;
  const pw = 512 / cols;
  const ph = 512 / rows;

  const greyShades = ['#a5a097', '#9b968e', '#ada89f', '#948f86'];
  const terraShades = ['#a8715e', '#9d6856', '#b17a67', '#96614f'];

  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const shift = (r % 2) * (pw * 0.5);
      const x = (col * pw + shift) % 512;
      const y = r * ph;
      // Alternating bands of warm grey & muted DDA terracotta pavers
      const isTerra = (r % 4 === 0) || ((r + col) % 7 === 0);
      const pal = isTerra ? terraShades : greyShades;
      ctx.fillStyle = pal[Math.floor(rng() * pal.length)];
      ctx.fillRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
      if (x + pw > 512) {
        ctx.fillRect(x - 512 + 1.5, y + 1.5, pw - 3, ph - 3);
      }

      // Subtle bevel top highlight
      ctx.fillStyle = 'rgba(255,250,242,0.12)';
      ctx.fillRect(x + 1.5, y + 1.5, pw - 3, 2);

      const rough = Math.floor(205 + rng() * 32);
      rctx.fillStyle = `rgb(${rough},${rough},${rough})`;
      rctx.fillRect(x + 1.5, y + 1.5, pw - 3, ph - 3);
    }
  }

  return {
    map: makeCanvasTexture(c, true, true),
    roughnessMap: makeCanvasTexture(rc, true, false),
  };
}

function createMarketGlassTextures() {
  const c = makeCanvas(512, 512);
  const ec = makeCanvas(512, 512);
  const rc = makeCanvas(512, 512);
  if (!c || !ec || !rc) return { map: null, emissiveMap: null, roughnessMap: null };

  const ctx = c.getContext('2d');
  const ectx = ec.getContext('2d');
  const rctx = rc.getContext('2d');
  const rng = mulberry32(9101);

  // Dark bronze/charcoal aluminum mullion grid backing
  ctx.fillStyle = '#30363d';
  ctx.fillRect(0, 0, 512, 512);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#909090';
  rctx.fillRect(0, 0, 512, 512);

  const cols = 6;
  const rows = 4;
  const cellW = 512 / cols;
  const cellH = 512 / rows;

  const glowColors = ['#ffbe68', '#ffcf86', '#ffe4b5', '#ffd27f', '#b4d8ff'];

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    // Horizontal floor spandrel band at bottom of each row
    const spandrelH = cellH * 0.22;
    ctx.fillStyle = '#252c34';
    ctx.fillRect(0, y + cellH - spandrelH, 512, spandrelH);
    rctx.fillStyle = '#585858';
    rctx.fillRect(0, y + cellH - spandrelH, 512, spandrelH);

    for (let col = 0; col < cols; col++) {
      const x = col * cellW;
      const pad = 4;
      const gw = cellW - pad * 2;
      const gh = cellH - spandrelH - pad * 2;

      // Reflective dark blue-bronze glass gradient
      const grad = ctx.createLinearGradient(x, y, x, y + gh);
      grad.addColorStop(0, '#365063');
      grad.addColorStop(0.55, '#263947');
      grad.addColorStop(1, '#1d2b36');
      ctx.fillStyle = grad;
      ctx.fillRect(x + pad, y + pad, gw, gh);

      // Glossy glass roughness
      rctx.fillStyle = '#222222';
      rctx.fillRect(x + pad, y + pad, gw, gh);

      // Subtle interior blinds/ceiling line
      ctx.fillStyle = 'rgba(255, 224, 178, 0.14)';
      ctx.fillRect(x + pad + 2, y + pad + 3, gw - 4, 4);

      // Night/dusk interior shop/clinic/office warmth (~62% lit)
      if (rng() < 0.62) {
        const gCol = glowColors[Math.floor(rng() * glowColors.length)];
        const eg = ectx.createLinearGradient(x, y + pad, x, y + pad + gh);
        eg.addColorStop(0, gCol);
        eg.addColorStop(0.65, gCol);
        eg.addColorStop(1, '#5a3a18');
        ectx.fillStyle = eg;
        ectx.fillRect(x + pad + 2, y + pad + 2, gw - 4, gh - 4);

        // Subtle horizontal venetian blind / partition shadow lines
        ectx.fillStyle = 'rgba(0,0,0,0.22)';
        ectx.fillRect(x + pad + 2, y + pad + gh * 0.52, gw - 4, 3);
      }
    }
  }

  return {
    map: makeCanvasTexture(c, true, true),
    emissiveMap: makeCanvasTexture(ec, true, true),
    roughnessMap: makeCanvasTexture(rc, true, false),
  };
}

function createShopfrontTextures() {
  const c = makeCanvas(512, 256);
  const ec = makeCanvas(512, 256);
  const rc = makeCanvas(512, 256);
  if (!c || !ec || !rc) return { map: null, emissiveMap: null, roughnessMap: null };

  const ctx = c.getContext('2d');
  const ectx = ec.getContext('2d');
  const rctx = rc.getContext('2d');

  // Dark frame backing
  ctx.fillStyle = '#2b2f35';
  ctx.fillRect(0, 0, 512, 256);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 256);
  rctx.fillStyle = '#888888';
  rctx.fillRect(0, 0, 512, 256);

  // 4 shopfront bays per repeat: 3 open warm lit glass storefronts + 1 closed blue-grey roller shutter!
  const bayW = 128;
  for (let b = 0; b < 4; b++) {
    const x = b * bayW;
    if (b === 2) {
      // Closed corrugated blue-grey steel roller shutter (signature DDA market detail!)
      ctx.fillStyle = '#5c6e7e';
      ctx.fillRect(x + 6, 18, bayW - 12, 232);
      // Shutter top drum box
      ctx.fillStyle = '#475563';
      ctx.fillRect(x + 4, 8, bayW - 8, 22);
      // Corrugated horizontal slat lines
      for (let sy = 32; sy < 246; sy += 8) {
        ctx.fillStyle = 'rgba(24, 32, 40, 0.36)';
        ctx.fillRect(x + 6, sy, bayW - 12, 2.5);
        ctx.fillStyle = 'rgba(220, 232, 242, 0.16)';
        ctx.fillRect(x + 6, sy + 2.5, bayW - 12, 1.5);
      }
      // Bottom lock bar
      ctx.fillStyle = '#38434e';
      ctx.fillRect(x + 6, 238, bayW - 12, 10);
      rctx.fillStyle = '#a0a0a0';
      rctx.fillRect(x + 6, 18, bayW - 12, 232);
    } else {
      // Warm open glass shopfront with bright interior display & double glass door
      const grad = ctx.createLinearGradient(x, 16, x, 246);
      grad.addColorStop(0, '#ffd89a');
      grad.addColorStop(0.35, '#d99a54');
      grad.addColorStop(1, '#6f4824');
      ctx.fillStyle = grad;
      ctx.fillRect(x + 8, 16, bayW - 16, 230);

      // Interior display shelves / counter silhouette
      ctx.fillStyle = 'rgba(54, 36, 22, 0.42)';
      ctx.fillRect(x + 14, 152, bayW - 28, 92);
      ctx.fillStyle = 'rgba(255, 244, 220, 0.35)';
      ctx.fillRect(x + 18, 66, bayW - 36, 10);
      ctx.fillRect(x + 18, 104, bayW - 36, 10);

      // Door aluminum framing & handle
      ctx.fillStyle = '#323840';
      ctx.fillRect(x + bayW * 0.5 - 2, 16, 4, 230);
      ctx.fillRect(x + 8, 16, bayW - 16, 6);
      ctx.fillStyle = '#cfd6dc';
      ctx.fillRect(x + bayW * 0.5 - 9, 128, 3, 28);
      ctx.fillRect(x + bayW * 0.5 + 6, 128, 3, 28);

      // Glossy glass roughness
      rctx.fillStyle = '#1e1e1e';
      rctx.fillRect(x + 8, 16, bayW - 16, 230);

      // Rich warm golden emissive glow
      const eg = ectx.createLinearGradient(x, 16, x, 246);
      eg.addColorStop(0, b === 1 ? '#fff0cc' : '#ffcf7d');
      eg.addColorStop(0.55, b === 1 ? '#f5c77e' : '#f0a64c');
      eg.addColorStop(1, '#7c481c');
      ectx.fillStyle = eg;
      ectx.fillRect(x + 10, 22, bayW - 20, 220);
      // Dark door mullion mask in emissive
      ectx.fillStyle = '#000000';
      ectx.fillRect(x + bayW * 0.5 - 2, 16, 4, 230);
    }
  }

  return {
    map: makeCanvasTexture(c, true, true),
    emissiveMap: makeCanvasTexture(ec, true, true),
    roughnessMap: makeCanvasTexture(rc, true, false),
  };
}

function createOfficeCurtainTextures(tintTop, tintMid, tintBot, warmRatio = 0.45) {
  const c = makeCanvas(512, 512);
  const ec = makeCanvas(512, 512);
  const rc = makeCanvas(512, 512);
  if (!c || !ec || !rc) return { map: null, emissiveMap: null, roughnessMap: null };

  const ctx = c.getContext('2d');
  const ectx = ec.getContext('2d');
  const rctx = rc.getContext('2d');
  const rng = mulberry32(hashStr(tintTop + tintMid) + 333);

  ctx.fillStyle = '#4c5864';
  ctx.fillRect(0, 0, 512, 512);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#858585';
  rctx.fillRect(0, 0, 512, 512);

  const cols = 8;
  const rows = 4;
  const cw = 512 / cols;
  const ch = 512 / rows;

  for (let r = 0; r < rows; r++) {
    const y = r * ch;
    const spH = ch * 0.28;
    // Sleek metallic spandrel band
    ctx.fillStyle = '#33404c';
    ctx.fillRect(0, y + ch - spH, 512, spH);
    ctx.fillStyle = '#a8b4be';
    ctx.fillRect(0, y + ch - spH, 512, 3);
    rctx.fillStyle = '#555555';
    rctx.fillRect(0, y + ch - spH, 512, spH);

    const floorLit = rng() < 0.7;
    for (let col = 0; col < cols; col++) {
      const x = col * cw;
      const gh = ch - spH - 5;
      const grad = ctx.createLinearGradient(x, y + 3, x, y + 3 + gh);
      grad.addColorStop(0, tintTop);
      grad.addColorStop(0.5, tintMid);
      grad.addColorStop(1, tintBot);
      ctx.fillStyle = grad;
      ctx.fillRect(x + 3, y + 3, cw - 6, gh);

      rctx.fillStyle = '#181818';
      rctx.fillRect(x + 3, y + 3, cw - 6, gh);

      if (floorLit && rng() < 0.65) {
        const isWarm = rng() < warmRatio;
        ectx.fillStyle = isWarm ? '#ffd085' : '#cce5ff';
        ectx.fillRect(x + 5, y + 6, cw - 10, gh - 10);
        // Subtle desk/ceiling gradient
        ectx.fillStyle = 'rgba(0,0,0,0.32)';
        ectx.fillRect(x + 5, y + 6 + gh * 0.62, cw - 10, gh * 0.38 - 6);
      }
    }
  }

  return {
    map: makeCanvasTexture(c, true, true),
    emissiveMap: makeCanvasTexture(ec, true, true),
    roughnessMap: makeCanvasTexture(rc, true, false),
  };
}

// ---------------------------------------------------------------------------
// Unified High-Resolution Backlit Signboard Atlas (2 cols x 26 rows = 52 slots)
// ---------------------------------------------------------------------------
function getTenantStyle(label) {
  const u = label.toUpperCase();
  if (u.includes('STATE BANK') || u.includes('SBI')) {
    return { bg: '#1554A1', bg2: '#0E3B75', fg: '#FFFFFF', accent: '#3AC8F0', badge: 'circle' };
  }
  if (u.includes('HDFC')) {
    return { bg: '#0A3B7A', bg2: '#072754', fg: '#FFFFFF', accent: '#E3242B', badge: 'square' };
  }
  if (u.includes('PUNJAB NATIONAL') || u.includes('PNB')) {
    return { bg: '#7E1A2A', bg2: '#5A101C', fg: '#F7D269', accent: '#F2B830', badge: 'diamond' };
  }
  if (u.includes('ICICI')) {
    return { bg: '#8C2323', bg2: '#631414', fg: '#FFF6E8', accent: '#EE7422', badge: 'bar' };
  }
  if (u.includes('AXIS')) {
    return { bg: '#8A1742', bg2: '#630E2F', fg: '#FFFFFF', accent: '#F2C1D1', badge: 'diamond' };
  }
  if (u.includes('SUBWAY') || u.includes('APOLLO') || u.includes('VI CARE')) {
    return { bg: '#136B39', bg2: '#0C4A27', fg: '#FFFFFF', accent: '#F5C92E', badge: 'plus' };
  }
  if (u.includes('MOTHER DAIRY')) {
    return { bg: '#1462A8', bg2: '#0C4478', fg: '#FFFFFF', accent: '#58C4F2', badge: 'circle' };
  }
  if (u.includes('CLOVE') || u.includes('LENSKART')) {
    return { bg: '#0E6E85', bg2: '#094D5E', fg: '#FFFFFF', accent: '#5FE0EC', badge: 'circle' };
  }
  if (u.includes('PIZZA') || u.includes('DOMINO') || u.includes('ROLLS KING') || u.includes('JIO') || u.includes('HARISTO')) {
    return { bg: '#B92323', bg2: '#851515', fg: '#FFFBF2', accent: '#F8C63D', badge: 'circle' };
  }
  if (u.includes('SHAHI') || u.includes('DHABA') || u.includes('CHAAP') || u.includes('BIKANER') || u.includes('BAAP OF ROLLS') || u.includes('SPICE')) {
    return { bg: '#9C2F1E', bg2: '#6E1E12', fg: '#FFF2CC', accent: '#F5B536', badge: 'bar' };
  }
  if (u.includes('CAFE COFFEE') || u.includes('GIANI') || u.includes('SHAKE BABA') || u.includes('FIRE N ICE')) {
    return { bg: '#5E1D34', bg2: '#3E1122', fg: '#FFEED6', accent: '#F5A642', badge: 'circle' };
  }
  if (u.includes('PINNACLE')) {
    return { bg: '#142A3E', bg2: '#0C1B29', fg: '#F4F8FC', accent: '#4BC8E8', badge: 'diamond' };
  }
  if (u.includes('METRO PLAZA') || u.includes('CITY CENTRE') || u.includes('DDA')) {
    return { bg: '#1E3148', bg2: '#132030', fg: '#F5EFE2', accent: '#E5B24C', badge: 'bar' };
  }
  if (u.includes('PLAZA') || u.includes('COMPLEX') || u.includes('ARCADE') || u.includes('SHOPPING') || u.includes('MARKET')) {
    return { bg: '#232830', bg2: '#161A20', fg: '#F8E4B8', accent: '#D99E46', badge: 'bar' };
  }
  // Default refined dark charcoal / maroon / forest signboards
  const h = hashStr(u) % 4;
  if (h === 0) return { bg: '#6E222A', bg2: '#4B151B', fg: '#FFF6E5', accent: '#E8B654', badge: 'bar' };
  if (h === 1) return { bg: '#1C3F6E', bg2: '#12294A', fg: '#FFFFFF', accent: '#62B8F5', badge: 'square' };
  if (h === 2) return { bg: '#1F5638', bg2: '#143B26', fg: '#FFF8E8', accent: '#E6C24C', badge: 'circle' };
  return { bg: '#262930', bg2: '#181A1F', fg: '#F7EFE0', accent: '#E35B3D', badge: 'square' };
}

function createSignboardAtlas(labels) {
  const cols = 2;
  const rows = Math.max(24, Math.ceil(labels.length / cols));
  const texW = 2048;
  const texH = 2048;
  const cellW = texW / cols;
  const cellH = texH / rows;

  const slotMap = new Map();
  labels.forEach((lbl, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    // Canvas y=0 is top, WebGL UV v=1 is top!
    const u0 = (col * cellW + 4) / texW;
    const u1 = ((col + 1) * cellW - 4) / texW;
    const v1 = 1 - (row * cellH + 3) / texH;
    const v0 = 1 - ((row + 1) * cellH - 3) / texH;
    slotMap.set(lbl, { u0, u1, v0, v1 });
  });

  const c = makeCanvas(texW, texH);
  if (!c) return { texture: null, slotMap };

  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1c1f24';
  ctx.fillRect(0, 0, texW, texH);

  labels.forEach((lbl, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = col * cellW;
    const y = row * cellH;
    const st = getTenantStyle(lbl);

    // Rich backlit gradient background
    const grad = ctx.createLinearGradient(x, y, x, y + cellH);
    grad.addColorStop(0, st.bg);
    grad.addColorStop(1, st.bg2);
    ctx.fillStyle = grad;
    ctx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

    // Crisp inner accent border frame
    ctx.strokeStyle = st.accent;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 9, y + 7, cellW - 18, cellH - 14);

    // Left accent brand mark
    const bx = x + 46;
    const by = y + cellH * 0.5;
    ctx.fillStyle = st.accent;
    if (st.badge === 'circle') {
      ctx.beginPath();
      ctx.arc(bx, by, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = st.bg2;
      ctx.beginPath();
      ctx.arc(bx, by, 6, 0, Math.PI * 2);
      ctx.fill();
    } else if (st.badge === 'square') {
      ctx.fillRect(bx - 15, by - 15, 30, 30);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx - 6, by - 6, 12, 12);
    } else if (st.badge === 'plus') {
      ctx.fillRect(bx - 15, by - 5, 30, 10);
      ctx.fillRect(bx - 5, by - 15, 10, 30);
    } else if (st.badge === 'diamond') {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-12, -12, 24, 24);
      ctx.restore();
    } else {
      ctx.fillRect(x + 22, y + 14, 10, cellH - 28);
    }

    // Crisp auto-fitted bold signboard typography
    const text = lbl.toUpperCase();
    const maxTextW = cellW - 120;
    let fontSize = Math.floor(cellH * 0.50);
    ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
    while (ctx.measureText(text).width > maxTextW && fontSize > 18) {
      fontSize -= 2;
      ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Inter", system-ui, sans-serif`;
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Subtle drop shadow for daylight legibility
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.fillText(text, x + cellW * 0.5 + 16, by + 2);
    ctx.fillStyle = st.fg;
    ctx.fillText(text, x + cellW * 0.5 + 14, by);
  });

  const texture = makeCanvasTexture(c, false, true);
  return { texture, slotMap };
}

function createParkingAsphaltTextures() {
  const c = makeCanvas(512, 512);
  const rc = makeCanvas(512, 512);
  if (!c || !rc) return { map: null, roughnessMap: null };

  const ctx = c.getContext('2d');
  const rctx = rc.getContext('2d');
  const rng = mulberry32(8841);

  // Sun-baked Delhi market concrete-asphalt grey
  ctx.fillStyle = '#474a50';
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, 512, 512);

  // Subtle concrete/asphalt aggregate speckle & tire-wear patches
  for (let i = 0; i < 3600; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const sz = 1 + rng() * 2.5;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(145, 142, 134, 0.09)' : 'rgba(30, 32, 36, 0.12)';
    ctx.fillRect(x, y, sz, sz);
  }
  // Faint paved concrete lot expansion joints
  ctx.fillStyle = 'rgba(28, 30, 34, 0.22)';
  for (let p = 0; p < 512; p += 128) {
    ctx.fillRect(0, p, 512, 2);
    ctx.fillRect(p, 0, 2, 512);
  }
  // Subtle dusty warm Delhi edge tint
  ctx.fillStyle = 'rgba(165, 146, 118, 0.07)';
  ctx.fillRect(0, 0, 512, 512);

  return {
    map: makeCanvasTexture(c, true, true),
    roughnessMap: makeCanvasTexture(rc, true, false),
  };
}

function createGlowHaloTexture() {
  const c = makeCanvas(128, 128);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0.0, 'rgba(255, 232, 175, 0.95)');
  g.addColorStop(0.28, 'rgba(255, 192, 102, 0.55)');
  g.addColorStop(0.65, 'rgba(255, 152, 64, 0.16)');
  g.addColorStop(1.0, 'rgba(255, 130, 40, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return makeCanvasTexture(c, false, true);
}

// ---------------------------------------------------------------------------
// True 3D Architectural Shapes (Semicircular Arches & Curved Oculus Pediments)
// ---------------------------------------------------------------------------
function createArchSpandrelGeometry(spanW, archR, spandrelH, depth) {
  const hw = spanW * 0.5;
  const r = Math.min(archR, hw - 0.12, spandrelH - 0.22);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-r, 0);
  // Semicircular cutout arching upward from -r to +r
  shape.absarc(0, 0, r, Math.PI, 0, true);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, spandrelH);
  shape.lineTo(-hw, spandrelH);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 7,
  });
  // Center along Z so depth spans [-depth/2, +depth/2]
  geo.translate(0, 0, -depth * 0.5);
  // Scale world-meter UVs cleanly for sandstone texture
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25);
  }
  return geo;
}

function createArchHoodTrimGeometry(archR, bandW, depth) {
  const rIn = archR + 0.01;
  const rOut = archR + bandW;
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, Math.PI, 0, true);
  shape.lineTo(rIn, 0);
  shape.absarc(0, 0, rIn, 0, Math.PI, false);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 7,
  });
  geo.translate(0, 0, -depth * 0.5);
  return geo;
}

function createCurvedOculusPedimentGeometry(pedW, pedH, depth, oculusR) {
  const hw = pedW * 0.5;
  const shoulderH = pedH * 0.34;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(hw, shoulderH);
  // Broad, low-slung built-in DDA segmental pediment crown (seated flush into parapet!)
  shape.quadraticCurveTo(hw * 0.68, pedH * 0.96, 0, pedH);
  shape.quadraticCurveTo(-hw * 0.68, pedH * 0.96, -hw, shoulderH);
  shape.closePath();

  // Real circular oculus aperture seated cleanly inside the integrated pediment
  const oculusY = pedH * 0.48;
  const hole = new THREE.Path();
  hole.absarc(0, oculusY, oculusR, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth * 0.5);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * 0.25);
  }

  // Sculpted outer sandstone crown coping arch molding hugging the pediment rim
  const trimT = 0.26;
  const trimShape = new THREE.Shape();
  trimShape.moveTo(-hw - 0.16, shoulderH - 0.08);
  trimShape.quadraticCurveTo(-hw * 0.68, pedH * 0.96 + trimT, 0, pedH + trimT);
  trimShape.quadraticCurveTo(hw * 0.68, pedH * 0.96 + trimT, hw + 0.16, shoulderH - 0.08);
  trimShape.lineTo(hw + 0.16, shoulderH - 0.32);
  trimShape.quadraticCurveTo(hw * 0.68, pedH * 0.96 - 0.04, 0, pedH - 0.04);
  trimShape.quadraticCurveTo(-hw * 0.68, pedH * 0.96 - 0.04, -hw - 0.16, shoulderH - 0.32);
  trimShape.closePath();

  const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
    depth: depth + 0.26,
    bevelEnabled: false,
    curveSegments: 8,
  });
  trimGeo.translate(0, 0, -(depth + 0.26) * 0.5);

  return { geo, trimGeo, oculusY };
}

function addSignboard3D(bucket, slotMap, label, baseM, w, h, depth, lx, ly, lz, ry = 0, doubleSided = false) {
  // 3D dark aluminum lightbox frame
  addBox(bucket, 'signFrame', baseM, w + 0.14, h + 0.12, depth, lx, ly, lz, ry, 0.5);

  // Front (and optional back for perpendicular blade signs) backlit graphic face mapped to atlas slot
  const slot = slotMap.get(label) || slotMap.values().next().value;
  if (!slot) return;
  const plane = new THREE.PlaneGeometry(w, h);
  const uv = plane.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, u < 0.5 ? slot.u0 : slot.u1, v < 0.5 ? slot.v0 : slot.v1);
  }
  const baseSignM = baseM.clone().multiply(makeLocalMatrix(lx, ly, lz, 0, ry, 0));
  bucket.push('signFace', plane, baseSignM.clone().multiply(makeLocalMatrix(0, 0, depth * 0.5 + 0.015)));
  if (doubleSided) {
    bucket.push('signFace', plane, baseSignM.clone().multiply(makeLocalMatrix(0, 0, -(depth * 0.5 + 0.015), 0, Math.PI, 0)));
  }
  plane.dispose();
}

// ---------------------------------------------------------------------------
// 1. Handcrafted Sector 10 Market Plazas (True 3D Arched-Colonnade DDA Plazas)
// ---------------------------------------------------------------------------
function computeArcadeBays(innerSpan) {
  const count = Math.max(3, Math.round(innerSpan / 4.25));
  const baySpan = innerSpan / count;
  const archR = Math.min((baySpan - 0.82) * 0.5, 1.58);
  const pierW = Math.max(0.76, baySpan - archR * 2);
  return { count, baySpan, archR, pierW };
}

function appendMarketPlaza(plaza, idx, bucket, slotMap, propCollector) {
  const { name, center, w, d, h, angle, tenants = [] } = plaza;
  const baseM = makeWorldTransform(center[0], center[1], angle);
  const rng = mulberry32(hashStr(name) + idx * 97);

  const hw = w * 0.5;
  const hd = d * 0.5;
  const stoneKey = idx % 2 === 0 ? 'sandstoneWarm' : 'sandstoneHoney';
  const gfH = 4.45;       // Ground floor colonnade height
  const springY = 2.30;   // Semicircular arch springline
  const recess = 2.75;    // Deep 2.75m shaded DDA colonnade walkway for bold Golden Hour contrast!

  // 1) Paved interlocking plaza apron (y = 0.045) + red-sandstone curb edge
  addBox(bucket, 'paverApron', baseM, w + 12.0, 0.09, d + 13.0, 0, 0.045, 0, 0, 0.22);
  addBox(bucket, 'redSandstoneCurb', baseM, w + 12.5, 0.07, d + 13.5, 0, 0.035, 0, 0, 0.3);
  // Slightly raised inner colonnade walkway floor (y = 0.11, zero Z-fighting)
  addBox(bucket, 'sandstoneTrim', baseM, w + 0.6, 0.12, d + 0.6, 0, 0.08, 0, 0, 0.28);

  // 2) Deep True 3D Ground-Floor Semicircular Arched Colonnade on all 4 facades
  const cornerW = 1.80;
  const pierDepth = 1.08; // Deep 1.08m carved sandstone reveal so arches cast rich diagonal shadows!

  // Four sturdy grooved sandstone corner L-piers with plinth + capital
  const corners = [
    [-hw + cornerW * 0.5, -hd + cornerW * 0.5],
    [hw - cornerW * 0.5, -hd + cornerW * 0.5],
    [-hw + cornerW * 0.5, hd - cornerW * 0.5],
    [hw - cornerW * 0.5, hd - cornerW * 0.5],
  ];
  for (const [cx, cz] of corners) {
    addBox(bucket, 'sandstonePlinth', baseM, cornerW + 0.18, 0.58, cornerW + 0.18, cx, 0.33, cz, 0, 0.3);
    addBox(bucket, stoneKey, baseM, cornerW, gfH - 0.1, cornerW, cx, gfH * 0.5 + 0.05, cz, 0, 0.25);
    addBox(bucket, 'sandstoneTrim', baseM, cornerW + 0.22, 0.24, cornerW + 0.22, cx, springY + 0.06, cz, 0, 0.3);
  }

  // Helper to build a row of deeply recessed semicircular arches along a facade line
  const buildArcadeWall = (innerSpan, axisLenOffset, rotY, isFrontOrBack) => {
    const { count, baySpan, archR, pierW } = computeArcadeBays(innerSpan);
    const spandrelH = gfH - springY;
    const spandrelGeo = createArchSpandrelGeometry(baySpan, archR, spandrelH, pierDepth);
    const hoodGeo = isFrontOrBack ? createArchHoodTrimGeometry(archR, 0.22, 0.18) : null;

    for (let i = 0; i < count; i++) {
      const u = -innerSpan * 0.5 + (i + 0.5) * baySpan;
      // Place deep arch spandrel
      const archM = baseM
        .clone()
        .multiply(makeLocalMatrix(0, 0, 0, 0, rotY, 0))
        .multiply(makeLocalMatrix(u, springY, axisLenOffset));
      bucket.push(stoneKey, spandrelGeo, archM);

      // Projecting 3D semicircular arch extrados/hood molding on front & back arcades
      if (hoodGeo) {
        const hoodM = baseM
          .clone()
          .multiply(makeLocalMatrix(0, 0, 0, 0, rotY, 0))
          .multiply(makeLocalMatrix(u, springY, axisLenOffset + pierDepth * 0.5 + 0.06));
        bucket.push('sandstoneTrim', hoodGeo, hoodM);
      }

      // Recessed warm colonnade ceiling downlight centered behind every other arch (2-tri quad)
      if (isFrontOrBack && i % 2 === 0) {
        const dlM = baseM
          .clone()
          .multiply(makeLocalMatrix(0, 0, 0, 0, rotY, 0))
          .multiply(makeLocalMatrix(u, gfH - 0.20, axisLenOffset - recess * 0.45, Math.PI * 0.5, 0, 0));
        const dlGeo = new THREE.PlaneGeometry(0.74, 0.74);
        bucket.push('soffitEmissive', dlGeo, dlM);
        dlGeo.dispose();
      }

      // Deep intermediate piers between bays
      if (i < count - 1) {
        const px = -innerSpan * 0.5 + (i + 1) * baySpan;
        const pM = baseM.clone().multiply(makeLocalMatrix(0, 0, 0, 0, rotY, 0));
        addBox(bucket, 'sandstonePlinth', pM, pierW + 0.16, 0.54, pierDepth + 0.16, px, 0.31, axisLenOffset, 0, 0.3);
        addBox(bucket, stoneKey, pM, pierW, springY, pierDepth, px, springY * 0.5 + 0.08, axisLenOffset, 0, 0.25);
        addBox(bucket, 'sandstoneTrim', pM, pierW + 0.20, 0.22, pierDepth + 0.20, px, springY + 0.04, axisLenOffset, 0, 0.3);
      }
    }
    spandrelGeo.dispose();
    if (hoodGeo) hoodGeo.dispose();
  };

  // Front (+Z), Back (-Z), Right (+X), Left (-X) colonnades
  buildArcadeWall(w - cornerW * 2, hd - pierDepth * 0.5, 0, true);
  buildArcadeWall(w - cornerW * 2, hd - pierDepth * 0.5, Math.PI, true);
  buildArcadeWall(d - cornerW * 2, hw - pierDepth * 0.5, Math.PI * 0.5, false);
  buildArcadeWall(d - cornerW * 2, hw - pierDepth * 0.5, -Math.PI * 0.5, false);

  // Shaded darker colonnade ceiling soffit slab wrapping the full overhang for dramatic shadow depth
  addBox(bucket, 'arcadeSoffit', baseM, w - 0.25, 0.24, d - 0.25, 0, gfH - 0.08, 0, 0, 0.25);

  // 3) Deeply Recessed Ground-Floor Shopfront Core (2.75m behind colonnade!)
  const coreW = Math.max(8, w - recess * 2);
  const coreD = Math.max(6, d - recess * 2);
  const coreRepeatsX = Math.max(2, Math.round(coreW / 12));
  addTiledPlaneBox(bucket, 'shopfrontGlass', baseM, coreW, gfH - 0.22, coreD, 0, gfH * 0.5, 0, 0, coreRepeatsX, 1);

  // Select colorful angled fabric shop awnings tucked under the shaded colonnade
  const awningKeys = ['awningRed', 'awningGreen', 'awningBlue'];
  for (const side of [1, -1]) {
    const nAwning = 3;
    for (let a = 0; a < nAwning; a++) {
      if (rng() < 0.32) continue;
      const ax = -coreW * 0.34 + a * (coreW * 0.34);
      const aKey = awningKeys[(idx + a + (side > 0 ? 0 : 1)) % awningKeys.length];
      const awnGeo = new THREE.BoxGeometry(coreW * 0.26, 0.14, 1.15);
      const awnM = baseM
        .clone()
        .multiply(makeLocalMatrix(ax, 3.08, side * (coreD * 0.5 + 0.52), side * 0.28, 0, 0));
      bucket.push(aKey, awnGeo, awnM);
      awnGeo.dispose();
    }
  }

  // 4) Projecting Belt Cornice separating Ground Colonnade from Upper Floors
  addBox(bucket, 'sandstoneTrim', baseM, w + 0.78, 0.38, d + 0.78, 0, gfH + 0.19, 0, 0, 0.26);

  // 5) Upper Floors (Floors 2-4, y = 4.83 .. h)
  const upperBot = gfH + 0.38;
  const upperH = Math.max(6.5, h - upperBot);
  const upperMidY = upperBot + upperH * 0.5;

  // Recessed inner gridded dark-glass curtain core (recessed 0.58m inside sandstone frame!)
  const glassW = w - 1.16;
  const glassD = d - 1.16;
  const glassGeo = new THREE.BoxGeometry(glassW, upperH - 0.15, glassD);
  const gUv = glassGeo.getAttribute('uv');
  const gPos = glassGeo.getAttribute('position');
  const gNorm = glassGeo.getAttribute('normal');
  for (let i = 0; i < gPos.count; i++) {
    const nx = Math.abs(gNorm.getX(i));
    const ny = Math.abs(gNorm.getY(i));
    if (ny > 0.5) continue;
    const span = nx > 0.5 ? glassD : glassW;
    const coord = nx > 0.5 ? gPos.getZ(i) : gPos.getX(i);
    const uRep = Math.max(1, Math.round(span / 9.5));
    const vRep = Math.max(1, Math.round(upperH / 9.8));
    gUv.setXY(i, ((coord + span * 0.5) / span) * uRep, ((gPos.getY(i) + (upperH - 0.15) * 0.5) / (upperH - 0.15)) * vRep);
  }
  bucket.push('marketGlass', glassGeo, baseM.clone().multiply(makeLocalMatrix(0, upperMidY, 0)));
  glassGeo.dispose();

  // Grooved warm sandstone-beige corner towers framing the recessed glass bays
  const towerW = 3.5;
  const towerD = 3.5;
  const towerH = upperH + 1.15;
  const towerMidY = upperBot + towerH * 0.5;
  const towerOffsets = [
    [-hw + towerW * 0.5 - 0.08, -hd + towerD * 0.5 - 0.08],
    [hw - towerW * 0.5 + 0.08, -hd + towerD * 0.5 - 0.08],
    [-hw + towerW * 0.5 - 0.08, hd - towerD * 0.5 + 0.08],
    [hw - towerW * 0.5 + 0.08, hd - towerD * 0.5 + 0.08],
  ];
  for (const [tx, tz] of towerOffsets) {
    addBox(bucket, stoneKey, baseM, towerW, towerH, towerD, tx, towerMidY, tz, 0, 0.24);
    addBox(bucket, 'sandstoneTrim', baseM, towerW + 0.28, 0.24, towerD + 0.28, tx, upperBot + towerH + 0.08, tz, 0, 0.3);
  }

  // Intermediate vertical sandstone piers dividing front & back into 3 recessed curtain bays
  const centralBayW = Math.min(12.8, w * 0.36);
  const pierXs = [-centralBayW * 0.5 - 0.80, centralBayW * 0.5 + 0.80];
  for (const side of [1, -1]) {
    const fz = side * (hd - 0.45);
    for (const px of pierXs) {
      addBox(bucket, stoneKey, baseM, 1.6, upperH + 1.0, 0.96, px, upperBot + (upperH + 1.0) * 0.5, fz, 0, 0.25);
    }
    const mullions = [
      -centralBayW * 0.25,
      0,
      centralBayW * 0.25,
      -hw + towerW + (hw - towerW - centralBayW * 0.5 - 1.6) * 0.5,
      hw - towerW - (hw - towerW - centralBayW * 0.5 - 1.6) * 0.5,
    ];
    for (const mx of mullions) {
      addBox(bucket, 'darkMetal', baseM, 0.16, upperH - 0.4, 0.24, mx, upperMidY, side * (hd - 0.55), 0, 0.5);
    }
  }
  for (const side of [1, -1]) {
    addBox(bucket, stoneKey, baseM, 0.96, upperH + 0.85, 1.6, side * (hw - 0.45), upperBot + (upperH + 0.85) * 0.5, 0, 0, 0.25);
  }

  // Horizontal sandstone floor spandrel ledges wrapping the upper floors
  const nUpperFloors = Math.max(2, Math.round(upperH / 3.2));
  for (let f = 1; f < nUpperFloors; f++) {
    const fy = upperBot + (upperH / nUpperFloors) * f;
    addBox(bucket, 'sandstoneTrim', baseM, w + 0.22, 0.34, d + 0.22, 0, fy, 0, 0, 0.28);
  }

  // Top parapet frieze, coping rim, recessed dark roof deck & stairhead mumty
  addBox(bucket, stoneKey, baseM, w + 0.12, 1.15, d + 0.12, 0, h + 0.35, 0, 0, 0.25);
  addBox(bucket, 'sandstoneTrim', baseM, w + 0.58, 0.28, d + 0.58, 0, h + 0.96, 0, 0, 0.3);
  addBox(bucket, 'roofDeck', baseM, w - 1.2, 0.14, d - 1.2, 0, h + 0.18, 0, 0, 0.2);
  addBox(bucket, stoneKey, baseM, 4.6, 2.3, 3.8, -hw * 0.32, h + 1.32, -hd * 0.22, 0, 0.25);
  addBox(bucket, 'sandstoneTrim', baseM, 4.9, 0.2, 4.1, -hw * 0.32, h + 2.52, -hd * 0.22, 0, 0.3);

  // 6) Integrated Curved Parapet Pediment Crown with Built-In Circular Oculus (Front & Back!)
  // Seated FLUSH into the parapet frieze (y = h - 0.12) & spanning across the flanking piers!
  const pedW = Math.min(w - towerW * 2 - 0.6, centralBayW + 4.4);
  const pedH = 3.85;
  const oculusR = 1.06;
  const pedDepth = 0.98;
  const pedBaseY = h - 0.12;
  const { geo: pedGeo, trimGeo: pedTrimGeo, oculusY } = createCurvedOculusPedimentGeometry(pedW, pedH, pedDepth, oculusR);
  const ringGeo = new THREE.TorusGeometry(oculusR + 0.04, 0.15, 5, 12);
  const discGeo = new THREE.CylinderGeometry(oculusR - 0.04, oculusR - 0.04, 0.22, 10);
  discGeo.rotateX(Math.PI * 0.5);

  for (const side of [1, -1]) {
    const pz = side * (hd - 0.36);
    const pRot = side > 0 ? 0 : Math.PI;
    const pedM = baseM.clone().multiply(makeLocalMatrix(0, pedBaseY, pz, 0, pRot, 0));
    bucket.push(stoneKey, pedGeo, pedM);
    bucket.push('sandstoneTrim', pedTrimGeo, pedM);

    // Flush-seated molded sandstone oculus collar ring
    const ocY = pedBaseY + oculusY;
    const ringM = baseM.clone().multiply(makeLocalMatrix(0, ocY, pz + side * (pedDepth * 0.5 - 0.04), 0, pRot, 0));
    bucket.push('sandstoneTrim', ringGeo, ringM);

    // Deeply recessed reflective/warm-lit glazed oculus disc + dark bronze architectural cross-muntins
    const discM = baseM.clone().multiply(makeLocalMatrix(0, ocY, pz - side * 0.12, 0, pRot, 0));
    bucket.push('oculusBacking', discGeo, discM);
    const muntinZ = pz + side * 0.04;
    addBox(bucket, 'darkMetal', baseM, oculusR * 1.92, 0.10, 0.10, 0, ocY, muntinZ, 0, 0.5);
    addBox(bucket, 'darkMetal', baseM, 0.10, oculusR * 1.92, 0.10, 0, ocY, muntinZ, 0, 0.5);
  }
  pedGeo.dispose();
  pedTrimGeo.dispose();
  ringGeo.dispose();
  discGeo.dispose();

  // 7) Layered 3D Projecting Backlit Tenant Signboards (Front & Back!)
  const t0 = tenants[0] || name;
  const t1 = tenants[1] || name;
  const t2 = tenants[2] || name;
  const sideWingSpan = hw - towerW - centralBayW * 0.5 - 1.6;
  const sideCenterX = centralBayW * 0.5 + 1.6 + sideWingSpan * 0.5;
  const sideSignW = Math.max(5.0, Math.min(8.2, sideWingSpan - 0.6));
  const midSignW = Math.max(7.2, Math.min(11.4, centralBayW - 0.5));

  for (const side of [1, -1]) {
    const sz = side * (hd + 0.24);
    const sRot = side > 0 ? 0 : Math.PI;
    // Lower arcade fascia signboards (y = 5.15m) — 3 bold tenant lightboxes!
    addSignboard3D(bucket, slotMap, t0, baseM, sideSignW, 0.94, 0.28, -side * sideCenterX, gfH + 0.72, sz, sRot);
    addSignboard3D(bucket, slotMap, t1, baseM, midSignW, 1.02, 0.30, 0, gfH + 0.76, sz, sRot);
    addSignboard3D(bucket, slotMap, t2, baseM, sideSignW, 0.94, 0.28, side * sideCenterX, gfH + 0.72, sz, sRot);

    // Upper Plaza Crown Nameplate seated cleanly beneath the built-in curved oculus pediment!
    addSignboard3D(bucket, slotMap, name, baseM, Math.min(12.0, centralBayW - 0.4), 0.90, 0.28, 0, h - 0.56, sz, sRot);

    // Double-sided perpendicular projecting blade signs on outer front piers
    const bladeZ = side * (hd + 0.58);
    addSignboard3D(bucket, slotMap, t0, baseM, 1.15, 0.52, 0.14, -hw + cornerW * 0.5, 3.15, bladeZ, side * Math.PI * 0.5, true);
    addSignboard3D(bucket, slotMap, t2, baseM, 1.15, 0.52, 0.14, hw - cornerW * 0.5, 3.15, bladeZ, -side * Math.PI * 0.5, true);
  }

  // 8) Collect Instanced Street Props (Red Bollards, Parked Scooters, Rooftop AC Units)
  for (const side of [1, -1]) {
    const bz = side * (hd + 4.8);
    const span = w + 5.0;
    const step = side > 0 ? 3.8 : 4.8;
    for (let bx = -span * 0.5; bx <= span * 0.5; bx += step) {
      if (Math.abs(bx) < 2.8) continue;
      const p = new THREE.Vector3(bx, 0.09, bz).applyMatrix4(baseM);
      propCollector.bollards.push({ pos: p });
    }
  }

  // Clustered low-poly parked scooters & motorcycles outside the arches
  for (const side of [1, -1]) {
    const clusterCenters = side > 0 ? [-hw * 0.58, hw * 0.54] : [idx % 2 === 0 ? -hw * 0.45 : hw * 0.45];
    for (const ccx of clusterCenters) {
      const nBikes = side > 0 ? 3 + Math.floor(rng() * 2) : 2;
      for (let k = 0; k < nBikes; k++) {
        const bx = ccx + (k - (nBikes - 1) * 0.5) * 1.18 + (rng() - 0.5) * 0.16;
        const bz = side * (hd + 2.35 + (rng() - 0.5) * 0.35);
        const yaw = -angle + (side > 0 ? 0.38 : Math.PI + 0.38) + (rng() - 0.5) * 0.26;
        const p = new THREE.Vector3(bx, 0.09, bz).applyMatrix4(baseM);
        propCollector.scooters.push({ pos: p, yaw, colorIdx: Math.floor(rng() * 6) });
      }
    }
  }

  // Rooftop AC outdoor condenser units
  const nAC = 4 + Math.floor(rng() * 2);
  for (let a = 0; a < nAC; a++) {
    const ax = -hw * 0.55 + (a / Math.max(1, nAC - 1)) * w * 0.55 + (rng() - 0.5) * 1.2;
    const az = (a % 2 === 0 ? 1 : -1) * (hd * 0.36) + (rng() - 0.5) * 1.4;
    const p = new THREE.Vector3(ax, h + 0.25, az).applyMatrix4(baseM);
    propCollector.acUnits.push({ pos: p, yaw: -angle + (a % 2 === 0 ? 0 : Math.PI * 0.5) });
  }
}

function appendFrontageKiosk(bucket, slotMap, mainM, lx, lz, label, type) {
  const kM = mainM.clone().multiply(makeLocalMatrix(lx, 0.13, lz));
  const w = 3.6;
  const d = 2.2;
  const h = 2.65;

  // Cream-sandstone kiosk body + warm terracotta or emerald lower dado
  addBox(bucket, 'acpPearl', kM, w, h, d, 0, h * 0.5, 0, 0, 0.35);
  addBox(bucket, type === 'flower' ? 'awningRed' : (type === 'juice' ? 'awningGreen' : 'terracottaAccent'), kM, w + 0.08, 1.05, d + 0.08, 0, 0.54, 0, 0, 0.35);

  // Serving window counter opening with warm interior glow
  addBox(bucket, 'soffitEmissive', kM, w - 0.65, 1.0, 0.14, 0, 1.62, d * 0.5 + 0.01, 0, 0.4);
  addBox(bucket, 'sandstoneTrim', kM, w + 0.18, 0.12, 0.52, 0, 1.08, d * 0.5 + 0.20, 0, 0.4);

  // Sloped corrugated awning canopy projecting out over customers
  const awnGeo = new THREE.BoxGeometry(w + 0.55, 0.12, 1.35);
  const awnM = kM.clone().multiply(makeLocalMatrix(0, h - 0.12, d * 0.5 + 0.45, 0.26, 0, 0));
  bucket.push(type === 'flower' ? 'kioskMarigold' : (type === 'juice' ? 'awningGreen' : 'awningRed'), awnGeo, awnM);
  awnGeo.dispose();
  // Roof parapet cap
  addBox(bucket, 'darkMetal', kM, w + 0.24, 0.18, d + 0.24, 0, h + 0.09, 0, 0, 0.4);

  // Crisp backlit kiosk fascia signboard
  addSignboard3D(bucket, slotMap, label, kM, w - 0.2, 0.52, 0.16, 0, h + 0.34, d * 0.5 + 0.04, 0);

  if (type === 'flower') {
    // Stepped 3-tier marigold, jasmine & crimson rose floral display rack in front of stall!
    addBox(bucket, 'sandstoneTrim', kM, 2.8, 0.32, 0.85, 0, 0.16, d * 0.5 + 0.72, 0, 0.4);
    addBox(bucket, 'kioskMarigold', kM, 0.82, 0.26, 0.68, -0.88, 0.44, d * 0.5 + 0.72, 0, 0.5);
    addBox(bucket, 'acpPearl', kM, 0.82, 0.26, 0.68, 0, 0.44, d * 0.5 + 0.72, 0, 0.5);
    addBox(bucket, 'bougainvillea', kM, 0.82, 0.26, 0.68, 0.88, 0.44, d * 0.5 + 0.72, 0, 0.5);
  } else {
    // 2 compact plastic chai-stall stools out front
    for (const sx of [-0.95, 0.95]) {
      addBox(bucket, 'bollardRed', kM, 0.36, 0.44, 0.36, sx, 0.22, d * 0.5 + 0.95, 0, 0.5);
    }
  }
}

function appendMarketClusterCourtyards(bucket, slotMap, propCollector) {
  // Unified paved pedestrian plaza connecting the 8-plaza Sector 10 Central Market cluster
  // Exact verified bounds in mainM frame (rotY = -0.65): lx=[-88, 101], lz=[-76, 48]
  const mainM = makeWorldTransform(94, -622, 0.65);
  addBox(bucket, 'paverCourtyard', mainM, 206, 0.06, 140, 6.6, 0.028, -13.8, 0, 0.16);

  // Decorative landscaped sandstone planter islands + promenade lamps down central pedestrian spine (lz = +5.8)
  const spineZ = 5.8;
  const lampXs = [-52, -24, 4, 32, 60, 86];
  for (let i = 0; i < lampXs.length; i++) {
    const lx = lampXs[i];
    if (i % 2 === 0) {
      addBox(bucket, 'redSandstoneCurb', mainM, 8.6, 0.44, 3.3, lx, 0.23, spineZ, 0, 0.3);
      addBox(bucket, 'planterSoil', mainM, 7.8, 0.48, 2.5, lx, 0.24, spineZ, 0, 0.4);
      propCollector.shrubs.push({
        pos: new THREE.Vector3(lx - 2.2, 0.46, spineZ).applyMatrix4(mainM),
        scale: 1.05,
        hasFlowers: true,
      });
      propCollector.shrubs.push({
        pos: new THREE.Vector3(lx + 2.2, 0.46, spineZ).applyMatrix4(mainM),
        scale: 0.95,
        hasFlowers: false,
      });
    }
    const lp = new THREE.Vector3(lx, 0.06, spineZ + (i % 2 === 0 ? 2.5 : -2.5)).applyMatrix4(mainM);
    propCollector.lamps.push({ pos: lp });
  }

  // -------------------------------------------------------------------------
  // COHESIVE DDA CENTRAL MARKET SOUTH/SW FRONTAGE APRON & PARKING PLAZA
  // Replaces empty lawn foreground in 08_central_market_golden.png (lz = +54 .. +112)!
  // Sits at y = 0.044 top (cleanly below residential entry road at y = 0.054 -> zero Z-fighting!)
  // -------------------------------------------------------------------------
  addBox(bucket, 'parkingAsphalt', mainM, 198, 0.06, 58, 6.0, 0.014, 83.0, 0, 0.14);

  // Upper Market Sidewalk Promenade (lz = 54.4 .. 59.6) split cleanly around lx = 26..46 entry road
  const upperSegs = [
    { cx: -32.5, w: 115 },
    { cx: 74.5, w: 55 },
  ];
  for (const seg of upperSegs) {
    addBox(bucket, 'paverApron', mainM, seg.w, 0.10, 5.2, seg.cx, 0.08, 57.0, 0, 0.22);
    // Bold red-sandstone curbing along parking edge
    addBox(bucket, 'redSandstoneCurb', mainM, seg.w + 0.4, 0.16, 0.45, seg.cx, 0.09, 59.65, 0, 0.3);
  }

  // 3 Lively Street-Side Chai, Flower & Juice Kiosks on the frontage sidewalk facing the parking lot!
  appendFrontageKiosk(bucket, slotMap, mainM, -44, 56.8, 'CHAI & SNACKS', 'chai');
  appendFrontageKiosk(bucket, slotMap, mainM, -4, 56.8, 'FRESH FLOWERS', 'flower');
  appendFrontageKiosk(bucket, slotMap, mainM, 66, 56.8, 'JUICE CORNER', 'juice');

  // Central Parking Divider Median Island (lz = 77.6 .. 81.2) with red-sandstone curb, hedges & lamps
  const medSegs = [
    { cx: -27.0, w: 96, lamps: [-62, -26, 8] },
    { cx: 72.0, w: 46, lamps: [56, 86] },
  ];
  for (const med of medSegs) {
    addBox(bucket, 'redSandstoneCurb', mainM, med.w, 0.24, 3.6, med.cx, 0.13, 79.4, 0, 0.3);
    addBox(bucket, 'planterSoil', mainM, med.w - 1.0, 0.28, 2.6, med.cx, 0.14, 79.4, 0, 0.35);
    for (const lx of med.lamps) {
      propCollector.lamps.push({ pos: new THREE.Vector3(lx, 0.26, 79.4).applyMatrix4(mainM) });
    }
    for (let sx = med.cx - med.w * 0.44; sx <= med.cx + med.w * 0.44; sx += 11.5) {
      propCollector.shrubs.push({
        pos: new THREE.Vector3(sx, 0.28, 79.4).applyMatrix4(mainM),
        scale: 1.0 + ((Math.abs(Math.round(sx)) % 3) * 0.14),
        hasFlowers: Math.abs(Math.round(sx)) % 2 === 0,
      });
    }
  }

  // Foreground Boulevard Sidewalk & Shade-Planter Strip (lz = 99.0 .. 111.5)
  const foreSegs = [
    { cx: -32.5, w: 115, planters: [-74, -46, -18, 10] },
    { cx: 74.5, w: 55, planters: [58, 86] },
  ];
  for (const seg of foreSegs) {
    addBox(bucket, 'paverApron', mainM, seg.w, 0.10, 12.2, seg.cx, 0.08, 105.2, 0, 0.20);
    addBox(bucket, 'redSandstoneCurb', mainM, seg.w + 0.4, 0.16, 0.45, seg.cx, 0.09, 99.0, 0, 0.3);
    addBox(bucket, 'redSandstoneCurb', mainM, seg.w + 0.4, 0.16, 0.45, seg.cx, 0.09, 111.4, 0, 0.3);
    for (let i = 0; i < seg.planters.length; i++) {
      const px = seg.planters[i];
      // Raised sandstone shade planter box
      addBox(bucket, 'redSandstoneCurb', mainM, 7.2, 0.48, 3.0, px, 0.32, 103.8, 0, 0.3);
      addBox(bucket, 'planterSoil', mainM, 6.4, 0.52, 2.2, px, 0.33, 103.8, 0, 0.4);
      propCollector.shrubs.push({
        pos: new THREE.Vector3(px - 1.7, 0.56, 103.8).applyMatrix4(mainM),
        scale: 1.25,
        hasFlowers: i % 2 === 0,
      });
      propCollector.shrubs.push({
        pos: new THREE.Vector3(px + 1.7, 0.56, 103.8).applyMatrix4(mainM),
        scale: 1.15,
        hasFlowers: i % 2 === 1,
      });
      // Warm streetlamp paired beside every second planter
      if (i % 2 === 0) {
        propCollector.lamps.push({ pos: new THREE.Vector3(px + 5.2, 0.13, 101.2).applyMatrix4(mainM) });
      }
    }
  }

  // Painted White Parking Stall Divider Lines & ~32 Instanced Low-Poly Parked Cars!
  const carRng = mulberry32(202610);
  const parkingRows = [
    { z: 65.2, yawOffset: 0, xs: [-58, -51.5, -45, -38.5, -32, -25.5, -19, -12.5, -6, 0.5, 7, 13.5, 20, 52, 58.5, 65, 71.5, 78, 84.5] },
    { z: 73.2, yawOffset: Math.PI, xs: [-56, -49.5, -43, -36.5, -30, -23.5, -17, -10.5, -4, 2.5, 9, 15.5, 54, 60.5, 67, 73.5, 80] },
    { z: 87.6, yawOffset: 0, xs: [-64, -57.5, -51, -44.5, -38, -31.5, -25, -18.5, -12, -5.5, 1, 7.5, 14, 20.5, 53, 59.5, 66, 72.5, 79, 85.5] },
  ];
  for (const row of parkingRows) {
    for (let i = 0; i < row.xs.length; i++) {
      const cx = row.xs[i];
      // Painted stall line between bays (y = 0.049)
      addBox(bucket, 'parkingLine', mainM, 0.14, 0.012, 4.6, cx - 1.65, 0.049, row.z, 0, 1);
      // Occupy ~58% of bays with authentic Delhi parked cars (~32 cars total!)
      if (carRng() < 0.58) {
        const p = new THREE.Vector3(cx + (carRng() - 0.5) * 0.25, 0.05, row.z + (carRng() - 0.5) * 0.35).applyMatrix4(mainM);
        propCollector.cars.push({
          pos: p,
          yaw: -0.65 + row.yawOffset + (carRng() - 0.5) * 0.09,
          colorIdx: Math.floor(carRng() * 6),
        });
      }
    }
  }

  // Dedicated Frontage Two-Wheeler Parking Bay (West & East ends of Row 1)
  for (let k = 0; k < 10; k++) {
    const sx = -84 + k * 2.1;
    propCollector.scooters.push({
      pos: new THREE.Vector3(sx, 0.05, 64.8 + (k % 2) * 0.3).applyMatrix4(mainM),
      yaw: -0.65 + 0.32 + (carRng() - 0.5) * 0.2,
      colorIdx: k % 6,
    });
  }
  for (let k = 0; k < 6; k++) {
    const sx = -80 + k * 2.1;
    propCollector.scooters.push({
      pos: new THREE.Vector3(sx, 0.05, 72.8).applyMatrix4(mainM),
      yaw: -0.65 + Math.PI + 0.32 + (carRng() - 0.5) * 0.2,
      colorIdx: (k + 2) % 6,
    });
  }

  // Golok Dham Market cluster apron connecting Aggarwal Shopping Centre & Golok Dham Market Plaza
  const golokM = makeWorldTransform(-128, -210, 0.65);
  addBox(bucket, 'paverCourtyard', golokM, 76, 0.06, 72, 0, 0.028, 0, 0, 0.16);
  for (const gx of [-18, 18]) {
    const lp = new THREE.Vector3(gx, 0.06, 0).applyMatrix4(golokM);
    propCollector.lamps.push({ pos: lp });
  }

  // Sector 10 Commercial Strip apron connecting Strip West & Strip East
  const stripM = makeWorldTransform(-184, -373.5, 0.65);
  addBox(bucket, 'paverCourtyard', stripM, 126, 0.06, 42, 0, 0.028, 0, 0, 0.16);
  for (const sx of [-36, 0, 36]) {
    const lp = new THREE.Vector3(sx, 0.06, 16.5).applyMatrix4(stripM);
    propCollector.lamps.push({ pos: lp });
  }
}

// ---------------------------------------------------------------------------
// 2. Missing District Centre Commercial, Mall & Institutional Blocks
// ---------------------------------------------------------------------------
function appendPinnacleCommercialTower(b, bucket, slotMap, propCollector) {
  const { center, w, d, h, angle } = b;
  const baseM = makeWorldTransform(center[0], center[1], angle);
  const hw = w * 0.5;
  const hd = d * 0.5;

  // Paved modern stone forecourt plaza
  addBox(bucket, 'paverApron', baseM, w + 18, 0.08, d + 16, 0, 0.04, 0, 0, 0.2);
  addBox(bucket, 'darkMetal', baseM, w + 0.8, 0.9, d + 0.8, 0, 0.45, 0, 0, 0.3);

  // 3-Storey Retail Podium (y = 0 .. 11.2m)
  const podH = 11.2;
  addTiledPlaneBox(bucket, 'officeGlassTeal', baseM, w - 0.6, podH - 1.2, d - 0.6, 0, podH * 0.5 + 0.2, 0, 0, 4, 2);
  // Crisp champagne-pearl ACP podium corner piers & top cornice band
  const cW = 5.4;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      // Leave front-east (+X, +Z) corner open for the signature curved glass atrium!
      if (sx === 1 && sz === 1) continue;
      addBox(bucket, 'acpPearl', baseM, cW, podH, cW, sx * (hw - cW * 0.5), podH * 0.5, sz * (hd - cW * 0.5), 0, 0.22);
    }
  }
  addBox(bucket, 'acpPearl', baseM, w + 1.0, 1.3, d + 1.0, 0, podH, 0, 0, 0.24);
  addBox(bucket, 'darkMetal', baseM, w + 1.2, 0.35, d + 1.2, 0, podH + 0.75, 0, 0, 0.3);

  // Stepped Upper Commercial Tower (y = 11.2 .. h)
  const tw = w - 10;
  const td = d - 9;
  const th = h - podH;
  const tMidY = podH + th * 0.5;
  const tOffX = -1.8;
  const tOffZ = -1.5;

  // Recessed sleek blue-teal curtain wall tower core
  addTiledPlaneBox(bucket, 'officeGlassTeal', baseM, tw, th, td, tOffX, tMidY, tOffZ, 0, 4, 3);

  // Solid architectural champagne-silver framing fins on NW/SW sides
  addBox(bucket, 'acpPearl', baseM, 4.2, th + 1.2, td + 0.8, tOffX - tw * 0.5 + 1.6, tMidY + 0.4, tOffZ, 0, 0.22);
  addBox(bucket, 'acpPearl', baseM, tw + 0.8, 1.4, td + 0.8, tOffX, h + 0.3, tOffZ, 0, 0.22);

  // Horizontal 3D Silver Aluminum Louver Fins wrapping the upper tower every floor!
  const nFloors = 5;
  for (let f = 1; f <= nFloors; f++) {
    const ly = podH + (th / (nFloors + 0.4)) * f;
    addBox(bucket, 'silverLouver', baseM, tw + 1.6, 0.22, td + 1.6, tOffX, ly, tOffZ, 0, 0.3);
  }

  // Signature CURVED BLUE-TEAL CORNER GLASS ATRIUM DRUM at (+X, +Z) corner!
  const drumR = 11.4;
  const drumH = h + 1.4;
  const drumCx = hw - drumR + 0.55;
  const drumCz = hd - drumR + 0.55;
  const drumGeo = new THREE.CylinderGeometry(drumR, drumR, drumH, 14, 1, false, -Math.PI * 0.12, Math.PI * 0.78);
  bucket.push('officeGlassTeal', drumGeo, baseM.clone().multiply(makeLocalMatrix(drumCx, drumH * 0.5, drumCz)));
  drumGeo.dispose();

  // Curved horizontal silver aluminum louver rings + vertical ribs on the glass atrium drum
  const ringGeo = new THREE.CylinderGeometry(drumR + 0.48, drumR + 0.48, 0.28, 14, 1, true, -Math.PI * 0.14, Math.PI * 0.82);
  for (let fy = 4.8; fy <= h + 0.8; fy += 3.9) {
    bucket.push('silverLouver', ringGeo, baseM.clone().multiply(makeLocalMatrix(drumCx, fy, drumCz)));
  }
  ringGeo.dispose();
  // Drum crown cap disc
  const capGeo = new THREE.CylinderGeometry(drumR + 0.55, drumR + 0.55, 0.55, 14);
  bucket.push('acpPearl', capGeo, baseM.clone().multiply(makeLocalMatrix(drumCx, drumH + 0.25, drumCz)));
  capGeo.dispose();

  // Cantilevered Glass & Steel Entrance Canopy projecting over the front drop-off (+Z)
  const canW = 19.0;
  const canD = 6.8;
  const canY = 5.6;
  const canZ = hd + canD * 0.5 - 0.4;
  addBox(bucket, 'darkMetal', baseM, canW, 0.34, canD, -6, canY, canZ, 0, 0.4);
  addBox(bucket, 'canopyGlass', baseM, canW - 0.7, 0.12, canD - 0.7, -6, canY + 0.14, canZ, 0, 0.3);
  addBox(bucket, 'soffitEmissive', baseM, canW - 2.4, 0.08, 0.55, -6, canY - 0.18, canZ, 0, 0.5);
  // Twin sleek cylindrical steel canopy columns
  const colGeo = new THREE.CylinderGeometry(0.24, 0.28, canY, 8);
  for (const cx of [-13.5, 1.5]) {
    bucket.push('silverLouver', colGeo, baseM.clone().multiply(makeLocalMatrix(cx, canY * 0.5, hd + canD - 1.2)));
  }
  colGeo.dispose();

  // Rooftop mechanical penthouse
  addBox(bucket, 'darkMetal', baseM, 18, 3.2, 12, tOffX - 4, h + 2.4, tOffZ - 3, 0, 0.25);

  // Illuminated PINNACLE Crown Signboard (front + east) & Podium PINNACLE MALL fascia!
  addSignboard3D(bucket, slotMap, 'PINNACLE', baseM, 17.5, 2.5, 0.42, -3, h + 2.2, tOffZ + td * 0.5 + 0.55, 0);
  addSignboard3D(bucket, slotMap, 'PINNACLE', baseM, 15.0, 2.3, 0.42, tOffX + tw * 0.5 + 0.55, h + 2.2, -3, Math.PI * 0.5);
  addSignboard3D(bucket, slotMap, 'PINNACLE MALL', baseM, 14.2, 1.45, 0.32, -6, podH + 0.05, hd + 0.65, 0);

  // Bollards & scooters at Pinnacle drop-off
  for (let bx = -24; bx <= 14; bx += 4.2) {
    if (Math.abs(bx + 6) < 4.5) continue;
    propCollector.bollards.push({ pos: new THREE.Vector3(bx, 0.08, hd + 6.4).applyMatrix4(baseM) });
  }
  for (let k = 0; k < 6; k++) {
    propCollector.scooters.push({
      pos: new THREE.Vector3(-25 + k * 1.25, 0.08, hd + 3.8).applyMatrix4(baseM),
      yaw: -angle + 0.35,
      colorIdx: k % 6,
    });
  }
}

function appendMetroPlazaMall(b, bucket, slotMap, propCollector) {
  const { center, w, d, h, angle } = b;
  const baseM = makeWorldTransform(center[0], center[1], angle);
  const hw = w * 0.5;
  const hd = d * 0.5;

  addBox(bucket, 'paverApron', baseM, w + 12, 0.08, d + 12, 0, 0.04, 0, 0, 0.22);
  addBox(bucket, 'darkMetal', baseM, w + 0.6, 0.8, d + 0.6, 0, 0.4, 0, 0, 0.3);

  // Sleek 4-5 storey modern commercial plaza with curved corner glass drum
  addTiledPlaneBox(bucket, 'officeGlassTeal', baseM, w - 1.2, h - 1.2, d - 1.2, 0, h * 0.5 + 0.2, 0, 0, 3, 2);
  // Crisp pearl-white vertical corner frame towers & parapet band
  addBox(bucket, 'acpPearl', baseM, 4.4, h + 0.8, d + 0.3, -hw + 2.2, h * 0.5 + 0.4, 0, 0, 0.24);
  addBox(bucket, 'acpPearl', baseM, w + 0.8, 1.3, d + 0.8, 0, h + 0.4, 0, 0, 0.24);

  // Curved glass corner atrium on (+X, +Z)
  const r = 7.4;
  const drumGeo = new THREE.CylinderGeometry(r, r, h + 1.2, 14, 1, false, -Math.PI * 0.1, Math.PI * 0.72);
  bucket.push('officeGlassTeal', drumGeo, baseM.clone().multiply(makeLocalMatrix(hw - r - 0.6, (h + 1.2) * 0.5, hd - r - 0.6)));
  drumGeo.dispose();

  // Horizontal silver aluminum louver fins
  for (let fy = 4.6; fy < h; fy += 3.6) {
    addBox(bucket, 'silverLouver', baseM, w + 1.1, 0.22, d + 1.1, 0, fy, 0, 0, 0.3);
  }

  // Cantilevered glass entrance canopy
  addBox(bucket, 'darkMetal', baseM, 12.5, 0.3, 5.0, -2, 4.8, hd + 2.3, 0, 0.4);
  addBox(bucket, 'canopyGlass', baseM, 11.9, 0.1, 4.4, -2, 4.92, hd + 2.3, 0, 0.3);
  addBox(bucket, 'soffitEmissive', baseM, 10.2, 0.07, 0.45, -2, 4.64, hd + 2.3, 0, 0.5);

  // Illuminated METRO PLAZA crown sign
  addSignboard3D(bucket, slotMap, 'METRO PLAZA', baseM, 12.8, 1.75, 0.34, -2, h + 1.7, hd + 0.45, 0);

  // Rooftop AC units
  for (let a = 0; a < 4; a++) {
    propCollector.acUnits.push({
      pos: new THREE.Vector3(-8 + a * 5, h + 1.15, -4).applyMatrix4(baseM),
      yaw: -angle,
    });
  }
}

function appendDistrictOfficeBlock(b, idx, bucket, slotMap, propCollector) {
  const { name, center, w, d, h, angle, style } = b;
  const baseM = makeWorldTransform(center[0], center[1], angle);
  const hw = w * 0.5;
  const hd = d * 0.5;
  const isInst = style === 'institutional';
  const isHosp = name.toLowerCase().includes('hospitality');

  // Forecourt apron + dark basalt base plinth
  addBox(bucket, 'paverApron', baseM, w + 12, 0.08, d + 12, 0, 0.04, 0, 0, 0.22);
  addBox(bucket, 'darkMetal', baseM, w + 0.7, 0.9, d + 0.7, 0, 0.45, 0, 0, 0.3);

  const claddingKey = isInst ? 'sandstoneHoney' : (idx % 2 === 0 ? 'acpPearl' : 'sandstoneWarm');
  const glassKey = isHosp ? 'marketGlass' : (isInst ? 'officeGlassBronze' : 'officeGlassTeal');

  // Recessed double-height ground-floor colonnade lobby (y = 0 .. 5.2m)
  const lobH = 5.2;
  addTiledPlaneBox(bucket, glassKey, baseM, w - 3.6, lobH - 0.3, d - 3.6, 0, lobH * 0.5, 0, 0, 3, 1);

  // Perimeter stone colonnade piers around ground lobby
  const nFrontPiers = Math.max(4, Math.round(w / 8.5));
  for (let i = 0; i <= nFrontPiers; i++) {
    const px = -hw + 1.0 + (i / nFrontPiers) * (w - 2.0);
    for (const sz of [-1, 1]) {
      addBox(bucket, claddingKey, baseM, 1.35, lobH, 1.35, px, lobH * 0.5, sz * (hd - 0.75), 0, 0.25);
    }
  }
  const nSidePiers = Math.max(3, Math.round(d / 8.5));
  for (let i = 1; i < nSidePiers; i++) {
    const pz = -hd + 1.0 + (i / nSidePiers) * (d - 2.0);
    for (const sx of [-1, 1]) {
      addBox(bucket, claddingKey, baseM, 1.35, lobH, 1.35, sx * (hw - 0.75), lobH * 0.5, pz, 0, 0.25);
    }
  }

  // Podium transition cornice
  addBox(bucket, isInst ? 'terracottaAccent' : 'darkMetal', baseM, w + 0.9, 0.55, d + 0.9, 0, lobH + 0.25, 0, 0, 0.28);

  // Upper modern commercial / civic massing (y = 5.5 .. h)
  const upBot = lobH + 0.5;
  const upH = h - upBot;
  const upMidY = upBot + upH * 0.5;

  // Main recessed glass curtain core
  addTiledPlaneBox(bucket, glassKey, baseM, w - 1.4, upH, d - 1.4, 0, upMidY, 0, 0, 4, 3);

  // Bold corner structural cladding piers
  const cw = 4.8;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(bucket, claddingKey, baseM, cw, upH + 1.0, cw, sx * (hw - cw * 0.5 + 0.1), upMidY + 0.5, sz * (hd - cw * 0.5 + 0.1), 0, 0.22);
    }
  }

  // Rhythmic vertical brise-soleil stone/aluminum fins + horizontal floor louver ledges
  const nFins = isInst ? 7 : 5;
  for (let i = 0; i < nFins; i++) {
    const fx = -hw + cw + 2.2 + (i / Math.max(1, nFins - 1)) * (w - cw * 2 - 4.4);
    for (const sz of [-1, 1]) {
      addBox(bucket, isInst ? claddingKey : 'silverLouver', baseM, isInst ? 0.65 : 0.32, upH, 0.85, fx, upMidY, sz * (hd - 0.45), 0, 0.3);
    }
  }
  const nLedges = Math.max(3, Math.round(upH / 3.8));
  for (let f = 1; f < nLedges; f++) {
    const fy = upBot + (upH / nLedges) * f;
    addBox(bucket, isInst ? 'sandstoneTrim' : 'silverLouver', baseM, w + 0.8, 0.26, d + 0.8, 0, fy, 0, 0, 0.3);
  }

  // Stepped architectural crown parapet + mechanical penthouse
  addBox(bucket, claddingKey, baseM, w + 0.7, 1.35, d + 0.7, 0, h + 0.45, 0, 0, 0.24);
  addBox(bucket, 'roofDeck', baseM, w - 1.6, 0.15, d - 1.6, 0, h + 0.25, 0, 0, 0.2);
  addBox(bucket, 'darkMetal', baseM, w * 0.38, 2.8, d * 0.34, 0, h + 1.8, -d * 0.1, 0, 0.25);

  // Cantilevered entrance porch canopy (+Z)
  addBox(bucket, isInst ? 'terracottaAccent' : 'darkMetal', baseM, 13.5, 0.35, 4.8, 0, lobH - 0.4, hd + 2.2, 0, 0.35);
  addBox(bucket, 'canopyGlass', baseM, 12.6, 0.1, 4.1, 0, lobH - 0.25, hd + 2.2, 0, 0.3);
  addBox(bucket, 'soffitEmissive', baseM, 10.5, 0.07, 0.45, 0, lobH - 0.58, hd + 2.2, 0, 0.5);

  // Subtle civic/commercial entrance header sign
  const signLabel = isInst ? 'DDA DISTRICT CENTRE' : 'CITY CENTRE DWARKA';
  addSignboard3D(bucket, slotMap, signLabel, baseM, 11.4, 1.15, 0.28, 0, lobH + 0.45, hd + 0.62, 0);

  // Rooftop AC chillers
  for (let a = 0; a < 3; a++) {
    propCollector.acUnits.push({
      pos: new THREE.Vector3(-hw * 0.4 + a * hw * 0.4, h + 0.5, hd * 0.25).applyMatrix4(baseM),
      yaw: -angle,
    });
  }
}

// ---------------------------------------------------------------------------
// 3. Instanced Street Props (Red Bollards, Parked Scooters, Rooftop AC, Lamps)
// ---------------------------------------------------------------------------
function buildInstancedProps(propCollector, parentGroup, materials) {
  const dummy = new THREE.Object3D();
  const created = [];

  // A) Signature Red Plastic Plaza Bollards (2 draw calls: tapered red post + twin white reflective collars)
  if (propCollector.bollards.length > 0) {
    const count = propCollector.bollards.length;
    const postGeo = new THREE.CylinderGeometry(0.095, 0.13, 0.84, 5, 1, false);
    postGeo.translate(0, 0.42, 0);

    // Combine twin white reflective bands into one single geometry
    const b1 = new THREE.CylinderGeometry(0.108, 0.114, 0.10, 5, 1, true);
    b1.translate(0, 0.64, 0);
    const b2 = new THREE.CylinderGeometry(0.117, 0.123, 0.09, 5, 1, true);
    b2.translate(0, 0.42, 0);
    const bandGeo = mergeGeometries([normalizeGeo(b1), normalizeGeo(b2)], false);
    b1.dispose();
    b2.dispose();

    const postInst = new THREE.InstancedMesh(postGeo, materials.bollardRed, count);
    postInst.name = 'MarketRedBollards';
    postInst.castShadow = true;
    postInst.receiveShadow = true;

    const bandInst = new THREE.InstancedMesh(bandGeo, materials.bollardBand, count);
    bandInst.name = 'MarketBollardReflectors';

    for (let i = 0; i < count; i++) {
      const b = propCollector.bollards[i];
      dummy.position.copy(b.pos);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(i, dummy.matrix);
      bandInst.setMatrixAt(i, dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    bandInst.instanceMatrix.needsUpdate = true;
    parentGroup.add(postInst, bandInst);
    created.push(postInst, bandInst);
  }

  // B) Clustered Low-Poly Parked Scooters & Motorcycles (3 draw calls: painted fairing, dark wheels/seat/bars, chrome accent)
  if (propCollector.scooters.length > 0) {
    const count = propCollector.scooters.length;

    // Sculpted low-poly Indian scooter/motorbike body (front legshield + rear side body + deck)
    const partsBody = [];
    const rearBody = new THREE.BoxGeometry(0.50, 0.40, 0.86);
    rearBody.translate(0, 0.56, -0.32);
    partsBody.push(normalizeGeo(rearBody));
    rearBody.dispose();

    const frontApron = new THREE.BoxGeometry(0.44, 0.62, 0.24);
    frontApron.rotateX(-0.18);
    frontApron.translate(0, 0.64, 0.48);
    partsBody.push(normalizeGeo(frontApron));
    frontApron.dispose();

    const bodyGeo = mergeGeometries(partsBody, false);
    for (const p of partsBody) p.dispose();

    // Dark wheels, seat & handlebar (crisp stylized low-poly 5-sided wheels)
    const partsDark = [];
    const wFront = new THREE.CylinderGeometry(0.22, 0.22, 0.12, 5);
    wFront.rotateZ(Math.PI * 0.5);
    wFront.translate(0, 0.22, 0.58);
    partsDark.push(normalizeGeo(wFront));
    wFront.dispose();

    const wRear = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 5);
    wRear.rotateZ(Math.PI * 0.5);
    wRear.translate(0, 0.22, -0.54);
    partsDark.push(normalizeGeo(wRear));
    wRear.dispose();

    const seat = new THREE.BoxGeometry(0.36, 0.13, 0.72);
    seat.translate(0, 0.80, -0.26);
    partsDark.push(normalizeGeo(seat));
    seat.dispose();

    const handle = new THREE.BoxGeometry(0.68, 0.08, 0.10);
    handle.translate(0, 1.02, 0.42);
    partsDark.push(normalizeGeo(handle));
    handle.dispose();

    const darkGeo = mergeGeometries(partsDark, false);
    for (const p of partsDark) p.dispose();

    // Headlight & chrome visor accent
    const head = new THREE.BoxGeometry(0.18, 0.14, 0.12);
    head.translate(0, 0.96, 0.52);
    const chromeGeo = normalizeGeo(head);
    head.dispose();

    const bodyInst = new THREE.InstancedMesh(bodyGeo, materials.scooterBody, count);
    bodyInst.name = 'MarketParkedScooterBodies';
    bodyInst.castShadow = true;
    bodyInst.receiveShadow = true;

    const darkInst = new THREE.InstancedMesh(darkGeo, materials.scooterDark, count);
    darkInst.name = 'MarketParkedScooterDark';
    darkInst.castShadow = true;

    const chromeInst = new THREE.InstancedMesh(chromeGeo, materials.silverLouver, count);
    chromeInst.name = 'MarketParkedScooterChrome';

    const scooterPalette = [
      new THREE.Color('#EAE8E1'), // pearl white (Activa)
      new THREE.Color('#B8BFC6'), // metallic silver
      new THREE.Color('#30343A'), // matte black/graphite
      new THREE.Color('#802830'), // deep maroon
      new THREE.Color('#2E5278'), // steel blue
      new THREE.Color('#5E675C'), // olive grey
    ];

    for (let i = 0; i < count; i++) {
      const s = propCollector.scooters[i];
      dummy.position.copy(s.pos);
      dummy.rotation.set(0, s.yaw, 0.08); // slight kickstand lean!
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      bodyInst.setColorAt(i, scooterPalette[s.colorIdx % scooterPalette.length]);
      darkInst.setMatrixAt(i, dummy.matrix);
      chromeInst.setMatrixAt(i, dummy.matrix);
    }
    bodyInst.instanceMatrix.needsUpdate = true;
    if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
    darkInst.instanceMatrix.needsUpdate = true;
    chromeInst.instanceMatrix.needsUpdate = true;

    parentGroup.add(bodyInst, darkInst, chromeInst);
    created.push(bodyInst, darkInst, chromeInst);
  }

  // C) Rooftop AC Outdoor Condenser Units (2 draw calls: off-white box + dark fan grill)
  if (propCollector.acUnits.length > 0) {
    const count = propCollector.acUnits.length;
    const boxGeo = new THREE.BoxGeometry(1.15, 0.78, 0.56);
    boxGeo.translate(0, 0.39, 0);
    const fanGeo = new THREE.PlaneGeometry(0.62, 0.54);
    fanGeo.translate(-0.14, 0.40, 0.29);

    const acInst = new THREE.InstancedMesh(boxGeo, materials.acBody, count);
    acInst.name = 'MarketRooftopACUnits';
    acInst.castShadow = true;
    acInst.receiveShadow = true;

    const fanInst = new THREE.InstancedMesh(fanGeo, materials.darkMetal, count);
    fanInst.name = 'MarketRooftopACFans';

    for (let i = 0; i < count; i++) {
      const u = propCollector.acUnits[i];
      dummy.position.copy(u.pos);
      dummy.rotation.set(0, u.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      acInst.setMatrixAt(i, dummy.matrix);
      fanInst.setMatrixAt(i, dummy.matrix);
    }
    acInst.instanceMatrix.needsUpdate = true;
    fanInst.instanceMatrix.needsUpdate = true;
    parentGroup.add(acInst, fanInst);
    created.push(acInst, fanInst);
  }

  // D) Market Promenade Decorative Lantern Posts + Warm Glow Halos
  if (propCollector.lamps.length > 0) {
    const count = propCollector.lamps.length;
    const poleParts = [];
    const base = new THREE.CylinderGeometry(0.14, 0.20, 0.55, 5);
    base.translate(0, 0.275, 0);
    poleParts.push(normalizeGeo(base));
    base.dispose();
    const shaft = new THREE.CylinderGeometry(0.06, 0.09, 3.6, 5);
    shaft.translate(0, 2.3, 0);
    poleParts.push(normalizeGeo(shaft));
    shaft.dispose();
    const arm = new THREE.BoxGeometry(0.95, 0.08, 0.08);
    arm.translate(0, 4.05, 0);
    poleParts.push(normalizeGeo(arm));
    arm.dispose();
    const poleGeo = mergeGeometries(poleParts, false);
    for (const p of poleParts) p.dispose();

    const g1 = new THREE.SphereGeometry(0.22, 6, 5);
    g1.translate(-0.44, 4.22, 0);
    const g2 = new THREE.SphereGeometry(0.22, 6, 5);
    g2.translate(0.44, 4.22, 0);
    const globeGeo = mergeGeometries([normalizeGeo(g1), normalizeGeo(g2)], false);
    g1.dispose();
    g2.dispose();

    const poleInst = new THREE.InstancedMesh(poleGeo, materials.darkMetal, count);
    poleInst.name = 'MarketPromenadeLampPoles';
    poleInst.castShadow = true;

    const globeInst = new THREE.InstancedMesh(globeGeo, materials.lampGlobe, count);
    globeInst.name = 'MarketPromenadeLampGlobes';

    // Soft additive halo billboards (crossed quads so they read from every camera angle!)
    const h1 = new THREE.PlaneGeometry(3.2, 3.2);
    h1.translate(0, 4.22, 0);
    const h2 = new THREE.PlaneGeometry(3.2, 3.2);
    h2.rotateY(Math.PI * 0.5);
    h2.translate(0, 4.22, 0);
    const haloGeo = mergeGeometries([normalizeGeo(h1), normalizeGeo(h2)], false);
    h1.dispose();
    h2.dispose();

    const haloInst = new THREE.InstancedMesh(haloGeo, materials.lampHalo, count);
    haloInst.name = 'MarketPromenadeLampHalos';

    for (let i = 0; i < count; i++) {
      const l = propCollector.lamps[i];
      dummy.position.copy(l.pos);
      dummy.rotation.set(0, -0.65, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(i, dummy.matrix);
      globeInst.setMatrixAt(i, dummy.matrix);
      haloInst.setMatrixAt(i, dummy.matrix);
    }
    poleInst.instanceMatrix.needsUpdate = true;
    globeInst.instanceMatrix.needsUpdate = true;
    haloInst.instanceMatrix.needsUpdate = true;
    parentGroup.add(poleInst, globeInst, haloInst);
    created.push(poleInst, globeInst, haloInst);
  }

  // E) Market Frontage Parked Cars (2 draw calls: painted lower chassis + dark cabin/wheels)
  if (propCollector.cars && propCollector.cars.length > 0) {
    const count = propCollector.cars.length;
    const bodyParts = [];
    const chassis = new THREE.BoxGeometry(1.74, 0.56, 4.10);
    chassis.translate(0, 0.50, 0);
    bodyParts.push(normalizeGeo(chassis));
    chassis.dispose();
    const hood = new THREE.BoxGeometry(1.66, 0.22, 1.35);
    hood.translate(0, 0.84, 1.15);
    bodyParts.push(normalizeGeo(hood));
    hood.dispose();
    const carBodyGeo = mergeGeometries(bodyParts, false);
    for (const p of bodyParts) p.dispose();

    const darkParts = [];
    const cabin = new THREE.BoxGeometry(1.52, 0.56, 2.05);
    cabin.translate(0, 1.04, -0.20);
    darkParts.push(normalizeGeo(cabin));
    cabin.dispose();
    const wheelOffsets = [
      [-0.84, 0.30, 1.24],
      [0.84, 0.30, 1.24],
      [-0.84, 0.30, -1.24],
      [0.84, 0.30, -1.24],
    ];
    for (const [wx, wy, wz] of wheelOffsets) {
      const w = new THREE.CylinderGeometry(0.30, 0.30, 0.18, 6);
      w.rotateZ(Math.PI * 0.5);
      w.translate(wx, wy, wz);
      darkParts.push(normalizeGeo(w));
      w.dispose();
    }
    const carDarkGeo = mergeGeometries(darkParts, false);
    for (const p of darkParts) p.dispose();

    const carBodyInst = new THREE.InstancedMesh(carBodyGeo, materials.carBody, count);
    carBodyInst.name = 'MarketFrontageCarBodies';
    carBodyInst.castShadow = true;
    carBodyInst.receiveShadow = true;

    const carDarkInst = new THREE.InstancedMesh(carDarkGeo, materials.carCabin, count);
    carDarkInst.name = 'MarketFrontageCarCabins';
    carDarkInst.castShadow = true;

    const carPalette = [
      new THREE.Color('#F0EFEA'), // Pearl White (dominant Delhi car color)
      new THREE.Color('#C4C9CE'), // Metallic Silver
      new THREE.Color('#ECEAE2'), // Warm White
      new THREE.Color('#5A626A'), // Graphite Grey
      new THREE.Color('#A8322E'), // Deep Maruti Red
      new THREE.Color('#284A76'), // Midnight Blue
    ];

    for (let i = 0; i < count; i++) {
      const c = propCollector.cars[i];
      dummy.position.copy(c.pos);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      carBodyInst.setMatrixAt(i, dummy.matrix);
      carBodyInst.setColorAt(i, carPalette[c.colorIdx % carPalette.length]);
      carDarkInst.setMatrixAt(i, dummy.matrix);
    }
    carBodyInst.instanceMatrix.needsUpdate = true;
    if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
    carDarkInst.instanceMatrix.needsUpdate = true;
    parentGroup.add(carBodyInst, carDarkInst);
    created.push(carBodyInst, carDarkInst);
  }

  // F) Frontage Shade Planter Shrubs & Bougainvillea Accents (2 lean draw calls)
  if (propCollector.shrubs && propCollector.shrubs.length > 0) {
    const count = propCollector.shrubs.length;
    const s1 = new THREE.IcosahedronGeometry(0.82, 0);
    s1.scale(1.15, 0.85, 1.15);
    s1.translate(0, 0.62, 0);
    const s2 = new THREE.IcosahedronGeometry(0.58, 0);
    s2.translate(0.55, 0.48, 0.25);
    const shrubGeo = mergeGeometries([normalizeGeo(s1), normalizeGeo(s2)], false);
    s1.dispose();
    s2.dispose();

    const shrubInst = new THREE.InstancedMesh(shrubGeo, materials.shrubLeaf, count);
    shrubInst.name = 'MarketFrontageShrubs';
    shrubInst.castShadow = true;
    shrubInst.receiveShadow = true;

    const flowerShrubs = propCollector.shrubs.filter((s) => s.hasFlowers);
    const flwGeo = new THREE.IcosahedronGeometry(0.32, 0);
    flwGeo.translate(-0.42, 0.92, 0.32);
    const flwInst = flowerShrubs.length > 0
      ? new THREE.InstancedMesh(flwGeo, materials.bougainvillea, flowerShrubs.length)
      : null;
    if (flwInst) flwInst.name = 'MarketFrontageBougainvillea';

    const leafPalette = [
      new THREE.Color('#345E2A'),
      new THREE.Color('#3F6E31'),
      new THREE.Color('#2B5224'),
      new THREE.Color('#4A7937'),
    ];
    let fi = 0;
    for (let i = 0; i < count; i++) {
      const sh = propCollector.shrubs[i];
      dummy.position.copy(sh.pos);
      dummy.rotation.set(0, (i * 1.37) % (Math.PI * 2), 0);
      dummy.scale.setScalar(sh.scale || 1.0);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(i, dummy.matrix);
      shrubInst.setColorAt(i, leafPalette[i % leafPalette.length]);
      if (sh.hasFlowers && flwInst) {
        flwInst.setMatrixAt(fi++, dummy.matrix);
      }
    }
    shrubInst.instanceMatrix.needsUpdate = true;
    if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
    parentGroup.add(shrubInst);
    created.push(shrubInst);
    if (flwInst) {
      flwInst.instanceMatrix.needsUpdate = true;
      parentGroup.add(flwInst);
      created.push(flwInst);
    } else {
      flwGeo.dispose();
    }
  }

  return created;
}

// ---------------------------------------------------------------------------
// Public World Builder Entry Point
// ---------------------------------------------------------------------------
export function buildCentralMarket(osmData, ctx = {}) {
  const group = new THREE.Group();
  group.name = 'Sector10CentralMarket';

  const curated = ctx?.curated && (ctx.curated.centralMarketPlazas || ctx.curated.missingDistrictCentreBuildings)
    ? ctx.curated
    : curatedFallback;

  const plazas = Array.isArray(curated?.centralMarketPlazas) ? curated.centralMarketPlazas : [];
  const dcAll = Array.isArray(curated?.missingDistrictCentreBuildings) ? curated.missingDistrictCentreBuildings : [];
  const dcCommercial = dcAll.filter(
    (b) => b.style === 'mall' || b.style === 'office' || b.style === 'institutional'
  );

  // Collect all unique signboard labels into ONE high-res 2048x2048 atlas
  const labelSet = new Set();
  for (const p of plazas) {
    if (p.name) labelSet.add(p.name);
    if (Array.isArray(p.tenants)) {
      for (const t of p.tenants) labelSet.add(t);
    }
  }
  labelSet.add('PINNACLE');
  labelSet.add('PINNACLE MALL');
  labelSet.add('METRO PLAZA');
  labelSet.add('CITY CENTRE DWARKA');
  labelSet.add('DDA DISTRICT CENTRE');
  labelSet.add('CHAI & SNACKS');
  labelSet.add('FRESH FLOWERS');
  labelSet.add('JUICE CORNER');

  const { texture: signAtlasTex, slotMap } = createSignboardAtlas(Array.from(labelSet));

  // Procedural PBR Textures
  const sandWarmTex = createGroovedSandstoneTextures('#D7C2A8', '#B19679', '#E9D9C4');
  const sandHoneyTex = createGroovedSandstoneTextures('#DFC7A4', '#B89B75', '#EFE0C9');
  const paverTex = createInterlockingPaverTextures();
  const parkingTex = createParkingAsphaltTextures();
  const marketGlassTex = createMarketGlassTextures();
  const shopfrontTex = createShopfrontTextures();
  const officeTealTex = createOfficeCurtainTextures('#43768C', '#2E5669', '#213D4D', 0.35);
  const officeBronzeTex = createOfficeCurtainTextures('#596068', '#3F464E', '#2B3037', 0.55);
  const haloTex = createGlowHaloTexture();

  // Shared PBR Materials
  const materials = {
    sandstoneWarm: new THREE.MeshStandardMaterial({
      name: 'MarketSandstoneWarm',
      color: '#FFFFFF',
      map: sandWarmTex.map,
      roughnessMap: sandWarmTex.roughnessMap,
      roughness: 0.90,
      metalness: 0.02,
    }),
    sandstoneHoney: new THREE.MeshStandardMaterial({
      name: 'MarketSandstoneHoney',
      color: '#FFFFFF',
      map: sandHoneyTex.map,
      roughnessMap: sandHoneyTex.roughnessMap,
      roughness: 0.89,
      metalness: 0.02,
    }),
    sandstoneTrim: new THREE.MeshStandardMaterial({
      name: 'MarketSandstoneTrim',
      color: '#C7AF91',
      roughness: 0.86,
      metalness: 0.02,
    }),
    arcadeSoffit: new THREE.MeshStandardMaterial({
      name: 'MarketArcadeShadedSoffit',
      color: '#88745C',
      roughness: 0.94,
      metalness: 0.0,
    }),
    sandstonePlinth: new THREE.MeshStandardMaterial({
      name: 'MarketSandstonePlinth',
      color: '#A59079',
      roughness: 0.92,
      metalness: 0.02,
    }),
    redSandstoneCurb: new THREE.MeshStandardMaterial({
      name: 'MarketRedSandstoneCurb',
      color: '#B15A44',
      roughness: 0.88,
      metalness: 0.02,
    }),
    terracottaAccent: new THREE.MeshStandardMaterial({
      name: 'DistrictTerracottaAccent',
      color: '#A94D3E',
      roughness: 0.82,
      metalness: 0.04,
    }),
    paverApron: new THREE.MeshStandardMaterial({
      name: 'MarketPaverApron',
      color: '#FFFFFF',
      map: paverTex.map,
      roughnessMap: paverTex.roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
    paverCourtyard: new THREE.MeshStandardMaterial({
      name: 'MarketPaverCourtyard',
      color: '#ECE7DF',
      map: paverTex.map,
      roughnessMap: paverTex.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
    }),
    parkingAsphalt: new THREE.MeshStandardMaterial({
      name: 'MarketParkingAsphalt',
      color: '#FFFFFF',
      map: parkingTex.map,
      roughnessMap: parkingTex.roughnessMap,
      roughness: 0.86,
      metalness: 0.03,
    }),
    parkingLine: new THREE.MeshStandardMaterial({
      name: 'MarketParkingLines',
      color: '#DDDAD2',
      roughness: 0.82,
      metalness: 0.0,
    }),
    curbStone: new THREE.MeshStandardMaterial({
      name: 'MarketCurbStone',
      color: '#8D867B',
      roughness: 0.90,
      metalness: 0.0,
    }),
    planterSoil: new THREE.MeshStandardMaterial({
      name: 'MarketPlanterGreens',
      color: '#3D5F2F',
      roughness: 0.94,
      metalness: 0.0,
    }),
    shrubLeaf: new THREE.MeshStandardMaterial({
      name: 'MarketFrontageShrubLeaf',
      color: '#FFFFFF',
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
    }),
    bougainvillea: new THREE.MeshStandardMaterial({
      name: 'MarketBougainvillea',
      color: '#C72F6C',
      roughness: 0.78,
      metalness: 0.0,
      flatShading: true,
    }),
    kioskMarigold: new THREE.MeshStandardMaterial({
      name: 'MarketKioskMarigold',
      color: '#ED9820',
      roughness: 0.76,
      metalness: 0.0,
    }),
    carBody: new THREE.MeshStandardMaterial({
      name: 'MarketFrontageCarBody',
      color: '#FFFFFF',
      roughness: 0.24,
      metalness: 0.42,
      envMapIntensity: 1.4,
    }),
    carCabin: new THREE.MeshStandardMaterial({
      name: 'MarketFrontageCarCabin',
      color: '#1E242B',
      roughness: 0.22,
      metalness: 0.45,
      envMapIntensity: 1.5,
    }),
    marketGlass: new THREE.MeshStandardMaterial({
      name: 'MarketRecessedGlass',
      color: '#FFFFFF',
      map: marketGlassTex.map,
      roughnessMap: marketGlassTex.roughnessMap,
      emissive: new THREE.Color('#FFCA78'),
      emissiveMap: marketGlassTex.emissiveMap,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.55,
      envMapIntensity: 1.9,
    }),
    shopfrontGlass: new THREE.MeshStandardMaterial({
      name: 'MarketShopfrontGlass',
      color: '#FFFFFF',
      map: shopfrontTex.map,
      roughnessMap: shopfrontTex.roughnessMap,
      emissive: new THREE.Color('#FFD28A'),
      emissiveMap: shopfrontTex.emissiveMap,
      emissiveIntensity: 0.55,
      roughness: 0.22,
      metalness: 0.35,
      envMapIntensity: 1.45,
    }),
    officeGlassTeal: new THREE.MeshStandardMaterial({
      name: 'DistrictOfficeGlassTeal',
      color: '#FFFFFF',
      map: officeTealTex.map,
      roughnessMap: officeTealTex.roughnessMap,
      emissive: new THREE.Color('#FFE0A6'),
      emissiveMap: officeTealTex.emissiveMap,
      emissiveIntensity: 0.36,
      roughness: 0.14,
      metalness: 0.58,
      envMapIntensity: 2.05,
    }),
    officeGlassBronze: new THREE.MeshStandardMaterial({
      name: 'DistrictOfficeGlassBronze',
      color: '#FFFFFF',
      map: officeBronzeTex.map,
      roughnessMap: officeBronzeTex.roughnessMap,
      emissive: new THREE.Color('#FFD188'),
      emissiveMap: officeBronzeTex.emissiveMap,
      emissiveIntensity: 0.36,
      roughness: 0.16,
      metalness: 0.52,
      envMapIntensity: 1.85,
    }),
    canopyGlass: new THREE.MeshStandardMaterial({
      name: 'DistrictCanopyGlass',
      color: '#76A6BA',
      roughness: 0.12,
      metalness: 0.45,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 1.8,
    }),
    acpPearl: new THREE.MeshStandardMaterial({
      name: 'DistrictACPPearl',
      color: '#DFDDD6',
      roughness: 0.40,
      metalness: 0.26,
    }),
    silverLouver: new THREE.MeshStandardMaterial({
      name: 'DistrictSilverLouver',
      color: '#C2C9D0',
      roughness: 0.30,
      metalness: 0.68,
    }),
    darkMetal: new THREE.MeshStandardMaterial({
      name: 'MarketDarkMetal',
      color: '#343940',
      roughness: 0.48,
      metalness: 0.55,
    }),
    roofDeck: new THREE.MeshStandardMaterial({
      name: 'MarketRoofDeck',
      color: '#76726B',
      roughness: 0.94,
      metalness: 0.0,
    }),
    signFrame: new THREE.MeshStandardMaterial({
      name: 'MarketSignFrame',
      color: '#2A2E34',
      roughness: 0.45,
      metalness: 0.52,
    }),
    signFace: new THREE.MeshStandardMaterial({
      name: 'MarketSignAtlasFace',
      color: '#FFFFFF',
      map: signAtlasTex,
      emissive: new THREE.Color('#FFFFFF'),
      emissiveMap: signAtlasTex,
      emissiveIntensity: 0.58,
      roughness: 0.32,
      metalness: 0.05,
    }),
    awningRed: new THREE.MeshStandardMaterial({
      name: 'MarketAwningRed',
      color: '#B84430',
      roughness: 0.84,
      metalness: 0.0,
    }),
    awningGreen: new THREE.MeshStandardMaterial({
      name: 'MarketAwningGreen',
      color: '#23603E',
      roughness: 0.84,
      metalness: 0.0,
    }),
    awningBlue: new THREE.MeshStandardMaterial({
      name: 'MarketAwningBlue',
      color: '#244A7A',
      roughness: 0.84,
      metalness: 0.0,
    }),
    soffitEmissive: new THREE.MeshStandardMaterial({
      name: 'MarketArcadeDownlights',
      color: '#FFF1D4',
      emissive: new THREE.Color('#FFC66D'),
      emissiveIntensity: 0.85,
      roughness: 0.3,
      metalness: 0.0,
    }),
    oculusBacking: new THREE.MeshStandardMaterial({
      name: 'MarketOculusBacking',
      color: '#2A333D',
      emissive: new THREE.Color('#FFB862'),
      emissiveIntensity: 0.30,
      roughness: 0.25,
      metalness: 0.45,
    }),
    bollardRed: new THREE.MeshStandardMaterial({
      name: 'MarketRedBollardMat',
      color: '#D82B22',
      roughness: 0.36,
      metalness: 0.08,
    }),
    bollardBand: new THREE.MeshStandardMaterial({
      name: 'MarketBollardReflectorMat',
      color: '#F5F5F0',
      emissive: new THREE.Color('#FFEED6'),
      emissiveIntensity: 0.14,
      roughness: 0.25,
      metalness: 0.15,
    }),
    scooterBody: new THREE.MeshStandardMaterial({
      name: 'MarketScooterBodyMat',
      color: '#FFFFFF',
      roughness: 0.28,
      metalness: 0.38,
    }),
    scooterDark: new THREE.MeshStandardMaterial({
      name: 'MarketScooterDarkMat',
      color: '#202226',
      roughness: 0.78,
      metalness: 0.12,
    }),
    acBody: new THREE.MeshStandardMaterial({
      name: 'MarketACCondenserMat',
      color: '#DFDCD3',
      roughness: 0.62,
      metalness: 0.22,
    }),
    lampGlobe: new THREE.MeshStandardMaterial({
      name: 'MarketLampGlobeMat',
      color: '#FFF4DC',
      emissive: new THREE.Color('#FFBA58'),
      emissiveIntensity: 0.9,
      roughness: 0.22,
      metalness: 0.0,
    }),
    lampHalo: new THREE.MeshBasicMaterial({
      name: 'MarketLampHaloMat',
      map: haloTex,
      color: '#FFC066',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  };

  // Fallback flat tints when running headless without Canvas textures
  if (!sandWarmTex.map) materials.sandstoneWarm.color.set('#D7C2A8');
  if (!sandHoneyTex.map) materials.sandstoneHoney.color.set('#DFC7A4');
  if (!paverTex.map) materials.paverApron.color.set('#A39A8E');
  if (!parkingTex.map) materials.parkingAsphalt.color.set('#474A50');
  if (!marketGlassTex.map) materials.marketGlass.color.set('#2A3D4C');
  if (!shopfrontTex.map) materials.shopfrontGlass.color.set('#C99A63');
  if (!officeTealTex.map) materials.officeGlassTeal.color.set('#376478');
  if (!officeBronzeTex.map) materials.officeGlassBronze.color.set('#464D56');

  const shadowMap = {
    paverApron: { cast: false, receive: true },
    paverCourtyard: { cast: false, receive: true },
    parkingAsphalt: { cast: false, receive: true },
    parkingLine: { cast: false, receive: true },
    curbStone: { cast: false, receive: true },
    redSandstoneCurb: { cast: true, receive: true },
    roofDeck: { cast: false, receive: true },
    soffitEmissive: { cast: false, receive: false },
    signFace: { cast: false, receive: true },
    oculusBacking: { cast: false, receive: false },
    canopyGlass: { cast: false, receive: true },
  };

  const bucket = createGeoBucket();
  const propCollector = {
    bollards: [],
    scooters: [],
    cars: [],
    shrubs: [],
    acUnits: [],
    lamps: [],
  };

  // Build Cluster Courtyards + DDA Central Market Frontage Apron
  appendMarketClusterCourtyards(bucket, slotMap, propCollector);

  // Build all 12 Handcrafted Sector 10 Market Plazas
  for (let i = 0; i < plazas.length; i++) {
    appendMarketPlaza(plazas[i], i, bucket, slotMap, propCollector);
  }

  // Build all Missing District Centre Mall, Office & Institutional Blocks
  for (let i = 0; i < dcCommercial.length; i++) {
    const b = dcCommercial[i];
    if (b.name && b.name.toLowerCase().includes('pinnacle')) {
      appendPinnacleCommercialTower(b, bucket, slotMap, propCollector);
    } else if (b.style === 'mall') {
      appendMetroPlazaMall(b, bucket, slotMap, propCollector);
    } else {
      appendDistrictOfficeBlock(b, i, bucket, slotMap, propCollector);
    }
  }

  // Merge geometry buckets into minimal draw calls
  bucket.build(materials, shadowMap, group);

  // Build Instanced Street Props (bollards, scooters, AC units, promenade lamps)
  buildInstancedProps(propCollector, group, materials);

  // Apply initial lighting state cleanly
  let lastNight = -1;
  function applyNight(nightAmount) {
    const n = THREE.MathUtils.clamp(nightAmount ?? 0.2, 0, 1);
    if (Math.abs(n - lastNight) < 0.002) return;
    lastNight = n;

    // Smooth dusk/night activation curves: inviting glow already visible at Golden Hour (~0.18-0.30)!
    const signCurve = Math.pow(n, 0.72);
    const windowCurve = Math.pow(n, 0.85);
    const lampCurve = Math.pow(n, 0.78);

    materials.signFace.emissiveIntensity = 0.16 + signCurve * 1.48;
    materials.shopfrontGlass.emissiveIntensity = 0.14 + signCurve * 1.38;
    materials.marketGlass.emissiveIntensity = 0.06 + windowCurve * 1.15;
    materials.officeGlassTeal.emissiveIntensity = 0.05 + windowCurve * 1.05;
    materials.officeGlassBronze.emissiveIntensity = 0.06 + windowCurve * 1.10;
    materials.soffitEmissive.emissiveIntensity = 0.22 + lampCurve * 1.85;
    materials.oculusBacking.emissiveIntensity = 0.04 + lampCurve * 0.92;
    materials.bollardBand.emissiveIntensity = 0.02 + lampCurve * 0.42;
    materials.lampGlobe.emissiveIntensity = 0.18 + lampCurve * 2.15;
    materials.lampHalo.opacity = n < 0.08 ? 0.0 : 0.14 + lampCurve * 0.76;
  }

  applyNight(ctx?.getLightingState?.()?.nightAmount ?? 0.2);

  function update(_dt, _elapsed, lightingState) {
    if (lightingState) {
      applyNight(lightingState.nightAmount);
    }
  }

  return { group, update };
}
