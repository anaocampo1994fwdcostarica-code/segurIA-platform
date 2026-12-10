// Preferencia de interfaz no sensible: menú lateral expandido o contraído.
import { useState } from "react";

export const SIDEBAR_STORAGE_KEY = "seguria:sidebar-collapsed";

function read(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(read);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* sin almacenamiento, la preferencia dura lo que la pestaña */
    }
  };
  return [collapsed, toggle] as const;
}
