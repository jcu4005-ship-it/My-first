"use client";

import { usePathname } from "next/navigation";

export function AuthPhoto({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  return path === "/login" || path === "/signup" ? children : null;
}
