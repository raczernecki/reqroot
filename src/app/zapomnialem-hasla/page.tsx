"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { AuthLink, AuthShell, authErrorMessage, buttonCls, Field, Notice } from "@/components/auth/auth-form";

export default function Page() {
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setLoading(true);
    setError(null);
    // redirectTo: link z maila prowadzi przez /api/auth/reset-password/<token>, który sprawdza token
    // i przekierowuje na /nowe-haslo?token=... (albo ?error=INVALID_TOKEN).
    const { error } = await authClient.requestPasswordReset({ email: String(f.get("email")), redirectTo: "/nowe-haslo" });
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    setSent(true);
  }

  return (
    <AuthShell title="Reset" bold="hasła" footer={<AuthLink href="/logowanie">Wróć do logowania</AuthLink>}>
      {sent ? (
        // Ten sam komunikat dla istniejącego i nieistniejącego konta: brak user enumeration.
        <Notice kind="info">
          Jeśli konto z tym adresem istnieje, wysłaliśmy link do ustawienia nowego hasła (ważny godzinę).
          Jeśli mail nie dojdzie w ciągu kilku minut (sprawdź też spam), napisz do administratora.
        </Notice>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label="Email" name="email" type="email" autoComplete="email" />
          <button disabled={loading} className={buttonCls}>{loading ? "Wysyłam…" : "Wyślij link"}</button>
        </form>
      )}
      {error && <Notice kind="error">{error}</Notice>}
    </AuthShell>
  );
}
