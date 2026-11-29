# Case study #11: upload CV

> Stan na 2026-11-29, gałąź `claude/project-thread-soafc8`.
> Poprzedni etap: [case study #10](case-study-10-isolation.md) (separacja analiz).

## 1. Cel
Każdy użytkownik może wgrać jedno CV (PDF lub DOCX), pobrać je, podmienić i usunąć. Tekst z CV wyciągamy
od razu, bo przyda się później do profilu kompetencji. Na tym etapie CV **nie trafia do żadnego modelu AI**.

## 2. Gdzie trzymać plik
| Opcja | Plusy | Minusy |
|---|---|---|
| **Postgres `bytea`** (wybrana) | zero nowych usług; usunięcie konta kasuje CV kaskadą; backup razem z bazą | baza puchnie; nie nadaje się do dużych plików |
| Vercel Blob / S3 / R2 | tanie przechowywanie dużych plików, CDN | druga usługa, dwa miejsca do sprzątania przy usuwaniu konta, trzeba pilnować prywatności URL-i |

Przy limicie 4 MB i jednym CV na osobę baza wystarczy. Kluczowy argument to RODO: **prawo do usunięcia danych**
(art. 17). `ON DELETE CASCADE` kasuje CV razem z kontem w jednej operacji, więc nie ma osieroconych plików w innej usłudze.
Gdy kiedyś dojdą duże pliki, wzorzec *Repository* (`cv-repo.ts`) pozwala podmienić magazyn bez ruszania reszty.

### Gotcha: limit 4,5 MB na Vercelu
Vercel Functions przyjmują ciało żądania do 4,5 MB. Większy plik dostaje 413 od platformy, zanim nasz kod
cokolwiek zobaczy. Dlatego limit to 4 MB (zapas na narzut multipart), a przeglądarka sprawdza rozmiar
przed wysyłką (wygoda, nie zabezpieczenie: serwer sprawdza jeszcze raz). Większe pliki wymagałyby
*direct upload* z przeglądarki prosto do Blob/S3 (podpisany URL).

### Gotcha: bytea i sterowniki
Drizzle nie ma typu `bytea`, więc jest `customType`. `neon-http` wysyła parametry w JSON-ie, więc sam koduje
Buffer jako tekst `\x<hex>`, a PGlite wysyła binarnie. Test sprawdza zapis i odczyt bajt w bajt (z zerami, 0xFF
i sekwencją `\x` w środku, czyli typowymi pułapkami kodowania).

## 3. Bezpieczeństwo uploadu
1. **Typ po magicznych bajtach** (`%PDF-`, `PK\x03\x04`), nie po rozszerzeniu ani `Content-Type`: oba podaje klient.
2. **Pobieranie z `Content-Disposition: attachment` + `X-Content-Type-Options: nosniff`**: przeglądarka nie wyrenderuje
   pliku w naszym originie, więc spreparowany „PDF” z HTML-em nie wykona skryptu (*stored XSS przez upload*).
3. **Nazwa pliku oczyszczona** z cudzysłowów i CR/LF: trafia do nagłówka HTTP (*header injection*).
   Polskie znaki działają dzięki `filename*=UTF-8''…` (RFC 5987).
4. **Brak API „CV po id”**: każda operacja bierze `userId` z sesji, więc nie ma identyfikatora do zgadywania (IDOR).
5. **`Cache-Control: private, no-store`** i **brak treści CV w logach**: to dane osobowe.
6. Rate limit 20 wgrań na godzinę (parsowanie PDF kosztuje CPU).

## 4. Wyciąganie tekstu
- PDF: `unpdf` (pdf.js przygotowany pod serverless, bez natywnych zależności).
  Gotcha: pdf.js „przejmuje” przekazany bufor (*transferable*), więc dajemy mu kopię.
- DOCX: `mammoth.extractRawText`.
- Skan bez warstwy tekstowej daje pusty tekst, więc mówimy wprost: „wyeksportuj PDF z tekstem”. OCR to osobny temat.

## 5. RODO: decyzja na później
CV to dane osobowe (często z adresem, telefonem, zdjęciem). Domyślny dostawca LLM (DeepSeek) przetwarza dane w Chinach,
a dla Chin nie ma decyzji Komisji Europejskiej o adekwatności ochrony. Wysłanie tam CV wymagałoby podstawy prawnej
(np. wyraźnej zgody) i oceny ryzyka. Dlatego teraz CV jest tylko przechowywane. Gdy zbudujemy profil z CV, do wyboru będą:
- dostawca z umową powierzenia (DPA) i przetwarzaniem w UE/EOG albo w kraju z SCC;
- anonimizacja przed wysłaniem (usunięcie danych kontaktowych, zostawienie samych kompetencji);
- wyraźna, osobna zgoda użytkownika przy pierwszym użyciu.

Hasła: *GDPR art. 17 (right to erasure)*, *art. 44+ (international transfers)*, *data minimization*, *DPA / SCC*.

## 6. Testy
- `cv.test.ts`: rozpoznawanie typu, czyszczenie nazwy, PDF generowany w teście (bez plików-fixture) → tekst,
  odrzucenie podróbki, pustego pliku i PDF-a bez tekstu.
- `cv-repo.test.ts` (PGlite): bytea w obie strony, upsert (jedno CV), izolacja, kaskadowe usunięcie z kontem.

## 7. Jak to zrobić samemu
1. Tabela z `bytea` (`customType`) i kluczem głównym `user_id` → jedno CV na konto, upsert `onConflictDoUpdate`.
2. Route handler: `await req.formData()`, `file.arrayBuffer()`, walidacja magicznych bajtów, parsowanie, zapis.
3. `GET` oddaje plik z `attachment` + `nosniff`, `DELETE` kasuje.
4. Strona `/profil`: Server Component czyta metadane (bez kolumny `data`!), klient wysyła `FormData` i woła `router.refresh()`.
