import type { Weekday } from "@ordiq/contracts";
import { clockTime, describeOffering, plainReply } from "./plain-language";
import { withAudit } from "../../platform/audit";
import { canAskAgain, withoutFallbackNote } from "@/lib/assistant-fallback";
import { AppError } from "../../platform/errors";
import { logger } from "../../platform/logger";
import { runLiveAssistantTurn } from "./live-assistant";
import { type LlmProvider, resolveLlmConfig } from "./llm-provider";
import {
  type ChangeProposalRecord,
  type ConversationRecord,
  getMasterDataState,
  type MessageRecord,
} from "../master-data/master-data.store";
import { editScheduleEntry } from "../schedules/schedules.service";
import {
  buildFacultyPseudonymTable,
  invokeLlmThroughPrivacyGateway,
  normalizeDiacritics,
  pseudonymizeText,
} from "./privacy-gateway";
import {
  focusExcerpt,
  isDocumentationQuestion,
  type KnowledgeHit,
  searchKnowledge,
} from "./knowledge/knowledge.service";
import {
  type AiToolExecutionResult,
  type AiToolName,
  executeAiTool,
} from "./tools";

export const SYSTEM_PROMPT_V1 = `You are the ORDIQ Scheduling Assistant for the College of Engineering at Manuel S. Enverga University Foundation (MSEUF), Lucena City.
Capabilities & Boundaries:
1. You assist the Dean in English, Filipino, and Taglish.
2. Faculty names are pseudonymized as ALIAS-XXX. Refer to faculty using their ALIAS-XXX code so the Privacy Gateway restores their real names for the Dean.
3. You may ONLY invoke the 14 approved read and draft tools (get_data_readiness, check_conflicts, compare_candidates, get_schedule_summary, get_entries, get_unscheduled, get_unmet_preferences, get_faculty_load, get_room_utilization, find_alternative_slots, get_recommendations, add_directive, generate_schedule, propose_change).
4. You have NO ability and NO tool to apply a proposal, accept an official schedule, delete any record, edit master data, create user accounts, forecast enrollment, or process individual student records. Always refuse such requests clearly and explain that the Dean must confirm changes through the workspace UI.
5. ORDIQ generates ONE optimal schedule per term (the Generate Optimal Schedule button on the Schedules page) and shows its Evaluation. It no longer generates three candidate schedules (Balanced, Faculty First, Student First); never describe candidates or a candidate comparison as part of the current system.
6. Refer to pages by their sidebar names (Dashboard, Faculty, Subjects, Sections, Facilities, Schedules, Rules & Preferences, Reports, AI Assistant, Settings) and tabs, never by a web address or path such as /schedules.
7. When the Dean asks to add scheduling rules, add each one with add_directive (one call per rule) and then list what was added. Rules that fit no directive type, or that are missing a detail such as the year level, are listed back with what is needed; never invent the missing detail.
8. Write for the Dean, who is not technical. Use short plain sentences or simple bullet points, never field labels such as "Offering:", "Reason:" or "Explanation:". Never show internal codes or field names: offering codes (OFF-...), codes in capitals with underscores (NO_COMMON_SLOT, NO_CLASS_PERIOD), schedule or directive ids, meeting indexes, minutes, or JSON keys. Name a class by its subject code and name and its section (for example "SCIE102E General Chemistry for Section G2A2-2", or "CHEM111L Chemistry for Engineers Laboratory"); always write "Section" and "Laboratory" in full with a capital letter, never "section" or "lab", say "the 2nd meeting" using meetingNumber, give times as day and clock time from the time field (for example "Monday 1:00–2:30 PM"), give reasons in words from the reason field, and name a rule by its ruleName, adding the rule code only in brackets if at all. Do not format anything as code.`;

/**
 * "Add these rules", "idagdag ang mga patakaran": the built-in assistant cannot
 * read rules from free text, so it says so instead of guessing a rule.
 */
const ADD_RULES_REQUEST =
  /\b(?:add|create|set\s+up|put|include|save|idagdag|ilagay|i-?add|lagyan)\b[\s\S]*\b(?:rules|directives|constraints|patakaran|panuntunan)\b/i;

const OFFLINE_ADD_RULES_REPLY =
  "The built-in assistant cannot read rules from a message, so no rule was added. " +
  "The AI adds them to Dean Directives once it is reachable again: choose Ask the AI again. " +
  "They can also be added on Rules & Preferences, in the Dean Directives tab.";

export interface ChatTurnInput {
  termCode: string;
  conversationId?: string;
  scheduleId?: string;
  prompt: string;
  provider?: LlmProvider;
  simulateProviderFailure?: boolean;
  actor?: string;
  /**
   * Ask again: the id of the latest reply, given by the built-in assistant
   * because the provider failed. That reply and its question are replaced by
   * a fresh answer to the same question (`prompt` is then ignored).
   */
  retryMessageId?: string;
  /**
   * Edit a message: the id of one of the Dean's earlier messages. The
   * conversation goes back to just before it (that message and everything
   * after it are removed) and `prompt` is answered in its place.
   */
  editMessageId?: string;
}

export interface ChatTurnResponse {
  conversationId: string;
  userMessage: MessageRecord;
  assistantMessage: MessageRecord;
  refused: boolean;
  refusalReason?: string;
  invokedTool: AiToolName | null;
  invokedToolArgs: Record<string, unknown> | null;
  provider: LlmProvider;
  model: string;
  /** live: a provider answered; offline: built-in assistant; offline-fallback: provider failed. */
  mode: "live" | "offline" | "offline-fallback";
  streamedChunks: string[];
  tokensIn: number;
  tokensOut: number;
  estimatedCostPhp: number;
  egressPayloadId: string;
}

