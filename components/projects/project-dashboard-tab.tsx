"use client";

import React, { useMemo, useState } from "react";
import { Project, ProjectTask } from "@/lib/project-operations";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  ReferenceLine,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  FolderKanban,
  Layers,
  ListChecks,
  MessageSquare,
  ShieldAlert,
  TrendingUp,
  Users,
  Video,
} from "lucide-react";

export type ProjectDetailTabId =
  | "overview"
  | "plan"
  | "dashboard"
  | "timeline"
  | "document"
  | "meetings"
  | "report";

interface ProjectDashboardTabProps {
  project: Project;
  onNavigateTab: (tab: ProjectDetailTabId) => void;
}

interface ResolvedNode {
  task: ProjectTask;
  index: number;
  depth: 1 | 2 | 3 | 4;
  parentIdx: number | null;
  childrenIndices: number[];
  isLeaf: boolean;
  code: string;
  title: string;
  assignee: string;
  planStart: Date | null;
  planEnd: Date | null;
  actualStart: Date | null;
  actualEnd: Date | null;
  progress: number;
  expectedProgress: number;
  status: "completed" | "in_progress" | "not_started";
  isOverdue: boolean;
  daysOverdue: number;
  daysUntilDue: number | null;
}

const DAY_MS = 86400000;

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseDate(raw?: string): Date | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    const dt = new Date(y, m, d);
    if (!isNaN(dt.getTime()) && dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d) {
      return dt;
    }
  }

  const vnMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (vnMatch) {
    const d = parseInt(vnMatch[1], 10);
    const m = parseInt(vnMatch[2], 10) - 1;
    const y = parseInt(vnMatch[3], 10);
    const dt = new Date(y, m, d);
    if (!isNaN(dt.getTime()) && dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d) {
      return dt;
    }
  }

  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
}

function fmtDM(d: Date | null): string {
  if (!d) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

function fmtDMY(d: Date | null): string {
  if (!d) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function resolveDepth(task: ProjectTask): 1 | 2 | 3 | 4 {
  if (task.level === "phase" || task.isHeader) return 1;
  if (task.level === "child") return 4;
  if (task.level === "sub") return 3;
  if (task.level === "main") return 2;

  if (task.taskIndex) {
    const clean = String(task.taskIndex).trim();
    const dots = (clean.match(/\./g) || []).length;
    if (dots >= 3) return 4;
    if (dots === 2) return 3;
    if (dots === 1) return 2;
    if (dots === 0 && (/^\d+$/.test(clean) || clean.toLowerCase().includes("phase"))) return 1;
  }
  return 2;
}

function normalizeProgress(task: ProjectTask): number {
  let p =
    task.progress !== undefined
      ? Number(task.progress)
      : task.status === "Completed"
      ? 100
      : 0;
  if (isNaN(p)) p = 0;
  if (task.status === "Completed" && p <= 1) return 100;
  if (p > 0 && p <= 1 && task.status !== "Completed") return Math.round(p * 100);
  return Math.max(0, Math.min(100, Math.round(p)));
}

function computeExpectedProgress(start: Date | null, end: Date | null, todayMs: number): number {
  if (!start && !end) return 0;
  const sMs = (start || end)!.getTime();
  const eMs = (end || start)!.getTime();
  if (todayMs < sMs) return 0;
  if (todayMs >= eMs) return 100;
  const span = Math.max(DAY_MS, eMs - sMs);
  return Math.max(0, Math.min(100, Math.round(((todayMs - sMs) / span) * 100)));
}

function buildResolvedTree(tasks: ProjectTask[], today: Date): ResolvedNode[] {
  if (!tasks || tasks.length === 0) return [];
  const todayMs = today.getTime();

  const depths = tasks.map((t) => resolveDepth(t));
  const parentIdx: (number | null)[] = new Array(tasks.length).fill(null);
  const childrenMap: number[][] = tasks.map(() => []);

  const stack: { idx: number; depth: number }[] = [];
  for (let i = 0; i < tasks.length; i++) {
    const d = depths[i];
    while (stack.length > 0 && stack[stack.length - 1].depth >= d) {
      stack.pop();
    }
    if (stack.length > 0) {
      const pIdx = stack[stack.length - 1].idx;
      parentIdx[i] = pIdx;
      childrenMap[pIdx].push(i);
    }
    stack.push({ idx: i, depth: d });
  }

  const planStart: (Date | null)[] = new Array(tasks.length).fill(null);
  const planEnd: (Date | null)[] = new Array(tasks.length).fill(null);
  const actualStart: (Date | null)[] = new Array(tasks.length).fill(null);
  const actualEnd: (Date | null)[] = new Array(tasks.length).fill(null);
  const progress: number[] = new Array(tasks.length).fill(0);
  const expected: number[] = new Array(tasks.length).fill(0);

  for (let i = tasks.length - 1; i >= 0; i--) {
    const t = tasks[i];
    const children = childrenMap[i];
    const ownPS = parseDate(t.startDate);
    const ownPE = parseDate(t.endDate);
    const ownAS = parseDate(t.actualStartDate);
    const ownAE = parseDate(t.actualEndDate);

    if (children.length === 0) {
      planStart[i] = ownPS;
      planEnd[i] = ownPE;
      actualStart[i] = ownAS;
      actualEnd[i] = ownAE;
      progress[i] = normalizeProgress(t);
      expected[i] = computeExpectedProgress(ownPS || ownAS, ownPE || ownAE, todayMs);
    } else {
      let minPS: Date | null = null;
      let maxPE: Date | null = null;
      let minAS: Date | null = null;
      let maxAE: Date | null = null;
      let sumProg = 0;
      let sumExp = 0;

      for (const cIdx of children) {
        const cps = planStart[cIdx];
        const cpe = planEnd[cIdx];
        const cas = actualStart[cIdx];
        const cae = actualEnd[cIdx];
        if (cps && (!minPS || cps.getTime() < minPS.getTime())) minPS = cps;
        if (cpe && (!maxPE || cpe.getTime() > maxPE.getTime())) maxPE = cpe;
        if (cas && (!minAS || cas.getTime() < minAS.getTime())) minAS = cas;
        if (cae && (!maxAE || cae.getTime() > maxAE.getTime())) maxAE = cae;
        sumProg += progress[cIdx];
        sumExp += expected[cIdx];
      }

      planStart[i] = minPS || ownPS;
      planEnd[i] = maxPE || ownPE;
      actualStart[i] = minAS || ownAS;
      actualEnd[i] = maxAE || ownAE;
      progress[i] = Math.round(sumProg / children.length);
      expected[i] = Math.round(sumExp / children.length);
    }
  }

  return tasks.map((t, i) => {
    const children = childrenMap[i];
    const isLeaf = children.length === 0;
    const prog = progress[i];
    const pEnd = planEnd[i];
    const aEnd = actualEnd[i];
    const refEnd = pEnd || aEnd;

    const status: ResolvedNode["status"] =
      prog >= 100 || (isLeaf && t.status === "Completed")
        ? "completed"
        : prog > 0 || (isLeaf && t.status === "In Progress")
        ? "in_progress"
        : "not_started";

    let isOverdue = false;
    let daysOverdue = 0;
    let daysUntilDue: number | null = null;

    if (refEnd) {
      const diffDays = Math.round((refEnd.getTime() - todayMs) / DAY_MS);
      if (status !== "completed" && diffDays < 0) {
        isOverdue = true;
        daysOverdue = Math.abs(diffDays);
      } else if (status !== "completed") {
        daysUntilDue = diffDays;
      }
    }

    const code =
      t.taskIndex && String(t.taskIndex).trim()
        ? String(t.taskIndex).trim()
        : `T-${String(i + 1).padStart(3, "0")}`;

    return {
      task: t,
      index: i,
      depth: depths[i],
      parentIdx: parentIdx[i],
      childrenIndices: children,
      isLeaf,
      code,
      title: t.title || "(Chưa đặt tên công việc)",
      assignee: (t.assignee || "").trim(),
      planStart: planStart[i],
      planEnd: planEnd[i],
      actualStart: actualStart[i],
      actualEnd: actualEnd[i],
      progress: prog,
      expectedProgress: expected[i],
      status,
      isOverdue,
      daysOverdue,
      daysUntilDue,
    };
  });
}

function getAllLeafDescendants(nodes: ResolvedNode[], startIdx: number): ResolvedNode[] {
  const result: ResolvedNode[] = [];
  const stack = [...(nodes[startIdx]?.childrenIndices || [])];
  while (stack.length > 0) {
    const idx = stack.pop()!;
    const n = nodes[idx];
    if (!n) continue;
    if (n.isLeaf) {
      result.push(n);
    } else {
      for (const c of n.childrenIndices) stack.push(c);
    }
  }
  return result;
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number | string;
  color?: string;
  payload?: Record<string, unknown>;
}

function TrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-3 py-2 text-xs">
      <div className="font-semibold text-slate-800 mb-1">Mốc {label}</div>
      {payload.map((entry, idx) => (
        <div key={idx} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-slate-600">
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ backgroundColor: entry.color || "#1f4fd1" }}
            />
            {entry.name}:
          </span>
          <span className="font-bold text-slate-900 tabular-nums">{entry.value}%</span>
        </div>
      ))}
    </div>
  );
}

function DonutTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-md px-2.5 py-1.5 text-xs">
      <span className="font-semibold text-slate-800">{item.name}: </span>
      <span className="font-bold text-slate-900 tabular-nums">{item.value} task</span>
    </div>
  );
}

export default function ProjectDashboardTab({
  project,
  onNavigateTab,
}: ProjectDashboardTabProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<string>("main");
  const [attentionTab, setAttentionTab] = useState<"overdue" | "upcoming">("overdue");

  const today = useMemo(() => startOfDay(new Date()), []);

  // Plan selector options
  const planOptions = useMemo(() => {
    const opts: { id: string; label: string; tasks: ProjectTask[] }[] = [
      { id: "main", label: "M-Plan", tasks: project.plan || [] },
    ];
    if (project.subPlans && project.subPlans.length > 0) {
      project.subPlans.forEach((sp, idx) => {
        opts.push({
          id: sp.id,
          label: sp.name || `S-Plan ${idx + 1}`,
          tasks: sp.tasks || [],
        });
      });
    }
    return opts;
  }, [project.plan, project.subPlans]);

  const activePlan = useMemo(
    () => planOptions.find((p) => p.id === selectedPlanId) || planOptions[0],
    [planOptions, selectedPlanId]
  );

  // Build resolved hierarchy
  const nodes = useMemo(
    () => buildResolvedTree(activePlan?.tasks || [], today),
    [activePlan, today]
  );

  const leafNodes = useMemo(() => {
    const leaves = nodes.filter((n) => n.isLeaf);
    return leaves.length > 0 ? leaves : nodes;
  }, [nodes]);

  const parentCount = useMemo(
    () => nodes.filter((n) => !n.isLeaf).length,
    [nodes]
  );

  // Core KPI metrics
  const metrics = useMemo(() => {
    const totalLeaf = leafNodes.length;
    const completed = leafNodes.filter((n) => n.status === "completed").length;
    const overdue = leafNodes.filter((n) => n.isOverdue).length;
    const inProgress = leafNodes.filter((n) => n.status === "in_progress" && !n.isOverdue).length;
    const inProgressTotal = leafNodes.filter((n) => n.status === "in_progress").length;
    const notStarted = leafNodes.filter((n) => n.status === "not_started" && !n.isOverdue).length;
    const notStartedTotal = leafNodes.filter((n) => n.status === "not_started").length;

    const actualProgress =
      totalLeaf > 0
        ? Math.round(leafNodes.reduce((s, n) => s + n.progress, 0) / totalLeaf)
        : project.progress || 0;

    const datedLeaves = leafNodes.filter((n) => n.planStart || n.planEnd || n.actualStart || n.actualEnd);
    const expectedProgress =
      datedLeaves.length > 0
        ? Math.round(datedLeaves.reduce((s, n) => s + n.expectedProgress, 0) / datedLeaves.length)
        : 0;

    const variance = datedLeaves.length > 0 ? actualProgress - expectedProgress : 0;

    // Schedule bounds
    let minDate: Date | null = null;
    let maxDate: Date | null = null;
    leafNodes.forEach((n) => {
      const s = n.planStart || n.actualStart;
      const e = n.planEnd || n.actualEnd;
      if (s && (!minDate || s.getTime() < minDate.getTime())) minDate = s;
      if (e && (!maxDate || e.getTime() > maxDate.getTime())) maxDate = e;
    });
    if (!minDate) minDate = parseDate(project.startDate);
    if (!maxDate) maxDate = parseDate(project.endDate);

    let daysRemaining: number | null = null;
    if (maxDate) {
      daysRemaining = Math.round((maxDate.getTime() - today.getTime()) / DAY_MS);
    }

    // Health evaluation
    let health: { label: string; badgeClass: string; dotClass: string };
    if (actualProgress >= 100 || project.status === "Hoàn thành" || project.status === "Completed") {
      health = {
        label: "Hoàn thành",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotClass: "bg-emerald-500",
      };
    } else if (overdue >= 3 || variance <= -15 || (daysRemaining !== null && daysRemaining < 0)) {
      health = {
        label: "Chậm tiến độ",
        badgeClass: "bg-red-50 text-red-700 border-red-200",
        dotClass: "bg-red-500",
      };
    } else if (overdue > 0 || variance <= -5) {
      health = {
        label: "Cần chú ý",
        badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
        dotClass: "bg-amber-500",
      };
    } else {
      health = {
        label: "Đúng tiến độ",
        badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
        dotClass: "bg-emerald-500",
      };
    }

    const activeAvgProgress =
      inProgressTotal > 0
        ? Math.round(
            leafNodes
              .filter((n) => n.status === "in_progress")
              .reduce((s, n) => s + n.progress, 0) / inProgressTotal
          )
        : 0;

    return {
      totalLeaf,
      completed,
      inProgress,
      inProgressTotal,
      notStarted,
      notStartedTotal,
      overdue,
      actualProgress,
      expectedProgress,
      hasSchedule: datedLeaves.length > 0,
      variance,
      minDate,
      maxDate,
      daysRemaining,
      health,
      activeAvgProgress,
    };
  }, [leafNodes, project.progress, project.startDate, project.endDate, project.status, today]);

  // Donut chart data (mutually exclusive buckets so percentages sum cleanly to 100%)
  const donutData = useMemo(() => {
    const items = [
      { name: "Hoàn thành", value: metrics.completed, color: "#10b981" },
      { name: "Đang làm", value: metrics.inProgress, color: "#1f4fd1" },
      { name: "Quá hạn", value: metrics.overdue, color: "#ef4444" },
      { name: "Chưa bắt đầu", value: metrics.notStarted, color: "#cbd5e1" },
    ];
    return items.filter((d) => d.value > 0);
  }, [metrics]);

  // Phase / Main Task Progress Breakdown
  const phaseBreakdown = useMemo(() => {
    if (nodes.length === 0) return [];
    // Prefer top-level Phase nodes; if there are <= 1 Phase, use Main tasks for richer detail
    const phases = nodes.filter((n) => n.depth === 1);
    const mains = nodes.filter((n) => n.depth === 2);
    const targets = phases.length >= 2 ? phases : mains.length > 0 ? mains : phases;

    return targets.map((node) => {
      const descendants = node.isLeaf ? [node] : getAllLeafDescendants(nodes, node.index);
      const total = descendants.length;
      const done = descendants.filter((d) => d.status === "completed").length;
      const overdueCount = descendants.filter((d) => d.isOverdue).length;
      const start = node.actualStart || node.planStart;
      const end = node.actualEnd || node.planEnd;
      return {
        id: node.task.id || String(node.index),
        code: node.code,
        title: node.title,
        progress: node.progress,
        expected: node.expectedProgress,
        done,
        total,
        overdueCount,
        dateLabel:
          start || end ? `${fmtDM(start)} – ${fmtDM(end)}` : "Chưa đặt lịch",
      };
    });
  }, [nodes]);

  // S-Curve: Cumulative Planned vs Actual % over timeline
  const sCurveData = useMemo(() => {
    const dated = leafNodes.filter((n) => n.planStart || n.planEnd || n.actualStart || n.actualEnd);
    if (dated.length === 0 || !metrics.minDate || !metrics.maxDate) return { points: [], todayLabel: null as string | null };

    const startMs = metrics.minDate.getTime();
    const endMs = Math.max(metrics.maxDate.getTime(), startMs + DAY_MS);
    const totalSpanDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS));

    // Create 8 to 12 evenly spaced timeline checkpoints
    const bucketCount = Math.min(12, Math.max(6, Math.ceil(totalSpanDays / 7)));
    const points: { label: string; planned: number; actual: number | null; ms: number }[] = [];
    const todayMs = today.getTime();

    for (let i = 0; i <= bucketCount; i++) {
      const pointMs =
        i === bucketCount
          ? endMs
          : Math.round(startMs + ((endMs - startMs) * i) / bucketCount);
      const ptDate = new Date(pointMs);

      // Planned cumulative % at pointMs
      let plannedSum = 0;
      let actualSum = 0;

      for (const n of dated) {
        const ps = (n.planStart || n.planEnd || n.actualStart || n.actualEnd)!.getTime();
        const pe = (n.planEnd || n.planStart || n.actualEnd || n.actualStart)!.getTime();
        if (pointMs >= pe) {
          plannedSum += 100;
        } else if (pointMs > ps) {
          plannedSum += ((pointMs - ps) / Math.max(DAY_MS, pe - ps)) * 100;
        }

        // Actual progress reached by pointMs (only plotted up to today + current point)
        if (pointMs <= todayMs + ((endMs - startMs) / bucketCount) * 0.5) {
          const as = (n.actualStart || n.planStart || n.actualEnd || n.planEnd)!.getTime();
          const ae = (n.actualEnd || n.planEnd || n.actualStart || n.planStart)!.getTime();
          if (n.progress >= 100) {
            if (pointMs >= ae) {
              actualSum += 100;
            } else if (pointMs > as) {
              actualSum += ((pointMs - as) / Math.max(DAY_MS, ae - as)) * 100;
            }
          } else if (n.progress > 0 && pointMs >= as) {
            const frac =
              todayMs > as
                ? Math.min(1, Math.max(0, (pointMs - as) / Math.max(DAY_MS, todayMs - as)))
                : 1;
            actualSum += n.progress * frac;
          }
        }
      }

      const isFuture = pointMs > todayMs && i > 0 && points[i - 1]?.ms >= todayMs;
      points.push({
        label: fmtDM(ptDate),
        planned: Math.round(plannedSum / dated.length),
        actual: isFuture ? null : Math.min(100, Math.round(actualSum / dated.length)),
        ms: pointMs,
      });
    }

    // Anchor closest point to today for reference line
    let todayLabel: string | null = null;
    if (todayMs >= startMs && todayMs <= endMs) {
      let bestIdx = 0;
      let bestDiff = Infinity;
      points.forEach((p, idx) => {
        const diff = Math.abs(p.ms - todayMs);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = idx;
        }
      });
      todayLabel = points[bestIdx]?.label || null;
      // Ensure actual at today checkpoint equals current actualProgress
      if (points[bestIdx]) {
        points[bestIdx].actual = metrics.actualProgress;
      }
    }

    return { points, todayLabel };
  }, [leafNodes, metrics.minDate, metrics.maxDate, metrics.actualProgress, today]);

  // Workload by Assignee (splits comma-separated assignees)
  const workloadList = useMemo(() => {
    const map = new Map<
      string,
      { name: string; total: number; completed: number; inProgress: number; notStarted: number; overdue: number }
    >();

    leafNodes.forEach((n) => {
      const raw = n.assignee.trim();
      const names = raw
        ? raw
            .split(/[,;/]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : ["Chưa gán"];

      names.forEach((person) => {
        const entry = map.get(person) || {
          name: person,
          total: 0,
          completed: 0,
          inProgress: 0,
          notStarted: 0,
          overdue: 0,
        };
        entry.total += 1;
        if (n.status === "completed") entry.completed += 1;
        else if (n.status === "in_progress") entry.inProgress += 1;
        else entry.notStarted += 1;
        if (n.isOverdue) entry.overdue += 1;
        map.set(person, entry);
      });
    });

    return Array.from(map.values())
      .sort((a, b) => {
        if (a.name === "Chưa gán") return 1;
        if (b.name === "Chưa gán") return -1;
        return b.total - a.total;
      })
      .slice(0, 8);
  }, [leafNodes]);

  // Overdue & Upcoming (next 7 days) task lists
  const overdueTasks = useMemo(
    () =>
      leafNodes
        .filter((n) => n.isOverdue)
        .sort((a, b) => b.daysOverdue - a.daysOverdue),
    [leafNodes]
  );

  const upcomingTasks = useMemo(
    () =>
      leafNodes
        .filter(
          (n) =>
            n.status !== "completed" &&
            !n.isOverdue &&
            n.daysUntilDue !== null &&
            n.daysUntilDue >= 0 &&
            n.daysUntilDue <= 7
        )
        .sort((a, b) => (a.daysUntilDue ?? 99) - (b.daysUntilDue ?? 99)),
    [leafNodes]
  );

  // Risks & SOW
  const openRisks = useMemo(() => {
    const order = { Cao: 0, "Trung bình": 1, Thấp: 2 };
    return (project.risks || [])
      .filter((r) => r.status !== "Đã xử lý")
      .sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3));
  }, [project.risks]);

  const sowSummary = useMemo(() => {
    const items = project.sow || [];
    const done = items.filter((s) => s.status === "Đã hoàn thành").length;
    const pct = items.length > 0 ? Math.round((done / items.length) * 100) : 0;
    return { total: items.length, done, pct };
  }, [project.sow]);

  // Meeting Action Items summary
  const meetingPulse = useMemo(() => {
    const meetings = project.meetings || [];
    const allActions = meetings.flatMap((m) =>
      (m.actionItems || []).map((a) => ({ ...a, meetingTitle: m.title, meetingCode: m.code }))
    );
    const done = allActions.filter((a) => a.status === "Hoàn thành").length;
    const open = allActions.filter((a) => a.status !== "Hoàn thành");
    return {
      meetingsCount: meetings.length,
      totalActions: allActions.length,
      doneActions: done,
      openActions: open.slice(0, 5),
    };
  }, [project.meetings]);

  const maxWorkload = useMemo(
    () => Math.max(1, ...workloadList.map((w) => w.total)),
    [workloadList]
  );

  return (
    <div className="bg-[#f4f5f8] -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 rounded-xl border border-[#dde1e8] text-[#1b2230] text-sm space-y-3">
      {/* Compact Header Toolbar */}
      <div className="bg-white border border-[#dde1e8] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#e3ebff] text-[#1f4fd1] flex items-center justify-center shrink-0">
            <Activity size={16} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-semibold text-[#1b2230] leading-tight">
                Dashboard Dự án
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${metrics.health.badgeClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${metrics.health.dotClass}`} />
                {metrics.health.label}
              </span>
              {project.stage && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600">
                  Giai đoạn: {project.stage}
                </span>
              )}
            </div>
            <p className="text-xs text-[#525b6b] mt-0.5">
              PM: <b className="text-[#1b2230]">{project.manager || "Chưa gán"}</b>
              {" · "}
              Thời gian: <b className="text-[#1b2230]">{fmtDMY(metrics.minDate)} → {fmtDMY(metrics.maxDate)}</b>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {planOptions.length > 1 && (
            <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-[#cfd5df] rounded-md px-2.5 h-8">
              <FolderKanban size={13} className="text-[#525b6b]" />
              <select
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="text-xs font-semibold text-[#1b2230] bg-transparent focus:outline-none cursor-pointer"
                aria-label="Chọn bảng kế hoạch"
              >
                {planOptions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.tasks.length})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => onNavigateTab("plan")}
            className="h-8 px-3 rounded-md border border-[#cfd5df] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1b2230] inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>Bảng kế hoạch</span>
            <ArrowRight size={13} />
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("report")}
            className="h-8 px-3 rounded-md bg-[#1f4fd1] hover:bg-[#1941b0] text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>Xuất báo cáo</span>
            <ArrowRight size={13} />
          </button>
        </div>
      </div>

      {/* Row 1: 6 Executive KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {/* KPI 1: Overall Progress vs Expected */}
        <div className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[#525b6b]">Tiến độ thực tế</span>
            <TrendingUp size={13} className="text-[#1f4fd1]" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-bold text-[#1b2230] tabular-nums">
              {metrics.actualProgress}%
            </span>
            {metrics.hasSchedule && (
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  metrics.variance >= 0 ? "text-emerald-600" : "text-red-600"
                }`}
                title={`Kế hoạch kỳ vọng đến hôm nay: ${metrics.expectedProgress}%`}
              >
                ({metrics.variance >= 0 ? `+${metrics.variance}%` : `${metrics.variance}%`})
              </span>
            )}
          </div>
          <div className="mt-1.5 h-1.5 rounded-full bg-[#e6e9ef] overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${metrics.actualProgress}%`,
                backgroundColor: metrics.actualProgress >= 100 ? "#10b981" : "#1f4fd1",
              }}
            />
          </div>
          <div className="mt-1 text-[10px] text-[#525b6b]">
            {metrics.hasSchedule
              ? `Kỳ vọng hôm nay: ${metrics.expectedProgress}%`
              : "Chưa có lịch kế hoạch"}
          </div>
        </div>

        {/* KPI 2: Total Tasks */}
        <div className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[#525b6b]">Tổng đầu việc</span>
            <Layers size={13} className="text-slate-500" />
          </div>
          <div className="mt-1 text-xl font-bold text-[#1b2230] tabular-nums">
            {metrics.totalLeaf}
          </div>
          <div className="mt-1 text-[11px] text-[#525b6b]">
            {parentCount > 0 ? `+ ${parentCount} nhóm / phase` : "Trong kế hoạch"}
          </div>
        </div>

        {/* KPI 3: Completed */}
        <div className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[#525b6b]">Hoàn thành</span>
            <CheckCircle2 size={13} className="text-emerald-600" />
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-bold text-[#14603a] tabular-nums">
              {metrics.completed}
            </span>
            <span className="text-[11px] text-[#525b6b] tabular-nums">
              / {metrics.totalLeaf}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-emerald-700 font-medium">
            {metrics.totalLeaf > 0
              ? `${Math.round((metrics.completed / metrics.totalLeaf) * 100)}% khối lượng`
              : "0%"}
          </div>
        </div>

        {/* KPI 4: In Progress */}
        <div className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[#525b6b]">Đang thực hiện</span>
            <Clock size={13} className="text-[#1f4fd1]" />
          </div>
          <div className="mt-1 text-xl font-bold text-[#1a3f9e] tabular-nums">
            {metrics.inProgressTotal}
          </div>
          <div className="mt-1 text-[11px] text-[#525b6b]">
            {metrics.inProgressTotal > 0
              ? `TB đạt ${metrics.activeAvgProgress}%`
              : `${metrics.notStartedTotal} chưa bắt đầu`}
          </div>
        </div>

        {/* KPI 5: Overdue */}
        <div
          className={`border rounded-lg px-3.5 py-2.5 flex flex-col justify-between ${
            metrics.overdue > 0
              ? "bg-red-50/50 border-red-200"
              : "bg-white border-[#dde1e8]"
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={`text-[11px] font-medium ${
                metrics.overdue > 0 ? "text-red-700" : "text-[#525b6b]"
              }`}
            >
              Quá hạn
            </span>
            <AlertTriangle
              size={13}
              className={metrics.overdue > 0 ? "text-red-600" : "text-slate-400"}
            />
          </div>
          <div
            className={`mt-1 text-xl font-bold tabular-nums ${
              metrics.overdue > 0 ? "text-red-600" : "text-emerald-700"
            }`}
          >
            {metrics.overdue}
          </div>
          <div className="mt-1 text-[11px] text-[#525b6b]">
            {metrics.overdue > 0
              ? `${upcomingTasks.length} sắp đến hạn (7 ngày)`
              : upcomingTasks.length > 0
              ? `${upcomingTasks.length} đến hạn 7 ngày tới`
              : "Không có task trễ"}
          </div>
        </div>

        {/* KPI 6: Remaining Time */}
        <div className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-medium text-[#525b6b]">Thời gian còn lại</span>
            <Calendar size={13} className="text-slate-500" />
          </div>
          <div className="mt-1 text-xl font-bold tabular-nums text-[#1b2230]">
            {metrics.actualProgress >= 100
              ? "Xong"
              : metrics.daysRemaining === null
              ? "—"
              : metrics.daysRemaining >= 0
              ? `${metrics.daysRemaining} ngày`
              : `-${Math.abs(metrics.daysRemaining)} ngày`}
          </div>
          <div
            className={`mt-1 text-[11px] ${
              metrics.daysRemaining !== null && metrics.daysRemaining < 0 && metrics.actualProgress < 100
                ? "text-red-600 font-semibold"
                : "text-[#525b6b]"
            }`}
          >
            {metrics.maxDate ? `Hạn cuối: ${fmtDMY(metrics.maxDate)}` : "Chưa có ngày kết thúc"}
          </div>
        </div>
      </div>

      {/* Row 2: Phase Progress (7 cols) + Status Donut (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Phase / Main Task Progress */}
        <section className="lg:col-span-7 bg-white border border-[#dde1e8] rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[#1b2230]">
                Tiến độ theo Giai đoạn / Hạng mục lớn
              </h3>
              <p className="text-[11px] text-[#525b6b]">
                So sánh phần trăm thực tế (thanh màu) với mốc kế hoạch kỳ vọng đến hôm nay
              </p>
            </div>
            <span className="text-xs text-[#525b6b] font-medium shrink-0">
              {phaseBreakdown.length} hạng mục
            </span>
          </div>

          {phaseBreakdown.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
              <p>Chưa có dữ liệu công việc trong {activePlan?.label || "M-Plan"}.</p>
              <button
                type="button"
                onClick={() => onNavigateTab("plan")}
                className="mt-2 px-3 py-1.5 rounded bg-[#1f4fd1] text-white font-semibold hover:bg-[#1941b0] cursor-pointer"
              >
                Mở Bảng kế hoạch để thêm task
              </button>
            </div>
          ) : (
            <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
              {phaseBreakdown.map((ph) => {
                const behind = ph.expected > ph.progress + 10 && ph.progress < 100;
                const barColor =
                  ph.progress >= 100
                    ? "#10b981"
                    : ph.overdueCount > 0 || behind
                    ? "#f59e0b"
                    : "#1f4fd1";

                return (
                  <div key={ph.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold text-[11px] shrink-0">
                          {ph.code}
                        </span>
                        <span className="font-semibold text-[#1b2230] truncate" title={ph.title}>
                          {ph.title}
                        </span>
                        {ph.overdueCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-red-50 text-red-600 text-[10px] font-semibold shrink-0">
                            {ph.overdueCount} trễ
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0 text-[11px] text-[#525b6b] tabular-nums">
                        <span className="hidden sm:inline">{ph.dateLabel}</span>
                        <span>
                          {ph.done}/{ph.total}
                        </span>
                        <span className="font-bold text-[#1b2230] w-9 text-right">
                          {ph.progress}%
                        </span>
                      </div>
                    </div>

                    <div className="relative h-2.5 rounded-full bg-[#e6e9ef] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${ph.progress}%`,
                          backgroundColor: barColor,
                        }}
                      />
                      {ph.expected > 0 && ph.expected < 100 && (
                        <div
                          className="absolute top-0 bottom-0 w-0.5 bg-slate-700/70"
                          style={{ left: `${ph.expected}%` }}
                          title={`Kế hoạch kỳ vọng hôm nay: ${ph.expected}%`}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Status Distribution Donut */}
        <section className="lg:col-span-5 bg-white border border-[#dde1e8] rounded-lg p-4 flex flex-col">
          <div className="mb-2">
            <h3 className="text-[14px] font-semibold text-[#1b2230]">
              Phân bổ trạng thái công việc
            </h3>
            <p className="text-[11px] text-[#525b6b]">
              Tính trên {metrics.totalLeaf} đầu việc thực thi ({activePlan?.label || "M-Plan"})
            </p>
          </div>

          {donutData.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400">
              Chưa có công việc để thống kê
            </div>
          ) : (
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 items-center gap-2">
              <div className="relative h-[210px] w-full">
                <ResponsiveContainer width="100%" height={210}>
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={82}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {donutData.map((entry, idx) => (
                        <Cell key={idx} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<DonutTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold text-[#1b2230] tabular-nums">
                    {metrics.actualProgress}%
                  </span>
                  <span className="text-[10px] text-[#525b6b] font-medium">Tiến độ</span>
                </div>
              </div>

              <div className="space-y-2.5 px-1">
                {[
                  { label: "Hoàn thành", count: metrics.completed, color: "#10b981", pill: "text-emerald-700" },
                  { label: "Đang làm", count: metrics.inProgress, color: "#1f4fd1", pill: "text-blue-700" },
                  { label: "Quá hạn", count: metrics.overdue, color: "#ef4444", pill: "text-red-600" },
                  { label: "Chưa bắt đầu", count: metrics.notStarted, color: "#cbd5e1", pill: "text-slate-600" },
                ].map((item) => {
                  const pct =
                    metrics.totalLeaf > 0
                      ? Math.round((item.count / metrics.totalLeaf) * 100)
                      : 0;
                  return (
                    <div
                      key={item.label}
                      className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <span className="flex items-center gap-2 text-[#1b2230] font-medium">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        {item.label}
                      </span>
                      <span className={`font-bold tabular-nums ${item.pill}`}>
                        {item.count}{" "}
                        <span className="font-normal text-[#525b6b]">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 3: S-Curve Trend (6 cols) + Team Workload (6 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* S-Curve: Planned vs Actual */}
        <section className="lg:col-span-6 bg-white border border-[#dde1e8] rounded-lg p-4 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[#1b2230]">
                Đường cong tiến độ (Kế hoạch vs Thực tế)
              </h3>
              <p className="text-[11px] text-[#525b6b]">
                Tỷ lệ hoàn thành tích lũy theo mốc thời gian của kế hoạch
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-[#525b6b]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[#94a3b8] inline-block" /> Kế hoạch
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[#1f4fd1] inline-block" /> Thực tế
              </span>
            </div>
          </div>

          {sCurveData.points.length < 2 ? (
            <div className="h-[220px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg bg-slate-50/50">
              Cần cập nhật ngày bắt đầu / kết thúc cho các công việc để vẽ đường cong tiến độ
            </div>
          ) : (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height={220}>
                <AreaChart
                  data={sCurveData.points}
                  margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="projActualFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1f4fd1" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#1f4fd1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e6e9ef" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={{ stroke: "#dde1e8" }}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<TrendTooltip />} />
                  {sCurveData.todayLabel && (
                    <ReferenceLine
                      x={sCurveData.todayLabel}
                      stroke="#ef4444"
                      strokeDasharray="3 3"
                      label={{
                        value: "Hôm nay",
                        position: "top",
                        fill: "#dc2626",
                        fontSize: 10,
                        fontWeight: 600,
                      }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="planned"
                    name="Kế hoạch"
                    stroke="#94a3b8"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    fill="none"
                    dot={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="actual"
                    name="Thực tế"
                    stroke="#1f4fd1"
                    strokeWidth={2.5}
                    fill="url(#projActualFill)"
                    connectNulls={false}
                    dot={{ r: 2.5, fill: "#1f4fd1" }}
                    activeDot={{ r: 4 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Workload by Assignee */}
        <section className="lg:col-span-6 bg-white border border-[#dde1e8] rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-[14px] font-semibold text-[#1b2230] flex items-center gap-1.5">
                <Users size={15} className="text-[#1f4fd1]" />
                <span>Khối lượng công việc theo Nhân sự</span>
              </h3>
              <p className="text-[11px] text-[#525b6b]">
                Phân bổ đầu việc theo trạng thái hoàn thành của từng thành viên
              </p>
            </div>
            <div className="flex items-center gap-2.5 text-[10px] text-[#525b6b]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-[#10b981]" /> Xong
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-[#1f4fd1]" /> Đang làm
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-xs bg-[#cbd5e1]" /> Chưa làm
              </span>
            </div>
          </div>

          {workloadList.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-slate-400">
              Chưa có công việc được phân công
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-1">
              {workloadList.map((member) => {
                const widthPct = Math.max(8, Math.round((member.total / maxWorkload) * 100));
                const donePct = Math.round((member.completed / member.total) * 100);
                const progPct = Math.round((member.inProgress / member.total) * 100);
                const todoPct = Math.max(0, 100 - donePct - progPct);

                return (
                  <div key={member.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`font-semibold truncate ${
                            member.name === "Chưa gán"
                              ? "text-slate-400 italic"
                              : "text-[#1b2230]"
                          }`}
                          title={member.name}
                        >
                          {member.name}
                        </span>
                        {member.overdue > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-red-50 text-red-600 text-[10px] font-semibold shrink-0">
                            {member.overdue} trễ
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[#525b6b] tabular-nums shrink-0">
                        <b className="text-[#14603a]">{member.completed}</b>/{member.total} việc
                      </span>
                    </div>

                    <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full flex rounded-full overflow-hidden transition-all"
                        style={{ width: `${widthPct}%` }}
                      >
                        {donePct > 0 && (
                          <div
                            className="h-full bg-[#10b981]"
                            style={{ width: `${donePct}%` }}
                            title={`Hoàn thành: ${member.completed}`}
                          />
                        )}
                        {progPct > 0 && (
                          <div
                            className="h-full bg-[#1f4fd1]"
                            style={{ width: `${progPct}%` }}
                            title={`Đang làm: ${member.inProgress}`}
                          />
                        )}
                        {todoPct > 0 && (
                          <div
                            className="h-full bg-[#cbd5e1]"
                            style={{ width: `${todoPct}%` }}
                            title={`Chưa bắt đầu: ${member.notStarted}`}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 4: Actionable Attention Panels (3 Columns) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Panel 1: Overdue & Upcoming Tasks */}
        <section className="bg-white border border-[#dde1e8] rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <h3 className="text-[14px] font-semibold text-[#1b2230]">
              Cần xử lý gấp
            </h3>
            <div className="inline-flex bg-[#e6e9ef] p-0.5 rounded-md text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setAttentionTab("overdue")}
                className={`px-2 py-0.5 rounded transition cursor-pointer ${
                  attentionTab === "overdue"
                    ? "bg-white text-red-600 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                Quá hạn ({overdueTasks.length})
              </button>
              <button
                type="button"
                onClick={() => setAttentionTab("upcoming")}
                className={`px-2 py-0.5 rounded transition cursor-pointer ${
                  attentionTab === "upcoming"
                    ? "bg-white text-[#1f4fd1] shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                7 ngày tới ({upcomingTasks.length})
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-[210px] overflow-y-auto pr-0.5 flex-1">
            {(attentionTab === "overdue" ? overdueTasks : upcomingTasks).length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                {attentionTab === "overdue"
                  ? "Không có công việc quá hạn."
                  : "Không có công việc sắp đến hạn trong 7 ngày tới."}
              </div>
            ) : (
              (attentionTab === "overdue" ? overdueTasks : upcomingTasks)
                .slice(0, 8)
                .map((item) => (
                  <div
                    key={item.task.id || item.index}
                    className="p-2 rounded-md border border-slate-100 bg-slate-50/60 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1b2230] truncate" title={item.title}>
                          <span className="text-[#525b6b] font-normal mr-1">{item.code}</span>
                          {item.title}
                        </div>
                        <div className="text-[11px] text-[#525b6b] mt-0.5 flex items-center gap-2">
                          <span className="truncate">{item.assignee || "Chưa gán"}</span>
                          <span>·</span>
                          <span>{item.progress}%</span>
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                          attentionTab === "overdue"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {attentionTab === "overdue"
                          ? `Trễ ${item.daysOverdue}n`
                          : item.daysUntilDue === 0
                          ? "Hôm nay"
                          : `Còn ${item.daysUntilDue}n`}
                      </span>
                    </div>
                  </div>
                ))
            )}
          </div>
        </section>

        {/* Panel 2: Risks & SOW */}
        <section className="bg-white border border-[#dde1e8] rounded-lg p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-[14px] font-semibold text-[#1b2230] flex items-center gap-1.5">
                <ShieldAlert size={15} className="text-amber-600" />
                <span>Rủi ro đang theo dõi</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab("overview")}
                className="text-[11px] font-semibold text-[#1f4fd1] hover:underline cursor-pointer"
              >
                Chi tiết
              </button>
            </div>

            {openRisks.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-md">
                Không có rủi ro nào đang mở.
              </div>
            ) : (
              <div className="space-y-2 max-h-[145px] overflow-y-auto pr-0.5">
                {openRisks.slice(0, 4).map((risk) => {
                  const sevClass =
                    risk.severity === "Cao"
                      ? "bg-red-50 text-red-700 border-red-200"
                      : risk.severity === "Trung bình"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-slate-100 text-slate-600 border-slate-200";
                  return (
                    <div
                      key={risk.id}
                      className="p-2 rounded-md border border-slate-100 bg-slate-50/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#1b2230] truncate" title={risk.title}>
                          {risk.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${sevClass}`}
                        >
                          {risk.severity}
                        </span>
                      </div>
                      {risk.mitigation && (
                        <p className="text-[11px] text-[#525b6b] mt-0.5 line-clamp-1">
                          Hướng xử lý: {risk.mitigation}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* SOW Progress Footer */}
          <div className="pt-2.5 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="font-semibold text-[#1b2230]">Phạm vi công việc (SOW)</span>
              <span className="text-[#525b6b] tabular-nums">
                <b>{sowSummary.done}</b>/{sowSummary.total} hạng mục ({sowSummary.pct}%)
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[#e6e9ef] overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${sowSummary.pct}%` }}
              />
            </div>
          </div>
        </section>

        {/* Panel 3: Operational Pulse (Action Items, Meetings, Docs, Chat) */}
        <section className="bg-white border border-[#dde1e8] rounded-lg p-4 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h3 className="text-[14px] font-semibold text-[#1b2230] flex items-center gap-1.5">
                <ListChecks size={15} className="text-[#1f4fd1]" />
                <span>Action Items (Họp dự án)</span>
              </h3>
              <button
                type="button"
                onClick={() => onNavigateTab("meetings")}
                className="text-[11px] font-semibold text-[#1f4fd1] hover:underline cursor-pointer"
              >
                {meetingPulse.doneActions}/{meetingPulse.totalActions} xong
              </button>
            </div>

            {meetingPulse.openActions.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-md">
                {meetingPulse.totalActions > 0
                  ? "Tất cả Action items cuộc họp đã hoàn thành."
                  : "Chưa có Action items từ cuộc họp."}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[145px] overflow-y-auto pr-0.5">
                {meetingPulse.openActions.map((act) => (
                  <div
                    key={act.id}
                    className="p-2 rounded-md border border-slate-100 bg-slate-50/60 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#1b2230] truncate" title={act.task}>
                        {act.task || "(Chưa nhập nội dung)"}
                      </div>
                      <div className="text-[11px] text-[#525b6b] truncate">
                        {act.owner || "Chưa gán"}
                        {act.dueDate ? ` · Hạn ${act.dueDate}` : ""}
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                        act.status === "Đang làm"
                          ? "bg-[#e3ebff] text-[#1a3f9e]"
                          : "bg-[#eceef2] text-[#414a5a]"
                      }`}
                    >
                      {act.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Quick Activity Counters */}
          <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigateTab("meetings")}
              className="p-2 rounded-md bg-slate-50 hover:bg-blue-50/60 border border-slate-100 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1 text-[10px] text-[#525b6b]">
                <Video size={11} className="text-[#1f4fd1]" />
                <span>Cuộc họp</span>
              </div>
              <div className="text-sm font-bold text-[#1b2230] mt-0.5 tabular-nums">
                {meetingPulse.meetingsCount}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("document")}
              className="p-2 rounded-md bg-slate-50 hover:bg-blue-50/60 border border-slate-100 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1 text-[10px] text-[#525b6b]">
                <FileText size={11} className="text-emerald-600" />
                <span>Tài liệu</span>
              </div>
              <div className="text-sm font-bold text-[#1b2230] mt-0.5 tabular-nums">
                {(project.documents || []).length}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("timeline")}
              className="p-2 rounded-md bg-slate-50 hover:bg-blue-50/60 border border-slate-100 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-1 text-[10px] text-[#525b6b]">
                <MessageSquare size={11} className="text-amber-600" />
                <span>Trao đổi</span>
              </div>
              <div className="text-sm font-bold text-[#1b2230] mt-0.5 tabular-nums">
                {(project.chatMessages || []).length}
              </div>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
