const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const external = (url) => (/^https?:/i.test(url) ? ' rel="noopener"' : '');

function layout(site, { title, description, picture }, assets, main) {
  const base = site.url ? `${String(site.url).replace(/\/$/, '')}/` : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${base ? `<meta property="og:image" content="${esc(base + picture)}">\n` : ''}<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23243494'/%3E%3Cpath d='M16 6l9 5v10l-9 5-9-5V11zM7 11l9 5 9-5M16 16v10' fill='none' stroke='white' stroke-width='2' stroke-linejoin='round'/%3E%3C/svg%3E">
<link rel="stylesheet" href="${assets.css}">
<script type="module" src="${assets.js}"></script>
</head>
<body>
${main}
<footer id="contact">
  <h2>Get in touch</h2>
  <ul>
${site.email ? `    <li><a href="mailto:${esc(site.email)}">${esc(site.email)}</a></li>\n` : ''}${(site.links ?? []).map((l) => `    <li><a href="${esc(l.url)}"${external(l.url)}>${esc(l.label)}</a></li>`).join('\n')}
  </ul>
</footer>
</body>
</html>
`;
}

const nav = (site) => `<nav>
  <a class="name" href="index.html">${esc(site.name)}</a>
  <a href="index.html#projects">Projects</a>
  <a href="index.html#about">About</a>
  <a href="#contact">Contact</a>
</nav>`;

const stage = (p) => `<div class="stage"><img src="${p.models[0].picture}" alt="${esc(p.title)}" width="1200" height="900"></div>
  <p class="status" role="status"></p>`;

export function homePage(site, projects, assets) {
  const hero = projects[0];
  return layout(site, { title: `${site.name}, ${site.headline ?? 'engineering portfolio'}`, description: site.intro, picture: hero.models[0].picture }, assets, `<header class="hero">
${nav(site)}
<div class="intro">
  <h1>${esc(site.headline ?? site.name)}</h1>
  <p>${esc(site.intro)}</p>
</div>
<div class="viewer" data-hero data-src="${hero.models[0].src}" data-name="${esc(hero.title)}">
  <svg class="scribe" viewBox="-300 -300 600 600" aria-hidden="true"><circle r="118"/><circle r="205"/><circle r="272"/><path d="M-300 0H300M0-300V300M-212-212 212 212M-212 212 212-212"/></svg>
  ${stage(hero)}
  <p class="caption"><a href="${hero.slug}.html">${esc(hero.title)}</a><span>Drag to turn it</span></p>
</div>
</header>
<main>
<section id="projects">
  <h2>Projects</h2>
  <div class="cards">
${projects.map((p) => `    <a class="card" href="${p.slug}.html">
      <span class="shot"><img src="${p.models[0].picture}" alt="" width="1200" height="900" loading="lazy"></span>
      <h3>${esc(p.title)}</h3>
      <p>${esc(p.summary)}</p>
    </a>`).join('\n')}
  </div>
</section>
<section id="about">
  <h2>About</h2>
  <div class="prose">${site.about}</div>
</section>
</main>`);
}

export function projectPage(site, p, next, assets) {
  const facts = Object.entries(p.facts ?? {});
  const views = [['home', '3D'], ['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']];
  return layout(site, { title: `${p.title}, ${site.name}`, description: p.summary, picture: p.models[0].picture }, assets, `<header class="title">
${nav(site)}
<h1>${esc(p.title)}</h1>
<p>${esc(p.summary)}</p>
</header>
<main>
<div class="viewer full" data-src="${p.models[0].src}" data-name="${esc(p.title)}">
  ${stage(p)}
  <div class="tools">
${p.models.length > 1 ? `    <div class="group" role="group" aria-label="Model">
${p.models.map((m, i) => `      <button type="button" data-model="${m.src}" aria-pressed="${i === 0}">${esc(m.label)}</button>`).join('\n')}
    </div>\n` : ''}    <div class="group" role="group" aria-label="View from">
${views.map(([id, label]) => `      <button type="button" data-view="${id}">${label}</button>`).join('\n')}
    </div>
    <div class="group">
      <button type="button" data-zoom="0.8" aria-label="Zoom in">+</button>
      <button type="button" data-zoom="1.25" aria-label="Zoom out">−</button>
      <button type="button" data-edges aria-pressed="true">Edges</button>
      <button type="button" data-full>Full screen</button>
    </div>
  </div>
</div>
<p class="hint"><span class="mouse">Drag to turn. Click the model, then scroll to zoom. Right-drag to move it.</span><span class="touch">Drag to turn. Use two fingers to zoom and move.</span></p>
<article${facts.length ? '' : ' class="plain"'}>
${facts.length ? `  <dl>${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(Array.isArray(v) ? v.join(', ') : v)}</dd></div>`).join('')}</dl>\n` : ''}  <div class="prose">${p.body}</div>
</article>
${next !== p ? `<a class="next" href="${next.slug}.html"><span><small>Next project</small>${esc(next.title)}</span><img src="${next.models[0].picture}" alt="" width="1200" height="900" loading="lazy"></a>` : ''}
</main>`);
}
