"use client";

import { ContactShadows } from "@react-three/drei";
import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

import {
  createGame,
  frenchMove,
  GAME_TITLE,
  initialPieces,
  type Piece,
  type PieceKind,
  squareToXZ,
  stateAt,
} from "./opening";

/** Profils (rayon, hauteur) des pièces, tournés autour de l'axe vertical. */
const BASE: [number, number][] = [
  [0, 0],
  [0.36, 0],
  [0.36, 0.06],
  [0.3, 0.1],
  [0.26, 0.14],
];
const PROFILES: Record<PieceKind, [number, number][]> = {
  pawn: [
    ...BASE,
    [0.14, 0.2],
    [0.11, 0.42],
    [0.2, 0.46],
    [0.12, 0.5],
    [0.16, 0.6],
    [0.14, 0.7],
    [0.08, 0.75],
    [0, 0.77],
  ],
  rook: [
    ...BASE,
    [0.2, 0.2],
    [0.2, 0.62],
    [0.26, 0.66],
    [0.26, 0.8],
    [0.18, 0.8],
    [0.18, 0.74],
    [0, 0.74],
  ],
  bishop: [
    ...BASE,
    [0.13, 0.22],
    [0.1, 0.55],
    [0.2, 0.6],
    [0.12, 0.64],
    [0.17, 0.75],
    [0.15, 0.88],
    [0.06, 0.98],
    [0.07, 1.02],
    [0, 1.06],
  ],
  queen: [
    ...BASE,
    [0.15, 0.24],
    [0.11, 0.75],
    [0.22, 0.8],
    [0.14, 0.84],
    [0.24, 1.02],
    [0.18, 1.04],
    [0.08, 1.06],
    [0.07, 1.1],
    [0, 1.12],
  ],
  king: [
    ...BASE,
    [0.16, 0.24],
    [0.12, 0.8],
    [0.23, 0.85],
    [0.15, 0.9],
    [0.21, 1.06],
    [0.12, 1.1],
    [0, 1.12],
  ],
  knight: [...BASE, [0.17, 0.24], [0.14, 0.3], [0, 0.32]],
}; // fmt: skip

const COLORS = {
  white: "#f4efe6",
  black: "#1c1f26",
  light: "#e8dcc4",
  dark: "#6b4f3a",
  frame: "#3d2c20",
  brass: "#c9a227",
  ruby: "#b3261e",
};

/** Coup affiché sous l'échiquier : index du demi-coup, ou null (début, remise en place). */
type MoveLabel = { index: number; mate: boolean } | null;

function useGeometries() {
  return useMemo(() => {
    const lathes = Object.fromEntries(
      Object.entries(PROFILES).map(([kind, points]) => [
        kind,
        new THREE.LatheGeometry(
          points.map(([r, y]) => new THREE.Vector2(r, y)),
          28,
        ),
      ]),
    ) as Record<PieceKind, THREE.LatheGeometry>;

    // Tête du cavalier : profil extrudé
    const head = new THREE.Shape();
    head.moveTo(-0.16, 0);
    head.lineTo(0.18, 0);
    head.quadraticCurveTo(0.24, 0.42, 0.06, 0.7);
    head.lineTo(-0.02, 0.62);
    head.quadraticCurveTo(-0.22, 0.56, -0.3, 0.38);
    head.lineTo(-0.22, 0.3);
    head.quadraticCurveTo(-0.08, 0.34, -0.04, 0.26);
    head.quadraticCurveTo(-0.18, 0.14, -0.16, 0);
    const knightHead = new THREE.ExtrudeGeometry(head, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    knightHead.translate(0, 0.3, -0.09);

    const square = new THREE.BoxGeometry(1, 0.12, 1);
    const crossV = new THREE.BoxGeometry(0.05, 0.2, 0.05);
    const crossH = new THREE.BoxGeometry(0.16, 0.05, 0.05);
    const highlight = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2);
    const ring = new THREE.RingGeometry(0.34, 0.47, 40).rotateX(-Math.PI / 2);
    return { lathes, knightHead, square, crossV, crossH, highlight, ring };
  }, []);
}

