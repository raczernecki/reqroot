import type { z } from "zod";

/**
 * Port (w sensie architektury heksagonalnej): reszta aplikacji zna tylko ten interfejs,
 * nie wie, który dostawca stoi za nim. Zmiana dostawcy = zmiana konfiguracji, nie kodu.
 */
export interface StructuredLLM {
  /** Stabilny identyfikator "dostawca:model". Wchodzi do klucza cache. */
  readonly id: string;
  generate<T>(req: StructuredRequest<T>): Promise<T>;
}

export type StructuredRequest<T> = {
  system: string;
  user: string;
  schema: z.ZodType<T>;
  /** Nazwa "narzędzia", przez które model oddaje wynik. */
  toolName: string;
  toolDescription: string;
};

export class LLMOutputError extends Error {}
