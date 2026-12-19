import * as THREE from 'three';

/**
 * Sector 10, Dwarka — Seven Handcrafted Stylized Low-Poly Hero Landmarks
 *
 * Coordinate System:
 *   Origin 28.5843113° N, 77.0576933° E
 *   +X = East (m), +Z = South (m), +Y = Up (m)
 *   Blue Line corridor runs NW -> SE at heading ≈ 0.65 rad clockwise from +X
 *   In Three.js right-handed space, group.rotation.y = -angle aligns local +X with NW->SE.
 */

// ---------------------------------------------------------------------------
// Deterministic PRNG & Geometry / Texture Utilities
// ---------------------------------------------------------------------------

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTexture(width, height, drawFn, options = {}) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = options.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  if (options.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(options.repeat[0], options.repeat[1]);
  }
  tex.anisotropy = options.anisotropy ?? 4;
  tex.needsUpdate = true;
  return tex;
}

function makeSignTexture({
  width = 1024,
  height = 256,
  bg = '#8c1d18',
  border = '#f4c430',
  borderWidth = 8,
  title = '',
  subtitle = '',
  textColor = '#fff7e0',
  subtitleColor = '#ffd56a',
  font = '700 72px "Noto Sans Devanagari", "Segoe UI", system-ui, sans-serif',
  subFont = '600 34px "Segoe UI", system-ui, sans-serif',
  badge = null,
}) {
  return makeCanvasTexture(width, height, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    if (border && borderWidth > 0) {
      ctx.strokeStyle = border;
      ctx.lineWidth = borderWidth;
      ctx.strokeRect(
        borderWidth * 0.8,
        borderWidth * 0.8,
        w - borderWidth * 1.6,
        h - borderWidth * 1.6
      );
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let cx = w * 0.5;
    if (badge) {
      const bx = w * 0.14;
      const by = h * 0.5;
      const br = h * 0.3;
      ctx.fillStyle = badge.bg || '#f4c430';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = badge.fg || '#1c1c1c';
      ctx.font = `800 ${Math.round(br * 1.2)}px Georgia, serif`;
      ctx.fillText(badge.text || 'W', bx, by + 2);
      cx = w * 0.56;
    }

    ctx.fillStyle = textColor;
    ctx.font = font;
    if (subtitle) {
      ctx.fillText(title, cx, h * 0.38);
      ctx.fillStyle = subtitleColor;
      ctx.font = subFont;
      ctx.fillText(subtitle, cx, h * 0.72);
    } else {
      ctx.fillText(title, cx, h * 0.52);
    }
  });
}

function makeSandyGroundTexture() {
  return makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#c8a97d';
      ctx.fillRect(0, 0, w, h);
      const rand = mulberry32(4201);
      for (let i = 0; i < 420; i++) {
        const x = rand() * w;
        const y = rand() * h;
        const r = 6 + rand() * 34;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(176, 138, 88, 0.16)' : 'rgba(224, 198, 152, 0.18)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle trodden mela walkways
      ctx.strokeStyle = 'rgba(235, 212, 174, 0.28)';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.stroke();
    },
    { repeat: [4, 3] }
  );
}

function makeHotelWindowGridTextures() {
  const rand = mulberry32(7731);
  const cols = 16;
  const rows = 12;
  const lit = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      lit.push(rand() < 0.56 ? 0.55 + rand() * 0.45 : 0.08 + rand() * 0.14);
    }
  }

  const map = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#cbb99d';
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw + 3;
          const y = r * ch + 6;
          const ww = cw - 6;
          const wh = ch - 13;
          // Recessed dark tinted glass
          const g = ctx.createLinearGradient(x, y, x, y + wh);
          g.addColorStop(0, '#2a4154');
          g.addColorStop(0.55, '#1d2d3c');
          g.addColorStop(1, '#313d47');
          ctx.fillStyle = g;
          ctx.fillRect(x, y, ww, wh);
          // Warm interior blind tint
          const glow = lit[r * cols + c];
          if (glow > 0.45) {
            ctx.fillStyle = `rgba(255, 206, 120, ${0.18 + glow * 0.2})`;
            ctx.fillRect(x + 2, y + 2, ww - 4, wh - 4);
          }
          // Thin mullion
          ctx.fillStyle = '#524b42';
          ctx.fillRect(x + ww * 0.5 - 1, y, 2, wh);
        }
      }
    },
    { repeat: [2, 1] }
  );

  const emissiveMap = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const glow = lit[r * cols + c];
          const x = c * cw + 4;
          const y = r * ch + 7;
          const ww = cw - 8;
          const wh = ch - 15;
          const alpha = glow > 0.45 ? glow : glow * 0.25;
          ctx.fillStyle = `rgba(255, 204, 114, ${alpha.toFixed(2)})`;
          ctx.fillRect(x, y, ww, wh);
        }
      }
    },
    { repeat: [2, 1] }
  );

  return { map, emissiveMap };
}

function makeFlagTexture(type = 'india') {
  return makeCanvasTexture(256, 160, (ctx, w, h) => {
    if (type === 'india') {
      ctx.fillStyle = '#ff9933';
      ctx.fillRect(0, 0, w, h / 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, h / 3, w, h / 3);
      ctx.fillStyle = '#138808';
      ctx.fillRect(0, (h * 2) / 3, w, h / 3);

      // Navy Ashoka Chakra
      const cx = w * 0.5;
      const cy = h * 0.5;
      const r = h * 0.13;
      ctx.strokeStyle = '#000080';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        ctx.stroke();
      }
    } else {
      // Temple saffron dhwaja
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#ff6d00');
      g.addColorStop(1, '#ffab2e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, w - 8, h - 8);
    }
  });
}

function makeSoccerFieldTexture() {
  return makeCanvasTexture(512, 320, (ctx, w, h) => {
    // Mown emerald turf stripes
    const stripes = 10;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#2e7d32' : '#388e3c';
      ctx.fillRect((i * w) / stripes, 0, w / stripes + 1, h);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 4;
    const pad = 16;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    // Halfway line + circle
    ctx.beginPath();
    ctx.moveTo(w * 0.5, pad);
    ctx.lineTo(w * 0.5, h - pad);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, 42, 0, Math.PI * 2);
    ctx.stroke();
    // Penalty boxes
    ctx.strokeRect(pad, h * 0.25, 62, h * 0.5);
    ctx.strokeRect(w - pad - 62, h * 0.25, 62, h * 0.5);
    ctx.strokeRect(pad, h * 0.37, 24, h * 0.26);
    ctx.strokeRect(w - pad - 24, h * 0.37, 24, h * 0.26);
  });
}

function makeOvalTrackTexture() {
  return makeCanvasTexture(512, 320, (ctx, w, h) => {
    ctx.fillStyle = '#b44937';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 244, 232, 0.78)';
    ctx.lineWidth = 2.5;
    for (let lane = 1; lane <= 5; lane++) {
      const m = 10 + lane * 9;
      const r = (h - m * 2) * 0.5;
      if (r <= 10) continue;
      const leftX = m + r;
      const rightX = w - m - r;
      ctx.beginPath();
      ctx.arc(leftX, h * 0.5, r, Math.PI * 0.5, Math.PI * 1.5);
      ctx.lineTo(rightX, m);
      ctx.arc(rightX, h * 0.5, r, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.closePath();
      ctx.stroke();
    }
  });
}

function makeGlowSpriteTexture(inner = 'rgba(255, 232, 175, 1)', outer = 'rgba(255, 170, 60, 0)') {
  return makeCanvasTexture(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.5, 2, w * 0.5, h * 0.5, w * 0.48);
    g.addColorStop(0, inner);
    g.addColorStop(0.35, 'rgba(255, 200, 105, 0.55)');
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function createWavingFlag({
  poleHeight = 22,
  flagWidth = 5.4,
  flagHeight = 3.4,
  type = 'india',
  poleColor = '#cfd6de',
  animFlags,
  phase = 0,
}) {
  const root = new THREE.Group();
  root.name = type === 'india' ? 'IndianNationalFlag' : 'TempleSaffronFlag';

  const baseGeo = new THREE.CylinderGeometry(0.65, 0.95, 0.7, 8);
  const baseMat = new THREE.MeshStandardMaterial({ color: '#3b3f45', roughness: 0.78 });
  const base = new THREE.Mesh(baseGeo, baseMat);
  base.position.y = 0.35;
  base.castShadow = true;
  base.receiveShadow = true;
  root.add(base);

  const poleGeo = new THREE.CylinderGeometry(0.09, 0.16, poleHeight, 8);
  const poleMat = new THREE.MeshStandardMaterial({
    color: poleColor,
    metalness: 0.78,
    roughness: 0.28,
  });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.y = poleHeight * 0.5 + 0.35;
  pole.castShadow = true;
  root.add(pole);

  const finial = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 8, 6),
    new THREE.MeshStandardMaterial({ color: '#f4c430', metalness: 0.85, roughness: 0.22 })
  );
  finial.position.y = poleHeight + 0.5;
  root.add(finial);

  const segX = 10;
  const segY = 3;
  const flagGeo = new THREE.PlaneGeometry(flagWidth, flagHeight, segX, segY);
  // Shift so x=0 is attached to the pole
  flagGeo.translate(flagWidth * 0.5 + 0.1, 0, 0);
  const basePos = Float32Array.from(flagGeo.attributes.position.array);

  const flagMat = new THREE.MeshStandardMaterial({
    map: makeFlagTexture(type),
    roughness: 0.65,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.position.y = poleHeight - flagHeight * 0.45;
  flagMesh.castShadow = true;
  root.add(flagMesh);

  animFlags.push({
    geo: flagGeo,
    basePos,
    width: flagWidth,
    phase,
    amp: type === 'india' ? 0.38 : 0.26,
    freq: type === 'india' ? 2.4 : 3.4,
  });

  return root;
}

function addShadowMesh(parent, geo, mat, x, y, z, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

function createPerimeterWall(width, depth, height, wallMat, openings = []) {
  const group = new THREE.Group();
  const t = 0.55;
  const hw = width * 0.5;
  const hd = depth * 0.5;

  const addSegmentedEdge = (len, axis, fixedPos, sideKey) => {
    const gaps = openings
      .filter((o) => o.side === sideKey)
      .sort((a, b) => a.center - b.center);
    let cursor = -len * 0.5;
    const segments = [];
    for (const g of gaps) {
      const start = Math.max(-len * 0.5, g.center - g.width * 0.5);
      const end = Math.min(len * 0.5, g.center + g.width * 0.5);
      if (start - cursor > 1.0) segments.push([cursor, start]);
      cursor = Math.max(cursor, end);
    }
    if (len * 0.5 - cursor > 1.0) segments.push([cursor, len * 0.5]);

    for (const [a, b] of segments) {
      const segLen = b - a;
      const mid = (a + b) * 0.5;
      const geo =
        axis === 'x'
          ? new THREE.BoxGeometry(segLen, height, t)
          : new THREE.BoxGeometry(t, height, segLen);
      const mesh = new THREE.Mesh(geo, wallMat);
      mesh.position.set(axis === 'x' ? mid : fixedPos, height * 0.5, axis === 'x' ? fixedPos : mid);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  };

  addSegmentedEdge(width, 'x', -hd, 'north');
  addSegmentedEdge(width, 'x', hd, 'south');
  addSegmentedEdge(depth, 'z', -hw, 'west');
  addSegmentedEdge(depth, 'z', hw, 'east');
  return group;
}

function makeRavanaFaceTexture(skinHex = '#cc8454', accentHex = '#c62828') {
  return makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = skinHex;
    ctx.fillRect(0, 0, w, h);

    // Subtle facial shading
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 12, w * 0.5, h * 0.5, w * 0.55);
    grad.addColorStop(0, 'rgba(255, 224, 185, 0.28)');
    grad.addColorStop(1, 'rgba(92, 42, 18, 0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Traditional forehead tilak (crimson & gold)
    ctx.fillStyle = accentHex;
    ctx.fillRect(w * 0.47, h * 0.14, w * 0.06, h * 0.22);
    ctx.fillStyle = '#ffd54f';
    ctx.fillRect(w * 0.44, h * 0.18, w * 0.025, h * 0.16);
    ctx.fillRect(w * 0.535, h * 0.18, w * 0.025, h * 0.16);

    // Fierce arched black eyebrows
    ctx.strokeStyle = '#141012';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.18, h * 0.36);
    ctx.quadraticCurveTo(w * 0.32, h * 0.27, w * 0.44, h * 0.38);
    ctx.moveTo(w * 0.82, h * 0.36);
    ctx.quadraticCurveTo(w * 0.68, h * 0.27, w * 0.56, h * 0.38);
    ctx.stroke();

    // Expressive almond eyes with bold kohl outline
    for (const ex of [w * 0.31, w * 0.69]) {
      ctx.fillStyle = '#fff9ee';
      ctx.beginPath();
      ctx.ellipse(ex, h * 0.45, 24, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#141012';
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = '#1a1210';
      ctx.beginPath();
      ctx.arc(ex, h * 0.45, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd54f';
      ctx.beginPath();
      ctx.arc(ex - 3, h * 0.43, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sculpted nose bridge
    ctx.strokeStyle = 'rgba(95, 45, 20, 0.65)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.39);
    ctx.lineTo(w * 0.47, h * 0.58);
    ctx.lineTo(w * 0.53, h * 0.58);
    ctx.stroke();

    // Iconic sweeping curled black handlebar mustache
    ctx.strokeStyle = '#120e10';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.65);
    ctx.bezierCurveTo(w * 0.36, h * 0.61, w * 0.22, h * 0.72, w * 0.14, h * 0.6);
    ctx.moveTo(w * 0.5, h * 0.65);
    ctx.bezierCurveTo(w * 0.64, h * 0.61, w * 0.78, h * 0.72, w * 0.86, h * 0.6);
    ctx.stroke();

    // Fierce crimson-accented mouth
    ctx.fillStyle = '#7b1414';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.78, 28, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff8ee';
    ctx.fillRect(w * 0.41, h * 0.75, w * 0.18, 6);
  });
}

function makeCourtWindowTextures() {
  const rand = mulberry32(9107);
  const cols = 18;
  const rows = 7;
  // Dignified judicial office occupancy: ~26% softly lit floors/rooms at night
  const lit = [];
  for (let r = 0; r < rows; r++) {
    const floorBias = r === 1 || r === 3 || r === 5 ? 0.36 : 0.18;
    for (let c = 0; c < cols; c++) {
      lit.push(rand() < floorBias ? 0.42 + rand() * 0.42 : 0.0);
    }
  }

  const map = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#252b31';
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        // Horizontal veranda shadow strip
        ctx.fillStyle = '#1b2025';
        ctx.fillRect(0, r * ch, w, ch * 0.24);
        for (let c = 0; c < cols; c++) {
          const x = c * cw + 3;
          const y = r * ch + ch * 0.26;
          const ww = cw - 6;
          const wh = ch * 0.62;
          ctx.fillStyle = '#243544';
          ctx.fillRect(x, y, ww, wh);
          const v = lit[r * cols + c];
          if (v > 0) {
            ctx.fillStyle = `rgba(235, 198, 134, ${(0.18 + v * 0.18).toFixed(2)})`;
            ctx.fillRect(x + 2, y + 2, ww - 4, wh - 4);
          }
        }
      }
    },
    { repeat: [2, 1] }
  );

  const emissiveMap = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = lit[r * cols + c];
          if (v <= 0) continue;
          const x = c * cw + 4;
          const y = r * ch + ch * 0.28;
          const ww = cw - 8;
          const wh = ch * 0.56;
          ctx.fillStyle = `rgba(245, 200, 128, ${v.toFixed(2)})`;
          ctx.fillRect(x, y, ww, wh);
        }
      }
    },
    { repeat: [2, 1] }
  );

  return { map, emissiveMap };
}

function makeCorporateGlassTextures({
  seed = 5511,
  cols = 14,
  rows = 8,
  baseTop = '#1f4e63',
  baseBot = '#153445',
  glowColor = '215, 232, 248',
  litRatio = 0.34,
  repeat = [2, 1],
} = {}) {
  const rand = mulberry32(seed);
  const lit = [];
  for (let r = 0; r < rows; r++) {
    const bandBias = r % 2 === 0 ? litRatio * 1.25 : litRatio * 0.72;
    for (let c = 0; c < cols; c++) {
      lit.push(rand() < bandBias ? 0.35 + rand() * 0.5 : 0.0);
    }
  }

  const map = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, baseTop);
      grad.addColorStop(1, baseBot);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        // Dark spandrel mullion band
        ctx.fillStyle = 'rgba(14, 24, 34, 0.55)';
        ctx.fillRect(0, r * ch, w, ch * 0.22);
        for (let c = 0; c < cols; c++) {
          ctx.fillStyle = 'rgba(200, 224, 240, 0.14)';
          ctx.fillRect(c * cw, r * ch, 2, ch);
          const v = lit[r * cols + c];
          if (v > 0) {
            ctx.fillStyle = `rgba(${glowColor}, ${(0.12 + v * 0.16).toFixed(2)})`;
            ctx.fillRect(c * cw + 3, r * ch + ch * 0.25, cw - 6, ch * 0.68);
          }
        }
      }
    },
    { repeat }
  );

  const emissiveMap = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, w, h);
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = lit[r * cols + c];
          if (v <= 0) continue;
          ctx.fillStyle = `rgba(${glowColor}, ${v.toFixed(2)})`;
          ctx.fillRect(c * cw + 4, r * ch + ch * 0.28, cw - 8, ch * 0.62);
        }
      }
    },
    { repeat }
  );

  return { map, emissiveMap };
}

// ---------------------------------------------------------------------------
// 1. DWARKA SECTOR 10 RAMLILA GROUND — DUSSEHRA MELA!
// ---------------------------------------------------------------------------

