"use client";

import { Eye, EyeOff, Reply } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, toDateSafe } from "@/lib/utils";
import { TGoogleReview } from "@/types/googleReviews";
import { Stars } from "./Stars";

/** Por ahora se responde desde Google; responder desde la app es el paso siguiente. */
const REPLY_URL = "https://business.google.com/reviews";

const formatDate = (value: unknown) => {
  const d = toDateSafe(value);
  return d ? d.toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "-";
};

export function ReviewItem({
  review: r,
  saving,
  onToggleWeb,
}: {
  review: TGoogleReview;
  saving: boolean;
  onToggleWeb: (r: TGoogleReview) => void;
}) {
  return (
    <div className="flex items-start gap-4 py-4">
      {r.reviewerPhotoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={r.reviewerPhotoUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="h-9 w-9 shrink-0 rounded-full object-cover"
        />
      ) : (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-500">
          {(r.reviewerName || "?").charAt(0).toUpperCase()}
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p className="text-sm font-medium">{r.reviewerName}</p>
          <Stars rating={r.rating} />
          <span className="text-xs text-muted-foreground">{formatDate(r.createTime)}</span>
        </div>
        {r.comment ? (
          <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{r.comment}</p>
        ) : (
          <p className="text-sm italic text-muted-foreground">Solo puso estrellas, sin texto.</p>
        )}
        {r.reply ? (
          <div className="mt-2 rounded-lg border-l-2 border-blue-300 bg-blue-50/60 px-3 py-2">
            <p className="text-xs font-medium text-blue-900">Respuesta del local · {formatDate(r.reply.updateTime)}</p>
            <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{r.reply.comment}</p>
          </div>
        ) : (
          <a
            href={REPLY_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
          >
            <Reply className="h-3.5 w-3.5" />
            Responder en Google
          </a>
        )}
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={saving}
        onClick={() => onToggleWeb(r)}
        title={r.showOnWeb ? "Ocultar de la web" : "Mostrar en la web"}
        className={cn(
          "shrink-0",
          r.showOnWeb && "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
        )}
      >
        {r.showOnWeb ? <Eye className="h-4 w-4 sm:mr-1.5" /> : <EyeOff className="h-4 w-4 sm:mr-1.5" />}
        <span className="hidden sm:inline">{r.showOnWeb ? "En la web" : "Oculta"}</span>
      </Button>
    </div>
  );
}
