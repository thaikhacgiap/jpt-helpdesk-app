import { supabase } from "./supabase";
import { invalidateCache, withCache } from "./cache";
import { UserSession } from "./auth-operations";
import { NhanSu } from "./nhan-su-operations";
import {
  fetchProjects,
  fromDbProject,
  Project,
  ProjectTask,
  saveProjectToSupabase,
} from "./project-operations";
import { addTicketUpdate, getDefaultSlaDuration, safeTicketUpdate } from "./ticket-operations";

export type MyWorkAlertLevel = "none" | "yellow" | "orange" | "red";

export const MY_WORK_UPDATED_EVENT = "jpt:mywork-updated";
export const MY_WORK_FILTER_EVENT = "jpt:mywork-filter";

export function notifyMyWorkUpdated() {
  invalidateCache("mywork");
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(MY_WORK_UPDATED_EVENT));
  }
}

export interface MyWorkAlertSummary {
  green: number; // Tổng các task đang thực hiện (chưa hoàn thành)
  yellow: number; // Tổng các task đến hạn nhưng vẫn ở trạng thái chưa thực hiện
  orange: number; // Tổng các task hết hạn chưa update trong vòng 48h (<= 48h)
  red: number; // Tổng các task hết hạn quá 48h chưa update (> 48h)
  breakdown: {
    tickets: { total: number; yellow: number; orange: number; red: number };
    maintenance: { total: number; yellow: number; orange: number; red: number };
    projects: { total: number; yellow: number; orange: number; red: number };
  };
}

export interface MyWorkTicketItem {
  id: string;
  ticketId: string;
  title: string;
  customerName: string;
  customerCode?: string;
  priority: string;
  sla: string;
  slaDeadline?: string;
  status: string;
  progressStep: string;
  assigned: string;
  following: string;
  startTime?: string;
  createdAt?: string;
  lastUpdatedAt?: string;
  durationMs: number;
  durationLabel: string;
  hoursSinceUpdate: number;
  isStale48h: boolean;
  isCompleted: boolean;
  isOverdue: boolean;
  alertLevel: MyWorkAlertLevel;
  overdueHours: number;
  href: string;
}

export interface MyWorkMaintenanceParentMeta {
  taskId: string;
  title: string;
  assignees: string[];
  assigneeDisplay?: string;
  startDate: string;
  endDate: string;
  status: string;
  progress: number;
  notes: string;
  updatedAt?: string;
  isCompleted: boolean;
  isOverdue: boolean;
  alertLevel: MyWorkAlertLevel;
  overdueHours: number;
  orderIndex?: number;
}

export interface MyWorkMaintenanceTaskItem {
  key: string; // unique composite key
  planDbId: string;
  planCode: string;
  planTitle: string;
  customerName: string;
  customerCode?: string;
  cycleNum: string;
  totalCycles: number;
  taskListName?: string;
  isPlanLevel: boolean; // true if whole plan assigned (no specific subtask)
  taskId?: string;
  parentTaskId?: string;
  parentTaskName?: string;
  parentTask?: MyWorkMaintenanceParentMeta;
  orderIndex?: number;
  title: string;
  assignees: string[];
  startDate: string;
  endDate: string;
  status: string; // "Chưa thực hiện" | "Đang thực hiện" | "Hoàn thành" | "Todo" | "In Progress" | "Completed"
  progress: number;
  notes: string;
  updatedAt?: string;
  isCompleted: boolean;
  isOverdue: boolean;
  alertLevel: MyWorkAlertLevel;
  overdueHours: number;
  href: string;
  rawRemark?: unknown;
}

export interface MyWorkProjectTaskItem {
  key: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  projectCustomer: string;
  projectCustomerCode?: string;
  projectManager: string;
  projectStatus: string;
  planId: string; // "main" or subPlan.id
  planName: string;
  isProjectManagerOnly: boolean; // true if user is PM of project with no assigned tasks
  taskId?: string;
  taskIndex?: string;
  title: string;
  assignee: string;
  startDate: string;
  endDate: string;
  actualStartDate: string;
  actualEndDate: string;
  status: ProjectTask["status"];
  progress: number;
  notes: string;
  updatedAt?: string;
  isCompleted: boolean;
  isOverdue: boolean;
  alertLevel: MyWorkAlertLevel;
  overdueHours: number;
  href: string;
}

export interface MyWorkBundle {
  tickets: MyWorkTicketItem[];
  maintenanceTasks: MyWorkMaintenanceTaskItem[];
  projectTasks: MyWorkProjectTaskItem[];
  managedProjects: Project[];
}

export interface TeamWorkMeta {
  teamNames: string[];
  matchedMembers: string[];
  assigneeDisplay: string;
}

export type TeamWorkTicketItem = MyWorkTicketItem & TeamWorkMeta;
export type TeamWorkMaintenanceTaskItem = MyWorkMaintenanceTaskItem & TeamWorkMeta;
export type TeamWorkProjectTaskItem = MyWorkProjectTaskItem & TeamWorkMeta;

export interface TeamWorkBundle {
  tickets: TeamWorkTicketItem[];
  maintenanceTasks: TeamWorkMaintenanceTaskItem[];
  projectTasks: TeamWorkProjectTaskItem[];
  teams: Array<{ name: string; memberCount: number }>;
}

export const UNASSIGNED_TEAM_LABEL = "Chưa phân team";

export function isExecutiveUser(
  user: Pick<UserSession, "role" | "roleLabel" | "department" | "email" | "name"> | null | undefined,
  nhanSuList: NhanSu[] = []
): boolean {
  if (!user) return false;
  if (user.role === "Admin") return true;
  const roleLabelNorm = normalizeToken(user.roleLabel);
  const deptNorm = normalizeToken(user.department);
  if (roleLabelNorm.includes("ban giam doc") || deptNorm.includes("ban giam doc")) {
    return true;
  }
  const emailLower = (user.email || "").toLowerCase().trim();
  const ns = nhanSuList.find(
    (n) =>
      (emailLower && (n.email || "").toLowerCase().trim() === emailLower) ||
      (user.name && normalizeToken(n.ten_nhan_su) === normalizeToken(user.name))
  );
  if (ns) {
    const nsDept = normalizeToken(ns.bo_phan);
    const nsTitle = normalizeToken(ns.chuc_vu);
    if (nsDept.includes("ban giam doc") || nsTitle.includes("giam doc")) {
      return true;
    }
  }
  return false;
}

export function resolveUserTeam(
  user: Pick<UserSession, "email" | "name" | "department"> | null | undefined,
  nhanSuList: NhanSu[] = []
): string {
  if (!user) return "";
  const emailLower = (user.email || "").toLowerCase().trim();
  const ns = nhanSuList.find(
    (n) =>
      (emailLower && (n.email || "").toLowerCase().trim() === emailLower) ||
      (user.name && normalizeToken(n.ten_nhan_su) === normalizeToken(user.name))
  );
  if (ns?.bo_phan && ns.bo_phan.trim()) {
    return ns.bo_phan.trim();
  }
  return (user.department || "").trim();
}

function normalizeToken(raw?: string | null): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function addVietnameseNameVariants(fullName: string | undefined | null, add: (v?: string | null) => void) {
  const norm = normalizeToken(fullName);
  if (!norm) return;
  add(norm);
  const words = norm.split(" ").filter(Boolean);
  if (words.length >= 2) {
    const given = words[words.length - 1];
    const family = words[0];
    const prefixInitials = words.slice(0, -1).map((w) => w[0]).join("");
    // Standard Vietnamese corporate handles: e.g. "Hoàng Minh Tuấn" -> "tuan.hm", "hm.tuan", "tuan.hoang"
    add(`${given}.${prefixInitials}`);
    add(`${prefixInitials}.${given}`);
    add(`${given}.${family}`);
    add(`${family}.${given}`);
    if (words.length >= 3) {
      // Also last 2 words handle e.g. "Nguyễn Năng Thành Trung" -> "trung.nnt", "trung.nt"
      const shortInitials = `${words[0][0]}${words[words.length - 2][0]}`;
      add(`${given}.${shortInitials}`);
    }
  }
}