function buildRavanaEffigy(emissiveTracks) {
  const ravana = new THREE.Group();
  ravana.name = 'Ravana221FtEffigy';

  const crimsonMat = new THREE.MeshStandardMaterial({ color: '#c62828', roughness: 0.52, metalness: 0.14 });
  const emeraldMat = new THREE.MeshStandardMaterial({ color: '#1e7e46', roughness: 0.48, metalness: 0.16 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f4c430', roughness: 0.3, metalness: 0.72 });
  const dhotiMat = new THREE.MeshStandardMaterial({ color: '#f5efe2', roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#c88456', roughness: 0.62 });
  const darkMat = new THREE.MeshStandardMaterial({ color: '#1a1618', roughness: 0.75 });
  const steelMat = new THREE.MeshStandardMaterial({ color: '#dde4ec', roughness: 0.22, metalness: 0.88 });

  const neonGreenMat = new THREE.MeshStandardMaterial({
    color: '#39e67a',
    emissive: new THREE.Color('#2ce86d'),
    emissiveIntensity: 1.4,
    roughness: 0.25,
    metalness: 0.2,
  });
  const neonGoldMat = new THREE.MeshStandardMaterial({
    color: '#ffd54f',
    emissive: new THREE.Color('#ffbd2e'),
    emissiveIntensity: 1.3,
    roughness: 0.25,
    metalness: 0.35,
  });
  const neonRedMat = new THREE.MeshStandardMaterial({
    color: '#ff4242',
    emissive: new THREE.Color('#ff2a2a'),
    emissiveIntensity: 1.1,
    roughness: 0.3,
  });

  emissiveTracks.push(
    { mat: neonGreenMat, day: 0.3, golden: 1.15, night: 2.15, pulseAmp: 0.16, pulseSpeed: 2.2 },
    { mat: neonGoldMat, day: 0.25, golden: 1.05, night: 1.95, pulseAmp: 0.14, pulseSpeed: 1.7 },
    { mat: neonRedMat, day: 0.2, golden: 0.9, night: 1.75, pulseAmp: 0.14, pulseSpeed: 2.8 }
  );

  // Monumental octagonal stepped plinth (y = 0 .. 3.6m)
  addShadowMesh(ravana, new THREE.CylinderGeometry(8.2, 9.2, 1.4, 8), crimsonMat, 0, 0.7, 0);
  addShadowMesh(ravana, new THREE.CylinderGeometry(6.8, 7.6, 1.4, 8), goldMat, 0, 2.1, 0);
  addShadowMesh(ravana, new THREE.CylinderGeometry(6.0, 6.4, 0.9, 8), crimsonMat, 0, 3.2, 0);
  // Glowing LED base ring
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.18, 6, 24), neonGoldMat);
  baseRing.rotation.x = Math.PI * 0.5;
  baseRing.position.y = 2.85;
  ravana.add(baseRing);

  // Sculpted warrior legs + patterned white dhoti (y = 3.6 .. 15.6m)
  for (const side of [-1, 1]) {
    // Golden boots
    addShadowMesh(ravana, new THREE.CylinderGeometry(1.05, 1.25, 2.2, 8), goldMat, side * 2.55, 4.7, 0.2);
    // Dhoti-draped legs
    addShadowMesh(ravana, new THREE.CylinderGeometry(1.55, 1.15, 9.8, 8), dhotiMat, side * 2.35, 10.6, 0);
    // Crimson & gold vertical dhoti trim bands
    addShadowMesh(ravana, new THREE.BoxGeometry(0.45, 9.5, 0.35), crimsonMat, side * 2.35, 10.6, 1.35, false, false);
    addShadowMesh(ravana, new THREE.BoxGeometry(0.24, 9.5, 0.22), neonGoldMat, side * 2.35, 10.6, 1.52, false, false);
  }
  // Waist sash & ornate dhoti pleat apron
  addShadowMesh(ravana, new THREE.CylinderGeometry(4.2, 4.8, 3.4, 10), dhotiMat, 0, 14.6, 0);
  addShadowMesh(ravana, new THREE.CylinderGeometry(4.35, 4.5, 1.35, 10), goldMat, 0, 16.0, 0);
  addShadowMesh(ravana, new THREE.BoxGeometry(2.6, 5.2, 0.5), crimsonMat, 0, 13.0, 3.9);
  addShadowMesh(ravana, new THREE.BoxGeometry(1.6, 4.6, 0.3), neonGoldMat, 0, 13.0, 4.2, false, false);

  // Broad armored torso (y = 16.5 .. 26.8m)
  addShadowMesh(ravana, new THREE.CylinderGeometry(5.6, 4.0, 10.2, 10), emeraldMat, 0, 21.6, 0);
  // Crimson armor chestplate overlay
  addShadowMesh(ravana, new THREE.BoxGeometry(7.8, 7.4, 3.6), crimsonMat, 0, 22.0, 2.4);
  // Criss-cross golden chest armor bands + central blazing medallion
  for (const tilt of [-0.62, 0.62]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.85, 9.6, 0.45), goldMat);
    band.position.set(0, 22.0, 4.35);
    band.rotation.z = tilt;
    ravana.add(band);
  }
  const medallion = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.55, 10), neonGoldMat);
  medallion.rotation.x = Math.PI * 0.5;
  medallion.position.set(0, 22.4, 4.45);
  ravana.add(medallion);

  // LED vertical contour strips on chest
  for (const sx of [-3.9, 3.9]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.24, 8.6, 0.28), neonGreenMat);
    strip.position.set(sx, 22.0, 4.2);
    ravana.add(strip);
  }

  // Flowing royal crimson cape on back
  const cape = new THREE.Mesh(new THREE.BoxGeometry(9.2, 16.5, 0.6), crimsonMat);
  cape.position.set(0, 17.5, -4.3);
  cape.rotation.x = 0.1;
  cape.castShadow = true;
  ravana.add(cape);

  // Broad sculpted shoulder pauldrons
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(new THREE.ConeGeometry(2.7, 3.4, 7), goldMat);
    pauldron.position.set(side * 6.4, 25.8, 0.3);
    pauldron.rotation.z = -side * 0.55;
    pauldron.castShadow = true;
    ravana.add(pauldron);

    const trim = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.2, 6, 12), neonGoldMat);
    trim.position.set(side * 6.1, 25.2, 0.3);
    trim.rotation.y = Math.PI * 0.5;
    ravana.add(trim);
  }

  // Right arm (raised heroically) + gleaming 10.5m sword
  const rightArm = new THREE.Group();
  rightArm.position.set(-6.6, 25.0, 0.4);
  rightArm.rotation.z = 0.42;
  addShadowMesh(rightArm, new THREE.CylinderGeometry(1.25, 1.05, 6.2, 8), crimsonMat, -1.6, 2.2, 0.5);
  addShadowMesh(rightArm, new THREE.CylinderGeometry(1.1, 0.9, 5.4, 8), emeraldMat, -2.5, 6.4, 1.2);
  addShadowMesh(rightArm, new THREE.SphereGeometry(1.15, 8, 6), goldMat, -2.7, 9.2, 1.5);
  // Gleaming Sword (talwar/khanda)
  const sword = new THREE.Group();
  sword.position.set(-2.7, 9.4, 1.6);
  sword.rotation.z = -0.35;
  sword.rotation.x = 0.15;
  addShadowMesh(sword, new THREE.CylinderGeometry(0.24, 0.28, 2.2, 6), goldMat, 0, 0, 0);
  addShadowMesh(sword, new THREE.BoxGeometry(2.2, 0.35, 0.55), goldMat, 0, 1.1, 0);
  addShadowMesh(sword, new THREE.BoxGeometry(0.75, 9.8, 0.22), steelMat, 0.15, 6.0, 0);
  const bladeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.18, 9.6, 0.28), neonGoldMat);
  bladeEdge.position.set(-0.22, 6.0, 0);
  sword.add(bladeEdge);
  rightArm.add(sword);
  ravana.add(rightArm);

  // Left arm + large embossed crimson & gold round shield (dhal)
  const leftArm = new THREE.Group();
  leftArm.position.set(6.6, 24.8, 0.5);
  leftArm.rotation.z = -0.25;
  addShadowMesh(leftArm, new THREE.CylinderGeometry(1.25, 1.05, 6.4, 8), crimsonMat, 1.4, -2.2, 0.8);
  addShadowMesh(leftArm, new THREE.CylinderGeometry(1.1, 0.9, 5.0, 8), emeraldMat, 2.0, -5.2, 2.6);
  const shield = new THREE.Group();
  shield.position.set(2.4, -4.6, 4.4);
  shield.rotation.y = 0.35;
  const shieldDisc = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.5, 0.65, 14), crimsonMat);
  shieldDisc.rotation.x = Math.PI * 0.5;
  shieldDisc.castShadow = true;
  shield.add(shieldDisc);
  const shieldRim = new THREE.Mesh(new THREE.TorusGeometry(3.65, 0.28, 6, 18), neonGoldMat);
  shield.add(shieldRim);
  for (let b = 0; b < 4; b++) {
    const ba = (b / 4) * Math.PI * 2 + Math.PI * 0.25;
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.42, 6, 6), goldMat);
    boss.position.set(Math.cos(ba) * 1.7, Math.sin(ba) * 1.7, 0.38);
    shield.add(boss);
  }
  leftArm.add(shield);
  ravana.add(leftArm);

  // Ornate Neck Collar & 10 Sculpted Heads (y = 26.8 .. 31.6m)
  addShadowMesh(ravana, new THREE.CylinderGeometry(5.8, 5.2, 1.3, 12), goldMat, 0, 27.1, 0);

  // Helper to build an expressive mustached warrior head
  const buildHead = (scale = 1.0, isMain = false) => {
    const h = new THREE.Group();
    const headMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.35 * scale, 1.15 * scale, 2.4 * scale, 8),
      skinMat
    );
    headMesh.castShadow = true;
    h.add(headMesh);
    // Fierce handlebar mustache
    for (const s of [-1, 1]) {
      const stache = new THREE.Mesh(
        new THREE.BoxGeometry(1.25 * scale, 0.28 * scale, 0.26 * scale),
        darkMat
      );
      stache.position.set(s * 0.68 * scale, -0.35 * scale, 1.28 * scale);
      stache.rotation.z = s * 0.26;
      h.add(stache);
    }
    // Glowing eyes + crimson tilak
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.18 * scale, 6, 5),
        isMain ? neonGoldMat : darkMat
      );
      eye.position.set(s * 0.45 * scale, 0.32 * scale, 1.24 * scale);
      h.add(eye);
    }
    const tilak = new THREE.Mesh(
      new THREE.BoxGeometry(0.22 * scale, 0.62 * scale, 0.16 * scale),
      neonRedMat
    );
    tilak.position.set(0, 0.68 * scale, 1.28 * scale);
    h.add(tilak);

    if (!isMain) {
      // Mini ornate crown for each of the 9 side heads
      const miniCrown = new THREE.Mesh(
        new THREE.ConeGeometry(1.25 * scale, 2.0 * scale, 6),
        goldMat
      );
      miniCrown.position.y = 2.05 * scale;
      h.add(miniCrown);
      const miniGlow = new THREE.Mesh(
        new THREE.TorusGeometry(1.05 * scale, 0.12 * scale, 5, 10),
        neonGreenMat
      );
      miniGlow.rotation.x = Math.PI * 0.5;
      miniGlow.position.y = 1.2 * scale;
      h.add(miniGlow);
    }
    return h;
  };

  // Main central head with crisp painted warrior face + sculpted 3D brows & handlebar mustache
  const mainHead = buildHead(1.68, true);
  mainHead.position.set(0, 29.4, 1.15);
  const ravanaFaceTex = makeRavanaFaceTexture('#cc8454', '#c62828');
  if (ravanaFaceTex) {
    const facePlate = new THREE.Mesh(
      new THREE.PlaneGeometry(3.3, 3.6),
      new THREE.MeshStandardMaterial({ map: ravanaFaceTex, roughness: 0.52 })
    );
    facePlate.position.set(0, 0.05, 2.02);
    mainHead.add(facePlate);
  }
  // Golden ear ornaments (kundalas) on main head
  for (const s of [-1, 1]) {
    const earRing = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.14, 5, 10), goldMat);
    earRing.position.set(s * 2.1, -0.35, 0.2);
    mainHead.add(earRing);
  }
  ravana.add(mainHead);

  // 9 flanking heads arranged symmetrically in a grand sweeping arc (4 left + 5 right -> 10 total!)
  const sideAngles = [-1.18, -0.88, -0.58, -0.30, 0.30, 0.56, 0.82, 1.08, 1.32];
  const arcRadius = 6.35;
  for (const ang of sideAngles) {
    const sh = buildHead(0.8, false);
    sh.position.set(Math.sin(ang) * arcRadius, 28.9, Math.cos(ang) * 2.4 - 0.95);
    sh.rotation.y = ang * 0.55;
    ravana.add(sh);
  }
  // Ornate golden scalloped collar halo behind the 10 heads
  const headHalo = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.24, 6, 22, Math.PI), neonGoldMat);
  headHalo.position.set(0, 28.8, -1.6);
  ravana.add(headHalo);

  // Towering Glowing Neon-Green & Gold Tiered Crown (Mukut, y = 31.4 .. 39.2m)
  const crownTiers = [
    { y: 32.0, rBot: 3.6, rTop: 2.85, h: 1.8, mat: neonGreenMat },
    { y: 33.7, rBot: 3.15, rTop: 2.35, h: 1.7, mat: goldMat },
    { y: 35.3, rBot: 2.55, rTop: 1.85, h: 1.6, mat: neonGreenMat },
    { y: 36.8, rBot: 2.0, rTop: 1.25, h: 1.5, mat: neonGoldMat },
    { y: 38.2, rBot: 1.35, rTop: 0.45, h: 1.4, mat: neonGreenMat },
  ];
  for (const tier of crownTiers) {
    addShadowMesh(
      ravana,
      new THREE.CylinderGeometry(tier.rTop, tier.rBot, tier.h, 10),
      tier.mat,
      0,
      tier.y,
      0.8
    );
    const ledRing = new THREE.Mesh(
      new THREE.TorusGeometry(tier.rBot * 1.03, 0.14, 6, 16),
      tier.mat === neonGreenMat ? neonGoldMat : neonGreenMat
    );
    ledRing.rotation.x = Math.PI * 0.5;
    ledRing.position.set(0, tier.y - tier.h * 0.45, 0.8);
    ravana.add(ledRing);
  }
  // Sharp golden crown prongs circling the mukut base
  for (let p = 0; p < 8; p++) {
    const pa = (p / 8) * Math.PI * 2;
    const prong = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.8, 5), goldMat);
    prong.position.set(Math.sin(pa) * 3.4, 32.3, 0.8 + Math.cos(pa) * 3.4);
    ravana.add(prong);
  }

  // Illuminated Circular Chhatri Umbrella Canopy on top (y = 39.0 .. 42.8m)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.8, 5), goldMat);
    strut.position.set(Math.cos(a) * 1.1, 39.4, 0.8 + Math.sin(a) * 1.1);
    ravana.add(strut);
  }
  const chhatri = new THREE.Mesh(new THREE.ConeGeometry(4.2, 2.1, 14), crimsonMat);
  chhatri.position.set(0, 41.2, 0.8);
  chhatri.castShadow = true;
  ravana.add(chhatri);
  const chhatriGlowRim = new THREE.Mesh(new THREE.TorusGeometry(4.15, 0.22, 6, 20), neonGoldMat);
  chhatriGlowRim.rotation.x = Math.PI * 0.5;
  chhatriGlowRim.position.set(0, 40.2, 0.8);
  ravana.add(chhatriGlowRim);
  const chhatriInnerRing = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.16, 6, 16), neonGreenMat);
  chhatriInnerRing.rotation.x = Math.PI * 0.5;
  chhatriInnerRing.position.set(0, 41.1, 0.8);
  ravana.add(chhatriInnerRing);
  // Golden Kalash Finial at 42.8m!
  addShadowMesh(ravana, new THREE.SphereGeometry(0.55, 8, 6), neonGoldMat, 0, 42.5, 0.8);
  addShadowMesh(ravana, new THREE.ConeGeometry(0.28, 1.0, 6), goldMat, 0, 43.2, 0.8);

  return ravana;
}

function buildCompanionEffigy({
  name = 'Kumbhakarna',
  heightScale = 1.0,
  primaryHex = '#b71c1c',
  secondaryHex = '#194b96',
  crownGlowHex = '#ffbd2e',
  emissiveTracks,
}) {
  const fig = new THREE.Group();
  fig.name = `${name}Effigy`;

  const primaryMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.52, metalness: 0.15 });
  const secondaryMat = new THREE.MeshStandardMaterial({ color: secondaryHex, roughness: 0.48, metalness: 0.18 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f4c430', roughness: 0.3, metalness: 0.72 });
  const dhotiMat = new THREE.MeshStandardMaterial({ color: '#f5efe2', roughness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: '#c47e50', roughness: 0.62 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: crownGlowHex,
    emissive: new THREE.Color(crownGlowHex),
    emissiveIntensity: 1.0,
    roughness: 0.28,
  });
  emissiveTracks.push({ mat: glowMat, day: 0.22, golden: 0.95, night: 1.85 });

  // Stepped octagonal plinth (y = 0 .. 2.2m)
  addShadowMesh(fig, new THREE.CylinderGeometry(4.8, 5.4, 1.2, 8), primaryMat, 0, 0.6, 0);
  addShadowMesh(fig, new THREE.CylinderGeometry(4.0, 4.4, 1.0, 8), goldMat, 0, 1.7, 0);

  // Legs + white-and-gold dhoti (y = 2.2 .. 9.6m)
  for (const s of [-1, 1]) {
    addShadowMesh(fig, new THREE.CylinderGeometry(0.75, 0.9, 1.6, 7), goldMat, s * 1.55, 3.0, 0.1);
    addShadowMesh(fig, new THREE.CylinderGeometry(1.05, 0.8, 6.2, 7), dhotiMat, s * 1.45, 6.6, 0);
  }
  addShadowMesh(fig, new THREE.CylinderGeometry(2.8, 3.2, 2.2, 8), dhotiMat, 0, 9.2, 0);
  addShadowMesh(fig, new THREE.CylinderGeometry(2.9, 3.0, 0.9, 8), goldMat, 0, 10.2, 0);

  // Broad warrior armor torso (y = 10.2 .. 16.4m)
  addShadowMesh(fig, new THREE.CylinderGeometry(3.6, 2.6, 6.2, 8), primaryMat, 0, 13.4, 0);
  addShadowMesh(fig, new THREE.BoxGeometry(4.8, 4.6, 2.5), secondaryMat, 0, 13.7, 1.5);
  addShadowMesh(fig, new THREE.CylinderGeometry(1.0, 1.0, 0.35, 8), glowMat, 0, 14.0, 2.85, false, false);
  // Shoulder pauldrons
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.ConeGeometry(1.65, 2.2, 6), goldMat);
    p.position.set(s * 4.1, 15.8, 0.2);
    p.rotation.z = -s * 0.55;
    p.castShadow = true;
    fig.add(p);
  }

  // Raised right arm holding ornate golden Gada (Mace)
  const rArm = new THREE.Group();
  rArm.position.set(-4.2, 15.2, 0.3);
  rArm.rotation.z = 0.38;
  addShadowMesh(rArm, new THREE.CylinderGeometry(0.75, 0.65, 4.2, 7), primaryMat, -1.0, 1.6, 0.3);
  addShadowMesh(rArm, new THREE.CylinderGeometry(0.22, 0.26, 6.2, 6), goldMat, -1.7, 5.4, 0.8);
  addShadowMesh(rArm, new THREE.SphereGeometry(1.15, 8, 6), glowMat, -1.7, 8.6, 0.8);
  fig.add(rArm);

  // Left arm + round shield
  const lArm = new THREE.Group();
  lArm.position.set(4.2, 15.0, 0.4);
  addShadowMesh(lArm, new THREE.CylinderGeometry(0.75, 0.65, 4.4, 7), primaryMat, 0.8, -1.6, 0.5);
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.1, 0.45, 12), secondaryMat);
  sh.rotation.x = Math.PI * 0.5;
  sh.position.set(1.2, -3.2, 2.2);
  lArm.add(sh);
  const shRim = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.18, 5, 14), goldMat);
  shRim.position.set(1.2, -3.2, 2.2);
  lArm.add(shRim);
  fig.add(lArm);

  // Expressive painted warrior head (y = 16.6 .. 19.6m)
  addShadowMesh(fig, new THREE.CylinderGeometry(1.75, 1.5, 3.0, 8), skinMat, 0, 18.0, 0.4);
  const faceTex = makeRavanaFaceTexture('#c68152', primaryHex);
  if (faceTex) {
    const fp = new THREE.Mesh(
      new THREE.PlaneGeometry(2.3, 2.5),
      new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.54 })
    );
    fp.position.set(0, 18.05, 1.98);
    fig.add(fp);
  }

  // Ornate multi-tiered golden & glowing crown (y = 19.5 .. 24.6m)
  addShadowMesh(fig, new THREE.CylinderGeometry(2.1, 2.4, 1.5, 8), goldMat, 0, 20.2, 0.4);
  addShadowMesh(fig, new THREE.CylinderGeometry(1.45, 1.95, 1.6, 8), secondaryMat, 0, 21.7, 0.4);
  addShadowMesh(fig, new THREE.ConeGeometry(1.35, 2.4, 8), goldMat, 0, 23.6, 0.4);
  const crownGlow = new THREE.Mesh(new THREE.TorusGeometry(2.25, 0.14, 5, 14), glowMat);
  crownGlow.rotation.x = Math.PI * 0.5;
  crownGlow.position.set(0, 19.6, 0.4);
  fig.add(crownGlow);
  addShadowMesh(fig, new THREE.SphereGeometry(0.4, 6, 5), glowMat, 0, 24.9, 0.4);

  fig.scale.setScalar(heightScale);
  return fig;
}

