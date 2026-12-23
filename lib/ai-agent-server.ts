import { supabase } from "./supabase";
import { fromDbProject, ProjectTask } from "./project-operations";

export const SETTING_KEY_AI_AGENT = "ai_agent_config";

export interface AiAgentConfig {
  enabled: boolean;
  geminiApiKey: string;
  model: string;
  allowedAdminEmails: string[]; // If empty -> all active Admin accounts; if non-empty -> restricted to these 2-3 Admin emails
}

export const DEFAULT_AI_AGENT_CONFIG: AiAgentConfig = {
  enabled: true,
  geminiApiKey: "",
  model: "auto",
  allowedAdminEmails: [],
};

export interface AiChatTurn {
  role: "user" | "assistant";
  content: string;
}

const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.0-flash",
  "gemini-3-flash",
  "gemini-flash-latest",
  "gemini-2.5-flash",
];

// Dynamically query Gemini's ListModels API so new API keys always use live supported models
export async function listAvailableGeminiModels(apiKey: string): Promise<string[]> {
  if (!apiKey) return [];
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
      { method: "GET" }
    );
    if (!res.ok) return [];
    const data = await res.json().catch(() => ({}));
    const rawModels: any[] = Array.isArray(data?.models) ? data.models : [];

    const candidates = rawModels
      .filter((m) => {
        const name = String(m?.name || "").toLowerCase();
        const methods: string[] = Array.isArray(m?.supportedGenerationMethods)
          ? m.supportedGenerationMethods
          : [];
        if (!methods.includes("generateContent")) return false;
        if (!name.includes("gemini")) return false;
        // Skip image/audio/embedding/tts/robotics specialized models
        if (
          name.includes("embedding") ||
          name.includes("imagen") ||
          name.includes("veo") ||
          name.includes("tts") ||
          name.includes("audio") ||
          name.includes("robotics") ||
          name.includes("computer-use") ||
          name.includes("image")
        ) {
          return false;
        }
        return true;
      })
      .map((m) => String(m.name).replace(/^models\//i, "").trim())
      .filter(Boolean);

    // Rank: prefer flash-lite / flash newest versions first, avoid deprecated 1.5/2.0/2.5 if 3.x exists
    const scoreModel = (name: string): number => {
      const n = name.toLowerCase();
      let score = 0;
      const verMatch = n.match(/gemini-(\d+(?:\.\d+)?)/);
      if (verMatch) score += parseFloat(verMatch[1]) * 100;
      if (n.includes("flash-lite")) score += 45;
      else if (n.includes("flash")) score += 40;
      else if (n.includes("pro")) score += 15;
      if (n.includes("latest")) score += 25;
      if (n.includes("preview") || n.includes("exp")) score -= 8;
      return score;
    };

    return Array.from(new Set(candidates)).sort((a, b) => scoreModel(b) - scoreModel(a));
  } catch {
    return [];
  }
}

function normalizeText(raw?: string | null): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isCompletedStatus(status?: string | null, progress?: number): boolean {
  if (typeof progress === "number" && progress >= 100) return true;
  const s = normalizeText(status);
  return (
    s === "completed" ||
    s === "closed" ||
    s === "done" ||
    s === "resolved" ||
    s.includes("hoan thanh") ||
    s.includes("da dong") ||
    s.includes("huy")
  );
}

function parseDateSafe(raw?: string | null): Date | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const d = new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
    if (!isNaN(d.getTime())) return d;
  }
  const vn = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (vn) {
    const d = new Date(parseInt(vn[3], 10), parseInt(vn[2], 10) - 1, parseInt(vn[1], 10));
    if (!isNaN(d.getTime())) return d;
  }
  const d = new Date(s);
  if (!isNaN(d.getTime())) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return null;
}

function fmtDateVN(d: Date | null): string {
  if (!d) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export async function loadServerAiAgentConfig(): Promise<AiAgentConfig & { apiKeySource: "env" | "db" | "none" }> {
  let saved: Partial<AiAgentConfig> = {};
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("setting_value")
      .eq("setting_key", SETTING_KEY_AI_AGENT)
      .maybeSingle();
    if (data?.setting_value && typeof data.setting_value === "object") {
      saved = data.setting_value as Partial<AiAgentConfig>;
    }
  } catch (err) {
    console.warn("[AI Agent] Could not load config from system_settings:", err);
  }

  const dbKey = (saved.geminiApiKey || "").trim();
  const envKey = (process.env.GEMINI_API_KEY || "").trim();
  const effectiveKey = dbKey || envKey;
  const apiKeySource: "env" | "db" | "none" = dbKey ? "db" : envKey ? "env" : "none";

  const allowedAdminEmails = Array.isArray(saved.allowedAdminEmails)
    ? saved.allowedAdminEmails
        .map((e) => String(e || "").toLowerCase().trim())
        .filter(Boolean)
    : [];

  return {
    enabled: saved.enabled !== undefined ? Boolean(saved.enabled) : true,
    geminiApiKey: effectiveKey,
    model: (saved.model || DEFAULT_AI_AGENT_CONFIG.model).trim(),
    allowedAdminEmails,
    apiKeySource,
  };
}