export function buildIdentityTokens(
  target: { name?: string; email?: string; maNhanSu?: string },
  nhanSuList: NhanSu[] = []
): Set<string> {
  const tokens = new Set<string>();
  const add = (val?: string | null) => {
    const norm = normalizeToken(val);
    if (!norm) return;
    tokens.add(norm);
    // Strip common prefixes e.g. "jpt tuan.hm" -> "tuan.hm"
    if (norm.startsWith("jpt ")) {
      tokens.add(norm.slice(4).trim());
    }
  };

  addVietnameseNameVariants(target.name, add);
  add(target.maNhanSu);

  const email = (target.email || "").toLowerCase().trim();
  if (email) {
    tokens.add(email);
    const localPart = email.split("@")[0];
    if (localPart) {
      add(localPart);
      if (localPart.includes(".")) {
        const parts = localPart.split(".").filter(Boolean);
        if (parts.length === 2) {
          add(`${parts[1]}.${parts[0]}`);
        }
      }
    }
  }

  // Cross-enrich from nhan_su table by email or name
  const matchNs = nhanSuList.find((ns) => {
    const nsEmail = (ns.email || "").toLowerCase().trim();
    const nsName = normalizeToken(ns.ten_nhan_su);
    return (email && nsEmail === email) || (target.name && nsName === normalizeToken(target.name));
  });

  if (matchNs) {
    addVietnameseNameVariants(matchNs.ten_nhan_su, add);
    add(matchNs.ma_nhan_su);
    if (matchNs.email) {
      const nsEmail = matchNs.email.toLowerCase().trim();
      tokens.add(nsEmail);
      const lp = nsEmail.split("@")[0];
      if (lp) {
        add(lp);
        if (lp.includes(".")) {
          const parts = lp.split(".").filter(Boolean);
          if (parts.length === 2) add(`${parts[1]}.${parts[0]}`);
        }
      }
    }
  }

  return tokens;
}

