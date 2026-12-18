// Google vuelve acá después de que la persona acepta los permisos.
// Canjea el code, guarda el refresh token cifrado y, si la cuenta tiene un
// solo local, lo elige y trae las reseñas. Siempre termina volviendo a la
// pantalla de Reseñas con ?google=ok|error.

import { NextRequest, NextResponse } from "next/server";
import { listAllLocations } from "@/lib/googleReviews/server/businessProfile";
import {
  getAccessToken,
  saveConnection,
  selectLocation,
  syncReviews,
} from "@/lib/googleReviews/server/integration";
import { exchangeCode, verifyState } from "@/lib/googleReviews/server/oauth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAGE = "/publimar/banderas/resenas";

function back(request: NextRequest, params: Record<string, string>) {
  const url = new URL(PAGE, request.nextUrl.origin);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const error = sp.get("error");
  if (error) {
    return back(request, {
      google: "error",
      msg: error === "access_denied" ? "Cancelaste la conexión con Google." : `Google respondió: ${error}`,
    });
  }

  const uid = verifyState(sp.get("state"));
  if (!uid) {
    return back(request, {
      google: "error",
      msg: "El pedido venció o no es válido. Probá conectar de nuevo.",
    });
  }
  const code = sp.get("code");
  if (!code) return back(request, { google: "error", msg: "Google no devolvió el código." });

  try {
    const tokens = await exchangeCode(request.nextUrl.origin, code);
    if (!tokens.scope.includes("business.manage")) {
      return back(request, {
        google: "error",
        msg: "Faltó tildar el permiso para administrar el Perfil de empresa. Probá de nuevo y aceptá todos los permisos.",
      });
    }
    if (!tokens.refreshToken) {
      return back(request, {
        google: "error",
        msg: "Google no devolvió un permiso permanente. Probá conectar de nuevo.",
      });
    }
    await saveConnection({
      refreshToken: tokens.refreshToken,
      email: tokens.email,
      scope: tokens.scope,
      uid,
    });
  } catch (e) {
    console.error("[google-reviews] oauth/callback:", e);
    return back(request, {
      google: "error",
      msg: e instanceof Error ? e.message : "No se pudo completar la conexión",
    });
  }

  // Conectado. Si hay un único local, se elige solo y se traen las reseñas.
  // Si falla (por ej. Google todavía no aprobó la API), la pantalla lo muestra.
  try {
    const locations = await listAllLocations(await getAccessToken());
    if (locations.length === 1) {
      await selectLocation(locations[0]);
      await syncReviews();
    }
  } catch (e) {
    console.warn("[google-reviews] post-connect:", e);
  }
  return back(request, { google: "ok" });
}