export async function saveServerAiAgentConfig(patch: {
  enabled?: boolean;
  geminiApiKey?: string;
  clearApiKey?: boolean;
  model?: string;
  allowedAdminEmails?: string[];
}): Promise<AiAgentConfig> {
  let existing: Partial<AiAgentConfig> = {};
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("setting_value")
      .eq("setting_key", SETTING_KEY_AI_AGENT)
      .maybeSingle();
    if (data?.setting_value && typeof data.setting_value === "object") {
      existing = data.setting_value as Partial<AiAgentConfig>;
    }
  } catch {}

  const nextKey = patch.clearApiKey
    ? ""
    : patch.geminiApiKey !== undefined && patch.geminiApiKey.trim() !== ""
    ? patch.geminiApiKey.trim()
    : (existing.geminiApiKey || "").trim();

  const nextAllowed =
    patch.allowedAdminEmails !== undefined
      ? Array.from(
          new Set(
            patch.allowedAdminEmails
              .map((e) => String(e || "").toLowerCase().trim())
              .filter(Boolean)
          )
        )
      : Array.isArray(existing.allowedAdminEmails)
      ? existing.allowedAdminEmails
      : [];

  const nextConfig: AiAgentConfig = {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled ?? true,
    geminiApiKey: nextKey,
    model: (patch.model || existing.model || DEFAULT_AI_AGENT_CONFIG.model).trim(),
    allowedAdminEmails: nextAllowed,
  };

  const { error } = await supabase.from("system_settings").upsert(
    {
      setting_key: SETTING_KEY_AI_AGENT,
      setting_value: nextConfig,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "setting_key" }
  );

  if (error) {
    throw new Error(error.message || "Không thể lưu cấu hình AI Agent.");
  }

  return nextConfig;
}

export async function verifyAdminAiAccess(
  userEmail: string,
  opts?: { forConfigEdit?: boolean }
): Promise<{
  ok: boolean;
  isAdmin: boolean;
  isAllowedUser: boolean;
  reason?: string;
  adminUsers: Array<{ email: string; name: string }>;
}> {
  const emailLower = (userEmail || "").toLowerCase().trim();
  if (!emailLower) {
    return {
      ok: false,
      isAdmin: false,
      isAllowedUser: false,
      reason: "Chưa xác định được email người dùng.",
      adminUsers: [],
    };
  }

  let adminUsers: Array<{ email: string; name: string }> = [];
  let isAdmin = false;

  try {
    const { data, error } = await supabase
      .from("system_users")
      .select("email, name, role, active")
      .eq("role", "Admin");

    if (!error && Array.isArray(data)) {
      const activeAdmins = data.filter((u: any) => u.active !== false && u.email);
      adminUsers = activeAdmins.map((u: any) => ({
        email: String(u.email).toLowerCase().trim(),
        name: String(u.name || u.email),
      }));
      isAdmin = activeAdmins.some(
        (u: any) => String(u.email).toLowerCase().trim() === emailLower
      );
    }
  } catch (err) {
    console.warn("[AI Agent] Could not verify admin from system_users:", err);
  }

  // Fallback for seed local admin account
  if (!isAdmin && emailLower === "admin@jpt.vn") {
    isAdmin = true;
  }

  if (!isAdmin) {
    return {
      ok: false,
      isAdmin: false,
      isAllowedUser: false,
      reason: "Tính năng AI Agent hiện chỉ dành riêng cho tài khoản Admin.",
      adminUsers,
    };
  }

  const config = await loadServerAiAgentConfig();
  const allowlist = config.allowedAdminEmails;
  const isAllowedUser =
    allowlist.length === 0 || allowlist.includes(emailLower);

  if (!opts?.forConfigEdit && !isAllowedUser) {
    return {
      ok: false,
      isAdmin: true,
      isAllowedUser: false,
      reason: "Tài khoản Admin này chưa nằm trong danh sách 2–3 Admin được bật AI Agent.",
      adminUsers,
    };
  }

  return {
    ok: true,
    isAdmin: true,
    isAllowedUser,
    adminUsers,
  };
}

// ============================================================================
// READ-ONLY AGENT TOOLS (PII-SAFE: NO PASSWORDS, NO CCCD, NO PERSONAL SECRETS)
// ============================================================================

async function toolGetSystemOverview() {
  const nowMs = Date.now();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const in60Days = new Date(today.getTime() + 60 * 86400000);

  const [ticketsRes, projectsRes, customersRes, contractsRes, nhanSuRes] = await Promise.all([
    supabase
      .from("tickets")
      .select("id, ticket_id, tt_type, tt_status, priority, sla_status, assigned, start_time, created_at, updated_at"),
    supabase.from("projects").select("id, code, name, status, stage, progress, end_date, risks"),
    supabase.from("customers").select("id, code, name"),
    supabase.from("contracts").select("id, contract_no, customer, status, expiry_date"),
    supabase.from("nhan_su").select("id, ten_nhan_su, bo_phan"),
  ]);

  const rows = ticketsRes.data || [];
  let openTickets = 0;
  let overdueTickets = 0;
  let stale48hTickets = 0;
  let maintenancePlans = 0;

  rows.forEach((r: any) => {
    const code = String(r.ticket_id || "").toUpperCase();
    const isMaint = String(r.tt_type || "").toLowerCase() === "maintenance" || code.startsWith("BTR-");
    if (isMaint) {
      maintenancePlans++;
      return;
    }
    if (
      code.startsWith("CR-") ||
      code.startsWith("TH-") ||
      code.startsWith("SR-") ||
      code.startsWith("TR-")
    ) {
      return;
    }
    if (isCompletedStatus(r.tt_status)) return;
    openTickets++;
    const slaLower = String(r.sla_status || "").toLowerCase();
    const lastMs = new Date(r.updated_at || r.created_at || nowMs).getTime();
    const hrs = Math.max(0, Math.floor((nowMs - lastMs) / 3600000));
    if (hrs >= 48) stale48hTickets++;
    if (
      slaLower.includes("breach") ||
      slaLower.includes("over") ||
      slaLower.includes("fail") ||
      slaLower.includes("qua han") ||
      hrs > 48
    ) {
      overdueTickets++;
    }
  });

  const projRows = projectsRes.data || [];
  const activeProjects = projRows.filter((p: any) => !isCompletedStatus(p.status, p.progress));
  const completedProjects = projRows.filter((p: any) => isCompletedStatus(p.status, p.progress));
  const overdueProjects = activeProjects.filter((p: any) => {
    const end = parseDateSafe(p.end_date);
    return end && end.getTime() < today.getTime();
  });

  const contracts = contractsRes.data || [];
  const expiringContracts60d = contracts.filter((c: any) => {
    const exp = parseDateSafe(c.expiry_date);
    return exp && exp.getTime() >= today.getTime() && exp.getTime() <= in60Days.getTime();
  });

  const deptCounts: Record<string, number> = {};
  (nhanSuRes.data || []).forEach((ns: any) => {
    const dept = (ns.bo_phan || "Chưa gán bộ phận").trim();
    deptCounts[dept] = (deptCounts[dept] || 0) + 1;
  });

  return {
    as_of: fmtDateVN(new Date()),
    tickets: {
      open: openTickets,
      overdue: overdueTickets,
      stale_over_48h: stale48hTickets,
    },
    projects: {
      total: projRows.length,
      active: activeProjects.length,
      completed: completedProjects.length,
      overdue: overdueProjects.length,
      avg_progress_active:
        activeProjects.length > 0
          ? Math.round(
              activeProjects.reduce((s: number, p: any) => s + (Number(p.progress) || 0), 0) /
                activeProjects.length
            )
          : 0,
    },
    maintenance: {
      total_plans: maintenancePlans,
    },
    customers: {
      total: (customersRes.data || []).length,
    },
    contracts: {
      total: contracts.length,
      expiring_within_60_days: expiringContracts60d.length,
    },
    staff: {
      total: (nhanSuRes.data || []).length,
      by_department: deptCounts,
    },
  };
}