function buildGiantFerrisWheel({
  radius = 10.5,
  hubHeight = 13.0,
  gondolaCount = 16,
  neonColors = ['#ff2e93', '#00e5ff', '#ffd54f', '#ff9100'],
  emissiveTracks,
  animWheels,
  speed = 0.28,
}) {
  const root = new THREE.Group();
  root.name = 'GiantFerrisWheel';

  const steelMat = new THREE.MeshStandardMaterial({ color: '#cfd6de', metalness: 0.72, roughness: 0.32 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: '#39424e', metalness: 0.65, roughness: 0.4 });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#8f342c', roughness: 0.65 });

  // Boarding platform base
  addShadowMesh(root, new THREE.BoxGeometry(radius * 1.15, 1.1, 5.2), deckMat, 0, 0.55, 0);

  // Twin Steel A-Frame Support Towers
  const halfSpan = 2.05;
  const legSpread = radius * 0.55;
  const legLen = Math.hypot(legSpread, hubHeight);
  const legAngle = Math.atan2(legSpread, hubHeight);
  const legGeo = new THREE.CylinderGeometry(0.22, 0.3, legLen, 6);

  for (const zSide of [-halfSpan, halfSpan]) {
    for (const xSide of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(xSide * legSpread * 0.5, hubHeight * 0.5, zSide);
      leg.rotation.z = xSide * legAngle;
      leg.castShadow = true;
      root.add(leg);
    }
    // Cross tie bar
    addShadowMesh(root, new THREE.BoxGeometry(legSpread * 1.1, 0.28, 0.28), darkSteelMat, 0, hubHeight * 0.45, zSide);
  }
  // Hub axle
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, halfSpan * 2.5, 10), darkSteelMat);
  axle.rotation.x = Math.PI * 0.5;
  axle.position.y = hubHeight;
  root.add(axle);

  // Rotating Wheel Rotor
  const rotor = new THREE.Group();
  rotor.position.y = hubHeight;
  root.add(rotor);

  const neonMats = neonColors.map((hex, i) => {
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: new THREE.Color(hex),
      emissiveIntensity: 1.5,
      roughness: 0.22,
    });
    emissiveTracks.push({
      mat: m,
      day: 0.55,
      golden: 1.85,
      night: 3.3,
      pulseAmp: 0.35,
      pulseSpeed: 2.0 + i * 0.4,
      phase: i * 1.3,
    });
    return m;
  });

  const rimHalfZ = 1.25;
  // Concentric neon LED rim rings on both faces
  for (const zPos of [-rimHalfZ, rimHalfZ]) {
    const outerRim = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.22, 6, 32), neonMats[0]);
    outerRim.position.z = zPos;
    rotor.add(outerRim);

    const midRim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.68, 0.16, 6, 24), neonMats[1]);
    midRim.position.z = zPos;
    rotor.add(midRim);

    const innerRim = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.34, 0.14, 6, 18), neonMats[2]);
    innerRim.position.z = zPos;
    rotor.add(innerRim);
  }

  // Glowing center medallion hub
  for (const zPos of [-rimHalfZ - 0.15, rimHalfZ + 0.15]) {
    const hubDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 12), neonMats[3]);
    hubDisc.rotation.x = Math.PI * 0.5;
    hubDisc.position.z = zPos;
    rotor.add(hubDisc);
  }

  // Radial neon spokes + colorful hanging gondolas
  const gondolaPalette = ['#e53935', '#ffb300', '#00acc1', '#8e24aa', '#43a047', '#fb8c00'];
  const gondolaMats = gondolaPalette.map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.15 })
  );
  const gondolas = [];
  const spokeGeo = new THREE.CylinderGeometry(0.08, 0.08, radius * 2, 5);
  const barGeo = new THREE.CylinderGeometry(0.08, 0.08, rimHalfZ * 2.1, 5);
  barGeo.rotateX(Math.PI * 0.5);
  const barInst = new THREE.InstancedMesh(barGeo, steelMat, gondolaCount);
  const tubGeo = new THREE.BoxGeometry(1.35, 1.05, 1.45);
  const canopyGeo = new THREE.ConeGeometry(1.02, 0.55, 4);
  const hangerGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.05, 5);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < gondolaCount; i++) {
    const a = (i / gondolaCount) * Math.PI * 2;
    // Spoke pairs (half count covers full diameter)
    if (i < gondolaCount / 2) {
      const spMat = neonMats[i % neonMats.length];
      for (const zPos of [-rimHalfZ, rimHalfZ]) {
        const spoke = new THREE.Mesh(spokeGeo, spMat);
        spoke.position.z = zPos;
        spoke.rotation.z = a;
        rotor.add(spoke);
      }
    }

    // Gondola pivot at rim
    const gx = Math.cos(a) * radius;
    const gy = Math.sin(a) * radius;

    dummy.position.set(gx, gy, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    barInst.setMatrixAt(i, dummy.matrix);

    const gondola = new THREE.Group();
    gondola.position.set(gx, gy, 0);

    const gMat = gondolaMats[i % gondolaMats.length];
    const hanger = new THREE.Mesh(hangerGeo, darkSteelMat);
    hanger.position.y = -0.52;
    gondola.add(hanger);

    const tub = new THREE.Mesh(tubGeo, gMat);
    tub.position.y = -1.35;
    tub.castShadow = true;
    gondola.add(tub);

    const roof = new THREE.Mesh(canopyGeo, neonMats[2]);
    roof.position.y = -0.58;
    roof.rotation.y = Math.PI * 0.25;
    gondola.add(roof);

    rotor.add(gondola);
    gondolas.push(gondola);
  }
  barInst.instanceMatrix.needsUpdate = true;
  rotor.add(barInst);

  animWheels.push({ rotor, gondolas, speed });
  return root;
}

function buildColumbusShipRide(emissiveTracks, animPendulums) {
  const root = new THREE.Group();
  root.name = 'ColumbusPirateShipRide';

  const steelMat = new THREE.MeshStandardMaterial({ color: '#d83838', roughness: 0.42, metalness: 0.45 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f4c430', roughness: 0.3, metalness: 0.7 });
  const hullMat = new THREE.MeshStandardMaterial({ color: '#7a251d', roughness: 0.55 });
  const deckMat = new THREE.MeshStandardMaterial({ color: '#c48d4e', roughness: 0.68 });
  const stripMat = new THREE.MeshStandardMaterial({
    color: '#00e5ff',
    emissive: new THREE.Color('#00d8ff'),
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  emissiveTracks.push({ mat: stripMat, day: 0.4, golden: 1.5, night: 2.9 });

  const pivotY = 11.4;
  // Base deck
  addShadowMesh(root, new THREE.BoxGeometry(11.5, 0.8, 6.2), new THREE.MeshStandardMaterial({ color: '#39404a', roughness: 0.8 }), 0, 0.4, 0);

  // Twin A-frame gantry towers
  const legLen = Math.hypot(3.2, pivotY);
  const legAng = Math.atan2(3.2, pivotY);
  const legGeo = new THREE.CylinderGeometry(0.2, 0.28, legLen, 6);
  for (const zSide of [-2.4, 2.4]) {
    for (const xSide of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(xSide * 1.6, pivotY * 0.5, zSide);
      leg.rotation.z = xSide * legAng;
      leg.castShadow = true;
      root.add(leg);
    }
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5.6, 8), goldMat);
  axle.rotation.x = Math.PI * 0.5;
  axle.position.y = pivotY;
  root.add(axle);

  // Swinging pendulum assembly
  const pendulum = new THREE.Group();
  pendulum.position.y = pivotY;
  root.add(pendulum);

  for (const zSide of [-1.45, 1.45]) {
    for (const xOff of [-1.2, 1.2]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 8.2, 6), goldMat);
      arm.position.set(xOff, -4.1, zSide);
      pendulum.add(arm);
    }
  }

  // Curved stylized pirate ship hull
  const ship = new THREE.Group();
  ship.position.y = -8.2;
  addShadowMesh(ship, new THREE.BoxGeometry(8.8, 2.1, 3.0), hullMat, 0, 0.5, 0);
  addShadowMesh(ship, new THREE.BoxGeometry(8.2, 0.35, 2.6), deckMat, 0, 1.6, 0);
  // Upward curved prow & stern
  for (const side of [-1, 1]) {
    const prow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.0, 2.4), hullMat);
    prow.position.set(side * 5.2, 1.55, 0);
    prow.rotation.z = side * 0.52;
    prow.castShadow = true;
    ship.add(prow);

    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.65, 2.0, 5), goldMat);
    crest.position.set(side * 6.6, 2.7, 0);
    crest.rotation.z = -side * 0.4;
    ship.add(crest);
  }
  // Glowing neon rim strips on ship flanks
  for (const zSide of [-1.56, 1.56]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.24, 0.14), stripMat);
    strip.position.set(0, 1.3, zSide);
    ship.add(strip);
  }
  pendulum.add(ship);

  animPendulums.push({ pivot: pendulum, amp: 0.62, speed: 1.35, phase: 0.6 });
  return root;
}

function buildRamleelaPalaceStage(emissiveTracks) {
  const stage = new THREE.Group();
  stage.name = 'RamleelaPalaceStage';

  const saffronMat = new THREE.MeshStandardMaterial({ color: '#e28f24', roughness: 0.55 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: '#a52424', roughness: 0.58 });
  const roseStoneMat = new THREE.MeshStandardMaterial({ color: '#d87a84', roughness: 0.58 });
  const creamMat = new THREE.MeshStandardMaterial({ color: '#f5e7cb', roughness: 0.62 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f4c430', roughness: 0.28, metalness: 0.72 });
  const backdropMat = new THREE.MeshStandardMaterial({
    color: '#2b1322',
    emissive: new THREE.Color('#ff8c42'),
    emissiveIntensity: 0.35,
    roughness: 0.75,
  });
  const trimGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffd966',
    emissive: new THREE.Color('#ffb833'),
    emissiveIntensity: 1.0,
    roughness: 0.25,
  });
  const pinkGlowMat = new THREE.MeshStandardMaterial({
    color: '#ff78aa',
    emissive: new THREE.Color('#ff4d8d'),
    emissiveIntensity: 1.05,
    roughness: 0.25,
  });
  emissiveTracks.push(
    { mat: backdropMat, day: 0.08, golden: 0.45, night: 0.98 },
    { mat: trimGlowMat, day: 0.25, golden: 1.05, night: 2.0 },
    { mat: pinkGlowMat, day: 0.22, golden: 1.0, night: 1.95 }
  );

  // Raised stepped palace stage apron
  addShadowMesh(stage, new THREE.BoxGeometry(36, 1.6, 14.5), crimsonMat, 0, 0.8, 0);
  addShadowMesh(stage, new THREE.BoxGeometry(38, 0.55, 16.5), creamMat, 0, 0.28, 0.5);
  // Theatrical dark recessed stage box
  addShadowMesh(stage, new THREE.BoxGeometry(29, 9.2, 9.5), backdropMat, 0, 6.2, -1.6);

  // Ornate 5-arch Golden-Pink Illuminated Mughal Palace Colonnade along front (z = +4.8)
  const bayW = 5.6;
  for (let i = 0; i <= 5; i++) {
    const px = -14.0 + i * bayW;
    addShadowMesh(stage, new THREE.CylinderGeometry(0.42, 0.54, 8.8, 8), creamMat, px, 6.0, 4.6);
    addShadowMesh(stage, new THREE.BoxGeometry(1.25, 0.75, 1.25), goldMat, px, 10.4, 4.6);
    // Warm pink/gold vertical column accent
    const colStrip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 7.6, 0.16), pinkGlowMat);
    colStrip.position.set(px, 5.8, 5.12);
    stage.add(colStrip);

    if (i < 5) {
      const cx = px + bayW * 0.5;
      // Layered rose-sandstone & saffron Mughal arch spandrel
      addShadowMesh(stage, new THREE.BoxGeometry(bayW - 0.45, 2.35, 0.95), i % 2 === 0 ? saffronMat : roseStoneMat, cx, 9.5, 4.6);
      // Outer glowing gold pointed arch contour
      const archGold = new THREE.Mesh(new THREE.TorusGeometry(bayW * 0.39, 0.14, 6, 14, Math.PI), trimGlowMat);
      archGold.position.set(cx, 7.65, 5.08);
      stage.add(archGold);
      // Inner glowing rose-pink cusped Mughal arch contour
      const archPink = new THREE.Mesh(new THREE.TorusGeometry(bayW * 0.31, 0.12, 6, 12, Math.PI), pinkGlowMat);
      archPink.position.set(cx, 7.45, 5.14);
      stage.add(archPink);
      // Festive marigold swag hanging below arch
      const swag = new THREE.Mesh(new THREE.TorusGeometry(bayW * 0.28, 0.16, 5, 10, Math.PI), saffronMat);
      swag.rotation.z = Math.PI;
      swag.position.set(cx, 7.2, 5.0);
      stage.add(swag);
    }
  }

  // Twin slender illuminated corner palace minarets
  for (const mx of [-16.6, 16.6]) {
    addShadowMesh(stage, new THREE.CylinderGeometry(0.95, 1.15, 14.5, 8), roseStoneMat, mx, 7.25, 4.4);
    addShadowMesh(stage, new THREE.CylinderGeometry(1.25, 1.15, 0.7, 8), goldMat, mx, 14.6, 4.4);
    const mDome = new THREE.Mesh(new THREE.SphereGeometry(1.05, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), goldMat);
    mDome.position.set(mx, 14.95, 4.4);
    stage.add(mDome);
    const mGlow = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.12, 5, 12), pinkGlowMat);
    mGlow.rotation.x = Math.PI * 0.5;
    mGlow.position.set(mx, 14.3, 4.4);
    stage.add(mGlow);
  }

  // Ornate roofline cornice & chhajja with golden-pink illumination
  addShadowMesh(stage, new THREE.BoxGeometry(34.5, 1.25, 12.0), crimsonMat, 0, 11.2, 0);
  addShadowMesh(stage, new THREE.BoxGeometry(35.2, 0.32, 12.6), trimGlowMat, 0, 11.9, 0, false, false);
  addShadowMesh(stage, new THREE.BoxGeometry(35.0, 0.25, 12.5), pinkGlowMat, 0, 10.6, 0, false, false);

  // 3 Glowing Golden Palace Domes (Central Grand + 2 Flanking)
  const domes = [
    { x: 0, r: 3.7, h: 4.9 },
    { x: -10.8, r: 2.35, h: 3.4 },
    { x: 10.8, r: 2.35, h: 3.4 },
  ];
  for (const d of domes) {
    addShadowMesh(stage, new THREE.CylinderGeometry(d.r * 0.92, d.r, 1.8, 12), creamMat, d.x, 12.7, 0);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(d.r, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), goldMat);
    dome.position.set(d.x, 13.4, 0);
    dome.scale.y = d.h / d.r;
    dome.castShadow = true;
    stage.add(dome);
    const dRing = new THREE.Mesh(new THREE.TorusGeometry(d.r * 0.96, 0.12, 5, 16), pinkGlowMat);
    dRing.rotation.x = Math.PI * 0.5;
    dRing.position.set(d.x, 13.5, 0);
    stage.add(dRing);
    addShadowMesh(stage, new THREE.ConeGeometry(0.35, 1.8, 6), trimGlowMat, d.x, 13.4 + d.h + 0.7, 0);
  }

  return stage;
}

function buildMelaEntranceArch(signTex, emissiveTracks) {
  const arch = new THREE.Group();
  arch.name = 'RamlilaEntranceArch';

  const crimsonMat = new THREE.MeshStandardMaterial({ color: '#b71c1c', roughness: 0.55 });
  const saffronMat = new THREE.MeshStandardMaterial({ color: '#ef8c20', roughness: 0.52 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f4c430', roughness: 0.3, metalness: 0.68 });
  const glowBorderMat = new THREE.MeshStandardMaterial({
    color: '#ffe078',
    emissive: new THREE.Color('#ffba33'),
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const bannerMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: new THREE.Color('#fff2cc'),
    emissiveIntensity: 0.85,
    roughness: 0.4,
  });

  emissiveTracks.push(
    { mat: glowBorderMat, day: 0.35, golden: 1.5, night: 2.8 },
    { mat: bannerMat, day: 0.18, golden: 0.9, night: 1.85 }
  );

  // Twin ornate gateway pillars
  for (const side of [-1, 1]) {
    addShadowMesh(arch, new THREE.BoxGeometry(2.6, 9.2, 2.4), crimsonMat, side * 7.8, 4.6, 0);
    addShadowMesh(arch, new THREE.BoxGeometry(3.1, 1.1, 2.9), saffronMat, side * 7.8, 9.5, 0);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.25, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), goldMat);
    dome.position.set(side * 7.8, 10.1, 0);
    arch.add(dome);
    addShadowMesh(arch, new THREE.ConeGeometry(0.22, 1.1, 6), glowBorderMat, side * 7.8, 11.6, 0);
  }

  // Overhead festive signboard beam (readable from both sides)
  addShadowMesh(arch, new THREE.BoxGeometry(17.2, 3.6, 1.6), crimsonMat, 0, 8.8, 0);
  addShadowMesh(arch, new THREE.BoxGeometry(17.8, 0.35, 1.9), glowBorderMat, 0, 10.75, 0, false, false);
  addShadowMesh(arch, new THREE.BoxGeometry(17.8, 0.35, 1.9), glowBorderMat, 0, 6.95, 0, false, false);

  const signGeo = new THREE.PlaneGeometry(15.6, 3.1);
  const frontSign = new THREE.Mesh(signGeo, bannerMat);
  frontSign.position.set(0, 8.8, 0.84);
  arch.add(frontSign);
  const backSign = new THREE.Mesh(signGeo, bannerMat);
  backSign.position.set(0, 8.8, -0.84);
  backSign.rotation.y = Math.PI;
  arch.add(backSign);

  // Central golden chhatri dome crowning the arch
  const topDome = new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), goldMat);
  topDome.position.set(0, 10.9, 0);
  arch.add(topDome);

  return arch;
}

