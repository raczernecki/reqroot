# Case study #5: czytelność analizy

> Stan na 2026-11-29, gałąź `feat/readability`.

## Co się zmieniło
- **Markdown w treściach od modelu**: `react-markdown` + `remark-gfm` (tabele, listy zadań) + `rehype-highlight`
  (kolorowanie składni, motyw `github-dark`), typografia przez `@tailwindcss/typography` (`prose`).
- **Prompt prosi o Markdown** w długich polach i o bloki kodu z nazwą języka (```` ```ts ````).
- **Spis treści**: na desktopie przyklejony z boku (`sticky`), na telefonie poziomy, przewijany pasek.
  Kotwice `#plan`, `#pytania` itd. i `scroll-mt-16`, żeby nagłówek nie chował się pod paskiem.
- **Odznaki**: priorytety (czerwony, bursztynowy, szary), wymagane / mile widziane, trudność ćwiczeń.
  Suma godzin planu nauki przy nagłówku.

## Bezpieczeństwo: Markdown od modelu to niezaufane dane
- Nie włączamy `rehype-raw`, więc surowy HTML (`<img onerror=…>`) nie jest renderowany.
- Domyślny `urlTransform` w react-markdown wycina `javascript:` z linków.
- Linki otwierają się z `rel="noopener noreferrer nofollow"`.
- Wszystkie trzy właściwości mają testy (`markdown.test.tsx`), żeby aktualizacja biblioteki ich po cichu nie zepsuła.
  Hasło: *regression test for security invariants*.

## Gotcha znaleziony przy podglądzie
`<body>` ma `flex flex-col` (z szablonu create-next-app). Element `<main className="mx-auto max-w-…">` w kontenerze
flex **kurczy się do szerokości treści** (flex item ma domyślnie `width: auto`, a `margin: auto` „zjada” wolne
miejsce). Efekt: wąska kolumna na desktopie i poziome przewijanie na telefonie (długi pasek spisu treści
rozpychał `main`). Naprawa: `w-full` na `<main>`. Wykryte zrzutem ekranu z Playwrighta i pomiarem
`getBoundingClientRect()`. Wniosek: UI sprawdzaj na dwóch szerokościach, nie tylko po buildzie.

## Dlaczego bez podbijania wersji promptu
Zmiana dotyczy tylko formatowania. Stare analizy i pogłębienia (czysty tekst) renderują się poprawnie przez
Markdown, więc nie ma powodu ich unieważniać i płacić za ponowne generowanie. Zasada: wersję cache podbijasz,
gdy stare wyniki są **błędne lub niekompletne**, nie gdy są tylko mniej ładne.