async function toolSearchTickets(args: {
  query?: string;
  customer?: string;
  assignee?: string;
  status?: string;
  overdue_only?: boolean;
  stale_48h_only?: boolean;
  include_completed?: boolean;
  limit?: number;
}) {
  const nowMs = Date.now();
  const { data } = await supabase
    .from("tickets")
    .select(
      "id, ticket_id, title, tt_type, tt_status, priority, sla_time, sla_status, assigned, progress, customer_name, start_time, created_at, updated_at, customer:customers(id, code, name)"
    )
    .order("created_at", { ascending: false });

  const q = normalizeText(args.query);
  const custQ = normalizeText(args.customer);
  const assignQ = normalizeText(args.assignee);
  const statusQ = normalizeText(args.status);
  const limit = Math.min(30, Math.max(1, Number(args.limit) || 15));

  const results: any[] = [];

  for (const r of data || []) {
    const code = String((r as any).ticket_id || "").toUpperCase();
    const isMaint = String((r as any).tt_type || "").toLowerCase() === "maintenance" || code.startsWith("BTR-");
    if (isMaint) continue;
    if (
      code.startsWith("CR-") ||
      code.startsWith("TH-") ||
      code.startsWith("SR-") ||
      code.startsWith("TR-")
    ) {
      continue;
    }

    const done = isCompletedStatus((r as any).tt_status);
    if (!args.include_completed && !statusQ && done) continue;

    const custObj = (r as any).customer;
    const custCode = custObj?.code || "";
    const custName = custObj?.name || (r as any).customer_name || "";
    const lastMs = new Date((r as any).updated_at || (r as any).created_at || nowMs).getTime();
    const hoursSinceUpdate = Math.max(0, Math.floor((nowMs - lastMs) / 3600000));
    const slaLower = String((r as any).sla_status || "").toLowerCase();
    const isOverdue =
      !done &&
      (slaLower.includes("breach") ||
        slaLower.includes("over") ||
        slaLower.includes("fail") ||
        slaLower.includes("qua han") ||
        hoursSinceUpdate > 48);
    const isStale48h = !done && hoursSinceUpdate >= 48;

    if (args.overdue_only && !isOverdue) continue;
    if (args.stale_48h_only && !isStale48h) continue;
    if (statusQ && !normalizeText((r as any).tt_status).includes(statusQ)) continue;
    if (
      custQ &&
      !normalizeText(custCode).includes(custQ) &&
      !normalizeText(custName).includes(custQ)
    ) {
      continue;
    }
    if (assignQ && !normalizeText((r as any).assigned).includes(assignQ)) continue;
    if (
      q &&
      !normalizeText((r as any).ticket_id).includes(q) &&
      !normalizeText((r as any).title).includes(q) &&
      !normalizeText(custCode).includes(q) &&
      !normalizeText(custName).includes(q) &&
      !normalizeText((r as any).assigned).includes(q)
    ) {
      continue;
    }

    results.push({
      ticket_id: (r as any).ticket_id,
      title: (r as any).title,
      customer_code: custCode || undefined,
      customer_name: custName,
      assigned: (r as any).assigned || "Chưa gán",
      priority: (r as any).priority || "—",
      sla: (r as any).sla_time || "—",
      status: (r as any).tt_status || "—",
      hours_since_update: hoursSinceUpdate,
      is_overdue: isOverdue,
      is_stale_48h: isStale48h,
      link: `/tickets/${(r as any).id}`,
    });
  }

  return {
    total_matched: results.length,
    items: results.slice(0, limit),
  };
}

function summarizeProjectPhases(tasks: ProjectTask[]) {
  const phases: Array<{ code: string; title: string; progress: number; status: string; main_tasks: number }> = [];
  let currentPhaseIdx = -1;
  let leafSum = 0;
  let leafCount = 0;
  let mainCount = 0;

  const flushPhase = () => {
    if (currentPhaseIdx >= 0 && phases[currentPhaseIdx]) {
      if (leafCount > 0) {
        phases[currentPhaseIdx].progress = Math.round(leafSum / leafCount);
        phases[currentPhaseIdx].status =
          phases[currentPhaseIdx].progress >= 100
            ? "Hoàn thành"
            : phases[currentPhaseIdx].progress > 0
            ? "Đang làm"
            : "Chưa bắt đầu";
      }
      phases[currentPhaseIdx].main_tasks = mainCount;
    }
  };

  (tasks || []).forEach((t) => {
    const isPhase =
      t.level === "phase" ||
      t.isHeader ||
      (t.taskIndex && !String(t.taskIndex).includes(".") && /^\d+$/.test(String(t.taskIndex).trim()));
    if (isPhase) {
      flushPhase();
      phases.push({
        code: t.taskIndex || String(phases.length + 1),
        title: t.title || "",
        progress: Number(t.progress) || 0,
        status: t.status || "Todo",
        main_tasks: 0,
      });
      currentPhaseIdx = phases.length - 1;
      leafSum = 0;
      leafCount = 0;
      mainCount = 0;
    } else {
      const isMain =
        t.level === "main" ||
        (t.taskIndex && (String(t.taskIndex).match(/\./g) || []).length === 1);
      if (isMain) mainCount++;
      let p = Number(t.progress) || (t.status === "Completed" ? 100 : 0);
      if (p > 0 && p <= 1 && t.status !== "Completed") p = Math.round(p * 100);
      leafSum += Math.max(0, Math.min(100, p));
      leafCount++;
    }
  });
  flushPhase();
  return phases.slice(0, 12);
}

