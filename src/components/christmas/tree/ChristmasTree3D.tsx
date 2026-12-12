'use client';

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, ThreeEvent, useFrame } from "@react-three/fiber";
import { Html, OrbitControls, Stars } from "@react-three/drei";
import type { TPlacedOrnament } from "@/lib/christmasTree";
import { IOrnamentDef, ORNAMENTS_BY_TYPE, TOrnamentZone } from "./ornaments";
import { ornamentTexture, snowflakeTexture } from "./ornamentTexture";

/*
 * Árbol navideño en 3D (three.js + react-three-fiber).
 *
 * - Se gira arrastrando (mouse o dedo) y se acerca con la ruedita / pellizco.
 *   Si nadie lo toca, gira solo despacito.
 * - Con un adorno elegido, se hace click en el árbol (en cualquier lado,
 *   también atrás) o en la nieve (lo que va "bajo el árbol").
 * - Bolas, lucecitas, estrella, orejitas, pokébola y regalos son objetos 3D;
 *   el resto del catálogo se dibuja como sticker que siempre mira a cámara.
 */

/* ------------------------------------------------------------------ */
/* Geometría del árbol                                                 */
/* ------------------------------------------------------------------ */

// De abajo hacia arriba. `base` = altura de la base del cono.
const TIERS = [
  { base: 0.75, height: 2.3, radius: 2.25 },
  { base: 1.85, height: 2.05, radius: 1.8 },
  { base: 2.9, height: 1.8, radius: 1.38 },
  { base: 3.85, height: 1.5, radius: 0.98 },
  { base: 4.7, height: 1.3, radius: 0.62 },
];
const TREE_TOP = 6.0;
const TARGET: [number, number, number] = [0, 2.8, 0];
/** Hasta dónde se pueden poner cosas en la nieve. */
const FLOOR_MAX_RADIUS = 6.5;

/** Radio de la "piel" del árbol a una altura dada. */
function radiusAt(h: number) {
  let r = 0;
  for (const t of TIERS) {
    if (h >= t.base && h <= t.base + t.height) {
      r = Math.max(r, t.radius * (1 - (h - t.base) / t.height));
    }
  }
  return r;
}

