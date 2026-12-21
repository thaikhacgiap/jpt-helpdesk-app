import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  SETTING_KEY_EMAIL_CRON_SENT,
  EmailEventKey,
} from "@/lib/email-config";
import { dispatchEventEmail, loadServerEmailSmtpConfig } from "@/lib/email-server";

export const runtime = "nodejs";

const DAY_MS = 86400000;

function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function parseDateSafe(raw?: string | null): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const dt = new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
    if (!isNaN(dt.getTime())) return dt;
  }
  const vn = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (vn) {
    const dt = new Date(parseInt(vn[3], 10), parseInt(vn[2], 10) - 1, parseInt(vn[1], 10));
    if (!isNaN(dt.getTime())) return dt;
  }
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }
  return null;
}

function formatDateVN(d: Date | null): string {
  if (!d) return "—";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function addMonthsDate(base: Date, months: number): Date {
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  next.setMonth(next.getMonth() + months);
  return next;
}

interface PendingNotification {
  dedupeKey: string;
  eventKey: EmailEventKey;
  subject: string;
  headline: string;
  summary: string;
  details: { label: string; value: string }[];
  actionPath: string;
  actionLabel: string;
  relatedUserNames?: string[];
  relatedCustomerId?: string;
}

async function runScheduledScan(req: NextRequest, dryRun: boolean, forceResend: boolean) {
  const smtp = await loadServerEmailSmtpConfig();
  const origin =
    smtp.appBaseUrl ||
    req.headers.get("origin") ||
    (req.headers.get("host") ? `https://${req.headers.get("host")}` : "");

  const today = startOfToday();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate()
  ).padStart(2, "0")}`;

  // Load dedupe history
  let sentMap: Record<string, string> = {};
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("setting_value")
      .eq("setting_key", SETTING_KEY_EMAIL_CRON_SENT)
      .maybeSingle();
    if (data?.setting_value && typeof data.setting_value === "object") {
      sentMap = data.setting_value as Record<string, string>;
    }
  } catch {
    // Ignore
  }

  const maintLeadDays =
    Array.isArray(smtp.maintenanceDaysBefore) && smtp.maintenanceDaysBefore.length > 0
      ? smtp.maintenanceDaysBefore
      : [7, 1];
  const maxMaintLead = Math.max(...maintLeadDays, 1);

  const contractLeadDays =
    Array.isArray(smtp.contractDaysBefore) && smtp.contractDaysBefore.length > 0
      ? smtp.contractDaysBefore
      : [30, 7];
  const maxContractLead = Math.max(...contractLeadDays, 7);

  const projectLeadDays = Number(smtp.projectTaskDaysBefore ?? 2);
  const slaLeadHours = Number(smtp.slaHoursBefore ?? 2);

  const candidates: PendingNotification[] = [];

  // 1 & 2. Maintenance upcoming / overdue + Ticket SLA warning
  let ticketsRows: any[] = [];
  const tkRes = await supabase
    .from("tickets")
    .select("*, customer:customers(id, name)");
  if (!tkRes.error && tkRes.data) {
    ticketsRows = tkRes.data;
  } else {
    const tkFallback = await supabase.from("tickets").select("*");
    ticketsRows = tkFallback.data || [];
  }

  const nowMs = Date.now();

  const parseSlaMs = (slaTime?: string | null): number | null => {
    if (!slaTime) return null;
    const s = String(slaTime).trim().toLowerCase();
    const h = s.match(/(\d+(?:\.\d+)?)\s*h/);
    if (h) return parseFloat(h[1]) * 3600000;
    const d = s.match(/(\d+(?:\.\d+)?)\s*(d|ngay|ngày)/);
    if (d) return parseFloat(d[1]) * 86400000;
    return null;
  };

  (ticketsRows || []).forEach((t: any) => {
    const isMaintenance =
      String(t.tt_type || "").toLowerCase() === "maintenance" ||
      String(t.ticket_id || "").toUpperCase().startsWith("BTR-");

    const customerName = t.customer?.name || t.customer_name || "—";

    if (isMaintenance) {
      const totalCycles = parseInt(t.hold_time, 10) || 0;
      if (totalCycles <= 0) return;

      let config: any = {};
      let cycleMeta: any = {};
      let tasksData: Record<string, any[]> = {};

      if (t.remark) {
        try {
          const parsed = typeof t.remark === "string" ? JSON.parse(t.remark) : t.remark;
          if (parsed && typeof parsed === "object") {
            config = parsed.config || {};
            cycleMeta = parsed.cycleMeta || {};
            if (parsed.tasks && typeof parsed.tasks === "object") {
              tasksData = parsed.tasks;
            }
          }
        } catch {
          // ignore
        }
      }

      const baseStart = parseDateSafe(config.startDate || t.start_time);

      for (let i = 1; i <= totalCycles; i++) {
        const cKey = String(i);
        const explicitStatus = cycleMeta?.[cKey]?.status;
        if (explicitStatus === "Hoàn thành") continue;

        let cycleStart = parseDateSafe(cycleMeta?.[cKey]?.startDate);
        if (!cycleStart && baseStart) {
          const months =
            config.interval === "yearly"
              ? (i - 1) * 12
              : config.interval === "quarterly"
              ? (i - 1) * 3
              : i - 1;
          cycleStart = addMonthsDate(baseStart, months);
        }
        if (!cycleStart) continue;

        const cycleEnd = parseDateSafe(cycleMeta?.[cKey]?.endDate);
        const diffDays = Math.round((cycleStart.getTime() - today.getTime()) / DAY_MS);

        // Collect assignees from ticket & cycle tasks
        const relatedNames: string[] = [];
        if (t.assigned) relatedNames.push(String(t.assigned));
        if (t.following) relatedNames.push(String(t.following));
        if (t.creator_name) relatedNames.push(String(t.creator_name));
        if (Array.isArray(tasksData[cKey])) {
          tasksData[cKey].forEach((task: any) => {
            if (Array.isArray(task.assignees)) {
              task.assignees.forEach((a: string) => relatedNames.push(a));
            }
          });
        }

        if (diffDays >= 0 && diffDays <= maxMaintLead && (maintLeadDays.includes(diffDays) || diffDays === 0)) {
          candidates.push({
            dedupeKey: `maint_up:${t.id}:c${cKey}:${todayIso}`,
            eventKey: "maintenance_upcoming",
            subject: `[JPT Bảo trì] Sắp đến kỳ bảo trì Lần ${cKey}/${totalCycles} - ${customerName} (${t.ticket_id})`,
            headline:
              diffDays === 0
                ? `Hôm nay đến kỳ bảo trì Lần ${cKey}/${totalCycles}`
                : `Còn ${diffDays} ngày đến kỳ bảo trì Lần ${cKey}/${totalCycles}`,
            summary: `Kế hoạch bảo trì ${t.ticket_id} cho khách hàng ${customerName} sắp đến thời điểm triển khai.`,
            details: [
              { label: "Mã bảo trì", value: t.ticket_id || "—" },
              { label: "Khách hàng", value: customerName },
              { label: "Kế hoạch", value: t.title || "—" },
              { label: "Đợt bảo trì", value: `Lần ${cKey} / ${totalCycles}` },
              {
                label: "Thời gian dự kiến",
                value: cycleEnd
                  ? `${formatDateVN(cycleStart)} → ${formatDateVN(cycleEnd)}`
                  : formatDateVN(cycleStart),
              },
              { label: "Phụ trách", value: Array.from(new Set(relatedNames)).join(", ") || "Chưa gán" },
            ],
            actionPath: `/maintenance/${t.id}`,
            actionLabel: "Mở kế hoạch bảo trì",
            relatedUserNames: relatedNames,
            relatedCustomerId: t.customer_id,
          });
        } else if (diffDays < 0 && explicitStatus !== "Hoàn thành") {
          const overdueRef = cycleEnd || cycleStart;
          const overdueDays = Math.round((today.getTime() - overdueRef.getTime()) / DAY_MS);
          if (overdueDays > 0) {
            candidates.push({
              dedupeKey: `maint_over:${t.id}:c${cKey}:${todayIso}`,
              eventKey: "maintenance_overdue",
              subject: `[Cảnh báo Bảo trì quá hạn] ${t.ticket_id} Lần ${cKey} - ${customerName}`,
              headline: `Kỳ bảo trì Lần ${cKey}/${totalCycles} đã quá hạn ${overdueDays} ngày`,
              summary: `Đợt bảo trì này chưa được cập nhật trạng thái Hoàn thành trên hệ thống.`,
              details: [
                { label: "Mã bảo trì", value: t.ticket_id || "—" },
                { label: "Khách hàng", value: customerName },
                { label: "Kế hoạch", value: t.title || "—" },
                { label: "Ngày dự kiến", value: formatDateVN(overdueRef) },
                { label: "Số ngày quá hạn", value: `${overdueDays} ngày` },
                { label: "Phụ trách", value: Array.from(new Set(relatedNames)).join(", ") || "Chưa gán" },
              ],
              actionPath: `/maintenance/${t.id}`,
              actionLabel: "Kiểm tra kế hoạch bảo trì",
              relatedUserNames: relatedNames,
              relatedCustomerId: t.customer_id,
            });
          }
        }
      }
      return;
    }

    // Regular Support Ticket SLA check
    const upperCode = String(t.ticket_id || "").toUpperCase();
    if (
      upperCode.startsWith("CR-") ||
      upperCode.startsWith("TH-") ||
      upperCode.startsWith("SR-") ||
      upperCode.startsWith("TR-")
    ) {
      return;
    }

    const statusLower = String(t.tt_status || "").toLowerCase();
    const isClosed =
      statusLower.includes("closed") ||
      statusLower.includes("completed") ||
      statusLower.includes("resolved") ||
      statusLower.includes("hoàn thành") ||
      statusLower.includes("đóng") ||
      statusLower.includes("hủy");
    if (isClosed) return;

    const durMs = parseSlaMs(t.sla_time);
    const startRef = t.start_time || t.request_time || t.created_at;
    if (!durMs || !startRef) return;
    const startMs = new Date(startRef).getTime();
    if (isNaN(startMs)) return;

    const deadlineMs = startMs + durMs;
    const hoursLeft = (deadlineMs - nowMs) / 3600000;
    if (hoursLeft <= slaLeadHours) {
      const breached = hoursLeft < 0;
      const relatedNames = [t.assigned, t.following, t.creator_name].filter(Boolean).map(String);
      candidates.push({
        dedupeKey: `ticket_sla:${t.id}:${breached ? "breached" : "warn"}:${todayIso}`,
        eventKey: "ticket_sla_warning",
        subject: `[${breached ? "VI PHẠM SLA" : "CẢNH BÁO SLA"}] ${t.ticket_id} - ${t.title || ""}`,
        headline: breached
          ? `Ticket ${t.ticket_id} đã quá hạn SLA ${Math.abs(Math.round(hoursLeft))} giờ`
          : `Ticket ${t.ticket_id} còn dưới ${Math.max(1, Math.ceil(hoursLeft))} giờ đến hạn SLA`,
        summary: `Đề nghị bộ phận kỹ thuật kiểm tra và xử lý kịp thời cam kết SLA với khách hàng ${customerName}.`,
        details: [
          { label: "Mã Ticket", value: t.ticket_id || "—" },
          { label: "Tiêu đề", value: t.title || "—" },
          { label: "Khách hàng", value: customerName },
          { label: "Mức ưu tiên / SLA", value: `${t.priority || "—"} (${t.sla_time || "—"})` },
          {
            label: "Hạn SLA",
            value: new Date(deadlineMs).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }),
          },
          { label: "Người phụ trách", value: t.assigned || "Chưa phân công" },
        ],
        actionPath: `/tickets/${t.id}`,
        actionLabel: "Mở chi tiết Ticket",
        relatedUserNames: relatedNames,
        relatedCustomerId: t.customer_id,
      });
    }
  });

  // 3. Project Tasks overdue / due soon
  const { data: projectsRows } = await supabase
    .from("projects")
    .select("id, code, name, status, manager, plan");

  (projectsRows || []).forEach((p: any) => {
    const pStatus = String(p.status || "").toLowerCase();
    if (pStatus.includes("hoàn thành") || pStatus.includes("completed") || pStatus.includes("hủy")) {
      return;
    }

    const planTasks: any[] = Array.isArray(p.plan)
      ? p.plan
      : Array.isArray(p.plan?.tasks)
      ? p.plan.tasks
      : [];

    const flaggedTasks: { code: string; title: string; assignee: string; dueStr: string; diff: number }[] = [];
    const relatedNames: string[] = [];
    if (p.manager) relatedNames.push(String(p.manager));

    planTasks.forEach((task: any) => {
      if (task.isHeader || task.level === "phase") return;
      const prog = Number(task.progress ?? 0);
      if (prog >= 100 || task.status === "Completed") return;
      const due = parseDateSafe(task.endDate || task.actualEndDate);
      if (!due) return;
      const diff = Math.round((due.getTime() - today.getTime()) / DAY_MS);
      if (diff <= projectLeadDays) {
        if (task.assignee) relatedNames.push(String(task.assignee));
        flaggedTasks.push({
          code: task.taskIndex || "",
          title: task.title || "(Chưa đặt tên)",
          assignee: task.assignee || "Chưa gán",
          dueStr: formatDateVN(due),
          diff,
        });
      }
    });

    if (flaggedTasks.length > 0) {
      const overdueCount = flaggedTasks.filter((f) => f.diff < 0).length;
      const previewList = flaggedTasks
        .slice(0, 8)
        .map(
          (f) =>
            `• ${f.code ? `${f.code} ` : ""}${f.title} (${f.assignee}) — Hạn ${f.dueStr} (${
              f.diff < 0 ? `trễ ${Math.abs(f.diff)} ngày` : f.diff === 0 ? "hôm nay" : `còn ${f.diff} ngày`
            })`
        )
        .join("\n");

      candidates.push({
        dedupeKey: `proj_tasks:${p.id}:${todayIso}`,
        eventKey: "project_task_overdue",
        subject: `[Dự án ${p.code}] ${flaggedTasks.length} công việc sắp đến hạn / quá hạn`,
        headline: `Dự án "${p.name}" có ${overdueCount} task trễ & ${flaggedTasks.length - overdueCount} task sắp đến hạn`,
        summary: `Danh sách các hạng mục cần ưu tiên cập nhật tiến độ:\n${previewList}`,
        details: [
          { label: "Dự án", value: `${p.code} - ${p.name}` },
          { label: "Quản lý dự án (PM)", value: p.manager || "—" },
          { label: "Số task quá hạn", value: `${overdueCount}` },
          { label: "Số task sắp đến hạn", value: `${flaggedTasks.length - overdueCount}` },
        ],
        actionPath: `/projects/${p.id}`,
        actionLabel: "Mở Dashboard Dự án",
        relatedUserNames: relatedNames,
      });
    }
  });

  // 4. Contracts expiring soon
  const { data: contractsRows } = await supabase
    .from("contracts")
    .select("id, contract_no, customer, service, description, expiry_date, am, status");

  (contractsRows || []).forEach((c: any) => {
    const expiry = parseDateSafe(c.expiry_date);
    if (!expiry) return;
    const diffDays = Math.round((expiry.getTime() - today.getTime()) / DAY_MS);
    if (diffDays >= 0 && diffDays <= maxContractLead && (contractLeadDays.includes(diffDays) || diffDays === 0)) {
      const cNo = c.contract_no || c.id;
      const cust = c.customer || "—";
      candidates.push({
        dedupeKey: `contract_exp:${c.id}:${todayIso}`,
        eventKey: "contract_expiring",
        subject: `[Hợp đồng sắp hết hạn] ${cNo} - ${cust} (còn ${diffDays} ngày)`,
        headline:
          diffDays === 0
            ? `Hợp đồng ${cNo} hết hạn hôm nay`
            : `Hợp đồng ${cNo} sẽ hết hạn sau ${diffDays} ngày`,
        summary: `Vui lòng rà soát kế hoạch gia hạn hợp đồng với khách hàng ${cust}.`,
        details: [
          { label: "Số hợp đồng", value: cNo },
          { label: "Khách hàng", value: cust },
          { label: "Dịch vụ / Mô tả", value: c.service || c.description || "—" },
          { label: "Ngày hết hạn", value: formatDateVN(expiry) },
          { label: "AM phụ trách", value: c.am || "—" },
        ],
        actionPath: "/contracts",
        actionLabel: "Xem danh sách Hợp đồng",
        relatedUserNames: c.am ? [String(c.am)] : [],
      });
    }
  });

  // Filter out already sent today unless forceResend
  const toProcess = forceResend
    ? candidates
    : candidates.filter((c) => !sentMap[c.dedupeKey]);

  if (dryRun) {
    return NextResponse.json({
      success: true,
      dryRun: true,
      totalFound: candidates.length,
      pendingCount: toProcess.length,
      items: toProcess.map((c) => ({
        eventKey: c.eventKey,
        subject: c.subject,
        headline: c.headline,
      })),
    });
  }

  let sentCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  const results: Array<{ eventKey: string; subject: string; sent: boolean; recipients: number; reason?: string }> = [];

  for (const item of toProcess) {
    const res = await dispatchEventEmail({
      eventKey: item.eventKey,
      subject: item.subject,
      headline: item.headline,
      summary: item.summary,
      details: item.details,
      actionPath: item.actionPath,
      actionLabel: item.actionLabel,
      relatedUserNames: item.relatedUserNames,
      relatedCustomerId: item.relatedCustomerId,
      origin,
    });

    if (res.sent) {
      sentCount++;
      sentMap[item.dedupeKey] = todayIso;
    } else if (res.recipients.length === 0) {
      skippedCount++;
    } else {
      failedCount++;
    }

    results.push({
      eventKey: item.eventKey,
      subject: item.subject,
      sent: res.sent,
      recipients: res.recipients.length,
      reason: res.reason,
    });
  }

  // Prune dedupe keys older than 14 days and persist
  const cutoffMs = today.getTime() - 14 * DAY_MS;
  const prunedSentMap: Record<string, string> = {};
  Object.entries(sentMap).forEach(([k, dateStr]) => {
    const d = parseDateSafe(dateStr);
    if (d && d.getTime() >= cutoffMs) {
      prunedSentMap[k] = dateStr;
    }
  });

  await supabase.from("system_settings").upsert(
    {
      setting_key: SETTING_KEY_EMAIL_CRON_SENT,
      setting_value: prunedSentMap,
      updated_at: new Date().toISOString(),
      updated_by: "email_cron",
    },
    { onConflict: "setting_key" }
  );

  return NextResponse.json({
    success: true,
    totalFound: candidates.length,
    processed: toProcess.length,
    sentCount,
    skippedCount,
    failedCount,
    results,
  });
}

export async function GET(req: NextRequest) {
  try {
    const dryRun = req.nextUrl.searchParams.get("dryRun") === "1";
    const force = req.nextUrl.searchParams.get("force") === "1";
    return await runScheduledScan(req, dryRun, force);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi quét thông báo định kỳ.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    return await runScheduledScan(req, Boolean(body.dryRun), Boolean(body.force));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi quét thông báo định kỳ.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
