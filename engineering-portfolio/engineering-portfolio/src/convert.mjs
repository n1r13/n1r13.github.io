// Turns a CAD file into a compact GLB for the web, plus a PNG picture of it.
import { readFile } from 'node:fs/promises';
import { deflateSync, crc32 } from 'node:zlib';
import path from 'node:path';
import occtimportjs from 'occt-import-js';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { Document, Logger, NodeIO, Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { FOV, HOME_DIRECTION, fitDistance, samplePoints } from './camera.js';

export const MODEL_TYPES = ['.step', '.stp', '.iges', '.igs', '.stl', '.glb'];
const DEFAULT_COLOR = [0.3, 0.33, 0.38]; // for parts with no colour in the CAD file

let occt;
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** Returns { glb, png } for one model file. `up` is the axis that points up in the CAD file. */
export async function convert(file, up = 'z') {
  const bytes = new Uint8Array(await readFile(file));
  const ext = path.extname(file).toLowerCase();
  const isGlb = ext === '.glb';
  let parts = isGlb ? await readGlb(bytes) : ext === '.stl' ? readStl(bytes) : await readCad(bytes, ext);
  if (!parts.length) throw new Error('no solid or surface shapes were found in this file');
  if (!isGlb && up === 'z') parts.forEach(standUp);
  parts = mergeByColor(parts);
  for (const p of parts) p.edges = findEdges(p);
  return { glb: isGlb ? bytes : await writeGlb(parts), png: drawPicture(parts) };
}

async function readCad(bytes, ext) {
  occt ??= await occtimportjs();
  const read = ext.startsWith('.st') ? occt.ReadStepFile : occt.ReadIgesFile;
  const result = read(bytes, {
    linearUnit: 'millimeter',
    linearDeflectionType: 'bounding_box_ratio',
    linearDeflection: 0.0008,
    angularDeflection: 0.3,
  });
  if (!result.success) throw new Error('the file could not be read. Try exporting it again as STEP AP214');
  const parts = [];
  for (const m of result.meshes) {
    const position = Float32Array.from(m.attributes.position.array);
    const normal = m.attributes.normal ? Float32Array.from(m.attributes.normal.array) : null;
    const index = Uint32Array.from(m.index.array);
    // Faces can carry their own colour, which wins over the colour of the part.
    const groups = new Map();
    for (const f of m.brep_faces ?? []) {
      const color = f.color ?? m.color ?? DEFAULT_COLOR;
      const key = color.join();
      if (!groups.has(key)) groups.set(key, { color, runs: [] });
      groups.get(key).runs.push(index.subarray(f.first * 3, (f.last + 1) * 3));
    }
    if (!groups.size) groups.set('', { color: m.color ?? DEFAULT_COLOR, runs: [index] });
    for (const { color, runs } of groups.values()) {
      parts.push(compact({ position, normal, index: concat(Uint32Array, runs), color }));
    }
  }
  return parts;
}

function readStl(bytes) {
  const g = new STLLoader().parse(bytes.buffer);
  const position = g.getAttribute('position').array;
  return [{
    position, normal: g.getAttribute('normal').array, color: DEFAULT_COLOR,
    index: Uint32Array.from({ length: position.length / 3 }, (_, i) => i),
  }];
}

async function readGlb(bytes) {
  const doc = await io.readBinary(bytes);
  const parts = [];
  for (const node of doc.getRoot().listNodes()) {
    const matrix = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    for (const prim of node.getMesh()?.listPrimitives() ?? []) {
      if (prim.getMode() !== Primitive.Mode.TRIANGLES) continue;
      const src = prim.getAttribute('POSITION');
      const position = new Float32Array(src.getCount() * 3);
      const v = new THREE.Vector3();
      for (let i = 0; i < src.getCount(); i++) {
        v.fromArray(src.getElement(i, [])).applyMatrix4(matrix).toArray(position, i * 3);
      }
      const index = prim.getIndices()
        ? Uint32Array.from(prim.getIndices().getArray())
        : Uint32Array.from({ length: src.getCount() }, (_, i) => i);
      const c = prim.getMaterial()?.getBaseColorFactor() ?? DEFAULT_COLOR;
      parts.push({ position, normal: null, index, color: c.slice(0, 3) });
    }
  }
  return parts;
}

function concat(Type, arrays) {
  const out = new Type(arrays.reduce((n, a) => n + a.length, 0));
  let at = 0;
  for (const a of arrays) { out.set(a, at); at += a.length; }
  return out;
}

// Keeps only the vertices that the index uses.
function compact({ position, normal, index, color }) {
  const map = new Int32Array(position.length / 3).fill(-1);
  const used = [];
  const next = index.map((v) => {
    if (map[v] < 0) { map[v] = used.length; used.push(v); }
    return map[v];
  });
  const pick = (a) => {
    const out = new Float32Array(used.length * 3);
    used.forEach((v, i) => { for (let k = 0; k < 3; k++) out[i * 3 + k] = a[v * 3 + k]; });
    return out;
  };
  return { position: pick(position), normal: normal && pick(normal), index: next, color };
}

// CAD files usually have Z up, while the web viewer has Y up.
function standUp(part) {
  for (const a of [part.position, part.normal]) {
    for (let i = 0; a && i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], -a[i + 1]];
  }
}

