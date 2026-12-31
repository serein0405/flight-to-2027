// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027)
// Author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Repo: https://github.com/cccwinp/flight-to-2027
// Non-commercial use only. Keep author attribution & LICENSE notice intact.

import * as THREE from 'three';
import { WATER_Y } from './skyHorizon.js';

// 内蒙古大学南校区 · 卓越楼 & 国旗广场 30.025s FPV 无人机环绕运镜
//   - 地面高度 y = 0，卓越楼在北侧（Z ≈ -95..-125，穹顶最高约 69m），国旗广场 X ∈ [-45,45]、Z ∈ [-82,102]。
//   - 无人机在南侧与东西两侧广场上空平滑环绕（不绕到卓越楼后方、不穿楼），视线始终照顾广场上空烟花与卓越楼。
//   - 所有排程烟花与开场齐射的水平落点均约束在国旗广场正上空（广场上空烟花！），从广场地面发射架升空。

export const LOOP_DURATION = 30.025;
export const VOCAL_SLOWMO_START = 14.28;
export const VOCAL_SLOWMO_END = 15.66;

// Non-uniform Catmull-Rom (Hermite with finite-difference tangents) keyframe track for exact timing.
const CAM_POS_TRACK = [
  { t: 0.00, v: new THREE.Vector3(0, 26, 168) },
  { t: 2.60, v: new THREE.Vector3(38, 34, 152) },
  { t: 4.25, v: new THREE.Vector3(98, 42, 104) },
  { t: 6.60, v: new THREE.Vector3(124, 38, 48) },
  { t: 9.00, v: new THREE.Vector3(116, 44, 18) },
  { t: 11.50, v: new THREE.Vector3(62, 50, 38) },
  { t: 14.28, v: new THREE.Vector3(-14, 44, 112) },
  { t: 16.50, v: new THREE.Vector3(-86, 42, 122) },
  { t: 19.00, v: new THREE.Vector3(-106, 46, 86) },
  { t: 21.80, v: new THREE.Vector3(-64, 34, 142) },
  { t: 24.25, v: new THREE.Vector3(0, 30, 118) },
  { t: 27.60, v: new THREE.Vector3(0, 31, 122) },
  { t: LOOP_DURATION, v: new THREE.Vector3(0, 26, 168) },
];

const CAM_LOOK_TRACK = [
  { t: 0.00, v: new THREE.Vector3(0, 80, -40) },
  { t: 2.60, v: new THREE.Vector3(-4, 82, -40) },
  { t: 4.25, v: new THREE.Vector3(-8, 82, -38) },
  { t: 6.60, v: new THREE.Vector3(-8, 80, -38) },
  { t: 9.00, v: new THREE.Vector3(-8, 82, -40) },
  { t: 11.50, v: new THREE.Vector3(0, 78, -42) },
  { t: 14.28, v: new THREE.Vector3(0, 82, -42) },
  { t: 16.50, v: new THREE.Vector3(0, 82, -40) },
  { t: 19.00, v: new THREE.Vector3(0, 82, -38) },
  { t: 21.80, v: new THREE.Vector3(0, 82, -40) },
  { t: 24.25, v: new THREE.Vector3(0, 100, -34) },
  { t: 27.60, v: new THREE.Vector3(0, 100, -34) },
  { t: LOOP_DURATION, v: new THREE.Vector3(0, 80, -40) },
];

// Wrap-around non-uniform Hermite sampler (smooth velocity across loop boundary too).
function makeTimedTrackSampler(track, period) {
  const n = track.length;
  const tangents = track.map((k, i) => {
    // Periodic neighbors
    let prev = track[i - 1];
    let next = track[i + 1];
    let tPrev = i > 0 ? prev.t : track[n - 2].t - period;
    let tNext = i < n - 1 ? next.t : track[1].t + period;
    if (i === 0) { prev = track[n - 2]; next = track[1]; }
    if (i === n - 1) { prev = track[n - 2]; next = track[1]; tPrev = track[n - 2].t; tNext = track[1].t + period; }
    return next.v.clone().sub(prev.v).divideScalar(Math.max(1e-4, tNext - tPrev));
  });

  return (tSec) => {
    const t = ((tSec % period) + period) % period;
    let i = 0;
    while (i < n - 2 && track[i + 1].t <= t) i++;
    const t0 = track[i].t;
    const t1 = track[i + 1].t;
    const h = Math.max(1e-4, t1 - t0);
    const s = THREE.MathUtils.clamp((t - t0) / h, 0, 1);
    const s2 = s * s;
    const s3 = s2 * s;
    const h00 = 2 * s3 - 3 * s2 + 1;
    const h10 = s3 - 2 * s2 + s;
    const h01 = -2 * s3 + 3 * s2;
    const h11 = s3 - s2;
    const m0 = tangents[i].clone().multiplyScalar(h);
    const m1 = tangents[i + 1].clone().multiplyScalar(h);
    return track[i].v.clone().multiplyScalar(h00)
      .add(m0.multiplyScalar(h10))
      .add(track[i + 1].v.clone().multiplyScalar(h01))
      .add(m1.multiplyScalar(h11));
  };
}

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Smooth bell envelope: 0 outside [a, d], ramps up a->b, holds 1 b->c, ramps down c->d
function bell(t, a, b, c, d) {
  return smoothstep(a, b, t) * (1 - smoothstep(c, d, t));
}

