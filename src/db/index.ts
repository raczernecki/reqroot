import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";
import { ConfigError } from "@/lib/errors";

// Leniwa inicjalizacja: `next build` importuje moduły bez sekretów,
// więc nie rzucamy błędu przy imporcie, tylko przy pierwszym użyciu.
let _db: ReturnType<typeof create> | null = null;

function create(url: string) {
  // neon-http: każde zapytanie to jedno żądanie HTTP. Nie ma puli połączeń,
  // którą serverless by "wyczerpał", ale nie ma też interaktywnych transakcji.
  return drizzle({ client: neon(url), schema });
}

export function db() {
  if (!_db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new ConfigError("brak zmiennej DATABASE_URL");
    _db = create(url);
  }
  return _db;
}

export { schema };