function useMaterials() {
  return useMemo(
    () => ({
      white: new THREE.MeshStandardMaterial({
        color: COLORS.white,
        roughness: 0.35,
        metalness: 0.05,
      }),
      black: new THREE.MeshStandardMaterial({
        color: COLORS.black,
        roughness: 0.28,
        metalness: 0.15,
      }),
      light: new THREE.MeshStandardMaterial({ color: COLORS.light, roughness: 0.6 }),
      dark: new THREE.MeshStandardMaterial({ color: COLORS.dark, roughness: 0.55 }),
      frame: new THREE.MeshStandardMaterial({ color: COLORS.frame, roughness: 0.5 }),
      brass: new THREE.MeshStandardMaterial({
        color: COLORS.brass,
        roughness: 0.3,
        metalness: 0.8,
      }),
      // Surbrillance des cases du dernier coup et de l'échec : sans éclairage, translucides
      lastMove: new THREE.MeshBasicMaterial({
        color: COLORS.brass,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      }),
      check: new THREE.MeshBasicMaterial({
        color: COLORS.ruby,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        toneMapped: false,
      }),
    }),
    [],
  );
}

function Board({
  geometries,
  materials,
}: {
  geometries: ReturnType<typeof useGeometries>;
  materials: ReturnType<typeof useMaterials>;
}) {
  const light = useRef<THREE.InstancedMesh>(null);
  const dark = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const matrix = new THREE.Matrix4();
    let l = 0;
    let d = 0;
    for (let file = 0; file < 8; file++) {
      for (let rank = 0; rank < 8; rank++) {
        matrix.setPosition(file - 3.5, -0.06, rank - 3.5);
        // rank 0 = 8e rangée : a8 est une case claire
        if ((file + rank) % 2 === 1) dark.current?.setMatrixAt(d++, matrix);
        else light.current?.setMatrixAt(l++, matrix);
      }
    }
    if (light.current) light.current.instanceMatrix.needsUpdate = true;
    if (dark.current) dark.current.instanceMatrix.needsUpdate = true;
  }, []);
  return (
    <group>
      <instancedMesh ref={light} args={[geometries.square, materials.light, 32]} receiveShadow />
      <instancedMesh ref={dark} args={[geometries.square, materials.dark, 32]} receiveShadow />
      <mesh position={[0, -0.1, 0]} material={materials.frame}>
        <boxGeometry args={[8.8, 0.16, 8.8]} />
      </mesh>
    </group>
  );
}

function PieceMesh({
  piece,
  geometries,
  material,
  brass,
  register,
}: {
  piece: Piece;
  geometries: ReturnType<typeof useGeometries>;
  material: THREE.Material;
  brass: THREE.Material;
  register: (id: string, group: THREE.Group | null) => void;
}) {
  // Cavaliers vus de profil depuis la caméra ; les noirs en miroir des blancs
  const facing = piece.kind === "knight" && piece.color === "black" ? Math.PI : 0;
  return (
    <group ref={(g) => register(piece.id, g)} rotation={[0, facing, 0]}>
      <mesh geometry={geometries.lathes[piece.kind]} material={material} castShadow />
      {piece.kind === "knight" ? (
        <mesh geometry={geometries.knightHead} material={material} castShadow />
      ) : null}
      {piece.kind === "king" ? (
        <group position={[0, 1.2, 0]}>
          <mesh geometry={geometries.crossV} material={brass} />
          <mesh geometry={geometries.crossH} material={brass} position={[0, 0.03, 0]} />
        </group>
      ) : null}
      {piece.kind === "queen" ? (
        <mesh position={[0, 1.15, 0]} material={brass}>
          <sphereGeometry args={[0.05, 12, 12]} />
        </mesh>
      ) : null}
    </group>
  );
}

function setOpacity(mesh: THREE.Mesh | null, opacity: number) {
  if (mesh) (mesh.material as THREE.MeshBasicMaterial).opacity = opacity;
}

