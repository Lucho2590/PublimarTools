// Lock distribuido sobre Firestore (`arcaConfig/lock_<key>`). En serverless no
// hay memoria compartida entre instancias: lo usan el login a WSAA (un solo
// login a la vez) y la numeración (un comprobante a la vez por punto de venta
// y tipo). Vence solo por si la función muere con el lock tomado.

import { randomUUID } from "crypto";
import type { Firestore } from "firebase-admin/firestore";
import { ARCA_CONFIG_COLLECTION } from "./config";

export class ArcaLockTimeoutError extends Error {
  readonly status = 409;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type TLockOptions = {
  /** Cuánto dura el lock si nadie lo libera. */
  ttlMs?: number;
  /** Cuánto se espera a que se libere antes de fallar. */
  waitMs?: number;
  /** Mensaje si no se pudo tomar. */
  busyMessage?: string;
};

export async function withLock<T>(
  db: Firestore,
  key: string,
  fn: () => Promise<T>,
  { ttlMs = 90_000, waitMs = 20_000, busyMessage }: TLockOptions = {},
): Promise<T> {
  const ref = db.collection(ARCA_CONFIG_COLLECTION).doc(`lock_${key}`);
  const owner = randomUUID();
  const deadline = Date.now() + waitMs;
  for (;;) {
    const acquired = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const until = snap.exists ? Number(snap.data()?.lockedUntil) || 0 : 0;
      if (until > Date.now()) return false;
      tx.set(ref, { lockedUntil: Date.now() + ttlMs, owner });
      return true;
    });
    if (acquired) break;
    if (Date.now() > deadline) {
      throw new ArcaLockTimeoutError(busyMessage || "ARCA está ocupado con otra operación. Reintentá en unos segundos.");
    }
    await sleep(700);
  }
  try {
    return await fn();
  } finally {
    await db
      .runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists && snap.data()?.owner === owner) tx.delete(ref);
      })
      .catch(() => undefined);
  }
}
