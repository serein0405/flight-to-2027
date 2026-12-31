// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027) — 内蒙古大学南校区校园场景模块
// Original project author: 吮指原味小p (cccwinp). Non-commercial use only.
// Scene: 内蒙古大学南校区（玉泉校区）· 国旗广场、卓越楼、东湖、东门大道与体育区三维夜景
// Built procedurally from Esri z17/z18 ground measurements (campus-aligned meters), official high-res
// facade/night photos, and aerial campus flythrough reference frames. Static architecture is baked
// (merged by material) to keep draw calls low while geometry detail stays high.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Local coordinate convention (meters), campus-aligned:
//   +X = east along 卓越楼 facade; -X = west (西南教学/图书馆楼群).
//   -Z = north (卓越楼 on north side facing +Z south); +Z = south (中轴园林与南门).
//   卓越楼 colonnade front plane: z = -95. Main 国旗广场 granite square: x ∈ [-45,45], z ∈ [-92,20].
//   Ground datum y = 0 (reflection mirror plane); lawns sit at y = -0.02, water at y = 0.03.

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

function makeScaledBox(w, h, d, tileW = 16, tileH = 15.2) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [du, dv] = dims[f];
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * (du / tileW), uv.getY(i) * (dv / tileH));
    }
  }
  uv.needsUpdate = true;
  return geo;
}

function makeScaledCylinder(rt, rb, h, seg, tileW, tileH, openEnded = false) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 1, openEnded);
  const uv = geo.attributes.uv;
  const circ = 2 * Math.PI * Math.max(rt, rb);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * (circ / tileW), uv.getY(i) * (h / tileH));
  }
  return geo;
}

