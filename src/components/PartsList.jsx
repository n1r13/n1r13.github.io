import { useEffect, useRef } from 'react';

const channel = (c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
const css = (color) => `rgb(${color.map(channel).join(' ')})`;
const mm = (n) => (n >= 10 ? Math.round(n) : n);

export default function PartsList({ groups, selected, hovered, isolate, onSelect, onHover, onIsolate }) {
  const list = useRef();
  const total = groups.reduce((n, g) => n + g.members.length, 0);

  // When a part is picked in the 3D view, bring its line into sight. Only the list scrolls, never the page.
  useEffect(() => {
    if (!selected) return undefined;
    const timer = setTimeout(() => {
      const box = list.current, row = box?.querySelector('[data-open=true]');
      if (!row) return;
      const above = row.offsetTop - box.scrollTop, below = above + row.offsetHeight - box.clientHeight;
      if (above < 0 || below > 0) box.scrollTo({ top: above < 0 ? row.offsetTop : box.scrollTop + Math.min(below, above) });
    }, 260); // after the details have opened
    return () => clearTimeout(timer);
  }, [selected]);

  return (
    <aside className="parts">
      <h2>Parts <small>{total}</small></h2>
      <ul ref={list}>
        {groups.map((g) => {
          const open = g === selected;
          return (
            <li key={g.id} data-open={open} className={g === hovered ? 'hovered' : undefined}>
              <button type="button" aria-expanded={open} onClick={() => onSelect(g.id)} onPointerEnter={(e) => e.pointerType === 'mouse' && onHover(g.id)} onPointerLeave={() => onHover(null)}>
                <i style={{ background: css(g.color) }} />
                <span>{g.name}</span>
                {g.members.length > 1 && <b>×{g.members.length}</b>}
              </button>
              <div className="fold" inert={!open}>
                <div>
                  {g.note && <p>{g.note}</p>}
                  <dl>
                    {g.facts?.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                    {g.size && <div><dt>Overall size</dt><dd>About {g.size.map(mm).join(' × ')} mm</dd></div>}
                  </dl>
                  {groups.length > 1 && <button type="button" aria-pressed={isolate && open} onClick={onIsolate}>{isolate && open ? 'Show the other parts' : 'Hide the other parts'}</button>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
