# Case study #8: ciemny motyw i wygląd ze strony domowej

> Stan na 2026-11-29, gałąź `feat/theme`.
> Poprzedni etap: [case study #7](case-study-07-company-research.md).

## 1. Cel
Reqroot ma wyglądać jak strona domowa autora (rczernecki-hub): te same fonty, kolory i ostre rogi,
oraz mieć ciemny motyw z przełącznikiem.

## 2. Skąd wziąć wygląd: źródło zamiast „zgadywania z ekranu”
Strona domowa to też Next.js + Tailwind 4 (shadcn), więc wygląd jest zapisany jako **design tokens**
w `globals.css` (zmienne CSS w `:root` i `.dark`). Skopiowaliśmy je 1:1 zamiast próbkować kolory ze zrzutu:
- papier `#EDEDEA`, atrament `#1A1A1A`, kolor główny: rdza `#632000` (jasny) i morska zieleń `#00635A` (ciemny),
  a kolor hover to ten drugi (ładne „odwrócenie” między motywami);
- `--radius: 0`, czyli ostre rogi wszędzie;
- Roboto 300/400/700: lekkie nagłówki z pogrubioną drugą linią, małe wersaliki z rozstrzeleniem
  (`uppercase tracking-[0.06em]`) w nawigacji i „eyebrow” nad tytułem.

Hasła: *design tokens*, *single source of truth*, *semantic color names*.

## 3. Tokeny semantyczne zamiast kolorów
Komponenty nie mówią „czarny przycisk” (`bg-black text-white`), tylko „przycisk główny”
(`bg-primary text-primary-foreground hover:bg-primary-hover`). Zmienne podmieniają się w `.dark`,
więc **komponent nie wie nic o motywie**. To *Open/Closed* w CSS: nowy motyw = nowy zestaw zmiennych,
zero zmian w komponentach.

W Tailwind 4 robi to `@theme inline`: `--color-primary: var(--primary)` tworzy klasy `bg-primary`,
`text-primary`, `border-primary`, które czytają zmienną w czasie działania (`inline` = bez kopiowania wartości).

Typografia (`prose`) ma własne zmienne `--tw-prose-*`. Podpięliśmy je pod tokeny, więc `prose-invert`
przestał być potrzebny i Markdown od modelu automatycznie dostaje kolory motywu.

## 4. Dark mode: klasa, nie tylko media query
Wcześniej działało tylko `@media (prefers-color-scheme: dark)`, czyli „jak w systemie”, bez wyboru.
Teraz:
- `@custom-variant dark (&:where(.dark, .dark *))`: wariant `dark:` reaguje na klasę `.dark` na `<html>`;
- **next-themes** (ta sama biblioteka co na stronie domowej) ustawia tę klasę: domyślnie wg systemu
  (`defaultTheme="system"`), a po kliknięciu zapamiętuje wybór w `localStorage`.

### Gotcha: mignięcie jasnego motywu (FOUC)
Serwer nie zna wyboru użytkownika (jest w `localStorage`). Gdyby klasę ustawiał `useEffect`, strona
najpierw wyrenderowałaby się jasna, a potem „mrugnęła”. next-themes wstrzykuje mały **blokujący skrypt**
w `<head>`, który ustawia klasę przed pierwszym malowaniem. Skutek uboczny: atrybut `class` na `<html>`
różni się od HTML-a z serwera, stąd `suppressHydrationWarning` (działa tylko na ten jeden element).

### Gotcha: ikona przełącznika i hydratacja
Ikonę słońca/księżyca przełączamy CSS-em (`dark:scale-0`), nie warunkiem w JSX na `resolvedTheme`.
Na serwerze motyw jest nieznany, więc warunek w JSX dałby błąd hydratacji albo mignięcie ikony.

Dodatkowo `color-scheme: dark` na `html.dark` sprawia, że natywne kontrolki (scrollbar, `select`)
też są ciemne. `disableTransitionOnChange` wyłącza animacje kolorów na moment przełączenia,
żeby strona nie „przelewała się” przez pół sekundy.

## 5. Wspólny nagłówek
Nawigacja była kopiowana na każdej stronie. Teraz jest jeden `SiteHeader` w `layout.tsx`
(przyklejony, półprzezroczysty z `backdrop-blur`, mocna kreska w kolorze `--border`, jak na stronie domowej).
Spis treści analizy przykleja się pod nim (`top-14`), a sekcje mają `scroll-mt-28`, żeby kotwice
nie chowały nagłówków pod paskami.

## 6. Sprawdzenie
Zrzuty z Playwrighta w obu motywach (`colorScheme: "light" | "dark"`) oraz test przełącznika:
kliknięcie dodaje `.dark`, a po przeładowaniu wybór zostaje.

## 7. Ćwiczenia
1. Dodaj trzecią opcję „system” do przełącznika (`setTheme("system")`) i pokaż ją w menu.
2. Bloki kodu mają stały ciemny motyw (`github-dark`). Dodaj jasny (`github.css`) i przełączaj go
   przez `.dark` (podpowiedź: zaimportuj oba i ogranicz selektory).
3. Wynieś tokeny do wspólnego pakietu npm, z którego korzystają obie aplikacje.
