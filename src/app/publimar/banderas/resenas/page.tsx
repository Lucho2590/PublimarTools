'use client';
export const dynamic = "force-dynamic";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFirestore } from "reactfire";
import { collection, doc, getDocs, limit, orderBy, query, updateDoc } from "firebase/firestore";
import { Globe, Loader2, Reply, Search, Star, ThumbsDown } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SummaryCard } from "@/components/admin/SummaryCard";
import { TablePagination } from "@/components/admin/TablePagination";
import { useGoogleReviewsSummary } from "@/hooks/useGoogleReviewsSummary";
import collections from "@/lib/collections";
import { TGoogleReview } from "@/types/googleReviews";
import { ConnectionCard } from "./components/ConnectionCard";
import { ReviewRequestCard } from "./components/ReviewRequestCard";
import { ReviewItem } from "./components/ReviewItem";
import { useGoogleReviewsStatus } from "./components/useGoogleReviewsApi";

type Filter = "all" | "unanswered" | "low" | "web" | "hidden";

const REVIEWS_CAP = 2000;

const formatRating = (n: number | null | undefined) =>
  typeof n === "number" ? n.toLocaleString("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : "—";

export default function ResenasGooglePage() {
  const firestore = useFirestore();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { status, loading: statusLoading, error: statusError, refresh: refreshStatus } = useGoogleReviewsStatus();
  const { summary, reload: reloadSummary } = useGoogleReviewsSummary();

  const [reviews, setReviews] = useState<TGoogleReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadReviews = useCallback(async () => {
    try {
      setLoading(true);
      const snap = await getDocs(
        query(
          collection(firestore, collections.GOOGLE_REVIEWS),
          orderBy("createTime", "desc"),
          limit(REVIEWS_CAP)
        )
      );
      setReviews(snap.docs.map((d) => ({ ...(d.data() as Omit<TGoogleReview, "id">), id: d.id })));
    } catch (error) {
      console.error("Error cargando reseñas:", error);
      toast.error("No se pudieron cargar las reseñas");
    } finally {
      setLoading(false);
    }
  }, [firestore]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  // Vuelta desde Google (/api/google-reviews/oauth/callback).
  useEffect(() => {
    const result = searchParams?.get("google");
    if (!result) return;
    if (result === "ok") toast.success("Cuenta de Google conectada");
    else toast.error(searchParams?.get("msg") || "No se pudo conectar con Google");
    router.replace("/publimar/banderas/resenas");
  }, [searchParams, router]);

  const refreshAll = useCallback(() => {
    refreshStatus();
    reloadSummary();
    loadReviews();
  }, [refreshStatus, reloadSummary, loadReviews]);

  const toggleWeb = async (review: TGoogleReview) => {
    const next = !review.showOnWeb;
    setSavingId(review.id);
    try {
      await updateDoc(doc(firestore, collections.GOOGLE_REVIEWS, review.id), { showOnWeb: next });
      setReviews((prev) => prev.map((r) => (r.id === review.id ? { ...r, showOnWeb: next } : r)));
      toast.success(next ? "Se muestra en la web" : "Oculta en la web");
    } catch (error) {
      console.error("Error actualizando reseña:", error);
      toast.error("No se pudo actualizar la reseña");
    } finally {
      setSavingId(null);
    }
  };

  const counts = useMemo(
    () => ({
      unanswered: reviews.filter((r) => !r.reply).length,
      low: reviews.filter((r) => r.rating > 0 && r.rating <= 3).length,
      web: reviews.filter((r) => r.showOnWeb).length,
    }),
    [reviews]
  );

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return reviews.filter((r) => {
      if (filter === "unanswered" && r.reply) return false;
      if (filter === "low" && !(r.rating > 0 && r.rating <= 3)) return false;
      if (filter === "web" && !r.showOnWeb) return false;
      if (filter === "hidden" && r.showOnWeb) return false;
      if (!term) return true;
      return [r.reviewerName, r.comment, r.reply?.comment].some((v) => (v || "").toLowerCase().includes(term));
    });
  }, [reviews, searchTerm, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const pageItems = filtered.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  const setFilterAndReset = (f: Filter) => {
    setFilter(f);
    setCurrentPage(1);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Reseñas de Google</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Las reseñas del local en Google. Elegí cuáles se muestran en la web de Banderas.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <ConnectionCard status={status} loading={statusLoading} error={statusError} onChanged={refreshAll} />
        <ReviewRequestCard summary={summary} onSaved={reloadSummary} />
      </div>

      {/* Resumen */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          title="Promedio"
          value={formatRating(summary?.averageRating)}
          subtitle={summary?.totalReviewCount ? `${summary.totalReviewCount} reseñas en Google` : "Sin datos todavía"}
          icon={Star}
          variant="amber"
          onClick={() => setFilterAndReset("all")}
        />
        <SummaryCard
          title="Sin responder"
          value={counts.unanswered}
          icon={Reply}
          variant="blue"
          onClick={() => setFilterAndReset("unanswered")}
        />
        <SummaryCard
          title="3 estrellas o menos"
          value={counts.low}
          icon={ThumbsDown}
          variant="red"
          onClick={() => setFilterAndReset("low")}
        />
        <SummaryCard
          title="En la web"
          value={counts.web}
          subtitle={`de ${reviews.length}`}
          icon={Globe}
          variant="green"
          onClick={() => setFilterAndReset("web")}
        />
      </div>

      {/* Filtros */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-5">
          <div className="flex flex-col gap-3 md:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Buscar por nombre o texto de la reseña..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
            <Select value={filter} onValueChange={(v) => setFilterAndReset(v as Filter)}>
              <SelectTrigger className="md:w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                <SelectItem value="unanswered">Sin responder</SelectItem>
                <SelectItem value="low">3 estrellas o menos</SelectItem>
                <SelectItem value="web">Visibles en la web</SelectItem>
                <SelectItem value="hidden">Ocultas en la web</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Listado */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      ) : (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-semibold">Reseñas</CardTitle>
              <span className="text-sm text-muted-foreground">{filtered.length} resultados</span>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {pageItems.length > 0 ? (
              <div className="divide-y">
                {pageItems.map((r) => (
                  <ReviewItem key={r.id} review={r} saving={savingId === r.id} onToggleWeb={toggleWeb} />
                ))}
              </div>
            ) : (
              <div className="py-8 text-center text-sm text-muted-foreground">
                {reviews.length === 0
                  ? status?.connected
                    ? "Todavía no se trajo ninguna reseña. Tocá \"Actualizar reseñas\"."
                    : "Cuando conectes la cuenta de Google, las reseñas van a aparecer acá."
                  : "No hay reseñas que coincidan con el filtro."}
              </div>
            )}

            <TablePagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={filtered.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(n) => {
                setItemsPerPage(n);
                setCurrentPage(1);
              }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