async function toolSearchProjects(args: {
  query?: string;
  customer?: string;
  manager?: string;
  status?: string;
  include_phases?: boolean;
}) {
  const { data } = await supabase
    .from("projects")
    .select("*")
    .order("created_at", { ascending: false });

  const q = normalizeText(args.query);
  const custQ = normalizeText(args.customer);
  const mgrQ = normalizeText(args.manager);
  const statusQ = normalizeText(args.status);

  const projects = (data || []).map(fromDbProject);
  const matched = projects.filter((p) => {
    if (custQ && !normalizeText(p.customer).includes(custQ)) return false;
    if (mgrQ && !normalizeText(p.manager).includes(mgrQ)) return false;
    if (statusQ && !normalizeText(p.status).includes(statusQ)) return false;
    if (
      q &&
      !normalizeText(p.code).includes(q) &&
      !normalizeText(p.name).includes(q) &&
      !normalizeText(p.customer).includes(q) &&
      !normalizeText(p.manager).includes(q) &&
      !normalizeText(p.contractNo).includes(q)
    ) {
      return false;
    }
    return true;
  });

  return {
    total_matched: matched.length,
    items: matched.slice(0, 15).map((p) => {
      const openRisks = (p.risks || []).filter((rk) => rk.status !== "Đã xử lý");
      return {
        code: p.code,
        name: p.name,
        customer: p.customer || "—",
        contract_no: p.contractNo || undefined,
        manager: p.manager || "—",
        start_date: p.startDate || "—",
        end_date: p.endDate || "—",
        progress: p.progress || 0,
        stage: p.stage || "—",
        status: p.status || "—",
        total_plan_tasks: p.plan?.length || 0,
        open_risks: openRisks.map((rk) => `[${rk.severity}] ${rk.title}`),
        documents_count: p.documents?.length || 0,
        meetings_count: p.meetings?.length || 0,
        phases: args.include_phases ? summarizeProjectPhases(p.plan || []) : undefined,
        link: `/projects/${p.id}`,
      };
    }),
  };
}

