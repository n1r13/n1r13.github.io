// Builds the whole website into dist/. Run it with: npm run build
import { readFile, writeFile, readdir, mkdir, rm, cp, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as yaml } from 'js-yaml';
import { Marked } from 'marked';
import * as esbuild from 'esbuild';
import { convert, MODEL_TYPES } from './convert.mjs';
import { homePage, projectPage } from './pages.mjs';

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

const converterCode = hash(await readFile(at('src/convert.mjs')), await readFile(at('src/camera.js')));
async function buildModel(slug, file, up) {
  const source = at('projects', slug, file);
  const id = hash(converterCode, up, path.extname(file).toLowerCase(), await readFile(source));
  const cached = at('.cache', id);
  if (!(await exists(`${cached}.glb`)) || !(await exists(`${cached}.png`))) {
    const started = Date.now();
    let result;
    try {
      result = await convert(source, up);
    } catch (e) {
      throw new ContentError(`projects/${slug}/${file}: ${e.message}`);
    }
    await mkdir(at('.cache'), { recursive: true });
    await writeFile(`${cached}.glb`, result.glb);
    await writeFile(`${cached}.png`, result.png);
    console.log(`  converted ${file}: ${(result.glb.length / 1e6).toFixed(2)} MB for the web, ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
  const name = `models/${slug}-${id}`;
  await cp(`${cached}.glb`, at('dist', `${name}.glb`));
  await cp(`${cached}.png`, at('dist', `${name}.png`));
  const label = path.parse(file).name.replace(/[-_]+/g, ' ').trim();
  return { src: `${name}.glb`, picture: `${name}.png`, label: label[0].toUpperCase() + label.slice(1) };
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
  if (info.hidden) return null;

  const files = (await readdir(at('projects', slug))).sort();
  const models = [];
  for (const f of files.filter((f) => MODEL_TYPES.includes(path.extname(f).toLowerCase()))) models.push(await buildModel(slug, f, up));
  if (!models.length) throw new ContentError(`projects/${slug}: add a model file (${MODEL_TYPES.join(', ')}).`);
  for (const f of files.filter((f) => IMAGES.includes(path.extname(f).toLowerCase()))) {
    await cp(at('projects', slug, f), at('dist/projects', slug, f));
  }
  return { ...info, slug, models, body: markdown(match[2], `projects/${slug}/`) };
}

async function build() {
  await rm(at('dist'), { recursive: true, force: true });
  await mkdir(at('dist/models'), { recursive: true });
  const site = parseYaml(await readFile(at('site.yml'), 'utf8'), 'site.yml');
  if (!site.name) throw new ContentError('site.yml: add your name.');
  site.about = markdown(String(site.about ?? ''), '');
  if (await exists(at('public'))) await cp(at('public'), at('dist'), { recursive: true });

  const folders = (await readdir(at('projects'), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const projects = [];
  for (const slug of folders) {
    console.log(slug);
    const project = await readProject(slug);
    if (project) projects.push(project);
  }
  if (!projects.length) throw new ContentError('projects: add at least one project folder.');
  projects.sort((a, b) => (a.order ?? 1000) - (b.order ?? 1000) || a.title.localeCompare(b.title));

  const { metafile } = await esbuild.build({
    absWorkingDir: root,
    entryPoints: { viewer: 'src/viewer.js', style: 'src/style.css' },
    entryNames: 'assets/[name]-[hash]', assetNames: 'assets/[name]-[hash]',
    outdir: 'dist', bundle: true, minify: true, format: 'esm', target: 'es2022',
    loader: { '.woff2': 'file' }, metafile: true, logLevel: 'warning',
  });
  const output = (entry) => Object.entries(metafile.outputs).find(([, o]) => o.entryPoint === entry)[0].replace(/^dist\//, '');
  const assets = { js: output('src/viewer.js'), css: output('src/style.css') };

  await writeFile(at('dist/index.html'), homePage(site, projects, assets));
  for (const [i, p] of projects.entries()) {
    await writeFile(at('dist', `${p.slug}.html`), projectPage(site, p, projects[(i + 1) % projects.length], assets));
  }
  await writeFile(at('dist/.nojekyll'), '');
  console.log(`Built ${projects.length} project${projects.length === 1 ? '' : 's'} into dist/`);
}

try {
  await build();
} catch (e) {
  if (!(e instanceof ContentError)) throw e;
  console.error(`\nThe site was not built.\n${e.message}\n`);
  if (process.env.GITHUB_ACTIONS) console.log(`::error::${e.message}`);
  process.exitCode = 1;
}