function Pieces({ onMove }: { onMove: (label: MoveLabel) => void }) {
  const geometries = useGeometries();
  const materials = useMaterials();
  const pieces = useMemo(() => initialPieces(), []);
  const game = useMemo(() => createGame(pieces), [pieces]);
  const groups = useRef(new Map<string, THREE.Group>());
  const turntable = useRef<THREE.Group>(null);
  const fromSquare = useRef<THREE.Mesh>(null);
  const toSquare = useRef<THREE.Mesh>(null);
  const checkRing = useRef<THREE.Mesh>(null);
  const shown = useRef<string>("");

  useFrame(({ clock }) => {
    const seconds = clock.getElapsedTime();
    for (const [id, place] of game.placementsAt(seconds)) {
      const group = groups.current.get(id);
      group?.position.set(place.x, place.lift, place.z);
      group?.scale.setScalar(place.scale);
    }

    // Cases de départ et d'arrivée du dernier coup, qui s'allument en douceur
    const state = stateAt(seconds);
    const last = state.last;
    if (last && fromSquare.current && toSquare.current) {
      const a = squareToXZ(last.from);
      const b = squareToXZ(last.to);
      fromSquare.current.position.set(a.x, 0.004, a.z);
      toSquare.current.position.set(b.x, 0.004, b.z);
    }
    // Matériau partagé par les deux cases : modifié via la ref (objet three.js, hors React)
    setOpacity(fromSquare.current, last ? 0.18 + 0.2 * Math.min(state.progress * 1.5, 1) : 0);

    // Roi en échec : anneau rubis qui pulse doucement
    const king = game.checkedKing(state);
    if (king && checkRing.current) {
      const { x, z } = squareToXZ(king);
      checkRing.current.position.set(x, 0.008, z);
    }
    setOpacity(checkRing.current, king ? 0.55 + 0.25 * Math.sin(seconds * 4) : 0);

    // Notation : mise à jour seulement quand le coup change (pas à chaque image)
    const label: MoveLabel = last ? { index: state.played - 1, mate: state.phase === "end" } : null;
    const key = label ? `${label.index}-${label.mate}` : "";
    if (key !== shown.current) {
      shown.current = key;
      onMove(label);
    }

    // Caméra qui tourne lentement : on fait pivoter le plateau
    if (turntable.current) turntable.current.rotation.y = Math.sin(seconds * 0.12) * 0.35;
  });

  const register = (id: string, group: THREE.Group | null) => {
    if (group) groups.current.set(id, group);
    else groups.current.delete(id);
  };

  return (
    <group ref={turntable}>
      <Board geometries={geometries} materials={materials} />
      <mesh ref={fromSquare} geometry={geometries.highlight} material={materials.lastMove} />
      <mesh ref={toSquare} geometry={geometries.highlight} material={materials.lastMove} />
      <mesh ref={checkRing} geometry={geometries.ring} material={materials.check} />
      {pieces.map((piece) => (
        <PieceMesh
          key={piece.id}
          piece={piece}
          geometries={geometries}
          material={piece.color === "white" ? materials.white : materials.black}
          brass={materials.brass}
          register={register}
        />
      ))}
    </group>
  );
}

/** Échiquier 3D animé. Rendu suspendu quand il sort de l'écran (économie de batterie). */
export default function ChessScene({ onReady }: { onReady?: () => void }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [move, setMove] = useState<MoveLabel>(null);

  useEffect(() => {
    const node = wrapper.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={wrapper} className="relative size-full">
      <Canvas
        dpr={[1, 1.75]}
        frameloop={visible ? "always" : "never"}
        camera={{ position: [0, 10.5, 11.7], fov: 40 }}
        gl={{ antialias: true, powerPreference: "low-power" }}
        onCreated={() => onReady?.()}
        aria-hidden
      >
        <hemisphereLight args={["#f4efe6", "#0f1115", 0.9]} />
        <directionalLight position={[5, 9, 4]} intensity={1.6} />
        <directionalLight position={[-6, 4, -3]} intensity={0.35} color="#c9a227" />
        <Pieces onMove={setMove} />
        <ContactShadows
          position={[0, -0.19, 0]}
          opacity={0.55}
          scale={14}
          blur={2.4}
          far={3}
          resolution={512}
        />
      </Canvas>
      {/* Légende décorative : la partie est décrite à côté pour les lecteurs d'écran */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-2 text-xs"
      >
        <span className="rounded-full border border-brass/30 bg-background/70 px-3 py-1 text-muted-foreground backdrop-blur-sm">
          {GAME_TITLE}
        </span>
        {move ? (
          <span
            key={move.index}
            className="animate-in rounded-full border border-brass/50 bg-background/80 px-3 py-1 font-medium text-foreground tabular-nums backdrop-blur-sm duration-300 fade-in slide-in-from-bottom-1"
          >
            {move.mate ? `${frenchMove(move.index)} · mat` : frenchMove(move.index)}
          </span>
        ) : null}
      </div>
    </div>
  );
}
