"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { TGoogleReviewsStatus } from "@/types/googleReviews";

/** Llama a /api/google-reviews/* con el ID token del usuario logueado. */
export function useGoogleReviewsApi() {
  const { user } = useAuth();
  return useCallback(
    async <T = any>(path: string, init?: { method?: string; body?: unknown }): Promise<T> => {
      if (!user) throw new Error("Iniciá sesión de nuevo");
      const idToken = await user.getIdToken();
      const res = await fetch(`/api/google-reviews/${path}`, {
        method: init?.method || (init?.body !== undefined ? "POST" : "GET"),
        headers: {
          Authorization: `Bearer ${idToken}`,
          ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Algo falló. Probá de nuevo.");
      return data as T;
    },
    [user]
  );
}

export function useGoogleReviewsStatus() {
  const api = useGoogleReviewsApi();
  const [status, setStatus] = useState<TGoogleReviewsStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStatus(await api<TGoogleReviewsStatus>("status"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo revisar la conexión con Google");
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { status, loading, error, refresh };
}
