// Migracje bazy uruchamiane automatycznie w buildzie Vercela (zob. docs/case-study-03-migrations.md).
//
// Bezpieczeństwo:
// - Drizzle zapisuje wykonane migracje w tabeli drizzle.__drizzle_migrations,
//   więc ponowne uruchomienie niczego nie powtarza (idempotencja).
// - Domyślnie migrujemy TYLKO build produkcyjny (VERCEL_ENV=production, czyli main).
//   Preview z niezmergowanej gałęzi nie może zmieniać schematu współdzielonej bazy.
// - Błąd migracji przerywa build, więc nowy kod nie trafi na produkcję z nieaktualnym schematem.
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

const env = process.env.VERCEL_ENV; // production | preview | development | undefined (lokalnie)
const forced = process.env.MIGRATE_ON_BUILD === "1";

if (env !== "production" && !forced) {
  console.log(`[migrate] pomijam (VERCEL_ENV=${env ?? "brak"}). Ustaw MIGRATE_ON_BUILD=1, aby wymusić.`);
  process.exit(0);
}

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] brak DATABASE_URL: podłącz Neon w Vercel → Storage.");
  process.exit(1);
}

const started = Date.now();
await migrate(drizzle({ client: neon(url) }), { migrationsFolder: "drizzle" });
console.log(`[migrate] OK w ${Date.now() - started} ms`);
