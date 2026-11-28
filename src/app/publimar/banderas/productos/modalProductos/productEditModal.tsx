'use client';

import { isDeleted } from "@/lib/softDelete";
import { RecommendedProductsPicker } from "@/components/products/RecommendedProductsPicker";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useFirestore, useFirestoreDoc, useFirestoreCollectionData } from "reactfire";
import { collection, doc, updateDoc, serverTimestamp, getDoc } from "firebase/firestore";
import { useAuditLog } from "@/hooks/useAuditLog";
import {
  buildChanges,
  describeProductUpdate,
  describeStockChange,
  diffVariants,
  generateCorrelationId,
} from "@/lib/auditLog";
import {
  EAuditAction,
  EAuditEntityType,
  EAuditSection,
} from "@/types/auditLog";
import { recordPriceChanges } from "@/lib/priceHistory";
import { EPriceChangeSource, TPriceChangeInput } from "@/types/priceHistory";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import { storage } from "@/lib/firebase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import collections from "@/lib/collections";
import { TProduct, TProductCategory, TProductGroup, TProductVariant } from "@/types/product";
import { Trash2, Bell, ShoppingCartIcon, Upload, X, Image as ImageIcon, PackageCheck, PackageX, Plus } from "lucide-react";
import { generateSlug } from "@/lib/utils";
import { ensureCategoriesVisibleInWeb, describeActivatedCategories } from "@/lib/categoryWeb";

interface ProductEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  productId: string | null;
  onProductUpdated?: () => void;
}