async function toolSearchMaintenance(args: {
  query?: string;
  customer?: string;
  overdue_only?: boolean;
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { data } = await supabase
    .from("tickets")
    .select(
      "id, ticket_id, title, tt_type, tt_status, assigned, hold_time, remark, customer_name, customer:customers(id, code, name)"
    )
    .order("created_at", { ascending: false });

  const q = normalizeText(args.query);
  const custQ = normalizeText(args.customer);

  const plans: any[] = [];
  for (const row of data || []) {
    const code = String((row as any).ticket_id || "").toUpperCase();
    const isMaint = String((row as any).tt_type || "").toLowerCase() === "maintenance" || code.startsWith("BTR-");
    if (!isMaint) continue;

    const custObj = (row as any).customer;
    const custCode = custObj?.code || "";
    const custName = custObj?.name || (row as any).customer_name || "";

    if (
      custQ &&
      !normalizeText(custCode).includes(custQ) &&
      !normalizeText(custName).includes(custQ)
    ) {
      continue;
    }
    if (
      q &&
      !normalizeText(code).includes(q) &&
      !normalizeText((row as any).title).includes(q) &&
      !normalizeText(custCode).includes(q) &&
      !normalizeText(custName).includes(q)
    ) {
      continue;
    }

    let parsed: any = {};
    try {
      parsed = typeof (row as any).remark === "string" ? JSON.parse((row as any).remark) : (row as any).remark || {};
    } catch {}

    const cycleMeta = parsed?.cycleMeta || {};
    const taskListsObj = parsed?.taskLists && typeof parsed.taskLists === "object" ? parsed.taskLists : {};
    const legacyTasksObj = parsed?.tasks && typeof parsed.tasks === "object" ? parsed.tasks : {};
    const cycleKeys = new Set([...Object.keys(taskListsObj), ...Object.keys(legacyTasksObj)]);

    let pendingSubtasks = 0;
    let overdueSubtasks = 0;
    const overdueSamples: string[] = [];

    cycleKeys.forEach((cKey) => {
      const lists = Array.isArray(taskListsObj[cKey])
        ? taskListsObj[cKey]
        : Array.isArray(legacyTasksObj[cKey])
        ? [{ tasks: legacyTasksObj[cKey] }]
        : [];
      lists.forEach((tl: any) => {
        (tl.tasks || []).forEach((tk: any) => {
          if (!tk) return;
          const prog = Number(tk.progress) || 0;
          if (isCompletedStatus(tk.status, prog)) return;
          pendingSubtasks++;
          const due = parseDateSafe(tk.endDate || cycleMeta?.[cKey]?.endDate);
          if (due && due.getTime() < today.getTime()) {
            overdueSubtasks++;
            if (overdueSamples.length < 4) {
              const assignees = Array.isArray(tk.assignees) ? tk.assignees.join(", ") : tk.assignees || "";
              overdueSamples.push(`Lần ${cKey}: ${tk.name}${assignees ? ` (${assignees})` : ""} - hạn ${fmtDateVN(due)}`);
            }
          }
        });
      });
    });

    if (args.overdue_only && overdueSubtasks === 0) continue;

    plans.push({
      plan_code: (row as any).ticket_id,
      title: (row as any).title,
      customer_code: custCode || undefined,
      customer_name: custName,
      total_cycles: parseInt((row as any).hold_time, 10) || 1,
      pending_subtasks: pendingSubtasks,
      overdue_subtasks: overdueSubtasks,
      overdue_samples: overdueSamples,
      link: `/maintenance/${(row as any).id}`,
    });
  }

  return {
    total_matched: plans.length,
    items: plans.slice(0, 15),
  };
}

async function toolGetTeamWorkload(args: { department?: string }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const deptQ = normalizeText(args.department);

  const [nhanSuRes, ticketsRes, projectsRes] = await Promise.all([
    supabase.from("nhan_su").select("id, ten_nhan_su, bo_phan, chuc_vu"),
    supabase.from("tickets").select("id, ticket_id, tt_type, tt_status, sla_status, assigned, remark, updated_at, created_at"),
    supabase.from("projects").select("*"),
  ]);

  const staffList = (nhanSuRes.data || []).filter((ns: any) => {
    if (!ns.ten_nhan_su) return false;
    if (deptQ && !normalizeText(ns.bo_phan).includes(deptQ)) return false;
    return true;
  });

  type StaffStat = {
    name: string;
    department: string;
    open_tickets: number;
    pending_maintenance: number;
    active_project_tasks: number;
    overdue_total: number;
    total_active: number;
  };

  const statsMap = new Map<string, StaffStat>();
  const nameTokens = new Map<string, string>(); // normalized full name -> display name

  staffList.forEach((ns: any) => {
    const name = String(ns.ten_nhan_su).trim();
    const norm = normalizeText(name);
    statsMap.set(name, {
      name,
      department: (ns.bo_phan || "Chưa gán").trim(),
      open_tickets: 0,
      pending_maintenance: 0,
      active_project_tasks: 0,
      overdue_total: 0,
      total_active: 0,
    });
    nameTokens.set(norm, name);
  });

  const matchStaffNames = (raw?: string | string[] | null): string[] => {
    if (!raw) return [];
    const parts = Array.isArray(raw) ? raw : String(raw).split(/[,;\n/&+]+/);
    const hits = new Set<string>();
    parts.forEach((p) => {
      const n = normalizeText(p);
      if (!n) return;
      if (nameTokens.has(n)) {
        hits.add(nameTokens.get(n)!);
      }
    });
    return Array.from(hits);
  };

  // Tickets & Maintenance
  (ticketsRes.data || []).forEach((row: any) => {
    const code = String(row.ticket_id || "").toUpperCase();
    const isMaint = String(row.tt_type || "").toLowerCase() === "maintenance" || code.startsWith("BTR-");

    if (isMaint) {
      let parsed: any = {};
      try {
        parsed = typeof row.remark === "string" ? JSON.parse(row.remark) : row.remark || {};
      } catch {}
      const cycleMeta = parsed?.cycleMeta || {};
      const taskListsObj = parsed?.taskLists && typeof parsed.taskLists === "object" ? parsed.taskLists : {};
      Object.entries(taskListsObj).forEach(([cKey, lists]: [string, any]) => {
        if (!Array.isArray(lists)) return;
        lists.forEach((tl: any) => {
          (tl.tasks || []).forEach((tk: any) => {
            if (!tk || isCompletedStatus(tk.status, Number(tk.progress) || 0)) return;
            const due = parseDateSafe(tk.endDate || cycleMeta?.[cKey]?.endDate);
            const isOver = Boolean(due && due.getTime() < today.getTime());
            matchStaffNames(tk.assignees).forEach((nm) => {
              const st = statsMap.get(nm);
              if (!st) return;
              st.pending_maintenance++;
              st.total_active++;
              if (isOver) st.overdue_total++;
            });
          });
        });
      });
      return;
    }

    if (
      code.startsWith("CR-") ||
      code.startsWith("TH-") ||
      code.startsWith("SR-") ||
      code.startsWith("TR-") ||
      isCompletedStatus(row.tt_status)
    ) {
      return;
    }
    const slaLower = String(row.sla_status || "").toLowerCase();
    const lastMs = new Date(row.updated_at || row.created_at || Date.now()).getTime();
    const isOver =
      slaLower.includes("breach") ||
      slaLower.includes("over") ||
      (Date.now() - lastMs) / 3600000 > 48;

    matchStaffNames(row.assigned).forEach((nm) => {
      const st = statsMap.get(nm);
      if (!st) return;
      st.open_tickets++;
      st.total_active++;
      if (isOver) st.overdue_total++;
    });
  });

  // Project tasks
  (projectsRes.data || []).map(fromDbProject).forEach((proj) => {
    const allTasks = [
      ...(proj.plan || []),
      ...(proj.subPlans || []).flatMap((sp) => sp.tasks || []),
    ];
    allTasks.forEach((tk) => {
      if (!tk || tk.isHeader || tk.level === "phase") return;
      if (isCompletedStatus(tk.status, Number(tk.progress) || 0)) return;
      const due = parseDateSafe(tk.endDate || tk.actualEndDate);
      const isOver = Boolean(due && due.getTime() < today.getTime());
      matchStaffNames(tk.assignee).forEach((nm) => {
        const st = statsMap.get(nm);
        if (!st) return;
        st.active_project_tasks++;
        st.total_active++;
        if (isOver) st.overdue_total++;
      });
    });
  });

  const allStats = Array.from(statsMap.values()).sort((a, b) => b.total_active - a.total_active);
  const byDept: Record<string, { members: number; total_active: number; overdue_total: number }> = {};
  allStats.forEach((s) => {
    if (!byDept[s.department]) {
      byDept[s.department] = { members: 0, total_active: 0, overdue_total: 0 };
    }
    byDept[s.department].members++;
    byDept[s.department].total_active += s.total_active;
    byDept[s.department].overdue_total += s.overdue_total;
  });

  return {
    department_filter: args.department || "Tất cả",
    department_summary: byDept,
    busiest_staff: allStats.slice(0, 15),
    lightest_staff: [...allStats].sort((a, b) => a.total_active - b.total_active).slice(0, 10),
  };
}

async function toolSearchCustomersAndContracts(args: {
  query?: string;
  expiring_within_days?: number;
}) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const q = normalizeText(args.query);
  const expDays = Number(args.expiring_within_days) || 0;

  const [custRes, contrRes] = await Promise.all([
    supabase.from("customers").select("id, code, name, ttkd, phu_trach"),
    supabase
      .from("contracts")
      .select("id, contract_no, project_id, customer, service, signed_date, expiry_date, status, am, team"),
  ]);

  const customers = (custRes.data || [])
    .filter((c: any) => {
      if (!q) return true;
      return (
        normalizeText(c.code).includes(q) ||
        normalizeText(c.name).includes(q) ||
        normalizeText(c.phu_trach).includes(q) ||
        normalizeText(c.ttkd).includes(q)
      );
    })
    .slice(0, 15)
    .map((c: any) => ({
      code: c.code,
      name: c.name,
      ttkd: c.ttkd || "—",
      owner: c.phu_trach || "—",
    }));

  const contracts = (contrRes.data || [])
    .filter((ct: any) => {
      if (expDays > 0) {
        const exp = parseDateSafe(ct.expiry_date);
        if (!exp) return false;
        const maxDate = new Date(today.getTime() + expDays * 86400000);
        if (exp.getTime() < today.getTime() || exp.getTime() > maxDate.getTime()) return false;
      }
      if (!q) return true;
      return (
        normalizeText(ct.contract_no).includes(q) ||
        normalizeText(ct.project_id).includes(q) ||
        normalizeText(ct.customer).includes(q) ||
        normalizeText(ct.service).includes(q) ||
        normalizeText(ct.am).includes(q)
      );
    })
    .slice(0, 20)
    .map((ct: any) => ({
      contract_no: ct.contract_no,
      project_id: ct.project_id || undefined,
      customer: ct.customer || "—",
      service: ct.service || "—",
      signed_date: ct.signed_date || "—",
      expiry_date: ct.expiry_date || "—",
      status: ct.status || "—",
      am: ct.am || "—",
    }));

  return {
    customers_matched: customers.length,
    customers,
    contracts_matched: contracts.length,
    contracts,
  };
}

