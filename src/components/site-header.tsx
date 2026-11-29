import { Suspense } from "react";
import Link from "next/link";
import { getSession } from "@/lib/session";
import { SignOutButton } from "./sign-out-button";
import { ThemeToggle } from "./theme-toggle";

const navCls =
  "relative text-xs uppercase tracking-[0.06em] text-muted-foreground transition-colors hover:text-foreground group";
const underline = "absolute -bottom-0.5 left-0 h-px w-0 bg-foreground transition-[width] duration-200 group-hover:w-full";

/** Nagłówek w stylu strony domowej: przyklejony, półprzezroczysty, z mocną dolną kreską. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-6 px-6">
        <Link href="/" className="mr-auto text-sm font-bold uppercase tracking-[0.08em] transition-opacity hover:opacity-60">
          Reqroot
        </Link>
        <nav className="flex items-center gap-6">
          {/* Nawigacja zależy od sesji (cookie), więc jest dynamiczna; reszta nagłówka prerenderuje się statycznie. */}
          <Suspense>
            <UserNav />
          </Suspense>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

async function UserNav() {
  const session = await getSession();
  if (!session) return null;
  return (
    <>
      <Link href="/" className={navCls}>Nowa analiza<span className={underline} /></Link>
      <Link href="/analizy" className={navCls}>Twoje analizy<span className={underline} /></Link>
      <Link href="/profil" className={navCls}>Profil<span className={underline} /></Link>
      <span className="hidden text-xs text-muted-foreground md:inline" title={session.user.email}>{session.user.email}</span>
      <SignOutButton className={navCls} />
    </>
  );
}
