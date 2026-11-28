'use client';
export const dynamic = "force-dynamic";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useFirestore } from "reactfire";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  collection,
  doc,
  DocumentData,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  UpdateData,
} from "firebase/firestore";
import {
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Inbox,
  LayoutDashboard,
  Loader2,
  Mail,
  MailOpen,
  MessageCircle,
  Package,
  Phone,
  Search,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SummaryCard } from "@/components/admin/SummaryCard";
import { TablePagination } from "@/components/admin/TablePagination";
import { useAuth } from "@/contexts/AuthContext";
import collections from "@/lib/collections";
import { contactWhatsappNumber } from "@/lib/contactSubmissions";
import { LIST_FETCH_CAP } from "@/lib/queryLimits";
import { isDeleted, softDelete } from "@/lib/softDelete";
import { cn, toDateSafe } from "@/lib/utils";
import {
  ContactSubmissionStatus,
  TContactSubmission,
  contactSubmissionStatus,
} from "@/types/contactSubmission";

const tiendaNav = [
  { name: "Dashboard", href: "/publimar/banderas/tienda", icon: LayoutDashboard },
  { name: "Pedidos", href: "/publimar/banderas/tienda/pedidos", icon: Package },
  { name: "Carritos", href: "/publimar/banderas/tienda/carritos-abandonados", icon: ShoppingCart },
  { name: "Consultas", href: "/publimar/banderas/tienda/consultas", icon: Inbox },
  { name: "Analytics", href: "/publimar/banderas/tienda/analytics", icon: BarChart3 },
];

const STATUS_INFO: Record<ContactSubmissionStatus, { label: string; className: string }> = {
  new: { label: "Nueva", className: "bg-red-50 text-red-700 border border-red-200" },
  read: { label: "Leída", className: "bg-amber-50 text-amber-700 border border-amber-200" },
  answered: { label: "Respondida", className: "bg-emerald-50 text-emerald-700 border border-emerald-200" },
};

type StatusFilter = "pending" | "all" | ContactSubmissionStatus;

