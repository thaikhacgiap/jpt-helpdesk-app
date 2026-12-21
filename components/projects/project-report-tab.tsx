"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { Project, ProjectTask } from "@/lib/project-operations";
import { NhanSu } from "@/lib/nhan-su-operations";
import { getCurrentUser } from "@/lib/auth-operations";
import { EmailNotifyPayload } from "@/lib/email-config";
import {
  ChevronLeft,
  ChevronRight,
  FileDown,
  Send,
  Plus,
  X,
  Printer,
  Copy,
  Check,
  Mail,
  Sparkles,
  Calendar,
  FolderKanban,
  Trash2,
} from "lucide-react";

export type ReportMode = "week" | "month" | "overall";

interface ReportSigner {
  id: string;
  label: string;
  name: string;
  checked: boolean;
  isDefault?: boolean;
}

interface ResolvedReportTask {
  task: ProjectTask;
  index: number;
  depth: 1 | 2 | 3 | 4;
  isParent: boolean;
  parentIdx: number | null;
  code: string;
  title: string;
  assignee: string;
  startDate: Date | null;
  endDate: Date | null;
  startStr: string;
  endStr: string;
  progress: number;
  statusLabel: "Hoàn thành" | "Đang làm" | "Chưa bắt đầu";
}

interface ProjectReportTabProps {
  project: Project;
  staffList: NhanSu[];
  onSaveReportNotes: (nextReportNotes: Record<string, string>) => Promise<void>;
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseTaskDate(raw?: string): Date | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY/MM/DD (with optional ISO time)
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

