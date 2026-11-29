"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  BarChart3,
  Check,
  Copy,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import * as React from "react";
import { ConfirmationModal } from "@/components/ui/confirmation-modal";
import { OrdiqLogo } from "@/components/ui/ordiq-logo";
import { SkeletonBlock } from "@/components/ui/table-skeleton";
import { canAskAgain } from "@/lib/assistant-fallback";
import { pendingStatus, sendChatTurn, type WaitingForAi } from "@/lib/assistant-send";
import { overlayMenu, useLastDefined, usePresence } from "@/lib/use-presence";
import motion from "./assistant-motion.module.css";
import { cn } from "@/lib/utils";

/**
 * Full-page chat for the AI Assistant: a conversation rail on the left and the
 * thread on the right. Every message goes to POST /api/v1/ai (action "chat"),
 * which runs through the privacy gateway and the read-only tools; the
 * assistant can only propose changes, and the Dean applies them under
 * Proposals.
 */

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

export interface ChatPartDto {
  kind: string;
  title: string;
}

export interface ChatMessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  parts?: ChatPartDto[];
  createdAt: string;
}

export interface ChatConversationDto {
  id: string;
  title: string;
  messages: ChatMessageDto[];
  createdAt: string;
  updatedAt: string;
}

export type AssistantView = "briefing" | "proposals" | "usage";

interface BriefingStatsDto {
  briefing: { stats: { conflicts: number; unscheduled: number } | null };
}

async function postAi<T>(body: unknown, fallback: string): Promise<T> {
  const res = await fetch("/api/v1/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(json.error?.message ?? fallback);
  return json;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** A conversation is named by its saved title, or else by its first question. */
export function conversationTitle(c: ChatConversationDto): string {
  const saved = c.title?.trim();
  if (saved && saved !== "New Conversation") return saved.replace(/\s+/g, " ");
  const first = c.messages.find((m) => m.role === "user")?.content.trim();
  return first ? first.replace(/\s+/g, " ") : "New conversation";
}

function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

type RecentGroup = "Today" | "Yesterday" | "Previous 7 days" | "Previous 30 days" | "Older";

function recentGroup(iso: string, now = new Date()): RecentGroup {
  const d = new Date(iso);
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  const day = 86_400_000;
  if (t >= startOfToday) return "Today";
  if (t >= startOfToday - day) return "Yesterday";
  if (t >= startOfToday - 7 * day) return "Previous 7 days";
  if (t >= startOfToday - 30 * day) return "Previous 30 days";
  return "Older";
}

const GROUP_ORDER: RecentGroup[] = ["Today", "Yesterday", "Previous 7 days", "Previous 30 days", "Older"];

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

// ---------------------------------------------------------------------------
// Formatted reply: paragraphs, headings, bullet and numbered lists, **bold**, `code`
// ---------------------------------------------------------------------------

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] };

function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  // The block that the next line can extend (a paragraph or a list).
  let open: Block | null = null;
  const start = (block: Block) => {
    blocks.push(block);
    open = block;
  };
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      open = null;
      continue;
    }
    const current = open as Block | null;
    const heading = /^#{1,4}\s+(.*)$/.exec(line)?.[1];
    if (heading !== undefined) {
      blocks.push({ kind: "h", text: heading });
      open = null;
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line)?.[1];
    if (bullet !== undefined) {
      if (current?.kind === "ul") current.items.push(bullet);
      else start({ kind: "ul", items: [bullet] });
      continue;
    }
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line)?.[1];
    if (numbered !== undefined) {
      if (current?.kind === "ol") current.items.push(numbered);
      else start({ kind: "ol", items: [numbered] });
      continue;
    }
    if (current?.kind === "p") current.lines.push(line);
    else start({ kind: "p", lines: [line] });
  }
  return blocks;
}