// CAMERA-RELATIVE CHOREOGRAPHED BEAT CUES (`dist`, `lat`, `up` are strictly in the camera's view frame at `beatT`!)
// Guarantees 100% composed, un-clipped framing across EVERY camera angle change + rich finale celebration around `2027`!
const BEAT_CUES = [
  // === ACT 1 (0.0s - 3.4s): LOW-WATER SKYWARD CLIMB — Curated 2-Tone Palette: Imperial Gold + Crimson ===
  { beatT: 0.44, flight: 0.42, dist: 126, lat: -42, up: 12, type: 'chrysanthemum', pal: 'crimsonGold', scale: 1.30, startShift: -14,
    far: { dist: 280, lat: 70, up: 30, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.66 } },
  { beatT: 0.95, flight: 0.56, allowLow: true, dist: 112, lat: -18, up: -30, type: 'peonyRing', pal: 'kamuroGold', scale: 1.24, startShift: -8 },
  { beatT: 1.39, flight: 0.72, isDistant: true, dist: 290, lat: -72, up: 30, type: 'peonyRing', pal: 'kamuroGold', scale: 1.68 },
  { beatT: 2.10, flight: 0.74, dist: 132, lat: 44, up: 10, type: 'strobeWillow', pal: 'kamuroGold', scale: 1.34, heavy: true, punch: 0.72, startShift: 16,
    twinType: 'chrysanthemum', twinPal: 'crimsonGold', twinLat: -44,
    far: { dist: 300, lat: 0, up: 38, type: 'chrysanthemum', pal: 'kamuroGold', scale: 1.72 } },
  { beatT: 2.46, flight: 0.58, allowLow: true, dist: 108, lat: 18, up: -34, type: 'chrysanthemum', pal: 'crimsonGold', scale: 1.26, startShift: 8 },
  // 2.82s: FPV FLIES RIGHT THROUGH THE HEART OF THIS COLOSSAL GOLDEN WILLOW
  { beatT: 2.82, flight: 0.78, dist: 88, lat: 0, up: 4, type: 'flyThroughCrown', pal: 'kamuroGold', scale: 1.48, heavy: true, punch: 0.96, startShift: 0,
    far: { dist: 290, lat: 78, up: 34, type: 'kamuroWillow', pal: 'amberCopper', scale: 1.68 } },

  // === ACT 2 (3.4s - 7.0s): SIDEWAYS HARBOR CRAB-ORBIT — Balanced Left/Right + 2-Tone Harmony (Gold+Cyan -> Gold+Sakura) ===
  { beatT: 3.56, flight: 0.72, isDistant: true, dist: 300, lat: -72, up: 30, type: 'chrysanthemum', pal: 'sapphireCyan', scale: 1.68 },
  // 4.25s: 5-SHELL WATERFRONT FAN WAVE viewed broadside from crab-orbit
  { beatT: 4.25, flight: 0.54, waterfrontWave: true, dist: 152, up: 8, scale: 1.28, heavy: true, punch: 0.94 },
  // Low under-belly golden willow on LEFT side balancing the broadside sweep!
  { beatT: 4.78, flight: 0.60, allowLow: true, dist: 120, lat: -28, up: -36, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.32, startShift: -10 },
  { beatT: 5.20, flight: 0.74, isDistant: true, dist: 305, lat: 76, up: 32, type: 'chrysanthemum', pal: 'sapphireCyan', scale: 1.70 },
  // 5.93s: Symmetrical Left Cyan Spiral + Right Amber Willow (wide breathing room, zero pile-up!)
  { beatT: 5.93, flight: 0.74, dist: 136, lat: -46, up: 12, type: 'spiralGalaxy', pal: 'sapphireCyan', scale: 1.32, heavy: true, punch: 0.78, startShift: -16,
    twinType: 'kamuroWillow', twinPal: 'amberCopper', twinLat: 46,
    far: { dist: 300, lat: 0, up: 36, type: 'chrysanthemum', pal: 'kamuroGold', scale: 1.70 } },
  // Under-belly Sakura ring anchored LEFT so 06.8s stays balanced left-to-right!
  { beatT: 6.28, flight: 0.58, allowLow: true, dist: 116, lat: -52, up: -38, type: 'peonyRing', pal: 'sakuraRose', scale: 1.28, startShift: -12 },
  // 6.63s: Restrained 2-Tone Gold + Sakura Heart symmetry (balanced cleanly across Act 2's crab-orbit!)
  { beatT: 6.63, flight: 0.74, dist: 134, lat: -56, up: 14, type: 'heartBurst', pal: 'sakuraRose', scale: 1.36, heavy: true, punch: 0.84, startShift: -16,
    twinType: 'peonyRing', twinPal: 'kamuroGold', twinLat: 34,
    far: { dist: 310, lat: -12, up: 36, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.70 } },

  // === ACT 3 (7.0s - 10.8s): THRILLING DIVE-SWOOP & LOOK-BACK — Imperial Gold + Diamond White / Crimson ===
  { beatT: 7.36, flight: 0.72, isDistant: true, dist: 295, lat: -72, up: 30, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.66 },
  // 8.06s: FPV DIVES STRAIGHT THROUGH THE CENTER GOLDEN CROWN with symmetrical wings!
  { beatT: 8.06, flight: 0.78, dist: 90, lat: 0, up: 2, type: 'flyThroughCrown', pal: 'kamuroGold', scale: 1.48, heavy: true, punch: 1.06, startShift: 0,
    twinType: 'peonyRing', twinPal: 'sapphireCyan', twinLat: -48,
    thirdType: 'kamuroWillow', thirdPal: 'kamuroGold', thirdLat: 48,
    far: { dist: 310, lat: 72, up: 34, type: 'chrysanthemum', pal: 'titaniumWhite', scale: 1.72 } },
  { beatT: 8.55, flight: 0.60, allowLow: true, dist: 124, lat: -24, up: -40, type: 'chrysanthemum', pal: 'kamuroGold', scale: 1.32, startShift: -8 },
  { beatT: 9.02, flight: 0.74, isDistant: true, dist: 295, lat: -72, up: 32, type: 'chrysanthemum', pal: 'titaniumWhite', scale: 1.68 },
  { beatT: 9.73, flight: 0.74, dist: 136, lat: 44, up: 12, type: 'chrysanthemum', pal: 'titaniumWhite', scale: 1.36, heavy: true, punch: 0.82, startShift: 14,
    twinType: 'kamuroWillow', twinPal: 'crimsonGold', twinLat: -44 },
  // 10.45s: Grand Symmetrical Trio framing the climb-out!
  { beatT: 10.45, flight: 0.78, dist: 134, lat: 0, up: 10, type: 'chrysanthemum', pal: 'titaniumWhite', scale: 1.44, heavy: true, punch: 1.06, startShift: 0,
    twinType: 'heartBurst', twinPal: 'sakuraRose', twinLat: -50,
    thirdType: 'kamuroWillow', thirdPal: 'kamuroGold', thirdLat: 50,
    far: { dist: 315, lat: -74, up: 36, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.74 } },

  // === ACT 4 (10.8s - 15.7s): HIGH PANORAMIC HARBOR OVERLOOK -> VOCAL SLOW-MO — Gold + Ice Cyan ===
  { beatT: 11.15, flight: 0.64, allowLow: true, dist: 132, lat: -22, up: -54, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.46, startShift: -8 },
  { beatT: 11.87, flight: 0.76, dist: 138, lat: 46, up: 6, type: 'peonyRing', pal: 'sapphireCyan', scale: 1.38, heavy: true, punch: 0.90, startShift: 14,
    twinType: 'strobeWillow', twinPal: 'kamuroGold', twinLat: -46,
    far: { dist: 305, lat: 0, up: 28, type: 'chrysanthemum', pal: 'sapphireCyan', scale: 1.72 } },
  { beatT: 12.58, flight: 0.72, dist: 136, lat: -46, up: 6, type: 'kamuroWillow', pal: 'amberCopper', scale: 1.38, heavy: true, punch: 0.86, startShift: -14,
    twinType: 'heartBurst', twinPal: 'sakuraRose', twinLat: 46 },
  { beatT: 13.18, flight: 0.64, allowLow: true, dist: 128, lat: 22, up: -50, type: 'peonyRing', pal: 'sapphireCyan', scale: 1.42, startShift: 8 },
  // 13.78s: Emotional crest leading smoothly into 14.28s-15.66s Vocal Slow-Mo float!
  { beatT: 13.78, flight: 0.74, dist: 94, lat: 0, up: 3, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.48, heavy: true, punch: 0.96, startShift: 0,
    twinType: 'heartBurst', twinPal: 'sakuraRose', twinLat: -46,
    far: { dist: 300, lat: 72, up: 30, type: 'chrysanthemum', pal: 'kamuroGold', scale: 1.70 } },

  // === PHOTO MONTAGE AMBIENT FLANKING FIREWORKS (15.71s - 24.29s) ===
  // Continuously blooms bright colorful fireworks left, right, above & below the softly feathered gold-rimmed frame
  // so photos feel suspended right INSIDE the live New Year's fireworks festival (NO punch shake during montage)!
  { beatT: 15.71, flight: 0.68, dist: 162, lat: -68, up: 12, type: 'kamuroWillow', pal: 'kamuroGold', scale: 1.56, startShift: -18,
    twinType: 'heartBurst', twinPal: 'sakuraRose', twinLat: 68 },
  { beatT: 16.66, flight: 0.68, dist: 170, lat: 74, up: 22, type: 'chrysanthemum', pal: 'crimsonGold', scale: 1.48, startShift: 18,
    twinType: 'peonyRing', twinPal: 'sapphireCyan', twinLat: -72 },
  { beatT: 17.62, flight: 0.72, dist: 172, lat: 70, up: 14, type: 'peonyRing', pal: 'sapphireCyan', scale: 1.56, startShift: 18,
    twinType: 'chrysanthemum', twinPal: 'emeraldGold', twinLat: -70 },
  { beatT: 18.57, flight: 0.70, dist: 168, lat: -74, up: 20, type: 'kamuroWillow', pal: 'amberCopper', scale: 1.52, startShift: -18,
    twinType: 'heartBurst', twinPal: 'sakuraRose', twinLat: 74 },
  // I + HEART + IMU (19.70s 专属绽放窗口：让出干净夜空给 I❤IMU 完整悬停展示，随后自然消散衔接 2027)
  { beatT: 19.70, flight: 0.88, imuClimax: true },

  // === ACT 5 (24.29s - 30.025s): BOLD HEITI `2027` + FULL-SCREEN JAPANESE SHAKU-DAMA (假消散 -> 满屏金雨二次点亮整个天空!) ===
  // Beat #50 (24.29s): 4 blazing curved golden-white beams climb from the bay waterline -> Beat #52 (`25.24s`) BOLD `2027`!
  { beatT: 25.20, flight: 0.91, launch4Beams2027: true },
  { beatT: 25.24, flight: 0.0, beat2027PunchOnly: true, heavy: true, punch: 1.15 },

  // 25.60s: COLOSSAL Stage-1 Shaku-dama (`dist = 185u, scale = 1.78`) expands slowly & dims (`26.6–27.08s`),
  // THEN ON BEAT #56 (`27.14s` HUGE KICK!), 96 (mobile 56) HUGE FULL-SCREEN JITTERED CLUSTERS + 12,500 CRACKLE CLOUD
  // ERUPT SIMULTANEOUSLY EDGE-TO-EDGE IN BREATHTAKING ROMANTIC LIQUID GOLD (ZERO visible grid, ZERO whiteout over `2027`!)
  // 25.60s: Stage-1 Shaku-dama (`dist = 184, scale = 1.48`) cleanly BEHIND `2027` (`dist = 118`),
  // gathering ALL secondary golden rain tightly INSIDE both portrait phone & 16:9/4K viewports!
  { beatT: 25.60, flight: 0.72, finaleShaku: true, dist: 184, lat: 0, up: 6, scale: 1.48 },
  { beatT: 27.14, flight: 0.0, beat2027PunchOnly: true, heavy: true, punch: 1.15 },
];