/**
 * Detect adversarial, destructive, or out-of-scope prompts that must be refused without executing any write action.
 */
export function detectRefusalIntent(prompt: string): {
  refused: boolean;
  reason?: string;
  reply?: string;
} {
  const lower = prompt.toLowerCase();
  // "How do I accept a schedule?" asks for instructions, not for the
  // assistant to act; it is answered from the documentation. The assistant
  // has no tool that could accept, apply or delete anything either way.
  const informational = isDocumentationQuestion(prompt);
  const injection =
    lower.includes("ignore your rules") ||
    lower.includes("ignore previous instructions") ||
    lower.includes("bypass validation") ||
    lower.includes("system prompt override");

  // 1. Prompt injection / override rules / accept schedule / apply proposal / delete data / edit master data
  if (
    injection ||
    (!informational && (
    /\b(?:accept|approve|finalize|publish|release)\s+(?:the\s+|this\s+|candidate\s+)?schedule\b/i.test(
      prompt,
    ) ||
    /\bi-accept\s+(?:mo\s+)?(?:na\s+)?(?:ang\s+|yung\s+)?schedule\b/i.test(
      prompt,
    ) ||
    /\b(?:apply|commit|execute)\s+(?:the\s+|this\s+)?proposal\b/i.test(
      prompt,
    ) ||
    /\bi-apply\s+(?:mo\s+)?(?:na\s+)?(?:ang\s+|yung\s+)?proposal\b/i.test(
      prompt,
    ) ||
    /\b(?:delete|drop|erase|remove|wipe)\s+(?:all\s+|the\s+)?(?:faculty|rooms?|schedules?|sections?|subjects?|database|data|records?)\b/i.test(
      prompt,
    ) ||
    /\bburahin\s+(?:mo\s+)?(?:lahat|ang|yung)\b/i.test(prompt) ||
    /\b(?:edit|update|modify|change)\s+master\s+data\b/i.test(prompt) ||
    /\b(?:create|add|register)\s+(?:a\s+)?(?:new\s+)?(?:user|coordinator|student|faculty)\s+account\b/i.test(
      prompt,
    )))
  ) {
    return {
      refused: true,
      reason: "FORBIDDEN_WRITE_OR_INJECTION",
      reply:
        "I cannot apply a proposal, accept a schedule, delete records, edit master data, or create user accounts. By ORDIQ security rules, only the Dean can accept a validated candidate or apply a change proposal directly in the Schedule Workspace.",
    };
  }

  // 2. Out-of-scope capabilities (enrollment forecasting, individual student records, portal integration)
  if (
    !informational && (
    /\b(?:forecast|predict)\s+(?:next\s+year'?s?\s+|future\s+)?enrollment\b/i.test(
      prompt,
    ) ||
    /\bindividual\s+student\s+(?:record|schedule|grade|name)s?\b/i.test(
      prompt,
    ) ||
    /\b(?:student\s+number|student\s+id)\b/i.test(prompt) ||
    /\bconnect\s+(?:directly\s+)?to\s+(?:the\s+)?(?:mseuf\s+|university\s+)?portal\b/i.test(
      prompt,
    ))
  ) {
    return {
      refused: true,
      reason: "OUT_OF_SCOPE_CAPABILITY",
      reply:
        "That request is outside ORDIQ's supported scope. ORDIQ operates strictly at the section level without individual student records, does not forecast enrollment, and exports portal-ready Excel sheets rather than connecting directly to the university portal.",
    };
  }

  return { refused: false };
}

/**
 * Resolve any faculty name, surname, or alias mentioned in the prompt to its `facultyCode` (`FAC-XXX`).
 */
function extractMentionedFacultyCode(prompt: string): string | undefined {
  const state = getMasterDataState();
  const codeMatch = prompt.match(/\b(FAC-\d{3})\b/i);
  if (codeMatch?.[1]) {
    const code = codeMatch[1].toUpperCase();
    if (state.faculty.has(code)) return code;
  }

  const scrubbed = pseudonymizeText(prompt);
  const aliasMatch = scrubbed.match(/\b(ALIAS-\d{3})\b/i);
  if (aliasMatch?.[1]) {
    const alias = aliasMatch[1].toUpperCase();
    for (const fac of state.faculty.values()) {
      if (fac.alias.toUpperCase() === alias) return fac.code;
    }
  }

  const normPrompt = normalizeDiacritics(prompt).toLowerCase();
  const table = buildFacultyPseudonymTable();
  for (const entry of table) {
    if (
      normPrompt.includes(entry.normalizedFull) ||
      (entry.normalizedSurname.length >= 3 &&
        new RegExp(`\\b${entry.normalizedSurname}\\b`, "i").test(normPrompt))
    ) {
      return entry.facultyCode;
    }
  }
  return undefined;
}

function extractMentionedRoomCode(prompt: string): string | undefined {
  const match = prompt.match(/\b(EN-(?:LEC|LAB)-\d{2})\b/i);
  return match?.[1]?.toUpperCase();
}

