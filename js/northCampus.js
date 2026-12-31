// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// 内蒙古大学北校区（本部 / 赛罕校区）夜景三维场景
// 总平面：Esri 卫星图米制标定（northSiteData.js）
// 地标建筑：Steam Blender 精细建模 GLB（北卓越楼、北文体馆、北图书馆）

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { NORTH_SITE } from './northSiteData.js';
import {
  mulberry32, makeScaledBox, makeScaledCylinder, makeFlatShapeGeo, makeRibbonGeo,
  capsulePoints, makeRingBetweenCurvesGeo, createFacadeTextures, createCurtainTextures,
  createGraniteTexture, createRoofTexture, createMetalRoofTexture, createPlainBrickMaterial,
  createStonePanelTexture, createPitchTexture, createChinaFlagTexture,
  createEmblemTexture, createResidentialTextures,
} from './southCampus.js';

function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect = ((zi > z) !== (zj > z)) && (x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

// Outward miter-offset polygon in XZ (keeps identical point count & winding, works for concave banks)
function offsetPolyXZ(pts, dist, cx, cz) {
  const n = pts.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
    const d1x = p1.x - p0.x, d1z = p1.y - p0.y, l1 = Math.hypot(d1x, d1z) || 1;
    const d2x = p2.x - p1.x, d2z = p2.y - p1.y, l2 = Math.hypot(d2x, d2z) || 1;
    // candidate normals of each segment
    let n1x = -d1z / l1, n1z = d1x / l1;
    let n2x = -d2z / l2, n2z = d2x / l2;
    // orient normal away from lake centroid
    if (n1x * (p1.x - cx) + n1z * (p1.y - cz) < 0) { n1x = -n1x; n1z = -n1z; }
    if (n2x * (p1.x - cx) + n2z * (p1.y - cz) < 0) { n2x = -n2x; n2z = -n2z; }
    let bx = n1x + n2x, bz = n1z + n2z;
    const bl = Math.hypot(bx, bz) || 1;
    bx /= bl; bz /= bl;
    const dot = Math.max(0.4, bx * n1x + bz * n1z);
    const miter = Math.min(2.2, 1 / dot);
    out.push(new THREE.Vector2(p1.x + bx * dist * miter, p1.y + bz * dist * miter));
  }
  return out;
}