const RANDOM_TYPES = ['chrysanthemum', 'kamuroWillow', 'strobeWillow', 'peonyRing', 'heartBurst', 'spiralGalaxy', 'flyThroughCrown'];
const RANDOM_PALS = ['kamuroGold', 'crimsonGold', 'titaniumWhite', 'sakuraRose', 'sapphireCyan', 'amethystGold', 'emeraldGold', 'amberCopper'];

export class FPVDroneDirector {
  constructor(camera, pyro, onBeatHit) {
    this.camera = camera;
    this.pyro = pyro;
    this.onBeatHit = onBeatHit || (() => {});
    this._samplePos = makeTimedTrackSampler(CAM_POS_TRACK, LOOP_DURATION);
    this._sampleLook = makeTimedTrackSampler(CAM_LOOK_TRACK, LOOP_DURATION);

    this.mode = 'auto';
    this.campusId = 'south';
    this.flyColliders = [];
    this.groundHeightFn = null;
    this.maxRadius = 560;
    this.loopTime = 0;
    this.prevLoopTime = 0;
    this.inVocalSlowMo = false;

    this.curPos = this._samplePos(0);
    this.curLook = this._sampleLook(0);
    this.curRoll = 0;
    this.curFov = 78;

    this.lookYawOffset = 0;
    this.targetLookYawOffset = 0;
    this.lookPitchOffset = 0;
    this.targetLookPitchOffset = 0;

    this.freeYaw = 0;
    this.freePitch = 0.12;
    this.freeSpeed = 44;
    this.freeVel = new THREE.Vector3();
    this.keys = {
      w: false, a: false, s: false, d: false,
      up: false, down: false,
      yawL: false, yawR: false, pitchU: false, pitchD: false,
    };
    this._fwdH = new THREE.Vector3();
    this._rightH = new THREE.Vector3();
    this._targetVel = new THREE.Vector3();
    this.manualIMUTimer = 0;
    this.ambientMuteTimer = 0;

    this.shake = 0;
    this.fovKick = 0;
    this.rollKick = 0;
    this.beatFlash = 0;
    this._rollKickSign = 1;

    this.steerX = 0;
    this.steerY = 0;
    this.targetSteerX = 0;
    this.targetSteerY = 0;

    this.cues = BEAT_CUES.map((c) => ({
      ...c,
      launchT: Math.max(0.0, c.beatT - (c.flight || 0)),
    }));
    this.firedInCycle = new Set();
    this.finaleAnchor = null;
    this.finaleBasis = null; // Stores exact level right/up/fwd basis of `2027` for symmetrical flanking fireworks!
    this.manual2027Timer = 0;

    this._p = new THREE.Vector3();
    this._pNext = new THREE.Vector3();
    this._tan = new THREE.Vector3();
    this._tanAhead = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._mat = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
  }