const GEMINI_FUNCTION_DECLARATIONS = [
  {
    name: "get_system_overview",
    description:
      "Lấy tổng quan nhanh toàn hệ thống JPT Helpdesk: số ticket đang mở/quá hạn/>48h, dự án đang triển khai/hoàn thành/trễ hạn, kế hoạch bảo trì, hợp đồng sắp hết hạn trong 60 ngày, số nhân sự theo phòng ban.",
    parameters: { type: "OBJECT", properties: {} },
  },
  {
    name: "search_tickets",
    description:
      "Tìm kiếm và lọc danh sách Ticket hỗ trợ kỹ thuật (TK-). Dùng khi cần xem ticket mở, quá hạn SLA, quá 48h chưa cập nhật, theo khách hàng hoặc nhân sự phụ trách.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Từ khóa tìm theo mã ticket, tiêu đề, khách hàng hoặc người xử lý" },
        customer: { type: "STRING", description: "Tên hoặc mã viết tắt khách hàng (VD: LPBank, EVNHN, SeABank)" },
        assignee: { type: "STRING", description: "Tên nhân sự phụ trách" },
        status: { type: "STRING", description: "Trạng thái ticket (VD: In progress, On Hold, Pending)" },
        overdue_only: { type: "BOOLEAN", description: "Chỉ lấy các ticket đang quá hạn" },
        stale_48h_only: { type: "BOOLEAN", description: "Chỉ lấy các ticket quá 48 giờ chưa có cập nhật" },
        include_completed: { type: "BOOLEAN", description: "Có bao gồm ticket đã đóng/hoàn thành không" },
        limit: { type: "INTEGER", description: "Số bản ghi tối đa (mặc định 15, tối đa 30)" },
      },
    },
  },
  {
    name: "search_projects",
    description:
      "Tìm kiếm dự án triển khai, tiến độ, PM, rủi ro đang mở và tùy chọn xem tiến độ từng Phase.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Từ khóa mã dự án, tên dự án, hợp đồng hoặc khách hàng" },
        customer: { type: "STRING", description: "Tên khách hàng" },
        manager: { type: "STRING", description: "Tên PM chủ nhiệm dự án" },
        status: { type: "STRING", description: "Trạng thái dự án (VD: Đang triển khai, Chuẩn bị, Hoàn thành)" },
        include_phases: { type: "BOOLEAN", description: "Có kèm bảng tiến độ từng Phase của dự án không" },
      },
    },
  },
  {
    name: "search_maintenance",
    description:
      "Tìm kế hoạch bảo trì định kỳ (BTR-) và kiểm tra các task con đang tồn đọng hoặc quá hạn.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Từ khóa mã BTR, tiêu đề hoặc khách hàng" },
        customer: { type: "STRING", description: "Tên hoặc mã viết tắt khách hàng" },
        overdue_only: { type: "BOOLEAN", description: "Chỉ lấy kế hoạch có task con bảo trì bị quá hạn" },
      },
    },
  },
  {
    name: "get_team_workload",
    description:
      "Thống kê tải công việc (Ticket mở, Bảo trì chưa xong, Task dự án đang làm, số việc quá hạn) theo từng phòng ban/team và từng nhân sự để biết ai đang bận nhất hoặc còn trống tải.",
    parameters: {
      type: "OBJECT",
      properties: {
        department: { type: "STRING", description: "Tên bộ phận/team cần lọc (bỏ trống để xem tất cả)" },
      },
    },
  },
  {
    name: "search_customers_and_contracts",
    description:
      "Tra cứu thông tin khách hàng (mã viết tắt, tên, TTKD, phụ trách) và danh sách hợp đồng (mã HĐ, Project ID, ngày ký, ngày hết hạn, AM), có thể lọc hợp đồng sắp hết hạn trong X ngày.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: { type: "STRING", description: "Từ khóa tên/mã khách hàng, số hợp đồng, dịch vụ hoặc AM" },
        expiring_within_days: {
          type: "INTEGER",
          description: "Chỉ lấy các hợp đồng sắp hết hạn trong số ngày tới (VD: 60 hoặc 90)",
        },
      },
    },
  },
];

