'use client';

import { useMemo, useState } from "react";
import Link from "next/link";
import { useFirestore, useFirestoreCollectionData } from "reactfire";
import {
  collection,
  addDoc,
  doc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import { softDelete, filterActive } from '@/lib/softDelete';
import {
  isCategoryMadeToOrder,
  isCategoryVisibleInWeb,
  setCategoryMadeToOrder,
  setCategoryVisibleInWeb,
  setCategoryWebOrder,
} from '@/lib/categoryWeb';
import CategoryWebProductsModal from './CategoryWebProductsModal';
import CategoryImageModal from './CategoryImageModal';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import collections from "@/lib/collections";
import { Trash2, Edit, Globe, AlertTriangle, Hammer, ImagePlus } from "lucide-react";
import { TProduct, TProductCategory } from "@/types/product";

/** Input chico del orden en la web: guarda al salir o con Enter. Vacío = sin orden. */
function WebOrderInput({ category }: { category: TProductCategory }) {
  const firestore = useFirestore();
  const current = typeof category.orden === "number" ? String(category.orden) : "";
  const [value, setValue] = useState(current);
  const [saving, setSaving] = useState(false);

  // Si cambia en Firestore (otro usuario / otra pestaña), reflejarlo.
  const [lastSynced, setLastSynced] = useState(current);
  if (current !== lastSynced) {
    setLastSynced(current);
    setValue(current);
  }

  const save = async () => {
    const trimmed = value.trim();
    if (trimmed === current) return;
    const parsed = trimmed === "" ? null : Number(trimmed);
    if (parsed !== null && (!Number.isInteger(parsed) || parsed < 0)) {
      toast.error("El orden tiene que ser un número entero (0, 1, 2…)");
      setValue(current);
      return;
    }
    setSaving(true);
    try {
      await setCategoryWebOrder(firestore, category.id, parsed);
      toast.success(
        parsed === null
          ? `"${category.name}" vuelve al orden por defecto en la web`
          : `"${category.name}" queda en la posición ${parsed} de la web`
      );
    } catch (error) {
      console.error("Error al guardar el orden:", error);
      toast.error("No se pudo guardar el orden");
      setValue(current);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Input
      type="text"
      inputMode="numeric"
      value={value}
      disabled={saving}
      onChange={(e) => setValue(e.target.value.replace(/[^0-9]/g, ""))}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setValue(current);
          (e.target as HTMLInputElement).blur();
        }
      }}
      placeholder="—"
      className="h-8 w-16 text-center"
      title="Orden en la web (menor primero). Vacío = después de las que tienen orden."
    />
  );
}