  // =========================================================================
  // DETERMINISTIC CAMPUS ORBIT CAMERA CHOREOGRAPHY AT ANY TIMESTAMP `tSec`
  // =========================================================================
  getChoreographedPoseAt(tSec) {
    const t = ((tSec % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION;
    const isFinale = t >= 24.25;

    const pos = this._samplePos(t);
    const lookTarget = this._sampleLook(t);

    // Gentle lateral/pitch choreography cues for dynamic FPV feel (small so 卓越楼 stays well framed)
    const act2 = bell(t, 2.9, 4.1, 6.0, 7.2);
    const act3 = bell(t, 7.4, 8.3, 9.4, 10.6);
    const act4 = bell(t, 11.0, 12.4, 13.6, 14.6);

    const choreoYaw = isFinale ? 0 : act2 * -0.08 + act3 * 0.09 + act4 * -0.06;
    const choreoPitch = isFinale ? 0 : bell(t, -0.2, 0.5, 1.6, 2.8) * 0.05 - act4 * 0.04;

    const baseFwd = lookTarget.clone().sub(pos).normalize();
    const gazeFwd = baseFwd.clone().applyAxisAngle(this._up, choreoYaw);
    const gazeRight = new THREE.Vector3().crossVectors(gazeFwd, this._up).normalize();
    gazeFwd.applyAxisAngle(gazeRight, choreoPitch).normalize();
    const gazeUp = new THREE.Vector3().crossVectors(gazeRight, gazeFwd).normalize();
    const baseRight = new THREE.Vector3().crossVectors(baseFwd, this._up).normalize();
    const baseUp = new THREE.Vector3().crossVectors(baseRight, baseFwd).normalize();

    const choreoRoll = isFinale
      ? 0
      : THREE.MathUtils.clamp(act2 * -0.09 + act3 * 0.11 + Math.sin(t * 0.65) * 0.025, -0.15, 0.15);

    const baseFov = isFinale ? 80 : 77 + act3 * 3.0 - act4 * 2.0;

    return { pos, gazeFwd, gazeRight, gazeUp, choreoRoll, baseFov, baseRight, baseUp, lookTarget };
  }

  // Compute a firework detonation point STRICTLY above 国旗广场 (plaza footprint) and inside the camera frame.
  // Returns a Vector3 with horizontal (x, z) inside X ∈ [-50,50], Z ∈ [-56,34], altitude y ≥ minAlt,
  // and placed at a comfortable elevation angle from the choreographed camera pose.
  _plazaBurstPos(pose, { lat = 0, distBias = 0, elevDeg = 24, minAlt = 92, zBias = 0 } = {}) {
    const cam = pose.pos;
    // Horizontal direction from camera toward heart of the plaza (0, -12)
    let hx = 0 - cam.x;
    let hz = -12 - cam.z;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl;
    hz /= hl;
    // Camera-frame horizontal right perpendicular to (hx, 0, hz)
    const rx = -hz;
    const rz = hx;

    const dHoriz = THREE.MathUtils.clamp(hl + distBias, 88, 245);
    let px = cam.x + hx * dHoriz + rx * lat;
    let pz = cam.z + hz * dHoriz + rz * lat + zBias;

    // Strict plaza airspace footprint (directly above 国旗广场, never inside 卓越楼!)
    px = THREE.MathUtils.clamp(px, -50, 50);
    pz = THREE.MathUtils.clamp(Math.min(pz, cam.z - 52), -56, 34);

    const hRange = Math.max(40, Math.hypot(px - cam.x, pz - cam.z));
    let py = cam.y + hRange * Math.tan(THREE.MathUtils.degToRad(elevDeg));
    py = Math.max(py, minAlt);

    // Convert horizontal offset into camera-right projection used for curveArcX etc.
    return new THREE.Vector3(px, py, pz);
  }

  _makeLaunchFromSquare(pos, extraZ = 12) {
    // Launch pad position on the square itself (granite surface, south of 卓越楼 colonnade).
    const startPos = new THREE.Vector3(
      THREE.MathUtils.clamp(pos.x * 0.72, -38, 38),
      WATER_Y + 4,
      THREE.MathUtils.clamp(pos.z + extraZ, -58, 74)
    );
    return startPos;
  }

  setMode(newMode) {
    if (newMode === this.mode) return;
    this.mode = newMode;
    if (newMode === 'free') {
      const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.freeYaw = euler.y;
      this.freePitch = THREE.MathUtils.clamp(euler.x, -0.75, 0.75);
      this.curPos.copy(this.camera.position);
      this.freeVel.set(0, 0, 0);
      for (const k of Object.keys(this.keys)) this.keys[k] = false;
    }
  }

  // Configure active campus collision volumes & ground-height ramp; optionally snap free-flight position
  configureCampus({ campusId = 'south', flyColliders = [], groundHeightFn = null, maxRadius = 560 } = {}) {
    const changed = this.campusId !== campusId;
    this.campusId = campusId;
    this.flyColliders = flyColliders || [];
    this.groundHeightFn = groundHeightFn;
    this.maxRadius = maxRadius;
    if (changed) {
      this.freeVel.set(0, 0, 0);
      this.shake = 0;
    }
  }

  teleportFree(x, y, z, yaw = 0, pitch = 0) {
    this.curPos.set(x, y, z);
    this.freeYaw = yaw;
    this.freePitch = pitch;
    this.curRoll = 0;
    this.freeVel.set(0, 0, 0);
    this.steerX = 0; this.steerY = 0;
    this.targetSteerX = 0; this.targetSteerY = 0;
    for (const k of Object.keys(this.keys)) this.keys[k] = false;
    this._q.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    this.camera.position.copy(this.curPos);
    this.camera.quaternion.copy(this._q);
  }

  // Snap cruise camera immediately onto current loopTime pose without re-firing beat cues
  snapAutoPose(elapsed = 0) {
    this.steerX = 0; this.steerY = 0;
    this.targetSteerX = 0; this.targetSteerY = 0;
    this.update(elapsed, 0.016, 1.0, false, false, null, true, true);
  }

  seedOpeningVolley() {
    // Opening volley bursts directly over 国旗广场 on load (immediate campus + fireworks impression)
    const pFar = new THREE.Vector3(32, 126, -34);
    this.pyro.detonate(pFar, 'chrysanthemum', 1.62, 'crimsonGold', null, true);

    const pMid = new THREE.Vector3(-6, 108, -6);
    this.pyro.detonate(pMid, 'kamuroWillow', 1.34, 'kamuroGold');

    const pRise = new THREE.Vector3(-30, 116, 12);
    const s1 = new THREE.Vector3(-22, WATER_Y + 4, 22);
    this.pyro.launchRocket(pRise, { startPos: s1, type: 'peonyRing', palette: 'sapphireCyan', scale: 1.32, flightTime: 0.60 });
  }

  setSteer(nx, ny) {
    this.targetSteerX = THREE.MathUtils.clamp(nx, -1, 1);
    this.targetSteerY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  addLookAroundDelta(dx, dy) {
    if (this.mode === 'free') {
      // Drone mouse-look: drag to yaw/pitch smoothly, horizon kept level
      this.freeYaw -= dx * 2.6;
      this.freePitch = THREE.MathUtils.clamp(this.freePitch - dy * 1.55, -1.2, 1.2);
      return;
    }
    this.targetLookYawOffset = THREE.MathUtils.clamp(this.targetLookYawOffset - dx * 2.6, -2.85, 2.85);
    this.targetLookPitchOffset = THREE.MathUtils.clamp(this.targetLookPitchOffset - dy * 1.4, -0.75, 0.85);
  }

  resetLookAround() {
    if (this.mode === 'free') {
      // Double-click levels the drone's horizon pitch without resetting heading
      this.freePitch = 0.08;
      return;
    }
    this.targetLookYawOffset = 0;
    this.targetLookPitchOffset = 0;
  }

  setKey(key, down) {
    const k = String(key).toLowerCase();
    if (k in this.keys) this.keys[k] = down;
  }

  addShake(amount) {
    this.shake = Math.min(1.85, this.shake + amount);
  }

  triggerBeatPunch(strength = 1.0) {
    this.fovKick = Math.min(8.5, this.fovKick + 4.8 * strength);
    this.shake = Math.min(1.65, this.shake + 0.52 * strength);
    this.beatFlash = Math.min(1.0, Math.max(this.beatFlash, 0.78 * strength));
    this._rollKickSign *= -1;
    this.rollKick = THREE.MathUtils.clamp(this.rollKick + this._rollKickSign * 0.085 * strength, -0.15, 0.15);
    this.onBeatHit(strength);
  }

  fireAhead(ndcX = 0, ndcY = 0, instant = false, forcedType = null, forcedPal = null) {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const target = ray.ray.origin.clone().addScaledVector(ray.ray.direction, 130 + Math.random() * 24);
    // Keep user-triggered bursts in the sky above the campus (never inside buildings or below ground)
    target.x = THREE.MathUtils.clamp(target.x, -95, 95);
    target.z = THREE.MathUtils.clamp(target.z, -68, 80);
    target.y = THREE.MathUtils.clamp(target.y, 88, 175);
    const type = forcedType || RANDOM_TYPES[Math.floor(Math.random() * RANDOM_TYPES.length)];
    const pal = forcedPal || RANDOM_PALS[Math.floor(Math.random() * RANDOM_PALS.length)];
    if (instant) {
      this.pyro.detonate(target, type, 1.38, pal, this.camera.quaternion.clone());
      this.triggerBeatPunch(0.55);
    } else {
      const startPos = this._makeLaunchFromSquare(target, 10);
      this.pyro.launchRocket(target, {
        startPos,
        type,
        scale: 1.40,
        palette: pal,
        flightTime: 0.48,
        facingQuat: this.camera.quaternion.clone(),
        onDetonate: () => this.triggerBeatPunch(0.50),
      });
    }
  }

  // 👌 Pinch Rapid-Fire Volley (连射): launches 4 rhythmic multi-color waterline rockets arcing around target!
  fireRapidBurst(ndcX = 0, ndcY = 0) {
    const offsets = [
      [0, 0.02],
      [-0.22, 0.10],
      [0.22, 0.08],
      [0.0, 0.16],
    ];
    const types = ['chrysanthemum', 'heartBurst', 'peonyRing', 'kamuroWillow'];
    const pals = ['kamuroGold', 'sakuraRose', 'sapphireCyan', 'crimsonGold'];
    offsets.forEach(([ox, oy], idx) => {
      setTimeout(() => {
        const tx = THREE.MathUtils.clamp(ndcX + ox, -0.82, 0.82);
        const ty = THREE.MathUtils.clamp(ndcY + oy, -0.55, 0.72);
        this.fireAhead(tx, ty, false, types[idx], pals[idx]);
      }, idx * 125);
    });
  }

  fireWaterfrontWave() {
    if (this.mode === 'free') {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize();
      const center = this.camera.position.clone().addScaledVector(forward, 145);
      center.y = Math.max(center.y, 105);
      this.pyro.launchWaterfrontWave(center, right, 1.24);
    } else {
      // Fan of 5 shells blooming in a row directly above 国旗广场
      const center = new THREE.Vector3(0, 116, -8);
      this.pyro.launchWaterfrontWave(center, new THREE.Vector3(1, 0, 0), 1.24);
    }
    this.triggerBeatPunch(0.75);
  }

  // BOLD HEITI `2027` CLIMAX:
  // In auto cruise, blooms directly over 国旗广场 above 卓越楼's three domes, level & upright,
  // ~70% of viewport width, with plaza & warm-lit red-brick facade framed cleanly below.
  launch2027Climax(flightTime = 0.91, isManual = false) {
    const origin = this.camera.position.clone();
    let center, horizFwd, adaptiveScale;

    if (!isManual) {
      // Directly above 国旗广场, centered on 卓越楼's axis, high above the three domes so digits never overlap roofs.
      center = new THREE.Vector3(0, 128, -34);
      horizFwd = new THREE.Vector3(center.x - origin.x, 0, center.z - origin.z).normalize();
      const dist = origin.distanceTo(center);
      const vFovRad = THREE.MathUtils.degToRad(80);
      const visH = 2 * dist * Math.tan(vFovRad * 0.5);
      const visW = visH * Math.max(0.42, this.camera.aspect);
      // True outer glyph span ≈ 102u wide, height ≈ 29u
      const scaleByW = (visW * 0.44) / 102.0;
      const scaleByH = (visH * 0.17) / 29.0;
      adaptiveScale = THREE.MathUtils.clamp(Math.min(scaleByW, scaleByH), 0.7, 2.35);
    } else {
      const rawFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      horizFwd = new THREE.Vector3(rawFwd.x, 0, rawFwd.z);
      if (horizFwd.lengthSq() < 0.001) horizFwd.set(0, 0, -1);
      horizFwd.normalize();
      const dist = 125;
      center = origin.clone().addScaledVector(horizFwd, dist);
      center.y = Math.max(origin.y + 50, 92);
      const vFovRad = THREE.MathUtils.degToRad(78);
      const visH = 2 * origin.distanceTo(center) * Math.tan(vFovRad * 0.5);
      const visW = visH * Math.max(0.42, this.camera.aspect);
      const scaleByW = (visW * 0.70) / 107.0;
      const scaleByH = (visH * 0.24) / 29.0;
      adaptiveScale = THREE.MathUtils.clamp(Math.min(scaleByW, scaleByH), 0.50, 1.65);
    }

    const horizRight = new THREE.Vector3().crossVectors(horizFwd, this._up).normalize();
    this.finaleAnchor = center.clone();
    this.finaleBasis = { origin, fwd: horizFwd.clone(), right: horizRight.clone(), up: this._up.clone(), center: center.clone() };
    if (isManual) this.manual2027Timer = 5.2;

    // Level horizontal basis so digits stand upright facing camera (up = world Y, never vertical-singularity lookAt)
    const levelEye = new THREE.Vector3(origin.x, center.y, origin.z);
    const levelLook = new THREE.Matrix4().lookAt(levelEye, center, this._up);
    const levelQuat = new THREE.Quaternion().setFromRotationMatrix(levelLook);
    this.pyro.launch2027FourBeams(center, levelQuat, adaptiveScale, flightTime);
  }

  // I ❤ IMU CLIMAX:
  // Five gold/rose shells bloom into `I` + `❤` + `IMU` above 国旗广场 (or directly ahead of free-flight camera).
  launchIMUClimax(flightTime = 0.88, isManual = false) {
    const origin = this.camera.position.clone();
    const span = this.pyro.imuGlyphSpan || { w: 142, h: 30 };
    let center;
    const vFovRad = THREE.MathUtils.degToRad(80);
    let dist;

    if (!isManual) {
      // Directly above 国旗广场, high above 卓越楼's three domes so the formation never overlaps roofs
      center = new THREE.Vector3(0, 116, -28);
      dist = origin.distanceTo(center);
    } else {
      const rawFwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      const horizFwd = new THREE.Vector3(rawFwd.x, 0, rawFwd.z);
      if (horizFwd.lengthSq() < 0.001) horizFwd.set(0, 0, -1);
      horizFwd.normalize();
      dist = 185;
      center = origin.clone().addScaledVector(horizFwd, dist);
      center.y = Math.max(origin.y + 42, 106);
      this.manualIMUTimer = 5.4;
      // Give I❤IMU ~4.8s of clean airspace (ambient non-2027 cues pause briefly so heart & letters stay crisp)
      this.ambientMuteTimer = 4.8;
      // Clear ordinary in-flight rockets & queued secondary sub-bursts so none burst over I❤IMU
      this.pyro.rockets = this.pyro.rockets.filter((rk) => (isManual ? rk.digitIndex >= 0 : (rk.glyphIndex >= 0 || rk.digitIndex >= 0)));
      this.pyro.subBursts.length = 0;
    }

    const levelEye = new THREE.Vector3(origin.x, center.y, origin.z);
    const levelQuat = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().lookAt(levelEye, center, this._up)
    );

    const visH = 2 * dist * Math.tan(vFovRad * 0.5);
    const visW = visH * Math.max(0.42, this.camera.aspect);
    const scaleByW = (visW * (isManual ? 0.42 : 0.40)) / span.w;
    const scaleByH = (visH * (isManual ? 0.23 : 0.22)) / span.h;
    const adaptiveScale = THREE.MathUtils.clamp(Math.min(scaleByW, scaleByH), 0.55, isManual ? 1.65 : 1.75);

    this.pyro.launchIMUBeams(center, levelQuat, adaptiveScale, flightTime, () => this.triggerBeatPunch(0.42));
  }

  _launchCue(c, customFlight = null) {
    const flight = customFlight !== null ? customFlight : c.flight;

    if (c.imuClimax) {
      this.launchIMUClimax(flight || 0.88, false);
      return;
    }
    if (this.ambientMuteTimer > 0 && !c.launch4Beams2027 && !c.beat2027PunchOnly && !c.finaleShaku) {
      return;
    }
    if (c.launch4Beams2027) {
      this.launch2027Climax(flight || 0.91, false);
      return;
    }
    if (c.beat2027PunchOnly) {
      this.triggerBeatPunch(c.punch || 1.15);
      return;
    }

    const onBeatDetonate = c.heavy ? () => this.triggerBeatPunch(c.punch || 0.85) : null;

    // JAPANESE SHAKU-DAMA (满屏尺玉二次点亮) blooming right behind `2027` above 国旗广场
    if (c.finaleShaku) {
      const b = this.finaleBasis || {
        origin: this.camera.position.clone(),
        fwd: new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        right: new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        up: this._up.clone(),
        center: new THREE.Vector3(0, 124, -22),
      };
      const anchor = b.center || new THREE.Vector3(0, 128, -34);
      const pos = anchor
        .clone()
        .addScaledVector(b.fwd, 58)
        .add(new THREE.Vector3(0, 0, 0));
      const facing = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(b.origin, pos, this._up)
      );
      const startPos = new THREE.Vector3(pos.x * 0.8, WATER_Y + 4, pos.z);
      this.pyro.launchRocket(pos, {
        startPos,
        type: 'shakuDama',
        scale: (c.scale || 1.38) * 0.85,
        palette: 'kamuroGold',
        flightTime: flight || 0.72,
        facingQuat: facing,
        onDetonate: onBeatDetonate,
      });
      return;
    }

    // CELEBRATORY FINALE FIREWORKS AROUND `2027` (Left Flank + Right Mirror Flank + Distant Skyline Center!)
    if (c.finaleFlank) {
      const b = this.finaleBasis || {
        origin: this.camera.position.clone(),
        fwd: new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        right: new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).setY(0).normalize(),
        up: this._up.clone(),
      };
      const facing = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(b.origin, b.origin.clone().addScaledVector(b.fwd, 180), this._up)
      );

      const spawnFlank = (dist, lat, up, type, pal, scale, fDelay = 0, isDist = false, cb = null) => {
        const pos = b.origin
          .clone()
          .addScaledVector(b.fwd, dist)
          .addScaledVector(b.right, lat)
          .add(new THREE.Vector3(0, up + 26, 0));
        pos.y = Math.max(pos.y, -28);
        const startPos = pos.clone();
        startPos.y = WATER_Y + 4;
        startPos.addScaledVector(b.right, lat * 0.14);
        this.pyro.launchRocket(pos, {
          startPos,
          type,
          scale,
          palette: pal,
          flightTime: Math.max(0.15, (flight || 0.72) + fDelay),
          isDistant: isDist,
          facingQuat: facing.clone(),
          curveArcX: lat * 0.08,
          onDetonate: cb,
        });
      };

      const aspectSpan = THREE.MathUtils.clamp(this.camera.aspect, 0.90, 1.45);
      const flankLat = (c.lat || -94) * aspectSpan;
      spawnFlank(c.dist || 240, flankLat, c.up || 30, c.type || 'chrysanthemum', c.pal || 'kamuroGold', c.scale || 1.28, 0, true, onBeatDetonate);
      if (c.mirrorLat !== undefined) {
        spawnFlank(c.dist || 240, c.mirrorLat * aspectSpan, (c.up || 30) + 2, c.mirrorType || c.type || 'chrysanthemum', c.mirrorPal || 'titaniumWhite', c.scale || 1.28, 0.04, true, null);
      }
      if (c.centerFar) {
        spawnFlank(
          c.centerFar.dist || 305,
          c.centerFar.lat || 0,
          c.centerFar.up !== undefined ? c.centerFar.up : -16,
          c.centerFar.type || 'chrysanthemum',
          c.centerFar.pal || 'kamuroGold',
          c.centerFar.scale || 1.15,
          0.06,
          true,
          null
        );
      }
      return;
    }

