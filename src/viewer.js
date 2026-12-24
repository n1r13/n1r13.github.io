import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FOV, HOME_DIRECTION, fitDistance, samplePoints } from './camera.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const VIEWS = {
  home: HOME_DIRECTION, front: [0, 0, 1], back: [0, 0, -1],
  right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001],
};

function start(root) {
  const stage = root.querySelector('.stage');
  const status = root.querySelector('.status');
  const hero = root.hasAttribute('data-hero');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    status.textContent = 'This browser can’t show 3D, so here is a picture of the model.';
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;

  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.8;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 1000);
  scene.add(camera);
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-0.6, 1, 0.5); // moves with the camera, so no side is ever dark
  camera.add(key, key.target);
  key.target.position.set(0, 0, -1);

  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `3D model of ${root.dataset.name}. Use the arrow keys to turn it and plus or minus to zoom.`);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !calm;
  controls.dampingFactor = 0.12;
  controls.enableZoom = false; // the wheel scrolls the page until the model is clicked
  controls.enablePan = !hero;
  controls.autoRotate = hero && !calm;
  controls.autoRotateSpeed = 0.9;
  if (hero) canvas.style.touchAction = 'pan-y';

  let model, center, points, flight, visible = true, queued = false, last = 0;
  const draw = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  function frame(now) {
    queued = false;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!model || !visible) return;
    if (flight) {
      const t = Math.min(1, (now - flight.t0) / 450), e = 1 - (1 - t) ** 3;
      controls.target.lerpVectors(flight.target0, flight.target1, e);
      const s = new THREE.Spherical(
        THREE.MathUtils.lerp(flight.from.radius, flight.to.radius, e),
        THREE.MathUtils.lerp(flight.from.phi, flight.to.phi, e),
        THREE.MathUtils.lerp(flight.from.theta, flight.to.theta, e));
      camera.position.setFromSpherical(s).add(controls.target);
      if (t === 1) flight = null;
      draw();
    }
    const moving = controls.update(dt);
    renderer.render(scene, camera);
    if (moving || controls.autoRotate) draw();
  }
  controls.addEventListener('change', draw);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; draw(); }).observe(root);

  // The model on the home page turns by itself, so it has to fit from every side.
  function distanceFor(dir, aspect) {
    if (!hero) return fitDistance(points, dir, aspect);
    const axis = new THREE.Vector3(0, 1, 0);
    return Math.max(...Array.from({ length: 12 }, (_, i) => fitDistance(points, dir.clone().applyAxisAngle(axis, (i * Math.PI) / 6), aspect)));
  }
  const offset = () => new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  function look(direction, instant) {
    const dir = new THREE.Vector3(...direction).normalize();
    const distance = distanceFor(dir, camera.aspect);
    const to = new THREE.Spherical().setFromVector3(dir.multiplyScalar(distance)).makeSafe();
    const from = offset();
    while (to.theta - from.theta > Math.PI) from.theta += 2 * Math.PI;
    while (from.theta - to.theta > Math.PI) from.theta -= 2 * Math.PI;
    flight = { t0: instant || calm ? -1e9 : performance.now(), from, to, target0: controls.target.clone(), target1: center.clone() };
    draw();
  }
  function nudge(dTheta, dPhi, zoom = 1) {
    if (!model) return;
    controls.autoRotate = false;
    flight = null;
    const s = offset();
    s.theta += dTheta; s.phi += dPhi;
    s.radius = THREE.MathUtils.clamp(s.radius * zoom, controls.minDistance, controls.maxDistance);
    camera.position.setFromSpherical(s.makeSafe()).add(controls.target);
    draw();
  }

  let width = 0;
  new ResizeObserver(() => {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const before = camera.aspect;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (model && Math.abs(before - camera.aspect) > 0.01 && width !== w) {
      const s = offset();
      const home = new THREE.Vector3(...HOME_DIRECTION);
      s.radius *= distanceFor(home, camera.aspect) / distanceFor(home, before);
      camera.position.setFromSpherical(s).add(controls.target);
    }
    width = w;
    draw();
  }).observe(stage);

  let request = 0;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  function load(src) {
    const mine = ++request;
    status.textContent = 'Loading the 3D model…';
    loader.load(src, ({ scene: loaded }) => {
      if (mine !== request) return;
      if (model) {
        scene.remove(model);
        model.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      }
      model = loaded;
      model.traverse((o) => {
        if (o.isMesh) Object.assign(o.material, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      });
      showEdges();
      scene.add(model);
      const box = new THREE.Box3().setFromObject(model);
      center = box.getCenter(new THREE.Vector3());
      const meshes = [];
      model.traverse((o) => {
        if (!o.isMesh) return;
        const p = o.geometry.getAttribute('position');
        meshes.push({ count: p.count, get: (i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld) });
      });
      points = samplePoints(meshes, center);
      const size = box.getSize(new THREE.Vector3()).length();
      camera.near = size / 200; camera.far = size * 40;
      camera.updateProjectionMatrix();
      controls.minDistance = size * 0.15; controls.maxDistance = size * 10;
      look(HOME_DIRECTION, true);
      if (!canvas.isConnected) stage.append(canvas);
      root.classList.add('ready');
      status.textContent = '';
    }, (e) => {
      if (mine === request && e.lengthComputable) status.textContent = `Loading the 3D model… ${Math.round((100 * e.loaded) / e.total)}%`;
    }, (error) => {
      console.error(error);
      if (mine === request) status.textContent = 'The 3D model didn’t load. Reload the page to try again.';
    });
  }

  const edges = root.querySelector('[data-edges]');
  function showEdges() {
    const on = !edges || edges.getAttribute('aria-pressed') === 'true';
    model?.traverse((o) => { if (o.isLineSegments) o.visible = on; });
    draw();
  }
  edges?.addEventListener('click', () => {
    edges.setAttribute('aria-pressed', String(edges.getAttribute('aria-pressed') !== 'true'));
    showEdges();
  });

  canvas.addEventListener('pointerdown', () => {
    controls.autoRotate = false;
    flight = null;
    if (!hero) controls.enableZoom = true;
    root.classList.add('touched');
  });
  root.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !e.buttons) controls.enableZoom = false; });
  canvas.addEventListener('keydown', (e) => {
    const step = Math.PI / 18;
    const move = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
      '+': [0, 0, 0.85], '=': [0, 0, 0.85], '-': [0, 0, 1.18],
    }[e.key];
    if (!move || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    nudge(...move);
  });
  for (const b of root.querySelectorAll('[data-view]')) b.addEventListener('click', () => {
    if (!model) return;
    controls.autoRotate = false;
    look(VIEWS[b.dataset.view]);
  });
  for (const b of root.querySelectorAll('[data-zoom]')) b.addEventListener('click', () => nudge(0, 0, Number(b.dataset.zoom)));
  for (const b of root.querySelectorAll('[data-model]')) b.addEventListener('click', () => {
    for (const o of root.querySelectorAll('[data-model]')) o.setAttribute('aria-pressed', String(o === b));
    load(b.dataset.model);
  });
  const full = root.querySelector('[data-full]');
  if (full && !document.fullscreenEnabled) full.hidden = true;
  full?.addEventListener('click', () => {
    (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(() => { full.hidden = true; });
  });
  load(root.dataset.src);
}

document.querySelectorAll('.viewer').forEach(start);
