"use client";

import {
  ArrowLeft,
  ArrowRight,
  CalendarClock,
  Check,
  Loader2,
  Pencil,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { FieldOption } from "@/components/ui/record-form-dialog";
import { SearchableSelect } from "@/components/ui/searchable-select";
import type { EditableDirectiveType } from "@/features/data/record-fields";
import { overlayBackdrop, overlayPanel, usePresence } from "@/lib/use-presence";
import { cn } from "@/lib/utils";

/**
 * Adding or editing a Dean directive, one step at a time: the kind of rule,
 * its details, how strictly it applies, and a review. The dialog keeps one
 * size through every step. The faculty member, section, room or class is
 * chosen from a searchable table that fills the space; steps with nothing to
 * choose from show the term's rules of the same kind instead.
 *
 * Required directives always hold once approved. Preferred ones cost the
 * schedule a penalty by their weight when broken, so they are followed
 * whenever every class can still be placed. Overflow days work by weight alone.
 */

export interface DirectiveDraft {
  hardness: "HARD" | "SOFT";
  weight: number;
  facultyCode: string | null;
  sectionCode: string | null;
  roomCode: string | null;
  offeringCode: string | null;
  yearLevel: number | null;
  weekday: string | null;
  startMin: number | null;
  endMin: number | null;
}

/** One choosable record: its cells in column order, an optional second line under the first. */
export interface PickRow {
  value: string;
  /** Short name for "Selected: …". */
  label: string;
  cells: string[];
  sub?: string;
  search: string;
}

export interface PickTableData {
  /** Plural noun for the count, such as "faculty members". */
  noun: string;
  columns: Array<{ label: string; phone?: boolean }>;
  rows: PickRow[];
}

export interface ExistingDirective {
  id: string;
  type: string;
  text: string;
  hardness: "HARD" | "SOFT";
  weight: number;
  approved: boolean;
}

export const DIRECTIVE_INFO: Record<EditableDirectiveType, { name: string; description: string }> =
  {
    NO_CLASS_PERIOD: {
      name: "No-class period",
      description: "Keep a time free for everyone, such as a lunch break.",
    },
    YEAR_LEVEL_TIME_WINDOW: {
      name: "Year-level class hours",
      description: "Hold a year level's classes within set hours.",
    },
    OVERFLOW_DAY: {
      name: "Overflow day",
      description: "Use a day only when the other days are full.",
    },
    DAY_PAIRS: {
      name: "Mon–Wed / Tue–Thu pairs",
      description: "Twice-a-week classes meet Mon–Wed or Tue–Thu.",
    },
    FACULTY_NOT_ON_DAY: {
      name: "Faculty not on a day",
      description: "Keep a faculty member free on one day.",
    },
    FACULTY_TIME_WINDOW: {
      name: "Faculty time window",
      description: "Schedule a faculty member only within set hours.",
    },
    ASSIGN_FACULTY: {
      name: "Assign faculty",
      description: "Have a specific faculty member teach a class.",
    },
    SECTION_TIME_WINDOW: {
      name: "Section time window",
      description: "Hold a section's classes within set hours.",
    },
    REQUIRE_ROOM: { name: "Require a room", description: "Hold a class in a specific room." },
    AVOID_ROOM: { name: "Avoid a room", description: "Keep classes out of a room." },
  };

const GROUPS: Array<{
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  types: EditableDirectiveType[];
}> = [
  {
    title: "College-wide",
    icon: CalendarClock,
    types: ["NO_CLASS_PERIOD", "YEAR_LEVEL_TIME_WINDOW", "OVERFLOW_DAY", "DAY_PAIRS"],
  },
  {
    title: "For a faculty member, section or room",
    icon: Users,
    types: [
      "FACULTY_NOT_ON_DAY",
      "FACULTY_TIME_WINDOW",
      "ASSIGN_FACULTY",
      "SECTION_TIME_WINDOW",
      "REQUIRE_ROOM",
      "AVOID_ROOM",
    ],
  },
];

const STEPS = ["Kind of rule", "Details", "Strength", "Review"] as const;

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"] as const;
const YEARS = [1, 2, 3, 4, 5] as const;
const ORDINAL = ["", "1st", "2nd", "3rd", "4th", "5th"];
const dayName = (day: string) => day.charAt(0) + day.slice(1).toLowerCase();

type FieldKey = "faculty" | "section" | "room" | "offering" | "day" | "time" | "year" | "weight";
type TableKey = "faculty" | "sections" | "rooms" | "offerings";

const NEEDS: Record<EditableDirectiveType, FieldKey[]> = {
  FACULTY_NOT_ON_DAY: ["faculty", "day"],
  FACULTY_TIME_WINDOW: ["faculty", "time"],
  SECTION_TIME_WINDOW: ["section", "time"],
  AVOID_ROOM: ["room", "offering", "faculty"],
  REQUIRE_ROOM: ["offering", "room"],
  ASSIGN_FACULTY: ["offering", "faculty"],
  NO_CLASS_PERIOD: ["time", "day"],
  YEAR_LEVEL_TIME_WINDOW: ["year", "time"],
  OVERFLOW_DAY: ["day"],
  DAY_PAIRS: [],
};

/** The records each kind is chosen from as a table, in order. */
const PICKS: Partial<
  Record<
    EditableDirectiveType,
    Array<{ field: FieldKey; table: TableKey; key: keyof DirectiveDraft; label: string }>
  >
> = {
  FACULTY_NOT_ON_DAY: [
    { field: "faculty", table: "faculty", key: "facultyCode", label: "Faculty member" },
  ],
  FACULTY_TIME_WINDOW: [
    { field: "faculty", table: "faculty", key: "facultyCode", label: "Faculty member" },
  ],
  SECTION_TIME_WINDOW: [
    { field: "section", table: "sections", key: "sectionCode", label: "Section" },
  ],
  ASSIGN_FACULTY: [
    { field: "offering", table: "offerings", key: "offeringCode", label: "Class" },
    { field: "faculty", table: "faculty", key: "facultyCode", label: "Faculty member" },
  ],
  REQUIRE_ROOM: [
    { field: "offering", table: "offerings", key: "offeringCode", label: "Class" },
    { field: "room", table: "rooms", key: "roomCode", label: "Room" },
  ],
  AVOID_ROOM: [{ field: "room", table: "rooms", key: "roomCode", label: "Room to avoid" }],
};

/** Server issue paths → the form's fields. */
const ISSUE_FIELD: Record<string, FieldKey> = {
  facultyCode: "faculty",
  sectionCode: "section",
  roomCode: "room",
  offeringCode: "offering",
  weekday: "day",
  startMin: "time",
  endMin: "time",
  yearLevel: "year",
  weight: "weight",
};

/** Starting values for a new directive of one kind. */
export function defaultDraft(type: EditableDirectiveType): DirectiveDraft {
  return {
    hardness: type === "OVERFLOW_DAY" ? "SOFT" : "HARD",
    weight: 10,
    facultyCode: null,
    sectionCode: null,
    roomCode: null,
    offeringCode: null,
    yearLevel: null,
    weekday: type === "OVERFLOW_DAY" ? "FRIDAY" : null,
    startMin: type === "NO_CLASS_PERIOD" ? 12 * 60 : 8 * 60,
    endMin: type === "NO_CLASS_PERIOD" ? 13 * 60 : 17 * 60,
  };
}

const toClock = (min: number | null) =>
  min === null
    ? ""
    : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const fromClock = (text: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};
const clock12 = (min: number | null) => {
  if (min === null) return "—";
  const h = Math.floor(min / 60);
  return `${((h + 11) % 12) + 1}:${String(min % 60).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
};

function detailErrors(
  type: EditableDirectiveType,
  draft: DirectiveDraft,
): Partial<Record<FieldKey, string>> {
  const needs = NEEDS[type];
  const optional = type === "AVOID_ROOM";
  const found: Partial<Record<FieldKey, string>> = {};
  if (needs.includes("faculty") && !optional && !draft.facultyCode)
    found.faculty = "Choose the faculty member.";
  if (needs.includes("section") && !draft.sectionCode) found.section = "Choose the section.";
  if (needs.includes("room") && !draft.roomCode) found.room = "Choose the room.";
  if (needs.includes("offering") && !optional && !draft.offeringCode)
    found.offering = "Choose the class.";
  if (needs.includes("day") && type !== "NO_CLASS_PERIOD" && !draft.weekday)
    found.day = "Choose the day.";
  if (needs.includes("year") && !draft.yearLevel) found.year = "Choose the year level.";
  if (needs.includes("time")) {
    if (draft.startMin === null || draft.endMin === null) found.time = "Set both times.";
    else if (draft.endMin <= draft.startMin)
      found.time = "The end time must be after the start time.";
  }
  return found;
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <span className="mb-1.5 block text-[11px] font-semibold text-[var(--ordiq-ink)]">
        {label}
      </span>
      {children}
      {error ? (
        <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[11px] leading-relaxed text-[var(--ordiq-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}

function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-8 min-w-[52px] cursor-pointer rounded-lg border px-3 text-xs font-semibold transition-colors",
              active
                ? "border-[var(--ordiq-maroon)] bg-[var(--ordiq-maroon)] text-white dark:border-[var(--ordiq-orange)] dark:bg-[var(--ordiq-orange)] dark:text-[#1a0a0c]"
                : "border-[var(--ordiq-border)] text-[var(--ordiq-ink)] hover:border-[var(--ordiq-maroon)]/50",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function ChoiceCard({
  active,
  title,
  text,
  onClick,
}: {
  active: boolean;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex h-full cursor-pointer flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-colors",
        active
          ? "border-[var(--ordiq-maroon)] bg-[var(--ordiq-maroon)]/[0.04] ring-1 ring-[var(--ordiq-maroon)] dark:border-[var(--ordiq-orange)] dark:ring-[var(--ordiq-orange)]"
          : "border-[var(--ordiq-border)] hover:border-[var(--ordiq-maroon)]/50",
      )}
    >
      <span className="text-xs font-semibold text-[var(--ordiq-ink)]">{title}</span>
      <span className="mt-0.5 text-[11px] leading-snug text-[var(--ordiq-muted)]">{text}</span>
    </button>
  );
}

/**
 * A searchable table to choose one record from. It grows to fill the space
 * it is given and scrolls inside; the header row stays in view.
 */
function PickTable({
  label,
  data,
  value,
  onChange,
  error,
  narrow,
}: {
  label: string;
  data: PickTableData;
  value: string | null;
  onChange: (value: string) => void;
  error?: string;
  /** Shown beside another table: keep the first two columns only. */
  narrow?: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const listRef = React.useRef<HTMLDivElement>(null);
  const q = query.trim().toLowerCase();
  const rows = q ? data.rows.filter((r) => r.search.includes(q)) : data.rows;
  const selected = data.rows.find((r) => r.value === value) ?? null;

  // When editing, bring the chosen row into view once.
  React.useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>('[aria-checked="true"]')
      ?.scrollIntoView({ block: "center" });
    // Only on first show.
  }, []);

  const hide = (i: number, phone?: boolean) =>
    cn(phone === false && "hidden sm:table-cell", narrow && i >= 2 && "md:hidden");

  return (
    <div className="flex min-h-[240px] min-w-0 flex-col">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="shrink-0 text-[11px] font-semibold text-[var(--ordiq-ink)]">{label}</span>
        <span className="truncate text-[11px] text-[var(--ordiq-muted)]">
          {selected ? (
            <>
              Selected:{" "}
              <span className="font-semibold text-[var(--ordiq-ink)]">{selected.label}</span>
            </>
          ) : (
            `${data.rows.length} ${data.noun}`
          )}
        </span>
      </div>
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-[var(--ordiq-surface)]",
          error ? "border-red-400 dark:border-red-500" : "border-[var(--ordiq-border)]",
        )}
      >
        <label className="flex shrink-0 items-center gap-2 border-b border-[var(--ordiq-border)] px-3">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ordiq-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${data.noun}…`}
            aria-label={`Search ${data.noun}`}
            className="h-9 w-full bg-transparent text-xs text-[var(--ordiq-ink)] outline-none placeholder:text-[var(--ordiq-muted)]"
          />
        </label>
        <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full table-fixed text-left text-xs">
            <thead className="sticky top-0 z-[1] bg-[var(--ordiq-surface-muted)]">
              <tr className="text-[10px] text-[var(--ordiq-muted)]">
                <th className="w-9 py-1.5" aria-hidden="true" />
                {data.columns.map((c, i) => (
                  <th
                    key={c.label}
                    className={cn(
                      "px-2 py-1.5 font-semibold",
                      i === 0 && "w-[42%]",
                      hide(i, c.phone),
                    )}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="radiogroup" aria-label={label}>
              {rows.map((r) => {
                const active = r.value === value;
                return (
                  <tr
                    key={r.value}
                    role="radio"
                    aria-checked={active}
                    tabIndex={0}
                    onClick={() => onChange(r.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onChange(r.value);
                      }
                    }}
                    className={cn(
                      "cursor-pointer border-t border-[var(--ordiq-border)] align-middle transition-colors first:border-t-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ordiq-maroon)]",
                      active
                        ? "bg-[var(--ordiq-maroon)]/[0.07] dark:bg-[var(--ordiq-orange)]/[0.12]"
                        : "hover:bg-[var(--ordiq-surface-muted)]",
                    )}
                  >
                    <td className="py-2 pl-3">
                      <span
                        className={cn(
                          "flex h-4 w-4 items-center justify-center rounded-full border",
                          active
                            ? "border-[var(--ordiq-maroon)] bg-[var(--ordiq-maroon)] text-white dark:border-[var(--ordiq-orange)] dark:bg-[var(--ordiq-orange)]"
                            : "border-[var(--ordiq-border)]",
                        )}
                      >
                        {active && <Check className="h-3 w-3" />}
                      </span>
                    </td>
                    {r.cells.map((cell, i) => (
                      <td
                        key={data.columns[i]?.label ?? i}
                        className={cn(
                          "px-2 py-2",
                          i === 0 ? "text-[var(--ordiq-ink)]" : "text-[var(--ordiq-muted)]",
                          hide(i, data.columns[i]?.phone),
                        )}
                      >
                        <span className={cn("block truncate", i === 0 && "font-semibold")}>
                          {cell}
                        </span>
                        {i === 0 && r.sub && (
                          <span className="block truncate text-[10px] text-[var(--ordiq-muted)]">
                            {r.sub}
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
              {rows.length === 0 && (
                <tr>
                  <td
                    colSpan={data.columns.length + 1}
                    className="px-3 py-6 text-center text-[var(--ordiq-muted)]"
                  >
                    {data.rows.length === 0
                      ? "Loading…"
                      : `No ${data.noun} match “${query.trim()}”.`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {error && <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

/** The term's rules of the same kind, filling the space below a step. */
function SameKindTable({ rules }: { rules: ExistingDirective[] }) {
  return (
    <div className="flex min-h-[180px] min-w-0 flex-1 flex-col">
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-semibold text-[var(--ordiq-ink)]">
          Rules of this kind already in Dean Directives
        </span>
        <span className="shrink-0 text-[11px] text-[var(--ordiq-muted)]">{rules.length}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-[var(--ordiq-border)]">
        {rules.length === 0 ? (
          <p className="flex h-full min-h-[120px] items-center justify-center px-4 text-center text-[var(--ordiq-muted)]">
            None for this term yet.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[var(--ordiq-surface-muted)]">
              <tr className="text-[10px] text-[var(--ordiq-muted)]">
                <th className="px-3 py-1.5 font-semibold">Rule</th>
                <th className="w-28 px-3 py-1.5 text-center font-semibold">Strength</th>
                <th className="hidden w-32 px-3 py-1.5 text-center font-semibold sm:table-cell">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((d) => (
                <tr key={d.id} className="border-t border-[var(--ordiq-border)] align-middle">
                  <td className="px-3 py-2 leading-snug text-[var(--ordiq-ink)]">{d.text}</td>
                  <td className="px-3 py-2 text-center text-[var(--ordiq-muted)]">
                    {d.type === "OVERFLOW_DAY"
                      ? `Weight ${d.weight}`
                      : d.hardness === "HARD"
                        ? "Required"
                        : "Preferred"}
                  </td>
                  <td className="hidden px-3 py-2 text-center sm:table-cell">
                    <span
                      className={cn(
                        "inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold",
                        d.approved
                          ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                          : "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400",
                      )}
                    >
                      {d.approved ? "Approved" : "Awaiting approval"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

const inputClass =
  "h-9 w-full rounded-lg border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] px-3 text-xs text-[var(--ordiq-ink)] focus:border-[var(--ordiq-maroon)] focus:outline-none focus:ring-2 focus:ring-[var(--ordiq-maroon)]/15";

export function DirectiveWizard({
  open,
  mode,
  initialType,
  initial,
  wasApproved,
  options,
  tables,
  existing,
  describe,
  onClose,
  onSubmit,
}: {
  open: boolean;
  mode: "create" | "edit";
  /** The kind being edited; null when adding (step 1 chooses it). */
  initialType: EditableDirectiveType | null;
  initial: DirectiveDraft | null;
  wasApproved: boolean;
  /** Lists for the optional narrowing of an avoided room. */
  options: { faculty: FieldOption[]; offerings: FieldOption[] };
  tables: Record<TableKey, PickTableData>;
  /** The term's other directives, each as its sentence. */
  existing: ExistingDirective[];
  describe: (type: EditableDirectiveType, draft: DirectiveDraft) => string;
  onClose: () => void;
  onSubmit: (type: EditableDirectiveType, draft: DirectiveDraft) => Promise<void>;
}) {
  const [step, setStep] = React.useState(0);
  const [type, setType] = React.useState<EditableDirectiveType | null>(initialType);
  const [draft, setDraft] = React.useState<DirectiveDraft>(
    initial ?? defaultDraft("NO_CLASS_PERIOD"),
  );
  const [errors, setErrors] = React.useState<Partial<Record<FieldKey, string>>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const bodyRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    setStep(mode === "edit" ? 1 : 0);
    setType(initialType);
    setDraft(
      initial ?? (initialType ? defaultDraft(initialType) : defaultDraft("NO_CLASS_PERIOD")),
    );
    setErrors({});
    setFormError(null);
    setSaving(false);
    // Opening the dialog decides; the parent rebuilds `initial` on each render.
  }, [open]);

  React.useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [step]);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, saving, onClose]);

  const { mounted, shown } = usePresence(open);
  if (!mounted) return null;

  const firstStep = mode === "edit" ? 1 : 0;
  const lastStep = STEPS.length - 1;
  const info = type ? DIRECTIVE_INFO[type] : null;
  const isOverflow = type === "OVERFLOW_DAY";
  const needs = type ? NEEDS[type] : [];
  const avoid = type === "AVOID_ROOM";
  const picks = type ? (PICKS[type] ?? []) : [];
  const sameKind = type ? existing.filter((d) => d.type === type) : [];
  const complete = type ? Object.keys(detailErrors(type, draft)).length === 0 : false;

  const set = <K extends keyof DirectiveDraft>(
    key: K,
    value: DirectiveDraft[K],
    field: FieldKey,
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
    setFormError(null);
  };

  const pickType = (next: EditableDirectiveType) => {
    if (next !== type) {
      setType(next);
      setDraft(defaultDraft(next));
      setErrors({});
    }
    setFormError(null);
  };

  const next = () => {
    if (step === 0 && !type) {
      setFormError("Choose the kind of rule to add.");
      return;
    }
    if (step === 1 && type) {
      const found = detailErrors(type, draft);
      if (Object.keys(found).length > 0) {
        setErrors(found);
        setFormError("Fill in the highlighted details.");
        return;
      }
    }
    setFormError(null);
    setStep((s) => Math.min(lastStep, s + 1));
  };

  const back = () => {
    setFormError(null);
    setStep((s) => Math.max(firstStep, s - 1));
  };

  const submit = async () => {
    if (!type) return;
    setSaving(true);
    setFormError(null);
    try {
      await onSubmit(type, {
        hardness: isOverflow ? "SOFT" : draft.hardness,
        weight: draft.weight,
        facultyCode: needs.includes("faculty") ? draft.facultyCode : null,
        sectionCode: needs.includes("section") ? draft.sectionCode : null,
        roomCode: needs.includes("room") ? draft.roomCode : null,
        offeringCode: needs.includes("offering") ? draft.offeringCode : null,
        yearLevel: needs.includes("year") ? draft.yearLevel : null,
        weekday: needs.includes("day") ? draft.weekday : null,
        startMin: needs.includes("time") ? draft.startMin : null,
        endMin: needs.includes("time") ? draft.endMin : null,
      });
    } catch (error) {
      const issues =
        (error as { issues?: Array<{ path?: Array<string | number>; message?: string }> }).issues ??
        [];
      const mapped: Partial<Record<FieldKey, string>> = {};
      for (const issue of issues) {
        const field = ISSUE_FIELD[String(issue.path?.[0] ?? "")];
        if (field && !mapped[field]) mapped[field] = issue.message ?? "Check this detail.";
      }
      setErrors(mapped);
      if (Object.keys(mapped).length > 0) {
        setStep(mapped.weight ? 2 : 1);
        setFormError("Check the highlighted details.");
      } else {
        setFormError(error instanceof Error ? error.message : "The directive could not be saved.");
      }
      setSaving(false);
    }
  };

  const timeLabels = type === "NO_CLASS_PERIOD" ? ["No classes from", "Until"] : ["From", "Until"];
  const sentence = type ? describe(type, draft) : "";
  const readAs =
    !isOverflow && draft.hardness === "SOFT"
      ? `${sentence.replace(/\.$/, "")} where possible.`
      : sentence;
  const strengthText = isOverflow
    ? `Weight ${draft.weight}`
    : draft.hardness === "HARD"
      ? "Required"
      : `Preferred, weight ${draft.weight}`;

  const weightField = (
    <Field
      label={isOverflow ? "How strongly to hold this day back" : "How much it matters"}
      hint={
        isOverflow
          ? "Give the last-resort day (such as Saturday) a higher number than the first overflow day (such as Friday)."
          : "When preferred rules compete, the higher number wins. 10 outweighs any single faculty preference."
      }
      error={errors.weight}
    >
      <div className="flex items-center gap-3">
        <input
          type="range"
          min={1}
          max={50}
          step={1}
          value={Math.min(50, Math.max(1, draft.weight))}
          onChange={(e) => set("weight", Number(e.target.value), "weight")}
          aria-label={isOverflow ? "How strongly to hold this day back" : "How much it matters"}
          className="h-1.5 flex-1 cursor-pointer accent-[var(--ordiq-maroon)]"
        />
        <span className="w-7 text-right text-sm font-bold tabular-nums">{draft.weight}</span>
      </div>
    </Field>
  );

  const preview = (
    <div className="shrink-0 rounded-xl border border-[var(--ordiq-maroon)]/25 bg-[var(--ordiq-maroon)]/[0.03] px-4 py-2.5 dark:border-[var(--ordiq-orange)]/30">
      <span className="block text-[10px] font-semibold text-[var(--ordiq-muted)]">
        The rule will read
      </span>
      <span
        className={cn(
          "mt-0.5 block leading-relaxed",
          complete ? "text-sm text-[var(--ordiq-ink)]" : "text-[var(--ordiq-muted)]",
        )}
      >
        {complete ? readAs : "The sentence appears here once the details are filled in."}
      </span>
    </div>
  );

  const detailsLine =
    type === "DAY_PAIRS"
      ? "None needed"
      : [
          ...picks.map((p) => {
            const code = draft[p.key] as string | null;
            return tables[p.table].rows.find((r) => r.value === code)?.label ?? code;
          }),
          needs.includes("year") && draft.yearLevel ? `${ORDINAL[draft.yearLevel]} year` : null,
          needs.includes("day")
            ? draft.weekday
              ? dayName(draft.weekday)
              : type === "NO_CLASS_PERIOD"
                ? "Every day"
                : null
            : null,
          needs.includes("time") ? `${clock12(draft.startMin)} – ${clock12(draft.endMin)}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || "As described above";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="directive-wizard-title"
      inert={!open}
      className={cn(
        "fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6",
        !shown && "pointer-events-none",
      )}
    >
      <div
        className={cn("fixed inset-0 bg-black/60 backdrop-blur-xs", overlayBackdrop(shown))}
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />
      <div
        className={cn(
          "relative z-10 flex h-[min(620px,calc(100dvh-1.5rem))] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] text-xs text-[var(--ordiq-ink)] shadow-2xl sm:h-[min(620px,calc(100dvh-3rem))]",
          overlayPanel(shown),
        )}
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 bg-[#7a121b] px-5 py-3.5 text-white dark:bg-[#2b080e]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {mode === "create" ? (
                <Plus className="h-4 w-4 shrink-0" />
              ) : (
                <Pencil className="h-4 w-4 shrink-0" />
              )}
              <h2 id="directive-wizard-title" className="truncate text-sm font-bold">
                {mode === "create" ? "Add Directive" : `Edit ${info?.name ?? "Directive"}`}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-white/80">
              {info && step > 0 ? info.description : "Choose the kind of rule to add."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
            className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Steps: spread evenly, each name centered under its number */}
        <ol
          className="grid shrink-0 grid-cols-4 border-b border-[var(--ordiq-border)] px-3 py-3 sm:px-8"
          aria-label="Steps"
        >
          {STEPS.map((label, i) => {
            const done = i < step;
            const current = i === step;
            const locked = i < firstStep;
            return (
              <li
                key={label}
                className="relative flex min-w-0 flex-col items-center gap-1.5 text-center"
                aria-current={current ? "step" : undefined}
              >
                {i < STEPS.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute top-3 right-[calc(-50%+18px)] left-[calc(50%+18px)] h-px transition-colors",
                      done
                        ? "bg-[var(--ordiq-maroon)] dark:bg-[var(--ordiq-orange)]"
                        : "bg-[var(--ordiq-border)]",
                    )}
                  />
                )}
                <span
                  className={cn(
                    "relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors",
                    current
                      ? "bg-[var(--ordiq-maroon)] text-white dark:bg-[var(--ordiq-orange)] dark:text-[#1a0a0c]"
                      : done
                        ? "bg-[var(--ordiq-maroon)]/12 text-[var(--ordiq-maroon)] dark:bg-[var(--ordiq-orange)]/20 dark:text-[var(--ordiq-orange)]"
                        : "border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] text-[var(--ordiq-muted)]",
                    locked && "opacity-50",
                  )}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span
                  className={cn(
                    "w-full truncate px-1 text-[11px] leading-tight",
                    current ? "font-semibold text-[var(--ordiq-ink)]" : "text-[var(--ordiq-muted)]",
                  )}
                >
                  {label}
                </span>
              </li>
            );
          })}
        </ol>

        {/* Body: fixed height; tables grow to fill it and scroll inside */}
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto">
          {step === 0 && (
            <div className="space-y-4 px-5 py-4">
              {GROUPS.map((group) => (
                <section key={group.title}>
                  <h3 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ordiq-muted)]">
                    <group.icon className="h-3.5 w-3.5" />
                    {group.title}
                  </h3>
                  <div
                    role="radiogroup"
                    aria-label={group.title}
                    className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                  >
                    {group.types.map((t) => (
                      <ChoiceCard
                        key={t}
                        active={type === t}
                        title={DIRECTIVE_INFO[t].name}
                        text={DIRECTIVE_INFO[t].description}
                        onClick={() => pickType(t)}
                      />
                    ))}
                  </div>
                </section>
              ))}
              <p className="text-[11px] text-[var(--ordiq-muted)]">
                Rules can also be typed to the AI Assistant, which adds them here.
              </p>
            </div>
          )}

          {step === 1 && type && (
            <div className="flex h-full flex-col gap-4 px-5 py-4">
              {type === "DAY_PAIRS" && (
                <p className="shrink-0 rounded-xl bg-[var(--ordiq-surface-muted)] px-3.5 py-3 leading-relaxed text-[var(--ordiq-muted)]">
                  Every class that meets twice a week is placed on Monday and Wednesday, or on
                  Tuesday and Thursday. There are no details to set; continue to the next step.
                </p>
              )}
              {needs.includes("year") && (
                <div className="shrink-0">
                  <Field label="Year level" error={errors.year}>
                    <Segmented
                      label="Year level"
                      value={draft.yearLevel}
                      onChange={(v) => set("yearLevel", v, "year")}
                      options={YEARS.map((y) => ({ value: y, label: `${ORDINAL[y]} year` }))}
                    />
                  </Field>
                </div>
              )}
              {needs.includes("day") && (
                <div className="shrink-0">
                  <Field
                    label={
                      isOverflow
                        ? "Overflow day"
                        : type === "NO_CLASS_PERIOD"
                          ? "Applies on"
                          : "Day"
                    }
                    error={errors.day}
                  >
                    <Segmented
                      label="Day"
                      value={draft.weekday ?? (type === "NO_CLASS_PERIOD" ? "ALL" : null)}
                      onChange={(v) => set("weekday", v === "ALL" ? null : v, "day")}
                      options={[
                        ...(type === "NO_CLASS_PERIOD"
                          ? [{ value: "ALL", label: "Every day" }]
                          : []),
                        ...DAYS.map((d) => ({ value: d as string, label: dayName(d) })),
                      ]}
                    />
                  </Field>
                </div>
              )}
              {needs.includes("time") && (
                <div className="shrink-0">
                  <Field label="Time" error={errors.time}>
                    <div className="grid grid-cols-2 gap-3">
                      {(["startMin", "endMin"] as const).map((key, i) => (
                        <label key={key} className="block">
                          <span className="mb-1 block text-[10px] text-[var(--ordiq-muted)]">
                            {timeLabels[i]}
                          </span>
                          <input
                            type="time"
                            step={300}
                            value={toClock(draft[key])}
                            onChange={(e) => set(key, fromClock(e.target.value), "time")}
                            className={inputClass}
                          />
                        </label>
                      ))}
                    </div>
                  </Field>
                </div>
              )}
              {avoid && (
                <div className="grid shrink-0 gap-3 sm:grid-cols-2">
                  <Field label="Only for this class (optional)" error={errors.offering}>
                    <SearchableSelect
                      label="Only for this class"
                      value={draft.offeringCode ?? ""}
                      onChange={(v) => set("offeringCode", v || null, "offering")}
                      options={[{ value: "", label: "All classes" }, ...options.offerings]}
                      placeholder="All classes"
                      searchPlaceholder="Search by subject or section…"
                    />
                  </Field>
                  <Field label="Only for this faculty member (optional)" error={errors.faculty}>
                    <SearchableSelect
                      label="Only for this faculty member"
                      value={draft.facultyCode ?? ""}
                      onChange={(v) => set("facultyCode", v || null, "faculty")}
                      options={[{ value: "", label: "All faculty" }, ...options.faculty]}
                      placeholder="All faculty"
                      searchPlaceholder="Search by name…"
                    />
                  </Field>
                </div>
              )}
              {picks.length > 0 ? (
                <div
                  className={cn(
                    "grid flex-1 auto-rows-fr gap-4",
                    picks.length > 1 ? "min-h-[496px] md:min-h-[240px]" : "min-h-[240px]",
                    picks.length > 1 && "md:grid-cols-2",
                  )}
                >
                  {picks.map((p) => (
                    <PickTable
                      key={`${type}-${p.field}`}
                      label={p.label}
                      data={tables[p.table]}
                      value={draft[p.key] as string | null}
                      onChange={(v) => set(p.key, v, p.field)}
                      error={errors[p.field]}
                      narrow={picks.length > 1}
                    />
                  ))}
                </div>
              ) : (
                <SameKindTable rules={sameKind} />
              )}
              {preview}
            </div>
          )}

          {step === 2 && type && (
            <div className="flex h-full flex-col gap-4 px-5 py-4">
              {isOverflow ? (
                <p className="shrink-0 rounded-xl bg-[var(--ordiq-surface-muted)] px-3.5 py-3 leading-relaxed text-[var(--ordiq-muted)]">
                  An overflow day is always weighed rather than strictly required: classes go there
                  only when the other days are full.
                </p>
              ) : (
                <div className="shrink-0">
                  <Field label="How strictly it applies">
                    <div
                      role="radiogroup"
                      aria-label="Strength"
                      className="grid gap-2 sm:grid-cols-2"
                    >
                      <ChoiceCard
                        active={draft.hardness === "HARD"}
                        title="Required"
                        text="Always followed once approved. A class that cannot fit it stays unplaced."
                        onClick={() => setDraft((prev) => ({ ...prev, hardness: "HARD" }))}
                      />
                      <ChoiceCard
                        active={draft.hardness === "SOFT"}
                        title="Preferred"
                        text="Followed whenever possible; it gives way only so every class can be placed."
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            hardness: "SOFT",
                            weight: prev.weight <= 1 ? 10 : prev.weight,
                          }))
                        }
                      />
                    </div>
                  </Field>
                </div>
              )}
              {/* The weight slot keeps its height, so choosing a strength does not move the content below. */}
              <div className="min-h-[88px] shrink-0">
                {isOverflow || draft.hardness === "SOFT" ? (
                  weightField
                ) : (
                  <p className="rounded-xl bg-[var(--ordiq-surface-muted)] px-3.5 py-3 leading-relaxed text-[var(--ordiq-muted)]">
                    A required rule has no weight: once approved it is never broken. Choose
                    Preferred to set how much the rule matters.
                  </p>
                )}
              </div>
              {preview}
              <SameKindTable rules={sameKind} />
            </div>
          )}

          {step === 3 && type && (
            <div className="flex h-full flex-col gap-4 px-5 py-4">
              <div className="shrink-0 rounded-xl border border-[var(--ordiq-maroon)]/25 bg-[var(--ordiq-maroon)]/[0.03] px-4 py-3.5 dark:border-[var(--ordiq-orange)]/30">
                <span className="block text-[10px] font-semibold text-[var(--ordiq-muted)]">
                  The rule will read
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-[var(--ordiq-ink)]">
                  {readAs}
                </span>
              </div>
              <dl className="shrink-0 divide-y divide-[var(--ordiq-border)] rounded-xl border border-[var(--ordiq-border)]">
                {[
                  {
                    label: "Kind of rule",
                    value: info?.name ?? "",
                    step: firstStep === 0 ? 0 : null,
                  },
                  { label: "Details", value: detailsLine, step: 1 },
                  { label: "Strength", value: strengthText, step: 2 },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 px-4 py-2.5"
                  >
                    <dt className="shrink-0 text-[11px] text-[var(--ordiq-muted)]">{row.label}</dt>
                    <dd className="flex min-w-0 items-center gap-3">
                      <span className="truncate font-semibold">{row.value}</span>
                      {row.step !== null && (
                        <button
                          type="button"
                          onClick={() => setStep(row.step as number)}
                          className="shrink-0 cursor-pointer text-[11px] font-semibold text-[var(--ordiq-maroon)] hover:underline dark:text-[var(--ordiq-orange)]"
                        >
                          Change
                        </button>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="shrink-0 text-[11px] leading-relaxed text-[var(--ordiq-muted)]">
                {mode === "edit" && wasApproved
                  ? "Saving sends this rule back for approval. It applies the next time the schedule is generated."
                  : "A required rule applies once approved. Every rule applies the next time the schedule is generated."}
              </p>
              <SameKindTable rules={sameKind} />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--ordiq-border)] px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p
            role="alert"
            className={cn(
              "text-[11px] text-red-600 sm:min-h-[1rem] dark:text-red-400",
              !formError && "hidden sm:block",
            )}
          >
            {formError}
          </p>
          <div className="flex gap-2">
            {step > firstStep ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={back}
                disabled={saving}
                className="flex-1 text-xs sm:flex-none"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onClose}
                disabled={saving}
                className="flex-1 text-xs sm:flex-none"
              >
                Cancel
              </Button>
            )}
            {step < lastStep ? (
              <Button
                type="button"
                size="sm"
                onClick={next}
                className="flex-1 text-xs font-semibold sm:flex-none"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => void submit()}
                disabled={saving}
                className="flex-1 text-xs font-semibold sm:flex-none"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {mode === "create" ? "Add Directive" : "Save Changes"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
