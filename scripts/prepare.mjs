// Reads site.yml and projects/, converts the models, and leaves everything Astro needs in .generated/.
// It runs by itself at the start of `npm run dev` and `npm run build`.
import { readFile, writeFile, readdir, mkdir, rm, cp, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as yaml } from 'js-yaml';
import { Marked } from 'marked';
import { Color } from 'three';
import { convert, MODEL_TYPES } from './convert.mjs';
import { PART_DIRECTIONS } from './explode.mjs';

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

const converterCode = hash(await readFile(at('scripts/convert.mjs')), await readFile(at('src/camera.js')), await readFile(at('scripts/explode.mjs')), await readFile(at('scripts/stepNames.mjs')), await readFile(at('scripts/stepFacets.mjs')));
async function buildModel(folder, slug, file, up, explode, partDirections, partColors) {
  const source = at(folder, file);
  const id = hash(converterCode, up, explode, JSON.stringify(partDirections), JSON.stringify(partColors), path.extname(file).toLowerCase(), await readFile(source));
  const cached = at('.cache', id);
  if (!(await exists(`${cached}.glb`)) || !(await exists(`${cached}.png`)) || !(await exists(`${cached}.json`))) {
    const started = Date.now();
    let result;
    try {
      result = await convert(source, up, explode, partDirections, partColors);
    } catch (e) {
      throw new ContentError(`${folder}/${file}: ${e.message}`);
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
      groups.set(p.group, { name: p.label, numbered: p.numbered, color: p.color, size: p.size?.map((mm) => Math.round(mm * 10) / 10), members: [], names: [] });
    }
    const group = groups.get(p.group);
    group.members.push(i);
    group.names.push(p.name);
  });
  return { parts: parts.map(({ move }) => ({ move })), groups: [...groups.values()] };
}

// The names that links in the write-up use, such as #part-output-shaft.
function addIds(groups) {
  const used = new Set();
  for (const g of groups) {
    const base = g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'part';
    g.id = base;
    for (let n = 2; used.has(g.id); n++) g.id = `${base}-${n}`;
    used.add(g.id);
  }
}

// Adds the details written under `parts:` in project.md to the matching lines of the parts list.
function addDetails(models, details, where) {
  const groups = models.flatMap((m) => m.groups);
  const titles = new Map(); // applied last, so that every setting can use the names from the CAD file
  for (const [name, value] of Object.entries(details ?? {})) {
    const same = (n) => n.toLowerCase() === name.trim().toLowerCase();
    const matches = groups.filter((g) => same(g.name) || g.names.some(same) || same(g.numbered ?? g.name));
    if (!matches.length) {
      throw new ContentError(`${where}: there is no part called "${name}" in the model. Its parts are: ${groups.map((g) => g.numbered ?? g.name).join(', ') || 'none'}.`);
    }
    const { title, note, explode, color, ...facts } = value !== null && typeof value === 'object' ? value : { note: value };
    if (title) for (const g of matches) titles.set(g, String(title));
    // A direction or colour for one copy must not wipe the note written for all of them.
    if ((explode != null || color != null) && note === undefined && !Object.keys(facts).length) continue;
    for (const g of matches) Object.assign(g, { note: note && String(note), facts: Object.entries(facts).map(([k, v]) => [k, String(v)]) });
  }
  return titles;
}

// The settings under `models:` in project.md, in the order they are written. Each one is matched to
// a model file by its name without the ending. Models that aren't mentioned come last.
function readModels(info, files, where) {
  const nameOf = (f) => path.parse(f).name.toLowerCase();
  const settings = new Map();
  for (const [key, value] of Object.entries(info.models ?? {})) {
    const file = files.find((f) => nameOf(f) === key.trim().toLowerCase() || f.toLowerCase() === key.trim().toLowerCase());
    if (!file) throw new ContentError(`${where}: there is no model file called "${key}" in this folder. The files are: ${files.map((f) => path.parse(f).name).join(', ') || 'none'}.`);
    settings.set(file, value !== null && typeof value === 'object' ? value : { note: value });
  }
  for (const f of files) if (!settings.has(f)) settings.set(f, {});
  return [...settings];
}

function readUp(value, where) {
  const up = String(value).toLowerCase();
  if (!['y', 'z'].includes(up)) throw new ContentError(`${where}: "up" must be y or z.`);
  return up;
}

