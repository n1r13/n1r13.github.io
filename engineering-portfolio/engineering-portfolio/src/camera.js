// Shared by the 3D viewer and the picture maker, so that both frame a model the same way.
import { Vector3 } from 'three';

export const FOV = 28;
export const HOME_DIRECTION = [0.8, 0.62, 1];

/** A few thousand points spread over the model, relative to its centre. Enough to frame it closely. */
export function samplePoints(arrays, center) {
  const total = arrays.reduce((n, a) => n + a.count, 0);
  const step = Math.max(1, Math.floor(total / 6000));
  const points = [];
  for (const a of arrays) for (let i = 0; i < a.count; i += step) points.push(a.get(i).sub(center));
  return points;
}

/** Distance from the centre at which every point is in view from `direction`. */
export function fitDistance(points, direction, aspect, margin = 1.14) {
  const forward = direction.clone().normalize();
  const right = new Vector3(0, 1, 0).cross(forward);
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = forward.clone().cross(right);
  const tan = Math.tan((FOV * Math.PI) / 360);
  let distance = 0;
  for (const p of points) {
    const needed = Math.max(Math.abs(p.dot(up)), Math.abs(p.dot(right)) / aspect) * margin / tan;
    distance = Math.max(distance, needed + p.dot(forward));
  }
  return distance || 1;
}
