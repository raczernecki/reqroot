"use client";

import { useTheme } from "next-themes";

/**
 * Ikony słońca i księżyca przełączamy CSS-em (klasa dark:), a nie stanem React.
 * Na serwerze motyw jest nieznany, więc render zależny od `resolvedTheme` dałby błąd
 * hydratacji albo mignięcie. CSS zna klasę .dark od pierwszej klatki.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="relative inline-flex size-8 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      aria-label="Przełącz motyw jasny/ciemny"
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 transition-all dark:-rotate-90 dark:scale-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="absolute size-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    </button>
  );
}
