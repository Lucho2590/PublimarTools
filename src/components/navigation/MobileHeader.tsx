'use client';

import { Menu } from "lucide-react";
import {
  ChristmasGarland,
  ChristmasGreeting,
  ChristmasToggle,
} from "@/components/christmas/ChristmasDecorations";

interface MobileHeaderProps {
  userEmail?: string | null;
  onToggleSidebar: () => void;
}

export function MobileHeader({ userEmail, onToggleSidebar }: MobileHeaderProps) {
  return (
    <header className="relative z-10 bg-white shadow-sm">
      <div className="px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <button
            onClick={onToggleSidebar}
            className="text-gray-700 hover:text-primary focus:outline-none transition-colors"
            aria-label="Toggle menu"
          >
            <Menu className="h-6 w-6" />
          </button>
          <ChristmasGreeting />
        </div>
        <div className="flex items-center gap-2">
          {userEmail && (
            <span className="mr-4 hidden md:inline text-sm text-muted-foreground">
              {userEmail}
            </span>
          )}
          <ChristmasToggle />
        </div>
      </div>
      <ChristmasGarland />
    </header>
  );
}
