import { Resend } from "resend";
import { ConfigError } from "./errors";

// Wysyłka maili transakcyjnych (weryfikacja konta, reset hasła) przez Resend.
// Gotcha: bez zweryfikowanej domeny w Resend można wysyłać tylko z onboarding@resend.dev
// i tylko na adres właściciela konta Resend. Dla innych userów potrzebna jest własna domena (DNS: SPF/DKIM).

let _resend: Resend | null = null;
function resend() {
  if (!_resend) {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new ConfigError("brak zmiennej RESEND_API_KEY");
    _resend = new Resend(key);
  }
  return _resend;
}

const FROM = () => process.env.EMAIL_FROM ?? "Reqroot <onboarding@resend.dev>";

export async function sendEmail(input: { to: string; subject: string; text: string; html: string }) {
  const { error } = await resend().emails.send({ from: FROM(), ...input });
  // Resend nie rzuca wyjątku, tylko zwraca { error }. Bez tego sprawdzenia błąd zginąłby po cichu.
  if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
}

// Escaping: link jest nasz, ale zasada "nigdy nie wklejaj danych do HTML bez escapowania" jest tania.
function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function layout(heading: string, body: string, url: string, cta: string) {
  return `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;line-height:1.5">
<h2 style="font-weight:300">${esc(heading)}</h2>
<p>${esc(body)}</p>
<p><a href="${esc(url)}" style="display:inline-block;background:#111;color:#fff;padding:10px 20px;text-decoration:none">${esc(cta)}</a></p>
<p style="color:#666;font-size:13px">Jeśli to nie Ty, zignoruj tę wiadomość. Link działa przez godzinę.</p>
</div>`;
}

export function verificationEmail(url: string) {
  return {
    subject: "Potwierdź adres email w Reqroot",
    text: `Potwierdź adres email, otwierając link (ważny godzinę):\n${url}\n\nJeśli to nie Ty, zignoruj tę wiadomość.`,
    html: layout("Potwierdź adres email", "Kliknij, aby aktywować konto w Reqroot.", url, "Potwierdzam"),
  };
}

export function resetPasswordEmail(url: string) {
  return {
    subject: "Reset hasła w Reqroot",
    text: `Ustaw nowe hasło, otwierając link (ważny godzinę):\n${url}\n\nJeśli to nie Ty, zignoruj tę wiadomość: hasło się nie zmieni.`,
    html: layout("Reset hasła", "Ktoś (miejmy nadzieję, że Ty) poprosił o reset hasła.", url, "Ustaw nowe hasło"),
  };
}