async function executeAgentTool(name: string, args: Record<string, any>) {
  switch (name) {
    case "get_system_overview":
      return toolGetSystemOverview();
    case "search_tickets":
      return toolSearchTickets(args || {});
    case "search_projects":
      return toolSearchProjects(args || {});
    case "search_maintenance":
      return toolSearchMaintenance(args || {});
    case "get_team_workload":
      return toolGetTeamWorkload(args || {});
    case "search_customers_and_contracts":
      return toolSearchCustomersAndContracts(args || {});
    default:
      return { error: `Unknown tool: ${name}` };
  }
}

async function callGeminiOnce(params: {
  apiKey: string;
  model: string;
  systemInstruction: string;
  contents: any[];
}) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: params.systemInstruction }],
      },
      contents: params.contents,
      tools: [{ functionDeclarations: GEMINI_FUNCTION_DECLARATIONS }],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: 2048,
      },
    }),
  });

  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

export async function callGeminiJsonWithFallback(params: {
  systemInstruction: string;
  userParts: any[];
  maxOutputTokens?: number;
}): Promise<{ text: string; modelUsed: string }> {
  const config = await loadServerAiAgentConfig();
  if (!config.enabled) {
    throw new Error("AI Agent đang tạm tắt trong cấu hình Admin.");
  }
  if (!config.geminiApiKey) {
    throw new Error(
      "Chưa cấu hình Gemini API Key miễn phí. Vui lòng bấm biểu tượng Cài đặt (⚙) để nhập key từ Google AI Studio."
    );
  }

  const configuredModel = (config.model || "auto").trim();
  const initialModels =
    configuredModel && configuredModel !== "auto"
      ? Array.from(new Set([configuredModel, ...FALLBACK_MODELS]))
      : [...FALLBACK_MODELS];

  const tryCandidates = async (candidates: string[]) => {
    let lastErr = "";
    for (const model of candidates) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: params.systemInstruction }],
          },
          contents: [
            {
              role: "user",
              parts: params.userParts,
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: params.maxOutputTokens ?? 8192,
            responseMimeType: "application/json",
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const text = (data?.candidates?.[0]?.content?.parts || [])
          .map((p: any) => p?.text || "")
          .join("")
          .trim();
        if (text) {
          return { ok: true as const, text, modelUsed: model, lastErr: "" };
        }
        lastErr = "AI trả về dữ liệu trống.";
        continue;
      }

      const apiMsg = data?.error?.message || `HTTP ${res.status}`;
      lastErr = apiMsg;
      const msgLower = apiMsg.toLowerCase();
      if (
        res.status === 401 ||
        res.status === 403 ||
        msgLower.includes("api key not valid") ||
        msgLower.includes("api_key_invalid")
      ) {
        return { ok: false as const, text: "", modelUsed: model, lastErr, fatal: true };
      }
      if (
        res.status === 400 ||
        res.status === 404 ||
        res.status === 429 ||
        res.status === 503 ||
        msgLower.includes("no longer available") ||
        msgLower.includes("not found") ||
        msgLower.includes("deprecated")
      ) {
        continue;
      }
      return { ok: false as const, text: "", modelUsed: model, lastErr, fatal: true };
    }
    return { ok: false as const, text: "", modelUsed: "", lastErr, fatal: false };
  };

  let result = await tryCandidates(initialModels);
  if (!result.ok && !result.fatal) {
    const liveModels = await listAvailableGeminiModels(config.geminiApiKey);
    const unseen = liveModels.filter((m) => !initialModels.includes(m));
    if (unseen.length > 0) {
      result = await tryCandidates(unseen);
    }
  }

  if (!result.ok) {
    if (
      result.lastErr.toLowerCase().includes("api key") ||
      result.lastErr.toLowerCase().includes("api_key_invalid")
    ) {
      throw new Error("Gemini API Key không hợp lệ. Vui lòng kiểm tra lại trong Cài đặt AI.");
    }
    if (result.lastErr.toLowerCase().includes("quota") || result.lastErr.includes("429")) {
      throw new Error("Gói Gemini miễn phí vừa chạm giới hạn lượt/phút. Vui lòng đợi 30–60 giây rồi thử lại.");
    }
    throw new Error(`Lỗi phân tích kế hoạch với Gemini: ${result.lastErr}`);
  }

  return { text: result.text, modelUsed: result.modelUsed };
}