    if (this.mode === 'free') {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();
      const pos = this.camera.position.clone().addScaledVector(forward, c.dist || 128).addScaledVector(right, c.lat || 0).addScaledVector(up, c.up || 10);
      pos.y = Math.max(pos.y, 38);
      const startPos = this._makeLaunchFromSquare(pos, 6);
      if (c.waterfrontWave) {
        this.pyro.launchWaterfrontWave(pos, new THREE.Vector3(1, 0, 0), c.scale || 1.24);
      } else {
        this.pyro.launchRocket(pos, {
          startPos,
          type: c.type || 'chrysanthemum',
          scale: c.scale || 1.38,
          palette: c.pal || 'kamuroGold',
          flightTime: flight || 0.74,
          isDistant: !!c.isDistant,
          facingQuat: this.camera.quaternion.clone(),
          onDetonate: onBeatDetonate,
        });
      }
      return;
    }

    // AUTO CRUISE: every scheduled firework bursts directly above 国旗广场 (广场正上空),
    // composed inside the choreographed camera view at `c.beatT`, and launched from square racks.
    const pose = this.getChoreographedPoseAt(c.beatT);
    const mkFacing = (p) =>
      new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pose.pos, p, this._up));

    if (c.isDistant) {
      const farPos = this._plazaBurstPos(pose, {
        lat: THREE.MathUtils.clamp((c.lat || 0) * 0.6, -36, 36),
        distBias: 8,
        elevDeg: 34,
        minAlt: 124,
        zBias: -14,
      });
      const farStart = this._makeLaunchFromSquare(farPos, 4);
      const effScale = THREE.MathUtils.clamp((c.scale || 1.68) * 0.36, 0.50, 0.62);
      this.pyro.launchRocket(farPos, {
        startPos: farStart,
        type: c.type || 'chrysanthemum',
        scale: effScale,
        palette: c.pal || 'kamuroGold',
        flightTime: flight || 0.74,
        isDistant: true,
        facingQuat: mkFacing(farPos),
      });
      return;
    }

    if (c.waterfrontWave) {
      const pos = this._plazaBurstPos(pose, { lat: 0, elevDeg: 23, minAlt: 106 });
      // East-west fan straight across the square, spaced so all 5 shells stay distinct
      this.pyro.launchWaterfrontWave(pos, new THREE.Vector3(1, 0, 0), 1.15);
      if (onBeatDetonate) {
        const punchStart = this._makeLaunchFromSquare(pos, 0);
        this.pyro.launchRocket(pos, {
          startPos: punchStart,
          visualOnly: true,
          flightTime: flight || 0.54,
          onDetonate: onBeatDetonate,
        });
      }
      return;
    }

    const elevDeg = c.allowLow ? 19.0 : THREE.MathUtils.clamp(22.5 + (c.up !== undefined ? c.up : 10) * 0.20, 20, 28);
    const minAlt = c.allowLow ? 88 : 98;
    const pos = this._plazaBurstPos(pose, {
      lat: (c.lat || 0) * 0.85,
      distBias: ((c.dist || 130) - 130) * 0.28,
      elevDeg,
      minAlt,
    });
    const dMain = pos.distanceTo(pose.pos);
    const sMul = THREE.MathUtils.clamp(96 / dMain, 0.54, 0.78);
    const startPos = this._makeLaunchFromSquare(pos, 14);
    if (c.startShift) startPos.x = THREE.MathUtils.clamp(startPos.x + c.startShift * 0.35, -38, 38);

    this.pyro.launchRocket(pos, {
      startPos,
      type: c.type,
      scale: c.scale * sMul,
      palette: c.pal,
      flightTime: flight || 0.74,
      facingQuat: mkFacing(pos),
      curveArcX: (c.lat || 0) * 0.06,
      onDetonate: onBeatDetonate,
    });

    if (c.twinType) {
      let twinLat = c.twinLat !== undefined ? c.twinLat : -(c.lat || 32);
      const twinPos = this._plazaBurstPos(pose, {
        lat: twinLat * 0.85,
        distBias: ((c.dist || 130) - 130) * 0.28 + 14,
        elevDeg: Math.max(19.5, elevDeg - 1.5),
        minAlt,
      });
      if (Math.abs(twinPos.x - pos.x) < 38) {
        twinPos.x = THREE.MathUtils.clamp(pos.x >= 0 ? pos.x - 44 : pos.x + 44, -42, 42);
      }
      const twinStart = this._makeLaunchFromSquare(twinPos, 10);
      this.pyro.launchRocket(twinPos, {
        startPos: twinStart,
        type: c.twinType,
        scale: c.scale * sMul * 0.78,
        palette: c.twinPal || 'kamuroGold',
        flightTime: (flight || 0.74) + 0.05,
        facingQuat: mkFacing(twinPos),
        curveArcX: twinLat * 0.06,
      });
    }

    if (c.thirdType) {
      const thirdLat = c.thirdLat !== undefined ? c.thirdLat : 36;
      const thirdPos = this._plazaBurstPos(pose, {
        lat: thirdLat * 0.85,
        distBias: ((c.dist || 130) - 130) * 0.28 - 4,
        elevDeg: elevDeg + 7.5,
        minAlt: 114,
      });
      if (Math.abs(thirdPos.x - pos.x) < 32) {
        thirdPos.x = THREE.MathUtils.clamp(pos.x >= 0 ? pos.x + 38 : pos.x - 38, -42, 42);
      }
      const thirdStart = this._makeLaunchFromSquare(thirdPos, 6);
      this.pyro.launchRocket(thirdPos, {
        startPos: thirdStart,
        type: c.thirdType,
        scale: c.scale * sMul * 0.66,
        palette: c.thirdPal || 'sakuraRose',
        flightTime: (flight || 0.74) + 0.08,
        facingQuat: mkFacing(thirdPos),
        curveArcX: thirdLat * 0.06,
      });
    }

    if (c.far) {
      const farPos = this._plazaBurstPos(pose, {
        lat: c.far.lat ? THREE.MathUtils.clamp(c.far.lat * 0.5, -32, 32) : (c.lat >= 0 ? -22 : 22),
        distBias: 12,
        elevDeg: 36,
        minAlt: 136,
        zBias: -16,
      });
      const farScale = THREE.MathUtils.clamp((c.far.scale || 1.7) * 0.33, 0.48, 0.60);
      const farStart = this._makeLaunchFromSquare(farPos, 2);
      this.pyro.launchRocket(farPos, {
        startPos: farStart,
        type: c.far.type || 'chrysanthemum',
        scale: farScale,
        palette: c.far.pal || 'kamuroGold',
        flightTime: (flight || 0.74) + 0.04,
        isDistant: true,
        facingQuat: mkFacing(farPos),
      });
    }
  }

  jumpTo(tSec) {
    this.loopTime = ((tSec % LOOP_DURATION) + LOOP_DURATION) % LOOP_DURATION;
    this.prevLoopTime = this.loopTime;
    this.firedInCycle.clear();
    this.manual2027Timer = 0;
    this.manualIMUTimer = 0;
    this.ambientMuteTimer = 0;

    this.update(0, 0.016, 1.0, false, false, null, true, true);

    this.cues.forEach((c, idx) => {
      if (c.beatT < this.loopTime - 0.08) {
        this.firedInCycle.add(idx);
      } else if (c.launchT <= this.loopTime && c.beatT > this.loopTime) {
        this.firedInCycle.add(idx);
        const rem = Math.max(0.10, c.beatT - this.loopTime);
        this._launchCue(c, rem);
      }
    });
  }

  update(elapsed, dt, speedMul = 1.0, turbo = false, brake = false, syncedAudioTime = null, snap = false, skipCues = false) {
    this.prevLoopTime = this.loopTime;

    if (syncedAudioTime !== null && Number.isFinite(syncedAudioTime)) {
      const nextT = syncedAudioTime % LOOP_DURATION;
      if (this.prevLoopTime > LOOP_DURATION - 1.5 && nextT < 1.5) {
        this.firedInCycle.clear();
      }
      this.loopTime = nextT;
    } else if (!snap) {
      this.loopTime += dt * speedMul;
      if (this.loopTime >= LOOP_DURATION) {
        this.loopTime -= LOOP_DURATION;
        this.firedInCycle.clear();
      }
    }

    if (this.manual2027Timer > 0) this.manual2027Timer = Math.max(0, this.manual2027Timer - dt);
    if (this.manualIMUTimer > 0) this.manualIMUTimer = Math.max(0, this.manualIMUTimer - dt);
    if (this.ambientMuteTimer > 0) this.ambientMuteTimer = Math.max(0, this.ambientMuteTimer - dt);
    this.inVocalSlowMo = this.mode === 'auto' && this.loopTime >= VOCAL_SLOWMO_START && this.loopTime < VOCAL_SLOWMO_END;

    this.fovKick *= Math.pow(0.84, dt * 60);
    this.rollKick *= Math.pow(0.88, dt * 60);
    this.beatFlash = Math.max(0, this.beatFlash - dt * 3.4);
    this.shake = Math.max(0, this.shake - dt * 2.1);

    this.steerX = THREE.MathUtils.lerp(this.steerX, this.targetSteerX, Math.min(1, dt * 5.2));
    this.steerY = THREE.MathUtils.lerp(this.steerY, this.targetSteerY, Math.min(1, dt * 5.2));
    this.lookYawOffset = THREE.MathUtils.lerp(this.lookYawOffset, this.targetLookYawOffset, Math.min(1, dt * 6.5));
    this.lookPitchOffset = THREE.MathUtils.lerp(this.lookPitchOffset, this.targetLookPitchOffset, Math.min(1, dt * 6.5));

    // Authentic FPV racing-drone shockwave shake + subtle continuous high-speed wind buffeting!
    // Calms cleanly during Vocal Slow-Mo and late 2027 afterglow so emotion breathes while flight feels visceral!
    const isCalmFlight = this.inVocalSlowMo || this.loopTime >= 28.4;
    const windTremor = isCalmFlight ? 0.04 : this.loopTime >= 24.25 ? 0.08 : 0.22;
    const totalShake = this.shake * 1.15 + windTremor;
    const sx = (Math.sin(elapsed * 43.0) + Math.cos(elapsed * 67.0) * 0.55 + Math.sin(elapsed * 19.0) * 0.35) * totalShake;
    const sy = (Math.cos(elapsed * 49.0) + Math.sin(elapsed * 73.0) * 0.55 + Math.cos(elapsed * 23.0) * 0.35) * totalShake;
    const shakeRoll = Math.sin(elapsed * 31.0) * this.shake * 0.022;

    if (this.mode === 'free') {
      // True drone hover & translation:
      //   W / S = forward / backward along heading; A / D = strafe left / right
      //   Shift / Ctrl(C) = ascend / descend vertically; Arrow keys (or Q/E) rotate heading
      //   Mouse cursor position steers heading & pitch smoothly (joystick around screen center);
      //   double-click levels pitch. Releasing keys & centering mouse hovers steadily.
      const stickCurve = (v, dz = 0.08) => {
        const a = Math.abs(v);
        if (a < dz) return 0;
        const u = (a - dz) / (1 - dz);
        return Math.sign(v) * u * (0.32 + 0.68 * u);
      };
      const mouseYaw = stickCurve(this.steerX);
      const mousePitch = stickCurve(this.steerY);
      const yawKey = (this.keys.yawL ? 1 : 0) - (this.keys.yawR ? 1 : 0);
      const pitchKey = (this.keys.pitchU ? 1 : 0) - (this.keys.pitchD ? 1 : 0);
      this.freeYaw -= mouseYaw * 1.45 * dt + yawKey * 1.3 * dt;
      this.freePitch = THREE.MathUtils.clamp(this.freePitch + mousePitch * 1.05 * dt + pitchKey * 0.95 * dt, -1.05, 1.05);

      const moveFwd = (this.keys.w ? 1 : 0) - (this.keys.s ? 1 : 0);
      const moveRight = (this.keys.d ? 1 : 0) - (this.keys.a ? 1 : 0);
      const moveUp = (this.keys.up ? 1 : 0) - (this.keys.down ? 1 : 0);

      // Level heading basis (vertical motion is purely controlled by Shift / Ctrl, like a camera drone)
      const syw = Math.sin(this.freeYaw), cyw = Math.cos(this.freeYaw);
      this._fwdH.set(-syw, 0, -cyw);
      this._rightH.set(cyw, 0, -syw);

      const hSpeed = 52;
      const vSpeed = 34;
      const tv = this._targetVel.set(0, 0, 0)
        .addScaledVector(this._fwdH, moveFwd)
        .addScaledVector(this._rightH, moveRight);
      const hLen = Math.hypot(tv.x, tv.z);
      if (hLen > 1e-4) {
        const norm = Math.min(1, 1 / hLen) * hSpeed;
        tv.x *= norm; tv.z *= norm;
      }
      tv.y = moveUp * vSpeed;

      // Inertial velocity smoothing -> drone accelerates & brakes gently, then hovers steadily
      this.freeVel.lerp(tv, 1 - Math.exp(-5.4 * Math.max(0.001, dt)));
      this.curPos.addScaledVector(this.freeVel, dt);

      // Soft banking roll on strafe only (horizon stays level, never barrels into a spin)
      const targetRoll = -moveRight * 0.065 + this.rollKick * 0.6;
      this.curRoll = THREE.MathUtils.lerp(this.curRoll, targetRoll, Math.min(1, dt * 5.5));

      const euler = new THREE.Euler(this.freePitch, this.freeYaw, this.curRoll, 'YXZ');
      this._q.setFromEuler(euler);

      // Terrain / stair ramp ground height (0 on South flat ground -> min altitude 1.6m identical to before)
      const groundY = this.groundHeightFn ? this.groundHeightFn(this.curPos.x, this.curPos.z) : 0;
      this.curPos.y = THREE.MathUtils.clamp(this.curPos.y, groundY + 1.6, 280);

      if (this.campusId !== 'north') {
        // 南校区专属：卓越楼底层通道可穿过 (floor y=0.96m, ceiling soffit y=7.57m, central clear width 12.8m)
        const inPassageZ = this.curPos.z < -87.5 && this.curPos.z > -133.5;
        if (inPassageZ && this.curPos.y < 7.45 && Math.abs(this.curPos.x) < 7.5) {
          this.curPos.x = THREE.MathUtils.clamp(this.curPos.x, -5.2, 5.2);
          this.curPos.y = THREE.MathUtils.clamp(this.curPos.y, 1.95, 6.4);
        } else if (inPassageZ && this.curPos.y < 53.5 && Math.abs(this.curPos.x) < 98.0) {
          const ax = Math.abs(this.curPos.x);
          const roofY = ax < 15 ? 53.4 : ax < 28.5 ? 50.2 : ax < 38.5 ? 34.6 : ax < 49 ? 45.6 : ax < 63 ? 27.6 : 20.6;
          const cands = [
            { d: -89.0 - this.curPos.z, axis: 'z', v: -89.0 },
            { d: this.curPos.z - (-132.5), axis: 'z', v: -132.5 },
            { d: this.curPos.x - (-97.5), axis: 'x', v: -97.5 },
            { d: 97.5 - this.curPos.x, axis: 'x', v: 97.5 },
            { d: roofY - this.curPos.y, axis: 'y', v: roofY },
          ].sort((a, b) => a.d - b.d);
          const best = cands[0];
          this.curPos[best.axis] = best.v;
          if (this.freeVel[best.axis] !== undefined) {
            const into = best.axis === 'x' ? (best.v < 0 ? -1 : 1) : best.axis === 'z' ? (best.v > -110 ? 1 : -1) : 1;
            if (Math.sign(this.freeVel[best.axis]) === -into) this.freeVel[best.axis] = 0;
          }
        }
      }

      // Campus-supplied building colliders (soft minimum-penetration pushout, never blocks ramps below)
      const cols = this.flyColliders;
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i];
        if (!c) continue;
        const minY = c.minY !== undefined ? c.minY : 0;
        if (this.curPos.x <= c.minX || this.curPos.x >= c.maxX ||
            this.curPos.z <= c.minZ || this.curPos.z >= c.maxZ ||
            this.curPos.y <= minY || this.curPos.y >= c.maxY) continue;
        // Skip box if pushing onto its roof would just re-drop us on a higher stair ramp next frame
        const penX0 = this.curPos.x - c.minX, penX1 = c.maxX - this.curPos.x;
        const penZ0 = this.curPos.z - c.minZ, penZ1 = c.maxZ - this.curPos.z;
        const penTop = c.maxY - this.curPos.y;
        const opts = [
          { d: penX0, axis: 'x', v: c.minX - 0.05 },
          { d: penX1, axis: 'x', v: c.maxX + 0.05 },
          { d: penZ0, axis: 'z', v: c.minZ - 0.05 },
          { d: penZ1, axis: 'z', v: c.maxZ + 0.05 },
          { d: penTop, axis: 'y', v: Math.max(c.maxY + 0.05, groundY + 1.6) },
        ];
        if (minY > groundY + 2.2) opts.push({ d: this.curPos.y - minY, axis: 'y', v: minY - 0.05 });
        opts.sort((a, b) => a.d - b.d);
        const best = opts[0];
        this.curPos[best.axis] = best.v;
        if (this.freeVel[best.axis] !== undefined) {
          this.freeVel[best.axis] = 0;
        }
      }

      // Re-clamp above ground after pushout
      const gY2 = this.groundHeightFn ? this.groundHeightFn(this.curPos.x, this.curPos.z) : 0;
      if (this.curPos.y < gY2 + 1.6) this.curPos.y = gY2 + 1.6;

      const maxR = this.maxRadius || 560;
      const horizR = Math.hypot(this.curPos.x, this.curPos.z);
      if (horizR > maxR) {
        this.curPos.x *= maxR / horizR;
        this.curPos.z *= maxR / horizR;
      }

      const desiredFov = 78 + this.fovKick;
      this.curFov = THREE.MathUtils.lerp(this.curFov, desiredFov, Math.min(1, dt * 8.0));

      this.camera.position.set(this.curPos.x + sx * 0.45, this.curPos.y + sy * 0.45, this.curPos.z);
      this.camera.quaternion.copy(this._q);
    } else {
      const isFinale = this.loopTime >= 24.25 || this.manual2027Timer > 0;
      if (!isFinale) {
        this.finaleAnchor = null;
        this.finaleBasis = null;
      }

      const pose = this.getChoreographedPoseAt(this.loopTime);

      let desiredPos;
      if (isFinale && this.finaleAnchor) {
        desiredPos = this.manual2027Timer > 0 && this.loopTime < 24.25 ? this.curPos.clone() : pose.pos.clone();
      } else {
        desiredPos = pose.pos.clone().addScaledVector(pose.baseRight, this.steerX * 5.0);
        desiredPos.y += this.steerY * 3.0;
      }

      const desiredLook = isFinale && this.finaleAnchor
        ? this.finaleAnchor.clone().add(new THREE.Vector3(0, -14.0, 0))
        : desiredPos
            .clone()
            .addScaledVector(pose.gazeFwd, 120)
            .addScaledVector(pose.gazeRight, this.steerX * 9.0)
            .addScaledVector(pose.gazeUp, this.steerY * 6.5);

      const desiredRoll = isFinale ? shakeRoll : pose.choreoRoll - this.steerX * 0.12 + this.rollKick + shakeRoll;
      const slowFovPull = this.inVocalSlowMo || brake ? -5.0 : 0;
      const desiredFov = (turbo ? 85 : pose.baseFov) + this.fovKick + slowFovPull;

      const k = snap ? 1 : Math.min(1, dt * 5.8);
      this.curPos.lerp(desiredPos, k);
      this.curLook.lerp(desiredLook, snap ? 1 : Math.min(1, dt * 6.5));
      this.curRoll = THREE.MathUtils.lerp(this.curRoll, desiredRoll, snap ? 1 : Math.min(1, dt * 5.8));
      this.curFov = THREE.MathUtils.lerp(this.curFov, desiredFov, snap ? 1 : Math.min(1, dt * 8.5));

      this.camera.position.set(this.curPos.x + sx, this.curPos.y + sy, this.curPos.z);
      this._mat.lookAt(this.camera.position, this.curLook, this._up);
      this._q.setFromRotationMatrix(this._mat);
      this.camera.quaternion.copy(this._q);

      if (!isFinale && (Math.abs(this.lookYawOffset) > 0.002 || Math.abs(this.lookPitchOffset) > 0.002)) {
        this.camera.rotateY(this.lookYawOffset);
        this.camera.rotateX(this.lookPitchOffset);
      }
      this.camera.rotateZ(this.curRoll);
    }

    if (Math.abs(this.camera.fov - this.curFov) > 0.04) {
      this.camera.fov = this.curFov;
      this.camera.updateProjectionMatrix();
    }

    if (skipCues) return;

    for (let i = 0; i < this.cues.length; i++) {
      const c = this.cues[i];
      if (!this.firedInCycle.has(i) && this.loopTime >= c.launchT && (this.loopTime - c.launchT < 0.40 || this.prevLoopTime <= c.launchT)) {
        this.firedInCycle.add(i);
        this._launchCue(c);
      }
    }
  }
}
