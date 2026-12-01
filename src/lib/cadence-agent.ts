import type { Message } from "./cadence";

export type AgentRequest = {
  message: string;
  history: Array<Pick<Message, "role" | "content">>;
  memory: string[];
  model: string;
  appContext: Record<string, unknown>;
};
export type AgentAction = { type: string; payload?: unknown };
export type AgentResponse = { reply: string; actions?: AgentAction[] };

export async function askAgent(request: AgentRequest): Promise<AgentResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch("/api/cadence/agent", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(request),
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
    const result: AgentResponse = { reply: body.reply };
    if ("actions" in body && Array.isArray(body.actions)) {
      result.actions = body.actions.filter(
        (action): action is AgentAction =>
          typeof action === "object" &&
          action !== null &&
          "type" in action &&
          typeof action.type === "string",
      );
    }
    return result;
  } finally {
    clearTimeout(timeout);
  }
}
