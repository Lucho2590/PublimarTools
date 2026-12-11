'use client';

import React, { memo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { NavItem as NavItemType } from "./navConfig";
import { cn } from "@/lib/utils";
import { useWhatsappAttention } from "@/components/whatsapp/WhatsappAttention";

/** Número del badge según el tipo (tienda online o pendientes de WhatsApp). */
function badgeCountFor(
  badge: NavItemType["badge"],
  unviewedCount: number,
  wa: { attention: number; pendingOrders: number; pendingQuotes: number }
): number {
  switch (badge) {
    case "unviewed":
      return unviewedCount;
    case "whatsapp":
      return wa.attention + wa.pendingOrders;
    case "whatsappAttention":
      return wa.attention;
    case "whatsappOrders":
      return wa.pendingOrders;
    case "botQuotes":
      return wa.pendingQuotes;
    default:
      return 0;
  }
}
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface NavItemProps {
  item: NavItemType;
  isExpanded: boolean;
  isSidebarOpen: boolean;
  unviewedCount: number;
  onToggle: () => void;
  onNavigate: () => void;
}

export const NavItem = memo(function NavItem({
  item,
  isExpanded,
  isSidebarOpen,
  unviewedCount,
  onToggle,
  onNavigate,
}: NavItemProps) {
  const pathname = usePathname();
  const Icon = item.icon;
  const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
  const hasSubItems = item.subItems && item.subItems.length > 0;
  const wa = useWhatsappAttention();
  // Sin badge propio, suma los de sus sub-ítems (ej. Banderas → Pedidos WhatsApp),
  // así se ve aunque el menú esté cerrado.
  const badgeCount = item.badge
    ? badgeCountFor(item.badge, unviewedCount, wa)
    : isExpanded && isSidebarOpen
      ? 0 // abierto: el número ya se ve en el sub-ítem
      : (item.subItems || []).reduce((n, s) => n + badgeCountFor(s.badge, unviewedCount, wa), 0);
  const showBadge = badgeCount > 0;

  const linkContent = (
    <Link
      href={item.href}
      prefetch={true}
      onClick={onNavigate}
      className={cn(
        "flex items-center p-2.5 rounded-lg flex-1 relative transition-all duration-200",
        isActive
          ? "bg-blue-600/40 text-white"
          : "text-blue-300 hover:bg-blue-800/50 hover:text-white"
      )}
    >
      {/* Barra lateral activa */}
      {isActive && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-white rounded-r-full" />
      )}
      <Icon className={cn("h-5 w-5 shrink-0", isActive && "text-white", item.iconClassName)} />
      {isSidebarOpen && (
        <span className="ml-3 font-semibold text-sm flex items-center truncate">
          {item.name}
          {item.highlight && (
            <span className="ml-2 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-blue-950">
              {item.highlight}
            </span>
          )}
          {showBadge && (
            <span className="ml-2 bg-red-500 text-white text-xs font-bold rounded-full h-5 min-w-[20px] px-1 flex items-center justify-center">
              {badgeCount}
            </span>
          )}
        </span>
      )}
      {!isSidebarOpen && item.highlight && !showBadge && (
        <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-blue-950" />
      )}
      {!isSidebarOpen && showBadge && (
        <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full h-4 min-w-[16px] px-0.5 flex items-center justify-center">
          {badgeCount}
        </span>
      )}
    </Link>
  );

  const wrappedLink = !isSidebarOpen ? (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>{linkContent}</TooltipTrigger>
      <TooltipContent side="right" className="font-medium">
        {item.name}
      </TooltipContent>
    </Tooltip>
  ) : (
    linkContent
  );

  return (
    <li className={cn("px-2 py-0.5", item.className)}>
      {hasSubItems ? (
        <>
          <div className="flex items-center">
            {wrappedLink}
            {isSidebarOpen && (
              <button
                onClick={onToggle}
                className="p-2 hover:bg-blue-800/50 rounded-lg transition-all duration-200"
              >
                <ChevronDown
                  className={cn(
                    "h-4 w-4 transition-transform duration-200 text-blue-400",
                    isExpanded && "rotate-180"
                  )}
                />
              </button>
            )}
          </div>
          <div
            className={cn(
              "overflow-hidden transition-all duration-200",
              isSidebarOpen && isExpanded ? "max-h-96 opacity-100" : "max-h-0 opacity-0"
            )}
          >
            <ul className="ml-3 mt-1 border-l border-blue-800 pl-2">
              {item.subItems?.map((subItem) => (
                <SubNavItem
                  key={subItem.name}
                  item={subItem}
                  unviewedCount={unviewedCount}
                  isSidebarOpen={isSidebarOpen}
                  onNavigate={onNavigate}
                />
              ))}
            </ul>
          </div>
        </>
      ) : (
        wrappedLink
      )}
    </li>
  );
});

const SubNavItem = memo(function SubNavItem({
  item,
  unviewedCount,
  isSidebarOpen,
  onNavigate,
}: {
  item: NavItemType;
  unviewedCount: number;
  isSidebarOpen: boolean;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const Icon = item.icon;
  const isActive = pathname === item.href;
  const wa = useWhatsappAttention();
  const badgeCount = badgeCountFor(item.badge, unviewedCount, wa);

  return (
    <li className="py-0.5">
      <Link
        href={item.href}
        prefetch={true}
        onClick={onNavigate}
        className={cn(
          "flex items-center p-2 rounded-lg transition-all duration-200 text-sm",
          isActive
            ? "bg-blue-600/30 text-white"
            : "text-blue-400 hover:bg-blue-800/40 hover:text-white"
        )}
      >
        <Icon className={cn("h-4 w-4 shrink-0", isActive && "text-white")} />
        {isSidebarOpen && (
          <span className={cn("ml-2.5 truncate flex items-center", isActive && "font-medium")}>
            {item.name}
            {badgeCount > 0 && (
              <span className="ml-2 bg-red-500 text-white text-xs font-bold rounded-full h-5 min-w-[20px] px-1 flex items-center justify-center">
                {badgeCount}
              </span>
            )}
          </span>
        )}
      </Link>
    </li>
  );
});