function buildRamlilaMela(cfg, emissiveTracks, animWheels, animPendulums, animCarousels, glowTex) {
  const root = new THREE.Group();
  root.name = 'DwarkaSector10RamlilaMela';

  const sandyTex = makeSandyGroundTexture();
  const sandMat = new THREE.MeshStandardMaterial({
    map: sandyTex,
    color: sandyTex ? '#ffffff' : '#c8a97d',
    roughness: 0.94,
  });
  const turfMat = new THREE.MeshStandardMaterial({ color: '#3b662e', roughness: 0.92 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.85 });

  const ramlilaSignTex = makeSignTexture({
    width: 1024,
    height: 224,
    bg: '#9a1414',
    border: '#ffd54f',
    borderWidth: 10,
    title: 'द्वारका श्री रामलीला सोसायटी',
    subtitle: 'SECTOR 10 DWARKA · DUSSEHRA MAHOTSAV',
    textColor: '#ffe066',
    subtitleColor: '#fff5da',
    font: '800 66px "Noto Sans Devanagari", "Segoe UI", system-ui, sans-serif',
    subFont: '700 28px "Segoe UI", system-ui, sans-serif',
  });

  // ---- MAIN GROUND ([-242, 310], 182m x 118m) ----
  const mg = cfg.mainGround || { center: [-242, 310], angle: 0.65, width: 182, depth: 118 };
  const mainGroup = new THREE.Group();
  mainGroup.name = 'RamlilaMainGround';
  mainGroup.position.set(mg.center[0], 0, mg.center[1]);
  mainGroup.rotation.y = -mg.angle;
  root.add(mainGroup);

  // Outer manicured turf apron + warm sandy fairground interior
  const turfApron = new THREE.Mesh(new THREE.PlaneGeometry(mg.width, mg.depth), turfMat);
  turfApron.rotation.x = -Math.PI * 0.5;
  turfApron.position.y = 0.025;
  turfApron.receiveShadow = true;
  mainGroup.add(turfApron);

  const sandApron = new THREE.Mesh(new THREE.PlaneGeometry(mg.width - 10, mg.depth - 10), sandMat);
  sandApron.rotation.x = -Math.PI * 0.5;
  sandApron.position.y = 0.04;
  sandApron.receiveShadow = true;
  mainGroup.add(sandApron);

  // Low perimeter wall with festive entry openings
  mainGroup.add(
    createPerimeterWall(mg.width - 2, mg.depth - 2, 1.5, wallMat, [
      { side: 'east', center: 8, width: 22 },
      { side: 'north', center: 16, width: 20 },
      { side: 'south', center: 18, width: 18 },
    ])
  );

  // Illuminated Festive Entrance Arches
  const eastArch = buildMelaEntranceArch(ramlilaSignTex, emissiveTracks);
  eastArch.position.set(mg.width * 0.5 - 4, 0, 8);
  eastArch.rotation.y = Math.PI * 0.5;
  mainGroup.add(eastArch);

  const northArch = buildMelaEntranceArch(ramlilaSignTex, emissiveTracks);
  northArch.position.set(16, 0, -mg.depth * 0.5 + 4);
  mainGroup.add(northArch);

  // 221-FT RAVANA EFFIGY + KUMBHAKARNA & MEGHNAD 3-EFFIGY DUSSEHRA LINEUP!
  const ravana = buildRavanaEffigy(emissiveTracks);
  ravana.position.set(-28, 0, -4);
  ravana.rotation.y = Math.PI * 0.5 - 0.18;
  mainGroup.add(ravana);

  const kumbhakarna = buildCompanionEffigy({
    name: 'Kumbhakarna',
    heightScale: 1.0,
    primaryHex: '#b71c1c',
    secondaryHex: '#d97706',
    crownGlowHex: '#ffbd2e',
    emissiveTracks,
  });
  kumbhakarna.position.set(-26, 0, -22);
  kumbhakarna.rotation.y = Math.PI * 0.5 - 0.15;
  mainGroup.add(kumbhakarna);

  const meghnad = buildCompanionEffigy({
    name: 'Meghnad',
    heightScale: 0.94,
    primaryHex: '#184b96',
    secondaryHex: '#b71c1c',
    crownGlowHex: '#00e5ff',
    emissiveTracks,
  });
  meghnad.position.set(-31, 0, 14);
  meghnad.rotation.y = Math.PI * 0.5 - 0.22;
  mainGroup.add(meghnad);

  // GRAND RAMLEELA PALACE STAGE PAVILION
  const palaceStage = buildRamleelaPalaceStage(emissiveTracks);
  palaceStage.position.set(-66, 0, -34);
  palaceStage.rotation.y = 0.72;
  mainGroup.add(palaceStage);

  // TWO ANIMATED GIANT FERRIS WHEELS (24m & 19m tall!)
  const wheel1 = buildGiantFerrisWheel({
    radius: 10.6,
    hubHeight: 13.4,
    gondolaCount: 16,
    neonColors: ['#ff2e93', '#00e5ff', '#ffd54f', '#ff9100'],
    emissiveTracks,
    animWheels,
    speed: 0.27,
  });
  wheel1.position.set(22, 0, -32);
  wheel1.rotation.y = -0.35;
  mainGroup.add(wheel1);

  const wheel2 = buildGiantFerrisWheel({
    radius: 8.4,
    hubHeight: 10.6,
    gondolaCount: 16,
    neonColors: ['#00e5ff', '#ff9100', '#39e67a', '#ff2e93'],
    emissiveTracks,
    animWheels,
    speed: -0.33,
  });
  wheel2.position.set(-54, 0, 32);
  wheel2.rotation.y = 0.28;
  mainGroup.add(wheel2);

  // SWINGING COLUMBUS PIRATE-SHIP RIDE
  const columbus = buildColumbusShipRide(emissiveTracks, animPendulums);
  columbus.position.set(28, 0, 34);
  columbus.rotation.y = -0.4;
  mainGroup.add(columbus);

  // VIBRANT SPINNING TORA-TORA / BREAKDANCE CAROUSEL RIDE IN MAIN GROUND!
  const tora = new THREE.Group();
  tora.name = 'MelaToraToraRide';
  tora.position.set(48, 0, -34);
  const toraBaseMat = new THREE.MeshStandardMaterial({ color: '#2b2240', roughness: 0.6 });
  const toraNeonMat = new THREE.MeshStandardMaterial({
    color: '#ff3b9a',
    emissive: new THREE.Color('#ff2b8a'),
    emissiveIntensity: 1.0,
    roughness: 0.25,
  });
  const toraCyanMat = new THREE.MeshStandardMaterial({
    color: '#00e5ff',
    emissive: new THREE.Color('#00d5ff'),
    emissiveIntensity: 1.0,
    roughness: 0.25,
  });
  emissiveTracks.push(
    { mat: toraNeonMat, day: 0.25, golden: 1.05, night: 2.0 },
    { mat: toraCyanMat, day: 0.25, golden: 1.05, night: 2.0 }
  );
  addShadowMesh(tora, new THREE.CylinderGeometry(8.6, 9.2, 1.0, 16), toraBaseMat, 0, 0.5, 0);
  const toraTilt = new THREE.Group();
  toraTilt.position.y = 1.6;
  toraTilt.rotation.z = 0.16;
  tora.add(toraTilt);
  const toraRotor = new THREE.Group();
  toraTilt.add(toraRotor);
  addShadowMesh(toraRotor, new THREE.CylinderGeometry(7.6, 7.8, 0.45, 16), new THREE.MeshStandardMaterial({ color: '#4527a0', roughness: 0.45 }), 0, 0, 0);
  const toraRim = new THREE.Mesh(new THREE.TorusGeometry(7.7, 0.2, 6, 20), toraNeonMat);
  toraRim.rotation.x = Math.PI * 0.5;
  toraRim.position.y = 0.28;
  toraRotor.add(toraRim);
  addShadowMesh(toraRotor, new THREE.ConeGeometry(2.2, 4.6, 8), toraCyanMat, 0, 2.4, 0);
  const podCols = ['#ff5252', '#ffca28', '#26c6da', '#ab47bc'];
  for (let i = 0; i < 8; i++) {
    const pa = (i / 8) * Math.PI * 2;
    const podMat = new THREE.MeshStandardMaterial({ color: podCols[i % podCols.length], roughness: 0.4 });
    addShadowMesh(toraRotor, new THREE.BoxGeometry(2.1, 1.15, 1.55), podMat, Math.cos(pa) * 5.6, 0.85, Math.sin(pa) * 5.6);
  }
  mainGroup.add(tora);
  animCarousels.push({ rotor: toraRotor, speed: 1.15 });

  // FESTIVE MELA PROMENADE STALLS (InstancedMesh: 32 main ground + 18 west ground = 50 crisp stalls!)
  const stallTransforms = [];
  // Two lively rows lining the promenade from East arch toward Ravana plaza
  for (let i = 0; i < 8; i++) {
    const sx = 68 - i * 8.2;
    stallTransforms.push({ x: sx, z: -3.5, rotY: 0, colorIdx: i % 3 });
    stallTransforms.push({ x: sx, z: 19.5, rotY: Math.PI, colorIdx: (i + 1) % 3 });
  }
  // Bazaar row along southern edge
  for (let i = 0; i < 8; i++) {
    const sx = -20 + i * 8.4;
    stallTransforms.push({ x: sx, z: 48, rotY: Math.PI, colorIdx: (i + 2) % 3 });
  }
  // North-West festive food court row
  for (let i = 0; i < 8; i++) {
    const sx = -40 + i * 7.8;
    stallTransforms.push({ x: sx, z: -48, rotY: 0, colorIdx: i % 3 });
  }

  const addInstancedStalls = (parent, placements) => {
    const count = placements.length;
    const roofGeo = new THREE.ConeGeometry(3.2, 2.2, 4);
    roofGeo.rotateY(Math.PI * 0.25);
    const roofMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.65 });
    const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, count);
    roofInst.castShadow = true;
    roofInst.receiveShadow = true;

    const bodyGeo = new THREE.BoxGeometry(4.1, 2.4, 3.4);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#fff3d6',
      emissive: new THREE.Color('#ffbe55'),
      emissiveIntensity: 0.4,
      roughness: 0.72,
    });
    emissiveTracks.push({ mat: bodyMat, day: 0.05, golden: 0.42, night: 0.95 });
    const bodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    bodyInst.castShadow = true;

    const stallColors = [
      new THREE.Color('#f7f2e7'), // crisp white
      new THREE.Color('#f28b20'), // festive saffron
      new THREE.Color('#d63372'), // festive magenta
    ];
    const dummy = new THREE.Object3D();
    placements.forEach((p, idx) => {
      dummy.position.set(p.x, 3.6, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.updateMatrix();
      roofInst.setMatrixAt(idx, dummy.matrix);
      roofInst.setColorAt(idx, stallColors[p.colorIdx]);

      dummy.position.set(p.x, 1.2, p.z);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(idx, dummy.matrix);
    });
    roofInst.instanceMatrix.needsUpdate = true;
    if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;
    bodyInst.instanceMatrix.needsUpdate = true;
    parent.add(roofInst, bodyInst);
  };

  addInstancedStalls(mainGroup, stallTransforms);

  // DRAPED WARM GOLDEN FAIRY-LIGHT CATENARY GARLANDS + CRISSCROSSING COLORFUL TRIANGULAR BUNTING!
  const bulbPositions = [];
  const buntingItems = [];
  const wireVerts = [];
  const polePositions = [];
  const addGarlandSpan = (x1, z1, x2, z2, yTop = 5.4, sag = 1.15, steps = 9) => {
    polePositions.push([x1, z1], [x2, z2]);
    const spanAngle = Math.atan2(x2 - x1, z2 - z1);
    let prevX = x1;
    let prevY = yTop;
    let prevZ = z1;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const x = x1 + (x2 - x1) * t;
      const z = z1 + (z2 - z1) * t;
      const y = yTop - Math.sin(t * Math.PI) * sag;
      wireVerts.push(prevX, prevY, prevZ, x, y, z);
      if (s < steps) {
        bulbPositions.push([x, y, z]);
        buntingItems.push({ x, y: y - 0.36, z, rotY: spanAngle });
      }
      prevX = x;
      prevY = y;
      prevZ = z;
    }
  };

  for (let i = 0; i < 6; i++) {
    const xA = 66 - i * 11;
    const xB = xA - 11;
    addGarlandSpan(xA, 0.5, xB, 15.5, 5.6, 1.35, 9);
    addGarlandSpan(xA, 15.5, xB, 0.5, 5.6, 1.35, 9);
  }
  // Radiant garland + bunting arc around the 3-effigy Ravana plaza
  for (let i = 0; i < 8; i++) {
    const a1 = (i / 8) * Math.PI * 2;
    const a2 = ((i + 1) / 8) * Math.PI * 2;
    addGarlandSpan(
      -28 + Math.cos(a1) * 24,
      -4 + Math.sin(a1) * 24,
      -28 + Math.cos(a2) * 24,
      -4 + Math.sin(a2) * 24,
      5.8,
      1.15,
      8
    );
  }

  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
  const wireLines = new THREE.LineSegments(
    wireGeo,
    new THREE.LineBasicMaterial({ color: '#3b332b' })
  );
  mainGroup.add(wireLines);

  const fairyBulbMat = new THREE.MeshStandardMaterial({
    color: '#ffe699',
    emissive: new THREE.Color('#ffbe3b'),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  emissiveTracks.push({ mat: fairyBulbMat, day: 0.16, golden: 1.2, night: 2.3 });
  const bulbInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.18, 5, 4),
    fairyBulbMat,
    bulbPositions.length
  );
  const dummy = new THREE.Object3D();
  bulbPositions.forEach((bp, idx) => {
    dummy.position.set(bp[0], bp[1], bp[2]);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(idx, dummy.matrix);
  });
  bulbInst.instanceMatrix.needsUpdate = true;
  mainGroup.add(bulbInst);

  // Colorful Triangular Pennant Bunting Flags (1 single InstancedMesh!)
  const pennantGeo = new THREE.ConeGeometry(0.36, 0.72, 3);
  pennantGeo.rotateX(Math.PI); // point triangle downward
  const pennantMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.58,
    side: THREE.DoubleSide,
  });
  const pennantInst = new THREE.InstancedMesh(pennantGeo, pennantMat, buntingItems.length);
  const pennantPalette = [
    new THREE.Color('#ff8f00'), // marigold saffron
    new THREE.Color('#e91e63'), // festive magenta
    new THREE.Color('#ffd600'), // vibrant yellow
    new THREE.Color('#00acc1'), // cyan
    new THREE.Color('#43a047'), // emerald
  ];
  buntingItems.forEach((b, idx) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(1, 1, 0.28);
    dummy.updateMatrix();
    pennantInst.setMatrixAt(idx, dummy.matrix);
    pennantInst.setColorAt(idx, pennantPalette[idx % pennantPalette.length]);
  });
  dummy.scale.setScalar(1);
  pennantInst.instanceMatrix.needsUpdate = true;
  if (pennantInst.instanceColor) pennantInst.instanceColor.needsUpdate = true;
  mainGroup.add(pennantInst);

  // ~360 INSTANCED LOW-POLY FESTIVE CROWD FIGURES (Marigold, Red, Magenta, Turquoise, White!)
  const crowdRand = mulberry32(8842);
  const crowdZones = [
    // Viewing crowd in front of Ramleela Palace Stage
    { cx: -48, cz: -18, rx: 16, rz: 14, count: 78 },
    // Crowd admiring the 3-effigy Dussehra lineup (Ravana, Kumbhakarna, Meghnad)
    { cx: -6, cz: -2, rx: 14, rz: 20, count: 84 },
    // Bustling promenade between Entrance Arch and stalls
    { cx: 40, cz: 8, rx: 28, rz: 7.5, count: 86 },
    // Queue & families around Giant Ferris Wheel #1 & Tora-Tora
    { cx: 28, cz: -18, rx: 16, rz: 10, count: 44 },
    // Families around Columbus ride & southern bazaar stalls
    { cx: 16, cz: 38, rx: 22, rz: 9, count: 42 },
    // Crowd around Ferris Wheel #2
    { cx: -38, cz: 32, rx: 12, rz: 10, count: 28 },
  ];
  const crowdPositions = [];
  for (const z of crowdZones) {
    for (let i = 0; i < z.count; i++) {
      const ang = crowdRand() * Math.PI * 2;
      const rad = Math.sqrt(crowdRand());
      const px = z.cx + Math.cos(ang) * z.rx * rad;
      const pz = z.cz + Math.sin(ang) * z.rz * rad;
      const hScale = 0.88 + crowdRand() * 0.26;
      crowdPositions.push({ x: px, z: pz, hScale, rotY: crowdRand() * Math.PI * 2 });
    }
  }
  const crowdCount = crowdPositions.length;
  const bodyGeo = new THREE.CylinderGeometry(0.18, 0.34, 1.32, 6);
  const crowdBodyInst = new THREE.InstancedMesh(
    bodyGeo,
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.72 }),
    crowdCount
  );
  const headGeo = new THREE.SphereGeometry(0.18, 6, 5);
  const crowdHeadInst = new THREE.InstancedMesh(
    headGeo,
    new THREE.MeshStandardMaterial({ color: '#3b2820', roughness: 0.78 }),
    crowdCount
  );
  const festiveAttire = [
    new THREE.Color('#f59e0b'), // marigold orange
    new THREE.Color('#d32f2f'), // festive crimson
    new THREE.Color('#c2185b'), // Rani pink / magenta
    new THREE.Color('#00acc1'), // turquoise
    new THREE.Color('#f5efe2'), // crisp kurta white
    new THREE.Color('#1e88e5'), // royal blue
    new THREE.Color('#ffb300'), // mustard gold
  ];
  crowdPositions.forEach((c, idx) => {
    dummy.position.set(c.x, 0.68 * c.hScale, c.z);
    dummy.rotation.set(0, c.rotY, 0);
    dummy.scale.set(1, c.hScale, 1);
    dummy.updateMatrix();
    crowdBodyInst.setMatrixAt(idx, dummy.matrix);
    crowdBodyInst.setColorAt(idx, festiveAttire[Math.floor(crowdRand() * festiveAttire.length)]);

    dummy.position.set(c.x, 1.5 * c.hScale, c.z);
    dummy.scale.setScalar(c.hScale);
    dummy.updateMatrix();
    crowdHeadInst.setMatrixAt(idx, dummy.matrix);
  });
  dummy.scale.setScalar(1);
  crowdBodyInst.instanceMatrix.needsUpdate = true;
  if (crowdBodyInst.instanceColor) crowdBodyInst.instanceColor.needsUpdate = true;
  crowdHeadInst.instanceMatrix.needsUpdate = true;
  mainGroup.add(crowdBodyInst, crowdHeadInst);

  // Deduplicate festival poles roughly
  const uniquePoles = [];
  const poleSet = new Set();
  for (const [px, pz] of polePositions) {
    const key = `${Math.round(px)},${Math.round(pz)}`;
    if (!poleSet.has(key)) {
      poleSet.add(key);
      uniquePoles.push([px, pz]);
    }
  }
  const fPoleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.1, 0.13, 5.8, 5),
    new THREE.MeshStandardMaterial({ color: '#6b4c35', roughness: 0.85 }),
    uniquePoles.length
  );
  uniquePoles.forEach(([px, pz], idx) => {
    dummy.position.set(px, 2.9, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    fPoleInst.setMatrixAt(idx, dummy.matrix);
  });
  fPoleInst.instanceMatrix.needsUpdate = true;
  mainGroup.add(fPoleInst);

  // 4 TALL HIGH-MAST STADIUM FLOODLIGHT TOWERS (Crisp ~3.5m stadium lamp flares!)
  const addFloodlightTower = (parent, x, z, rotY) => {
    const tower = new THREE.Group();
    tower.position.set(x, 0, z);
    tower.rotation.y = rotY;
    const mastMat = new THREE.MeshStandardMaterial({ color: '#bcc5ce', metalness: 0.72, roughness: 0.35 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: '#fff6d9',
      emissive: new THREE.Color('#ffdc94'),
      emissiveIntensity: 1.2,
      roughness: 0.15,
    });
    emissiveTracks.push({ mat: lampMat, day: 0.12, golden: 1.1, night: 2.0 });

    addShadowMesh(tower, new THREE.CylinderGeometry(0.24, 0.55, 22, 8), mastMat, 0, 11, 0);
    addShadowMesh(tower, new THREE.BoxGeometry(3.8, 0.4, 1.2), mastMat, 0, 21.8, 0.3);
    const bank = new THREE.Mesh(new THREE.BoxGeometry(3.5, 1.1, 0.45), lampMat);
    bank.position.set(0, 21.4, 0.65);
    bank.rotation.x = 0.35;
    tower.add(bank);

    if (glowTex) {
      const haloMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: '#ffe2a6',
        transparent: true,
        opacity: 0.25,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(0, 21.3, 0.95);
      // Crisp tight stadium lamp flare (~4.6m quad -> ~3.5m visible core) instead of giant blurry orb
      halo.scale.set(4.6, 4.6, 1);
      tower.add(halo);
      emissiveTracks.push({ spriteMat: haloMat, day: 0.0, golden: 0.22, night: 0.52 });
    }
    parent.add(tower);
  };

  addFloodlightTower(mainGroup, 82, -50, -2.35);
  addFloodlightTower(mainGroup, 82, 50, -0.78);
  addFloodlightTower(mainGroup, -82, -50, 2.35);
  addFloodlightTower(mainGroup, -82, 50, 0.78);

  // ---- WEST GROUND ([-472, 134], 196m x 92m) ----
  const wg = cfg.westGround || { center: [-472, 134], angle: 0.65, width: 196, depth: 92 };
  const westGroup = new THREE.Group();
  westGroup.name = 'RamlilaWestGround';
  westGroup.position.set(wg.center[0], 0, wg.center[1]);
  westGroup.rotation.y = -wg.angle;
  root.add(westGroup);

  const wTurf = new THREE.Mesh(new THREE.PlaneGeometry(wg.width, wg.depth), turfMat);
  wTurf.rotation.x = -Math.PI * 0.5;
  wTurf.position.y = 0.025;
  wTurf.receiveShadow = true;
  westGroup.add(wTurf);

  const wSand = new THREE.Mesh(new THREE.PlaneGeometry(wg.width - 10, wg.depth - 10), sandMat);
  wSand.rotation.x = -Math.PI * 0.5;
  wSand.position.y = 0.04;
  wSand.receiveShadow = true;
  westGroup.add(wSand);

  westGroup.add(
    createPerimeterWall(wg.width - 2, wg.depth - 2, 1.4, wallMat, [
      { side: 'east', center: 0, width: 20 },
      { side: 'south', center: 0, width: 18 },
    ])
  );

  // Festive Merry-Go-Round Carousel Pavilion in West Ground
  const carousel = new THREE.Group();
  carousel.position.set(16, 0, -4);
  const cGold = new THREE.MeshStandardMaterial({ color: '#f4c430', metalness: 0.65, roughness: 0.3 });
  const cRed = new THREE.MeshStandardMaterial({ color: '#d32f2f', roughness: 0.5 });
  const cGlow = new THREE.MeshStandardMaterial({
    color: '#ffea75',
    emissive: new THREE.Color('#ffba33'),
    emissiveIntensity: 1.2,
    roughness: 0.25,
  });
  emissiveTracks.push({ mat: cGlow, day: 0.3, golden: 1.4, night: 2.6 });

  addShadowMesh(carousel, new THREE.CylinderGeometry(7.2, 7.6, 0.9, 14), cRed, 0, 0.45, 0);
  const cRotor = new THREE.Group();
  addShadowMesh(cRotor, new THREE.CylinderGeometry(1.1, 1.3, 6.2, 10), cGold, 0, 3.8, 0);
  addShadowMesh(cRotor, new THREE.ConeGeometry(7.5, 3.2, 14), cRed, 0, 8.2, 0);
  const cRim = new THREE.Mesh(new THREE.TorusGeometry(7.35, 0.2, 6, 20), cGlow);
  cRim.rotation.x = Math.PI * 0.5;
  cRim.position.y = 6.7;
  cRotor.add(cRim);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const px = Math.cos(a) * 5.2;
    const pz = Math.sin(a) * 5.2;
    addShadowMesh(cRotor, new THREE.CylinderGeometry(0.08, 0.08, 5.8, 5), cGold, px, 3.7, pz, false, false);
    addShadowMesh(
      cRotor,
      new THREE.BoxGeometry(1.4, 0.9, 0.7),
      i % 2 === 0 ? cGold : new THREE.MeshStandardMaterial({ color: '#29b6f6', roughness: 0.4 }),
      px,
      2.2 + (i % 2) * 0.45,
      pz
    );
  }
  carousel.add(cRotor);
  westGroup.add(carousel);
  animCarousels.push({ rotor: cRotor, speed: 0.55 });

  // 18 West Ground Mela Stalls + 2 Floodlight Towers
  const westStalls = [];
  for (let i = 0; i < 9; i++) {
    const sx = -72 + i * 9.5;
    westStalls.push({ x: sx, z: -26, rotY: 0, colorIdx: i % 3 });
    westStalls.push({ x: sx, z: 24, rotY: Math.PI, colorIdx: (i + 1) % 3 });
  }
  addInstancedStalls(westGroup, westStalls);
  addFloodlightTower(westGroup, 84, -34, -2.35);
  addFloodlightTower(westGroup, -84, 34, 0.78);

  return root;
}

// ---------------------------------------------------------------------------
// 2. ITC WELCOMHOTEL DWARKA — PLOT NO. 3
// ---------------------------------------------------------------------------

