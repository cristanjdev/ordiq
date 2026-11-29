import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_WAIT_MS, pendingStatus, sendChatTurn, type WaitingForAi } from "./assistant-send";

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
const unavailable = () => reply(503, { error: { code: "AI_UNAVAILABLE", message: "The AI could not be reached." } });

describe("sending a chat message", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("waits and sends again while the AI cannot be reached, then returns the answer", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(unavailable())
      .mockResolvedValueOnce(reply(200, { conversationId: "c1" }));
    vi.stubGlobal("fetch", fetchMock);
    let clock = 0;
    const waits: (WaitingForAi | null)[] = [];
    const result = await sendChatTurn<{ conversationId: string }>({ prompt: "Hi" }, "failed", {
      onWaiting: (w) => waits.push(w),
      sleep: async (ms) => {
        clock += ms;
      },
      now: () => clock,
    });
    expect(result.conversationId).toBe("c1");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(waits.filter(Boolean)).toEqual([
      { attempt: 2, retryAt: 5_000 },
      { attempt: 3, retryAt: 15_000 },
    ]);
  });

  it("gives the message back after the longest wait", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => unavailable()));
    let clock = 0;
    await expect(
      sendChatTurn({ prompt: "Hi" }, "failed", {
        sleep: async (ms) => {
          clock += ms;
        },
        now: () => clock,
      }),
    ).rejects.toThrow(/several minutes/);
    expect(clock).toBeLessThanOrEqual(MAX_WAIT_MS);
  });

  it("does not retry other errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(400, { error: { code: "VALIDATION_ERROR", message: "Bad" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(sendChatTurn({}, "failed")).rejects.toThrow("Bad");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("the status while a reply is on its way", () => {
  it("names the topic, then the time taken, then the retry countdown", () => {
    expect(pendingStatus("Add these rules", 1_000, null, 0)).toEqual({ label: "Reading the rules" });
    expect(pendingStatus("Who teaches?", 12_000, null, 0).detail).toBe("12s");
    expect(pendingStatus("Hi", 40_000, null, 0).detail).toMatch(/longer requests/);
    expect(pendingStatus("Hi", 9_000, { attempt: 2, retryAt: 7_000 }, 3_000)).toEqual({
      label: "The AI is busy right now",
      detail: "Trying again in 4s (attempt 2)",
    });
  });
});
