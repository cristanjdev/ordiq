"use client";

import { RotateCcw } from "lucide-react";
import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const WEIGHT_MAX = 30;

export type WeightStatus = "default" | "changed" | "unsaved";

const STATUS: Record<WeightStatus, { label: string; variant: "neutral" | "orange" | "warning" }> = {
  default: { label: "Default", variant: "neutral" },
  changed: { label: "Changed", variant: "orange" },
  unsaved: { label: "Unsaved", variant: "warning" },
};

/** Thumb centre for a value: the 16px thumb travels from 8px to (100% - 8px). */
const along = (value: number) => `calc(8px + (100% - 16px) * ${value / WEIGHT_MAX})`;

/**
 * One priority weight. Every line keeps its size whatever the status, so
 * moving a slider never shifts the card or its neighbours.
 */
export function PriorityWeightCard({
  name,
  description,
  value,
  fallback,
  status,
  onChange,
  onReset,
}: {
  name: string;
  description: string;
  value: number;
  fallback: number | undefined;
  status: WeightStatus;
  onChange: (value: number) => void;
  onReset: () => void;
}) {
  const id = React.useId();
  const badge = STATUS[status];
  const disabled = fallback === undefined;

  return (
    <div className="flex h-full flex-col rounded-xl border border-[var(--ordiq-border)] p-4 transition-colors hover:border-[var(--ordiq-maroon)]/25">
      <div className="flex items-start justify-between gap-3">
        <label htmlFor={id} className="min-w-0 text-xs font-semibold leading-snug text-[var(--ordiq-ink)]">
          {name}
        </label>
        <Badge
          variant={badge.variant}
          className={cn("w-[74px] justify-center text-[11px]", badge.variant !== "neutral" && "border border-transparent")}
        >
          {badge.label}
        </Badge>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-[var(--ordiq-muted)]">{description}</p>

      <div className="mt-auto pt-3">
        <div className="flex items-center gap-3">
          <div className="relative h-6 flex-1 [--fill:var(--ordiq-maroon)] dark:[--fill:var(--ordiq-orange)]">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--ordiq-border)]">
              <div className="h-full rounded-full bg-[var(--fill)]" style={{ width: along(value) }} />
            </div>
            {fallback !== undefined && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-[3px] h-[18px] w-px -translate-x-1/2 bg-[var(--ordiq-muted)]/50"
                style={{ left: along(fallback) }}
                title={`Default ${fallback}`}
              />
            )}
            <input
              id={id}
              type="range"
              min={0}
              max={WEIGHT_MAX}
              step={1}
              value={value}
              disabled={disabled}
              onChange={(e) => onChange(Number(e.target.value))}
              aria-valuetext={value === 0 ? "Off" : `${value} of ${WEIGHT_MAX}`}
              className={cn(
                "absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-none disabled:cursor-not-allowed",
                "[&::-webkit-slider-runnable-track]:bg-transparent [&::-moz-range-track]:bg-transparent",
                "[&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[var(--fill)] [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm [&::-webkit-slider-thumb]:transition-transform active:[&::-webkit-slider-thumb]:scale-110",
                "[&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[var(--fill)] [&::-moz-range-thumb]:bg-white",
                "focus-visible:[&::-webkit-slider-thumb]:ring-4 focus-visible:[&::-webkit-slider-thumb]:ring-[var(--ordiq-maroon)]/20",
              )}
            />
          </div>
          <span className="w-7 text-right text-sm font-bold tabular-nums text-[var(--ordiq-ink)]" aria-hidden="true">
            {value}
          </span>
        </div>

        <div className="mt-1 flex h-6 items-center justify-between gap-2 pr-10 text-[10px] text-[var(--ordiq-muted)]">
          <span>{value === 0 ? "Turned off" : "0 turns it off"}</span>
          {fallback === undefined || value === fallback ? (
            <span>Default {fallback ?? "—"}</span>
          ) : (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1 font-semibold text-[var(--ordiq-maroon)] hover:underline dark:text-[var(--ordiq-orange)]"
            >
              <RotateCcw className="h-3 w-3" />
              Back to {fallback}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