function buildWelcomhotel(cfg, emissiveTracks) {
  const root = new THREE.Group();
  root.name = 'ITCWelcomhotelDwarka';
  const [cx, cz] = cfg.center || [-158.6, 544.6];
  root.position.set(cx, 0, cz);
  root.rotation.y = -(cfg.angle ?? 0.65);

  const limestoneMat = new THREE.MeshStandardMaterial({ color: '#e3d5be', roughness: 0.78 });
  const pilasterMat = new THREE.MeshStandardMaterial({ color: '#dfcca9', roughness: 0.72 });
  const darkLimestoneMat = new THREE.MeshStandardMaterial({ color: '#b7a48a', roughness: 0.82 });
  const darkGlassMat = new THREE.MeshStandardMaterial({
    color: '#1e3242',
    roughness: 0.14,
    metalness: 0.68,
    envMapIntensity: 1.9,
  });
  const lobbyGlowMat = new THREE.MeshStandardMaterial({
    color: '#e8c996',
    emissive: new THREE.Color('#dfa34e'),
    emissiveIntensity: 0.35,
    roughness: 0.36,
  });
  const uplightMat = new THREE.MeshStandardMaterial({
    color: '#e8bc72',
    emissive: new THREE.Color('#d89c45'),
    emissiveIntensity: 0.52,
    roughness: 0.32,
  });

  const { map: winMap, emissiveMap: winEmissive } = makeHotelWindowGridTextures();
  const curvedGlassMat = new THREE.MeshStandardMaterial({
    map: winMap,
    emissiveMap: winEmissive,
    color: '#ffffff',
    emissive: new THREE.Color('#f0b65a'),
    emissiveIntensity: 0.38,
    roughness: 0.22,
    metalness: 0.45,
    envMapIntensity: 1.65,
  });

  emissiveTracks.push(
    { mat: lobbyGlowMat, day: 0.06, golden: 0.36, night: 0.8 },
    { mat: uplightMat, day: 0.04, golden: 0.52, night: 1.12 },
    { mat: curvedGlassMat, day: 0.03, golden: 0.38, night: 0.9 }
  );

  // Landscaped compound apron (88m x 78m)
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(88, 78),
    new THREE.MeshStandardMaterial({ color: '#3b6730', roughness: 0.92 })
  );
  lawn.rotation.x = -Math.PI * 0.5;
  lawn.position.y = 0.025;
  lawn.receiveShadow = true;
  root.add(lawn);

  const driveway = new THREE.Mesh(
    new THREE.PlaneGeometry(82, 70),
    new THREE.MeshStandardMaterial({ color: '#c8bfb0', roughness: 0.84 })
  );
  driveway.rotation.x = -Math.PI * 0.5;
  driveway.position.y = 0.04;
  driveway.receiveShadow = true;
  root.add(driveway);

  // 2-Storey (9m) Colonnaded Warm-Limestone Podium
  addShadowMesh(root, new THREE.BoxGeometry(72, 9.0, 44), limestoneMat, 0, 4.5, -4);
  // Deep recessed dark-glass ground/mezzanine arcades wrapping front (+Z) & sides
  addShadowMesh(root, new THREE.BoxGeometry(66, 7.2, 44.6), darkGlassMat, 0, 3.8, -4, false, false);
  // Podium top cornice ledge
  addShadowMesh(root, new THREE.BoxGeometry(74.4, 1.0, 46.2), pilasterMat, 0, 9.1, -4);

  // Colonnade piers around the podium perimeter (InstancedMesh)
  const pierPositions = [];
  for (let i = 0; i <= 12; i++) {
    const px = -34.5 + (i / 12) * 69;
    pierPositions.push([px, 18.2], [px, -26.2]);
  }
  for (let i = 1; i < 6; i++) {
    const pz = -26.2 + (i / 6) * 44.4;
    pierPositions.push([-36.2, pz], [36.2, pz]);
  }
  const pierInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.35, 9.0, 1.35),
    pilasterMat,
    pierPositions.length
  );
  pierInst.castShadow = true;
  pierInst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  pierPositions.forEach(([px, pz], idx) => {
    dummy.position.set(px, 4.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    pierInst.setMatrixAt(idx, dummy.matrix);
  });
  pierInst.instanceMatrix.needsUpdate = true;
  root.add(pierInst);

  // Grand Curved Porte-Cochère Entrance Canopy (+Z arrival side)
  const porch = new THREE.Group();
  porch.position.set(-10, 0, 23.5);
  // Warm illuminated double-height lobby backdrop behind canopy
  addShadowMesh(porch, new THREE.BoxGeometry(18, 7.6, 1.6), lobbyGlowMat, 0, 3.8, -5.0, false, false);
  // Sweeping curved overhang slab
  const canopyArc = new THREE.Mesh(
    new THREE.CylinderGeometry(11.5, 11.5, 1.15, 18, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
    pilasterMat
  );
  canopyArc.position.set(0, 6.4, -2.5);
  canopyArc.scale.set(1.15, 1, 0.78);
  canopyArc.castShadow = true;
  porch.add(canopyArc);
  // Illuminated warm soffit under porte-cochère
  const soffit = new THREE.Mesh(new THREE.BoxGeometry(16, 0.2, 6.2), lobbyGlowMat);
  soffit.position.set(0, 5.75, -0.5);
  porch.add(soffit);
  // Twin grand limestone canopy columns
  for (const sx of [-7.5, 7.5]) {
    addShadowMesh(porch, new THREE.CylinderGeometry(0.65, 0.78, 6.0, 10), pilasterMat, sx, 3.0, 3.6);
  }
  root.add(porch);

  // SWEEPING CURVED 12-STOREY (40m) LUXURY LIMESTONE TOWER
  // Arc center positioned behind the tower so the curved front bows gracefully toward +Z (South/SW)!
  const arcCenterZ = -48;
  const outerR = 62;
  const innerR = 45;
  const towerBot = 9.2;
  const towerH = 31.2; // top at y = 40.4m!
  const halfAngle = 0.56; // ~64° grand sweep

  const curvedTower = new THREE.Group();
  curvedTower.position.set(0, towerBot, arcCenterZ);
  root.add(curvedTower);

  // DoubleSide ensures both outer convex and inner concave curved window curtains render cleanly
  curvedGlassMat.side = THREE.DoubleSide;

  const glassFront = new THREE.Mesh(
    new THREE.CylinderGeometry(outerR, outerR, towerH - 1.6, 24, 1, true, -halfAngle, halfAngle * 2),
    curvedGlassMat
  );
  glassFront.position.y = towerH * 0.5;
  curvedTower.add(glassFront);

  const glassBack = new THREE.Mesh(
    new THREE.CylinderGeometry(innerR, innerR, towerH - 1.6, 20, 1, true, -halfAngle, halfAngle * 2),
    curvedGlassMat
  );
  glassBack.position.y = towerH * 0.5;
  curvedTower.add(glassBack);

  // Side end-caps of curved tower + solid limestone backing volume (6 chord blocks)
  for (let i = 0; i < 8; i++) {
    const a0 = -halfAngle + (i / 8) * (halfAngle * 2);
    const a1 = -halfAngle + ((i + 1) / 8) * (halfAngle * 2);
    const am = (a0 + a1) * 0.5;
    const midR = (outerR + innerR) * 0.5;
    const segW = 2 * midR * Math.sin((a1 - a0) * 0.5) + 0.9;
    const segD = outerR - innerR - 0.65;
    const blk = new THREE.Mesh(new THREE.BoxGeometry(segW, towerH, segD), limestoneMat);
    blk.position.set(Math.sin(am) * midR, towerH * 0.5, Math.cos(am) * midR);
    blk.rotation.y = am;
    blk.castShadow = true;
    blk.receiveShadow = true;
    curvedTower.add(blk);
  }

  // Crown parapet & stepped limestone penthouse cap (y = 40.4..42.4m)
  for (let i = 0; i < 8; i++) {
    const a0 = -halfAngle + (i / 8) * (halfAngle * 2);
    const a1 = -halfAngle + ((i + 1) / 8) * (halfAngle * 2);
    const am = (a0 + a1) * 0.5;
    const midR = (outerR + innerR) * 0.5;
    const segW = 2 * midR * Math.sin((a1 - a0) * 0.5) + 1.2;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(segW, 1.8, outerR - innerR + 1.8), pilasterMat);
    cap.position.set(Math.sin(am) * midR, towerH + 0.8, Math.cos(am) * midR);
    cap.rotation.y = am;
    cap.castShadow = true;
    curvedTower.add(cap);
  }

  // 16 REAL 3D PROJECTING VERTICAL FLUTED LIMESTONE PILASTERS + WARM GOLDEN UPLIGHT STRIPS!
  const pilasterCount = 16;
  const pilasterInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.15, towerH + 1.5, 1.65),
    pilasterMat,
    pilasterCount * 2
  );
  pilasterInst.castShadow = true;
  pilasterInst.receiveShadow = true;

  const uplightInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.32, towerH - 2.0, 0.25),
    uplightMat,
    pilasterCount
  );

  for (let i = 0; i < pilasterCount; i++) {
    const a = -halfAngle + (i / (pilasterCount - 1)) * (halfAngle * 2);
    // Front curved facade pilaster
    dummy.position.set(Math.sin(a) * (outerR + 0.55), towerH * 0.5 + 0.4, Math.cos(a) * (outerR + 0.55));
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    pilasterInst.setMatrixAt(i, dummy.matrix);

    // Warm golden vertical architectural uplight wash along front pilaster!
    dummy.position.set(Math.sin(a) * (outerR + 1.38), towerH * 0.5, Math.cos(a) * (outerR + 1.38));
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    uplightInst.setMatrixAt(i, dummy.matrix);

    // Rear curved facade pilaster
    dummy.position.set(Math.sin(a) * (innerR - 0.5), towerH * 0.5 + 0.4, Math.cos(a) * (innerR - 0.5));
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    pilasterInst.setMatrixAt(pilasterCount + i, dummy.matrix);
  }
  pilasterInst.instanceMatrix.needsUpdate = true;
  uplightInst.instanceMatrix.needsUpdate = true;
  curvedTower.add(pilasterInst, uplightInst);

  // Projecting horizontal limestone floor spandrel bands wrapping the curved front facade
  for (let s = 1; s <= 5; s++) {
    const sy = (s / 6) * towerH;
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(outerR + 0.52, outerR + 0.52, 0.55, 22, 1, true, -halfAngle, halfAngle * 2),
      pilasterMat
    );
    band.position.y = sy;
    curvedTower.add(band);
  }

  // Secondary Stepped Rear Wing (9 storeys, y = 9 .. 31m)
  addShadowMesh(root, new THREE.BoxGeometry(36, 22, 16), limestoneMat, -16, 20, -21);
  addShadowMesh(root, new THREE.BoxGeometry(34, 19.5, 16.4), curvedGlassMat, -16, 19.5, -21, false, false);
  addShadowMesh(root, new THREE.BoxGeometry(37.4, 1.3, 17.4), pilasterMat, -16, 31.4, -21);

  // TURQUOISE OUTDOOR SWIMMING POOL ON SOUTHERN PODIUM TERRACE (+X, +Z!)
  const poolGroup = new THREE.Group();
  poolGroup.position.set(22, 0.05, 25);
  root.add(poolGroup);

  // Travertine pool deck terrace
  addShadowMesh(poolGroup, new THREE.BoxGeometry(28, 0.55, 18), pilasterMat, 0, 0.27, 0);
  // Crisp white coping rim
  addShadowMesh(poolGroup, new THREE.BoxGeometry(19.6, 0.65, 10.6), new THREE.MeshStandardMaterial({ color: '#f3eee4', roughness: 0.6 }), -1.5, 0.34, 0);
  // Shiny turquoise water surface (#2CA8C2)
  const poolWaterMat = new THREE.MeshStandardMaterial({
    color: '#2ca8c2',
    emissive: new THREE.Color('#0d586b'),
    emissiveIntensity: 0.32,
    roughness: 0.08,
    metalness: 0.16,
    envMapIntensity: 2.0,
  });
  emissiveTracks.push({ mat: poolWaterMat, day: 0.12, golden: 0.35, night: 0.95 });
  const water = new THREE.Mesh(new THREE.BoxGeometry(18.0, 0.14, 9.0), poolWaterMat);
  water.position.set(-1.5, 0.66, 0);
  poolGroup.add(water);

  // 8 Sun Loungers + Cream Umbrellas around pool deck
  const loungerMat = new THREE.MeshStandardMaterial({ color: '#f7f4ec', roughness: 0.55 });
  const umbrellaMat = new THREE.MeshStandardMaterial({ color: '#e8dfc9', roughness: 0.65 });
  const poleMat = new THREE.MeshStandardMaterial({ color: '#5c544a', roughness: 0.5 });
  for (let i = 0; i < 6; i++) {
    const lx = -9.0 + i * 3.1;
    addShadowMesh(poolGroup, new THREE.BoxGeometry(1.0, 0.32, 2.2), loungerMat, lx, 0.72, 6.8, true, false);
    if (i % 2 === 0) {
      addShadowMesh(poolGroup, new THREE.CylinderGeometry(0.06, 0.06, 2.3, 5), poleMat, lx + 1.5, 1.7, 7.0, false, false);
      addShadowMesh(poolGroup, new THREE.ConeGeometry(1.5, 0.65, 7), umbrellaMat, lx + 1.5, 2.95, 7.0);
    }
  }

  // Front Stone Monument Sign: "W | WELCOMHOTEL BY ITC HOTELS"
  const signTex = makeSignTexture({
    width: 1024,
    height: 256,
    bg: '#23201d',
    border: '#d8b779',
    borderWidth: 8,
    title: 'WELCOMHOTEL',
    subtitle: 'BY ITC HOTELS · DWARKA',
    textColor: '#f5e7c8',
    subtitleColor: '#d9b574',
    font: '700 66px Georgia, "Times New Roman", serif',
    subFont: '600 28px "Segoe UI", system-ui, sans-serif',
    badge: { text: 'W', bg: '#d9b574', fg: '#1e1b18' },
  });
  const monSignMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissiveMap: signTex,
    emissive: new THREE.Color('#f0cfa0'),
    emissiveIntensity: 0.42,
    roughness: 0.38,
  });
  emissiveTracks.push({ mat: monSignMat, day: 0.05, golden: 0.42, night: 0.88 });

  const monument = new THREE.Group();
  monument.position.set(-16, 0, 35.5);
  addShadowMesh(monument, new THREE.BoxGeometry(12.2, 3.0, 1.1), darkLimestoneMat, 0, 1.5, 0);
  const monFront = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 2.5), monSignMat);
  monFront.position.set(0, 1.55, 0.58);
  monument.add(monFront);
  const monBack = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 2.5), monSignMat);
  monBack.position.set(0, 1.55, -0.58);
  monBack.rotation.y = Math.PI;
  monument.add(monBack);
  root.add(monument);

  // Stylized Royal Palm & Cypress Trees flanking the Porte-Cochère and WELCOMHOTEL Monument Sign!
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#7a6350', roughness: 0.88 });
  const palmLeafMat = new THREE.MeshStandardMaterial({ color: '#2f642c', roughness: 0.78, flatShading: true });
  const cypressMat = new THREE.MeshStandardMaterial({ color: '#244e25', roughness: 0.82, flatShading: true });
  const planterMat = new THREE.MeshStandardMaterial({ color: '#d7c4a5', roughness: 0.8 });

  const addRoyalPalm = (x, z, h = 8.4) => {
    const palm = new THREE.Group();
    palm.position.set(x, 0.04, z);
    addShadowMesh(palm, new THREE.CylinderGeometry(1.1, 1.25, 0.55, 8), planterMat, 0, 0.28, 0);
    addShadowMesh(palm, new THREE.CylinderGeometry(0.18, 0.34, h, 7), trunkMat, 0, h * 0.5 + 0.3, 0);
    // Arching low-poly palm fronds radiating from crown
    const frondGeo = new THREE.ConeGeometry(0.65, 3.4, 4);
    for (let f = 0; f < 7; f++) {
      const fa = (f / 7) * Math.PI * 2;
      const frond = new THREE.Mesh(frondGeo, palmLeafMat);
      frond.position.set(Math.sin(fa) * 1.45, h + 0.35, Math.cos(fa) * 1.45);
      frond.rotation.y = fa;
      frond.rotation.x = 1.18;
      frond.castShadow = true;
      palm.add(frond);
    }
    root.add(palm);
  };

  const addCypress = (x, z, h = 5.6) => {
    const cyp = new THREE.Group();
    cyp.position.set(x, 0.04, z);
    addShadowMesh(cyp, new THREE.CylinderGeometry(0.7, 0.8, 0.5, 6), planterMat, 0, 0.25, 0);
    addShadowMesh(cyp, new THREE.CylinderGeometry(0.1, 0.14, 1.1, 5), trunkMat, 0, 0.8, 0);
    addShadowMesh(cyp, new THREE.ConeGeometry(0.95, h, 7), cypressMat, 0, 1.1 + h * 0.5, 0);
    root.add(cyp);
  };

  // Royal palms framing the grand porte-cochère entrance drive
  addRoyalPalm(-22.5, 25.5, 8.8);
  addRoyalPalm(-24.5, 31.0, 7.6);
  addRoyalPalm(2.8, 25.5, 8.8);
  addRoyalPalm(4.5, 31.0, 7.8);
  addRoyalPalm(-32.0, 35.0, 8.2);
  addRoyalPalm(36.0, 34.0, 8.4);

  // Slender cypress accents flanking the WELCOMHOTEL stone monument sign & entrance apron
  addCypress(-23.6, 35.5, 5.4);
  addCypress(-25.8, 35.5, 4.4);
  addCypress(-8.4, 35.5, 5.4);
  addCypress(-6.2, 35.5, 4.4);
  addCypress(-19.5, 20.5, 6.2);
  addCypress(-0.5, 20.5, 6.2);

  return root;
}

// ---------------------------------------------------------------------------
// 3. PNB CORPORATE OFFICE HQ — PLOT NO. 4
// ---------------------------------------------------------------------------