export function matchesAssigneeString(
  rawAssignee: string | string[] | null | undefined,
  tokens: Set<string>
): boolean {
  if (!rawAssignee || tokens.size === 0) return false;
  const list = Array.isArray(rawAssignee)
    ? rawAssignee
    : String(rawAssignee).split(/[,;\n/&+]+/);

  for (const item of list) {
    const norm = normalizeToken(item);
    if (!norm) continue;
    if (tokens.has(norm)) return true;
    const stripped = norm.replace(/^(jpt|mr\.?|ms\.?|mrs\.?)\s+/i, "").trim();
    if (stripped && tokens.has(stripped)) return true;
  }
  return false;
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

function normalizeTaskStatusFlag(status?: string, progress?: number): boolean {
  const s = normalizeToken(status);
  if (typeof progress === "number" && progress >= 100) return true;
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

function normalizeMaintProgress(task: any): number {
  let p = task?.progress !== undefined ? Number(task.progress) : undefined;
  if (p !== undefined && !isNaN(p)) {
    if (p > 0 && p <= 1 && !normalizeTaskStatusFlag(task?.status)) return Math.round(p * 100);
    return Math.max(0, Math.min(100, Math.round(p)));
  }
  if (normalizeTaskStatusFlag(task?.status)) return 100;
  const s = normalizeToken(task?.status);
  if (s.includes("dang") || s.includes("in progress")) return 50;
  return 0;
}

function parseSlaDurationMs(slaTime?: string | null): number | null {
  if (!slaTime) return null;
  const s = String(slaTime).trim().toLowerCase();
  const hMatch = s.match(/(\d+(?:\.\d+)?)\s*h/);
  if (hMatch) return parseFloat(hMatch[1]) * 3600000;
  const dMatch = s.match(/(\d+(?:\.\d+)?)\s*(d|ngay|ngày)/);
  if (dMatch) return parseFloat(dMatch[1]) * 86400000;
  const mMatch = s.match(/(\d+(?:\.\d+)?)\s*m/);
  if (mMatch) return parseFloat(mMatch[1]) * 60000;
  return null;
}

function formatDurationVN(ms: number): string {
  if (!ms || ms < 0) return "0 phút";
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `${days} ngày ${hours} giờ` : `${days} ngày`;
  if (hours > 0) return minutes > 0 ? `${hours} giờ ${minutes} phút` : `${hours} giờ`;
  return `${Math.max(1, minutes)} phút`;
}

function isTaskNotStarted(status?: string, progress?: number): boolean {
  if (typeof progress === "number" && progress > 0) return false;
  const s = normalizeToken(status);
  if (!s) return true;
  if (
    s.includes("dang lam") ||
    s.includes("dang thuc hien") ||
    s.includes("in progress") ||
    s.includes("dang trien khai") ||
    s.includes("hoan thanh") ||
    s === "completed" ||
    s === "closed" ||
    s === "done" ||
    s === "resolved"
  ) {
    return false;
  }
  return (
    s === "todo" ||
    s === "new" ||
    s === "open" ||
    s === "pending" ||
    s.includes("chua") ||
    s.includes("ke hoach") ||
    s.includes("chuan bi")
  );
}

function computeDueTaskAlert(
  isCompleted: boolean,
  startDate: Date | null,
  dueDate: Date | null,
  status: string | undefined,
  progress: number | undefined,
  updatedAtRaw: string | undefined | null,
  nowMs: number
): { isOverdue: boolean; alertLevel: MyWorkAlertLevel; overdueHours: number } {
  if (isCompleted) {
    return { isOverdue: false, alertLevel: "none", overdueHours: 0 };
  }

  const nowDate = new Date(nowMs);
  const todayMidnight = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate()
  ).getTime();

  // 1. Check overdue (past dueDate 23:59:59)
  if (dueDate) {
    const dueEndMs = new Date(
      dueDate.getFullYear(),
      dueDate.getMonth(),
      dueDate.getDate(),
      23,
      59,
      59,
      999
    ).getTime();

    if (dueEndMs < nowMs) {
      const parsedUpdatedMs = updatedAtRaw ? new Date(updatedAtRaw).getTime() : 0;
      const lastUpdateMs = !isNaN(parsedUpdatedMs) && parsedUpdatedMs > 0 ? parsedUpdatedMs : 0;
      // Measure un-updated elapsed time since expiry (or since last update if updated after expiry)
      const refMs = Math.max(dueEndMs, lastUpdateMs);
      const overdueHours = Math.max(0, Math.floor((nowMs - refMs) / 3600000));
      const alertLevel: MyWorkAlertLevel = nowMs - refMs > 48 * 3600000 ? "red" : "orange";
      return { isOverdue: true, alertLevel, overdueHours };
    }
  }

  // 2. Check due / started window but still NOT STARTED -> Yellow
  if (isTaskNotStarted(status, progress)) {
    const startReached = !!startDate && startDate.getTime() <= todayMidnight;
    const dueToday = !!dueDate && dueDate.getTime() <= todayMidnight;
    if (startReached || dueToday) {
      return { isOverdue: false, alertLevel: "yellow", overdueHours: 0 };
    }
  }

  return { isOverdue: false, alertLevel: "none", overdueHours: 0 };
}

export function computeMyWorkAlerts(bundle: MyWorkBundle): MyWorkAlertSummary {
  const activeTickets = bundle.tickets.filter((t) => !t.isCompleted);
  const activeMaint = bundle.maintenanceTasks.filter((m) => !m.isCompleted);
  const activeProj = bundle.projectTasks.filter((p) => !p.isCompleted);

  const tkYellow = activeTickets.filter((t) => t.alertLevel === "yellow").length;
  const tkOrange = activeTickets.filter((t) => t.alertLevel === "orange").length;
  const tkRed = activeTickets.filter((t) => t.alertLevel === "red").length;

  const mtYellow = activeMaint.filter((m) => m.alertLevel === "yellow").length;
  const mtOrange = activeMaint.filter((m) => m.alertLevel === "orange").length;
  const mtRed = activeMaint.filter((m) => m.alertLevel === "red").length;

  const pjYellow = activeProj.filter((p) => p.alertLevel === "yellow").length;
  const pjOrange = activeProj.filter((p) => p.alertLevel === "orange").length;
  const pjRed = activeProj.filter((p) => p.alertLevel === "red").length;

  return {
    green: activeTickets.length + activeMaint.length + activeProj.length,
    yellow: tkYellow + mtYellow + pjYellow,
    orange: tkOrange + mtOrange + pjOrange,
    red: tkRed + mtRed + pjRed,
    breakdown: {
      tickets: { total: activeTickets.length, yellow: tkYellow, orange: tkOrange, red: tkRed },
      maintenance: { total: activeMaint.length, yellow: mtYellow, orange: mtOrange, red: mtRed },
      projects: { total: activeProj.length, yellow: pjYellow, orange: pjOrange, red: pjRed },
    },
  };
}

interface CustomerCodeRow {
  id: string;
  code?: string | null;
  name?: string | null;
  ten_tieng_anh?: string | null;
}

interface RawWorkSources {
  ticketRows: any[];
  latestUpdateMap: Map<string, number>;
  projects: Project[];
  customerRows: CustomerCodeRow[];
}

function buildCustomerCodeResolver(customerRows: CustomerCodeRow[]) {
  const byId = new Map<string, string>();
  const byNameNorm = new Map<string, string>();
  (customerRows || []).forEach((c) => {
    const code = (c.code || "").trim();
    if (!code) return;
    if (c.id) byId.set(c.id, code);
    const n1 = normalizeToken(c.name);
    if (n1) byNameNorm.set(n1, code);
    const n2 = normalizeToken(c.ten_tieng_anh);
    if (n2) byNameNorm.set(n2, code);
    const n3 = normalizeToken(code);
    if (n3) byNameNorm.set(n3, code);
  });

  return (opts: { id?: string | null; name?: string | null; directCode?: string | null }): string => {
    const direct = (opts.directCode || "").trim();
    if (direct) return direct;
    if (opts.id && byId.has(opts.id)) return byId.get(opts.id)!;
    const norm = normalizeToken(opts.name);
    if (norm && byNameNorm.has(norm)) return byNameNorm.get(norm)!;
    return "";
  };
}

async function fetchWorkRawSources(forceRefresh = false): Promise<RawWorkSources> {
  return withCache<RawWorkSources>(
    "mywork:raw_sources",
    async () => {
      const fetchAllTicketsSafe = async () => {
        const { data, error } = await supabase
          .from("tickets")
          .select("*, customer:customers(id, code, name)")
          .order("created_at", { ascending: false });

        if (!error && data) return data;

        console.warn("[MyWork] Fallback fetching tickets without customer join:", error?.message);
        const fallback = await supabase
          .from("tickets")
          .select("*")
          .order("created_at", { ascending: false });
        if (fallback.error) {
          console.error("[MyWork] Error fetching tickets:", fallback.error.message);
          return [];
        }
        return fallback.data || [];
      };

      const fetchLatestTicketUpdates = async (): Promise<Map<string, number>> => {
        const latestMap = new Map<string, number>();
        try {
          const { data, error } = await supabase
            .from("ticket_updates")
            .select("ticket_id, created_at")
            .order("created_at", { ascending: false });
          if (!error && Array.isArray(data)) {
            data.forEach((u: { ticket_id?: string; created_at?: string }) => {
              if (!u.ticket_id || !u.created_at) return;
              const ms = new Date(u.created_at).getTime();
              if (isNaN(ms)) return;
              const prev = latestMap.get(u.ticket_id);
              if (!prev || ms > prev) {
                latestMap.set(u.ticket_id, ms);
              }
            });
          }
        } catch {
          // Ignore if table unavailable
        }
        return latestMap;
      };

      const fetchAllProjectsDirect = async (): Promise<Project[]> => {
        try {
          const { data, error } = await supabase
            .from("projects")
            .select("*")
            .order("created_at", { ascending: false });
          if (!error && Array.isArray(data)) {
            return data.map(fromDbProject);
          }
          console.warn("[MyWork] Direct projects query warning, falling back:", error?.message);
        } catch (err) {
          console.warn("[MyWork] Direct projects query exception:", err);
        }
        return fetchProjects(true);
      };

      const fetchCustomerCodes = async (): Promise<CustomerCodeRow[]> => {
        try {
          const { data, error } = await supabase
            .from("customers")
            .select("id, code, name, ten_tieng_anh");
          if (!error && Array.isArray(data)) return data as CustomerCodeRow[];
        } catch {
          // Ignore lookup failures
        }
        return [];
      };

      const [ticketRows, latestUpdateMap, projects, customerRows] = await Promise.all([
        fetchAllTicketsSafe(),
        fetchLatestTicketUpdates(),
        fetchAllProjectsDirect(),
        fetchCustomerCodes(),
      ]);

      return { ticketRows, latestUpdateMap, projects, customerRows };
    },
    120,
    forceRefresh
  );
}

export async function fetchMyWorkBundle(
  targetUser: Pick<UserSession, "name" | "email"> & { maNhanSu?: string },
  nhanSuList: NhanSu[] = [],
  forceRefresh = false
): Promise<MyWorkBundle> {
  const cacheIdentity = (
    targetUser.email ||
    targetUser.name ||
    targetUser.maNhanSu ||
    "unknown"
  )
    .toLowerCase()
    .trim();

  return withCache(
    `mywork:${cacheIdentity}`,
    () => fetchMyWorkBundleUncached(targetUser, nhanSuList, forceRefresh),
    120,
    forceRefresh
  );
}

async function fetchMyWorkBundleUncached(
  targetUser: Pick<UserSession, "name" | "email"> & { maNhanSu?: string },
  nhanSuList: NhanSu[] = [],
  forceRefresh = false
): Promise<MyWorkBundle> {
  const tokens = buildIdentityTokens(targetUser, nhanSuList);
  const nowMs = Date.now();
  const { ticketRows, latestUpdateMap, projects, customerRows } = await fetchWorkRawSources(forceRefresh);
  const resolveCustomerCode = buildCustomerCodeResolver(customerRows);

  const tickets: MyWorkTicketItem[] = [];
  const maintenanceTasks: MyWorkMaintenanceTaskItem[] = [];

  (ticketRows || []).forEach((row: any) => {
    const tCode = String(row.ticket_id || "").trim();
    const upperCode = tCode.toUpperCase();
    const customerName = row.customer?.name || row.customer_name || "—";
    const customerCode = resolveCustomerCode({
      id: row.customer_id || row.customer?.id,
      name: customerName,
      directCode: row.customer?.code,
    });

    const isMaintenance =
      String(row.tt_type || "").toLowerCase() === "maintenance" || upperCode.startsWith("BTR-");

    if (isMaintenance) {
      const totalCycles = parseInt(row.hold_time, 10) || 1;
      let parsed: any = {};
      if (row.remark) {
        try {
          parsed = typeof row.remark === "string" ? JSON.parse(row.remark) : row.remark;
        } catch {
          parsed = {};
        }
      }

      const cycleMeta = parsed?.cycleMeta || {};
      const taskListsObj: Record<string, Array<{ id: string; name: string; tasks: any[] }>> =
        parsed?.taskLists && typeof parsed.taskLists === "object" ? parsed.taskLists : {};
      let legacyTasksObj: Record<string, any[]> =
        parsed?.tasks && typeof parsed.tasks === "object" ? parsed.tasks : {};
      // Support oldest legacy remark where root object is directly keyed by cycle number
      if (
        Object.keys(taskListsObj).length === 0 &&
        Object.keys(legacyTasksObj).length === 0 &&
        parsed &&
        typeof parsed === "object" &&
        !parsed.config &&
        !parsed.cycleMeta
      ) {
        legacyTasksObj = parsed;
      }

      let matchedAnySubTask = false;

      const cycleKeys = new Set<string>([
        ...Object.keys(taskListsObj),
        ...Object.keys(legacyTasksObj),
      ]);

      cycleKeys.forEach((cKey) => {
        const lists = Array.isArray(taskListsObj[cKey])
          ? taskListsObj[cKey]
          : Array.isArray(legacyTasksObj[cKey])
          ? [{ id: "default", name: "Danh sách công việc", tasks: legacyTasksObj[cKey] }]
          : [];

        lists.forEach((tl) => {
          const tasksArr = Array.isArray(tl.tasks) ? tl.tasks : [];
          const taskById = new Map<string, any>();
          const orderById = new Map<string, number>();
          tasksArr.forEach((tk, idx) => {
            if (tk?.id) {
              taskById.set(tk.id, tk);
              orderById.set(tk.id, typeof tk.orderIndex === "number" ? tk.orderIndex : idx);
            }
          });

          const buildParentMeta = (parentId?: string | null): MyWorkMaintenanceParentMeta | undefined => {
            if (!parentId) return undefined;
            const ptk = taskById.get(parentId);
            if (!ptk) return undefined;
            const pAssignees: string[] = Array.isArray(ptk.assignees)
              ? ptk.assignees.map((s: any) => String(s || "").trim()).filter(Boolean)
              : typeof ptk.assignees === "string" && ptk.assignees.trim()
              ? ptk.assignees.split(/[,;/]+/).map((s: string) => s.trim()).filter(Boolean)
              : [];
            const pProg = normalizeMaintProgress(ptk);
            const pCompleted = normalizeTaskStatusFlag(ptk.status, pProg);
            const pStartObj = parseDateSafe(ptk.startDate || cycleMeta?.[cKey]?.startDate);
            const pDueObj = parseDateSafe(ptk.endDate || cycleMeta?.[cKey]?.endDate);
            const pStatusStr =
              ptk.status || (pCompleted ? "Hoàn thành" : pProg > 0 ? "Đang thực hiện" : "Chưa thực hiện");
            const pAlert = computeDueTaskAlert(
              pCompleted,
              pStartObj,
              pDueObj,
              pStatusStr,
              pProg,
              ptk.updatedAt,
              nowMs
            );
            return {
              taskId: ptk.id,
              title: ptk.name || "(Chưa đặt tên task)",
              assignees: pAssignees,
              assigneeDisplay: pAssignees.join(", ") || "—",
              startDate: ptk.startDate || cycleMeta?.[cKey]?.startDate || "",
              endDate: ptk.endDate || cycleMeta?.[cKey]?.endDate || "",
              status: pStatusStr,
              progress: pProg,
              notes: ptk.notes || "",
              updatedAt: ptk.updatedAt || undefined,
              isCompleted: pCompleted,
              isOverdue: pAlert.isOverdue,
              alertLevel: pAlert.alertLevel,
              overdueHours: pAlert.overdueHours,
              orderIndex: orderById.get(ptk.id),
            };
          };

          tasksArr.forEach((tk, idx) => {
            if (!tk) return;
            const assigneesArr: string[] = Array.isArray(tk.assignees)
              ? tk.assignees
              : typeof tk.assignees === "string" && tk.assignees.trim()
              ? tk.assignees.split(/[,;/]+/).map((s: string) => s.trim())
              : [];

            if (!matchesAssigneeString(assigneesArr, tokens)) return;

            matchedAnySubTask = true;
            const prog = normalizeMaintProgress(tk);
            const isCompleted = normalizeTaskStatusFlag(tk.status, prog);
            const startDateObj = parseDateSafe(tk.startDate || cycleMeta?.[cKey]?.startDate);
            const dueDate = parseDateSafe(tk.endDate || cycleMeta?.[cKey]?.endDate);
            const taskStatusStr =
              tk.status || (isCompleted ? "Hoàn thành" : prog > 0 ? "Đang thực hiện" : "Chưa thực hiện");
            const dueAlert = computeDueTaskAlert(
              isCompleted,
              startDateObj,
              dueDate,
              taskStatusStr,
              prog,
              tk.updatedAt,
              nowMs
            );
            const parentMeta = buildParentMeta(tk.parentId);

            maintenanceTasks.push({
              key: `mt-${row.id}-c${cKey}-${tk.id}`,
              planDbId: row.id,
              planCode: tCode || "BTR",
              planTitle: row.title || "Kế hoạch bảo trì",
              customerName,
              customerCode: customerCode || undefined,
              cycleNum: cKey,
              totalCycles,
              taskListName: tl.name,
              isPlanLevel: false,
              taskId: tk.id,
              parentTaskId: tk.parentId || undefined,
              parentTaskName: parentMeta?.title,
              parentTask: parentMeta,
              orderIndex: typeof tk.orderIndex === "number" ? tk.orderIndex : idx,
              title: tk.name || "(Chưa đặt tên task)",
              assignees: assigneesArr,
              startDate: tk.startDate || cycleMeta?.[cKey]?.startDate || "",
              endDate: tk.endDate || cycleMeta?.[cKey]?.endDate || "",
              status: tk.status || (isCompleted ? "Hoàn thành" : prog > 0 ? "Đang thực hiện" : "Chưa thực hiện"),
              progress: prog,
              notes: tk.notes || "",
              updatedAt: tk.updatedAt || undefined,
              isCompleted,
              isOverdue: dueAlert.isOverdue,
              alertLevel: dueAlert.alertLevel,
              overdueHours: dueAlert.overdueHours,
              href: `/maintenance/${row.id}`,
              rawRemark: row.remark,
            });
          });
        });
      });

      // Also include the maintenance plan itself if the plan is directly assigned to the user
      if (!matchedAnySubTask && matchesAssigneeString(row.assigned, tokens)) {
        const activeCycleKey = "1";
        const cStatus = cycleMeta?.[activeCycleKey]?.status || row.tt_status || "Đang kế hoạch";
        const isCompleted = normalizeTaskStatusFlag(cStatus);
        const startStr = cycleMeta?.[activeCycleKey]?.startDate || parsed?.config?.startDate || "";
        const endStr = cycleMeta?.[activeCycleKey]?.endDate || "";
        const startDateObj = parseDateSafe(startStr);
        const dueDate = parseDateSafe(endStr || startStr);
        const dueAlert = computeDueTaskAlert(
          isCompleted,
          startDateObj,
          dueDate,
          cStatus,
          isCompleted ? 100 : 0,
          cycleMeta?.[activeCycleKey]?.updatedAt || row.updated_at,
          nowMs
        );

        maintenanceTasks.push({
          key: `mt-plan-${row.id}`,
          planDbId: row.id,
          planCode: tCode || "BTR",
          planTitle: row.title || "Kế hoạch bảo trì",
          customerName,
          customerCode: customerCode || undefined,
          cycleNum: activeCycleKey,
          totalCycles,
          isPlanLevel: true,
          title: row.title || "Kế hoạch bảo trì",
          assignees: String(row.assigned || "")
            .split(/[,;/]+/)
            .map((s) => s.trim())
            .filter(Boolean),
          startDate: startStr,
          endDate: endStr,
          status: cStatus,
          progress: isCompleted ? 100 : 0,
          notes: "",
          updatedAt: cycleMeta?.[activeCycleKey]?.updatedAt || row.updated_at || undefined,
          isCompleted,
          isOverdue: dueAlert.isOverdue,
          alertLevel: dueAlert.alertLevel,
          overdueHours: dueAlert.overdueHours,
          href: `/maintenance/${row.id}`,
          rawRemark: row.remark,
        });
      }
      return;
    }

    // Skip raw request rows (CR-, TH-, SR-, TR-) — only show support tickets (TK- or non-request tickets)
    const isRawRequest =
      upperCode.startsWith("CR-") ||
      upperCode.startsWith("TH-") ||
      upperCode.startsWith("SR-") ||
      upperCode.startsWith("TR-");
    if (isRawRequest) return;

    if (!matchesAssigneeString(row.assigned, tokens)) return;

    const statusStr = row.tt_status || "In progress";
    const isCompleted = normalizeTaskStatusFlag(statusStr);
    const slaStr = row.sla_time || getDefaultSlaDuration(row.priority) || "—";
    const slaStatusLower = String(row.sla_status || "").toLowerCase();

    // Calculate ticket Duration (from start_time/request_time/created_at to close/end or now)
    const startRefStr = row.start_time || row.request_time || row.created_at;
    const startMs = startRefStr ? new Date(startRefStr).getTime() : NaN;
    const endRefStr = isCompleted
      ? row.end_time || row.close_time || row.tt_close_time || row.updated_at
      : null;
    const endMs = endRefStr ? new Date(endRefStr).getTime() : nowMs;
    const durationMs =
      !isNaN(startMs) && !isNaN(endMs) ? Math.max(0, endMs - startMs) : 0;
    const durationLabel = !isNaN(startMs) ? formatDurationVN(durationMs) : "—";
    const durationHours = durationMs / 3600000;

    // Determine ticket expiration based on Duration vs SLA (and explicit SLA status)
    const slaDurationMs =
      parseSlaDurationMs(row.sla_time) ?? parseSlaDurationMs(getDefaultSlaDuration(row.priority));
    let isOverdue = false;
    let computedDeadlineIso: string | undefined = undefined;
    if (!isCompleted) {
      if (slaDurationMs && !isNaN(startMs)) {
        const dlMs = startMs + slaDurationMs;
        computedDeadlineIso = new Date(dlMs).toISOString();
      }
      if (
        slaStatusLower.includes("breach") ||
        slaStatusLower.includes("fail") ||
        slaStatusLower.includes("over") ||
        slaStatusLower.includes("vi phạm") ||
        slaStatusLower.includes("quá hạn")
      ) {
        isOverdue = true;
      } else if (slaDurationMs && durationMs > slaDurationMs) {
        isOverdue = true;
      }
    }

    // Calculate hours since last update (ticket_updates / updated_at / created_at)
    const latestExplicitUpdateMs = latestUpdateMap.get(row.id) || 0;
    const createdMs = row.created_at ? new Date(row.created_at).getTime() : 0;
    const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
    const hasExplicitUpdate =
      latestExplicitUpdateMs > 0 ||
      (updatedMs > 0 && createdMs > 0 && updatedMs - createdMs > 120000);

    const candidateMs = [latestExplicitUpdateMs, updatedMs, createdMs].filter(
      (v) => !isNaN(v) && v > 0
    );
    const lastActivityMs = candidateMs.length > 0 ? Math.max(...candidateMs) : nowMs;
    // For tickets without explicit updates yet, base elapsed time directly on Duration
    const unupdatedMs = hasExplicitUpdate
      ? Math.max(0, nowMs - lastActivityMs)
      : Math.max(durationMs, Math.max(0, nowMs - lastActivityMs));
    const hoursSinceUpdate = Math.max(0, Math.floor(unupdatedMs / 3600000));
    const isStale48h = !isCompleted && unupdatedMs >= 48 * 3600000;

    // Ticket 4-color indicator classification (based on Duration & 48h update window):
    // - Red: open & expired (duration > SLA or duration > 48h) AND un-updated > 48h
    // - Orange: open & expired (duration > SLA) AND un-updated <= 48h
    // - Yellow: open & NOT expired yet, but approaching SLA (>= 50% SLA or "Going to breach") AND not yet started/updated
    let alertLevel: MyWorkAlertLevel = "none";
    let overdueHours = 0;
    if (!isCompleted) {
      const isTicketExpired = isOverdue || durationHours > 48;
      if (isTicketExpired) {
        isOverdue = true;
        overdueHours = hoursSinceUpdate;
        alertLevel = unupdatedMs > 48 * 3600000 ? "red" : "orange";
      } else {
        const stNorm = normalizeToken(statusStr);
        const stepNorm = normalizeToken(row.progress);
        const isTicketNotStarted =
          stNorm === "pending" ||
          stNorm === "new" ||
          stNorm === "open" ||
          stNorm.includes("chua") ||
          (!hasExplicitUpdate && (!stepNorm || stepNorm === "create" || stepNorm === "—"));
        const isApproachingDue =
          slaStatusLower.includes("going") ||
          (slaDurationMs !== null && durationMs >= slaDurationMs * 0.5);
        if (isTicketNotStarted && isApproachingDue) {
          alertLevel = "yellow";
        }
      }
    }

    tickets.push({
      id: row.id,
      ticketId: tCode || row.id,
      title: row.title || "(Chưa có tiêu đề)",
      customerName,
      customerCode: customerCode || undefined,
      priority: row.priority || "—",
      sla: slaStr,
      slaDeadline: computedDeadlineIso,
      status: statusStr,
      progressStep: row.progress || "—",
      assigned: row.assigned || "",
      following: row.following || "",
      startTime: row.start_time || undefined,
      createdAt: row.created_at || undefined,
      lastUpdatedAt: new Date(lastActivityMs).toISOString(),
      durationMs,
      durationLabel,
      hoursSinceUpdate,
      isStale48h,
      isCompleted,
      isOverdue,
      alertLevel,
      overdueHours,
      href: `/tickets/${row.id}`,
    });
  });

  // Projects & assigned project tasks (across M-Plan and all S-Plans)
  const projectTasks: MyWorkProjectTaskItem[] = [];
  const managedProjects: Project[] = [];

  (projects || []).forEach((proj) => {
    const isPM = matchesAssigneeString(proj.manager, tokens);
    if (isPM) {
      managedProjects.push(proj);
    }

    const plansToScan: Array<{ id: string; name: string; tasks: ProjectTask[] }> = [
      { id: "main", name: proj.mainPlanName || "M-Plan", tasks: proj.plan || [] },
      ...(proj.subPlans || []).map((sp, idx) => ({
        id: sp.id,
        name: sp.name || `S-Plan ${idx + 1}`,
        tasks: sp.tasks || [],
      })),
    ];

    let matchedProjectTaskCount = 0;

    plansToScan.forEach((pl) => {
      pl.tasks.forEach((tk, idx) => {
        if (!tk) return;
        const rawAssignee =
          tk.assignee ||
          (Array.isArray((tk as any).assignees)
            ? (tk as any).assignees.join(", ")
            : (tk as any).assignees || "");
        if (!rawAssignee || !matchesAssigneeString(rawAssignee, tokens)) return;

        matchedProjectTaskCount++;
        let prog = tk.progress !== undefined ? Number(tk.progress) : tk.status === "Completed" ? 100 : 0;
        if (isNaN(prog)) prog = 0;
        if (tk.status === "Completed" && prog <= 1) prog = 100;
        if (prog > 0 && prog <= 1 && tk.status !== "Completed") prog = Math.round(prog * 100);
        prog = Math.max(0, Math.min(100, Math.round(prog)));

        const isCompleted = prog >= 100 || tk.status === "Completed";
        const startDateObj = parseDateSafe(tk.startDate || tk.actualStartDate);
        const dueDate = parseDateSafe(tk.endDate || tk.actualEndDate);
        const normalizedProjTaskStatus: ProjectTask["status"] = isCompleted
          ? "Completed"
          : prog > 0 || tk.status === "In Progress"
          ? "In Progress"
          : "Todo";
        const dueAlert = computeDueTaskAlert(
          isCompleted,
          startDateObj,
          dueDate,
          normalizedProjTaskStatus,
          prog,
          tk.updatedAt,
          nowMs
        );

        projectTasks.push({
          key: `proj-${proj.id}-${pl.id}-${tk.id || idx}`,
          projectId: proj.id,
          projectCode: proj.code,
          projectName: proj.name,
          projectCustomer: proj.customer || "—",
          projectCustomerCode: resolveCustomerCode({ id: proj.customerId, name: proj.customer }) || undefined,
          projectManager: proj.manager || "—",
          projectStatus: proj.status || "Đang triển khai",
          planId: pl.id,
          planName: pl.name,
          isProjectManagerOnly: false,
          taskId: tk.id,
          taskIndex: tk.taskIndex,
          title: tk.title || "(Chưa đặt tên công việc)",
          assignee: String(rawAssignee),
          startDate: tk.startDate || "",
          endDate: tk.endDate || "",
          actualStartDate: tk.actualStartDate || "",
          actualEndDate: tk.actualEndDate || "",
          status: isCompleted ? "Completed" : prog > 0 || tk.status === "In Progress" ? "In Progress" : "Todo",
          progress: prog,
          notes: tk.notes || "",
          updatedAt: tk.updatedAt || undefined,
          isCompleted,
          isOverdue: dueAlert.isOverdue,
          alertLevel: dueAlert.alertLevel,
          overdueHours: dueAlert.overdueHours,
          href: `/projects/${proj.id}?tab=plan`,
        });
      });
    });

    // If user is PM of this project and has no individual tasks in it, still list the project so they can track/jump to it
    if (isPM && matchedProjectTaskCount === 0) {
      const isCompleted = normalizeTaskStatusFlag(proj.status, proj.progress);
      const startDateObj = parseDateSafe(proj.startDate);
      const dueDate = parseDateSafe(proj.endDate);
      const dueAlert = computeDueTaskAlert(
        isCompleted,
        startDateObj,
        dueDate,
        proj.status,
        proj.progress,
        undefined,
        nowMs
      );

      projectTasks.push({
        key: `proj-pm-${proj.id}`,
        projectId: proj.id,
        projectCode: proj.code,
        projectName: proj.name,
        projectCustomer: proj.customer || "—",
        projectCustomerCode: resolveCustomerCode({ id: proj.customerId, name: proj.customer }) || undefined,
        projectManager: proj.manager || "—",
        projectStatus: proj.status || "Đang triển khai",
        planId: "main",
        planName: "Quản lý dự án (PM)",
        isProjectManagerOnly: true,
        title: `Quản lý dự án: ${proj.name}`,
        assignee: proj.manager || "",
        startDate: proj.startDate || "",
        endDate: proj.endDate || "",
        actualStartDate: "",
        actualEndDate: "",
        status: isCompleted ? "Completed" : (proj.progress || 0) > 0 ? "In Progress" : "Todo",
        progress: proj.progress || 0,
        notes: "",
        isCompleted,
        isOverdue: dueAlert.isOverdue,
        alertLevel: dueAlert.alertLevel,
        overdueHours: dueAlert.overdueHours,
        href: `/projects/${proj.id}`,
      });
    }
  });

  return {
    tickets,
    maintenanceTasks,
    projectTasks,
    managedProjects,
  };
}

/**
 * Quick-update a support Ticket status + optional troubleshooting update note.
 */
export async function quickUpdateMyTicket(params: {
  ticketDbId: string;
  ttStatus: string;
  updateNote?: string;
  updatedBy?: string;
}): Promise<{ success: boolean; error?: string }> {
  const { ticketDbId, ttStatus, updateNote, updatedBy } = params;
  const nowIso = new Date().toISOString();
  const isCompleted = normalizeTaskStatusFlag(ttStatus);

  const payload: Record<string, unknown> = {
    tt_status: ttStatus,
    updated_at: nowIso,
  };
  if (isCompleted) {
    payload.end_time = nowIso;
    payload.resolve_time = nowIso;
  }

  const { error } = await safeTicketUpdate(ticketDbId, payload);
  if (error) {
    return { success: false, error: error.message || "Không thể cập nhật Ticket." };
  }

  if (updateNote && updateNote.trim()) {
    await addTicketUpdate(ticketDbId, {
      updates: updateNote.trim(),
      ttStatus,
      updated_by: updatedBy,
    });
  }

  notifyMyWorkUpdated();
  return { success: true };
}

/**
 * Quick-update a Maintenance sub-task (or plan cycle) directly in Supabase tickets.remark JSON.
 */
export async function quickUpdateMyMaintenanceTask(params: {
  planDbId: string;
  cycleNum: string;
  taskId?: string;
  isPlanLevel: boolean;
  status: string;
  progress: number;
  startDate: string;
  endDate: string;
  notes: string;
}): Promise<{ success: boolean; error?: string }> {
  const { planDbId, cycleNum, taskId, isPlanLevel, status, progress, startDate, endDate, notes } = params;

  const { data: latestRow, error: fetchErr } = await supabase
    .from("tickets")
    .select("id, remark")
    .eq("id", planDbId)
    .maybeSingle();

  if (fetchErr || !latestRow) {
    return { success: false, error: "Không tìm thấy kế hoạch bảo trì trên máy chủ." };
  }

  let remarkObj: any = {};
  if (latestRow.remark) {
    try {
      remarkObj =
        typeof latestRow.remark === "string" ? JSON.parse(latestRow.remark) : latestRow.remark;
    } catch {
      remarkObj = {};
    }
  }

  const nowIso = new Date().toISOString();
  if (isPlanLevel || !taskId) {
    const cycleMeta = { ...(remarkObj.cycleMeta || {}) };
    const normalizedCycleStatus =
      status === "Hoàn thành" || progress >= 100
        ? "Hoàn thành"
        : status === "Đang thực hiện" || progress > 0
        ? "Đang thực hiện"
        : "Đang kế hoạch";
    cycleMeta[cycleNum] = {
      ...(cycleMeta[cycleNum] || {}),
      status: normalizedCycleStatus,
      startDate: startDate || cycleMeta[cycleNum]?.startDate || "",
      endDate: endDate || cycleMeta[cycleNum]?.endDate || "",
      updatedAt: nowIso,
    };
    remarkObj.cycleMeta = cycleMeta;
  } else {
    const patchTask = (t: any) => {
      if (!t || t.id !== taskId) return t;
      return {
        ...t,
        status,
        progress: Math.max(0, Math.min(100, Math.round(progress))),
        startDate,
        endDate,
        notes,
        updatedAt: nowIso,
      };
    };

    if (remarkObj.taskLists && Array.isArray(remarkObj.taskLists[cycleNum])) {
      remarkObj.taskLists[cycleNum] = remarkObj.taskLists[cycleNum].map((tl: any) => ({
        ...tl,
        tasks: Array.isArray(tl.tasks) ? tl.tasks.map(patchTask) : [],
      }));
      // Re-flatten tasks[cycleNum] to stay 100% consistent with MaintenanceDetailPage
      const flattened: any[] = [];
      remarkObj.taskLists[cycleNum].forEach((tl: any) => {
        if (Array.isArray(tl.tasks)) flattened.push(...tl.tasks);
      });
      remarkObj.tasks = { ...(remarkObj.tasks || {}), [cycleNum]: flattened };
    } else if (remarkObj.tasks && Array.isArray(remarkObj.tasks[cycleNum])) {
      remarkObj.tasks[cycleNum] = remarkObj.tasks[cycleNum].map(patchTask);
    }
  }

  const { error: updateErr } = await safeTicketUpdate(planDbId, {
    remark: JSON.stringify(remarkObj),
    updated_at: new Date().toISOString(),
  });

  if (updateErr) {
    return { success: false, error: updateErr.message || "Không thể lưu cập nhật bảo trì." };
  }

  invalidateCache("maintenance");
  invalidateCache("tickets");
  notifyMyWorkUpdated();
  return { success: true };
}

/**
 * Quick-update an assigned Project task directly in Supabase & local cache.
 */
export async function quickUpdateMyProjectTask(params: {
  projectId: string;
  planId: string;
  taskId: string;
  status: ProjectTask["status"];
  progress: number;
  actualStartDate: string;
  actualEndDate: string;
  notes: string;
}): Promise<{ success: boolean; error?: string }> {
  const { projectId, planId, taskId, status, progress, actualStartDate, actualEndDate, notes } = params;

  const { data: dbRow, error: fetchErr } = await supabase
    .from("projects")
    .select("*")
    .eq("id", projectId)
    .maybeSingle();

  if (fetchErr || !dbRow) {
    return { success: false, error: "Không tìm thấy dự án trên máy chủ." };
  }

  const project = fromDbProject(dbRow);
  const nowIso = new Date().toISOString();
  const patchList = (list: ProjectTask[]) =>
    list.map((t) =>
      t.id === taskId
        ? {
            ...t,
            status,
            progress: Math.max(0, Math.min(100, Math.round(progress))),
            actualStartDate,
            actualEndDate,
            notes,
            updatedAt: nowIso,
          }
        : t
    );

  if (planId === "main") {
    project.plan = patchList(project.plan || []);
    const nonHeader = project.plan.filter((t) => !t.isHeader && t.level !== "phase");
    if (nonHeader.length > 0) {
      project.progress = Math.round(
        nonHeader.reduce((sum, t) => sum + (Number(t.progress) || 0), 0) / nonHeader.length
      );
    }
  } else {
    project.subPlans = (project.subPlans || []).map((sp) =>
      sp.id === planId
        ? { ...sp, tasks: patchList(sp.tasks || []), updatedAt: new Date().toISOString() }
        : sp
    );
  }

  const res = await saveProjectToSupabase(project);
  if (!res.success) {
    return { success: false, error: res.error || "Không thể lưu cập nhật task dự án." };
  }

  invalidateCache("projects");
  notifyMyWorkUpdated();
  return { success: true };
}

/**
 * Fetch ALL tasks across the organization tagged by each assignee's team (bo_phan from nhan_su).
 * Reuses the shared 120s cached raw sources so /team-work incurs zero redundant Supabase queries.
 */
export async function fetchTeamWorkBundle(
  nhanSuList: NhanSu[] = [],
  forceRefresh = false
): Promise<TeamWorkBundle> {
  const { ticketRows, latestUpdateMap, projects, customerRows } = await fetchWorkRawSources(forceRefresh);
  const resolveCustomerCode = buildCustomerCodeResolver(customerRows);
  const nowMs = Date.now();

  // Build token -> staff member lookup for fast O(1) team/member resolution
  const tokenToStaff = new Map<string, NhanSu[]>();
  const teamMemberCount = new Map<string, number>();

  (nhanSuList || []).forEach((ns) => {
    const dept = (ns.bo_phan || "").trim();
    if (dept) {
      teamMemberCount.set(dept, (teamMemberCount.get(dept) || 0) + 1);
    }
    const staffTokens = buildIdentityTokens(
      { name: ns.ten_nhan_su, email: ns.email, maNhanSu: ns.ma_nhan_su },
      []
    );
    staffTokens.forEach((tok) => {
      const existing = tokenToStaff.get(tok);
      if (existing) {
        if (!existing.some((e) => e.id === ns.id)) existing.push(ns);
      } else {
        tokenToStaff.set(tok, [ns]);
      }
    });
  });

  const resolveAssigneeMeta = (rawAssignee: string | string[] | null | undefined): TeamWorkMeta => {
    const rawList = Array.isArray(rawAssignee)
      ? rawAssignee.map((s) => String(s || "").trim()).filter(Boolean)
      : String(rawAssignee || "")
          .split(/[,;\n/&+]+/)
          .map((s) => s.trim())
          .filter(Boolean);

    const matchedMembersSet = new Set<string>();
    const teamNamesSet = new Set<string>();

    rawList.forEach((entry) => {
      const norm = normalizeToken(entry);
      if (!norm) return;
      const stripped = norm.replace(/^(jpt|mr\.?|ms\.?|mrs\.?)\s+/i, "").trim();
      const hits = tokenToStaff.get(norm) || (stripped ? tokenToStaff.get(stripped) : undefined);
      if (hits && hits.length > 0) {
        hits.forEach((ns) => {
          if (ns.ten_nhan_su) matchedMembersSet.add(ns.ten_nhan_su.trim());
          const dept = (ns.bo_phan || "").trim();
          teamNamesSet.add(dept || UNASSIGNED_TEAM_LABEL);
        });
      }
    });

    if (teamNamesSet.size === 0) {
      teamNamesSet.add(UNASSIGNED_TEAM_LABEL);
    }

    const matchedMembers = Array.from(matchedMembersSet);
    const assigneeDisplay =
      matchedMembers.length > 0
        ? matchedMembers.join(", ")
        : rawList.length > 0
        ? rawList.join(", ")
        : "Chưa gán";

    return {
      teamNames: Array.from(teamNamesSet),
      matchedMembers,
      assigneeDisplay,
    };
  };

  const tickets: TeamWorkTicketItem[] = [];
  const maintenanceTasks: TeamWorkMaintenanceTaskItem[] = [];

  (ticketRows || []).forEach((row: any) => {
    const tCode = String(row.ticket_id || "").trim();
    const upperCode = tCode.toUpperCase();
    const customerName = row.customer?.name || row.customer_name || "—";
    const customerCode = resolveCustomerCode({
      id: row.customer_id || row.customer?.id,
      name: customerName,
      directCode: row.customer?.code,
    });

    const isMaintenance =
      String(row.tt_type || "").toLowerCase() === "maintenance" || upperCode.startsWith("BTR-");

    if (isMaintenance) {
      const totalCycles = parseInt(row.hold_time, 10) || 1;
      let parsed: any = {};
      if (row.remark) {
        try {
          parsed = typeof row.remark === "string" ? JSON.parse(row.remark) : row.remark;
        } catch {
          parsed = {};
        }
      }

      const cycleMeta = parsed?.cycleMeta || {};
      const taskListsObj: Record<string, Array<{ id: string; name: string; tasks: any[] }>> =
        parsed?.taskLists && typeof parsed.taskLists === "object" ? parsed.taskLists : {};
      let legacyTasksObj: Record<string, any[]> =
        parsed?.tasks && typeof parsed.tasks === "object" ? parsed.tasks : {};
      if (
        Object.keys(taskListsObj).length === 0 &&
        Object.keys(legacyTasksObj).length === 0 &&
        parsed &&
        typeof parsed === "object" &&
        !parsed.config &&
        !parsed.cycleMeta
      ) {
        legacyTasksObj = parsed;
      }

      let foundAnyAssignedSubTask = false;
      const cycleKeys = new Set<string>([
        ...Object.keys(taskListsObj),
        ...Object.keys(legacyTasksObj),
      ]);

      cycleKeys.forEach((cKey) => {
        const lists = Array.isArray(taskListsObj[cKey])
          ? taskListsObj[cKey]
          : Array.isArray(legacyTasksObj[cKey])
          ? [{ id: "default", name: "Danh sách công việc", tasks: legacyTasksObj[cKey] }]
          : [];

        lists.forEach((tl) => {
          const tasksArr = Array.isArray(tl.tasks) ? tl.tasks : [];
          const taskById = new Map<string, any>();
          const orderById = new Map<string, number>();
          tasksArr.forEach((tk, idx) => {
            if (tk?.id) {
              taskById.set(tk.id, tk);
              orderById.set(tk.id, typeof tk.orderIndex === "number" ? tk.orderIndex : idx);
            }
          });

          const buildParentMeta = (parentId?: string | null): MyWorkMaintenanceParentMeta | undefined => {
            if (!parentId) return undefined;
            const ptk = taskById.get(parentId);
            if (!ptk) return undefined;
            const pAssignees: string[] = Array.isArray(ptk.assignees)
              ? ptk.assignees.map((s: any) => String(s || "").trim()).filter(Boolean)
              : typeof ptk.assignees === "string" && ptk.assignees.trim()
              ? ptk.assignees.split(/[,;/]+/).map((s: string) => s.trim()).filter(Boolean)
              : [];
            const pMeta = pAssignees.length > 0 ? resolveAssigneeMeta(pAssignees) : null;
            const pProg = normalizeMaintProgress(ptk);
            const pCompleted = normalizeTaskStatusFlag(ptk.status, pProg);
            const pStartObj = parseDateSafe(ptk.startDate || cycleMeta?.[cKey]?.startDate);
            const pDueObj = parseDateSafe(ptk.endDate || cycleMeta?.[cKey]?.endDate);
            const pStatusStr =
              ptk.status ||
              (pCompleted ? "Hoàn thành" : pProg > 0 ? "Đang thực hiện" : "Chưa thực hiện");
            const pAlert = computeDueTaskAlert(
              pCompleted,
              pStartObj,
              pDueObj,
              pStatusStr,
              pProg,
              ptk.updatedAt,
              nowMs
            );
            return {
              taskId: ptk.id,
              title: ptk.name || "(Chưa đặt tên task)",
              assignees: pAssignees,
              assigneeDisplay: pMeta?.assigneeDisplay || "—",
              startDate: ptk.startDate || cycleMeta?.[cKey]?.startDate || "",
              endDate: ptk.endDate || cycleMeta?.[cKey]?.endDate || "",
              status: pStatusStr,
              progress: pProg,
              notes: ptk.notes || "",
              updatedAt: ptk.updatedAt || undefined,
              isCompleted: pCompleted,
              isOverdue: pAlert.isOverdue,
              alertLevel: pAlert.alertLevel,
              overdueHours: pAlert.overdueHours,
              orderIndex: orderById.get(ptk.id),
            };
          };

          tasksArr.forEach((tk, idx) => {
            if (!tk) return;
            const assigneesArr: string[] = Array.isArray(tk.assignees)
              ? tk.assignees.map((s: any) => String(s || "").trim()).filter(Boolean)
              : typeof tk.assignees === "string" && tk.assignees.trim()
              ? tk.assignees.split(/[,;/]+/).map((s: string) => s.trim()).filter(Boolean)
              : [];

            if (assigneesArr.length === 0) return;

            foundAnyAssignedSubTask = true;
            const meta = resolveAssigneeMeta(assigneesArr);
            const prog = normalizeMaintProgress(tk);
            const isCompleted = normalizeTaskStatusFlag(tk.status, prog);
            const startDateObj = parseDateSafe(tk.startDate || cycleMeta?.[cKey]?.startDate);
            const dueDate = parseDateSafe(tk.endDate || cycleMeta?.[cKey]?.endDate);
            const taskStatusStr =
              tk.status ||
              (isCompleted ? "Hoàn thành" : prog > 0 ? "Đang thực hiện" : "Chưa thực hiện");
            const dueAlert = computeDueTaskAlert(
              isCompleted,
              startDateObj,
              dueDate,
              taskStatusStr,
              prog,
              tk.updatedAt,
              nowMs
            );
            const parentMeta = buildParentMeta(tk.parentId);

            maintenanceTasks.push({
              key: `mt-${row.id}-c${cKey}-${tk.id}`,
              planDbId: row.id,
              planCode: tCode || "BTR",
              planTitle: row.title || "Kế hoạch bảo trì",
              customerName,
              customerCode: customerCode || undefined,
              cycleNum: cKey,
              totalCycles,
              taskListName: tl.name,
              isPlanLevel: false,
              taskId: tk.id,
              parentTaskId: tk.parentId || undefined,
              parentTaskName: parentMeta?.title,
              parentTask: parentMeta,
              orderIndex: typeof tk.orderIndex === "number" ? tk.orderIndex : idx,
              title: tk.name || "(Chưa đặt tên task)",
              assignees: assigneesArr,
              startDate: tk.startDate || cycleMeta?.[cKey]?.startDate || "",
              endDate: tk.endDate || cycleMeta?.[cKey]?.endDate || "",
              status: taskStatusStr,
              progress: prog,
              notes: tk.notes || "",
              updatedAt: tk.updatedAt || undefined,
              isCompleted,
              isOverdue: dueAlert.isOverdue,
              alertLevel: dueAlert.alertLevel,
              overdueHours: dueAlert.overdueHours,
              href: `/maintenance/${row.id}`,
              rawRemark: row.remark,
              ...meta,
            });
          });
        });
      });

      if (!foundAnyAssignedSubTask && String(row.assigned || "").trim()) {
        const activeCycleKey = "1";
        const cStatus = cycleMeta?.[activeCycleKey]?.status || row.tt_status || "Đang kế hoạch";
        const isCompleted = normalizeTaskStatusFlag(cStatus);
        const startStr = cycleMeta?.[activeCycleKey]?.startDate || parsed?.config?.startDate || "";
        const endStr = cycleMeta?.[activeCycleKey]?.endDate || "";
        const startDateObj = parseDateSafe(startStr);
        const dueDate = parseDateSafe(endStr || startStr);
        const dueAlert = computeDueTaskAlert(
          isCompleted,
          startDateObj,
          dueDate,
          cStatus,
          isCompleted ? 100 : 0,
          cycleMeta?.[activeCycleKey]?.updatedAt || row.updated_at,
          nowMs
        );
        const meta = resolveAssigneeMeta(row.assigned);

        maintenanceTasks.push({
          key: `mt-plan-${row.id}`,
          planDbId: row.id,
          planCode: tCode || "BTR",
          planTitle: row.title || "Kế hoạch bảo trì",
          customerName,
          customerCode: customerCode || undefined,
          cycleNum: activeCycleKey,
          totalCycles,
          isPlanLevel: true,
          title: row.title || "Kế hoạch bảo trì",
          assignees: String(row.assigned || "")
            .split(/[,;/]+/)
            .map((s) => s.trim())
            .filter(Boolean),
          startDate: startStr,
          endDate: endStr,
          status: cStatus,
          progress: isCompleted ? 100 : 0,
          notes: "",
          updatedAt: cycleMeta?.[activeCycleKey]?.updatedAt || row.updated_at || undefined,
          isCompleted,
          isOverdue: dueAlert.isOverdue,
          alertLevel: dueAlert.alertLevel,
          overdueHours: dueAlert.overdueHours,
          href: `/maintenance/${row.id}`,
          rawRemark: row.remark,
          ...meta,
        });
      }
      return;
    }

    // Skip raw request rows (CR-, TH-, SR-, TR-)
    const isRawRequest =
      upperCode.startsWith("CR-") ||
      upperCode.startsWith("TH-") ||
      upperCode.startsWith("SR-") ||
      upperCode.startsWith("TR-");
    if (isRawRequest) return;

    const statusStr = row.tt_status || "In progress";
    const isCompleted = normalizeTaskStatusFlag(statusStr);
    const slaStr = row.sla_time || getDefaultSlaDuration(row.priority) || "—";
    const slaStatusLower = String(row.sla_status || "").toLowerCase();

    const startRefStr = row.start_time || row.request_time || row.created_at;
    const startMs = startRefStr ? new Date(startRefStr).getTime() : NaN;
    const endRefStr = isCompleted
      ? row.end_time || row.close_time || row.tt_close_time || row.updated_at
      : null;
    const endMs = endRefStr ? new Date(endRefStr).getTime() : nowMs;
    const durationMs = !isNaN(startMs) && !isNaN(endMs) ? Math.max(0, endMs - startMs) : 0;
    const durationLabel = !isNaN(startMs) ? formatDurationVN(durationMs) : "—";
    const durationHours = durationMs / 3600000;

    const slaDurationMs =
      parseSlaDurationMs(row.sla_time) ?? parseSlaDurationMs(getDefaultSlaDuration(row.priority));
    let isOverdue = false;
    let computedDeadlineIso: string | undefined = undefined;
    if (!isCompleted) {
      if (slaDurationMs && !isNaN(startMs)) {
        computedDeadlineIso = new Date(startMs + slaDurationMs).toISOString();
      }
      if (
        slaStatusLower.includes("breach") ||
        slaStatusLower.includes("fail") ||
        slaStatusLower.includes("over") ||
        slaStatusLower.includes("vi phạm") ||
        slaStatusLower.includes("quá hạn")
      ) {
        isOverdue = true;
      } else if (slaDurationMs && durationMs > slaDurationMs) {
        isOverdue = true;
      }
    }

    const latestExplicitUpdateMs = latestUpdateMap.get(row.id) || 0;
    const createdMs = row.created_at ? new Date(row.created_at).getTime() : 0;
    const updatedMs = row.updated_at ? new Date(row.updated_at).getTime() : 0;
    const hasExplicitUpdate =
      latestExplicitUpdateMs > 0 ||
      (updatedMs > 0 && createdMs > 0 && updatedMs - createdMs > 120000);

    const candidateMs = [latestExplicitUpdateMs, updatedMs, createdMs].filter(
      (v) => !isNaN(v) && v > 0
    );
    const lastActivityMs = candidateMs.length > 0 ? Math.max(...candidateMs) : nowMs;
    const unupdatedMs = hasExplicitUpdate
      ? Math.max(0, nowMs - lastActivityMs)
      : Math.max(durationMs, Math.max(0, nowMs - lastActivityMs));
    const hoursSinceUpdate = Math.max(0, Math.floor(unupdatedMs / 3600000));
    const isStale48h = !isCompleted && unupdatedMs >= 48 * 3600000;

    let alertLevel: MyWorkAlertLevel = "none";
    let overdueHours = 0;
    if (!isCompleted) {
      const isTicketExpired = isOverdue || durationHours > 48;
      if (isTicketExpired) {
        isOverdue = true;
        overdueHours = hoursSinceUpdate;
        alertLevel = unupdatedMs > 48 * 3600000 ? "red" : "orange";
      } else {
        const stNorm = normalizeToken(statusStr);
        const stepNorm = normalizeToken(row.progress);
        const isTicketNotStarted =
          stNorm === "pending" ||
          stNorm === "new" ||
          stNorm === "open" ||
          stNorm.includes("chua") ||
          (!hasExplicitUpdate && (!stepNorm || stepNorm === "create" || stepNorm === "—"));
        const isApproachingDue =
          slaStatusLower.includes("going") ||
          (slaDurationMs !== null && durationMs >= slaDurationMs * 0.5);
        if (isTicketNotStarted && isApproachingDue) {
          alertLevel = "yellow";
        }
      }
    }

    const meta = resolveAssigneeMeta(row.assigned);

    tickets.push({
      id: row.id,
      ticketId: tCode || row.id,
      title: row.title || "(Chưa có tiêu đề)",
      customerName,
      customerCode: customerCode || undefined,
      priority: row.priority || "—",
      sla: slaStr,
      slaDeadline: computedDeadlineIso,
      status: statusStr,
      progressStep: row.progress || "—",
      assigned: row.assigned || "",
      following: row.following || "",
      startTime: row.start_time || undefined,
      createdAt: row.created_at || undefined,
      lastUpdatedAt: new Date(lastActivityMs).toISOString(),
      durationMs,
      durationLabel,
      hoursSinceUpdate,
      isStale48h,
      isCompleted,
      isOverdue,
      alertLevel,
      overdueHours,
      href: `/tickets/${row.id}`,
      ...meta,
    });
  });

  // Scan ALL projects & assigned tasks across M-Plan and S-Plans
  const projectTasks: TeamWorkProjectTaskItem[] = [];

  (projects || []).forEach((proj) => {
    const plansToScan: Array<{ id: string; name: string; tasks: ProjectTask[] }> = [
      { id: "main", name: proj.mainPlanName || "M-Plan", tasks: proj.plan || [] },
      ...(proj.subPlans || []).map((sp, idx) => ({
        id: sp.id,
        name: sp.name || `S-Plan ${idx + 1}`,
        tasks: sp.tasks || [],
      })),
    ];

    let hasAnyAssignedTaskInProj = false;

    plansToScan.forEach((pl) => {
      pl.tasks.forEach((tk, idx) => {
        if (!tk) return;
        const rawAssignee =
          tk.assignee ||
          (Array.isArray((tk as any).assignees)
            ? (tk as any).assignees.join(", ")
            : (tk as any).assignees || "");
        if (!String(rawAssignee || "").trim()) return;

        hasAnyAssignedTaskInProj = true;
        const meta = resolveAssigneeMeta(rawAssignee);

        let prog =
          tk.progress !== undefined ? Number(tk.progress) : tk.status === "Completed" ? 100 : 0;
        if (isNaN(prog)) prog = 0;
        if (tk.status === "Completed" && prog <= 1) prog = 100;
        if (prog > 0 && prog <= 1 && tk.status !== "Completed") prog = Math.round(prog * 100);
        prog = Math.max(0, Math.min(100, Math.round(prog)));

        const isCompleted = prog >= 100 || tk.status === "Completed";
        const startDateObj = parseDateSafe(tk.startDate || tk.actualStartDate);
        const dueDate = parseDateSafe(tk.endDate || tk.actualEndDate);
        const normalizedProjTaskStatus: ProjectTask["status"] = isCompleted
          ? "Completed"
          : prog > 0 || tk.status === "In Progress"
          ? "In Progress"
          : "Todo";
        const dueAlert = computeDueTaskAlert(
          isCompleted,
          startDateObj,
          dueDate,
          normalizedProjTaskStatus,
          prog,
          tk.updatedAt,
          nowMs
        );

        projectTasks.push({
          key: `proj-${proj.id}-${pl.id}-${tk.id || idx}`,
          projectId: proj.id,
          projectCode: proj.code,
          projectName: proj.name,
          projectCustomer: proj.customer || "—",
          projectCustomerCode: resolveCustomerCode({ id: proj.customerId, name: proj.customer }) || undefined,
          projectManager: proj.manager || "—",
          projectStatus: proj.status || "Đang triển khai",
          planId: pl.id,
          planName: pl.name,
          isProjectManagerOnly: false,
          taskId: tk.id,
          taskIndex: tk.taskIndex,
          title: tk.title || "(Chưa đặt tên công việc)",
          assignee: String(rawAssignee),
          startDate: tk.startDate || "",
          endDate: tk.endDate || "",
          actualStartDate: tk.actualStartDate || "",
          actualEndDate: tk.actualEndDate || "",
          status: normalizedProjTaskStatus,
          progress: prog,
          notes: tk.notes || "",
          updatedAt: tk.updatedAt || undefined,
          isCompleted,
          isOverdue: dueAlert.isOverdue,
          alertLevel: dueAlert.alertLevel,
          overdueHours: dueAlert.overdueHours,
          href: `/projects/${proj.id}?tab=plan`,
          ...meta,
        });
      });
    });

    if (!hasAnyAssignedTaskInProj && String(proj.manager || "").trim()) {
      const isCompleted = normalizeTaskStatusFlag(proj.status, proj.progress);
      const startDateObj = parseDateSafe(proj.startDate);
      const dueDate = parseDateSafe(proj.endDate);
      const dueAlert = computeDueTaskAlert(
        isCompleted,
        startDateObj,
        dueDate,
        proj.status,
        proj.progress,
        undefined,
        nowMs
      );
      const meta = resolveAssigneeMeta(proj.manager);

      projectTasks.push({
        key: `proj-pm-${proj.id}`,
        projectId: proj.id,
        projectCode: proj.code,
        projectName: proj.name,
        projectCustomer: proj.customer || "—",
        projectCustomerCode: resolveCustomerCode({ id: proj.customerId, name: proj.customer }) || undefined,
        projectManager: proj.manager || "—",
        projectStatus: proj.status || "Đang triển khai",
        planId: "main",
        planName: "Quản lý dự án (PM)",
        isProjectManagerOnly: true,
        title: `Quản lý dự án: ${proj.name}`,
        assignee: proj.manager || "",
        startDate: proj.startDate || "",
        endDate: proj.endDate || "",
        actualStartDate: "",
        actualEndDate: "",
        status: isCompleted ? "Completed" : (proj.progress || 0) > 0 ? "In Progress" : "Todo",
        progress: proj.progress || 0,
        notes: "",
        isCompleted,
        isOverdue: dueAlert.isOverdue,
        alertLevel: dueAlert.alertLevel,
        overdueHours: dueAlert.overdueHours,
        href: `/projects/${proj.id}`,
        ...meta,
      });
    }
  });

  const teams = Array.from(teamMemberCount.entries())
    .map(([name, memberCount]) => ({ name, memberCount }))
    .sort((a, b) => a.name.localeCompare(b.name, "vi"));

  return {
    tickets,
    maintenanceTasks,
    projectTasks,
    teams,
  };
}
