# Case study #1: rdzeń analizatora ogłoszeń

> Co zostało zbudowane, dlaczego właśnie tak i jak odtworzyć to samodzielnie od zera.
> Stan na 2026-11-29, gałąź `feat/core-analyzer` (PR #1).

## 1. Problem i decyzje na starcie

**Cel:** użytkownik wkleja link do ogłoszenia i dostaje trwałą podstronę z rozbiorem
wymagań, technologii, obowiązków, widełek i planem nauki pod rozmowę.

Rozważane architektury:

| Opcja | Plusy | Minusy |
|---|---|---|
| **A. Next.js + Vercel + Neon + Upstash** (wybrana) | Jedno repo, deploy z `git push`, preview dla każdego PR | Pobieranie stron z IP Vercela bywa blokowane, serverless ma limity czasu |
| B. Frontend + FastAPI z Playwrightem | Najlepsze pobieranie (prawdziwa przeglądarka) | Dwa deploye, stały serwer, więcej utrzymania |
| C. Cloudflare Workers + D1 | Najtańsze w skali | Ograniczone API Node, vendor lock-in |

Najważniejsza zasada projektowa: **każde żądanie do `/api/analyze` kosztuje pieniądze**
(wywołanie modelu). Dlatego kolejność w handlerze jest zawsze taka sama:
najpierw rate limit, potem walidacja, cache i dopiero na końcu model.

## 2. Przepływ żądania

```
POST /api/analyze {url} | {text}
  │
  ├─ 1. rate limit per IP (Upstash, sliding window)        → 429 + Retry-After
  ├─ 2. walidacja wejścia (Zod)                             → 400
  ├─ 3. pobranie treści
  │     ├─ URL: safeFetch (SSRF guard) → JSON-LD → Readability → 422 + fallback "wklej"
  │     └─ tekst: wklejony przez użytkownika
  ├─ 4. cacheKey = sha256(PROMPT_VERSION + model + znormalizowana treść)
  │     └─ trafienie w bazie → zwróć istniejący slug (0 zł)
  ├─ 5. Claude (structured outputs + schemat Zod)
  └─ 6. INSERT … ON CONFLICT DO NOTHING → { slug }
         │
         ▼
GET /analiza/[slug]  (Partial Prerender + "use cache")
```

## 3. Elementy po kolei

### 3.1 Bezpieczne pobieranie strony: `src/lib/fetch-job.ts`

**Zagrożenie: SSRF (Server-Side Request Forgery).** Endpoint typu „podaj URL, a serwer go
pobierze” to klasyczna dziura. Atakujący podaje `http://169.254.169.254/` (metadane chmury,
czasem z kluczami), `http://localhost:5432` albo adres w sieci wewnętrznej.

Obrona, krok po kroku:
1. Dozwolone są tylko schematy `http:` i `https:`, więc `file://` i `gopher://` odpadają.
2. Rozwiązujemy DNS (`dns.lookup(host, { all: true })`) i odrzucamy, jeśli **którykolwiek**
   adres jest prywatny: 10/8, 172.16/12, 192.168/16, 127/8, 169.254/16, 100.64/10, `::1`,
   `fc00::/7`, `fe80::/10` oraz IPv4 zmapowane w IPv6 (`::ffff:127.0.0.1`).
3. `redirect: "manual"`: każde przekierowanie walidujemy od nowa. Bez tego publiczny
   adres może zrobić 302 na `localhost`.
4. Timeout (`AbortSignal.timeout`) i limit rozmiaru, żeby obca strona nie zawiesiła funkcji.

Znane ograniczenie: **DNS rebinding**. Między naszym `lookup` a `fetch` odpowiedź DNS może
się zmienić. Pełna ochrona wymaga przypięcia zweryfikowanego IP w agencie HTTP (np. `undici`
z własnym `connect`). Hasło do doczytania: *TOCTOU (time-of-check to time-of-use)*.

**Ekstrakcja treści, od najlepszego źródła:**
1. **JSON-LD `schema.org/JobPosting`.** Portale publikują je dla Google Jobs, więc to
   najczystsze dane (tytuł, opis, często widełki). Szukamy też wewnątrz `@graph`.
2. **Mozilla Readability.** To algorytm „trybu czytania” z Firefoxa: wycina menu, stopki i reklamy.
3. Gdy oba zawiodą (np. strona renderowana tylko w JS albo blokuje boty), zwracamy `422` z
   `fallback: "paste"`, a UI pokazuje pole „wklej treść”.

Nie obchodzimy zabezpieczeń anty-botowych. Łamie to regulaminy portali i jest
kruche, a fallback załatwia problem uczciwie.

> **Gotcha (złapany testem):** w `linkedom` `document.textContent` dla fragmentu HTML
> zwraca `null`. Parsujemy więc pełny dokument i czytamy `document.body.textContent`.
> Wniosek: każdy parser DOM poza przeglądarką ma swoje dziwactwa, więc testuj na realnym wejściu.

### 3.2 Analiza AI: `src/lib/analyze.ts`, `src/lib/schema.ts`

- **Structured outputs:** `client.messages.parse({ output_config: { format: zodOutputFormat(Schema) } })`.
  API gwarantuje JSON zgodny ze schematem, a SDK od razu zwraca sparsowany i otypowany obiekt.
  To lepsze niż „poproś o JSON i miej nadzieję”, bo nie trzeba ponawiać zapytania przy zepsutym JSON-ie.
- **Jeden schemat Zod jako jedno źródło prawdy:** z niego powstają format odpowiedzi
  modelu, typ TypeScript (`z.infer`) i typ kolumny JSONB w bazie (zasada DRY).
- **Uczciwość widełek:** pole `salary.source: "ad" | "estimate"` plus `confidence`, a UI
  oznacza szacunek AI. Model *zgaduje* liczby, więc użytkownik musi to widzieć.
- **Prompt injection:** treść ogłoszenia to niezaufane dane. Owijamy ją w `<job_ad>` i w
  prompcie systemowym mówimy wprost, że to dane, nie polecenia.
- **XSS z danych modelu:** linki z odpowiedzi renderujemy tylko, gdy mają protokół `https:`.
  `javascript:alert(1)` w `href` to wykonanie kodu w przeglądarce użytkownika.
- Model konfigurowalny przez `ANALYSIS_MODEL` (domyślnie `claude-sonnet-5-5`). **Nieaktualne od etapu #2:** zob. [case study #2](case-study-02-llm-provider.md), gdzie wynik idzie przez wymuszony tool use, a dostawcę wybiera `LLM_PROVIDER`.

### 3.3 Cache: `src/lib/cache-key.ts`

**Kluczem jest treść ogłoszenia, nie URL.** Dlaczego:
- ten sam URL może z czasem zmienić treść (aktualizacja ogłoszenia), więc potrzebna jest nowa analiza;
- ta sama treść może wisieć pod różnymi URL-ami (repost, inny portal), więc wystarczy jedna analiza.

```ts
cacheKey = sha256(`${PROMPT_VERSION}\n${model}\n${normalizeText(text)}`)
```

- `normalizeText` zwija białe znaki, żeby drobne różnice w HTML-u nie psuły trafień.
- `PROMPT_VERSION` i `model` w kluczu to **wersjonowanie cache**. Po zmianie promptu
  podbijasz `v1` → `v2` i stare wyniki przestają być serwowane, bez ręcznego czyszczenia bazy.
- `normalizeUrl` (usuwa `utm_*`, `fbclid`, `#fragment`, `www.`, sortuje parametry) nie
  służy do cache. Zapisujemy go z indeksem pod przyszłą funkcję „to ogłoszenie już analizowałeś”.

### 3.4 Baza: `src/db/schema.ts`, `src/lib/analysis-repo.ts`

- **Drizzle ORM:** schemat w TypeScripcie, migracje SQL generowane przez `drizzle-kit`
  (`drizzle/0000_init.sql`), typy wierszy z `$inferSelect`.
- **Neon przez `neon-http`:** każde zapytanie to osobne żądanie HTTP. W serverless to
  zaleta, bo nie ma puli połączeń do wyczerpania. Koszt: brak interaktywnych transakcji.
- **Analiza jako `jsonb`:** schemat analizy będzie ewoluował, a czytamy ją zawsze w całości.
  Kolumny relacyjne (`title`, `company`, `normalized_url`) wyciągamy tylko pod przyszłe
  wyszukiwanie i listy.
- **Idempotentny zapis:** `UNIQUE(cache_key)` plus `INSERT … ON CONFLICT DO NOTHING RETURNING`.
  Gdy dwa identyczne żądania przyjdą równolegle, oba policzą analizę (strata jednego
  wywołania), ale baza zostanie spójna i obaj użytkownicy dostaną ten sam slug.
  Do doczytania: *race condition*, *idempotency*, *upsert*.
- **Leniwa inicjalizacja klienta DB:** `next build` importuje moduły bez sekretów, więc
  rzucanie błędu przy imporcie zepsułoby build.

### 3.5 Rate limiting: `src/lib/rate-limit.ts`

- `@upstash/ratelimit` z algorytmem **sliding window** (domyślnie 10 analiz na godzinę na IP).
  - *Fixed window* pozwala na „podwójny strzał” na granicy okien (10 o 12:59 i 10 o 13:00).
  - *Sliding window* wygładza to przybliżeniem ważonym, przy koszcie dwóch kluczy w Redisie.
  - *Token bucket* daje kontrolowane „serie”. Przyda się, gdy dojdą konta i plany.
- **Fail closed:** na produkcji brak konfiguracji Upstash oznacza `429`, a nie „brak limitu”.
  Zasada ogólna: zabezpieczenie, które po cichu się wyłącza, jest gorsze niż żadne,
  bo daje fałszywe poczucie ochrony.
- IP z `x-forwarded-for`, któremu na Vercelu można ufać, bo ustawia go platforma.
  Na własnym serwerze bez zaufanego proxy ten nagłówek podrobi każdy.
- Odpowiedź `429` niesie nagłówek `Retry-After`, czyli standard HTTP, który klient może respektować.

### 3.6 Podstrona wyniku: `src/app/analiza/[slug]/page.tsx`

Next.js 16 z **Cache Components** (`cacheComponents: true`):
- Strona to **Partial Prerender** (◐ w wyniku `next build`). Statyczna skorupa (link
  „Nowa analiza”, fallback) jest gotowa od razu, a treść zależna od `params` streamuje się w `<Suspense>`.
- `getAnalysisBySlug` ma dyrektywę `"use cache"` z `cacheLife("max")`, bo analiza po zapisie
  jest niezmienna. `cacheTag("analysis:<slug>")` zostawia furtkę: przy przyszłej regeneracji
  wystarczy `revalidateTag`.
- `AnalysisView` to Server Component bez `"use client"`, więc zero JS w przeglądarce dla treści wyniku.

> **Gotcha Next 16:** `export const runtime = "nodejs"` jest niekompatybilne z
> `cacheComponents` (build się wyłoży). Node to i tak domyślny runtime.
> `middleware.ts` nazywa się teraz `proxy.ts`.

### 3.7 Bramka dostępu: `src/proxy.ts`

Na etap „tylko dla mnie” wystarczy HTTP Basic Auth z hasłem w `APP_PASSWORD`:
- **fail closed**: brak hasła w env oznacza `503`, a nie otwarty dostęp;
- porównanie w stałym czasie (ochrona przed *timing attack*);
- sensowne wyłącznie po HTTPS (na Vercelu domyślnie).

Przy multiuser zastąpimy to prawdziwym logowaniem (np. Auth.js), a do tabeli `analyses` dojdzie `user_id`.

## 4. Jak odtworzyć to samemu (od zera)

```bash
# 1. Projekt
npx create-next-app@latest reqroot --ts --app --eslint --tailwind --src-dir --use-npm
cd reqroot
npm i @anthropic-ai/sdk zod @mozilla/readability linkedom \
      drizzle-orm @neondatabase/serverless @upstash/ratelimit @upstash/redis
npm i -D drizzle-kit vitest @types/node@^22
```

2. Najpierw napisz **schemat Zod** analizy (`src/lib/schema.ts`). Od niego zależy wszystko inne.
3. Napisz `fetch-job.ts` **razem z testami SSRF**. Testy przypadków złośliwych
   (`169.254.169.254`, `[::1]`, `file://`) piszesz zanim powstanie implementacja (TDD).
4. `analyze.ts`: `messages.parse` + `zodOutputFormat`. Przetestuj ręcznie na 3–4 realnych ogłoszeniach z różnych portali.
5. Baza:
   ```bash
   # schemat w src/db/schema.ts, potem:
   npm run db:generate          # generuje SQL w drizzle/
   DATABASE_URL=... npm run db:migrate
   ```
6. Rate limit: konto Upstash → Redis → skopiuj `UPSTASH_REDIS_REST_URL` i `_TOKEN`.
7. Route handler w kolejności **limit → walidacja → treść → cache → model → zapis**.
8. Podstrona z `<Suspense>` i `"use cache"`.
9. Weryfikacja: `npx tsc --noEmit && npm test && npm run lint && npm run build`.

### Wdrożenie (Vercel)
1. Vercel → *Add New Project* → import `raczernecki/reqroot`.
2. *Storage* → dodaj **Neon** (ustawi `DATABASE_URL`) i **Upstash Redis** (ustawi zmienne `UPSTASH_*`).
3. *Settings → Environment Variables*: `ANTHROPIC_API_KEY`, `APP_PASSWORD`.
4. Migracja: lokalnie z produkcyjnym `DATABASE_URL` uruchom `npm run db:migrate`.
5. W konsoli Anthropic ustaw **miesięczny limit wydatków**. To ostatnia linia obrony.

## 5. Ćwiczenia, jeśli chcesz utrwalić

1. Dopisz test, że `saveAnalysis` przy konflikcie zwraca istniejący slug
   (wskazówka: `@electric-sql/pglite` daje Postgresa w pamięci do testów).
2. Dodaj drugi, globalny limit (np. 100 analiz na dobę dla całej aplikacji), niezależny od IP.
3. Zamknij lukę DNS rebinding: przypnij IP z walidacji w `undici.Agent({ connect })`.
4. Zamień `"Analizuję…"` na streaming postępu (Server-Sent Events). Hasło: *ReadableStream w Route Handlerze*.

## 6. Co dalej (roadmapa)
- Widełki i linki do materiałów ze źródłami (narzędzie `web_search` w Claude API) i weryfikacja linków.
- Multiuser: konta, `user_id`, limity per użytkownik.
- Profil z CV i pamięć umiejętności, czyli dopasowanie analizy do kandydata jako osobny krok nad niezmienną analizą ogłoszenia.

## Słowniczek do doczytania
SSRF · DNS rebinding / TOCTOU · prompt injection · structured outputs · idempotency ·
upsert / ON CONFLICT · sliding window vs token bucket · fail closed vs fail open ·
Partial Prerendering · React Server Components · cache versioning · timing attack.