function hash3(x: number, y: number, z: number) {
  const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** Cono low-poly con bordes irregulares y dos tonos de verde. */
function tierGeometry(radius: number, height: number) {
  const g = new THREE.ConeGeometry(radius, height, 22, 5);
  const pos = g.attributes.position;
  const colors: number[] = [];
  const dark = new THREE.Color("#14532d");
  const light = new THREE.Color("#1f8a4c");
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const r = Math.hypot(x, z);
    // Mismo ruido para vértices en la misma posición (la costura del cono).
    const n = hash3(Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000));
    if (r > 1e-4) {
      const k = 1 + (n - 0.5) * 0.13;
      x *= k;
      z *= k;
      if (y < -height / 2 + 1e-3) y -= n * 0.16; // borde de abajo "caído"
      pos.setXYZ(i, x, y, z);
    }
    tmp.copy(dark).lerp(light, 0.25 + n * 0.75);
    colors.push(tmp.r, tmp.g, tmp.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/* Posiciones viejas (árbol 2D) → 3D -------------------------------------- */

const TIERS_2D = [
  { apex: 160, base: 352, hw: 152 },
  { apex: 98, base: 268, hw: 120 },
  { apex: 40, base: 182, hw: 86 },
];

function halfWidth2D(y: number) {
  let half = 0;
  for (const t of TIERS_2D) {
    if (y >= t.apex && y <= t.base + 8) {
      half = Math.max(half, (t.hw * (Math.min(y, t.base) - t.apex)) / (t.base - t.apex));
    }
  }
  return half;
}

export function ornamentPosition(o: TPlacedOrnament, zone: TOrnamentZone): THREE.Vector3 {
  if (o.px !== undefined && o.py !== undefined && o.pz !== undefined) {
    return new THREE.Vector3(o.px, o.py, o.pz);
  }
  const x = o.x ?? 200;
  const y = o.y ?? 200;
  if (zone === "floor") {
    return new THREE.Vector3(((x - 200) / 200) * 3.4, 0, 1.4 + ((y - 372) / 98) * 1.6);
  }
  if (Math.hypot(x - 200, y - 40) < 18) return new THREE.Vector3(0, TREE_TOP + 0.05, 0);
  const h = 0.85 + ((352 - y) / 312) * 5;
  const frac = Math.max(-1, Math.min(1, (x - 200) / Math.max(halfWidth2D(y), 1)));
  const theta = Math.asin(frac) * 0.95;
  const R = radiusAt(h) + 0.1;
  return new THREE.Vector3(R * Math.sin(theta), h, R * Math.cos(theta));
}

/* ------------------------------------------------------------------ */
/* Adornos 3D                                                          */
/* ------------------------------------------------------------------ */

const BALLS: Record<string, string> = {
  "ball-red": "#dc2626",
  "ball-gold": "#eab308",
  "ball-blue": "#2563eb",
  "ball-silver": "#cbd5e1",
  "ball-purple": "#9333ea",
  "ball-pink": "#ec4899",
};
const HOUSE_BALLS: Record<string, [string, string]> = {
  "house-lion": ["#b91c1c", "#facc15"],
  "house-snake": ["#15803d", "#cbd5e1"],
  "house-eagle": ["#1e3a8a", "#b45309"],
  "house-badger": ["#facc15", "#1f2937"],
};
const BULBS: Record<string, string> = {
  "bulb-red": "#ef4444",
  "bulb-yellow": "#facc15",
  "bulb-blue": "#38bdf8",
  "bulb-green": "#4ade80",
};
const GIFTS: Record<string, [string, string]> = {
  "gift-red": ["#dc2626", "#facc15"],
  "gift-blue": ["#2563eb", "#f8fafc"],
  "gift-green": ["#16a34a", "#dc2626"],
  "gift-purple": ["#9333ea", "#f9a8d4"],
};

function Cap({ y }: { y: number }) {
  return (
    <group position={[0, y, 0]}>
      <mesh>
        <cylinderGeometry args={[0.045, 0.05, 0.06, 12]} />
        <meshStandardMaterial color="#d4a017" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <torusGeometry args={[0.025, 0.006, 6, 12]} />
        <meshStandardMaterial color="#a3a3a3" metalness={0.8} />
      </mesh>
    </group>
  );
}

function Ball({ color, band }: { color: string; band?: string }) {
  return (
    <group>
      <mesh castShadow>
        <sphereGeometry args={[0.17, 28, 20]} />
        <meshStandardMaterial color={color} metalness={0.55} roughness={0.18} />
      </mesh>
      {band && (
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.168, 0.04, 10, 32]} />
          <meshStandardMaterial color={band} metalness={0.5} roughness={0.25} />
        </mesh>
      )}
      <Cap y={0.18} />
    </group>
  );
}

function Bulb({ color, phase }: { color: string; phase: number }) {
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) {
      mat.current.emissiveIntensity = 1.1 + Math.sin(clock.elapsedTime * 2.2 + phase) * 0.9;
    }
  });
  return (
    <group>
      <mesh scale={[0.075, 0.115, 0.075]}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshStandardMaterial ref={mat} color={color} emissive={color} emissiveIntensity={1.5} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.13, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.06, 10]} />
        <meshStandardMaterial color="#4b5563" />
      </mesh>
    </group>
  );
}

