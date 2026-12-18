// Trae las reseñas de Google y actualiza la copia en Firestore.
// POST: botón "Actualizar" (cualquier usuario de la app).
// GET: Vercel Cron (una vez por día, ver vercel.json) con CRON_SECRET.

import { NextRequest, NextResponse } from "next/server";
import { isCronRequest, requireAppUser } from "@/lib/googleReviews/server/auth";
import { getIntegration, syncReviews } from "@/lib/googleReviews/server/integration";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

async function run() {
  try {
    const result = await syncReviews();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("[google-reviews] sync:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error interno" },
      { status: 502 }
    );
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireAppUser(request);
  if (gate instanceof NextResponse) return gate;
  return run();
}

export async function GET(request: NextRequest) {
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }
  // Sin cuenta conectada todavía: no es un error del cron.
  const integ = await getIntegration();
  if (!integ?.refreshTokenEnc || !integ.locationName) {
    return NextResponse.json({ skipped: "Google no está conectado" });
  }
  return run();
}
