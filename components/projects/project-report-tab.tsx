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
  Award,
  BarChart3,
  PieChart as PieChartIcon,
  CheckCircle2,
  Clock,
  FileCheck2,
  Users,
} from "lucide-react";

export type ReportMode = "week" | "month" | "overall" | "summary";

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
  planStartDate: Date | null;
  planEndDate: Date | null;
  planStartStr: string;
  planEndStr: string;
  leafTotal: number;
  leafCompleted: number;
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

  // Bottom-up rollup for actual dates, plan dates, leaf counts, and progress
  const effectiveStart: (Date | null)[] = new Array(tasks.length).fill(null);
  const effectiveEnd: (Date | null)[] = new Array(tasks.length).fill(null);
  const effectivePlanStart: (Date | null)[] = new Array(tasks.length).fill(null);
  const effectivePlanEnd: (Date | null)[] = new Array(tasks.length).fill(null);
  const effectiveProgress: number[] = new Array(tasks.length).fill(0);
  const leafTotalArr: number[] = new Array(tasks.length).fill(0);
  const leafCompletedArr: number[] = new Array(tasks.length).fill(0);

  for (let i = tasks.length - 1; i >= 0; i--) {
    const t = tasks[i];
    const children = childrenMap[i];
    const ownStart = parseTaskDate(t.actualStartDate);
    const ownEnd = parseTaskDate(t.actualEndDate);
    const ownPlanStart = parseTaskDate(t.startDate);
    const ownPlanEnd = parseTaskDate(t.endDate);

    if (children.length === 0) {
      effectiveStart[i] = ownStart;
      effectiveEnd[i] = ownEnd;
      effectivePlanStart[i] = ownPlanStart;
      effectivePlanEnd[i] = ownPlanEnd;
      const prog = normalizeTaskProgress(t);
      effectiveProgress[i] = prog;
      leafTotalArr[i] = 1;
      leafCompletedArr[i] = prog >= 100 || t.status === "Completed" ? 1 : 0;
    } else {
      let minStart: Date | null = null;
      let maxEnd: Date | null = null;
      let minPlanStart: Date | null = null;
      let maxPlanEnd: Date | null = null;
      let sumProg = 0;
      let lTotal = 0;
      let lDone = 0;
      for (const cIdx of children) {
        const cs = effectiveStart[cIdx];
        const ce = effectiveEnd[cIdx];
        const ps = effectivePlanStart[cIdx];
        const pe = effectivePlanEnd[cIdx];
        if (cs && (!minStart || cs.getTime() < minStart.getTime())) minStart = cs;
        if (ce && (!maxEnd || ce.getTime() > maxEnd.getTime())) maxEnd = ce;
        if (ps && (!minPlanStart || ps.getTime() < minPlanStart.getTime())) minPlanStart = ps;
        if (pe && (!maxPlanEnd || pe.getTime() > maxPlanEnd.getTime())) maxPlanEnd = pe;
        sumProg += effectiveProgress[cIdx];
        lTotal += leafTotalArr[cIdx];
        lDone += leafCompletedArr[cIdx];
      }
      effectiveStart[i] = minStart || ownStart;
      effectiveEnd[i] = maxEnd || ownEnd;
      effectivePlanStart[i] = minPlanStart || ownPlanStart;
      effectivePlanEnd[i] = maxPlanEnd || ownPlanEnd;
      effectiveProgress[i] = Math.round(sumProg / children.length);
      leafTotalArr[i] = lTotal;
      leafCompletedArr[i] = lDone;
    }
  }

  return tasks.map((t, i) => {
    const depth = depths[i];
    const hasChildren = childrenMap[i].length > 0;
    const isParent = hasChildren || depth === 1;
    const prog = effectiveProgress[i];
    const sDate = effectiveStart[i];
    const eDate = effectiveEnd[i];
    const pStart = effectivePlanStart[i];
    const pEnd = effectivePlanEnd[i];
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
      planStartDate: pStart,
      planEndDate: pEnd,
      planStartStr: formatDayMonth(pStart),
      planEndStr: formatDayMonth(pEnd),
      leafTotal: leafTotalArr[i],
      leafCompleted: leafCompletedArr[i],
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

interface SummaryAssigneeStat {
  name: string;
  total: number;
  completed: number;
  inProgress: number;
  notStarted: number;
  rate: number;
}

interface SummaryReportPdfParams {
  reportCode: string;
  project: Project;
  periodLabel: string;
  authorName: string;
  createdDateStr: string;
  overallProgress: number;
  phaseCount: number;
  completedPhaseCount: number;
  mainTaskCount: number;
  completedMainCount: number;
  leafTotal: number;
  leafCompleted: number;
  leafInProgress: number;
  leafNotStarted: number;
  onTimeCount: number;
  lateCount: number;
  phases: ResolvedReportTask[];
  phaseAndMainRows: ResolvedReportTask[];
  assigneeStats: SummaryAssigneeStat[];
  resultText: string;
  lessonsText: string;
  conclusionText: string;
  includeHeaderImg: boolean;
  includeSignatures: boolean;
  activeSigners: ReportSigner[];
  origin: string;
}

function buildSummaryReportHtml(params: SummaryReportPdfParams): string {
  const {
    reportCode,
    project,
    periodLabel,
    authorName,
    createdDateStr,
    overallProgress,
    phaseCount,
    completedPhaseCount,
    mainTaskCount,
    completedMainCount,
    leafTotal,
    leafCompleted,
    leafInProgress,
    leafNotStarted,
    onTimeCount,
    lateCount,
    phases,
    phaseAndMainRows,
    assigneeStats,
    resultText,
    lessonsText,
    conclusionText,
    includeHeaderImg,
    includeSignatures,
    activeSigners,
    origin,
  } = params;

  const headerImgSrc = `${origin}/jpt-mom-header.png`;

  // Inline SVG Donut chart for PDF
  const r = 44;
  const c = 2 * Math.PI * r;
  const safeTotal = Math.max(1, leafTotal);
  const doneLen = (leafCompleted / safeTotal) * c;
  const progLen = (leafInProgress / safeTotal) * c;
  const todoLen = Math.max(0, c - doneLen - progLen);
  const donePct = Math.round((leafCompleted / safeTotal) * 100);
  const progPct = Math.round((leafInProgress / safeTotal) * 100);
  const todoPct = Math.max(0, 100 - donePct - progPct);

  const donutSvg = `
    <svg width="116" height="116" viewBox="0 0 116 116" style="display:block;shrink:0;">
      <circle cx="58" cy="58" r="${r}" fill="none" stroke="#e5e7eb" stroke-width="14" />
      ${doneLen > 0 ? `<circle cx="58" cy="58" r="${r}" fill="none" stroke="#10b981" stroke-width="14" stroke-dasharray="${doneLen} ${c}" transform="rotate(-90 58 58)" />` : ""}
      ${progLen > 0 ? `<circle cx="58" cy="58" r="${r}" fill="none" stroke="#1f4fd1" stroke-width="14" stroke-dasharray="${progLen} ${c}" stroke-dashoffset="${-doneLen}" transform="rotate(-90 58 58)" />` : ""}
      ${todoLen > 0 ? `<circle cx="58" cy="58" r="${r}" fill="none" stroke="#cbd5e1" stroke-width="14" stroke-dasharray="${todoLen} ${c}" stroke-dashoffset="${-(doneLen + progLen)}" transform="rotate(-90 58 58)" />` : ""}
      <text x="58" y="55" text-anchor="middle" font-family="Times New Roman, serif" font-size="18" font-weight="700" fill="#111">${overallProgress}%</text>
      <text x="58" y="70" text-anchor="middle" font-family="Times New Roman, serif" font-size="9" fill="#555">Hoàn thành</text>
    </svg>`;

  const phaseBarsHtml =
    phases.length > 0
      ? phases
          .map((ph) => {
            const barColor = ph.progress >= 100 ? "#10b981" : ph.progress > 0 ? "#1f4fd1" : "#94a3b8";
            return `<div style="margin-bottom:5px;">
              <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px;">
                <span style="font-weight:700;max-width:78%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(ph.code)} ${escapeHtml(ph.title)}</span>
                <span style="font-weight:700;">${ph.progress}% (${ph.leafCompleted}/${ph.leafTotal})</span>
              </div>
              <div style="height:8px;background:#e5e7eb;border-radius:4px;overflow:hidden;">
                <div style="height:100%;width:${ph.progress}%;background:${barColor};"></div>
              </div>
            </div>`;
          })
          .join("")
      : `<div style="font-size:11px;color:#666;font-style:italic;">Chưa phân chia Phase trong kế hoạch.</div>`;

  const assigneeRowsHtml =
    assigneeStats.length > 0
      ? `<div style="margin-top:8px;border:1px solid #cbd5e1;padding:8px 10px;border-radius:4px;page-break-inside:avoid;">
          <div style="font-size:12px;font-weight:700;margin-bottom:5px;">Phân bổ hoàn thành theo Nhân sự phụ trách (Top ${assigneeStats.length})</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;">
            ${assigneeStats
              .map((st) => {
                const wDone = st.total > 0 ? Math.round((st.completed / st.total) * 100) : 0;
                const wProg = st.total > 0 ? Math.round((st.inProgress / st.total) * 100) : 0;
                return `<div>
                  <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px;">
                    <span><b>${escapeHtml(st.name)}</b></span>
                    <span>${st.completed}/${st.total} (${st.rate}%)</span>
                  </div>
                  <div style="height:7px;background:#e5e7eb;border-radius:3px;overflow:hidden;display:flex;">
                    <div style="height:100%;width:${wDone}%;background:#10b981;"></div>
                    <div style="height:100%;width:${wProg}%;background:#1f4fd1;"></div>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </div>`
      : "";

  const phaseMainTableRows =
    phaseAndMainRows.length > 0
      ? phaseAndMainRows
          .map((row) => {
            const isPhase = row.depth === 1;
            const cellStyle = isPhase
              ? "border:1px solid #888;padding:3px 6px;text-align:left;vertical-align:top;font-weight:700;background:#e8eefc;"
              : "border:1px solid #888;padding:3px 6px;text-align:left;vertical-align:top;";
            const titleHtml = isPhase
              ? escapeHtml(row.title)
              : `<span style="display:inline-block;padding-left:14px;">${escapeHtml(row.title)}</span>`;
            const planRange =
              row.planStartStr || row.planEndStr
                ? `${row.planStartStr || "?"}–${row.planEndStr || "?"}`
                : "—";
            const actualRange =
              row.startStr || row.endStr
                ? `${row.startStr || "?"}–${row.endStr || "?"}`
                : "—";

            return `<tr>
              <td style="${cellStyle}">${escapeHtml(row.code)}</td>
              <td style="${cellStyle}">${titleHtml}</td>
              <td style="${cellStyle}">${escapeHtml(row.assignee || "—")}</td>
              <td style="${cellStyle}">${escapeHtml(planRange)}</td>
              <td style="${cellStyle}">${escapeHtml(actualRange)}</td>
              <td style="${cellStyle};text-align:center;">${row.leafCompleted}/${row.leafTotal}</td>
              <td style="${cellStyle};text-align:center;">${row.progress}%</td>
              <td style="${cellStyle}">${escapeHtml(row.statusLabel)}</td>
            </tr>`;
          })
          .join("")
      : `<tr><td colspan="8" style="border:1px solid #888;padding:8px 6px;text-align:center;color:#666;font-style:italic;">(Chưa có Phase / Main task trong bảng kế hoạch)</td></tr>`;

  const formatConclusionBlock = (text: string, fallback: string) =>
    text.trim()
      ? escapeHtml(text.trim())
      : `<span style="color:#666;font-style:italic;">${escapeHtml(fallback)}</span>`;

  const signaturesHtml =
    includeSignatures && activeSigners.length > 0
      ? `<div style="display:grid;grid-template-columns:repeat(${activeSigners.length}, 1fr);gap:12px;text-align:center;margin-top:16px;min-height:95px;font-size:13px;page-break-inside:avoid;">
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

  const projPlanDates =
    project.startDate || project.endDate
      ? `${formatFullDate(parseTaskDate(project.startDate)) || "—"} – ${formatFullDate(parseTaskDate(project.endDate)) || "—"}`
      : periodLabel;

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>Báo cáo tổng kết dự án - ${escapeHtml(reportCode)}</title>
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
    padding: 34px 42px;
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
    font-size: 11.5px;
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
  h3 {
    margin: 5px 0 2px;
    font-size: 12.5px;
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
    <h1>BÁO CÁO TỔNG KẾT DỰ ÁN</h1>
    <div style="text-align:center;font-size:13px;margin-bottom:2px;">Tổng hợp kết quả triển khai, biểu đồ tiến độ, các Phase &amp; Main task và kết luận dự án</div>

    <table>
      <colgroup>
        <col style="width:18%" />
        <col style="width:32%" />
        <col style="width:18%" />
        <col style="width:32%" />
      </colgroup>
      <tr>
        <th>Tên dự án</th>
        <td><b>${escapeHtml(project.name)}</b></td>
        <th>Mã dự án / HĐ</th>
        <td>${escapeHtml(project.code)}${project.contractNo ? ` · ${escapeHtml(project.contractNo)}` : ""}</td>
      </tr>
      <tr>
        <th>Khách hàng</th>
        <td>${escapeHtml(project.customer || "—")}</td>
        <th>Chủ nhiệm (PM)</th>
        <td>${escapeHtml(project.manager || "—")}</td>
      </tr>
      <tr>
        <th>Thời gian dự án</th>
        <td>${escapeHtml(projPlanDates)}</td>
        <th>Người lập / Ngày</th>
        <td>${escapeHtml(authorName)} (${escapeHtml(createdDateStr)})</td>
      </tr>
    </table>

    <h2>1. Tổng quan kết quả thực hiện</h2>
    <table>
      <colgroup>
        <col style="width:17%" />
        <col style="width:17%" />
        <col style="width:17%" />
        <col style="width:17%" />
        <col style="width:16%" />
        <col style="width:16%" />
      </colgroup>
      <tr>
        <th>Tiến độ tổng</th>
        <th>Số Phase</th>
        <th>Số Main task</th>
        <th>Hạng mục chi tiết</th>
        <th>Đúng hạn / Trễ</th>
        <th>Tài liệu / Rủi ro</th>
      </tr>
      <tr>
        <td><b>${overallProgress}%</b></td>
        <td>${completedPhaseCount}/${phaseCount} hoàn thành</td>
        <td>${completedMainCount}/${mainTaskCount} hoàn thành</td>
        <td>${leafCompleted}/${leafTotal} (${donePct}%)</td>
        <td>${onTimeCount} đúng / ${lateCount} trễ</td>
        <td>${project.documents?.length || 0} TL · ${(project.risks || []).filter((rk) => rk.status === "Đã xử lý").length}/${project.risks?.length || 0} RR</td>
      </tr>
    </table>

    <h2>2. Biểu đồ tổng kết tiến độ</h2>
    <div style="display:grid;grid-template-columns:42% 58%;gap:10px;page-break-inside:avoid;">
      <div style="border:1px solid #cbd5e1;padding:8px 10px;border-radius:4px;display:flex;align-items:center;gap:10px;">
        ${donutSvg}
        <div style="font-size:11px;line-height:1.6;">
          <div style="font-weight:700;margin-bottom:2px;">Trạng thái hạng mục</div>
          <div><span style="display:inline-block;width:8px;height:8px;background:#10b981;border-radius:2px;margin-right:4px;"></span>Hoàn thành: <b>${leafCompleted}</b> (${donePct}%)</div>
          <div><span style="display:inline-block;width:8px;height:8px;background:#1f4fd1;border-radius:2px;margin-right:4px;"></span>Đang làm: <b>${leafInProgress}</b> (${progPct}%)</div>
          <div><span style="display:inline-block;width:8px;height:8px;background:#cbd5e1;border-radius:2px;margin-right:4px;"></span>Chưa bắt đầu: <b>${leafNotStarted}</b> (${todoPct}%)</div>
        </div>
      </div>
      <div style="border:1px solid #cbd5e1;padding:8px 10px;border-radius:4px;">
        <div style="font-size:12px;font-weight:700;margin-bottom:5px;">Tiến độ hoàn thành theo từng Phase</div>
        ${phaseBarsHtml}
      </div>
    </div>
    ${assigneeRowsHtml}

    <h2>3. Tổng hợp các Phase và Main task</h2>
    <table>
      <colgroup>
        <col style="width:7%" />
        <col style="width:30%" />
        <col style="width:12%" />
        <col style="width:12%" />
        <col style="width:12%" />
        <col style="width:8%" />
        <col style="width:7%" />
        <col style="width:12%" />
      </colgroup>
      <tr>
        <th>Mã</th>
        <th>Phase / Main task</th>
        <th>Phụ trách</th>
        <th>Kế hoạch</th>
        <th>Thực tế</th>
        <th>Chi tiết</th>
        <th>Tiến độ</th>
        <th>Trạng thái</th>
      </tr>
      ${phaseMainTableRows}
    </table>

    <h2>4. Kết luận dự án</h2>
    <div style="border:1px solid #cbd5e1;padding:8px 10px;border-radius:4px;font-size:12px;line-height:1.45;">
      <h3>4.1. Đánh giá chung &amp; Kết quả đạt được</h3>
      <div style="white-space:pre-line;margin-bottom:6px;">${formatConclusionBlock(resultText, "(Chưa nhập đánh giá chung)")}</div>
      <h3>4.2. Tồn đọng &amp; Bài học kinh nghiệm</h3>
      <div style="white-space:pre-line;margin-bottom:6px;">${formatConclusionBlock(lessonsText, "(Không có tồn đọng hoặc bài học ghi nhận thêm)")}</div>
      <h3>4.3. Kết luận &amp; Kiến nghị nghiệm thu / bàn giao</h3>
      <div style="white-space:pre-line;">${formatConclusionBlock(conclusionText, "(Chưa nhập kết luận dự án)")}</div>
    </div>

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

    if (reportMode === "summary") {
      const projStart = parseTaskDate(project.startDate);
      const projEnd = parseTaskDate(project.endDate);
      const rangeStr =
        projStart && projEnd
          ? `${formatFullDate(projStart)} – ${formatFullDate(projEnd)}`
          : projStart
          ? `Từ ${formatFullDate(projStart)}`
          : "Toàn bộ vòng đời dự án";
      return {
        start: projStart,
        end: projEnd,
        label: rangeStr,
        key: `${selectedPlanId}:summary`,
        codeSuffix: "TONGKET",
        modeLabel: "Báo cáo tổng kết dự án",
        tasksHeading: "Tổng hợp các Phase & Main task",
        notesHeading: "Kết luận dự án",
        kpiTotalLabel: "Tổng hạng mục",
        kpiProgressLabel: "Tiến độ tổng kết dự án",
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
    if (reportMode === "overall" || reportMode === "summary") return resolvedTasks;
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

  // Analytics specifically for "Báo cáo tổng kết dự án" (Charts, Phases, Main tasks, Schedule, Assignees)
  const summaryAnalytics = useMemo(() => {
    const phases = resolvedTasks.filter((r) => r.depth === 1);
    const mainTasks = resolvedTasks.filter((r) => r.depth === 2);
    const phaseAndMainRows = resolvedTasks.filter((r) => r.depth <= 2);

    const hasChildSet = new Set<number>();
    resolvedTasks.forEach((r) => {
      if (r.parentIdx !== null) hasChildSet.add(r.parentIdx);
    });
    const leafTasks = resolvedTasks.filter((r) => !hasChildSet.has(r.index));

    const leafTotal = leafTasks.length;
    const leafCompleted = leafTasks.filter((r) => r.statusLabel === "Hoàn thành").length;
    const leafInProgress = leafTasks.filter((r) => r.statusLabel === "Đang làm").length;
    const leafNotStarted = leafTasks.filter((r) => r.statusLabel === "Chưa bắt đầu").length;
    const overallProgress =
      leafTotal > 0
        ? Math.round(leafTasks.reduce((s, r) => s + r.progress, 0) / leafTotal)
        : 0;

    const todayMs = startOfDay(new Date()).getTime();
    let onTimeCount = 0;
    let lateCount = 0;

    // Schedule adherence across Main tasks (or leaf tasks if no main tasks)
    const scheduleBasis = mainTasks.length > 0 ? mainTasks : leafTasks;
    scheduleBasis.forEach((r) => {
      const planEnd = r.planEndDate;
      const actualEnd = r.endDate;
      if (r.statusLabel === "Hoàn thành") {
        if (planEnd && actualEnd && actualEnd.getTime() > planEnd.getTime()) {
          lateCount++;
        } else {
          onTimeCount++;
        }
      } else if (planEnd && planEnd.getTime() < todayMs) {
        lateCount++;
      } else if (planEnd) {
        onTimeCount++;
      }
    });

    // Assignee workload & completion breakdown across leaf tasks
    const assigneeMap = new Map<string, SummaryAssigneeStat>();
    leafTasks.forEach((r) => {
      const raw = r.assignee || "";
      const names = raw
        .split(/[,;/\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const list = names.length > 0 ? names : ["Chưa phân công"];
      list.forEach((nm) => {
        let entry = assigneeMap.get(nm);
        if (!entry) {
          entry = { name: nm, total: 0, completed: 0, inProgress: 0, notStarted: 0, rate: 0 };
          assigneeMap.set(nm, entry);
        }
        entry.total++;
        if (r.statusLabel === "Hoàn thành") entry.completed++;
        else if (r.statusLabel === "Đang làm") entry.inProgress++;
        else entry.notStarted++;
      });
    });

    const assigneeStats = Array.from(assigneeMap.values())
      .map((s) => ({
        ...s,
        rate: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0,
      }))
      .sort((a, b) => {
        if (a.name === "Chưa phân công") return 1;
        if (b.name === "Chưa phân công") return -1;
        return b.total - a.total;
      })
      .slice(0, 8);

    const completedPhaseCount = phases.filter((p) => p.statusLabel === "Hoàn thành").length;
    const completedMainCount = mainTasks.filter((m) => m.statusLabel === "Hoàn thành").length;

    const totalRisks = (project.risks || []).length;
    const resolvedRisks = (project.risks || []).filter((rk) => rk.status === "Đã xử lý").length;
    const openRisks = (project.risks || []).filter((rk) => rk.status !== "Đã xử lý");
    const docCount = (project.documents || []).length;
    const meetingCount = (project.meetings || []).length;

    return {
      phases,
      mainTasks,
      phaseAndMainRows,
      leafTotal,
      leafCompleted,
      leafInProgress,
      leafNotStarted,
      overallProgress,
      completedPhaseCount,
      completedMainCount,
      onTimeCount,
      lateCount,
      assigneeStats,
      totalRisks,
      resolvedRisks,
      openRisks,
      docCount,
      meetingCount,
    };
  }, [resolvedTasks, project.risks, project.documents, project.meetings]);

  // Structured conclusion keys for Summary Report (stored inside reportNotes)
  const summaryResultKey = `${selectedPlanId}:summary:result`;
  const summaryLessonsKey = `${selectedPlanId}:summary:lessons`;
  const summaryConclusionKey = `${selectedPlanId}:summary:conclusion`;
  const summaryResultNote = localNotes[summaryResultKey] || "";
  const summaryLessonsNote = localNotes[summaryLessonsKey] || "";
  const summaryConclusionNote = localNotes[summaryConclusionKey] || "";

  const handleMultiNotesUpdate = (patch: Record<string, string>) => {
    const nextNotes = { ...localNotes, ...patch };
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

  const handleGenerateSummaryConclusion = () => {
    const sa = summaryAnalytics;
    const pct = sa.overallProgress;
    const resultLines: string[] = [
      `- Dự án "${project.name}" (${project.code}) đạt tiến độ tổng thể ${pct}% (${sa.leafCompleted}/${sa.leafTotal} hạng mục chi tiết đã hoàn thành).`,
      `- Hoàn thành ${sa.completedPhaseCount}/${sa.phases.length} Phase và ${sa.completedMainCount}/${sa.mainTasks.length} Main task theo bảng kế hoạch ${activePlan?.label || "M-Plan"}.`,
      `- Tỷ lệ đảm bảo tiến độ: ${sa.onTimeCount} hạng mục đúng hạn, ${sa.lateCount} hạng mục trễ hạn so với kế hoạch ban đầu.`,
      `- Hồ sơ bàn giao & phối hợp: đã lưu trữ ${sa.docCount} tài liệu dự án, tổ chức ${sa.meetingCount} phiên họp và xử lý ${sa.resolvedRisks}/${sa.totalRisks} rủi ro ghi nhận.`,
    ];

    const lessonLines: string[] = [];
    if (sa.openRisks.length > 0) {
      lessonLines.push(
        `Rủi ro / tồn đọng cần tiếp tục lưu ý (${sa.openRisks.length}):`,
        ...sa.openRisks.map(
          (rk) =>
            `- [${rk.severity}] ${rk.title}${rk.mitigation ? ` → Hướng xử lý: ${rk.mitigation}` : ""}`
        )
      );
    }
    const unfinishedMains = sa.mainTasks.filter((m) => m.statusLabel !== "Hoàn thành").slice(0, 5);
    if (unfinishedMains.length > 0) {
      lessonLines.push(
        `Các Main task chưa hoàn tất (${unfinishedMains.length}):`,
        ...unfinishedMains.map((m) => `- ${m.code} ${m.title} (${m.progress}%)`)
      );
    }
    if (lessonLines.length === 0) {
      lessonLines.push(
        "- Không ghi nhận tồn đọng nghiêm trọng; quá trình phối hợp giữa đội triển khai JProTech và Khách hàng đảm bảo đúng quy trình.",
        "- Bài học kinh nghiệm: Chuẩn bị kỹ hạ tầng và tài liệu khảo sát trước giai đoạn triển khai giúp rút ngắn thời gian xử lý phát sinh."
      );
    }

    const conclusionLines: string[] =
      pct >= 100
        ? [
            `- Toàn bộ phạm vi công việc (SOW) và các Phase / Main task của dự án đã hoàn thành 100% đúng yêu cầu kỹ thuật.`,
            `- Kiến nghị tiến hành nghiệm thu tổng thể, bàn giao hồ sơ vận hành và chuyển sang giai đoạn bảo hành / bảo trì định kỳ.`,
          ]
        : [
            `- Dự án đã hoàn thành ${pct}% khối lượng công việc; các Phase trọng tâm đang bám sát mục tiêu đề ra.`,
            `- Kiến nghị tập trung hoàn tất ${sa.leafTotal - sa.leafCompleted} hạng mục còn lại để sớm đóng dự án và bàn giao nghiệm thu đúng kế hoạch.`,
          ];

    handleMultiNotesUpdate({
      [summaryResultKey]: resultLines.join("\n"),
      [summaryLessonsKey]: lessonLines.join("\n"),
      [summaryConclusionKey]: conclusionLines.join("\n"),
    });
  };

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
    if (reportMode === "summary") {
      return buildSummaryReportHtml({
        reportCode,
        project,
        periodLabel: periodInfo.label,
        authorName,
        createdDateStr,
        overallProgress: summaryAnalytics.overallProgress,
        phaseCount: summaryAnalytics.phases.length,
        completedPhaseCount: summaryAnalytics.completedPhaseCount,
        mainTaskCount: summaryAnalytics.mainTasks.length,
        completedMainCount: summaryAnalytics.completedMainCount,
        leafTotal: summaryAnalytics.leafTotal,
        leafCompleted: summaryAnalytics.leafCompleted,
        leafInProgress: summaryAnalytics.leafInProgress,
        leafNotStarted: summaryAnalytics.leafNotStarted,
        onTimeCount: summaryAnalytics.onTimeCount,
        lateCount: summaryAnalytics.lateCount,
        phases: summaryAnalytics.phases,
        phaseAndMainRows: summaryAnalytics.phaseAndMainRows,
        assigneeStats: summaryAnalytics.assigneeStats,
        resultText: summaryResultNote,
        lessonsText: summaryLessonsNote,
        conclusionText: summaryConclusionNote,
        includeHeaderImg,
        includeSignatures,
        activeSigners,
        origin,
      });
    }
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
    reportMode,
    reportCode,
    periodInfo,
    project,
    authorName,
    createdDateStr,
    kpi,
    filteredTasks,
    currentNote,
    summaryAnalytics,
    summaryResultNote,
    summaryLessonsNote,
    summaryConclusionNote,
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
    if (reportMode === "summary") {
      const sa = summaryAnalytics;
      const lines: string[] = [
        "BÁO CÁO TỔNG KẾT DỰ ÁN",
        `Số báo cáo: ${reportCode}`,
        `Dự án: ${project.name} (${project.code})`,
        `Khách hàng: ${project.customer || "—"} | PM: ${project.manager || "—"}`,
        `Thời gian dự án: ${periodInfo.label}`,
        `Người lập: ${authorName} | Ngày lập: ${createdDateStr}`,
        "",
        "1. TỔNG QUAN KẾT QUẢ",
        `- Tiến độ tổng kết: ${sa.overallProgress}% (${sa.leafCompleted}/${sa.leafTotal} hạng mục hoàn thành)`,
        `- Phase: ${sa.completedPhaseCount}/${sa.phases.length} hoàn thành | Main task: ${sa.completedMainCount}/${sa.mainTasks.length} hoàn thành`,
        `- Đúng hạn / Trễ hạn: ${sa.onTimeCount} đúng hạn · ${sa.lateCount} trễ hạn`,
        `- Tài liệu: ${sa.docCount} | Cuộc họp: ${sa.meetingCount} | Rủi ro đã xử lý: ${sa.resolvedRisks}/${sa.totalRisks}`,
        "",
        "2. TỔNG HỢP CÁC PHASE & MAIN TASK",
      ];

      if (sa.phaseAndMainRows.length === 0) {
        lines.push("(Chưa có Phase / Main task)");
      } else {
        sa.phaseAndMainRows.forEach((r) => {
          const prefix = r.depth === 1 ? "■ " : "   - ";
          const assigneeText = r.assignee ? ` (${r.assignee})` : "";
          lines.push(
            `${prefix}${r.code} ${r.title}${assigneeText}: ${r.progress}% (${r.leafCompleted}/${r.leafTotal}) - ${r.statusLabel}`
          );
        });
      }

      lines.push(
        "",
        "3. KẾT LUẬN DỰ ÁN",
        "3.1. Đánh giá chung & Kết quả đạt được:",
        summaryResultNote.trim() || "(Chưa nhập)",
        "",
        "3.2. Tồn đọng & Bài học kinh nghiệm:",
        summaryLessonsNote.trim() || "(Không có)",
        "",
        "3.3. Kết luận & Kiến nghị:",
        summaryConclusionNote.trim() || "(Chưa nhập)"
      );
      return lines.join("\n");
    }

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
    reportMode,
    summaryAnalytics,
    summaryResultNote,
    summaryLessonsNote,
    summaryConclusionNote,
    periodInfo,
    reportCode,
    project.name,
    project.code,
    project.customer,
    project.manager,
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
          {
            label: "Tiến độ chung",
            value:
              reportMode === "summary"
                ? `${summaryAnalytics.overallProgress}% (${summaryAnalytics.leafCompleted}/${summaryAnalytics.leafTotal} hạng mục · ${summaryAnalytics.completedPhaseCount}/${summaryAnalytics.phases.length} Phase)`
                : `${kpi.overallProgress}% (${kpi.completedCount}/${kpi.totalCount} hoàn thành)`,
          },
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
                  { id: "summary", label: "Báo cáo tổng kết" },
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
            {reportMode === "week" || reportMode === "month" ? (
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
        {reportMode === "summary" ? (
          <>
            {/* 5 Executive Summary KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2 flex flex-col justify-between">
                <div className="flex items-center justify-between text-[11px] text-[#525b6b]">
                  <span>Tiến độ tổng kết</span>
                  <Award size={13} className="text-[#1f4fd1]" />
                </div>
                <div className="mt-1 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold text-[#1b2230] tabular-nums leading-none">
                    {summaryAnalytics.overallProgress}%
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-700">
                    {summaryAnalytics.overallProgress >= 100 ? "Đã hoàn tất" : project.status || "Đang chạy"}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 rounded bg-[#e6e9ef] overflow-hidden">
                  <div
                    className="h-full rounded transition-all"
                    style={{
                      width: `${summaryAnalytics.overallProgress}%`,
                      backgroundColor: getProgressBarColor(summaryAnalytics.overallProgress),
                    }}
                  />
                </div>
              </div>

              <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2">
                <div className="flex items-center justify-between text-[11px] text-[#525b6b]">
                  <span>Phase / Main task</span>
                  <FolderKanban size={13} className="text-indigo-600" />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-lg font-bold text-[#1b2230] leading-none">
                    {summaryAnalytics.phases.length}
                  </span>
                  <span className="text-[11px] text-[#525b6b]">
                    Phase · <b className="text-indigo-700">{summaryAnalytics.mainTasks.length}</b> Main
                  </span>
                </div>
                <div className="mt-1 text-[10.5px] text-slate-500">
                  Xong {summaryAnalytics.completedPhaseCount}/{summaryAnalytics.phases.length} Phase · {summaryAnalytics.completedMainCount}/{summaryAnalytics.mainTasks.length} Main
                </div>
              </div>

              <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2">
                <div className="flex items-center justify-between text-[11px] text-[#525b6b]">
                  <span>Hạng mục chi tiết</span>
                  <CheckCircle2 size={13} className="text-emerald-600" />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-lg font-bold text-emerald-700 leading-none">
                    {summaryAnalytics.leafCompleted}
                  </span>
                  <span className="text-[11px] text-[#525b6b]">/ {summaryAnalytics.leafTotal} task</span>
                </div>
                <div className="mt-1 text-[10.5px] text-slate-500">
                  Đang làm: <b>{summaryAnalytics.leafInProgress}</b> · Chưa làm: <b>{summaryAnalytics.leafNotStarted}</b>
                </div>
              </div>

              <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2">
                <div className="flex items-center justify-between text-[11px] text-[#525b6b]">
                  <span>Tuân thủ tiến độ</span>
                  <Clock size={13} className="text-amber-600" />
                </div>
                <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                  <span className="text-lg font-bold text-emerald-700 leading-none">
                    {summaryAnalytics.onTimeCount}
                  </span>
                  <span className="text-[11px] text-slate-500">đúng hạn</span>
                  <span className="text-sm font-bold text-rose-600 leading-none">
                    {summaryAnalytics.lateCount}
                  </span>
                  <span className="text-[11px] text-rose-600">trễ</span>
                </div>
                <div className="mt-1 text-[10.5px] text-slate-500">
                  So sánh Thực tế với Kế hoạch
                </div>
              </div>

              <div className="bg-white border border-[#dde1e8] rounded-lg px-3 py-2">
                <div className="flex items-center justify-between text-[11px] text-[#525b6b]">
                  <span>Hồ sơ &amp; Rủi ro</span>
                  <FileCheck2 size={13} className="text-teal-600" />
                </div>
                <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                  <span className="text-lg font-bold text-teal-700 leading-none">
                    {summaryAnalytics.docCount}
                  </span>
                  <span className="text-[11px] text-[#525b6b]">tài liệu · {summaryAnalytics.meetingCount} họp</span>
                </div>
                <div className="mt-1 text-[10.5px] text-slate-500">
                  Rủi ro đã xử lý: <b>{summaryAnalytics.resolvedRisks}/{summaryAnalytics.totalRisks}</b>
                </div>
              </div>
            </div>

            {/* 3 Visual Charts Section */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              {/* Chart 1: Completion Donut Chart */}
              <div className="lg:col-span-4 bg-white border border-[#dde1e8] rounded-lg px-3.5 py-3 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-[#1b2230] flex items-center gap-1.5">
                    <PieChartIcon size={14} className="text-[#1f4fd1]" />
                    <span>Tỷ lệ hoàn thành công việc</span>
                  </h3>
                  <span className="text-[11px] text-slate-400">{summaryAnalytics.leafTotal} hạng mục</span>
                </div>
                {(() => {
                  const r = 46;
                  const c = 2 * Math.PI * r;
                  const total = Math.max(1, summaryAnalytics.leafTotal);
                  const doneLen = (summaryAnalytics.leafCompleted / total) * c;
                  const progLen = (summaryAnalytics.leafInProgress / total) * c;
                  const todoLen = Math.max(0, c - doneLen - progLen);
                  const donePct = Math.round((summaryAnalytics.leafCompleted / total) * 100);
                  const progPct = Math.round((summaryAnalytics.leafInProgress / total) * 100);
                  const todoPct = Math.max(0, 100 - donePct - progPct);
                  return (
                    <div className="flex items-center gap-4 my-auto">
                      <svg width="118" height="118" viewBox="0 0 118 118" className="shrink-0">
                        <circle cx="59" cy="59" r={r} fill="none" stroke="#e6e9ef" strokeWidth="14" />
                        {doneLen > 0 && (
                          <circle
                            cx="59"
                            cy="59"
                            r={r}
                            fill="none"
                            stroke="#10b981"
                            strokeWidth="14"
                            strokeDasharray={`${doneLen} ${c}`}
                            transform="rotate(-90 59 59)"
                          />
                        )}
                        {progLen > 0 && (
                          <circle
                            cx="59"
                            cy="59"
                            r={r}
                            fill="none"
                            stroke="#1f4fd1"
                            strokeWidth="14"
                            strokeDasharray={`${progLen} ${c}`}
                            strokeDashoffset={-doneLen}
                            transform="rotate(-90 59 59)"
                          />
                        )}
                        {todoLen > 0 && (
                          <circle
                            cx="59"
                            cy="59"
                            r={r}
                            fill="none"
                            stroke="#cbd5e1"
                            strokeWidth="14"
                            strokeDasharray={`${todoLen} ${c}`}
                            strokeDashoffset={-(doneLen + progLen)}
                            transform="rotate(-90 59 59)"
                          />
                        )}
                        <text
                          x="59"
                          y="56"
                          textAnchor="middle"
                          className="fill-[#1b2230] text-[19px] font-bold"
                        >
                          {summaryAnalytics.overallProgress}%
                        </text>
                        <text
                          x="59"
                          y="72"
                          textAnchor="middle"
                          className="fill-[#525b6b] text-[10px]"
                        >
                          Tiến độ chung
                        </text>
                      </svg>
                      <div className="flex-1 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 shrink-0" />
                            Hoàn thành
                          </span>
                          <span className="font-bold text-emerald-700 tabular-nums">
                            {summaryAnalytics.leafCompleted} ({donePct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <span className="w-2.5 h-2.5 rounded-xs bg-[#1f4fd1] shrink-0" />
                            Đang làm
                          </span>
                          <span className="font-bold text-[#1a3f9e] tabular-nums">
                            {summaryAnalytics.leafInProgress} ({progPct}%)
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <span className="w-2.5 h-2.5 rounded-xs bg-slate-300 shrink-0" />
                            Chưa bắt đầu
                          </span>
                          <span className="font-bold text-slate-600 tabular-nums">
                            {summaryAnalytics.leafNotStarted} ({todoPct}%)
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Chart 2: Phase Progress Horizontal Bar Chart */}
              <div className="lg:col-span-4 bg-white border border-[#dde1e8] rounded-lg px-3.5 py-3 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-[#1b2230] flex items-center gap-1.5">
                    <BarChart3 size={14} className="text-indigo-600" />
                    <span>Tiến độ theo từng Phase</span>
                  </h3>
                  <span className="text-[11px] text-slate-400">{summaryAnalytics.phases.length} Phase</span>
                </div>
                {summaryAnalytics.phases.length === 0 ? (
                  <div className="my-auto text-center text-xs text-slate-400 py-6">
                    Chưa có cấp Phase trong bảng kế hoạch.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[168px] overflow-y-auto pr-1">
                    {summaryAnalytics.phases.map((ph) => (
                      <div key={ph.task.id || ph.index} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[11.5px]">
                          <span
                            className="font-medium text-slate-700 truncate"
                            title={`${ph.code} ${ph.title}`}
                          >
                            <b className="text-indigo-700">{ph.code}</b> {ph.title}
                          </span>
                          <span className="font-bold text-slate-800 shrink-0 tabular-nums">
                            {ph.progress}%{" "}
                            <span className="font-normal text-[10.5px] text-slate-400">
                              ({ph.leafCompleted}/{ph.leafTotal})
                            </span>
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#e6e9ef] overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${ph.progress}%`,
                              backgroundColor: getProgressBarColor(ph.progress),
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Chart 3: Assignee Contribution Stacked Bar Chart */}
              <div className="lg:col-span-4 bg-white border border-[#dde1e8] rounded-lg px-3.5 py-3 flex flex-col">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-[#1b2230] flex items-center gap-1.5">
                    <Users size={14} className="text-teal-600" />
                    <span>Đóng góp theo nhân sự</span>
                  </h3>
                  <span className="text-[11px] text-slate-400">
                    Top {summaryAnalytics.assigneeStats.length}
                  </span>
                </div>
                {summaryAnalytics.assigneeStats.length === 0 ? (
                  <div className="my-auto text-center text-xs text-slate-400 py-6">
                    Chưa có phân công nhân sự trong kế hoạch.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[168px] overflow-y-auto pr-1">
                    {summaryAnalytics.assigneeStats.map((st) => {
                      const doneW = st.total > 0 ? Math.round((st.completed / st.total) * 100) : 0;
                      const progW = st.total > 0 ? Math.round((st.inProgress / st.total) * 100) : 0;
                      return (
                        <div key={st.name} className="space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-[11.5px]">
                            <span className="font-medium text-slate-700 truncate" title={st.name}>
                              {st.name}
                            </span>
                            <span className="font-semibold text-slate-700 shrink-0 tabular-nums">
                              {st.completed}/{st.total}{" "}
                              <span className="text-[10.5px] text-emerald-700">({st.rate}%)</span>
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-[#e6e9ef] overflow-hidden flex">
                            {doneW > 0 && (
                              <div
                                className="h-full bg-emerald-500"
                                style={{ width: `${doneW}%` }}
                                title={`Hoàn thành: ${st.completed}`}
                              />
                            )}
                            {progW > 0 && (
                              <div
                                className="h-full bg-[#1f4fd1]"
                                style={{ width: `${progW}%` }}
                                title={`Đang làm: ${st.inProgress}`}
                              />
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Phases & Main Tasks Summary Table */}
            <section className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-3 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="m-0 text-sm font-bold text-[#1b2230]">
                  Tổng hợp các Phase &amp; Main task
                </h3>
                <span className="text-[11px] text-[#525b6b]">
                  <b>{summaryAnalytics.phases.length}</b> Phase · <b>{summaryAnalytics.mainTasks.length}</b> Main task (tổng hợp từ <b>{summaryAnalytics.leafTotal}</b> hạng mục chi tiết trong {activePlan?.label || "M-Plan"})
                </span>
              </div>

              {summaryAnalytics.phaseAndMainRows.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400 border border-dashed border-[#dde1e8] rounded-lg bg-slate-50/50">
                  Bảng kế hoạch hiện chưa có Phase hoặc Main task nào.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[840px] text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-y border-[#e6e9ef] text-[11px] font-semibold text-[#525b6b]">
                        <th className="py-1.5 px-2.5 w-16 border-r border-slate-200/70">Mã</th>
                        <th className="py-1.5 px-2.5 border-r border-slate-200/70">Phase / Main task</th>
                        <th className="py-1.5 px-2.5 w-36 border-r border-slate-200/70">Phụ trách</th>
                        <th className="py-1.5 px-2.5 w-32 border-r border-slate-200/70">Kế hoạch</th>
                        <th className="py-1.5 px-2.5 w-32 border-r border-slate-200/70">Thực tế</th>
                        <th className="py-1.5 px-2.5 w-20 border-r border-slate-200/70 text-center">Chi tiết</th>
                        <th className="py-1.5 px-2.5 w-28 border-r border-slate-200/70">Tiến độ</th>
                        <th className="py-1.5 px-2.5 w-28 text-center">Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e6e9ef]">
                      {summaryAnalytics.phaseAndMainRows.map((row) => {
                        const isPhase = row.depth === 1;
                        const planRange =
                          row.planStartStr || row.planEndStr
                            ? `${row.planStartStr || "—"} → ${row.planEndStr || "—"}`
                            : "—";
                        const actualRange =
                          row.startStr || row.endStr
                            ? `${row.startStr || "—"} → ${row.endStr || "—"}`
                            : "—";
                        const todayMs = startOfDay(new Date()).getTime();
                        const isLate =
                          row.planEndDate &&
                          ((row.statusLabel === "Hoàn thành" &&
                            row.endDate &&
                            row.endDate.getTime() > row.planEndDate.getTime()) ||
                            (row.statusLabel !== "Hoàn thành" &&
                              row.planEndDate.getTime() < todayMs));

                        return (
                          <tr
                            key={row.task.id || `${row.index}-${row.code}`}
                            className={
                              isPhase
                                ? "bg-[#eef2ff]/80 font-semibold text-[#1b2230]"
                                : "bg-white hover:bg-slate-50/70 text-[#1b2230]"
                            }
                          >
                            <td className="py-1.5 px-2.5 text-[#525b6b] whitespace-nowrap border-r border-slate-200/70">
                              {row.code}
                            </td>
                            <td
                              className="py-1.5 px-2.5 border-r border-slate-200/70 max-w-[360px]"
                              title={row.title}
                            >
                              {isPhase ? (
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#1f4fd1] shrink-0" />
                                  <span className="truncate font-bold text-[#1b2230]">
                                    {row.title}
                                  </span>
                                </div>
                              ) : (
                                <div className="pl-4 flex items-center gap-1.5 min-w-0">
                                  <span className="text-indigo-400 shrink-0 text-[11px]">↳</span>
                                  <span className="truncate font-medium text-slate-800">
                                    {row.title}
                                  </span>
                                  {isLate && (
                                    <span className="px-1.5 py-0.2 rounded bg-rose-50 border border-rose-200 text-[10px] font-semibold text-rose-700 shrink-0">
                                      Trễ KH
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>
                            <td
                              className="py-1.5 px-2.5 border-r border-slate-200/70 max-w-[140px] truncate whitespace-nowrap text-slate-700"
                              title={row.assignee || "—"}
                            >
                              {row.assignee || <span className="text-slate-400">—</span>}
                            </td>
                            <td className="py-1.5 px-2.5 border-r border-slate-200/70 whitespace-nowrap tabular-nums text-[11px] text-slate-600">
                              {planRange}
                            </td>
                            <td className="py-1.5 px-2.5 border-r border-slate-200/70 whitespace-nowrap tabular-nums text-[11px] text-slate-700">
                              {actualRange}
                            </td>
                            <td className="py-1.5 px-2.5 border-r border-slate-200/70 text-center whitespace-nowrap tabular-nums text-[11px] font-semibold text-slate-700">
                              {row.leafCompleted}/{row.leafTotal}
                            </td>
                            <td className="py-1.5 px-2.5 border-r border-slate-200/70 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <div className="flex-1 h-1.5 rounded bg-[#e6e9ef] overflow-hidden">
                                  <div
                                    className="h-full rounded"
                                    style={{
                                      width: `${row.progress}%`,
                                      backgroundColor: getProgressBarColor(row.progress),
                                    }}
                                  />
                                </div>
                                <span className="w-8 text-right text-[11px] font-semibold tabular-nums">
                                  {row.progress}%
                                </span>
                              </div>
                            </td>
                            <td className="py-1.5 px-2.5 text-center whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.2 rounded-full text-[10.5px] font-semibold ${getStatusPillClass(
                                  row.statusLabel
                                )}`}
                              >
                                {row.statusLabel}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Structured Project Conclusion Section */}
            <section className="bg-white border border-[#dde1e8] rounded-lg px-3.5 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex items-center gap-2">
                  <h3 className="m-0 text-sm font-bold text-[#1b2230]">Kết luận dự án</h3>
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
                  onClick={handleGenerateSummaryConclusion}
                  className="h-7 px-2.5 rounded-md border border-[#cfd5df] bg-white hover:bg-blue-50 text-xs font-semibold text-[#1f4fd1] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="Tự động điền đánh giá, bài học kinh nghiệm và kết luận từ dữ liệu thực tế của dự án"
                >
                  <Sparkles size={13} />
                  <span>Gợi ý kết luận từ dữ liệu dự án</span>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    1. Đánh giá chung &amp; Kết quả đạt được
                  </label>
                  <textarea
                    value={summaryResultNote}
                    onChange={(e) =>
                      handleMultiNotesUpdate({ [summaryResultKey]: e.target.value })
                    }
                    rows={4}
                    placeholder="Tổng hợp các mục tiêu, phạm vi SOW và kết quả kỹ thuật đã hoàn thành..."
                    className="w-full rounded-lg border border-[#dde1e8] bg-slate-50/40 px-2.5 py-2 text-xs text-[#1b2230] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1f4fd1] transition-colors resize-y leading-relaxed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    2. Tồn đọng &amp; Bài học kinh nghiệm
                  </label>
                  <textarea
                    value={summaryLessonsNote}
                    onChange={(e) =>
                      handleMultiNotesUpdate({ [summaryLessonsKey]: e.target.value })
                    }
                    rows={4}
                    placeholder="Ghi nhận các khó khăn, rủi ro phát sinh, hạng mục tồn đọng và bài học rút ra..."
                    className="w-full rounded-lg border border-[#dde1e8] bg-slate-50/40 px-2.5 py-2 text-xs text-[#1b2230] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1f4fd1] transition-colors resize-y leading-relaxed"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    3. Kết luận &amp; Kiến nghị nghiệm thu / bàn giao
                  </label>
                  <textarea
                    value={summaryConclusionNote}
                    onChange={(e) =>
                      handleMultiNotesUpdate({ [summaryConclusionKey]: e.target.value })
                    }
                    rows={4}
                    placeholder="Kết luận mức độ hoàn thành dự án, đề xuất nghiệm thu, bàn giao vận hành & bảo trì..."
                    className="w-full rounded-lg border border-[#dde1e8] bg-slate-50/40 px-2.5 py-2 text-xs text-[#1b2230] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#1f4fd1] transition-colors resize-y leading-relaxed"
                  />
                </div>
              </div>
            </section>
          </>
        ) : (
          <>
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
          </>
        )}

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
