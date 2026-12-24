// Moves the camera: turning, zooming, standard views, and flying to the selected part.
import { Box3, MathUtils, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { HOME_DIRECTION, fitDistance } from './camera.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const VIEWS = {
  home: HOME_DIRECTION, front: [0, 0, 1], back: [0, 0, -1],
  right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001],
};

export class CameraRig {
  constructor({ camera, canvas, pieces, moves, hero, redraw }) {
    Object.assign(this, { camera, canvas, hero, redraw, amount: 0, members: null, flight: null });
    this.moves = pieces.map((_, i) => new Vector3(...(moves[i] ?? [0, 0, 0])));
    this.samples = sample(pieces);
    this.middles = this.samples.map((points) => new Box3().setFromPoints(points).getCenter(new Vector3()));
    this.aspect = camera.aspect;

    const controls = this.controls = new OrbitControls(camera, canvas);
    controls.enableDamping = !calm;
    controls.dampingFactor = 0.12;
    controls.enableZoom = false; // the wheel scrolls the page until the model is clicked
    controls.enablePan = !hero;
    controls.autoRotate = hero && !calm;
    controls.autoRotateSpeed = 0.9;
    if (hero) canvas.style.touchAction = 'pan-y';
    controls.addEventListener('change', redraw);

    this.listening = new AbortController();
    const on = (target, type, fn) => target.addEventListener(type, fn, { signal: this.listening.signal });
    on(canvas, 'pointerdown', () => {
      controls.autoRotate = false;
      this.flight = null;
      if (!hero) controls.enableZoom = true;
    });
    on(canvas, 'pointerleave', (e) => { if (e.pointerType === 'mouse' && !e.buttons) controls.enableZoom = false; });
    on(canvas, 'keydown', (e) => {
      const step = Math.PI / 18;
      const move = {
        ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
        '+': [0, 0, 0.85], '=': [0, 0, 0.85], '-': [0, 0, 1.18],
      }[e.key];
      if (!move || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.nudge(...move);
    });
    this.visible = true;
    this.watcher = new IntersectionObserver((entries) => { this.visible = entries.at(-1).isIntersecting; redraw(); });
    this.watcher.observe(canvas);

    this.measure();
    const size = new Box3().setFromPoints(this.points).getSize(new Vector3()).length();
    camera.near = size / 200;
    camera.far = size * 40;
    camera.updateProjectionMatrix();
    controls.minDistance = size * 0.05;
    controls.maxDistance = size * 10;
    this.look('home', true);
  }

  dispose() {
    this.listening.abort();
    this.watcher.disconnect();
    this.controls.dispose();
  }

  /** Middle of one part, where it is right now. */
  centerOf(part, out) {
    return out.copy(this.middles[part]).addScaledVector(this.moves[part], this.amount);
  }

  // Measures what the camera should frame: the selected parts, or the whole model.
  measure() {
    const list = this.members ?? this.samples.keys();
    const points = [];
    for (const i of list) for (const p of this.samples[i]) points.push(p.clone().addScaledVector(this.moves[i], this.amount));
    this.center = new Box3().setFromPoints(points).getCenter(new Vector3());
    this.points = points.map((p) => p.sub(this.center));
  }

  distanceFor(dir, aspect = this.aspect) {
    if (this.hero) { // it turns by itself, so it has to fit from every side
      const axis = new Vector3(0, 1, 0);
      return Math.max(...Array.from({ length: 12 }, (_, i) => fitDistance(this.points, dir.clone().applyAxisAngle(axis, (i * Math.PI) / 6), aspect)));
    }
    return fitDistance(this.points, dir, aspect, this.members ? this.room : undefined);
  }

  offset() {
    return new Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target));
  }

  setAmount(amount) {
    if (amount === this.amount) return;
    const out = this.offset(), dir = new Vector3().setFromSpherical(out);
    const center = this.center, before = this.distanceFor(dir);
    this.amount = amount;
    this.measure();
    const flying = this.flight;
    this.flight = null;
    if (flying) {
      this.fly(flying.dir, true);
      return;
    }
    const shift = this.controls.target.clone().sub(center);
    out.radius *= this.distanceFor(dir) / before; // keep it all in view
    this.controls.target.copy(this.center).add(shift);
    this.camera.position.setFromSpherical(out).add(this.controls.target);
    this.redraw();
  }

  /** Flies to some of the parts, or back out to the whole model with null. */
  focus(members) {
    if (members === this.members) return;
    this.members = null;
    this.measure();
    const whole = new Box3().setFromPoints(this.points).getSize(new Vector3()).length();
    this.members = members;
    this.measure();
    if (members) {
      // Small parts keep more space around them, so that visitors can see where they sit.
      const part = new Box3().setFromPoints(this.points).getSize(new Vector3()).length();
      this.room = MathUtils.clamp((0.4 * whole) / part, 1.35, 6);
    }
    this.fly(this.flight?.dir ?? this.camera.position.clone().sub(this.controls.target));
  }

  look(view, instant) {
    this.controls.autoRotate = this.hero && instant && !calm;
    this.fly(new Vector3(...VIEWS[view]), instant);
  }

  fly(dir, instant) {
    dir = dir.clone().normalize();
    const to = new Spherical().setFromVector3(dir.clone().multiplyScalar(this.distanceFor(dir))).makeSafe();
    const from = this.offset();
    while (to.theta - from.theta > Math.PI) from.theta += 2 * Math.PI;
    while (from.theta - to.theta > Math.PI) from.theta -= 2 * Math.PI;
    this.flight = { t: instant || calm ? 1 : 0, dir, from, to, target0: this.controls.target.clone(), target1: this.center.clone() };
    this.redraw();
  }

  nudge(dTheta, dPhi, zoom = 1) {
    this.controls.autoRotate = false;
    this.flight = null;
    const s = this.offset();
    s.theta += dTheta;
    s.phi += dPhi;
    s.radius = MathUtils.clamp(s.radius * zoom, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.setFromSpherical(s.makeSafe()).add(this.controls.target);
    this.redraw();
  }

  resize(aspect) {
    if (Math.abs(aspect - this.aspect) < 0.01) return;
    const home = new Vector3(...HOME_DIRECTION).normalize();
    const s = this.offset();
    s.radius *= this.distanceFor(home, aspect) / this.distanceFor(home);
    this.aspect = aspect;
    if (this.flight) this.fly(this.flight.dir, true);
    else this.camera.position.setFromSpherical(s).add(this.controls.target);
    this.redraw();
  }

  /** Runs once per frame. Returns true while something is still moving. */
  update(dt) {
    if (!this.visible) return false;
    const f = this.flight;
    if (f) {
      f.t = Math.min(1, f.t + dt / 0.55);
      const e = 1 - (1 - f.t) ** 3;
      this.controls.target.lerpVectors(f.target0, f.target1, e);
      const s = new Spherical(
        MathUtils.lerp(f.from.radius, f.to.radius, e),
        MathUtils.lerp(f.from.phi, f.to.phi, e),
        MathUtils.lerp(f.from.theta, f.to.theta, e));
      this.camera.position.setFromSpherical(s).add(this.controls.target);
      if (f.t === 1) this.flight = null;
    }
    const moving = this.controls.update(dt);
    return Boolean(this.flight) || moving || this.controls.autoRotate;
  }
}

// A few thousand points spread over the model, with at least a handful on every part.
function sample(pieces) {
  const total = pieces.reduce((n, p) => n + p.meshes.reduce((m, o) => m + o.geometry.attributes.position.count, 0), 0);
  const step = Math.max(1, Math.floor(total / 6000));
  return pieces.map(({ meshes }) => meshes.flatMap((o) => {
    const at = o.geometry.attributes.position, points = [];
    const every = Math.max(1, Math.min(step, Math.floor(at.count / 24)));
    for (let i = 0; i < at.count; i += every) points.push(new Vector3().fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld));
    return points;
  }));
}
