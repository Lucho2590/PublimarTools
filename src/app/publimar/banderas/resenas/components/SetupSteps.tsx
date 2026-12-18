"use client";

import { useState } from "react";
import { Check, ChevronDown, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { TGoogleReviewsStatus } from "@/types/googleReviews";

function CopyValue({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="mt-1 flex items-center gap-2 rounded-md border bg-white px-2 py-1 font-mono text-xs">
      <span className="min-w-0 flex-1 break-all">{value}</span>
      <button
        type="button"
        className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        aria-label="Copiar"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            toast.error("No se pudo copiar");
          }
        }}
      >
        {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

const A = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-blue-700 hover:underline">
    {children}
    <ExternalLink className="h-3 w-3" />
  </a>
);

/**
 * Configuración que se hace una sola vez en Google Cloud, con el Gmail del
 * local. Se muestra abierta mientras falten las variables del servidor.
 */
export function SetupSteps({
  status,
  defaultOpen,
}: {
  status: TGoogleReviewsStatus;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const uris = Array.from(
    new Set([status.productionRedirectUri, status.redirectUri].filter(Boolean) as string[])
  );

  return (
    <div className="rounded-lg border bg-slate-50">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium"
      >
        Configuración en Google Cloud (se hace una sola vez)
        <ChevronDown className={cn("h-4 w-4 text-slate-500 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ol className="list-decimal space-y-3 px-4 pb-4 pl-9 text-sm text-slate-700">
          <li>
            Entrá a <A href="https://console.cloud.google.com/projectcreate">Google Cloud</A> con el Gmail del
            local y creá un proyecto (por ejemplo &quot;Banderas App&quot;).
          </li>
          <li>
            En <b>APIs y servicios → Biblioteca</b>, habilitá: <b>My Business Account Management API</b>,{" "}
            <b>My Business Business Information API</b> y <b>Google My Business API</b>. Esta última recién
            aparece cuando Google aprueba el acceso (paso 6).
          </li>
          <li>
            En <b>Pantalla de consentimiento de OAuth</b>, elegí <b>Externo</b>, completá nombre y email, y
            después tocá <b>Publicar app</b> para pasarla a &quot;En producción&quot;. Si queda en
            &quot;Prueba&quot;, Google corta el permiso a los 7 días. Como la usa solo el local, alcanza con
            aceptar el aviso de &quot;app no verificada&quot; al conectar.
          </li>
          <li>
            En <b>Credenciales → Crear credenciales → ID de cliente de OAuth</b>, elegí <b>Aplicación web</b> y
            en <b>URI de redireccionamiento autorizados</b> agregá:
            {uris.map((u) => (
              <CopyValue key={u} value={u} />
            ))}
          </li>
          <li>
            Copiá el <b>ID de cliente</b> y el <b>Secreto del cliente</b> a Vercel como{" "}
            <code className="rounded bg-white px-1">GOOGLE_OAUTH_CLIENT_ID</code> y{" "}
            <code className="rounded bg-white px-1">GOOGLE_OAUTH_CLIENT_SECRET</code>, y volvé a deployar.
          </li>
          <li>
            Pedí el acceso a la API con el{" "}
            <A href="https://support.google.com/business/contact/api_default">formulario de Google</A> (opción
            &quot;Application for Basic API Access&quot;), con el número del proyecto. Mientras no lo aprueben,
            la conexión funciona pero las reseñas no se pueden traer.
          </li>
        </ol>
      )}
      {open && status.missingEnv.length > 0 && (
        <p className="border-t px-4 py-3 text-xs text-amber-800">
          Faltan en el servidor: {status.missingEnv.map((k) => <code key={k} className="mr-1 rounded bg-amber-50 px-1">{k}</code>)}
        </p>
      )}
    </div>
  );
}