function makeSingleCourtTexture(kind = 'basketball') {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = kind === 'tennis' ? 512 : 448;
  const c = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  if (kind === 'tennis') {
    c.fillStyle = '#2c3e6b'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#2f7a5b'; c.fillRect(22, 36, W - 44, H - 72);
    c.strokeStyle = 'rgba(245,248,252,0.92)'; c.lineWidth = 3;
    c.strokeRect(46, 60, W - 92, H - 120);
    c.beginPath(); c.moveTo(W / 2, 60); c.lineTo(W / 2, 96); c.moveTo(W / 2, H - 60); c.lineTo(W / 2, H - 96); c.stroke();
    c.beginPath(); c.moveTo(46, 168); c.lineTo(W - 46, 168); c.moveTo(46, H - 168); c.lineTo(W - 46, H - 168); c.moveTo(W / 2, 168); c.lineTo(W / 2, H - 168); c.stroke();
    c.strokeStyle = 'rgba(230,235,240,0.85)'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke();
  } else {
    c.fillStyle = '#8e3b2e'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#2f6b52'; c.fillRect(18, 18, W - 36, H - 36);
    c.strokeStyle = 'rgba(248,248,244,0.92)'; c.lineWidth = 3;
    c.strokeRect(22, 22, W - 44, H - 44);
    c.beginPath(); c.moveTo(22, H / 2); c.lineTo(W - 22, H / 2); c.stroke();
    c.beginPath(); c.arc(W / 2, H / 2, 26, 0, Math.PI * 2); c.stroke();
    for (const sy of [-1, 1]) {
      const by = sy < 0 ? 22 : H - 22;
      c.strokeRect(W / 2 - 30, sy < 0 ? by : by - 78, 60, 78);
      c.beginPath(); c.arc(W / 2, sy < 0 ? by + 78 : by - 78, 26, 0, Math.PI, sy > 0); c.stroke();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeLibrarySignTexture() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 256;
  const c = cv.getContext('2d');
  c.clearRect(0, 0, cv.width, cv.height);
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '600 142px "Microsoft YaHei", "PingFang SC", sans-serif';
  c.shadowColor = 'rgba(255,240,205,0.55)'; c.shadowBlur = 5; c.shadowOffsetY = 1;
  c.fillStyle = '#55432e';
  c.fillText('图 书 馆', cv.width / 2, cv.height / 2 - 4);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function makeCityFacadeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d');
  const rand = mulberry32(7781);
  c.fillStyle = '#070b13'; c.fillRect(0, 0, 128, 256);
  for (let y = 4; y < 252; y += 12) {
    for (let x = 4; x < 124; x += 12) {
      if (rand() < 0.17) {
        c.fillStyle = rand() < 0.76 ? 'rgba(255,214,150,0.95)' : 'rgba(185,220,255,0.88)';
        c.fillRect(x, y, 3, 4);
      }
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class NorthCampusScene {
  constructor(scene, horizon, isMobile = false) {
    this.campusId = 'north';
    this.scene = scene;
    this.horizon = horizon;
    this.isMobile = isMobile;
    this.group = new THREE.Group();
    this.waterGroup = new THREE.Group();
    this.lightsGroup = new THREE.Group();
    this.flagGroup = new THREE.Group();
    this.bakeGroup = new THREE.Group();
    this.group.add(this.bakeGroup, this.waterGroup, this.flagGroup, this.lightsGroup);
    this.group.visible = false; // main.js activates the selected campus
    scene.add(this.group);

    this.rand = mulberry32(20270103);
    this.roadSegments = [];
    this.boxBlockers = [];
    this.circleBlockers = [];
    this.lampSpots = [];
    this._siteBuildingColliders = [];
    this.landmarksLoaded = false;

    this._createMaterials();
    this._buildGroundAndPlazas();
    this._buildLake();
    this._buildRoadNetwork();
    this._buildSportsAndCourts();
    this._buildSurroundingBuildings();
    this._buildSouthGate();
    this._buildFlagpoles();
    this._buildDistantCityAndDaqingshan();
    this._buildLights();
    // Landmark tree-exclusion boxes (GLB landmarks have no _addBox of their own, so register footprints explicitly
    // BEFORE _buildTreesAndLamps so no tree grows on Zhuoyue stairs/colonnade, gym glass box apron or library facade!)
    this.boxBlockers.push(
      { x0: -62, x1: 62, z0: -134, z1: -80.2 },     // 北卓越楼主楼 + 36级大台阶 + 井字露天门架 + 柱廊前区
      { x0: -18, x1: 18, z0: -80.2, z1: -78.5 },    // 大台阶正前方衔接绿化喉口
      { x0: -294, x1: -182, z0: -290, z1: -178 },   // 北文体馆八角主体 + 蓝绿玻璃悬挑盒 + 门前台阶广场
      { x0: -139, x1: -57, z0: -314, z1: -255 },    // 北图书馆主体 + 北侧滨湖前广场铺装
    );
    this.boxBlockers.push({ x0: NORTH_SITE.island.cx - 31, x1: NORTH_SITE.island.cx + 31, z0: NORTH_SITE.island.cz - 17.5, z1: NORTH_SITE.island.cz + 17.5 });
    this.boxBlockers.push({ x0: -53, x1: 53, z0: -68, z1: -15 });
    this.boxBlockers.push({ x0: -121, x1: -53, z0: 165, z1: 177 });
    this.boxBlockers.push({ x0: -71.5, x1: -60.5, z0: -256, z1: -234 }); // 湖心石拱桥桥面与两岸落点无树
    this._buildTreesAndLamps();
    this._bakeStaticMeshes();
    this._loadLandmarks();
  }

  _createMaterials() {
    const granite = createGraniteTexture();
    const curtain = createCurtainTextures();
    const resF = createResidentialTextures();
    const mkWall = (tex, emInt = 0.85) => new THREE.MeshStandardMaterial({
      map: tex.map, emissiveMap: tex.emissiveMap, emissive: new THREE.Color(0xffffff),
      emissiveIntensity: emInt, roughness: 0.84, metalness: 0.03,
    });
    const greyF = createFacadeTextures({ seed: 3111, litRatio: 0.3, warmBias: 0.66, paired: true, baseBrick: '#5d626c', bandBrick: '#787e88' });
    const redBF = createFacadeTextures({ seed: 3113, litRatio: 0.29, warmBias: 0.72, paired: true, baseBrick: '#692c26', bandBrick: '#833b31' });
    const creamF = createFacadeTextures({ seed: 3117, litRatio: 0.32, warmBias: 0.74, paired: true, baseBrick: '#8d8372', bandBrick: '#a79c88' });

    // Plain brick material for North Zhuoyue (Blender nzyBrickMat already carries metric UVs for 4.1m tile)
    const brickBase = createPlainBrickMaterial();
    const nzyBrickMat = new THREE.MeshStandardMaterial({
      map: brickBase.map, color: 0xe6b8a4, emissive: 0x3a140e, emissiveIntensity: 0.46, roughness: 0.86, metalness: 0.02,
    });
    const bMat = new THREE.MeshStandardMaterial({ color: 0x1b3a4b, emissive: 0x132c3c, emissiveIntensity: 0.34, roughness: 0.2, metalness: 0.62 });

    const courtTexB = makeSingleCourtTexture('basketball');
    const courtTexT = makeSingleCourtTexture('tennis');

    this._materials = {
      mainWallMat: mkWall(redBF, 0.85),
      towerWallMat: mkWall(redBF, 0.88),
      wingWallMat: mkWall(redBF, 0.85),
      sideWallMat: mkWall(redBF, 0.82),
      greyAcademicMat: mkWall(greyF, 0.86),
      redBrickFacadeMat: mkWall(redBF, 0.88),
      creamDormMat: mkWall(creamF, 0.88),
      curtainMat: new THREE.MeshStandardMaterial({
        map: curtain.map, emissiveMap: curtain.emissiveMap, emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.85, roughness: 0.22, metalness: 0.62,
      }),
      lobbyGlassMat: new THREE.MeshStandardMaterial({
        color: 0x142630, emissive: 0x1c2e3a, emissiveIntensity: 0.42, roughness: 0.24, metalness: 0.45,
      }),
      windowBlueMat: new THREE.MeshStandardMaterial({ color: 0x1e4d6c, emissive: 0x1c5478, emissiveIntensity: 0.52, roughness: 0.24, metalness: 0.5 }),
      domeRibMat: new THREE.MeshStandardMaterial({
        color: 0x8a4230, emissive: 0x4d1f10, emissiveIntensity: 0.65, roughness: 0.5, metalness: 0.55,
      }),
      domeCoreMat: new THREE.MeshStandardMaterial({
        color: 0x3a221a, emissive: 0x8a4418, emissiveIntensity: 0.56, roughness: 0.38, metalness: 0.52,
      }),
      northRibGoldMat: new THREE.MeshStandardMaterial({
        color: 0xe2be70, emissive: 0x9a7024, emissiveIntensity: 0.88, roughness: 0.38, metalness: 0.62,
      }),
      finialMat: new THREE.MeshStandardMaterial({
        color: 0xa87c44, emissive: 0x5a3412, emissiveIntensity: 0.55, roughness: 0.38, metalness: 0.72,
      }),
      beaconMat: new THREE.MeshBasicMaterial({ color: 0xff3b28 }),
      ledStripMat: new THREE.MeshBasicMaterial({ color: 0xffc982 }),
      stoneBeige: new THREE.MeshStandardMaterial({ color: 0xd2c3ab, emissive: 0x2c2318, emissiveIntensity: 0.24, roughness: 0.88, metalness: 0.02 }),
      stoneCream: new THREE.MeshStandardMaterial({ color: 0xc8bfae, emissive: 0x3a3024, emissiveIntensity: 0.22, roughness: 0.78, metalness: 0.03 }),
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
      roofLightGreyMat: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.96, metalness: 0.02, emissive: 0x11151a, emissiveIntensity: 0.28 }),
      metalRoofMat: new THREE.MeshStandardMaterial({ map: createMetalRoofTexture(), emissive: 0x8893a4, emissiveIntensity: 0.24, roughness: 0.72 }),
      whiteCanopyMat: new THREE.MeshStandardMaterial({
        color: 0xe4e8ef, emissive: 0x4a4d55, emissiveIntensity: 0.45, roughness: 0.5, metalness: 0.06,
      }),
      brickTrimMat: new THREE.MeshStandardMaterial({ color: 0x6e2c26, emissive: 0x2c0f0b, emissiveIntensity: 0.32, roughness: 0.85 }),
      steelMat: new THREE.MeshStandardMaterial({ color: 0xd4dae3, roughness: 0.28, metalness: 0.85 }),
      asphaltMat: new THREE.MeshStandardMaterial({ color: 0x2e3440, emissive: 0x0b0f16, emissiveIntensity: 0.35, roughness: 0.86, metalness: 0.04 }),
      asphaltLightMat: new THREE.MeshStandardMaterial({ color: 0x32353d, roughness: 0.88, metalness: 0.03 }),
      turfMat: new THREE.MeshStandardMaterial({ color: 0x2a5a38, emissive: 0x132e1b, emissiveIntensity: 0.42, roughness: 0.94 }),
      hedgeMat: new THREE.MeshStandardMaterial({ color: 0x24492b, emissive: 0x0c1b0f, emissiveIntensity: 0.4, roughness: 0.94 }),
      trunkMat: new THREE.MeshStandardMaterial({ color: 0x33271f, roughness: 0.95 }),
      treeMat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
      trackMat: new THREE.MeshStandardMaterial({ color: 0xa63c30, emissive: 0x3a100c, emissiveIntensity: 0.45, roughness: 0.85 }),
      laneLineMat: new THREE.MeshBasicMaterial({ color: 0xcfc9be, side: THREE.DoubleSide }),
      courtBasketMat: new THREE.MeshStandardMaterial({ map: courtTexB, emissiveMap: courtTexB, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.72 }),
      courtTennisMat: new THREE.MeshStandardMaterial({ map: courtTexT, emissiveMap: courtTexT, emissive: 0xffffff, emissiveIntensity: 0.58, roughness: 0.72 }),
      pitchMat: new THREE.MeshStandardMaterial({
        map: createPitchTexture(), emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.42, roughness: 0.8,
      }),
      lampHeadMat: new THREE.MeshBasicMaterial({ color: 0xb09c7a }),
      floodHeadMat: new THREE.MeshBasicMaterial({ color: 0x8e9aa8 }),
      bannerRedMat: new THREE.MeshStandardMaterial({ color: 0xc21f2c, emissive: 0x5a0d14, emissiveIntensity: 0.55, roughness: 0.85 }),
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
      redRoofTileMat: new THREE.MeshStandardMaterial({ color: 0x8a3128, emissive: 0x2c0c08, emissiveIntensity: 0.42, roughness: 0.78 }),
      resWallMat: new THREE.MeshStandardMaterial({
        map: resF.map, emissiveMap: resF.emissiveMap, emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.9, roughness: 0.86,
      }),
      farCityMat: new THREE.MeshStandardMaterial({ color: 0x242d3d, emissive: 0x101724, emissiveIntensity: 0.6, roughness: 0.92 }),
      // Custom Blender GLB materials (all keys explicitly present so remapMat never falls back to red brick!)
      nzyBrickMat,
      libStone: new THREE.MeshStandardMaterial({ color: 0xccc6b9, emissive: 0x3e382e, emissiveIntensity: 0.44, roughness: 0.76, metalness: 0.02 }),
      greenGlassMat: new THREE.MeshStandardMaterial({ color: 0x237a78, emissive: 0x1d5f63, emissiveIntensity: 0.50, roughness: 0.22, metalness: 0.42 }),
      tealGlassMat: new THREE.MeshStandardMaterial({ color: 0x1a646b, emissive: 0x144c52, emissiveIntensity: 0.18, roughness: 0.48, metalness: 0.18 }),
      gymWallMat: new THREE.MeshStandardMaterial({ color: 0xc2c8d0, emissive: 0x222832, emissiveIntensity: 0.28, roughness: 0.8, metalness: 0.1 }),
      pavilionTileMat: new THREE.MeshStandardMaterial({ color: 0xc8963c, emissive: 0x6b4616, emissiveIntensity: 0.52, roughness: 0.4, metalness: 0.28 }),
      pavilionRedMat: new THREE.MeshStandardMaterial({ color: 0xa83226, emissive: 0x4d140d, emissiveIntensity: 0.55, roughness: 0.62 }),
      farCityLitMat: new THREE.MeshStandardMaterial({
        map: makeCityFacadeTexture(), emissiveMap: makeCityFacadeTexture(), color: 0x101722, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.95, metalness: 0.0,
      }),
    };
    this._materials.farCityLitMat.map.repeat.set(1, 1);
    this._materials.farCityLitMat.emissiveMap = this._materials.farCityLitMat.map;
  }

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

  // ---------------- Ground, forecourt square & axis lawns ----------------
  _buildGroundAndPlazas() {
    const M = this._materials;
    const groundGeo = new THREE.PlaneGeometry(4600, 4600);
    groundGeo.rotateX(-Math.PI / 2);
    this._mesh(groundGeo, new THREE.MeshStandardMaterial({ color: 0x17261b, roughness: 0.96 }), 0, -0.03, 0);

    // Narrow paved throat between Zhuoyue stair foot (z=-81) and ForecourtRoad north curb (z≈-79.5)
    this._addBox(128, 0.05, 2.0, 0, -0.025, -80.3, M.sidewalkMat, 8, 8);
    // Zhuoyue Forecourt Square south of ForecourtRoad (ForecourtRoad z∈[-80,-68], square z∈[-66.5,-16])
    this._addBox(96, 0.06, 51, 0, -0.028, -41.5, M.plazaMat, 8, 8); // top y=0.032
    // Square border curbs
    this._addBox(97.2, 0.12, 0.5, 0, -0.02, -15.8, M.stoneCurb);
    for (const sx of [-1, 1]) {
      this._addBox(0.5, 0.12, 51, sx * 48.3, -0.02, -41.5, M.stoneCurb);
      // Formal parterre beds along forecourt & south axis
      for (let z = -10; z <= 112; z += 20) {
        const bx = sx * 33;
        this._addBox(15, 0.08, 15, bx, -0.03, z, M.turfMat);
        this._addBox(15.6, 0.45, 0.4, bx, -0.02, z - 7.7, M.stoneCurb);
        this._addBox(15.6, 0.45, 0.4, bx, -0.02, z + 7.7, M.stoneCurb);
      }
    }
    // South entrance inner circular loop plaza at (-96, 123)
    const sc = new THREE.CircleGeometry(22, 48);
    sc.rotateX(-Math.PI / 2);
    this._mesh(sc, M.plazaMat, -96, 0.025, 123);
    const ring = new THREE.RingGeometry(12.5, 14.5, 40);
    ring.rotateX(-Math.PI / 2);
    this._mesh(ring, M.hedgeMat, -96, 0.05, 123);
    // Keep central axis & forecourt free of random trees
    this.boxBlockers.push({ x0: -50, x1: 50, z0: -70, z1: -12 });
    this.boxBlockers.push({ x0: -24, x1: 24, z0: -14, z1: 132 });
    this.circleBlockers.push({ x: -96, z: 123, rx: 23, rz: 23 });

    // North Library lakeside square (between library south facade z≈-276.5 and north lake bank z≈-253)
    this._addBox(86, 0.05, 23, -98, -0.022, -265.5, M.plazaMat, 8, 8); // top y=0.028, z∈[-277,-254]
    this.boxBlockers.push({ x0: -141, x1: -55, z0: -278, z1: -253 });
  }

  // ---------------- 桃李湖：镜面水面 + 驳岸 + 湖心岛六角亭 + 石拱桥 ----------------
  _buildLake() {
    const M = this._materials;
    const raw = NORTH_SITE.lakePolygon.map((p) => new THREE.Vector3(p[0], 0, p[1]));
    const curve = new THREE.CatmullRomCurve3(raw, true, 'catmullrom', 0.5);
    const v3 = curve.getPoints(140).slice(0, 140);
    const pts2 = v3.map((p) => new THREE.Vector2(p.x, p.z));
    let lcx = 0, lcz = 0;
    for (const p of pts2) { lcx += p.x; lcz += p.y; }
    lcx /= pts2.length; lcz /= pts2.length;
    this._lakePts = pts2;

    // Coping stone rim (1.7m wide flat ring around bank) + inner vertical curb segments
    const rimOuter = offsetPolyXZ(pts2, 1.7, lcx, lcz);
    this._mesh(makeRingBetweenCurvesGeo(rimOuter, pts2, 0.06), M.stoneCream);
    const walkOuter = offsetPolyXZ(pts2, 6.5, lcx, lcz);
    this._mesh(makeRingBetweenCurvesGeo(walkOuter, rimOuter, 0.024), M.sidewalkMat);

    for (let i = 0; i < pts2.length; i += 2) {
      const a = pts2[i], b = pts2[(i + 2) % pts2.length];
      const mx = (a.x + b.x) * 0.5, mz = (a.y + b.y) * 0.5;
      const len = Math.hypot(b.x - a.x, b.y - a.y) + 0.12;
      const ang = Math.atan2(b.x - a.x, b.y - a.y);
      this._addBox(1.4, 0.5, len, mx + (mx - lcx) * 0.003, -0.02, mz + (mz - lcz) * 0.003, M.stoneCream, 8, 8, ang);
    }

    // Lake water sheet (opaque planar reflection shader from horizon reflection RT)
    const wGeo = makeFlatShapeGeo(pts2, [], 0.03, 0.05);
    const wm = new THREE.Mesh(wGeo, this._makeWaterMaterial(0.00105));
    wm.userData.noBake = true;
    this.waterGroup.add(wm);

    // Lakeside globe lamps along promenade
    const lampRing = offsetPolyXZ(pts2, 4.2, lcx, lcz);
    for (let i = 0; i < lampRing.length; i += 4) {
      const p = lampRing[i];
      this.lampSpots.push({ x: p.x, z: p.y, h: 4.6 }); // Vector2: x is world X, y is world Z
    }

    // Lake island (satellite ellipse) + traditional double-eave hexagonal pavilion
    const isle = NORTH_SITE.island;
    const g = new THREE.Group();
    g.position.set(isle.cx, 0, isle.cz);
    g.rotation.y = THREE.MathUtils.degToRad(isle.ryDeg);
    this.bakeGroup.add(g);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.04, 1.05, 48), M.stoneCream);
    base.scale.set(isle.rx, 1, isle.rz);
    base.position.y = 0.48;
    g.add(base);
    const lawn = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.96, 0.3, 48), M.turfMat);
    lawn.scale.set(isle.rx, 1, isle.rz);
    lawn.position.y = 1.08;
    g.add(lawn);
    // Circular plaza apron around pavilion center
    const apron = new THREE.Mesh(new THREE.CylinderGeometry(10.8, 11.2, 0.22, 40), M.plazaMat);
    apron.position.y = 1.26;
    g.add(apron);

    this._buildHexPavilion(isle.cx, isle.cz, 1.34);

    // Island trees ONLY at the far west & far east tips of the long elliptical island — bridge landing & pavilion sightlines 100% open
    for (const [lx, lz] of [[-21, -4.5], [-21, 4.5], [21, -4.5], [21, 4.5]]) {
      const wx = isle.cx + Math.cos(g.rotation.y) * lx + Math.sin(g.rotation.y) * lz;
      const wz = isle.cz - Math.sin(g.rotation.y) * lx + Math.cos(g.rotation.y) * lz;
      const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(1.45, 1), M.hedgeMat);
      shrub.scale.set(1.35, 0.42, 1.35);
      shrub.position.set(wx, 1.55, wz);
      g.add(shrub);
    }

    // Stone arch bridge from island north-west edge to north bank (toward library lakeside square)
    const bx = -66.0, zStart = -236.5, zEnd = -253.5;
    const nSeg = 12, span = zEnd - zStart; // negative (northward)
    const bridgeW = 4.8;
    for (let s = 0; s < nSeg; s++) {
      const t0 = s / nSeg, t1 = (s + 1) / nSeg, tm = (t0 + t1) * 0.5;
      const hMid = 1.2 + Math.sin(tm * Math.PI) * 1.75;
      const za = zStart + span * t0, zb = zStart + span * t1;
      const zc = (za + zb) * 0.5, dz = Math.abs(zb - za) + 0.02;
      this._addBox(bridgeW, 0.32, dz, bx, hMid - 0.32, zc, M.stoneCream, 8, 8);
      // Side parapet walls with stone posts
      for (const side of [-1, 1]) {
        this._addBox(0.32, 0.95, dz, bx + side * (bridgeW / 2 - 0.2), hMid, zc, M.stoneBeige);
      }
      if (s % 2 === 0) {
        for (const side of [-1, 1]) {
          this._addBox(0.42, 1.25, 0.42, bx + side * (bridgeW / 2 - 0.2), hMid, zc, M.stoneCream);
        }
      }
    }
    // Bridge approach piers & warm lantern lamps at both ends
    for (const zz of [zStart + 0.4, zEnd - 0.4]) {
      for (const side of [-1, 1]) {
        const px = bx + side * (bridgeW / 2 + 0.1);
        this._addBox(0.28, 2.6, 0.28, px, 1.0, zz, M.stoneDark);
        this._mesh(new THREE.BoxGeometry(0.32, 0.4, 0.32), M.lampHeadMat, px, 3.8, zz);
      }
    }
  }

  _buildHexPavilion(px, pz, yBase) {
    const M = this._materials;
    // Two-tier hexagonal stone platform
    this._mesh(new THREE.CylinderGeometry(8.0, 8.5, 0.5, 6), M.stoneCream, px, yBase + 0.25, pz);
    this._mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.5, 6), M.stoneCream, px, yBase + 0.75, pz);
    const floorY = yBase + 1.0;
    const R = 5.3;

    // 6 red lacquer columns, stone bases, beams & hexagonal railings
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      const x = px + Math.cos(a) * R, z = pz + Math.sin(a) * R;
      this._mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.5, 12), M.stoneCream, x, floorY + 0.25, z);
      this._mesh(new THREE.CylinderGeometry(0.31, 0.33, 5.5, 12), M.pavilionRedMat, x, floorY + 3.25, z);

      const aNext = ((k + 1) / 6) * Math.PI * 2 + Math.PI / 6;
      const x2 = px + Math.cos(aNext) * R, z2 = pz + Math.sin(aNext) * R;
      const mx = (x + x2) * 0.5, mz = (z + z2) * 0.5;
      const len = Math.hypot(x2 - x, z2 - z);
      const ry = -Math.atan2(z2 - z, x2 - x);
      // Top lintel beam & eave tie beam
      this._addBox(len + 0.3, 0.5, 0.42, mx, floorY + 5.4, mz, M.pavilionRedMat, 4, 4, ry);
      this._addBox(len + 0.5, 0.24, 0.5, mx, floorY + 5.95, mz, M.goldRingMat, 4, 4, ry);
      // Low balustrade (leave two opposite sides open for bridge & path)
      if (k !== 0 && k !== 3) {
        this._addBox(len, 0.14, 0.24, mx, floorY + 0.95, mz, M.pavilionRedMat, 4, 4, ry);
        for (let b = 1; b < 5; b++) {
          const t = b / 5;
          this._addBox(0.1, 0.8, 0.1, x + (x2 - x) * t, floorY + 0.15, z + (z2 - z) * t, M.pavilionRedMat);
        }
      }
    }

    // Helper to create hexagonal curved hip roof (concave profile + lifted corners)
    const makeHexRoof = (rTop, rEave, h, yBot) => {
      const rings = 6;
      const pos = [], idx = [];
      // 6 sectors * (subdiv along angle=4) so corners vs mid-edges can lift differently
      const segsPerSide = 4;
      const totalAng = 6 * segsPerSide;
      for (let j = 0; j <= rings; j++) {
        const t = j / rings; // 0 at top ring, 1 at eave
        for (let i = 0; i <= totalAng; i++) {
          const ang = (i / totalAng) * Math.PI * 2 + Math.PI / 6;
          const localFrac = (i % segsPerSide) / segsPerSide; // 0..1 within side, corners at integer multiples
          const cornerDist = Math.min(localFrac, 1 - localFrac);
          const cornerW = Math.pow(Math.max(0, 1 - cornerDist * 2), 3); // 1 at corners, 0 at mid-side
          const sideAng = ((Math.floor(i / segsPerSide)) % 6) * Math.PI * 2 / 6 + Math.PI / 6;
          const rBase = (1 - t) * rTop + t * rEave;
          // Polygon radius for hexagon of circumradius rBase along direction ang
          const dAng = ang - sideAng;
          const hexR = rBase * Math.cos(Math.PI / 6) / Math.cos(Math.PI / 6 - (dAng % (Math.PI / 3)));
          const yCurve = yBot + h * Math.pow(1 - t, 1.55) + cornerW * 0.85 * Math.pow(t, 3);
          pos.push(px + Math.cos(ang) * hexR, yCurve, pz + Math.sin(ang) * hexR);
        }
      }
      for (let j = 0; j < rings; j++) {
        for (let i = 0; i < totalAng; i++) {
          const a = j * (totalAng + 1) + i, b = a + 1;
          const c = (j + 1) * (totalAng + 1) + i, d = c + 1;
          idx.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mat = M.pavilionTileMat.clone();
      mat.side = THREE.DoubleSide;
      this._mesh(geo, mat);
    };

    const addRoofOrnaments = (rTop, rEave, h, yBot) => {
      // 6 golden hip ridge tubes tracing the concave roof curve & upturned corners + flying-eave horns at tips
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
        const ca = Math.cos(a), sa = Math.sin(a);
        const ribPts = [];
        for (const t of [0, 0.18, 0.36, 0.54, 0.72, 0.88, 1]) {
          const r = (1 - t) * rTop + t * rEave;
          const y = yBot + h * Math.pow(1 - t, 1.55) + 0.85 * Math.pow(t, 3) + 0.07;
          ribPts.push(new THREE.Vector3(px + ca * r, y, pz + sa * r));
        }
        const ribGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribPts), 18, 0.085, 6, false);
        this._mesh(ribGeo, M.goldRingMat);
        // Flying-eave corner horn sweeping outward & upward
        const yTip = yBot + 0.85;
        const pA = new THREE.Vector3(px + ca * (rEave - 0.15), yTip - 0.02, pz + sa * (rEave - 0.15));
        const pB = new THREE.Vector3(px + ca * (rEave + 1.05), yTip + 0.95, pz + sa * (rEave + 1.05));
        const dir = new THREE.Vector3().subVectors(pB, pA);
        const lenH = dir.length();
        const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.16, lenH, 6), M.goldRingMat);
        horn.position.copy(pA).addScaledVector(dir, 0.5);
        horn.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
        this.bakeGroup.add(horn);
      }
      // Golden eave perimeter trim using the exact same t=1 profile points as makeHexRoof (flush on eave edge)
      for (let k = 0; k < 6; k++) {
        const a1 = (k / 6) * Math.PI * 2 + Math.PI / 6;
        const edgePts = [];
        for (let q = 0; q <= 8; q++) {
          const ang = a1 + (q / 8) * (Math.PI / 3);
          const rel = ((ang - Math.PI / 6) % (Math.PI / 3) + Math.PI / 3) % (Math.PI / 3);
          const hexR = rEave * Math.cos(Math.PI / 6) / Math.cos(Math.PI / 6 - rel);
          // Corner lift weight matching makeHexRoof cornerW (1 at corners, 0 at mid-edge)
          const frac = rel / (Math.PI / 3); // 0..1 within side
          const cornerDist = Math.min(frac, 1 - frac);
          const cornerW = Math.pow(Math.max(0, 1 - cornerDist * 2), 3);
          const yE = yBot + 0.85 * cornerW + 0.04;
          edgePts.push(new THREE.Vector3(px + Math.cos(ang) * hexR, yE, pz + Math.sin(ang) * hexR));
        }
        this._mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts), 12, 0.065, 5, false), M.goldRingMat);
      }
    };

    const yRoof1 = floorY + 6.1;
    makeHexRoof(3.05, 9.1, 2.5, yRoof1);
    addRoofOrnaments(3.05, 9.1, 2.5, yRoof1);
    // Slender recessed hexagonal lattice story between eaves (replaces bulky red barrel drum)
    const yStoryH = 1.98, yStoryC = yRoof1 + 3.31;
    this._mesh(new THREE.CylinderGeometry(2.75, 2.8, yStoryH, 6), M.pavilionRedMat, px, yStoryC, pz);
    this._mesh(new THREE.CylinderGeometry(2.88, 2.88, 0.12, 6), M.goldRingMat, px, yRoof1 + 2.44, pz);
    this._mesh(new THREE.CylinderGeometry(2.88, 2.88, 0.12, 6), M.goldRingMat, px, yRoof1 + 4.22, pz);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
      this._mesh(new THREE.CylinderGeometry(0.07, 0.07, yStoryH, 6), M.goldRingMat, px + Math.cos(a) * 2.82, yStoryC, pz + Math.sin(a) * 2.82);
    }
    const yRoof2 = yRoof1 + 3.68;
    makeHexRoof(0.55, 5.7, 3.15, yRoof2);
    addRoofOrnaments(0.55, 5.7, 3.15, yRoof2);
    // Finial (宝顶): lotus pedestal + double golden ring + tapered spire
    this._mesh(new THREE.CylinderGeometry(0.58, 0.78, 0.42, 12), M.goldRingMat, px, yRoof2 + 3.2, pz);
    this._mesh(new THREE.SphereGeometry(0.52, 16, 12), M.goldRingMat, px, yRoof2 + 3.58, pz);
    this._mesh(new THREE.ConeGeometry(0.26, 1.65, 12), M.goldRingMat, px, yRoof2 + 4.55, pz);
  }

  _makeWaterMaterial(rippleAmp = 0.0015) {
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

  // ---------------- 路网（卫星标定 + 南门至卓越楼中轴支路） ----------------
  _buildRoadNetwork() {
    const M = this._materials;
    const roadList = NORTH_SITE.roads.map((r) => ({ name: r[0], pts: r[1], w: r[2] }));
    // Axis avenue from South Gate inner loop to ForecourtRoad (keeps clear of teaching block [-66,96,98,14])
    roadList.push({ name: 'AxisAve', pts: [[-96, 154], [-92, 135], [-40, 134], [12, 120], [18, 52], [14, -16], [4, -66]], w: 10 });

    roadList.forEach((r, idx) => {
      const curve = new THREE.CatmullRomCurve3(r.pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.35);
      const n = Math.max(14, Math.ceil(curve.getLength() / 4));
      const pts = curve.getPoints(n).map((p) => new THREE.Vector2(p.x, p.z));
      // Deterministic tiny height stagger eliminates coplanar z-fighting at every road crossing
      const swY = 0.004 + idx * 0.0008;
      const asY = 0.012 + idx * 0.0008;
      this._mesh(makeRibbonGeo(pts, r.w + 6.5, swY, 12), M.sidewalkMat);
      this._mesh(makeRibbonGeo(pts, r.w, asY, 12), M.asphaltMat);
      for (let i = 0; i < pts.length - 1; i++) {
        this.roadSegments.push({ ax: pts[i].x, az: pts[i].y, bx: pts[i + 1].x, bz: pts[i + 1].y, r: r.w * 0.5 + 3.6 });
      }
      // Sidewalk lamps along main campus avenues
      if (r.name === 'EastCampusAve' || r.name === 'ForecourtRoad' || r.name === 'WestCampusAve' || r.name === 'AxisAve' || r.name === '北环路') {
        const lampY = r.w * 0.5 + 1.8;
        for (let i = 2; i < pts.length - 2; i += 5) {
          const a = pts[i - 1], b = pts[i + 1];
          const dx = b.x - a.x, dz = b.y - a.y, L = Math.hypot(dx, dz) || 1;
          const nx = -dz / L, nz = dx / L;
          for (const s of [-1, 1]) {
            const lx = pts[i].x + nx * lampY * s, lz = pts[i].y + nz * lampY * s;
            if (r.name === 'ForecourtRoad' && Math.abs(lx) < 56) continue; // leave central Zhuoyue vista open
            this.lampSpots.push({ x: lx, z: lz, h: 8.2 });
          }
        }
      }
    });

    // Center lane dashes along all internal roads (skip intersections -> zero cross-road overlap or z-fighting)
    {
      const dashListR = [];
      roadList.forEach((r, idx) => {
        if (r.name === '大学西街') return;
        const asY = 0.012 + idx * 0.0008;
        const curve = new THREE.CatmullRomCurve3(r.pts.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'catmullrom', 0.35);
        const total = curve.getLength();
        for (let s = 8; s < total - 8; s += 13) {
          const u = s / total;
          const pt = curve.getPointAt(u), tg = curve.getTangentAt(u);
          let nearOther = false;
          roadList.forEach((r2, idx2) => {
            if (idx2 === idx || nearOther) return;
            for (let k = 0; k < r2.pts.length - 1; k++) {
              const ax = r2.pts[k][0], az = r2.pts[k][1], bx = r2.pts[k + 1][0], bz = r2.pts[k + 1][1];
              const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
              const t = Math.max(0, Math.min(1, ((pt.x - ax) * dx + (pt.z - az) * dz) / L2));
              if (Math.hypot(pt.x - (ax + dx * t), pt.z - (az + dz * t)) < r2.w * 0.5 + 2.5) { nearOther = true; break; }
            }
          });
          if (!nearOther) dashListR.push({ x: pt.x, z: pt.z, y: asY + 0.006, yaw: Math.atan2(tg.x, tg.z) });
        }
      });
      if (dashListR.length) {
        const dm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.012, 4.2),
          new THREE.MeshBasicMaterial({ color: 0xb4bcc8 }), dashListR.length);
        const dObj = new THREE.Object3D();
        dashListR.forEach((b, i) => {
          dObj.position.set(b.x, b.y, b.z);
          dObj.rotation.set(0, b.yaw, 0);
          dObj.updateMatrix();
          dm.setMatrixAt(i, dObj.matrix);
        });
        dm.instanceMatrix.needsUpdate = true;
        dm.userData.noBake = true;
        this.group.add(dm);
      }
    }

    // 大学西街 urban arterial outside South Gate: lane dashes + street lights along south side & median curbs
    const dx0 = -420, dx1 = 340, dz = 187;
    const dashPos = [];
    for (let x = dx0; x < dx1; x += 11) {
      for (const lz of [dz - 5.5, dz, dz + 5.5]) {
        const w = 0.24, len = 4.2, y = 0.035;
        dashPos.push(x, y, lz - w, x, y, lz + w, x + len, y, lz - w, x, y, lz + w, x + len, y, lz + w, x + len, y, lz - w);
      }
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.Float32BufferAttribute(dashPos, 3));
    dg.computeVertexNormals();
    this._mesh(dg, new THREE.MeshBasicMaterial({ color: 0x8f96a2, side: THREE.DoubleSide }), 0, 0, 0, 0, 0, 0, this.group);

    for (let x = -400; x <= 330; x += 26) {
      this.lampSpots.push({ x, z: dz + 14.5, h: 9.0 });
      if (Math.abs(x + 96) > 30) this.lampSpots.push({ x, z: dz - 14.5, h: 9.0 });
    }
  }

  // ---------------- 西田径场 + 篮球/网球运动区 ----------------
  _buildSportsAndCourts() {
    const M = this._materials;
    const t = NORTH_SITE.track;
    const S = t.halfStraight, Rin = t.innerRadius, trackW = 9.6, Rout = Rin + trackW;
    // Apron
    const apronPts = capsulePoints(t.cx, t.cz, Rout + 3.2, S, 44, 30);
    this._mesh(makeFlatShapeGeo(apronPts, [], 0.008, 0.05), M.asphaltLightMat);
    // Red track + inner turf + lane rings + marked pitch
    this._mesh(makeRingBetweenCurvesGeo(capsulePoints(t.cx, t.cz, Rout, S), capsulePoints(t.cx, t.cz, Rin, S), 0.042), M.trackMat);
    this._mesh(makeFlatShapeGeo(capsulePoints(t.cx, t.cz, Rin, S), [], 0.036, 0.05), M.turfMat);
    for (let l = 1; l <= 7; l++) {
      const rIn = Rout - (trackW * l) / 8;
      this._mesh(makeRingBetweenCurvesGeo(capsulePoints(t.cx, t.cz, rIn + 0.08, S, 36, 24), capsulePoints(t.cx, t.cz, rIn - 0.08, S, 36, 24), 0.052), M.laneLineMat);
    }
    const pitchGeo = new THREE.PlaneGeometry(54, 86);
    pitchGeo.rotateX(-Math.PI / 2);
    this._mesh(pitchGeo, M.pitchMat, t.cx, 0.05, t.cz);
    for (const zOff of [-41, 41]) {
      const gz = t.cz + zOff;
      this._addBox(7.3, 0.12, 0.12, t.cx, 2.44, gz, M.barrierWhiteMat);
      for (const s of [-1, 1]) this._addBox(0.12, 2.5, 0.12, t.cx + s * 3.65, 0.05, gz, M.barrierWhiteMat);
    }
    // West grandstand tiers + white cantilevered canopy roof (satellite west stand)
    const standX = t.cx - Rout - 7.5;
    for (let k = 0; k < 6; k++) {
      this._addBox(2.1, 0.8 * (k + 1), 82, standX - k * 2.0, 0, t.cz, k % 2 === 0 ? M.stoneCream : M.stoneCurb);
    }
    this._addBox(1.2, 9.0, 84, standX - 11.5, 0, t.cz, M.greyAcademicMat, 16, 15.2);
    // Curved membrane canopy as clean single ribbon quad-strip geometry
    const pos = [], idx = [];
    const nx = 12;
    for (let j = 0; j <= 2; j++) {
      const zz = t.cz - 42 + 42 * j;
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const xx = standX - 13 + u * 24;
        const yy = 12.2 + Math.sin(u * Math.PI * 0.88) * 5.2 - u * 1.8;
        pos.push(xx, yy, zz);
      }
    }
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cg.setIndex(idx);
    cg.computeVertexNormals();
    const cm = M.whiteCanopyMat.clone(); cm.side = THREE.DoubleSide;
    this._mesh(cg, cm);
    for (let z = t.cz - 40; z <= t.cz + 40; z += 16) {
      this._addBox(0.55, 15.0, 0.55, standX - 11.8, 0, z, M.steelMat);
    }
    // 4 corner floodlight towers (warm-cool stadium glow)
    for (const [fx, fz] of [[t.cx - 49, t.cz - 86], [t.cx + 49, t.cz - 86], [t.cx - 49, t.cz + 86], [t.cx + 49, t.cz + 86]]) {
      this._addBox(0.85, 30, 0.85, fx, 0, fz, M.steelMat);
      this._addBox(4.8, 1.8, 0.8, fx, 28.6, fz, M.floodHeadMat);
    }
    this.boxBlockers.push({ x0: t.cx - 66, x1: t.cx + 51, z0: t.cz - 94, z1: t.cz + 94 });

    // Basketball courts 2x5 (10 individual courts with real court texture & hoops)
    const ba = NORTH_SITE.basketballArea;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 2; c++) {
        const kx = ba.cx + (c - 0.5) * 21;   // -182.5, -161.5
        const kz = -256 + r * 22;            // -256 .. -168
        const g = new THREE.PlaneGeometry(18.5, 19.5);
        g.rotateX(-Math.PI / 2);
        this._mesh(g, M.courtBasketMat, kx, 0.045, kz);
        // Hoops at north/south short ends (each plane covers 1 court cleanly)
        for (const s of [-1, 1]) {
          const hz = kz + s * 8.4;
          this._addBox(0.18, 3.2, 0.18, kx, 0, hz + s * 0.7, M.steelMat);
          this._addBox(1.8, 1.1, 0.08, kx, 2.65, hz, M.barrierWhiteMat);
        }
      }
    }
    this._addBox(46, 0.05, 116, ba.cx, -0.03, -212, M.asphaltLightMat); // surround apron under courts (top y=0.02 < court 0.045)
    this.boxBlockers.push({ x0: ba.cx - 26, x1: ba.cx + 26, z0: -272, z1: -146 });
    for (const [fx, fz] of [[-196, -266], [-148, -266], [-196, -154], [-148, -154]]) {
      this._addBox(0.36, 17, 0.36, fx, 0, fz, M.steelMat);
      this._addBox(1.8, 0.62, 0.3, fx, 16.35, fz, M.floodHeadMat);
    }

    // Tennis courts from NORTH_SITE (adjusted slightly south to stay off 北环路 asphalt)
    const tennisClusters = [
      { cx: -256, cz: -299, cols: 3, rows: 1, sx: 21, sz: 23 },
      { cx: -202, cz: -296, cols: 1, rows: 2, sx: 21, sz: 23 },
    ];
    for (const tc of tennisClusters) {
      for (let r = 0; r < tc.rows; r++) {
        for (let c = 0; c < tc.cols; c++) {
          const tx = tc.cx + (c - (tc.cols - 1) / 2) * tc.sx;
          const tz = tc.cz + (r - (tc.rows - 1) / 2) * tc.sz;
          const g = new THREE.PlaneGeometry(16.5, 21.5);
          g.rotateX(-Math.PI / 2);
          this._mesh(g, M.courtTennisMat, tx, 0.046, tz);
          // Tennis net (thin light bar + posts)
          this._addBox(12.5, 0.08, 0.08, tx, 1.0, tz, M.barrierWhiteMat);
          for (const s of [-1, 1]) this._addBox(0.1, 1.1, 0.1, tx + s * 6.2, 0, tz, M.steelMat);
        }
      }
      this.boxBlockers.push({ x0: tc.cx - tc.cols * 12, x1: tc.cx + tc.cols * 12, z0: tc.cz - tc.rows * 13, z1: tc.cz + tc.rows * 13 });
    }
  }

  // ---------------- 卫星标定的 54 栋周边配楼（含红顶宿舍与学院楼） ----------------
  _buildSurroundingBuildings() {
    const M = this._materials;
    for (const b of NORTH_SITE.buildings) {
      const [cx, cz, w, d, h, style, ry] = b;
      const rot = ry || 0;
      let wallMat = M.greyAcademicMat;
      if (style === 'redBrick') wallMat = M.redBrickFacadeMat;
      else if (style === 'creamDorm') wallMat = M.creamDormMat;
      else if (style === 'redRoofDorm') wallMat = M.resWallMat;
      else if (style === 'greyFlat') wallMat = M.greyAcademicMat;

      this._addBox(w, h, d, cx, 0, cz, wallMat, 16, 15.2, rot);
      // Stone plinth & cornice parapet
      this._addBox(w + 0.3, 0.7, d + 0.3, cx, 0, cz, M.stoneCurb, 8, 8, rot);
      this._addBox(w + 0.6, 0.55, d + 0.6, cx, h - 0.12, cz, style === 'redRoofDorm' ? M.stoneBeige : M.brickTrimMat, 12, 12, rot);

      if (style === 'redRoofDorm') {
        // Characteristic red pitched roof (triangular prism via two sloped slabs + ridge cap)
        const halfD = d * 0.5 + 0.5, rise = 3.2;
        const slopeLen = Math.hypot(halfD, rise);
        const pitch = Math.atan2(rise, halfD);
        for (const s of [-1, 1]) {
          const offZ = s * halfD * 0.5;
          const ox = Math.cos(rot) * 0 + Math.sin(rot) * offZ;
          const oz = Math.cos(rot) * offZ;
          const m = this._mesh(new THREE.BoxGeometry(w + 1.2, 0.28, slopeLen + 0.4), M.redRoofTileMat, cx + ox, h + rise * 0.5, cz + oz, 0, rot, 0);
          m.rotateX(s * pitch);
        }
        this._addBox(w + 1.4, 0.35, 0.6, cx, h + rise - 0.1, cz, M.stoneCurb, 8, 8, rot);
        // Dormer skylights on both slopes
        const nDorm = Math.max(2, Math.floor(w / 11));
        for (let k = 0; k < nDorm; k++) {
          const lx = -w / 2 + (w * (k + 0.5)) / nDorm;
          for (const s of [-1, 1]) {
            const lz = s * d * 0.28;
            const wx = cx + Math.cos(rot) * lx + Math.sin(rot) * lz;
            const wz = cz - Math.sin(rot) * lx + Math.cos(rot) * lz;
            this._addBox(1.8, 1.4, 2.2, wx, h + 0.6, wz, M.roofMat, 4, 4, rot);
          }
        }
      } else {
        // Flat roof + stair/elevator penthouse + small rooftop units
        this._addBox(w - 1.0, 0.22, d - 1.0, cx, h + 0.38, cz, M.roofMat, 10, 10, rot);
        const pw = Math.min(9, w * 0.24), pd = Math.min(7, d * 0.3);
        const px = cx + Math.cos(rot) * (w * 0.22), pz = cz - Math.sin(rot) * (w * 0.22);
        this._addBox(pw, 2.6, pd, px, h + 0.4, pz, wallMat, 16, 15.2, rot);
      }
      // Entrance canopy on south (+Z local) face
      const ez = d * 0.5 + 1.5;
      const ex = cx + Math.sin(rot) * ez, ezW = cz + Math.cos(rot) * ez;
      this._addBox(Math.min(10, w * 0.4), 0.35, 3.0, ex, 3.6, ezW, M.stoneBeige, 8, 8, rot);

      // Axis-aligned AABB blocker (padding for rotation) for tree & drone collision
      const hw = (Math.abs(w * Math.cos(rot)) + Math.abs(d * Math.sin(rot))) * 0.5 + 2.5;
      const hd = (Math.abs(d * Math.cos(rot)) + Math.abs(w * Math.sin(rot))) * 0.5 + 2.5;
      const maxH = h + (style === 'redRoofDorm' ? 3.5 : 3.2);
      this.boxBlockers.push({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd });
      this._siteBuildingColliders.push({ minX: cx - hw + 2.2, maxX: cx + hw - 2.2, minZ: cz - hd + 2.2, maxZ: cz + hd - 2.2, maxY: maxH });
    }
  }

  // ---------------- 北校区南门（退在大学西街路北校园内缘 z≈171） ----------------
  _buildSouthGate() {
    const M = this._materials;
    const gx = NORTH_SITE.southGate.x, gz = 171;
    // Left & right monumental pier groups flanking central vehicle passage (|x-gx|<10 clear)
    for (const side of [-1, 1]) {
      const px0 = gx + side * 11.2;
      this._addBox(2.4, 11.5, 4.0, px0, 0, gz, M.libStone, 8, 8);
      this._addBox(2.8, 0.5, 4.4, px0, 11.5, gz, M.stoneCream, 8, 8);
      // Lower open colonnade wing with square openings outward (2 square piers + lintel)
      for (let k = 1; k <= 2; k++) {
        const wx = gx + side * (11.2 + k * 4.6);
        this._addBox(1.5, 8.6, 3.2, wx, 0, gz, M.libStone, 8, 8);
      }
      this._addBox(11.5, 2.0, 3.4, gx + side * (11.2 + 6.4), 8.6, gz, M.libStone, 8, 8);
      this._addBox(12.0, 0.4, 3.8, gx + side * (11.2 + 6.4), 10.6, gz, M.stoneCream, 8, 8);
      // Tree & collision boxes for side wings (central gate opening stays open!)
      this.boxBlockers.push({ x0: gx + (side < 0 ? -27 : 9.5), x1: gx + (side < 0 ? -9.5 : 27), z0: gz - 3, z1: gz + 3 });
    }
    // Inscription stone monument wall on east side of gate (x = gx+21, taller solid stone tablet wall)
    const mx = gx + 26.5;
    this._addBox(13.5, 12.8, 3.6, mx, 0, gz, M.libStone, 8, 8);
    this._addBox(14.2, 0.5, 4.0, mx, 12.8, gz, M.stoneCream, 8, 8);

    // Paved granite apron connecting South Gate colonnade to 大学西街 north curb & sidewalk (no grass strip under gate)
    this._addBox(68, 0.045, 21.5, gx, -0.008, 164.75, M.plazaMat, 8, 8);
    this.boxBlockers.push({ x0: gx - 36, x1: gx + 36, z0: 150, z1: 176 });

    // 蒙汉英 gold inscription sign on both faces (+Z toward 大学西街, -Z toward campus)
    const signTex = new THREE.TextureLoader().load('./assets/south-gate-sign-tight.png');
    signTex.colorSpace = THREE.SRGBColorSpace;
    signTex.anisotropy = 8;
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex, emissiveMap: signTex, emissive: new THREE.Color(0xffd27a), emissiveIntensity: 0.86,
      transparent: true, depthWrite: false, alphaTest: 0.04, roughness: 0.5, metalness: 0.25,
    });
    for (const s of [1, -1]) {
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 11.6 / 1.6966), signMat);
      sp.position.set(mx, 7.2, gz + s * 1.84);
      sp.rotation.y = s > 0 ? 0 : Math.PI;
      sp.renderOrder = 2;
      this.group.add(sp);
    }

    this.boxBlockers.push({ x0: mx - 8, x1: mx + 8, z0: gz - 4, z1: gz + 4 });
    // Fly collision boxes leave central vehicle passage |x-gx| < 9.5 passable
    this._gateFlyBoxes = [
      { minX: gx - 26.5, maxX: gx - 9.5, minZ: gz - 2.2, maxZ: gz + 2.2, maxY: 11.8 },
      { minX: gx + 9.5, maxX: gx + 34, minZ: gz - 2.2, maxZ: gz + 2.2, maxY: 13.6 },
    ];
  }

  _buildFlagpoles() {
    const M = this._materials;
    // Four ceremonial flagpoles symmetrically flanking the Zhuoyue central axis (|x|<=20 portico & arch vista completely clear, and clear of AxisAve)
    const fz = -54, xs = [-38, -26, 26, 38];
    const h = 15.5, wFlag = 3.6, hFlag = 2.4;
    for (const x of xs) {
      this._addBox(1.8, 0.55, 1.8, x, 0.03, fz, M.stoneCream);
      this._mesh(new THREE.CylinderGeometry(0.065, 0.15, h, 10), M.steelMat, x, 0.58 + h / 2, fz);
      this._mesh(new THREE.SphereGeometry(0.17, 10, 8), M.goldRingMat, x, 0.58 + h + 0.12, fz);
      const geo = new THREE.PlaneGeometry(wFlag, hFlag, 16, 6);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i) + wFlag * 0.5;
        pos.setZ(i, Math.sin(lx * 1.4) * 0.2 * (lx / wFlag));
      }
      geo.translate(wFlag * 0.5, 0, 0);
      geo.computeVertexNormals();
      const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        map: M.chinaFlagTex, emissiveMap: M.chinaFlagTex, emissive: new THREE.Color(0xffe2c4), emissiveIntensity: 0.48,
        side: THREE.DoubleSide, roughness: 0.72,
      }));
      flag.position.set(x + 0.08, 0.58 + h - hFlag * 0.5 - 0.35, fz);
      this.flagGroup.add(flag);
    }
    // Tree blockers around flag bases (before _buildTreesAndLamps)
    this.boxBlockers.push({ x0: -43, x1: -20, z0: -60, z1: -48 }, { x0: 20, x1: 43, z0: -60, z1: -48 });
  }

  _buildDistantCityAndDaqingshan() {
    const M = this._materials;
    const cityRoofList = [];
    const rand = mulberry32(202707);
    // Surrounding city skyline (lit window blocks, denser toward south & east urban core)
    for (let i = 0; i < 170; i++) {
      const a = (i / 170) * Math.PI * 2;
      const rr = 980 + rand() * 360;
      const x = Math.cos(a) * rr;
      const z = Math.sin(a) * rr;
      if (z < -920) continue; // leave northern mountain horizon clean
      const w = 26 + rand() * 38, d = 24 + rand() * 34, h = 32 + rand() * 85;
      this._addBox(w, h, d, x, -0.5, z, M.farCityLitMat, 24, 36);
      cityRoofList.push({ x, z, w, d, h });
    }
    // One InstancedMesh of solid dark-blue-grey flat roofs so mipmapped window textures never turn roofs into tan slabs
    {
      const roofCapMat = new THREE.MeshStandardMaterial({ color: 0x1a2130, emissive: 0x070b12, emissiveIntensity: 0.35, roughness: 0.95 });
      const rInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), roofCapMat, cityRoofList.length);
      const rm = new THREE.Matrix4();
      cityRoofList.forEach((b, i) => {
        rm.makeScale(b.w + 0.5, 0.9, b.d + 0.5);
        rm.setPosition(b.x, b.h - 0.5 + 0.42, b.z);
        rInst.setMatrixAt(i, rm);
      });
      rInst.instanceMatrix.needsUpdate = true;
      rInst.userData.noBake = true;
      this.group.add(rInst);
    }
    // Daqingshan (大青山) mountain ridge to the north — layered silhouettes with haze gradient
    const makeRidge = (zPos, baseH, peakH, width, colorBot, colorTop, seed) => {
      const segs = 160;
      const rgen = mulberry32(seed);
      const offs = [];
      for (let i = 0; i <= segs; i++) {
        const x = -width / 2 + (width * i) / segs;
        const env = Math.pow(Math.max(0, 1 - Math.abs(x) / (width * 0.56)), 0.5);
        const wave = 0.58 + 0.26 * Math.sin(i * 0.17 + seed) + 0.15 * Math.sin(i * 0.49 + 2) + (rgen() - 0.5) * 0.12;
        const yTop = baseH + peakH * Math.max(0.12, wave * env + 0.14 * env);
        offs.push({ x, yTop });
      }
      const pos = [], col = [], idx = [];
      const cb = new THREE.Color(colorBot), ct = new THREE.Color(colorTop);
      for (let i = 0; i <= segs; i++) {
        const o = offs[i];
        const curveZ = zPos + Math.pow(o.x / (width * 0.5), 2) * 420;
        pos.push(o.x, -6, curveZ, o.x, o.yTop, curveZ - 45);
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
    makeRidge(-2120, 80, 460, 6400, 0x141d2d, 0x2b3c58, 41);
    makeRidge(-1780, 35, 290, 5600, 0x101824, 0x22314a, 93);
  }

  _buildLights() {
    const L = this.lightsGroup;
    L.add(new THREE.AmbientLight(0x2f405e, 0.95));
    L.add(new THREE.HemisphereLight(0x4a699c, 0x2a221a, 1.15));

    const moon = new THREE.DirectionalLight(0x92b8ff, 0.75);
    moon.position.set(-160, 260, 150);
    L.add(moon);

    const addSpot = (x, y, z, tx, ty, tz, color, intensity, angle = 0.68, penumbra = 0.75, distance = 300) => {
      const s = new THREE.SpotLight(color, intensity, distance, angle, penumbra, 0);
      s.position.set(x, y, z);
      s.target.position.set(tx, ty, tz);
      L.add(s); L.add(s.target);
    };
    const addPoint = (x, y, z, color, inten, dist) => {
      const p = new THREE.PointLight(color, inten, dist, 0);
      p.position.set(x, y, z);
      L.add(p);
    };

    // 北卓越楼 warm golden facade wash (warm red brick + cream pilasters stay warm, never neon orange)
    addSpot(-38, 5, -54, -22, 28, -99, 0xffc07c, 2.0, 0.76, 0.75, 250);
    addSpot(0, 5, -50, 0, 30, -99, 0xffcc8e, 2.1, 0.8, 0.75, 260);
    addSpot(38, 5, -54, 22, 28, -99, 0xffc07c, 2.0, 0.76, 0.75, 250);
    addSpot(-46, 4, -58, -36, 24, -99, 0xffbe78, 1.5, 0.72, 0.75, 200);
    addSpot(46, 4, -58, 36, 24, -99, 0xffbe78, 1.5, 0.72, 0.75, 200);
    // Niche warm neutral light on bronze emblem (low grazing so gold relief pops without orange bloom ring)
    addSpot(0, 45.2, -76, 0, 45.1, -98.4, 0xffe8c4, 0.85, 0.24, 0.7, 60);
    // Soft warm light inside deep stone arch vault (recessed, lights soffit & glass mullions without front white flare)
    addPoint(-5.6, 13.5, -92.8, 0xffd29a, 0.28, 20);
    addPoint(5.6, 13.5, -92.8, 0xffd29a, 0.28, 20);
    // Dome accent point lights kept tight around domes
    addPoint(0, 53, -108, 0xffc982, 0.9, 26);
    addPoint(-36.1, 52, -106.5, 0xffc982, 0.65, 22);
    addPoint(36.1, 52, -106.5, 0xffc982, 0.65, 22);

    // 北图书馆 warm wash on stone wings (avoid shooting head-on into green curtain glass to prevent white specular discs)
    addSpot(-132, 4, -256, -120, 17, -284, 0xffd9ad, 2.0, 0.72, 0.78, 130);
    addSpot(-66, 4, -256, -76, 14, -284, 0xffd9ad, 1.3, 0.66, 0.82, 130);
    addSpot(-98, 6, -246, -98, 20, -284, 0xffe2b8, 0.75, 0.78, 0.88, 120);

    // 北文体馆 cool-silver wash & subtle blue-green glass box accent (no hot point lights sitting on roof or inside glass)
    addSpot(-200, 5, -170, -238, 15, -214, 0xdce8ff, 1.05, 0.50, 0.88, 150);
    addSpot(-292, 5, -174, -252, 15, -214, 0xdce8ff, 1.0, 0.50, 0.88, 150);
    addPoint(-184, 7.0, -196, 0x8fd2d4, 0.24, 28);

    // 湖心亭 warm golden interior & bridge lantern glow (concentrated on pavilion columns & roof)
    addPoint(-64, 5.8, -223, 0xffc478, 2.2, 26);
    addPoint(-64, 3.5, -248, 0xffd99a, 0.85, 24);

    // 南门 oblique wash (lights colonnade & sign wall evenly without a white circular hotspot on stone)
    addSpot(-58, 9, 192, -69.5, 7.2, 171, 0xffe6c4, 1.25, 0.85, 0.85, 110);
    addSpot(-120, 7, 188, -112, 7, 171, 0xffe0b8, 1.2, 0.85, 0.85, 100);
    addPoint(-96, 9, 178, 0xffe0b0, 1.0, 55);

    // Sports field floodlights (night sports glow)
    addPoint(NORTH_SITE.track.cx, 34, NORTH_SITE.track.cz, 0xdceeff, 3.0, 230);
    addPoint(NORTH_SITE.track.cx, 26, NORTH_SITE.track.cz - 45, 0xdceeff, 2.0, 160);
    addPoint(-172, 24, -212, 0xdceeff, 2.6, 150);
    addPoint(-230, 18, -296, 0xdceeff, 1.8, 110);

    // Flagpole uplight & forecourt warm pools
    addPoint(0, 7, -34, 0xffd9a8, 0.95, 88);
    addPoint(-26, 10, -40, 0xffc474, 1.5, 95);
    addPoint(26, 10, -40, 0xffc474, 1.5, 95);

    // Dynamic firework flash lights (driven by horizon uFlash uniforms in update)
    this.flashLights = [new THREE.PointLight(0xffd28a, 0, 900, 0), new THREE.PointLight(0xffd28a, 0, 900, 0)];
    this.flashLights[0].position.set(0, 120, -20);
    this.flashLights[1].position.set(30, 110, 0);
    L.add(this.flashLights[0], this.flashLights[1]);
  }

  // ---------------- 树木（空间哈希避让建筑/道路/湖面/中轴）与路灯 InstancedMesh ----------------
  _buildTreesAndLamps() {
    const M = this._materials;
    const rand = mulberry32(20270202);

    const distToSeg = (px, pz, s) => {
      const vx = s.bx - s.ax, vz = s.bz - s.az;
      const wx = px - s.ax, wz = pz - s.az;
      const c1 = vx * wx + vz * wz, c2 = vx * vx + vz * vz;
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
      return false;
    };
    // Expand lake polygon slightly for tree clearance
    const poly = NORTH_SITE.lakePolygon;
    const inLake = (x, z) => pointInPolygon(x, z, poly);
    const isle = NORTH_SITE.island;
    const onIsland = (x, z) => (x > isle.cx - 32 && x < isle.cx + 32 && z > isle.cz - 24 && z < isle.cz + 24);

    // Merge 3 organic icosahedron blobs into one crown geometry
    const blob = (r, ox, oy, oz) => {
      const g = new THREE.IcosahedronGeometry(r, 1);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const s = 0.92 + ((i * 37) % 13) * 0.012;
        pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s, pos.getZ(i) * s);
      }
      g.translate(ox, oy, oz);
      // IcosahedronGeometry is already non-indexed in Three.js; avoid a redundant conversion warning.
      return g.index ? g.toNonIndexed() : g;
    };
    const parts = [blob(3.4, 0, 7.2, 0), blob(2.6, 1.9, 5.9, 1.2), blob(2.5, -1.8, 6.2, -1.1)];
    let totalV = 0;
    for (const g of parts) totalV += g.attributes.position.count;
    const posArr = new Float32Array(totalV * 3);
    let off = 0;
    for (const g of parts) { posArr.set(g.attributes.position.array, off); off += g.attributes.position.array.length; }
    const crownGeo = new THREE.BufferGeometry();
    crownGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    crownGeo.computeVertexNormals();

    const cell = 12;
    const grid = new Map();
    const kOf = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    const spaced = (x, z, minD) => {
      const gx = Math.floor(x / cell), gz = Math.floor(z / cell);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = grid.get(`${gx + dx},${gz + dz}`);
          if (arr) for (const p of arr) if (Math.hypot(p.x - x, p.z - z) < minD) return false;
        }
      }
      return true;
    };
    const pts = [];
    const tryAdd = (x, z, sMin, sMax, minD) => {
      if (!spaced(x, z, minD)) return;
      if (onIsland(x, z) || inBlocker(x, z) || nearRoad(x, z) || inLake(x, z)) return;
      const p = { x, z, s: sMin + rand() * (sMax - sMin), r: rand() * Math.PI * 2 };
      pts.push(p);
      const k = kOf(x, z);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(p);
    };

    // Dense belt around lake banks (between walkOuter & beyond, only outside water & promenade)
    for (let i = 0; i < 650; i++) {
      const x = -175 + rand() * 230, z = -280 + rand() * 165;
      if (inLake(x, z)) continue;
      tryAdd(x, z, 0.95, 1.38, 9.5);
    }
    // Campus-wide scatter across full satellite frame + outer ring
    const target = this.isMobile ? 1600 : 2900;
    let tries = 0;
    while (pts.length < target && tries < target * 9) {
      tries++;
      const x = (rand() - 0.5) * 1060;
      const z = -430 + rand() * 860;
      tryAdd(x, z, 0.85, 1.32, 11.0);
    }

    const crownInst = new THREE.InstancedMesh(crownGeo, M.treeMat, pts.length);
    const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.36, 4.4, 6), M.trunkMat, pts.length);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.r, 0);
      dummy.scale.set(p.s, p.s * (0.9 + (i % 5) * 0.06), p.s);
      dummy.updateMatrix();
      crownInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 2.2 * p.s, p.z);
      dummy.scale.set(p.s, p.s, p.s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      // Natural night green variation
      col.setHSL(0.33 + ((i * 17) % 11) * 0.003, 0.38, 0.18 + ((i * 29) % 7) * 0.015);
      crownInst.setColorAt(i, col);
    }
    crownInst.instanceMatrix.needsUpdate = true;
    trunkInst.instanceMatrix.needsUpdate = true;
    if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
    crownInst.userData.noBake = true;
    trunkInst.userData.noBake = true;
    this.group.add(crownInst, trunkInst);

    // Lamps: slim warm LED fixtures (below bloom threshold -> no white balls) + warm ground light pools
    const lampExcl = [
      { x0: -52, x1: 52, z0: -92, z1: -14 },       // Zhuoyue forecourt square & central axis
      { x0: -296, x1: -180, z0: -292, z1: -176 },  // Gym body, roof & glass box apron (no lamp heads on roof!)
      { x0: -139, x1: -57, z0: -314, z1: -255 },   // Library footprint
      { x0: -132, x1: -60, z0: 155, z1: 176 },     // South Gate colonnade & apron
    ];
    // Use exact 140-point Catmull-Rom water shoreline (this._lakePts) for water & curb clearance checks
    const shoreXY = (this._lakePts && this._lakePts.length > 4) ? this._lakePts.map((p) => [p.x, p.y]) : poly;
    const nearShore = (x, z, margin) => {
      if (pointInPolygon(x, z, shoreXY)) return true;
      for (let i = 0, j = shoreXY.length - 1; i < shoreXY.length; j = i++) {
        const ax = shoreXY[j][0], az = shoreXY[j][1], bx = shoreXY[i][0], bz = shoreXY[i][1];
        const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        if (Math.hypot(x - (ax + t * dx), z - (az + t * dz)) < margin) return true;
      }
      return false;
    };
    const spots = this.lampSpots.filter((s) => Number.isFinite(s.x) && Number.isFinite(s.z) &&
      !lampExcl.some((b) => s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1) &&
      !onIsland(s.x, s.z) && !nearShore(s.x, s.z, 3.2) && !inBlocker(s.x, s.z));
    if (spots.length) {
      const poleGeo = new THREE.CylinderGeometry(0.08, 0.15, 1, 6);
      const headGeo = new THREE.BoxGeometry(1.05, 0.14, 0.42);
      const poleInst = new THREE.InstancedMesh(poleGeo, M.lampPoleDarkMat || (M.lampPoleDarkMat = new THREE.MeshStandardMaterial({ color: 0x353d49, roughness: 0.72, metalness: 0.35 })), spots.length);
      const headInst = new THREE.InstancedMesh(headGeo, M.lampHeadMat, spots.length);
      for (let i = 0; i < spots.length; i++) {
        const s = spots[i], h = s.h || 8.0;
        dummy.position.set(s.x, h * 0.5, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, h, 1);
        dummy.updateMatrix();
        poleInst.setMatrixAt(i, dummy.matrix);
        dummy.position.set(s.x, h + 0.06, s.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);
      }
      poleInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      poleInst.userData.noBake = true;
      headInst.userData.noBake = true;
      this.group.add(poleInst, headInst);

      // Warm radial ground light pools under street lamps (s.h >= 6 only, so lakeside promenade lamps don't cast onto water)
      const stSpots = spots.filter((s) => (s.h || 8) >= 6);
      if (stSpots.length) {
        const cv = document.createElement('canvas');
        cv.width = 128; cv.height = 128;
        const ctx = cv.getContext('2d');
        const grd = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
        grd.addColorStop(0, 'rgba(255,220,165,0.95)');
        grd.addColorStop(0.45, 'rgba(255,196,120,0.42)');
        grd.addColorStop(1, 'rgba(255,180,100,0)');
        ctx.fillStyle = grd; ctx.fillRect(0, 0, 128, 128);
        const gtex = new THREE.CanvasTexture(cv);
        gtex.colorSpace = THREE.SRGBColorSpace;
        const gmat = new THREE.MeshBasicMaterial({
          map: gtex, transparent: true, opacity: 0.09, depthWrite: false,
          blending: THREE.AdditiveBlending, color: 0xffe2c0,
        });
        const poolInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(15, 15), gmat, stSpots.length);
        const qPool = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
        const mPool = new THREE.Matrix4();
        stSpots.forEach((s, i) => {
          mPool.compose(new THREE.Vector3(s.x, 0.095, s.z), qPool, new THREE.Vector3(1, 1, 1));
          poolInst.setMatrixAt(i, mPool);
        });
        poolInst.instanceMatrix.needsUpdate = true;
        poolInst.renderOrder = 1;
        poolInst.userData.noBake = true;
        this.group.add(poolInst);
      }
    }
  }

  _bakeStaticMeshes() {
    this.bakeGroup.updateMatrixWorld(true);
    const buckets = new Map();
    const visit = (obj) => {
      if (!obj.isMesh || obj.isInstancedMesh || obj.userData.noBake || Array.isArray(obj.material)) return;
      const mat = obj.material;
      let b = buckets.get(mat);
      if (!b) { b = { pos: [], norm: [], uv: [], total: 0 }; buckets.set(mat, b); }
      const g = obj.geometry.index ? obj.geometry.toNonIndexed() : obj.geometry.clone();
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
      const nArr = new Float32Array(b.total * 3);
      const uArr = new Float32Array(b.total * 2);
      let o3 = 0, uo = 0;
      for (let i = 0; i < b.pos.length; i++) { pos.set(b.pos[i], o3); o3 += b.pos[i].length; }
      for (const arr of b.norm) { nArr.set(arr, uo); uo += arr.length; }
      uo = 0;
      for (const arr of b.uv) { uArr.set(arr, uo); uo += arr.length; }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nArr, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uArr, 2));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = true;
      this.group.add(mesh);
    }
  }

  _loadLandmarks() {
    const loader = new GLTFLoader();
    const M = this._materials;
    const matMap = new Map();
    const remapMat = (name) => {
      if (matMap.has(name)) return matMap.get(name);
      const base = M[name] || M.brickTrimMat;
      const m = base.clone();
      m.side = THREE.DoubleSide;
      m.name = 'northGlb_' + name;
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

    // 1) 北卓越楼 — refined against public VR scene 11543370 (front colonnade glazing, string courses, return windows)
    const zyP = loader.loadAsync('./assets/models/imu-north-zhuoyue.glb?v=20261231-vr2').then((gltf) => {
      placeGlb(gltf, new THREE.Vector3(0, 0, -99), 0);
      const emb = new THREE.Mesh(new THREE.CircleGeometry(3.18, 64), M.emblemMat);
      emb.position.set(0, 45.1, -99 + 0.63); // 2cm proud of disc front (0.61), inside gold ring inner hole (3.26)
      this.group.add(emb);
      // Square relief inner red-brown cores so upper 3 & lower 3 ornaments read as "浅色方框+深色方芯" (matching user winter close-up)
      const reliefCoreMat = new THREE.MeshStandardMaterial({
        color: 0x5a1b14, emissive: 0x220704, emissiveIntensity: 0.38, roughness: 0.8,
      });
      const addCore = (x, y, z, w, h) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.09), reliefCoreMat);
        m.position.set(x, y, z);
        m.userData.noBake = true;
        this.group.add(m);
      };
      for (const sx of [-2.425, 0, 2.425]) {
        addCore(sx, 50.30, -99 + 0.745, 0.25, 0.23); // upper 3 (z_l 0.5..0.72 -> front -98.28; center -98.255)
        addCore(sx, 40.15, -99 + 2.765, 0.31, 0.27); // lower 3 (z_l 2.50..2.74 -> front -96.26; center -96.235)
      }
      window.__IMU_NORTH_ZHUOYUE_LOADED__ = true;
      window.__IMU_NORTH_ZHUOYUE_REVISION__ = 'vr-11543370-r2';
    }).catch((err) => console.warn('北卓越楼 GLB 加载失败:', err));

    // 2) 北文体馆/体育馆 (user photo 3: octagonal silver roof + skylight array + flared colonnade + blue-green glass box)
    const gymP = loader.loadAsync('./assets/models/imu-north-gym.glb').then((gltf) => {
      const g = NORTH_SITE.gym;
      placeGlb(gltf, new THREE.Vector3(g.cx, 0, g.cz), 0);
      window.__IMU_NORTH_GYM_LOADED__ = true;
    }).catch((err) => console.warn('北文体馆 GLB 加载失败:', err));

    // 3) 北图书馆 — rebuilt from the user's daytime photo: curved west wing, teal curtain and arched entry.
    const libP = loader.loadAsync('./assets/models/imu-north-library.glb?v=20261231-photo1').then((gltf) => {
      const l = NORTH_SITE.library;
      const ry = THREE.MathUtils.degToRad(l.ryDeg);
      placeGlb(gltf, new THREE.Vector3(l.cx, 0, l.cz), ry);
      // The Blender model carries the stone name frieze; this transparent plane supplies
      // sharp Chinese lettering at night without baking a large image into the GLB.
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(7.4, 1.85),
        new THREE.MeshBasicMaterial({ map: makeLibrarySignTexture(), transparent: true, alphaTest: 0.04, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
      );
      const localSign = new THREE.Vector3(-4.05, 9.08, 11.84).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      sign.position.set(l.cx + localSign.x, localSign.y, l.cz + localSign.z);
      sign.rotation.y = ry;
      sign.renderOrder = 3;
      sign.name = 'NorthLibrarySign';
      sign.userData.noBake = true;
      this.group.add(sign);
      window.__IMU_NORTH_LIBRARY_LOADED__ = true;
      window.__IMU_NORTH_LIBRARY_REVISION__ = 'photo-library-r1';
    }).catch((err) => console.warn('北图书馆 GLB 加载失败:', err));

    this._landmarksReady = Promise.all([zyP, gymP, libP]).then(() => {
      this._bakeStaticMeshes();
      this.landmarksLoaded = true;
      window.__IMU_NORTH_LANDMARKS_LOADED__ = true;
    });
  }

  getReflectionSkipObjects() {
    return [this.waterGroup];
  }

  // Ground height under free-flight drone (North Zhuoyue 36-step grand stairs ramp + top landing)
  getGroundHeight(x, z) {
    if (Math.abs(x) <= 10.5 && z >= -94.5 && z <= -81.0) {
      const t = THREE.MathUtils.clamp((-81.0 - z) / 13.5, 0, 1);
      return 5.2 * t;
    }
    if (Math.abs(x) <= 21.5 && z >= -99.5 && z < -94.5) return 5.2;
    return 0;
  }

  getFlyColliders() {
    const fixed = [
      // North Zhuoyue main solid block (stairs & porch stay handled by ground height / open porch)
      { minX: -56.5, maxX: 56.5, minZ: -125.5, maxZ: -98.1, maxY: 50.8 },
      // North Zhuoyue 3 domes above main roof
      { minX: -6.2, maxX: 6.2, minZ: -114.5, maxZ: -101.5, maxY: 57.0 },
      { minX: -41.5, maxX: -30.7, minZ: -112.5, maxZ: -100.5, maxY: 55.5 },
      { minX: 30.7, maxX: 41.5, minZ: -112.5, maxZ: -100.5, maxY: 55.5 },
      // North Zhuoyue side colonnade roofs (thin raised colonnade strips on wings)
      { minX: -55.5, maxX: -21.0, minZ: -101.2, maxZ: -96.8, maxY: 12.8 },
      { minX: 21.0, maxX: 55.5, minZ: -101.2, maxZ: -96.8, maxY: 12.8 },
      // North Gym octagonal body + glass box
      { minX: -289.5, maxX: -200.5, minZ: -283.5, maxZ: -186.0, maxY: 29.2 },
      { minX: -206.0, maxX: -193.5, minZ: -229.0, maxZ: -207.0, maxY: 28.8 },
      // North Library (-3 deg envelope)
      { minX: -136.5, maxX: -59.5, minZ: -306.5, maxZ: -273.5, maxY: 26.5 },
      // Lake island pavilion (protect pavilion columns & roof)
      { minX: -72.5, maxX: -55.5, minZ: -231.5, maxZ: -214.5, maxY: 21.0 },
      // Stadium west stand
      { minX: -425, maxX: -403, minZ: -272, maxZ: -184, maxY: 19 },
    ];
    return fixed.concat(this._siteBuildingColliders, this._gateFlyBoxes || []);
  }

  update(elapsed) {
    for (let i = 0; i < this.flagGroup.children.length; i++) {
      this.flagGroup.children[i].rotation.y = Math.sin(elapsed * 1.9 + i * 0.7) * 0.12;
    }
    const u = this.horizon.uniforms;
    const intensity = u.uFlashIntensity.value;
    const pos = u.uFlashPos.value;
    const col = u.uFlashColor.value;
    const fl0 = this.flashLights[0], fl1 = this.flashLights[1];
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
