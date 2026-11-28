'use client';

import { isDeleted } from "@/lib/softDelete";
import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFirestore, useFirestoreCollectionData, useUser } from "reactfire";
import { collection, addDoc, serverTimestamp, doc, updateDoc } from "firebase/firestore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import collections from "@/lib/collections";
import { TProductCategory, TProductGroup, TProductVariant } from "@/types/product";
import { Trash2, PackageCheck, PackageX } from "lucide-react";
import { ensureCategoriesVisibleInWeb, describeActivatedCategories } from "@/lib/categoryWeb";
import { generateSlug } from "@/lib/utils";
import { recordPriceChanges } from "@/lib/priceHistory";
import { EPriceChangeSource, TPriceChangeInput } from "@/types/priceHistory";
import { useAuditLog } from "@/hooks/useAuditLog";
import { RecommendedProductsPicker } from "@/components/products/RecommendedProductsPicker";

export default function NuevoProductoPage() {
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const firestore = useFirestore();
  const { data: user } = useUser();
  const { actor } = useAuditLog();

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

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    categories: [] as string[],
    group: "",
    recommendedProductIds: [] as string[],
    imageUrls: [] as string[],
    sku: "",
    lowStock: false,
    ecommerce: false,
    hasVariants: true,
    price: null,
    stock: null,
    salesCount: 0,
    totalSales: 0,
    variants: [{
      id: crypto.randomUUID(),
      size: "",
      price: "",
      stock: "",
      sku: "-",
      discountStock: true,
    }] as TProductVariant[],
  });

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!formData.name) {
      toast.error("El nombre del producto es requerido");
      return;
    }
    
    // Validar variantes
    const hasEmptyVariants = formData.variants.some(variant => 
      !variant.size.trim() || 
      !variant.price || 
      !variant.stock || 
      (!variant.sku?.trim() || variant.sku.trim() === "")
    );
    
    if (hasEmptyVariants) {
      toast.error("Todas las variantes deben tener medida, precio y stock completos");
      return;
    }
    
    if (!user) {
      toast.error("Debes estar logueado para crear un producto");
      return;
    }
    setLoading(true);
    try {
      const productData = {
        ...formData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: doc(firestore, `users/${user.uid}`),
        updatedBy: doc(firestore, `users/${user.uid}`),
      };

      const productsCollection = collection(firestore, collections.PRODUCTS);
      const docRef = await addDoc(productsCollection, productData);

      // Si ecommerce está activo, generar y guardar slug
      if (formData.ecommerce) {
        const slug = generateSlug(formData.name, docRef.id);
        await updateDoc(docRef, {
          slug,
          updatedAt: serverTimestamp()
        });
      }

      // Historial de precios: baseline de cada variante (punto de partida).
      const baseline: TPriceChangeInput[] = formData.variants.map((v) => ({
        productId: docRef.id,
        productName: formData.name,
        variantId: v.id ?? null,
        variantSize: v.size ?? null,
        oldPrice: 0,
        newPrice: Number(v.price) || 0,
      }));
      await recordPriceChanges(
        firestore,
        actor,
        baseline,
        EPriceChangeSource.CREACION
      );

      // Producto en la web → sus categorías también.
      const activatedCategories = formData.ecommerce
        ? await ensureCategoriesVisibleInWeb(firestore, formData.categories)
        : [];

      toast.success("Producto creado exitosamente", {
        description: describeActivatedCategories(activatedCategories) ?? undefined,
      });
      router.push("/publimar/banderas/productos");
    } catch (error) {
      console.error("Error al crear producto:", error);
      toast.error(
        `Ocurrió un error al crear el producto: ${
          error instanceof Error ? error.message : "Error desconocido"
        }`
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Crear nuevo producto</h1>
        <div className="flex gap-2">
          <Button
            asChild
            variant="outline"
            className="bg-blue-900 hover:bg-blue-900 hover:text-white  text-white"
          >
            <Link href="/publimar/banderas/grupos">Gestionar Grupos</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="bg-blue-900 hover:bg-blue-900 hover:text-white  text-white"
          >
            <Link href="/publimar/banderas/categorias">Gestionar Categorías</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="bg-blue-900 hover:bg-blue-900 hover:text-white  text-white"
          >
            <Link href="/publimar/banderas/productos">Cancelar</Link>
          </Button>
        </div>
      </div>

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
              value={formData.recommendedProductIds}
              onChange={(ids) => setFormData((prev) => ({ ...prev, recommendedProductIds: ids }))}
            />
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
              className="bg-blue-900 hover:bg-blue-900 hover:text-white text-white"
            >
              +
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-4">
              {formData.variants.map((variant, index) => (
                <div key={variant.id} className="space-y-3 p-4 bg-gray-50 rounded-lg">
                  <div className="flex items-start gap-3">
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
                      className="shrink-0 mt-6 transition-all duration-200 hover:scale-110"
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
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3 flex-1">
                    <div>
                      <Label className="text-sm font-medium text-gray-700">SKU</Label>
                      <Input
                        value={variant.sku || ""}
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
                    <div>
                      <Label className="text-sm font-medium text-gray-700">Medida</Label>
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
                        placeholder="Ej: 1.5m x 1m"
                        required
                      />
                    </div>
                    <div>
                      <Label className="text-sm font-medium text-gray-700">Precio</Label>
                      <div className="relative">
                        <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-blue-500">
                          $
                        </span>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={variant.price}
                          onChange={(e) => {
                            const newVariants = [...formData.variants];
                            newVariants[index] = {
                              ...variant,
                              price: e.target.value,
                            };
                            setFormData((prev) => ({
                              ...prev,
                              variants: newVariants,
                            }));
                          }}
                          className="pl-8"
                          placeholder="0.00"
                          required
                        />
                      </div>
                    </div>
                    <div>
                      <Label className="text-sm font-medium text-gray-700">Stock</Label>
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
                        placeholder="0"
                        required
                      />
                    </div>
                    </div>
                  </div>
                  {formData.variants.length > 1 && (
                    <div className="flex justify-end">
                      <Button
                        onClick={() => handleRemoveVariant(variant.id)}
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-700 hover:bg-red-50"
                        title="Eliminar variante"
                      >
                        <Trash2 className="h-4 w-4 mr-1" />
                        Eliminar
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Imágenes</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="border-2 border-dashed border-blue-300 rounded-md p-6 text-center">
              <p className="text-blue-500">
                La subida de imágenes no está implementada en esta versión.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardFooter className="flex justify-between pt-6">
            <Button
              asChild
              variant="outline"
              disabled={loading}
              className="bg-blue-900 hover:bg-blue-900 hover:text-white  text-white"
            >
              <Link href="/publimar/banderas/productos">Cancelar</Link>
            </Button>
            <Button type="submit" disabled={loading} className="bg-blue-900 hover:bg-blue-900 hover:text-white  text-white">
              {loading ? "Guardando..." : "Guardar producto"}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}
