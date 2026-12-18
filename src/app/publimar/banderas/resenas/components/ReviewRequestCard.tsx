"use client";

import { useEffect, useState } from "react";
import { useFirestore } from "reactfire";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import collections from "@/lib/collections";
import {
  effectiveReviewUrl,
  looksLikeGoogleReviewUrl,
  reviewRequestMessage,
} from "@/lib/googleReviews/requestReview";
import { TGoogleReviewsSummary } from "@/types/googleReviews";

/**
 * Link para pedir reseñas. Si Google está conectado viene solo; si no (o si
 * prefieren otro), se carga a mano. Lo usa el botón "Pedir reseña por
 * WhatsApp" del detalle de cada venta, y la web lo puede usar también.
 */
export function ReviewRequestCard({
  summary,
  onSaved,
}: {
  summary: Partial<TGoogleReviewsSummary> | null;
  onSaved: () => void;
}) {
  const firestore = useFirestore();
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValue(summary?.reviewUrl || "");
  }, [summary?.reviewUrl]);

  const fromGoogle = (summary?.googleReviewUrl || "").trim();
  const current = effectiveReviewUrl(summary);
  const dirty = value.trim() !== (summary?.reviewUrl || "");

  const save = async () => {
    const url = value.trim();
    if (url && !looksLikeGoogleReviewUrl(url)) {
      toast.error("Pegá un link de Google (empieza con https:// y es de google.com o g.page)");
      return;
    }
    setSaving(true);
    try {
      await setDoc(
        doc(firestore, collections.GOOGLE_REVIEWS_SUMMARY, "main"),
        { reviewUrl: url || null, reviewUrlUpdatedAt: serverTimestamp() },
        { merge: true }
      );
      toast.success(url ? "Link guardado" : "Se va a usar el link que informa Google");
      onSaved();
    } catch (e) {
      console.error("Error guardando el link de reseñas:", e);
      toast.error("No se pudo guardar el link");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <MessageCircle className="h-5 w-5 text-green-600" />
          Pedir reseñas por WhatsApp
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 pt-0">
        <p className="text-sm text-slate-600">
          En el detalle de cada venta aparece el botón <b>&quot;Pedir reseña por WhatsApp&quot;</b>: abre el chat
          con el cliente y el mensaje listo con este link.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={fromGoogle || "https://g.page/r/…/review"}
          />
          <Button onClick={save} disabled={saving || !dirty} className="shrink-0">
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            Guardar
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {fromGoogle
            ? "Si lo dejás vacío se usa el link que informa Google."
            : 'Para conseguirlo: buscá el local en Google con el Gmail del local → "Pedir reseñas" (o "Compartir formulario de reseñas") → copiá el link.'}
        </p>
        {current ? (
          <div className="space-y-2 rounded-lg border bg-slate-50 p-3">
            <p className="text-xs font-medium text-slate-500">Así le llega al cliente:</p>
            <p className="whitespace-pre-wrap break-words text-sm">{reviewRequestMessage("Juan", current)}</p>
            <a
              href={current}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
            >
              Probar el link <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Todavía no hay link: el botón de las ventas queda deshabilitado hasta que lo cargues.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