function mergeByColor(parts) {
  const groups = new Map();
  for (const p of parts) {
    p.normal ??= computeNormals(p);
    const key = p.color.map((c) => c.toFixed(3)).join();
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.values()].map((list) => {
    let offset = 0;
    const index = concat(Uint32Array, list.map((p) => {
      const shifted = p.index.map((v) => v + offset);
      offset += p.position.length / 3;
      return shifted;
    }));
    return {
      color: list[0].color, index,
      position: concat(Float32Array, list.map((p) => p.position)),
      normal: concat(Float32Array, list.map((p) => p.normal)),
    };
  });
}

function geometry({ position, index }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
function computeNormals(p) {
  const g = geometry(p);
  g.computeVertexNormals();
  return g.getAttribute('normal').array;
}
const findEdges = (p) => new THREE.EdgesGeometry(geometry(p), 28).getAttribute('position').array;

async function writeGlb(parts) {
  const doc = new Document().setLogger(new Logger(Logger.Verbosity.ERROR));
  const buffer = doc.createBuffer();
  const scene = doc.createScene();
  const accessor = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const edgeMaterial = doc.createMaterial('edges').setBaseColorFactor([0.02, 0.03, 0.06, 1]);
  for (const p of parts) {
    const material = doc.createMaterial('part').setBaseColorFactor([...p.color, 1])
      .setMetallicFactor(0.35).setRoughnessFactor(0.5).setDoubleSided(true);
    const solid = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', accessor('VEC3', p.position))
      .setAttribute('NORMAL', accessor('VEC3', p.normal))
      .setIndices(accessor('SCALAR', p.index));
    scene.addChild(doc.createNode('part').setMesh(doc.createMesh('part').addPrimitive(solid)));
    if (p.edges.length) {
      const lines = doc.createPrimitive().setMode(Primitive.Mode.LINES).setMaterial(edgeMaterial)
        .setAttribute('POSITION', accessor('VEC3', p.edges));
      scene.addChild(doc.createNode('edges').setMesh(doc.createMesh('edges').addPrimitive(lines)));
    }
  }
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16 }));
  return io.writeBinary(doc);
}

