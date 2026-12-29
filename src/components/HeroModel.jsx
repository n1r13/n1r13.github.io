import Stage from './Stage.jsx';

// The model at the top of the home page. index.astro picks which one before this loads.
export default function HeroModel({ front }) {
  const model = front[window.frontModel] ?? front[0];
  return (
    <>
      <Stage model={model} name={model.title} hero />
      <p className="caption"><a href={`${model.slug}.html`}>{model.title}</a><span>Drag to turn it</span></p>
    </>
  );
}
