import { SaleLineItem } from "@/lib/sales";
import { EClientTaxCondition, TClient } from "@/types/client";

/** Renglón del carrito del punto de venta. */
export type CartItem = SaleLineItem;

/** Cliente elegido en el POS (sin cliente = null). */
export interface PosClient {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  cuit?: string;
  contactName?: string;
  taxCondition?: EClientTaxCondition;
}

export const posClientFrom = (c: TClient): PosClient => ({
  id: c.id,
  name: c.name,
  email: c.email,
  phone: c.phone,
  address: c.address,
  cuit: c.cuit,
  contactName: c.contacts?.[0]?.name,
  taxCondition: c.taxCondition,
});

export const cartKey = (productId: string, variantId: string) =>
  `${productId}:${variantId}`;
