// Shows the picture of a model straight away, then swaps in the live 3D model once it has loaded.
import { Component, lazy, Suspense, useEffect, useState } from 'react';

const Scene = lazy(() => import('./Scene.jsx')); // three.js is large, so it loads after the page

class Catch extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error(error); this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

function has3D() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

/** Give it a `key` of the model's address, so that a new model starts fresh. `wait` is how long to show
    only the picture, so that sliding quickly past a model doesn't load it. */
export default function Stage({ model, name, wait = 0, children, style, ...scene }) {
  const [status, setStatus] = useState('picture'); // picture, loading, ready, no3d, failed
  useEffect(() => {
    const start = () => setStatus(has3D() ? 'loading' : 'no3d');
    if (!wait) return start();
    const timer = setTimeout(start, wait);
    return () => clearTimeout(timer);
  }, []);
  const message = {
    loading: 'Loading the 3D model…',
    no3d: 'This browser can’t show 3D, so here is a picture of the model.',
    failed: 'The 3D model didn’t load. Reload the page to try again.',
  }[status];
  return (
    <div className={`stage ${status}`} style={style}>
      <img src={model.picture} alt={name} width="1200" height="900" />
      {(status === 'loading' || status === 'ready') && (
        <Catch onError={() => setStatus('failed')}>
          <Suspense fallback={null}>
            <Scene model={model} name={name} onReady={() => setStatus('ready')} {...scene} />
          </Suspense>
        </Catch>
      )}
      <p className="status" role="status">{message}</p>
      {children}
    </div>
  );
}
