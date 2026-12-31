// SPDX-License-Identifier: CC-BY-NC-SA-4.0
// Project: 2027 跨年烟火大会 (flight-to-2027)
// Author: 吮指原味小p (cccwinp) — https://v.douyin.com/0xs1NcfouF0/
// Repo: https://github.com/cccwinp/flight-to-2027
// Non-commercial use only. Keep author attribution & LICENSE notice intact.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { PhotorealPyroEngine } from './pyroEngine.js';
import { NightSkyHorizon } from './skyHorizon.js';
import { SouthCampusScene } from './southCampus.js';
import { NorthCampusScene } from './northCampus.js';
import { FPVDroneDirector } from './fpvFlight.js';
import { MusicBeatEngine } from './audio.js';
import { HandGestureController } from './gestures.js';

const SUBTITLES = [
  { t: 0.0, cn: '跨年的烟火', en: "New Year's fireworks" },
  { t: 4.2, cn: '绽放天空', en: 'Blooming in the sky' },
  { t: 8.0, cn: '我想起我们 最快乐时的笑容', en: 'I think of us, the smile of the happiest moment' },
  { t: 15.7, cn: '我曾经走过多遥远的路', en: 'What a long way to go' },
  { t: 19.5, cn: '跨越过多少海洋去看你', en: 'How many oceans have I crossed to see you?' },
  { t: 22.3, cn: '孤单的黑夜途中', en: 'On the way to the lonely night' },
  { t: 25.2, cn: '2027 · 只要想着你 我就不会惶恐', en: "2027 · Just think of you, I won't panic" },
];

