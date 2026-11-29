# Case study #2: wymienny dostawca LLM (DeepSeek + Anthropic)

> Stan na 2026-11-29, gałąź `feat/llm-provider-deepseek`.
> Poprzedni etap: [case study #1](case-study-01-core.md).

## 1. Cel
Obniżyć koszt analizy, używając DeepSeeka, i zachować możliwość powrotu do Claude jedną zmienną środowiskową.

## 2. Kluczowe odkrycie: „kompatybilne API” ≠ „identyczne API”

DeepSeek wystawia endpoint zgodny z Anthropic Messages (`https://api.deepseek.com/anthropic`),
więc działa z oficjalnym SDK `@anthropic-ai/sdk`. Wystarczy zmienić `baseURL` i klucz.
Według [dokumentacji DeepSeeka](https://api-docs.deepseek.com/guides/anthropic_api)
obsługa pól jest jednak **częściowa**:

| Funkcja | Anthropic | DeepSeek |
|---|---|---|
| `output_config.format` (structured outputs) | ✅ | ❌ obsługiwane jest tylko `effort` |
| `tools` + `input_schema` | ✅ | ✅ |
| `tool_choice: {type: "tool"}` | ✅ | ✅ tylko bez trybu thinking (inaczej 400) |
| `cache_control`, `top_k` | ✅ | ignorowane |
| nazwy `claude-*` | ✅ | mapowane (opus → v4-pro, reszta → flash) |

**Konsekwencja:** kod z etapu #1 (`messages.parse` + `zodOutputFormat`) na DeepSeeku
**nie wyrzuciłby błędu**. Model zwróciłby zwykły tekst, a `parsed_output` byłby `null`.
To najgorszy typ niekompatybilności, bo po cichu zmienia zachowanie.

Lekcja: przy „drop-in replacement” zawsze czytaj tabelę obsługiwanych pól, zanim uznasz,
że „działa w innej apce, więc zadziała tu”. Inna apka mogła po prostu nie używać tej funkcji.

## 3. Rozwiązanie: wymuszone wywołanie narzędzia + walidacja Zodem

Zamiast structured outputs używamy techniki działającej u obu dostawców:
1. Definiujemy jedno narzędzie `save_analysis`, którego `input_schema` to nasz schemat Zod
   (`z.toJSONSchema(AnalysisSchema)`, natywnie w Zod 4).
2. `tool_choice: { type: "tool", name: "save_analysis" }` zmusza model, żeby „zawołał”
   to narzędzie. Jego argumenty **są** naszym wynikiem.
3. API nie gwarantuje zgodności ze schematem, więc **walidujemy sami** (`schema.safeParse`).
4. **Pętla naprawcza:** przy błędzie odsyłamy modelowi `tool_result` z czytelną listą błędów
   (`z.prettifyError`) i dajemy mu **jedną** dodatkową próbę. Twardy limit prób to ochrona kosztów.
5. `stop_reason === "max_tokens"` traktujemy jako osobny błąd, bo walidowanie uciętego JSON-a nie ma sensu.

Hasła do doczytania: *tool use / function calling*, *validate-and-retry*, *JSON Schema*.

## 4. Architektura: Port + Strategy + Factory

```
analyze.ts ──► StructuredLLM (interfejs, "port")
                    ▲
                    │ implements
        AnthropicCompatibleLLM (adapter)
           ├─ deepseek  : baseURL api.deepseek.com/anthropic, DEEPSEEK_API_KEY
           └─ anthropic : domyślny baseURL, ANTHROPIC_API_KEY
                    ▲
        getLLM() ── wybór po LLM_PROVIDER (fabryka)
```

- **`src/lib/llm/types.ts`**: interfejs `StructuredLLM { id; generate(req) }`. Reszta
  aplikacji zna tylko jego (*Dependency Inversion*, litera D w SOLID).
- **`src/lib/llm/anthropic-compatible.ts`**: **jeden** adapter dla obu dostawców, bo protokół jest ten sam.
  Nie piszemy dwóch klas na zapas (YAGNI). Gdy dojdzie dostawca z innym protokołem
  (np. OpenAI-compatible), dopiszemy drugą implementację tego samego interfejsu.
- **`src/lib/llm/index.ts`**: mapa `PROVIDERS` z `satisfies Record<string, () => StructuredLLM>`.
  TypeScript pilnuje, żeby każdy wpis zwracał poprawną strategię, a jednocześnie zachowuje dokładne klucze.
- **Wstrzykiwanie zależności:** adapter dostaje `client` w konstruktorze, więc w testach
  podstawiamy atrapę (`vi.fn()`) i sprawdzamy logikę bez sieci i bez kosztów
  (`anthropic-compatible.test.ts`: wymuszenie narzędzia, naprawa, limit prób, `max_tokens`).

## 5. Cache a zmiana dostawcy
Identyfikator `dostawca:model` (np. `deepseek:deepseek-flash`) wchodzi do klucza cache,
a `PROMPT_VERSION` podbiliśmy do `v2`. Przełączenie na Claude nie zwróci więc analizy
z DeepSeeka i odwrotnie. W bazie, w kolumnie `model`, widać, kto wygenerował każdą analizę.

## 6. Konfiguracja

| Zmienna | Wartość | Uwagi |
|---|---|---|
| `LLM_PROVIDER` | `deepseek` (domyślnie) / `anthropic` | |
| `DEEPSEEK_API_KEY` | klucz z platform.deepseek.com | wymagany przy deepseek |
| `ANTHROPIC_API_KEY` | | tylko przy anthropic |
| `LLM_MODEL` | `deepseek-flash` (domyślnie), `deepseek-v4-pro`, `claude-sonnet-5-5` | |
| `LLM_MAX_TOKENS` | 8192 (deepseek) / 16000 (anthropic) | podnieś, jeśli zobaczysz błąd `max_tokens` |

Domyślnie ustawiony jest `deepseek-flash`, bo celem jest koszt. Jeśli jakość analiz okaże się
za słaba, zmień `LLM_MODEL=deepseek-v4-pro`, bez zmian w kodzie.

## 7. Uwaga na przyszłość: dane osobowe (RODO)
Treść ogłoszenia to dane publiczne, więc wysyłanie jej do dowolnego dostawcy jest OK.
Planowany moduł **CV i profilu użytkownika** to już dane osobowe. Przed jego budową trzeba
sprawdzić, gdzie dostawca przetwarza dane, czy podpisuje umowę powierzenia (DPA) i czy trenuje
na danych z API. Architektura jest na to gotowa: można mieć **osobną strategię per zadanie**
(np. `getLLM("cv")` → zaufany dostawca, `getLLM("job-ad")` → najtańszy).

## 8. Ćwiczenia
1. Dodaj trzeciego dostawcę przez API zgodne z OpenAI (osobna klasa implementująca `StructuredLLM`).
2. Dodaj fallback: gdy DeepSeek zwróci 5xx, spróbuj Anthropic (wzorzec *Chain of Responsibility*
   albo prosty dekorator `FallbackLLM`).
3. Loguj zużycie tokenów (`res.usage`) do bazy i policz realny koszt analizy u obu dostawców.