// Flat horizontal shape geometry directly in world XZ (y constant), with upward normals & planar UVs.
function makeFlatShapeGeo(outerPts, holeLists = [], y = 0, uvScale = 0.05) {
  const contour = outerPts.map((p) => new THREE.Vector2(p.x, p.y));
  const holes = holeLists.map((h) => h.map((p) => new THREE.Vector2(p.x, p.y)));
  const tris = THREE.ShapeUtils.triangulateShape(contour, holes);
  const all = contour.concat(...holes);
  const pos = new Float32Array(tris.length * 9);
  const norm = new Float32Array(tris.length * 9);
  const uv = new Float32Array(tris.length * 6);
  let o3 = 0, o2 = 0;
  for (const [a, b, c] of tris) {
    const triPts = [all[a], all[b], all[c]];
    for (const p of triPts) {
      pos[o3] = p.x; pos[o3 + 1] = y; pos[o3 + 2] = p.y;
      norm[o3] = 0; norm[o3 + 1] = 1; norm[o3 + 2] = 0;
      uv[o2] = p.x * uvScale; uv[o2 + 1] = p.y * uvScale;
      o3 += 3; o2 += 2;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

function makeRibbonGeo(pts, width, y = 0.012, uvRepeatLen = 20) {
  const pos = [];
  const uv = [];
  const norm = [];
  let dist = 0;
  const half = width / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dz = b.y - a.y;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    const axL = a.x + nx * half, azL = a.y + nz * half;
    const axR = a.x - nx * half, azR = a.y - nz * half;
    const bxL = b.x + nx * half, bzL = b.y + nz * half;
    const bxR = b.x - nx * half, bzR = b.y - nz * half;
    const v0 = dist / uvRepeatLen, v1 = (dist + len) / uvRepeatLen;
    // two triangles
    pos.push(axL, y, azL, axR, y, azR, bxL, y, bzL);
    pos.push(axR, y, azR, bxR, y, bzR, bxL, y, bzL);
    for (let k = 0; k < 6; k++) norm.push(0, 1, 0);
    uv.push(0, v0, 1, v0, 0, v1, 1, v0, 1, v1, 0, v1);
    dist += len;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

// Stadium capsule outline points (straight half-length S, radius R) in XZ.
function capsulePoints(cx, cz, R, S, nArc = 44, nStraight = 30) {
  const pts = [];
  // top semicircle centered (cx, cz - S), angle PI -> 2PI
  for (let i = 0; i <= nArc; i++) {
    const a = Math.PI + (Math.PI * i) / nArc;
    pts.push(new THREE.Vector2(cx + R * Math.cos(a), cz - S + R * Math.sin(a)));
  }
  // right straight from (cx+R, cz-S) to (cx+R, cz+S)
  for (let i = 1; i < nStraight; i++) {
    pts.push(new THREE.Vector2(cx + R, cz - S + (2 * S * i) / nStraight));
  }
  // bottom semicircle centered (cx, cz + S), angle 0 -> PI
  for (let i = 0; i <= nArc; i++) {
    const a = (Math.PI * i) / nArc;
    pts.push(new THREE.Vector2(cx + R * Math.cos(a), cz + S + R * Math.sin(a)));
  }
  // left straight from (cx-R, cz+S) to (cx-R, cz-S)
  for (let i = 1; i < nStraight; i++) {
    pts.push(new THREE.Vector2(cx - R, cz + S - (2 * S * i) / nStraight));
  }
  return pts;
}

function makeRingBetweenCurvesGeo(outer, inner, y) {
  const n = outer.length;
  const pos = [];
  const norm = [];
  const uv = [];
  for (let i = 0; i < n; i++) {
    const o0 = outer[i], o1 = outer[(i + 1) % n];
    const i0 = inner[i], i1 = inner[(i + 1) % n];
    pos.push(o0.x, y, o0.y, i0.x, y, i0.y, o1.x, y, o1.y);
    pos.push(i0.x, y, i0.y, i1.x, y, i1.y, o1.x, y, o1.y);
    for (let k = 0; k < 6; k++) { norm.push(0, 1, 0); uv.push(0, 0); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

// ---------------------------------------------------------------------------
// Procedural high-detail textures
// ---------------------------------------------------------------------------

function createFacadeTextures({
  seed = 2027, cols = 4, rows = 4, litRatio = 0.26, warmBias = 0.76,
  baseBrick = '#632724', bandBrick = '#7b362d', paired = true,
} = {}) {
  const cell = 128;
  const W = cols * cell, H = rows * cell;
  const mapCv = document.createElement('canvas');
  const emCv = document.createElement('canvas');
  mapCv.width = emCv.width = W;
  mapCv.height = emCv.height = H;
  const mc = mapCv.getContext('2d');
  const ec = emCv.getContext('2d');
  const rand = mulberry32(seed);

  mc.fillStyle = baseBrick;
  mc.fillRect(0, 0, W, H);
  ec.fillStyle = '#000000';
  ec.fillRect(0, 0, W, H);

  // Fine brick courses
  for (let y = 0; y < H; y += 5) {
    mc.fillStyle = 'rgba(28,9,8,0.26)';
    mc.fillRect(0, y, W, 1);
    const off = (Math.floor(y / 5) % 2) * 8;
    for (let x = -off; x < W; x += 16) {
      const j = (rand() - 0.5) * 22;
      mc.fillStyle = j > 0 ? `rgba(160,72,58,${j * 0.01})` : `rgba(20,6,5,${-j * 0.012})`;
      mc.fillRect(x + 1, y + 1, 15, 4);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = c * cell, y0 = r * cell;
      // Horizontal architectural floor band & recessed cornice shadow
      mc.fillStyle = 'rgba(22,7,6,0.48)';
      mc.fillRect(x0, y0 + cell - 13, cell, 4);
      mc.fillStyle = bandBrick;
      mc.fillRect(x0, y0 + cell - 9, cell, 8);
      mc.fillStyle = 'rgba(210,130,100,0.18)';
      mc.fillRect(x0, y0 + cell - 9, cell, 1.5);

      const drawWin = (wx, wy, ww, wh) => {
        // Stone lintel & sill
        mc.fillStyle = '#4b1c19';
        mc.fillRect(wx - 3, wy - 4, ww + 6, 4);
        mc.fillStyle = '#8a463b';
        mc.fillRect(wx - 4, wy + wh, ww + 8, 4);
        const isLit = rand() < litRatio;
        if (isLit) {
          const warm = rand() < warmBias;
          const bright = 0.55 + rand() * 0.45;
          const g = mc.createLinearGradient(0, wy, 0, wy + wh);
          if (warm) { g.addColorStop(0, '#ffd27c'); g.addColorStop(1, '#ffe7ad'); }
          else { g.addColorStop(0, '#d7ecff'); g.addColorStop(1, '#eef8ff'); }
          mc.fillStyle = g;
          mc.fillRect(wx, wy, ww, wh);
          const eg = ec.createLinearGradient(0, wy, 0, wy + wh);
          const a = (0.42 + rand() * 0.38) * bright;
          if (warm) { eg.addColorStop(0, `rgba(255,192,96,${a})`); eg.addColorStop(1, `rgba(255,222,148,${a * 0.88})`); }
          else { eg.addColorStop(0, `rgba(190,225,255,${a})`); eg.addColorStop(1, `rgba(222,242,255,${a})`); }
          ec.fillStyle = eg;
          ec.fillRect(wx, wy, ww, wh);
        } else {
          const g = mc.createLinearGradient(0, wy, 0, wy + wh);
          g.addColorStop(0, '#13202f');
          g.addColorStop(0.55, '#0e1824');
          g.addColorStop(1, '#1d2d42');
          mc.fillStyle = g;
          mc.fillRect(wx, wy, ww, wh);
        }
        // Dark window mullions & transom bar
        mc.fillStyle = '#251615';
        mc.fillRect(wx + Math.floor(ww / 2) - 1, wy, 3, wh);
        mc.fillRect(wx, wy + 15, ww, 3);
        ec.fillStyle = '#000000';
        ec.fillRect(wx + Math.floor(ww / 2) - 1, wy, 3, wh);
        ec.fillRect(wx, wy + 15, ww, 3);
      };

      if (paired) {
        // Signature 卓越楼 paired narrow windows
        drawWin(x0 + 25, y0 + 32, 32, 66);
        drawWin(x0 + 70, y0 + 32, 32, 66);
      } else {
        drawWin(x0 + 34, y0 + 34, 60, 64);
      }
    }
  }

  const map = new THREE.CanvasTexture(mapCv);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const emissiveMap = new THREE.CanvasTexture(emCv);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.anisotropy = 4;
  return { map, emissiveMap };
}

// Curtain wall texture tile = 6m wide (4 bays x 1.5m) x 12m tall (4 floors x 3m)
function createCurtainTextures() {
  const W = 256, H = 256;
  const mc0 = document.createElement('canvas'); mc0.width = mc0.height = W;
  const ec0 = document.createElement('canvas'); ec0.width = ec0.height = H;
  const mc = mc0.getContext('2d'), ec = ec0.getContext('2d');
  const rand = mulberry32(8811);
  mc.fillStyle = '#1c3c4c'; mc.fillRect(0, 0, W, H);
  ec.fillStyle = '#000000'; ec.fillRect(0, 0, W, H);
  const bw = 64, bh = 64;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const x = c * bw, y = r * bh;
      const lit = rand() < 0.22;
      const g = mc.createLinearGradient(x, y, x + bw, y + bh);
      g.addColorStop(0, '#2b5c70'); g.addColorStop(1, '#163240');
      mc.fillStyle = g;
      mc.fillRect(x + 4, y + 4, bw - 8, bh - 12);
      if (lit) {
        const a = 0.18 + rand() * 0.32;
        ec.fillStyle = `rgba(178,224,255,${a})`;
        ec.fillRect(x + 5, y + 8, bw - 10, bh - 18);
      }
      mc.fillStyle = '#152831';
      mc.fillRect(x, y + bh - 10, bw, 10);
      mc.fillStyle = '#4d6e7c';
      mc.fillRect(x, y + bh - 10, bw, 2);
      mc.fillStyle = '#355561';
      mc.fillRect(x, y, 3, bh);
    }
  }
  const map = new THREE.CanvasTexture(mc0);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  const emissiveMap = new THREE.CanvasTexture(ec0);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

function createGraniteTexture() {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const rand = mulberry32(9917);
  c.fillStyle = '#8c877d'; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 14000; i++) {
    const x = rand() * S, y = rand() * S;
    c.fillStyle = rand() > 0.5 ? 'rgba(255,250,235,0.08)' : 'rgba(35,32,28,0.09)';
    c.fillRect(x, y, 2, 2);
  }
  // 4x4 large granite slabs per tile (tile = 8m -> slab 2m)
  for (let i = 0; i <= 4; i++) {
    const p = i * (S / 4);
    c.fillStyle = 'rgba(42,38,34,0.55)';
    c.fillRect(p - 1, 0, 2, S); c.fillRect(0, p - 1, S, 2);
  }
  // Occasional darker accent border band
  c.fillStyle = 'rgba(68,62,56,0.45)';
  c.fillRect(0, 0, S, 7);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function createRoofTexture(base = '#3b3f46', line = 'rgba(20,22,26,0.6)') {
  const S = 256;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  c.fillStyle = base; c.fillRect(0, 0, S, S);
  c.strokeStyle = line; c.lineWidth = 2;
  for (let i = 0; i <= S; i += 32) {
    c.beginPath(); c.moveTo(i, 0); c.lineTo(i, S); c.stroke();
    c.beginPath(); c.moveTo(0, i); c.lineTo(S, i); c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Metal ribbed roof texture for the gymnasium (tile = 8m)
function createMetalRoofTexture() {
  const S = 256;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  c.fillStyle = '#6d7684'; c.fillRect(0, 0, S, S);
  for (let x = 0; x < S; x += 12) {
    c.fillStyle = '#4e5663'; c.fillRect(x, 0, 3, S);
    c.fillStyle = '#95a0b0'; c.fillRect(x + 3, 0, 2, S);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function createPlainBrickMaterial() {
  const S = 256;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const rand = mulberry32(3312);
  c.fillStyle = '#6d2c27'; c.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 5) {
    c.fillStyle = 'rgba(30,9,8,0.25)'; c.fillRect(0, y, S, 1);
    const off = (Math.floor(y / 5) % 2) * 8;
    for (let x = -off; x < S; x += 16) {
      c.fillStyle = rand() > 0.5 ? 'rgba(150,60,50,0.08)' : 'rgba(25,8,8,0.09)';
      c.fillRect(x + 1, y + 1, 15, 4);
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.88, metalness: 0.02 });
}

function createStonePanelTexture() {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const rand = mulberry32(4401);
  c.fillStyle = '#8e8172'; c.fillRect(0, 0, S, S);
  for (let i = 0; i < 6000; i++) {
    c.fillStyle = rand() > 0.5 ? 'rgba(255,240,220,0.05)' : 'rgba(40,30,20,0.06)';
    c.fillRect(rand() * S, rand() * S, 6, 3);
  }
  for (let i = 0; i < S; i += 64) {
    c.fillStyle = 'rgba(45,36,28,0.55)';
    c.fillRect(i, 0, 2, S); c.fillRect(0, i, S, 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Neutral warm-grey granite slab cladding for 南东门 (user photo 1: cool warm-grey ashlar stone, NOT tan/ochre)
function createGateGreyStoneTexture() {
  const S = 512;
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const rand = mulberry32(4407);
  c.fillStyle = '#8d9095'; c.fillRect(0, 0, S, S);
  // 4 columns x 4 courses per tile (with UV_TILES repeat -> ~1.58m x 0.79m rectangular ashlar slabs)
  for (let r = 0; r < 4; r++) {
    const off = (r % 2) * 64;
    for (let k = -1; k < 4; k++) {
      const shade = 152 + Math.floor(rand() * 22); // 152..174 neutral grey slab variation
      c.fillStyle = `rgb(${shade},${shade + 1},${shade + 3})`;
      c.fillRect(k * 128 + off + 1.5, r * 128 + 1.5, 125, 125);
    }
  }
  for (let i = 0; i < 6500; i++) {
    c.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(25,28,34,0.05)';
    c.fillRect(rand() * S, rand() * S, 4, 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function createCourtComplexTexture() {
  // 48m x 74m courts complex: brick-red narrow aprons, 6 green courts (2 cols x 3 rows) with clean markings
  const W = 640, H = 987; // 13.33 px per meter
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#a53d31'; c.fillRect(0, 0, W, H);
  const marginX = 22, gapX = 22, marginY = 26, gapY = 24;
  const cw = (W - 2 * marginX - gapX) / 2;
  const ch = (H - 2 * marginY - 2 * gapY) / 3;
  for (let r = 0; r < 3; r++) {
    for (let col = 0; col < 2; col++) {
      const x = marginX + col * (cw + gapX);
      const y = marginY + r * (ch + gapY);
      c.fillStyle = '#2f8a5e';
      c.fillRect(x, y, cw, ch);
      // Inner court rectangle (14m wide x 27m long inside 21m x 20m cell -> fit long side along Y)
      const padX = 22, padY = 12;
      const px = x + padX, py = y + padY, pw = cw - 2 * padX, ph = ch - 2 * padY;
      c.fillStyle = '#9c3b2f';
      // Painted key boxes at top & bottom
      c.fillRect(px + pw * 0.32, py, pw * 0.36, ph * 0.15);
      c.fillRect(px + pw * 0.32, py + ph * 0.85, pw * 0.36, ph * 0.15);
      c.strokeStyle = '#f5f7f2'; c.lineWidth = 2.6;
      c.strokeRect(px, py, pw, ph);
      // Center line & circle
      c.beginPath(); c.moveTo(px, py + ph / 2); c.lineTo(px + pw, py + ph / 2); c.stroke();
      c.beginPath(); c.arc(px + pw / 2, py + ph / 2, pw * 0.14, 0, Math.PI * 2); c.stroke();
      // Keys, free-throw arcs & 3-point arcs
      for (const top of [true, false]) {
        const yE = top ? py : py + ph;
        const dir = top ? 1 : -1;
        const kw = pw * 0.36, kd = ph * 0.15;
        c.strokeRect(px + (pw - kw) / 2, top ? yE : yE - kd, kw, kd);
        c.beginPath();
        if (top) c.arc(px + pw / 2, yE + kd, kw / 2, 0, Math.PI);
        else c.arc(px + pw / 2, yE - kd, kw / 2, Math.PI, Math.PI * 2);
        c.stroke();
        // 3pt line: two straight sidelines ending exactly on arc endpoints (no stray chord)
        const R3 = pw * 0.42;
        const cy3 = yE - dir * ph * 0.025;
        const aA = top ? 0.13 * Math.PI : 1.13 * Math.PI;
        const aB = top ? 0.87 * Math.PI : 1.87 * Math.PI;
        const xA = px + pw / 2 + R3 * Math.cos(aA);
        const yA = cy3 + R3 * Math.sin(aA);
        const xB = px + pw / 2 + R3 * Math.cos(aB);
        const yB = cy3 + R3 * Math.sin(aB);
        c.beginPath();
        c.moveTo(xA, yE); c.lineTo(xA, yA);
        c.arc(px + pw / 2, cy3, R3, aA, aB, false);
        c.lineTo(xB, yE);
        c.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function createPitchTexture() {
  // 62m x 108m pitch mapped onto 620 x 1080 px (10px per meter)
  const W = 620, H = 1080;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  for (let i = 0; i < 12; i++) {
    c.fillStyle = i % 2 === 0 ? '#35884b' : '#2d7a42';
    c.fillRect(0, (i * H) / 12, W, H / 12 + 1);
  }
  const m = 10;
  c.strokeStyle = '#f0f5ee'; c.lineWidth = 3.5;
  c.strokeRect(2 * m, 2 * m, W - 4 * m, H - 4 * m);
  c.beginPath(); c.moveTo(2 * m, H / 2); c.lineTo(W - 2 * m, H / 2); c.stroke();
  c.beginPath(); c.arc(W / 2, H / 2, 9.15 * m, 0, Math.PI * 2); c.stroke();
  c.fillStyle = '#f0f5ee';
  c.beginPath(); c.arc(W / 2, H / 2, 5, 0, Math.PI * 2); c.fill();
  // Penalty areas & goal boxes (top and bottom)
  const drawEnd = (top) => {
    const yEdge = top ? 2 * m : H - 2 * m;
    const dir = top ? 1 : -1;
    // Penalty box depth 16.5m, width 40.32m
    const pw = 40.32 * m, pd = 16.5 * m;
    const gx = (W - pw) / 2;
    c.strokeRect(gx, top ? yEdge : yEdge - pd, pw, pd);
    const gw = 18.32 * m, gd = 5.5 * m;
    c.strokeRect((W - gw) / 2, top ? yEdge : yEdge - gd, gw, gd);
    // Penalty spot & arc
    const py = yEdge + dir * 11 * m;
    c.beginPath(); c.arc(W / 2, py, 4.5, 0, Math.PI * 2); c.fill();
    c.beginPath();
    if (top) c.arc(W / 2, py, 9.15 * m, Math.PI * 0.2, Math.PI * 0.8);
    else c.arc(W / 2, py, 9.15 * m, Math.PI * 1.2, Math.PI * 1.8);
    c.stroke();
  };
  drawEnd(true); drawEnd(false);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function createChinaFlagTexture() {
  const W = 600, H = 400;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#de2517'; c.fillRect(0, 0, W, H);
  const star = (cx, cy, r, rotDeg) => {
    c.save(); c.translate(cx, cy); c.rotate((rotDeg * Math.PI) / 180);
    c.fillStyle = '#ffd84d'; c.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 === 0 ? r : r * 0.382;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath(); c.fill(); c.restore();
  };
  star(W * 0.1667, H * 0.25, 60, 0);
  star(W * 0.3333, H * 0.1, 20, 25);
  star(W * 0.4, H * 0.2, 20, 60);
  star(W * 0.4, H * 0.35, 20, 95);
  star(W * 0.3333, H * 0.45, 20, 120);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function createBlueFlagTexture() {
  // 官方校旗（《内蒙古大学章程》第八十六条）：高原青 #005D8C 旗面（3:2），
  // 中央为官方矢量“校徽 + 汉文毛体校名 + 蒙古文校名 + 英文校名”横式组合（暖金/紫铜烫金色）
  const t = new THREE.TextureLoader().load('./assets/imu-flag.png');
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Official IMU emblem rendered from the university VI office's vector PDF
function createEmblemTexture() {
  const t = new THREE.TextureLoader().load('./assets/imu-emblem-bronze.png');
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// East Gate golden inscription board texture
function createGateSignTexture() {
  const W = 2048, H = 768;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  // Match tan stone panel wall
  c.fillStyle = '#8e8172'; c.fillRect(0, 0, W, H);
  for (let x = 0; x < W; x += 128) { c.fillStyle = 'rgba(45,36,28,0.5)'; c.fillRect(x, 0, 3, H); }
  for (let y = 0; y < H; y += 128) { c.fillStyle = 'rgba(45,36,28,0.5)'; c.fillRect(0, y, W, 3); }

  // Gold gradient for lettering
  const gold = c.createLinearGradient(0, 120, 0, 560);
  gold.addColorStop(0, '#fff0b8'); gold.addColorStop(0.45, '#e0b34e'); gold.addColorStop(1, '#9c6d1e');

  // Emblem on left (official emblem image composited once loaded)
  const emblemImg = new Image();
  emblemImg.onload = () => {
    c.drawImage(emblemImg, 270 - 102, 310 - 102, 204, 204);
    t.needsUpdate = true;
  };
  emblemImg.src = './assets/imu-emblem.png';

  // Stylized Mongolian vertical script above Chinese (vector strokes to avoid font tofu)
  c.save();
  c.strokeStyle = gold; c.lineCap = 'round';
  const drawMongolWord = (x0, seedOff) => {
    for (let k = 0; k < 5; k++) {
      const xx = x0 + k * 30;
      const top = 95 + (k % 2) * 8, bot = 218 + ((k + seedOff) % 2) * 18;
      c.lineWidth = 8;
      c.beginPath(); c.moveTo(xx, top); c.lineTo(xx, bot); c.stroke();
      c.lineWidth = 6;
      c.beginPath(); c.arc(xx + 7, top + 34, 8, Math.PI * 0.5, Math.PI * 1.6); c.stroke();
      c.beginPath(); c.moveTo(xx, top + 52); c.quadraticCurveTo(xx - 14, top + 72, xx + 2, top + 86); c.stroke();
      c.beginPath(); c.arc(xx - 5, bot - 18, 6, 0, Math.PI * 1.4); c.stroke();
    }
  };
  drawMongolWord(520, 0); drawMongolWord(740, 1); drawMongolWord(980, 2); drawMongolWord(1190, 0); drawMongolWord(1400, 1);
  c.restore();

  c.fillStyle = gold;
  c.shadowColor = 'rgba(30,18,6,0.65)'; c.shadowBlur = 8; c.shadowOffsetY = 4;
  c.textAlign = 'left'; c.textBaseline = 'middle';
  c.font = 'bold 205px "STKaiti", "KaiTi", "SimSun", "Microsoft YaHei", serif';
  c.fillText('内蒙古大学', 480, 395);
  c.font = 'bold 54px "Times New Roman", Georgia, serif';
  c.fillText('INNER MONGOLIA UNIVERSITY', 500, 565);

  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Slot crown texture (row of tall narrow dark openings beneath small domes)
function createSlotCrownTexture() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const c = cv.getContext('2d');
  c.fillStyle = '#652925'; c.fillRect(0, 0, 256, 128);
  c.fillStyle = '#7d382f'; c.fillRect(0, 0, 256, 12); c.fillRect(0, 112, 256, 16);
  for (let i = 0; i < 8; i++) {
    const x = 12 + i * 31;
    c.fillStyle = '#261817'; c.fillRect(x, 20, 14, 84);
    c.fillStyle = '#8c4a3c'; c.fillRect(x + 14, 20, 3, 84);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Street banner texture (magenta-red with subtle gold motifs, like campus solar lamps)
function createBannerTexture() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 384;
  const c = cv.getContext('2d');
  const g = c.createLinearGradient(0, 0, 0, 384);
  g.addColorStop(0, '#9e1c3a'); g.addColorStop(1, '#7c1229');
  c.fillStyle = g; c.fillRect(0, 0, 128, 384);
  c.fillStyle = 'rgba(240,196,96,0.85)';
  c.fillRect(12, 12, 104, 3); c.fillRect(12, 369, 104, 3);
  for (let i = 0; i < 4; i++) c.fillRect(46, 55 + i * 70, 36, 34);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Off-campus high-rise residential facade (pale beige with dark window grid & warm lit windows)
function createResidentialTextures() {
  const cols = 6, rows = 6, cell = 64;
  const W = cols * cell, H = rows * cell;
  const mc0 = document.createElement('canvas'); mc0.width = W; mc0.height = H;
  const ec0 = document.createElement('canvas'); ec0.width = W; ec0.height = H;
  const mc = mc0.getContext('2d'), ec = ec0.getContext('2d');
  const rand = mulberry32(73019);
  mc.fillStyle = '#77766f'; mc.fillRect(0, 0, W, H);
  ec.fillStyle = '#000'; ec.fillRect(0, 0, W, H);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cell + 14, y = r * cell + 14;
      mc.fillStyle = 'rgba(30,28,26,0.45)'; mc.fillRect(0, r * cell, W, 2);
      if (rand() < 0.16) {
        mc.fillStyle = '#f6d28a'; mc.fillRect(x, y, 36, 34);
        ec.fillStyle = `rgba(255,196,105,${0.28 + rand() * 0.3})`; ec.fillRect(x, y, 36, 34);
      } else {
        mc.fillStyle = '#1b2533'; mc.fillRect(x, y, 36, 34);
      }
    }
  }
  const map = new THREE.CanvasTexture(mc0);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const emissiveMap = new THREE.CanvasTexture(ec0);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;
  return { map, emissiveMap };
}

function createLibrarySignTexture() {
  const W = 1024, H = 96;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, W, H);
  const gold = c.createLinearGradient(0, 12, 0, 86);
  gold.addColorStop(0, '#fff5c8'); gold.addColorStop(0.45, '#f2c55c'); gold.addColorStop(1, '#b98324');
  c.save();
  c.strokeStyle = gold; c.fillStyle = gold;
  c.shadowColor = 'rgba(255,190,85,0.6)'; c.shadowBlur = 9;
  c.lineCap = 'round'; c.lineJoin = 'round';
  // Mongolian vertical script on left (vector strokes, zero font tofu), read left-to-right into Chinese
  const word = (x0, h0) => {
    const top = 48 - h0 * 0.45, bot = 48 + h0 * 0.48;
    c.lineWidth = 5.6;
    c.beginPath(); c.moveTo(x0, top); c.lineTo(x0, bot); c.stroke();
    c.lineWidth = 3.4;
    c.beginPath(); c.arc(x0 + 4.5, top + 11, 4.5, Math.PI * 0.5, Math.PI * 1.65); c.stroke();
    c.beginPath(); c.moveTo(x0, top + 20); c.quadraticCurveTo(x0 - 8, top + 29, x0 + 2, top + 35); c.stroke();
    c.beginPath(); c.arc(x0 - 3.5, bot - 9, 3.6, 0, Math.PI * 1.45); c.stroke();
    c.beginPath(); c.arc(x0 + 4, bot - 2, 2.6, 0, Math.PI * 2); c.stroke();
  };
  word(170, 62); word(226, 68); word(288, 60); word(348, 66); word(406, 58);
  // Chinese 图书馆 golden characters (large & bold like lib_close.jpg)
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold 76px "STKaiti", "KaiTi", "SimSun", "Microsoft YaHei", serif';
  c.fillText('图', 578, 51);
  c.fillText('书', 710, 51);
  c.fillText('馆', 842, 51);
  c.restore();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class SouthCampusScene {
  constructor(scene, horizon, isMobile = false) {
    this.scene = scene;
    this.horizon = horizon;
    this.isMobile = isMobile;
    this.group = new THREE.Group();
    this.waterGroup = new THREE.Group();
    this.lightsGroup = new THREE.Group();
    this.flagGroup = new THREE.Group();
    this.bakeGroup = new THREE.Group();
    this.group.add(this.bakeGroup);
    this.group.add(this.waterGroup);
    this.group.add(this.flagGroup);
    this.group.add(this.lightsGroup);
    scene.add(this.group);

    this.rand = mulberry32(20270101);
    this.roadSegments = [];
    this.boxBlockers = [];
    this.circleBlockers = [];

    this._createMaterials();
    this._buildGroundAndPlaza();
    this._buildZhuoyueBuilding();
    this._buildFlagpoles();
    this._buildEastLake();
    this._buildSportsZone();
    this._buildRoadNetwork();
    this._buildSurroundingBuildings();
    this._buildEastGate();
    this._buildSouthGarden();
    this._buildLandscapeTrees();
    this._buildDistantCityAndMountain();
    this._buildLights();
    this._bakeStaticMeshes();
    this._loadLandmarkModels();
  }

  _createMaterials() {
    const mainF = createFacadeTextures({ seed: 202709, litRatio: 0.23, warmBias: 0.72, paired: true });
    const towerF = createFacadeTextures({ seed: 202711, litRatio: 0.26, warmBias: 0.68, paired: true });
    const wingF = createFacadeTextures({ seed: 195709, litRatio: 0.28, warmBias: 0.74, paired: true });
    const sideF = createFacadeTextures({ seed: 202702, litRatio: 0.32, warmBias: 0.72, paired: true, baseBrick: '#672c26', bandBrick: '#843c32' });
    const curtain = createCurtainTextures();
    const resF = createResidentialTextures();
    const granite = createGraniteTexture();

    const mkWall = (tex, emInt = 0.85) => new THREE.MeshStandardMaterial({
      map: tex.map, emissiveMap: tex.emissiveMap, emissive: new THREE.Color(0xffffff),
      emissiveIntensity: emInt, roughness: 0.84, metalness: 0.03,
    });

    this._materials = {
      mainWallMat: mkWall(mainF, 0.85),
      towerWallMat: mkWall(towerF, 0.85),
      wingWallMat: mkWall(wingF, 0.88),
      sideWallMat: mkWall(sideF, 0.82),
      curtainMat: new THREE.MeshStandardMaterial({
        map: curtain.map, emissiveMap: curtain.emissiveMap, emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.85, roughness: 0.22, metalness: 0.62,
      }),
      lobbyGlassMat: new THREE.MeshStandardMaterial({
        color: 0x284e5e, emissive: 0x6e5a38, emissiveIntensity: 0.35, roughness: 0.2, metalness: 0.6,
      }),
      domeRibMat: new THREE.MeshStandardMaterial({
        color: 0x8a4230, emissive: 0x4d1f10, emissiveIntensity: 0.65, roughness: 0.5, metalness: 0.55,
      }),
      domeCoreMat: new THREE.MeshStandardMaterial({
        color: 0x231a16, emissive: 0x7c3a14, emissiveIntensity: 0.34, roughness: 0.36, metalness: 0.5,
      }),
      finialMat: new THREE.MeshStandardMaterial({
        color: 0xa87c44, emissive: 0x5a3412, emissiveIntensity: 0.5, roughness: 0.38, metalness: 0.72,
      }),
      beaconMat: new THREE.MeshBasicMaterial({ color: 0xff3b28 }),
      ledStripMat: new THREE.MeshBasicMaterial({ color: 0xffc982 }),
      ledCoolMat: new THREE.MeshBasicMaterial({ color: 0xdff2ff }),
      stoneBeige: new THREE.MeshStandardMaterial({ color: 0xcbb899, roughness: 0.76, metalness: 0.02 }),
      stoneCream: new THREE.MeshStandardMaterial({ color: 0xa9a196, roughness: 0.78, metalness: 0.03 }),
      stoneDark: new THREE.MeshStandardMaterial({ color: 0x3a3c42, roughness: 0.75, metalness: 0.08 }),
      stoneCurb: new THREE.MeshStandardMaterial({ color: 0x8e8a80, roughness: 0.72, metalness: 0.04 }),
      plazaMat: new THREE.MeshStandardMaterial({
        map: granite, emissiveMap: granite, emissive: new THREE.Color(0x8c7658), emissiveIntensity: 0.42,
        roughness: 0.6, metalness: 0.05,
      }),
      sidewalkMat: new THREE.MeshStandardMaterial({
        map: granite, color: 0x9b968d, emissive: 0x2e2a24, emissiveIntensity: 0.45, roughness: 0.8,
      }),
      roofMat: new THREE.MeshStandardMaterial({ map: createRoofTexture('#383c43'), roughness: 0.9, metalness: 0.06 }),
      roofLightGreyMat: new THREE.MeshStandardMaterial({ map: createRoofTexture('#7c8086', 'rgba(40,44,50,0.5)'), roughness: 0.82, metalness: 0.1, side: THREE.DoubleSide }),
      metalRoofMat: new THREE.MeshStandardMaterial({ map: createMetalRoofTexture(), emissive: 0x8893a4, emissiveIntensity: 0.24, roughness: 0.72, metalness: 0.06 }),
      whiteCanopyMat: new THREE.MeshStandardMaterial({
        color: 0xe4e8ef, emissive: 0x4a4d55, emissiveIntensity: 0.45, roughness: 0.5, metalness: 0.06, side: THREE.DoubleSide,
      }),
      brickTrimMat: new THREE.MeshStandardMaterial({ color: 0x6e2c26, roughness: 0.85 }),
      latticeRustMat: new THREE.MeshStandardMaterial({ color: 0x5e2a23, emissive: 0x2a0e08, emissiveIntensity: 0.4, roughness: 0.72 }),
      slotCrownMat: new THREE.MeshStandardMaterial({ map: createSlotCrownTexture(), roughness: 0.8 }),
      steelMat: new THREE.MeshStandardMaterial({ color: 0xd4dae3, roughness: 0.28, metalness: 0.85 }),
      asphaltMat: new THREE.MeshStandardMaterial({ color: 0x252830, roughness: 0.88, metalness: 0.04 }),
      asphaltLightMat: new THREE.MeshStandardMaterial({ color: 0x32353d, roughness: 0.88, metalness: 0.03 }),
      turfMat: new THREE.MeshStandardMaterial({ color: 0x2f6c3e, emissive: 0x1c4a28, emissiveIntensity: 0.75, roughness: 0.92 }),
      hedgeMat: new THREE.MeshStandardMaterial({ color: 0x24492b, emissive: 0x0c1b0f, emissiveIntensity: 0.4, roughness: 0.94 }),
      trunkMat: new THREE.MeshStandardMaterial({ color: 0x33271f, roughness: 0.95 }),
      treeMat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
      trackMat: new THREE.MeshStandardMaterial({ color: 0xa63c30, emissive: 0x3a100c, emissiveIntensity: 0.45, roughness: 0.85, side: THREE.DoubleSide }),
      laneLineMat: new THREE.MeshBasicMaterial({ color: 0xcfc9be, side: THREE.DoubleSide }),
      courtMat: (() => {
        const ct = createCourtComplexTexture();
        return new THREE.MeshStandardMaterial({
          map: ct, emissiveMap: ct,
          emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.55, roughness: 0.72,
        });
      })(),
      pitchMat: new THREE.MeshStandardMaterial({
        map: createPitchTexture(), emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.42, roughness: 0.8,
      }),
      lampHeadMat: new THREE.MeshBasicMaterial({ color: 0xb09c7a }),
      floodHeadMat: new THREE.MeshBasicMaterial({ color: 0xe8f4ff }),
      bannerMat: new THREE.MeshStandardMaterial({ map: createBannerTexture(), emissive: 0x380914, emissiveIntensity: 0.6, side: THREE.DoubleSide, roughness: 0.8 }),
      solarPanelMat: new THREE.MeshStandardMaterial({ color: 0x162436, roughness: 0.25, metalness: 0.6 }),
      yellowMat: new THREE.MeshStandardMaterial({ color: 0xc89b28, roughness: 0.6 }),
      barrierWhiteMat: new THREE.MeshStandardMaterial({ color: 0xd5d2c8, roughness: 0.6 }),
      emblemMat: (() => {
        const et = createEmblemTexture();
        return new THREE.MeshStandardMaterial({
          color: 0xffffff, map: et, emissive: 0xffffff, emissiveMap: et, emissiveIntensity: 0.46,
          roughness: 0.38, metalness: 0.32, alphaTest: 0.5, side: THREE.DoubleSide,
        });
      })(),
      goldRingMat: new THREE.MeshStandardMaterial({ color: 0xe4bc62, emissive: 0x8a5e1a, emissiveIntensity: 0.65, roughness: 0.35, metalness: 0.8 }),
      chinaFlagTex: createChinaFlagTexture(),
      blueFlagTex: createBlueFlagTexture(),
      resWallMat: new THREE.MeshStandardMaterial({
        map: resF.map, emissiveMap: resF.emissiveMap, emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.9, roughness: 0.86,
      }),
      farCityMat: new THREE.MeshStandardMaterial({ color: 0x242d3d, emissive: 0x101724, emissiveIntensity: 0.6, roughness: 0.92 }),
    };
    // Pitch emissive uses its own canvas texture (map is sRGB, emissiveMap same texture object is fine)
    this._materials.pitchMat.emissiveMap = this._materials.pitchMat.map;
  }

  // -- Geometry helpers (all go to bakeGroup unless parent/noBake specified) --
  _mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, parent = this.bakeGroup) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  }

  _addBox(w, h, d, x, yBottom, z, mat, tileW = 16, tileH = 15.2, ry = 0, parent = this.bakeGroup) {
    return this._mesh(makeScaledBox(w, h, d, tileW, tileH), mat, x, yBottom + h / 2, z, 0, ry, 0, parent);
  }

  // Roof slab with roof material on top of a wall block
  _addWallBlock(w, h, d, x, yBottom, z, wallMat, tileW = 16, tileH = 15.2) {
    this._addBox(w, h, d, x, yBottom, z, wallMat, tileW, tileH);
    this._addBox(w + 0.5, 0.38, d + 0.5, x, yBottom + h - 0.15, z, this._materials.roofMat, 10, 10);
  }

  _addRoadPolyline(pts2D, width = 12, median = false, registerBlocker = true) {
    const M = this._materials;
    // Curve through control points using CatmullRom (in XZ)
    const v3 = pts2D.map((p) => new THREE.Vector3(p[0], 0, p[1]));
    const curve = new THREE.CatmullRomCurve3(v3, false, 'catmullrom', 0.35);
    const len = curve.getLength();
    const samples = Math.max(12, Math.ceil(len / 4));
    const pts = curve.getPoints(samples).map((p) => new THREE.Vector2(p.x, p.z));
    // Sidewalks & asphalt & curbs
    const swPtsOuter = width + 7;
    this._mesh(makeRibbonGeo(pts, swPtsOuter, 0.006), M.sidewalkMat);
    this._mesh(makeRibbonGeo(pts, width, 0.014), M.asphaltMat);
    if (median) {
      this._mesh(makeRibbonGeo(pts, 3.0, 0.028), M.stoneCurb);
      this._mesh(makeRibbonGeo(pts, 2.4, 0.065), M.hedgeMat);
    }
    if (registerBlocker) {
      for (let i = 0; i < pts.length - 1; i++) {
        this.roadSegments.push({ ax: pts[i].x, az: pts[i].y, bx: pts[i + 1].x, bz: pts[i + 1].y, r: width * 0.5 + 4 });
      }
    }
    return curve;
  }

  _buildLatticeCrown(cx, yBase, cz, w, d, h) {
    const M = this._materials;
    const t = 0.26;
    // bottom & top frames
    for (const yy of [yBase, yBase + h - t]) {
      this._addBox(w, t, t, cx, yy, cz - d / 2, M.latticeRustMat);
      this._addBox(w, t, t, cx, yy, cz + d / 2, M.latticeRustMat);
      this._addBox(t, t, d, cx - w / 2, yy, cz, M.latticeRustMat);
      this._addBox(t, t, d, cx + w / 2, yy, cz, M.latticeRustMat);
    }
    const nx = 6, nz = 5;
    for (let i = 0; i <= nx; i++) {
      const x = cx - w / 2 + (w * i) / nx;
      this._addBox(t * 0.8, h, t * 0.8, x, yBase, cz - d / 2, M.latticeRustMat);
      this._addBox(t * 0.8, h, t * 0.8, x, yBase, cz + d / 2, M.latticeRustMat);
    }
    for (let j = 0; j <= nz; j++) {
      const z = cz - d / 2 + (d * j) / nz;
      this._addBox(t * 0.8, h, t * 0.8, cx - w / 2, yBase, z, M.latticeRustMat);
      this._addBox(t * 0.8, h, t * 0.8, cx + w / 2, yBase, z, M.latticeRustMat);
    }
    // Mid rail
    const ym = yBase + h * 0.52;
    this._addBox(w, t * 0.7, t * 0.7, cx, ym, cz - d / 2, M.latticeRustMat);
    this._addBox(w, t * 0.7, t * 0.7, cx, ym, cz + d / 2, M.latticeRustMat);
  }

  // Open steel lattice rib dome with dark inner glass core & stacked finial spire
  _buildLatticeDome(cx, yBase, cz, R, isMain) {
    const M = this._materials;
    const yH = R * 0.72;
    // Inner core hemisphere
    const core = new THREE.SphereGeometry(R * 0.96, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2);
    core.scale(1, yH / R, 1);
    this._mesh(core, M.domeCoreMat, cx, yBase, cz);

    const ribR = isMain ? 0.13 : 0.095;
    // Meridian ribs
    const nRibs = isMain ? 28 : 22;
    for (let k = 0; k < nRibs; k++) {
      const phi = (k / nRibs) * Math.PI * 2;
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const th = (i / 10) * (Math.PI / 2);
        const r = R * Math.cos(th);
        const y = yH * Math.sin(th);
        pts.push(new THREE.Vector3(cx + r * Math.cos(phi), yBase + y, cz + r * Math.sin(phi)));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      this._mesh(new THREE.TubeGeometry(curve, 12, ribR, 5, false), M.domeRibMat);
    }
    // Latitude rings
    for (const frac of [0.0, 0.18, 0.36, 0.54, 0.72, 0.88]) {
      const th = (frac * Math.PI) / 2;
      const rr = R * Math.cos(th);
      const yy = yBase + yH * Math.sin(th);
      const tor = new THREE.TorusGeometry(rr, ribR * 1.1, 6, 48);
      tor.rotateX(Math.PI / 2);
      this._mesh(tor, M.domeRibMat, cx, yy, cz);
    }
    // Ring LED halo at dome base
    const baseRing = new THREE.TorusGeometry(R * 1.01, 0.13, 6, 48);
    baseRing.rotateX(Math.PI / 2);
    this._mesh(baseRing, M.ledStripMat, cx, yBase + 0.05, cz);

    // Compact apex finial: low cupola drum + small bead + short collar + slim needle (front.jpg real ratio)
    let fy = yBase + yH - 0.1;
    const cupH = isMain ? 0.72 : 0.5;
    this._mesh(new THREE.CylinderGeometry(R * 0.11, R * 0.14, cupH, 16), M.finialMat, cx, fy + cupH / 2, cz);
    fy += cupH;
    this._mesh(new THREE.SphereGeometry(R * 0.095, 14, 10), M.finialMat, cx, fy + 0.22, cz);
    fy += 0.44;
    const stemH = isMain ? 0.55 : 0.4;
    this._mesh(new THREE.CylinderGeometry(R * 0.045, R * 0.085, stemH, 12), M.finialMat, cx, fy + stemH / 2, cz);
    fy += stemH;
    const spireH = isMain ? 1.85 : 1.2;
    this._mesh(new THREE.CylinderGeometry(0.03, 0.11, spireH, 8), M.finialMat, cx, fy + spireH / 2, cz);
    this._mesh(new THREE.SphereGeometry(0.2, 10, 8), M.beaconMat, cx, fy + spireH + 0.08, cz);
  }

  _buildGroundAndPlaza() {
    const M = this._materials;
    // Campus ground (dark lawn, replaces former bay water)
    const groundGeo = new THREE.PlaneGeometry(4200, 4200);
    groundGeo.rotateX(-Math.PI / 2);
    this._mesh(groundGeo, new THREE.MeshStandardMaterial({ color: 0x17261b, roughness: 0.96 }), 0, -0.03, 0);

    // Main 国旗广场 granite square: x ∈ [-45, 45], z ∈ [-88, 20]
    this._addBox(90, 0.1, 108, 0, -0.04, -34, M.plazaMat, 8, 8);

    // Flanking granite apron north-east connecting toward lake north road & west terrace
    this._addBox(38, 0.08, 26, -66, -0.04, -74, M.plazaMat, 8, 8);
    this._addBox(26, 0.08, 36, 56, -0.04, -74, M.plazaMat, 8, 8);

    // True 8-riser ceremonial granite steps rising 0.12m per tread to 0.96m terrace at colonnade foot
    // Run from z = -86.6 (south bottom riser) to z = -95.5 (top landing); each box is solid down to ground
    for (let s = 0; s < 8; s++) {
      const zFront = -86.6 - s * 1.1;
      const backZ = -95.5;
      const d = zFront - backZ;
      this._addBox(66 - s * 0.4, (s + 1) * 0.12, d, 0, 0, (zFront + backZ) / 2, M.stoneCream, 8, 8);
    }
    // Full-width raised stone terrace under colonnade & 卓越楼 (top y = 0.96, front edge z = -95.5)
    this._addBox(196, 0.96, 31, 0, 0, -111, M.stoneCream, 8, 8);

    // Central reflecting water canal with cross stone bridges & protruding square platforms (front.jpg signature)
    // Canal channel x ∈ [-7.2, 7.2], water segments between bridges
    const segs = [[-57, -42], [-36, -21], [-15, 0], [6, 19]];
    // Stone canal basin walls (continuous side curbs with dark inner shadow)
    this._addBox(0.7, 0.55, 79, -7.7, -0.02, -19, M.stoneCurb);
    this._addBox(0.7, 0.55, 79, 7.7, -0.02, -19, M.stoneCurb);
    // Dark basin floor slightly above ground under water to frame water edges cleanly
    this._addBox(15, 0.02, 79, 0, -0.025, -19, M.stoneDark);
    for (const [z0, z1] of segs) {
      const w = 14.4, l = z1 - z0, zc = (z0 + z1) / 2;
      const wg = new THREE.PlaneGeometry(w, l);
      wg.rotateX(-Math.PI / 2);
      const wm = new THREE.Mesh(wg, this._makeWaterMaterial(0.00065));
      wm.position.set(0, 0.03, zc);
      this.waterGroup.add(wm);
    }
    // Cross bridges between water segments + wider square side platforms (like front.jpg)
    for (const zb of [-39, -18, 3]) {
      this._addBox(17.5, 0.28, 6.4, 0, 0.26, zb, M.stoneCream, 8, 8);
      // Square protruding stone platforms on both sides of bridge
      this._addBox(5.2, 0.3, 6.4, -11.5, 0.22, zb, M.stoneCream);
      this._addBox(5.2, 0.3, 6.4, 11.5, 0.22, zb, M.stoneCream);
    }
    // South end stone slab & north start slab
    this._addBox(16, 0.3, 4.4, 0, 0.26, 20.6, M.stoneCream);
    this._addBox(16, 0.3, 3.5, 0, 0.26, -58.4, M.stoneCream);

    // Square granite cube stools along canal (characteristic blocks seen in front.jpg)
    for (let z = -52; z <= 16; z += 17) {
      for (const x of [-21, 21]) {
        this._addBox(2.2, 0.95, 2.2, x, 0.04, z, M.stoneCream);
        this._addBox(1.8, 0.12, 1.8, x, 0.99, z, M.stoneCurb);
      }
    }

    // Flowerbeds / planter squares along plaza edges
    for (const sx of [-1, 1]) {
      for (const z of [-74, -44, -12, 12]) {
        this._addBox(5.2, 0.65, 5.2, sx * 40, 0, z, M.stoneCurb);
        this._addBox(4.4, 0.4, 4.4, sx * 40, 0.6, z, M.hedgeMat);
        this.boxBlockers.push({ x0: sx * 40 - 3, x1: sx * 40 + 3, z0: z - 3, z1: z + 3 });
      }
    }
  }

  _buildZhuoyueBuilding() {
    const M = this._materials;
    const frontZ = -100; // main wall front plane; colonnade piers at z ≈ -95.8 (measured from front.jpg 9.82px/m)

    // 1) Central colonnade: 13 slender stone piers (1.0m sq, ~3.05m pitch) on the 0.96m terrace, top at y = 9.2m
    //    Central ceremonial gateway widened (piers i=5 & i=7 nudged outward to x=∓3.95, i=6 omitted) -> 6.9m clear passage.
    const colZ = -95.8;
    for (let i = 0; i < 13; i++) {
      if (i === 6) continue;
      let x = -18.3 + i * 3.05;
      if (i === 5) x = -3.95;
      if (i === 7) x = 3.95;
      this._addBox(1.32, 0.22, 1.32, x, 0.96, colZ, M.stoneCream);
      this._addBox(1.0, 6.25, 1.0, x, 1.18, colZ, M.stoneBeige);
      this._addBox(1.3, 0.24, 1.3, x, 7.43, colZ, M.stoneCream);
    }
    // Colonnade stone entablature (y 7.67..9.2) + top cornice lip
    this._addBox(42.8, 1.53, 6.8, 0, 7.67, -97.8, M.stoneBeige);
    this._addBox(43.5, 0.22, 7.3, 0, 8.98, -97.8, M.stoneCream);
    // Warm LED under soffit line
    this._addBox(41.8, 0.13, 0.18, 0, 7.58, -94.45, M.ledStripMat);
    // Red banner strip on entablature frieze (subtle festive band seen in reference videos)
    this._addBox(28.0, 0.72, 0.08, 0, 8.06, -94.36, M.bannerMat, 28, 0.72);
    // Recessed glass lobby split around central ground passage (|x| < 6.4 open straight through)
    this._addBox(11.5, 6.71, 0.6, -12.25, 0.96, frontZ + 0.1, M.lobbyGlassMat);
    this._addBox(11.5, 6.71, 0.6, 12.25, 0.96, frontZ + 0.1, M.lobbyGlassMat);
    for (let x = -17.5; x <= 17.5; x += 2.5) {
      if (Math.abs(x) < 6.4) continue;
      this._addBox(0.14, 6.55, 0.12, x, 0.96, frontZ + 0.45, M.steelMat);
    }

    // 2) Central tall block: ground level (y = 0.96..7.67) left/right wings + illuminated through-passage;
    //    upper block (y = 7.67..40.6) continuous brick facade, 11 window rows at 3.06m floor pitch (tileH = 12.24)
    this._addBox(12.1, 6.71, 24, -12.55, 0.96, -112, M.mainWallMat, 11.4, 12.24);
    this._addBox(12.1, 6.71, 24, 12.55, 0.96, -112, M.mainWallMat, 11.4, 12.24);
    this._addWallBlock(37.2, 32.93, 24, 0, 7.67, -112, M.mainWallMat, 11.4, 12.24);

    // Polished stone floor & clean ceiling soffit running all the way through to north exit (z -95.5 .. -131.2)
    this._addBox(13.2, 0.08, 36.0, 0, 0.88, -113.4, M.stoneCream);
    this._addBox(12.9, 0.08, 36.0, 0, 7.57, -113.4, M.stoneCream);
    for (const zz of [-99, -105, -111, -117, -123, -129]) {
      this._addBox(8.0, 0.1, 0.3, 0, 7.48, zz, M.ledStripMat);
    }
    for (const sx of [-1, 1]) {
      this._addBox(0.13, 0.2, 30, sx * 6.44, 2.35, -113, M.ledStripMat);
    }
    // Fine LED horizontal accent lines along selected floor cornices (night.jpg signature)
    for (const yy of [15.5, 21.6, 27.7, 33.8]) {
      this._addBox(36.6, 0.13, 0.2, 0, yy, frontZ + 0.12, M.ledStripMat);
    }

    // 校徽 set into a clean square brick niche replacing top-center window bays (like f_03_40.3 close-up)
    const emblemY = 38.2;
    // Recessed square lattice niche matching winter close-up: 3 blue square windows per side + beige grid + 3 white ornaments on drum
    this._addBox(8.6, 6.8, 0.52, 0, 34.5, frontZ + 0.08, M.brickTrimMat); // front face frontZ+0.34
    this._addBox(0.15, 6.78, 0.10, -4.22, 34.51, frontZ + 0.36, M.stoneBeige);
    this._addBox(0.15, 6.78, 0.10, 4.22, 34.51, frontZ + 0.36, M.stoneBeige);
    this._addBox(8.58, 0.15, 0.10, 0, 34.52, frontZ + 0.36, M.stoneBeige);
    this._addBox(8.58, 0.15, 0.10, 0, 41.14, frontZ + 0.36, M.stoneBeige);
    for (const lx of [-4.08, -3.24, 3.24, 4.08]) {
      this._addBox(0.09, 6.4, 0.08, lx, 35.0, frontZ + 0.35, M.stoneBeige);
    }
    for (const fy of [35.48, 36.31, 37.59, 38.81, 40.09, 40.92]) {
      this._addBox(1.04, 0.09, 0.08, -3.62, fy, frontZ + 0.35, M.stoneBeige);
      this._addBox(1.04, 0.09, 0.08, 3.62, fy, frontZ + 0.35, M.stoneBeige);
    }
    const southWinMat = new THREE.MeshStandardMaterial({
      color: 0x142b38, emissive: 0x1b425c, emissiveIntensity: 0.42, roughness: 0.2, metalness: 0.55,
    });
    for (const sxw of [-1, 1]) {
      for (const wy of [36.95, 38.2, 39.45]) {
        const wx = sxw * 3.65;
        this._mesh(new THREE.BoxGeometry(0.52, 0.52, 0.04), southWinMat, wx, wy, frontZ + 0.335);
        this._addBox(0.07, 0.68, 0.08, wx - 0.30, wy - 0.34, frontZ + 0.36, M.stoneBeige);
        this._addBox(0.07, 0.68, 0.08, wx + 0.30, wy - 0.34, frontZ + 0.36, M.stoneBeige);
        this._addBox(0.53, 0.07, 0.08, wx, wy - 0.34, frontZ + 0.36, M.stoneBeige);
        this._addBox(0.53, 0.07, 0.08, wx, wy + 0.27, frontZ + 0.36, M.stoneBeige);
      }
    }
    // Bronze-gold relief medallion (all lattice bars sit at <= frontZ+0.40, disc at frontZ+0.44 -> zero overlap)
    this._mesh(new THREE.CircleGeometry(2.58, 64), M.emblemMat, 0, emblemY, frontZ + 0.44, 0, 0, 0);
    const rim = new THREE.TorusGeometry(2.63, 0.10, 12, 64);
    this._mesh(rim, M.goldRingMat, 0, emblemY, frontZ + 0.455);
    // Brick frieze with vertical LED dashes & small square stone reliefs above top window row
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const fx = sx * (6.4 + k * 2.6);
        this._addBox(0.16, 0.75, 0.12, fx, 39.45, frontZ + 0.12, M.ledStripMat);
      }
    }

    // Central stepped brick crown (2 shallow tiers, top y = 43.1) + short drum + open steel lattice dome
    this._addWallBlock(28.0, 1.3, 20, 0, 40.6, -110, M.brickTrimMat, 11.4, 12.24);
    this._addWallBlock(21.0, 1.2, 16, 0, 41.9, -109, M.brickTrimMat, 11.4, 12.24);
    this._mesh(new THREE.CylinderGeometry(5.8, 6.0, 1.0, 36), M.towerWallMat, 0, 43.6, -108);
    // Smooth mauve-red brick relief panel right above niche top border (front z=-99.67, clear of tier-1/2 slabs at -99.75/-100.75)
    const southOrnMat = new THREE.MeshStandardMaterial({
      color: 0xf4ede0, emissive: 0x6b5c45, emissiveIntensity: 0.42, roughness: 0.55,
    });
    const southInsetRedMat = new THREE.MeshStandardMaterial({
      color: 0x4a1510, emissive: 0x1e0503, emissiveIntensity: 0.28, roughness: 0.85,
    });
    this._addBox(7.6, 1.74, 0.14, 0, 41.30, -99.74, M.brickTrimMat); // y 41.30..43.04, front -99.67
    // 3 small cream square frames with recessed dark-red cores (y center 42.62) + 3 aligned vertical stone strips below (y 41.32..42.14)
    const ornXs = [-1.65, 0, 1.65];
    for (const ox of ornXs) {
      const cy = 42.62, ow = 0.50, oh = 0.48, bt = 0.10, bz = -99.61;
      this._addBox(ow, bt, 0.12, ox, cy + oh / 2 - bt, bz, southOrnMat, 1, 1);
      this._addBox(ow, bt, 0.12, ox, cy - oh / 2, bz, southOrnMat, 1, 1);
      this._addBox(bt, oh - 2 * bt, 0.12, ox - (ow - bt) / 2, cy - (oh - 2 * bt) / 2, bz, southOrnMat, 1, 1);
      this._addBox(bt, oh - 2 * bt, 0.12, ox + (ow - bt) / 2, cy - (oh - 2 * bt) / 2, bz, southOrnMat, 1, 1);
      this._addBox(ow - 2 * bt, oh - 2 * bt, 0.025, ox, cy - (oh - 2 * bt) / 2, -99.665, southInsetRedMat, 1, 1);
      this._addBox(0.20, 0.82, 0.14, ox, 41.32, -99.60, southOrnMat, 1, 1);
    }
    for (const ox of [-2.55, 2.55]) {
      this._addBox(0.20, 0.82, 0.14, ox, 41.32, -99.60, southOrnMat, 1, 1);
    }
    // Lower cream architrave fascia just below niche bottom border (y 33.74..34.52) + 3 aligned white square ornaments with dark cores
    this._addBox(8.4, 0.78, 0.20, 0, 33.74, -99.72, M.stoneBeige);
    for (const ox of ornXs) {
      this._addBox(0.36, 0.36, 0.12, ox, 33.95, -99.57, southOrnMat, 1, 1); // y 33.95..34.31, front -99.51
      this._addBox(0.18, 0.18, 0.03, ox, 34.04, -99.50, southInsetRedMat, 1, 1); // dark square center proud of cream face
    }
    this._buildLatticeDome(0, 44.1, -108, 6.1, true); // spire tip ~52.2m (main parapet ratio ~1.28)

    // 3) Twin vertical-glass curtain towers & small domes above (measured centers x = ±23m)
    for (const sx of [-1, 1]) {
      const cx = sx * 23.0;
      this._addBox(8.8, 34.84, 25, cx, 0.96, -112.5, M.towerWallMat, 11.4, 12.24);
      // Continuous blue-grey vertical glass curtain wall strip from colonnade top (9.2) to slot crown (35.8)
      this._addBox(4.5, 26.6, 0.35, cx, 9.2, frontZ + 0.12, M.curtainMat, 4.5, 12);
      this._addBox(1.0, 26.8, 0.55, cx - 2.75, 9.2, frontZ + 0.1, M.brickTrimMat);
      this._addBox(1.0, 26.8, 0.55, cx + 2.75, 9.2, frontZ + 0.1, M.brickTrimMat);
      this._addBox(0.14, 26.6, 0.2, cx - 2.3, 9.2, frontZ + 0.2, M.ledStripMat);
      this._addBox(0.14, 26.6, 0.2, cx + 2.3, 9.2, frontZ + 0.2, M.ledStripMat);

      // Brick slot-crown band above glass strip (y 35.8..40.9) slightly proud of main parapet
      this._addBox(9.0, 5.1, 23, cx, 35.8, -112.2, M.slotCrownMat, 12, 5.1);
      this._addBox(9.5, 0.4, 23.5, cx, 40.85, -112.2, M.roofMat);
      // Stepped square drum + short round drum + small lattice dome (spire tip ~48.6m, ~3.5m below main dome)
      this._addBox(9.2, 0.95, 9.2, cx, 40.9, -108, M.towerWallMat, 11.4, 12.24);
      this._addBox(7.6, 0.85, 7.6, cx, 41.85, -108, M.towerWallMat, 11.4, 12.24);
      this._mesh(new THREE.CylinderGeometry(4.2, 4.4, 0.9, 32), M.towerWallMat, cx, 43.15, -108);
      this._buildLatticeDome(cx, 43.6, -108, 4.15, false);
    }

    // 4) Stepped inner shoulders between glass towers and outer lattice-crown blocks (x = ±32.2)
    for (const sx of [-1, 1]) {
      const cx = sx * 32.2;
      this._addWallBlock(9.6, 32.4, 22, cx, 0.96, -111.5, M.wingWallMat, 11.4, 12.24);
      this._addBox(9.8, 0.13, 0.2, cx, 33.1, frontZ - 0.35, M.ledStripMat);
    }

    // 5) Blocks with prominent open rooftop lattice crowns (measured x = ±42.5m, frame rises to ~45m)
    for (const sx of [-1, 1]) {
      const cx = sx * 42.5;
      this._addWallBlock(10.6, 38.8, 22, cx, 0.96, -111.5, M.wingWallMat, 11.4, 12.24);
      this._buildLatticeCrown(cx, 39.75, -108.5, 9.4, 8.6, 5.2);
      this._addBox(10.4, 0.13, 0.2, cx, 39.5, frontZ - 0.38, M.ledStripMat);
    }

    // 6) Rounded blue-glass cylindrical stair towers (measured x = ±35.2m, projecting forward of facade)
    for (const sx of [-1, 1]) {
      const gx = sx * 35.2, gz = -99.3, r = 3.55, ch = 21.8;
      this._mesh(makeScaledCylinder(r, r, ch, 28, 6, 12, false), M.curtainMat, gx, 0.96 + ch / 2, gz);
      this._mesh(new THREE.CylinderGeometry(r + 0.25, r + 0.25, 0.5, 28), M.stoneCream, gx, 0.96 + ch + 0.2, gz);
      this._mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.28, 28), M.roofMat, gx, 0.96 + ch + 0.55, gz);
      for (let y = 4.6; y < 21.8; y += 3.65) {
        this._mesh(new THREE.CylinderGeometry(r + 0.06, r + 0.06, 0.2, 28), M.steelMat, gx, y, gz);
      }
    }

    // 7) Stepped outer side wings (x = ±55.5) & long 6-storey outer wings to x = ±97 (total width ~194m)
    for (const sx of [-1, 1]) {
      const cx = sx * 55.5;
      this._addWallBlock(14, 24.0, 22, cx, 0.96, -111.5, M.wingWallMat, 11.4, 12.24);
      this._addBox(11.6, 1.9, 19, cx, 24.9, -111.5, M.wingWallMat, 11.4, 12.24);
      this._addBox(12, 0.36, 19.4, cx, 26.8, -111.5, M.roofMat);
      this._addBox(13.8, 0.13, 0.2, cx, 24.7, frontZ - 0.38, M.ledStripMat);
    }
    for (const sx of [-1, 1]) {
      const cx = sx * 79.75;
      this._addWallBlock(34.5, 18.8, 22, cx, 0.96, -111.5, M.wingWallMat, 11.4, 12.24);
      this._addBox(34.8, 0.48, 22.4, cx, 19.6, -111.5, M.brickTrimMat);
      this._addBox(20, 0.5, 3.0, cx, 19.8, -113, M.lobbyGlassMat);
      this._addBox(34.0, 0.13, 0.2, cx, 19.2, frontZ - 0.38, M.ledStripMat);
    }

    // 8) North back massing split around central passage (passage stays open |x| < 6.4 all the way to z = -131.5)
    this._addBox(48.0, 20.0, 7.0, -30.4, 0.96, -127.5, M.wingWallMat, 11.4, 12.24);
    this._addBox(48.0, 20.0, 7.0, 30.4, 0.96, -127.5, M.wingWallMat, 11.4, 12.24);
    this._addBox(12.8, 12.4, 7.0, 0, 7.67, -127.5, M.wingWallMat, 11.4, 12.24);
    // Ground side walls of back tunnel section (z -124 .. -131)
    this._addBox(12.1, 6.71, 7.0, -12.55, 0.96, -127.5, M.wingWallMat, 11.4, 12.24);
    this._addBox(12.1, 6.71, 7.0, 12.55, 0.96, -127.5, M.wingWallMat, 11.4, 12.24);

    // Register 卓越楼 footprint blocker for trees
    this.boxBlockers.push({ x0: -99, x1: 99, z0: -132, z1: -90 });
  }

  _buildFlagpoles() {
    const M = this._materials;
    const fz = -70;
    // Low granite flag base platform
    this._addBox(35, 0.45, 4.2, 0, 0.03, fz, M.stoneDark);
    this._addBox(33, 0.22, 3.4, 0, 0.48, fz, M.stoneCream);

    const poleSpecs = [[0, 26.5], [-13, 22.5], [13, 22.5]];
    this.flagUniforms = { uTime: { value: 0 } };
    const mkFlagMat = (tex, isSchoolFlag = false) => {
      const m = new THREE.MeshStandardMaterial({
        map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: isSchoolFlag ? 0.58 : 0.42,
        roughness: 0.72, side: THREE.DoubleSide,
      });
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = this.flagUniforms.uTime;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uTime;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            float fx = position.x / 6.4;
            transformed.z += sin(fx * 7.5 - uTime * 5.2) * 0.55 * fx + cos(fx * 12.0 - uTime * 7.1) * 0.18 * fx;
            transformed.y += sin(fx * 5.0 - uTime * 4.1) * 0.16 * fx;`);
      };
      return m;
    };
    const redFlagMat = mkFlagMat(M.chinaFlagTex, false);
    const blueFlagMat = mkFlagMat(M.blueFlagTex, true);

    for (const [x, h] of poleSpecs) {
      this._mesh(new THREE.CylinderGeometry(0.09, 0.2, h, 12), M.steelMat, x, 0.7 + h / 2, fz);
      this._mesh(new THREE.SphereGeometry(0.24, 10, 8), M.finialMat, x, 0.7 + h + 0.15, fz);
      const geo = new THREE.PlaneGeometry(6.4, 4.26, 24, 10);
      geo.translate(3.2, 0, 0);
      const flag = new THREE.Mesh(geo, x === 0 ? redFlagMat : blueFlagMat);
      flag.position.set(x + 0.12, 0.7 + h - 2.45, fz);
      flag.userData.noBake = true;
      this.flagGroup.add(flag);
    }
  }

  _buildEastLake() {
    const M = this._materials;
    // Irregular rounded-rectangle lake outline from satellite ground measurements:
    // west shore x≈57, north z≈-53, east x≈161, south z≈11, center ~(103,-20)
    const ctrl = [
      new THREE.Vector3(57, 0, -34), new THREE.Vector3(72, 0, -50), new THREE.Vector3(110, 0, -54),
      new THREE.Vector3(142, 0, -46), new THREE.Vector3(161, 0, -24), new THREE.Vector3(155, 0, -4),
      new THREE.Vector3(125, 0, 10), new THREE.Vector3(92, 0, 11), new THREE.Vector3(67, 0, 2),
      new THREE.Vector3(56, 0, -14),
    ];
    const curve = new THREE.CatmullRomCurve3(ctrl, true, 'catmullrom', 0.5);
    const v3s = curve.getPoints(120);
    const pts2 = v3s.map((p) => new THREE.Vector2(p.x, p.z));

    // Compute centroid & scale rings for coping rim & promenade
    let cx = 0, cz = 0;
    for (const p of pts2) { cx += p.x; cz += p.y; }
    cx /= pts2.length; cz /= pts2.length;
    const scaleRing = (pts, s) => pts.map((p) => new THREE.Vector2(cx + (p.x - cx) * s, cz + (p.y - cz) * s));

    // Stone embankment coping ring (outer scaled ring with inner lake hole, raised 0.48m)
    const rimOuter = scaleRing(pts2, 1.038);
    const rimGeo = makeFlatShapeGeo(rimOuter, [pts2], 0.48, 0.08);
    const rimMesh = new THREE.Mesh(rimGeo, M.stoneCream);
    rimMesh.material.side = THREE.DoubleSide;
    this.bakeGroup.add(rimMesh);
    // Vertical inner stone curb wall
    for (let i = 0; i < pts2.length; i += 3) {
      const a = pts2[i], b = pts2[(i + 3) % pts2.length];
      const mx = (a.x + b.x) / 2, mz = (a.y + b.y) / 2;
      const len = Math.hypot(b.x - a.x, b.y - a.y) + 0.15;
      const ang = Math.atan2(b.x - a.x, b.y - a.y);
      this._addBox(1.6, 0.5, len, mx + (mx - cx) * 0.012, -0.02, mz + (mz - cz) * 0.012, M.stoneCream, 8, 8, ang);
    }

    // Water surface using planar reflection RT
    const wGeo = makeFlatShapeGeo(pts2, [], 0.03, 0.05);
    const wm = new THREE.Mesh(wGeo, this._makeWaterMaterial(0.0011));
    wm.userData.noBake = true;
    this.waterGroup.add(wm);

    // Lakeside promenade ring (flat paved ring just outside coping)
    const walkOuter = scaleRing(pts2, 1.13);
    const walkGeo = makeRingBetweenCurvesGeo(walkOuter, scaleRing(pts2, 1.038), 0.05);
    this._mesh(walkGeo, M.sidewalkMat);

    // Wooded small island on north-east inside lake (visible on satellite)
    const isleX = 130, isleZ = -24;
    const isleGeo = new THREE.CylinderGeometry(8.5, 9.5, 0.75, 24);
    this._mesh(isleGeo, M.hedgeMat, isleX, 0.36, isleZ);

    // Circular tree blocker over lake (keeps random trees out of water)
    this.circleBlockers.push({ x: 108, z: -21, rx: 60, rz: 38 });

    // Lakeside globe lamp posts (soft warm-white points reflected on lake like night.jpg)
    for (let i = 0; i < 22; i++) {
      const p = scaleRing(pts2, 1.09)[Math.floor((i * pts2.length) / 22)];
      this._addBox(0.16, 4.2, 0.16, p.x, 0, p.y, M.steelMat);
      this._mesh(new THREE.SphereGeometry(0.42, 10, 8), M.lampHeadMat, p.x, 4.5, p.y);
    }
  }

  // -- Basketball courts, gymnasium & stadium from modern flythrough reference --
  _buildSportsZone() {
    const M = this._materials;

    // A) Basketball / volleyball courts cluster west of gym, north of East Lake:
    // x ∈ [148, 198], z ∈ [-170, -96] (50m x 74m complex, green courts + red surrounds + white lines)
    const ccx = 173, ccz = -133, cw = 48, cd = 74;
    this._addBox(cw + 3, 0.12, cd + 3, ccx, -0.02, ccz, M.asphaltLightMat);
    const courtGeo = new THREE.PlaneGeometry(cw, cd);
    courtGeo.rotateX(-Math.PI / 2);
    this._mesh(courtGeo, M.courtMat, ccx, 0.11, ccz);

    // Perimeter chain-link fence posts + top rails (no heavy alpha planes needed)
    for (let x = ccx - cw / 2; x <= ccx + cw / 2 + 0.1; x += 6) {
      this._addBox(0.14, 3.6, 0.14, x, 0.05, ccz - cd / 2 - 0.8, M.steelMat);
      this._addBox(0.14, 3.6, 0.14, x, 0.05, ccz + cd / 2 + 0.8, M.steelMat);
    }
    for (let z = ccz - cd / 2; z <= ccz + cd / 2 + 0.1; z += 6) {
      this._addBox(0.14, 3.6, 0.14, ccx - cw / 2 - 0.8, 0.05, z, M.steelMat);
      this._addBox(0.14, 3.6, 0.14, ccx + cw / 2 + 0.8, 0.05, z, M.steelMat);
    }
    this._addBox(cw + 2, 0.1, 0.1, ccx, 3.6, ccz - cd / 2 - 0.8, M.steelMat);
    this._addBox(cw + 2, 0.1, 0.1, ccx, 3.6, ccz + cd / 2 + 0.8, M.steelMat);

    // Tall floodlight masts around courts
    for (const [fx, fz] of [[ccx - cw / 2 - 2, ccz - 22], [ccx + cw / 2 + 2, ccz - 22], [ccx - cw / 2 - 2, ccz + 22], [ccx + cw / 2 + 2, ccz + 22]]) {
      this._addBox(0.35, 15, 0.35, fx, 0, fz, M.steelMat);
      this._addBox(2.6, 1.2, 0.3, fx, 14.4, fz, M.floodHeadMat);
    }
    // Basketball hoops on the 6 courts (2 cols x 3 rows matching texture)
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        const kx = ccx - 11.2 + c * 22.4;
        const kz = ccz - cd / 2 + 16.5 + r * 20.2;
        for (const s of [-9.5, 9.5]) {
          this._addBox(0.12, 3.2, 0.12, kx, 0.1, kz + s, M.steelMat);
          this._addBox(1.8, 1.1, 0.08, kx, 2.5, kz + s * 0.94, M.barrierWhiteMat);
        }
      }
    }
    this.boxBlockers.push({ x0: ccx - cw / 2 - 8, x1: ccx + cw / 2 + 8, z0: ccz - cd / 2 - 8, z1: ccz + cd / 2 + 8 });

    // B) Gymnasium (sports hall) at center ~(295, -156), grey metal hip roof, red brick end walls, vertical fin facade
    const gx = 295, gz = -156, gw = 106, gd = 68, gh = 19;
    // Forecourt paving pad around gym
    this._addBox(gw + 26, 0.08, gd + 24, gx, -0.03, gz, M.sidewalkMat, 8, 8);
    // Main red-brick hall body (plain brick so silver vertical fins & dark glass portals stand out)
    const gymBrickMat = createPlainBrickMaterial();
    this._addBox(gw, gh, gd, gx, 0, gz, gymBrickMat, 8, 8);
    // Hall flat fascia ring (metal coping)
    this._addBox(gw + 1.2, 0.9, gd + 1.2, gx, gh - 0.6, gz, M.stoneDark);

    // Vertical silver fins + tall dark glass curtain strips along long south/north facades (video frame 10/14 signature)
    for (const side of [-1, 1]) {
      const fz = gz + side * (gd / 2 + 0.25);
      for (let i = 0; i < 28; i++) {
        const fx = gx - gw / 2 + 6 + i * 3.4;
        // Skip the two big dark portal recesses near middle
        if (Math.abs(fx - (gx - 16)) < 5 || Math.abs(fx - (gx + 16)) < 5) continue;
        this._addBox(0.38, gh - 1.5, 0.9, fx, 0.4, fz, M.steelMat);
      }
      // Two tall dark recessed glass portals on south facade (visible in video)
      if (side === 1) {
        for (const px of [gx - 16, gx + 16]) {
          this._addBox(8.5, gh - 3, 0.7, px, 0.3, fz + 0.2, M.lobbyGlassMat);
          this._addBox(1.1, gh, 1.8, px - 5, 0, fz + 0.5, M.brickTrimMat);
          this._addBox(1.1, gh, 1.8, px + 5, 0, fz + 0.5, M.brickTrimMat);
        }
      }
    }

    // Hip roof geometry (custom prism with ridge along X)
    const hipGeo = (w, d, eaveY, ridgeY, ridgeHalf) => {
      const hw = w / 2, hd = d / 2;
      const p = [
        [-hw, eaveY, -hd], [hw, eaveY, -hd], [hw, eaveY, hd], [-hw, eaveY, hd],
        [-ridgeHalf, ridgeY, 0], [ridgeHalf, ridgeY, 0],
      ];
      const faces = [
        [0, 4, 5, 1], // north slope
        [2, 5, 4, 3], // south slope
        [3, 4, 0, 0], // west hip (triangle)
        [1, 5, 2, 2], // east hip (triangle)
      ];
      const pos = [], norm = [], uv = [];
      for (const f of faces) {
        const isTri = f[0] === 3 && f[3] === 0 || f[0] === 1 && f[3] === 2;
        const idxs = isTri ? [f[0], f[1], f[2]] : [f[0], f[1], f[2], f[0], f[2], f[3]];
        for (const k of idxs) {
          const v = p[k];
          pos.push(gx + v[0], v[1], gz + v[2]);
          norm.push(0, 1, 0);
          uv.push(v[0] / 8, v[2] / 8);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals();
      return g;
    };
    const gymRoofMat = M.metalRoofMat.clone();
    gymRoofMat.side = THREE.DoubleSide;
    // Single clean hip roof spanning full hall width with lighter ribbed metal texture
    const mainRoof = hipGeo(gw + 3, gd + 3, gh + 0.2, gh + 6.4, 38);
    this._mesh(mainRoof, gymRoofMat);
    // Dark blue-grey rooflight skylight strips sunk into the north slope (no floating slabs)
    for (let k = -3; k <= 3; k++) {
      if (Math.abs(k) === 3) continue;
      this._addBox(6.5, 0.9, 5.2, gx + k * 12, gh + 3.6, gz - 14, M.lobbyGlassMat);
    }
    // Lower east annex flat pale roof section protruding east of hall wall (matches lighter east roof block on satellite)
    this._addBox(20, 13.5, gd - 6, gx + 53 + 10, 0, gz, gymBrickMat, 8, 8);
    this._addBox(21, 0.5, gd - 5, gx + 53 + 10, 13.5, gz, M.roofLightGreyMat, 8, 8);
    for (let k = -1; k <= 1; k++) {
      this._addBox(8, 0.6, 2.2, gx + 53 + 10, 14.0, gz + k * 15, M.stoneCurb);
    }
    // Gable end tall dark glass panels (east & west ends)
    for (const sx of [-1, 1]) {
      this._addBox(0.6, gh - 4, 22, gx + sx * (gw / 2 + 0.2), 2, gz, M.lobbyGlassMat);
    }
    this.boxBlockers.push({ x0: gx - gw / 2 - 12, x1: gx + gw / 2 + 12, z0: gz - gd / 2 - 11, z1: gz + gd / 2 + 11 });

    // C) 400m standard stadium at center (268, -308), long axis along Z, white membrane canopy over west stand
    const sx = 268, sz = -308;
    const R = 44, S = 45; // outer track capsule radius & straight half length
    const trackW = 9.5;
    const outerPts = capsulePoints(sx, sz, R, S);
    const innerPts = capsulePoints(sx, sz, R - trackW, S);
    // Track apron (surround asphalt)
    this._addBox(132, 0.07, 222, sx, -0.035, sz, M.asphaltLightMat);
    // Red track ring + inner turf infield
    this._mesh(makeRingBetweenCurvesGeo(outerPts, innerPts, 0.09), M.trackMat);
    this._mesh(makeFlatShapeGeo(innerPts, [], 0.085, 0.05), M.turfMat);
    // Lane lines (7 crisp white ovals inside red track)
    for (let l = 1; l <= 7; l++) {
      const rIn = R - (trackW * l) / 8;
      const ringO = capsulePoints(sx, sz, rIn + 0.09, S, 30, 20);
      const ringI = capsulePoints(sx, sz, rIn - 0.09, S, 30, 20);
      this._mesh(makeRingBetweenCurvesGeo(ringO, ringI, 0.105), M.laneLineMat);
    }
    // Football pitch
    const pitchGeo = new THREE.PlaneGeometry(62, 108);
    pitchGeo.rotateX(-Math.PI / 2);
    this._mesh(pitchGeo, M.pitchMat, sx, 0.1, sz);
    // Goals
    for (const gzOff of [-52, 52]) {
      const gz = sz + gzOff;
      this._addBox(7.3, 0.12, 0.12, sx, 2.4, gz, M.barrierWhiteMat);
      this._addBox(0.12, 2.45, 0.12, sx - 3.65, 0, gz, M.barrierWhiteMat);
      this._addBox(0.12, 2.45, 0.12, sx + 3.65, 0, gz, M.barrierWhiteMat);
    }

    // West grandstand with continuous row of white tensile barrel-vault membrane canopies (video frames 11-13)
    const standX = sx - R - 10; // just west of track (x ≈ 214)
    const standZ0 = sz - 46, standLen = 92;
    // Stepped stand tiers (6 tiers rising toward west)
    for (let t = 0; t < 6; t++) {
      this._addBox(2.2, 0.85 * (t + 1), standLen, standX - t * 2.1, 0, sz, t % 2 === 0 ? M.brickTrimMat : M.stoneCream);
    }
    // Rear service wall (red brick) & front low wall
    this._addBox(1.6, 9.5, standLen + 2, standX - 12.5, 0, sz, M.brickTrimMat);

    // Custom barrel vault canopy bays: arch along X (from high rear west to lower front east eave), repeated along Z
    const nCanopy = 9;
    const segLen = standLen / nCanopy;
    const xW = standX - 15.5, xE = standX + 5.5; // 21m span over stand & track edge
    for (let c = 0; c < nCanopy; c++) {
      const z0 = standZ0 + segLen * c - 0.35, z1 = z0 + segLen + 0.7;
      const nx = 18, nz = 2;
      const pos = [], idx = [];
      for (let j = 0; j <= nz; j++) {
        const z = z0 + (z1 - z0) * (j / nz);
        for (let i = 0; i <= nx; i++) {
          const u = i / nx;
          const x = xW + (xE - xW) * u;
          // Vault cross-section: gently rising arch, higher over mid-west, cantilevered down to front eave
          const y = 15.6 * Math.sin(Math.PI * (0.22 + 0.62 * u)) + 5.2 - 2.0 * u;
          pos.push(x, y, z);
        }
      }
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i, b = a + 1, d = a + (nx + 1), e = d + 1;
          idx.push(a, d, b, b, d, e);
        }
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      cg.setIndex(idx);
      cg.computeVertexNormals();
      this._mesh(cg, M.whiteCanopyMat);
    }
    // Canopy support steel masts & tie struts along rear
    for (let c = 0; c <= nCanopy; c++) {
      const zc = standZ0 + segLen * c;
      this._addBox(0.5, 17.5, 0.5, xW + 3.5, 0, zc, M.steelMat);
      this._addBox(8.5, 0.35, 0.35, xW + 7.5, 17.2, zc, M.steelMat);
    }

    // East low spectator bench strip & 4 tall stadium floodlight corner masts
    this._addBox(5, 2.2, standLen * 0.8, sx + R + 5, 0, sz, M.stoneCream);
    for (const [fx, fz] of [[sx - 58, sz - 96], [sx + 58, sz - 96], [sx - 58, sz + 96], [sx + 58, sz + 96]]) {
      this._addBox(0.9, 32, 0.9, fx, 0, fz, M.steelMat);
      this._addBox(7.5, 3.6, 1.0, fx, 30.5, fz, M.floodHeadMat, 8, 8, fx < sx ? 0.5 : -0.5);
    }
    this.boxBlockers.push({ x0: sx - 68, x1: sx + 68, z0: sz - 116, z1: sz + 116 });
  }

  _buildRoadNetwork() {
    const M = this._materials;

    // 1) Ring road south & east of 国旗广场 + lake loop
    this._addRoadPolyline([[-54, -95], [-54, -30], [-52, 14], [-30, 26], [15, 27], [60, 25]], 11);
    // South shore of lake road from (60,25) around SE of lake to roundabout (223,-8)
    this._addRoadPolyline([[60, 25], [130, 22], [178, 12], [218, -2]], 11);
    // North shore of lake road from plaza NE (46,-76) curving east along lake north to roundabout via (215,-24)
    this._addRoadPolyline([[44, -80], [56, -64], [105, -62], [162, -60], [204, -44], [221, -14]], 10.5);
    // East link from lake east avenue to gym/courts road & roundabout
    this._addRoadPolyline([[162, -60], [210, -66], [221, -14]], 10.5);

    // 2) Roundabout east of lake (center 223, -8)
    const rx = 223, rz = -8;
    const disc = new THREE.CircleGeometry(17.5, 48); disc.rotateX(-Math.PI / 2);
    this._mesh(disc, M.asphaltMat, rx, 0.018, rz);
    const walk = new THREE.CircleGeometry(13.6, 48); walk.rotateX(-Math.PI / 2);
    this._mesh(walk, M.sidewalkMat, rx, 0.03, rz);
    const island = new THREE.CylinderGeometry(11.5, 11.5, 0.75, 40);
    this._mesh(island, M.hedgeMat, rx, 0.36, rz);
    // Central sculpture monument on roundabout (stylized stone ring + gold spire)
    this._mesh(new THREE.TorusGeometry(2.8, 0.45, 10, 32), M.stoneCream, rx, 4.4, rz, 0, 0.4, 0);
    this._addBox(0.6, 8.5, 0.6, rx, 0.6, rz, M.finialMat);

    // 3) 东门双幅林荫道 (Satellite-calibrated, leads into real East Gate at (438, 47.5), not old X=548):
    // Twin 10m carriageways flanking a 10m landscaped central median, plus paved gate forecourt & yellow flower roundabout.
    this._buildEastAvenueAndXilinRoad();

    // 4) Road separating basketball courts (west, x≤198) and gym (east, x≥242), then along stadium south edge
    this._addRoadPolyline([[208, -64], [216, -118], [224, -196], [256, -212], [362, -212]], 11);
    // Link from lake north road at (162,-60) into courts/gym separator road at (208,-64)
    // North perimeter avenue behind 卓越楼 connecting west side to sports road
    this._addRoadPolyline([[-210, -150], [-80, -162], [40, -162], [150, -172], [216, -188]], 12);

    // 5) South garden twin parallel avenues to 南门 circular plaza at (3, 313)
    this._addRoadPolyline([[-32, 26], [-32, 160], [-28, 276]], 12);
    this._addRoadPolyline([[38, 26], [38, 160], [32, 276]], 12);
    // South circular entrance plaza
    const scx = 2, scz = 313;
    const sc = new THREE.CircleGeometry(44, 56); sc.rotateX(-Math.PI / 2);
    this._mesh(sc, M.plazaMat, scx, 0.016, scz);
    const scRing = new THREE.RingGeometry(30, 32, 56); scRing.rotateX(-Math.PI / 2);
    this._mesh(scRing, M.sidewalkMat, scx, 0.022, scz);
    this.circleBlockers.push({ x: scx, z: scz, rx: 43, rz: 43 });

    // 6) West avenues around 图书馆 (east forecourt road at x≈-108, west ring road outside elliptical rotunda)
    this._addRoadPolyline([[-54, -95], [-108, -95], [-110, -50], [-108, 8], [-108, 72], [-64, 72], [-54, 30]], 11);
    this._addRoadPolyline([[-108, -95], [-276, -95], [-282, -50], [-280, 12], [-274, 70], [-205, 74], [-108, 72]], 10);

    // Street lamps with solar panels & banners along campus avenues (boulevard & Xilin lamps placed in _buildEastAvenueAndXilinRoad)
    this._placeStreetLampsOnLine(-44, -84, -44, 16, 20);
    this._placeStreetLampsOnLine(45, -76, 45, 14, 22);
    this._placeStreetLampsOnLine(-24, 34, -24, 270, 22);
    this._placeStreetLampsOnLine(30, 34, 30, 270, 22);
    this._placeStreetLampsOnLine(-50, -84, -50, 16, 24);
    this._placeStreetLampsOnLine(50, -72, 50, 16, 24);
  }

  _placeStreetLampsOnLine(x0, z0, x1, z1, spacing) {
    // Records lamp positions into a list baked later in _buildLampInstances
    if (!this._lampSpots) this._lampSpots = [];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.floor(len / spacing));
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this._lampSpots.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, yaw });
    }
  }

  _buildSurroundingBuildings() {
    const M = this._materials;

    // Helper: academic red-brick building with parapet roof + skylight/penthouse detail
    const academic = (cx, cz, w, d, h, ry = 0, mat = M.sideWallMat, skylights = true) => {
      this._addBox(w, h, d, cx, 0, cz, mat, 16, 15.2, ry);
      this._addBox(w + 0.6, 0.55, d + 0.6, cx, h - 0.1, cz, M.brickTrimMat, 16, 15.2, ry);
      this._addBox(w - 1.4, 0.25, d - 1.4, cx, h + 0.42, cz, M.roofMat, 10, 10, ry);
      if (skylights) {
        const count = Math.max(1, Math.floor(w / 18));
        for (let i = 0; i < count; i++) {
          const off = -w / 2 + (w * (i + 0.5)) / count;
          const ox = cx + Math.cos(ry) * off, oz = cz - Math.sin(ry) * off;
          this._addBox(7.5, 0.9, 3.2, ox, h + 0.5, oz, M.lobbyGlassMat, 6, 6, ry);
        }
      }
      // Rooftop stair penthouse box
      const px = cx - Math.sin(ry) * (d * 0.2), pz = cz - Math.cos(ry) * (d * 0.2);
      this._addBox(8, 3.2, 7, px, h + 0.5, pz, mat, 12.8, 15.2, ry);
      this.boxBlockers.push({ x0: cx - w * 0.55 - 3, x1: cx + w * 0.55 + 3, z0: cz - d * 0.6 - 3, z1: cz + d * 0.6 + 3 });
    };

    // A & B) 图书馆 (Blender GLB on west of plaza, front x=-138 facing east) & 艺术楼 (Blender GLB circular colonnade courtyard)
    //    are loaded asynchronously in _loadLandmarkModels() and baked into shared materials. Register tree blockers here:
    this.boxBlockers.push({ x0: -225, x1: -117, z0: -26, z1: 48 });        // 图书馆主楼、台阶与东侧前广场
    this.circleBlockers.push({ x: -222, z: 6, rx: 44, rz: 32 });           // 图书馆西侧椭圆环廊报告厅
    // 艺术楼 centered at (80, 197): circular ring R≈34.5, west forecourt to x≈38 (east road stays clear)
    this.circleBlockers.push({ x: 80, z: 197, rx: 35.5, rz: 35.5 });
    this.boxBlockers.push({ x0: 44, x1: 62, z0: 179, z1: 215 });            // 艺术楼西入口前广场铺装
    this.boxBlockers.push({ x0: 50, x1: 161, z0: 130, z1: 156 });           // 北翼教学配楼
    this.boxBlockers.push({ x0: 120, x1: 193, z0: 126, z1: 272 });          // 东侧院落翼楼群
    this.boxBlockers.push({ x0: 50, x1: 173, z0: 246, z1: 273 });           // 南翼教学配楼

    // C) West & Northwest red-brick teaching/experimental blocks (seen left of boulevard & around west park)
    academic(-118, -176, 58, 22, 24);
    academic(-198, -192, 66, 22, 24);
    academic(-268, -305, 76, 22, 23);
    academic(-185, -308, 56, 22, 23);
    academic(-120, -306, 52, 22, 23);
    academic(-236, 105, 62, 22, 20);
    academic(-182, 118, 48, 22, 20);

    // D) North & Northeast dormitory / teaching blocks (red-and-white style bands & grey roofs, behind 卓越楼 & stadium)
    const dormMat = M.sideWallMat;
    // Long red-and-white dorm rows north of north road (matches video red/white horizontal-banded blocks)
    const rwDorm = (cx, cz, w, d, h) => {
      // Alternating red brick floors + cream bands effect via stacked bands (merged later so cheap)
      this._addBox(w, h, d, cx, 0, cz, dormMat, 16, 15.2);
      for (let y = 3.6; y < h - 1; y += 3.8) {
        this._addBox(w + 0.25, 0.85, d + 0.25, cx, y, cz, M.stoneCream);
      }
      this._addBox(w + 0.4, 0.5, d + 0.4, cx, h, cz, M.roofMat);
      this.boxBlockers.push({ x0: cx - w / 2 - 3, x1: cx + w / 2 + 3, z0: cz - d / 2 - 3, z1: cz + d / 2 + 3 });
    };
    rwDorm(-65, -212, 74, 22, 26);
    rwDorm(28, -226, 70, 22, 26);
    rwDorm(-110, -420, 86, 24, 30);
    rwDorm(0, -432, 90, 24, 30);
    rwDorm(110, -445, 82, 24, 30);
    // Tall dorm slabs NE of stadium (red-white banded blocks like video frames 12-14 background)
    rwDorm(445, -345, 26, 72, 58);
    rwDorm(482, -265, 26, 70, 58);
    rwDorm(462, -178, 28, 66, 52);
    // Academic blocks relocated off the satellite-calibrated East Boulevard & Xilin South Rd carriageways:
    academic(282, 166, 78, 24, 21, 0.02);   // South of twin East Boulevard & south of real yellow-island approach
    academic(366, 186, 66, 24, 21, 0.02);   // Well south of East Gate (gate south screen wall reaches Z≈89)
    academic(266, 72, 50, 22, 21, 0.03);    // Between lake & inner East Boulevard (east of x=205, west of lanes at X≈282)
    // North of East Boulevard (kept clear of Xilin service road at X≈450 and main lanes at X≈488)
    academic(372, -88, 50, 24, 21);
    academic(322, -44, 42, 22, 21, 0.03);   // Inner NE lawn (spans X 301..343, west of inner north carriageway edge X≈349)

    // Small west basketball courts from satellite westCourts (-253, -122)
    this._addBox(30, 0.1, 44, -252, -0.02, -124, M.courtMat);
  }

  // Load Blender-modeled 图书馆 & 艺术楼 GLBs, remap materials to scene palette and merge via _bakeStaticMeshes
  _loadLandmarkModels() {
    const loader = new GLTFLoader();
    const M = this._materials;
    // Dedicated warm brick materials so solid colonnade piers & lattice bars read warmly at night without window textures
    if (!this._glbBrickMat) {
      this._glbBrickMat = new THREE.MeshStandardMaterial({ color: 0x6e2c26, emissive: 0x3a140e, emissiveIntensity: 0.52, roughness: 0.82 });
      this._glbLatticeMat = new THREE.MeshStandardMaterial({ color: 0x7d3528, emissive: 0x3d150c, emissiveIntensity: 0.68, roughness: 0.65 });
      this._glbWindowBlueMat = new THREE.MeshStandardMaterial({ color: 0x1b3a4b, emissive: 0x132c3c, emissiveIntensity: 0.32, roughness: 0.2, metalness: 0.62 });
    }
    const matMap = new Map();
    const remapMat = (name) => {
      if (matMap.has(name)) return matMap.get(name);
      let base = M[name];
      if (name === 'brickTrimMat') base = this._glbBrickMat;
      else if (name === 'latticeRustMat') base = this._glbLatticeMat;
      else if (name === 'windowBlueMat') base = this._glbWindowBlueMat;
      else if (name === 'GateStone') {
        if (!this._gateStoneMat) {
          this._gateStoneMat = new THREE.MeshStandardMaterial({
            map: createGateGreyStoneTexture(), color: 0xdcdedf, roughness: 0.84, metalness: 0.02,
            emissive: 0x1e2228, emissiveIntensity: 0.5,
          });
        }
        base = this._gateStoneMat;
      } else if (name === 'planterPink') {
        const pt = this._getFlowerTexture('pink');
        base = new THREE.MeshStandardMaterial({ map: pt, emissiveMap: pt, color: 0xffffff, emissive: 0xff9ab8, emissiveIntensity: 0.34, roughness: 0.88 });
      } else if (name === 'planterRed') {
        base = new THREE.MeshStandardMaterial({ color: 0xc4452e, emissive: 0x4d180d, emissiveIntensity: 0.34, roughness: 0.78 });
      } else if (name === 'yellowFlower') {
        base = this._getYellowFlowerMat();
      }
      if (!base) base = this._glbBrickMat;
      const m = base.clone();
      m.side = THREE.DoubleSide;
      m.name = 'glb_' + name;
      matMap.set(name, m);
      return m;
    };

    const placeGlb = (gltf, pos, rotY) => {
      const root = gltf.scene;
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.material = remapMat(obj.material && obj.material.name);
        obj.castShadow = false;
        obj.receiveShadow = false;
      });
      root.position.copy(pos);
      root.rotation.set(0, rotY, 0);
      root.updateMatrixWorld(true);
      this.bakeGroup.add(root);
      root.updateMatrixWorld(true);
    };

    const libP = loader.loadAsync('./assets/models/imu-library.glb').then((gltf) => {
      const pos = new THREE.Vector3(-138, 0, 11);
      placeGlb(gltf, pos, Math.PI / 2);
      // Golden 蒙文 + 图书馆 sign plane facing east toward 国旗广场 (unmirrored after rotY=+PI/2)
      const signTex = createLibrarySignTexture();
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex, emissiveMap: signTex, emissive: new THREE.Color(0xffd27a), emissiveIntensity: 0.85,
        transparent: true, depthWrite: false, roughness: 0.35, metalness: 0.5, side: THREE.DoubleSide,
      });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(21.6, 2.02), signMat);
      sign.position.set(-137.78, 11.08, 11);
      sign.rotation.y = Math.PI / 2;
      this.group.add(sign);
    }).catch((err) => console.warn('图书馆模型加载失败:', err));

    const artP = loader.loadAsync('./assets/models/imu-art-building.glb').then((gltf) => {
      placeGlb(gltf, new THREE.Vector3(80, 0, 197), 0);
    }).catch((err) => console.warn('艺术楼模型加载失败:', err));

    // Real South East Gate (Blender 精细模型: 弧墙+3门洞+文化墙延伸+花带红盆) at satellite-calibrated (438, 0, 47.5)
    const gateP = loader.loadAsync('./assets/models/imu-south-gate.glb').then((gltf) => {
      const pos = new THREE.Vector3(438, 0, 47.5);
      const rotY = Math.PI / 2;
      placeGlb(gltf, pos, rotY);
      const toWorld = (lx, ly, lz) => new THREE.Vector3(438 + lz, ly, 47.5 - lx);
      const faceNormalWorld = (ux, uz, side) => new THREE.Vector3(side * uz, 0, -side * ux).normalize();
      const zc = (lx) => -6.2 * (1 - (lx / 36) * (lx / 36));
      const dzdx = (lx) => 12.4 * lx / (36 * 36);
      const planeQ = (nVec) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), nVec.clone().normalize());
      // Emblem circle: dist 1.54 clears GLB disc top (1.48) & gold ring plane (1.495), radius 2.17 inside ring inner radius 2.21
      const embMat = M.emblemMat.clone();
      embMat.side = THREE.DoubleSide;
      const exE = -28.1;
      const eSlope = dzdx(exE), eLen = Math.hypot(1, eSlope);
      const uX = -eSlope / eLen, uZ = 1 / eLen;
      for (const s of [1, -1]) {
        const dist = 1.56;
        const lp = [exE + s * uX * dist, 4.9, zc(exE) + s * uZ * dist];
        const circ = new THREE.Mesh(new THREE.CircleGeometry(2.17, 64), embMat);
        circ.position.copy(toWorld(lp[0], lp[1], lp[2]));
        circ.quaternion.copy(planeQ(faceNormalWorld(uX, uZ, s)));
        circ.renderOrder = 3;
        circ.userData.noBake = true;
        circ.userData.isGateEmblem = true;
        circ.userData.side = s;
        this.group.add(circ);
      }

      // Gold "内蒙古大学" (蒙汉英) inscription built as a curved mesh conforming to the exact wall arc zc(lx)
      // and local normal offset (1.50m > 1.4m half-thickness + max segment facet bulge ~0.06m), so both ends are never buried.
      const signTex = new THREE.TextureLoader().load('./assets/south-gate-sign-tight.png');
      signTex.colorSpace = THREE.SRGBColorSpace;
      signTex.anisotropy = 8;
      const signMat = new THREE.MeshStandardMaterial({
        map: signTex, emissiveMap: signTex, emissive: new THREE.Color(0xffd27a), emissiveIntensity: 0.95,
        transparent: true, depthWrite: false, alphaTest: 0.04, roughness: 0.38, metalness: 0.55, side: THREE.DoubleSide,
      });
      const exS = 28.1, signW = 13.4, signH = signW / 1.6966, signYC = 5.95, signDist = 1.56;
      const buildCurvedSignGeo = (s) => {
        const nu = 56, nv = 4;
        const positions = [], uvs = [], indices = [];
        for (let j = 0; j <= nv; j++) {
          const tv = j / nv; // 0 top .. 1 bottom
          const y = signYC + signH * (0.5 - tv);
          for (let i = 0; i <= nu; i++) {
            const tu = i / nu;
            const lx = exS + (tu - 0.5) * signW;
            const dz = dzdx(lx), tl = Math.hypot(1, dz);
            const nx = -dz / tl, nz = 1 / tl;
            const pxL = lx + s * nx * signDist;
            const pzL = zc(lx) + s * nz * signDist;
            const wp = toWorld(pxL, y, pzL);
            positions.push(wp.x, wp.y, wp.z);
            // Inner side (s=-1) viewed from west facing east has screen-left at larger lx -> flip U to keep text unmirrored
            uvs.push(s === 1 ? tu : 1 - tu, 1 - tv);
          }
        }
        for (let j = 0; j < nv; j++) {
          for (let i = 0; i < nu; i++) {
            const a = j * (nu + 1) + i, b = a + 1, c = a + (nu + 1) + 1, d = a + (nu + 1);
            indices.push(a, b, d, b, c, d);
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        g.setIndex(indices);
        g.computeVertexNormals();
        g.computeBoundingSphere();
        return g;
      };
      for (const s of [1, -1]) {
        const sp = new THREE.Mesh(buildCurvedSignGeo(s), signMat);
        sp.renderOrder = 3;
        sp.userData.noBake = true;
        sp.userData.side = s;
        sp.userData.isGateSign = true;
        sp.userData.side = s;
        this.group.add(sp);
      }
      window.__IMU_SOUTH_GATE_LOADED__ = true;
    }).catch((err) => console.warn('南校区东门模型加载失败:', err));

    this._landmarksReady = Promise.all([libP, artP, gateP]).then(() => {
      // Only newly added GLB roots are inside bakeGroup (first bake already cleared it)
      this._bakeStaticMeshes();
      window.__IMU_LANDMARKS_LOADED__ = true;
    });
  }

  // Satellite-calibrated 东门大道 twin tree-lined carriageways + 锡林南路 city arterial (2 main carriageways +
  // central green belt + west frontage 辅道). No overlapping same-height sidewalk ribbons -> zero z-fighting.
  _buildEastAvenueAndXilinRoad() {
    const M = this._materials;
    const lineMat = new THREE.MeshBasicMaterial({ color: 0x9aa0a8 });
    const treeCrownMat = new THREE.MeshStandardMaterial({ color: 0x2e5f3c, roughness: 0.92 });

    const sampleCurve = (ctrl, stepM = 3.5) => {
      const curve = new THREE.CatmullRomCurve3(ctrl.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.35);
      const n = Math.max(16, Math.ceil(curve.getLength() / stepM));
      return { curve, pts: curve.getPoints(n).map((p) => new THREE.Vector2(p.x, p.z)) };
    };
    const offsetPts = (pts, offset) => pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.y - a.y, L = Math.hypot(dx, dz) || 1;
      // Right-hand normal in (X,Z) where -Z is north: normal to dir (dx,dz) is (-dz, dx)
      return new THREE.Vector2(p.x - (dz / L) * offset, p.y + (dx / L) * offset);
    });
    const drawAsphalt = (pts, width, y = 0.018) => {
      this._mesh(makeRibbonGeo(pts, width, y, 12), M.asphaltMat);
      for (let i = 0; i < pts.length - 1; i++) {
        this.roadSegments.push({ ax: pts[i].x, az: pts[i].y, bx: pts[i + 1].x, bz: pts[i + 1].y, r: width * 0.5 + 4.5 });
      }
    };
    const drawSidewalk = (pts, width, y = 0.006) => this._mesh(makeRibbonGeo(pts, width, y, 12), M.sidewalkMat);
    // Lane divider dashes merged into ONE geometry (1 draw call, 6mm above asphalt -> zero z-fighting)
    const laneDashArrays = [];
    const addDashes = (pts, laneOffsets, dashLen = 4, gapLen = 8, lw = 0.24) => {
      // accumulate per-lateral-offset dashes along polyline arc length
      for (const off of laneOffsets) {
        const line = offsetPts(pts, off);
        let acc = 0;
        for (let i = 0; i < line.length - 1; i++) {
          const a = line[i], b = line[i + 1];
          const segL = Math.hypot(b.x - a.x, b.y - a.y);
          let s0 = 0;
          while (s0 < segL) {
            const mod = (acc + s0) % (dashLen + gapLen);
            if (mod < dashLen) {
              const t0 = s0 / segL, t1 = Math.min(segL, s0 + (dashLen - mod)) / segL;
              laneDashArrays.push({ ax: a.x + (b.x - a.x) * t0, az: a.y + (b.y - a.y) * t0, bx: a.x + (b.x - a.x) * t1, bz: a.y + (b.y - a.y) * t1, w: lw });
            }
            s0 += 1.2;
          }
          acc += segL;
        }
      }
    };
    const flushDashes = () => {
      if (!laneDashArrays.length) return;
      const pos = [];
      for (const d of laneDashArrays) {
        const dx = d.bx - d.ax, dz = d.bz - d.az, L = Math.hypot(dx, dz) || 1;
        const nx = -dz / L * d.w * 0.5, nz = dx / L * d.w * 0.5;
        const x0 = d.ax + nx, z0 = d.az + nz, x1 = d.ax - nx, z1 = d.az - nz;
        const x2 = d.bx - nx, z2 = d.bz - nz, x3 = d.bx + nx, z3 = d.bz + nz;
        pos.push(x0, 0.034, z0, x1, 0.034, z1, x2, 0.034, z2, x0, 0.034, z0, x2, 0.034, z2, x3, 0.034, z3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xc6ccd4, side: THREE.DoubleSide }));
      mesh.userData.noBake = true;
      this.group.add(mesh);
      laneDashArrays.length = 0;
    };
    const plantTreeAt = (x, z, s = 1) => {
      this._mesh(makeScaledCylinder(0.18 * s, 0.28 * s, 4.4 * s, 6, 4, 4), M.trunkMat, x, 2.2 * s, z);
      const g = new THREE.IcosahedronGeometry(2.85 * s, 1);
      this._mesh(g, treeCrownMat, x, 6.1 * s, z);
    };
    const pushLamp = (x, z, yaw = 0) => {
      if (!this._lampSpots) this._lampSpots = [];
      this._lampSpots.push({ x, z, yaw });
    };
    const segYaw = (pts, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      return Math.atan2(b.x - a.x, b.y - a.y);
    };

    // A) 东门双幅林荫道 from inner roundabout (223,-8) heading ESE along real avenue to gate forecourt
    const ave = sampleCurve([[236, 4.5], [274, 10.5], [322, 18.6], [364, 26.4], [395, 33.2]], 3.2);
    // Shared base sidewalk apron along center (single ribbon at y=0.006, no overlapping sidewalk strips)
    drawSidewalk(offsetPts(ave.pts, 0), 44.0, 0.006);
    const laneN = offsetPts(ave.pts, -11.5); // north carriageway center (shifted toward -Z)
    const laneS = offsetPts(ave.pts, 11.5);  // south carriageway center (shifted toward +Z)
    drawAsphalt(laneN, 11.0, 0.018);
    drawAsphalt(laneS, 11.0, 0.018);
    addDashes(ave.pts, [-13.8, -9.2, 9.2, 13.8], 3.5, 7);
    // Central landscaped median between carriageways (edges ±6m, carriageway inner edges at ±6m)
    drawAsphalt(offsetPts(ave.pts, 0), 10.5, 0.022); // curb base grey
    this._mesh(makeRibbonGeo(offsetPts(ave.pts, 0), 8.6, 0.065, 12), M.hedgeMat);
    for (let i = 4; i < ave.pts.length - 4; i += 5) {
      plantTreeAt(ave.pts[i].x, ave.pts[i].y, 0.95);
      pushLamp(ave.pts[i].x, ave.pts[i].y, segYaw(ave.pts, i));
    }
    // Outer sidewalk lamps & street trees
    const outN = offsetPts(ave.pts, -20.5), outS = offsetPts(ave.pts, 20.5);
    for (let i = 2; i < outN.length - 2; i += 7) {
      plantTreeAt(outN[i].x, outN[i].y, 1.05);
      plantTreeAt(outS[i].x, outS[i].y, 1.05);
      pushLamp(outN[i].x, outN[i].y, segYaw(outN, i));
      pushLamp(outS[i].x, outS[i].y, segYaw(outS, i));
    }

    // B) 锡林南路 & 门前辅道 & 外环岛 — satellite-calibrated; every asphalt ribbon registered into roadSegments via drawAsphalt
    const ringAsphaltMat = new THREE.MeshStandardMaterial({
      color: 0x2c3340, emissive: 0x0c111b, emissiveIntensity: 0.5, roughness: 0.9, metalness: 0.04, side: THREE.DoubleSide,
    });
    const xAux = sampleCurve([[462, -60], [455.5, -10], [450.5, 17.8], [449.5, 47.5], [449.5, 75], [446, 110], [438, 165], [430, 250]], 3.2);
    const xw = sampleCurve([[506, -60], [498, -15], [495, 20], [495, 47.5], [495, 75], [491, 110], [483, 165], [475, 250]], 3.5);
    const xe = sampleCurve([[556, -60], [541, -15], [529, 20], [528.5, 47.5], [526, 75], [522, 110], [515, 165], [506, 250]], 3.5);
    const midPts = sampleCurve([[515, -60], [511, -15], [509.5, 47.5], [506, 95], [503, 125], [494, 200], [489, 255]], 3.5).pts;
    const shiftX = (pts, dx) => pts.map((p) => new THREE.Vector2(p.x + dx, p.y));

    // 1) Continuous paved verge base slab between aux road and west main lanes (no bare dark dirt gaps anywhere)
    this._mesh(makeRibbonGeo(shiftX(xAux.pts, 18.5), 38.0, 0.004, 12), M.sidewalkMat);
    this._mesh(makeRibbonGeo(shiftX(xe.pts, 16.2), 6.8, 0.008, 10), M.sidewalkMat);

    // 2) Asphalt roads — drawAsphalt registers this.roadSegments so _buildTreesAndLamps nearRoad() avoids every lane
    drawAsphalt(xAux.pts, 9.5, 0.020);          // 门前辅道 (center X~449.5)
    drawAsphalt(xw.pts, 22.0, 0.022);           // 西幅主路 (center X~495)
    drawAsphalt(xe.pts, 26.0, 0.022);           // 锡林南路东幅 (center X~528.5)
    // Circulating asphalt apron ring around outer traffic circle connecting 辅道 and 西幅主路 (y=0.026 above road asphalt, 1cm below dashes)
    this._mesh(new THREE.RingGeometry(11.9, 17.4, 64), ringAsphaltMat, 469.5, 0.026, 51.0, -Math.PI / 2, 0, 0);

    // 3) Landscaped turf verges north & south of outer traffic circle (low 0.5m trimmed shrubs, zero tall trees in vista corridor)
    const vergeTurfMat = new THREE.MeshStandardMaterial({ color: 0x2b4d2e, roughness: 0.94, emissive: 0x0b1b0d, emissiveIntensity: 0.4 });
    const vergeLine = shiftX(xAux.pts, 11.0);
    for (const seg of [vergeLine.filter((p) => p.y < 33), vergeLine.filter((p) => p.y > 69)]) {
      if (seg.length < 2) continue;
      this._mesh(makeRibbonGeo(seg, 6.6, 0.016, 8), vergeTurfMat);
      const lowB = new THREE.SphereGeometry(0.85, 10, 8);
      for (let i = 1; i < seg.length - 1; i += 2) {
        this._mesh(lowB, M.hedgeMat, seg[i].x, 0.36, seg[i].y).scale.set(1.2, 0.52, 1.5);
      }
    }

    // 4) Outer satellite-verified traffic roundabout (center 469.5, 51.0, outer curb radius 12.1m)
    {
      const cxO = 469.5, czO = 51.0;
      this._mesh(new THREE.CylinderGeometry(12.1, 12.1, 0.16, 64), M.stoneCurb, cxO, 0.08, czO);
      this._mesh(new THREE.CylinderGeometry(11.6, 11.6, 0.06, 64), vergeTurfMat, cxO, 0.19, czO);
      const ringGeoF = new THREE.RingGeometry(9.5, 11.3, 64);
      { const ua = ringGeoF.attributes.uv; for (let i = 0; i < ua.count; i++) ua.setXY(i, ua.getX(i) * 2.4, ua.getY(i) * 2.4); }
      const yfRing = new THREE.Mesh(ringGeoF, this._getYellowFlowerMat());
      yfRing.rotation.x = -Math.PI / 2;
      yfRing.position.set(cxO, 0.226, czO);
      yfRing.userData.noBake = true;
      this.group.add(yfRing);
      const curbRing = new THREE.Mesh(new THREE.RingGeometry(11.3, 11.62, 64), M.stoneCurb);
      curbRing.rotation.x = -Math.PI / 2;
      curbRing.position.set(cxO, 0.23, czO);
      curbRing.userData.noBake = true;
      this.group.add(curbRing);
      const shrubGeo = new THREE.SphereGeometry(0.9, 10, 8);
      for (const [rr, nn] of [[8.1, 26], [5.5, 18]]) {
        for (let k = 0; k < nn; k++) {
          const a = (k / nn) * Math.PI * 2;
          this._mesh(shrubGeo, M.hedgeMat, cxO + Math.cos(a) * rr, 0.46, czO + Math.sin(a) * rr).scale.set(1.05, 0.56, 1.05);
        }
      }
      this._mesh(new THREE.CylinderGeometry(1.3, 4.4, 1.5, 32), vergeTurfMat, cxO, 0.95, czO);
      const everMat = new THREE.MeshStandardMaterial({ color: 0x1e4026, roughness: 0.92 });
      for (const [ex, ez, hh] of [[0, 0, 4.2], [-1.7, 0.9, 3.0], [1.7, -0.9, 3.0]]) {
        this._mesh(new THREE.ConeGeometry(1.0, hh, 12), everMat, cxO + ex, 1.5 + hh * 0.5, czO + ez);
      }
      for (let deg = 0; deg < 360; deg += 12) {
        const a0 = (deg * Math.PI) / 180, a1 = ((deg + 5.5) * Math.PI) / 180;
        const x0 = cxO + Math.cos(a0) * 14.8, z0 = czO + Math.sin(a0) * 14.8;
        const x1 = cxO + Math.cos(a1) * 14.8, z1 = czO + Math.sin(a1) * 14.8;
        laneDashArrays.push({ ax: x0, az: z0, bx: x1, bz: z1, w: 0.22 });
      }
      this.circleBlockers.push({ x: cxO, z: czO, rx: 17.8, rz: 17.8 });
    }

    // 5) Central green median curb + low green hedge strip (trees strictly outside gate vista window)
    this._mesh(makeRibbonGeo(midPts, 13.0, 0.058, 12), M.stoneCurb);
    this._mesh(makeRibbonGeo(midPts, 10.6, 0.128, 12), M.hedgeMat);
    for (let i = 3; i < midPts.length - 3; i += 4) {
      const p = midPts[i];
      if (p.y < -14 || p.y > 114) {
        plantTreeAt(p.x, p.y, 1.02);
        if (i % 8 === 3) pushLamp(p.x, p.y, segYaw(midPts, i));
      }
    }

    // 6) Lane divider dashes (white on multi-lane arterials) + slim yellow/white divider on 辅道
    addDashes(xAux.pts, [0], 4.5, 5.5, 0.16);
    addDashes(xw.pts, [-5.5, 5.5], 4.0, 8.0, 0.22);
    addDashes(xe.pts, [-6.5, 6.5], 4.0, 8.0, 0.22);
    flushDashes();

    // 7) Street lamps — slim flat LED heads (below bloom), pools placed ONLY under real lamps
    for (let i = 3; i < xAux.pts.length - 3; i += 9) {
      const p = xAux.pts[i];
      pushLamp(p.x - 6.2, p.y, segYaw(xAux.pts, i));
    }
    for (let i = 4; i < xe.pts.length - 4; i += 9) {
      const p = xe.pts[i];
      pushLamp(p.x + 15.0, p.y, segYaw(xe.pts, i));
    }

    // Subtle light pools under actual lamp heads only + wide soft cool-neutral overhead wash on approach asphalt
    {
      const cv = document.createElement('canvas');
      cv.width = 128; cv.height = 128;
      const ctx = cv.getContext('2d');
      const grd = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
      grd.addColorStop(0, 'rgba(255,228,186,0.85)');
      grd.addColorStop(0.45, 'rgba(255,210,155,0.32)');
      grd.addColorStop(1, 'rgba(255,198,142,0)');
      ctx.fillStyle = grd; ctx.fillRect(0, 0, 128, 128);
      const gtex = new THREE.CanvasTexture(cv);
      gtex.colorSpace = THREE.SRGBColorSpace;
      const gmat = new THREE.MeshBasicMaterial({
        map: gtex, transparent: true, opacity: 0.17, depthWrite: false,
        blending: THREE.AdditiveBlending, color: 0xffe4c4,
      });
      const poolPts = [];
      for (const sp of this._lampSpots) {
        if (typeof sp.z === 'number' && sp.z > -65 && sp.z < 260 && sp.x > 420) poolPts.push([sp.x + 2.2, sp.z]);
      }
      if (poolPts.length > 0) {
        const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(15, 15), gmat, poolPts.length);
        const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
        poolPts.forEach(([px, pz], i) => {
          m4.compose(new THREE.Vector3(px, 0.046, pz), q4, new THREE.Vector3(1, 1, 1));
          im.setMatrixAt(i, m4);
        });
        im.instanceMatrix.needsUpdate = true;
        im.renderOrder = 1;
        im.userData.noBake = true;
        this.group.add(im);
      }
      for (const wz of [18, 76]) {
        const spw = new THREE.SpotLight(0xdde5f2, 0.82, 180, 0.88, 0.95, 0);
        spw.position.set(492, 58, wz);
        spw.target.position.set(492, 0, wz + 2);
        this.lightsGroup.add(spw, spw.target);
      }
    }
  }

  // Satellite-calibrated East Gate surroundings, forecourt & yellow flower roundabout.
  // The GLB arch wall + emblems + gold inscription are mounted in _loadLandmarkModels (position 438,0,47.5, rotY=+PI/2).
  _buildEastGate() {
    const M = this._materials;
    // Inner paved granite forecourt (west of gate) — spans X 395..433.5, top y=0.045
    this._addBox(38.5, 0.07, 86, 414.25, -0.025, 47.5, M.plazaMat, 8, 8);
    // Curved outer granite apron hugging the arc wall's east face and stopping cleanly at 辅道 west asphalt edge (never paves over 辅道!)
    {
      const xAuxCurve = new THREE.CatmullRomCurve3([[462, -60], [455.5, -10], [450.5, 17.8], [449.5, 47.5], [449.5, 75], [446, 110], [438, 165], [430, 250]].map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.35);
      const auxPts = xAuxCurve.getPoints(120).map((p) => new THREE.Vector2(p.x, p.z));
      const westAuxX = (zWorld) => {
        let best = auxPts[0], bd = 1e9;
        for (const q of auxPts) { const d = Math.abs(q.y - zWorld); if (d < bd) { bd = d; best = q; } }
        return best.x - 4.8; // 辅道 9.5m asphalt half-width + curb margin
      };
      const zcA = (lx) => -6.2 * (1 - (lx / 36) * (lx / 36));
      const pos = [], uv = [], idx = [];
      const N = 44, yA = 0.042;
      for (let i = 0; i <= N; i++) {
        const lx = -35.2 + (70.4 * i) / N;
        const zWorld = 47.5 - lx;
        const xInner = 438 + zcA(lx) + 1.35;   // just outside wall outer east stone face
        const xOuter = Math.max(xInner + 0.6, westAuxX(zWorld)); // up to 辅道 west curb
        pos.push(xInner, yA, zWorld, xOuter, yA, zWorld);
        uv.push(xInner / 8, zWorld / 8, xOuter / 8, zWorld / 8);
        if (i < N) {
          const a = i * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const gA = new THREE.BufferGeometry();
      gA.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gA.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      gA.setIndex(idx);
      gA.computeVertexNormals();
      const matA = M.plazaMat.clone();
      matA.side = THREE.DoubleSide;
      this._mesh(gA, matA, 0, 0, 0, 0, 0, 0, this.group);
    }

    // 门前黄色圆形环岛花坛 (rich blossom texture + layered shrubs + warm carved granite Chinese stone lantern, no plastic yellow disc)
    const ix = 412.5, iz = 42.4;
    this._mesh(new THREE.CylinderGeometry(10.4, 10.5, 0.34, 64), M.stoneCurb, ix, 0.24, iz);
    const innerYfGeo = new THREE.CylinderGeometry(9.8, 9.8, 0.28, 64);
    { const ua = innerYfGeo.attributes.uv; for (let i = 0; i < ua.count; i++) ua.setXY(i, ua.getX(i) * 2.4, ua.getY(i) * 2.4); }
    this._mesh(innerYfGeo, this._getYellowFlowerMat(), ix, 0.5, iz);
    this._mesh(new THREE.CylinderGeometry(6.5, 6.9, 0.62, 56), M.hedgeMat, ix, 0.76, iz);
    // Two concentric rings of lush trimmed foliage & inner lawn mound for depth
    const ringBushGeo = new THREE.IcosahedronGeometry(0.95, 1);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2;
      this._mesh(ringBushGeo, M.hedgeMat, ix + Math.cos(a) * 8.15, 0.78, iz + Math.sin(a) * 8.15).scale.set(1.05, 0.72, 1.05);
    }
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + 0.2;
      this._mesh(ringBushGeo, M.hedgeMat, ix + Math.cos(a) * 4.8, 1.12, iz + Math.sin(a) * 4.8).scale.set(1.15, 0.85, 1.15);
    }
    // Warm carved granite Chinese stone garden lantern (石灯笼) with mullioned glowing window & hip roof
    const lanternStone = new THREE.MeshStandardMaterial({
      color: 0xd8cbb6, emissive: 0x4d3f2c, emissiveIntensity: 0.42, roughness: 0.8, metalness: 0.03,
    });
    const lanternGlow = new THREE.MeshBasicMaterial({ color: 0xe9cfa0 });
    this._addBox(1.65, 0.34, 1.65, ix, 1.02, iz, lanternStone, 4, 4);
    this._addBox(1.2, 0.24, 1.2, ix, 1.36, iz, lanternStone, 4, 4);
    this._mesh(new THREE.CylinderGeometry(0.28, 0.42, 2.1, 12), lanternStone, ix, 2.63, iz);
    this._mesh(new THREE.CylinderGeometry(0.72, 0.44, 0.26, 12), lanternStone, ix, 3.81, iz);
    this._addBox(0.62, 0.62, 0.62, ix, 3.94, iz, lanternGlow, 4, 4);
    // 4 corner stone mullions around glowing window
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      this._addBox(0.13, 0.66, 0.13, ix + sx * 0.32, 3.92, iz + sz * 0.32, lanternStone, 4, 4);
    }
    this._mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.12, 4), lanternStone, ix, 4.6, iz, 0, Math.PI / 4, 0);
    this._mesh(new THREE.ConeGeometry(1.04, 0.56, 4), lanternStone, ix, 4.93, iz, 0, Math.PI / 4, 0);
    this._mesh(new THREE.SphereGeometry(0.15, 12, 10), M.goldRingMat || lanternStone, ix, 5.28, iz);
    // Discreet security lodges tucked beside cultural screen walls (away from all 3 arch openings)
    for (const bz of [6.5, 88.5]) {
      this._addBox(3.6, 3.4, 4.4, 430.5, 0, bz, M.lobbyGlassMat);
      this._addBox(4.1, 0.32, 4.9, 430.5, 3.4, bz, M.stoneCurb);
    }

    // Keep trees off forecourt, gate wall footprint, screen walls AND the entire outer gate vista corridor up to 西主车道
    this.circleBlockers.push({ x: 412.5, z: 42.4, rx: 13.2, rz: 13.2 });
    this.circleBlockers.push({ x: 469.5, z: 51.0, rx: 18.0, rz: 18.0 });
    this.boxBlockers.push({ x0: 403, x1: 540, z0: -10, z1: 108 });
    this.boxBlockers.push({ x0: 408, x1: 446, z0: -32, z1: 128 });

    // Neutral warm-white architectural uplights washing the grey ashlar wall on both sides (lightsGroup toggles with campus)
    const addWash = (x, y, z, tx, ty, tz, color, inten) => {
      const s = new THREE.SpotLight(color, inten, 95, 0.74, 0.72, 0);
      s.position.set(x, y, z);
      s.target.position.set(tx, ty, tz);
      this.lightsGroup.add(s, s.target);
    };
    // Outside (east city side): ground uplights wash grey stone evenly + warm-white accent on emblem & gold inscription
    addWash(447, 0.8, 75.6, 433.5, 6.2, 75.6, 0xfff1de, 1.6);  // emblem end uplight
    addWash(447, 0.8, 19.4, 433.5, 6.2, 19.4, 0xfff4e6, 1.7);  // 蒙汉英 inscription wall uplight
    addWash(448, 2.2, 47.5, 432, 6.0, 47.5, 0xfff0dc, 1.25);   // center curved lintel wash
    addWash(448, 2.0, 33.5, 432.5, 5.5, 33.5, 0xfff0dc, 1.0);
    addWash(448, 2.0, 61.5, 432.5, 5.5, 61.5, 0xfff0dc, 1.0);
    addWash(457, 22, 26, 435, 2, 26, 0xfff2e2, 0.62); // soft downward granite apron wash in front of name wall
    addWash(457, 22, 69, 435, 2, 69, 0xfff2e2, 0.62); // soft downward granite apron wash in front of emblem wall
    // Inside campus side: wash inner grey curve, inner emblem & inner 蒙汉英 sign so inner face is not a black silhouette
    addWash(419, 1.4, 75.6, 430.5, 6.2, 75.6, 0xfff2e4, 1.45);
    addWash(419, 1.4, 19.4, 430.5, 6.2, 19.4, 0xfff4e8, 1.55);
    addWash(416, 2.6, 47.5, 431, 6.0, 47.5, 0xfff0dc, 1.25);
    // Soft warm pool around stone lantern flower roundabout
    const lanternLight = new THREE.PointLight(0xffdca6, 1.4, 34, 0);
    lanternLight.position.set(ix, 5.2, iz);
    this.lightsGroup.add(lanternLight);
  }

  _buildSouthGarden() {
    const M = this._materials;
    // Formal parallel garden parterre beds between twin avenues (x ∈ [-25, 31], z ∈ [34, 270])
    // Seen directly on satellite south of 国旗广场 ring road.
    const bedCols = [[-23, -13], [-9, -1], [3, 11], [15, 25]];
    for (let z = 40; z < 268; z += 24) {
      for (const [x0, x1] of bedCols) {
        const cx = (x0 + x1) / 2, w = x1 - x0;
        this._addBox(w, 0.12, 18, cx, -0.02, z + 8, M.turfMat);
        this._addBox(w - 1.2, 0.75, 16.5, cx, 0.02, z + 8, M.hedgeMat);
      }
    }
    // Low central tree-lined cross paths (keep |x|<14 clear & low so finale camera at y=30 sees clean sky)
    for (let z = 52; z <= 268; z += 24) {
      this._addBox(50, 0.04, 2.2, 2, 0.0, z - 2, M.sidewalkMat);
    }
  }

  _buildLampInstancedMeshes() {
    const spots = (this._lampSpots || []).filter((s) => !(s.x > 425 && s.x < 465 && s.z > -6 && s.z < 101)); // keep outer emblem/name frontage clear of poles
    if (!spots.length) return;
    const M = this._materials;
    const makeInst = (geo, mat, fn) => {
      const im = new THREE.InstancedMesh(geo, mat, spots.length);
      const d = new THREE.Object3D();
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i];
        d.position.set(0, 0, 0); d.rotation.set(0, 0, 0); d.scale.set(1, 1, 1);
        fn(d, s);
        d.updateMatrix();
        im.setMatrixAt(i, d.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
      this.group.add(im);
    };
    // Lamp base height 8.6m, single/double arm, solar panel on top, two hanging red banners
    makeInst(new THREE.CylinderGeometry(0.1, 0.18, 8.8, 8), M.steelMat, (d, s) => {
      d.position.set(s.x, 4.4, s.z);
    });
    makeInst(new THREE.BoxGeometry(1.9, 0.1, 1.15), M.solarPanelMat, (d, s) => {
      d.position.set(s.x, 8.95, s.z);
      d.rotation.set(0.32, s.yaw, 0);
    });
    makeInst(new THREE.BoxGeometry(2.6, 0.22, 0.35), M.lampHeadMat, (d, s) => {
      d.position.set(s.x, 8.2, s.z);
      d.rotation.set(0, s.yaw, 0);
    });
    makeInst(new THREE.BoxGeometry(0.06, 2.8, 0.95), M.bannerMat, (d, s) => {
      d.position.set(s.x + Math.cos(s.yaw) * 0.55, 6.3, s.z - Math.sin(s.yaw) * 0.55);
      d.rotation.set(0, s.yaw, 0);
    });
    makeInst(new THREE.BoxGeometry(0.06, 2.8, 0.95), M.bannerMat, (d, s) => {
      d.position.set(s.x - Math.cos(s.yaw) * 0.55, 6.3, s.z + Math.sin(s.yaw) * 0.55);
      d.rotation.set(0, s.yaw, 0);
    });
  }

  // -- Lush instanced campus trees (campus in reference video is heavily forested) --
  _buildLandscapeTrees() {
    // Build street lamp instanced batches first (all lamp spots already recorded in road network)
    this._buildLampInstancedMeshes();

    // Helper distance point-to-segment for road clearance
    const distToSeg = (px, pz, s) => {
      const vx = s.bx - s.ax, vz = s.bz - s.az;
      const wx = px - s.ax, wz = pz - s.az;
      const c1 = vx * wx + vz * wz;
      const c2 = vx * vx + vz * vz;
      const t = c2 > 0 ? Math.max(0, Math.min(1, c1 / c2)) : 0;
      return Math.hypot(px - (s.ax + t * vx), pz - (s.az + t * vz));
    };
    const nearRoad = (x, z) => {
      for (const s of this.roadSegments) {
        if (Math.min(s.ax, s.bx) - s.r > x || Math.max(s.ax, s.bx) + s.r < x) continue;
        if (Math.min(s.az, s.bz) - s.r > z || Math.max(s.az, s.bz) + s.r < z) continue;
        if (distToSeg(x, z, s) < s.r) return true;
      }
      return false;
    };
    const inBlocker = (x, z) => {
      for (const b of this.boxBlockers) {
        if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return true;
      }
      for (const c of this.circleBlockers) {
        const dx = (x - c.x) / c.rx, dz = (z - c.z) / c.rz;
        if (dx * dx + dz * dz < 1) return true;
      }
      return false;
    };
    // Keep off granite plaza, main avenue asphalt & gate apron
    const onPlaza = (x, z) => (Math.abs(x) < 47 && z > -90 && z < 28);

    const canPlace = (x, z) => !inBlocker(x, z) && !onPlaza(x, z) && !nearRoad(x, z);

    // Candidate points: hand-seeded avenue rows, lakeside ring, parks + dense random scatter over campus
    const pts = [];
    const tryAdd = (x, z, scaleMin = 0.85, scaleMax = 1.35) => {
      if (!canPlace(x, z)) return false;
      // spacing check against already accepted trees in coarse grid
      pts.push({ x, z, s: scaleMin + this.rand() * (scaleMax - scaleMin), r: this.rand() * Math.PI * 2 });
      return true;
    };

    // Dense lakeside tree ring (willows around East Lake shore — hero framing element in video!)
    for (let i = 0; i < 130; i++) {
      const a = (i / 130) * Math.PI * 2;
      const rr = 1.15 + this.rand() * 0.24;
      const x = 109 + Math.cos(a) * 56 * rr;
      const z = -21 + Math.sin(a) * 34 * rr;
      tryAdd(x, z, 1.05, 1.5);
    }
    // Trees on lake island
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      this._placeExplicitTree = true;
      pts.push({ x: 130 + Math.cos(a) * 4.5, z: -24 + Math.sin(a) * 4, s: 0.95 + this.rand() * 0.25, r: a });
    }

    // Grid-scatter trees with min spacing via spatial hash across campus core & surroundings
    const grid = new Map();
    const cellSize = 11;
    const key = (gx, gz) => `${gx},${gz}`;
    const spaced = (x, z, minD = 9.5) => {
      const gx = Math.floor(x / cellSize), gz = Math.floor(z / cellSize);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = grid.get(key(gx + dx, gz + dz));
          if (arr) for (const p of arr) if (Math.hypot(p.x - x, p.z - z) < minD) return false;
        }
      }
      return true;
    };
    // Register hand-picked points into grid
    for (const p of pts) {
      const k = key(Math.floor(p.x / cellSize), Math.floor(p.z / cellSize));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(p);
    }

    const addSpaced = (x, z, smin = 0.85, smax = 1.32, minD = 10.5) => {
      if (!spaced(x, z, minD)) return false;
      if (!canPlace(x, z)) return false;
      const p = { x, z, s: smin + this.rand() * (smax - smin), r: this.rand() * Math.PI * 2 };
      pts.push(p);
      const k = key(Math.floor(x / cellSize), Math.floor(z / cellSize));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(p);
      return true;
    };

    // West park trees (pin 17 area)
    for (let i = 0; i < 420; i++) {
      const x = -340 + this.rand() * 160, z = -110 + this.rand() * 190;
      addSpaced(x, z, 1.0, 1.45, 10);
    }
    // Structured lawn tree rows flanking 国旗广场 & framing plaza approaches (video shows dense green flanks)
    for (let z = -84; z <= 22; z += 11) {
      addSpaced(-69, z, 1.05, 1.32, 8.5);
      addSpaced(-78, z + 5.5, 1.05, 1.32, 8.5);
      addSpaced(49.5, z, 0.92, 1.12, 8.5);
      addSpaced(92 + (z % 3) * 2, z, 1.05, 1.3, 9.5);
    }
    for (let x = -90; x <= 90; x += 12) {
      if (Math.abs(x) < 34) continue; // keep south mid-axis corridor open for camera
      addSpaced(x, 46, 1.0, 1.25, 9);
      addSpaced(x + 5, 62, 1.0, 1.25, 9);
    }
    // Campus-wide scatter (cover lawns between teaching buildings, roads, around plaza & sports zone)
    const targetCount = this.isMobile ? 1500 : 2500;
    let tries = 0;
    while (pts.length < targetCount && tries < targetCount * 7) {
      tries++;
      const x = (this.rand() - 0.5) * 1240;
      const z = (this.rand() - 0.35) * 1150;
      // Slightly denser inside central campus (|x|<380, z>-450..350)
      if (Math.abs(x) > 420 && this.rand() < 0.55) continue;
      addSpaced(x, z, 0.85, 1.32, 11.5);
    }

    // Build merged organic tree crown geometry (3 overlapping icosahedron blobs)
    const blob = (r, ox, oy, oz) => {
      const g = new THREE.IcosahedronGeometry(r, 1);
      // Organic perturbation of vertices
      const pos = g.attributes.position;
      const rr = mulberry32(Math.floor((ox + 5) * 997 + oy * 131));
      for (let i = 0; i < pos.count; i++) {
        const s = 0.92 + rr() * 0.16;
        pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s, pos.getZ(i) * s);
      }
      g.translate(ox, oy, oz);
      // IcosahedronGeometry is already non-indexed in Three.js; avoid a redundant conversion warning.
      return g.index ? g.toNonIndexed() : g;
    };
    const b1 = blob(3.4, 0, 7.2, 0), b2 = blob(2.6, 1.9, 5.9, 1.2), b3 = blob(2.5, -1.8, 6.2, -1.1);
    const totalV = b1.attributes.position.count + b2.attributes.position.count + b3.attributes.position.count;
    const posArr = new Float32Array(totalV * 3);
    let off = 0;
    for (const b of [b1, b2, b3]) {
      posArr.set(b.attributes.position.array, off);
      off += b.attributes.position.array.length;
    }
    const crownGeo = new THREE.BufferGeometry();
    crownGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    crownGeo.computeVertexNormals();

    const crownInst = new THREE.InstancedMesh(crownGeo, this._materials.treeMat, pts.length);
    const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.36, 4.4, 6), this._materials.trunkMat, pts.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const palette = [0x32683b, 0x2a5a33, 0x3b753f, 0x2f6137, 0x427a45, 0x28552f];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      // Keep canopy low in camera corridor south of plaza so y>=26 camera never clips leaves
      let sc = p.s;
      if (Math.abs(p.x) < 42 && p.z > 28 && p.z < 165) sc = Math.min(sc, 0.92);
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.r, 0);
      dummy.scale.set(sc, sc * 0.95, sc);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
      col.setHex(palette[i % palette.length]);
      // Slight brightness jitter
      col.multiplyScalar(0.88 + (i % 7) * 0.035);
      crownInst.setColorAt(i, col);

      dummy.position.set(p.x, 2.1 * sc, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
    }
    crownInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
    trunkInst.instanceMatrix.needsUpdate = true;
    this.group.add(crownInst);
    this.group.add(trunkInst);
  }

  _buildDistantCityAndMountain() {
    const M = this._materials;
    // Off-campus tall residential high-rise slabs (ringing campus on north & east like reference video frames 12-20)
    const tower = (x, z, w, d, h, ry = 0) => {
      this._addBox(w, h, d, x, 0, z, M.resWallMat, 25.2, 22.8, ry);
      this._addBox(w + 0.6, 1.6, d + 0.6, x, h, z, M.stoneCurb, 8, 8, ry);
    };
    // East of East Gate / outside east wall (x > 630)
    const clustersE = [
      [680, -320], [735, -310], [795, -320], [850, -305],
      [690, -210], [750, -200], [815, -205], [875, -195],
      [660, 95], [720, 110], [785, 115], [845, 125],
      [700, 210], [760, 225], [825, 230],
    ];
    for (const [x, z] of clustersE) {
      tower(x, z, 26, 20, 62 + this.rand() * 26, -0.05);
    }
    // North of north dorms (z < -540) — tall white/beige residential towers on horizon (video frame 13/19)
    for (let i = 0; i < 26; i++) {
      const x = -560 + i * 48 + (this.rand() - 0.5) * 16;
      const z = -640 - (i % 3) * 85 - this.rand() * 25;
      tower(x, z, 24 + this.rand() * 6, 20, 64 + this.rand() * 30, 0.06);
    }

    // Distant city silhouette ring (radius ~1180-1520m), low-emissive dark blocks
    const rand = this.rand;
    for (let i = 0; i < 150; i++) {
      const a = (i / 150) * Math.PI * 2;
      // Keep mountain band to north cleaner (mountains handle northern silhouette)
      const rr = 1180 + rand() * 340;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      if (z < -1050) continue;
      const w = 28 + rand() * 42, d = 26 + rand() * 36, h = 38 + rand() * 78;
      this._addBox(w, h, d, x, -0.5, z, M.farCityMat);
    }

    // 大青山 mountain ridge far to the north (layered silhouettes with vertex-color haze gradient)
    const makeRidge = (zPos, baseH, peakH, width, colorBot, colorTop, seed) => {
      const segs = 140;
      const rgen = mulberry32(seed);
      const offs = [];
      for (let i = 0; i <= segs; i++) {
        const x = -width / 2 + (width * i) / segs;
        const env = Math.pow(Math.max(0, 1 - Math.abs(x) / (width * 0.55)), 0.55);
        const wave = 0.55 + 0.25 * Math.sin(i * 0.19 + seed) + 0.14 * Math.sin(i * 0.53 + 2) + (rgen() - 0.5) * 0.12;
        const yTop = baseH + peakH * Math.max(0.12, wave * env + 0.15 * env);
        offs.push({ x, yTop });
      }
      const pos = [], col = [], idx = [];
      const cb = new THREE.Color(colorBot), ct = new THREE.Color(colorTop);
      for (let i = 0; i <= segs; i++) {
        const o = offs[i];
        // bottom vertex & top vertex (slightly curved Z toward viewer at flanks so ring hugs horizon)
        const curveZ = zPos + Math.pow(o.x / (width * 0.5), 2) * 380;
        pos.push(o.x, -4, curveZ, o.x, o.yTop, curveZ - 35);
        col.push(cb.r, cb.g, cb.b, ct.r, ct.g, ct.b);
        if (i < segs) {
          const b0 = i * 2, t0 = i * 2 + 1, b1 = i * 2 + 2, t1 = i * 2 + 3;
          idx.push(b0, t0, b1, t0, t1, b1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      m.userData.noBake = true;
      this.group.add(m);
    };
    makeRidge(-2050, 70, 290, 5600, 0x162033, 0x26344e, 31);
    makeRidge(-1720, 30, 190, 5000, 0x131c2c, 0x1f2d44, 87);
  }

  _makeWaterMaterial(rippleAmp = 0.0022) {
    const u = this.horizon.uniforms;
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: u.uTime,
        uReflectionMap: u.uReflectionMap,
        uReflectMatrix: { value: this.horizon.reflectMatrix },
        uReflectTexel: u.uReflectTexel,
        uFlashPos: u.uFlashPos,
        uFlashColor: u.uFlashColor,
        uFlashIntensity: u.uFlashIntensity,
        uRipple: { value: rippleAmp },
      },
      vertexShader: /* glsl */ `
        uniform mat4 uReflectMatrix;
        varying vec3 vWp;
        varying vec4 vRefClip;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWp = wp.xyz;
          vRefClip = uReflectMatrix * wp;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uReflectionMap;
        uniform vec2 uReflectTexel;
        uniform vec3 uFlashPos;
        uniform vec3 uFlashColor;
        uniform float uFlashIntensity;
        uniform float uRipple;
        varying vec3 vWp;
        varying vec4 vRefClip;
        void main() {
          vec2 uv = (vRefClip.xy / max(0.001, vRefClip.w)) * 0.5 + 0.5;
          vec2 wave = vec2(
            sin(vWp.z * 0.42 + uTime * 1.5) + 0.5 * sin(vWp.x * 0.8 - uTime * 1.1),
            cos(vWp.x * 0.36 + uTime * 1.3) + 0.5 * sin(vWp.z * 0.7 + uTime * 1.9)
          ) * uRipple;
          uv = clamp(uv + wave, 0.002, 0.998);
          float ty = uReflectTexel.y * 1.2;
          vec3 c0 = texture2D(uReflectionMap, uv).rgb;
          vec3 cU = texture2D(uReflectionMap, clamp(uv + vec2(0.0, -ty), 0.002, 0.998)).rgb;
          vec3 cD = texture2D(uReflectionMap, clamp(uv + vec2(0.0,  ty), 0.002, 0.998)).rgb;
          vec3 refl = c0 * 0.56 + (cU + cD) * 0.22;

          vec3 V = normalize(cameraPosition - vWp);
          float fresnel = 0.32 + 0.68 * pow(1.0 - clamp(V.y, 0.0, 1.0), 2.0);
          vec3 deep = vec3(0.008, 0.022, 0.024);
          vec3 col = mix(deep, refl * 0.96, clamp(fresnel * 1.15, 0.0, 0.98));

          if (uFlashIntensity > 0.01) {
            vec3 L = normalize(uFlashPos - vWp);
            float sp = pow(max(0.0, dot(reflect(-V, vec3(0.0, 1.0, 0.0)), L)), 40.0);
            col += uFlashColor * uFlashIntensity * sp * 0.18;
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.DoubleSide,
    });
  }

  _buildLights() {
    const L = this.lightsGroup;
    L.add(new THREE.AmbientLight(0x2f405e, 0.95));
    L.add(new THREE.HemisphereLight(0x4a699c, 0x2a221a, 1.15));

    const moon = new THREE.DirectionalLight(0x92b8ff, 0.7);
    moon.position.set(-160, 260, 150);
    L.add(moon);

    const addSpot = (x, y, z, tx, ty, tz, color, intensity, angle = 0.68, penumbra = 0.75, distance = 300) => {
      const s = new THREE.SpotLight(color, intensity, distance, angle, penumbra, 0);
      s.position.set(x, y, z);
      s.target.position.set(tx, ty, tz);
      L.add(s); L.add(s.target);
    };

    // Warm architectural floodlights washing 卓越楼 red brick (night.jpg warm amber wash)
    addSpot(-42, 4, -62, -24, 30, -100, 0xff9a44, 2.6, 0.72);
    addSpot(0, 3.5, -58, 0, 32, -100, 0xffad56, 3.0, 0.76);
    addSpot(42, 4, -62, 24, 30, -100, 0xff9a44, 2.6, 0.72);
    addSpot(-76, 3.5, -64, -76, 20, -101, 0xff9a44, 1.9, 0.78);
    addSpot(76, 3.5, -64, 76, 20, -101, 0xff9a44, 1.9, 0.78);

    // Flagpole uplight
    addSpot(0, 1.2, -64, 0, 23, -70, 0xfff0d0, 1.4, 0.36, 0.5, 80);

    // PointLights for warm glow on domes & surrounding campus zones (kept concise for perf)
    const addPoint = (x, y, z, color, inten, dist) => {
      const p = new THREE.PointLight(color, inten, dist, 0);
      p.position.set(x, y, z);
      L.add(p);
    };
    addPoint(0, 49.5, -105, 0xffa552, 1.4, 36);
    addPoint(-23.0, 46.5, -105, 0xffa552, 1.0, 30);
    addPoint(23.0, 46.5, -105, 0xffa552, 1.0, 30);
    // 图书馆 warm facade wash + west rotunda wash
    addSpot(-108, 5, 11, -138, 14, 11, 0xffb060, 2.4, 0.74);
    addSpot(-112, 5, -14, -138, 13, -8, 0xffa858, 1.6, 0.7);
    addSpot(-112, 5, 36, -138, 13, 28, 0xffa858, 1.6, 0.7);
    addSpot(-292, 10, 6, -246, 11, 6, 0xffb870, 2.2, 0.7);
    // 艺术楼 circular colonnade courtyard warm inner glow + west entrance light
    addPoint(80, 14, 197, 0xffb070, 1.65, 96);
    addSpot(32, 8, 197, 56, 11, 197, 0xffc880, 2.0, 0.68);
    // Plaza warm lamp pools
    addPoint(-30, 12, -30, 0xffc474, 1.5, 105);
    addPoint(30, 12, -30, 0xffc474, 1.5, 105);
    addPoint(0, 12, 8, 0xffc474, 1.4, 95);
    // East Lake & shore soft green-white reflection lights (night.jpg feel)
    addPoint(95, 10, -20, 0xffe0a8, 1.5, 115);
    addPoint(135, 8, -18, 0xd8f5c0, 1.2, 85);
    // Brightly lit basketball courts & football pitch (night sports floodlights!)
    addPoint(173, 24, -133, 0xdceeff, 2.4, 125);
    addPoint(268, 34, -308, 0xdceeff, 2.6, 210);

    // Dynamic firework-flash PointLights driven by skyHorizon uFlash* uniforms
    this.flashLights = [
      new THREE.PointLight(0xffd28a, 0, 900, 0),
      new THREE.PointLight(0xffd28a, 0, 900, 0),
    ];
    this.flashLights[0].position.set(0, 120, -20);
    this.flashLights[1].position.set(30, 110, 0);
    L.add(this.flashLights[0]);
    L.add(this.flashLights[1]);
  }

  // Merge all static meshes in bakeGroup by material into single draw calls per material
  _getFlowerTexture(kind) {
    this._flowerTexCache = this._flowerTexCache || {};
    if (this._flowerTexCache[kind]) return this._flowerTexCache[kind];
    const cv = document.createElement('canvas');
    cv.width = 256; cv.height = 256;
    const ctx = cv.getContext('2d');
    // Lush dark green foliage base
    ctx.fillStyle = kind === 'yellow' ? '#3d5c2f' : '#2d4a2c';
    ctx.fillRect(0, 0, 256, 256);
    let seed = kind === 'yellow' ? 1729 : 9317;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    // Leaf clusters (darker & mid green ovals)
    for (let i = 0; i < 900; i++) {
      const x = rnd() * 256, y = rnd() * 256, r = 2.5 + rnd() * 4.5;
      ctx.fillStyle = i % 2 ? 'rgba(66,112,52,0.50)' : 'rgba(34,66,32,0.42)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    // Blossom clusters (dense small petals, organic variation)
    const palette = kind === 'yellow'
      ? ['#f7d13a', '#ffdf5a', '#e7b61e', '#f2c426', '#ffe47a']
      : ['#f17fa4', '#ff9fc0', '#df5c8c', '#f9a8c4', '#e86c98'];
    for (let i = 0; i < 560; i++) {
      const cx = rnd() * 256, cy = rnd() * 256;
      const pr = 2.2 + rnd() * 2.6;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + rnd();
        ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * pr * 0.8, cy + Math.sin(a) * pr * 0.8, pr * 0.72, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = kind === 'yellow' ? '#b97912' : '#b83560';
      ctx.beginPath(); ctx.arc(cx, cy, pr * 0.32, 0, Math.PI * 2); ctx.fill();
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 3);
    tex.anisotropy = 4;
    this._flowerTexCache[kind] = tex;
    return tex;
  }

  _getYellowFlowerMat() {
    if (!this._yellowFlowerShared) {
      const yt = this._getFlowerTexture('yellow');
      this._yellowFlowerShared = new THREE.MeshStandardMaterial({
        map: yt, emissiveMap: yt, color: 0xffffff,
        emissive: new THREE.Color(0xffcf45), emissiveIntensity: 0.46, roughness: 0.88, metalness: 0.02,
      });
    }
    return this._yellowFlowerShared;
  }

  _bakeStaticMeshes() {
    this.bakeGroup.updateMatrixWorld(true);
    const buckets = new Map();
    const visit = (obj) => {
      if (!obj.isMesh || obj.userData.noBake || Array.isArray(obj.material)) return;
      const mat = obj.material;
      let b = buckets.get(mat);
      if (!b) {
        b = { pos: [], norm: [], uv: [], total: 0 };
        buckets.set(mat, b);
      }
      let g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      b.pos.push(g.attributes.position.array);
      b.norm.push(g.attributes.normal.array);
      b.uv.push(g.attributes.uv.array);
      b.total += g.attributes.position.count;
      g.dispose();
    };
    for (const child of [...this.bakeGroup.children]) {
      if (child.isMesh) visit(child);
      else child.traverse(visit);
    }
    this.bakeGroup.clear();

    for (const [mat, b] of buckets.entries()) {
      const pos = new Float32Array(b.total * 3);
      const norm = new Float32Array(b.total * 3);
      const uv = new Float32Array(b.total * 2);
      let o3 = 0, o2 = 0;
      for (let i = 0; i < b.pos.length; i++) {
        pos.set(b.pos[i], o3); o3 += b.pos[i].length;
      }
      let np = 0, nu = 0;
      for (let i = 0; i < b.norm.length; i++) { norm.set(b.norm[i], np); np += b.norm[i].length; }
      for (let i = 0; i < b.uv.length; i++) { uv.set(b.uv[i], nu); nu += b.uv[i].length; }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = true;
      this.group.add(mesh);
    }
  }

  getReflectionSkipObjects() {
    return [this.waterGroup];
  }

  getGroundHeight() {
    return 0;
  }

  getFlyColliders() {
    return [];
  }

  update(elapsed) {
    if (this.flagUniforms) this.flagUniforms.uTime.value = elapsed;

    const u = this.horizon.uniforms;
    const intensity = u.uFlashIntensity.value;
    const pos = u.uFlashPos.value;
    const col = u.uFlashColor.value;
    const fl0 = this.flashLights[0];
    const fl1 = this.flashLights[1];
    if (fl0 && fl1) {
      fl0.position.set(THREE.MathUtils.clamp(pos.x, -120, 120), Math.max(88, pos.y), THREE.MathUtils.clamp(pos.z, -90, 70));
      fl0.color.copy(col);
      fl0.intensity = intensity * 1.75;
      fl1.position.set(-fl0.position.x * 0.6, Math.max(95, pos.y * 0.92), fl0.position.z + 14);
      fl1.color.copy(col);
      fl1.intensity = intensity * 1.05;
    }
  }
}

// Shared pure geometry & texture factories reused by NorthCampusScene (northCampus.js)
export {
  mulberry32, makeScaledBox, makeScaledCylinder, makeFlatShapeGeo, makeRibbonGeo,
  capsulePoints, makeRingBetweenCurvesGeo, createFacadeTextures, createCurtainTextures,
  createGraniteTexture, createRoofTexture, createMetalRoofTexture, createPlainBrickMaterial,
  createStonePanelTexture, createCourtComplexTexture, createPitchTexture, createChinaFlagTexture,
  createBlueFlagTexture, createEmblemTexture, createResidentialTextures,
};
