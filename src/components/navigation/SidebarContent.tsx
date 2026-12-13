'use client';

import React, { useMemo } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { LogOut, ChevronsLeft, ChevronsRight, TreePine, Gift } from "lucide-react";
import { navConfig, NavItem as TNavItem } from "./navConfig";
import { NavItem } from "./NavItem";
import { TooltipProvider } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessRoute } from "@/lib/permissions";
import { EUserRole } from "@/types/user";
import { ChristmasSnow, SantaHat } from "@/components/christmas/ChristmasDecorations";
import { ChristmasLogoEasterEgg } from "@/components/christmas/ChristmasEasterEggs";
import { useChristmas } from "@/components/christmas/ChristmasContext";

/**
 * Sección de temporada: aparece en el menú recién cuando el usuario encuentra
 * a Papá Noel volando (easter egg). Hasta que entra, se ve como un regalo.
 */
function christmasNavItem(giftOpened: boolean): TNavItem {
  return giftOpened
    ? { name: "Decorá tu arbolito", href: "/publimar/navidad", icon: TreePine }
    : {
        name: "Decorá tu arbolito",
        href: "/publimar/navidad",
        icon: Gift,
        iconClassName: "xmas-gift-wiggle text-amber-300",
        highlight: "¡Nuevo!",
        className: "xmas-nav-appear",
      };
}

function filterNavByRole(
  items: TNavItem[],
  role: EUserRole | null,
  permissions: string[]
): TNavItem[] {
  return items
    .filter((item) => canAccessRoute(role, item.href, permissions))
    .map((item) =>
      item.subItems
        ? { ...item, subItems: filterNavByRole(item.subItems, role, permissions) }
        : item
    );
}

interface SidebarContentProps {
  isSidebarOpen: boolean;
  expandedItems: string[];
  unviewedCount: number;
  isMobile: boolean;
  onToggleSidebar?: () => void;
  onToggleItem: (itemName: string) => void;
  onNavigate: () => void;
  onLogout: () => void;
}

export function SidebarContent({
  isSidebarOpen,
  expandedItems,
  unviewedCount,
  isMobile,
  onToggleSidebar,
  onToggleItem,
  onNavigate,
  onLogout,
}: SidebarContentProps) {
  const isOpen = isSidebarOpen || isMobile;
  const { userRole, userData } = useAuth();
  const { inSeason, enabled: xmasOn, treeUnlocked, giftOpened } = useChristmas();
  const showTree = inSeason && treeUnlocked;
  const visibleNav = useMemo(
    () =>
      filterNavByRole(
        showTree ? [...navConfig, christmasNavItem(giftOpened)] : navConfig,
        userRole,
        userData?.permissions ?? []
      ),
    [userRole, userData?.permissions, showTree, giftOpened]
  );

  return (
    <TooltipProvider>
      <div className="relative flex flex-col h-full bg-blue-950 text-white">
        <ChristmasSnow />
        {/* Header */}
        <div className={cn("p-4", isOpen ? "flex items-center justify-between" : "flex flex-col items-center gap-2")}>
          {isOpen ? (
            <>
              <div className="flex items-center gap-3">
                <ChristmasLogoEasterEgg className="relative shrink-0">
                  <Image
                    src="/imagenes/favicon-publimar-tools.png"
                    alt="PublimarTools"
                    width={32}
                    height={32}
                    className="rounded-lg"
                  />
                  <SantaHat className="-top-[13px] -left-[9px] w-[30px] -rotate-[18deg]" />
                </ChristmasLogoEasterEgg>
                <span className="text-lg font-bold tracking-tight">PublimarTools</span>
              </div>
              {!isMobile && onToggleSidebar && (
                <button
                  onClick={onToggleSidebar}
                  className="p-1.5 rounded-lg text-blue-400 hover:text-white hover:bg-blue-800/50 transition-all duration-200"
                >
                  <ChevronsLeft className="h-5 w-5" />
                </button>
              )}
            </>
          ) : (
            <>
              <ChristmasLogoEasterEgg className="relative shrink-0">
                <Image
                  src="/imagenes/favicon-publimar-tools.png"
                  alt="PublimarTools"
                  width={36}
                  height={36}
                  className="rounded-lg"
                />
                <SantaHat className="-top-[14px] -left-[10px] w-[33px] -rotate-[18deg]" />
              </ChristmasLogoEasterEgg>
              {!isMobile && onToggleSidebar && (
                <button
                  onClick={onToggleSidebar}
                  className="p-1.5 rounded-lg text-blue-400 hover:text-white hover:bg-blue-800/50 transition-all duration-200"
                >
                  <ChevronsRight className="h-5 w-5" />
                </button>
              )}
            </>
          )}
        </div>

        {/* Separador */}
        <div className="mx-4 border-t border-blue-800/60" />

        {/* Navigation */}
        <nav className="mt-3 flex-1 overflow-y-auto sidebar-scroll">
          <ul className="space-y-1">
            {visibleNav.map((item, index) => (
              <React.Fragment key={item.name}>
                {/* Separador entre secciones principales (no antes del primero) */}
                {index > 0 && (
                  <li className="px-4 py-2">
                    <div className="border-t border-blue-800/40" />
                    {isOpen && item.subItems && (
                      <span className="text-[10px] uppercase tracking-wider text-blue-500 mt-2 block">
                        {item.name}
                      </span>
                    )}
                  </li>
                )}
                <NavItem
                  item={item}
                  isExpanded={expandedItems.includes(item.name)}
                  isSidebarOpen={isSidebarOpen}
                  unviewedCount={unviewedCount}
                  onToggle={() => onToggleItem(item.name)}
                  onNavigate={onNavigate}
                />
              </React.Fragment>
            ))}
            {/* Donde aterriza el regalo que tira Papá Noel la primera vez */}
            {xmasOn && !treeUnlocked && (
              <li aria-hidden data-xmas-gift-target className="mx-4 h-8" />
            )}
          </ul>
        </nav>

        {/* Separador */}
        <div className="mx-4 border-t border-blue-800/60" />

        {/* Logout Button */}
        <div className="p-3">
          <Button
            variant="ghost"
            className={cn(
              "w-full text-blue-300 hover:text-white hover:bg-blue-800/50 transition-all duration-200",
              isOpen ? "justify-start" : "justify-center"
            )}
            onClick={onLogout}
          >
            <LogOut className="h-5 w-5 shrink-0" />
            {isOpen && <span className="ml-3 text-sm">Cerrar sesion</span>}
          </Button>
        </div>
      </div>
    </TooltipProvider>
  );
}