function buildPNBHeadOffice(cfg, emissiveTracks, animFlags) {
  const root = new THREE.Group();
  root.name = 'PNBCorporateOfficeHQ';
  const [cx, cz] = cfg.center || [-285, 466];
  root.position.set(cx, 0, cz);
  root.rotation.y = -(cfg.angle ?? 0.65);

  const sandstoneMat = new THREE.MeshStandardMaterial({ color: '#d8b48a', roughness: 0.84 });
  const warmSandstoneMat = new THREE.MeshStandardMaterial({ color: '#c49b6e', roughness: 0.86 });
  const graniteMat = new THREE.MeshStandardMaterial({ color: '#272b32', roughness: 0.78 });
  const canopyMetalMat = new THREE.MeshStandardMaterial({ color: '#e4e9ee', metalness: 0.64, roughness: 0.3 });
  const steelTrussMat = new THREE.MeshStandardMaterial({ color: '#39434d', metalness: 0.74, roughness: 0.36 });
  const silverColMat = new THREE.MeshStandardMaterial({ color: '#d9e0e8', metalness: 0.76, roughness: 0.24 });

  // Restrained, reflective corporate blue-green curtain-wall glazing (NO giant glowing yellow wall!)
  const { map: drumMap, emissiveMap: drumEm } = makeCorporateGlassTextures({
    seed: 6421,
    cols: 16,
    rows: 7,
    baseTop: '#1d566c',
    baseBot: '#12394a',
    glowColor: '245, 212, 152',
    litRatio: 0.28,
    repeat: [2, 1],
  });
  const atriumGlassMat = new THREE.MeshStandardMaterial({
    map: drumMap,
    emissiveMap: drumEm,
    color: '#ffffff',
    emissive: new THREE.Color('#e8c88c'),
    emissiveIntensity: 0.22,
    roughness: 0.12,
    metalness: 0.7,
    envMapIntensity: 2.1,
  });

  const { map: scMap, emissiveMap: scEm } = makeCorporateGlassTextures({
    seed: 6429,
    cols: 12,
    rows: 3,
    baseTop: '#184452',
    baseBot: '#102f3a',
    glowColor: '238, 206, 148',
    litRatio: 0.26,
    repeat: [2, 1],
  });
  const skyCourtGlassMat = new THREE.MeshStandardMaterial({
    map: scMap,
    emissiveMap: scEm,
    color: '#ffffff',
    emissive: new THREE.Color('#e6c284'),
    emissiveIntensity: 0.18,
    roughness: 0.14,
    metalness: 0.66,
    envMapIntensity: 1.9,
  });

  const punchWinDarkMat = new THREE.MeshStandardMaterial({
    color: '#182b36',
    roughness: 0.16,
    metalness: 0.62,
    envMapIntensity: 1.6,
  });
  const punchWinLitMat = new THREE.MeshStandardMaterial({
    color: '#223b4a',
    emissive: new THREE.Color('#e2b974'),
    emissiveIntensity: 0.28,
    roughness: 0.18,
    metalness: 0.52,
  });

  emissiveTracks.push(
    { mat: atriumGlassMat, day: 0.02, golden: 0.26, night: 0.62 },
    { mat: skyCourtGlassMat, day: 0.02, golden: 0.22, night: 0.55 },
    { mat: punchWinLitMat, day: 0.0, golden: 0.22, night: 0.58 }
  );

  // Forecourt Granite Plaza & Flanking Lawns (116m x 78m)
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(116, 78),
    new THREE.MeshStandardMaterial({ color: '#3b6730', roughness: 0.92 })
  );
  lawn.rotation.x = -Math.PI * 0.5;
  lawn.position.y = 0.025;
  lawn.receiveShadow = true;
  root.add(lawn);

  const plaza = new THREE.Mesh(
    new THREE.PlaneGeometry(108, 68),
    new THREE.MeshStandardMaterial({ color: '#cbc6bc', roughness: 0.82 })
  );
  plaza.rotation.x = -Math.PI * 0.5;
  plaza.position.y = 0.04;
  plaza.receiveShadow = true;
  root.add(plaza);

  // Dark Granite Ceremonial Podium & Wide Stepped Front Stairs (both +Z hero view & -Z boulevard)
  addShadowMesh(root, new THREE.BoxGeometry(98, 1.5, 44), graniteMat, 0, 0.75, 0);
  for (let s = 0; s < 5; s++) {
    const stepH = 0.3;
    addShadowMesh(root, new THREE.BoxGeometry(38, stepH, 5.2 - s * 0.75), graniteMat, 0, stepH * (s + 0.5), 22.8 + (4 - s) * 0.38);
    addShadowMesh(root, new THREE.BoxGeometry(32, stepH, 4.4 - s * 0.65), graniteMat, 0, stepH * (s + 0.5), -22.8 - (4 - s) * 0.32);
  }

  // TWIN 6-STOREY WARM HONEY-SANDSTONE SIDE WINGS WITH DEEP CARVED HORIZONTAL DOUBLE-HEIGHT SKY-COURTS!
  const darkPunchList = [];
  const litPunchList = [];
  const winRand = mulberry32(4109);
  const skyCourtPiers = [];

  for (const side of [-1, 1]) {
    const wx = side * 31.5;
    // Lower 2-storey honey-sandstone base (y = 1.5 .. 8.8m)
    addShadowMesh(root, new THREE.BoxGeometry(35, 7.3, 38), sandstoneMat, wx, 5.15, 0);
    // Deep carved-out double-height sky-court recess (5.5m inset from facade!) lined with blue-green glass (y = 8.8 .. 15.6m)
    addShadowMesh(root, new THREE.BoxGeometry(24, 6.8, 27), skyCourtGlassMat, wx, 12.2, 0);
    // Recessed shadow soffit/floor deck inside sky-court
    addShadowMesh(root, new THREE.BoxGeometry(34.6, 0.5, 37.6), warmSandstoneMat, wx, 8.95, 0);
    addShadowMesh(root, new THREE.BoxGeometry(34.6, 0.5, 37.6), warmSandstoneMat, wx, 15.45, 0);

    // Corner sandstone shear-walls + slender cylindrical structural piers framing the open sky-court cutout
    for (const cxOff of [-16.2, 16.2]) {
      for (const czOff of [-17.8, 17.8]) {
        addShadowMesh(root, new THREE.BoxGeometry(2.6, 6.8, 2.4), warmSandstoneMat, wx + cxOff, 12.2, czOff);
      }
    }
    for (const cxOff of [-8.0, 0, 8.0]) {
      skyCourtPiers.push([wx + cxOff, 12.2, 17.6], [wx + cxOff, 12.2, -17.6]);
    }
    const outerX = wx + side * 16.6;
    for (const czOff of [-8.8, 0, 8.8]) {
      skyCourtPiers.push([outerX, 12.2, czOff]);
    }

    // Upper 2-storey honey-sandstone wing bridging cleanly over sky-court (y = 15.6 .. 22.4m)
    addShadowMesh(root, new THREE.BoxGeometry(35, 6.8, 38), sandstoneMat, wx, 19.0, 0);
    // Projecting sandstone parapet & stone coping
    addShadowMesh(root, new THREE.BoxGeometry(36.0, 0.75, 39.0), warmSandstoneMat, wx, 22.5, 0);

    // Crisp recessed rectangular punch windows (split into dark unlit & subtle warm lit batches!)
    for (const zFace of [-19.08, 19.08]) {
      for (const rowY of [4.2, 7.1, 17.8, 20.6]) {
        for (let c = 0; c < 6; c++) {
          const px = wx - 13.5 + c * 5.4;
          const target = winRand() < 0.3 ? litPunchList : darkPunchList;
          target.push([px, rowY, zFace, 0]);
        }
      }
    }
    const xFace = wx + side * 17.58;
    for (const rowY of [4.2, 7.1, 17.8, 20.6]) {
      for (let c = 0; c < 6; c++) {
        const pz = -14.0 + c * 5.6;
        const target = winRand() < 0.3 ? litPunchList : darkPunchList;
        target.push([xFace, rowY, pz, Math.PI * 0.5]);
      }
    }
  }

  const dummy = new THREE.Object3D();
  // Instanced slender cylindrical sky-court piers
  const scPierInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.42, 0.45, 6.8, 8),
    silverColMat,
    skyCourtPiers.length
  );
  scPierInst.castShadow = true;
  skyCourtPiers.forEach(([x, y, z], idx) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    scPierInst.setMatrixAt(idx, dummy.matrix);
  });
  scPierInst.instanceMatrix.needsUpdate = true;
  root.add(scPierInst);

  // Instanced punch windows (dark reflective + restrained warm lit)
  const punchGeo = new THREE.BoxGeometry(2.6, 1.85, 0.35);
  const addPunchBatch = (list, mat) => {
    if (!list.length) return;
    const inst = new THREE.InstancedMesh(punchGeo, mat, list.length);
    list.forEach(([px, py, pz, ry], idx) => {
      dummy.position.set(px, py, pz);
      dummy.rotation.set(0, ry, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    root.add(inst);
  };
  addPunchBatch(darkPunchList, punchWinDarkMat);
  addPunchBatch(litPunchList, punchWinLitMat);

  // OPEN DRAMATIC CENTRAL ATRIUM WITH FULL-HEIGHT CURVED BLUE-GLASS CYLINDRICAL CORE DRUM!
  addShadowMesh(root, new THREE.CylinderGeometry(12.2, 12.2, 23.2, 24), atriumGlassMat, 0, 13.1, 0);
  // Sleek circular silver-aluminum floor rings around the curved glass drum
  for (let f = 1; f <= 6; f++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(12.34, 0.15, 6, 28), silverColMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 1.6 + f * 3.45;
    root.add(ring);
  }
  const mullionInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.16, 23.2, 0.26),
    silverColMat,
    20
  );
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    dummy.position.set(Math.sin(a) * 12.34, 13.1, Math.cos(a) * 12.34);
    dummy.rotation.set(0, a, 0);
    dummy.updateMatrix();
    mullionInst.setMatrixAt(i, dummy.matrix);
  }
  mullionInst.instanceMatrix.needsUpdate = true;
  root.add(mullionInst);

  // 3-TIER CANTILEVERED OPEN STEEL-TRUSS SUN-CANOPY ROOF (Raised central canopy + twin lower wing canopies!)
  const trussTransforms = [];
  const fasciaTransforms = [];
  const addOpenTrussCanopyTier = (cxOff, yLevel, w, d) => {
    // Crisp open perimeter steel fascia beams (open sky-truss frame, NOT heavy solid slab!)
    const fH = 0.72;
    const fT = 0.9;
    fasciaTransforms.push(
      { x: cxOff, y: yLevel + 0.55, z: d * 0.5, sx: w, sy: fH, sz: fT },
      { x: cxOff, y: yLevel + 0.55, z: -d * 0.5, sx: w, sy: fH, sz: fT },
      { x: cxOff - w * 0.5, y: yLevel + 0.55, z: 0, sx: fT, sy: fH, sz: d },
      { x: cxOff + w * 0.5, y: yLevel + 0.55, z: 0, sx: fT, sy: fH, sz: d }
    );
    // Thin sleek central sun-shade canopy louver deck inset above lattice
    addShadowMesh(root, new THREE.BoxGeometry(w * 0.88, 0.22, d * 0.88), canopyMetalMat, cxOff, yLevel + 0.92, 0);

    // Visible open dark-steel space-frame lattice ribs underneath!
    const ribCountX = Math.max(5, Math.round(w / 5.2));
    const ribCountZ = Math.max(5, Math.round(d / 5.5));
    for (let i = 0; i <= ribCountX; i++) {
      const rx = cxOff - w * 0.48 + (i / ribCountX) * (w * 0.96);
      trussTransforms.push({ x: rx, y: yLevel, z: 0, sx: 0.26, sy: 0.95, sz: d * 0.98 });
    }
    for (let j = 0; j <= ribCountZ; j++) {
      const rz = -d * 0.48 + (j / ribCountZ) * (d * 0.96);
      trussTransforms.push({ x: cxOff, y: yLevel, z: rz, sx: w * 0.98, sy: 0.75, sz: 0.26 });
    }
  };

  // Raised central atrium canopy (y = 29.0m, soaring cleanly above glass drum!) + twin lower wing canopies (y = 26.0m)
  addOpenTrussCanopyTier(0, 29.0, 36, 56);
  addOpenTrussCanopyTier(-34.5, 26.0, 40, 48);
  addOpenTrussCanopyTier(34.5, 26.0, 40, 48);

  const trussInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steelTrussMat, trussTransforms.length);
  trussTransforms.forEach((tr, idx) => {
    dummy.position.set(tr.x, tr.y, tr.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(tr.sx, tr.sy, tr.sz);
    dummy.updateMatrix();
    trussInst.setMatrixAt(idx, dummy.matrix);
  });
  trussInst.instanceMatrix.needsUpdate = true;

  const fasciaInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), canopyMetalMat, fasciaTransforms.length);
  fasciaInst.castShadow = true;
  fasciaTransforms.forEach((f, idx) => {
    dummy.position.set(f.x, f.y, f.z);
    dummy.scale.set(f.sx, f.sy, f.sz);
    dummy.updateMatrix();
    fasciaInst.setMatrixAt(idx, dummy.matrix);
  });
  dummy.scale.setScalar(1);
  fasciaInst.instanceMatrix.needsUpdate = true;
  root.add(trussInst, fasciaInst);

  // 4 PAIRS OF TALL SLENDER SILVER-WHITE STRUCTURAL STEEL MEGA-COLUMNS RISING ABOVE THE ROOF!
  const colPositions = [
    // 4 flanking pairs framing the open central atrium (rising cleanly to y = 29.0m!)
    [-15.2, 22.8, 29.0], [-13.2, 22.8, 29.0],
    [13.2, 22.8, 29.0], [15.2, 22.8, 29.0],
    [-15.2, -22.8, 29.0], [-13.2, -22.8, 29.0],
    [13.2, -22.8, 29.0], [15.2, -22.8, 29.0],
    // Outer side-wing cantilevered canopy columns (rising to y = 26.0m)
    [-51.0, 21.0, 26.0], [-51.0, -21.0, 26.0],
    [51.0, 21.0, 26.0], [51.0, -21.0, 26.0],
  ];
  const colInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.48, 0.56, 1, 10),
    silverColMat,
    colPositions.length
  );
  colInst.castShadow = true;
  colPositions.forEach(([x, z, h], idx) => {
    dummy.position.set(x, h * 0.5, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    colInst.setMatrixAt(idx, dummy.matrix);
  });
  dummy.scale.setScalar(1);
  colInst.instanceMatrix.needsUpdate = true;
  root.add(colInst);

  // ICONIC FRONT HORIZONTAL CANOPY FASCIA: "पंजाब नैशनल बैंक  •  punjab national bank" + Maroon/Gold PNB Emblem!
  const pnbSignTex = makeSignTexture({
    width: 1024,
    height: 192,
    bg: '#7d0a24',
    border: '#e6b83e',
    borderWidth: 6,
    title: 'पंजाब नैशनल बैंक  •  punjab national bank',
    subtitle: 'CORPORATE OFFICE · PLOT 4, SECTOR 10 DWARKA',
    textColor: '#ffda6b',
    subtitleColor: '#f5efe6',
    font: '800 44px "Noto Sans Devanagari", "Segoe UI", system-ui, sans-serif',
    subFont: '600 24px "Segoe UI", system-ui, sans-serif',
    badge: { text: 'pnb', bg: '#f4c430', fg: '#7d0a24' },
  });
  const pnbSignMat = new THREE.MeshStandardMaterial({
    map: pnbSignTex,
    emissiveMap: pnbSignTex,
    emissive: new THREE.Color('#f2d6a2'),
    emissiveIntensity: 0.42,
    roughness: 0.38,
  });
  emissiveTracks.push({ mat: pnbSignMat, day: 0.06, golden: 0.42, night: 0.9 });

  for (const dir of [1, -1]) {
    // Sleek cantilevered entrance porch slab over the dark granite ceremonial stairs
    addShadowMesh(root, new THREE.BoxGeometry(26, 0.65, 8.2), canopyMetalMat, 0, 6.2, dir * 19.2);
    addShadowMesh(
      root,
      new THREE.BoxGeometry(24.6, 2.55, 0.5),
      new THREE.MeshStandardMaterial({ color: '#7d0a24', roughness: 0.55 }),
      0,
      7.75,
      dir * 23.1
    );
    const signPlane = new THREE.Mesh(new THREE.PlaneGeometry(24.0, 2.35), pnbSignMat);
    signPlane.position.set(0, 7.75, dir * 23.38);
    if (dir < 0) signPlane.rotation.y = Math.PI;
    root.add(signPlane);
  }

  // Tall Ceremonial Indian National Flag out front (+Z forecourt)
  const flag = createWavingFlag({
    poleHeight: 24,
    flagWidth: 5.8,
    flagHeight: 3.6,
    type: 'india',
    animFlags,
    phase: 0.4,
  });
  flag.position.set(24, 0.04, 31.5);
  root.add(flag);

  return root;
}

// ---------------------------------------------------------------------------
// 4. DWARKA DISTRICT COURT COMPLEX
// ---------------------------------------------------------------------------

function buildDistrictCourt(cfg, emissiveTracks, animFlags) {
  const root = new THREE.Group();
  root.name = 'DwarkaDistrictCourtComplex';
  const [cx, cz] = cfg.center || [168, 378];
  root.position.set(cx, 0, cz);
  root.rotation.y = -(cfg.angle ?? 0.65);

  const creamMat = new THREE.MeshStandardMaterial({ color: '#eae2d6', roughness: 0.84 });
  const sandstoneTrimMat = new THREE.MeshStandardMaterial({ color: '#d4c3aa', roughness: 0.85 });
  const rotundaConcreteMat = new THREE.MeshStandardMaterial({ color: '#d9cbb5', roughness: 0.86 });
  const rotundaRibMat = new THREE.MeshStandardMaterial({ color: '#c4b49a', roughness: 0.88 });
  const agraSandstoneMat = new THREE.MeshStandardMaterial({ color: '#9e3c2f', roughness: 0.85 });
  const colonnadeShadowMat = new THREE.MeshStandardMaterial({ color: '#1f2328', roughness: 0.9 });
  const terracottaPotMat = new THREE.MeshStandardMaterial({ color: '#a84e3d', roughness: 0.82 });

  const { map: courtWinMap, emissiveMap: courtWinEm } = makeCourtWindowTextures();
  const recessedVoidMat = new THREE.MeshStandardMaterial({
    map: courtWinMap,
    emissiveMap: courtWinEm,
    color: '#ffffff',
    emissive: new THREE.Color('#e8be78'),
    emissiveIntensity: 0.14,
    roughness: 0.68,
  });
  const stairGlassMat = new THREE.MeshStandardMaterial({
    color: '#203647',
    emissive: new THREE.Color('#e0b978'),
    emissiveIntensity: 0.18,
    roughness: 0.16,
    metalness: 0.62,
    envMapIntensity: 1.8,
  });
  const skylightLanternMat = new THREE.MeshStandardMaterial({
    color: '#5a7284',
    emissive: new THREE.Color('#c9d8e4'),
    emissiveIntensity: 0.12,
    roughness: 0.18,
    metalness: 0.58,
    envMapIntensity: 1.9,
  });
  // Dignified judicial night lighting (~65% reduced with varied floor/window bands!)
  emissiveTracks.push(
    { mat: recessedVoidMat, day: 0.0, golden: 0.14, night: 0.35 },
    { mat: stairGlassMat, day: 0.02, golden: 0.18, night: 0.45 },
    { mat: skylightLanternMat, day: 0.0, golden: 0.12, night: 0.32 }
  );

  // Grounds & Approach Forecourt (122m x 94m)
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(122, 94),
    new THREE.MeshStandardMaterial({ color: '#3b6730', roughness: 0.92 })
  );
  lawn.rotation.x = -Math.PI * 0.5;
  lawn.position.y = 0.025;
  lawn.receiveShadow = true;
  root.add(lawn);

  const forecourt = new THREE.Mesh(
    new THREE.PlaneGeometry(112, 82),
    new THREE.MeshStandardMaterial({ color: '#c4bfb6', roughness: 0.86 })
  );
  forecourt.rotation.x = -Math.PI * 0.5;
  forecourt.position.y = 0.04;
  forecourt.receiveShadow = true;
  root.add(forecourt);

  // Inner courtyard lawns
  for (const lx of [-20, 20]) {
    const innerLawn = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 34),
      new THREE.MeshStandardMaterial({ color: '#3f7333', roughness: 0.9 })
    );
    innerLawn.rotation.x = -Math.PI * 0.5;
    innerLawn.position.set(lx, 0.06, -4);
    root.add(innerLawn);
  }

  // 7-Storey (27.5m), 4-Wing Interconnected Judicial Courtyard Complex
  const h = cfg.height || 27.5;
  const floors = 7;
  const floorH = h / floors;

  const addWingBlock = (x, z, w, d) => {
    // Inner dark recessed veranda & varied window core
    addShadowMesh(root, new THREE.BoxGeometry(w - 2.4, h - 1.2, d - 2.4), recessedVoidMat, x, h * 0.5, z);
    // Projecting horizontal floor slabs (real 3D deep veranda shadow bands!)
    for (let f = 0; f <= floors; f++) {
      const fy = f === 0 ? 0.5 : f * floorH;
      const slabH = f === 0 ? 1.0 : f === floors ? 1.3 : 0.65;
      addShadowMesh(
        root,
        new THREE.BoxGeometry(w, slabH, d),
        f === floors ? sandstoneTrimMat : creamMat,
        x,
        fy,
        z
      );
    }
  };

  addWingBlock(0, 24, 96, 16);
  addWingBlock(0, -32, 96, 16);
  addWingBlock(-40, -4, 16, 44);
  addWingBlock(40, -4, 16, 44);
  addWingBlock(0, -4, 14, 44);

  // Rhythmic 3D Vertical Cream Facade Piers along all exterior bays (InstancedMesh!)
  const pierCoords = [];
  for (let i = 0; i <= 16; i++) {
    const px = -46 + (i / 16) * 92;
    pierCoords.push([px, 31.6], [px, -39.6]);
  }
  for (let j = 0; j <= 10; j++) {
    const pz = -38 + (j / 10) * 68;
    pierCoords.push([-47.6, pz], [47.6, pz]);
  }
  const courtPiers = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.95, h, 1.05),
    creamMat,
    pierCoords.length
  );
  courtPiers.castShadow = true;
  courtPiers.receiveShadow = true;
  const dummy = new THREE.Object3D();
  pierCoords.forEach(([px, pz], idx) => {
    dummy.position.set(px, h * 0.5, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    courtPiers.setMatrixAt(idx, dummy.matrix);
  });
  courtPiers.instanceMatrix.needsUpdate = true;
  root.add(courtPiers);

  // Tall Dark Vertical Stairwell Glass Strips at wing junctions & corners
  const stairLocations = [
    [-28, 32.1], [28, 32.1], [-28, -40.1], [28, -40.1],
    [-48.1, -4], [48.1, -4],
  ];
  for (const [sx, sz] of stairLocations) {
    const isSide = Math.abs(sx) > 45;
    addShadowMesh(
      root,
      new THREE.BoxGeometry(isSide ? 1.2 : 4.2, h + 1.2, isSide ? 4.2 : 1.2),
      stairGlassMat,
      sx,
      h * 0.5 + 0.4,
      sz
    );
  }

  // TWO AUTHENTIC MUTED WARM CREAM/SANDSTONE CONCRETE ROTUNDAS WITH RIBBED DOMES & COOL-GREY SKYLIGHT LANTERNS!
  for (const rx of [-20, 20]) {
    const rot = new THREE.Group();
    rot.position.set(rx, 0, -4);
    // 12-sided fluted warm cream/sandstone drum
    addShadowMesh(rot, new THREE.CylinderGeometry(10.8, 11.4, h + 1.8, 12), rotundaConcreteMat, 0, (h + 1.8) * 0.5, 0);
    // Clerestory glass ribbon
    addShadowMesh(rot, new THREE.CylinderGeometry(11.0, 11.0, 2.2, 12), stairGlassMat, 0, h - 1.2, 0, false, false);
    // Projecting sandstone cornice ring
    addShadowMesh(rot, new THREE.CylinderGeometry(11.9, 11.6, 1.15, 12), sandstoneTrimMat, 0, h + 2.0, 0);
    // Authentic muted warm cream/sandstone shallow concrete dome (NOT bright red!)
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(10.6, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.44),
      rotundaConcreteMat
    );
    dome.position.y = h + 2.2;
    dome.scale.y = 0.44;
    dome.castShadow = true;
    dome.receiveShadow = true;
    rot.add(dome);
    // Subtle concrete radial dome ribs
    for (let rb = 0; rb < 12; rb++) {
      const a = (rb / 12) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.TorusGeometry(10.62, 0.16, 4, 8, Math.PI * 0.44), rotundaRibMat);
      rib.position.y = h + 2.2;
      rib.rotation.y = a;
      rib.scale.set(1, 0.44, 1);
      rot.add(rib);
    }
    // Cool-grey glazed skylight lantern crown on top of dome
    addShadowMesh(rot, new THREE.CylinderGeometry(2.5, 2.8, 1.35, 12), skylightLanternMat, 0, h + 6.9, 0);
    addShadowMesh(rot, new THREE.CylinderGeometry(2.9, 2.6, 0.35, 12), rotundaRibMat, 0, h + 7.65, 0);
    const lanternCap = new THREE.Mesh(
      new THREE.SphereGeometry(2.55, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45),
      skylightLanternMat
    );
    lanternCap.position.y = h + 7.7;
    lanternCap.scale.y = 0.45;
    rot.add(lanternCap);
    root.add(rot);
  }

  // WEATHERED AGRA RED SANDSTONE (#9E3C2F) GROUND PLINTH WITH RECESSED DARK COLONNADE ENTRANCE BAYS!
  // Upper fascia band of the Agra sandstone plinth (y = 4.6 .. 7.8m)
  addShadowMesh(root, new THREE.BoxGeometry(96.8, 3.2, 2.2), agraSandstoneMat, 0, 6.2, 32.1);
  // Dark recessed colonnade shadow backdrop behind ground-floor entrance bays (y = 0 .. 4.6m)
  addShadowMesh(root, new THREE.BoxGeometry(94.4, 4.6, 1.4), colonnadeShadowMat, 0, 2.3, 31.3, false, false);
  // Rhythmic projecting Agra sandstone ground colonnade piers creating deep recessed bays!
  const baseColCoords = [];
  for (let i = 0; i <= 14; i++) {
    baseColCoords.push(-46.5 + (i / 14) * 93);
  }
  const baseColInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1.55, 4.8, 1.9),
    agraSandstoneMat,
    baseColCoords.length
  );
  baseColInst.castShadow = true;
  baseColInst.receiveShadow = true;
  baseColCoords.forEach((bx, idx) => {
    dummy.position.set(bx, 2.4, 32.3);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    baseColInst.setMatrixAt(idx, dummy.matrix);
  });
  baseColInst.instanceMatrix.needsUpdate = true;
  root.add(baseColInst);

  // Central projecting civic entrance portico in weathered Agra red sandstone
  addShadowMesh(root, new THREE.BoxGeometry(34, 3.4, 5.4), agraSandstoneMat, 0, 6.5, 34.4);
  for (const px of [-15.8, -8.5, 8.5, 15.8]) {
    addShadowMesh(root, new THREE.BoxGeometry(2.1, 5.0, 2.2), agraSandstoneMat, px, 2.5, 35.8);
  }
  addShadowMesh(root, new THREE.BoxGeometry(26, 4.8, 2.4), colonnadeShadowMat, 0, 2.4, 33.4, false, false);
  addShadowMesh(root, new THREE.BoxGeometry(22, 4.2, 0.8), stairGlassMat, 0, 2.2, 32.4, false, false);
  // Wide approach steps
  addShadowMesh(root, new THREE.BoxGeometry(28, 0.7, 3.8), sandstoneTrimMat, 0, 0.35, 37.9);

  const courtSignTex = makeSignTexture({
    width: 1024,
    height: 192,
    bg: '#9e3c2f',
    border: '#e5d4c0',
    borderWidth: 6,
    title: 'DISTRICT COURT DWARKA',
    subtitle: 'SOUTH WEST DISTRICT · NEW DELHI',
    textColor: '#ffffff',
    subtitleColor: '#f0dfd0',
    font: '800 62px "Segoe UI", system-ui, sans-serif',
    subFont: '600 28px "Segoe UI", system-ui, sans-serif',
  });
  const courtSignMat = new THREE.MeshStandardMaterial({
    map: courtSignTex,
    emissiveMap: courtSignTex,
    emissive: new THREE.Color('#f0dfc8'),
    emissiveIntensity: 0.3,
    roughness: 0.45,
  });
  emissiveTracks.push({ mat: courtSignMat, day: 0.04, golden: 0.3, night: 0.7 });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(26, 3.4), courtSignMat);
  signMesh.position.set(0, 6.5, 37.14);
  root.add(signMesh);

  // Black Iron Perimeter Security Fence over Low Sandstone Wall
  root.add(
    createPerimeterWall(118, 90, 1.05, sandstoneTrimMat, [{ side: 'south', center: 0, width: 18 }])
  );
  const fenceIronMat = new THREE.MeshStandardMaterial({ color: '#202428', metalness: 0.75, roughness: 0.4 });
  const fenceTopBarFrontL = new THREE.Mesh(new THREE.BoxGeometry(50, 0.14, 0.14), fenceIronMat);
  fenceTopBarFrontL.position.set(-34, 2.3, 45);
  const fenceTopBarFrontR = new THREE.Mesh(new THREE.BoxGeometry(50, 0.14, 0.14), fenceIronMat);
  fenceTopBarFrontR.position.set(34, 2.3, 45);
  root.add(fenceTopBarFrontL, fenceTopBarFrontR);

  // Instanced Iron Pickets along front fence + Rows of Red Terracotta Potted Planters!
  const picketCount = 48;
  const picketInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 1.35, 0.1), fenceIronMat, picketCount);
  let pIdx = 0;
  for (let i = 0; i < 24; i++) {
    const xL = -58 + i * 2.05;
    dummy.position.set(xL, 1.68, 45);
    dummy.updateMatrix();
    picketInst.setMatrixAt(pIdx++, dummy.matrix);
    const xR = 10 + i * 2.05;
    dummy.position.set(xR, 1.68, 45);
    dummy.updateMatrix();
    picketInst.setMatrixAt(pIdx++, dummy.matrix);
  }
  picketInst.instanceMatrix.needsUpdate = true;
  root.add(picketInst);

  // 20 Red Terracotta Potted Planters lining the front approach road
  const potInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.55, 0.38, 0.78, 8),
    terracottaPotMat,
    20
  );
  const shrubInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(0.62, 0),
    new THREE.MeshStandardMaterial({ color: '#396f32', roughness: 0.85, flatShading: true }),
    20
  );
  let potIdx = 0;
  for (let i = 0; i < 10; i++) {
    const px = -42 + i * 9.3;
    for (const pz of [39.8, 43.2]) {
      dummy.position.set(px, 0.42, pz);
      dummy.updateMatrix();
      potInst.setMatrixAt(potIdx, dummy.matrix);
      dummy.position.set(px, 1.1, pz);
      dummy.updateMatrix();
      shrubInst.setMatrixAt(potIdx, dummy.matrix);
      potIdx++;
    }
  }
  potInst.instanceMatrix.needsUpdate = true;
  shrubInst.instanceMatrix.needsUpdate = true;
  root.add(potInst, shrubInst);

  // Tall Ceremonial Indian National Flag
  const flag = createWavingFlag({
    poleHeight: 22,
    flagWidth: 5.4,
    flagHeight: 3.4,
    type: 'india',
    animFlags,
    phase: 1.8,
  });
  flag.position.set(-16, 0.04, 41.5);
  root.add(flag);

  return root;
}