  // DD/MM/YYYY or DD-MM-YYYY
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

function formatDayMonth(date: Date | null): string {
  if (!date) return "";
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}`;
}

function formatFullDate(date: Date | null): string {
  if (!date) return "";
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function getMondayOfWeek(d: Date): Date {
  const date = startOfDay(d);
  const day = date.getDay(); // 0=Sun, 1=Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  return date;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  next.setDate(next.getDate() + days);
  return next;
}

function getIsoWeekInfo(d: Date): { week: number; year: number } {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: date.getUTCFullYear() };
}

function resolveTaskDepth(task: ProjectTask): 1 | 2 | 3 | 4 {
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

function normalizeTaskProgress(task: ProjectTask): number {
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

function resolveStatusLabel(
  progress: number,
  rawStatus?: ProjectTask["status"],
  isParent?: boolean
): "Hoàn thành" | "Đang làm" | "Chưa bắt đầu" {
  if (progress >= 100 || (!isParent && rawStatus === "Completed")) return "Hoàn thành";
  if (progress > 0 || (!isParent && rawStatus === "In Progress")) return "Đang làm";
  return "Chưa bắt đầu";
}

function buildResolvedPlanTasks(tasks: ProjectTask[]): ResolvedReportTask[] {
  if (!tasks || tasks.length === 0) return [];

  const depths: (1 | 2 | 3 | 4)[] = tasks.map((t) => resolveTaskDepth(t));
  const parentIndices: (number | null)[] = new Array(tasks.length).fill(null);
  const childrenMap: number[][] = tasks.map(() => []);

  const stack: { idx: number; depth: number }[] = [];
  for (let i = 0; i < tasks.length; i++) {
    const d = depths[i];
    while (stack.length > 0 && stack[stack.length - 1].depth >= d) {
      stack.pop();
    }
    if (stack.length > 0) {
      const pIdx = stack[stack.length - 1].idx;
      parentIndices[i] = pIdx;
      childrenMap[pIdx].push(i);
    }
    stack.push({ idx: i, depth: d });
  }

  // Bottom-up rollup for dates and progress
  const effectiveStart: (Date | null)[] = new Array(tasks.length).fill(null);
  const effectiveEnd: (Date | null)[] = new Array(tasks.length).fill(null);
  const effectiveProgress: number[] = new Array(tasks.length).fill(0);

  for (let i = tasks.length - 1; i >= 0; i--) {
    const t = tasks[i];
    const children = childrenMap[i];
    const ownStart = parseTaskDate(t.actualStartDate);
    const ownEnd = parseTaskDate(t.actualEndDate);

    if (children.length === 0) {
      effectiveStart[i] = ownStart;
      effectiveEnd[i] = ownEnd;
      effectiveProgress[i] = normalizeTaskProgress(t);
    } else {
      let minStart: Date | null = null;
      let maxEnd: Date | null = null;
      let sumProg = 0;
      for (const cIdx of children) {
        const cs = effectiveStart[cIdx];
        const ce = effectiveEnd[cIdx];
        if (cs && (!minStart || cs.getTime() < minStart.getTime())) minStart = cs;
        if (ce && (!maxEnd || ce.getTime() > maxEnd.getTime())) maxEnd = ce;
        sumProg += effectiveProgress[cIdx];
      }
      effectiveStart[i] = minStart || ownStart;
      effectiveEnd[i] = maxEnd || ownEnd;
      effectiveProgress[i] = Math.round(sumProg / children.length);
    }
  }

  return tasks.map((t, i) => {
    const depth = depths[i];
    const hasChildren = childrenMap[i].length > 0;
    const isParent = hasChildren || depth === 1;
    const prog = effectiveProgress[i];
    const sDate = effectiveStart[i];
    const eDate = effectiveEnd[i];
    const code =
      t.taskIndex && String(t.taskIndex).trim()
        ? String(t.taskIndex).trim()
        : `T-${String(i + 1).padStart(3, "0")}`;

    return {
      task: t,
      index: i,
      depth,
      isParent,
      parentIdx: parentIndices[i],
      code,
      title: t.title || "(Chưa đặt tên công việc)",
      assignee: (t.assignee || "").trim(),
      startDate: sDate,
      endDate: eDate,
      startStr: formatDayMonth(sDate),
      endStr: formatDayMonth(eDate),
      progress: prog,
      statusLabel: resolveStatusLabel(prog, t.status, hasChildren),
    };
  });
}

function getStatusPillClass(status: ResolvedReportTask["statusLabel"]): string {
  switch (status) {
    case "Hoàn thành":
      return "bg-[#dcf2e4] text-[#14603a]";
    case "Đang làm":
      return "bg-[#e3ebff] text-[#1a3f9e]";
    case "Chưa bắt đầu":
    default:
      return "bg-[#eceef2] text-[#414a5a]";
  }
}

function getProgressBarColor(progress: number): string {
  if (progress >= 100) return "#2e9e5f";
  if (progress > 0) return "#1f4fd1";
  return "#9aa3b2";
}

interface ExportReportParams {
  reportCode: string;
  reportModeLabel: string;
  sectionTasksTitle: string;
  sectionNotesTitle: string;
  projectName: string;
  periodLabel: string;
  authorName: string;
  createdDateStr: string;
  totalCount: number;
  parentCount: number;
  completedCount: number;
  inProgressCount: number;
  notStartedCount: number;
  overallProgress: number;
  rows: ResolvedReportTask[];
  notesText: string;
  includeHeaderImg: boolean;
  includeSignatures: boolean;
  activeSigners: ReportSigner[];
  origin: string;
}

function buildOfficialReportHtml(params: ExportReportParams): string {
  const {
    reportCode,
    reportModeLabel,
    sectionTasksTitle,
    sectionNotesTitle,
    projectName,
    periodLabel,
    authorName,
    createdDateStr,
    totalCount,
    parentCount,
    completedCount,
    inProgressCount,
    notStartedCount,
    overallProgress,
    rows,
    notesText,
    includeHeaderImg,
    includeSignatures,
    activeSigners,
    origin,
  } = params;

  const headerImgSrc = `${origin}/jpt-mom-header.png`;

  const totalSummaryText =
    parentCount > 0
      ? `${totalCount} (gồm ${parentCount} task lớn)`
      : `${totalCount}`;

  // Determine min depth among rows so indentation stays clean and natural
  const minDepth = rows.length > 0 ? Math.min(...rows.map((r) => r.depth)) : 1;

  const taskRowsHtml =
    rows.length > 0
      ? rows
          .map((row) => {
            const cellStyle = row.isParent
              ? "border:1px solid #888;padding:3px 6px;text-align:left;vertical-align:top;font-weight:700;background:#eee;"
              : "border:1px solid #888;padding:3px 6px;text-align:left;vertical-align:top;";
            const relDepth = Math.max(0, row.depth - minDepth);
            const indentPx = row.isParent
              ? relDepth > 0
                ? relDepth * 8
                : 0
              : Math.max(14, relDepth * 14);
            const titleHtml =
              indentPx > 0
                ? `<span style="display:inline-block;padding-left:${indentPx}px">${escapeHtml(row.title)}</span>`
                : escapeHtml(row.title);

            return `<tr>
              <td style="${cellStyle}">${escapeHtml(row.code)}</td>
              <td style="${cellStyle}">${titleHtml}</td>
              <td style="${cellStyle}">${escapeHtml(row.assignee)}</td>
              <td style="${cellStyle}">${escapeHtml(row.startStr)}</td>
              <td style="${cellStyle}">${escapeHtml(row.endStr)}</td>
              <td style="${cellStyle}">${row.progress}%</td>
              <td style="${cellStyle}">${escapeHtml(row.statusLabel)}</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="7" style="border:1px solid #888;padding:8px 6px;text-align:center;color:#666;font-style:italic;">(Không có công việc nào trong kỳ báo cáo này)</td></tr>`;

  const notesHtml = notesText.trim()
    ? escapeHtml(notesText.trim())
    : `<span style="color:#666;font-style:italic;">(Không có ghi chú bổ sung)</span>`;

  const signaturesHtml =
    includeSignatures && activeSigners.length > 0
      ? `<div style="display:grid;grid-template-columns:repeat(${activeSigners.length}, 1fr);gap:12px;text-align:center;margin-top:14px;min-height:95px;font-size:13px;page-break-inside:avoid;">
          ${activeSigners
            .map(
              (s) => `<div style="display:flex;flex-direction:column;justify-content:space-between;min-height:90px;">
                <div><b>${escapeHtml(s.label)}</b></div>
                <div style="margin-top:52px;">${escapeHtml(s.name)}</div>
              </div>`
            )
            .join("")}
        </div>`
      : "";

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>Báo cáo tiến độ dự án - ${escapeHtml(reportCode)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #fff;
    color: #111;
    font-family: 'Times New Roman', Times, serif;
    font-size: 13px;
    line-height: 1.35;
  }
  .page {
    width: 794px;
    max-width: 100%;
    min-height: 1040px;
    margin: 0 auto;
    padding: 36px 44px;
    background: #fff;
    color: #111;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 12px;
  }
  th {
    border: 1px solid #888;
    padding: 3px 6px;
    text-align: left;
    vertical-align: top;
    font-weight: 700;
    background: #eee;
  }
  td {
    border: 1px solid #888;
    padding: 3px 6px;
    text-align: left;
    vertical-align: top;
    word-wrap: break-word;
  }
  h1 {
    margin: 4px 0 0;
    font-size: 20px;
    text-align: center;
    font-weight: 700;
  }
  h2 {
    margin: 8px 0 2px;
    font-size: 14px;
    font-weight: 700;
  }
  @media print {
    body { margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { width: auto; min-height: auto; padding: 0; margin: 0; }
    tr { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <div class="page">
    ${
      includeHeaderImg
        ? `<img id="jpt-report-header-img" src="${headerImgSrc}" alt="Công ty Cổ phần Công nghệ JProTech" style="display:block;width:100%;height:auto;" />`
        : ""
    }
    <div style="text-align:right;font-size:12px;">Số: ${escapeHtml(reportCode)}</div>
    <h1>BÁO CÁO TIẾN ĐỘ DỰ ÁN</h1>
    <div style="text-align:center;font-size:13px;margin-bottom:2px;">${escapeHtml(reportModeLabel)}</div>

    <table>
      <colgroup>
        <col style="width:26%" />
        <col style="width:34%" />
        <col style="width:20%" />
        <col style="width:20%" />
      </colgroup>
      <tr>
        <th>Dự án</th>
        <th>Kỳ báo cáo</th>
        <th>Người lập</th>
        <th>Ngày lập</th>
      </tr>
      <tr>
        <td>${escapeHtml(projectName)}</td>
        <td>${escapeHtml(periodLabel)}</td>
        <td>${escapeHtml(authorName)}</td>
        <td>${escapeHtml(createdDateStr)}</td>
      </tr>
    </table>

    <h2>1. Tổng quan</h2>
    <table>
      <colgroup>
        <col style="width:24%" />
        <col style="width:18%" />
        <col style="width:18%" />
        <col style="width:20%" />
        <col style="width:20%" />
      </colgroup>
      <tr>
        <th>Tổng task</th>
        <th>Hoàn thành</th>
        <th>Đang làm</th>
        <th>Chưa bắt đầu</th>
        <th>Tiến độ chung</th>
      </tr>
      <tr>
        <td>${escapeHtml(totalSummaryText)}</td>
        <td>${completedCount}</td>
        <td>${inProgressCount}</td>
        <td>${notStartedCount}</td>
        <td>${overallProgress}%</td>
      </tr>
    </table>

    <h2>2. ${escapeHtml(sectionTasksTitle)}</h2>
    <table>
      <colgroup>
        <col style="width:9%" />
        <col style="width:31%" />
        <col style="width:12%" />
        <col style="width:9%" />
        <col style="width:10%" />
        <col style="width:9%" />
        <col style="width:20%" />
      </colgroup>
      <tr>
        <th>Mã</th>
        <th>Công việc</th>
        <th>Phụ trách</th>
        <th>Bắt đầu</th>
        <th>Kết thúc</th>
        <th>Tiến độ</th>
        <th>Trạng thái</th>
      </tr>
      ${taskRowsHtml}
    </table>

    <h2>3. ${escapeHtml(sectionNotesTitle)}</h2>
    <div style="font-size:12px;white-space:pre-line;line-height:1.45;">${notesHtml}</div>

    ${signaturesHtml}
  </div>
</body>
</html>`;
}

