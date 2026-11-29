# Case study #7: research firmy ze źródłami (wyszukiwarka DeepSeeka)

> Stan na 2026-11-29, gałąź `feat/company-research`.
> Poprzedni etap: [case study #6](case-study-06-training.md).

## 1. Cel i decyzja
Przycisk „Zbadaj firmę w sieci” w sekcji „O firmie” zbiera fakty o firmie z ogłoszenia: profil, produkt,
technologię, kulturę, aktualności i opinie. Każdy fakt ma przypis do źródła.

Rozważane opcje:

| Opcja | Koszt | Jakość źródeł | Złożoność |
|---|---|---|---|
| Model „z pamięci” | najniższy | brak źródeł, halucynacje, wiedza nieaktualna | niska |
| Zewnętrzne API wyszukiwarki (Brave, Tavily) | osobny klucz i abonament | dobra, pełna kontrola | średnia |
| **Wbudowany web search DeepSeeka (wybrany)** | wyszukiwania są darmowe, płacimy za tokeny | dobra, z cytowaniami | niska |

Wyszukiwanie siedzi za interfejsem, więc zamiana na inną wyszukiwarkę oznacza dopisanie jednej klasy.

## 2. Narzędzie serwerowe vs klienckie
Do tej pory używaliśmy **narzędzi klienckich** (*client tools*): model „woła” `save_analysis`, a my
odbieramy argumenty. **Narzędzie serwerowe** (*server tool*) wykonuje **dostawca**. W jednym żądaniu
model szuka, czyta wyniki i pisze odpowiedź, a my nie odsyłamy żadnego `tool_result`.

Deklaracja u DeepSeeka:
```json
{ "type": "deepseek_web_search", "name": "deepseek_web_search" }
```
U Anthropic: `{ "type": "web_search_20250305", "name": "web_search", "max_uses": 5 }`.

Odpowiedź zawiera bloki:
- `server_tool_use`: co model wyszukał (`input.queries`);
- `web_search_tool_result`: lista wyników (`url`, `title`, `snippet`, `page_age`);
- `text` z polem `citations` (`web_search_result_location`): cytowania przypięte do zdań.

## 3. Dlaczego dwa wywołania (*two-phase pipeline*)
Dokumentacja DeepSeek Web Tools wprowadza dwa ograniczenia:
1. Narzędzia serwerowego **nie da się wymusić** przez `tool_choice` (400), zostaje `auto`.
2. Narzędzi webowych **nie można łączyć z innymi narzędziami** w jednym żądaniu.

Nie da się więc w jednym wywołaniu „wyszukaj i oddaj JSON przez `save_company_research`”. Dlatego:
- **Faza 1 (wyszukiwanie):** `WebResearcher.research()` zwraca notatki i listę źródeł.
- **Faza 2 (strukturyzacja):** znany `getLLM().generate()` z wymuszonym narzędziem i walidacją Zodem.

To przykład wzorca *pipeline*: każdy krok robi jedną rzecz i można go testować osobno.

## 4. Źródła, którym można ufać: numery zamiast URL-i
Gdybyśmy kazali modelowi w fazie 2 wpisać URL przy fakcie, mógłby go zmyślić (zob. case study #4).
Zamiast tego:
1. Lista źródeł pochodzi **wyłącznie z wyników wyszukiwarki** (`parseResearch`), nie z tekstu modelu.
2. Modelowi pokazujemy ją jako `[1] tytuł | url`, a on przy fakcie podaje **numery**.
3. `resolveSources()` odrzuca numery spoza listy, a fakty bez poprawnego źródła **wylatują**.
   Na koniec przenumerowuje źródła do faktycznie użytych.

Hasła: *grounding*, *citation verification*, *indirection* (odwołanie przez indeks zamiast wartości).
To ta sama idea co klucz obcy w bazie: model może wskazać tylko coś, co istnieje.

## 5. Bezpieczeństwo
- **Prompt injection z sieci.** Treść stron jest niezaufana (*indirect prompt injection*). W obu promptach
  piszemy, że strony i notatki to dane, nie polecenia. Notatki trafiają do fazy 2 w tagach `<notes>`.
  Gorszy przypadek, czyli „wstrzyknięty” fakt, i tak musi wskazywać istniejące źródło.
- **XSS przez URL.** `safeHttpsUrl` przepuszcza tylko `https:` i bez danych logowania w URL-u, więc
  `javascript:` i `data:` nie trafią do `href`. Linki dostają `rel="noopener noreferrer nofollow"`.
- **Firmy o podobnych nazwach.** Podajemy nazwę, domenę z JSON-LD (jeśli jest) i stanowisko. Model zwraca
  `confidence`, a UI przy niskiej pewności ostrzega „sprawdź, czy to ta firma”.

## 6. Zapis, cache i limity
- Tabela `company_research` (`UNIQUE(analysis_id, prompt_version)`), migracja `0003` (*expand-only*).
- Odczyt na stronie: `"use cache"` + tag `company-research:<id>`. Zapis robi `revalidateTag`.
- Osobny limit `COMPANY_RESEARCH_LIMIT_PER_HOUR` (10/h), bo to dwa wywołania modelu.
- `RESEARCH_PROVIDER` i `RESEARCH_MODEL` są niezależne od `LLM_PROVIDER`. Wyszukiwanie robi `deepseek-flash`
  (zalecany w dokumentacji), a strukturyzację Twój główny model.
- Fakty o firmie się starzeją, a analiza nie. Dlatego UI pokazuje datę „stan na”.

## 7. Testy bez sieci
- `parseResearch` to czysta funkcja testowana na odpowiedzi w kształcie z dokumentacji: deduplikacja,
  odrzucanie `javascript:`/`http:`, blok błędu wyszukiwania.
- Adapter dostaje atrapę klienta: sprawdzamy `tool_choice: auto`, `thinking: disabled` i błąd przy `max_tokens`.
- `resolveSources`: numery spoza listy, fakt bez źródeł, przenumerowanie.

Ograniczenie: testy nie dowodzą, że prawdziwe API DeepSeeka odpowiada dokładnie tak jak w dokumentacji.
Pierwsze kliknięcie na produkcji to test integracyjny. Błędy trafiają do logów jako `[company-research] stage=search …`.

## 8. Ćwiczenia
1. Dodaj przycisk „Odśwież research” z TTL (np. 30 dni): nowy wiersz zamiast `ON CONFLICT DO NOTHING`.
2. Włącz tryb „deep search” (`thinking: enabled`, do ~20 kroków) jako opcję i porównaj jakość z czasem.
3. Dopisz `TavilyResearcher implements WebResearcher` i przełącz go przez `RESEARCH_PROVIDER`.
