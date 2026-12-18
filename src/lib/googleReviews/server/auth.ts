import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { getFirestoreAdmin, verifyAuthToken } from "@/lib/apiAuth";
import collections from "@/lib/collections";
import { isAdminOrAbove } from "@/lib/permissions";
import { EUserRole } from "@/types/user";

/**
 * Usuario logueado de la app (cualquier rol). `canManage` = admin/superuser:
 * solo ellos conectan o desconectan la cuenta de Google.
 */
export async function requireAppUser(
  request: NextRequest
): Promise<{ uid: string; role: EUserRole | null; canManage: boolean } | NextResponse> {
  const auth = await verifyAuthToken(request);
  if (!auth.authenticated || !auth.uid) {
    return NextResponse.json({ error: auth.error || "No autorizado" }, { status: 401 });
  }
  const snap = await getFirestoreAdmin().collection(collections.USERS).doc(auth.uid).get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Usuario sin acceso a la app" }, { status: 403 });
  }
  const role = (snap.data()?.role ?? null) as EUserRole | null;
  return { uid: auth.uid, role, canManage: isAdminOrAbove(role) };
}

export async function requireAdmin(request: NextRequest) {
  const gate = await requireAppUser(request);
  if (gate instanceof NextResponse) return gate;
  if (!gate.canManage) {
    return NextResponse.json(
      { error: "Solo un administrador puede conectar la cuenta de Google" },
      { status: 403 }
    );
  }
  return gate;
}

/** Vercel Cron manda `Authorization: Bearer <CRON_SECRET>`. */
export function isCronRequest(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const a = Buffer.from(request.headers.get("authorization") || "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}
