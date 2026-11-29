# Case study #3: migracje bazy bez terminala

> Stan na 2026-11-29, gałąź `feat/migrate-on-deploy`.

## Problem
Schemat bazy jest w kodzie (`src/db/schema.ts` → `drizzle/*.sql`), ale ktoś musi go „wgrać”
do Neona. `npm run db:migrate` wymaga terminala, a cała praca idzie przez panele webowe.

## Rozwiązanie: migracja jako krok buildu
```json
"build": "node scripts/migrate.mjs && next build"
```
Vercel i tak uruchamia `npm run build`, więc w panelu nic nie trzeba zmieniać.

`scripts/migrate.mjs`:
1. **Działa tylko na produkcji** (`VERCEL_ENV=production`, czyli deploy z `main`).
   Preview to kod z niezmergowanej gałęzi. Gdyby migrował wspólną bazę, PR, który
   ostatecznie odrzucisz, zdążyłby już zmienić schemat produkcji.
2. **Idempotencja:** `migrate()` z Drizzle zapisuje wykonane pliki w tabeli
   `drizzle.__drizzle_migrations` i przy kolejnym buildzie wykonuje tylko nowe.
3. **Fail fast:** błąd migracji przerywa build. Vercel zostawia wtedy poprzednią wersję
   aplikacji, zamiast wypuścić nowy kod na stary schemat.

## Trade-offy (co warto wiedzieć)
- **Kolejność:** schemat zmienia się przed przełączeniem ruchu na nowy kod, więc przez
  chwilę *stary* kod działa na *nowym* schemacie. Dlatego migracje muszą być
  **wstecznie kompatybilne**: dodajesz kolumnę jako nullable, a usuwasz ją dopiero
  w kolejnym wydaniu. Hasło: *expand / contract migrations*.
- **Preview bez migracji:** jeśli PR zmienia schemat, jego preview go nie zobaczy.
  Docelowo: osobna gałąź bazy Neon dla każdego preview (integracja Neon to wspiera),
  a wtedy można bezpiecznie ustawić `MIGRATE_ON_BUILD=1` dla środowiska Preview.
- **Skala:** przy wielu instancjach migracje w buildzie są OK, bo build jest jeden.
  Migracje przy *starcie* aplikacji byłyby wyścigiem wielu instancji.

## Jak samemu
1. `npm i drizzle-orm @neondatabase/serverless`
2. Skrypt z `migrate(drizzle({ client: neon(url) }), { migrationsFolder: "drizzle" })`.
3. Strażnik środowiska (`VERCEL_ENV`) + flaga awaryjna (`MIGRATE_ON_BUILD=1`).
4. Podpięcie przed `next build` w `package.json`.
5. Nowa zmiana schematu: edytujesz `schema.ts` → `npm run db:generate` (albo poproś mnie)
   → commit pliku SQL → merge do `main` → Vercel migruje sam.