// A small software renderer, so that building the site needs no browser or graphics card.
function drawPicture(parts, width = 1200, height = 900, ss = 2) {
  const W = width * ss, H = height * ss;
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const p of parts) for (let i = 0; i < p.position.length; i += 3) box.expandByPoint(v.fromArray(p.position, i));
  const center = box.getCenter(new THREE.Vector3());
  const direction = new THREE.Vector3(...HOME_DIRECTION).normalize();
  const points = samplePoints(parts.map(({ position: a }) => ({
    count: a.length / 3, get: (i) => new THREE.Vector3().fromArray(a, i * 3),
  })), center);
  const distance = fitDistance(points, direction, width / height);
  const camera = new THREE.PerspectiveCamera(FOV, width / height, distance / 100, distance * 10);
  camera.position.copy(center).addScaledVector(direction, distance);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const view = camera.matrixWorldInverse.elements;
  const f = H / 2 / Math.tan((FOV * Math.PI) / 360);
  const project = (a) => {
    const out = new Float32Array(a.length); // x, y in pixels and 1/depth
    for (let i = 0; i < a.length; i += 3) {
      const [x, y, z] = [a[i], a[i + 1], a[i + 2]];
      const w = -1 / (view[2] * x + view[6] * y + view[10] * z + view[14]);
      out[i] = W / 2 + f * w * (view[0] * x + view[4] * y + view[8] * z + view[12]);
      out[i + 1] = H / 2 - f * w * (view[1] * x + view[5] * y + view[9] * z + view[13]);
      out[i + 2] = w;
    }
    return out;
  };
  const depth = new Float32Array(W * H);
  const rgba = new Uint8Array(W * H * 4);
  const key = new THREE.Vector3(0.35, 0.85, 0.45).normalize();
  const srgb = (c) => 255 * Math.min(1, c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

  for (const p of parts) {
    const s = project(p.position), n = p.normal;
    for (let t = 0; t < p.index.length; t += 3) {
      const [a, b, c] = [p.index[t] * 3, p.index[t + 1] * 3, p.index[t + 2] * 3];
      const area = (s[b] - s[a]) * (s[c + 1] - s[a + 1]) - (s[c] - s[a]) * (s[b + 1] - s[a + 1]);
      if (!area) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(s[a], s[b], s[c]))), x1 = Math.min(W - 1, Math.max(s[a], s[b], s[c]));
      const y0 = Math.max(0, Math.ceil(Math.min(s[a + 1], s[b + 1], s[c + 1]))), y1 = Math.min(H - 1, Math.max(s[a + 1], s[b + 1], s[c + 1]));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((s[b] - x) * (s[c + 1] - y) - (s[c] - x) * (s[b + 1] - y)) / area;
        const q = ((s[c] - x) * (s[a + 1] - y) - (s[a] - x) * (s[c + 1] - y)) / area;
        const r = 1 - u - q;
        if (u < 0 || q < 0 || r < 0) continue;
        const z = u * s[a + 2] + q * s[b + 2] + r * s[c + 2], at = y * W + x;
        if (z <= depth[at]) continue;
        depth[at] = z;
        const nx = u * n[a] + q * n[b] + r * n[c], ny = u * n[a + 1] + q * n[b + 1] + r * n[c + 1], nz = u * n[a + 2] + q * n[b + 2] + r * n[c + 2];
        const len = Math.hypot(nx, ny, nz) || 1;
        const light = 0.42 + 0.95 * Math.max(0, (nx * key.x + ny * key.y + nz * key.z) / len) + 0.25 * Math.max(0, nx / len);
        for (let k = 0; k < 3; k++) rgba[at * 4 + k] = srgb(p.color[k] * light);
        rgba[at * 4 + 3] = 255;
      }
    }
  }
  for (const p of parts) {
    const s = project(p.edges);
    for (let i = 0; i < s.length; i += 6) {
      const steps = Math.ceil(Math.max(Math.abs(s[i + 3] - s[i]), Math.abs(s[i + 4] - s[i + 1])));
      if (steps > W * 4) continue;
      for (let j = 0; j <= steps; j++) {
        const t = steps ? j / steps : 0;
        const x = Math.round(s[i] + (s[i + 3] - s[i]) * t), y = Math.round(s[i + 1] + (s[i + 4] - s[i + 1]) * t);
        const z = (s[i + 2] + (s[i + 5] - s[i + 2]) * t) * 1.003;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) {
          const px = x + dx, py = y + dy, at = py * W + px;
          if (px < 0 || py < 0 || px >= W || py >= H || z < depth[at]) continue;
          rgba.set([22, 26, 38, 255], at * 4);
        }
      }
    }
  }
  // Shrink to the final size, which smooths the outlines.
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sum = [0, 0, 0, 0];
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const at = ((y * ss + j) * W + x * ss + i) * 4, alpha = rgba[at + 3];
      for (let k = 0; k < 3; k++) sum[k] += rgba[at + k] * alpha;
      sum[3] += alpha;
    }
    const to = y * (width * 4 + 1) + 1 + x * 4;
    if (sum[3]) for (let k = 0; k < 3; k++) rows[to + k] = sum[k] / sum[3];
    rows[to + 3] = sum[3] / (ss * ss);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
