"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

export function SidebarMenu({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 721px)");
    const update = () => {
      if (details.current) details.current.open = desktop.matches;
    };
    update();
    desktop.addEventListener("change", update);
    return () => desktop.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (details.current && window.matchMedia("(max-width: 720px)").matches)
      details.current.open = false;
  }, [pathname]);
  return (
    <details ref={details} open>
      <summary>Menu</summary>
      {children}
    </details>
  );
}