function Inline({ text }: { text: string }) {
  const pieces = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {pieces.map((p, i) => {
        if (/^\*\*[^*]+\*\*$/.test(p)) {
          return (
            <strong key={i} className="font-semibold">
              {p.slice(2, -2)}
            </strong>
          );
        }
        if (/^`[^`]+`$/.test(p)) {
          return (
            <code key={i} className="rounded bg-[var(--ordiq-surface-muted)] px-1 py-0.5 font-mono text-[0.85em]">
              {p.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={i}>{p}</React.Fragment>;
      })}
    </>
  );
}

export function FormattedReply({ text }: { text: string }) {
  const blocks = React.useMemo(() => parseBlocks(text), [text]);
  return (
    <div className="space-y-3 break-words">
      {blocks.map((b, i) => {
        if (b.kind === "h") {
          return (
            <p key={i} className="font-semibold text-[var(--ordiq-ink)]">
              <Inline text={b.text} />
            </p>
          );
        }
        if (b.kind === "ul" || b.kind === "ol") {
          const List = b.kind === "ul" ? "ul" : "ol";
          return (
            <List
              key={i}
              className={cn("space-y-1 pl-5", b.kind === "ul" ? "list-disc" : "list-decimal", "marker:text-[var(--ordiq-muted)]")}
            >
              {b.items.map((item, j) => (
                <li key={j} className="pl-1">
                  <Inline text={item} />
                </li>
              ))}
            </List>
          );
        }
        return (
          <p key={i}>
            {b.lines.map((l, j) => (
              <React.Fragment key={j}>
                {j > 0 && <br />}
                <Inline text={l} />
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Copying a reply: clean text, not the markdown behind it
// ---------------------------------------------------------------------------

const stripInline = (s: string) => s.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1");

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const inlineHtml = (s: string) =>
  escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");

/** A reply as plain text: no `**` or backticks; lists keep their bullets and numbers. */
export function replyToPlainText(text: string): string {
  return parseBlocks(text)
    .map((b) => {
      if (b.kind === "h") return stripInline(b.text);
      if (b.kind === "ul") return b.items.map((item) => `• ${stripInline(item)}`).join("\n");
      if (b.kind === "ol") return b.items.map((item, i) => `${i + 1}. ${stripInline(item)}`).join("\n");
      return b.lines.map(stripInline).join("\n");
    })
    .join("\n\n");
}

/** A reply as simple HTML, so a paste into Word or an email keeps bold text and lists. */
export function replyToHtml(text: string): string {
  return parseBlocks(text)
    .map((b) => {
      if (b.kind === "h") return `<p><strong>${inlineHtml(b.text)}</strong></p>`;
      if (b.kind === "ul" || b.kind === "ol") {
        return `<${b.kind}>${b.items.map((item) => `<li>${inlineHtml(item)}</li>`).join("")}</${b.kind}>`;
      }
      return `<p>${b.lines.map(inlineHtml).join("<br>")}</p>`;
    })
    .join("");
}

/**
 * Copies a reply as it reads on screen: clean text for plain fields (like
 * the message box) and formatted HTML for documents and email.
 */
export async function copyReply(text: string): Promise<void> {
  const plain = replyToPlainText(text);
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([plain], { type: "text/plain" }),
          "text/html": new Blob([replyToHtml(text)], { type: "text/html" }),
        }),
      ]);
      return;
    } catch {
      // Some browsers refuse HTML on the clipboard; plain text still works.
    }
  }
  await navigator.clipboard.writeText(plain);
}

// ---------------------------------------------------------------------------
// Rail
// ---------------------------------------------------------------------------

const VIEW_LINKS: { id: AssistantView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "briefing", label: "Briefing", icon: Sparkles },
  { id: "proposals", label: "Proposals", icon: ShieldCheck },
  { id: "usage", label: "Usage & learning", icon: BarChart3 },
];

interface RailProps {
  termLabel: string;
  conversations: ChatConversationDto[];
  loading: boolean;
  activeConversationId: string | null;
  activeView: AssistantView | null;
  pendingProposals: number;
  onNewConversation: () => void;
  onOpenConversation: (id: string) => void;
  onOpenView: (view: AssistantView) => void;
  onDeleted: (id: string) => void;
  onClose?: () => void;
}

export function AssistantRail({
  termLabel,
  conversations,
  loading,
  activeConversationId,
  activeView,
  pendingProposals,
  onNewConversation,
  onOpenConversation,
  onOpenView,
  onDeleted,
  onClose,
}: RailProps) {
  const queryClient = useQueryClient();
  const [search, setSearch] = React.useState("");
  const [menuFor, setMenuFor] = React.useState<string | null>(null);
  const [renaming, setRenaming] = React.useState<{ id: string; title: string } | null>(null);
  const [toDelete, setToDelete] = React.useState<ChatConversationDto | null>(null);
  // Keeps the dialog text while it fades out after closing.
  const deleteShown = useLastDefined(toDelete);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const rename = useMutation({
    mutationFn: (input: { conversationId: string; title: string }) =>
      postAi({ action: "rename_conversation", ...input }, "The conversation could not be renamed."),
    onSuccess: async () => {
      setRenaming(null);
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ["ai-state"] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : "The conversation could not be renamed."),
  });

  const remove = useMutation({
    mutationFn: (conversationId: string) =>
      postAi({ action: "delete_conversation", conversationId }, "The conversation could not be deleted."),
    onSuccess: async (_, conversationId) => {
      setToDelete(null);
      setActionError(null);
      onDeleted(conversationId);
      await queryClient.invalidateQueries({ queryKey: ["ai-state"] });
    },
    onError: (err) => {
      setToDelete(null);
      setActionError(err instanceof Error ? err.message : "The conversation could not be deleted.");
    },
  });

  const q = search.trim().toLowerCase();
  const groups = React.useMemo(() => {
    const now = new Date();
    const shown = conversations
      .filter((c) => c.messages.length > 0)
      .filter(
        (c) =>
          !q ||
          conversationTitle(c).toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q)),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const byGroup = new Map<RecentGroup, ChatConversationDto[]>();
    for (const c of shown) {
      const g = recentGroup(c.updatedAt, now);
      byGroup.set(g, [...(byGroup.get(g) ?? []), c]);
    }
    return GROUP_ORDER.filter((g) => byGroup.has(g)).map((g) => ({ label: g, items: byGroup.get(g) ?? [] }));
  }, [conversations, q]);

  // Close the item menu on Escape or an outside click.
  React.useEffect(() => {
    if (!menuFor) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMenuFor(null);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [menuFor]);

  const saveRename = () => {
    if (!renaming) return;
    const title = renaming.title.trim();
    const current = conversations.find((c) => c.id === renaming.id);
    if (!title || (current && title === conversationTitle(current))) {
      setRenaming(null);
      return;
    }
    rename.mutate({ conversationId: renaming.id, title });
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[var(--ordiq-surface)]">
      <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-3 pb-2">
        <div className="min-w-0 px-1">
          <p className="truncate text-sm font-bold text-[var(--ordiq-ink)]">AI Assistant</p>
          <p className="truncate text-[11px] text-[var(--ordiq-muted)]">{termLabel}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close conversation list"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[var(--ordiq-muted)] transition hover:bg-[var(--ordiq-surface-muted)] hover:text-[var(--ordiq-ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="shrink-0 space-y-1 px-2">
        <button
          type="button"
          onClick={onNewConversation}
          className={cn(
            "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] font-semibold transition",
            activeConversationId === null && activeView === null
              ? "bg-[var(--ordiq-maroon)]/8 text-[var(--ordiq-maroon)] dark:bg-[var(--ordiq-orange)]/15 dark:text-[var(--ordiq-orange)]"
              : "text-[var(--ordiq-ink)] hover:bg-[var(--ordiq-surface-muted)]",
          )}
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--ordiq-maroon)] text-white dark:bg-[var(--ordiq-orange)]">
            <Plus className="h-3.5 w-3.5" />
          </span>
          New conversation
        </button>
        <div className="relative px-0.5 py-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ordiq-muted)]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations"
            aria-label="Search conversations"
            className="h-8 w-full rounded-lg border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] pr-2.5 pl-8 text-xs text-[var(--ordiq-ink)] outline-none placeholder:text-[var(--ordiq-muted)] focus:border-[var(--ordiq-maroon)]/40 focus:ring-2 focus:ring-[var(--ordiq-maroon)]/10"
          />
        </div>
        <nav aria-label="Assistant sections" className="space-y-0.5 pb-2">
          {VIEW_LINKS.map((v) => {
            const Icon = v.icon;
            const active = activeView === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => onOpenView(v.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition",
                  active
                    ? "bg-[var(--ordiq-maroon)]/8 font-semibold text-[var(--ordiq-maroon)] dark:bg-[var(--ordiq-orange)]/15 dark:text-[var(--ordiq-orange)]"
                    : "text-[var(--ordiq-ink)] hover:bg-[var(--ordiq-surface-muted)]",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">{v.label}</span>
                {v.id === "proposals" && pendingProposals > 0 && (
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    {pendingProposals}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto border-t border-[var(--ordiq-border)] px-2 pt-2 pb-3">
        {actionError && (
          <p role="alert" className="mx-1 mb-2 rounded-lg bg-red-500/10 px-2.5 py-2 text-[11px] text-red-700 dark:text-red-300">
            {actionError}
          </p>
        )}
        {loading ? (
          <div className="space-y-1.5 p-1" role="status" aria-label="Loading conversations">
            {[0, 1, 2, 3, 4].map((i) => (
              <SkeletonBlock key={i} className="h-7 w-full rounded-lg" />
            ))}
          </div>
        ) : groups.length === 0 ? (
          <p className="px-2.5 py-6 text-center text-[11px] text-[var(--ordiq-muted)]">
            {q ? "No conversations match the search." : "No conversations yet."}
          </p>
        ) : (
          groups.map((g) => (
            <div key={g.label} className="mb-3">
              <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wide text-[var(--ordiq-muted)]">
                {g.label}
              </p>
              <ul className="space-y-0.5">
                {g.items.map((c) => {
                  const active = c.id === activeConversationId;
                  const title = conversationTitle(c);
                  if (renaming?.id === c.id) {
                    return (
                      <li key={c.id}>
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            saveRename();
                          }}
                        >
                          <input
                            autoFocus
                            value={renaming.title}
                            maxLength={120}
                            disabled={rename.isPending}
                            onChange={(e) => setRenaming({ id: c.id, title: e.target.value })}
                            onBlur={saveRename}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                e.preventDefault();
                                e.stopPropagation();
                                setRenaming(null);
                              }
                            }}
                            aria-label="Conversation name"
                            className="h-8 w-full rounded-lg border border-[var(--ordiq-maroon)]/50 bg-[var(--ordiq-surface)] px-2.5 text-[13px] text-[var(--ordiq-ink)] outline-none ring-2 ring-[var(--ordiq-maroon)]/10"
                          />
                        </form>
                      </li>
                    );
                  }
                  return (
                    <li key={c.id} className={cn("group relative", motion.itemIn)}>
                      <button
                        type="button"
                        onClick={() => onOpenConversation(c.id)}
                        aria-current={active ? "page" : undefined}
                        title={title}
                        className={cn(
                          "flex w-full cursor-pointer items-center rounded-lg py-1.5 pr-8 pl-2.5 text-left text-[13px] transition",
                          active
                            ? "bg-[var(--ordiq-surface-muted)] font-medium text-[var(--ordiq-ink)]"
                            : "text-[var(--ordiq-ink)]/85 hover:bg-[var(--ordiq-surface-muted)]/70 hover:text-[var(--ordiq-ink)]",
                        )}
                      >
                        <span className="truncate">{title}</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Options for ${title}`}
                        aria-haspopup="menu"
                        aria-expanded={menuFor === c.id}
                        onClick={() => setMenuFor(menuFor === c.id ? null : c.id)}
                        className={cn(
                          "absolute top-1/2 right-1 flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-[var(--ordiq-muted)] transition hover:bg-[var(--ordiq-border)]/60 hover:text-[var(--ordiq-ink)] focus-visible:opacity-100",
                          menuFor === c.id || active ? "opacity-100" : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100",
                        )}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>
                      <ItemMenu
                        open={menuFor === c.id}
                        onClose={() => setMenuFor(null)}
                        onRename={() => {
                          setMenuFor(null);
                          setRenaming({ id: c.id, title });
                        }}
                        onDelete={() => {
                          setMenuFor(null);
                          setToDelete(c);
                        }}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      <ConfirmationModal
        isOpen={toDelete !== null}
        onClose={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) remove.mutate(toDelete.id);
        }}
        title="Delete this conversation?"
        description={
          deleteShown
            ? `"${conversationTitle(deleteShown)}" and its ${plural(deleteShown.messages.length, "message")} will be permanently removed.`
            : ""
        }
        confirmText="Delete"
        variant="danger"
        isLoading={remove.isPending}
      />
    </div>
  );
}