const formatDateTime = (value: unknown): string => {
  const d = toDateSafe(value);
  if (!d) return "-";
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const firstName = (name: string | undefined) => (name || "").trim().split(/\s+/)[0] || "";

const quote = (text: string) =>
  text
    .split("\n")
    .map((l) => `> ${l}`)
    .join("\n");

export default function ConsultasWebPage() {
  const firestore = useFirestore();
  const pathname = usePathname();
  const { user, userData } = useAuth();

  const [items, setItems] = useState<TContactSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);

  const actorName = userData?.displayName ?? user?.email ?? null;

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const snap = await getDocs(
        query(
          collection(firestore, collections.CONTACT_SUBMISSIONS),
          orderBy("timestamp", "desc"),
          limit(LIST_FETCH_CAP)
        )
      );
      setItems(
        snap.docs
          .filter((d) => !isDeleted(d.data()))
          .map((d) => ({ ...(d.data() as Omit<TContactSubmission, "id">), id: d.id }))
      );
    } catch (error) {
      console.error("Error cargando consultas web:", error);
      toast.error("No se pudieron cargar las consultas");
    } finally {
      setLoading(false);
    }
  }, [firestore]);

  useEffect(() => {
    load();
  }, [load]);

  // Actualiza el doc y el estado local (sin recargar toda la lista).
  const patch = useCallback(
    async (item: TContactSubmission, data: UpdateData<DocumentData>, local: Partial<TContactSubmission>) => {
      await updateDoc(doc(firestore, collections.CONTACT_SUBMISSIONS, item.id), data);
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...local } : i)));
    },
    [firestore]
  );

  const markRead = async (item: TContactSubmission) => {
    if (contactSubmissionStatus(item) !== "new") return;
    try {
      await patch(item, { status: "read", readAt: serverTimestamp() }, { status: "read" });
    } catch (error) {
      console.error("Error marcando consulta como leída:", error);
    }
  };

  const markUnread = async (item: TContactSubmission) => {
    try {
      await patch(item, { status: "new" }, { status: "new" });
      toast.success("Marcada como no leída");
    } catch (error) {
      console.error("Error marcando consulta como no leída:", error);
      toast.error("No se pudo actualizar la consulta");
    }
  };

  const markAnswered = async (item: TContactSubmission, via?: "whatsapp" | "email") => {
    try {
      await patch(
        item,
        {
          status: "answered",
          answeredAt: serverTimestamp(),
          answeredBy: actorName,
          ...(via ? { answeredVia: via } : {}),
          ...(item.readAt ? {} : { readAt: serverTimestamp() }),
        },
        { status: "answered", answeredBy: actorName, ...(via ? { answeredVia: via } : {}) }
      );
    } catch (error) {
      console.error("Error marcando consulta como respondida:", error);
      toast.error("No se pudo marcar la consulta como respondida");
    }
  };

  const toggleExpanded = (item: TContactSubmission) => {
    const opening = expandedId !== item.id;
    setExpandedId(opening ? item.id : null);
    if (opening) void markRead(item);
  };

  const replyWhatsapp = (item: TContactSubmission) => {
    const number = contactWhatsappNumber(item.phone);
    if (!number) return;
    const name = firstName(item.name);
    const text = `¡Hola${name ? ` ${name}` : ""}! 👋 Te escribimos de La Casa de las Banderas por la consulta que nos dejaste en la web:\n\n"${item.message.trim()}"\n\n`;
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, "_blank");
    void markAnswered(item, "whatsapp");
  };

  const replyEmail = (item: TContactSubmission) => {
    if (!item.email) return;
    const name = firstName(item.name);
    const subject = "Tu consulta en Banderas MDP";
    const body = `Hola${name ? ` ${name}` : ""},\n\nGracias por escribirnos.\n\n\n\nSaludos,\nLa Casa de las Banderas\n\n---\nTu consulta:\n${quote(item.message.trim())}`;
    window.location.href = `mailto:${item.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    void markAnswered(item, "email");
  };

  const handleDelete = async (item: TContactSubmission) => {
    if (!confirm(`¿Eliminar la consulta de ${item.name || item.email}?`)) return;
    try {
      await softDelete(firestore, collections.CONTACT_SUBMISSIONS, item.id);
      setItems((prev) => prev.filter((i) => i.id !== item.id));
      toast.success("Consulta eliminada");
    } catch (error) {
      console.error("Error eliminando consulta:", error);
      toast.error("No se pudo eliminar la consulta");
    }
  };

  const counts = useMemo(() => {
    const c = { new: 0, read: 0, answered: 0 };
    items.forEach((i) => c[contactSubmissionStatus(i)]++);
    return c;
  }, [items]);

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return items.filter((i) => {
      const st = contactSubmissionStatus(i);
      if (statusFilter === "pending" && st === "answered") return false;
      if (statusFilter !== "pending" && statusFilter !== "all" && st !== statusFilter) return false;
      if (!term) return true;
      return [i.name, i.email, i.phone, i.message].some((v) =>
        (v || "").toLowerCase().includes(term)
      );
    });
  }, [items, searchTerm, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const page = Math.min(currentPage, totalPages);
  const pageItems = filtered.slice((page - 1) * itemsPerPage, page * itemsPerPage);

  return (
    <div className="space-y-6">
      {/* Navegación interna */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-fit max-w-full overflow-x-auto">
        {tiendaNav.map((nav) => {
          const Icon = nav.icon;
          const isActive = pathname === nav.href;
          return (
            <Link
              key={nav.href}
              href={nav.href}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 whitespace-nowrap",
                isActive
                  ? "bg-white text-blue-950 shadow-sm"
                  : "text-slate-500 hover:text-slate-800 hover:bg-white/50"
              )}
            >
              <Icon className="h-4 w-4" />
              {nav.name}
            </Link>
          );
        })}
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight">Consultas web</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Mensajes del formulario &quot;Contactanos&quot; de banderasmdp.com
        </p>
      </div>

      {/* Resumen */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          title="Nuevas"
          value={counts.new}
          subtitle="Sin leer"
          icon={Mail}
          variant="red"
          onClick={() => { setStatusFilter("new"); setCurrentPage(1); }}
        />
        <SummaryCard
          title="Sin responder"
          value={counts.new + counts.read}
          subtitle="Nuevas + leídas"
          icon={MailOpen}
          variant="amber"
          onClick={() => { setStatusFilter("pending"); setCurrentPage(1); }}
        />
        <SummaryCard
          title="Respondidas"
          value={counts.answered}
          icon={CheckCircle2}
          variant="green"
          onClick={() => { setStatusFilter("answered"); setCurrentPage(1); }}
        />
        <SummaryCard
          title="Total"
          value={items.length}
          icon={Inbox}
          variant="slate"
          onClick={() => { setStatusFilter("all"); setCurrentPage(1); }}
        />
      </div>

      {/* Filtros */}
      <Card className="border-0 shadow-sm">
        <CardContent className="p-5">
          <div className="flex flex-col gap-3 md:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Buscar por nombre, email, teléfono o texto del mensaje..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v as StatusFilter);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="md:w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Sin responder</SelectItem>
                <SelectItem value="new">Nuevas</SelectItem>
                <SelectItem value="read">Leídas</SelectItem>
                <SelectItem value="answered">Respondidas</SelectItem>
                <SelectItem value="all">Todas</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Listado */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
        </div>
      ) : (
        <Card className="border-0 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-semibold">Consultas</CardTitle>
              <span className="text-sm text-muted-foreground">{filtered.length} resultados</span>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            {pageItems.length > 0 ? (
              <div className="space-y-1">
                {pageItems.map((item) => {
                  const st = contactSubmissionStatus(item);
                  const info = STATUS_INFO[st];
                  const expanded = expandedId === item.id;
                  const waNumber = contactWhatsappNumber(item.phone);
                  const metaParts = [item.email, item.phone].filter(Boolean);

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "rounded-lg transition-colors duration-150",
                        expanded ? "bg-slate-50" : "hover:bg-slate-50"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => toggleExpanded(item)}
                        className="w-full text-left flex items-start gap-4 p-3 cursor-pointer"
                      >
                        <div
                          className={cn(
                            "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
                            st === "new" ? "bg-red-50" : "bg-blue-50"
                          )}
                        >
                          {st === "new" ? (
                            <Mail className="h-4 w-4 text-red-600" />
                          ) : (
                            <MailOpen className="h-4 w-4 text-blue-600" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className={cn("text-sm truncate", st === "new" ? "font-semibold" : "font-medium")}>
                            {item.name || "Sin nombre"}
                          </p>
                          {metaParts.length > 0 && (
                            <p className="text-xs text-muted-foreground truncate">
                              {metaParts.join(" · ")}
                            </p>
                          )}
                          <p
                            className={cn(
                              "text-sm text-slate-600 mt-1",
                              expanded ? "whitespace-pre-wrap break-words" : "line-clamp-1"
                            )}
                          >
                            {item.message}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className="text-xs text-muted-foreground whitespace-nowrap">
                            {formatDateTime(item.timestamp)}
                          </span>
                          <span className={cn("px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap", info.className)}>
                            {info.label}
                          </span>
                        </div>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 text-muted-foreground shrink-0 mt-2.5 transition-transform",
                            expanded && "rotate-180"
                          )}
                        />
                      </button>

                      {expanded && (
                        <div className="px-3 pb-3 sm:pl-16 space-y-3">
                          {st === "answered" && (item.answeredBy || item.answeredVia) && (
                            <p className="text-xs text-emerald-700">
                              Respondida
                              {item.answeredVia ? ` por ${item.answeredVia === "whatsapp" ? "WhatsApp" : "email"}` : ""}
                              {item.answeredBy ? ` · ${item.answeredBy}` : ""}
                              {item.answeredAt ? ` · ${formatDateTime(item.answeredAt)}` : ""}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              className="bg-green-600 hover:bg-green-700 text-white"
                              disabled={!waNumber}
                              title={waNumber ? undefined : "La consulta no tiene un teléfono válido"}
                              onClick={() => replyWhatsapp(item)}
                            >
                              <MessageCircle className="h-4 w-4 mr-1.5" />
                              Responder por WhatsApp
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={!item.email}
                              onClick={() => replyEmail(item)}
                            >
                              <Mail className="h-4 w-4 mr-1.5" />
                              Responder por email
                            </Button>
                            {item.phone && (
                              <Button size="sm" variant="outline" asChild>
                                <a href={`tel:${item.phone.replace(/[^\d+]/g, "")}`}>
                                  <Phone className="h-4 w-4 mr-1.5" />
                                  Llamar
                                </a>
                              </Button>
                            )}
                            {st !== "answered" && (
                              <Button size="sm" variant="ghost" onClick={() => markAnswered(item)}>
                                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                                Marcar respondida
                              </Button>
                            )}
                            {st !== "new" && (
                              <Button size="sm" variant="ghost" onClick={() => markUnread(item)}>
                                <Mail className="h-4 w-4 mr-1.5" />
                                Marcar no leída
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => handleDelete(item)}
                            >
                              <Trash2 className="h-4 w-4 mr-1.5" />
                              Eliminar
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-8 text-muted-foreground text-sm">
                {items.length === 0
                  ? "Todavía no llegó ninguna consulta desde la web."
                  : searchTerm
                    ? "No hay consultas que coincidan con la búsqueda."
                    : "No hay consultas en este estado."}
              </div>
            )}

            <TablePagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={filtered.length}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(n) => {
                setItemsPerPage(n);
                setCurrentPage(1);
              }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
