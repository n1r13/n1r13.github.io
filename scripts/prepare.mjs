// Reads site.yml and projects/, converts the models, and leaves everything Astro needs in .generated/.
// It runs by itself at the start of `npm run dev` and `npm run build`.
import { readFile, writeFile, readdir, mkdir, rm, cp, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as yaml } from 'js-yaml';
import { Marked } from 'marked';
import { convert, MODEL_TYPES } from './convert.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(root, ...p);
const hash = (...parts) => parts.reduce((h, p) => h.update(p), createHash('sha256')).digest('hex').slice(0, 10);
const exists = (f) => access(f).then(() => true, () => false);
const IMAGES = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'];

class ContentError extends Error {}

function parseYaml(text, where) {
  try {
    return yaml(text) ?? {};
  } catch (e) {
    throw new ContentError(`${where}: the settings can't be read. ${e.reason ?? e.message}. If a value contains a colon, put it in "quotes".`);
  }
}

function markdown(text, imageFolder) {
  const marked = new Marked({
    walkTokens(token) {
      if (token.type === 'image' && !/^([a-z]+:|\/)/i.test(token.href)) token.href = imageFolder + token.href.replace(/^\.\//, '');
    },
  });
  return marked.parse(text);
}

const converterCode = hash(await readFile(at('scripts/convert.mjs')), await readFile(at('src/camera.js')), await readFile(at('scripts/explode.mjs')));
async function buildModel(slug, file, up, explode) {
  const source = at('projects', slug, file);
  const id = hash(converterCode, up, explode, path.extname(file).toLowerCase(), await readFile(source));
  const cached = at('.cache', id);
  if (!(await exists(`${cached}.glb`)) || !(await exists(`${cached}.png`)) || !(await exists(`${cached}.json`))) {
    const started = Date.now();
    let result;
    try {
      result = await convert(source, up, explode);
    } catch (e) {
      throw new ContentError(`projects/${slug}/${file}: ${e.message}`);
    }
    await mkdir(at('.cache'), { recursive: true });
    await writeFile(`${cached}.glb`, result.glb);
    await writeFile(`${cached}.png`, result.png);
    await writeFile(`${cached}.json`, JSON.stringify(result.parts));
    console.log(`  converted ${file}: ${(result.glb.length / 1e6).toFixed(2)} MB for the web, ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
  const name = `models/${slug}-${id}`;
  await cp(`${cached}.glb`, at('.generated/public', `${name}.glb`));
  await cp(`${cached}.png`, at('.generated/public', `${name}.png`));
  const label = path.parse(file).name.replace(/[-_]+/g, ' ').trim();
  const { parts, groups } = groupParts(JSON.parse(await readFile(`${cached}.json`, 'utf8')));
  return { src: `${name}.glb`, picture: `${name}.png`, label: label[0].toUpperCase() + label.slice(1), parts, groups };
}

// The parts list: one line for each different part, with the numbers of its copies.
function groupParts(parts) {
  const groups = new Map();
  parts.forEach((p, i) => {
    if (!groups.has(p.group)) {
      groups.set(p.group, { name: p.label, color: p.color, size: p.size?.map((mm) => Math.round(mm * 10) / 10), members: [], names: [] });
    }
    const group = groups.get(p.group);
    group.members.push(i);
    group.names.push(p.name);
  });
  const used = new Set();
  for (const g of groups.values()) {
    const base = g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part';
    g.id = base;
    for (let n = 2; used.has(g.id); n++) g.id = `${base}-${n}`;
    used.add(g.id);
  }
  return { parts: parts.map(({ move }) => ({ move })), groups: [...groups.values()] };
}

// Adds the details written under `parts:` in project.md to the matching lines of the parts list.
function addDetails(models, details, where) {
  const groups = models.flatMap((m) => m.groups);
  for (const [name, value] of Object.entries(details ?? {})) {
    const same = (n) => n.toLowerCase() === name.trim().toLowerCase();
    const matches = groups.filter((g) => same(g.name) || g.names.some(same));
    if (!matches.length) {
      throw new ContentError(`${where}: there is no part called "${name}" in the model. Its parts are: ${groups.map((g) => g.name).join(', ') || 'none'}.`);
    }
    const { note, ...facts } = value !== null && typeof value === 'object' ? value : { note: value };
    for (const g of matches) Object.assign(g, { note: note && String(note), facts: Object.entries(facts).map(([k, v]) => [k, String(v)]) });
  }
  for (const g of groups) delete g.names;
}

async function readProject(slug) {
  const where = `projects/${slug}/project.md`;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || slug === 'index') {
    throw new ContentError(`projects/${slug}: rename this folder using only small letters, numbers and dashes, such as "robot-arm". It becomes the web address.`);
  }
  const text = await readFile(at(where), 'utf8').catch(() => {
    throw new ContentError(`projects/${slug}: this folder needs a project.md file.`);
  });
  const match = text.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new ContentError(`${where}: start the file with settings between two --- lines. Copy another project to see how.`);
  const info = parseYaml(match[1], where);
  if (!info.title) throw new ContentError(`${where}: add a title.`);
  const up = String(info.up ?? 'z').toLowerCase();
  if (!['y', 'z'].includes(up)) throw new ContentError(`${where}: "up" must be y or z.`);
  const explode = info.explode === false ? 'off' : info.explode === true ? 'auto' : String(info.explode ?? 'auto').toLowerCase();
  if (!['auto', 'off', 'x', 'y', 'z'].includes(explode)) throw new ContentError(`${where}: "explode" must be auto, off, x, y or z.`);
  if (info.hidden) return null;

  const files = (await readdir(at('projects', slug))).sort();
  const models = [];
  for (const f of files.filter((f) => MODEL_TYPES.includes(path.extname(f).toLowerCase()))) models.push(await buildModel(slug, f, up, explode));
  if (!models.length) throw new ContentError(`projects/${slug}: add a model file (${MODEL_TYPES.join(', ')}).`);
  addDetails(models, info.parts, where);
  for (const f of files.filter((f) => IMAGES.includes(path.extname(f).toLowerCase()))) {
    await cp(at('projects', slug, f), at('.generated/public/projects', slug, f));
  }
  return { slug, title: String(info.title), summary: String(info.summary ?? ''), order: info.order ?? 1000, facts: Object.entries(info.facts ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v)]), models, body: markdown(match[2], `projects/${slug}/`) };
}

async function prepare() {
  await rm(at('.generated'), { recursive: true, force: true });
  await mkdir(at('.generated/public/models'), { recursive: true });
  const site = parseYaml(await readFile(at('site.yml'), 'utf8'), 'site.yml');
  if (!site.name) throw new ContentError('site.yml: add your name.');
  site.about = markdown(String(site.about ?? ''), '');
  if (await exists(at('public'))) await cp(at('public'), at('.generated/public'), { recursive: true });

  const folders = (await readdir(at('projects'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const projects = [];
  for (const slug of folders) {
    console.log(slug);
    const project = await readProject(slug);
    if (project) projects.push(project);
  }
  if (!projects.length) throw new ContentError('projects: add at least one project folder.');
  projects.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

  await writeFile(at('.generated/public/.nojekyll'), '');
  await writeFile(at('.generated/site.json'), JSON.stringify({ site, projects }, null, 2));
  console.log(`Prepared ${projects.length} project${projects.length === 1 ? '' : 's'}`);
}

try {
  await prepare();
} catch (e) {
  if (!(e instanceof ContentError)) throw e;
  console.error(`\nThe site was not built.\n${e.message}\n`);
  if (process.env.GITHUB_ACTIONS) console.log(`::error::${e.message}`);
  process.exitCode = 1;
}