function ItemMenu({
  open,
  onClose,
  onRename,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { mounted, shown } = usePresence(open, 150);
  if (!mounted) return null;
  return (
    <>
      {open && <div className="fixed inset-0 z-10" aria-hidden="true" onClick={onClose} />}
      <div
        role="menu"
        inert={!open}
        className={cn(
          "absolute top-8 right-1 z-20 w-40 overflow-hidden rounded-xl border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] p-1 text-[13px] shadow-xl",
          overlayMenu(shown),
        )}
      >
        <button
          type="button"
          role="menuitem"
          onClick={onRename}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ordiq-ink)] hover:bg-[var(--ordiq-surface-muted)]"
        >
          <Pencil className="h-3.5 w-3.5" /> Rename
        </button>
        <button
          type="button"
          role="menuitem"
          onClick={onDelete}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-red-600 hover:bg-red-500/10 dark:text-red-400"
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Chat pane
// ---------------------------------------------------------------------------

const FALLBACK_PROMPTS = [
  "Check conflicts in the current schedule",
  "Which faculty are close to their maximum load?",
  "How is room utilization this term?",
  "Kumusta ang faculty load ngayong term?",
];

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}

/**
 * When `key` changes (a message opens its editor or the revert question), the
 * element glides from its old height to its new one, so the messages below
 * move smoothly instead of jumping.
 */
