"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { AuthLink, AuthShell, authErrorMessage, buttonCls, Field, Notice } from "@/components/auth/auth-form";

export default function Page() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email")).trim();
    const password = String(f.get("password"));
    if (password !== f.get("password2")) return setError("Hasła się różnią.");
    setLoading(true);
    setError(null);
    const { data, error } = await authClient.signUp.email({
      email,
      password,
      // Better Auth wymaga pola name. Nie pytamy o nie w formularzu (mniej tarcia), bierzemy część przed @.
      name: email.split("@")[0],
      // Po kliknięciu linku z maila: automatyczne zalogowanie i powrót na stronę główną.
      callbackURL: "/",
    });
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    // Token sesji w odpowiedzi = konto aktywne od razu (REQUIRE_EMAIL_VERIFICATION wyłączone), więc jesteśmy zalogowani.
    // Bez tokenu = trzeba kliknąć link z maila. Klient nie musi znać konfiguracji serwera: odpowiedź mówi wszystko.
    if (data?.token) {
      router.replace("/");
      router.refresh();
      return;
    }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <AuthShell title="Sprawdź" bold="skrzynkę" footer={<AuthLink href="/logowanie">Wróć do logowania</AuthLink>}>
        <Notice kind="info">
          Jeśli adres {sentTo} może założyć konto, wysłaliśmy na niego link aktywacyjny (ważny godzinę). Sprawdź też spam.
        </Notice>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Załóż" bold="konto" footer={<AuthLink href="/logowanie">Masz już konto? Zaloguj się</AuthLink>}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Email" name="email" type="email" autoComplete="email" />
        {/* autoComplete="new-password": menedżer haseł zaproponuje mocne hasło zamiast wpisać stare. */}
        <Field label="Hasło (min. 10 znaków)" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
        <Field label="Powtórz hasło" name="password2" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
        <button disabled={loading} className={buttonCls}>{loading ? "Zakładam…" : "Zarejestruj"}</button>
      </form>
      {error && <Notice kind="error">{error}</Notice>}
    </AuthShell>
  );
}
