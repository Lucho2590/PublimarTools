import { doc, getDoc, updateDoc, serverTimestamp, deleteField, Firestore } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL, deleteObject } from "firebase/storage";
import collections from "@/lib/collections";
import { storage } from "@/lib/firebase";
import { TProductCategory } from "@/types/product";

/**
 * Visibilidad de categorías en la web (tienda BanderasMDP).
 *
 * La web lee `visibleEnWeb` de cada documento de `categories`. Mientras una
 * categoría no tenga el campo cargado (ni true ni false), la web usa una lista
 * de respaldo. Acá replicamos esa misma regla para que el admin muestre lo que
 * realmente se ve hoy en la web.
 *
 * `imageUrl` es la portada de la categoría en la web (home, menú y chips de
 * /tienda). Sin imagen propia, la web usa la foto de uno de sus productos.
 *
 * Lo mismo con `aPedido` (sus productos nunca cuentan como "sin stock" en la
 * web) y `orden` (orden en la web, menor primero; sin orden van después).
 *
 * IMPORTANTE: mantener sincronizado con `FALLBACK_VISIBLE_CATEGORIES`,
 * `FALLBACK_MADE_TO_ORDER_CATEGORIES` y `slugify` de lib/shop.ts y
 * lib/slugify.ts en el repo de la web.
 *
 * Además, la web oculta las categorías que no tienen ningún producto con
 * `ecommerce: true`, aunque estén visibles.
 */
const FALLBACK_VISIBLE_CATEGORIES = [
  "Argentinas",
  "Bonaerenses",
  "Banderas Varias",
  "Varios",
  "Fútbol",
  "Personalizadas",
];

function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

const FALLBACK_MADE_TO_ORDER_CATEGORIES = ["Personalizadas"];

const fallbackVisible = FALLBACK_VISIBLE_CATEGORIES.map(slugify);
const fallbackMadeToOrder = FALLBACK_MADE_TO_ORDER_CATEGORIES.map(slugify);

/** ¿La web muestra esta categoría? (con el respaldo si no tiene el campo). */
export function isCategoryVisibleInWeb(
  category: Pick<TProductCategory, "name" | "visibleEnWeb">
): boolean {
  return typeof category.visibleEnWeb === "boolean"
    ? category.visibleEnWeb
    : fallbackVisible.includes(slugify(category.name ?? ""));
}

/** ¿La web trata esta categoría como "a pedido"? (con el respaldo si no tiene el campo). */
export function isCategoryMadeToOrder(
  category: Pick<TProductCategory, "name" | "aPedido">
): boolean {
  return typeof category.aPedido === "boolean"
    ? category.aPedido
    : fallbackMadeToOrder.includes(slugify(category.name ?? ""));
}

/** Marca/desmarca una categoría como "a pedido". */
export async function setCategoryMadeToOrder(
  firestore: Firestore,
  categoryId: string,
  madeToOrder: boolean
) {
  await updateDoc(doc(firestore, collections.products.CATEGORIES, categoryId), {
    aPedido: madeToOrder,
    updatedAt: serverTimestamp(),
  });
}

/** Guarda el orden en la web. `null` lo borra (vuelve al orden por defecto). */
export async function setCategoryWebOrder(
  firestore: Firestore,
  categoryId: string,
  orden: number | null
) {
  await updateDoc(doc(firestore, collections.products.CATEGORIES, categoryId), {
    orden: orden === null ? deleteField() : orden,
    updatedAt: serverTimestamp(),
  });
}

/** Carpeta de Storage de las imágenes de categorías. */
const CATEGORY_IMAGES_PREFIX = "categories/";

/** Borra el archivo de Storage si la URL es una imagen de categoría subida desde acá. */
async function deleteCategoryImageFile(url: string) {
  const encodedPath = url.split("/o/")[1]?.split("?")[0];
  if (!encodedPath) return;
  const path = decodeURIComponent(encodedPath);
  if (!path.startsWith(CATEGORY_IMAGES_PREFIX)) return;
  try {
    await deleteObject(ref(storage, path));
  } catch (error) {
    // Si ya no existe no importa: lo que manda es el campo en Firestore.
    console.warn("No se pudo borrar la imagen anterior de la categoría:", error);
  }
}

/**
 * Sube la imagen de la categoría a Storage y la guarda en `imageUrl`.
 * Si tenía una imagen anterior subida desde acá, la borra.
 */
export async function uploadCategoryImage(
  firestore: Firestore,
  category: Pick<TProductCategory, "id" | "imageUrl">,
  file: File
): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storageRef = ref(storage, `${CATEGORY_IMAGES_PREFIX}${category.id}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, { contentType: file.type });
  const url = await getDownloadURL(storageRef);
  await updateDoc(doc(firestore, collections.products.CATEGORIES, category.id), {
    imageUrl: url,
    updatedAt: serverTimestamp(),
  });
  if (category.imageUrl && category.imageUrl !== url) {
    await deleteCategoryImageFile(category.imageUrl);
  }
  return url;
}

/** Quita la imagen propia (la web vuelve a usar la foto de un producto). */
export async function removeCategoryImage(
  firestore: Firestore,
  category: Pick<TProductCategory, "id" | "imageUrl">
) {
  await updateDoc(doc(firestore, collections.products.CATEGORIES, category.id), {
    imageUrl: deleteField(),
    updatedAt: serverTimestamp(),
  });
  if (category.imageUrl) await deleteCategoryImageFile(category.imageUrl);
}

/** Activa/desactiva una categoría en la web. */
export async function setCategoryVisibleInWeb(
  firestore: Firestore,
  categoryId: string,
  visible: boolean
) {
  await updateDoc(doc(firestore, collections.products.CATEGORIES, categoryId), {
    visibleEnWeb: visible,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Regla: si un producto se habilita en la web, sus categorías también.
 * Guarda `visibleEnWeb: true` en las categorías que todavía no lo tienen
 * (incluidas las que hoy se ven por el respaldo, para dejarlo explícito).
 * Devuelve los nombres de las categorías que pasaron de oculta a visible.
 */
export async function ensureCategoriesVisibleInWeb(
  firestore: Firestore,
  categoryIds: string[]
): Promise<string[]> {
  const ids = Array.from(new Set(categoryIds.filter(Boolean)));
  const activated: string[] = [];

  await Promise.all(
    ids.map(async (id) => {
      const ref = doc(firestore, collections.products.CATEGORIES, id);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data = snap.data() as TProductCategory & { deleted?: boolean };
      if (data.deleted || data.visibleEnWeb === true) return;
      const wasVisible = isCategoryVisibleInWeb(data);
      await updateDoc(ref, { visibleEnWeb: true, updatedAt: serverTimestamp() });
      if (!wasVisible) activated.push(data.name);
    })
  );

  return activated;
}

/** Texto para avisar qué categorías se activaron en la web. */
export function describeActivatedCategories(names: string[]): string | null {
  if (!names.length) return null;
  return names.length === 1
    ? `También se activó en la web la categoría "${names[0]}"`
    : `También se activaron en la web las categorías: ${names.join(", ")}`;
}
