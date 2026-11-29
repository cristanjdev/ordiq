import { MockLanguageModelV4 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canAskAgain, PROVIDER_FALLBACK_NOTE, withoutFallbackNote } from "@/lib/assistant-fallback";
import { setAuditSinkForTests } from "../../platform/audit";
import { generateSmallFixture, loadFixtureIntoStore } from "../fixtures/fixture.generator";
import { getMasterDataState, resetMasterDataState } from "../master-data/master-data.store";
import { revertConversation, runAiAssistantTurn, SYSTEM_PROMPT_V1 } from "./ai-orchestrator";
import { runLiveAssistantTurn } from "./live-assistant";
import { DEFAULT_LLM_MODELS, type LlmConfig, providerOptionsFor, resolveLlmConfig } from "./llm-provider";
import { clearCapturedLlmEgressPayloads, getCapturedLlmEgressPayloads } from "./privacy-gateway";

const TERM = "AY2026-2027-S1";

const usage = {
  inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 20, text: 20, reasoning: undefined },
};

const LIVE_CONFIG: LlmConfig = {
  provider: "openai",
  model: "mock-model",
  live: true,
  apiKey: "test",
};

function withEnv(vars: Record<string, string | undefined>, run: () => void): void {
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
  try {
    run();
  } finally {
    vi.unstubAllEnvs();
  }
}

describe("LLM provider configuration", () => {
  it("stays offline without a usable key or under the test runner", () => {
    withEnv({ LLM_LIVE_TESTS: "1", LLM_PROVIDER: "openai", LLM_API_KEY: "sk-placeholder-dev-key" }, () => {
      const config = resolveLlmConfig();
      expect(config.live).toBe(false);
      expect(config.offlineReason).toMatch(/LLM_API_KEY/);
    });
    withEnv({ LLM_LIVE_TESTS: undefined, LLM_PROVIDER: "anthropic", LLM_API_KEY: "sk-ant-real" }, () => {
      expect(resolveLlmConfig().live).toBe(false);
    });
    withEnv({ LLM_LIVE_TESTS: "1", LLM_PROVIDER: "offline", LLM_API_KEY: "sk-real" }, () => {
      expect(resolveLlmConfig().live).toBe(false);
    });
  });

  it("goes live with a key, and Ollama needs none", () => {
    withEnv(
      { LLM_LIVE_TESTS: "1", LLM_PROVIDER: "anthropic", LLM_MODEL: undefined, LLM_API_KEY: "sk-ant-real" },
      () => {
        const config = resolveLlmConfig();
        expect(config).toMatchObject({ live: true, provider: "anthropic", model: DEFAULT_LLM_MODELS.anthropic });
      },
    );
    withEnv({ LLM_LIVE_TESTS: "1", LLM_PROVIDER: "ollama", LLM_API_KEY: undefined, LLM_MODEL: "llama3.2" }, () => {
      expect(resolveLlmConfig()).toMatchObject({ live: true, provider: "ollama", model: "llama3.2" });
    });
  });

  it("does not reuse a model id configured for a different provider", () => {
    withEnv({ LLM_LIVE_TESTS: "1", LLM_PROVIDER: "openai", LLM_MODEL: "gpt-x", LLM_API_KEY: "sk-real" }, () => {
      expect(resolveLlmConfig("anthropic").model).toBe(DEFAULT_LLM_MODELS.anthropic);
      expect(resolveLlmConfig("openai").model).toBe("gpt-x");
    });
  });
});