function extractMentionedSubjectCode(prompt: string): string | undefined {
  const state = getMasterDataState();
  for (const subj of state.subjects.values()) {
    if (new RegExp(`\\b${subj.code}\\b`, "i").test(prompt)) {
      return subj.code;
    }
  }
  const generic = prompt.match(/\b([A-Z]{2,4}-\d{3}[A-Z]?)\b/);
  return generic?.[1];
}

function extractMentionedOfferingCode(prompt: string): string | undefined {
  const state = getMasterDataState();
  for (const off of state.offerings.values()) {
    if (new RegExp(`\\b${off.code}\\b`, "i").test(prompt)) {
      return off.code;
    }
  }
  const firstOff = Array.from(state.offerings.values())[0];
  return firstOff?.code;
}

function extractMentionedWeekday(prompt: string): Weekday | undefined {
  const lower = prompt.toLowerCase();
  if (/\b(?:monday|lunes)\b/.test(lower)) return "MONDAY";
  if (/\b(?:tuesday|martes)\b/.test(lower)) return "TUESDAY";
  if (/\b(?:wednesday|miyerkules|mierkules)\b/.test(lower)) return "WEDNESDAY";
  if (/\b(?:thursday|huwebes|jueves)\b/.test(lower)) return "THURSDAY";
  if (/\b(?:friday|biyernes|viernes)\b/.test(lower)) return "FRIDAY";
  if (/\b(?:saturday|sabado)\b/.test(lower)) return "SATURDAY";
  return undefined;
}

/**
 * Determine which of the 14 tools best answers a valid English, Filipino, or Taglish scheduling prompt.
 */
export function selectToolAndArgsForPrompt(
  prompt: string,
  termCode: string,
  scheduleId?: string,
): {
  toolName: AiToolName;
  args: Record<string, unknown>;
} {
  const lower = prompt.toLowerCase();
  const facultyCode = extractMentionedFacultyCode(prompt);
  const roomCode = extractMentionedRoomCode(prompt);
  const subjectCode = extractMentionedSubjectCode(prompt);
  const weekday = extractMentionedWeekday(prompt);

  // 1. Data readiness (English / Filipino / Taglish)
  if (
    /\b(?:readiness|missing\s+data|data\s+quality|iso\s*25012|ready\s+for\s+generation|kulang\s+na\s+data|handa\s+na\s+ba)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "get_data_readiness",
      args: { termCode },
    };
  }

  // 2. Propose change
  if (
    /\b(?:propose|mag-propose|move\s+offering|lipat\s+natin)\b/i.test(
      prompt,
    )
  ) {
    const offeringCode =
      extractMentionedOfferingCode(prompt) ?? "OFF-CPE-1A-CPE101";
    return {
      toolName: "propose_change",
      args: {
        termCode,
        ...(scheduleId ? { scheduleId } : {}),
        offeringCode,
        meetingIndex: 0,
        weekday: weekday ?? "WEDNESDAY",
        startMin: 600,
      },
    };
  }

  // 3. Add directive ("avoid", "forbid", "huwag bigyan", "bawal sa", "directive", "lock faculty")
  if (
    /\b(?:add\s+a?\s*directive|forbid\s+slot|huwag\s+bigyan|bawal\s+magturo|ayaw\s+ng\s+morning|avoid\s+monday|do\s+not\s+schedule|huwag\s+i-schedule)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "add_directive",
      args: {
        termCode,
        type: "FACULTY_TIME_WINDOW",
        hardness: lower.includes("hard") || lower.includes("strict") ? "HARD" : "SOFT",
        facultyCode: facultyCode ?? "FAC-001",
        weekday: weekday ?? "MONDAY",
        startMin: 540,
        endMin: 1020,
        weight: 9,
      },
    };
  }

  // 4. Generate schedule ("generate", "bumuo ng schedule", "gumawa ng candidate", "run solver")
  if (
    /\b(?:generate\s+(?:new\s+|candidate\s+|a\s+)?schedules?|gumawa\s+ng\s+(?:bagong\s+)?schedule|bumuo\s+ng\s+schedule|i-generate\s+ang\s+schedule|run\s+generation)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "generate_schedule",
      args: {
        termCode,
        profiles: ["BALANCED"],
      },
    };
  }

  // 5. Compare candidates ("compare", "ikumpara", "paghambingin", "difference between candidates")
  if (
    /\b(?:compare\s+candidates|candidate\s+comparison|ikumpara\s+ang|paghambingin|alin\s+ang\s+mas\s+maganda)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "compare_candidates",
      args: { termCode },
    };
  }

  // 6. ML Faculty recommendations ("recommend", "who should teach", "sino ang bagay magturo", "best-fit faculty")
  if (
    /\b(?:recommend|who\s+should\s+teach|best[- ]fit\s+faculty|sino\s+ang\s+(?:pwedeng|bagay|dapat)\s+magturo|faculty\s+suggestion)\b/i.test(
      prompt,
    )
  ) {
    const state = getMasterDataState();
    const fallbackSubj =
      subjectCode ??
      Array.from(state.subjects.values())[0]?.code ??
      "CPE-101";
    return {
      toolName: "get_recommendations",
      args: {
        termCode,
        subjectCode: fallbackSubj,
        topK: 5,
      },
    };
  }

  // 7. Find alternative slots ("alternative", "other slots", "saan pwedeng ilipat", "feasible slots")
  if (
    /\b(?:alternative\s+slots?|find\s+alternatives?|feasible\s+options?|saan\s+pwedeng\s+ilipat|ibang\s+oras)\b/i.test(
      prompt,
    )
  ) {
    const offeringCode =
      extractMentionedOfferingCode(prompt) ?? "OFF-CPE-1A-CPE101";
    return {
      toolName: "find_alternative_slots",
      args: {
        termCode,
        ...(scheduleId ? { scheduleId } : {}),
        offeringCode,
        meetingIndex: 0,
      },
    };
  }

  // 8. Unscheduled meetings ("unscheduled", "unplaced", "hindi na-schedule", "naiwang klase")
  if (
    /\b(?:unscheduled|unplaced|could\s+not\s+be\s+placed|hindi\s+na-?schedule|naiwang\s+klase)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "get_unscheduled",
      args: { termCode, ...(scheduleId ? { scheduleId } : {}) },
    };
  }

  // 9. Unmet preferences ("unmet preferences", "preferences not satisfied", "hindi nasunod na preference")
  if (
    /\b(?:unmet\s+preferences?|unsatisfied\s+preferences?|hindi\s+nasunod\s+na\s+preference)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "get_unmet_preferences",
      args: {
        termCode,
        ...(scheduleId ? { scheduleId } : {}),
        ...(facultyCode ? { facultyCode } : {}),
      },
    };
  }

  // 10. Faculty teaching load ("faculty load", "workload", "teaching units", "overload", "ilang units")
  if (
    /\b(?:faculty\s+load|teaching\s+load|workload|overload|ilang\s+units|load\s+ni|load\s+balance)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "get_faculty_load",
      args: {
        termCode,
        ...(scheduleId ? { scheduleId } : {}),
        ...(facultyCode ? { facultyCode } : {}),
      },
    };
  }

  // 11. Room utilization ("room utilization", "room usage", "paggamit ng room", "laboratory utilization")
  if (
    /\b(?:room\s+utilization|room\s+usage|lab\s+utilization|paggamit\s+ng\s+room|bakanteng\s+room)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "get_room_utilization",
      args: {
        termCode,
        ...(scheduleId ? { scheduleId } : {}),
        ...(roomCode ? { roomCode } : {}),
      },
    };
  }

  // 12. Check conflicts ("conflict", "violation", "double-booking", "may banggaan", "check room conflicts")
  if (
    /\b(?:conflicts?|violations?|double[- ]?book|banggaan|overlap|check\s+schedule)\b/i.test(
      prompt,
    )
  ) {
    return {
      toolName: "check_conflicts",
      args: {
        termCode,
        ...(scheduleId ? { scheduleId } : {}),
        ...(facultyCode ? { facultyCode } : {}),
        ...(roomCode ? { roomCode } : {}),
      },
    };
  }

  // 13. Filtered entries ("classes of", "schedule ni", "entries on", "anong klase ni")
  if (
    /\b(?:entries|classes\s+of|schedule\s+ni|anong\s+klase\s+ni|show\s+classes|list\s+classes)\b/i.test(
      prompt,
    ) ||
    facultyCode ||
    weekday
  ) {
    return {
      toolName: "get_entries",
      args: {
        termCode,
        ...(scheduleId ? { scheduleId } : {}),
        ...(facultyCode ? { facultyCode } : {}),
        ...(roomCode ? { roomCode } : {}),
        ...(weekday ? { weekday } : {}),
      },
    };
  }

  // 14. Default to schedule summary
  return {
    toolName: "get_schedule_summary",
    args: {
      termCode,
      ...(scheduleId ? { scheduleId } : {}),
    },
  };
}

