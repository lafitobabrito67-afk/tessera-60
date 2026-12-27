import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ============================================================
   TESSERA 60 — студийная 3D-сцена: GLB, кинематографический
   интро-облёт, частицы, прелоадер, звук свитчей, расцветки.
   ============================================================ */

const stage = document.getElementById('stage');
if (!stage) throw new Error('#stage not found');

/* ---------- Прелоадер: 0% → 100% по реальному прогрессу GLB ---------- */
const preloader = document.getElementById('preloader');
const preBar = document.getElementById('preloader-bar');
const prePct = document.getElementById('preloader-pct');
let loadTarget = 0;
let loadShown = 0;
let assetsReady = false;
let preloaderClosed = false;
let introStart = 0;
const INTRO_DURATION = 1800;

function finishPreloader() {
  if (preloaderClosed) return;
  preloaderClosed = true;
  if (preBar) preBar.style.width = '100%';
  if (prePct) prePct.textContent = '100%';
  if (preloader) {
    preloader.classList.add('is-done');
    setTimeout(() => {
      preloader.style.display = 'none';
      preloader.setAttribute('aria-hidden', 'true');
    }, 750);
  }
  document.body.classList.remove('is-loading');
  introStart = performance.now() + 120;
}

function preTick() {
  if (!preloaderClosed) {
    loadShown += (loadTarget - loadShown) * 0.16;
    if (assetsReady && loadTarget >= 100 && loadShown > 99.2) {
      loadShown = 100;
      if (preBar) preBar.style.width = '100%';
      if (prePct) prePct.textContent = '100%';
      finishPreloader();
    } else {
      const v = Math.max(0, Math.min(100, Math.round(loadShown)));
      if (preBar) preBar.style.width = v + '%';
      if (prePct) prePct.textContent = v + '%';
    }
    requestAnimationFrame(preTick);
  }
}
requestAnimationFrame(preTick);

const fakeProgress = setInterval(() => {
  if (!assetsReady && loadTarget < 88) loadTarget = Math.min(88, loadTarget + 2.4);
}, 100);

/* ---------- Рендерер: прозрачный canvas поверх сетки сайта ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (err) {
  console.error('[tessera-3d] WebGL init error:', err);
  loadTarget = 100;
  assetsReady = true;
  throw err;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.72;
stage.appendChild(renderer.domElement);

/* ---------- Явные размеры контейнера ---------- */
stage.style.minHeight = '450px';
stage.style.width = '100%';
stage.style.height = '100%';

/* ---------- Сцена / камера ---------- */
const scene = new THREE.Scene();
scene.background = null;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 1.0).texture;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);

/* ---------- Pivot: центрирование, вращение, левитация, отдача ---------- */
const BASE_RX = 0.24;
const BASE_RY = -0.14;
const BASE_RZ = 0.045;
const CURSOR_RANGE = 0.6;

const pivot = new THREE.Group();
pivot.rotation.set(BASE_RX, BASE_RY, BASE_RZ);
scene.add(pivot);

let model = null;
let clickImpulse = 0;

/* ---------- Студийный нейтральный свет ---------- */
scene.add(new THREE.AmbientLight(0xffffff, 0.55));

const keyLight = new THREE.DirectionalLight(0xffffff, 1.3);
keyLight.position.set(4, 8, 6);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xeef6ff, 0.75);
rimLight.position.set(-5, 4, -7);
scene.add(rimLight);

/* ---------- Мягкая контактная тень под клавиатурой ---------- */
function makeShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 6, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.9)');
  grad.addColorStop(0.38, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.72, 'rgba(0,0,0,0.16)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const shadowGroup = new THREE.Group();
scene.add(shadowGroup);

const shadowMat = new THREE.MeshBasicMaterial({
  map: makeShadowTexture(),
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
});
const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(4.7, 2.9), shadowMat);
shadowPlane.rotation.x = -Math.PI / 2;
shadowPlane.position.set(0, -1.02, 0.12);
shadowPlane.renderOrder = -1;
shadowGroup.add(shadowPlane);

/* ---------- Атмосферные частицы в цвет темы ---------- */
const PARTICLE_COUNT = 120;
const PARTICLE_PALETTES = {
  obsidian: [0x5c6b4d, 0xe8e4d8],
  graphite: [0x63738c, 0xdfe9ff],
  bone:     [0x94794f, 0xffe0b8],
};

function makeParticleTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.72)');
  grad.addColorStop(0.65, 'rgba(255,255,255,0.18)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const particleBase = new Float32Array(PARTICLE_COUNT * 3);
const particlePhase = new Float32Array(PARTICLE_COUNT);
const particlePositions = new Float32Array(PARTICLE_COUNT * 3);
const particleColors = new Float32Array(PARTICLE_COUNT * 3);
const particleTargets = new Float32Array(PARTICLE_COUNT * 3);

function seeded(i) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

for (let i = 0; i < PARTICLE_COUNT; i++) {
  // равномерное облако вокруг клавиатуры, на разной глубине
  const a = seeded(i) * Math.PI * 2;
  const rad = 1.35 + seeded(i + 17) * 2.05;
  particleBase[i * 3] = Math.cos(a) * rad * 1.12;
  particleBase[i * 3 + 1] = -0.45 + seeded(i + 31) * 2.75;
  particleBase[i * 3 + 2] = Math.sin(a) * rad * 0.72;
  particlePhase[i] = seeded(i + 53) * Math.PI * 2;
}

function applyParticlePalette(name) {
  const pair = PARTICLE_PALETTES[name] || PARTICLE_PALETTES.obsidian;
  const c = new THREE.Color();
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    c.setHex(pair[i % 2]);
    particleTargets[i * 3] = c.r;
    particleTargets[i * 3 + 1] = c.g;
    particleTargets[i * 3 + 2] = c.b;
  }
}
applyParticlePalette('obsidian');
particleColors.set(particleTargets);
particlePositions.set(particleBase);

const particleGeo = new THREE.BufferGeometry();
particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
particleGeo.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));

const particleMat = new THREE.PointsMaterial({
  size: 0.085,
  map: makeParticleTexture(),
  vertexColors: true,
  transparent: true,
  opacity: 0.85,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  sizeAttenuation: true,
});
const particles = new THREE.Points(particleGeo, particleMat);
particles.frustumCulled = false;
scene.add(particles);

/* ---------- Камера: интро-облёт и финальный обзор сверху ---------- */
const DEG = Math.PI / 180;
const CAM_START = { az: 1.18, el: 0.11, r: 3.8 };
const CAM_FINAL = { az: -0.10, el: 76 * DEG, r: 5.0 };

const camVec = new THREE.Vector3();

function setCameraSpherical(az, el, r) {
  camVec.set(r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az));
  camera.position.copy(camVec);
  camera.lookAt(0, 0, 0);
}

function fitCamera() {
  const w = stage.clientWidth || window.innerWidth;
  const h = stage.clientHeight || 450;
  renderer.setSize(w, h, false);
  const aspect = w / h;
  camera.aspect = aspect;

  // расширяем FOV на узких/высоких контейнерах, чтобы модель не обрезалась
  const minHalfTan = 4.6 / (2 * CAM_FINAL.r * aspect);
  camera.fov = Math.max(32, Math.min(62, THREE.MathUtils.radToDeg(2 * Math.atan(minHalfTan))));
  camera.updateProjectionMatrix();
}

let introDone = false;
let controlBlend = 0;

function updateCamera(now) {
  if (introStart > 0 && !introDone) {
    const raw = Math.max(0, Math.min(1, (now - introStart) / INTRO_DURATION));
    const e = 1 - Math.pow(1 - raw, 3); // easeOutCubic
    const az = CAM_START.az + (CAM_FINAL.az - CAM_START.az) * e;
    const el = CAM_START.el + (CAM_FINAL.el - CAM_START.el) * e;
    const r = CAM_START.r + (CAM_FINAL.r - CAM_START.r) * e;
    setCameraSpherical(az, el, r);
    if (raw >= 1) introDone = true;
  } else if (introStart === 0) {
    setCameraSpherical(CAM_START.az, CAM_START.el, CAM_START.r);
  } else {
    setCameraSpherical(CAM_FINAL.az, CAM_FINAL.el, CAM_FINAL.r);
  }
}

/* ---------- Загрузка GLB ---------- */
const loader = new GLTFLoader();
loader.load(
  './keyboard.glb',
  (gltf) => {
    model = gltf.scene;

    // оригинальные меши, UV и текстуры: правим только рендер-настройки
    model.traverse((child) => {
      if (child.isMesh) {
        child.frustumCulled = false;
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            m.side = THREE.DoubleSide;
            m.transparent = false;
            m.opacity = 1;
            if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
            if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
            if (m.envMapIntensity !== undefined) m.envMapIntensity = 0.45;
            m.needsUpdate = true;
          });
        }
      }
    });

    // центрируем внутри pivot, масштаб до maxDim = 3.5
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const scale = 3.5 / maxDim;

    model.position.sub(center);
    const scaled = new THREE.Group();
    scaled.add(model);
    scaled.scale.setScalar(scale);
    pivot.add(scaled);
    pivot.updateMatrixWorld(true);

    fitCamera();

    // стартовая расцветка (Obsidian по умолчанию, либо выбранная до загрузки)
    applyPaletteTargets(window.__pendingPalette || 'obsidian');

    console.log('[tessera-3d] canvas:', renderer.domElement.clientWidth, 'x', renderer.domElement.clientHeight);
    console.log('[tessera-3d] model scale:', scale.toFixed(6), '| maxDim:', maxDim.toFixed(3));

    assetsReady = true;
    loadTarget = 100;
  },
  (ev) => {
    if (ev && ev.total > 0) {
      const p = (ev.loaded / ev.total) * 90;
      loadTarget = Math.max(loadTarget, Math.min(90, p));
    }
  },
  (err) => {
    console.error('[tessera-3d] GLTF load error:', err);
    loadTarget = 100;
    assetsReady = true;
  }
);

