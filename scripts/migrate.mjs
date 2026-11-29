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
const sql = neon(url);
await migrate(drizzle({ client: sql }), { migrationsFolder: "drizzle" });
console.log(`[migrate] OK w ${Date.now() - started} ms`);

// Analizy sprzed kont → konto admina (ADMIN_EMAIL), jeśli admin już istnieje i potwierdził email.
// Gdy jeszcze go nie ma, zrobi to hook afterEmailVerification w src/lib/auth.ts po potwierdzeniu.
// Idempotentne: przypisujemy tylko "sieroty" (analizy bez właściciela, odpowiedzi bez user_id).
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
if (adminEmail) {
  const [admin] = await sql`SELECT id FROM users WHERE email = ${adminEmail} AND email_verified LIMIT 1`;
  if (admin) {
    const linked = await sql`
      INSERT INTO user_analyses (user_id, analysis_id, created_at)
      SELECT ${admin.id}, a.id, a.created_at FROM analyses a
      WHERE NOT EXISTS (SELECT 1 FROM user_analyses ua WHERE ua.analysis_id = a.id)
      ON CONFLICT DO NOTHING
      RETURNING analysis_id`;
    const attempts = await sql`UPDATE answer_attempts SET user_id = ${admin.id} WHERE user_id IS NULL RETURNING id`;
    console.log(`[migrate] admin: przypisano ${linked.length} analiz i ${attempts.length} odpowiedzi`);
  } else {
    console.log("[migrate] admin: brak potwierdzonego konta ADMIN_EMAIL, przypisanie nastąpi po weryfikacji emaila");
  }
}
