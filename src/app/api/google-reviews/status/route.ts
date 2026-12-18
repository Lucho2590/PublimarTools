// Estado de la conexión con Google para la pantalla de Reseñas (sin tokens).

import { NextRequest, NextResponse } from "next/server";
import { requireAppUser } from "@/lib/googleReviews/server/auth";
import { hasEncryptionKey } from "@/lib/googleReviews/server/crypto";
import { getIntegration } from "@/lib/googleReviews/server/integration";
import { productionRedirectUri, redirectUriFor, REQUIRED_ENV } from "@/lib/googleReviews/server/oauth";
import { TGoogleReviewsStatus } from "@/types/googleReviews";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const gate = await requireAppUser(request);
  if (gate instanceof NextResponse) return gate;

  try {
    const missingEnv: string[] = REQUIRED_ENV.filter((k) => !process.env[k]?.trim());
    if (!hasEncryptionKey()) missingEnv.push("GOOGLE_TOKEN_ENCRYPTION_KEY");

    const integ = await getIntegration();
    const connected = Boolean(integ?.refreshTokenEnc);
    const status: TGoogleReviewsStatus = {
      missingEnv,
      redirectUri: redirectUriFor(request.nextUrl.origin),
      productionRedirectUri: productionRedirectUri(),
      connected,
      email: connected ? integ?.email ?? null : null,
      locationName: connected ? integ?.locationName ?? null : null,
      locationTitle: connected ? integ?.locationTitle ?? null : null,
      lastSyncAt: integ?.lastSyncAt?.toDate().toISOString() ?? null,
      lastSyncError: connected ? integ?.lastSyncError ?? null : null,
      canManage: gate.canManage,
    };
    return NextResponse.json(status);
  } catch (error) {
    console.error("[google-reviews] status:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error interno" },
      { status: 500 }
    );
  }
}
