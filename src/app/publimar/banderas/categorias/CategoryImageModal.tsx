'use client';

import { useRef, useState } from "react";
import { useFirestore } from "reactfire";
import { toast } from "sonner";
import { Image as ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { removeCategoryImage, uploadCategoryImage } from "@/lib/categoryWeb";
import { TProduct, TProductCategory } from "@/types/product";

const MAX_SIZE_MB = 5;

type Props = {
  category: TProductCategory | null;
  /** Productos activos (no eliminados) de la categoría. */
  products: TProduct[];
  onClose: () => void;
};

/** Foto que hoy usa la web cuando la categoría no tiene imagen propia (aprox.). */
function fallbackCover(products: TProduct[]): string | null {
  const online = products.filter((p) => p.ecommerce);
  for (const p of [...online, ...products]) {
    const url = p.imageUrls?.[0];
    if (url) return url;
  }
  return null;
}

export default function CategoryImageModal({ category, products, onClose }: Props) {
  const firestore = useFirestore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"upload" | "remove" | null>(null);
  const [dragging, setDragging] = useState(false);

  const own = category?.imageUrl?.trim() || null;
  const fallback = own ? null : fallbackCover(products);
  const preview = own ?? fallback;

  const handleFile = async (file: File | undefined) => {
    if (!category || !file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("El archivo no es una imagen");
      return;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      toast.error(`La imagen supera los ${MAX_SIZE_MB}MB`);
      return;
    }
    setBusy("upload");
    try {
      await uploadCategoryImage(firestore, category, file);
      toast.success(`Imagen de "${category.name}" guardada`, {
        description: "Ya se usa como portada de la categoría en la web.",
      });
    } catch (error) {
      console.error("Error al subir la imagen de la categoría:", error);
      toast.error("No se pudo subir la imagen");
    } finally {
      setBusy(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleRemove = async () => {
    if (!category || !own) return;
    if (!confirm(`¿Quitar la imagen de "${category.name}"? La web va a usar la foto de uno de sus productos.`)) return;
    setBusy("remove");
    try {
      await removeCategoryImage(firestore, category);
      toast.success(`Se quitó la imagen de "${category.name}"`);
    } catch (error) {
      console.error("Error al quitar la imagen de la categoría:", error);
      toast.error("No se pudo quitar la imagen");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Dialog open={!!category} onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Imagen de {category?.name}</DialogTitle>
          <DialogDescription>
            Es la portada de la categoría en la web: inicio, menú &quot;Categorías&quot; y filtros de la tienda.
          </DialogDescription>
        </DialogHeader>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!busy) handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`relative overflow-hidden rounded-xl border-2 border-dashed transition-colors ${
            dragging ? "border-blue-500 bg-blue-50" : "border-slate-200 bg-slate-50"
          }`}
        >
          {preview ? (
            <img
              src={preview}
              alt={category?.name ?? ""}
              className={`aspect-[4/3] w-full object-cover ${own ? "" : "opacity-60"}`}
            />
          ) : (
            <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 text-slate-400">
              <ImageIcon className="h-10 w-10" />
              <span className="text-sm">Sin imagen</span>
            </div>
          )}
          {busy === "upload" && (
            <div className="absolute inset-0 flex items-center justify-center bg-white/70">
              <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
            </div>
          )}
          {!own && (
            <div className="absolute inset-x-0 bottom-0 bg-black/55 px-3 py-2 text-xs text-white">
              {fallback
                ? "Sin imagen propia: hoy la web usa la foto de uno de sus productos (puede variar)."
                : "Sin imagen propia y sin fotos de productos: la web muestra un ícono."}
            </div>
          )}
        </div>

        {preview && (
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Así se ve en el menú:</span>
            <img src={preview} alt="" className="h-10 w-10 rounded-lg object-cover" />
            <img src={preview} alt="" className="h-7 w-7 rounded-full object-cover" />
          </div>
        )}

        <p className="text-xs text-slate-500">
          Se recorta al centro (cuadrada, redonda y 4:3), así que conviene que lo importante esté en el medio.
          JPG, PNG o WebP, hasta {MAX_SIZE_MB}MB. También podés arrastrarla al recuadro.
        </p>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {own ? (
            <Button
              variant="ghost"
              onClick={handleRemove}
              disabled={!!busy}
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              {busy === "remove" ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="mr-2 h-4 w-4" />
              )}
              Quitar imagen
            </Button>
          ) : (
            <span />
          )}
          <Button onClick={() => inputRef.current?.click()} disabled={!!busy}>
            <Upload className="mr-2 h-4 w-4" />
            {busy === "upload" ? "Subiendo..." : own ? "Cambiar imagen" : "Subir imagen"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