function useHeightMorph(ref: React.RefObject<HTMLElement | null>, key: string): void {
  const lastHeight = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const to = el.scrollHeight;
    const from = lastHeight.current;
    lastHeight.current = to;
    if (from === null || Math.abs(from - to) < 2 || prefersReducedMotion() || !el.animate) return;
    const anim = el.animate(
      [
        { height: `${from}px`, overflow: "hidden" },
        { height: `${to}px`, overflow: "hidden" },
      ],
      { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    return () => anim.cancel();
  }, [ref, key]);
  // Keep the resting height current (the editor grows as the Dean types).
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (el.getAnimations?.().length) return;
      lastHeight.current = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  });
}

/**
 * Shows a reply that has just arrived word by word, the way a streamed answer
 * reads. The text is the saved reply; only its display is paced.
 */
export function RevealReply({
  text,
  onProgress,
  onDone,
}: {
  text: string;
  onProgress: () => void;
  onDone: () => void;
}) {
  const tokens = React.useMemo(() => text.split(/(\s+)/), [text]);
  const [count, setCount] = React.useState(0);
  const callbacks = React.useRef({ onProgress, onDone });
  React.useEffect(() => {
    callbacks.current = { onProgress, onDone };
  }, [onProgress, onDone]);

  React.useEffect(() => {
    const total = tokens.length;
    if (prefersReducedMotion() || total === 0) {
      setCount(total);
      callbacks.current.onDone();
      return;
    }
    // About 90 words a second, between half a second and 2.5 seconds overall.
    const duration = Math.min(2500, Math.max(500, total * 6));
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      setCount(Math.ceil(progress * total));
      callbacks.current.onProgress();
      if (progress < 1) frame = requestAnimationFrame(tick);
      else callbacks.current.onDone();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [tokens]);

  return <FormattedReply text={tokens.slice(0, count).join("")} />;
}

export function TypingIndicator({ label, detail }: { label: string; detail?: string }) {
  return (
    <div role="status" className={cn("flex items-center gap-3 text-[var(--ordiq-muted)]", motion.riseIn)}>
      <span aria-hidden="true" className={cn(motion.dots, "text-[var(--ordiq-maroon)] dark:text-[var(--ordiq-orange)]")}>
        <span />
        <span />
        <span />
      </span>
      <span className="text-xs">
        {label}…
        {detail && <span className="ml-1.5 tabular-nums opacity-75">{detail}</span>}
      </span>
    </div>
  );
}

/**
 * The status under a message on its way: what the reply is about, how long it
 * has taken, and, when the AI cannot be reached, when the chat tries again.
 */
export function PendingReplyStatus({ prompt, waiting }: { prompt: string; waiting: WaitingForAi | null }) {
  const [startedAt] = React.useState(() => Date.now());
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const status = pendingStatus(prompt, now - startedAt, waiting, now);
  return <TypingIndicator label={status.label} detail={status.detail} />;
}

interface ChatPaneProps {
  termCode: string;
  termLabel: string;
  displayName: string;
  conversations: ChatConversationDto[];
  /** The requested conversation id (from the URL); null for a new conversation. */
  conversationId: string | null;
  loading: boolean;
  onConversationStarted: (id: string) => void;
  onOpenProposals: () => void;
}

export function ChatPane({
  termCode,
  termLabel,
  displayName,
  conversations,
  conversationId,
  loading,
  onConversationStarted,
  onOpenProposals,
}: ChatPaneProps) {
  const queryClient = useQueryClient();
  const [input, setInput] = React.useState("");
  // The message being sent; `sentId` is its saved id once the server answers,
  // so the placeholder steps aside the moment the saved copy is on screen.
  // `retryMessageId`: asking a fallback reply again; it and its question step
  // aside while the fresh answer is on its way. `editMessageId`: an edited
  // message; it and everything after it step aside the same way.
  const [pending, setPending] = React.useState<{
    prompt: string;
    conversationId: string | null;
    retryMessageId?: string;
    editMessageId?: string;
    sentId?: string;
  } | null>(null);
  const [error, setError] = React.useState<{ message: string; conversationId: string | null } | null>(null);
  // Set while the AI cannot be reached and the chat waits to send the message again.
  const [waiting, setWaiting] = React.useState<WaitingForAi | null>(null);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  // The reply that just arrived and is still being revealed.
  const [revealId, setRevealId] = React.useState<string | null>(null);
  // A conversation created from the new-conversation screen, shown at once
  // while the address bar catches up (so the screen never flashes back).
  const [handoffId, setHandoffId] = React.useState<string | null>(null);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLTextAreaElement>(null);
  const followRef = React.useRef(true);
  const lastTopRef = React.useRef(0);
  const startedRef = React.useRef<string | null>(null);
  const selectedRef = React.useRef(conversationId);
  selectedRef.current = conversationId;

  const activeId = conversationId ?? handoffId;
  const conversation = activeId ? conversations.find((c) => c.id === activeId) : undefined;

  const briefingQuery = useQuery({
    queryKey: ["ai-briefing", termCode],
    queryFn: async () => {
      const res = await fetch(`/api/v1/ai/briefing?termCode=${encodeURIComponent(termCode)}`);
      if (!res.ok) throw new Error("The briefing could not load.");
      return (await res.json()) as BriefingStatsDto;
    },
  });

  const suggestions = React.useMemo(() => {
    const stats = briefingQuery.data?.briefing.stats;
    const dynamic: string[] = [];
    if (stats && stats.unscheduled > 0) {
      dynamic.push(`Why are ${plural(stats.unscheduled, "class meeting")} not scheduled?`);
    }
    if (stats && stats.conflicts > 0) {
      dynamic.push(`Explain the ${plural(stats.conflicts, "conflict")} in the current schedule`);
    }
    const rest = FALLBACK_PROMPTS.filter((p) => !(dynamic.length > 0 && p.startsWith("Check conflicts")));
    return [...dynamic, ...rest].slice(0, 4);
  }, [briefingQuery.data]);

  const chat = useMutation({
    mutationFn: (vars: {
      prompt: string;
      conversationId: string | null;
      retryMessageId?: string;
      editMessageId?: string;
    }) =>
      sendChatTurn<{ conversationId: string; userMessage?: { id: string }; assistantMessage?: { id: string } }>(
        {
          action: "chat",
          termCode,
          conversationId: vars.conversationId ?? undefined,
          prompt: vars.prompt,
          retryMessageId: vars.retryMessageId,
          editMessageId: vars.editMessageId,
        },
        "The assistant could not answer. Please try again.",
        { onWaiting: setWaiting },
      ),
    onMutate: (vars) => {
      setPending(vars);
      setError(null);
    },
    onSuccess: async (data, vars) => {
      setRevealId(data.assistantMessage?.id ?? null);
      setPending((p) => (p ? { ...p, sentId: data.userMessage?.id } : p));
      await queryClient.invalidateQueries({ queryKey: ["ai-state"] });
      // Tools like generate_schedule or add_directive change workspace data.
      void queryClient.invalidateQueries({ queryKey: ["schedules"] });
      void queryClient.invalidateQueries({ queryKey: ["ai-briefing"] });
      // Open the new conversation only if the Dean is still on the new-conversation screen.
      if (vars.conversationId === null && selectedRef.current === null) {
        startedRef.current = data.conversationId;
        setHandoffId(data.conversationId);
        onConversationStarted(data.conversationId);
      }
    },
    onError: (err, vars) => {
      setError({
        message: err instanceof Error ? err.message : "The assistant could not answer.",
        conversationId: vars.conversationId,
      });
      if (selectedRef.current === vars.conversationId && !vars.retryMessageId && !vars.editMessageId) {
        setInput((current) => current || vars.prompt);
      }
    },
    onSettled: () => {
      setPending(null);
      setWaiting(null);
    },
  });

  const allMessages = conversation?.messages ?? [];
  const pendingHere =
    pending &&
    pending.conversationId === activeId &&
    !(pending.sentId && allMessages.some((m) => m.id === pending.sentId))
      ? pending
      : null;
  // While a fallback reply is asked again, it and its question are hidden.
  const retryIndex = pendingHere?.retryMessageId
    ? allMessages.findIndex((m) => m.id === pendingHere.retryMessageId)
    : -1;
  // While an edited message is sent, it and everything after it are hidden.
  const editIndex = pendingHere?.editMessageId
    ? allMessages.findIndex((m) => m.id === pendingHere.editMessageId)
    : -1;
  const messages =
    editIndex >= 0
      ? allMessages.slice(0, editIndex)
      : retryIndex > 0
        ? allMessages.slice(0, retryIndex - 1)
        : allMessages;
  const lastMessageId = messages.at(-1)?.id;
  // The latest message has Edit; earlier messages have Revert.
  const latestUserId = [...messages].reverse().find((m) => m.role === "user")?.id;
  const errorHere = error && error.conversationId === activeId ? error : null;
  const isEmpty = activeId === null && !pendingHere;

  const scrollToEnd = React.useCallback((smooth: boolean) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !prefersReducedMotion() ? "smooth" : "auto" });
  }, []);

  // Follow new text only while the Dean is at the bottom; scrolling up to
  // read stops the follow, and coming back to the bottom resumes it.
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom) followRef.current = true;
    else if (el.scrollTop < lastTopRef.current - 4) followRef.current = false;
    lastTopRef.current = el.scrollTop;
  };

  // Opening a different conversation: start at its end and fade it in. The
  // conversation just created from the greeting screen is already on screen.
  React.useLayoutEffect(() => {
    setHandoffId(null);
    if (conversationId && conversationId === startedRef.current) {
      startedRef.current = null;
      return;
    }
    setRevealId(null);
    followRef.current = true;
    scrollToEnd(false);
    if (!prefersReducedMotion()) {
      contentRef.current?.animate(
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
  }, [conversationId, scrollToEnd]);

  // A sent message always brings the thread to the bottom.
  React.useEffect(() => {
    if (!pendingHere) return;
    followRef.current = true;
    scrollToEnd(true);
  }, [pendingHere, scrollToEnd]);

  React.useEffect(() => {
    if (followRef.current) scrollToEnd(true);
  }, [messages.length, errorHere, scrollToEnd]);

  const followReveal = React.useCallback(() => {
    const el = scrollRef.current;
    if (el && followRef.current) el.scrollTop = el.scrollHeight;
  }, []);
  const endReveal = React.useCallback(() => setRevealId(null), []);

  // Focus the composer when switching conversations or leaving the greeting screen.
  React.useEffect(() => {
    inputRef.current?.focus();
  }, [conversationId, isEmpty]);

  // Grow the composer with its content, up to about eight lines.
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [input, isEmpty]);

  const send = (text: string) => {
    const prompt = text.trim();
    if (!prompt || chat.isPending) return;
    setInput("");
    chat.mutate({ prompt, conversationId: activeId });
  };

  /** Asks the question behind a built-in fallback reply again, now that the AI may be back. */
  const askAgain = (reply: ChatMessageDto) => {
    const index = messages.findIndex((m) => m.id === reply.id);
    const question = messages[index - 1];
    if (chat.isPending || !question || question.role !== "user") return;
    chat.mutate({ prompt: question.content, conversationId: activeId, retryMessageId: reply.id });
  };

  /** Sends an edited message; the conversation goes back to before it. */
  const resend = (m: ChatMessageDto, text: string) => {
    if (chat.isPending) return;
    chat.mutate({ prompt: text, conversationId: activeId, editMessageId: m.id });
  };

  /** Goes back to before a message, unsent; its text returns to the message box. */
  const revert = useMutation({
    mutationFn: (vars: { conversationId: string; messageId: string }) =>
      postAi<{ prompt: string }>(
        { action: "revert_conversation", ...vars },
        "The chat could not go back to that message. Please try again.",
      ),
    onMutate: () => setError(null),
    onSuccess: async (data, vars) => {
      await queryClient.invalidateQueries({ queryKey: ["ai-state"] });
      if (selectedRef.current === vars.conversationId || startedRef.current === vars.conversationId) {
        setInput(data.prompt);
        requestAnimationFrame(() => {
          const el = inputRef.current;
          el?.focus();
          el?.setSelectionRange(el.value.length, el.value.length);
        });
      }
    },
    onError: (err, vars) =>
      setError({
        message: err instanceof Error ? err.message : "The chat could not go back to that message.",
        conversationId: vars.conversationId,
      }),
  });

  const copy = async (m: ChatMessageDto) => {
    try {
      await copyReply(m.content);
      setCopiedId(m.id);
      window.setTimeout(() => setCopiedId((id) => (id === m.id ? null : id)), 1500);
    } catch {
      // Clipboard access can be blocked; the text stays selectable.
    }
  };

  const composer = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(input);
      }}
      className="rounded-2xl border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] px-4 pt-3 pb-2.5 shadow-sm transition-[border-color,box-shadow] duration-200 focus-within:border-[var(--ordiq-maroon)]/50 focus-within:ring-2 focus-within:ring-[var(--ordiq-maroon)]/10"
    >
      <textarea
        ref={inputRef}
        rows={isEmpty ? 2 : 1}
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send(input);
          }
        }}
        placeholder={isEmpty ? "Ask about this term's schedule, faculty or rooms…" : "Reply to the assistant…"}
        aria-label="Message the assistant"
        className="no-scrollbar max-h-[200px] w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--ordiq-ink)] placeholder:text-[var(--ordiq-muted)] focus:outline-none"
      />
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="truncate text-[11px] text-[var(--ordiq-muted)]">{termLabel}</span>
        <button
          type="submit"
          aria-label="Send message"
          disabled={!input.trim() || chat.isPending}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[var(--ordiq-maroon)] text-white transition-[background-color,opacity,scale] duration-200 hover:bg-[#480a13] active:scale-90 disabled:cursor-not-allowed disabled:opacity-35 dark:bg-[var(--ordiq-orange)] dark:hover:opacity-90"
        >
          {chat.isPending ? <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" /> : <ArrowUp className="h-4 w-4" />}
        </button>
      </div>
    </form>
  );

  const disclaimer = (
    <p className="mt-2 text-center text-[11px] text-[var(--ordiq-muted)]">
      The assistant can make mistakes. Changes to the schedule take effect only after the Dean reviews them.
    </p>
  );

  if (isEmpty) {
    return (
      <div className={cn("flex min-h-0 flex-1 flex-col overflow-y-auto", motion.screenIn)}>
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-10 sm:px-6">
          <div className={cn("mb-6 flex items-center justify-center gap-3", motion.riseIn)}>
            <OrdiqLogo size={40} variant="maroon" alt="" className="shrink-0 dark:hidden" />
            <OrdiqLogo size={40} variant="white" alt="" className="hidden shrink-0 dark:block" />
            <h2 className="text-2xl font-semibold tracking-tight text-[var(--ordiq-ink)] sm:text-3xl">
              {greeting()}, {displayName}
            </h2>
          </div>
          {errorHere && (
            <p
              role="alert"
              className={cn(
                "mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300",
                motion.riseIn,
              )}
            >
              {errorHere.message}
            </p>
          )}
          <div className={motion.riseIn} style={{ animationDelay: "60ms" }}>
            {composer}
          </div>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {suggestions.map((p, i) => (
              <button
                key={p}
                type="button"
                onClick={() => send(p)}
                disabled={chat.isPending}
                style={{ animationDelay: `${120 + i * 50}ms` }}
                className={cn(
                  "cursor-pointer rounded-full border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] px-3.5 py-1.5 text-left text-xs text-[var(--ordiq-ink)] transition-[border-color,color,translate] duration-200 hover:-translate-y-px hover:border-[var(--ordiq-maroon)]/50 hover:text-[var(--ordiq-maroon)] disabled:opacity-50 dark:hover:border-[var(--ordiq-orange)]/60 dark:hover:text-[var(--ordiq-orange)]",
                  motion.riseIn,
                )}
              >
                {p}
              </button>
            ))}
          </div>
          {disclaimer}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", motion.screenIn)}>
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto"
        aria-live="polite"
        aria-busy={revealId !== null}
      >
        <div ref={contentRef} className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6 text-sm leading-relaxed sm:px-6">
          {loading && !conversation && (
            <div className="space-y-4" role="status" aria-label="Loading conversation">
              <SkeletonBlock className="ml-auto h-10 w-2/3 rounded-2xl" />
              <SkeletonBlock className="h-24 w-full rounded-2xl" />
            </div>
          )}
          {!loading && !conversation && !pendingHere && (
            <p
              className={cn(
                "rounded-xl border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] px-4 py-3 text-xs text-[var(--ordiq-muted)]",
                motion.riseIn,
              )}
            >
              This conversation is no longer available. It may have been deleted or belong to another term.
            </p>
          )}

          {messages.map((m, index) => {
            if (m.role === "user") {
              return (
                <UserMessage
                  key={m.id}
                  content={m.content}
                  disabled={chat.isPending || revert.isPending}
                  onResend={m.id === latestUserId ? (text) => resend(m, text) : undefined}
                  laterCount={messages.length - index - 1}
                  onRevert={
                    m.id === latestUserId
                      ? undefined
                      : () => {
                          if (activeId && !chat.isPending) {
                            revert.mutate({ conversationId: activeId, messageId: m.id });
                          }
                        }
                  }
                  bubbleClassName="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[var(--ordiq-surface-muted)] px-4 py-2.5 text-[var(--ordiq-ink)]"
                />
              );
            }
            const revealing = m.id === revealId;
            const proposal = m.parts?.some((p) => p.kind === "proposal_card");
            // Tool labels such as "Conflict Check — Optimal Schedule" are not
            // shown: the reply says it in plain words.
            return (
              <div key={m.id} className={cn("group", revealing && motion.textIn)}>
                <div className="min-w-0 space-y-2 text-[var(--ordiq-ink)]">
                  {revealing ? (
                    <RevealReply text={m.content} onProgress={followReveal} onDone={endReveal} />
                  ) : (
                    <FormattedReply text={m.content} />
                  )}
                  {!revealing && m.id === lastMessageId && canAskAgain(m) && (
                    <button
                      type="button"
                      onClick={() => askAgain(m)}
                      disabled={chat.isPending}
                      className={cn(
                        "flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--ordiq-maroon)] px-3 py-1 text-xs font-medium text-[var(--ordiq-maroon)] transition-colors hover:bg-[var(--ordiq-maroon)]/5 disabled:cursor-not-allowed disabled:opacity-50 dark:border-[var(--ordiq-orange)] dark:text-[var(--ordiq-orange)]",
                        motion.riseIn,
                      )}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Ask the AI again
                    </button>
                  )}
                  {!revealing && proposal && (
                    <button
                      type="button"
                      onClick={onOpenProposals}
                      className={cn(
                        "cursor-pointer rounded-full border border-[var(--ordiq-maroon)] px-3 py-1 text-xs font-medium text-[var(--ordiq-maroon)] transition-colors hover:bg-[var(--ordiq-maroon)]/5 dark:border-[var(--ordiq-orange)] dark:text-[var(--ordiq-orange)]",
                        motion.riseIn,
                      )}
                    >
                      Review the proposed change →
                    </button>
                  )}
                  {!revealing && (
                    <div className={cn("flex items-center gap-2 text-[11px] text-[var(--ordiq-muted)]", motion.textIn)}>
                      <span>{formatTime(m.createdAt)}</span>
                      <button
                        type="button"
                        onClick={() => void copy(m)}
                        aria-label="Copy reply"
                        title="Copy reply"
                        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-[opacity,background-color,color] duration-200 hover:bg-[var(--ordiq-surface-muted)] hover:text-[var(--ordiq-ink)] lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        {copiedId === m.id ? (
                          <Check className={cn("h-3.5 w-3.5", motion.textIn)} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {pendingHere && (
            <>
              <div className={cn("flex justify-end", motion.riseIn)}>
                <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-[var(--ordiq-surface-muted)] px-4 py-2.5 text-[var(--ordiq-ink)]">
                  {pendingHere.prompt}
                </div>
              </div>
              <PendingReplyStatus prompt={pendingHere.prompt} waiting={waiting} />
            </>
          )}

          {errorHere && (
            <p
              role="alert"
              className={cn(
                "rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300",
                motion.riseIn,
              )}
            >
              {errorHere.message}
            </p>
          )}
        </div>
      </div>

      <div className="shrink-0 px-4 pt-2 pb-3 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          {composer}
          {disclaimer}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The Dean's own message, with "Revert" and "Edit message"
// ---------------------------------------------------------------------------

interface UserMessageProps {
  content: string;
  /** Classes for the message bubble (the full page and the side panel differ). */
  bubbleClassName: string;
  /** The side panel's smaller type. */
  compact?: boolean;
  /** While a reply is on its way, no message can be edited. */
  disabled: boolean;
  /**
   * Sends the edited text; the conversation goes back to before this message.
   * Given only for the latest message (earlier ones have Revert instead).
   */
  onResend?: (text: string) => void;
  /**
   * Goes back to before this message without sending; its text returns to
   * the message box. Given only for earlier messages (the latest has Edit).
   */
  onRevert?: () => void;
  /** How many messages follow this one (they leave the chat on a revert). */
  laterCount: number;
}

/**
 * One of the Dean's messages, with one action on hover:
 * - Edit (pencil), on the latest message: the text opens for editing here;
 *   sending it answers the edited text in its place (unchanged, it asks again).
 * - Revert (↺), on earlier messages: the chat goes back to before the message
 *   and its text returns to the message box, unsent, to change or send again.
 */
export function UserMessage({
  content,
  bubbleClassName,
  compact,
  disabled,
  onResend,
  onRevert,
  laterCount,
}: UserMessageProps) {
  const [editing, setEditing] = React.useState(false);
  const [confirmRevert, setConfirmRevert] = React.useState(false);
  const [draft, setDraft] = React.useState(content);
  // The editor or the revert question on its way out (it fades before it goes).
  const [leaving, setLeaving] = React.useState<"edit" | "revert" | null>(null);
  // The bubble fades back in after the editor closes, not on first show.
  const [returned, setReturned] = React.useState(false);
  const editRef = React.useRef<HTMLTextAreaElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  useHeightMorph(wrapRef, `${editing}-${confirmRevert}`);

  const leave = (what: "edit" | "revert", then: () => void) => {
    if (prefersReducedMotion()) {
      then();
      return;
    }
    setLeaving(what);
    window.setTimeout(() => {
      setLeaving(null);
      then();
    }, 170);
  };

  React.useLayoutEffect(() => {
    const el = editRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, compact ? 160 : 240)}px`;
  }, [draft, editing, compact]);

  React.useEffect(() => {
    if (!editing) return;
    const el = editRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  const cancel = () => {
    if (leaving) return;
    leave("edit", () => {
      setEditing(false);
      setReturned(true);
      setDraft(content);
    });
  };
  const submit = () => {
    const text = draft.trim();
    if (!text || disabled || !onResend) return;
    setEditing(false);
    onResend(text);
  };

  if (editing && onResend) {
    return (
      <div ref={wrapRef} className="w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className={cn(
          "ml-auto w-full max-w-[85%] rounded-2xl border border-[var(--ordiq-maroon)]/40 bg-[var(--ordiq-surface)] shadow-sm ring-2 ring-[var(--ordiq-maroon)]/10 dark:border-[var(--ordiq-orange)]/50",
          compact ? "p-2.5" : "p-3",
          leaving === "edit" ? motion.leave : motion.editOpen,
        )}
      >
        <textarea
          ref={editRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              cancel();
            }
          }}
          aria-label="Edit message"
          className={cn(
            "no-scrollbar w-full resize-none bg-transparent leading-relaxed text-[var(--ordiq-ink)] focus:outline-none",
            compact ? "text-xs" : "text-sm",
          )}
        />
        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={cancel}
            className={cn(
              "cursor-pointer rounded-full border border-[var(--ordiq-border)] font-medium text-[var(--ordiq-ink)] transition-colors hover:bg-[var(--ordiq-surface-muted)]",
              compact ? "px-3 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs",
            )}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!draft.trim() || disabled}
            className={cn(
              "cursor-pointer rounded-full bg-[var(--ordiq-maroon)] font-medium text-white transition-[background-color,opacity] hover:bg-[#480a13] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[var(--ordiq-orange)] dark:hover:opacity-90",
              compact ? "px-3 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs",
            )}
          >
            Send
          </button>
        </div>
      </form>
      </div>
    );
  }

  const actionClass = cn(
    // Appear when the message is hovered (or an action has keyboard focus);
    // touch screens, which cannot hover, always show them. Hidden while a reply is on its way.
    "flex shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--ordiq-muted)] transition-[opacity,background-color,color] duration-200 hover:bg-[var(--ordiq-surface-muted)] hover:text-[var(--ordiq-ink)] disabled:invisible [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/msg:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100",
    compact ? "h-6 w-6" : "h-7 w-7",
  );
  const iconClass = compact ? "h-3 w-3" : "h-3.5 w-3.5";
  const btnSize = compact ? "px-3 py-1 text-[11px]" : "px-3.5 py-1.5 text-xs";
  const later =
    laterCount === 0
      ? "It leaves the chat"
      : laterCount === 1
        ? "It and the reply after it leave the chat"
        : `It and the ${laterCount} messages after it leave the chat`;

  return (
    <div ref={wrapRef} className="group/msg w-full">
      <div className="flex w-full items-center justify-end gap-0.5">
        {onRevert && (
          <button
            type="button"
            onClick={() => setConfirmRevert(true)}
            disabled={disabled}
            aria-label="Revert to this message"
            title="Revert to this message"
            className={actionClass}
          >
            <RotateCcw className={iconClass} />
          </button>
        )}
        {onResend && (
          <button
            type="button"
            onClick={() => {
              setConfirmRevert(false);
              setLeaving(null);
              setDraft(content);
              setEditing(true);
            }}
            disabled={disabled}
            aria-label="Edit message"
            title="Edit message"
            className={actionClass}
          >
            <Pencil className={iconClass} />
          </button>
        )}
        <div className={cn(bubbleClassName, "ml-0.5", returned && motion.bubbleBack)}>{content}</div>
      </div>
      {confirmRevert && onRevert && (
        <div
          role="group"
          aria-label="Revert to this message"
          className={cn(
            "mt-2 ml-auto flex max-w-[85%] flex-col gap-2 rounded-xl border border-[var(--ordiq-border)] bg-[var(--ordiq-surface)] shadow-sm sm:flex-row sm:items-center sm:justify-between",
            compact ? "p-2.5 text-[11px] sm:flex-col sm:items-stretch" : "p-3 text-xs",
            leaving === "revert" ? motion.leave : motion.riseIn,
          )}
        >
          <p className="leading-relaxed text-[var(--ordiq-ink)]">
            Go back to before this message?{" "}
            <span className="text-[var(--ordiq-muted)]">{later}, and its text returns to the message box.</span>
          </p>
          <div className="flex shrink-0 justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                if (!leaving) leave("revert", () => setConfirmRevert(false));
              }}
              className={cn(
                "cursor-pointer rounded-full border border-[var(--ordiq-border)] font-medium text-[var(--ordiq-ink)] transition-colors hover:bg-[var(--ordiq-surface-muted)]",
                btnSize,
              )}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setConfirmRevert(false);
                onRevert();
              }}
              className={cn(
                "cursor-pointer rounded-full bg-[var(--ordiq-maroon)] font-medium text-white transition-[background-color,opacity] hover:bg-[#480a13] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[var(--ordiq-orange)] dark:hover:opacity-90",
                btnSize,
              )}
            >
              Revert
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
