// The 3D view. It draws what ProjectExplorer tells it to and reports back what the visitor points at.
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FOV } from '../camera.js';
import { CameraRig } from '../rig.js';

const ORANGE = new THREE.Color('#ff6a3d');
const GHOST = 0.1; // how much of the other parts stays visible when one is selected
const noRaycast = () => null;

export default function Scene({ hero = false, name, onEmpty, ...props }) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: FOV, near: 0.1, far: 1000 }}
      onPointerMissed={onEmpty}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.domElement.tabIndex = 0;
        gl.domElement.setAttribute('role', 'img');
        gl.domElement.setAttribute('aria-label', `3D model of ${name}. Use the arrow keys to turn it and plus or minus to zoom.`);
      }}
    >
      <Lights />
      <Model hero={hero} {...props} />
    </Canvas>
  );
}

function Lights() {
  const { gl, scene, camera } = useThree();
  const light = useRef();
  useEffect(() => {
    const maker = new THREE.PMREMGenerator(gl);
    const room = maker.fromScene(new RoomEnvironment(), 0.03);
    scene.environment = room.texture;
    scene.environmentIntensity = 0.8;
    return () => { scene.environment = null; room.dispose(); maker.dispose(); };
  }, [gl, scene]);
  useFrame(() => light.current.position.set(-0.6, 1, 0.5).applyQuaternion(camera.quaternion)); // no side is ever dark
  return <directionalLight ref={light} intensity={1.6} />;
}

function Model({ model, hero, amount = 0, selected, hovered, isolate, edges = true, label, onHover, onSelect, onReady, api }) {
  const gltf = useLoader(GLTFLoader, model.src, (loader) => loader.setMeshoptDecoder(MeshoptDecoder));
  const { gl, camera, size, invalidate } = useThree();

  // Sort the meshes in the file by the part they belong to.
  const pieces = useMemo(() => {
    gltf.scene.updateMatrixWorld(true);
    const list = Array.from({ length: Math.max(1, model.parts.length) }, () => ({ meshes: [], lines: [] }));
    gltf.scene.traverse((o) => {
      const piece = list[o.userData.part ?? 0];
      if (o.isMesh) piece.meshes.push(o);
      if (o.isLineSegments) piece.lines.push(o);
    });
    return list;
  }, [gltf, model]);

  const rig = useRef(null);
  useEffect(() => {
    const r = new CameraRig({ camera, canvas: gl.domElement, pieces, moves: model.parts.map((p) => p.move), hero, redraw: invalidate });
    rig.current = r;
    if (api) api.current = r;
    onReady?.();
    return () => { r.dispose(); if (api) api.current = null; };
  }, [camera, gl, pieces]);
  useEffect(() => rig.current.resize(size.width / size.height), [size, pieces]);
  useEffect(() => rig.current.setAmount(amount), [amount, pieces]);
  useEffect(() => rig.current.focus(selected?.members ?? null), [selected, pieces]);
  useFrame((_, dt) => { if (rig.current?.update(Math.min(dt, 0.05))) invalidate(); });

  // Keep the floating name beside the part it belongs to.
  const spot = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const tag = label?.current;
    if (!tag || !rig.current) return;
    const part = Number(tag.dataset.part);
    if (!(part >= 0)) return;
    rig.current.centerOf(part, spot).project(camera);
    const x = THREE.MathUtils.clamp((spot.x * 0.5 + 0.5) * size.width, 60, size.width - 60);
    const y = THREE.MathUtils.clamp((0.5 - spot.y * 0.5) * size.height, 50, size.height - 10);
    tag.style.transform = `translate(${x}px, ${y}px)`;
  });
  useEffect(() => { invalidate(); });

  if (!model.parts.length) return <primitive object={gltf.scene} />;
  const partAt = (e) => e.object.userData.part;
  const events = onSelect && {
    onPointerMove(e) {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      e.stopPropagation();
      onHover(partAt(e));
    },
    onPointerOut: () => onHover(null),
    onClick(e) {
      if (e.delta > 5) return; // that was a drag
      e.stopPropagation();
      onSelect(partAt(e));
    },
  };
  return (
    <group {...events}>
      {pieces.map((piece, i) => {
        const chosen = selected?.members.includes(i);
        if (selected && isolate && !chosen) return null;
        return (
          <Part
            key={i} number={i} piece={piece} move={model.parts[i].move} amount={amount} edges={edges}
            look={!selected ? 'normal' : chosen ? 'chosen' : 'ghost'}
            hovered={Boolean(hovered?.members.includes(i))}
          />
        );
      })}
    </group>
  );
}

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

function Part({ number, piece, move, amount, edges, look, hovered }) {
  const group = useRef();
  const fade = useRef(1);
  const invalidate = useThree((s) => s.invalidate);
  const ghost = look === 'ghost';

  // Fade to and from the ghosted look.
  useFrame((_, dt) => {
    const goal = ghost ? GHOST : 1;
    if (fade.current === goal && group.current.userData.look === look) return;
    const step = calm ? 1 : Math.min(1, dt * 9);
    fade.current += (goal - fade.current) * step;
    if (Math.abs(goal - fade.current) < 0.01) fade.current = goal;
    group.current.userData.look = look;
    group.current.traverse(({ material: m }) => {
      if (!m) return;
      const seeThrough = fade.current < 1;
      if (m.transparent !== seeThrough) { m.transparent = seeThrough; m.depthWrite = !seeThrough; m.needsUpdate = true; }
      m.opacity = fade.current;
    });
    if (fade.current !== goal) invalidate();
  });

  const lit = hovered ? 0.16 : look === 'chosen' ? 0.04 : 0;
  return (
    <group ref={group} position={move.map((m) => m * amount)}>
      {piece.meshes.map((o) => (
        <mesh key={o.uuid} geometry={o.geometry} matrixAutoUpdate={false} matrix={o.matrixWorld} userData={{ part: number }}>
          <meshStandardMaterial
            color={o.material.color} metalness={0.35} roughness={0.5} side={THREE.DoubleSide}
            emissive={ORANGE} emissiveIntensity={lit}
            polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1}
          />
        </mesh>
      ))}
      {piece.lines.map((o) => (
        <lineSegments key={o.uuid} geometry={o.geometry} matrixAutoUpdate={false} matrix={o.matrixWorld} raycast={noRaycast} visible={edges || look === 'chosen'}>
          <lineBasicMaterial color={hovered || look === 'chosen' ? ORANGE : o.material.color} />
        </lineSegments>
      ))}
    </group>
  );
}