export default function ProjectReportTab({
  project,
  staffList,
  onSaveReportNotes,
}: ProjectReportTabProps) {
  const currentUser = useMemo(() => getCurrentUser(), []);

  // Plan selector (M-Plan + optional subPlans)
  const [selectedPlanId, setSelectedPlanId] = useState<string>("main");

  // Report mode & active period cursor
  const [reportMode, setReportMode] = useState<ReportMode>("week");
  const [weekMonday, setWeekMonday] = useState<Date>(() => getMondayOfWeek(new Date()));
  const [monthCursor, setMonthCursor] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Editable report code (auto-updates with mode/period unless manually overridden)
  const [customReportCode, setCustomReportCode] = useState<string | null>(null);

  // Notes & debounced auto-save
  const [localNotes, setLocalNotes] = useState<Record<string, string>>(
    () => project.reportNotes || {}
  );
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync when project.reportNotes updates externally
  useEffect(() => {
    if (project.reportNotes) {
      setLocalNotes((prev) => ({ ...project.reportNotes, ...prev }));
    }
  }, [project.id]);

  // Export options
  const [includeHeaderImg, setIncludeHeaderImg] = useState<boolean>(true);
  const [includeSignatures, setIncludeSignatures] = useState<boolean>(true);
  const [signers, setSigners] = useState<ReportSigner[]>(() => [
    {
      id: "signer-author",
      label: "Người lập",
      name: currentUser?.name || "",
      checked: true,
      isDefault: true,
    },
    {
      id: "signer-pm",
      label: "Quản lý dự án",
      name: project.manager || "",
      checked: true,
      isDefault: true,
    },
  ]);

  // Keep PM name in sync if project loads asynchronously
  useEffect(() => {
    if (project.manager) {
      setSigners((prev) =>
        prev.map((s) =>
          s.id === "signer-pm" && !s.name ? { ...s, name: project.manager } : s
        )
      );
    }
  }, [project.manager]);

  // Modals
  const [isPdfPreviewOpen, setIsPdfPreviewOpen] = useState(false);
  const [isSendModalOpen, setIsSendModalOpen] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [sendingSystemEmail, setSendingSystemEmail] = useState(false);
  const [systemEmailResult, setSystemEmailResult] = useState<{ success: boolean; message: string } | null>(null);

  // Available plans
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

  const activePlan = useMemo(() => {
    return planOptions.find((p) => p.id === selectedPlanId) || planOptions[0];
  }, [planOptions, selectedPlanId]);

  // Resolve full task hierarchy & rollups from selected plan
  const resolvedTasks = useMemo(
    () => buildResolvedPlanTasks(activePlan?.tasks || []),
    [activePlan]
  );

  // Compute current period bounds & labels
  const periodInfo = useMemo(() => {
    if (reportMode === "week") {
      const start = startOfDay(weekMonday);
      const end = addDays(start, 6);
      const { week, year } = getIsoWeekInfo(start);
      const label = `Tuần ${week}: ${formatDayMonth(start)} – ${formatFullDate(end)}`;
      const key = `${selectedPlanId}:week-${year}-W${String(week).padStart(2, "0")}`;
      const codeSuffix = `W${String(week).padStart(2, "0")}-${year}`;
      return {
        start,
        end,
        label,
        key,
        codeSuffix,
        modeLabel: "Báo cáo tuần",
        tasksHeading: "Danh sách task trong tuần",
        notesHeading: "Vấn đề và kế hoạch tuần tới",
        kpiTotalLabel: "Task trong tuần",
        kpiProgressLabel: "Tiến độ chung của tuần",
      };
    }

    if (reportMode === "month") {
      const start = new Date(monthCursor.year, monthCursor.month, 1);
      const end = new Date(monthCursor.year, monthCursor.month + 1, 0);
      const mm = String(monthCursor.month + 1).padStart(2, "0");
      const label = `Tháng ${mm}/${monthCursor.year}: ${formatDayMonth(start)} – ${formatFullDate(end)}`;
      const key = `${selectedPlanId}:month-${monthCursor.year}-${mm}`;
      const codeSuffix = `T${mm}-${monthCursor.year}`;
      return {
        start,
        end,
        label,
        key,
        codeSuffix,
        modeLabel: "Báo cáo tháng",
        tasksHeading: "Danh sách task trong tháng",
        notesHeading: "Vấn đề và kế hoạch tháng tới",
        kpiTotalLabel: "Task trong tháng",
        kpiProgressLabel: "Tiến độ chung của tháng",
      };
    }

    // Overall
    let minD: Date | null = null;
    let maxD: Date | null = null;
    resolvedTasks.forEach((r) => {
      if (r.startDate && (!minD || r.startDate.getTime() < minD.getTime())) minD = r.startDate;
      if (r.endDate && (!maxD || r.endDate.getTime() > maxD.getTime())) maxD = r.endDate;
    });
    const rangeStr =
      minD && maxD
        ? `: ${formatFullDate(minD)} – ${formatFullDate(maxD)}`
        : minD
        ? `: Từ ${formatFullDate(minD)}`
        : "";
    const label = `Toàn bộ dự án${rangeStr}`;
    const key = `${selectedPlanId}:overall`;
    const codeSuffix = "TONGTHE";
    return {
      start: minD,
      end: maxD,
      label,
      key,
      codeSuffix,
      modeLabel: "Báo cáo tổng thể",
      tasksHeading: "Danh sách task toàn dự án",
      notesHeading: "Vấn đề và kế hoạch giai đoạn tới",
      kpiTotalLabel: "Tổng task",
      kpiProgressLabel: "Tiến độ chung của dự án",
    };
  }, [reportMode, weekMonday, monthCursor, selectedPlanId, resolvedTasks]);

  // Reset custom code override when mode or period changes
  useEffect(() => {
    setCustomReportCode(null);
  }, [periodInfo.key]);

  const defaultReportCode = useMemo(() => {
    const cleanCode = (project.code || "DA").replace(/\s+/g, "");
    return `BC-${cleanCode}-${periodInfo.codeSuffix}`;
  }, [project.code, periodInfo.codeSuffix]);

  const reportCode = customReportCode !== null ? customReportCode : defaultReportCode;

  // Filter tasks for the active period while preserving parent hierarchy
  const filteredTasks = useMemo(() => {
    if (reportMode === "overall") return resolvedTasks;
    if (!periodInfo.start || !periodInfo.end) return resolvedTasks;

    const pStart = periodInfo.start.getTime();
    const pEnd = periodInfo.end.getTime();
    const includedSet = new Set<number>();

    const overlaps = (s: Date | null, e: Date | null) => {
      if (!s && !e) return false;
      const startMs = (s || e)!.getTime();
      const endMs = (e || s)!.getTime();
      const lo = Math.min(startMs, endMs);
      const hi = Math.max(startMs, endMs);
      return lo <= pEnd && hi >= pStart;
    };

    // Mark matching leaf tasks (and standalone parent tasks with no children)
    const hasChild = new Set<number>();
    resolvedTasks.forEach((r) => {
      if (r.parentIdx !== null) hasChild.add(r.parentIdx);
    });

    resolvedTasks.forEach((r) => {
      const isLeaf = !hasChild.has(r.index);
      if (isLeaf && overlaps(r.startDate, r.endDate)) {
        includedSet.add(r.index);
        // Include all ancestor chain so parent rows stay visible
        let currParent = r.parentIdx;
        while (currParent !== null) {
          includedSet.add(currParent);
          currParent = resolvedTasks[currParent]?.parentIdx ?? null;
        }
      }
    });

    return resolvedTasks.filter((r) => includedSet.has(r.index));
  }, [resolvedTasks, reportMode, periodInfo.start, periodInfo.end]);

  // KPI metrics
  const kpi = useMemo(() => {
    const totalCount = filteredTasks.length;
    const parentCount = filteredTasks.filter((r) => r.isParent).length;
    const completedCount = filteredTasks.filter((r) => r.statusLabel === "Hoàn thành").length;
    const inProgressCount = filteredTasks.filter((r) => r.statusLabel === "Đang làm").length;
    const notStartedCount = filteredTasks.filter((r) => r.statusLabel === "Chưa bắt đầu").length;

    // Progress: average of leaf tasks in the filtered list (falls back to all filtered rows)
    const leafRows = filteredTasks.filter((r) => !r.isParent);
    const progressBasis = leafRows.length > 0 ? leafRows : filteredTasks;
    const overallProgress =
      progressBasis.length > 0
        ? Math.round(
            progressBasis.reduce((sum, r) => sum + r.progress, 0) / progressBasis.length
          )
        : 0;

    return {
      totalCount,
      parentCount,
      completedCount,
      inProgressCount,
      notStartedCount,
      overallProgress,
    };
  }, [filteredTasks]);

  // Nearest period with tasks helper (when current week/month has 0 tasks)
  const nearestTaskDate = useMemo(() => {
    if (resolvedTasks.length === 0) return null;
    const todayMs = startOfDay(new Date()).getTime();
    let bestDate: Date | null = null;
    let bestDist = Infinity;
    for (const r of resolvedTasks) {
      if (r.isParent) continue;
      const d = r.startDate || r.endDate;
      if (!d) continue;
      const dist = Math.abs(d.getTime() - todayMs);
      if (dist < bestDist) {
        bestDist = dist;
        bestDate = d;
      }
    }
    if (!bestDate) {
      for (const r of resolvedTasks) {
        const d = r.startDate || r.endDate;
        if (d) {
          bestDate = d;
          break;
        }
      }
    }
    return bestDate;
  }, [resolvedTasks]);

  // Notes value for current period
  const currentNote = localNotes[periodInfo.key] || "";

  const handleNoteChange = (value: string) => {
    const nextNotes = { ...localNotes, [periodInfo.key]: value };
    setLocalNotes(nextNotes);
    setSaveState("saving");

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        await onSaveReportNotes(nextNotes);
        setSaveState("saved");
        setTimeout(() => setSaveState((s) => (s === "saved" ? "idle" : s)), 2000);
      } catch (err) {
        console.error("Failed to save report notes:", err);
        setSaveState("idle");
      }
    }, 700);
  };

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleGenerateSuggestedNotes = () => {
    const parts: string[] = [];
    const openRisks = (project.risks || []).filter((r) => r.status !== "Đã xử lý");
    if (openRisks.length > 0) {
      parts.push(
        "Vấn đề / Rủi ro đang theo dõi:\n" +
          openRisks
            .map(
              (r) =>
                `- [${r.severity}] ${r.title}${r.mitigation ? ` (Hướng xử lý: ${r.mitigation})` : ""}`
            )
            .join("\n")
      );
    }

    const todayMs = startOfDay(new Date()).getTime();
    const overdueTasks = filteredTasks.filter(
      (r) => !r.isParent && r.progress < 100 && r.endDate && r.endDate.getTime() < todayMs
    );
    if (overdueTasks.length > 0) {
      parts.push(
        "Công việc cần đẩy nhanh tiến độ:\n" +
          overdueTasks
            .map(
              (r) =>
                `- ${r.code} ${r.title} (${r.progress}%, hạn ${r.endStr}${r.assignee ? `, phụ trách: ${r.assignee}` : ""})`
            )
            .join("\n")
      );
    }

    const upcomingTasks = filteredTasks
      .filter((r) => !r.isParent && r.progress < 100 && (!r.endDate || r.endDate.getTime() >= todayMs))
      .slice(0, 5);
    if (upcomingTasks.length > 0) {
      parts.push(
        `Kế hoạch ${reportMode === "week" ? "tuần tới" : reportMode === "month" ? "tháng tới" : "tiếp theo"}:\n` +
          upcomingTasks
            .map((r) => `- Tiếp tục triển khai ${r.code} ${r.title} (${r.progress}%)`)
            .join("\n")
      );
    }

    if (parts.length === 0) {
      parts.push("Tiến độ đang bám sát kế hoạch. Tiếp tục triển khai các hạng mục theo lịch đã duyệt.");
    }

    const suggested = parts.join("\n\n");
    const nextValue = currentNote.trim() ? `${currentNote.trim()}\n\n${suggested}` : suggested;
    handleNoteChange(nextValue);
  };

  // Period Navigation
  const isCurrentWeek = useMemo(() => {
    return getMondayOfWeek(new Date()).getTime() === weekMonday.getTime();
  }, [weekMonday]);

  const isCurrentMonth = useMemo(() => {
    const now = new Date();
    return monthCursor.year === now.getFullYear() && monthCursor.month === now.getMonth();
  }, [monthCursor]);

  const handlePrevPeriod = () => {
    if (reportMode === "week") {
      setWeekMonday((prev) => addDays(prev, -7));
    } else if (reportMode === "month") {
      setMonthCursor((prev) =>
        prev.month === 0
          ? { year: prev.year - 1, month: 11 }
          : { year: prev.year, month: prev.month - 1 }
      );
    }
  };

  const handleNextPeriod = () => {
    if (reportMode === "week") {
      setWeekMonday((prev) => addDays(prev, 7));
    } else if (reportMode === "month") {
      setMonthCursor((prev) =>
        prev.month === 11
          ? { year: prev.year + 1, month: 0 }
          : { year: prev.year, month: prev.month + 1 }
      );
    }
  };

  const handleJumpToday = () => {
    const now = new Date();
    if (reportMode === "week") setWeekMonday(getMondayOfWeek(now));
    if (reportMode === "month")
      setMonthCursor({ year: now.getFullYear(), month: now.getMonth() });
  };

  const handleJumpNearestTask = () => {
    if (!nearestTaskDate) return;
    if (reportMode === "week") {
      setWeekMonday(getMondayOfWeek(nearestTaskDate));
    } else if (reportMode === "month") {
      setMonthCursor({
        year: nearestTaskDate.getFullYear(),
        month: nearestTaskDate.getMonth(),
      });
    }
  };

  // Signer handlers
  const handleToggleSigner = (id: string) => {
    setSigners((prev) =>
      prev.map((s) => (s.id === id ? { ...s, checked: !s.checked } : s))
    );
  };

  const handleUpdateSigner = (id: string, field: "label" | "name", value: string) => {
    setSigners((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  const handleAddSigner = () => {
    setSigners((prev) => [
      ...prev,
      {
        id: `signer-${Date.now()}`,
        label: "Đại diện khách hàng",
        name: "",
        checked: true,
        isDefault: false,
      },
    ]);
  };

  const handleRemoveSigner = (id: string) => {
    setSigners((prev) => prev.filter((s) => s.id !== id));
  };

  // Author name for metadata table
  const authorName = useMemo(() => {
    const authorSigner = signers.find((s) => s.id === "signer-author");
    return (authorSigner?.name || currentUser?.name || "—").trim();
  }, [signers, currentUser]);

  const createdDateStr = useMemo(() => formatFullDate(new Date()), []);

  const activeSigners = useMemo(
    () => signers.filter((s) => s.checked),
    [signers]
  );

  // Build HTML for PDF preview & print
  const reportHtml = useMemo(() => {
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return buildOfficialReportHtml({
      reportCode,
      reportModeLabel: periodInfo.modeLabel,
      sectionTasksTitle: periodInfo.tasksHeading,
      sectionNotesTitle: periodInfo.notesHeading,
      projectName: project.name,
      periodLabel: periodInfo.label,
      authorName,
      createdDateStr,
      totalCount: kpi.totalCount,
      parentCount: kpi.parentCount,
      completedCount: kpi.completedCount,
      inProgressCount: kpi.inProgressCount,
      notStartedCount: kpi.notStartedCount,
      overallProgress: kpi.overallProgress,
      rows: filteredTasks,
      notesText: currentNote,
      includeHeaderImg,
      includeSignatures,
      activeSigners,
      origin,
    });
  }, [
    reportCode,
    periodInfo,
    project.name,
    authorName,
    createdDateStr,
    kpi,
    filteredTasks,
    currentNote,
    includeHeaderImg,
    includeSignatures,
    activeSigners,
  ]);

  const handlePrintPdf = () => {
    const printWin = window.open("", "_blank", "width=900,height=1050");
    if (!printWin) {
      alert("Trình duyệt đang chặn cửa sổ bật lên (Popup). Vui lòng cho phép popup để xuất PDF.");
      return;
    }
    printWin.document.open();
    printWin.document.write(reportHtml);
    printWin.document.close();

    const triggerPrint = () => {
      try {
        printWin.focus();
        printWin.print();
      } catch {
        // Ignore if closed
      }
    };

    const img = printWin.document.getElementById("jpt-report-header-img") as HTMLImageElement | null;
    if (img && !img.complete) {
      img.onload = () => setTimeout(triggerPrint, 150);
      img.onerror = () => setTimeout(triggerPrint, 150);
    } else {
      setTimeout(triggerPrint, 250);
    }
  };

  // Plain-text summary for "Gửi báo cáo"
  const plainTextSummary = useMemo(() => {
    const lines: string[] = [
      `BÁO CÁO TIẾN ĐỘ DỰ ÁN (${periodInfo.modeLabel.toUpperCase()})`,
      `Số báo cáo: ${reportCode}`,
      `Dự án: ${project.name} (${project.code})`,
      `Kỳ báo cáo: ${periodInfo.label}`,
      `Người lập: ${authorName} | Ngày lập: ${createdDateStr}`,
      "",
      "1. TỔNG QUAN",
      `- Tổng task: ${kpi.totalCount}${kpi.parentCount > 0 ? ` (gồm ${kpi.parentCount} task lớn)` : ""}`,
      `- Hoàn thành: ${kpi.completedCount} | Đang làm: ${kpi.inProgressCount} | Chưa bắt đầu: ${kpi.notStartedCount}`,
      `- Tiến độ chung: ${kpi.overallProgress}%`,
      "",
      `2. ${periodInfo.tasksHeading.toUpperCase()}`,
    ];

    if (filteredTasks.length === 0) {
      lines.push("(Không có task nào trong kỳ này)");
    } else {
      filteredTasks.forEach((r) => {
        const prefix = r.isParent ? "■ " : "   - ";
        const dateRange =
          r.startStr || r.endStr ? ` [${r.startStr || "?"}–${r.endStr || "?"}]` : "";
        const assigneeText = r.assignee ? ` (${r.assignee})` : "";
        lines.push(
          `${prefix}${r.code} ${r.title}${assigneeText}${dateRange}: ${r.progress}% - ${r.statusLabel}`
        );
      });
    }

    lines.push("", `3. ${periodInfo.notesHeading.toUpperCase()}`);
    lines.push(currentNote.trim() || "(Không có ghi chú bổ sung)");

    return lines.join("\n");
  }, [
    periodInfo,
    reportCode,
    project.name,
    project.code,
    authorName,
    createdDateStr,
    kpi,
    filteredTasks,
    currentNote,
  ]);

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(plainTextSummary);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      alert("Không thể sao chép vào bộ nhớ tạm.");
    }
  };

  const handleSendViaSystemEmail = async () => {
    setSendingSystemEmail(true);
    setSystemEmailResult(null);
    try {
      const payload: EmailNotifyPayload & { origin: string } = {
        eventKey: "project_mom_report_sent",
        subject: `[${project.code}] ${periodInfo.modeLabel} - ${project.name} (${periodInfo.label})`,
        headline: `${periodInfo.modeLabel}: ${project.name}`,
        summary: plainTextSummary,
        details: [
          { label: "Số báo cáo", value: reportCode },
          { label: "Dự án", value: `${project.code} - ${project.name}` },
          { label: "Kỳ báo cáo", value: periodInfo.label },
          { label: "Người lập", value: authorName },
          { label: "Tiến độ chung", value: `${kpi.overallProgress}% (${kpi.completedCount}/${kpi.totalCount} hoàn thành)` },
        ],
        actionPath: `/projects/${project.id}`,
        actionLabel: "Mở trang Dự án",
        relatedUserNames: [project.manager, authorName].filter(Boolean) as string[],
        origin: typeof window !== "undefined" ? window.location.origin : "",
      };

      const res = await fetch("/api/email/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setSystemEmailResult({
          success: true,
          message: `Đã gửi email từ techsupport@jprotech.vn tới ${data.recipients?.length || 0} người nhận theo phân quyền.`,
        });
      } else {
        setSystemEmailResult({
          success: false,
          message: data.reason || data.error || "Chưa gửi được email (kiểm tra cấu hình SMTP trong Setting).",
        });
      }
    } catch (err: unknown) {
      setSystemEmailResult({
        success: false,
        message: err instanceof Error ? err.message : "Lỗi gửi email hệ thống.",
      });
    } finally {
      setSendingSystemEmail(false);
    }
  };

  const mailtoHref = useMemo(() => {
    const subject = encodeURIComponent(
      `[${project.code}] ${periodInfo.modeLabel} - ${project.name} (${periodInfo.label})`
    );
    const body = encodeURIComponent(plainTextSummary);
    return `mailto:?subject=${subject}&body=${body}`;
  }, [project.code, project.name, periodInfo, plainTextSummary]);

  // Unique staff names for autocomplete datalist
  const staffNames = useMemo(() => {
    const set = new Set<string>();
    staffList.forEach((s) => {
      if (s.ten_nhan_su?.trim()) set.add(s.ten_nhan_su.trim());
    });
    if (project.manager?.trim()) set.add(project.manager.trim());
    if (currentUser?.name?.trim()) set.add(currentUser.name.trim());
    return Array.from(set);
  }, [staffList, project.manager, currentUser]);

  // Minimum depth in filtered rows for clean visual indentation
  const minVisibleDepth = useMemo(() => {
    if (filteredTasks.length === 0) return 1;
    return Math.min(...filteredTasks.map((r) => r.depth));
  }, [filteredTasks]);

  return (
    <div className="bg-[#f4f5f8] -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 rounded-xl border border-[#dde1e8] text-[#1b2230] text-sm">
      {/* Staff autocomplete datalist */}
      <datalist id="project-report-staff-list">
        {staffNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {/* Compact Unified Top Toolbar */}
      <div className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-2 mb-2.5 shadow-xs">
        {/* Line 1: Title, Report Code & Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 className="text-[15px] font-semibold text-[#1b2230] leading-tight whitespace-nowrap">
              Báo cáo dự án
            </h2>
            <span className="text-slate-300 hidden sm:inline">|</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#525b6b]">
              <span>Số:</span>
              <input
                type="text"
                value={reportCode}
                onChange={(e) => setCustomReportCode(e.target.value)}
                className="px-2 py-0.5 text-xs font-medium text-[#1b2230] bg-slate-50 border border-[#dde1e8] rounded focus:outline-none focus:border-[#1f4fd1] w-48"
                title="Chỉnh sửa số báo cáo"
              />
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsPdfPreviewOpen(true)}
              className="h-8 px-3 rounded-md text-xs font-semibold border border-[#cfd5df] bg-white text-[#1b2230] hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileDown size={14} />
              <span>Xuất PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setIsSendModalOpen(true)}
              className="h-8 px-3 rounded-md text-xs font-semibold border border-[#1f4fd1] bg-[#1f4fd1] text-white hover:bg-[#1941b0] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Send size={14} />
              <span>Gửi báo cáo</span>
            </button>
          </div>
        </div>

        {/* Line 2: Report Mode Tabs + Plan Selector + Period Navigator */}
        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Loại báo cáo"
              className="inline-flex gap-0.5 bg-[#e6e9ef] p-0.5 rounded-md"
            >
              {(
                [
                  { id: "week", label: "Báo cáo tuần" },
                  { id: "month", label: "Báo cáo tháng" },
                  { id: "overall", label: "Báo cáo tổng thể" },
                ] as const
              ).map((tab) => {
                const active = reportMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setReportMode(tab.id)}
                    className={`h-7 px-3 rounded text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? "bg-[#1f4fd1] text-white shadow-xs"
                        : "bg-transparent text-[#1b2230] hover:bg-white/60"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {planOptions.length > 1 && (
              <div className="inline-flex items-center gap-1.5 bg-slate-50 border border-[#cfd5df] rounded-md px-2 h-8">
                <FolderKanban size={13} className="text-[#525b6b]" />
                <select
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="text-xs font-medium text-[#1b2230] bg-transparent focus:outline-none cursor-pointer"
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
          </div>

          {/* Right Period Navigator */}
          <div className="flex items-center gap-1.5">
            {reportMode !== "overall" ? (
              <>
                {((reportMode === "week" && !isCurrentWeek) ||
                  (reportMode === "month" && !isCurrentMonth)) && (
                  <button
                    type="button"
                    onClick={handleJumpToday}
                    className="h-7 px-2 rounded border border-[#cfd5df] bg-white text-xs font-semibold text-[#1f4fd1] hover:bg-blue-50 transition-colors cursor-pointer"
                  >
                    {reportMode === "week" ? "Tuần này" : "Tháng này"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePrevPeriod}
                  aria-label={reportMode === "week" ? "Tuần trước" : "Tháng trước"}
                  className="h-7 w-7 rounded border border-[#cfd5df] bg-white text-[#1b2230] hover:bg-slate-50 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="font-bold text-xs text-[#1b2230] px-1 min-w-[180px] text-center">
                  {periodInfo.label}
                </span>
                <button
                  type="button"
                  onClick={handleNextPeriod}
                  aria-label={reportMode === "week" ? "Tuần sau" : "Tháng sau"}
                  className="h-7 w-7 rounded border border-[#cfd5df] bg-white text-[#1b2230] hover:bg-slate-50 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ChevronRight size={14} />
                </button>
              </>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-2.5 h-7 rounded bg-slate-50 border border-[#dde1e8] text-xs font-semibold text-[#1b2230]">
                <Calendar size={13} className="text-[#1f4fd1]" />
                <span>{periodInfo.label}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Stack */}
      <div className="flex flex-col gap-2.5">
        {/* 5 Compact KPI Summary Cards */}
        <div className="flex flex-wrap gap-2">
          <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2 flex-1 min-w-[140px]">
            <div className="text-[11px] text-[#525b6b] truncate">
              {periodInfo.kpiTotalLabel}
              {kpi.parentCount > 0 ? ` (${kpi.parentCount} task lớn)` : ""}
            </div>
            <div className="mt-0.5 text-lg font-bold leading-tight text-[#1b2230] tabular-nums">
              {kpi.totalCount}
            </div>
          </div>

          <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2 flex-1 min-w-[110px]">
            <div className="text-[11px] text-[#525b6b]">Hoàn thành</div>
            <div className="mt-0.5 text-lg font-bold leading-tight text-[#14603a] tabular-nums">
              {kpi.completedCount}
            </div>
          </div>

          <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2 flex-1 min-w-[110px]">
            <div className="text-[11px] text-[#525b6b]">Đang làm</div>
            <div className="mt-0.5 text-lg font-bold leading-tight text-[#1a3f9e] tabular-nums">
              {kpi.inProgressCount}
            </div>
          </div>

          <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2 flex-1 min-w-[110px]">
            <div className="text-[11px] text-[#525b6b]">Chưa bắt đầu</div>
            <div className="mt-0.5 text-lg font-bold leading-tight text-[#414a5a] tabular-nums">
              {kpi.notStartedCount}
            </div>
          </div>

          <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2 flex-[2] min-w-[220px] flex flex-col justify-between">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] text-[#525b6b]">{periodInfo.kpiProgressLabel}</span>
              <span className="text-base font-bold leading-tight text-[#1b2230] tabular-nums">
                {kpi.overallProgress}%
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded bg-[#e6e9ef] overflow-hidden">
                <div
                  className="h-full rounded transition-all duration-300"
                  style={{
                    width: `${kpi.overallProgress}%`,
                    backgroundColor: getProgressBarColor(kpi.overallProgress),
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Task List Section */}
        <section className="bg-white border border-[#dde1e8] rounded-lg px-4 py-3 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 text-[15px] font-semibold text-[#1b2230]">
              {periodInfo.tasksHeading}
            </h3>
            <span className="text-xs text-[#525b6b]">
              Nguồn: <b>{activePlan?.label || "M-Plan"}</b> (lọc theo Bắt đầu TT / Kết thúc TT) · {filteredTasks.length} dòng
            </span>
          </div>

          {filteredTasks.length === 0 ? (
            <div className="py-8 px-4 text-center border border-dashed border-[#dde1e8] rounded-lg bg-slate-50/60">
              <p className="text-sm font-medium text-[#414a5a]">
                {resolvedTasks.length === 0
                  ? "Bảng kế hoạch hiện chưa có công việc nào."
                  : `Không có công việc nào có thời gian thực hiện thực tế (TT) trùng với ${periodInfo.label}.`}
              </p>
              {resolvedTasks.length > 0 && reportMode !== "overall" && (
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  {nearestTaskDate && (
                    <button
                      type="button"
                      onClick={handleJumpNearestTask}
                      className="h-8 px-3 rounded-md bg-[#1f4fd1] text-white text-xs font-semibold hover:bg-[#1941b0] transition-colors cursor-pointer"
                    >
                      Chuyển tới {reportMode === "week" ? "tuần" : "tháng"} gần nhất có task (
                      {formatFullDate(nearestTaskDate)})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setReportMode("overall")}
                    className="h-8 px-3 rounded-md border border-[#cfd5df] bg-white text-xs font-semibold text-[#1b2230] hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    Xem báo cáo tổng thể ({resolvedTasks.length} task)
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <div role="table" className="min-w-[760px]">
                {/* Header Row */}
                <div
                  role="row"
                  className="grid gap-3 items-center py-2 px-2 border-b border-[#e6e9ef] text-xs font-semibold text-[#525b6b]"
                  style={{
                    gridTemplateColumns:
                      "76px minmax(0,2fr) 120px 68px 72px minmax(130px,1fr) 120px",
                  }}
                >
                  <span role="columnheader">Mã</span>
                  <span role="columnheader">Công việc</span>
                  <span role="columnheader">Phụ trách</span>
                  <span role="columnheader">Bắt đầu</span>
                  <span role="columnheader">Kết thúc</span>
                  <span role="columnheader">Tiến độ</span>
                  <span role="columnheader">Trạng thái</span>
                </div>

                {/* Data Rows */}
                {filteredTasks.map((row) => {
                  const relDepth = Math.max(0, row.depth - minVisibleDepth);
                  const indentPx = row.isParent
                    ? relDepth > 0
                      ? relDepth * 10
                      : 0
                    : Math.max(20, relDepth * 18);

                  return (
                    <div
                      key={row.task.id || `${row.index}-${row.code}`}
                      role="row"
                      className={`grid gap-3 items-center py-2 px-2 border-b border-[#e6e9ef] text-sm ${
                        row.isParent
                          ? "bg-[#f1f4fa] font-semibold text-[#1b2230]"
                          : "bg-white hover:bg-slate-50/70 text-[#1b2230]"
                      }`}
                      style={{
                        gridTemplateColumns:
                          "76px minmax(0,2fr) 120px 68px 72px minmax(130px,1fr) 120px",
                      }}
                    >
                      <span
                        role="cell"
                        className="text-[#525b6b] font-normal truncate"
                        title={row.code}
                      >
                        {row.code}
                      </span>

                      <span role="cell" className="min-w-0 truncate" title={row.title}>
                        <span style={{ paddingLeft: `${indentPx}px` }}>
                          {row.title}
                        </span>
                      </span>

                      <span
                        role="cell"
                        className={`truncate ${row.isParent ? "font-semibold" : "font-normal"}`}
                        title={row.assignee || "Chưa gán"}
                      >
                        {row.assignee}
                      </span>

                      <span
                        role="cell"
                        className="tabular-nums"
                        title={formatFullDate(row.startDate)}
                      >
                        {row.startStr}
                      </span>

                      <span
                        role="cell"
                        className="tabular-nums"
                        title={formatFullDate(row.endDate)}
                      >
                        {row.endStr}
                      </span>

                      <span role="cell">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded bg-[#e6e9ef] overflow-hidden">
                            <div
                              className="h-full rounded transition-all"
                              style={{
                                width: `${row.progress}%`,
                                backgroundColor: getProgressBarColor(row.progress),
                              }}
                            />
                          </div>
                          <span className="w-9 text-right text-xs font-medium tabular-nums">
                            {row.progress}%
                          </span>
                        </div>
                      </span>

                      <span role="cell">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${getStatusPillClass(
                            row.statusLabel
                          )}`}
                        >
                          {row.statusLabel}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {/* Issues & Next Period Plan Section */}
        <section className="bg-white border border-[#dde1e8] rounded-[10px] px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <h3 className="m-0 text-[15px] font-semibold text-[#1b2230]">
                {periodInfo.notesHeading}
              </h3>
              {saveState === "saving" && (
                <span className="text-xs text-slate-400">Đang lưu...</span>
              )}
              {saveState === "saved" && (
                <span className="text-xs text-emerald-600 inline-flex items-center gap-1">
                  <Check size={12} /> Đã lưu
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleGenerateSuggestedNotes}
              className="h-7 px-2.5 rounded-md border border-[#cfd5df] bg-white hover:bg-slate-50 text-xs font-medium text-[#1f4fd1] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Tự động tổng hợp gợi ý từ danh sách rủi ro và task trong kỳ"
            >
              <Sparkles size={13} />
              <span>Gợi ý từ rủi ro &amp; tiến độ</span>
            </button>
          </div>
          <textarea
            value={currentNote}
            onChange={(e) => handleNoteChange(e.target.value)}
            rows={3}
            placeholder="Nhập các vấn đề tồn đọng, rủi ro phát sinh và kế hoạch trọng tâm cho kỳ tiếp theo..."
            className="w-full rounded-lg border border-[#dde1e8] bg-slate-50/40 px-3 py-2 text-sm text-[#1b2230] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1f4fd1] transition-colors resize-y"
          />
        </section>

        {/* Export Options Section */}
        <section
          aria-labelledby="report-export-opt"
          className="bg-white border border-[#dde1e8] rounded-[10px] px-4 py-3.5 flex flex-col gap-1.5"
        >
          <h3 id="report-export-opt" className="m-0 mb-1 text-[15px] font-semibold text-[#1b2230]">
            Tùy chọn xuất báo cáo
          </h3>

          <label className="flex items-center gap-2.5 py-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeHeaderImg}
              onChange={(e) => setIncludeHeaderImg(e.target.checked)}
              className="w-4 h-4 rounded accent-[#1f4fd1] cursor-pointer"
            />
            <span className="text-sm text-[#1b2230]">Kèm ảnh tiêu đề công ty</span>
          </label>

          <label className="flex items-center gap-2.5 py-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSignatures}
              onChange={(e) => setIncludeSignatures(e.target.checked)}
              className="w-4 h-4 rounded accent-[#1f4fd1] cursor-pointer"
            />
            <span className="text-sm text-[#1b2230]">
              <b>Có phần người ký</b>{" "}
              <span className="text-[#525b6b]">
                (tùy chọn, bỏ chọn nếu báo cáo không cần ký)
              </span>
            </span>
          </label>

          {includeSignatures && (
            <div className="ml-6 mt-1 flex flex-wrap items-center gap-x-5 gap-y-2.5">
              {signers.map((signer) => (
                <div
                  key={signer.id}
                  className="inline-flex items-center gap-2 bg-slate-50/70 border border-[#e6e9ef] rounded-lg px-2.5 py-1.5"
                >
                  <input
                    type="checkbox"
                    checked={signer.checked}
                    onChange={() => handleToggleSigner(signer.id)}
                    className="w-4 h-4 rounded accent-[#1f4fd1] cursor-pointer shrink-0"
                  />
                  {signer.isDefault ? (
                    <span className="text-sm font-medium text-[#1b2230] whitespace-nowrap">
                      {signer.label}:
                    </span>
                  ) : (
                    <input
                      type="text"
                      value={signer.label}
                      onChange={(e) => handleUpdateSigner(signer.id, "label", e.target.value)}
                      placeholder="Chức danh..."
                      className="w-32 px-1.5 py-0.5 text-sm font-medium text-[#1b2230] bg-white border border-[#dde1e8] rounded focus:outline-none focus:border-[#1f4fd1]"
                    />
                  )}
                  <input
                    type="text"
                    list="project-report-staff-list"
                    value={signer.name}
                    onChange={(e) => handleUpdateSigner(signer.id, "name", e.target.value)}
                    placeholder="[CHỌN NGƯỜI KÝ]"
                    className="w-40 px-2 py-0.5 text-sm text-[#1b2230] bg-white border border-[#dde1e8] rounded focus:outline-none focus:border-[#1f4fd1] placeholder:text-slate-400"
                  />
                  {!signer.isDefault && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSigner(signer.id)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                      title="Xóa người ký"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={handleAddSigner}
                className="h-9 px-3.5 rounded-md border border-[#cfd5df] bg-white hover:bg-slate-50 text-sm font-semibold text-[#1b2230] inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Plus size={14} />
                <span>Thêm người ký</span>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* PDF Preview Modal */}
      {isPdfPreviewOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-white">
              <div>
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Xem trước mẫu báo cáo xuất PDF (A4)
                </h3>
                <p className="text-xs text-slate-500">
                  {reportCode} · {periodInfo.modeLabel} ({periodInfo.label})
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintPdf}
                  className="h-9 px-4 rounded-md bg-[#1f4fd1] text-white text-sm font-semibold hover:bg-[#1941b0] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Printer size={15} />
                  <span>In / Lưu PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPdfPreviewOpen(false)}
                  className="h-9 w-9 rounded-md border border-slate-200 text-slate-500 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Đóng"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#e9edf3] p-4 sm:p-6 flex justify-center">
              <iframe
                title="Xem trước báo cáo dự án"
                srcDoc={reportHtml}
                className="w-[794px] min-h-[1123px] bg-white shadow-lg border border-slate-300 shrink-0"
              />
            </div>
          </div>
        </div>
      )}

      {/* Send Report Modal */}
      {isSendModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-[15px] font-semibold text-slate-900">Gửi báo cáo dự án</h3>
                <p className="text-xs text-slate-500">
                  Sao chép nội dung tóm tắt hoặc mở ứng dụng Email (kèm file PDF đã xuất)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSendModalOpen(false)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              <label className="block text-xs font-semibold text-slate-600">
                Nội dung báo cáo tóm tắt
              </label>
              <textarea
                readOnly
                value={plainTextSummary}
                rows={13}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-mono text-slate-800 leading-relaxed focus:outline-none"
              />
              {systemEmailResult && (
                <div
                  className={`p-2.5 rounded-lg text-xs border ${
                    systemEmailResult.success
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : "bg-red-50 border-red-200 text-red-700"
                  }`}
                >
                  {systemEmailResult.message}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsSendModalOpen(false);
                  setIsPdfPreviewOpen(true);
                }}
                className="h-9 px-3 rounded-md border border-[#cfd5df] bg-white text-xs font-semibold text-[#1b2230] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileDown size={14} />
                <span>Xem &amp; Xuất PDF</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="h-9 px-3 rounded-md border border-[#cfd5df] bg-white text-xs font-semibold text-[#1b2230] hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedSummary ? (
                    <>
                      <Check size={14} className="text-emerald-600" />
                      <span className="text-emerald-700">Đã sao chép</span>
                    </>
                  ) : (
                    <>
                      <Copy size={14} />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
                <a
                  href={mailtoHref}
                  className="h-9 px-3 rounded-md border border-[#cfd5df] bg-white hover:bg-slate-50 text-[#1b2230] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Mail size={14} />
                  <span>Mở ứng dụng Mail</span>
                </a>
                <button
                  type="button"
                  onClick={handleSendViaSystemEmail}
                  disabled={sendingSystemEmail}
                  className="h-9 px-3.5 rounded-md bg-[#1f4fd1] text-white text-xs font-semibold hover:bg-[#1941b0] disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Send size={14} />
                  <span>{sendingSystemEmail ? "Đang gửi..." : "Gửi qua Email hệ thống"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
