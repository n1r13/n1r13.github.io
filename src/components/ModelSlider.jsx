// Moves between the models of a project that has more than one.
import { useEffect } from 'react';

export default function ModelSlider({ models, current, onChange }) {
  const model = models[current];
  const step = (by) => onChange((current + by + models.length) % models.length);
  const details = [`${current + 1} of ${models.length}`, ...model.facts.map(([k, v]) => `${k}: ${v}`)].join(' · ');

  // Fetch the other pictures early, so that sliding never shows an empty space.
  useEffect(() => { for (const m of models) new Image().src = m.picture; }, [models]);

  return (
    <div className="models" role="group" aria-label="Choose a model" style={{ '--count': models.length }}>
      <div className="now">
        <button type="button" aria-label="Previous model" onClick={() => step(-1)}>‹</button>
        <div aria-live="polite">
          <h2>{model.label}</h2>
          <p>{details}</p>
        </div>
        <button type="button" aria-label="Next model" onClick={() => step(1)}>›</button>
      </div>
      <input
        type="range" min="0" max={models.length - 1} step="1" value={current}
        aria-label="Model" aria-valuetext={model.label} onChange={(e) => onChange(Number(e.target.value))}
      />
      <div className="stops">
        {models.map((m, i) => (
          <button key={m.src} type="button" aria-current={i === current ? 'true' : undefined} onClick={() => onChange(i)}>{m.label}</button>
        ))}
      </div>
    </div>
  );
}
