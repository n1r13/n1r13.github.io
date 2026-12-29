// Reads the triangle meshes in a STEP file, which the STEP reader skips. Programs that mix scanned or
// imported meshes with normal CAD shapes, such as Onshape, save the mesh part of a model this way.

/** Returns one { name, position, normal, index } for each mesh, in millimetres. */
export function readFacets(bytes) {
  if (Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).indexOf('TRIANGULATED_FACE') < 0) return [];
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1');
  const unit = text.match(/SI_UNIT\s*\(\s*(\.\w+\.|\$)\s*,\s*\.METRE\.\s*\)/)?.[1];
  const scale = { '.MILLI.': 1, '.CENTI.': 10, $: 1000 }[unit];
  // In an assembly each mesh would also have to be moved to its place, which this doesn't do.
  if (!scale || /NEXT_ASSEMBLY_USAGE_OCCURRENCE/.test(text)) {
    console.warn('  This STEP file contains meshes that could not be added, so surfaces may be missing. Exporting it as STL or GLB keeps them.');
    return [];
  }
  const all = (type) => [...text.matchAll(new RegExp(`#(\\d+)\\s*=\\s*${type}\\s*(\\([^;]*\\))\\s*;`, 'g'))];
  const points = new Map(all('COORDINATES_LIST').map((m) => [Number(m[1]), values(m[2]).at(-1)]));
  const faces = new Map();
  for (const [, id, type, body] of text.matchAll(/#(\d+)\s*=\s*(COMPLEX_TRIANGULATED_FACE|TRIANGULATED_FACE)\s*(\([^;]*\))\s*;/g)) {
    const [, list, , normals, , numbers, ...rest] = values(body);
    faces.set(Number(id), { points: points.get(list), normals, numbers, triangles: type.startsWith('C') ? unroll(...rest) : rest[0] });
  }
  return all('TESSELLATED_(?:SHELL|SOLID)').map(([, , body]) => {
    const [name, items] = values(body);
    const position = [], normal = [], index = [];
    for (const face of items.map((id) => faces.get(id)).filter((f) => f?.points)) {
      const start = position.length / 3;
      const count = face.numbers.length || face.points.length;
      for (let i = 0; i < count; i++) {
        for (const v of face.points[face.numbers.length ? face.numbers[i] - 1 : i]) position.push(v * scale);
        const n = face.normals[face.normals.length === 1 ? 0 : i];
        if (n) normal.push(...n);
      }
      for (const triangle of face.triangles) for (const i of triangle) index.push(start + i - 1);
    }
    return {
      name, position: Float32Array.from(position), index: Uint32Array.from(index),
      normal: normal.length === position.length ? Float32Array.from(normal) : null,
    };
  }).filter((m) => m.index.length);
}

// Strips and fans are shorter ways to write rows and circles of triangles.
function unroll(strips, fans) {
  const out = [];
  for (const s of strips) for (let i = 2; i < s.length; i++) out.push(i % 2 ? [s[i - 1], s[i - 2], s[i]] : [s[i - 2], s[i - 1], s[i]]);
  for (const f of fans) for (let i = 2; i < f.length; i++) out.push([f[0], f[i - 1], f[i]]);
  return out.filter(([a, b, c]) => a !== b && b !== c && a !== c);
}

// Turns the values of a STEP line into arrays, numbers and text.
function values(body) {
  const names = [];
  const json = body
    .replace(/'((?:[^']|'')*)'/g, (_, s) => `"${names.push(s.replaceAll("''", "'")) - 1}"`)
    .replace(/[\s#]/g, '').replaceAll('$', 'null').replaceAll('(', '[').replaceAll(')', ']')
    .replace(/(\d)\.(?!\d)/g, '$1.0');
  return JSON.parse(json, (_, v) => (typeof v === 'string' ? names[v] : v));
}
