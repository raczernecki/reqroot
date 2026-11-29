"use client";

import Link from "next/link";

// Wspólne klocki formularzy auth: te same klasy co formularz analizy na stronie głównej.
export const inputCls = "w-full border border-border bg-background p-3";
export const buttonCls =
  "w-full bg-primary px-6 py-3 text-xs font-bold uppercase tracking-[0.1em] text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-50";

export function AuthShell({ title, bold, children, footer }: { title: string; bold: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-sm p-6 space-y-6">
      <h1 className="pt-6 md:pt-12 text-3xl font-light tracking-tight">
        {title} <b className="font-bold">{bold}</b>
      </h1>
      {children}
      {footer && <div className="space-y-1 text-sm text-muted-foreground">{footer}</div>}
    </main>
  );
}

export function Field(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="block space-y-1">
      <span className="text-xs uppercase tracking-[0.06em] text-muted-foreground">{label}</span>
      <input className={inputCls} required {...rest} />
    </label>
  );
}

export function Notice({ kind, children }: { kind: "error" | "info"; children: React.ReactNode }) {
  // role="alert": czytnik ekranu ogłosi błąd od razu po pojawieniu się.
  return kind === "error"
    ? <p role="alert" className="text-red-700 dark:text-red-400">{children}</p>
    : <p role="status" className="border border-border-subtle p-3 text-sm">{children}</p>;
}

export function AuthLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <p><Link href={href} className="underline underline-offset-4 hover:text-foreground">{children}</Link></p>;
}

/**
 * Better Auth zwraca kody błędów po angielsku. Tłumaczymy znane kody, a nieznane
 * pokazujemy ogólnie (z kodem, żeby dało się go znaleźć w logach).
 * Celowo ten sam komunikat dla "zły email" i "złe hasło": nie zdradzamy, które konta istnieją.
 */
export function authErrorMessage(err: { code?: string; status?: number; message?: string } | null | undefined): string {
  if (!err) return "";
  if (err.status === 429) return "Za dużo prób. Odczekaj chwilę i spróbuj ponownie.";
  switch (err.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "Nieprawidłowy email lub hasło.";
    case "EMAIL_NOT_VERIFIED":
      return "Najpierw potwierdź adres email. Wysłaliśmy link ponownie, sprawdź skrzynkę (także spam).";
    case "PASSWORD_TOO_SHORT":
      return "Hasło jest za krótkie (minimum 10 znaków).";
    case "PASSWORD_TOO_LONG":
      return "Hasło jest za długie (maksimum 128 znaków).";
    case "INVALID_EMAIL":
      return "Nieprawidłowy adres email.";
    case "INVALID_TOKEN":
      return "Link wygasł albo został już użyty. Poproś o nowy.";
    case "FORBIDDEN":
      return err.message ?? "Brak dostępu.";
    default:
      return `Coś poszło nie tak${err.code ? ` [${err.code}]` : ""}. Spróbuj ponownie.`;
  }
}