function starShape(outer: number, inner: number) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i + Math.PI / 2;
    const r = i % 2 === 0 ? outer : inner;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function Star3D({ big }: { big: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const geometry = useMemo(() => {
    const g = new THREE.ExtrudeGeometry(starShape(1, 0.45), {
      depth: 0.25,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    g.center();
    return g;
  }, []);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.8;
  });
  const s = big ? 0.34 : 0.2;
  return (
    <group ref={ref} scale={[s, s, s]}>
      <mesh geometry={geometry}>
        <meshStandardMaterial color="#facc15" emissive="#f59e0b" emissiveIntensity={0.9} metalness={0.6} roughness={0.25} />
      </mesh>
      {big && <pointLight color="#fde68a" intensity={4} distance={4} />}
    </group>
  );
}

function MouseEars({ bow }: { bow: boolean }) {
  const black = <meshStandardMaterial color="#111827" metalness={0.4} roughness={0.2} />;
  return (
    <group>
      <mesh castShadow>
        <sphereGeometry args={[0.15, 24, 16]} />
        {black}
      </mesh>
      <mesh position={[-0.15, 0.15, -0.02]}>
        <sphereGeometry args={[0.095, 20, 14]} />
        {black}
      </mesh>
      <mesh position={[0.15, 0.15, -0.02]}>
        <sphereGeometry args={[0.095, 20, 14]} />
        {black}
      </mesh>
      {bow && (
        <group position={[0, 0.16, 0.06]}>
          <mesh position={[-0.06, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <coneGeometry args={[0.055, 0.1, 12]} />
            <meshStandardMaterial color="#dc2626" />
          </mesh>
          <mesh position={[0.06, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.055, 0.1, 12]} />
            <meshStandardMaterial color="#dc2626" />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.03, 10, 8]} />
            <meshStandardMaterial color="#dc2626" />
          </mesh>
        </group>
      )}
    </group>
  );
}

function Pokeball() {
  return (
    <group>
      <mesh>
        <sphereGeometry args={[0.17, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#ef4444" metalness={0.3} roughness={0.25} side={THREE.DoubleSide} />
      </mesh>
      <mesh>
        <sphereGeometry args={[0.17, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshStandardMaterial color="#f8fafc" metalness={0.3} roughness={0.25} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.17, 0.018, 8, 32]} />
        <meshStandardMaterial color="#111827" />
      </mesh>
      <mesh position={[0, 0, 0.165]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.03, 16]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>
      <Cap y={0.18} />
    </group>
  );
}

function Gift3D({ box, ribbon, size }: { box: string; ribbon: string; size: number }) {
  return (
    <group position={[0, size / 2, 0]}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={[size, size, size]} />
        <meshStandardMaterial color={box} roughness={0.55} />
      </mesh>
      <mesh>
        <boxGeometry args={[size * 1.01, size * 1.01, size * 0.16]} />
        <meshStandardMaterial color={ribbon} roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh>
        <boxGeometry args={[size * 0.16, size * 1.01, size * 1.01]} />
        <meshStandardMaterial color={ribbon} roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh position={[-size * 0.13, size * 0.55, 0]} rotation={[0, 0, Math.PI / 4]}>
        <torusGeometry args={[size * 0.13, size * 0.04, 8, 16]} />
        <meshStandardMaterial color={ribbon} />
      </mesh>
      <mesh position={[size * 0.13, size * 0.55, 0]} rotation={[0, 0, -Math.PI / 4]}>
        <torusGeometry args={[size * 0.13, size * 0.04, 8, 16]} />
        <meshStandardMaterial color={ribbon} />
      </mesh>
    </group>
  );
}

function StickerOrnament({ def, rotation }: { def: IOrnamentDef; rotation: number }) {
  const texture = useMemo(() => ornamentTexture(def), [def]);
  const floor = def.zone === "floor";
  const size = floor ? 0.85 : 0.6;
  return (
    <sprite position={[0, floor ? size * 0.42 : 0, 0]} scale={[size, size, size]}>
      <spriteMaterial map={texture} transparent alphaTest={0.05} rotation={floor ? 0 : (rotation * Math.PI) / 180} />
    </sprite>
  );
}

function OrnamentModel({ o, def, pos }: { o: TPlacedOrnament; def: IOrnamentDef; pos: THREE.Vector3 }) {
  const t = def.type;
  if (BALLS[t]) return <Ball color={BALLS[t]} />;
  if (HOUSE_BALLS[t]) return <Ball color={HOUSE_BALLS[t][0]} band={HOUSE_BALLS[t][1]} />;
  if (BULBS[t]) return <Bulb color={BULBS[t]} phase={hash3(pos.x, pos.y, pos.z) * 6.28} />;
  if (t === "star") return <Star3D big={pos.y > TREE_TOP - 0.4 && Math.hypot(pos.x, pos.z) < 0.4} />;
  if (t === "mouse-ears" || t === "mouse-ears-bow") return <MouseEars bow={t === "mouse-ears-bow"} />;
  if (t === "pokeball") return <Pokeball />;
  if (GIFTS[t]) {
    const size = 0.42 + hash3(pos.x, 1, pos.z) * 0.22;
    return <Gift3D box={GIFTS[t][0]} ribbon={GIFTS[t][1]} size={size} />;
  }
  return <StickerOrnament def={def} rotation={o.r} />;
}

function PlacedOrnament({
  o,
  def,
  popped,
  selected,
  toolActive,
  onSelect,
  onRemove,
  onStarClick,
}: {
  o: TPlacedOrnament;
  def: IOrnamentDef;
  popped: boolean;
  selected: boolean;
  toolActive: boolean;
  onSelect: (id: string | null) => void;
  onRemove: (id: string) => void;
  onStarClick?: () => void;
}) {
  const ref = useRef<THREE.Group>(null);
  const pos = useMemo(() => ornamentPosition(o, def.zone), [o, def.zone]);
  // Los objetos 3D miran hacia afuera del árbol; los del piso, con su giro.
  const rotY = def.zone === "floor" ? (o.r * Math.PI) / 90 : Math.atan2(pos.x, pos.z);
  const scale = useRef(popped ? 0 : 1);
  useLayoutEffect(() => {
    if (popped && ref.current) ref.current.scale.setScalar(0);
    // Solo al montar: el adorno recién colgado arranca en 0 y "rebota".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    if (!ref.current || scale.current >= 1) return;
    scale.current = Math.min(1, scale.current + dt * 4);
    const s = scale.current;
    const bounce = s < 1 ? 1 + Math.sin(s * Math.PI) * 0.35 : 1;
    ref.current.scale.setScalar(s * bounce);
  });

  return (
    <group
      ref={ref}
      position={pos}
      rotation={[0, rotY, 0]}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        if (toolActive || e.delta > 6) return; // con adorno elegido, el click cuelga otro
        e.stopPropagation();
        if (def.type === "star" && !selected) onStarClick?.();
        onSelect(selected ? null : o.id);
      }}
      onPointerOver={(e) => {
        if (toolActive) return;
        e.stopPropagation();
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        document.body.style.cursor = "";
      }}
    >
      <OrnamentModel o={o} def={def} pos={pos} />
      {selected && (
        <Html center position={[0, def.zone === "floor" ? 0.45 : 0, 0]} zIndexRange={[40, 0]}>
          <div className="relative h-14 w-14 rounded-full border-2 border-dashed border-white/90">
            <button
              type="button"
              aria-label={`Sacar ${def.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemove(o.id);
              }}
              className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-red-600 bg-white text-sm font-bold leading-none text-red-600 shadow"
            >
              ✕
            </button>
          </div>
        </Html>
      )}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Escenario                                                           */
/* ------------------------------------------------------------------ */

function Snow({ count = 700 }: { count?: number }) {
  const ref = useRef<THREE.Points>(null);
  const { positions, speeds } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 26;
      positions[i * 3 + 1] = Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 26;
      speeds[i] = 0.35 + Math.random() * 0.6;
    }
    return { positions, speeds };
  }, [count]);

  useFrame(({ clock }, dt) => {
    const pts = ref.current;
    if (!pts) return;
    const arr = pts.geometry.attributes.position.array as Float32Array;
    const t = clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      arr[i * 3 + 1] -= speeds[i] * dt;
      arr[i * 3] += Math.sin(t * 0.8 + i) * dt * 0.12;
      if (arr[i * 3 + 1] < 0) arr[i * 3 + 1] = 14;
    }
    pts.geometry.attributes.position.needsUpdate = true;
  });

  return (
    <points ref={ref} raycast={() => null}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={snowflakeTexture()}
        size={0.11}
        transparent
        depthWrite={false}
        opacity={0.9}
        sizeAttenuation
      />
    </points>
  );
}

const noRaycast = () => null;

function DistantTrees() {
  const trees = useMemo(
    () =>
      Array.from({ length: 11 }, (_, i) => {
        // Solo detrás y a los costados del árbol (nunca entre la cámara y el árbol).
        const a = Math.PI * 0.45 + (i / 10) * Math.PI * 1.1 + (hash3(i, 2, 3) - 0.5) * 0.2;
        const d = 9 + hash3(i, 5, 7) * 4;
        const s = 0.6 + hash3(i, 9, 1) * 0.6;
        return { x: Math.sin(a) * d, z: Math.cos(a) * d, s };
      }),
    [],
  );
  return (
    <>
      {trees.map((t, i) => (
        <group key={i} position={[t.x, 0, t.z]} scale={[t.s, t.s, t.s]}>
          <mesh position={[0, 1.6, 0]} raycast={noRaycast}>
            <coneGeometry args={[1, 2.6, 8]} />
            <meshStandardMaterial color="#0f3d24" flatShading />
          </mesh>
          <mesh position={[0, 2.9, 0]} raycast={noRaycast}>
            <coneGeometry args={[0.7, 1.8, 8]} />
            <meshStandardMaterial color="#14532d" flatShading />
          </mesh>
          <mesh position={[0, 3.55, 0]} raycast={noRaycast}>
            <coneGeometry args={[0.3, 0.6, 8]} />
            <meshStandardMaterial color="#f8fafc" flatShading />
          </mesh>
        </group>
      ))}
    </>
  );
}

interface SceneProps {
  ornaments: TPlacedOrnament[];
  tool: IOrnamentDef | null;
  selectedId: string | null;
  poppedId: string | null;
  onPlace: (p: { px: number; py: number; pz: number }) => void;
  onInvalid: (zone: TOrnamentZone) => void;
  onSelect: (id: string | null) => void;
  onRemove: (id: string) => void;
  onStarClick?: () => void;
}

function Scene({
  ornaments,
  tool,
  selectedId,
  poppedId,
  onPlace,
  onInvalid,
  onSelect,
  onRemove,
  onStarClick,
}: SceneProps) {
  const tiers = useMemo(() => TIERS.map((t) => tierGeometry(t.radius, t.height)), []);
  const ghost = useRef<THREE.Mesh>(null);
  const ghostMat = useRef<THREE.MeshBasicMaterial>(null);

  const showGhost = (point: THREE.Vector3 | null, ok = true) => {
    const g = ghost.current;
    if (!g) return;
    g.visible = !!point && !!tool;
    if (point) g.position.copy(point);
    ghostMat.current?.color.set(ok ? "#fde68a" : "#f87171");
  };

  const treePoint = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    // Hacia afuera del eje del árbol (la normal de la cara puede venir invertida).
    const out = new THREE.Vector3(e.point.x, 0, e.point.z);
    if (out.lengthSq() < 1e-6) out.set(0, 0, 1);
    out.normalize();
    const normal = e.face?.normal?.clone() ?? out.clone();
    if (normal.dot(out) < 0) normal.negate();
    return e.point.clone().add(normal.multiplyScalar(0.12));
  };

  const onTreeClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return; // fue un arrastre para girar
    if (!tool) {
      onSelect(null);
      return;
    }
    if (tool.zone !== "tree") {
      onInvalid("floor");
      return;
    }
    const p = treePoint(e);
    onPlace({ px: round(p.x), py: round(p.y), pz: round(p.z) });
  };

  const onFloorClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return;
    if (!tool) {
      onSelect(null);
      return;
    }
    const { x, z } = e.point;
    if (tool.zone !== "floor") {
      onInvalid("tree");
      return;
    }
    if (Math.hypot(x, z) > FLOOR_MAX_RADIUS || Math.hypot(x, z) < 0.45) {
      onInvalid("floor");
      return;
    }
    onPlace({ px: round(x), py: 0, pz: round(z) });
  };

  return (
    <>
      <color attach="background" args={["#0b1a3f"]} />
      <fog attach="fog" args={["#0b1a3f", 16, 34]} />
      <Stars radius={60} depth={25} count={1800} factor={3.2} saturation={0} fade speed={0.6} />

      <ambientLight intensity={0.45} />
      <hemisphereLight args={["#c7d2fe", "#0f172a", 0.7]} />
      <directionalLight
        position={[-6, 11, 7]}
        intensity={1.6}
        color="#e0e7ff"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      <pointLight position={[2.5, 3.5, 4]} intensity={18} distance={12} color="#fcd34d" />

      {/* luna */}
      <mesh position={[-16, 17, -28]} raycast={noRaycast}>
        <sphereGeometry args={[1.8, 24, 16]} />
        <meshBasicMaterial color="#fef9c3" />
      </mesh>

      {/* piso nevado */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={onFloorClick}
        onPointerMove={(e) => {
          e.stopPropagation();
          const ok = tool?.zone === "floor" && Math.hypot(e.point.x, e.point.z) <= FLOOR_MAX_RADIUS;
          showGhost(e.point.clone().setY(0.02), ok);
        }}
        onPointerOut={() => showGhost(null)}
      >
        <circleGeometry args={[18, 48]} />
        <meshStandardMaterial color="#eef2f7" roughness={0.95} />
      </mesh>
      {[[-2.6, 1.4], [2.9, -1.2], [-1.2, -3], [3.4, 2.6], [-3.8, -1.6]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0, z]} scale={[1.4, 0.35, 1]} receiveShadow raycast={noRaycast}>
          <sphereGeometry args={[0.7, 16, 10]} />
          <meshStandardMaterial color="#f8fafc" roughness={1} />
        </mesh>
      ))}
      <DistantTrees />

      {/* árbol */}
      <mesh position={[0, 0.45, 0]} castShadow raycast={noRaycast}>
        <cylinderGeometry args={[0.28, 0.36, 0.9, 12]} />
        <meshStandardMaterial color="#6b3a12" roughness={0.9} />
      </mesh>
      <group
        onClick={onTreeClick}
        onPointerMove={(e) => {
          e.stopPropagation();
          showGhost(treePoint(e), tool?.zone === "tree");
        }}
        onPointerOut={() => showGhost(null)}
      >
        {TIERS.map((t, i) => (
          <mesh key={i} geometry={tiers[i]} position={[0, t.base + t.height / 2, 0]} castShadow receiveShadow>
            {/* DoubleSide: el ruido de los vértices deja caras "al revés" */}
            <meshStandardMaterial vertexColors flatShading roughness={0.85} side={THREE.DoubleSide} />
          </mesh>
        ))}
      </group>

      {/* adornos */}
      {ornaments.map((o) => {
        const def = ORNAMENTS_BY_TYPE[o.type];
        if (!def) return null;
        return (
          <PlacedOrnament
            key={o.id}
            o={o}
            def={def}
            popped={o.id === poppedId}
            selected={o.id === selectedId}
            toolActive={!!tool}
            onSelect={onSelect}
            onRemove={onRemove}
            onStarClick={onStarClick}
          />
        );
      })}

      {/* dónde va a caer el adorno elegido */}
      <mesh ref={ghost} visible={false} raycast={noRaycast}>
        <sphereGeometry args={[0.1, 16, 12]} />
        <meshBasicMaterial ref={ghostMat} color="#fde68a" transparent opacity={0.75} depthTest={false} />
      </mesh>

      <Snow />
    </>
  );
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

/* ------------------------------------------------------------------ */
/* Canvas + controles                                                  */
/* ------------------------------------------------------------------ */

class WebGLErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Error en el arbolito 3D:", error);
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="flex h-full items-center justify-center p-6 text-center text-sm text-blue-100">
          Tu navegador no pudo dibujar el árbol en 3D 😢. Probá desde otra compu o actualizá el navegador.
        </div>
      );
    }
    return this.props.children;
  }
}

export default function ChristmasTree3D(props: SceneProps) {
  const [idle, setIdle] = useState(true);
  const idleTimer = useRef<number>();

  useEffect(() => () => window.clearTimeout(idleTimer.current), []);
  useEffect(() => () => {
    document.body.style.cursor = "";
  }, []);

  const autoRotate = idle && !props.tool && !props.selectedId;

  return (
    <div className="relative aspect-[5/6] w-full overflow-hidden rounded-2xl bg-[#0b1a3f] shadow-lg ring-1 ring-black/5">
      <WebGLErrorBoundary>
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 3.7, 11.5], fov: 42 }}
          className={props.tool ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}
          onPointerMissed={() => {
            if (!props.tool) props.onSelect(null);
          }}
        >
          <Scene {...props} />
          <OrbitControls
            makeDefault
            target={TARGET}
            enablePan={false}
            enableDamping
            minDistance={5}
            maxDistance={14}
            minPolarAngle={0.35}
            maxPolarAngle={1.47}
            autoRotate={autoRotate}
            autoRotateSpeed={0.7}
            onStart={() => {
              window.clearTimeout(idleTimer.current);
              setIdle(false);
            }}
            onEnd={() => {
              idleTimer.current = window.setTimeout(() => setIdle(true), 6000);
            }}
          />
        </Canvas>
      </WebGLErrorBoundary>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/35 px-3 py-1 text-[11px] text-white/85 backdrop-blur-sm">
        Arrastrá para girar · ruedita o pellizco para acercar
      </div>
    </div>
  );
}
