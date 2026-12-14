// Comprobantes que quedaron sin terminar (ARCA caído, respuesta perdida).
//   GET  → lista de los que están "pending" o "error" (solo admin).
//   POST { id?, mode?: "send" | "resolve" }
//        send (default): los retoma. Primero consulta en ARCA el número
//        reservado y, si no está autorizado, lo vuelve a enviar.
//        resolve: adopta el CAE si ARCA ya lo autorizó; si no, lo descarta.
//        Sin `id` barre todos.
//
// El POST también acepta el header `x-arca-cron-secret` (= env
// ARCA_CRON_SECRET) en lugar del usuario, para un barrido programado
// (Cloud Scheduler cada 10 minutos). Con el secreto siempre barre todo en
// modo "send".

import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { listUnfinished, reconcile, type TEmissionMode } from "@/lib/arca/server/emit";
import { errorResponse, requireArcaUser } from "@/lib/arca/server/routeAuth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

function isCron(request: NextRequest): boolean {
  const secret = process.env.ARCA_CRON_SECRET?.trim();
  const given = request.headers.get("x-arca-cron-secret")?.trim();
  if (!secret || !given) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: NextRequest) {
  const auth = await requireArcaUser(request, "admin");
  if (auth instanceof NextResponse) return auth;
  try {
    return NextResponse.json({ invoices: await listUnfinished() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  const cron = isCron(request);
  if (!cron) {
    const auth = await requireArcaUser(request, "admin");
    if (auth instanceof NextResponse) return auth;
  }
  try {
    const body = cron ? {} : await request.json().catch(() => ({}));
    const mode: TEmissionMode = body?.mode === "resolve" ? "resolve" : "send";
    const results = await reconcile({ id: body?.id ? String(body.id) : undefined, mode });
    return NextResponse.json({ results, invoices: await listUnfinished() });
  } catch (error) {
    return errorResponse(error);
  }
}
