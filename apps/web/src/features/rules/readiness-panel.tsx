"use client";

import { AlertCircle, AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { cn } from "@/lib/utils";
import type { ReadinessReportDto } from "./rules-workspace";

/**
 * Data Readiness, written for the Dean: one plain verdict, the four data
 * checks in everyday words, and each finding with the page that fixes it.
 * The checks follow ISO/IEC 25012 (completeness, accuracy, consistency,
 * currentness); the standard's names are kept only in the footnote.
 */

const CHECKS = [
  {
    key: "completeness",
    title: "Nothing missing",
    description: "Every record has the details a schedule needs, such as faculty availability.",
  },
  {
    key: "accuracy",
    title: "Correct values",
    description: "Hours, seat counts and times are within sensible ranges.",
  },
  {
    key: "consistency",
    title: "Records match",
    description: "Subjects, sections, rooms and course offerings agree with one another.",
  },
  {
    key: "currentness",
    title: "Up to date",
    description: "Records belong to this term and the current curriculum.",
  },
] as const;

/** Where each kind of finding is fixed. */
const FIX_PAGE: Record<string, { href: string; label: string }> = {
  MISSING_FACULTY_AVAILABILITY: { href: "/faculty", label: "Open Faculty" },
  REQUIRED_HOURS_EXCEED_FACULTY_CAPACITY: { href: "/faculty", label: "Open Faculty" },
  SUBJECT_NO_QUALIFIED_FACULTY: { href: "/faculty", label: "Open Faculty" },
  REQUIRED_HOURS_EXCEED_ROOM_CAPACITY: { href: "/facilities", label: "Open Facilities" },
  SECTION_EXCEEDS_ROOM_CAPACITY: { href: "/facilities", label: "Open Facilities" },
  EMPTY_TERM_OFFERINGS: { href: "/sections", label: "Open Sections" },
  OFFERING_CONTACT_HOURS_MISMATCH: { href: "/sections", label: "Open Sections" },
  OUTDATED_CURRICULUM_RECORD: { href: "/subjects", label: "Open Subjects" },
};

/** The term's code reads as its name; "CENG-F031 (Obnamia)" reads as "Obnamia". */
function plainMessage(message: string, termCode: string, termLabel: string): string {
  return message
    .split(termCode)
    .join(termLabel)
    .replace(/\b[A-Z]{2,}-[A-Z]?\d+[A-Z]?\s+\(([^)]+)\)/g, "$1");
}

function scoreTone(score: number) {
  if (score >= 95) return { bar: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-300", note: "All good" };
  if (score >= 80) return { bar: "bg-amber-500", text: "text-amber-700 dark:text-amber-300", note: "A few gaps" };
  return { bar: "bg-red-500", text: "text-red-700 dark:text-red-300", note: "Needs attention" };
}

export function ReadinessPanel({ readiness, termLabel }: { readiness: ReadinessReportDto; termLabel: string }) {
  const critical = readiness.issues.filter((i) => i.severity === "CRITICAL");
  const warnings = readiness.issues.filter((i) => i.severity !== "CRITICAL");
  const ready = readiness.canGenerate;

  return (
    <div className="space-y-4 p-4 sm:p-5">
      {/* Verdict */}
      <div
        className={cn(
          "flex items-start gap-3.5 rounded-xl border p-4",
          ready
            ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/60 dark:bg-emerald-950/25"
            : "border-red-200 bg-red-50/70 dark:border-red-900/60 dark:bg-red-950/25",
        )}
      >
        <span
          className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
            ready
              ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
              : "bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300",
          )}
        >
          {ready ? <CheckCircle2 className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[var(--ordiq-ink)]">
            {ready ? "The data is ready for scheduling" : "Some data must be fixed before a schedule can be made"}
          </h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[var(--ordiq-muted)]">
            ORDIQ checked the faculty, subjects, sections, facilities and course offerings for {termLabel}.{" "}
            {ready
              ? warnings.length > 0
                ? `${warnings.length === 1 ? "One item is" : `${warnings.length} items are`} worth reviewing below, but ${warnings.length === 1 ? "it does" : "they do"} not stop the schedule.`
                : "Nothing needs attention."
              : `${critical.length === 1 ? "One item must" : `${critical.length} items must`} be fixed first; ${critical.length === 1 ? "it is" : "they are"} listed below.`}
          </p>
        </div>
      </div>

      {/* The four checks */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {CHECKS.map((check) => {
          const score = readiness.iso25012Scores[check.key];
          const tone = scoreTone(score);
          return (
            <div key={check.key} className="rounded-xl border border-[var(--ordiq-border)] p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h4 className="text-xs font-semibold text-[var(--ordiq-ink)]">{check.title}</h4>
                <span className={cn("text-xs font-semibold tabular-nums", tone.text)}>{score}%</span>
              </div>
              <div
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--ordiq-surface-muted)]"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={score}
                aria-label={check.title}
              >
                <div className={cn("h-full rounded-full", tone.bar)} style={{ width: `${score}%` }} />
              </div>
              <p className="mt-2.5 text-[11px] leading-relaxed text-[var(--ordiq-muted)]">{check.description}</p>
              <p className={cn("mt-1.5 text-[11px] font-medium", tone.text)}>{tone.note}</p>
            </div>
          );
        })}
      </div>

      {/* Findings */}
      {readiness.issues.length > 0 ? (
        <div className="overflow-hidden rounded-xl border border-[var(--ordiq-border)]">
          {[
            { items: critical, title: "Must be fixed", hint: "The schedule cannot be generated until these are fixed." },
            { items: warnings, title: "Worth reviewing", hint: "These do not stop the schedule, but they may affect it." },
          ]
            .filter((group) => group.items.length > 0)
            .map((group, gi) => (
              <div key={group.title} className={cn(gi > 0 && "border-t border-[var(--ordiq-border)]")}>
                <div className="bg-[var(--ordiq-surface-muted)] px-4 py-2.5">
                  <h4 className="text-xs font-semibold text-[var(--ordiq-ink)]">
                    {group.title} ({group.items.length})
                  </h4>
                  <p className="text-[11px] text-[var(--ordiq-muted)]">{group.hint}</p>
                </div>
                <ul className="divide-y divide-[var(--ordiq-border)]">
                  {group.items.map((issue, idx) => {
                    const fix = FIX_PAGE[issue.code];
                    const isCritical = issue.severity === "CRITICAL";
                    return (
                      <li
                        key={`${issue.code}-${issue.entityCode}-${idx}`}
                        className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="flex min-w-0 items-start gap-2.5">
                          {isCritical ? (
                            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                          ) : (
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                          )}
                          <p className="text-xs leading-relaxed text-[var(--ordiq-ink)]">
                            {plainMessage(issue.message, readiness.termCode, termLabel)}
                          </p>
                        </div>
                        {fix && (
                          <Link
                            href={fix.href}
                            className="inline-flex shrink-0 items-center gap-1 self-start rounded-md px-2 py-1 text-[11px] font-semibold text-[var(--ordiq-maroon)] transition-colors hover:bg-[var(--ordiq-maroon)]/5 sm:self-center dark:text-[var(--ordiq-orange)]"
                          >
                            {fix.label}
                            <ArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
        </div>
      ) : null}

      <p className="text-[10px] text-[var(--ordiq-muted)]">
        The four checks follow the ISO/IEC 25012 data-quality model: completeness, accuracy, consistency and
        currentness.
      </p>
    </div>
  );
}