// ---------------------------------------------------------------------------
// 5. MAX SUPER SPECIALITY HOSPITAL — PLOT NO. 1
// ---------------------------------------------------------------------------

function buildMaxHospital(cfg, emissiveTracks) {
  const root = new THREE.Group();
  root.name = 'MaxSuperSpecialityHospital';
  const [cx, cz] = cfg.center || [-555, 224];
  root.position.set(cx, 0, cz);
  root.rotation.y = -(cfg.angle ?? 0.65);

  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f2f0ec', roughness: 0.66 });
  const sandstoneSpineMat = new THREE.MeshStandardMaterial({ color: '#cbb59c', roughness: 0.78 });
  const slateTrimMat = new THREE.MeshStandardMaterial({ color: '#454e58', roughness: 0.72 });

  const { map: hospMap, emissiveMap: hospEm } = makeCorporateGlassTextures({
    seed: 7193,
    cols: 16,
    rows: 10,
    baseTop: '#244a63',
    baseBot: '#183447',
    glowColor: '220, 238, 255',
    litRatio: 0.36,
    repeat: [2, 1],
  });
  const slateGlassMat = new THREE.MeshStandardMaterial({
    map: hospMap,
    emissiveMap: hospEm,
    color: '#ffffff',
    emissive: new THREE.Color('#cfe6ff'),
    emissiveIntensity: 0.22,
    roughness: 0.14,
    metalness: 0.68,
    envMapIntensity: 2.0,
  });
  const canopyGlowMat = new THREE.MeshStandardMaterial({
    color: '#f2f8ff',
    emissive: new THREE.Color('#cfe8ff'),
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  const spineGlassMat = new THREE.MeshStandardMaterial({
    color: '#1c3e54',
    emissive: new THREE.Color('#c8e4ff'),
    emissiveIntensity: 0.18,
    roughness: 0.14,
    metalness: 0.7,
    envMapIntensity: 2.0,
  });

  emissiveTracks.push(
    { mat: slateGlassMat, day: 0.02, golden: 0.24, night: 0.68 },
    { mat: spineGlassMat, day: 0.02, golden: 0.22, night: 0.58 },
    { mat: canopyGlowMat, day: 0.08, golden: 0.4, night: 0.9 }
  );

  // Hospital Campus Apron (96m x 68m)
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(96, 68),
    new THREE.MeshStandardMaterial({ color: '#3b6730', roughness: 0.92 })
  );
  lawn.rotation.x = -Math.PI * 0.5;
  lawn.position.y = 0.025;
  lawn.receiveShadow = true;
  root.add(lawn);

  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(88, 60),
    new THREE.MeshStandardMaterial({ color: '#cac7c0', roughness: 0.85 })
  );
  apron.rotation.x = -Math.PI * 0.5;
  apron.position.y = 0.04;
  apron.receiveShadow = true;
  root.add(apron);

  // Sleek Sculpted Twin-Wing White & Slate-Glass Hospital Tower (matching max_hospital.jpg!)
  const buildHospitalWing = (x, z, w, d, storeys, floorH) => {
    const totalH = storeys * floorH;
    // Recessed cool slate-glass curtain core
    addShadowMesh(root, new THREE.BoxGeometry(w - 0.6, totalH - 1.2, d - 0.6), slateGlassMat, x, totalH * 0.5, z);
    // Crisp continuous horizontal white floor fascia ribbons
    for (let f = 0; f <= storeys; f++) {
      const fy = f === 0 ? 1.1 : f * floorH;
      const bandH = f === 0 ? 2.2 : f === storeys ? 1.6 : 1.32;
      addShadowMesh(root, new THREE.BoxGeometry(w + 0.5, bandH, d + 0.5), whiteMat, x, fy, z);
    }
    // Crisp solid white end-wall architectural cheeks framing the horizontal ribbon glass
    addShadowMesh(root, new THREE.BoxGeometry(2.2, totalH + 0.4, d + 0.7), whiteMat, x - w * 0.5 + 0.9, totalH * 0.5, z);
    addShadowMesh(root, new THREE.BoxGeometry(2.2, totalH + 0.4, d + 0.7), whiteMat, x + w * 0.5 - 0.9, totalH * 0.5, z);
  };

  // East 10-storey primary inpatient wing (34m tall)
  buildHospitalWing(14, -10, 46, 22, 10, 3.4);
  // West 9-storey stepped twin wing (30.6m tall)
  buildHospitalWing(-24, 4, 28, 34, 9, 3.4);

  // Iconic Vertical Warm-Sandstone Central Spine anchoring the twin wings (36.8m tall)
  addShadowMesh(root, new THREE.BoxGeometry(11.6, 36.8, 25.5), sandstoneSpineMat, -9.5, 18.4, -7.5);
  // Sleek vertical slate-glass elevator atrium slit down the sandstone spine
  addShadowMesh(root, new THREE.BoxGeometry(3.4, 34.0, 26.1), spineGlassMat, -9.5, 18.2, -7.5, false, false);
  addShadowMesh(root, new THREE.BoxGeometry(12.4, 0.9, 26.2), slateTrimMat, -9.5, 37.1, -7.5);

  // Clean rooftop mechanical screen & parapet crown
  addShadowMesh(root, new THREE.BoxGeometry(24, 2.2, 9.5), whiteMat, 14, 35.4, -11);

  // Curved White Ambulance & Main Entrance Canopy over Glazed Arrival Lobby
  const ambCanopy = new THREE.Group();
  ambCanopy.position.set(10, 0, 6.5);
  addShadowMesh(ambCanopy, new THREE.BoxGeometry(18, 5.2, 2.2), spineGlassMat, 0, 2.6, -5.2, false, false);
  const curveRoof = new THREE.Mesh(
    new THREE.CylinderGeometry(11.8, 11.8, 0.9, 18, 1, false, -Math.PI * 0.42, Math.PI * 0.84),
    whiteMat
  );
  curveRoof.position.set(0, 5.6, -2.5);
  curveRoof.scale.set(1.28, 1, 0.72);
  curveRoof.castShadow = true;
  ambCanopy.add(curveRoof);
  addShadowMesh(ambCanopy, new THREE.BoxGeometry(15.5, 0.2, 5.2), canopyGlowMat, 0, 5.08, 0.2, false, false);
  for (const sx of [-8.0, 8.0]) {
    addShadowMesh(ambCanopy, new THREE.CylinderGeometry(0.42, 0.48, 5.4, 8), whiteMat, sx, 2.7, 3.8);
  }
  root.add(ambCanopy);

  // Clean Rooftop "MAX" Parapet Logo mounted flush atop the main roof crown (zero floating box!)
  const maxParapetTex = makeSignTexture({
    width: 1024,
    height: 192,
    bg: '#0c478a',
    border: '#7ec4ff',
    borderWidth: 5,
    title: 'MAX  HEALTHCARE',
    subtitle: 'SUPER SPECIALITY HOSPITAL · DWARKA',
    textColor: '#ffffff',
    subtitleColor: '#d0e9ff',
    font: '900 78px "Segoe UI", system-ui, sans-serif',
    subFont: '700 24px "Segoe UI", system-ui, sans-serif',
  });
  const maxParapetMat = new THREE.MeshStandardMaterial({
    map: maxParapetTex,
    emissiveMap: maxParapetTex,
    emissive: new THREE.Color('#c2e4ff'),
    emissiveIntensity: 0.45,
    roughness: 0.28,
  });
  emissiveTracks.push({ mat: maxParapetMat, day: 0.12, golden: 0.5, night: 1.15 });

  // Flush rooftop parapet sign frieze facing South (+Z) and East (+X toward Mela)
  addShadowMesh(root, new THREE.BoxGeometry(22.0, 3.0, 0.7), new THREE.MeshStandardMaterial({ color: '#0c478a', roughness: 0.45 }), 16, 36.1, 0.9);
  const southLogo = new THREE.Mesh(new THREE.PlaneGeometry(21.4, 2.7), maxParapetMat);
  southLogo.position.set(16, 36.1, 1.3);
  root.add(southLogo);

  addShadowMesh(root, new THREE.BoxGeometry(0.7, 3.0, 16.0), new THREE.MeshStandardMaterial({ color: '#0c478a', roughness: 0.45 }), 37.1, 36.1, -10);
  const eastLogo = new THREE.Mesh(new THREE.PlaneGeometry(15.4, 2.7), maxParapetMat);
  eastLogo.position.set(37.5, 36.1, -10);
  eastLogo.rotation.y = Math.PI * 0.5;
  root.add(eastLogo);

  return root;
}

// ---------------------------------------------------------------------------
// 6. GOLOK DHAM (RADHA GOVIND MANDIR)
// ---------------------------------------------------------------------------

function buildGolokDham(cfg, emissiveTracks, animFlags) {
  const root = new THREE.Group();
  root.name = 'GolokDhamMandir';
  const [cx, cz] = cfg.center || [-60.6, -213.8];
  root.position.set(cx, 0, cz);
  root.rotation.y = -(cfg.angle ?? 0.65);

  const skyBlueMat = new THREE.MeshStandardMaterial({ color: '#b7d8ea', roughness: 0.72 });
  const whiteMarbleMat = new THREE.MeshStandardMaterial({ color: '#f6f3eb', roughness: 0.55 });
  const sandstoneMat = new THREE.MeshStandardMaterial({ color: '#d49a74', roughness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({ color: '#f4c430', metalness: 0.82, roughness: 0.24 });
  const warmUplightMat = new THREE.MeshStandardMaterial({
    color: '#ffe099',
    emissive: new THREE.Color('#ffaf38'),
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  emissiveTracks.push({ mat: warmUplightMat, day: 0.08, golden: 1.05, night: 2.35 });

  // Paved Sandstone Temple Courtyard (36m x 32m)
  const courtyard = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 32),
    new THREE.MeshStandardMaterial({ color: '#d6bca2', roughness: 0.86 })
  );
  courtyard.rotation.x = -Math.PI * 0.5;
  courtyard.position.y = 0.035;
  courtyard.receiveShadow = true;
  root.add(courtyard);

  // Low Decorative Sky-Blue & White Perimeter Wall with Southeast Gateway
  root.add(
    createPerimeterWall(34, 30, 1.45, skyBlueMat, [
      { side: 'east', center: 0, width: 7.5 },
      { side: 'south', center: 0, width: 7.5 },
    ])
  );

  // Raised Temple Plinth + Pale Sky-Blue & White Pavilion Hall
  addShadowMesh(root, new THREE.BoxGeometry(21.5, 1.2, 19.5), sandstoneMat, -1.5, 0.6, -1.5);
  addShadowMesh(root, new THREE.BoxGeometry(19.5, 6.8, 17.5), skyBlueMat, -1.5, 4.6, -1.5);
  // White marble corner pilasters & cornice band
  addShadowMesh(root, new THREE.BoxGeometry(20.4, 0.95, 18.4), whiteMarbleMat, -1.5, 8.2, -1.5);
  for (const sx of [-11.1, 8.1]) {
    for (const sz of [-10.1, 7.1]) {
      addShadowMesh(root, new THREE.BoxGeometry(1.1, 7.2, 1.1), whiteMarbleMat, sx, 4.6, sz);
    }
  }

  // Stepped Sandstone Mandap Entrance Porch (facing SE / +X & +Z toward camera [-12, 24, -142]!)
  const mandap = new THREE.Group();
  mandap.position.set(10.6, 0, -1.5);
  addShadowMesh(mandap, new THREE.BoxGeometry(5.2, 1.2, 9.6), sandstoneMat, 0, 0.6, 0);
  // Prayer steps
  for (let s = 0; s < 4; s++) {
    addShadowMesh(mandap, new THREE.BoxGeometry(1.0, 0.3, 8.2 - s * 0.4), sandstoneMat, 2.8 + s * 0.55, 0.15 + (3 - s) * 0.25, 0);
  }
  // Sculpted mandap pillars + roof canopy
  for (const pz of [-3.6, -1.2, 1.2, 3.6]) {
    addShadowMesh(mandap, new THREE.CylinderGeometry(0.28, 0.34, 5.4, 8), whiteMarbleMat, 1.8, 3.9, pz);
  }
  addShadowMesh(mandap, new THREE.BoxGeometry(5.6, 0.8, 10.2), whiteMarbleMat, 0.2, 6.9, 0);
  const mandapRoof = addShadowMesh(mandap, new THREE.ConeGeometry(4.4, 2.5, 4), sandstoneMat, 0.2, 8.5, 0);
  mandapRoof.rotation.y = Math.PI * 0.25;
  // Warm sanctum doorway glow
  addShadowMesh(mandap, new THREE.BoxGeometry(0.4, 4.2, 4.4), warmUplightMat, -2.3, 3.3, 0, false, false);
  root.add(mandap);

  // Bold Red-on-White Rooftop Signboard: "गोलोक धाम" (on BOTH +X and +Z parapets!)
  const golokTex = makeSignTexture({
    width: 1024,
    height: 256,
    bg: '#ffffff',
    border: '#c62828',
    borderWidth: 10,
    title: 'गोलोक धाम',
    subtitle: 'RADHA GOVIND MANDIR · SEC-10 DWARKA',
    textColor: '#c62828',
    subtitleColor: '#37474f',
    font: '900 104px "Noto Sans Devanagari", "Segoe UI", system-ui, sans-serif',
    subFont: '700 28px "Segoe UI", system-ui, sans-serif',
  });
  const golokSignMat = new THREE.MeshStandardMaterial({
    map: golokTex,
    emissiveMap: golokTex,
    emissive: new THREE.Color('#fff1d6'),
    emissiveIntensity: 0.65,
    roughness: 0.35,
  });
  emissiveTracks.push({ mat: golokSignMat, day: 0.12, golden: 0.78, night: 1.75 });

  // East-facing rooftop sign (+X)
  addShadowMesh(root, new THREE.BoxGeometry(0.65, 2.7, 12.2), whiteMarbleMat, 8.4, 9.9, -1.5);
  const signE = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 2.45), golokSignMat);
  signE.position.set(8.76, 9.9, -1.5);
  signE.rotation.y = Math.PI * 0.5;
  root.add(signE);

  // South-facing rooftop sign (+Z)
  addShadowMesh(root, new THREE.BoxGeometry(12.2, 2.7, 0.65), whiteMarbleMat, -1.5, 9.9, 7.4);
  const signS = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 2.45), golokSignMat);
  signS.position.set(-1.5, 9.9, 7.76);
  root.add(signS);

  // GRACEFUL WHITE MARBLE NAGARA SHIKHARA SPIRE + 4 CORNER SPIRELETS + GILDED KALASH!
  const shikhara = new THREE.Group();
  shikhara.position.set(-2.5, 8.6, -1.5);
  root.add(shikhara);

  const shikharaTiers = [
    { y: 0.9, w: 7.4, h: 1.8 },
    { y: 2.6, w: 6.4, h: 1.7 },
    { y: 4.2, w: 5.3, h: 1.6 },
    { y: 5.7, w: 4.2, h: 1.5 },
    { y: 7.1, w: 3.1, h: 1.4 },
    { y: 8.4, w: 2.0, h: 1.3 },
    { y: 9.5, w: 1.2, h: 1.0 },
  ];
  for (const t of shikharaTiers) {
    addShadowMesh(shikhara, new THREE.CylinderGeometry(t.w * 0.56, t.w * 0.64, t.h, 8), whiteMarbleMat, 0, t.y, 0);
    // Subtle gold accent groove ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(t.w * 0.58, 0.08, 5, 12), goldMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = t.y - t.h * 0.42;
    shikhara.add(ring);
  }

  // 4 Smaller Corner Urushringa Spirelets
  for (const sx of [-3.4, 3.4]) {
    for (const sz of [-3.4, 3.4]) {
      addShadowMesh(shikhara, new THREE.CylinderGeometry(0.75, 1.35, 4.4, 8), whiteMarbleMat, sx, 2.2, sz);
      addShadowMesh(shikhara, new THREE.SphereGeometry(0.45, 7, 6), goldMat, sx, 4.65, sz);
    }
  }

  // Fluted Amalaka Disc + Gilded Kalash Finial
  addShadowMesh(shikhara, new THREE.CylinderGeometry(1.45, 1.45, 0.65, 12), goldMat, 0, 10.3, 0);
  addShadowMesh(shikhara, new THREE.SphereGeometry(0.72, 8, 6), goldMat, 0, 11.15, 0);
  addShadowMesh(shikhara, new THREE.ConeGeometry(0.32, 1.15, 6), goldMat, 0, 12.15, 0);

  // Gently Fluttering Saffron Temple Flag (Dhwaja) atop Shikhara
  const dhwaja = createWavingFlag({
    poleHeight: 4.5,
    flagWidth: 2.6,
    flagHeight: 1.45,
    type: 'saffron',
    poleColor: '#f4c430',
    animFlags,
    phase: 3.1,
  });
  dhwaja.position.set(0, 12.0, 0);
  shikhara.add(dhwaja);

  // 4 Warm Dusk Courtyard Uplight Bollards + Shikhara Base Glow Strips
  for (const [bx, bz] of [[-12, -10], [12, -10], [-12, 10], [12, 10]]) {
    addShadowMesh(root, new THREE.CylinderGeometry(0.22, 0.28, 1.1, 6), sandstoneMat, bx, 0.55, bz);
    addShadowMesh(root, new THREE.SphereGeometry(0.24, 6, 5), warmUplightMat, bx, 1.25, bz, false, false);
  }
  const shikharaGlow = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.16, 6, 16), warmUplightMat);
  shikharaGlow.rotation.x = Math.PI * 0.5;
  shikharaGlow.position.y = 0.25;
  shikhara.add(shikharaGlow);

  return root;
}

