'use client';

import { useMemo, useState } from "react";
import { useFirestore } from "reactfire";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import { toast } from "sonner";
import { AlertTriangle, Globe, Image as ImageIcon, Search, ShoppingCartIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import collections from "@/lib/collections";
import { generateSlug } from "@/lib/utils";
import { useAuditLog } from "@/hooks/useAuditLog";
import { EAuditAction, EAuditEntityType, EAuditSection } from "@/types/auditLog";
import { TProduct, TProductCategory } from "@/types/product";
import {
  describeActivatedCategories,
  ensureCategoriesVisibleInWeb,
  isCategoryVisibleInWeb,
} from "@/lib/categoryWeb";

type Props = {
  category: TProductCategory | null;
  /** Productos activos (no eliminados) de la categoría. */
  products: TProduct[];
  onClose: () => void;
};

function totalStock(p: TProduct): number | null {
  if (!Array.isArray(p.variants) || !p.variants.length) return null;
  let total = 0;
  for (const v of p.variants) {
    if (v.stock === null || v.stock === undefined || v.stock === "") return null; // stock infinito
    total += Number(v.stock) || 0;
  }
  return total;
}

export default function CategoryWebProductsModal({ category, products, onClose }: Props) {
  const firestore = useFirestore();
  const { logEvent } = useAuditLog();
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState<Set<string>>(new Set());

  const sorted = useMemo(
    () => [...products].sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "", "es")),
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (p) => p.name?.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q)
    );
  }, [sorted, search]);

  const onlineCount = products.filter((p) => p.ecommerce).length;
  const categoryVisible = category ? isCategoryVisibleInWeb(category) : false;

  const toggleEcommerce = async (product: TProduct) => {
    const next = !product.ecommerce;
    setPending((s) => new Set(s).add(product.id));
    try {
      const update = {
        ecommerce: next,
        updatedAt: serverTimestamp(),
        ...(next ? { slug: generateSlug(product.name, product.id) } : {}),
      };
      await updateDoc(doc(firestore, collections.PRODUCTS, product.id), update);

      // Producto en la web → todas sus categorías también.
      const activated = next
        ? await ensureCategoriesVisibleInWeb(firestore, product.categories ?? [])
        : [];

      await logEvent({
        section: EAuditSection.BANDERAS_PRODUCTOS,
        entityType: EAuditEntityType.PRODUCT,
        entityId: product.id,
        entityLabel: product.name,
        action: EAuditAction.UPDATE,
        description: `${next ? "Habilitó" : "Deshabilitó"} en la web el producto ${product.name}`,
        changes: { before: { ecommerce: !!product.ecommerce }, after: { ecommerce: next } },
        metadata: { source: "categorias", categoryId: category?.id },
      });

      toast.success(next ? `"${product.name}" ahora está en la web` : `"${product.name}" ya no está en la web`, {
        description: describeActivatedCategories(activated) ?? undefined,
      });
    } catch (error) {
      console.error("Error al cambiar ecommerce del producto:", error);
      toast.error("No se pudo actualizar el producto");
    } finally {
      setPending((s) => {
        const n = new Set(s);
        n.delete(product.id);
        return n;
      });
    }
  };

  return (
    <Dialog
      open={!!category}
      onOpenChange={(open) => {
        if (!open) {
          setSearch("");
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-blue-600" />
            {category?.name} en la web
          </DialogTitle>
          <DialogDescription>
            {onlineCount} de {products.length} productos habilitados para el ecommerce.
          </DialogDescription>
        </DialogHeader>

        {categoryVisible && onlineCount === 0 && (
          <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <p>
              La categoría está activa, pero <strong>no se va a ver en la web</strong> hasta que
              habilites al menos un producto para el ecommerce.
            </p>
          </div>
        )}

        {products.length > 0 && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre o SKU"
              className="pl-9"
            />
          </div>
        )}

        <div className="flex-1 overflow-y-auto -mx-6 px-6 divide-y divide-slate-100 min-h-[120px]">
          {products.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">
              Esta categoría no tiene productos. Asignale productos desde la edición de cada producto.
            </p>
          )}
          {products.length > 0 && filtered.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">No hay productos que coincidan.</p>
          )}
          {filtered.map((p) => {
            const stock = totalStock(p);
            const busy = pending.has(p.id);
            const image = (p.imageUrls as unknown as string[] | undefined)?.[0];
            return (
              <div key={p.id} className="flex items-center gap-3 py-2.5">
                <div className="h-10 w-10 shrink-0 overflow-hidden rounded-md bg-slate-100 flex items-center justify-center">
                  {image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={image} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ImageIcon className="h-4 w-4 text-slate-300" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {p.variants?.length ?? 0} {p.variants?.length === 1 ? "medida" : "medidas"}
                    {stock !== null && ` · stock ${stock}`}
                    {!image && " · sin foto"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleEcommerce(p)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                    p.ecommerce
                      ? "border-blue-200 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-400 hover:text-slate-600"
                  }`}
                  title={p.ecommerce ? "Deshabilitar en la web" : "Habilitar en la web"}
                >
                  <ShoppingCartIcon className={`h-3.5 w-3.5 ${p.ecommerce ? "fill-blue-500 text-blue-500" : ""}`} />
                  Ecommerce
                </button>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
