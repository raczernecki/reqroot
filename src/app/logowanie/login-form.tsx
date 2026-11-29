"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { AuthLink, AuthShell, authErrorMessage, buttonCls, Field, Notice } from "@/components/auth/auth-form";

export function LoginForm() {
  const params = useSearchParams();
  const router = useRouter();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setLoading(true);
    setError(null);
    const { error } = await authClient.signIn.email({
      email: String(f.get("email")),
      password: String(f.get("password")),
      // Link weryfikacyjny wysłany przy próbie logowania też wróci tutaj.
      callbackURL: next,
    });
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    // replace (nie push): "wstecz" nie wróci na formularz logowania.
    // refresh(): Server Components (np. nagłówek z emailem) przeliczą się z nowym cookie sesji.
    router.replace(next);
    router.refresh();
  }

  return (
    <AuthShell
      title="Zaloguj"
      bold="się"
      footer={<>
        <AuthLink href="/rejestracja">Nie masz konta? Zarejestruj się</AuthLink>
        <AuthLink href="/zapomnialem-hasla">Nie pamiętasz hasła?</AuthLink>
      </>}
    >
      {params.get("haslo") === "zmienione" && <Notice kind="info">Hasło zmienione. Zaloguj się nowym hasłem.</Notice>}
      <form onSubmit={submit} className="space-y-3">
        <Field label="Email" name="email" type="email" autoComplete="email" />
        <Field label="Hasło" name="password" type="password" autoComplete="current-password" />
        <button disabled={loading} className={buttonCls}>{loading ? "Loguję…" : "Zaloguj"}</button>
      </form>
      {error && <Notice kind="error">{error}</Notice>}
    </AuthShell>
  );
}
