# Case study #9: konta użytkowników (rejestracja, logowanie, reset hasła)

> Stan na 2026-11-29, gałąź `claude/project-thread-soafc8`.
> Poprzedni etap: [case study #8](case-study-08-theme.md). Następne: separacja analiz per użytkownik (#10), upload CV (#11).

## 1. Cel
Zastąpić bramkę Basic Auth (`APP_PASSWORD`) prawdziwymi kontami: email + hasło, weryfikacja emaila,
reset hasła mailem (Resend). Anonim widzi tylko formularze logowania i rejestracji.

## 2. Wybór biblioteki: Better Auth
| Opcja | Plusy | Minusy |
|---|---|---|
| **Better Auth** (wybrana) | email+hasło, reset, weryfikacja, sesje w DB, adapter Drizzle, rate limit: wszystko gotowe | zależność od biblioteki w krytycznym miejscu |
| Auth.js v5 | popularny, świetny do OAuth | provider Credentials celowo okrojony: bez resetu hasła i bez sesji w DB |
| Własna (styl Lucia) | pełna kontrola, najwięcej nauki | każdy błąd bezpieczeństwa jest nasz |

Zasada: **nie pisz własnej kryptografii ani własnego auth, jeśli nie musisz**. Kod, którego nie ma, nie ma luk.
Do nauki warto przeczytać *The Copenhagen Book* (thecopenhagenbook.com): opisuje dokładnie to, co Better Auth robi za nas.

## 3. Sesje w bazie, a nie JWT. Dlaczego?
**JWT (stateless)**: serwer niczego nie przechowuje, token sam w sobie „mówi”, kim jesteś, i jest ważny do `exp`.
- Plus: zero zapytań do bazy.
- Minus: **nie da się go unieważnić**. Wylogowanie „ze wszystkich urządzeń” po resecie hasła albo
  zablokowanie konta nie zadziała, dopóki token nie wygaśnie. Obejście (blacklista tokenów) to... znowu stan w bazie.

**Sesja w bazie (stateful)**: cookie zawiera losowy token, a wiersz w `sessions` mówi, czy jest ważny.
- Plus: unieważnienie = `DELETE` wiersza. Mamy listę aktywnych sesji (IP, user agent).
- Minus: zapytanie do bazy przy każdym żądaniu.

**Kompromis, który wybraliśmy: sesja w bazie + cookie cache.** Better Auth odkłada w drugim cookie
podpisaną (HMAC, `BETTER_AUTH_SECRET`) kopię sesji ważną 5 minut. Przez ten czas sprawdzenie sesji to
weryfikacja podpisu, bez bazy. Po 5 minutach jedno zapytanie i odświeżenie kopii.
Koszt: odwołanie sesji (wylogowanie na innym urządzeniu, reset hasła) dociera z opóźnieniem do 5 minut.
To jest w praktyce „krótko żyjący JWT + refresh z bazy”, czyli to, co robi większość dużych serwisów.

Hasła do doczytania: *stateful vs stateless sessions*, *token revocation*, *HMAC*.

## 4. Hasła
- Hash: **scrypt** (domyślny w Better Auth). Funkcja celowo wolna i pamięciożerna (*memory-hard*),
  więc łamanie wycieku na GPU jest drogie. OWASP poleca argon2id albo scrypt; bcrypt tylko w starszych systemach.
  Nigdy SHA-256: jest szybki, a tu szybkość to wada.
- Minimum 10 znaków, maksimum 128 (limit chroni przed DoS: hashowanie megabajtowego „hasła”).
  Bez reguł typu „wielka litera + cyfra”: NIST SP 800-63B odradza je, bo prowadzą do `Haslo123!`.
- Hash siedzi w `accounts.password`, a nie w `users`. Konto = sposób logowania, więc dołożenie
  Google/GitHub to nowy wiersz, nie zmiana schematu.

## 5. Przepływy
**Rejestracja** → `POST /api/auth/sign-up/email` → mail z linkiem → `/api/auth/verify-email?token=…`
→ automatyczne logowanie → `/`. Bez kliknięcia linku logowanie zwraca `EMAIL_NOT_VERIFIED`
i wysyła link ponownie (`sendOnSignIn`).

**Reset hasła** → `/zapomnialem-hasla` → `POST /api/auth/request-password-reset` → mail
→ `/api/auth/reset-password/<token>` (sprawdza token) → `/nowe-haslo?token=…` → `POST /api/auth/reset-password`
→ wszystkie sesje usera są kasowane (`revokeSessionsOnPasswordReset`).

## 6. Pułapki bezpieczeństwa, które obsłużyliśmy
1. **User enumeration**: „Nieprawidłowy email lub hasło” zamiast „nie ma takiego konta”. Reset hasła
   zawsze odpowiada „jeśli konto istnieje, wysłaliśmy link”. Do tego **timing**: mail wysyłamy w tle
   (`after()` z Next.js), bo gdyby odpowiedź czekała na Resend tylko dla istniejących kont,
   czas odpowiedzi zdradzałby, kto ma konto.
2. **Brute force**: rate limit Better Auth (5 prób logowania na minutę, 5 rejestracji/resetów na godzinę).
   Domyślny magazyn to pamięć procesu, a na Vercelu każda instancja funkcji ma własną pamięć,
   więc licznik nic by nie dawał. Podpięliśmy Upstash (`authRateLimitStorage()` w `rate-limit.ts`).
   Better Auth wymaga atomowego `consume` (sprawdź i zwiększ w jednym kroku), inaczej N równoległych
   żądań przeszłoby przez nieaktualny odczyt (*race condition*, *TOCTOU*).
3. **Open redirect**: `?next=` po zalogowaniu przyjmuje tylko ścieżki zaczynające się od `/`, ale nie `//`
   ani `/\` (przeglądarka uzna je za inną domenę). Funkcja `safeNext()` ma testy.
4. **CSRF**: Better Auth sprawdza nagłówek `Origin` przy POST-ach, a cookie ma `SameSite=Lax`.
5. **Masowe konta na koszt Twojego LLM-a**: obowiązkowa weryfikacja emaila + `ALLOWED_EMAILS`
   (hook `databaseHooks.user.create.before` po stronie serwera, więc nie da się go obejść, omijając formularz).

## 7. Bramka w `proxy.ts`
Next.js 16 uruchamia proxy (dawne middleware) w runtime Node, więc proxy może naprawdę sprawdzić sesję,
a nie tylko obecność cookie. Zasady:
- `/api/auth/*` i strony logowania są publiczne; zalogowany na `/logowanie` dostaje przekierowanie na `/`;
- strony bez sesji → `/logowanie?next=…`; API bez sesji → `401` w JSON-ie (fetch nie powinien dostać HTML-a).

To pierwsza linia obrony. W następnym PR każdy route handler i tak sprawdzi usera sam (*defense in depth*),
bo dane muszą być filtrowane po `userId`, a matcher proxy łatwo przypadkiem zawęzić.

### Gotcha: Cache Components i `headers()`
`getSession()` czyta `headers()`, więc render jest dynamiczny. Nagłówek strony (email + „Wyloguj”) siedzi
w `<Suspense>`, a reszta prerenderuje się statycznie (*Partial Prerendering*). Kolejność ma znaczenie:
najpierw `await headers()`, potem `auth()`. Odwrotnie build próbował połączyć się z bazą przy prerenderze
i padał na „brak DATABASE_URL”. W JS `f().g(await h())` wywołuje `f()` **przed** `await`.

## 8. Baza i migracja
Nowe tabele: `users`, `sessions`, `accounts`, `verifications` (`drizzle/0004_auth.sql`).
Nazwy w liczbie mnogiej (`usePlural`), bo `user` to słowo zastrzeżone w Postgresie.
ID to tekst generowany przez Better Auth. Adapter ma `transaction: false`, bo sterownik `neon-http`
nie obsługuje interaktywnych transakcji (każde zapytanie to osobne żądanie HTTP).

## 9. Konfiguracja na Vercelu (Settings → Environment Variables)
| Zmienna | Wartość |
|---|---|
| `BETTER_AUTH_SECRET` | min. 32 losowe znaki (np. przycisk „Generate Secret” na better-auth.com/docs/installation) |
| `RESEND_API_KEY` | klucz z resend.com → API Keys |
| `EMAIL_FROM` | np. `Reqroot <no-reply@twojadomena.pl>`; bez własnej domeny w Resend maile dojdą tylko na adres właściciela konta Resend |
| `ALLOWED_EMAILS` | **na start Twój email**: dopóki nie wejdzie separacja analiz (#10), każde konto widzi wszystkie analizy |
| `APP_PASSWORD` | można usunąć |

## 10. Jak to zrobić samemu (skrót)
1. `npm i better-auth resend`; tabele Better Auth w `schema.ts`; `drizzle-kit generate`.
2. `src/lib/auth.ts`: `betterAuth({ database: drizzleAdapter(...), emailAndPassword, emailVerification, session.cookieCache, rateLimit })`.
3. `src/app/api/auth/[...all]/route.ts`: `toNextJsHandler(auth)`.
4. Klient: `createAuthClient()` z `better-auth/react`; formularze wołają `signIn.email`, `signUp.email`,
   `requestPasswordReset`, `resetPassword`.
5. `proxy.ts`: `auth.api.getSession({ headers })` i przekierowania.

## 11. Sprawdzenie
- `npm test` (nowe testy: `safeNext`, `isEmailAllowed`), `npm run lint`, `next build`: zielone.
- Lokalnie bez bazy: `/` i `/analizy` → 307 na `/logowanie`, `POST /api/analyze` → 401, formularze renderują się.
- Pełny przepływ (rejestracja → mail → logowanie → reset) do sprawdzenia na produkcji po merge'u:
  migracje odpalają się tylko w buildzie produkcyjnym, więc preview nie ma jeszcze tabel.

![Logowanie](podglad-logowanie.png)

## 12. Aktualizacja: aktywacja mailem wyłączona domyślnie (flaga)
Resend bez zweryfikowanej domeny dostarcza maile tylko na adres właściciela konta Resend. Obowiązkowa aktywacja
blokowałaby więc każdego innego użytkownika. Dlatego aktywację przełącza zmienna **`REQUIRE_EMAIL_VERIFICATION`**:
- brak lub `false` (domyślnie): konto jest aktywne od razu, a rejestracja od razu loguje;
- `true`: zachowanie jak wcześniej, czyli bez kliknięcia linku nie ma logowania.

Formularz rejestracji nie zna tej konfiguracji. Rozpoznaje tryb po odpowiedzi serwera: token sesji oznacza, że
jesteśmy zalogowani, a brak tokenu, że trzeba sprawdzić skrzynkę. To mniej sprzężenia klient–serwer niż osobna flaga w kliencie.

**Pułapka bezpieczeństwa: przejęcie starych analiz.** Bez weryfikacji każdy może założyć konto na adres admina.
Gdyby analizy były przypisywane przy rejestracji, przejąłby je ktoś obcy. Dlatego przypisanie dalej następuje wyłącznie
po kliknięciu linku weryfikacyjnego (hook `afterEmailVerification`). Link w tym trybie wysyłamy **tylko na adres
z `ADMIN_EMAIL`**, który i tak odbiera maile z Resend. Test `auth-open.test.ts` sprawdza dokładnie ten scenariusz ataku.
Efekt uboczny: jeśli obcy zajmie adres admina pierwszy, admin nie założy konta (email jest unikalny), ale danych nie dostanie.
Ochroną przed tym jest `ALLOWED_EMAILS`.

**Ograniczenia tego trybu:**
- Reset hasła działa tylko dla adresu, do którego Resend dostarcza (właściciel konta). Inni użytkownicy nie dostaną linku,
  więc formularz mówi „jeśli mail nie dojdzie, napisz do administratora”.
- Nikt nie potwierdza, że adres należy do rejestrującego. Konto „ktos@firma.pl” może założyć każdy.
- Konta są tanie, więc limity per użytkownik (analizy na godzinę) można obejść, zakładając kolejne konta.
  Hamuje to limit 5 rejestracji na godzinę z jednego IP, a skutecznie **`ALLOWED_EMAILS`**. Zalecane, dopóki aktywacja jest wyłączona.

Gdy domena w Resend będzie zweryfikowana: ustaw `EMAIL_FROM` na adres z tej domeny i `REQUIRE_EMAIL_VERIFICATION=true`.