// The directions set with `explode:` under a part's name in project.md.
function readDirections(details, where) {
  const directions = {};
  for (const [name, value] of Object.entries(details ?? {})) {
    if (value === null || typeof value !== 'object' || value.explode == null) continue;
    const direction = String(value.explode).trim().toLowerCase();
    if (direction === 'auto') continue;
    if (!Object.hasOwn(PART_DIRECTIONS, direction)) {
      throw new ContentError(`${where}: "explode" for the part "${name}" must be auto, ${Object.keys(PART_DIRECTIONS).join(', ')}.`);
    }
    directions[name.trim().toLowerCase()] = direction;
  }
  return directions;
}

function readColor(value, of, where) {
  const color = String(value ?? '').trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(color) && !Object.hasOwn(Color.NAMES, color)) {
    throw new ContentError(`${where}: "color" for ${of} must be a colour code in quotes, such as "#ff8800", or a simple name, such as orange.`);
  }
  return color;
}

// The colours set with `color:` under a part's name in project.md.
function readColors(details, where) {
  const colors = {};
  for (const [name, value] of Object.entries(details ?? {})) {
    if (value === null || typeof value !== 'object' || !('color' in value)) continue;
    colors[name.trim().toLowerCase()] = readColor(value.color, `the part "${name}"`, where);
  }
  return colors;
}

const factList = (facts) => Object.entries(facts ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v)]);

async function readProject(section, slug) {
  const folder = `projects/${section}/${slug}`;
  const where = `${folder}/project.md`;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug) || slug === 'index') {
    throw new ContentError(`${folder}: rename this folder using only small letters, numbers and dashes, such as "robot-arm". It becomes the web address.`);
  }
  const text = await readFile(at(where), 'utf8').catch(() => {
    throw new ContentError(`${folder}: this folder needs a project.md file.`);
  });
  const match = text.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) throw new ContentError(`${where}: start the file with settings between two --- lines. Copy another project to see how.`);
  const info = parseYaml(match[1], where);
  if (!info.title) throw new ContentError(`${where}: add a title.`);
  const up = readUp(info.up ?? 'z', where);
  const explode = info.explode === false ? 'off' : info.explode === true ? 'auto' : String(info.explode ?? 'auto').toLowerCase();
  if (!['auto', 'off', 'x', 'y', 'z'].includes(explode)) throw new ContentError(`${where}: "explode" must be auto, off, x, y or z.`);
  const partDirections = readDirections(info.parts, where);
  const partColors = readColors(info.parts, where);
  if (info.hidden) return null;

  const files = (await readdir(at(folder))).sort();
  const modelFiles = files.filter((f) => MODEL_TYPES.includes(path.extname(f).toLowerCase()));
  const models = [], ownParts = [];
  for (const [file, { title, note, up: ownUp, color, parts, ...facts }] of readModels(info, modelFiles, where)) {
    if (color !== undefined && path.extname(file).toLowerCase() === '.glb') throw new ContentError(`${where}: "color" doesn't work for ${file}, because GLB models keep their own colours.`);
    const wholeModel = color === undefined ? {} : { '*': readColor(color, `the model "${path.parse(file).name}"`, where) };
    const model = await buildModel(folder, slug, file, ownUp == null ? up : readUp(ownUp, where), explode, { ...partDirections, ...readDirections(parts, where) }, { ...wholeModel, ...partColors, ...readColors(parts, where) });
    if (title) model.label = String(title);
    models.push({ ...model, file: path.parse(file).name.toLowerCase(), note: note && String(note), facts: factList(facts) });
    ownParts.push(parts);
  }
  if (!models.length) throw new ContentError(`${folder}: add a model file (${MODEL_TYPES.join(', ')}).`);
  const titles = [addDetails(models, info.parts, where), ...models.map((m, i) => addDetails([m], ownParts[i], where))];
  for (const list of titles) for (const [g, title] of list) g.name = title;
  for (const m of models) addIds(m.groups);
  for (const g of models.flatMap((m) => m.groups)) { delete g.names; delete g.numbered; }
  for (const f of files.filter((f) => IMAGES.includes(path.extname(f).toLowerCase()))) {
    await cp(at(folder, f), at('.generated/public/projects', slug, f));
  }
  return { slug, section, title: String(info.title), summary: String(info.summary ?? ''), order: info.order ?? 1000, facts: factList(info.facts), models, body: markdown(match[2], `projects/${slug}/`) };
}

