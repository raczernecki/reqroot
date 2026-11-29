import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { LLMOutputError, type StructuredLLM, type StructuredRequest } from "./types";

/** Minimalny wycinek SDK, którego używamy: dzięki temu w testach podstawiamy atrapę. */
export type MessagesClient = Pick<Anthropic["messages"], "create">;

type Options = { provider: string; model: string; maxTokens: number; client: MessagesClient };

/**
 * Adapter dla każdego API zgodnego z Anthropic Messages (Anthropic, DeepSeek /anthropic, …).
 *
 * Dlaczego wymuszone wywołanie narzędzia, a nie `output_config.format` (structured outputs)?
 * DeepSeek z `output_config` obsługuje tylko `effort`, a format by po cichu zignorował.
 * Wymuszony tool_use z `input_schema` działa u obu dostawców. Gwarancję zgodności
 * ze schematem zapewniamy sami: walidacja Zodem i jedna próba naprawy.
 */
export class AnthropicCompatibleLLM implements StructuredLLM {
  readonly id: string;
  constructor(private readonly opts: Options) {
    this.id = `${opts.provider}:${opts.model}`;
  }

  async generate<T>(req: StructuredRequest<T>): Promise<T> {
    const tool: Anthropic.Tool = {
      name: req.toolName,
      description: req.toolDescription,
      input_schema: toInputSchema(req.schema),
    };
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: req.user }];

    // Maks. 2 próby: pierwsza + jedna naprawa z listą błędów walidacji.
    for (let attempt = 1; attempt <= 2; attempt++) {
      const res = await this.opts.client.create({
        model: this.opts.model,
        max_tokens: this.opts.maxTokens,
        system: req.system,
        messages,
        tools: [tool],
        // Gotcha (DeepSeek): tool_choice "tool" działa tylko bez trybu thinking, inaczej 400.
        // Nie polegamy na domyślnym trybie dostawcy: wyłączamy thinking jawnie.
        tool_choice: { type: "tool", name: req.toolName },
        thinking: { type: "disabled" },
      });

      if (res.stop_reason === "max_tokens") {
        throw new LLMOutputError(`Odpowiedź ucięta na limicie max_tokens (${this.opts.maxTokens})`);
      }
      const call = res.content.find((b): b is Anthropic.ToolUseBlock => b.type === "tool_use" && b.name === req.toolName);
      if (!call) throw new LLMOutputError("Model nie wywołał narzędzia z wynikiem");

      const parsed = req.schema.safeParse(call.input);
      if (parsed.success) return parsed.data;

      // Pętla naprawcza: oddajemy modelowi jego wynik + konkretne błędy.
      messages.push(
        { role: "assistant", content: res.content },
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: call.id,
              content: `Wynik nie przeszedł walidacji schematu. Popraw i wywołaj narzędzie ponownie.\n${z.prettifyError(parsed.error)}`,
            },
          ],
        },
      );
    }
    throw new LLMOutputError("Model dwukrotnie zwrócił dane niezgodne ze schematem");
  }
}

function toInputSchema(schema: z.ZodType): Anthropic.Tool.InputSchema {
  // Zod 4 ma natywny eksport do JSON Schema; `$schema` nie jest potrzebne w definicji narzędzia.
  const { $schema: _ignored, ...json } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _ignored;
  return json as Anthropic.Tool.InputSchema;
}
