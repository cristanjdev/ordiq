import {
  HARD_CONSTRAINT_NAMES,
  SOFT_CONSTRAINT_NAMES,
  SOLVER_STATUS_LABELS,
  UNSCHEDULED_REASON_LABELS,
} from "@/lib/display-labels";
import { getMasterDataState } from "../master-data/master-data.store";

/**
 * The AI's answers are read by the Dean, not by a developer. Two steps keep
 * internal codes (offering codes, reason codes, rule codes, meeting indexes,
 * minutes since midnight) out of them:
 *
 * 1. `withPlainLabels` adds readable fields next to the codes in every tool
 *    result before it reaches the AI (subject name, meeting number, reason in
 *    words, day and time, rule name), so the AI has words to use.
 * 2. `plainReply` rewrites any code that still slips into a reply.
 */

const DIRECTIVE_TYPE_LABELS: Record<string, string> = {
  FACULTY_NOT_ON_DAY: "faculty member kept off a day",
  FACULTY_TIME_WINDOW: "faculty member's class hours",
  SECTION_TIME_WINDOW: "section's class hours",
  AVOID_ROOM: "room to avoid",
  REQUIRE_ROOM: "required room",
  PIN_MEETING: "class fixed to a time",
  ASSIGN_FACULTY: "faculty assignment",
  SET_WEIGHT: "preference weight",
  NO_CLASS_PERIOD: "no-class period",
  YEAR_LEVEL_TIME_WINDOW: "year level's class hours",
  OVERFLOW_DAY: "overflow day",
  DAY_PAIRS: "Mon–Wed / Tue–Thu pairing",
};

const WEEKDAY_NAMES: Record<string, string> = {
  MONDAY: "Monday",
  TUESDAY: "Tuesday",
  WEDNESDAY: "Wednesday",
  THURSDAY: "Thursday",
  FRIDAY: "Friday",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

/** 780 → "1:00 PM". */
export function clockTime(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const suffix = h24 < 12 ? "AM" : "PM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

function sentenceLabel(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function ruleName(code: string): string | undefined {
  return HARD_CONSTRAINT_NAMES[code] ?? SOFT_CONSTRAINT_NAMES[code];
}

/** "CHEM111L (Chemistry for Engineers Laboratory), Section G1A1-1", or undefined for an unknown code. */
export function describeOffering(code: string): string | undefined {
  const state = getMasterDataState();
  const off = state.offerings.get(code);
  if (!off) return undefined;
  const subject = state.subjects.get(off.subjectCode);
  const lab = off.component === "LAB" ? " Laboratory" : "";
  const name = subject?.name ? ` (${subject.name}${lab})` : lab ? " (Laboratory)" : "";
  return `${off.subjectCode}${name}, Section ${off.sectionCode}`;
}

/** Adds readable fields beside the codes in a tool result (a copy; the input is not changed). */
export function withPlainLabels(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withPlainLabels);
  if (!value || typeof value !== "object") return value;
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(src)) out[key] = withPlainLabels(val);

  if (typeof src.offeringCode === "string") {
    const state = getMasterDataState();
    const off = state.offerings.get(src.offeringCode);
    if (off) {
      out.subjectCode ??= off.subjectCode;
      out.sectionCode ??= off.sectionCode;
      const subject = state.subjects.get(off.subjectCode);
      if (subject) out.subjectName = off.component === "LAB" ? `${subject.name} Laboratory` : subject.name;
    }
  }
  if (typeof src.meetingIndex === "number") out.meetingNumber = src.meetingIndex + 1;
  if (typeof src.reasonCode === "string") {
    out.reason = UNSCHEDULED_REASON_LABELS[src.reasonCode] ?? src.reasonCode;
  }
  if (typeof src.weekday === "string" && typeof src.startMin === "number" && typeof src.endMin === "number") {
    out.time = `${WEEKDAY_NAMES[src.weekday] ?? src.weekday} ${clockTime(src.startMin)}–${clockTime(src.endMin)}`;
  } else if (typeof src.startMin === "number" && typeof src.endMin === "number") {
    out.time = `${clockTime(src.startMin)}–${clockTime(src.endMin)}`;
  }
  for (const key of ["constraintId", "preferenceId", "code"]) {
    const code = src[key];
    if (typeof code === "string" && ruleName(code)) out.ruleName = ruleName(code);
  }
  if (typeof src.type === "string" && DIRECTIVE_TYPE_LABELS[src.type]) {
    out.ruleKind = DIRECTIVE_TYPE_LABELS[src.type];
  }
  return out;
}

const OFFERING_CODE = /OFF-[A-Z0-9]+(?:-[A-Z0-9]+)*/g;

/** The longest known offering code at the start of a matched token. */
function replaceOfferingCode(token: string): string {
  const parts = token.split("-");
  for (let n = parts.length; n >= 3; n -= 1) {
    const candidate = parts.slice(0, n).join("-");
    const described = describeOffering(candidate);
    if (described) return described + (n < parts.length ? `-${parts.slice(n).join("-")}` : "");
  }
  return token;
}

const WORD_LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.entries(UNSCHEDULED_REASON_LABELS).map(([k, v]) => [k, sentenceLabel(v)])),
  ...Object.fromEntries(Object.entries(SOLVER_STATUS_LABELS).map(([k, v]) => [k, sentenceLabel(v)])),
  ...DIRECTIVE_TYPE_LABELS,
};

/** Rewrites internal codes left in a reply into plain words. */
export function plainReply(text: string): string {
  let out = text.replace(OFFERING_CODE, replaceOfferingCode);
  // "(Meeting Index 1)" → "(meeting 2)": the index counts from 0.
  out = out.replace(/\bmeeting\s*index\s*:?\s*(\d+)/gi, (_m, n: string) => `meeting ${Number(n) + 1}`);
  // Codes such as NO_COMMON_SLOT, with or without `code` formatting.
  out = out.replace(/`?\b([A-Z]+(?:_[A-Z]+)+)\b`?/g, (match, code: string) => WORD_LABELS[code] ?? match);
  // `HC-05` → HC-05 (wrong room type), unless the name already follows.
  out = out.replace(/`?\b((?:HC|SC)-\d{2})\b`?(?!\s*[(:—–-])/g, (match, code: string) => {
    const name = ruleName(code);
    return name ? `${code} (${sentenceLabel(name)})` : match;
  });
  // Any remaining code formatting reads as clutter in a chat.
  out = out.replace(/`([^`\n]{1,60})`/g, "$1");
  // Formal names: "section G1A1-1" → "Section G1A1-1", "(lab)" → "(Laboratory)".
  out = out.replace(/\bsection(s?)(\s+)(?=[A-Z0-9]*\d[A-Z0-9-]*\b)/g, "Section$1$2");
  out = out.replace(/\((?:lab|laboratory)\)/gi, "(Laboratory)");
  out = out.replace(/(\w) (?:lab|laboratory)\)/gi, "$1 Laboratory)");
  return out;
}
