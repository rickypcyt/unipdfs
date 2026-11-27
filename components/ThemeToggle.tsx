"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { applyTheme, readPref, savePref, type ThemePref } from "@/lib/theme";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [pref, setPref] = useState<ThemePref>("light");

  useEffect(() => setPref(readPref()), []);

  const next: ThemePref = pref === "dark" ? "light" : "dark";
  const label = pref === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro";
  const Icon = pref === "dark" ? Moon : Sun;

  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => {
        savePref(next);
        applyTheme(next);
        setPref(next);
      }}
      className={`grid size-8 shrink-0 place-items-center rounded-full border border-line bg-surface2 text-muted transition hover:border-accent hover:bg-accent-soft hover:text-accent ${className}`}
    >
      <Icon size={15} />
    </button>
  );
}
