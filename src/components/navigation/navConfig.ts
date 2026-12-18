import {
  Home,
  Flag,
  Package,
  Users,
  FileText,
  ClipboardList,
  Banknote,
  Truck,
  Store,
  LayoutDashboard,
  ShoppingBag,
  ShoppingCart,
  BarChart3,
  Building2,
  MapPin,
  Grid3x3,
  Calendar,
  Eye,
  LayoutGrid,
  TrendingUp,
  Wallet,
  Receipt,
  CreditCard,
  MessageCircle,
  MessageSquare,
  Bot,
  Headphones,
  LucideIcon,
  Inbox,
  Star,
} from "lucide-react";

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  /** unviewed = tienda online; whatsapp* = pendientes de WhatsApp (en vivo). */
  badge?: "unviewed" | "whatsapp" | "whatsappAttention" | "whatsappOrders" | "botQuotes";
  /** Cartelito de texto al lado del nombre (ej. "¡Nuevo!"). */
  highlight?: string;
  /** Clases extra para el ícono (ej. animación). */
  iconClassName?: string;
  /** Clases extra para el <li> (ej. animación de aparición). */
  className?: string;
  subItems?: NavItem[];
}

export const navConfig: NavItem[] = [
  {
    name: "Publimar",
    href: "/publimar",
    icon: Home,
  },
  {
    name: "Banderas",
    href: "/publimar/banderas",
    icon: Flag,
    subItems: [
      {
        name: "Productos",
        href: "/publimar/banderas/productos",
        icon: Package,
      },
      {
        name: "Clientes",
        href: "/publimar/banderas/clientes",
        icon: Users,
      },
      {
        name: "Presupuestos",
        href: "/publimar/banderas/presupuestos",
        icon: FileText,
        // Borradores que armó el agente de WhatsApp, para revisar y enviar.
        badge: "botQuotes",
      },
      {
        name: "Ordenes",
        href: "/publimar/banderas/ordenes",
        icon: ClipboardList,
      },
      {
        // Lo que vendió el agente de WhatsApp: el equipo lo toma y lo procesa.
        name: "Pedidos WhatsApp",
        href: "/publimar/whatsapp/pedidos",
        icon: ShoppingBag,
        badge: "whatsappOrders",
      },
      {
        name: "Ventas",
        href: "/publimar/banderas/ventas",
        icon: Banknote,
      },
      {
        name: "Compras",
        href: "/publimar/banderas/compras",
        icon: Truck,
      },
      {
        name: "Reseñas Google",
        href: "/publimar/banderas/resenas",
        icon: Star,
      },
      {
        name: "Tienda Online",
        href: "/publimar/banderas/tienda",
        icon: Store,
        badge: "unviewed",
        subItems: [
          {
            name: "Dashboard",
            href: "/publimar/banderas/tienda",
            icon: LayoutDashboard,
          },
          {
            name: "Pedidos",
            href: "/publimar/banderas/tienda/pedidos",
            icon: ShoppingBag,
          },
          {
            name: "Carritos Abandonados",
            href: "/publimar/banderas/tienda/carritos-abandonados",
            icon: ShoppingCart,
          },
          {
            name: "Consultas web",
            href: "/publimar/banderas/tienda/consultas",
            icon: Inbox,
          },
          {
            name: "Analytics",
            href: "/publimar/banderas/tienda/analytics",
            icon: BarChart3,
          },
        ],
      },
    ],
  },
  {
    name: "Vía Pública",
    href: "/publimar/viaPublica",
    icon: Building2,
    subItems: [
      {
        name: "Ubicaciones",
        href: "/publimar/viaPublica/ubicaciones",
        icon: MapPin,
      },
      {
        name: "Dispositivos",
        href: "/publimar/viaPublica/dispositivos",
        icon: Grid3x3,
      },
      {
        name: "Clientes",
        href: "/publimar/viaPublica/clientes",
        icon: Users,
      },
      {
        name: "Presupuestos",
        href: "/publimar/viaPublica/presupuestos",
        icon: FileText,
      },
      {
        name: "Salidas",
        href: "/publimar/viaPublica/salidas",
        icon: Calendar,
      },
      {
        name: "Facturación",
        href: "/publimar/viaPublica/facturacion",
        icon: Banknote,
      },
      {
        name: "Exhibiciones",
        href: "/publimar/viaPublica/exhibiciones",
        icon: Eye,
      },
      {
        name: "Compras",
        href: "/publimar/viaPublica/compras",
        icon: Truck,
      },
      {
        name: "Partes Diarios",
        href: "/publimar/viaPublica/partesDiarios",
        icon: Calendar,
      },
    ],
  },
  {
    name: "Administración",
    href: "/publimar/administracion",
    icon: LayoutGrid,
    subItems: [
      {
        name: "Finanzas",
        href: "/publimar/administracion/finanzas",
        icon: TrendingUp,
      },
      {
        name: "Ventas",
        href: "/publimar/administracion/ventas",
        icon: ShoppingCart,
      },
      {
        name: "Analíticas",
        href: "/publimar/administracion/analiticas",
        icon: BarChart3,
      },
      {
        name: "Cuentas",
        href: "/publimar/administracion/cuentas",
        icon: Wallet,
      },
      {
        name: "Compras",
        href: "/publimar/administracion/compras",
        icon: Truck,
      },
      {
        name: "CC Proveedores",
        href: "/publimar/administracion/cuentasCorrientes",
        icon: CreditCard,
      },
      {
        name: "Gastos Operativos",
        href: "/publimar/administracion/gastos-operativos",
        icon: Receipt,
      },
      {
        name: "RRHH",
        href: "/publimar/administracion/rrhh",
        icon: Users,
      },
      {
        name: "Facturación ARCA",
        href: "/publimar/administracion/arca",
        icon: FileText,
      },
    ],
  },
  {
    name: "WhatsApp",
    href: "/publimar/whatsapp",
    icon: MessageCircle,
    badge: "whatsapp",
    subItems: [
      {
        name: "Atender",
        href: "/publimar/whatsapp/atender",
        icon: Headphones,
        badge: "whatsappAttention",
      },
      {
        name: "Chat",
        href: "/publimar/whatsapp/chat",
        icon: MessageSquare,
      },
      {
        name: "Pedidos",
        href: "/publimar/whatsapp/pedidos",
        icon: ShoppingBag,
        badge: "whatsappOrders",
      },
      {
        name: "Bot",
        href: "/publimar/whatsapp/bot",
        icon: Bot,
      },
    ],
  },
];
