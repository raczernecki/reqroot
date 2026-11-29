"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthLink, AuthShell, authErrorMessage, buttonCls, Field, Notice } from "@/components/auth/auth-form";

export function NewPasswordForm() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token");
  const linkError = params.get("error");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token) return;
    const f = new FormData(e.currentTarget);
    const newPassword = String(f.get("password"));
    if (newPassword !== f.get("password2")) return setError("Hasła się różnią.");
    setLoading(true);
    setError(null);
    const { error } = await authClient.resetPassword({ newPassword, token });
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    router.replace("/logowanie?haslo=zmienione");
  }

  const footer = <AuthLink href="/zapomnialem-hasla">Poproś o nowy link</AuthLink>;
  if (linkError || !token) {
    return (
      <AuthShell title="Nowe" bold="hasło" footer={footer}>
        <Notice kind="error">{authErrorMessage({ code: "INVALID_TOKEN" })}</Notice>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Nowe" bold="hasło" footer={footer}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Nowe hasło (min. 10 znaków)" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
        <Field label="Powtórz hasło" name="password2" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
        <button disabled={loading} className={buttonCls}>{loading ? "Zapisuję…" : "Ustaw hasło"}</button>
      </form>
      {error && <Notice kind="error">{error}</Notice>}
      <p className="text-sm text-muted-foreground">Po zmianie hasła wylogujemy Cię ze wszystkich urządzeń.</p>
    </AuthShell>
  );
}
