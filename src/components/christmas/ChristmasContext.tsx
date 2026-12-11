'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

/**
 * Decoración navideña de la app.
 *
 * - Solo aparece en temporada (1 de diciembre → 6 de enero, Reyes), así que
 *   se apaga sola sin tener que tocar código.
 * - Cada usuario la puede apagar/prender desde el header; la preferencia queda
 *   en localStorage de ese navegador.
 * - Se resuelve en el cliente (fecha + localStorage) después de montar, para
 *   no generar diferencias de hidratación.
 */

const STORAGE_KEY = "publimar:xmas-decor-off";

export function isChristmasSeason(date = new Date()): boolean {
  const month = date.getMonth(); // 0 = enero, 11 = diciembre
  const day = date.getDate();
  return month === 11 || (month === 0 && day <= 6);
}

interface ChristmasContextValue {
  /** Estamos en temporada navideña (independiente de la preferencia). */
  inSeason: boolean;
  /** Mostrar decoraciones: en temporada y el usuario no las apagó. */
  enabled: boolean;
  toggle: () => void;
}

const ChristmasContext = createContext<ChristmasContextValue>({
  inSeason: false,
  enabled: false,
  toggle: () => {},
});

export function ChristmasProvider({ children }: { children: React.ReactNode }) {
  const [inSeason, setInSeason] = useState(false);
  const [userOff, setUserOff] = useState(false);

  useEffect(() => {
    setInSeason(isChristmasSeason());
    try {
      setUserOff(window.localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      // localStorage no disponible (modo privado, etc.): queda prendido
    }
  }, []);

  const toggle = useCallback(() => {
    setUserOff((prev) => {
      const next = !prev;
      try {
        if (next) window.localStorage.setItem(STORAGE_KEY, "1");
        else window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignorar
      }
      return next;
    });
  }, []);

  return (
    <ChristmasContext.Provider value={{ inSeason, enabled: inSeason && !userOff, toggle }}>
      {children}
    </ChristmasContext.Provider>
  );
}

export function useChristmas() {
  return useContext(ChristmasContext);
}