/* ---------- Расцветки: плавный тинт модели и частиц ---------- */
const PALETTES = {
  obsidian: { base: 0x2b2e35, glow: 0xc8ff3d },
  graphite: { base: 0x868c96, glow: 0x6e5bff },
  bone:     { base: 0xd3ccbc, glow: 0xef5a1c },
};

const materialStates = new WeakMap();
let activePalette = 'obsidian';

function registerMaterial(m) {
  if (!m || !m.color || materialStates.has(m)) return;
  materialStates.set(m, {
    base: m.color.clone(),
    targetColor: m.color.clone(),
    targetEmissive: m.emissive ? m.emissive.clone() : new THREE.Color(0x000000),
  });
}

function applyPaletteTargets(name) {
  const p = PALETTES[name];
  if (!p) return;
  activePalette = name;
  applyParticlePalette(name);

  if (!model) return;
  const tint = new THREE.Color(p.base);
  const glow = new THREE.Color(p.glow).multiplyScalar(0.14);
  model.traverse((child) => {
    if (child.isMesh && child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (!m || !m.color) return;
        registerMaterial(m);
        const st = materialStates.get(m);
        st.targetColor.copy(st.base).lerp(tint, 0.48);
        if (m.emissive) st.targetEmissive.copy(glow);
      });
    }
  });
}

function setPalette(name) {
  if (!PALETTES[name]) return;
  applyPaletteTargets(name);
}
window.setKeyboardPalette = setPalette;

document.querySelectorAll('[data-palette]').forEach((btn) => {
  btn.addEventListener('click', () => setPalette(btn.dataset.palette));
});

function stepPalette(k) {
  if (model) {
    model.traverse((child) => {
      if (child.isMesh && child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          const st = materialStates.get(m);
          if (!st) return;
          m.color.lerp(st.targetColor, k);
          if (m.emissive) m.emissive.lerp(st.targetEmissive, k);
        });
      }
    });
  }
  const col = particleGeo.attributes.color.array;
  for (let i = 0; i < col.length; i++) {
    col[i] += (particleTargets[i] - col[i]) * k;
  }
  particleGeo.attributes.color.needsUpdate = true;
}

/* ---------- Курсор: инерционное следование ---------- */
let pointerX = 0, pointerY = 0;
let smoothPX = 0, smoothPY = 0;

window.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  const r = stage.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return;
  pointerX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
  pointerY = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
}, { passive: true });

/* ---------- Звук свитчей: Web Audio синтез механического клика ---------- */
const soundBtn = document.getElementById('sound-test');
let audioCtx = null;

function getAudioCtx() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playClick(volume = 1, pitch = 1) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // 1) короткий шумовой «клик» корпуса и стабилизатора
  const dur = 0.055;
  const frames = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const env = Math.pow(1 - i / frames, 2.6);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(2400 * pitch, now);
  bp.Q.setValueAtTime(1.1, now);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.5 * volume, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
  noise.connect(bp).connect(noiseGain).connect(ctx.destination);
  noise.start(now);
  noise.stop(now + dur);

  // 2) верхний «тик» свитча
  const tick = ctx.createOscillator();
  const tickGain = ctx.createGain();
  tick.type = 'triangle';
  tick.frequency.setValueAtTime(1900 * pitch, now);
  tick.frequency.exponentialRampToValueAtTime(900 * pitch, now + 0.025);
  tickGain.gain.setValueAtTime(0.11 * volume, now);
  tickGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.03);
  tick.connect(tickGain).connect(ctx.destination);
  tick.start(now);
  tick.stop(now + 0.03);

  // 3) нижний «thock» по плейту
  const thock = ctx.createOscillator();
  const thockGain = ctx.createGain();
  thock.type = 'sine';
  thock.frequency.setValueAtTime(185 * pitch, now);
  thock.frequency.exponentialRampToValueAtTime(60 * pitch, now + 0.075);
  thockGain.gain.setValueAtTime(0.4 * volume, now);
  thockGain.gain.exponentialRampToValueAtTime(0.0006, now + 0.1);
  thock.connect(thockGain).connect(ctx.destination);
  thock.start(now);
  thock.stop(now + 0.1);
}

