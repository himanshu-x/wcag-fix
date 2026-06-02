/* ═══════════════════════════════════════════════════
   AI Provider — OpenAI-compatible API client
   Supports: OpenAI, Ollama, LM Studio, Groq, etc.
   ═══════════════════════════════════════════════════ */

export const PRESETS = {
  openai:   { name: "OpenAI",          baseUrl: "https://api.openai.com/v1",       models: ["gpt-4o-mini", "gpt-4o", "gpt-4-turbo"], needsKey: true },
  ollama:   { name: "Ollama (Local)",   baseUrl: "http://localhost:11434/v1",       models: ["llama3.1", "codellama", "qwen2.5-coder", "mistral"], needsKey: false },
  lmstudio: { name: "LM Studio",       baseUrl: "http://localhost:1234/v1",        models: ["loaded-model"], needsKey: false },
  groq:     { name: "Groq",            baseUrl: "https://api.groq.com/openai/v1",  models: ["llama-3.1-70b-versatile", "mixtral-8x7b-32768"], needsKey: true },
  custom:   { name: "Custom",          baseUrl: "",                                models: [], needsKey: true },
};

/**
 * Call any OpenAI-compatible chat completion API.
 */
export async function callAI(config, messages, options = {}) {
  const { signal, temperature = 0.1 } = options;

  if (!config.baseUrl || !config.model) {
    throw new Error("AI not configured: missing baseUrl or model");
  }

  const url = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;

  const res = await fetch(url, {
    method: "POST",
    signal,
    headers: {
      "Content-Type": "application/json",
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    },
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature,
      max_tokens: 4096,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${body ? `: ${body.slice(0, 200)}` : ""}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty response from AI");
  return content;
}
