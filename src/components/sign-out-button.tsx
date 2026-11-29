"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  async function signOut() {
    await authClient.signOut();
    // refresh(): Server Components (nagłówek) przeliczą się bez sesji; router cache nie pokaże starych danych.
    router.replace("/logowanie");
    router.refresh();
  }
  return <button type="button" onClick={signOut} className={className}>Wyloguj</button>;
}
