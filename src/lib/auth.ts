import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { after } from "next/server";
import { db, schema } from "@/db";
import { resetPasswordEmail, sendEmail, verificationEmail } from "./email";
import { authRateLimitStorage } from "./rate-limit";
import { isEmailAllowed } from "./allowed-emails";

/**
 * Adres aplikacji, z którego Better Auth buduje linki w mailach i sprawdza Origin (ochrona CSRF).
 * Kolejność: jawne BETTER_AUTH_URL → domena produkcyjna Vercela → URL konkretnego deploymentu (preview).
 */
function baseURL() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

/**
 * Wysyłka maila w tle (after): odpowiedź HTTP nie czeka na Resend.
 * Dlaczego to ważne dla bezpieczeństwa: gdyby endpoint "zapomniałem hasła" czekał na wysyłkę
 * tylko dla istniejących kont, czas odpowiedzi zdradzałby, czy email jest zarejestrowany
 * (user enumeration przez timing).
 */
function sendInBackground(to: string, mail: { subject: string; text: string; html: string }, kind: string) {
  after(async () => {
    try {
      await sendEmail({ to, ...mail });
    } catch (err) {
      console.error(`[email] kind=${kind} nie wysłano`, err);
    }
  });
}

/** REQUIRE_EMAIL_VERIFICATION=true włącza obowiązkową aktywację kontem mailem. Domyślnie wyłączona. */
function requireVerification() {
  return process.env.REQUIRE_EMAIL_VERIFICATION === "true";
}

function isAdminEmail(email: string) {
  const admin = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  return !!admin && email.trim().toLowerCase() === admin;
}

// Leniwa inicjalizacja jak w db(): `next build` importuje moduły bez sekretów.
let _auth: ReturnType<typeof create> | null = null;

function create() {
  return betterAuth({
    baseURL: baseURL(),
    // BETTER_AUTH_SECRET podpisuje cookies (w tym cookie cache). Better Auth czyta go sam z env,
    // a na produkcji bez niego odmawia startu: fail closed.
    database: drizzleAdapter(db(), {
      provider: "pg",
      usePlural: true,
      schema: { users: schema.users, sessions: schema.sessions, accounts: schema.accounts, verifications: schema.verifications },
      // neon-http nie obsługuje interaktywnych transakcji (każde zapytanie to osobny HTTP).
      transaction: false,
    }),
    emailAndPassword: {
      enabled: true,
      // Włączone: bez potwierdzonego emaila nie ma sesji (chroni przed kontami na cudze adresy
      // i masowym zakładaniem kont). Wyłączone (domyślnie, dopóki Resend nie ma zweryfikowanej domeny):
      // konto jest aktywne od razu, a rejestracja od razu loguje.
      requireEmailVerification: requireVerification(),
      minPasswordLength: 10,
      maxPasswordLength: 128,
      // Po resecie hasła wylogowujemy wszystkie urządzenia (np. gdy ktoś przejął stare hasło).
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => sendInBackground(user.email, resetPasswordEmail(url), "reset"),
    },
    emailVerification: {
      // Zawsze wołamy callback po rejestracji, a callback sam decyduje, czy wysłać maila (zob. niżej).
      sendOnSignUp: true,
      // Ponowna próba logowania na niezweryfikowane konto wysyła link jeszcze raz (tylko w trybie z weryfikacją).
      sendOnSignIn: requireVerification(),
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        // Bez obowiązkowej weryfikacji link dostaje tylko admin: jego kliknięcie to jedyna bezpieczna
        // droga do przejęcia starych analiz (afterEmailVerification niżej). Inni nie dostają maili,
        // których Resend bez domeny i tak by nie dostarczył.
        if (!requireVerification() && !isAdminEmail(user.email)) return;
        sendInBackground(user.email, verificationEmail(url), "verify");
      },
      // Analizy sprzed kont trafiają do admina dopiero po POTWIERDZENIU emaila.
      // Gdyby przypisywać je przy samej rejestracji, ktoś mógłby założyć konto na adres admina
      // (bez dostępu do jego skrzynki) i przejąć dane. Weryfikacja = dowód posiadania adresu.
      afterEmailVerification: async (user) => {
        if (!isAdminEmail(user.email)) return;
        // Import dynamiczny: auth.ts ładuje też proxy, a repozytorium analiz (z "use cache") jest mu niepotrzebne.
        const { claimOrphans } = await import("./analysis-repo");
        await claimOrphans(user.id);
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 dni
      updateAge: 60 * 60 * 24, // przedłużamy ważność najwyżej raz na dobę (mniej zapisów do bazy)
      // Cookie cache: podpisana kopia sesji w cookie na 5 minut. Przez ten czas proxy i strony
      // nie pytają bazy o sesję. Trade-off: wylogowanie na innym urządzeniu działa z opóźnieniem do 5 min.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 30,
      // Ostrzej dla endpointów, na które idą ataki: zgadywanie haseł i spam mailami.
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60 * 60, max: 5 },
        "/request-password-reset": { window: 60 * 60, max: 5 },
        "/send-verification-email": { window: 60 * 60, max: 5 },
      },
      customStorage: authRateLimitStorage(),
    },
    databaseHooks: {
      user: {
        create: {
          // Allowlista na etap zamkniętej bety. Hook po stronie serwera, więc nie obejdzie go nikt,
          // kto wyśle żądanie z pominięciem formularza.
          before: async (user) => {
            if (!isEmailAllowed(user.email, process.env.ALLOWED_EMAILS)) {
              throw new APIError("FORBIDDEN", { message: "Rejestracja jest na razie zamknięta dla tego adresu" });
            }
            return { data: user };
          },
        },
      },
    },
    // nextCookies(): pozwala ustawiać cookies z Server Actions. Musi być ostatnim pluginem.
    plugins: [nextCookies()],
  });
}

export function auth() {
  if (!_auth) _auth = create();
  return _auth;
}

export type Session = ReturnType<typeof auth>["$Infer"]["Session"];
