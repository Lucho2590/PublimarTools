
export enum EProductCategory {
    NATIONAL_FLAG = "Bandera Nacional",
    CUSTOM_FLAG = "Bandera Personalizada",
    ACCESSORY = "Accesorio",
  }
  
  export enum EProductStatus {
    ACTIVE = "active",
    INACTIVE = "inactive",
  }
  
  export type TProductCategory = {
    id: string;
    name: string;
    description?: string;
    /** Se muestra en la web (tienda). Ausente = la web usa su lista de respaldo. Ver lib/categoryWeb.ts */
    visibleEnWeb?: boolean;
    /** Sus productos se fabrican a pedido: en la web nunca cuentan como "sin stock". */
    aPedido?: boolean;
    /** Orden en la web (menor primero). */
    orden?: number;
    /** Imagen de portada en la web (URL). Ausente = la web usa la foto de uno de sus productos. */
    imageUrl?: string;
    createdAt: Date;
    updatedAt: Date;
  };

  export type TProductGroup = {
    id: string;
    name: string;
    description?: string;
    createdAt: Date;
    updatedAt: Date;
  };
  
  export interface TProductVariant {
    id: string;
    size: string;
    price: number | string;
    stock: number | string;
    sku?: string;
    /** Costo unitario de la variante. Opcional: habilita el margen real en Rentabilidad. */
    cost?: number;
    /** Si false, esta variante NO descuenta stock al venderse. Ausente/undefined = descuenta (default). */
    discountStock?: boolean;
  }
  
  export interface TProduct {
    lowStock: boolean;
    ecommerce: boolean;
    salesCount: number;
    totalSales: number;
    id: string;
    name: string;
    description?: string;
    variants: TProductVariant[];
    categories: string[];
    group?: string; // ID del grupo al que pertenece
    /** Productos que el agente de WhatsApp ofrece cuando agregan este al pedido (en orden). */
    recommendedProductIds?: string[];
    taxRate?: number; // Opcional para compatibilidad con productos existentes
    price: number | string;
    stock: number | string;
    /** Costo unitario del producto. Opcional: habilita el margen real en Rentabilidad. */
    cost?: number;
    category?: string;
    createdAt?: Date;
    updatedAt?: Date;
    imageUrls: never[];
    hasVariants: boolean;
    sku: string;
    slug?: string;
  }
  