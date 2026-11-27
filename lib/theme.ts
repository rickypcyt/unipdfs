export type ThemePref = "light" | "dark";

export const THEME_KEY = "theme";

/** Sin preferencia guardada, la app arranca en claro. */
export function readPref(): ThemePref {
  try {
    return localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function savePref(pref: ThemePref): void {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* sin almacenamiento */
  }
}

export function applyTheme(pref: ThemePref): void {
  document.documentElement.dataset.theme = pref;
}

/** Script que se ejecuta antes de pintar: evita el parpadeo de tema al cargar. */
export const THEME_INIT_SCRIPT = `try{document.documentElement.dataset.theme=localStorage.getItem("${THEME_KEY}")==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}`;