if (soundBtn) {
  soundBtn.addEventListener('click', () => {
    playClick(1, 1);
    clickImpulse = Math.min(1.2, clickImpulse + 1);
  });
}

// пасхалка: печать на реальной клавиатуре подпружинивает 3D-модель
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
  if (e.key === 'Escape') return;
  const code = e.keyCode || e.which || 65;
  const pitch = 0.86 + ((code * 37) % 100) / 100 * 0.34;
  playClick(0.8, pitch);
  clickImpulse = Math.min(1.3, clickImpulse + 1);
});

/* ---------- Пауза рендера, когда Hero вне экрана ---------- */
let heroVisible = true;
const heroSection = document.getElementById('hero');
if (heroSection && 'IntersectionObserver' in window) {
  const heroIO = new IntersectionObserver((entries) => {
    heroVisible = entries[0].isIntersecting;
  }, { threshold: 0.01 });
  heroIO.observe(heroSection);
}

window.addEventListener('resize', fitCamera);
if ('ResizeObserver' in window) {
  new ResizeObserver(() => fitCamera()).observe(stage);
}

/* ---------- Цикл рендера ---------- */
let lastTime = performance.now();
let animTime = 0;

function frame(now) {
  requestAnimationFrame(frame);

  if (!heroVisible) {
    lastTime = now;
    return;
  }

  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  animTime += dt;
  const t = animTime;

  const k = 1 - Math.pow(0.001, dt); // плавный коэффициент, независимый от FPS

  // камера: интро-облёт → фиксированный обзор сверху
  updateCamera(now);
  if (introDone || introStart === 0) controlBlend += (1 - controlBlend) * k;

  // инерция курсора
  smoothPX += (pointerX - smoothPX) * 0.07;
  smoothPY += (pointerY - smoothPY) * 0.07;

  const swayX = Math.sin(t * 0.85) * 0.02;
  const swayY = Math.sin(t * 0.6) * 0.028;
  const swayZ = Math.sin(t * 0.72) * 0.012;

  const targetRX = BASE_RX + swayX + smoothPY * CURSOR_RANGE * controlBlend;
  const targetRY = BASE_RY + swayY + smoothPX * CURSOR_RANGE * controlBlend;
  const targetRZ = BASE_RZ + swayZ;

  pivot.rotation.x += (targetRX - pivot.rotation.x) * 0.07;
  pivot.rotation.y += (targetRY - pivot.rotation.y) * 0.07;
  pivot.rotation.z += (targetRZ - pivot.rotation.z) * 0.07;

  // левитация + отдача от клика/печати
  const floatY = Math.sin(t * 1.3) * 0.07 + Math.sin(t * 0.57 + 1.1) * 0.025;
  if (clickImpulse > 0.0005) {
    clickImpulse *= Math.exp(-dt * 9.5);
    pivot.rotation.x -= clickImpulse * 0.028;
  } else {
    clickImpulse = 0;
  }
  pivot.position.y = floatY - clickImpulse * 0.15;
  pivot.position.x = Math.sin(t * 0.45) * 0.02;

  // контактная тень дышит вместе с левитацией
  shadowGroup.position.x = pivot.position.x * 0.9;
  const shScale = 1 - floatY * 0.35 - clickImpulse * 0.03;
  shadowGroup.scale.set(shScale, shScale, 1);
  shadowMat.opacity = 0.35 * (1 - floatY * 0.55);

  // частицы: медленное парение на разной глубине
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const ph = particlePhase[i];
    const ix = i * 3;
    particlePositions[ix] = particleBase[ix] + Math.sin(t * 0.22 + ph) * 0.16;
    particlePositions[ix + 1] = particleBase[ix + 1] + Math.sin(t * 0.42 + ph * 1.63) * 0.14;
    particlePositions[ix + 2] = particleBase[ix + 2] + Math.cos(t * 0.19 + ph * 0.7) * 0.12;
  }
  particleGeo.attributes.position.needsUpdate = true;
  particles.rotation.y = Math.sin(t * 0.08) * 0.08;

  // плавная смена расцветки (модель + частицы)
  stepPalette(k);

  renderer.render(scene, camera);
}

fitCamera();
requestAnimationFrame(frame);
