import React, { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  Trash2,
  Clock,
  AlertTriangle,
  Globe,
  Users,
  Network,
  Check,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import { Button } from "../Components/UI/Button";
import Spinner from "../Components/UI/Spinner";
import { versionMutate, VersionConflictError, type VersionContext } from "../utils/versioning";
import { apiGet } from "../utils/apiCache";
import { useAuth, useToast } from "../Context";

interface WorldData {
  world_id: number;
  name: string;
  description: string;
  genre: string;
  tags: string[] | string;
  creator_id: number;
  creator_username?: string;
  image_url?: string;
  can_edit?: boolean;
  can_delete?: boolean;
  user_role?: string;
  version?: number;
  version_name?: string;
}

interface DiffResponse {
  version_context?: VersionContext;
  has_changes?: boolean;
  has_pending: boolean;
  base_version?: number;
  pending_version?: number;
  world_changed?: boolean;
  world?: Record<string, { base: unknown; pending: unknown }>;
  entities?: {
    added: Array<Record<string, unknown>>;
    modified: Array<Record<string, unknown>>;
    deleted: Array<Record<string, unknown>>;
  };
  relations?: {
    added: Array<Record<string, unknown>>;
    modified: Array<Record<string, unknown>>;
    deleted: Array<Record<string, unknown>>;
  };
}

interface WordSegment {
  text: string;
  changed: boolean;
}

/**
 * Word-level diff using LCS to highlight exact changed characters/words
 */
function diffWords(oldStr: string, newStr: string): { oldSegments: WordSegment[]; newSegments: WordSegment[] } {
  // Tokenize by words and punctuation
  const oldWords = oldStr.split(/(\s+|[^\w\s])/).filter(Boolean);
  const newWords = newStr.split(/(\s+|[^\w\s])/).filter(Boolean);

  const m = oldWords.length;
  const n = newWords.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (oldWords[i - 1] === newWords[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  let i = m;
  let j = n;
  const oldSegments: WordSegment[] = [];
  const newSegments: WordSegment[] = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && oldWords[i - 1] === newWords[j - 1]) {
      oldSegments.push({ text: oldWords[i - 1], changed: false });
      newSegments.push({ text: newWords[j - 1], changed: false });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      newSegments.push({ text: newWords[j - 1], changed: true });
      j--;
    } else if (i > 0 && (j === 0 || dp[i][j - 1] < dp[i - 1][j])) {
      oldSegments.push({ text: oldWords[i - 1], changed: true });
      i--;
    }
  }

  return {
    oldSegments: oldSegments.reverse(),
    newSegments: newSegments.reverse(),
  };
}

interface DiffLine {
  type: "added" | "removed" | "unchanged";
  line: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

interface SplitDiffRow {
  isChange: boolean;
  oldLine?: {
    num?: number;
    text: string;
    type: "removed" | "unchanged";
    segments?: WordSegment[];
  };
  newLine?: {
    num?: number;
    text: string;
    type: "added" | "unchanged";
    segments?: WordSegment[];
  };
}

interface SplitHunk {
  isFolded: boolean;
  hiddenCount?: number;
  rows: SplitDiffRow[];
}

/**
 * Line LCS
 */
function computeLineDiff(beforeText: string, afterText: string): DiffLine[] {
  const beforeLines = beforeText.split("\n");
  const afterLines = afterText.split("\n");

  const m = beforeLines.length;
  const n = afterLines.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (beforeLines[i - 1] === afterLines[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  let i = m;
  let j = n;
  const rawDiff: DiffLine[] = [];

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && beforeLines[i - 1] === afterLines[j - 1]) {
      rawDiff.push({
        type: "unchanged",
        line: beforeLines[i - 1],
        oldLineNumber: i,
        newLineNumber: j,
      });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      rawDiff.push({
        type: "added",
        line: afterLines[j - 1],
        newLineNumber: j,
      });
      j--;
    } else if (i > 0 && (j === 0 || dp[i][j - 1] < dp[i - 1][j])) {
      rawDiff.push({
        type: "removed",
        line: beforeLines[i - 1],
        oldLineNumber: i,
      });
      i--;
    }
  }

  rawDiff.reverse();
  return rawDiff;
}

/**
 * Build aligned side-by-side rows with intra-line word diff highlighting
 */
function buildSplitRows(beforeText: string, afterText: string): SplitDiffRow[] {
  const diffLines = computeLineDiff(beforeText, afterText);
  const rows: SplitDiffRow[] = [];

  let idx = 0;
  while (idx < diffLines.length) {
    const item = diffLines[idx];

    if (item.type === "unchanged") {
      rows.push({
        isChange: false,
        oldLine: {
          num: item.oldLineNumber,
          text: item.line,
          type: "unchanged",
        },
        newLine: {
          num: item.newLineNumber,
          text: item.line,
          type: "unchanged",
        },
      });
      idx++;
      continue;
    }

    // Collect consecutive removed and added blocks
    const removedBlock: DiffLine[] = [];
    const addedBlock: DiffLine[] = [];

    while (idx < diffLines.length && diffLines[idx].type === "removed") {
      removedBlock.push(diffLines[idx]);
      idx++;
    }
    while (idx < diffLines.length && diffLines[idx].type === "added") {
      addedBlock.push(diffLines[idx]);
      idx++;
    }

    const count = Math.max(removedBlock.length, addedBlock.length);
    for (let k = 0; k < count; k++) {
      const rem = removedBlock[k];
      const add = addedBlock[k];

      let oldSegments: WordSegment[] | undefined;
      let newSegments: WordSegment[] | undefined;

      if (rem && add) {
        // Paired line modification -> compute word highlights!
        const wDiff = diffWords(rem.line, add.line);
        oldSegments = wDiff.oldSegments;
        newSegments = wDiff.newSegments;
      }

      rows.push({
        isChange: true,
        oldLine: rem
          ? {
              num: rem.oldLineNumber,
              text: rem.line,
              type: "removed",
              segments: oldSegments,
            }
          : undefined,
        newLine: add
          ? {
              num: add.newLineNumber,
              text: add.line,
              type: "added",
              segments: newSegments,
            }
          : undefined,
      });
    }
  }

  return rows;
}

/**
 * Filter and fold unchanged context rows
 */
function computeSplitHunks(beforeText: string, afterText: string, contextSize = 2): SplitHunk[] {
  const rows = buildSplitRows(beforeText || "", afterText || "");
  if (rows.length === 0) return [];

  const changeIndices = new Set<number>();
  rows.forEach((r, idx) => {
    if (r.isChange) {
      for (let k = Math.max(0, idx - contextSize); k <= Math.min(rows.length - 1, idx + contextSize); k++) {
        changeIndices.add(k);
      }
    }
  });

  if (changeIndices.size === 0) {
    return [{ isFolded: false, rows: rows.slice(0, 3) }];
  }

  const hunks: SplitHunk[] = [];
  let currentHiddenRows: SplitDiffRow[] = [];
  let currentVisibleRows: SplitDiffRow[] = [];

  for (let i = 0; i < rows.length; i++) {
    if (changeIndices.has(i)) {
      if (currentHiddenRows.length > 0) {
        hunks.push({
          isFolded: true,
          hiddenCount: currentHiddenRows.length,
          rows: currentHiddenRows,
        });
        currentHiddenRows = [];
      }
      currentVisibleRows.push(rows[i]);
    } else {
      if (currentVisibleRows.length > 0) {
        hunks.push({ isFolded: false, rows: currentVisibleRows });
        currentVisibleRows = [];
      }
      currentHiddenRows.push(rows[i]);
    }
  }

  if (currentVisibleRows.length > 0) {
    hunks.push({ isFolded: false, rows: currentVisibleRows });
  }
  if (currentHiddenRows.length > 0) {
    hunks.push({
      isFolded: true,
      hiddenCount: currentHiddenRows.length,
      rows: currentHiddenRows,
    });
  }

  return hunks;
}

/**
 * GitHub-Style Split & Unified Diff Viewer
 */
function GitHubDiffViewer({
  before,
  after,
  label,
  baseVersionName = "Live Version",
  pendingVersionName = "Collaborator Draft",
}: {
  before: unknown;
  after: unknown;
  label?: string;
  baseVersionName?: string;
  pendingVersionName?: string;
}) {
  const beforeStr = before === null || before === undefined ? "" : String(before);
  const afterStr = after === null || after === undefined ? "" : String(after);

  const [isCompact, setIsCompact] = useState(false);

  // Compute all split rows (full document Before & After)
  const allRows = useMemo(() => buildSplitRows(beforeStr, afterStr), [beforeStr, afterStr]);
  // Compute folded hunks for optional compact view
  const hunks = useMemo(() => computeSplitHunks(beforeStr, afterStr, 2), [beforeStr, afterStr]);
  const [expandedHunks, setExpandedHunks] = useState<Record<number, boolean>>({});

  const toggleHunk = (idx: number) => {
    setExpandedHunks((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const renderSegments = (segments?: WordSegment[], fallback = "", type?: "added" | "removed") => {
    if (!segments || segments.length === 0) {
      return <span>{fallback || " "}</span>;
    }
    return (
      <>
        {segments.map((seg, i) => {
          if (seg.changed) {
            return (
              <mark
                key={i}
                className={`rounded-sm px-1 py-0.5 font-bold not-italic transition-colors ${
                  type === "added"
                    ? "bg-[rgba(46,160,67,0.5)] text-white shadow-[0_0_8px_rgba(46,160,67,0.4)]"
                    : "bg-[rgba(248,81,73,0.5)] text-white shadow-[0_0_8px_rgba(248,81,73,0.4)]"
                }`}
              >
                {seg.text}
              </mark>
            );
          }
          return <span key={i}>{seg.text}</span>;
        })}
      </>
    );
  };

  // Render a single split row (Left: Before, Right: After)
  const renderSplitRow = (row: SplitDiffRow, key: string | number) => {
    const isOldRemoved = row.oldLine?.type === "removed";
    const isNewAdded = row.newLine?.type === "added";

    return (
      <div
        key={key}
        className="grid grid-cols-2 divide-x divide-[#30363d] font-mono text-[12px] leading-[20px] group/row hover:bg-white/[0.02]"
      >
        {/* LEFT COLUMN: Before (Live Version) */}
        <div
          className={`flex items-start min-h-[20px] ${
            isOldRemoved
              ? "bg-[rgba(248,81,73,0.15)] text-[#ffdcd7]"
              : row.oldLine
              ? "text-[#c9d1d9] bg-transparent"
              : "bg-[repeating-linear-gradient(45deg,#12161c,#12161c_8px,#161b22_8px,#161b22_16px)] opacity-50 select-none"
          }`}
        >
          {/* Old Line Number */}
          <span
            className={`w-12 shrink-0 select-none px-2 text-right text-[11px] font-mono border-r border-[#30363d] ${
              isOldRemoved
                ? "bg-[rgba(248,81,73,0.25)] text-[#f85149] font-bold border-r-[rgba(248,81,73,0.4)]"
                : row.oldLine
                ? "text-[#6e7681] bg-[#0d1117]"
                : "text-transparent bg-[#161b22]/40"
            }`}
          >
            {row.oldLine?.num ?? ""}
          </span>

          {/* Change Prefix (- or space) */}
          <span
            className={`w-5 shrink-0 select-none text-center font-bold text-[12px] ${
              isOldRemoved ? "text-[#f85149]" : "text-transparent"
            }`}
          >
            {isOldRemoved ? "-" : " "}
          </span>

          {/* Content */}
          <span className="flex-1 px-2 py-0.5 break-words whitespace-pre-wrap">
            {row.oldLine ? (
              renderSegments(row.oldLine.segments, row.oldLine.text, "removed")
            ) : (
              <span className="opacity-0">{" "}</span>
            )}
          </span>
        </div>

        {/* RIGHT COLUMN: After (Proposed Draft) */}
        <div
          className={`flex items-start min-h-[20px] ${
            isNewAdded
              ? "bg-[rgba(46,160,67,0.15)] text-[#aff5b4]"
              : row.newLine
              ? "text-[#c9d1d9] bg-transparent"
              : "bg-[repeating-linear-gradient(45deg,#12161c,#12161c_8px,#161b22_8px,#161b22_16px)] opacity-50 select-none"
          }`}
        >
          {/* New Line Number */}
          <span
            className={`w-12 shrink-0 select-none px-2 text-right text-[11px] font-mono border-r border-[#30363d] ${
              isNewAdded
                ? "bg-[rgba(46,160,67,0.25)] text-[#3fb950] font-bold border-r-[rgba(46,160,67,0.4)]"
                : row.newLine
                ? "text-[#6e7681] bg-[#0d1117]"
                : "text-transparent bg-[#161b22]/40"
            }`}
          >
            {row.newLine?.num ?? ""}
          </span>

          {/* Change Prefix (+ or space) */}
          <span
            className={`w-5 shrink-0 select-none text-center font-bold text-[12px] ${
              isNewAdded ? "text-[#3fb950]" : "text-transparent"
            }`}
          >
            {isNewAdded ? "+" : " "}
          </span>

          {/* Content */}
          <span className="flex-1 px-2 py-0.5 break-words whitespace-pre-wrap">
            {row.newLine ? (
              renderSegments(row.newLine.segments, row.newLine.text, "added")
            ) : (
              <span className="opacity-0">{" "}</span>
            )}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-xl border border-[#30363d] bg-[#0d1117] overflow-hidden shadow-2xl text-xs font-mono">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#30363d] bg-[#161b22] px-4 py-2.5">
        <div className="flex items-center gap-2">
          {label && (
            <span className="font-bold uppercase tracking-wider text-white text-[11px] bg-white/10 px-2 py-0.5 rounded-md border border-white/10">
              {label}
            </span>
          )}
        </div>

        {/* View Options Toggle (Full / Compact) */}
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-[#30363d] bg-[#0d1117] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setIsCompact(false)}
              className={`px-2 py-1 rounded-md font-medium transition-all cursor-pointer ${
                !isCompact
                  ? "bg-purple-600 text-white shadow-sm"
                  : "text-[#8b949e] hover:text-white"
              }`}
            >
              Full View
            </button>
            <button
              type="button"
              onClick={() => setIsCompact(true)}
              className={`px-2 py-1 rounded-md font-medium transition-all cursor-pointer ${
                isCompact
                  ? "bg-purple-600 text-white shadow-sm"
                  : "text-[#8b949e] hover:text-white"
              }`}
            >
              Compact
            </button>
          </div>
        </div>
      </div>

      {/* Column Headers for Split View */}
      <div className="grid grid-cols-2 divide-x divide-[#30363d] border-b border-[#30363d] bg-[#161b22] text-[11px] font-semibold uppercase tracking-wider">
        <div className="flex items-center gap-2 px-4 py-2 text-[#f85149] bg-[rgba(248,81,73,0.05)]">
          <span className="h-2 w-2 rounded-full bg-[#f85149]" />
          <span>Before ({baseVersionName})</span>
        </div>
        <div className="flex items-center gap-2 px-4 py-2 text-[#3fb950] bg-[rgba(46,160,67,0.05)]">
          <span className="h-2 w-2 rounded-full bg-[#3fb950]" />
          <span>After ({pendingVersionName})</span>
        </div>
      </div>

      {/* Diff Content Table */}
      <div className="overflow-x-auto">
        <div className="min-w-[650px] divide-y divide-[#30363d]/40">
          {!isCompact ? (
            // FULL VIEW: Render every single line in Before & After
            allRows.map((row, idx) => renderSplitRow(row, `full-row-${idx}`))
          ) : (
            // COMPACT VIEW: Grouped with expandable hunks
            hunks.map((hunk, hunkIdx) => {
              if (hunk.isFolded && !expandedHunks[hunkIdx]) {
                return (
                  <button
                    key={`hunk-${hunkIdx}`}
                    type="button"
                    onClick={() => toggleHunk(hunkIdx)}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 bg-[#161b22] hover:bg-[#21262d] text-[11px] font-mono text-[#58a6ff] border-y border-[#30363d] transition-all cursor-pointer select-none"
                  >
                    <ChevronRight className="h-3 w-3 text-[#58a6ff]" />
                    <span>@@ ··· {hunk.hiddenCount} unchanged lines hidden ··· @@</span>
                    <span className="text-[10px] text-[#58a6ff] underline underline-offset-2">(expand)</span>
                  </button>
                );
              }

              return (
                <div key={`hunk-${hunkIdx}`} className="divide-y divide-[#30363d]/40">
                  {hunk.isFolded && (
                    <button
                      type="button"
                      onClick={() => toggleHunk(hunkIdx)}
                      className="w-full flex items-center justify-center gap-1.5 py-1 bg-[#161b22]/50 text-[10px] text-[#8b949e] hover:text-[#c9d1d9] transition-colors cursor-pointer border-b border-[#30363d]"
                    >
                      <ChevronDown className="h-2.5 w-2.5" />
                      <span>Collapse {hunk.hiddenCount} lines</span>
                    </button>
                  )}

                  {hunk.rows.map((row, rowIdx) =>
                    renderSplitRow(row, `hunk-${hunkIdx}-row-${rowIdx}`)
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Tags pill comparison showing Before and After side-by-side with GitHub style additions/removals
 */
function TagsDiff({
  before,
  after,
  label,
  baseVersionName = "Live Version",
  pendingVersionName = "Collaborator Draft",
}: {
  before: unknown;
  after: unknown;
  label?: string;
  baseVersionName?: string;
  pendingVersionName?: string;
}) {
  const parseTags = (t: unknown): string[] => {
    if (Array.isArray(t)) return t.map(String);
    if (typeof t === "string") {
      try {
        const parsed = JSON.parse(t);
        if (Array.isArray(parsed)) return parsed.map(String);
      } catch {
        return [t];
      }
    }
    return [];
  };

  const bTags = parseTags(before);
  const aTags = parseTags(after);

  return (
    <div className="rounded-xl border border-[#30363d] bg-[#0d1117] overflow-hidden shadow-2xl text-xs font-mono">
      {/* Header Bar */}
      <div className="border-b border-[#30363d] bg-[#161b22] px-4 py-2.5 flex items-center justify-between">
        <span className="font-bold uppercase tracking-wider text-white text-[11px] bg-white/10 px-2 py-0.5 rounded-md border border-white/10">
          {label || "Tags"}
        </span>
        <span className="text-[11px] text-[#8b949e]">Tags Diff</span>
      </div>

      {/* Side-by-Side Split View for Tags */}
      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#30363d]">
        {/* Left Side: Before */}
        <div className="p-4 space-y-2.5 bg-[#0d1117]">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-[#f85149]">
            <span className="h-2 w-2 rounded-full bg-[#f85149]" />
            <span>Before ({baseVersionName})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {bTags.length === 0 ? (
              <span className="text-neutral-500 italic text-[11px]">No tags</span>
            ) : (
              bTags.map((tag) => {
                const isRemoved = !aTags.includes(tag);
                return (
                  <span
                    key={`b-${tag}`}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-all ${
                      isRemoved
                        ? "bg-[rgba(248,81,73,0.2)] text-[#f85149] border border-[rgba(248,81,73,0.4)] line-through"
                        : "bg-[#161b22] text-[#c9d1d9] border border-[#30363d]"
                    }`}
                  >
                    {isRemoved && <span className="font-bold">-</span>}
                    <span>{tag}</span>
                  </span>
                );
              })
            )}
          </div>
        </div>

        {/* Right Side: After */}
        <div className="p-4 space-y-2.5 bg-[#0d1117]">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase text-[#3fb950]">
            <span className="h-2 w-2 rounded-full bg-[#3fb950]" />
            <span>After ({pendingVersionName})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {aTags.length === 0 ? (
              <span className="text-neutral-500 italic text-[11px]">No tags</span>
            ) : (
              aTags.map((tag) => {
                const isAdded = !bTags.includes(tag);
                return (
                  <span
                    key={`a-${tag}`}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition-all ${
                      isAdded
                        ? "bg-[rgba(46,160,67,0.2)] text-[#3fb950] border border-[rgba(46,160,67,0.4)]"
                        : "bg-[#161b22] text-[#c9d1d9] border border-[#30363d]"
                    }`}
                  >
                    {isAdded && <span className="font-bold">+</span>}
                    <span>{tag}</span>
                  </span>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Smart dispatcher that renders the GitHub-style diff viewer
 */
function DeltaViewer({
  field,
  before,
  after,
  baseVersionName,
  pendingVersionName,
}: {
  field: string;
  before: unknown;
  after: unknown;
  baseVersionName?: string;
  pendingVersionName?: string;
}) {
  if (field === "tags") {
    return <TagsDiff before={before} after={after} label={field} />;
  }

  return (
    <GitHubDiffViewer
      before={before}
      after={after}
      label={field}
      baseVersionName={baseVersionName}
      pendingVersionName={pendingVersionName}
    />
  );
}

function DiffBadge({ variant, label }: { variant: "emerald" | "amber" | "rose" | "purple"; label: string }) {
  const colors = {
    emerald: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
    amber: "bg-amber-500/20 text-amber-300 border-amber-500/30",
    rose: "bg-rose-500/20 text-rose-300 border-rose-500/30",
    purple: "bg-purple-500/20 text-purple-300 border-purple-500/30",
  }[variant];
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${colors}`}>
      {label}
    </span>
  );
}

export default function ViewWorldDiffPage() {
  const { worldId } = useParams<{ worldId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [world, setWorld] = useState<WorldData | null>(null);
  const [diff, setDiff] = useState<DiffResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Owner Approval form state
  const [isApproving, setIsApproving] = useState(false);
  const [versionName, setVersionName] = useState("");
  const [notes, setNotes] = useState("Approved collaborator contributions");
  const [reviewConflict, setReviewConflict] = useState<string | null>(null);
  const [reloadReview, setReloadReview] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Discard confirm dialog state
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false);

  const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

  useEffect(() => {
    let isCancelled = false;

    const loadData = async () => {
      if (!worldId) return;
      setIsLoading(true);
      setError(null);

      try {
        const [worldRes, diffRes] = await Promise.all([
          apiGet<{ world: WorldData } | WorldData>(`${API_URL}/worlds/${worldId}`),
          apiGet<DiffResponse>(`${API_URL}/worlds/${worldId}/diff`),
        ]);

        if (isCancelled) return;
        const loadedWorld = (worldRes as { world?: WorldData }).world || (worldRes as WorldData);
        setWorld(loadedWorld);
        setDiff(diffRes);
        setReviewConflict(null);

        // Pre-fill default next version name
        setVersionName("");
      } catch (err: unknown) {
        if (isCancelled) return;
        const msg = err instanceof Error ? err.message : "Failed to load version diff";
        setError(msg);
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    };

    loadData();

    return () => {
      isCancelled = true;
    };
  }, [API_URL, worldId, reloadReview]);

  // Robust owner detection
  const isOwner = useMemo(() => {
    if (!world) return false;
    if (world.user_role === "owner" || world.can_delete) return true;
    if (user?.user_id && world.creator_id) {
      return Number(user.user_id) === Number(world.creator_id);
    }
    return false;
  }, [user?.user_id, world]);

  const hasAnyChanges = useMemo(() => {
    if (!diff) return false;
    if (diff.has_changes !== undefined) return diff.has_changes;
    const worldChanged = Boolean(diff.world_changed && Object.keys(diff.world || {}).length > 0);
    const entitiesChanged = Boolean(
      (diff.entities?.added?.length ?? 0) > 0 ||
      (diff.entities?.modified?.length ?? 0) > 0 ||
      (diff.entities?.deleted?.length ?? 0) > 0
    );
    const relationsChanged = Boolean(
      (diff.relations?.added?.length ?? 0) > 0 ||
      (diff.relations?.modified?.length ?? 0) > 0 ||
      (diff.relations?.deleted?.length ?? 0) > 0
    );
    return worldChanged || entitiesChanged || relationsChanged;
  }, [diff]);

  const handleConfirmApprove = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasAnyChanges) return;
    if (!isOwner) {
      showToast("Only the world owner can approve pending versions", "error");
      return;
    }

    if (isSubmitting || reviewConflict || isLoading || !diff?.has_pending || !diff.version_context) return;
    setIsSubmitting(true);
    try {
      const res = await versionMutate(`${API_URL}/worlds/${worldId}/approve`, diff?.version_context, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version_name: versionName.trim() || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to approve version");
      }

      showToast("Draft successfully approved and published as live version!", "success");
      navigate(`/worlds/${worldId}`);
    } catch (err: unknown) {
      if (err instanceof VersionConflictError) {
        setReviewConflict(err.message);
        setIsApproving(false);
        setIsDiscardConfirmOpen(false);
      }
      const msg = err instanceof Error ? err.message : "Failed to approve version";
      showToast(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDiscard = async () => {
    if (!isOwner) {
      showToast("Only the world owner can discard pending versions", "error");
      return;
    }

    if (isSubmitting || reviewConflict || isLoading || !diff?.has_pending || !diff.version_context) return;
    setIsSubmitting(true);
    try {
      const res = await versionMutate(`${API_URL}/worlds/${worldId}/discard`, diff?.version_context, {
        method: "POST",
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to discard version");
      }

      showToast("Unapproved collaborator draft discarded.", "info");
      navigate(`/worlds/${worldId}`);
    } catch (err: unknown) {
      if (err instanceof VersionConflictError) {
        setReviewConflict(err.message);
        setIsApproving(false);
        setIsDiscardConfirmOpen(false);
      }
      const msg = err instanceof Error ? err.message : "Failed to discard version";
      showToast(msg, "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const baseVerLabel = world?.version_name || (diff?.base_version ? `v${diff.base_version}.0` : "Live Version");
  const draftVerLabel = "Pending Collaborator Draft";

  return (
    <div className="min-h-screen bg-[#090c12] text-white pb-20">
      {/* Ambient Top Glows */}
        {reviewConflict && <div role="alert" className="relative z-10 m-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
          <p>{reviewConflict}</p>
          <button type="button" className="mt-2 underline" disabled={isLoading} onClick={() => {
            setIsApproving(false); setIsDiscardConfirmOpen(false); setDiff(null); setReloadReview((value) => value + 1);
          }}>Reload changes for review</button>
        </div>}

      <div className="pointer-events-none fixed top-0 left-1/4 h-[500px] w-[500px] rounded-full bg-[#8d74ff]/10 blur-[130px]" />
      <div className="pointer-events-none fixed top-10 right-1/4 h-[400px] w-[400px] rounded-full bg-[#00b4d8]/10 blur-[120px]" />

      <main className="relative mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Top Header / Breadcrumb Navigation */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <Link
            to={`/worlds/${worldId}`}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-1.5 text-xs font-semibold text-[#c7c5d4] backdrop-blur-md hover:bg-white/[0.1] hover:text-white transition-all shadow-sm"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Realm</span>
          </Link>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="flex flex-col items-center justify-center py-24 space-y-4 rounded-3xl border border-white/5 bg-white/[0.02] backdrop-blur-xl">
            <Spinner spinnerClassName="h-8 w-8 text-purple-400" />
            <p className="text-sm text-neutral-400">Computing GitHub-style version diff...</p>
          </div>
        )}

        {/* Error State */}
        {!isLoading && error && (
          <div className="rounded-3xl border border-rose-500/30 bg-rose-500/10 p-8 backdrop-blur-xl text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300 border border-rose-500/30">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-white">Unable to Load Version Diff</h2>
            <p className="text-sm text-neutral-300 max-w-md mx-auto">{error}</p>
            <Button variant="secondary" size="sm" onClick={() => navigate(`/worlds/${worldId}`)}>
              Return to Realm
            </Button>
          </div>
        )}

        {/* Diff Content View */}
        {!isLoading && !error && diff && (
          <div className="space-y-6">
            {/* Hero Header Card */}
            <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-6 sm:p-8 backdrop-blur-2xl shadow-xl">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                    {world?.name || "Realm"} Diff Review
                  </h1>
                </div>

                <div className="self-start md:self-auto">
                  {/* Base Version Badge */}
                  <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/40 px-6 py-3.5 backdrop-blur-md">
                    <span className="text-base sm:text-lg text-neutral-400 font-medium">Base Version:</span>
                    <span className="text-base sm:text-lg font-bold text-purple-300 font-mono">
                      {baseVerLabel}
                    </span>
                  </div>
                </div>
              </div>

              {/* Collaborator Read-Only Notice */}
              {!isOwner && diff.has_pending && (
                <div className="mt-6 pt-6 border-t border-white/[0.08]">
                  <div className="flex items-start gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4">
                    <Clock className="h-5 w-5 text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-xs sm:text-sm font-bold text-sky-200">Collaborator Read-Only View</h3>
                      <p className="text-xs text-neutral-300 mt-0.5">
                        You can review proposed changes. Only the world owner has permission to approve and publish or discard these changes.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Stat Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
                <div className="flex items-center gap-2.5 text-neutral-400 text-xs mb-1">
                  <Globe className="h-4 w-4 text-purple-400" />
                  <span>Realm Attributes</span>
                </div>
                <div className="text-lg font-bold text-white">
                  {Object.keys(diff.world || {}).length > 0
                    ? `${Object.keys(diff.world || {}).length} Fields Changed`
                    : "No Changes"}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
                <div className="flex items-center gap-2.5 text-neutral-400 text-xs mb-1">
                  <Users className="h-4 w-4 text-cyan-400" />
                  <span>Codex Entities</span>
                </div>
                <div className="text-lg font-bold text-white flex items-center gap-2 text-sm">
                  <span className="text-emerald-400">+{diff.entities?.added?.length || 0}</span>
                  <span className="text-amber-400">~{diff.entities?.modified?.length || 0}</span>
                  <span className="text-rose-400">-{diff.entities?.deleted?.length || 0}</span>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 backdrop-blur-xl">
                <div className="flex items-center gap-2.5 text-neutral-400 text-xs mb-1">
                  <Network className="h-4 w-4 text-emerald-400" />
                  <span>Knowledge Graph</span>
                </div>
                <div className="text-lg font-bold text-white flex items-center gap-2 text-sm">
                  <span className="text-emerald-400">+{diff.relations?.added?.length || 0}</span>
                  <span className="text-amber-400">~{diff.relations?.modified?.length || 0}</span>
                  <span className="text-rose-400">-{diff.relations?.deleted?.length || 0}</span>
                </div>
              </div>
            </div>

            {/* Structured Diffs */}
            <div className="space-y-6">
              {/* SECTION 1: WORLD ATTRIBUTES DIFF */}
              {diff.world && Object.keys(diff.world).length > 0 && (
                <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-white/[0.08]">
                    <Globe className="h-4 w-4 text-purple-400" />
                    <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                      Realm Attributes Modified
                    </h2>
                  </div>
                  <div className="space-y-4">
                    {Object.entries(diff.world).map(([field, values]) => (
                      <div key={field} className="space-y-1.5">
                        <DeltaViewer
                          field={field}
                          before={values.base}
                          after={values.pending}
                          baseVersionName={baseVerLabel}
                          pendingVersionName={draftVerLabel}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SECTION 2: ENTITIES DIFF */}
              {diff.entities &&
                (diff.entities.added.length > 0 ||
                  diff.entities.modified.length > 0 ||
                  diff.entities.deleted.length > 0) && (
                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl space-y-4">
                    <div className="flex items-center gap-2 pb-2 border-b border-white/[0.08]">
                      <Users className="h-4 w-4 text-cyan-400" />
                      <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                        Codex Entities Modified
                      </h2>
                    </div>

                    <div className="space-y-4">
                      {/* Added Entities */}
                      {diff.entities.added.map((entity, i) => (
                        <div
                          key={`ent-add-${i}`}
                          className="rounded-xl border border-[#30363d] bg-[#0d1117] overflow-hidden shadow-md text-xs font-mono"
                        >
                          <div className="flex items-center justify-between border-b border-[#30363d] bg-[#161b22] px-4 py-2">
                            <span className="font-bold text-white text-[12px] flex items-center gap-2">
                              <span className="text-[#3fb950] font-bold">+</span>
                              <span>{String(entity.name || "Unnamed Entity")}</span>
                            </span>
                            <div className="flex items-center gap-2">
                              <DiffBadge variant="emerald" label="Added Entity" />
                              {Boolean(entity.entity_id) && (
                                <Link
                                  to={`/worlds/${worldId}/entities/${String(entity.entity_id)}?version=pending`}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium bg-white/5 text-neutral-300 border border-white/10 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                                >
                                  <span>View</span>
                                </Link>
                              )}
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#30363d]">
                            <div className="p-3 bg-[#0d1117] text-neutral-500 italic text-[11px] flex items-center">
                              Entity does not exist in live version ({baseVerLabel})
                            </div>
                            <div className="p-3 bg-[rgba(46,160,67,0.06)] space-y-1.5">
                              <div className="text-[11px] text-[#aff5b4]">
                                <span className="text-neutral-400">Type: </span>
                                <span className="font-semibold">{String(entity.entity_type || "Standard")}</span>
                              </div>
                              {Boolean(entity.description) && (
                                <div className="rounded bg-[rgba(46,160,67,0.12)] p-2 text-xs text-[#aff5b4] border border-[rgba(46,160,67,0.25)]">
                                  {String(entity.description)}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}

                      {/* Modified Entities with GitHub-style line & word diff */}
                      {diff.entities.modified.map((mod, i) => {
                        const changes = (mod.changes as Record<string, { base: unknown; pending: unknown }>) || {};
                        return (
                          <div
                            key={`ent-mod-${i}`}
                            className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-sm font-bold text-amber-200">
                                {String(mod.name || `Entity #${mod.entity_id}`)}
                              </span>
                              <div className="flex items-center gap-2">
                                <DiffBadge variant="amber" label="Modified Entity" />
                                {Boolean(mod.entity_id) && (
                                  <Link
                                    to={`/worlds/${worldId}/entities/${String(mod.entity_id)}?version=pending`}
                                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium bg-white/5 text-neutral-300 border border-white/10 hover:bg-white/10 hover:text-white transition-all cursor-pointer"
                                  >
                                    <span>View</span>
                                  </Link>
                                )}
                              </div>
                            </div>
                            <div className="space-y-3 pt-1">
                              {Object.entries(changes).map(([field, vals]) => (
                                <div key={field} className="space-y-1">
                                  <DeltaViewer
                                    field={field}
                                    before={vals.base}
                                    after={vals.pending}
                                    baseVersionName={baseVerLabel}
                                    pendingVersionName={draftVerLabel}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}

                      {/* Deleted Entities */}
                      {diff.entities.deleted.map((entity, i) => (
                        <div
                          key={`ent-del-${i}`}
                          className="rounded-xl border border-[#30363d] bg-[#0d1117] overflow-hidden shadow-md text-xs font-mono"
                        >
                          <div className="flex items-center justify-between border-b border-[#30363d] bg-[#161b22] px-4 py-2">
                            <span className="font-bold text-[#f85149] text-[12px] line-through flex items-center gap-2">
                              <span className="text-[#f85149] font-bold">-</span>
                              <span>{String(entity.name || `Entity #${entity.entity_id}`)}</span>
                            </span>
                            <DiffBadge variant="rose" label="Removed Entity" />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#30363d]">
                            <div className="p-3 bg-[rgba(248,81,73,0.06)] text-[11px] text-[#ffdcd7]">
                              Live version had this entity: <span className="font-semibold">{String(entity.name)}</span>
                            </div>
                            <div className="p-3 bg-[#0d1117] text-neutral-500 italic text-[11px] flex items-center">
                              Deleted in proposed draft ({draftVerLabel})
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* SECTION 3: RELATIONS DIFF */}
              {diff.relations &&
                (diff.relations.added.length > 0 ||
                  diff.relations.modified.length > 0 ||
                  diff.relations.deleted.length > 0) && (
                  <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 backdrop-blur-xl space-y-4">
                    <div className="flex items-center gap-2 pb-2 border-b border-white/[0.08]">
                      <Network className="h-4 w-4 text-emerald-400" />
                      <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                        Knowledge Graph Relationships Modified
                      </h2>
                    </div>

                    <div className="space-y-3">
                      {/* Added Relations */}
                      {diff.relations.added.map((rel, i) => (
                        <div
                          key={`rel-add-${i}`}
                          className="rounded-xl border border-[#30363d] bg-[#0d1117] overflow-hidden text-xs font-mono shadow-sm"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#30363d]">
                            <div className="p-3 bg-[#0d1117] text-neutral-500 italic text-[11px] flex items-center">
                              No relationship in live version ({baseVerLabel})
                            </div>
                            <div className="p-3 bg-[rgba(46,160,67,0.1)] flex items-center justify-between">
                              <div className="flex items-center gap-2 text-[#aff5b4]">
                                <span className="font-bold text-[#3fb950]">+</span>
                                {rel.entity_1 ? (
                                  <Link
                                    to={`/worlds/${worldId}/entities/${rel.entity_1}?version=pending`}
                                    className="font-semibold text-white underline decoration-[#3fb950]/50 hover:text-[#aff5b4] hover:decoration-[#3fb950] transition-colors"
                                  >
                                    {String(rel.entity_1_name || rel.entity_1)}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-white">{String(rel.entity_1_name || rel.entity_1)}</span>
                                )}
                                <span className="text-[#3fb950] font-bold">—[{String(rel.relation_type)}]→</span>
                                {rel.entity_2 ? (
                                  <Link
                                    to={`/worlds/${worldId}/entities/${rel.entity_2}?version=pending`}
                                    className="font-semibold text-white underline decoration-[#3fb950]/50 hover:text-[#aff5b4] hover:decoration-[#3fb950] transition-colors"
                                  >
                                    {String(rel.entity_2_name || rel.entity_2)}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-white">{String(rel.entity_2_name || rel.entity_2)}</span>
                                )}
                              </div>
                              <DiffBadge variant="emerald" label="Added" />
                            </div>
                          </div>
                        </div>
                      ))}

                      {/* Modified Relations */}
                      {diff.relations.modified.map((rel, i) => {
                        const changes = (rel.changes as Record<string, { base: unknown; pending: unknown }>) || {};
                        return (
                          <div
                            key={`rel-mod-${i}`}
                            className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 space-y-2.5"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                                <span>Relationship #{String(rel.relation_id)}:</span>
                                {rel.entity_1 ? (
                                  <Link
                                    to={`/worlds/${worldId}/entities/${rel.entity_1}?version=pending`}
                                    className="font-bold text-white underline decoration-amber-400/50 hover:text-amber-200 hover:decoration-amber-400 transition-colors"
                                  >
                                    {String(rel.entity_1_name || rel.entity_1)}
                                  </Link>
                                ) : (
                                  <span className="font-bold text-white">{String(rel.entity_1_name || rel.entity_1)}</span>
                                )}
                                <span className="text-amber-400 font-bold">—[{String(rel.relation_type)}]→</span>
                                {rel.entity_2 ? (
                                  <Link
                                    to={`/worlds/${worldId}/entities/${rel.entity_2}?version=pending`}
                                    className="font-bold text-white underline decoration-amber-400/50 hover:text-amber-200 hover:decoration-amber-400 transition-colors"
                                  >
                                    {String(rel.entity_2_name || rel.entity_2)}
                                  </Link>
                                ) : (
                                  <span className="font-bold text-white">{String(rel.entity_2_name || rel.entity_2)}</span>
                                )}
                              </div>
                              <DiffBadge variant="amber" label="Modified" />
                            </div>
                            <div className="space-y-2">
                              {Object.entries(changes).map(([field, vals]) => (
                                <DeltaViewer
                                  key={field}
                                  field={field}
                                  before={vals.base}
                                  after={vals.pending}
                                  baseVersionName={baseVerLabel}
                                  pendingVersionName={draftVerLabel}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}

                      {/* Deleted Relations */}
                      {diff.relations.deleted.map((rel, i) => (
                        <div
                          key={`rel-del-${i}`}
                          className="rounded-xl border border-[#30363d] bg-[#0d1117] overflow-hidden text-xs font-mono shadow-sm"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#30363d]">
                            <div className="p-3 bg-[rgba(248,81,73,0.1)] flex items-center justify-between">
                              <div className="flex items-center gap-2 text-[#ffdcd7]">
                                <span className="font-bold text-[#f85149]">-</span>
                                {rel.entity_1 ? (
                                  <Link
                                    to={`/worlds/${worldId}/entities/${rel.entity_1}`}
                                    className="font-semibold text-white line-through underline decoration-rose-500/50 hover:text-rose-200 hover:decoration-rose-500 transition-colors"
                                  >
                                    {String(rel.entity_1_name || rel.entity_1)}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-white line-through">{String(rel.entity_1_name || rel.entity_1)}</span>
                                )}
                                <span className="text-[#f85149] font-bold">—[{String(rel.relation_type)}]→</span>
                                {rel.entity_2 ? (
                                  <Link
                                    to={`/worlds/${worldId}/entities/${rel.entity_2}`}
                                    className="font-semibold text-white line-through underline decoration-rose-500/50 hover:text-rose-200 hover:decoration-rose-500 transition-colors"
                                  >
                                    {String(rel.entity_2_name || rel.entity_2)}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-white line-through">{String(rel.entity_2_name || rel.entity_2)}</span>
                                )}
                              </div>
                              <DiffBadge variant="rose" label="Removed" />
                            </div>
                            <div className="p-3 bg-[#0d1117] text-neutral-500 italic text-[11px] flex items-center">
                              Removed in proposed draft ({draftVerLabel})
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              {/* No Structural Changes Detected */}
              {!hasAnyChanges && (
                <div className="rounded-3xl border border-white/5 bg-white/[0.02] p-12 text-center backdrop-blur-xl space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/5 text-neutral-400">
                    <Check className="h-6 w-6 text-emerald-400" />
                  </div>
                  <h3 className="text-sm font-bold text-white">No Structural Differences</h3>
                  <p className="text-xs text-neutral-400 max-w-sm mx-auto">
                    The pending draft and current release are identical. Discard this draft to resolve it.
                  </p>
                </div>
              )}

              {/* Bottom Quick Action Bar & Decision Forms for Owner */}
              {isOwner && diff.has_pending && (
                <div className="mt-8 space-y-4">
                  {!isApproving && !isDiscardConfirmOpen && (
                    <div className="rounded-2xl border border-white/10 bg-black/60 p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4 backdrop-blur-xl shadow-lg">
                      <div className="text-xs text-neutral-300">
                        Finished reviewing all changes? You can approve and publish as the new live version now.
                      </div>
                      <div className="flex items-center gap-2.5">
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={Boolean(reviewConflict) || !diff?.version_context} onClick={() => setIsDiscardConfirmOpen(true)}
                          leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                          className="text-xs"
                        >
                          Discard Draft
                        </Button>
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={!hasAnyChanges || Boolean(reviewConflict) || !diff?.version_context} onClick={() => setIsApproving(true)}
                          leftIcon={<CheckCircle2 className="h-4 w-4" />}
                          className="text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-[0_4px_16px_rgba(16,185,129,0.3)] cursor-pointer"
                        >
                          Approve Changes
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Owner Approval Form */}
                  {isApproving && (
                    <form
                      onSubmit={handleConfirmApprove}
                      className="rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-500/15 via-[#131d1a] to-teal-500/10 p-5 space-y-4 shadow-[0_8px_32px_rgba(16,185,129,0.15)]"
                    >
                      <div className="flex items-center gap-2 text-sm font-bold text-emerald-200 uppercase tracking-wider">
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        Publish As Official Release
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="text-xs font-semibold text-neutral-200 block mb-1">
                            Version Identifier: <span className="text-rose-400">*</span>
                          </label>
                          <input
                            type="text"
                            value={versionName}
                            onChange={(e) => setVersionName(e.target.value)}
                            placeholder="e.g. v2.0 or Release-2"
                            className="w-full rounded-xl border border-white/10 bg-black/60 px-3.5 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none"
                            required
                          />
                        </div>
                        <div>
                          <label className="text-xs font-semibold text-neutral-200 block mb-1">
                            Release Notes:
                          </label>
                          <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Summary of approved collaborator updates"
                            className="w-full rounded-xl border border-white/10 bg-black/60 px-3.5 py-2 text-xs text-white placeholder-neutral-500 focus:border-emerald-400 focus:outline-none"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end gap-2.5 pt-2 border-t border-white/10">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsApproving(false)}
                          disabled={isSubmitting}
                          className="text-xs"
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          isLoading={isSubmitting} disabled={Boolean(reviewConflict) || !diff?.version_context}
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5" />}
                          className="text-xs font-bold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 shadow-[0_4px_16px_rgba(16,185,129,0.3)] cursor-pointer"
                        >
                          Confirm & Publish Live
                        </Button>
                      </div>
                    </form>
                  )}

                  {/* Discard Confirmation Form */}
                  {isDiscardConfirmOpen && (
                    <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 space-y-3">
                      <p className="text-xs sm:text-sm text-rose-200 font-medium">
                        Are you sure you want to discard this draft? All pending collaborator edits in this version will be permanently removed.
                      </p>
                      <div className="flex justify-end gap-2.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setIsDiscardConfirmOpen(false)}
                          disabled={isSubmitting}
                          className="text-xs"
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          isLoading={isSubmitting} disabled={Boolean(reviewConflict) || !diff?.version_context}
                          onClick={handleConfirmDiscard}
                          className="text-xs"
                        >
                          Yes, Discard Draft
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
