/**
 * Sending a chat message to the AI. When the AI cannot be reached, the server
 * takes the message back (503 AI_UNAVAILABLE) instead of answering with the
 * built-in assistant; the chat then waits and sends it again, showing the
 * Dean what it is doing, until the AI answers or the wait runs out.
 * Shared by the AI Assistant page and the side panel.
 */

/** Waits between attempts, in seconds; the last one repeats. */
export const RETRY_DELAYS_SEC = [5, 10, 20, 30];
/** How long the chat keeps trying before it gives the message back. */
export const MAX_WAIT_MS = 5 * 60_000;

export interface WaitingForAi {
  /** The attempt that comes next (2 for the first retry). */
  attempt: number;
  /** When that attempt is sent (epoch ms). */
  retryAt: number;
}

export interface SendOptions {
  /** Called with the wait before each retry, and with null when an attempt starts. */
  onWaiting?: (waiting: WaitingForAi | null) => void;
  /** For tests: replaces the real wait. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

interface ErrorBody {
  error?: { code?: string; message?: string };
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function sendChatTurn<T>(body: unknown, fallbackMessage: string, options: SendOptions = {}): Promise<T> {
  const sleep = options.sleep ?? realSleep;
  const now = options.now ?? Date.now;
  const started = now();
  for (let attempt = 1; ; attempt += 1) {
    const res = await fetch("/api/v1/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as T & ErrorBody;
    if (res.ok) return json;

    const delayMs = (RETRY_DELAYS_SEC[Math.min(attempt - 1, RETRY_DELAYS_SEC.length - 1)] ?? 30) * 1000;
    const unavailable = res.status === 503 && json.error?.code === "AI_UNAVAILABLE";
    if (!unavailable || now() + delayMs - started > MAX_WAIT_MS) {
      options.onWaiting?.(null);
      throw new Error(
        unavailable
          ? "The AI could not be reached for several minutes, so the message was not sent. It is back in the message box; please send it again later."
          : (json.error?.message ?? fallbackMessage),
      );
    }
    options.onWaiting?.({ attempt: attempt + 1, retryAt: now() + delayMs });
    await sleep(delayMs);
    options.onWaiting?.(null);
  }
}

/** What the chat shows while a reply is on its way. */
export interface PendingStatus {
  label: string;
  detail?: string;
}

// Describe the requested topic, without claiming that a backend tool is running.
function topicLabel(prompt: string): string {
  if (/\b(rules?|directives?|constraints?|patakaran|panuntunan)\b/i.test(prompt)) {
    return "Reading the rules";
  }
  if (/\b(faculty|teacher|instructor|professor|teaching load)\b/i.test(prompt)) {
    return "Preparing a response about faculty";
  }
  if (/\b(room|rooms|laboratory|laboratories|facility|facilities)\b/i.test(prompt)) {
    return "Preparing a response about facilities";
  }
  if (/\b(schedule|schedules|scheduling|conflict|conflicts|unscheduled|timetable|time slots?)\b/i.test(prompt)) {
    return "Preparing a response about the schedule";
  }
  return "Preparing a reply";
}

export function pendingStatus(
  prompt: string,
  elapsedMs: number,
  waiting: WaitingForAi | null,
  now: number,
): PendingStatus {
  if (waiting) {
    const secs = Math.ceil((waiting.retryAt - now) / 1000);
    return {
      label: "The AI is busy right now",
      detail: secs > 0 ? `Trying again in ${secs}s (attempt ${waiting.attempt})` : `Trying again (attempt ${waiting.attempt})`,
    };
  }
  const label = topicLabel(prompt);
  const secs = Math.floor(elapsedMs / 1000);
  if (secs < 5) return { label };
  if (secs < 30) return { label, detail: `${secs}s` };
  return { label, detail: `${secs}s · longer requests can take a minute or two` };
}
