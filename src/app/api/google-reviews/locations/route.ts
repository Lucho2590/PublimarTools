// GET: locales del Perfil de empresa a los que tiene acceso la cuenta conectada.
// POST: elige uno ({ accountName, locationName, title }) y trae sus reseñas.

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/googleReviews/server/auth";
import { listAllLocations } from "@/lib/googleReviews/server/businessProfile";
import {
  getAccessToken,
  selectLocation,
  syncReviews,
} from "@/lib/googleReviews/server/integration";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const fail = (error: unknown, status = 500) =>
  NextResponse.json(
    { error: error instanceof Error ? error.message : "Error interno" },
    { status }
  );

export async function GET(request: NextRequest) {
  const gate = await requireAdmin(request);
  if (gate instanceof NextResponse) return gate;
  try {
    const locations = await listAllLocations(await getAccessToken());
    return NextResponse.json({ locations });
  } catch (error) {
    console.error("[google-reviews] locations GET:", error);
    return fail(error, 502);
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireAdmin(request);
  if (gate instanceof NextResponse) return gate;
  try {
    const body = await request.json().catch(() => ({}));
    const { accountName, locationName, title } = body || {};
    if (!accountName || !locationName) return fail(new Error("Falta elegir el local"), 400);
    // Solo se acepta un local que realmente devuelva Google para esta cuenta.
    const locations = await listAllLocations(await getAccessToken());
    const match = locations.find(
      (l) => l.locationName === locationName && l.accountName === accountName
    );
    if (!match) return fail(new Error("Ese local no está en la cuenta de Google conectada"), 400);
    await selectLocation({ ...match, title: match.title || title });
    const result = await syncReviews();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("[google-reviews] locations POST:", error);
    return fail(error, 502);
  }
}
