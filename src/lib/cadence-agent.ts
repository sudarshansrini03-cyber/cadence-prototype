import type { Message } from "./cadence";

export type AgentRequest = {
  message: string;
  image?: string | null;
  images?: string[];
  history: Array<Pick<Message, "role" | "content"> & Pick<Message, "image" | "images">>;
  memory: string[];
  model: string;
  appContext: Record<string, unknown>;
};
export type AgentAction = { type: string; payload?: unknown };
export type AgentResponse = {
  reply: string;
  actions?: AgentAction[];
  model?: string;
  switchedModel?: string;
};

export async function askAgent(request: AgentRequest): Promise<AgentResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const response = await fetch("/api/cadence/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({
        ...request,
        image: request.image ?? request.images?.[0] ?? null,
        images: request.images?.length ? request.images : request.image ? [request.image] : [],
      }),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Agent unavailable");
    const body: unknown = await response.json();
    if (
      typeof body !== "object" ||
      body === null ||
      !("reply" in body) ||
      typeof body.reply !== "string" ||
      !body.reply.trim()
    )
      throw new Error("Invalid agent response");
    const result = body as AgentResponse;
    const actions = "actions" in body && Array.isArray(body.actions) ? body.actions : [];
    return {
      reply: result.reply,
      model: typeof result.model === "string" ? result.model : undefined,
      switchedModel:
        typeof result.switchedModel === "string" ? result.switchedModel : undefined,
      actions: actions.filter(
        (action): action is AgentAction =>
          typeof action === "object" &&
          action !== null &&
          "type" in action &&
          typeof action.type === "string",
      ),
    };
  } finally {
    clearTimeout(timeout);
  }
}
