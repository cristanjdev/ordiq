"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Gavel,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Search,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmationModal } from "@/components/ui/confirmation-modal";
import { type FormValues, RecordFormDialog } from "@/components/ui/record-form-dialog";
import { RowEditButton } from "@/components/ui/row-edit-button";
import {
  skeletonRowCount,
  TableRefreshBar,
  TableSkeletonRows,
} from "@/components/ui/table-skeleton";
import { TablePagination, usePagination } from "@/components/ui/table-pagination";
import { deleteRecord, errorMessage, fetchItems, saveRecord } from "@/features/data/record-api";
import {
  DIRECTIVE_TYPE_LABELS,
  EDITABLE_DIRECTIVE_TYPES,
  type EditableDirectiveType,
  fixedBlockFields,
  titleCase,
} from "@/features/data/record-fields";
import { useCodeOptions, useRecordEditor, useRecordItems } from "@/features/data/use-record-editor";
import { useShell } from "@/features/shell/providers";
import { cn } from "@/lib/utils";
import { type DirectiveDraft, DirectiveWizard, type PickTableData } from "./directive-wizard";
import { PriorityWeightCard, type WeightStatus } from "./priority-weight-card";
import { ReadinessPanel } from "./readiness-panel";

export type RulesTab = "constraints" | "soft-rules" | "directives" | "fixed-blocks" | "readiness";

export interface FixedBlockItem {
  id: string;
  termCode: string;
  sectionCode: string;
  weekday: string;
  startMin: number;
  endMin: number;
  label: string;
  location: string;
}

export interface DirectiveItem {
  id: string;
  termCode: string;
  type: string;
  hardness: "HARD" | "SOFT";
  approved: boolean;
  facultyCode: string | null;
  sectionCode: string | null;
  roomCode: string | null;
  offeringCode: string | null;
  yearLevel?: number | null;
  weekday: string | null;
  startMin: number | null;
  endMin: number | null;
  weight: number;
  createdBy: string;
  createdAt: string;
}

interface SoftWeightsDto {
  defaults: Record<string, number>;
  overrides: Record<string, number>;
}

export interface ReadinessReportDto {
  termCode: string;
  canGenerate: boolean;
  criticalCount: number;
  warningCount: number;
  iso25012Scores: {
    completeness: number;
    accuracy: number;
    consistency: number;
    currentness: number;
    overall: number;
  };
  counts: {
    programs: number;
    faculty: number;
    subjects: number;
    sections: number;
    rooms: number;
    offerings: number;
    fixedBlocks: number;
  };
  issues: Array<{
    code: string;
    severity: "CRITICAL" | "WARNING";
    dimension: string;
    entityCode: string;
    message: string;
  }>;
}

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const displayH = h % 12 === 0 ? 12 : h % 12;
  return `${displayH}:${m.toString().padStart(2, "0")} ${ampm}`;
}

/** Hard constraints as defined in the implementation plan (Section 6). */
const HARD_CONSTRAINTS_REGISTRY = [
  { code: "HC-01", name: "Faculty one class at a time", category: "Conflict", waivable: false, description: "A faculty member never teaches two meetings that overlap.", adjust: { label: "Schedules", href: "/schedules" } },
  { code: "HC-02", name: "Room one class at a time", category: "Conflict", waivable: false, description: "A room never hosts two meetings that overlap, except offerings in the same combined-class group.", adjust: { label: "Schedules", href: "/schedules" } },
  { code: "HC-03", name: "Section one class at a time", category: "Conflict", waivable: false, description: "A section never has two meetings that overlap.", adjust: { label: "Schedules", href: "/schedules" } },
  { code: "HC-04", name: "Room capacity fits the section", category: "Room", waivable: true, description: "The room seats at least the section's student count (combined classes add their counts).", adjust: { label: "Room capacity", href: "/facilities" } },
  { code: "HC-05", name: "Room type matches", category: "Room", waivable: true, description: "Each meeting uses a room of the type the offering requires: a lecture room, a laboratory, and the laboratory's facility type when the subject names one.", adjust: { label: "Facility types", href: "/facilities" } },
  { code: "HC-06", name: "Faculty available", category: "Faculty", waivable: true, description: "Faculty are scheduled only inside their availability windows for the term.", adjust: { label: "Faculty availability", href: "/faculty" } },
  { code: "HC-07", name: "Maximum teaching load", category: "Faculty", waivable: true, description: "Each faculty member stays within the unit and hour limits of their employment type.", adjust: { label: "Faculty loads", href: "/faculty" } },
  { code: "HC-08", name: "All required meetings scheduled", category: "Coverage", waivable: true, description: "Every offering receives its required meetings and contact hours per week.", adjust: { label: "Offerings", href: "/sections" } },
  { code: "HC-09", name: "Specialization matches subject", category: "Faculty", waivable: true, description: "Faculty teach only subjects they are qualified for.", adjust: { label: "Faculty qualifications", href: "/faculty" } },
  { code: "HC-10", name: "Rooms available", category: "Room", waivable: true, description: "Rooms are used only while active and inside their availability windows.", adjust: { label: "Room availability", href: "/facilities" } },
  { code: "HC-11", name: "Allowed periods and breaks", category: "Calendar", waivable: true, description: "Meetings fall inside the term's teaching days and hours and avoid official breaks.", adjust: { label: "Term hours", href: "/sections" } },
  { code: "HC-12", name: "Dean directives respected", category: "Directive", waivable: true, description: "Approved required directives (time windows, rooms, assignments) are always honored.", adjust: { label: "Dean directives", tab: "directives" } },
  { code: "HC-13", name: "Duration and meeting pattern", category: "Calendar", waivable: true, description: "Each meeting has the offering's length and follows its meeting pattern (MWF, TTH, once a week).", adjust: { label: "Offerings", href: "/sections" } },
  { code: "HC-14", name: "Calendar and maintenance restrictions", category: "Calendar", waivable: true, description: "No meetings during calendar restrictions or room maintenance periods.", adjust: { label: "Room maintenance", href: "/facilities" } },
  { code: "HC-15", name: "Sections clear of fixed blocks", category: "Calendar", waivable: true, description: "Sections are never scheduled during their locked fixed blocks (PATHFIT, NSTP, GenEd).", adjust: { label: "Fixed blocks", tab: "fixed-blocks" } },
  { code: "HC-16", name: "No evening classes for lower years", category: "Calendar", waivable: true, description: "First- and second-year sections have no class that ends after 6:00 PM.", adjust: { label: "Sections", href: "/sections" } },
] as const;