class FPVFireworksApp {
  constructor() {
    this.stage = document.getElementById('stage');
    this.isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
    this.elapsed = 0;
    this.spaceHeld = false;
    this.shiftHeld = false;
    this._flightActionsDown = new Set();
    this._lastCtrlWarn = 0;
    this.lastSubIdx = -1;
    this.particleScale = 1.0;
    this._avgFrameMs = 16.7;
    this._reflectInterval = this.isMobile ? 3 : 2;
    this._perfTier = 1; // 1 = FULL CINEMA | 2 = Balanced (auto on <34fps) | 3 = Smooth Rescue (auto on <22fps / software GPU)
    this._lowFpsSec = 0;
    this._highFpsSec = 0;

    this._initRenderer();
    this._initScene();
    this._initUI();
    this._initInputs();
    this._exposeDebug();

    try {
      const qCampus = new URLSearchParams(window.location.search).get('campus');
      if (qCampus === 'north' || qCampus === '3') this.switchCampus('north', { silent: true, updateUrl: false });
    } catch {}

    this.director.seedOpeningVolley();
    this._tryStartMusic(false);

    this._clock = new THREE.Clock();
    this._animate();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // EffectComposer renders offscreen; disabling default MSAA saves VRAM & boosts FPS!
      powerPreference: 'high-performance',
    });
    const maxDpr = this._computeSafeDpr();
    this._curDpr = maxDpr;
    this.renderer.setPixelRatio(maxDpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.stage.appendChild(this.renderer.domElement);

    // Detect pure software WebGL renderers (SwiftShader/llvmpipe) & integrated GPUs (Intel Iris Xe / UHD / Vega)
    this._gpuName = 'unknown';
    this._isIntegratedGpu = this.isMobile;
    try {
      const gl = this.renderer.getContext();
      const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) this._gpuName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || 'unknown');
      if (/intel|uhd|iris|hd graphics|vega|swiftshader|llvmpipe|mesa/i.test(this._gpuName)) {
        this._isIntegratedGpu = true;
      }
      if (/swiftshader|llvmpipe|software/i.test(this._gpuName)) {
        this._perfTier = 3;
        document.body.classList.add('perf-tier-3');
      }
    } catch {}
    this._curDpr = this._computeSafeDpr();
    this.renderer.setPixelRatio(this._curDpr);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x010207);

    this.camera = new THREE.PerspectiveCamera(80, window.innerWidth / window.innerHeight, 0.4, 3400);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // Keep crisp full-DPR scene buffer; run soft Gaussian bloom consistently at CSS viewport resolution
    // (fixes 2.25× oversized initial bloom pass on 1.5x HiDPI Chrome — identical silky glow, ZERO blocky mips!)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.38,
      0.72,
      0.60
    );
    // Wide silky knee (`0.32`) removes hard luminosity cutoff flicker.
    if (this.bloomPass.highPassUniforms && this.bloomPass.highPassUniforms.smoothWidth) {
      this.bloomPass.highPassUniforms.smoothWidth.value = 0.32;
    }
    // Fix Three.js UnrealBloomPass's truncated box-like blur kernel: default sigma = kernelRadius
    // leaves 0.80 weight at the kernel edge (±2 half-res texels = visible 10-14px square halos on
    // isolated fading embers!). Replace with true tapering Gaussian weights (< 0.045 at edge ->
    // < 0.2% corner energy) so every bloom halo is perfectly circular & silky at all brightness levels.
    const bloomKernelRadii = [3, 5, 7, 9, 11];
    this.bloomPass.separableBlurMaterials.forEach((mat, idx) => {
      const k = bloomKernelRadii[idx] || 5;
      const sigma = Math.max(0.85, (k - 0.5) * 0.36);
      const coeffs = [];
      for (let i = 0; i < k; i++) {
        const g = Math.exp((-0.5 * i * i) / (sigma * sigma));
        const taper = Math.cos((i / k) * Math.PI * 0.5);
        coeffs.push(g * taper);
      }
      mat.uniforms.gaussianCoefficients.value = coeffs;
    });
    this.composer.addPass(this.bloomPass);
    this.bloomPass.setSize(window.innerWidth, window.innerHeight);
    this.composer.addPass(new OutputPass());
  }

  // Universal pixel-budget DPR cap: keeps 720p/1080p razor sharp while protecting 2K/4K/HiDPI Chrome & iGPUs
  // from rendering 4M–8M pixels per frame!
  // Full-quality default DPR (`1.5` desktop / `1.25` mobile); only eases down silently when a real device drops FPS!
  _computeSafeDpr() {
    const native = window.devicePixelRatio || 1;
    const hardCap = this.isMobile ? 1.25 : 1.5;
    if (this._perfTier === 3) return Math.min(native, this.isMobile ? 0.85 : 0.90);
    if (this._perfTier === 2) return Math.min(native, this.isMobile ? 1.0 : 1.1);
    return Math.min(native, hardCap);
  }

  _applyPerfTier(tier) {
    if (this._perfTier === tier) return;
    this._perfTier = tier;
    document.body.classList.toggle('perf-tier-2', tier === 2);
    document.body.classList.toggle('perf-tier-3', tier === 3);
    if (this.renderer && this.composer && this.bloomPass) {
      this._curDpr = this._computeSafeDpr();
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.renderer.setPixelRatio(this._curDpr);
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
    }
    if (this.horizon) {
      this.horizon.uniforms.uPixelRatio.value = this._curDpr;
    }
    if (this.pyro && this.pyro.sparkMat) {
      this.pyro.sparkMat.uniforms.uPixelRatio.value = this._curDpr;
      if (this.pyro.wandMat) this.pyro.wandMat.uniforms.uPixelRatio.value = this._curDpr;
    }
  }

  _initScene() {
    this.music = new MusicBeatEngine('./assets/bgm.mp3');
    this.horizon = new NightSkyHorizon(this.scene, this.isMobile, this.renderer, !this._isIntegratedGpu);
    this.campusId = 'south';
    this.southCampus = new SouthCampusScene(this.scene, this.horizon, this.isMobile);
    this.northCampus = null; // built lazily on first switch to keep initial load snappy
    this.campus = this.southCampus;

    this.pyro = new PhotorealPyroEngine(
      this.scene,
      (pos, scale, type) => {
        const dx = pos.x - this.camera.position.x;
        const pan = THREE.MathUtils.clamp(dx / 85, -0.85, 0.85);
        this.music.playFireworkBoom(scale, pan, type);
        const dist = pos.distanceTo(this.camera.position);
        if (dist < 145 || type === 'shakuCrackle') {
          const proximity = type === 'shakuCrackle' ? 1.0 : 1 - dist / 145;
          this.director.addShake(proximity * (type === 'flyThroughCrown' || type === 'shakuCrackle' ? 0.78 : 0.42));
        }
      },
      (pos, col, intensity) => this.horizon.setFlash(pos, col, intensity),
      (pos, isHero) => {
        const dx = pos.x - this.camera.position.x;
        const pan = THREE.MathUtils.clamp(dx / 85, -0.85, 0.85);
        this.music.playRocketLaunch(pan, isHero);
      },
      this.isMobile
    );

    this.director = new FPVDroneDirector(this.camera, this.pyro, (strength) => {
      if (this.el && this.el.beatPulse) {
        this.el.beatPulse.style.opacity = String(Math.min(0.36, 0.20 * strength));
        clearTimeout(this._beatFlashTimer);
        this._beatFlashTimer = setTimeout(() => {
          this.el.beatPulse.style.opacity = '0';
        }, 120);
      }
    });
    this.director.jumpTo(0);
    this._syncDirectorCampus();
  }

  _syncDirectorCampus() {
    if (!this.director || !this.campus) return;
    const c = this.campus;
    this.director.configureCampus({
      campusId: this.campusId,
      flyColliders: c.getFlyColliders ? c.getFlyColliders() : [],
      groundHeightFn: c.getGroundHeight ? (x, z) => c.getGroundHeight(x, z) : null,
      maxRadius: this.campusId === 'north' ? 680 : 560,
    });
  }

  switchCampus(target, opts = {}) {
    const normId = (target === 'north' || target === '3' || target === 3) ? 'north'
      : (target === 'south' || target === '1' || target === 1) ? 'south' : null;
    if (!normId) return false;
    if (normId === this.campusId && !opts.force) return false;

    if (normId === 'north' && !this.northCampus) {
      this._showStatus('正在生成北校区三维场景 · Loading North Campus...');
      this.northCampus = new NorthCampusScene(this.scene, this.horizon, this.isMobile);
    }

    this.campusId = normId;
    this.campus = normId === 'north' ? this.northCampus : this.southCampus;
    this.southCampus.group.visible = normId === 'south';
    if (this.northCampus) this.northCampus.group.visible = normId === 'north';

    this._syncDirectorCampus();

    // Keep user's current flight mode, music & hand gestures; only place camera cleanly in new campus
    if (this.director.mode === 'free') {
      // Open south axis vantage looking north toward each campus's 卓越楼 (+Z->-Z view, yaw=0)
      this.director.teleportFree(0, 24, 38, 0, 0.07);
    } else {
      this.director.snapAutoPose(this.elapsed);
    }
    this._forceReflect = true;

    if (this.el) {
      const isNorth = normId === 'north';
      if (this.el.btnCampusSouth) {
        this.el.btnCampusSouth.classList.toggle('active', !isNorth);
        this.el.btnCampusSouth.setAttribute('aria-pressed', String(!isNorth));
      }
      if (this.el.btnCampusNorth) {
        this.el.btnCampusNorth.classList.toggle('active', isNorth);
        this.el.btnCampusNorth.setAttribute('aria-pressed', String(isNorth));
      }
      if (!opts.silent) {
        this._showStatus(isNorth
          ? '北校区（本部）· 北卓越楼 / 桃李湖 / 文体馆'
          : '南校区 · 东门 / 卓越楼 / 图书馆');
      }
    }

    if (opts.updateUrl !== false) {
      try {
        const url = new URL(window.location.href);
        if (normId === 'north') url.searchParams.set('campus', 'north');
        else url.searchParams.delete('campus');
        window.history.replaceState(null, '', url.toString());
      } catch {}
    }
    return true;
  }

  _initUI() {
    this.el = {
      subCn: document.getElementById('sub-cn'),
      subEn: document.getElementById('sub-en'),
      beatPulse: document.getElementById('beat-pulse'),
      musicPrompt: document.getElementById('music-prompt'),
      btnMode: document.getElementById('btn-mode'),
      btnSalvo: document.getElementById('btn-salvo'),
      btn2027: document.getElementById('btn-2027'),
      btnIMU: document.getElementById('btn-imu'),
      btnGesture: document.getElementById('btn-gesture'),
      btnPipPure: document.getElementById('btn-pip-pure'),
      gesturePip: document.getElementById('gesture-pip'),
      gestureBadge: document.getElementById('gesture-badge'),
      btnMute: document.getElementById('btn-mute'),
      btnPure: document.getElementById('btn-pure'),
      btnRestore: document.getElementById('hud-restore'),
      statusToast: document.getElementById('status-toast'),
      btnCampusSouth: document.getElementById('btn-campus-south'),
      btnCampusNorth: document.getElementById('btn-campus-north'),
    };

    // Fireworks-ONLY gesture controller: 3 firework gestures, NEVER moves camera or drone
    this.gestures = new HandGestureController({
      videoEl: document.getElementById('gesture-video'),
      canvasEl: document.getElementById('gesture-canvas'),
      preferCpuWorker: () => this._isIntegratedGpu,
      onStatus: (msg) => this._showStatus(msg),
      onGestureEvent: (type, coords) => {
        this._tryStartMusic(true);
        if (type === 'pinch') {
          this.director.fireRapidBurst(coords.x, coords.y);
          this._showStatus('捏合连射 · Pinch Burst');
        } else if (type === 'fistRelease') {
          this.director.fireWaterfrontWave();
          this._showStatus('广场齐射 · Waterfront Salvo');
        } else if (type === 'pointShot') {
          this.director.fireAhead(coords.x, coords.y, false);
          this._showStatus('指尖定点礼花 · Point Burst');
        }
      },
    });

    this.el.musicPrompt.addEventListener('click', (e) => {
      e.stopPropagation();
      this._tryStartMusic(true);
    });

    this.el.btnMode.addEventListener('click', () => {
      const next = this.director.mode === 'auto' ? 'free' : 'auto';
      this.director.setMode(next);
      this.el.btnMode.classList.toggle('active', next === 'free');
      this.el.btnMode.textContent = next === 'free' ? '自由飞' : '巡航';
      this._showStatus(next === 'free' ? '自由飞 · Free Fly' : '巡航模式 · Cruise');
    });

    this.el.btnSalvo.addEventListener('click', () => {
      this._tryStartMusic(true);
      this.director.fireWaterfrontWave();
      this._showStatus('广场齐射 · Plaza Salvo');
    });

    this.el.btn2027.addEventListener('click', () => {
      this._tryStartMusic(true);
      this.director.launch2027Climax(0.86, true);
      this._showStatus('2027 绽放 · Finale');
    });

    this.el.btnIMU.addEventListener('click', () => {
      this._tryStartMusic(true);
      this.director.launchIMUClimax(0.86, true);
      this._showStatus('I❤IMU 绽放 · Love IMU');
    });

    this.el.btnMute.addEventListener('click', async () => {
      if (!this.music.isPlaying) {
        await this._tryStartMusic(true);
        return;
      }
      this.music.setMuted(!this.music.muted);
      this._syncMuteUI();
    });

    const togglePure = () => document.body.classList.toggle('pure-mode');
    this.el.btnPure.addEventListener('click', togglePure);
    this.el.btnRestore.addEventListener('click', togglePure);

    if (this.el.btnCampusSouth) {
      this.el.btnCampusSouth.addEventListener('click', (e) => {
        e.stopPropagation();
        this._tryStartMusic(true);
        this.switchCampus('south');
      });
    }
    if (this.el.btnCampusNorth) {
      this.el.btnCampusNorth.addEventListener('click', (e) => {
        e.stopPropagation();
        this._tryStartMusic(true);
        this.switchCampus('north');
      });
    }

    this.el.btnGesture.addEventListener('click', async () => {
      this._tryStartMusic(true);
      const ok = await this.gestures.toggle();
      this.el.btnGesture.classList.toggle('active', ok);
      this.el.gesturePip.classList.toggle('active', ok);
      document.body.classList.toggle('gesture-active', ok);
      if (!ok) {
        document.body.classList.remove('pure-pip-on');
        if (this.el.btnPipPure) this.el.btnPipPure.classList.remove('active');
      }
    });

    if (this.el.btnPipPure) {
      this.el.btnPipPure.addEventListener('click', () => {
        if (!document.body.classList.contains('gesture-active')) return;
        const on = document.body.classList.toggle('pure-pip-on');
        this.el.btnPipPure.classList.toggle('active', on);
      });
    }
  }

  _ensureFreeFlight() {
    if (this.director.mode !== 'free') {
      this.director.setMode('free');
      this.el.btnMode.classList.add('active');
      this.el.btnMode.textContent = '自由飞';
      this._showStatus('无人机自由飞 · WSAD 移动 / Shift 升 / Ctrl 降');
    }
  }

  async _tryStartMusic(fromUserGesture = false) {
    if (this.music.isPlaying && !this.music.audioEl.paused) {
      this.el.musicPrompt.classList.add('hidden');
      this._syncMuteUI();
      return true;
    }
    const ok = await this.music.play();
    if (ok) {
      if (fromUserGesture && this.music.audioEl.currentTime < 0.35) {
        this.director.jumpTo(0);
      }
      this.el.musicPrompt.classList.add('hidden');
      this._syncMuteUI();
      if (fromUserGesture) this._showStatus('已开启音乐 · Sound On');
      return true;
    } else {
      this.el.musicPrompt.classList.remove('hidden');
      this._syncMuteUI();
      return false;
    }
  }

  _syncMuteUI() {
    const on = this.music.isPlaying && !this.music.muted;
    this.el.btnMute.textContent = on ? '音乐' : '静音';
    this.el.btnMute.classList.toggle('active', on);
  }

  _showStatus(msg) {
    this.el.statusToast.textContent = msg;
    this.el.statusToast.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.el.statusToast.classList.remove('show');
    }, 2800);
  }

  _initInputs() {
    const dom = this.renderer.domElement;
    // Mouse-follow steering (no drag required): cursor position steers heading & pitch like a joystick.
    // A clean left click still launches a firework toward the cursor; mouse leaving window stops turning.
    let downX = 0;
    let downY = 0;
    let trackingDown = false;

    window.addEventListener('pointermove', (e) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = -((e.clientY / window.innerHeight) * 2 - 1);
      this.director.setSteer(nx, ny);
    });

    document.addEventListener('mouseleave', () => {
      this.director.setSteer(0, 0);
    });

    dom.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      trackingDown = true;
      downX = e.clientX;
      downY = e.clientY;
      this._tryStartMusic(true);
    });

    window.addEventListener('pointerup', (e) => {
      if (!trackingDown || e.button !== 0) return;
      trackingDown = false;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 8) {
        const nx = (e.clientX / window.innerWidth) * 2 - 1;
        const ny = -((e.clientY / window.innerHeight) * 2 - 1);
        this.director.fireAhead(nx, ny, false);
      }
    });

    dom.addEventListener('dblclick', () => {
      this.director.resetLookAround();
    });

    // Use physical key codes (e.code) so keyboard drone controls keep working even with Chinese IME active
    const actionForCode = (code) => {
      switch (code) {
        case 'KeyW': return 'w';
        case 'KeyS': return 's';
        case 'KeyA': return 'a';
        case 'KeyD': return 'd';
        case 'ShiftLeft':
        case 'ShiftRight': return 'up';
        case 'ControlLeft':
        case 'ControlRight':
        case 'KeyC': return 'down';
        case 'ArrowLeft':
        case 'KeyQ': return 'yawL';
        case 'ArrowRight':
        case 'KeyE': return 'yawR';
        case 'ArrowUp': return 'pitchU';
        case 'ArrowDown': return 'pitchD';
        default: return null;
      }
    };

    window.addEventListener('keydown', (e) => {
      const action = actionForCode(e.code);
      if (action) {
        e.preventDefault();
        this._tryStartMusic(true);
        this._ensureFreeFlight();
        this.director.setKey(action, true);
        this._flightActionsDown.add(action);
        if (action === 'up') this.shiftHeld = true;
        // Browser reserves Ctrl+W for closing tabs; warn user and offer C as safe descend key
        if ((action === 'w' && this._flightActionsDown.has('down')) || (action === 'down' && this._flightActionsDown.has('w') && e.code.startsWith('Control'))) {
          const now = performance.now();
          if (now - this._lastCtrlWarn > 8000) {
            this._lastCtrlWarn = now;
            this._showStatus('提示：Ctrl+W 会关闭浏览器标签，降低也可以按 C 键');
          }
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        this._tryStartMusic(true);
        this.spaceHeld = true;
      } else if (e.code === 'KeyV') {
        this.el.btnMode.click();
      } else if (e.code === 'KeyN') {
        this._tryStartMusic(true);
        this.switchCampus(this.campusId === 'south' ? 'north' : 'south');
      } else if (e.code === 'Digit1') {
        this._tryStartMusic(true);
        this.switchCampus('south');
      } else if (e.code === 'Digit3') {
        this._tryStartMusic(true);
        this.switchCampus('north');
      } else if (e.code === 'Digit2') {
        this.el.btn2027.click();
      } else if (e.code === 'KeyI') {
        this.el.btnIMU.click();
      } else if (e.code === 'KeyH') {
        document.body.classList.toggle('pure-mode');
      } else if (e.code === 'KeyM') {
        this.el.btnMute.click();
      } else if (e.code === 'KeyF') {
        this.el.btnSalvo.click();
      } else if (e.code === 'KeyG') {
        this.el.btnGesture.click();
      } else if (e.code === 'KeyP') {
        if (document.body.classList.contains('pure-mode') && this.el.btnPipPure) {
          this.el.btnPipPure.click();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.spaceHeld = false;
      const action = actionForCode(e.code);
      if (action) {
        this.director.setKey(action, false);
        this._flightActionsDown.delete(action);
        if (action === 'up') this.shiftHeld = false;
      }
    });

    window.addEventListener('blur', () => {
      this.spaceHeld = false;
      this.shiftHeld = false;
      this._flightActionsDown.clear();
      for (const k of Object.keys(this.director.keys)) this.director.setKey(k, false);
      this.director.setSteer(0, 0);
    });

    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this._curDpr = this._computeSafeDpr();
      this.renderer.setPixelRatio(this._curDpr);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
      this.bloomPass.setSize(w, h);
      this.pyro.onResize(this._curDpr);
      this.horizon.onResize(this._curDpr);
    });
  }

  _exposeDebug() {
    window.__FPV_PYRO__ = {
      app: this,
      salvo: () => this.el.btnSalvo.click(),
      fire2027: () => this.el.btn2027.click(),
      fireIMU: () => this.el.btnIMU.click(),
      toggleGestures: () => this.el.btnGesture.click(),
      fireGesture: (type) => {
        if (this.gestures && this.gestures.onGestureEvent) {
          this.gestures.onGestureEvent(type, { x: 0.15, y: 0.2 });
        }
      },
      toggleFree: () => this.el.btnMode.click(),
      switchCampus: (id) => this.switchCampus(id),
      campusId: () => this.campusId,
      jump: (t) => {
        this.music.seek(t);
        this.director.jumpTo(t);
        this._forceReflect = true;
      },
      loopTime: () => this.director.loopTime,
      stats: () => ({
        gpu: this._gpuName,
        tier: this._perfTier,
        fps: Math.round(1000 / Math.max(1, this._avgFrameMs)),
        avgFrameMs: Math.round(this._avgFrameMs * 10) / 10,
        dpr: Math.round(this._curDpr * 100) / 100,
        renderW: this.renderer.domElement.width,
        renderH: this.renderer.domElement.height,
        sparks: this.pyro.activeSparks,
        rays: this.pyro.activeRays,
        reflectInterval: this._reflectInterval,
        mode: this.director.mode,
        campus: this.campusId,
      }),
      playMusic: () => this._tryStartMusic(true),
    };
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const realDelta = this._clock.getDelta();
    const rawDt = Math.min(0.06, realDelta);
    const rocketDt = Math.min(0.10, realDelta);
    this.elapsed += rawDt;

    // Universal Auto-FPS Quality Governor (keeps Chrome, Edge, Safari, iGPUs, 2K/4K & phones buttery smooth!):
    // Silent 3-Tier Auto-FPS Governor (zero user settings! Full MAX cinema beauty on fast GPUs,
    // automatically rescues integrated GPUs / 2.5K-4K Chrome / older phones without cutting a single firework!)
    if (!document.hidden && realDelta > 0.002 && realDelta < 0.15) {
      this._avgFrameMs = this._avgFrameMs * 0.92 + (realDelta * 1000) * 0.08;
      if (this._avgFrameMs > 29) {
        this._lowFpsSec += realDelta;
        this._highFpsSec = 0;
        if (this._perfTier === 1 && this._lowFpsSec > 1.8) {
          this._applyPerfTier(2);
          this._lowFpsSec = 0;
        } else if (this._perfTier === 2 && this._avgFrameMs > 44 && this._lowFpsSec > 2.0) {
          this._applyPerfTier(3);
          this._lowFpsSec = 0;
        }
      } else if (this._avgFrameMs < 19) {
        this._highFpsSec += realDelta;
        this._lowFpsSec = 0;
        if (this._perfTier > 1 && this._highFpsSec > 4.0) {
          this._applyPerfTier(this._perfTier - 1);
          this._highFpsSec = 0;
        }
      } else {
        this._lowFpsSec = Math.max(0, this._lowFpsSec - realDelta * 0.5);
      }
    }
    // Keep reflection camera tightly locked to FPV rolls (ZERO 4-5 frame stale double-edge ghosting!).
    // dGPU updates every frame (`1`); iGPU / mobile caps at `2` frames max (never 4-5 during flight!).
    if (this.isMobile) {
      this._reflectInterval = this._perfTier === 3 ? 3 : 2;
    } else if (!this._isIntegratedGpu && this._perfTier === 1) {
      this._reflectInterval = 1;
    } else {
      this._reflectInterval = 2;
    }

    this.music.update(rawDt);

    let userParticleSlowMo = this.spaceHeld;
    const turbo = false;

    const isFree = this.director.mode === 'free';
    const audioTime = !isFree ? this.music.getCurrentTime() : null;
    this.director.update(this.elapsed, rawDt, 1.0, turbo, userParticleSlowMo, audioTime, false);

    const isParticleSlowMo = this.director.inVocalSlowMo || userParticleSlowMo;
    document.body.classList.toggle('slowmo-glow', isParticleSlowMo);
    this.particleScale = THREE.MathUtils.lerp(this.particleScale, isParticleSlowMo ? 0.22 : 1.0, Math.min(1, rawDt * 7.5));
    this.pyro.bokehBoost = isParticleSlowMo ? 1.0 : 0.0;

    this.pyro.update(this.elapsed, rawDt * this.particleScale, rocketDt);
    this.horizon.update(this.elapsed, rawDt, this.camera.position);
    this.campus.update(this.elapsed);

    // Fireworks-only gesture visuals: fingertip stardust & fist charge ring + badge text (ZERO steering/flight)
    if (this.gestures && this.gestures.active && this.gestures.state.detected) {
      const gs = this.gestures.state;
      if (!this._wandRay) {
        this._wandRay = new THREE.Raycaster();
        this._wandNdc = new THREE.Vector2();
        this._wandPos = new THREE.Vector3();
        this._wandVel = new THREE.Vector3();
        this._wandSpPos = new THREE.Vector3();
        this._wandInward = new THREE.Vector3();
        this._wandPrev = null;
      }
      const aimX = gs.gesture === 'point' || gs.gesture === 'pinch' ? gs.tipX : gs.x;
      const aimY = gs.gesture === 'point' || gs.gesture === 'pinch' ? gs.tipY : gs.y;
      this._wandNdc.set(aimX * 0.85, aimY * 0.78);
      this._wandRay.setFromCamera(this._wandNdc, this.camera);
      this._wandPos.copy(this._wandRay.ray.origin).addScaledVector(this._wandRay.ray.direction, 42);
      if (this._wandPrev) {
        this._wandVel.copy(this._wandPos).sub(this._wandPrev).multiplyScalar(Math.min(12, 0.35 / Math.max(0.008, rawDt)));
      } else {
        this._wandVel.set(0, 0, 0);
        this._wandPrev = new THREE.Vector3();
      }
      this._wandPrev.copy(this._wandPos);
      if (gs.gesture === 'fist') {
        for (let k = 0; k < 8; k++) {
          const ang = this.elapsed * 9 + k * (Math.PI / 4);
          const rad = 3.5 + (1 - gs.charge) * 7.5;
          this._wandSpPos.set(
            this._wandPos.x + Math.cos(ang) * rad,
            this._wandPos.y + Math.sin(ang) * rad,
            this._wandPos.z + (Math.random() - 0.5) * 3
          );
          this._wandInward.copy(this._wandPos).sub(this._wandSpPos).multiplyScalar(3.6);
          this.pyro.spawnWandSpark(this._wandSpPos, this._wandInward, gs.charge > 0.6 ? 0x62f6ff : 0xffdf94, 3.6 + gs.charge * 1.8);
        }
      } else {
        const wandCol = gs.gesture === 'point' ? 0xffe9a6 : gs.gesture === 'pinch' ? 0xff9ec8 : 0xffcf70;
        for (let k = 0; k < 5; k++) {
          this.pyro.spawnWandSpark(this._wandPos, this._wandVel, wandCol, gs.gesture === 'point' ? 3.4 : 3.6);
        }
      }
      const labels = {
        idle: '等待识别手掌',
        point: '食指 · 定点礼花',
        steer: '星尘指挥 · 摆动手掌',
        fist: gs.charge >= 0.58 ? '蓄力满 · 松手齐射' : '握拳蓄力中...',
        pinch: '捏合 · 四连炫彩',
      };
      if (this.el.gestureBadge) this.el.gestureBadge.textContent = labels[gs.gesture] || '手势追踪中';
    } else if (this._wandPrev) {
      this._wandPrev = null;
    }

    const musicKick = Math.max(this.music.beatPulse, this.director.beatFlash);
    if (this.music.beatPulse > 0.35 && !this.director.inVocalSlowMo) {
      this.director.addShake(this.music.beatPulse * 0.16);
    }
    // Calm, razor-sharp non-glaring bloom during Acts 1-4 flight (`~0.34-0.48`, threshold `0.62`),
    // then smoothly swells into lush, radiant molten-gold bloom across the entire `25.0s-30.0s` `2027` + waterfall finale!
    const tLoop = this.director.loopTime;
    const isFinaleBloom = tLoop >= 25.0;
    // Ease glow smoothly down during late 28.5s-30.0s fadeout so dying golden embers stay silky round!
    const lateFade = tLoop > 28.5 ? Math.max(0, 1 - (tLoop - 28.5) / 1.45) : 1.0;
    const climaxBoost =
      tLoop >= 27.0 && tLoop <= 29.8
        ? 0.14 + 0.14 * lateFade
        : isFinaleBloom
          ? 0.18
          : 0.0;
    const slowMoWarmth = isParticleSlowMo ? 0.06 : 0.0;
    const targetBloom = (isFinaleBloom ? 0.42 : 0.34) + climaxBoost + slowMoWarmth + this.music.bassEnergy * 0.06 + musicKick * 0.08;
    // Never drop threshold below 0.58 (prevents UnrealBloomPass finite-kernel square halos on pinpoint sparks!)
    const targetThreshold = isFinaleBloom ? 0.58 : 0.64;
    this.bloomPass.strength = THREE.MathUtils.lerp(this.bloomPass.strength, targetBloom, Math.min(1, rawDt * 10));
    this.bloomPass.threshold = THREE.MathUtils.lerp(this.bloomPass.threshold, targetThreshold, Math.min(1, rawDt * 8));
    // Smoothly ramp firework shader glow ONLY during the 25.0s-30.0s finale (easing gently on late fadeout)
    const targetGlowMul = isFinaleBloom ? 1.08 + 0.34 * lateFade : 1.0;
    if (this.pyro.ribbonMat && this.pyro.ribbonMat.uniforms.uGlowMul) {
      const gCur = this.pyro.ribbonMat.uniforms.uGlowMul.value;
      const gNext = THREE.MathUtils.lerp(gCur, targetGlowMul, Math.min(1, rawDt * 6));
      this.pyro.ribbonMat.uniforms.uGlowMul.value = gNext;
      this.pyro.sparkMat.uniforms.uGlowMul.value = gNext;
    }

    const tStr = this.director.loopTime.toFixed(1).padStart(4, '0');
    if (this.el.telemetry) {
      this.el.telemetry.textContent = isFree ? `${tStr}s · 自由飞` : `${tStr}s`;
    }

    let sIdx = 0;
    for (let i = SUBTITLES.length - 1; i >= 0; i--) {
      if (this.director.loopTime >= SUBTITLES[i].t) {
        sIdx = i;
        break;
      }
    }
    if (sIdx !== this.lastSubIdx) {
      this.lastSubIdx = sIdx;
      this.el.subCn.textContent = SUBTITLES[sIdx].cn;
      this.el.subEn.textContent = SUBTITLES[sIdx].en;
    }

    // Adaptive Planar Mirror Reflection pass
    this.horizon.renderReflection(this.renderer, this.camera, !!this._forceReflect, [this.pyro.smokeGroup, ...this.campus.getReflectionSkipObjects()], this._reflectInterval);
    this._forceReflect = false;
    this.composer.render();
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new FPVFireworksApp();
});
