"use client";

import { useEffect } from "react";

/**
 * Registra el service worker (solo en producción). No hay stores de datos
 * simulados que rehidratar: toda la información sale de Supabase.
 */
export function AppProviders({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // El modo offline es una mejora progresiva: si el registro falla, la app sigue igual.
      });
    }
  }, []);

  return <>{children}</>;
}
