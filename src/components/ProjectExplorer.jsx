// The interactive part of a project page. Everything a visitor can change lives in one `state` object,
// and the 3D view, the parts list, the details and the buttons are all drawn from it. That is what
// keeps them in step.
import { useEffect, useReducer, useRef } from 'react';
import Stage from './Stage.jsx';
import PartsList from './PartsList.jsx';
import ModelSlider from './ModelSlider.jsx';

const VIEW_BUTTONS = [['home', '3D'], ['front', 'Front'], ['back', 'Back'], ['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']];
const START = { model: 0, selected: null, hovered: null, isolate: false, explode: 0, edges: true };

function reduce(state, action) {
  switch (action.type) {
    case 'select': // `part` is the exact copy that was clicked, so that the name appears beside it
      return { ...state, model: action.model ?? state.model, selected: action.id, part: action.part, isolate: false, hovered: null };
    case 'hover': return { ...state, hovered: action.id, hoveredPart: action.part };
    case 'explode': return { ...state, explode: action.value };
    case 'isolate': return { ...state, isolate: !state.isolate };
    case 'edges': return { ...state, edges: !state.edges };
    case 'model': return { ...START, edges: state.edges, model: action.model, switched: true };
    default: return state;
  }
}

export default function ProjectExplorer({ title, slug, models }) {
  const [state, dispatch] = useReducer(reduce, START);
  const model = models[state.model];
  const { groups, parts } = model;
  const find = (id) => groups.find((g) => g.id === id) ?? null;
  const selected = find(state.selected), hovered = find(state.hovered);
  const groupOf = (part) => groups.find((g) => g.members.includes(part));
  const listed = groups.length > 1 || groups.some((g) => g.note || g.facts);
  const canExplode = parts.some((p) => p.move.some(Boolean));

  const root = useRef(), rig = useRef(null), label = useRef();
  const select = (id, part) => dispatch({ type: 'select', id: id === state.selected ? null : id, part });

  // A selected part gets its own address, such as gearbox.html#part-sun-gear. Links like that also
  // work inside the write-up.
  useEffect(() => {
    const open = (hash) => {
      const id = decodeURIComponent(hash).replace(/^#part-/, '');
      const index = models.findIndex((m) => m.groups.some((g) => g.id === id));
      if (!hash.startsWith('#part-') || index < 0) return false;
      dispatch({ type: 'select', id, model: index });
      root.current.scrollIntoView({ block: 'nearest' });
      return true;
    };
    const click = (e) => {
      const link = e.target.closest?.('a[href^="#part-"]');
      if (link && open(link.getAttribute('href'))) e.preventDefault();
    };
    const change = () => open(location.hash);
    change();
    document.addEventListener('click', click);
    addEventListener('hashchange', change);
    return () => { document.removeEventListener('click', click); removeEventListener('hashchange', change); };
  }, [models]);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!state.selected && !location.hash.startsWith('#part-')) return;
    history.replaceState(history.state, '', state.selected ? `#part-${state.selected}` : location.pathname + location.search);
  }, [state.selected]);

  useEffect(() => {
    const key = (e) => { if (e.key === 'Escape' && !document.fullscreenElement) dispatch({ type: 'select', id: null }); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const named = hovered ?? selected;
  const namedPart = named && ((hovered ? state.hoveredPart : state.part) ?? named.members[0]);
  const fullScreen = () => (document.fullscreenElement ? document.exitFullscreen() : root.current.requestFullscreen?.())?.catch(() => {});

  const several = models.length > 1;

  return (<>
    <div className={`viewer full${listed ? ' listed' : ''}${several ? ' several' : ''}`} ref={root}>
      <div className="view">
        <Stage
          key={model.src} model={model} name={several ? model.label : title} wait={state.switched ? 200 : 0} style={{ viewTransitionName: `model-${slug}` }}
          amount={state.explode} selected={selected} hovered={hovered} isolate={state.isolate} edges={state.edges}
          api={rig} label={label}
          onHover={listed ? (part) => dispatch({ type: 'hover', id: part === null ? null : groupOf(part).id, part }) : undefined}
          onSelect={listed ? (part) => select(groupOf(part).id, part) : undefined}
          onEmpty={() => state.selected && dispatch({ type: 'select', id: null })}
        >
          {listed && <div className="tag" ref={label} data-part={namedPart ?? -1} hidden={!named} aria-hidden="true"><span>{named?.name}</span></div>}
        </Stage>
        <div className="tools">
          {canExplode && (
            <label className="explode">Explode
              <input type="range" min="0" max="1" step="0.005" value={state.explode} onChange={(e) => dispatch({ type: 'explode', value: Number(e.target.value) })} />
            </label>
          )}
          <div className="group" role="group" aria-label="View from">
            {VIEW_BUTTONS.map(([id, text]) => <button key={id} type="button" onClick={() => rig.current?.look(id)}>{text}</button>)}
          </div>
          <div className="group">
            <button type="button" aria-label="Zoom in" onClick={() => rig.current?.nudge(0, 0, 0.8)}>+</button>
            <button type="button" aria-label="Zoom out" onClick={() => rig.current?.nudge(0, 0, 1.25)}>−</button>
            {parts.length > 0 && <button type="button" aria-pressed={state.edges} onClick={() => dispatch({ type: 'edges' })}>Edges</button>}
            <button type="button" className="fullscreen" onClick={fullScreen}>Full screen</button>
          </div>
          <p className="hint">
            <span className="mouse">Drag to turn. {listed && 'Click a part to see its details. '}Scroll to zoom after clicking the model.</span>
            <span className="touch">Drag to turn. {listed && 'Tap a part to see its details. '}Use two fingers to zoom and move.</span>
          </p>
        </div>
      </div>
      {several && <ModelSlider models={models} current={state.model} onChange={(i) => dispatch({ type: 'model', model: i })} />}
      {listed && (
        <PartsList
          groups={groups} selected={selected} hovered={hovered} isolate={state.isolate}
          onSelect={select}
          onHover={(id) => dispatch({ type: 'hover', id })}
          onIsolate={() => dispatch({ type: 'isolate' })}
        />
      )}
    </div>
    {/* What project.md says about this model. It changes with the slider. */}
    {model.note && <article className="plain"><div className="prose"><p>{model.note}</p></div></article>}
  </>);
}