export default function ProductEditModal({
  isOpen,
  onClose,
  productId,
  onProductUpdated,
}: ProductEditModalProps) {
  const [loading, setLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const firestore = useFirestore();
  const { logEvent, actor } = useAuditLog();

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    categories: [] as string[],
    group: "",
    recommendedProductIds: [] as string[],
    imageUrls: [] as string[],
    hasVariants: true,
    price: "",
    stock: "",
    sku: "",
    size: "",
    lowStock: false,
    ecommerce: false,
    variants: [{
      id: crypto.randomUUID(),
      size: "",
      price: "",
      stock: "",
    }] as TProductVariant[],
  });

  // Reset function (stable reference)
  const resetModalState = useCallback(() => {
    setLoading(false);
    setFormData({
      name: "",
      description: "",
      categories: [] as string[],
      group: "",
      recommendedProductIds: [] as string[],
      imageUrls: [] as string[],
      hasVariants: true,
      price: "",
      stock: "",
      sku: "",
      size: "",
      lowStock: false,
      ecommerce: false,
      variants: [{
        id: crypto.randomUUID(),
        size: "",
        price: "",
        stock: "",
      }] as TProductVariant[],
    });
  }, []);

  // Obtener categorías
  const categoriesCollection = collection(
    firestore,
    collections.products.CATEGORIES
  );
  const { data: rawCategories } = useFirestoreCollectionData(categoriesCollection, {
    idField: "id",
  });
  // Soft delete: los eliminados solo se ven en /sudo.
  const categories = useMemo(
    () => rawCategories?.filter((x: any) => !isDeleted(x)),
    [rawCategories]
  );

  // Obtener grupos
  const groupsCollection = collection(
    firestore,
    collections.products.GROUPS
  );
  const { data: rawGroups } = useFirestoreCollectionData(groupsCollection, {
    idField: "id",
  });
  // Soft delete: los eliminados solo se ven en /sudo.
  const groups = useMemo(
    () => rawGroups?.filter((x: any) => !isDeleted(x)),
    [rawGroups]
  );

  // Obtener el producto a editar
  const productRef = productId ? doc(firestore, collections.PRODUCTS, productId) : null;
  const { status: productStatus, data: productData } = useFirestoreDoc(
    productRef || doc(firestore, collections.PRODUCTS, "dummy"),
    { idField: "id" }
  );

  // Reset al cerrar modal
  useEffect(() => {
    if (!isOpen) {
      resetModalState();
      return;
    }

    if (productData && productId && productStatus === "success") {
      // Check if productData has data() method (DocumentSnapshot) or is already the data
      const product = typeof productData.data === 'function' 
        ? productData.data() as unknown as TProduct
        : productData as unknown as TProduct;
      
      if (product) {
        setFormData({
          name: product.name || "",
          description: product.description || "",
          categories: Array.isArray(product.categories) ? product.categories : [],
          group: product.group || "",
          recommendedProductIds: Array.isArray(product.recommendedProductIds) ? product.recommendedProductIds : [],
          imageUrls: Array.isArray(product.imageUrls) ? product.imageUrls : [],
          hasVariants: true,
          price: "",
          stock: "",
          sku: product.sku || "",
          size: "",
          lowStock: product.lowStock || false,
          ecommerce: product.ecommerce || false,
          variants: Array.isArray(product.variants) && product.variants.length > 0
            ? product.variants.map(variant => ({
                ...variant,
                price: variant.price.toString(),
                stock: variant.stock != null ? variant.stock.toString() : "",
              }))
            : [{
                id: crypto.randomUUID(),
                size: "",
                price: "",
                stock: "",
              }],
        });
      }
    }
  }, [isOpen, productData, productId, productStatus, resetModalState]);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleCategoryChange = (categoryId: string) => {
    setFormData((prev) => ({
      ...prev,
      categories: prev.categories.includes(categoryId)
        ? prev.categories.filter((id) => id !== categoryId)
        : [...prev.categories, categoryId],
    }));
  };

  const handleRemoveVariant = (variantId: string) => {
    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.filter((v) => v.id !== variantId),
    }));
  };

  // Upload de imágenes a Firebase Storage (soporta múltiples archivos)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !productId) return;

    // Convertir FileList a array para procesar
    const fileArray = Array.from(files);

    // Validar todos los archivos primero
    const invalidFiles = fileArray.filter(file => !file.type.startsWith('image/'));
    if (invalidFiles.length > 0) {
      toast.error(`${invalidFiles.length} archivo(s) no son imágenes válidas`);
      return;
    }

    const oversizedFiles = fileArray.filter(file => file.size > 5 * 1024 * 1024);
    if (oversizedFiles.length > 0) {
      toast.error(`${oversizedFiles.length} imagen(es) superan los 5MB`);
      return;
    }

    setUploadingImage(true);

    try {
      const uploadPromises = fileArray.map(async (file) => {
        // Crear referencia única en Storage
        const fileName = `${Date.now()}_${file.name}`;
        const storageRef = ref(storage, `products/${productId}/${fileName}`);

        // Subir archivo
        await uploadBytes(storageRef, file);

        // Obtener URL de descarga
        return await getDownloadURL(storageRef);
      });

      // Esperar que todas las imágenes se suban
      const uploadedUrls = await Promise.all(uploadPromises);

      // Agregar URLs al formData
      setFormData((prev) => ({
        ...prev,
        imageUrls: [...prev.imageUrls, ...uploadedUrls],
      }));

      toast.success(`${uploadedUrls.length} imagen(es) subida(s) exitosamente`);

      // Reset input
      e.target.value = '';
    } catch (error) {
      console.error('Error al subir imágenes:', error);
      toast.error('Error al subir las imágenes');
    } finally {
      setUploadingImage(false);
    }
  };

  // Eliminar imagen
  const handleRemoveImage = async (imageUrl: string, index: number) => {
    try {
      // Extraer path del Storage desde la URL
      const urlParts = imageUrl.split('/o/')[1];
      if (urlParts) {
        const imagePath = decodeURIComponent(urlParts.split('?')[0]);
        const imageRef = ref(storage, imagePath);

        // Eliminar de Storage
        await deleteObject(imageRef);
      }

      // Eliminar del formData
      setFormData((prev) => ({
        ...prev,
        imageUrls: prev.imageUrls.filter((_, i) => i !== index),
      }));

      toast.success('Imagen eliminada');
    } catch (error) {
      console.error('Error al eliminar imagen:', error);
      toast.error('Error al eliminar la imagen');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productRef) return;

    setLoading(true);

    try {
      // Validar que haya al menos una variante
      if (formData.variants.length === 0) {
        toast.error("Debe agregar al menos una variante al producto");
        setLoading(false);
        return;
      }

      // Validar que todas las variantes tengan medida y precio (stock vacío = infinito)
      const invalidVariants = formData.variants.filter(
        (variant) => !variant.size || !variant.price
      );
      if (invalidVariants.length > 0) {
        toast.error("Todas las variantes deben tener medida y precio");
        setLoading(false);
        return;
      }

      const productData = {
        name: formData.name || "",
        description: formData.description || "",
        categories: formData.categories || [],
        group: formData.group || "",
        recommendedProductIds: formData.recommendedProductIds || [],
        imageUrls: formData.imageUrls,
        hasVariants: true,
        price: null,
        stock: null,
        sku: formData.sku || "",
        size: "",
        lowStock: formData.lowStock,
        ecommerce: formData.ecommerce,
        variants: formData.variants.map(variant => ({
          id: variant.id,
          size: variant.size,
          price: parseFloat(String(variant.price)) || 0,
          stock: variant.stock !== "" ? (parseInt(String(variant.stock)) || 0) : null,
          sku: variant.sku || "",
          discountStock: variant.discountStock !== false
        })),
        updatedAt: serverTimestamp(),
      };

      // Generar/actualizar slug si ecommerce está activo
      if (formData.ecommerce && productId) {
        const slug = generateSlug(formData.name, productId);
        productData.slug = slug;
      }

      // Snapshot before update for audit diff
      const beforeSnap = await getDoc(productRef);
      const before = beforeSnap.exists() ? beforeSnap.data() : null;

      await updateDoc(productRef, productData);

      const correlationId = generateCorrelationId();
      const variantDiffs = diffVariants(
        productId!,
        before?.name ?? productData.name,
        (before?.variants ?? []) as any,
        productData.variants as any
      );

      await Promise.all(
        variantDiffs.map((d) =>
          logEvent({
            section: EAuditSection.BANDERAS_STOCK,
            entityType: EAuditEntityType.PRODUCT_VARIANT,
            entityId: `${d.productId}:${d.variantId}`,
            entityLabel: `${d.productName ?? ""}${d.variantName ? ` · ${d.variantName}` : ""}`,
            action: EAuditAction.STOCK_CHANGE,
            description: describeStockChange(
              d.productName ?? "",
              d.variantName,
              d.delta,
              "product_edit"
            ),
            metadata: {
              reason: "product_edit",
              productId: d.productId,
              productName: d.productName,
              variantId: d.variantId,
              variantName: d.variantName,
              stockBefore: d.stockBefore,
              stockAfter: d.stockAfter,
              delta: d.delta,
            },
            correlationId,
          })
        )
      );

      const productWatched = [
        "name","description","categories","group","recommendedProductIds","sku","lowStock","ecommerce","imageUrls","variants"
      ];
      const productChanges = buildChanges(before as any, productData as any, productWatched);
      const changedFields = Object.keys(productChanges.after ?? {});
      await logEvent({
        section: EAuditSection.BANDERAS_PRODUCTOS,
        entityType: EAuditEntityType.PRODUCT,
        entityId: productId!,
        entityLabel: productData.name,
        action: EAuditAction.UPDATE,
        description: describeProductUpdate(productData.name, changedFields),
        changes: productChanges,
        metadata: {
          variantCount: productData.variants.length,
          stockChanges: variantDiffs.length,
        },
        correlationId,
      });

      // Historial de cambios de precio: diff por variante (match por id).
      const beforeVariants: any[] = Array.isArray(before?.variants)
        ? (before!.variants as any[])
        : [];
      const beforePriceById = new Map<string, number>(
        beforeVariants.map((v) => [v.id, Number(v.price)])
      );
      const priceChanges: TPriceChangeInput[] = [];
      for (const v of productData.variants) {
        const oldPrice = beforePriceById.get(v.id);
        if (oldPrice === undefined) continue; // variante nueva: no es cambio de precio
        if (oldPrice === v.price) continue;
        priceChanges.push({
          productId: productId!,
          productName: productData.name,
          variantId: v.id,
          variantSize: v.size ?? null,
          oldPrice,
          newPrice: v.price,
        });
      }
      await recordPriceChanges(
        firestore,
        actor,
        priceChanges,
        EPriceChangeSource.EDICION,
        correlationId
      );

      // Producto en la web → sus categorías también. Si recién se habilita,
      // todas; si ya estaba online, solo las categorías nuevas que se le sumaron.
      let activatedCategories: string[] = [];
      if (productData.ecommerce) {
        const beforeCategories: string[] = before?.ecommerce ? (before?.categories ?? []) : [];
        const toActivate = productData.categories.filter((c) => !beforeCategories.includes(c));
        if (toActivate.length) {
          activatedCategories = await ensureCategoriesVisibleInWeb(firestore, toActivate);
        }
      }

      toast.success("Producto actualizado con éxito", {
        description: describeActivatedCategories(activatedCategories) ?? undefined,
      });
      onProductUpdated?.();
      onClose();
    } catch (error) {
      console.error("Error al actualizar el producto:", error);
      toast.error("Error al actualizar el producto");
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !productId) return null;

  if (productStatus === "loading" && productId) {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <div className="flex justify-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-slate-900"></div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  if (productStatus === "success" && !productData && productId) {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <div className="text-center py-12">
            <h2 className="text-2xl font-bold text-slate-900">
              Producto no encontrado
            </h2>
            <p className="mt-2 text-slate-600">
              El producto que buscas no existe o ha sido eliminado.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          title="Cerrar"
          className="absolute right-4 top-4 z-10 rounded-md p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
        >
          <X className="h-5 w-5" />
        </button>
        <DialogHeader className="pr-8">
          <DialogTitle className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="text-lg font-semibold">Editar producto</span>
            {formData.name && (
              <span className="text-lg font-normal text-slate-500 truncate">
                {formData.name}
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, lowStock: !prev.lowStock }))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  formData.lowStock
                    ? "border-amber-200 bg-amber-50 text-amber-700"
                    : "border-slate-200 bg-white text-slate-400 hover:text-slate-600"
                }`}
                title={formData.lowStock ? "Desactivar alerta de stock bajo" : "Activar alerta de stock bajo"}
              >
                <Bell className={`h-3.5 w-3.5 ${formData.lowStock ? "fill-amber-500 text-amber-500" : ""}`} />
                Alerta de stock
              </button>
              <button
                type="button"
                onClick={() => setFormData(prev => ({ ...prev, ecommerce: !prev.ecommerce }))}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  formData.ecommerce
                    ? "border-blue-200 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-400 hover:text-slate-600"
                }`}
                title={formData.ecommerce ? "Desactivar ecommerce" : "Activar ecommerce"}
              >
                <ShoppingCartIcon className={`h-3.5 w-3.5 ${formData.ecommerce ? "fill-blue-500 text-blue-500" : ""}`} />
                Ecommerce
              </button>
            </div>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>Información básica</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Nombre</Label>
                  <Input
                    id="name"
                    name="name"
                    value={formData.name}
                    onChange={handleChange}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sku">SKU</Label>
                  <Input
                    id="sku"
                    name="sku"
                    value={formData.sku}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Descripción</Label>
                <Textarea
                  id="description"
                  name="description"
                  value={formData.description}
                  onChange={handleChange}
                  rows={4}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="group">Grupo</Label>
                  <Select
                    value={formData.group || "sin-grupo"}
                    onValueChange={(value) => setFormData(prev => ({ ...prev, group: value === "sin-grupo" ? "" : value }))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Seleccionar grupo" />
                    </SelectTrigger>
                    <SelectContent className="max-h-48 overflow-y-auto">
                      <SelectItem value="sin-grupo">Sin grupo</SelectItem>
                      {groups
                        ?.sort((a, b) => {
                          const nameA = (a as unknown as TProductGroup).name;
                          const nameB = (b as unknown as TProductGroup).name;
                          return nameA.localeCompare(nameB);
                        })
                        .map((group) => {
                          const typedGroup = group as unknown as TProductGroup;
                          return (
                            <SelectItem key={typedGroup.id} value={typedGroup.id}>
                              {typedGroup.name}
                            </SelectItem>
                          );
                        })}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label>Categorías</Label>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                  {categories?.map((category) => {
                    const typedCategory = category as unknown as TProductCategory;
                    return (
                      <div key={typedCategory.id} className="flex items-center space-x-2">
                        <input
                          type="checkbox"
                          id={`category-${typedCategory.id}`}
                          checked={Array.isArray(formData.categories) && formData.categories.includes(typedCategory.id)}
                          onChange={() => handleCategoryChange(typedCategory.id)}
                          className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-blue-300 rounded"
                        />
                        <Label htmlFor={`category-${typedCategory.id}`}>
                          {typedCategory.name}
                        </Label>
                      </div>
                    );
                  })}
                </div>
              </div>

              <RecommendedProductsPicker
                value={formData.recommendedProductIds || []}
                onChange={(ids) => setFormData((prev) => ({ ...prev, recommendedProductIds: ids }))}
                excludeId={productId}
              />
            </CardContent>
          </Card>

          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ImageIcon className="h-5 w-5" />
                Imágenes del producto
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Upload Button */}
              <div className="flex items-center gap-4">
                <Label
                  htmlFor="image-upload"
                  className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 cursor-pointer transition-colors"
                >
                  <Upload className="h-4 w-4" />
                  {uploadingImage ? 'Subiendo...' : 'Subir imágenes'}
                </Label>
                <Input
                  id="image-upload"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageUpload}
                  disabled={uploadingImage}
                  className="hidden"
                />
                <span className="text-sm text-gray-500">
                  Formatos: JPG, PNG, WebP (máx. 5MB)
                </span>
              </div>

              {/* Preview de imágenes */}
              {formData.imageUrls.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {formData.imageUrls.map((url, index) => (
                    <div
                      key={index}
                      className="relative group rounded-lg overflow-hidden border-2 border-gray-200 hover:border-blue-500 transition-colors"
                    >
                      <img
                        src={url}
                        alt={`Producto ${index + 1}`}
                        className="w-full h-32 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(url, index)}
                        className="absolute top-2 right-2 p-1 bg-red-500 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-600"
                        title="Eliminar imagen"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      <div className="absolute bottom-0 left-0 right-0 bg-black bg-opacity-50 text-white text-xs p-1 text-center opacity-0 group-hover:opacity-100 transition-opacity">
                        Imagen {index + 1}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 border-2 border-dashed border-gray-300 rounded-lg">
                  <ImageIcon className="h-12 w-12 mx-auto text-gray-400 mb-2" />
                  <p className="text-gray-500">
                    No hay imágenes cargadas. Sube la primera imagen del producto.
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="mb-6">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Variantes del producto</CardTitle>
              <Button
                type="button"
                onClick={() => {
                  const newVariant: TProductVariant = {
                    id: crypto.randomUUID(),
                    size: "",
                    price: "",
                    stock: "",
                    sku: "-",
                    discountStock: true,
                  };
                  setFormData((prev) => ({
                    ...prev,
                    variants: [...prev.variants, newVariant],
                  }));
                }}
                size="sm"
                className="bg-blue-900 hover:bg-blue-800 text-white"
              >
                <Plus className="h-4 w-4 mr-1" />
                Agregar variante
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-3">
                {/* Encabezados de columna (solo desktop) */}
                <div className="hidden md:flex items-center gap-4 px-4 text-xs font-medium text-slate-500">
                  <span className="w-5 shrink-0" />
                  <span className="w-32 shrink-0">SKU</span>
                  <span className="flex-1">Medida</span>
                  <span className="flex-1">Precio</span>
                  <span className="flex-1">Stock</span>
                  <span className="w-9 shrink-0" />
                </div>
                {formData.variants.map((variant, index) => (
                  <div key={variant.id} className="flex items-center gap-4 p-4 bg-slate-50 border border-slate-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => {
                        const newVariants = [...formData.variants];
                        newVariants[index] = {
                          ...variant,
                          discountStock: variant.discountStock === false,
                        };
                        setFormData((prev) => ({
                          ...prev,
                          variants: newVariants,
                        }));
                      }}
                      className="shrink-0 transition-all duration-200 hover:scale-110"
                      title={
                        variant.discountStock === false
                          ? "No descuenta stock al vender (click para activar)"
                          : "Descuenta stock al vender (click para desactivar)"
                      }
                    >
                      {variant.discountStock === false ? (
                        <PackageX className="h-5 w-5 text-gray-300 hover:text-gray-400" />
                      ) : (
                        <PackageCheck className="h-5 w-5 text-green-600" />
                      )}
                    </button>
                    <div className="w-32 shrink-0">
                      <Input
                        value={variant.sku || "-"}
                        onChange={(e) => {
                          const newVariants = [...formData.variants];
                          newVariants[index] = {
                            ...variant,
                            sku: e.target.value,
                          };
                          setFormData((prev) => ({
                            ...prev,
                            variants: newVariants,
                          }));
                        }}
                        placeholder="SKU único (ej: BAN-001)"
                        required
                      />
                    </div>
                    <div className="flex-1">
                      <Input
                        value={variant.size}
                        onChange={(e) => {
                          const newVariants = [...formData.variants];
                          newVariants[index] = {
                            ...variant,
                            size: e.target.value,
                          };
                          setFormData((prev) => ({
                            ...prev,
                            variants: newVariants,
                          }));
                        }}
                        placeholder="Medida (Ej: 1.5m x 1m)"
                      />
                    </div>
                    <div className="flex-1">
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-500">
                          $
                        </span>
                        <MoneyInput
                          value={Number(variant.price) || 0}
                          onValueChange={(n) => {
                            const newVariants = [...formData.variants];
                            newVariants[index] = {
                              ...variant,
                              price: String(n),
                            };
                            setFormData((prev) => ({
                              ...prev,
                              variants: newVariants,
                            }));
                          }}
                          className="pl-7"
                          placeholder="Precio"
                        />
                      </div>
                    </div>
                    <div className="flex-1">
                      <Input
                        type="number"
                        min="0"
                        value={variant.stock}
                        onWheel={(e) => e.currentTarget.blur()}
                        onChange={(e) => {
                          const newVariants = [...formData.variants];
                          newVariants[index] = {
                            ...variant,
                            stock: e.target.value,
                          };
                          setFormData((prev) => ({
                            ...prev,
                            variants: newVariants,
                          }));
                        }}
                        placeholder="Stock"
                      />
                    </div>
                    <div className="w-9 shrink-0">
                      {formData.variants.length > 1 && (
                        <Button
                          onClick={() => handleRemoveVariant(variant.id)}
                          variant="ghost"
                          size="icon"
                          className="text-red-500 hover:text-red-700 hover:bg-red-50"
                          title="Eliminar"
                          type="button"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-2 pt-4 border-t mt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              className="bg-green-600 hover:bg-green-700 text-white"
              type="submit"
              disabled={loading}
            >
              {loading ? "Guardando..." : "Guardar cambios"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
} 