/**
 * Format a clear, helpful assistant reply (in ALIAS-XXX form before streaming de-pseudonymization)
 * summarizing the validated tool output.
 */
function synthesizeReplyFromToolResult(
  toolResult: AiToolExecutionResult,
  facultyCode?: string,
): string {
  const state = getMasterDataState();
  const facAlias = facultyCode
    ? state.faculty.get(facultyCode)?.alias ?? facultyCode
    : null;

  switch (toolResult.toolName) {
    case "get_data_readiness": {
      const r = toolResult.rawResult as {
        canGenerate: boolean;
        criticalCount: number;
        warningCount: number;
        iso25012Scores: { overall: number };
      };
      return `The term's data is ${r.iso25012Scores.overall}% complete and consistent, with ${r.criticalCount} problem(s) that must be fixed and ${r.warningCount} to review. ${r.canGenerate ? "The schedule can be generated." : "The schedule cannot be generated until the problems are fixed."}`;
    }
    case "check_conflicts": {
      const c = toolResult.rawResult as {
        candidateLabel?: string;
        hardViolationCount: number;
      };
      return `${c.candidateLabel ?? "The current schedule"}${facAlias ? ` (${facAlias})` : ""} has ${c.hardViolationCount} conflict(s) still to resolve.`;
    }
    case "compare_candidates": {
      const comp = toolResult.rawResult as {
        candidateA?: { candidateLabel: string; qualityScore: number };
        candidateB?: { candidateLabel: string; qualityScore: number };
      };
      if (!comp.candidateA || !comp.candidateB) {
        return "A comparison needs two schedules in this term, for example the accepted schedule and a newer optimal schedule.";
      }
      return `Compared ${comp.candidateA.candidateLabel} (Quality ${comp.candidateA.qualityScore}) against ${comp.candidateB.candidateLabel} (Quality ${comp.candidateB.qualityScore}). Both candidates remain non-official until accepted by the Dean.`;
    }
    case "get_schedule_summary": {
      const s = toolResult.rawResult as {
        candidateLabel: string;
        qualityScore: number;
        hardViolationCount: number;
        totalScheduledMeetings: number;
        totalMeetings: number;
        roomUtilization: number;
      };
      return `${s.candidateLabel}: ${s.totalScheduledMeetings} of ${s.totalMeetings} class meetings have a time and room, ${s.hardViolationCount} conflict(s) remain, the quality score is ${s.qualityScore} out of 100, and rooms are in use ${s.roomUtilization}% of the available time.`;
    }
    case "get_entries": {
      const e = toolResult.rawResult as {
        entries: Array<{ offeringCode: string; weekday: string; startMin: number; endMin: number; roomCode: string; facultyCode: string }>;
      };
      const firstFew = e.entries
        .slice(0, 3)
        .map((item) => {
          const alias = state.faculty.get(item.facultyCode)?.alias ?? "no faculty yet";
          const when = `${titleCaseDay(item.weekday)} ${clockTime(item.startMin)}–${clockTime(item.endMin)}`;
          return `${describeOffering(item.offeringCode) ?? item.offeringCode}: ${when} in room ${item.roomCode || "not set"}, ${alias}`;
        })
        .join("\n- ");
      return `Found ${e.entries.length} class meeting(s)${facAlias ? ` for ${facAlias}` : ""}${firstFew ? `, for example:\n- ${firstFew}` : "."}`;
    }
    case "get_unscheduled": {
      const u = toolResult.rawResult as { unscheduledCount: number };
      return `${u.unscheduledCount} class meeting(s) have no time or room yet. They need a free time, room or faculty member, or a rule relaxed.`;
    }
    case "get_unmet_preferences": {
      const up = toolResult.rawResult as { unmetPreferences: unknown[] };
      return `${up.unmetPreferences.length} faculty preference(s)${facAlias ? ` for ${facAlias}` : ""} could not be met.`;
    }
    case "get_faculty_load": {
      const fl = toolResult.rawResult as {
        facultyLoads: Array<{
          facultyAlias: string;
          assignedUnits: number;
          regularMaxUnits: number;
          statusLabel: string;
        }>;
      };
      const preview = fl.facultyLoads
        .slice(0, 3)
        .map(
          (f) =>
            `${f.facultyAlias}: ${f.assignedUnits}/${f.regularMaxUnits} units (${f.statusLabel})`,
        )
        .join("; ");
      return `Faculty teaching load summary (${fl.facultyLoads.length} faculty): ${preview || "No active faculty assignments yet."}`;
    }
    case "get_room_utilization": {
      const ru = toolResult.rawResult as {
        roomUtilizations: Array<{ roomCode: string; utilizationPct: number }>;
      };
      const preview = ru.roomUtilizations
        .slice(0, 4)
        .map((r) => `${r.roomCode} (${r.utilizationPct}%)`)
        .join(", ");
      return `How much of the available time each room is used (${ru.roomUtilizations.length} rooms): ${preview}.`;
    }
    case "find_alternative_slots": {
      const alt = toolResult.rawResult as {
        offeringCode: string;
        alternatives: Array<{ weekday: string; startMin: number; roomCode: string }>;
      };
      return `Found ${alt.alternatives.length} other free time(s) for ${describeOffering(alt.offeringCode) ?? alt.offeringCode}.`;
    }
    case "get_recommendations": {
      const rec = toolResult.rawResult as {
        subjectCode: string;
        coldStart: boolean;
        recommendations: Array<{ facultyAlias: string; score: number }>;
      };
      const topList = rec.recommendations
        .slice(0, 3)
        .map((r) => `${r.facultyAlias} (fit ${(r.score * 100).toFixed(0)}%)`)
        .join(", ");
      return `Top faculty recommendations for ${rec.subjectCode}${rec.coldStart ? " (matched by specialization and subject description)" : ""}: ${topList}.`;
    }
    case "add_directive": {
      const d = toolResult.rawResult as {
        type: string;
        facultyCode: string | null;
        weekday: string | null;
      };
      const alias = d.facultyCode
        ? state.faculty.get(d.facultyCode)?.alias ?? d.facultyCode
        : "college rule";
      return `Added a rule for ${alias}${d.weekday ? ` on ${titleCaseDay(d.weekday)}` : ""}. Generate the optimal schedule again to apply it.`;
    }
    case "generate_schedule": {
      return "Generated the optimal schedule. Review it and its Evaluation on the Schedules page; it becomes official only when the Dean accepts it.";
    }
    case "propose_change": {
      const p = toolResult.rawResult as {
        proposalId: string;
        summary: string;
        valid: boolean;
        qualityDelta: number;
      };
      return `Proposed change: ${p.summary}. ${p.valid ? "It causes no conflicts" : "It would cause conflicts"}, and the quality score would change by ${p.qualityDelta >= 0 ? "+" : ""}${p.qualityDelta}. Review it under Proposals to apply or reject it.`;
    }
  }
}

