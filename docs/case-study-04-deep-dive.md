# Case study #4: bogatsze treści, pogłębienie na żądanie i historia analiz

> Stan na 2026-11-29, gałązie `feat/analyses-history` (PR #6) i `feat/rich-content-deep-dive`.

## 1. Cel i decyzja
Więcej wiedzy i jakości: wzorcowe odpowiedzi, ćwiczenia, materiały, link do firmy.
Do tego powrót do zapisanych analiz.

Rozważane opcje generowania:

| Opcja | Koszt | Jakość | Ryzyko |
|---|---|---|---|
| Jedno duże wywołanie | 3–4× tokenów zawsze | spada przy długich odpowiedziach | ucięcie na `max_tokens`, timeout |
| Wszystko w tle od razu | płacisz za każdy temat | dobra | wymaga kolejki zadań |
| **Hybryda (wybrana)** | płacisz za to, co otwierasz | najlepsza per temat | czekanie po kliknięciu |

Hybryda: **pierwsza analiza jest większa** (wzorcowe odpowiedzi na 10–12 pytań, „jak udowodnić
wymaganie”, oczekiwany poziom technologii, priorytety i godziny w planie, pytania do firmy, red flagi),
a **ciężki materiał powstaje po kliknięciu „Rozwiń”** przy temacie z planu nauki.

Hasła: *lazy generation*, *progressive disclosure*, *cost-aware LLM design*.

## 2. Pogłębienie tematu („Rozwiń”)
- `POST /api/analiza/[slug]/deep-dive { topicIndex }` → osobne wywołanie modelu z **kontekstem stanowiska**
  (tytuł, poziom, technologie, cel tematu), nie samą nazwą tematu. Dzięki temu materiał o „PostgreSQL” dla
  seniora fullstack różni się od materiału dla junior data analysta.
- Schemat `DeepDiveSchema`: overview, kluczowe pojęcia z przykładami kodu, 6–8 pytań z pełną odpowiedzią,
  follow-upami i typowymi błędami, 4–6 ćwiczeń z podpowiedziami i rozwiązaniem, materiały, checklista „Umiem…”.
- **Mniejsze wywołania dają lepszą jakość.** Model skupia się na jednym temacie, a wynik nie ociera się o limit tokenów.
- `maxDuration = 300` s, bo to kilka tysięcy tokenów wyjścia.
- **Osobny limit** (`DEEP_DIVE_LIMIT_PER_HOUR`, domyślnie 30/h), bo na jedną analizę klika się kilka tematów.

### Zapis i cache
- Tabela `deep_dives` (FK do `analyses` z `ON DELETE CASCADE`) z `UNIQUE(analysis_id, topic_index, prompt_version)`.
- Drugie kliknięcie lub odświeżenie strony nie wywołuje modelu, a wynik przychodzi z bazy.
- Podwójne kliknięcie: `ON CONFLICT DO NOTHING` i zwrot wersji, która była pierwsza (idempotencja, jak w #1).
- `DEEP_DIVE_VERSION` (`dd-v1`): po zmianie promptu podbijasz wersję, a stare pogłębienia nie są używane.

## 3. Linki: dlaczego ich nie ufamy i co z tym robimy
Model generuje URL-e, które **wyglądają** poprawnie, ale nie istnieją (halucynacja). Dwa filtry (`link-check.ts`):
1. **Allowlista domen**: oficjalne dokumentacje, MDN, roadmap.sh, GitHub i inne oraz subdomeny `docs.*`.
   Sprawdzamy dokładny host lub sufiks `.domena`, nie `includes()`. `react.dev.evil.com` nie przechodzi (test).
2. **Sprawdzenie istnienia**: `HEAD`, a przy 403/405 `GET` (część serwerów nie obsługuje HEAD). Timeout 5 s,
   sprawdzenia lecą równolegle (`Promise.all`). Martwy link wylatuje.

Ograniczenie: to dowodzi, że strona **istnieje**, nie że **pasuje do tematu**. Następny krok to web search ze źródłami.

**Link do firmy** bierzemy z danych strukturalnych ogłoszenia (`JobPosting.hiringOrganization.sameAs/url`),
nigdy od modelu, bo model zgadywałby domenę. Zapisany w kolumnie `analyses.company_url`.

## 4. Ewolucja schematu danych bez psucia starych analiz
Nowy schemat (v3) zmienia kształt JSON-a (np. pytania: `string` → `{question, whatTheyCheck, sampleAnswer}`).
Stare analizy w bazie mają kształt v1/v2. Dwie warstwy:
- **Kolumny**: migracja *expand-only* (nowa nullable kolumna + nowa tabela). Stary kod działa na nowym
  schemacie, więc deploy jest bezpieczny (zob. case study #3).
- **JSONB**: *upcasting przy odczycie* (`upcastAnalysis`). Gdy walidacja bieżącym schematem się nie uda,
  podnosimy stary obiekt do nowego typu i uzupełniamy braki. Dane w bazie zostają nietknięte. Hasła:
  *schema evolution*, *upcaster* (z event sourcingu), *tolerant reader*.
- `PROMPT_VERSION` → `v3`: ponowna analiza tego samego ogłoszenia wygeneruje nową, bogatszą wersję.

## 5. Historia analiz (`/analizy`)
- Lista pobiera tylko lekkie kolumny, bez JSONB `data` (*over-fetching*).
- `"use cache"` + `cacheTag("analyses:list")`, a zapis nowej analizy robi `revalidateTag(tag, { expire: 0 })`,
  więc nowa pozycja jest widoczna od razu (*read-your-own-writes*).
- `await connection()`: render w czasie żądania, a nie w buildzie (w buildzie nie ma bazy).
- Multiuser: w miejscu oznaczonym `TODO` dojdzie `WHERE user_id = $1` i tag per użytkownik.

## 6. UX do nauki
- Odpowiedzi są schowane w `<details>`: najpierw spróbuj odpowiedzieć sam, potem porównaj (*active recall*).
  To natywny HTML, bez JS.
- Interaktywny jest tylko przycisk „Rozwiń” (Client Component), a reszta to Server Components.

## 7. Ćwiczenia
1. Dodaj przycisk „Wygeneruj ponownie” dla analizy v1 (nowy klucz cache dzięki `PROMPT_VERSION`).
2. Streaming pogłębienia (SSE), żeby treść pojawiała się na bieżąco zamiast po 1–3 minutach.
3. Zapisuj stan checklisty „Umiem…” w bazie: to zalążek „pamięci umiejętności” z roadmapy.
