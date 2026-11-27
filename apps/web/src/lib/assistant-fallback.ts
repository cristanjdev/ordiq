/**
 * Replies from ORDIQ's built-in assistant after the AI provider failed. The
 * Dean can ask such a reply again once the provider is back. Shared by the
 * server (which allows the retry) and the chat screens (which offer it).
 */

/** Appended to every reply the built-in assistant gives because the provider failed. */
export const PROVIDER_FALLBACK_NOTE =
  "\n\n(The AI provider could not be reached, so this answer comes from ORDIQ's built-in assistant.)";

/**
 * Cards from tools that create something (a directive, a generation run, a
 * change proposal). A reply that carries one is not offered again, so asking
 * again never repeats the action.
 */
const ACTION_PART_KINDS = new Set(["directive_card", "run_progress", "proposal_card"]);

interface ReplyLike {
  role: string;
  content: string;
  parts?: unknown[];
}

function partKind(part: unknown): string | undefined {
  return typeof part === "object" && part !== null && "kind" in part
    ? String((part as { kind: unknown }).kind)
    : undefined;
}

/** True for a built-in fallback reply that can safely be asked again. */
export function canAskAgain(reply: ReplyLike): boolean {
  return (
    reply.role === "assistant" &&
    reply.content.includes(PROVIDER_FALLBACK_NOTE.trim()) &&
    !(reply.parts ?? []).some((p) => ACTION_PART_KINDS.has(partKind(p) ?? ""))
  );
}

/** The reply without the fallback note, so the AI is not misled by an earlier outage. */
export function withoutFallbackNote(content: string): string {
  return content.replace(PROVIDER_FALLBACK_NOTE, "").replace(PROVIDER_FALLBACK_NOTE.trim(), "").trimEnd();
}
