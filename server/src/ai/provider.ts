export type AiProvider = {
  generatePlan(input: Record<string, unknown>): Promise<Record<string, unknown>>;
};

export const mockAiProvider: AiProvider = {
  async generatePlan(input) {
    return {
      provider: "mock",
      model: "deterministic-template",
      inputHash: Bun.hash(JSON.stringify(input)).toString(),
    };
  },
};

export function getAiProvider(): AiProvider {
  if (process.env.AI_PROVIDER === "openai" && process.env.OPENAI_API_KEY) {
    return {
      async generatePlan(input) {
        const response = await fetch("https://api.openai.com/v1/responses", {
          method: "POST",
          headers: {
            authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model: process.env.OPENAI_MODEL_PLANS ?? "gpt-4.1-mini",
            input: [
              {
                role: "system",
                content:
                  "Return compact JSON only. You are drafting safe Bangladesh-local health plan notes. Deterministic safety rules will validate after you.",
              },
              {
                role: "user",
                content: JSON.stringify(input),
              },
            ],
            text: {
              format: {
                type: "json_schema",
                name: "plan_draft",
                schema: {
                  type: "object",
                  additionalProperties: true,
                  properties: {
                    note: { type: "string" },
                    cautions: { type: "array", items: { type: "string" } },
                  },
                  required: ["note", "cautions"],
                },
              },
            },
          }),
        });
        if (!response.ok) {
          throw new Error(`OpenAI provider failed: ${response.status}`);
        }
        const json = (await response.json()) as { output_text?: string };
        if (json.output_text) return JSON.parse(json.output_text) as Record<string, unknown>;
        return { provider: "openai", raw: json };
      },
    };
  }
  return mockAiProvider;
}