export default function CategoriasPage() {
  const [newCategory, setNewCategory] = useState("");
  const [editingCategory, setEditingCategory] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const firestore = useFirestore();

  const categoriesCollection = collection(
    firestore,
    collections.products.CATEGORIES
  );
  const { data: categories } = useFirestoreCollectionData(
    categoriesCollection,
    {
      idField: "id",
    }
  );

  const { data: rawProducts } = useFirestoreCollectionData(
    collection(firestore, collections.PRODUCTS),
    { idField: "id" }
  );

  // Productos activos agrupados por categoría.
  const productsByCategory = useMemo(() => {
    const map = new Map<string, TProduct[]>();
    for (const p of filterActive(rawProducts as unknown as TProduct[])) {
      for (const catId of p.categories ?? []) {
        const list = map.get(catId);
        if (list) list.push(p);
        else map.set(catId, [p]);
      }
    }
    return map;
  }, [rawProducts]);

  const [webModalCategoryId, setWebModalCategoryId] = useState<string | null>(null);
  const [togglingWeb, setTogglingWeb] = useState<string | null>(null);

  const webModalCategory = useMemo(
    () =>
      (categories?.find((c: any) => c.id === webModalCategoryId) as unknown as TProductCategory) ??
      null,
    [categories, webModalCategoryId]
  );

  const [imageModalCategoryId, setImageModalCategoryId] = useState<string | null>(null);
  const imageModalCategory = useMemo(
    () =>
      (categories?.find((c: any) => c.id === imageModalCategoryId) as unknown as TProductCategory) ??
      null,
    [categories, imageModalCategoryId]
  );

  const [togglingMadeToOrder, setTogglingMadeToOrder] = useState<string | null>(null);

  const handleToggleMadeToOrder = async (category: TProductCategory) => {
    const next = !isCategoryMadeToOrder(category);
    setTogglingMadeToOrder(category.id);
    try {
      await setCategoryMadeToOrder(firestore, category.id, next);
      toast.success(
        next ? `"${category.name}" se fabrica a pedido` : `"${category.name}" ya no es a pedido`,
        {
          description: next
            ? "En la web sus productos nunca figuran sin stock y llevan la etiqueta \"A pedido\"."
            : "En la web sus productos vuelven a depender del stock.",
        }
      );
    } catch (error) {
      console.error("Error al cambiar 'a pedido':", error);
      toast.error("No se pudo actualizar la categoría");
    } finally {
      setTogglingMadeToOrder(null);
    }
  };

  const handleToggleWeb = async (category: TProductCategory) => {
    const next = !isCategoryVisibleInWeb(category);
    const onlineCount = (productsByCategory.get(category.id) ?? []).filter((p) => p.ecommerce).length;
    setTogglingWeb(category.id);
    try {
      await setCategoryVisibleInWeb(firestore, category.id, next);
      if (!next) {
        toast.success(`"${category.name}" ya no se muestra en la web`, {
          description: "Sus productos siguen en la tienda; solo se saca la categoría del menú y los filtros.",
        });
      } else if (onlineCount === 0) {
        toast.warning(`"${category.name}" se activó en la web`, {
          description: "Habilitá al menos un producto para el ecommerce: sin productos la categoría no se ve.",
        });
        setWebModalCategoryId(category.id);
      } else {
        toast.success(`"${category.name}" se muestra en la web`, {
          description: `${onlineCount} ${onlineCount === 1 ? "producto habilitado" : "productos habilitados"}.`,
        });
      }
    } catch (error) {
      console.error("Error al cambiar la visibilidad en la web:", error);
      toast.error("No se pudo actualizar la categoría");
    } finally {
      setTogglingWeb(null);
    }
  };

  const handleAddCategory = async () => {
    if (!newCategory.trim()) {
      toast.error("El nombre de la categoría no puede estar vacío");
      return;
    }

    try {
      await addDoc(categoriesCollection, {
        name: newCategory.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewCategory("");
      toast.success("Categoría creada con éxito");
    } catch (error) {
      console.error("Error al crear la categoría:", error);
      toast.error("Error al crear la categoría");
    }
  };

  const handleEditCategory = async () => {
    if (!editingCategory?.name.trim()) {
      toast.error("El nombre de la categoría no puede estar vacío");
      return;
    }

    try {
      const categoryRef = doc(
        firestore,
        collections.products.CATEGORIES,
        editingCategory.id
      );
      await updateDoc(categoryRef, {
        name: editingCategory.name.trim(),
        updatedAt: serverTimestamp(),
      });
      setEditingCategory(null);
      toast.success("Categoría actualizada con éxito");
    } catch (error) {
      console.error("Error al actualizar la categoría:", error);
      toast.error("Error al actualizar la categoría");
    }
  };

  const handleDeleteCategory = async (categoryId: string) => {
    if (!confirm("¿Estás seguro de que quieres eliminar esta categoría?")) {
      return;
    }

    try {
      await softDelete(firestore, collections.products.CATEGORIES, categoryId);
      toast.success("Categoría eliminada con éxito");
    } catch (error) {
      console.error("Error al eliminar la categoría:", error);
      toast.error("Error al eliminar la categoría");
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Categorías</h1>
        <Button
          asChild
          variant="outline"
        >
          <Link href="/publimar/banderas/productos">Volver a Productos</Link>
        </Button>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>
            {editingCategory ? "Editar Categoría" : "Nueva Categoría"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4">
            <div className="flex-1">
              <Label htmlFor="categoryName">Nombre de la categoría</Label>
              <Input
                id="categoryName"
                value={editingCategory ? editingCategory.name : newCategory}
                onChange={(e) =>
                  editingCategory
                    ? setEditingCategory({
                        ...editingCategory,
                        name: e.target.value,
                      })
                    : setNewCategory(e.target.value)
                }
                placeholder="Ej: Bandera Nacional"
              />
            </div>
          </div>
        </CardContent>
        <CardFooter>
          {editingCategory ? (
            <>
              <Button onClick={handleEditCategory} className="mr-2">
                Guardar Cambios
              </Button>
              <Button
                variant="outline"
                onClick={() => setEditingCategory(null)}
              >
                Cancelar
              </Button>
            </>
          ) : (
            <Button onClick={handleAddCategory}>Agregar Categoría</Button>
          )}
        </CardFooter>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-10">Nombre</TableHead>
                <TableHead>Web</TableHead>
                <TableHead>Productos en la web</TableHead>
                <TableHead>A pedido</TableHead>
                <TableHead>Orden</TableHead>
                <TableHead className="pr-10 text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {categories
                ?.filter((c: any) => !c.deleted)
                ?.sort((a, b) => a.name.localeCompare(b.name))
                ?.map((category) => {
                const typedCategory = category as unknown as TProductCategory;
                const inCategory = productsByCategory.get(typedCategory.id) ?? [];
                const onlineCount = inCategory.filter((p) => p.ecommerce).length;
                const visible = isCategoryVisibleInWeb(typedCategory);
                const isDefault = typeof typedCategory.visibleEnWeb !== "boolean";
                const madeToOrder = isCategoryMadeToOrder(typedCategory);
                return (
                  <TableRow key={typedCategory.id}>
                    <TableCell className="pl-10">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setImageModalCategoryId(typedCategory.id)}
                          className="group relative h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 transition-colors hover:border-blue-400"
                          title={
                            typedCategory.imageUrl
                              ? "Cambiar la imagen de la categoría"
                              : "Sin imagen propia (la web usa la foto de un producto). Click para subir una."
                          }
                        >
                          {typedCategory.imageUrl ? (
                            <img
                              src={typedCategory.imageUrl}
                              alt=""
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <ImagePlus className="m-auto h-4 w-4 text-slate-300 group-hover:text-blue-500" />
                          )}
                        </button>
                        <span>{typedCategory.name}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        disabled={togglingWeb === typedCategory.id}
                        onClick={() => handleToggleWeb(typedCategory)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                          visible
                            ? "border-blue-200 bg-blue-50 text-blue-700"
                            : "border-slate-200 bg-white text-slate-400 hover:text-slate-600"
                        }`}
                        title={
                          (visible ? "Ocultar de la web" : "Mostrar en la web") +
                          (isDefault ? " (hoy usa la configuración por defecto de la web)" : "")
                        }
                      >
                        <Globe className={`h-3.5 w-3.5 ${visible ? "text-blue-500" : ""}`} />
                        {visible ? "En la web" : "Oculta"}
                      </button>
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        onClick={() => setWebModalCategoryId(typedCategory.id)}
                        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-blue-700 hover:underline"
                        title="Ver productos y habilitarlos para el ecommerce"
                      >
                        {visible && onlineCount === 0 && (
                          <AlertTriangle
                            className="h-4 w-4 text-amber-500"
                            aria-label="Sin productos en la web: la categoría no se ve"
                          />
                        )}
                        {onlineCount} de {inCategory.length}
                      </button>
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        disabled={togglingMadeToOrder === typedCategory.id}
                        onClick={() => handleToggleMadeToOrder(typedCategory)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                          madeToOrder
                            ? "border-violet-200 bg-violet-50 text-violet-700"
                            : "border-slate-200 bg-white text-slate-400 hover:text-slate-600"
                        }`}
                        title={
                          (madeToOrder
                            ? "Sus productos nunca figuran sin stock en la web. Click para desactivar."
                            : "Marcar como a pedido: en la web sus productos nunca figuran sin stock.") +
                          (typeof typedCategory.aPedido !== "boolean" ? " (hoy usa la configuración por defecto de la web)" : "")
                        }
                      >
                        <Hammer className={`h-3.5 w-3.5 ${madeToOrder ? "text-violet-500" : ""}`} />
                        {madeToOrder ? "A pedido" : "Con stock"}
                      </button>
                    </TableCell>
                    <TableCell>
                      <WebOrderInput category={typedCategory} />
                    </TableCell>
                    <TableCell className="pr-8 text-right">
                      <Button
                        onClick={() =>
                          setEditingCategory({
                            id: typedCategory.id,
                            name: typedCategory.name,
                          })
                        }
                        variant="ghost"
                        size="icon"
                        title="Editar"
                        className="bg-blue-900 hover:bg-blue-700 hover:text-white text-white"
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        onClick={() => handleDeleteCategory(typedCategory.id)}
                        variant="ghost"
                        size="icon"
                        className="text-red-500 hover:text-red-700 hover:bg-red-50"
                        title="Eliminar"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <CategoryImageModal
        category={imageModalCategory}
        products={imageModalCategory ? productsByCategory.get(imageModalCategory.id) ?? [] : []}
        onClose={() => setImageModalCategoryId(null)}
      />

      <CategoryWebProductsModal
        category={webModalCategory}
        products={webModalCategory ? productsByCategory.get(webModalCategory.id) ?? [] : []}
        onClose={() => setWebModalCategoryId(null)}
      />
    </div>
  );
}