export async function runAdminAiAgent(params: {
  messages: AiChatTurn[];
  userName: string;
  userEmail: string;
  currentPath?: string;
}): Promise<{ reply: string; toolsUsed: string[]; modelUsed: string }> {
  const config = await loadServerAiAgentConfig();
  if (!config.enabled) {
    throw new Error("AI Agent đang tạm tắt trong cấu hình Admin.");
  }
  if (!config.geminiApiKey) {
    throw new Error(
      "Chưa cấu hình Gemini API Key miễn phí. Vui lòng bấm biểu tượng Cài đặt (⚙) để nhập key từ Google AI Studio."
    );
  }

  const todayStr = fmtDateVN(new Date());
  const systemInstruction = [
    "Bạn là JPT AI Agent — trợ lý điều hành nội bộ dành riêng cho Admin của hệ thống JPT Helpdesk (Công ty CP Công nghệ JProTech).",
    `Ngày hôm nay: ${todayStr}. Người đang hỏi: ${params.userName} (${params.userEmail}). Trang hiện tại: ${params.currentPath || "/dashboard"}.`,
    "Nguyên tắc bắt buộc:",
    "- Luôn trả lời bằng Tiếng Việt ngắn gọn, rõ ràng, chuyên nghiệp, đi thẳng vào số liệu.",
    "- BẮT BUỘC gọi các công cụ (tools) để lấy dữ liệu thật trước khi trả lời câu hỏi về Ticket, Dự án, Bảo trì, Hợp đồng, Khách hàng hoặc tải công việc nhân sự. Không bao giờ tự bịa số liệu.",
    "- Khi nhắc tới Ticket, Dự án hoặc Bảo trì có trường `link`, hãy định dạng thành markdown link gọn gàng như `[TK-20261215-001](/tickets/...)` hoặc `[HN-PJ-1116](/projects/...)` để Admin bấm mở trực tiếp.",
    "- Nếu kết quả trống, nói rõ không có bản ghi nào thỏa điều kiện.",
    "- Bạn chỉ có quyền đọc dữ liệu (Read-only), không tự ý sửa/xóa dữ liệu hệ thống.",
  ].join("\n");

  const recent = (params.messages || []).slice(-10);
  const contents: any[] = recent.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const configuredModel = (config.model || "auto").trim();
  const initialModels =
    configuredModel && configuredModel !== "auto"
      ? Array.from(new Set([configuredModel, ...FALLBACK_MODELS]))
      : [...FALLBACK_MODELS];

  // Build candidate list; if static models fail, dynamically discover models supported by this API key
  let modelsToTry = initialModels;
  let discoveredModelsLoaded = false;
  let activeModel = modelsToTry[0];
  const toolsUsed: string[] = [];

  for (let step = 0; step < 4; step++) {
    let response: { ok: boolean; status: number; data: any } | null = null;
    let lastErrorMessage = "";

    const tryModelList = async (candidates: string[]) => {
      for (const candidateModel of candidates) {
        const attempt = await callGeminiOnce({
          apiKey: config.geminiApiKey,
          model: candidateModel,
          systemInstruction,
          contents,
        });

        if (attempt.ok) {
          response = attempt;
          activeModel = candidateModel;
          return true;
        }

        const apiMsg = attempt.data?.error?.message || `HTTP ${attempt.status}`;
        lastErrorMessage = apiMsg;
        const msgLower = apiMsg.toLowerCase();

        // Stop immediately on invalid API key
        if (
          attempt.status === 401 ||
          attempt.status === 403 ||
          msgLower.includes("api key not valid") ||
          msgLower.includes("api_key_invalid")
        ) {
          return false;
        }

        // Try next model if model is deprecated/unavailable/not found/rate-limited/overloaded
        if (
          attempt.status === 400 ||
          attempt.status === 404 ||
          attempt.status === 429 ||
          attempt.status === 503 ||
          msgLower.includes("no longer available") ||
          msgLower.includes("not found") ||
          msgLower.includes("deprecated")
        ) {
          continue;
        }
        return false;
      }
      return false;
    };

    const succeeded = await tryModelList(step === 0 ? modelsToTry : [activeModel]);

    // If all static candidates failed on step 0, auto-discover live models from Google's ListModels API
    if (!succeeded && step === 0 && !discoveredModelsLoaded) {
      discoveredModelsLoaded = true;
      const liveModels = await listAvailableGeminiModels(config.geminiApiKey);
      const unseen = liveModels.filter((m) => !modelsToTry.includes(m));
      if (unseen.length > 0) {
        modelsToTry = [...modelsToTry, ...unseen];
        await tryModelList(unseen);
      }
    }

    if (!response || !(response as { ok: boolean }).ok) {
      if (
        lastErrorMessage.toLowerCase().includes("api key") ||
        lastErrorMessage.toLowerCase().includes("api_key_invalid")
      ) {
        throw new Error("Gemini API Key không hợp lệ. Vui lòng kiểm tra lại key trong mục Cài đặt AI.");
      }
      if (lastErrorMessage.toLowerCase().includes("quota") || lastErrorMessage.includes("429")) {
        throw new Error("Gói Gemini miễn phí vừa chạm giới hạn lượt/phút. Vui lòng đợi khoảng 30–60 giây rồi thử lại.");
      }
      throw new Error(`Lỗi kết nối Gemini API: ${lastErrorMessage}`);
    }

    const candidate = (response as { data: any }).data?.candidates?.[0];
    const parts: any[] = candidate?.content?.parts || [];
    const functionCalls = parts.filter((p) => p?.functionCall);

    if (functionCalls.length === 0) {
      const textReply = parts
        .map((p) => p?.text || "")
        .join("")
        .trim();
      return {
        reply: textReply || "Tôi chưa tổng hợp được câu trả lời. Anh vui lòng thử đặt câu hỏi cụ thể hơn.",
        toolsUsed: Array.from(new Set(toolsUsed)),
        modelUsed: activeModel,
      };
    }

    // Append model's tool call turn
    contents.push({
      role: "model",
      parts,
    });

    // Execute all requested read-only tools in parallel
    const toolResponseParts = await Promise.all(
      functionCalls.map(async (fc) => {
        const fnName = fc.functionCall.name;
        const fnArgs = fc.functionCall.args || {};
        toolsUsed.push(fnName);
        try {
          const result = await executeAgentTool(fnName, fnArgs);
          return {
            functionResponse: {
              name: fnName,
              response: { result },
            },
          };
        } catch (err: unknown) {
          return {
            functionResponse: {
              name: fnName,
              response: {
                error: err instanceof Error ? err.message : "Tool execution failed",
              },
            },
          };
        }
      })
    );

    contents.push({
      role: "user",
      parts: toolResponseParts,
    });
  }

  return {
    reply: "Yêu cầu cần quá nhiều bước tra cứu. Anh vui lòng thu hẹp phạm vi câu hỏi (VD: nêu rõ tên khách hàng, dự án hoặc phòng ban).",
    toolsUsed: Array.from(new Set(toolsUsed)),
    modelUsed: activeModel,
  };
}
