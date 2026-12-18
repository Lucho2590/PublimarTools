"use client";

import { useCallback, useEffect, useState } from "react";
import { useFirestore } from "reactfire";
import { doc, getDoc } from "firebase/firestore";
import collections from "@/lib/collections";
import { TGoogleReviewsSummary } from "@/types/googleReviews";

/** Lee `googleReviewsSummary/main` (promedio, total, link para dejar reseña). */
export function useGoogleReviewsSummary() {
  const firestore = useFirestore();
  const [summary, setSummary] = useState<Partial<TGoogleReviewsSummary> | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const snap = await getDoc(doc(firestore, collections.GOOGLE_REVIEWS_SUMMARY, "main"));
      setSummary(snap.exists() ? (snap.data() as Partial<TGoogleReviewsSummary>) : null);
    } catch (e) {
      console.error("Error leyendo el resumen de reseñas:", e);
    } finally {
      setLoading(false);
    }
  }, [firestore]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { summary, loading, reload };
}