/** Soft objectives as defined in the implementation plan (Section 6). */
const SOFT_OBJECTIVES_REGISTRY = [
  { code: "SC-01", name: "Preferred days and times", description: "Honor faculty preferences for days and time windows." },
  { code: "SC-02", name: "Balanced faculty loads", description: "Spread teaching load evenly across faculty." },
  { code: "SC-03", name: "Minimal gaps", description: "Reduce idle time between classes for sections and faculty." },
  { code: "SC-04", name: "Preferred rooms", description: "Place faculty in the rooms they prefer." },
  { code: "SC-05", name: "Even spread across the week and day", description: "Distribute classes evenly across weekdays and hours instead of crowding one time." },
  { code: "SC-06", name: "Minimal changes on regeneration", description: "Keep the previous schedule where possible when regenerating." },
  { code: "SC-07", name: "Faculty-subject match", description: "Favor faculty assignments with a strong subject match based on qualifications and history." },
  { code: "SC-08", name: "Room efficiency", description: "Match room size to section size to avoid wasted seats." },
  { code: "SC-09", name: "No evening classes for lower years", description: "When the lower-year evening rule is waived, still keep those sections out of evening slots where possible." },
  { code: "SC-10", name: "Lower-year priority", description: "Give lower-year sections the better time slots first." },
  { code: "SC-11", name: "Labs away from late hours", description: "Schedule laboratory meetings earlier in the day." },
  { code: "SC-12", name: "Spread major and math subjects", description: "Avoid stacking heavy major or mathematics subjects on the same day." },
  { code: "SC-13", name: "Breaks between long classes", description: "Leave a break after long back-to-back classes." },
  { code: "SC-14", name: "No late-then-early turnarounds", description: "Avoid a late class followed by an early class the next day." },
  { code: "SC-15", name: "PATHFIT late or before a vacant period", description: "Place PATHFIT at the end of the day or before a free period." },
  { code: "SC-16", name: "Few very early starts", description: "Limit classes that start at the earliest time of day." },
] as const;

type PendingDelete =
  | { kind: "block"; item: FixedBlockItem }
  | { kind: "directive"; item: DirectiveItem };

/** Display names for the codes a directive refers to. */
interface DirectiveNames {
  faculty: Map<string, string>;
  sections: Map<string, string>;
  rooms: Map<string, string>;
  termCode: string;
}

const ORDINAL_YEAR = ["", "1st", "2nd", "3rd", "4th", "5th"];

/** "OFF-AY2026-2027-S1-G1A1-1-CHEM111L" → "CHEM111L, Section G1A1-1". */
function offeringName(code: string | null, termCode: string): string {
  if (!code) return "a class";
  const prefix = `OFF-${termCode}-`;
  if (!code.startsWith(prefix)) return code;
  const rest = code.slice(prefix.length);
  const subject = rest.split("-").pop() ?? rest;
  const section = rest.slice(0, Math.max(0, rest.length - subject.length - 1));
  return section ? `${subject}, Section ${section}` : subject;
}

/** The directive in one plain sentence, naming people and rooms. */
function directiveTarget(d: DirectiveItem, names?: DirectiveNames): string {
  const window =
    d.startMin !== null && d.endMin !== null
      ? `${formatMinutes(d.startMin)} to ${formatMinutes(d.endMin)}`
      : "set hours";
  const day = d.weekday ? titleCase(d.weekday) : "a day";
  const fac = d.facultyCode ? (names?.faculty.get(d.facultyCode) ?? d.facultyCode) : "A faculty member";
  const section = d.sectionCode ? `Section ${d.sectionCode}` : "A section";
  const room = d.roomCode ? `room ${names?.rooms.get(d.roomCode) ?? d.roomCode}` : "a room";
  const offering = offeringName(d.offeringCode, names?.termCode ?? d.termCode);
  switch (d.type) {
    case "FACULTY_NOT_ON_DAY":
      return `${fac} does not teach on ${day}.`;
    case "FACULTY_TIME_WINDOW":
      return `${fac} teaches only from ${window}.`;
    case "SECTION_TIME_WINDOW":
      return `${section} has classes only from ${window}.`;
    case "AVOID_ROOM":
      return `${room.charAt(0).toUpperCase()}${room.slice(1)} is not used${d.offeringCode ? ` for ${offering}` : ""}${
        d.facultyCode ? ` by ${fac}` : ""
      }.`;
    case "REQUIRE_ROOM":
      return `${offering} is held in ${room}.`;
    case "ASSIGN_FACULTY":
      return `${offering} is taught by ${fac}.`;
    case "NO_CLASS_PERIOD":
      return `No classes from ${window}${d.weekday ? ` on ${day}` : " on any day"}.`;
    case "YEAR_LEVEL_TIME_WINDOW":
      return `${ORDINAL_YEAR[d.yearLevel ?? 0] ?? `Year ${d.yearLevel}`}-year classes run only from ${window}.`;
    case "OVERFLOW_DAY":
      return `${day} is used only when the other days are full.`;
    case "DAY_PAIRS":
      return "Classes that meet twice a week meet Monday and Wednesday, or Tuesday and Thursday.";
    case "PIN_MEETING":
      return [offering, d.weekday ? day : null, d.startMin !== null ? window : null, d.roomCode ? room : null]
        .filter(Boolean)
        .join(", ");
    default:
      return "";
  }
}

function formatAddedDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

interface FacultyRecord {
  code: string;
  name: string;
  programCode: string | null;
  employmentType: string;
  specialization?: string | null;
}
interface SectionRecord {
  code: string;
  programCode: string | null;
  yearLevel: number | null;
  studentCount: number | null;
}
interface RoomRecord {
  code: string;
  name: string | null;
  type: string;
  capacity: number | null;
}
interface OfferingRecord {
  code: string;
  subjectCode: string;
  sectionCode: string;
  component: string;
  meetingsPerWeek: number;
  minutesPerMeeting: number;
}

const EMPLOYMENT: Record<string, string> = {
  FULL_TIME_PERMANENT: "Full-time, permanent",
  FULL_TIME_NON_PERMANENT: "Full-time, non-permanent",
  PART_TIME: "Part-time",
};
const humanize = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, " ");
const ordinalYear = (year: number) => ["", "1st", "2nd", "3rd", "4th", "5th"][year] ?? `${year}th`;

export function RulesWorkspace() {
  const { selectedTerm } = useShell();
  const termCode = selectedTerm.id;
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<RulesTab>("constraints");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [pendingDelete, setPendingDelete] = React.useState<PendingDelete | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [notice, setNotice] = React.useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busyDirectiveId, setBusyDirectiveId] = React.useState<string | null>(null);
  const [wizard, setWizard] = React.useState<{ mode: "create" } | { mode: "edit"; item: DirectiveItem } | null>(
    null,
  );

  const blockEditor = useRecordEditor<FixedBlockItem>();

  // Queries
  const fixedBlocksQuery = useQuery({
    queryKey: ["fixed-blocks-data", termCode],
    queryFn: () => fetchItems<FixedBlockItem>("fixed-blocks", { termCode }),
  });

  const directivesQuery = useQuery({
    queryKey: ["directives-data", termCode],
    queryFn: () => fetchItems<DirectiveItem>("directives", { termCode }),
  });

  const softWeightsQuery = useQuery<SoftWeightsDto>({
    queryKey: ["soft-weights", termCode],
    queryFn: async () => {
      const res = await fetch(`/api/v1/soft-weights?termCode=${encodeURIComponent(termCode)}`);
      if (!res.ok) throw new Error("Please sign in to view this data.");
      return (await res.json()) as SoftWeightsDto;
    },
  });

  const readinessQuery = useQuery<ReadinessReportDto>({
    queryKey: ["readiness", termCode],
    queryFn: async () => {
      const res = await fetch(`/api/v1/readiness?termCode=${encodeURIComponent(termCode)}`);
      if (!res.ok) throw new Error("Please sign in to view this data.");
      return (await res.json()) as ReadinessReportDto;
    },
  });

  const sectionOptions = useCodeOptions("sections");
  const facultyOptions = useCodeOptions("faculty");
  const roomOptions = useCodeOptions("rooms");
  const offeringParams = React.useMemo(() => ({ termCode }), [termCode]);
  const offeringOptions = useCodeOptions("offerings", offeringParams);

  // Full records for the directive tables (same cache as the option lists).
  const facultyRecords = useRecordItems<FacultyRecord>("faculty");
  const sectionRecords = useRecordItems<SectionRecord>("sections");
  const roomRecords = useRecordItems<RoomRecord>("rooms");
  const offeringRecords = useRecordItems<OfferingRecord>("offerings", offeringParams);
  const subjectRecords = useRecordItems<{ code: string; name?: string }>("subjects");

  const directiveTables = React.useMemo<Record<"faculty" | "sections" | "rooms" | "offerings", PickTableData>>(() => {
    const subjectName = new Map(subjectRecords.map((s) => [s.code, s.name ?? ""]));
    const search = (...parts: Array<string | number | null | undefined>) =>
      parts.filter((p) => p !== null && p !== undefined && p !== "").join(" ").toLowerCase();
    return {
      faculty: {
        noun: "faculty members",
        columns: [{ label: "Name" }, { label: "Program" }, { label: "Employment", phone: false }],
        rows: [...facultyRecords]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((f) => ({
            value: f.code,
            label: f.name,
            cells: [f.name, f.programCode ?? "All programs", EMPLOYMENT[f.employmentType] ?? humanize(f.employmentType)],
            sub: f.code,
            search: search(f.name, f.code, f.programCode, f.specialization),
          })),
      },
      sections: {
        noun: "sections",
        columns: [{ label: "Section" }, { label: "Program" }, { label: "Year level" }, { label: "Students", phone: false }],
        rows: [...sectionRecords]
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((s) => ({
            value: s.code,
            label: s.code,
            cells: [s.code, s.programCode ?? "—", s.yearLevel ? `${ordinalYear(s.yearLevel)} year` : "—", String(s.studentCount ?? "—")],
            search: search(s.code, s.programCode, s.yearLevel ? `${ordinalYear(s.yearLevel)} year` : null),
          })),
      },
      rooms: {
        noun: "rooms",
        columns: [{ label: "Room" }, { label: "Type" }, { label: "Seats", phone: false }],
        rows: [...roomRecords]
          .sort((a, b) => a.code.localeCompare(b.code))
          .map((r) => {
            // Names repeat the code, as in "CET105 (Lecture Room)"; keep only the part after it.
            const name = (r.name?.startsWith(r.code) ? r.name.slice(r.code.length) : (r.name ?? ""))
              .trim()
              .replace(/^\((.*)\)$/, "$1");
            return {
              value: r.code,
              label: name ? `${r.code} (${name})` : r.code,
              cells: [r.code, r.type === "LAB" ? "Laboratory" : humanize(r.type), String(r.capacity ?? "—")],
              sub: name || undefined,
              search: search(r.code, name, r.type === "LAB" ? "laboratory" : r.type),
            };
          }),
      },
      offerings: {
        noun: "classes",
        columns: [{ label: "Subject" }, { label: "Section" }, { label: "Type" }, { label: "Meetings", phone: false }],
        rows: [...offeringRecords]
          .sort((a, b) => a.subjectCode.localeCompare(b.subjectCode) || a.sectionCode.localeCompare(b.sectionCode))
          .map((o) => {
            const kind = o.component === "LAB" ? "Laboratory" : humanize(o.component);
            return {
              value: o.code,
              label: `${o.subjectCode} ${kind}, ${o.sectionCode}`,
              cells: [o.subjectCode, o.sectionCode, kind, `${o.meetingsPerWeek} a week, ${o.minutesPerMeeting} min`],
              sub: subjectName.get(o.subjectCode) || undefined,
              search: search(o.subjectCode, subjectName.get(o.subjectCode), o.sectionCode, kind),
            };
          }),
      },
    };
  }, [facultyRecords, sectionRecords, roomRecords, offeringRecords, subjectRecords]);

  const fixedBlocks = fixedBlocksQuery.data ?? [];
  const directives = directivesQuery.data ?? [];
  const readiness = readinessQuery.data;

  // Soft weights: server values plus unsaved slider changes.
  const [weightDraft, setWeightDraft] = React.useState<Record<string, number>>({});
  const [savingWeights, setSavingWeights] = React.useState(false);
  React.useEffect(() => {
    setWeightDraft({});
  }, [termCode, softWeightsQuery.data]);

  const defaults = softWeightsQuery.data?.defaults ?? {};
  const savedWeight = (code: string) =>
    softWeightsQuery.data?.overrides[code] ?? defaults[code] ?? 0;
  const currentWeight = (code: string) => weightDraft[code] ?? savedWeight(code);
  const weightsDirty = Object.keys(weightDraft).some(
    (code) => weightDraft[code] !== savedWeight(code),
  );
  const overrideCount = Object.keys(softWeightsQuery.data?.overrides ?? {}).length;

  const saveWeights = async () => {
    setSavingWeights(true);
    setNotice(null);
    try {
      const weights: Record<string, number> = {};
      for (const sc of SOFT_OBJECTIVES_REGISTRY) {
        if (sc.code in defaults) weights[sc.code] = currentWeight(sc.code);
      }
      const res = await fetch("/api/v1/soft-weights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ termCode, weights }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? "The weights could not be saved.");
      }
      await queryClient.invalidateQueries({ queryKey: ["soft-weights", termCode] });
      setNotice({ tone: "success", text: "Priority weights saved. They will apply to the next generated schedule." });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error, "The weights could not be saved.") });
    } finally {
      setSavingWeights(false);
    }
  };

  const resetWeightsToDefaults = () => {
    const next: Record<string, number> = {};
    for (const sc of SOFT_OBJECTIVES_REGISTRY) {
      const fallback = defaults[sc.code];
      if (fallback !== undefined) next[sc.code] = fallback;
    }
    setWeightDraft(next);
  };

  // Fixed blocks
  const openNewBlock = () =>
    blockEditor.openCreate({
      label: "",
      sectionCode: sectionOptions[0]?.value ?? "",
      weekday: "MONDAY",
      startMin: 8 * 60,
      endMin: 10 * 60,
      location: "",
    });

  const saveBlock = async (values: FormValues) => {
    const original = blockEditor.state?.original;
    await saveRecord("fixed-blocks", {
      ...values,
      termCode,
      ...(original ? { replaceId: original.id } : {}),
    });
    blockEditor.close();
    await queryClient.invalidateQueries({ queryKey: ["fixed-blocks-data"] });
    await queryClient.invalidateQueries({ queryKey: ["readiness"] });
    setNotice({ tone: "success", text: `Fixed block "${String(values.label)}" saved.` });
  };

  // Directives
  const directiveNames = React.useMemo<DirectiveNames>(() => {
    const byCode = (options: Array<{ value: string; label: string }>) =>
      new Map(options.map((o) => [o.value, o.label.includes(" — ") ? o.label.split(" — ").slice(1).join(" — ") : o.label]));
    return {
      faculty: byCode(facultyOptions),
      sections: byCode(sectionOptions),
      rooms: new Map(roomOptions.map((o) => [o.value, o.value])),
      termCode,
    };
  }, [facultyOptions, sectionOptions, roomOptions, termCode]);

  const offeringChoices = React.useMemo(
    () =>
      offeringOptions.map((o) => {
        const name = o.label.includes(" — ") ? o.label.split(" — ").slice(1).join(" — ") : "";
        return { value: o.value, label: `${offeringName(o.value, termCode)}${name ? ` — ${name}` : ""}` };
      }),
    [offeringOptions, termCode],
  );

  const saveDirective = async (type: EditableDirectiveType, values: DirectiveDraft) => {
    const original = wizard?.mode === "edit" ? wizard.item : null;
    await saveRecord("directives", {
      ...values,
      termCode,
      type,
      ...(original ? { replaceId: original.id } : {}),
    });
    setWizard(null);
    await queryClient.invalidateQueries({ queryKey: ["directives-data"] });
    setNotice({
      tone: "success",
      text: original
        ? "Directive updated. It needs approval again before it is enforced."
        : "Directive added. Required directives are enforced once approved.",
    });
  };

  const setApproval = async (directive: DirectiveItem, approved: boolean) => {
    setBusyDirectiveId(directive.id);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/directives", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: directive.id, approved }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? "The directive could not be updated.");
      }
      await queryClient.invalidateQueries({ queryKey: ["directives-data"] });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error, "The directive could not be updated.") });
    } finally {
      setBusyDirectiveId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    setNotice(null);
    try {
      if (pendingDelete.kind === "block") {
        await deleteRecord("fixed-blocks", { id: pendingDelete.item.id });
        await queryClient.invalidateQueries({ queryKey: ["fixed-blocks-data"] });
        await queryClient.invalidateQueries({ queryKey: ["readiness"] });
      } else {
        await deleteRecord("directives", { id: pendingDelete.item.id });
        await queryClient.invalidateQueries({ queryKey: ["directives-data"] });
      }
      setPendingDelete(null);
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error, "The record could not be deleted.") });
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredFixedBlocks = fixedBlocks.filter(
    (block) =>
      !q ||
      block.sectionCode.toLowerCase().includes(q) ||
      block.label.toLowerCase().includes(q) ||
      block.location.toLowerCase().includes(q) ||
      block.weekday.toLowerCase().includes(q),
  );

  const filteredHardConstraints = HARD_CONSTRAINTS_REGISTRY.filter(
    (hc) =>
      !q ||
      hc.code.toLowerCase().includes(q) ||
      hc.name.toLowerCase().includes(q) ||
      hc.category.toLowerCase().includes(q) ||
      hc.description.toLowerCase().includes(q),
  );

  const filteredDirectives = directives.filter(
    (d) =>
      !q ||
      d.type.toLowerCase().includes(q) ||
      (DIRECTIVE_TYPE_LABELS[d.type] ?? "").toLowerCase().includes(q) ||
      directiveTarget(d, directiveNames).toLowerCase().includes(q),
  );

  const constraintsPagination = usePagination(filteredHardConstraints, 15);
  const directivesPagination = usePagination(filteredDirectives, 15);
  const fixedBlocksPagination = usePagination(filteredFixedBlocks, 15);

  const pendingApproval = directives.filter((d) => d.hardness === "HARD" && !d.approved).length;
  const searchable = activeTab === "constraints" || activeTab === "fixed-blocks" || activeTab === "directives";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--ordiq-ink)]">
          Scheduling Rules & Fixed Blocks
        </h1>
        <p className="mt-0.5 text-xs text-[var(--ordiq-muted)]">
          Required rules, priority weights, Dean directives, locked blocks (PATHFIT/GenEd), and data readiness for {termCode}.
        </p>
      </div>

      {/* Rules KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--ordiq-muted)]">
                Required Rules
              </span>
              <Lock className="h-4 w-4 text-[var(--ordiq-maroon)]" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-[var(--ordiq-ink)]">
              {HARD_CONSTRAINTS_REGISTRY.length} Enforced
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--ordiq-muted)]">
              3 double-booking rules can never be waived
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--ordiq-muted)]">
                Scheduling Priorities
              </span>
              <Scale className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-[var(--ordiq-ink)]">
              {SOFT_OBJECTIVES_REGISTRY.length} Priorities
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--ordiq-muted)]">
              {overrideCount === 0 ? "Using default weights" : `${overrideCount} custom weights for this term`}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--ordiq-muted)]">
                Dean Directives
              </span>
              <Gavel className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-[var(--ordiq-ink)]">
              {directives.length} Directives
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--ordiq-muted)]">
              {pendingApproval} required directives awaiting approval
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--ordiq-muted)]">
                Data Readiness
              </span>
              <Sparkles className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight text-[var(--ordiq-ink)]">
              {readiness?.canGenerate ? "Ready" : "Blocked"}
            </div>
            <p className="mt-0.5 text-[11px] text-[var(--ordiq-muted)]">
              {readiness?.criticalCount ?? 0} Critical Gaps
            </p>
          </CardContent>
        </Card>
      </div>

      {notice && (
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-lg border p-3 text-xs",
            notice.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300"
              : "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300",
          )}
          role="status"
        >
          <span className="flex items-center gap-2">
            {notice.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            {notice.text}
          </span>
          <button
            type="button"
            className="text-[11px] font-semibold underline-offset-2 hover:underline"
            onClick={() => setNotice(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Rules Workspace Sub-Navigation Card */}
      <Card className="overflow-hidden">
        <div className="p-2 sm:p-2.5 bg-[var(--ordiq-surface-muted)]/70">
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 sm:gap-2 w-full">
            {(
              [
                { id: "constraints", label: "Required Rules", icon: Lock, count: null },
                { id: "soft-rules", label: "Priority Weights", icon: Scale, count: null },
                { id: "directives", label: "Dean Directives", icon: Gavel, count: directives.length },
                { id: "fixed-blocks", label: "Locked Fixed Blocks", icon: Clock, count: fixedBlocks.length },
                { id: "readiness", label: "Data Readiness", icon: Sparkles, count: null },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-lg py-2.5 px-3 text-xs transition-all cursor-pointer",
                    active
                      ? "bg-[var(--ordiq-surface)] text-[var(--ordiq-maroon)] dark:text-[var(--ordiq-orange)] font-bold shadow-xs ring-1 ring-[var(--ordiq-border)]"
                      : "text-[var(--ordiq-muted)] hover:text-[var(--ordiq-ink)] hover:bg-[var(--ordiq-surface)]/60 font-medium",
                  )}
                >
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-colors",
                      active
                        ? "text-[var(--ordiq-maroon)] dark:text-[var(--ordiq-orange)]"
                        : "text-[var(--ordiq-muted)]",
                    )}
                  />
                  <span className="truncate">{tab.label}</span>
                  {tab.count !== null && (
                    <span
                      className={cn(
                        "ml-1 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 transition-colors",
                        active
                          ? "bg-[var(--ordiq-maroon)]/10 text-[var(--ordiq-maroon)] dark:bg-[var(--ordiq-orange)]/20 dark:text-[var(--ordiq-orange)]"
                          : "bg-[var(--ordiq-surface)] text-[var(--ordiq-muted)] border border-[var(--ordiq-border)]/40",
                      )}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between p-3 sm:px-4">
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === "fixed-blocks" && (
              <Button
                variant="outline"
                size="sm"
                onClick={openNewBlock}
                className="border-[var(--ordiq-border)] text-xs font-semibold hover:border-[var(--ordiq-maroon)] hover:text-[var(--ordiq-maroon)]"
              >
                <Plus className="h-3.5 w-3.5 text-[var(--ordiq-maroon)]" />
                <span>Add Block</span>
              </Button>
            )}
            {activeTab === "directives" && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setWizard({ mode: "create" })}
                className="border-[var(--ordiq-border)] text-xs font-semibold hover:border-[var(--ordiq-maroon)] hover:text-[var(--ordiq-maroon)]"
              >
                <Plus className="h-3.5 w-3.5 text-[var(--ordiq-maroon)]" />
                <span>Add Directive</span>
              </Button>
            )}
            {activeTab === "soft-rules" && (
              <>
                <Button
                  size="sm"
                  onClick={() => void saveWeights()}
                  disabled={!weightsDirty || savingWeights || !softWeightsQuery.data}
                  className="text-xs font-semibold"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingWeights ? "Saving..." : "Save Weights"}</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setWeightDraft({})}
                  disabled={!weightsDirty || savingWeights}
                  className="text-xs"
                >
                  Discard Changes
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resetWeightsToDefaults}
                  disabled={savingWeights || !softWeightsQuery.data}
                  className="text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Restore Defaults</span>
                </Button>
              </>
            )}
          </div>

          {searchable && (
            <div className="flex h-8 items-center gap-2 rounded-md border border-[var(--ordiq-border)] bg-[var(--ordiq-surface-muted)] px-2.5 text-xs">
              <Search className="h-3.5 w-3.5 text-[var(--ordiq-muted)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search rules, directives or blocks..."
                className="w-44 sm:w-56 bg-transparent text-xs text-[var(--ordiq-ink)] placeholder:text-[var(--ordiq-muted)] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Tab 1: Hard Constraints Table */}
        {activeTab === "constraints" && (
          <div>
            <div className="overflow-x-auto ordiq-scroll-shadow">
              <table className="w-full min-w-[860px] border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--ordiq-surface-muted)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ordiq-muted)]">
                    <th className="px-4 py-2.5 text-left whitespace-nowrap">Rule</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Category</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Waivability</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">What It Checks</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Adjust In</th>
                  </tr>
                </thead>
                <tbody>
                  {constraintsPagination.paginatedItems.map((hc) => (
                    <tr key={hc.code} className="hover:bg-[var(--ordiq-surface-muted)]/60 transition-colors">
                      <td className="px-4 py-2.5 text-left font-semibold text-[var(--ordiq-ink)] whitespace-nowrap">
                        {hc.name}
                      </td>
                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
                        <Badge variant="neutral">{hc.category}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
                        {hc.waivable ? (
                          <Badge variant="neutral">Waivable with reason</Badge>
                        ) : (
                          <Badge variant="danger">Never waivable</Badge>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center text-[11px] text-[var(--ordiq-muted)] min-w-[280px] leading-relaxed">
                        {hc.description}
                      </td>
                      <td className="px-4 py-2.5 text-center whitespace-nowrap">
                        {/* The rule itself is fixed; this is where its inputs are edited. */}
                        {"tab" in hc.adjust ? (
                          <button
                            type="button"
                            onClick={((tab) => () => setActiveTab(tab))(hc.adjust.tab)}
                            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[var(--ordiq-maroon)] hover:underline dark:text-[var(--ordiq-orange)]"
                          >
                            {hc.adjust.label} <ArrowRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <Link
                            href={hc.adjust.href}
                            className="inline-flex items-center gap-1 font-semibold text-[var(--ordiq-maroon)] hover:underline dark:text-[var(--ordiq-orange)]"
                          >
                            {hc.adjust.label} <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePagination
              currentPage={constraintsPagination.currentPage}
              pageSize={constraintsPagination.pageSize}
              totalItems={constraintsPagination.totalItems}
              onPageChange={constraintsPagination.setCurrentPage}
              onPageSizeChange={constraintsPagination.setPageSize}
              pageSizeOptions={[5, 10, 15, 20, 50]}
              itemLabel="rules"
            />
          </div>
        )}

        {/* Tab 2: Priority weights */}
        {activeTab === "soft-rules" && (
          <div className="p-4 space-y-4">
            <p className="rounded-lg border border-[var(--ordiq-border)] bg-[var(--ordiq-surface-muted)]/60 px-4 py-3 text-xs leading-relaxed text-[var(--ordiq-muted)]">
              A higher weight makes a goal matter more when ORDIQ builds the schedule for {selectedTerm.label}.
              Department priorities always come before faculty preferences, and a weight of 0 turns a goal off.
              Changes apply the next time the schedule is generated.
            </p>

            {softWeightsQuery.isError ? (
              <div className="py-8 text-center text-xs text-[var(--ordiq-muted)]">
                Please sign in with the Dean account to view priority weights.
              </div>
            ) : !softWeightsQuery.data ? (
              <div className="py-8 text-center text-xs text-[var(--ordiq-muted)]">Loading weights...</div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
                {SOFT_OBJECTIVES_REGISTRY.map((sc) => {
                  const value = currentWeight(sc.code);
                  const fallback = defaults[sc.code];
                  const saved = savedWeight(sc.code);
                  const status: WeightStatus =
                    weightDraft[sc.code] !== undefined && weightDraft[sc.code] !== saved
                      ? "unsaved"
                      : fallback !== undefined && saved !== fallback
                        ? "changed"
                        : "default";
                  return (
                    <PriorityWeightCard
                      key={sc.code}
                      name={sc.name}
                      description={sc.description}
                      value={value}
                      fallback={fallback}
                      status={status}
                      onChange={(val) => setWeightDraft((prev) => ({ ...prev, [sc.code]: val }))}
                      onReset={() => {
                        if (fallback !== undefined) setWeightDraft((prev) => ({ ...prev, [sc.code]: fallback }));
                      }}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Dean directives */}
        {activeTab === "directives" && (
          <div>
            <p className="border-y border-[var(--ordiq-border)] bg-[var(--ordiq-surface-muted)]/50 px-4 py-2.5 text-[11px] leading-relaxed text-[var(--ordiq-muted)]">
              Directives are extra rules for the next generated schedule. A required directive always applies once
              approved; a preferred one is followed whenever possible. Directives added through the AI Assistant are
              approved at once.
            </p>
            <TableRefreshBar active={directivesQuery.isFetching && !directivesQuery.isLoading} />
            {!directivesQuery.isLoading && directives.length === 0 && !directivesQuery.isError ? (
              <div className="flex flex-col items-center px-6 py-12 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--ordiq-maroon)]/10 text-[var(--ordiq-maroon)] dark:bg-[var(--ordiq-orange)]/15 dark:text-[var(--ordiq-orange)]">
                  <Gavel className="h-5 w-5" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-[var(--ordiq-ink)]">No directives for this term</h3>
                <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--ordiq-muted)]">
                  Add a rule such as a lunch break for everyone, a year level&apos;s class hours, or keeping a faculty
                  member off a day. Rules typed to the AI Assistant also appear here.
                </p>
                <Button size="sm" onClick={() => setWizard({ mode: "create" })} className="mt-4 text-xs font-semibold">
                  <Plus className="h-3.5 w-3.5" />
                  Add Directive
                </Button>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto ordiq-scroll-shadow">
                  <table className="w-full min-w-[820px] border-collapse text-xs">
                    <thead>
                      <tr className="bg-[var(--ordiq-surface-muted)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ordiq-muted)]">
                        <th className="px-4 py-2.5 text-left">Directive</th>
                        <th className="w-[150px] px-4 py-2.5 text-center whitespace-nowrap">Strength</th>
                        <th className="w-[150px] px-4 py-2.5 text-center whitespace-nowrap">Status</th>
                        <th className="w-[130px] px-4 py-2.5 text-center whitespace-nowrap">Added</th>
                        <th className="w-[190px] px-4 py-2.5 text-center whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--ordiq-border)]">
                      {directivesQuery.isLoading ? (
                        <TableSkeletonRows
                          columns={5}
                          rows={skeletonRowCount(directivesPagination.pageSize)}
                          actionColumns={[4]}
                          label="Loading directives"
                        />
                      ) : filteredDirectives.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-12 text-center text-xs text-[var(--ordiq-muted)]">
                            {directivesQuery.isError
                              ? "Please sign in with the Dean account to view directives."
                              : "No directives match the search."}
                          </td>
                        </tr>
                      ) : (
                        directivesPagination.paginatedItems.map((d) => {
                          const editable = (EDITABLE_DIRECTIVE_TYPES as readonly string[]).includes(d.type);
                          const busy = busyDirectiveId === d.id;
                          const directiveLabel = DIRECTIVE_TYPE_LABELS[d.type] ?? titleCase(d.type);
                          return (
                            <tr key={d.id} className="transition-colors hover:bg-[var(--ordiq-surface-muted)]/60">
                              <td className="px-4 py-3 align-middle">
                                <div className="font-semibold text-[var(--ordiq-ink)]">{directiveLabel}</div>
                                <div className="mt-0.5 text-[11px] leading-relaxed text-[var(--ordiq-muted)]">
                                  {directiveTarget(d, directiveNames)}
                                </div>
                              </td>
                              <td className="px-4 py-3 align-middle text-center whitespace-nowrap">
                                <Badge variant={d.hardness === "HARD" ? "default" : "neutral"}>
                                  {d.hardness === "HARD" ? "Required" : "Preferred"}
                                </Badge>
                                {d.hardness === "SOFT" && (
                                  <div className="mt-1 text-[11px] text-[var(--ordiq-muted)]">Weight {d.weight}</div>
                                )}
                              </td>
                              <td className="px-4 py-3 align-middle text-center whitespace-nowrap">
                                {d.approved ? (
                                  <Badge variant="success">Approved</Badge>
                                ) : (
                                  <Badge variant="warning">Awaiting approval</Badge>
                                )}
                              </td>
                              <td className="px-4 py-3 align-middle text-center text-[11px] text-[var(--ordiq-muted)] whitespace-nowrap">
                                {formatAddedDate(d.createdAt)}
                              </td>
                              <td className="px-4 py-3 align-middle whitespace-nowrap">
                                <div className="flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void setApproval(d, !d.approved)}
                                    className={cn(
                                      "inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-semibold transition-colors disabled:opacity-50",
                                      d.approved
                                        ? "border-[var(--ordiq-border)] text-[var(--ordiq-muted)] hover:border-amber-400 hover:text-amber-700 dark:hover:text-amber-300"
                                        : "border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950/40",
                                    )}
                                    title={d.approved ? "Withdraw approval" : "Approve directive"}
                                  >
                                    {d.approved ? <ShieldOff className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}
                                    {d.approved ? "Withdraw" : "Approve"}
                                  </button>
                                  {editable && (
                                    <RowEditButton
                                      label={`Edit ${directiveLabel}`}
                                      onClick={() => setWizard({ mode: "edit", item: d })}
                                    />
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setPendingDelete({ kind: "directive", item: d })}
                                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-[var(--ordiq-muted)] transition-colors hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                                    title={`Delete ${directiveLabel}`}
                                    aria-label={`Delete ${directiveLabel}`}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <TablePagination
                  currentPage={directivesPagination.currentPage}
                  pageSize={directivesPagination.pageSize}
                  totalItems={directivesPagination.totalItems}
                  onPageChange={directivesPagination.setCurrentPage}
                  onPageSizeChange={directivesPagination.setPageSize}
                  pageSizeOptions={[5, 10, 15, 20, 50]}
                  itemLabel="directives"
                />
              </>
            )}
          </div>
        )}

        {/* Tab 4: Locked fixed blocks */}
        {activeTab === "fixed-blocks" && (
          <div>
            <TableRefreshBar active={fixedBlocksQuery.isFetching && !fixedBlocksQuery.isLoading} />
            <div className="overflow-x-auto ordiq-scroll-shadow">
              <table className="w-full min-w-[760px] border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--ordiq-surface-muted)] text-[11px] font-semibold uppercase tracking-wider text-[var(--ordiq-muted)]">
                    <th className="px-4 py-2.5 text-left whitespace-nowrap">Reserved Activity</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Section</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Day</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Time Window</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Location</th>
                    <th className="px-4 py-2.5 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {fixedBlocksQuery.isLoading ? (
                    <TableSkeletonRows
                      columns={6}
                      rows={skeletonRowCount(fixedBlocksPagination.pageSize)}
                      actionColumns={[5]}
                      label="Loading fixed blocks"
                    />
                  ) : filteredFixedBlocks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-xs text-[var(--ordiq-muted)]">
                        {fixedBlocksQuery.isError
                          ? "Please sign in with the Dean account to view locked fixed blocks."
                          : fixedBlocks.length === 0
                            ? 'No locked blocks for this term yet. Use "Add Block" above.'
                            : "No fixed blocks match the search."}
                      </td>
                    </tr>
                  ) : (
                    fixedBlocksPagination.paginatedItems.map((block) => (
                      <tr key={block.id} className="hover:bg-[var(--ordiq-surface-muted)]/60 transition-colors">
                        <td className="px-4 py-2.5 text-left font-semibold text-[var(--ordiq-ink)] whitespace-nowrap">
                          <div className="flex items-center justify-start gap-1.5">
                            <Lock className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />
                            <span>{block.label}</span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-center font-bold whitespace-nowrap">{block.sectionCode}</td>
                        <td className="px-4 py-2.5 text-center font-medium whitespace-nowrap">{titleCase(block.weekday)}</td>
                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          <span className="font-mono text-[11px]">
                            {formatMinutes(block.startMin)} – {formatMinutes(block.endMin)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-center text-[11px] text-[var(--ordiq-muted)] min-w-[200px]">
                          {block.location}
                        </td>
                        <td className="px-4 py-2.5 text-center whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <RowEditButton label={`Edit ${block.label}`} onClick={() => blockEditor.openEdit(block)} />
                            <button
                              type="button"
                              onClick={() => setPendingDelete({ kind: "block", item: block })}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ordiq-muted)] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors"
                              title={`Delete ${block.label}`}
                              aria-label={`Delete ${block.label}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <TablePagination
              currentPage={fixedBlocksPagination.currentPage}
              pageSize={fixedBlocksPagination.pageSize}
              totalItems={fixedBlocksPagination.totalItems}
              onPageChange={fixedBlocksPagination.setCurrentPage}
              onPageSizeChange={fixedBlocksPagination.setPageSize}
              pageSizeOptions={[5, 10, 15, 20, 50]}
              itemLabel="fixed blocks"
            />
          </div>
        )}

        {/* Tab 5: data readiness (ISO/IEC 25012 checks) */}
        {activeTab === "readiness" &&
          (readiness ? (
            <ReadinessPanel readiness={readiness} termLabel={selectedTerm.label} />
          ) : (
            <div className="py-8 text-center text-xs text-[var(--ordiq-muted)]">Checking the term&apos;s data…</div>
          ))}
      </Card>

      <RecordFormDialog
        open={blockEditor.state !== null}
        mode={blockEditor.state?.mode ?? "create"}
        entityLabel="Fixed Block"
        description={`Sections are never scheduled during a locked block. Term ${termCode}.`}
        fields={fixedBlockFields(sectionOptions)}
        initialValues={blockEditor.state?.values}
        onClose={blockEditor.close}
        onSubmit={saveBlock}
      />

      <DirectiveWizard
        open={wizard !== null}
        mode={wizard?.mode ?? "create"}
        initialType={wizard?.mode === "edit" ? (wizard.item.type as EditableDirectiveType) : null}
        initial={
          wizard?.mode === "edit"
            ? {
                hardness: wizard.item.hardness,
                weight: wizard.item.weight,
                facultyCode: wizard.item.facultyCode,
                sectionCode: wizard.item.sectionCode,
                roomCode: wizard.item.roomCode,
                offeringCode: wizard.item.offeringCode,
                yearLevel: wizard.item.yearLevel ?? null,
                weekday: wizard.item.weekday,
                startMin: wizard.item.startMin,
                endMin: wizard.item.endMin,
              }
            : null
        }
        wasApproved={wizard?.mode === "edit" ? wizard.item.approved : false}
        options={{ faculty: facultyOptions, offerings: offeringChoices }}
        tables={directiveTables}
        existing={directives
          .filter((d) => !(wizard?.mode === "edit" && d.id === wizard.item.id))
          .map((d) => ({
            id: d.id,
            type: d.type,
            text: directiveTarget(d, directiveNames),
            hardness: d.hardness,
            weight: d.weight,
            approved: d.approved,
          }))}
        describe={(type, draft) =>
          directiveTarget(
            { ...draft, id: "preview", termCode, type, approved: false, createdBy: "", createdAt: "" },
            directiveNames,
          )
        }
        onClose={() => setWizard(null)}
        onSubmit={saveDirective}
      />

      <ConfirmationModal
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        isLoading={deleting}
        title={pendingDelete?.kind === "directive" ? "Delete Directive?" : "Delete Fixed Block?"}
        description={
          pendingDelete?.kind === "directive"
            ? `The directive "${DIRECTIVE_TYPE_LABELS[pendingDelete.item.type] ?? titleCase(pendingDelete.item.type)}" will be removed: ${directiveTarget(pendingDelete.item, directiveNames)} This action is recorded in the audit log.`
            : pendingDelete
              ? `The fixed block "${pendingDelete.item.label}" for section ${pendingDelete.item.sectionCode} will be removed. Affected schedules are flagged for a recheck.`
              : ""
        }
        confirmText="Delete"
        variant="danger"
        icon={<Trash2 className="h-5 w-5 text-red-600 dark:text-red-400" />}
      />
    </div>
  );
}
