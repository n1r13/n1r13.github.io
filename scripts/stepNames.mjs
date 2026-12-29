// Finds part names that the STEP reader misses. Some programs, such as Onshape, call every component of
// an assembly "0", or put several solids in one component, and write the real name somewhere else.
const TEXT = "'((?:[^']|'')*)'";
const find = (text, pattern) => text.matchAll(new RegExp(pattern.replaceAll(' ', '\\s*'), 'g'));
const decode = (bytes) => Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1');

/** Different components that share one name get the name of their shape instead. Returns the file's bytes. */
export function nameProducts(bytes) {
  const text = decode(bytes);
  const products = new Map([...find(text, `#(\\d+) = PRODUCT \\( '(?:[^']|'')*' , ${TEXT}`)].map((m) => [m[1], m[2]]));
  const uses = new Map();
  for (const name of products.values()) uses.set(name, (uses.get(name) ?? 0) + 1);
  if (![...uses.values()].some((n) => n > 1)) return bytes;

  // product <- formation <- definition <- definition shape <- link to the shape, which has the name
  const table = (pattern) => new Map([...find(text, pattern)].map((m) => [m[1], m[2]]));
  const formations = table(`#(\\d+) = PRODUCT_DEFINITION_FORMATION\\w* \\( ${TEXT} , ${TEXT} , #(\\d+)`.replaceAll(TEXT, "'(?:[^']|'')*'"));
  const definitions = table("#(\\d+) = PRODUCT_DEFINITION \\( '(?:[^']|'')*' , '(?:[^']|'')*' , #(\\d+)");
  const shapes = table("#(\\d+) = PRODUCT_DEFINITION_SHAPE \\( '(?:[^']|'')*' , (?:'(?:[^']|'')*'|\\$) , #(\\d+)");
  const titles = table(`#(\\d+) = \\w*SHAPE_REPRESENTATION \\( ${TEXT}`);
  const better = new Map();
  for (const [, shape, title] of find(text, 'SHAPE_DEFINITION_REPRESENTATION \\( #(\\d+) , #(\\d+)')) {
    const product = formations.get(definitions.get(shapes.get(shape)));
    if (uses.get(products.get(product)) > 1 && titles.get(title)?.trim()) better.set(product, titles.get(title));
  }
  if (!better.size) return bytes;
  const renamed = text.replace(new RegExp(`(#(\\d+)\\s*=\\s*PRODUCT\\s*\\(\\s*'(?:[^']|'')*'\\s*,\\s*)${TEXT}`, 'g'), (all, start, id) => (better.has(id) ? `${start}'${better.get(id)}'` : all));
  return new Uint8Array(Buffer.from(renamed, 'latin1'));
}

/** Solids that share a component get their own names, if their number of faces shows which is which. */
export function nameSolids(bytes, { root, meshes }, names) {
  const shared = [];
  const walk = (node) => {
    if (node.meshes.length > 1) shared.push(...node.meshes.filter((i) => !meshes[i].name?.trim()));
    node.children.forEach(walk);
  };
  walk(root);
  if (!shared.length) return;
  const text = decode(bytes);
  const faces = new Map([...find(text, "#(\\d+) = CLOSED_SHELL \\( '(?:[^']|'')*' , \\(([^)]*)\\)")].map((m) => [m[1], m[2].split(',').length]));
  const byFaces = new Map();
  for (const [, name, shell] of find(text, `(?:MANIFOLD_SOLID_BREP|BREP_WITH_VOIDS) \\( ${TEXT} , #(\\d+)`)) {
    const n = faces.get(shell);
    if (!byFaces.has(n)) byFaces.set(n, new Set());
    byFaces.get(n).add(name.trim());
  }
  for (const i of shared) {
    const [name, ...others] = byFaces.get(meshes[i].brep_faces?.length) ?? [];
    if (name && !others.length && !name.includes('\\')) names[i] = name.replaceAll("''", "'");
  }
}