// ---------------------------------------------------------------------------
// 7A. VENKTESHWARA INTERNATIONAL SCHOOL
// ---------------------------------------------------------------------------

function buildVenkteshwaraSchool(cfg, emissiveTracks) {
  const root = new THREE.Group();
  root.name = 'VenkteshwaraInternationalSchool';
  const [cx, cz] = cfg.center || [57.1, -24.2];
  root.position.set(cx, 0, cz);
  root.rotation.y = -(cfg.angle ?? 0.65);

  const creamMat = new THREE.MeshStandardMaterial({ color: '#ede5d6', roughness: 0.8 });
  const terracottaMat = new THREE.MeshStandardMaterial({ color: '#b85946', roughness: 0.78 });
  const winMat = new THREE.MeshStandardMaterial({
    color: '#294357',
    emissive: new THREE.Color('#ffd38a'),
    emissiveIntensity: 0.3,
    roughness: 0.2,
    metalness: 0.55,
  });
  emissiveTracks.push({ mat: winMat, day: 0.04, golden: 0.4, night: 0.95 });

  // Campus Lawn Apron (146m x 118m)
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(146, 118),
    new THREE.MeshStandardMaterial({ color: '#3b6a30', roughness: 0.92 })
  );
  lawn.rotation.x = -Math.PI * 0.5;
  lawn.position.y = 0.025;
  lawn.receiveShadow = true;
  root.add(lawn);

  // Paved assembly courtyard in front of school
  const court = new THREE.Mesh(
    new THREE.PlaneGeometry(66, 98),
    new THREE.MeshStandardMaterial({ color: '#cfc8ba', roughness: 0.86 })
  );
  court.rotation.x = -Math.PI * 0.5;
  court.position.set(-34, 0.04, 0);
  court.receiveShadow = true;
  root.add(court);

  // Low Cream & Terracotta Campus Perimeter Wall
  root.add(createPerimeterWall(142, 114, 1.5, creamMat, [{ side: 'south', center: -32, width: 12 }]));

  // Crisp Cream 4-Storey U-Shaped School Building (h = 15.2m)
  const buildWing = (x, z, w, d, h = 15.2) => {
    addShadowMesh(root, new THREE.BoxGeometry(w, h, d), creamMat, x, h * 0.5, z);
    // Horizontal recessed classroom window ribbons + terracotta spandrels
    for (let f = 0; f < 4; f++) {
      const fy = 2.0 + f * 3.6;
      addShadowMesh(root, new THREE.BoxGeometry(w + 0.28, 1.45, d + 0.28), winMat, x, fy, z, false, false);
      addShadowMesh(root, new THREE.BoxGeometry(w + 0.5, 0.45, d + 0.5), terracottaMat, x, fy + 1.05, z, false, false);
    }
    // Parapet rim
    addShadowMesh(root, new THREE.BoxGeometry(w + 0.6, 0.85, d + 0.6), creamMat, x, h + 0.4, z);
  };

  // U-shape opening toward the sports field (+X)
  buildWing(-54, 0, 14, 72);      // Main spine (west)
  buildWing(-34, -29, 34, 14);    // North arm
  buildWing(-34, 29, 34, 14);     // South arm
  // Central arched entrance portico
  addShadowMesh(root, new THREE.BoxGeometry(7, 5.2, 14), terracottaMat, -44, 2.6, 0);

  // Dark Blue Rooftop Solar Panel Rows (InstancedMesh: 48 tilted panels!)
  const solarGeo = new THREE.BoxGeometry(2.6, 0.14, 4.4);
  const solarMat = new THREE.MeshStandardMaterial({
    color: '#19355e',
    metalness: 0.62,
    roughness: 0.22,
    envMapIntensity: 1.7,
  });
  const solarPlacements = [];
  for (let row = 0; row < 10; row++) {
    const pz = -28 + row * 6.2;
    solarPlacements.push([-56.5, pz], [-51.5, pz]);
  }
  for (let col = 0; col < 7; col++) {
    const px = -45 + col * 4.2;
    solarPlacements.push([px, -31.2], [px, -26.8], [px, 26.8], [px, 31.2]);
  }
  const solarInst = new THREE.InstancedMesh(solarGeo, solarMat, solarPlacements.length);
  const dummy = new THREE.Object3D();
  solarPlacements.forEach(([sx, sz], idx) => {
    dummy.position.set(sx, 16.05, sz);
    dummy.rotation.set(0.24, 0, 0);
    dummy.updateMatrix();
    solarInst.setMatrixAt(idx, dummy.matrix);
  });
  solarInst.instanceMatrix.needsUpdate = true;
  root.add(solarInst);

  // TERRACOTTA-RED OVAL RUNNING TRACK + EMERALD SOCCER PITCH!
  const fieldGroup = new THREE.Group();
  fieldGroup.position.set(28, 0, 4);
  root.add(fieldGroup);

  // Stadium-shaped terracotta running track (78m x 52m)
  const trackShape = new THREE.Shape();
  const straightHalf = 14;
  const trackR = 26;
  trackShape.absarc(-straightHalf, 0, trackR, Math.PI * 0.5, Math.PI * 1.5, false);
  trackShape.lineTo(straightHalf, -trackR);
  trackShape.absarc(straightHalf, 0, trackR, -Math.PI * 0.5, Math.PI * 0.5, false);
  trackShape.closePath();

  const trackGeo = new THREE.ShapeGeometry(trackShape, 20);
  // Normalize UVs cleanly across the oval bounding box so the lane stripes map 1:1
  const posAttr = trackGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  const trackW = (straightHalf + trackR) * 2;
  const trackH = trackR * 2;
  for (let i = 0; i < posAttr.count; i++) {
    uvArr[i * 2] = (posAttr.getX(i) + trackW * 0.5) / trackW;
    uvArr[i * 2 + 1] = (posAttr.getY(i) + trackH * 0.5) / trackH;
  }
  trackGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  trackGeo.rotateX(-Math.PI * 0.5);

  const trackMesh = new THREE.Mesh(
    trackGeo,
    new THREE.MeshStandardMaterial({
      map: makeOvalTrackTexture(),
      color: '#ffffff',
      roughness: 0.88,
    })
  );
  trackMesh.position.y = 0.055;
  trackMesh.receiveShadow = true;
  fieldGroup.add(trackMesh);

  // Lush Emerald-Green Soccer Pitch inside the oval track
  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(52, 32),
    new THREE.MeshStandardMaterial({
      map: makeSoccerFieldTexture(),
      color: '#ffffff',
      roughness: 0.86,
    })
  );
  pitch.rotation.x = -Math.PI * 0.5;
  pitch.position.y = 0.075;
  pitch.receiveShadow = true;
  fieldGroup.add(pitch);

  // Crisp 3D White Soccer Goal Posts
  const goalMat = new THREE.MeshStandardMaterial({ color: '#f5f5f5', roughness: 0.35, metalness: 0.4 });
  for (const side of [-1, 1]) {
    const gx = side * 24.4;
    addShadowMesh(fieldGroup, new THREE.CylinderGeometry(0.09, 0.09, 2.5, 6), goalMat, gx, 1.25, -3.5, true, false);
    addShadowMesh(fieldGroup, new THREE.CylinderGeometry(0.09, 0.09, 2.5, 6), goalMat, gx, 1.25, 3.5, true, false);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 7.1, 6), goalMat);
    bar.rotation.x = Math.PI * 0.5;
    bar.position.set(gx, 2.48, 0);
    fieldGroup.add(bar);
  }

  // Adjacent Blue/Red Acrylic Basketball Court
  const bbCourt = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14),
    new THREE.MeshStandardMaterial({ color: '#2b6cb0', roughness: 0.8 })
  );
  bbCourt.rotation.x = -Math.PI * 0.5;
  bbCourt.position.set(28, 0.055, -39);
  root.add(bbCourt);

  return root;
}

// ---------------------------------------------------------------------------
// 7B. BHARAT VANDANA PARK — SOUTHERN HORIZON EDGE
// ---------------------------------------------------------------------------

function buildBharatVandanaEdge(cfg, emissiveTracks) {
  const root = new THREE.Group();
  root.name = 'BharatVandanaParkHorizon';
  const [cx, cz] = cfg.center || [35, 860];
  root.position.set(cx, 0, cz);

  const outerR = cfg.radius || 240;
  const emeraldMat = new THREE.MeshStandardMaterial({ color: '#38632d', roughness: 0.92 });
  const brightLawnMat = new THREE.MeshStandardMaterial({ color: '#487938', roughness: 0.9 });
  const sandstoneMat = new THREE.MeshStandardMaterial({ color: '#d8bc98', roughness: 0.84 });
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#2c8ca1',
    roughness: 0.1,
    metalness: 0.18,
    envMapIntensity: 1.9,
  });
  const lotusMat = new THREE.MeshStandardMaterial({ color: '#f3ece0', roughness: 0.58 });
  const lotusGlowMat = new THREE.MeshStandardMaterial({
    color: '#ffe2a6',
    emissive: new THREE.Color('#ffba49'),
    emissiveIntensity: 0.9,
    roughness: 0.28,
  });
  emissiveTracks.push({ mat: lotusGlowMat, day: 0.1, golden: 0.9, night: 2.0 });

  // Sculpted Concentric Emerald & Sandstone Landscaped Promenade Rings
  const addRing = (rIn, rOut, y, mat, segs = 40) => {
    const geo = new THREE.RingGeometry(rIn, rOut, segs);
    geo.rotateX(-Math.PI * 0.5);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.receiveShadow = true;
    root.add(m);
  };

  // Outer park meadow disc
  const baseDisc = new THREE.Mesh(new THREE.CircleGeometry(outerR, 44), emeraldMat);
  baseDisc.rotation.x = -Math.PI * 0.5;
  baseDisc.position.y = 0.03;
  baseDisc.receiveShadow = true;
  root.add(baseDisc);

  addRing(176, 192, 0.06, sandstoneMat, 44);   // Outer sandstone promenade ring
  addRing(120, 176, 0.05, brightLawnMat, 40);  // Botanical terraced lawn
  addRing(102, 120, 0.08, waterMat, 40);       // Circular reflecting canal
  addRing(95, 102, 0.11, sandstoneMat, 36);    // Canal inner embankment
  addRing(46, 95, 0.09, brightLawnMat, 36);    // Inner landscaped garden
  addRing(0.5, 46, 0.16, sandstoneMat, 32);    // Central ceremonial lotus plaza

  // 8 Radial Sandstone Avenues + Bridges crossing the reflecting canal
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const path = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.22, outerR * 0.84), sandstoneMat);
    path.position.set(Math.sin(a) * (outerR * 0.44), 0.12, Math.cos(a) * (outerR * 0.44));
    path.rotation.y = a;
    path.receiveShadow = true;
    root.add(path);
  }

  // Subtle Central Lotus Monument Silhouette (22m tall sculpted petals!)
  addShadowMesh(root, new THREE.CylinderGeometry(20, 23, 2.2, 16), sandstoneMat, 0, 1.1, 0);
  addShadowMesh(root, new THREE.CylinderGeometry(13.5, 15, 2.0, 16), lotusMat, 0, 3.0, 0);

  // Outer & Inner Rings of 8 Sculpted Low-Poly Lotus Petals
  for (let ring = 0; ring < 2; ring++) {
    const count = 8;
    const rad = ring === 0 ? 11.5 : 6.8;
    const pH = ring === 0 ? 13.5 : 17.5;
    const tilt = ring === 0 ? 0.34 : 0.18;
    const offsetA = ring * (Math.PI / count);
    const petalGeo = new THREE.ConeGeometry(ring === 0 ? 4.8 : 3.6, pH, 4);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + offsetA;
      const pGroup = new THREE.Group();
      pGroup.rotation.y = a;
      const petal = new THREE.Mesh(petalGeo, lotusMat);
      petal.position.set(0, 3.6 + pH * 0.42, rad);
      petal.rotation.x = tilt;
      petal.scale.set(1, 1, 0.38);
      petal.castShadow = true;
      pGroup.add(petal);
      root.add(pGroup);
    }
  }
  // Glowing central lantern dome & spire
  addShadowMesh(root, new THREE.SphereGeometry(5.2, 12, 8), lotusGlowMat, 0, 11.2, 0);
  addShadowMesh(root, new THREE.ConeGeometry(1.1, 5.5, 8), lotusGlowMat, 0, 19.5, 0);

  return root;
}

// ---------------------------------------------------------------------------
// Public Entry Point
// ---------------------------------------------------------------------------

export function buildHeroLandmarks(osmData, ctx) {
  const group = new THREE.Group();
  group.name = 'Sector10HeroLandmarks';

  const heroCfg = ctx?.curated?.heroLandmarks || {};

  // Animation & Dusk/Night Emissive Registries
  const emissiveTracks = [];
  const animWheels = [];
  const animPendulums = [];
  const animCarousels = [];
  const animFlags = [];

  const glowTex = makeGlowSpriteTexture();

  // 1. Dwarka Sector 10 Ramlila Ground — Dussehra Mela!
  group.add(
    buildRamlilaMela(
      heroCfg.ramlilaMela || {},
      emissiveTracks,
      animWheels,
      animPendulums,
      animCarousels,
      glowTex
    )
  );

  // 2. ITC Welcomhotel Dwarka — Plot No. 3
  group.add(buildWelcomhotel(heroCfg.welcomhotel || {}, emissiveTracks));

  // 3. PNB Corporate Office HQ — Plot No. 4
  group.add(buildPNBHeadOffice(heroCfg.pnbHeadOffice || {}, emissiveTracks, animFlags));

  // 4. Dwarka District Court Complex
  group.add(buildDistrictCourt(heroCfg.districtCourt || {}, emissiveTracks, animFlags));

  // 5. Max Super Speciality Hospital — Plot No. 1
  group.add(buildMaxHospital(heroCfg.maxHospital || {}, emissiveTracks));

  // 6. Golok Dham (Radha Govind Mandir)
  group.add(buildGolokDham(heroCfg.golokDham || {}, emissiveTracks, animFlags));

  // 7. Venkteshwara International School + Bharat Vandana Park Southern Edge
  group.add(buildVenkteshwaraSchool(heroCfg.venkteshwaraSchool || {}, emissiveTracks));
  group.add(buildBharatVandanaEdge(heroCfg.bharatVandanaEdge || {}, emissiveTracks));

  function update(dt, elapsed, lightingState) {
    const night = lightingState?.nightAmount ?? 0.28;
    // Smooth two-segment ramp: Midday (0) -> Golden Hour (~0.28) -> Blue Hour/Night (0.86..1.0)
    const goldenT = Math.min(1, night / 0.3);
    const nightT = Math.max(0, Math.min(1, (night - 0.28) / 0.65));

    // 1. Smoothly rotate twin giant Ferris wheels & keep gondolas upright!
    for (let i = 0; i < animWheels.length; i++) {
      const w = animWheels[i];
      const rot = elapsed * w.speed;
      w.rotor.rotation.z = rot;
      const sway = Math.sin(elapsed * 1.4 + i) * 0.035;
      const gs = w.gondolas;
      for (let j = 0; j < gs.length; j++) {
        gs[j].rotation.z = -rot + sway;
      }
    }

    // 2. Smoothly swing Columbus Pirate-Ship Ride
    for (let i = 0; i < animPendulums.length; i++) {
      const p = animPendulums[i];
      p.pivot.rotation.z = Math.sin(elapsed * p.speed + p.phase) * p.amp;
    }

    // 3. Rotate West Ground Merry-Go-Round Carousel
    for (let i = 0; i < animCarousels.length; i++) {
      animCarousels[i].rotor.rotation.y = elapsed * animCarousels[i].speed;
    }

    // 4. Gently wave Indian Tricolor & Temple Saffron flags
    for (let i = 0; i < animFlags.length; i++) {
      const f = animFlags[i];
      const pos = f.geo.attributes.position;
      const arr = pos.array;
      const base = f.basePos;
      const invW = 1 / Math.max(0.001, f.width);
      for (let v = 0; v < pos.count; v++) {
        const idx = v * 3;
        const bx = base[idx];
        const by = base[idx + 1];
        const u = Math.max(0, (bx - 0.1) * invW);
        arr[idx + 2] =
          Math.sin(u * 5.2 - elapsed * f.freq + f.phase + by * 0.35) * f.amp * (u * u);
      }
      pos.needsUpdate = true;
    }

    // 5. Update dusk/night emissive lights & festive neon bloom
    for (let i = 0; i < emissiveTracks.length; i++) {
      const tr = emissiveTracks[i];
      let val = tr.day + (tr.golden - tr.day) * goldenT;
      if (nightT > 0) {
        val = tr.golden + (tr.night - tr.golden) * nightT;
      }
      if (tr.pulseAmp && night > 0.15) {
        val += Math.sin(elapsed * tr.pulseSpeed + (tr.phase || 0)) * tr.pulseAmp * night;
      }
      if (tr.mat) {
        tr.mat.emissiveIntensity = Math.max(0, val);
      } else if (tr.spriteMat) {
        tr.spriteMat.opacity = Math.max(0, Math.min(1, val));
      }
    }
  }

  return { group, update };
}
