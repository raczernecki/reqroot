# Case study #10: pełna separacja analiz między użytkownikami

> Stan na 2026-11-29, gałąź `claude/project-thread-soafc8`.
> Poprzedni etap: [case study #9](case-study-09-auth.md) (konta). Następny: upload CV (#11).

## 1. Problem: cache jest wspólny, dane mają być prywatne
Analiza jest cache'owana po **hashu treści ogłoszenia**: dwie osoby wklejające to samo ogłoszenie
dostają ten sam wynik LLM, liczony raz. To oszczędza pieniądze i chcemy to zachować.
Ale lista „Twoje analizy”, dostęp do `/analiza/<slug>` i wyniki treningu mają być prywatne.

## 2. Opcje
| Opcja | Plusy | Minusy |
|---|---|---|
| `analyses.user_id` (kopia analizy per user) | najprostsze zapytania | koniec wspólnego cache albo duplikaty wielkich JSON-ów |
| **Tabela własności `user_analyses(user_id, analysis_id)`** (wybrana) | cache zostaje, własność osobno, wiele-do-wielu | jedno dodatkowe zapytanie przy dostępie |
| Row Level Security w Postgresie | izolacja wymuszona przez bazę | wymaga ustawiania roli/zmiennej sesji per zapytanie; z `neon-http` (zapytanie = osobny HTTP) niewygodne |

Hasła: *many-to-many / join table*, *separation of concerns* (treść vs. uprawnienia), *RLS*.

## 3. Co jest wspólne, a co prywatne
- **Wspólne** (pochodne treści ogłoszenia): `analyses`, `deep_dives`, `question_banks`, `company_research`.
- **Prywatne**: `user_analyses` (kto ma co na liście, z własną datą dodania) i `answer_attempts`
  (odpowiedzi i oceny z treningu dostały `user_id`).

## 4. IDOR i jedna bezpieczna ścieżka
**IDOR** (*Insecure Direct Object Reference*): znam slug cudzej analizy, wpisuję go w URL i widzę dane.
Klasyczny błąd z OWASP Top 10 (*Broken Access Control*, A01).

Obrona to wzorzec „**make the safe path the only path**”:
- funkcja czytająca analizę po slugu z cache (`getAnalysisBySlugUnchecked`) **nie jest eksportowana**;
- z zewnątrz jest tylko `getOwnedAnalysis(userId, slug)`: treść z cache + świeże sprawdzenie własności;
- każda strona i każdy endpoint `/api/analiza/[slug]/*` przechodzi przez nią, więc nie da się „zapomnieć” sprawdzenia.

**404, nie 403.** Cudza analiza wygląda dokładnie jak nieistniejąca. 403 zdradzałby, że slug istnieje.

### Gotcha: `"use cache"` i autoryzacja
Wynik funkcji z `"use cache"` jest współdzielony między żądaniami i użytkownikami. Gdyby sprawdzenie
uprawnień siedziało *w środku* takiej funkcji, pierwszy użytkownik „zapisałby” wynik dla wszystkich.
Dlatego: treść w cache, decyzja o dostępie **poza cache**, zawsze świeża.
Lista historii jest cache'owana, ale `userId` jest jej argumentem, więc staje się częścią klucza cache
(osobny wpis per użytkownik), a tag `analyses:list:<userId>` unieważnia tylko listę tego użytkownika.

## 5. Defense in depth
Proxy odrzuca anonimów, ale każdy route handler i tak woła `apiUser(req)`. Powody: potrzebuje `userId`
do filtrowania, a matcher proxy łatwo przypadkiem zawęzić. Rate limit liczony jest teraz **per użytkownik**,
nie per IP (IP bywa wspólne w biurze, a zmienić je łatwo).

## 6. Stare analizy → konto admina
Zmienna `ADMIN_EMAIL`. „Sieroty” (analizy bez właściciela, odpowiedzi bez `user_id`) przypisujemy w dwóch miejscach,
oba idempotentne:
1. `scripts/migrate.mjs` po migracji: jeśli konto admina już istnieje i ma potwierdzony email;
2. hook `afterEmailVerification`: jeśli admin zarejestruje się później.

Dlaczego po **weryfikacji**, a nie po rejestracji? Rejestracja nie dowodzi posiadania adresu. Ktoś mógłby
założyć konto na adres admina przed nim i przejąć dane. Kliknięcie linku z maila to dowód.

## 7. Testy integracyjne na prawdziwym Postgresie (PGlite)
Wcześniej nie dało się przetestować kodu bazy bez Neona. **PGlite** to Postgres skompilowany do WebAssembly,
działający w procesie testów. `vi.mock("@/db")` podmienia `db()` na Drizzle + PGlite, a testy odpalają
**te same pliki migracji** co produkcja. Sprawdzamy:
- `analysis-repo.test.ts`: cudza analiza → `null`; wspólny cache = jeden wiersz, osobna własność;
  lista tylko własnych; prywatne wyniki treningu; `claimOrphans` idempotentne;
- `auth.test.ts`: cały przepływ Better Auth (rejestracja, blokada przed weryfikacją, logowanie, reset
  z unieważnieniem sesji, allowlista, przejęcie analiz przez admina po weryfikacji). Maile trafiają do skrzynki w pamięci.

Ciekawostka z testów: rejestracja odrzucona przez allowlistę zwraca „sukces”. Better Auth przy
`requireEmailVerification` celowo nie zdradza, czy adres jest zajęty lub zablokowany (anti-enumeration).
Test sprawdza więc skutki (brak wiersza, brak maila), a nie kod odpowiedzi.

Hasła: *integration test*, *test double / fake*, *hermetic tests*.

## 8. Konfiguracja
| Zmienna | Wartość |
|---|---|
| `ADMIN_EMAIL` | Twój email; po wdrożeniu stare analizy pojawią się na Twojej liście |
| `ALLOWED_EMAILS` | teraz można je poluzować albo usunąć: separacja działa |

## 9. Ograniczenie, o którym warto wiedzieć
Trafienie w cache mówi tylko tyle, że ktoś już analizował **tę samą treść**. Przy publicznych ogłoszeniach
to nieszkodliwe. Gdyby kiedyś analizowane były prywatne teksty (np. CV), cache nie może być wspólny między użytkownikami.