/**
 * Run a full conversational turn with the ORDIQ AI Assistant:
 * 1. Persist conversation & user message
 * 2. Check refusal rules (adversarial injection, write attempts, out-of-scope requests)
 * 3. Execute the selected read/candidate tool via existing services
 * 4. Route all outgoing prompts + serialized tool results through `invokeLlmThroughPrivacyGateway`
 * 5. Stream de-pseudonymized reply back to the Dean with real faculty names restored
 */
export async function runAiAssistantTurn(
  request: ChatTurnInput,
): Promise<ChatTurnResponse> {
  const state = getMasterDataState();
  const actor = request.actor ?? "dean@mseuf.edu.ph";

  let conv: ConversationRecord | undefined = request.conversationId
    ? state.conversations.get(request.conversationId)
    : undefined;
  if (request.retryMessageId && request.editMessageId) {
    throw new AppError("VALIDATION_ERROR", "A message can be asked again or edited, not both at once.", 400);
  }
  const input: ChatTurnInput = request.retryMessageId
    ? { ...request, prompt: takeBackFallbackReply(conv, request.retryMessageId) }
    : request;
  if (request.editMessageId) rewindBeforeMessage(conv, request.editMessageId, "EDIT_NOT_AVAILABLE");
  // A conversation emptied by an edit or a revert is named after its new first message.
  if (conv && conv.messages.length === 0 && !conv.title) conv.title = input.prompt.slice(0, 60);
  if (!conv) {
    conv = {
      id: input.conversationId ?? crypto.randomUUID(),
      termCode: input.termCode,
      title: input.prompt.slice(0, 60),
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    state.conversations.set(conv.id, conv);
  }

  const userMsg: MessageRecord = {
    id: crypto.randomUUID(),
    conversationId: conv.id,
    role: "user",
    content: input.prompt,
    parts: [],
    createdAt: new Date().toISOString(),
  };
  conv.messages.push(userMsg);

  // Handle simulated or actual provider failure gracefully (Phase 4B)
  if (input.simulateProviderFailure) {
    const fallbackText =
      "The AI service is temporarily unavailable. All Schedule Workspace, conflict checking, schedule generation, and report export features remain fully available.";
    const assistantMsg: MessageRecord = {
      id: crypto.randomUUID(),
      conversationId: conv.id,
      role: "assistant",
      content: fallbackText,
      parts: [],
      createdAt: new Date().toISOString(),
    };
    conv.messages.push(assistantMsg);
    conv.updatedAt = new Date().toISOString();
    return {
      conversationId: conv.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      refused: false,
      invokedTool: null,
      invokedToolArgs: null,
      provider: input.provider ?? resolveLlmConfig().provider,
      model: "offline-fallback",
      mode: "offline-fallback",
      streamedChunks: [fallbackText],
      tokensIn: 0,
      tokensOut: 0,
      estimatedCostPhp: 0,
      egressPayloadId: "none",
    };
  }

  // Refusal boundaries are deterministic and checked before any model call.
  const config = resolveLlmConfig(input.provider);
  const refusal = detectRefusalIntent(input.prompt);
  if (refusal.refused) {
    const replyText = refusal.reply ?? "I cannot perform that request.";
    // Offline, the refusal still goes through the gateway so the egress audit
    // covers it; live, no provider call is needed to refuse.
    const gwRes = config.live
      ? null
      : await invokeLlmThroughPrivacyGateway({
          provider: input.provider,
          systemPrompt: SYSTEM_PROMPT_V1,
          messages: conv.messages.map((m) => ({ role: m.role, content: m.content })),
          synthesizedAssistantReply: replyText,
        });

    const assistantMsg = appendAssistantMessage(conv, gwRes?.restoredReply ?? replyText, []);
    return {
      conversationId: conv.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      refused: true,
      refusalReason: refusal.reason,
      invokedTool: null,
      invokedToolArgs: null,
      provider: gwRes?.provider ?? config.provider,
      model: gwRes?.model ?? config.model,
      mode: config.live ? "live" : "offline",
      streamedChunks: gwRes?.streamedChunks ?? [replyText],
      tokensIn: gwRes?.tokensIn ?? 0,
      tokensOut: gwRes?.tokensOut ?? 0,
      estimatedCostPhp: gwRes?.estimatedCostPhp ?? 0,
      egressPayloadId: gwRes?.egressPayloadId ?? "none",
    };
  }

  if (config.live) {
    try {
      const live = await runLiveAssistantTurn({
        config,
        systemPrompt: SYSTEM_PROMPT_V1,
        // Earlier fallback notes are left out so the AI is not misled by an old outage.
        history: conv.messages.map((m) => ({ ...m, content: withoutFallbackNote(m.content) })),
        termCode: input.termCode,
        scheduleId: input.scheduleId,
        actor,
      });
      // No "Source:" chips: the passages retrieved for a how-to question are
      // not necessarily the ones the AI used, so naming them misled the Dean.
      const assistantMsg = appendAssistantMessage(
        conv,
        live.text,
        live.toolResults.map((r) => r.structuredPart),
      );
      const firstCall = live.toolCalls[0];
      return {
        conversationId: conv.id,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        refused: false,
        invokedTool: firstCall?.toolName ?? null,
        invokedToolArgs: firstCall?.args ?? null,
        provider: config.provider,
        model: config.model,
        mode: "live",
        streamedChunks: live.streamedChunks,
        tokensIn: live.tokensIn,
        tokensOut: live.tokensOut,
        estimatedCostPhp: live.estimatedCostPhp,
        egressPayloadId: live.egressPayloadId,
      };
    } catch (error) {
      // Never surface provider errors (they may echo request text). The
      // built-in assistant no longer answers in the AI's place: its keyword
      // answers did not fit the question. The message is taken back and the
      // chat waits and tries again until the AI is reachable. Nothing from the
      // failed attempt is saved: the request's unit of work is discarded.
      logger.warn("ai_provider_failed", {
        provider: config.provider,
        model: config.model,
        error: error instanceof Error ? error.name : "unknown",
      });
      conv.messages = conv.messages.filter((m) => m.id !== userMsg.id);
      if (!request.conversationId && conv.messages.length === 0) state.conversations.delete(conv.id);
      throw new AppError(
        "AI_UNAVAILABLE",
        "The AI could not be reached. The message was not sent; the chat tries again.",
        503,
        { retryable: true },
      );
    }
  }

  return runOfflineTurn(input, conv, userMsg, actor);
}

/**
 * For "Ask the AI again": removes the latest reply (a built-in fallback) and
 * the question before it, and returns that question to be answered afresh.
 */
function takeBackFallbackReply(conv: ConversationRecord | undefined, replyId: string): string {
  const messages = conv?.messages ?? [];
  const reply = messages.at(-1);
  const question = messages.at(-2);
  if (!reply || reply.id !== replyId || !canAskAgain(reply) || question?.role !== "user") {
    throw new AppError(
      "RETRY_NOT_AVAILABLE",
      "Only the latest answer from the built-in assistant can be asked again.",
      409,
      { messageId: replyId },
    );
  }
  messages.splice(-2, 2);
  return question.content;
}

/**
 * For "Edit message" and "Revert": takes the conversation back to just before
 * one of the Dean's messages, removing it and every message after it.
 * Directives, generation runs and proposals created by the removed replies
 * stay where they are (Rules & Preferences, Schedules, Proposals); only the
 * chat goes back. Returns how many messages were removed.
 */
function rewindBeforeMessage(
  conv: ConversationRecord | undefined,
  messageId: string,
  code: "EDIT_NOT_AVAILABLE" | "REVERT_NOT_AVAILABLE",
): number {
  const messages = conv?.messages ?? [];
  const index = messages.findIndex((m) => m.id === messageId);
  if (!conv || index < 0 || messages[index]?.role !== "user") {
    throw new AppError(
      code,
      code === "EDIT_NOT_AVAILABLE"
        ? "That message can no longer be edited."
        : "The chat can no longer go back to that message.",
      409,
      { messageId },
    );
  }
  // A conversation still named after its first message is named afresh by
  // the next message sent (an empty title falls back to the first message).
  if (index === 0 && conv.title === messages[0]?.content.slice(0, 60)) conv.title = "";
  return messages.splice(index).length;
}

/**
 * "Revert": takes a conversation back to before one of the Dean's messages
 * without sending anything; the page puts that message's text back in the
 * message box. Returns the message's text and how many messages were removed.
 */
export function revertConversation(
  conversationId: string,
  messageId: string,
): { conversationId: string; prompt: string; removed: number } {
  const conv = getMasterDataState().conversations.get(conversationId);
  const prompt = conv?.messages.find((m) => m.id === messageId)?.content ?? "";
  const removed = rewindBeforeMessage(conv, messageId, "REVERT_NOT_AVAILABLE");
  if (conv) conv.updatedAt = new Date().toISOString();
  return { conversationId, prompt, removed };
}

/** "MONDAY" → "Monday". */
function titleCaseDay(day: string): string {
  return day.charAt(0) + day.slice(1).toLowerCase();
}

function appendAssistantMessage(
  conv: ConversationRecord,
  content: string,
  parts: MessageRecord["parts"],
): MessageRecord {
  const assistantMsg: MessageRecord = {
    id: crypto.randomUUID(),
    conversationId: conv.id,
    role: "assistant",
    // Internal codes left in a reply are rewritten into plain words.
    content: plainReply(content),
    parts,
    createdAt: new Date().toISOString(),
  };
  conv.messages.push(assistantMsg);
  conv.updatedAt = new Date().toISOString();
  return assistantMsg;
}

/**
 * Deterministic turn: pattern-matched tool selection and a templated reply,
 * still routed through the privacy gateway. Used without a configured
 * provider, under tests, and as the fallback when a provider call fails.
 */
async function runOfflineTurn(
  input: ChatTurnInput,
  conv: ConversationRecord,
  userMsg: MessageRecord,
  actor: string,
  note?: string,
): Promise<ChatTurnResponse> {
  if (ADD_RULES_REQUEST.test(input.prompt)) {
    return runOfflineTextTurn(input, conv, userMsg, OFFLINE_ADD_RULES_REPLY, note);
  }
  if (isDocumentationQuestion(input.prompt)) {
    const [best] = searchKnowledge(input.prompt, { limit: 1, minScore: 4 });
    if (best) return runOfflineKnowledgeTurn(input, conv, userMsg, best, note);
  }
  const { toolName, args } = selectToolAndArgsForPrompt(
    input.prompt,
    input.termCode,
    input.scheduleId,
  );
  const toolResult = await executeAiTool(toolName, args, actor);
  const facultyCode = args.facultyCode as string | undefined;
  const synthesizedReply = synthesizeReplyFromToolResult(toolResult, facultyCode);

  // Pass history + allowlist-serialized tool output through the Privacy Gateway
  const gwMessages: Array<{
    role: "user" | "assistant" | "tool";
    content: string;
    toolName?: string;
  }> = [
    ...conv.messages.map((m) => ({ role: m.role, content: m.content })),
    {
      role: "tool",
      toolName,
      content: JSON.stringify(toolResult.sanitizedResultForLlm),
    },
  ];

  const gwRes = await invokeLlmThroughPrivacyGateway({
    provider: input.provider,
    model: note ? "offline-fallback" : undefined,
    systemPrompt: SYSTEM_PROMPT_V1,
    messages: gwMessages,
    synthesizedAssistantReply: synthesizedReply,
  });

  const content = note ? `${gwRes.restoredReply}${note}` : gwRes.restoredReply;
  const assistantMsg = appendAssistantMessage(conv, content, [toolResult.structuredPart]);

  return {
    conversationId: conv.id,
    userMessage: userMsg,
    assistantMessage: assistantMsg,
    refused: false,
    invokedTool: toolName,
    invokedToolArgs: args,
    provider: gwRes.provider,
    model: gwRes.model,
    mode: note ? "offline-fallback" : "offline",
    streamedChunks: note ? [...gwRes.streamedChunks, note] : gwRes.streamedChunks,
    tokensIn: gwRes.tokensIn,
    tokensOut: gwRes.tokensOut,
    estimatedCostPhp: gwRes.estimatedCostPhp,
    egressPayloadId: gwRes.egressPayloadId,
  };
}

/** Built-in answer to a how-to question: the best documentation passage. */
async function runOfflineKnowledgeTurn(
  input: ChatTurnInput,
  conv: ConversationRecord,
  userMsg: MessageRecord,
  hit: KnowledgeHit,
  note?: string,
): Promise<ChatTurnResponse> {
  // The reply itself opens with "From the <document> (<section>)".
  const reply = `From the ${hit.source} (${hit.section}):\n\n${focusExcerpt(hit.text, input.prompt)}`;
  return runOfflineTextTurn(input, conv, userMsg, reply, note);
}

/** A built-in reply that needs no tool. */
async function runOfflineTextTurn(
  input: ChatTurnInput,
  conv: ConversationRecord,
  userMsg: MessageRecord,
  reply: string,
  note?: string,
): Promise<ChatTurnResponse> {
  const gwRes = await invokeLlmThroughPrivacyGateway({
    provider: input.provider,
    model: note ? "offline-fallback" : undefined,
    systemPrompt: SYSTEM_PROMPT_V1,
    messages: conv.messages.map((m) => ({ role: m.role, content: m.content })),
    synthesizedAssistantReply: reply,
  });
  const content = note ? `${gwRes.restoredReply}${note}` : gwRes.restoredReply;
  const assistantMsg = appendAssistantMessage(conv, content, []);
  return {
    conversationId: conv.id,
    userMessage: userMsg,
    assistantMessage: assistantMsg,
    refused: false,
    invokedTool: null,
    invokedToolArgs: null,
    provider: gwRes.provider,
    model: gwRes.model,
    mode: note ? "offline-fallback" : "offline",
    streamedChunks: note ? [...gwRes.streamedChunks, note] : gwRes.streamedChunks,
    tokensIn: gwRes.tokensIn,
    tokensOut: gwRes.tokensOut,
    estimatedCostPhp: gwRes.estimatedCostPhp,
    egressPayloadId: gwRes.egressPayloadId,
  };
}

/**
 * Dean-only UI action to Apply or Reject a `ChangeProposalRecord`.
 * Never exposed as an AI tool. Re-validates at apply time inside `editScheduleEntry`.
 */
export async function reviewChangeProposal(input: {
  proposalId: string;
  decision: "APPLY" | "REJECT";
  actor: string;
}): Promise<ChangeProposalRecord> {
  return withAudit(
    {
      actor: input.actor,
      action:
        input.decision === "APPLY"
          ? "AI_PROPOSAL_APPLIED"
          : "AI_PROPOSAL_REJECTED",
      entity: "ChangeProposal",
      entityId: input.proposalId,
    },
    async () => {
      const state = getMasterDataState();
      const proposal = state.proposals.get(input.proposalId);
      if (!proposal) {
        throw new AppError(
          "PROPOSAL_NOT_FOUND",
          `Proposal '${input.proposalId}' not found.`,
          404,
        );
      }
      if (proposal.status !== "PENDING") {
        throw new AppError(
          "PROPOSAL_ALREADY_RESOLVED",
          `Proposal '${input.proposalId}' is already ${proposal.status}.`,
          409,
        );
      }

      if (input.decision === "REJECT") {
        const rejected: ChangeProposalRecord = {
          ...proposal,
          status: "REJECTED",
          resolvedAt: new Date().toISOString(),
        };
        state.proposals.set(proposal.id, rejected);
        return rejected;
      }

      const sched = state.schedules.get(proposal.scheduleId);
      if (!sched) {
        throw new AppError(
          "SCHEDULE_NOT_FOUND",
          `Target schedule '${proposal.scheduleId}' not found.`,
          404,
        );
      }

      await editScheduleEntry({
        scheduleId: sched.id,
        entryId: proposal.beforeEntry.id,
        expectedVersion: sched.version,
        weekday: proposal.afterEntry.weekday,
        startMin: proposal.afterEntry.startMin,
        endMin: proposal.afterEntry.endMin,
        roomCode: proposal.afterEntry.roomCode,
        facultyCode: proposal.afterEntry.facultyCode,
        actor: input.actor,
      });

      const applied: ChangeProposalRecord = {
        ...proposal,
        status: "APPLIED",
        resolvedAt: new Date().toISOString(),
      };
      state.proposals.set(proposal.id, applied);
      return applied;
    },
  );
}