describe("live assistant turn (mock provider)", () => {
  beforeEach(async () => {
    resetMasterDataState();
    clearCapturedLlmEgressPayloads();
    setAuditSinkForTests({
      write: async (input) => ({ ...input, id: crypto.randomUUID(), createdAt: new Date() }),
    });
    await loadFixtureIntoStore(generateSmallFixture(), { actor: "dean" });
  });

  afterEach(() => {
    setAuditSinkForTests(null);
  });

  it("asks Gemini for light thinking and retries once after a timeout", async () => {
    const seenOptions: unknown[] = [];
    let calls = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        calls += 1;
        seenOptions.push(options.providerOptions);
        if (calls === 1) {
          const timeout = new Error("The operation timed out.");
          timeout.name = "TimeoutError";
          throw timeout;
        }
        return {
          content: [{ type: "text", text: "Good day, Dean." }],
          finishReason: { unified: "stop", raw: undefined },
          usage,
          warnings: [],
        };
      },
    });

    const result = await runLiveAssistantTurn({
      config: { provider: "gemini", model: "gemini-3.5-flash", live: true, apiKey: "test" },
      systemPrompt: SYSTEM_PROMPT_V1,
      history: [
        {
          id: "u1",
          conversationId: "c1",
          role: "user" as const,
          content: "hi",
          parts: [],
          createdAt: new Date().toISOString(),
        },
      ],
      termCode: TERM,
      actor: "dean",
      languageModel: model,
    });

    expect(calls).toBe(2);
    expect(result.text).toBe("Good day, Dean.");
    expect(seenOptions[1]).toMatchObject({ google: { thinkingConfig: { thinkingLevel: "low" } } });
    expect(providerOptionsFor({ provider: "gemini", model: "gemini-2.5-flash", live: true })).toEqual({
      google: { thinkingConfig: { thinkingBudget: 1024 } },
    });
    expect(providerOptionsFor(LIVE_CONFIG)).toBeUndefined();
  });

  it("runs the tool loop with only pseudonymized text leaving ORDIQ and restores names in the reply", async () => {
    const state = getMasterDataState();
    const faculty = Array.from(state.faculty.values());
    const target = faculty[0];
    if (!target) throw new Error("fixture has no faculty");

    let step = 0;
    const model = new MockLanguageModelV4({
      doGenerate: async () => {
        step += 1;
        if (step === 1) {
          return {
            content: [
              {
                type: "tool-call",
                toolCallId: "call-1",
                toolName: "get_faculty_load",
                input: JSON.stringify({ facultyCode: target.alias }),
              },
            ],
            finishReason: { unified: "tool-calls", raw: undefined },
            usage,
            warnings: [],
          };
        }
        return {
          content: [{ type: "text", text: `${target.alias} carries a normal load this term.` }],
          finishReason: { unified: "stop", raw: undefined },
          usage,
          warnings: [],
        };
      },
    });

    const history = [
      {
        id: "u1",
        conversationId: "c1",
        role: "user" as const,
        content: `What is the teaching load of ${target.name}? Contact: someone@mseuf.edu.ph`,
        parts: [],
        createdAt: new Date().toISOString(),
      },
    ];

    const result = await runLiveAssistantTurn({
      config: LIVE_CONFIG,
      systemPrompt: SYSTEM_PROMPT_V1,
      history,
      termCode: TERM,
      actor: "dean",
      languageModel: model,
    });

    // The model's alias argument was resolved to the real faculty code.
    expect(result.toolCalls).toEqual([
      { toolName: "get_faculty_load", args: { facultyCode: target.code, termCode: TERM } },
    ]);
    expect(result.toolResults[0]?.structuredPart.kind).toBe("chart_card");

    // Both provider calls (before and after the tool result) are name-free.
    expect(model.doGenerateCalls).toHaveLength(2);
    for (const call of model.doGenerateCalls) {
      const sent = JSON.stringify(call.prompt).toLowerCase();
      for (const fac of faculty) {
        expect(sent).not.toContain(fac.name.toLowerCase());
      }
      expect(sent).toContain(target.alias.toLowerCase());
      expect(sent).not.toContain("someone@mseuf.edu.ph");
    }
    expect(JSON.stringify(model.doGenerateCalls[1]?.prompt)).toContain("facultyLoads");

    // Every call was captured for the egress audit.
    expect(getCapturedLlmEgressPayloads()).toHaveLength(2);

    // The Dean sees the real name, not the alias.
    expect(result.text).toContain(target.name);
    expect(result.text).not.toMatch(/ALIAS-\d{3}/);

    // Real token usage is logged, without content.
    expect(result.tokensIn).toBe(200);
    expect(result.tokensOut).toBe(40);
    const logged = state.llmUsage.at(-1);
    expect(logged).toMatchObject({ provider: "openai", model: "mock-model", tokensIn: 200, tokensOut: 40 });
  });

  it("takes the message back instead of answering with the built-in assistant when the AI cannot be reached", async () => {
    vi.stubEnv("LLM_LIVE_TESTS", "1");
    vi.stubEnv("LLM_PROVIDER", "ollama");
    vi.stubEnv("LLM_MODEL", "unreachable");
    vi.stubEnv("LLM_BASE_URL", "http://127.0.0.1:9/v1");
    const before = getMasterDataState().conversations.size;
    try {
      await expect(
        runAiAssistantTurn({ termCode: TERM, prompt: "Is the data ready for generation?" }),
      ).rejects.toMatchObject({ code: "AI_UNAVAILABLE", statusCode: 503 });
      // No half conversation is left behind for the Dean to clean up.
      expect(getMasterDataState().conversations.size).toBe(before);
    } finally {
      vi.unstubAllEnvs();
    }
  }, 60_000);

  it("asks a fallback reply again, replacing it and its question with a fresh answer", async () => {
    // A fallback reply saved before the chat waited for the AI instead.
    const prompt = "Is the data ready for generation?";
    const first = await runAiAssistantTurn({ termCode: TERM, prompt });
    first.assistantMessage.content += PROVIDER_FALLBACK_NOTE;
    expect(canAskAgain(first.assistantMessage)).toBe(true);

    // The provider is back (here: the built-in assistant answers without the note).
    const again = await runAiAssistantTurn({
      termCode: TERM,
      conversationId: first.conversationId,
      prompt: "ignored",
      retryMessageId: first.assistantMessage.id,
    });
    const conv = getMasterDataState().conversations.get(first.conversationId);
    expect(conv?.messages.map((m) => [m.role, m.content === prompt])).toEqual([
      ["user", true],
      ["assistant", false],
    ]);
    expect(conv?.messages.map((m) => m.id)).not.toContain(first.assistantMessage.id);
    expect(again.assistantMessage.content).not.toContain("could not be reached");

    // Only the latest built-in fallback reply can be asked again.
    await expect(
      runAiAssistantTurn({
        termCode: TERM,
        conversationId: first.conversationId,
        prompt: "ignored",
        retryMessageId: again.assistantMessage.id,
      }),
    ).rejects.toMatchObject({ code: "RETRY_NOT_AVAILABLE", statusCode: 409 });
    expect(getMasterDataState().conversations.get(first.conversationId)?.messages).toHaveLength(2);
  }, 30_000);

  it("edits an earlier message: the chat goes back to before it and the new text is answered", async () => {
    const first = await runAiAssistantTurn({ termCode: TERM, prompt: "Is the data ready for generation?" });
    const conversationId = first.conversationId;
    const second = await runAiAssistantTurn({ termCode: TERM, conversationId, prompt: "How is room utilization?" });
    const conv = () => getMasterDataState().conversations.get(conversationId);
    expect(conv()?.messages).toHaveLength(4);

    // Editing the first message drops it and everything after it.
    const edited = await runAiAssistantTurn({
      termCode: TERM,
      conversationId,
      prompt: "Check conflicts in the current schedule",
      editMessageId: first.userMessage.id,
    });
    expect(conv()?.messages.map((m) => m.id)).toEqual([edited.userMessage.id, edited.assistantMessage.id]);
    expect(conv()?.messages[0]?.content).toBe("Check conflicts in the current schedule");
    // A conversation still named after its first message follows the edit.
    expect(conv()?.title).toBe("Check conflicts in the current schedule");

    // A removed message, a reply, or a message from nowhere cannot be edited.
    for (const editMessageId of [second.userMessage.id, edited.assistantMessage.id, "missing"]) {
      await expect(
        runAiAssistantTurn({ termCode: TERM, conversationId, prompt: "Hello", editMessageId }),
      ).rejects.toMatchObject({ code: "EDIT_NOT_AVAILABLE", statusCode: 409 });
    }
    expect(conv()?.messages).toHaveLength(2);
  });

  it("reverts to before a message without sending anything, handing its text back", async () => {
    const first = await runAiAssistantTurn({ termCode: TERM, prompt: "Is the data ready for generation?" });
    const conversationId = first.conversationId;
    const second = await runAiAssistantTurn({ termCode: TERM, conversationId, prompt: "How is room utilization?" });
    const conv = () => getMasterDataState().conversations.get(conversationId);

    const reverted = revertConversation(conversationId, second.userMessage.id);
    expect(reverted).toEqual({ conversationId, prompt: "How is room utilization?", removed: 2 });
    expect(conv()?.messages.map((m) => m.id)).toEqual([first.userMessage.id, first.assistantMessage.id]);

    // Reverting the first message empties the chat; the next message names it afresh.
    expect(revertConversation(conversationId, first.userMessage.id).removed).toBe(2);
    expect(conv()?.messages).toHaveLength(0);
    await runAiAssistantTurn({ termCode: TERM, conversationId, prompt: "Check conflicts in the current schedule" });
    expect(conv()?.title).toBe("Check conflicts in the current schedule");

    // Only one of the Dean's messages still in the chat can be reverted to.
    const reply = conv()?.messages[1]?.id ?? "";
    for (const messageId of [second.userMessage.id, reply, "missing"]) {
      expect(() => revertConversation(conversationId, messageId)).toThrow(
        expect.objectContaining({ code: "REVERT_NOT_AVAILABLE", statusCode: 409 }),
      );
    }
    expect(conv()?.messages).toHaveLength(2);
  });
});

describe("asking a fallback reply again", () => {
  const note = PROVIDER_FALLBACK_NOTE;

  it("is offered only for fallback replies that did not create anything", () => {
    expect(canAskAgain({ role: "assistant", content: `Summary.${note}`, parts: [] })).toBe(true);
    expect(canAskAgain({ role: "assistant", content: "Summary.", parts: [] })).toBe(false);
    expect(canAskAgain({ role: "user", content: `Summary.${note}` })).toBe(false);
    // A directive, a generation run or a proposal is never repeated.
    for (const kind of ["directive_card", "run_progress", "proposal_card"]) {
      expect(canAskAgain({ role: "assistant", content: `Done.${note}`, parts: [{ kind, title: "x" }] })).toBe(false);
    }
  });

  it("leaves the note out of what the AI sees", () => {
    expect(withoutFallbackNote(`Summary.${note}`)).toBe("Summary.");
    expect(withoutFallbackNote("Plain answer.")).toBe("Plain answer.");
  });
});
