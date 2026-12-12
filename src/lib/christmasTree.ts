import {
  Firestore,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import collections from "@/lib/collections";

/**
 * Arbolito navideño ("Decorá tu arbolito"). Es individual: cada usuario tiene
 * su propio árbol por temporada, en `christmasTrees/{uid}_{temporada}`, con
 * los adornos como array (son pocos y siempre se leen todos juntos).
 */

export const MAX_ORNAMENTS = 300;

export type TPlacedOrnament = {
  id: string;
  /** Clave del catálogo (ver components/christmas/tree/ornaments.tsx). */
  type: string;
  /**
   * Posición 3D en la escena del árbol (unidades de three.js, el eje del árbol
   * es Y y el frente mira a +Z). Los adornos nuevos siempre la tienen.
   */
  px?: number;
  py?: number;
  pz?: number;
  /**
   * Posición 2D vieja (viewBox 400 × 480) de cuando el árbol era plano. Los
   * adornos que solo tienen esto se ubican en el frente del árbol 3D.
   */
  x?: number;
  y?: number;
  /** Rotación en grados (le da un toque desprolijo/natural). */
  r: number;
};

export type TChristmasTree = {
  uid: string;
  season: number;
  ownerName?: string;
  ornaments: TPlacedOrnament[];
};

const treeRef = (firestore: Firestore, uid: string, season: number) =>
  doc(firestore, collections.CHRISTMAS_TREES, `${uid}_${season}`);

export function subscribeChristmasTree(
  firestore: Firestore,
  uid: string,
  season: number,
  onData: (ornaments: TPlacedOrnament[]) => void,
  onError: (error: Error) => void,
) {
  return onSnapshot(
    treeRef(firestore, uid, season),
    (snap) => {
      const data = snap.data() as Partial<TChristmasTree> | undefined;
      onData(Array.isArray(data?.ornaments) ? data!.ornaments : []);
    },
    onError,
  );
}

export async function saveChristmasTree(
  firestore: Firestore,
  uid: string,
  season: number,
  ornaments: TPlacedOrnament[],
  ownerName?: string | null,
) {
  await setDoc(
    treeRef(firestore, uid, season),
    {
      uid,
      season,
      ownerName: ownerName ?? null,
      ornaments: ornaments.slice(0, MAX_ORNAMENTS),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}

export function newOrnamentId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}
