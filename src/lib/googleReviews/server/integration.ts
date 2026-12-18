// Conexión con Google (doc `googleIntegration/main`) y sincronización de
// reseñas a `googleReviews` + `googleReviewsSummary/main`.

import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getFirestoreAdmin } from "@/lib/apiAuth";
import collections from "@/lib/collections";
import { defaultShowOnWeb, originalComment, starRatingToNumber } from "../comment";
import { getLocationMetadata, listAllReviews } from "./businessProfile";
import { decryptSecret, encryptSecret } from "./crypto";
import { GoogleAuthExpiredError, refreshAccessToken, revokeToken } from "./oauth";

export const INTEGRATION_DOC = "main";
export const SUMMARY_DOC = "main";

export type TGoogleIntegration = {
  refreshTokenEnc: string | null;
  email: string | null;
  scope: string | null;
  connectedAt: Timestamp | null;
  connectedBy: string | null;
  accountName: string | null;
  locationName: string | null;
  locationTitle: string | null;
  lastSyncAt: Timestamp | null;
  lastSyncError: string | null;
};

function integrationRef() {
  return getFirestoreAdmin().collection(collections.GOOGLE_INTEGRATION).doc(INTEGRATION_DOC);
}

function summaryRef() {
  return getFirestoreAdmin().collection(collections.GOOGLE_REVIEWS_SUMMARY).doc(SUMMARY_DOC);
}

export async function getIntegration(): Promise<TGoogleIntegration | null> {
  const snap = await integrationRef().get();
  return snap.exists ? (snap.data() as TGoogleIntegration) : null;
}

export async function saveConnection(input: {
  refreshToken: string;
  email: string | null;
  scope: string;
  uid: string;
}) {
  await integrationRef().set({
    refreshTokenEnc: encryptSecret(input.refreshToken),
    email: input.email,
    scope: input.scope,
    connectedAt: FieldValue.serverTimestamp(),
    connectedBy: input.uid,
    accountName: null,
    locationName: null,
    locationTitle: null,
    lastSyncAt: null,
    lastSyncError: null,
  });
}

export async function selectLocation(loc: {
  accountName: string;
  locationName: string;
  title: string;
}) {
  await integrationRef().set(
    {
      accountName: loc.accountName,
      locationName: loc.locationName,
      locationTitle: loc.title,
      lastSyncError: null,
    },
    { merge: true }
  );
}

/** Access token fresco a partir del refresh token guardado. */
export async function getAccessToken(integ?: TGoogleIntegration | null): Promise<string> {
  const data = integ ?? (await getIntegration());
  if (!data?.refreshTokenEnc) throw new Error("No hay ninguna cuenta de Google conectada");
  try {
    return await refreshAccessToken(decryptSecret(data.refreshTokenEnc));
  } catch (e) {
    if (e instanceof GoogleAuthExpiredError) {
      await integrationRef().set({ lastSyncError: e.message }, { merge: true });
    }
    throw e;
  }
}

export async function disconnect() {
  const integ = await getIntegration();
  if (integ?.refreshTokenEnc) {
    try {
      await revokeToken(decryptSecret(integ.refreshTokenEnc));
    } catch {
      // Si no se puede descifrar o revocar, igual se borra la conexión local.
    }
  }
  // Las reseñas ya copiadas quedan (la web las sigue mostrando).
  await integrationRef().delete();
}

const toTs = (iso?: string) => (iso ? Timestamp.fromDate(new Date(iso)) : null);

export type TSyncResult = {
  fetched: number;
  added: number;
  updated: number;
  removed: number;
  averageRating: number | null;
  totalReviewCount: number;
};

/**
 * Trae todas las reseñas del local elegido y actualiza la copia en Firestore.
 * - `showOnWeb` se define solo al crear el doc; después lo maneja el equipo.
 * - Si Google ya no devuelve una reseña (la borró quien la escribió), se borra
 *   también acá, para no seguir mostrándola en la web.
 */
export async function syncReviews(): Promise<TSyncResult> {
  const integ = await getIntegration();
  if (!integ?.refreshTokenEnc) throw new Error("No hay ninguna cuenta de Google conectada");
  if (!integ.locationName) throw new Error("Falta elegir el local de Google");
  const locationName = integ.locationName;

  try {
    const accessToken = await getAccessToken(integ);
    const [{ reviews, averageRating, totalReviewCount, complete }, meta] = await Promise.all([
      listAllReviews(accessToken, locationName),
      getLocationMetadata(accessToken, locationName).catch(() => null),
    ]);

    const db = getFirestoreAdmin();
    const col = db.collection(collections.GOOGLE_REVIEWS);
    const existingSnap = await col.where("locationName", "==", locationName).select().get();
    const existing = new Set(existingSnap.docs.map((d) => d.id));
    const seen = new Set<string>();

    let added = 0;
    let updated = 0;
    let batch = db.batch();
    let ops = 0;
    const flush = async () => {
      if (ops > 0) await batch.commit();
      batch = db.batch();
      ops = 0;
    };

    for (const r of reviews) {
      if (!r.reviewId) continue;
      seen.add(r.reviewId);
      const rating = starRatingToNumber(r.starRating);
      const comment = originalComment(r.comment);
      const isAnonymous = Boolean(r.reviewer?.isAnonymous);
      const data: Record<string, unknown> = {
        reviewId: r.reviewId,
        locationName,
        rating,
        comment,
        reviewerName: isAnonymous ? "Usuario de Google" : r.reviewer?.displayName || "Usuario de Google",
        reviewerPhotoUrl: isAnonymous ? null : r.reviewer?.profilePhotoUrl || null,
        isAnonymous,
        createTime: toTs(r.createTime),
        updateTime: toTs(r.updateTime),
        reply: r.reviewReply?.comment
          ? { comment: originalComment(r.reviewReply.comment), updateTime: toTs(r.reviewReply.updateTime) }
          : null,
        syncedAt: FieldValue.serverTimestamp(),
      };
      if (existing.has(r.reviewId)) {
        updated++;
      } else {
        added++;
        data.showOnWeb = defaultShowOnWeb(rating, comment);
      }
      batch.set(col.doc(r.reviewId), data, { merge: true });
      if (++ops >= 400) await flush();
    }

    let removed = 0;
    if (complete) {
      for (const id of Array.from(existing)) {
        if (seen.has(id)) continue;
        batch.delete(col.doc(id));
        removed++;
        if (++ops >= 400) await flush();
      }
    }
    await flush();

    await summaryRef().set(
      {
        averageRating,
        totalReviewCount,
        locationTitle: meta?.title ?? integ.locationTitle ?? null,
        mapsUrl: meta?.mapsUrl ?? null,
        googleReviewUrl: meta?.newReviewUrl ?? null,
        lastSyncAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    await integrationRef().set(
      { lastSyncAt: FieldValue.serverTimestamp(), lastSyncError: null },
      { merge: true }
    );

    return { fetched: reviews.length, added, updated, removed, averageRating, totalReviewCount };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Error desconocido";
    await integrationRef().set({ lastSyncError: msg }, { merge: true });
    throw e;
  }
}
