// Roles que pueden usar la facturación ARCA. Módulo puro: lo comparten las
// rutas /api/arca/* (que deciden) y la interfaz (que solo oculta lo que el
// servidor igual rechazaría).

import { EUserRole } from "@/types/user";

/** Emitir facturas y notas de crédito. */
export const ARCA_STAFF_ROLES: EUserRole[] = [EUserRole.SUPERUSER, EUserRole.ADMIN, EUserRole.BANDERAS];
/** Configurar el emisor, los certificados y resolver comprobantes sin terminar. */
export const ARCA_ADMIN_ROLES: EUserRole[] = [EUserRole.SUPERUSER, EUserRole.ADMIN];
/** Validar CUITs en el padrón. */
export const ARCA_PADRON_ROLES: EUserRole[] = [...ARCA_STAFF_ROLES, EUserRole.VIA_PUBLICA];

export function canEmitArca(role: EUserRole | string | null | undefined): boolean {
  return !!role && ARCA_STAFF_ROLES.includes(role as EUserRole);
}
