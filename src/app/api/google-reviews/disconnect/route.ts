// Revoca el permiso en Google y borra la conexión. Las reseñas ya copiadas
// quedan en Firestore (la web las sigue mostrando).

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/googleReviews/server/auth";
import { disconnect } from "@/lib/googleReviews/server/integration";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const gate = await requireAdmin(request);
  if (gate instanceof NextResponse) return gate;
  try {
    await disconnect();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[google-reviews] disconnect:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error interno" },
      { status: 500 }
    );
  }
}
