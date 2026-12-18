// Arma la URL de autorización de Google. El navegador la abre después.
// (Es POST con el ID token porque un link común no puede mandar el header.)

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/googleReviews/server/auth";
import { buildAuthUrl, createState } from "@/lib/googleReviews/server/oauth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const gate = await requireAdmin(request);
  if (gate instanceof NextResponse) return gate;
  try {
    const url = buildAuthUrl(request.nextUrl.origin, createState(gate.uid));
    return NextResponse.json({ url });
  } catch (error) {
    console.error("[google-reviews] oauth/start:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error interno" },
      { status: 500 }
    );
  }
}