// One page for each section that has projects. The text at the top of it is section.md in the section's folder.
async function readSection(name, projects) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!slug || slug === 'index') throw new ContentError(`projects/${name}: rename this folder. Its name becomes a web address, so it needs letters or numbers and can't be "index".`);
  const twin = projects.find((p) => p.slug === slug);
  if (twin) throw new ContentError(`projects/${twin.section}/${twin.slug}: rename this folder. The section "${name}" already uses the address ${slug}.html.`);
  const text = await readFile(at('projects', name, 'section.md'), 'utf8').catch(() => '');
  for (const f of (await readdir(at('projects', name))).filter((f) => IMAGES.includes(path.extname(f).toLowerCase()))) {
    await cp(at('projects', name, f), at('.generated/public/projects', slug, f));
  }
  return { name, slug, dark: projects.some((p) => p.section === name && p.dark), body: markdown(text.replace(/^\uFEFF/, ''), `projects/${slug}/`) };
}

// The models that take turns at the top of the home page, from `front:` in site.yml. Each line is a
// project's folder name, or folder/model for one of several models. Without it, the first project is shown.
function readFront(value, projects) {
  const wanted = [value ?? []].flat().map((v) => String(v).trim().toLowerCase());
  // Light mode needs something to show even if every line is a project that only dark mode shows.
  if (!projects.some((p) => !p.dark && wanted.some((w) => w.split('/')[0] === p.slug))) wanted.push((projects.find((p) => !p.dark) ?? projects[0]).slug);
  return wanted.map((line) => {
    const [slug, file] = line.split('/');
    const project = projects.find((p) => p.slug === slug);
    if (!project) throw new ContentError(`site.yml: "front" lists "${line}", but no visible project folder has that name. Use one of: ${projects.map((p) => p.slug).join(', ')}.`);
    const model = file ? project.models.find((m) => m.file === file) : project.models[0];
    if (!model) throw new ContentError(`site.yml: "front" lists "${line}", but that project has no such model. Its models are: ${project.models.map((m) => m.file).join(', ')}.`);
    return { slug, title: project.title, dark: project.dark, src: model.src, picture: model.picture, parts: model.parts };
  });
}

const subfolders = async (dir) => (await readdir(at(dir), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();

async function prepare() {
  await rm(at('.generated'), { recursive: true, force: true });
  await mkdir(at('.generated/public/models'), { recursive: true });
  const site = parseYaml(await readFile(at('site.yml'), 'utf8'), 'site.yml');
  if (!site.name) throw new ContentError('site.yml: add your name.');
  site.about = markdown(String(site.about ?? ''), '');
  if (await exists(at('public'))) await cp(at('public'), at('.generated/public'), { recursive: true });

  // Each folder in projects/ is a section of the home page, and each folder inside that is a project.
  const folders = [];
  for (const section of await subfolders('projects')) {
    if (await exists(at('projects', section, 'project.md'))) {
      throw new ContentError(`projects/${section}: move this project into a section folder, such as "projects/Personal Projects/${section}".`);
    }
    for (const slug of await subfolders(`projects/${section}`)) {
      const twin = folders.find((f) => f.slug === slug);
      if (twin) throw new ContentError(`projects/${section}/${slug}: "${twin.section}" already has a project folder with this name. Rename one, because the name is the web address.`);
      folders.push({ section, slug });
    }
  }
  const sectionNames = await subfolders('projects');
  const darkSections = [site.dark_mode_only ?? []].flat().map((name) => {
    const found = sectionNames.find((s) => s.toLowerCase() === String(name).trim().toLowerCase());
    if (!found) throw new ContentError(`site.yml: "dark_mode_only" lists "${name}", but there is no section folder with that name. The sections are: ${sectionNames.join(', ')}.`);
    return found;
  });
  const projects = [];
  for (const { section, slug } of folders) {
    console.log(slug);
    const project = await readProject(section, slug);
    if (project) projects.push({ ...project, dark: darkSections.includes(section) });
  }
  if (!projects.length) throw new ContentError('projects: add at least one project folder.');
  projects.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
  // Keep each section together. The section holding the first project comes first, and so on.
  const order = [...new Set(projects.map((p) => p.section))];
  projects.sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section));
  const sections = [];
  for (const name of order) {
    const section = await readSection(name, projects);
    const twin = sections.find((s) => s.slug === section.slug);
    if (twin) throw new ContentError(`projects/${name}: rename this folder. "${twin.name}" already uses the address ${section.slug}.html.`);
    sections.push(section);
  }

  const front = readFront(site.front, projects);

  await writeFile(at('.generated/public/.nojekyll'), '');
  await writeFile(at('.generated/site.json'), JSON.stringify({ site, sections, projects, front }, null, 2));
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
