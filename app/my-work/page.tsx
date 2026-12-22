"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import MainLayout from "@/components/layout/main-layout";
import Header from "@/components/layout/header";
import { getCurrentUser, UserSession } from "@/lib/auth-operations";
import { fetchNhanSu, NhanSu } from "@/lib/nhan-su-operations";
import { ProjectTask } from "@/lib/project-operations";
import {
  fetchMyWorkBundle,
  MY_WORK_FILTER_EVENT,
  MyWorkAlertLevel,
  MyWorkBundle,
  MyWorkMaintenanceTaskItem,
  MyWorkProjectTaskItem,
  MyWorkTicketItem,
  notifyMyWorkUpdated,
  quickUpdateMyMaintenanceTask,
  quickUpdateMyProjectTask,
  quickUpdateMyTicket,
} from "@/lib/my-work-operations";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FolderKanban,
  Pencil,
  RefreshCw,
  Save,
  Search,
  User,
  Wrench,
  X,
} from "lucide-react";

type CategoryFilter = "all" | "tickets" | "maintenance" | "projects";
type StatusFilter =
  | "active"
  | "all"
  | "completed"
  | "overdue"
  | "due_not_started"
  | "overdue_48h"
  | "overdue_over_48h";

type EditingItem =
  | { kind: "ticket"; item: MyWorkTicketItem }
  | { kind: "maintenance"; item: MyWorkMaintenanceTaskItem }
  | { kind: "project"; item: MyWorkProjectTaskItem };

const TICKET_STATUS_OPTIONS = [
  "In progress",
  "Pending",
  "Hold",
  "Resolved",
  "Completed",
  "Closed",
];

const MAINT_TASK_STATUS_OPTIONS = [
  "Chưa thực hiện",
  "Đang thực hiện",
  "Hoàn thành",
];

const PROJECT_TASK_STATUS_OPTIONS: Array<{ value: ProjectTask["status"]; label: string }> = [
  { value: "Todo", label: "Chưa thực hiện" },
  { value: "In Progress", label: "Đang thực hiện" },
  { value: "Completed", label: "Hoàn thành" },
];

function fmtShortDate(raw?: string): string {
  if (!raw) return "—";
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[3].padStart(2, "0")}/${iso[2].padStart(2, "0")}/${iso[1]}`;
  return s.slice(0, 10);
}

function toDateInputVal(raw?: string): string {
  if (!raw) return "";
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const vn = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (vn) return `${vn[3]}-${vn[2].padStart(2, "0")}-${vn[1].padStart(2, "0")}`;
  return "";
}

function getStatusPillClass(isCompleted: boolean, isOverdue: boolean, progress?: number): string {
  if (isCompleted) return "bg-[#dcf2e4] text-[#14603a]";
  if (isOverdue) return "bg-red-50 text-red-700 border border-red-200";
  if (progress !== undefined && progress > 0) return "bg-[#e3ebff] text-[#1a3f9e]";
  return "bg-[#eceef2] text-[#414a5a]";
}

export default function MyWorkPage() {
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [nhanSuList, setNhanSuList] = useState<NhanSu[]>([]);
  const [selectedStaffEmail, setSelectedStaffEmail] = useState<string>("");

  const [bundle, setBundle] = useState<MyWorkBundle>({
    tickets: [],
    maintenanceTasks: [],
    projectTasks: [],
    managedProjects: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [category, setCategory] = useState<CategoryFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [search, setSearch] = useState("");

  // Quick-update modal states
  const [editing, setEditing] = useState<EditingItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Ticket edit fields
  const [tkStatus, setTkStatus] = useState("In progress");
  const [tkUpdateNote, setTkUpdateNote] = useState("");

  // Maintenance edit fields
  const [mtStatus, setMtStatus] = useState("Đang thực hiện");
  const [mtProgress, setMtProgress] = useState<number>(0);
  const [mtStartDate, setMtStartDate] = useState("");
  const [mtEndDate, setMtEndDate] = useState("");
  const [mtNotes, setMtNotes] = useState("");

  // Project task edit fields
  const [pjStatus, setPjStatus] = useState<ProjectTask["status"]>("In Progress");
  const [pjProgress, setPjProgress] = useState<number>(0);
  const [pjActualStart, setPjActualStart] = useState("");
  const [pjActualEnd, setPjActualEnd] = useState("");
  const [pjNotes, setPjNotes] = useState("");

  useEffect(() => {
    const user = getCurrentUser();
    setCurrentUser(user);
    if (user?.email) {
      setSelectedStaffEmail(user.email.toLowerCase().trim());
    }
    fetchNhanSu()
      .then((list) => setNhanSuList(list || []))
      .catch(() => {});

    // Read initial ?alert=yellow | orange | red filter from URL
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const alertParam = sp.get("alert");
      if (alertParam === "yellow") setStatusFilter("due_not_started");
      else if (alertParam === "orange") setStatusFilter("overdue_48h");
      else if (alertParam === "red") setStatusFilter("overdue_over_48h");
      else if (sp.get("status") === "overdue") setStatusFilter("overdue");

      const handleFilterEvt = (ev: Event) => {
        const custom = ev as CustomEvent<{ filter?: StatusFilter }>;
        if (custom.detail?.filter) {
          setCategory("all");
          setStatusFilter(custom.detail.filter);
        }
      };
      window.addEventListener(MY_WORK_FILTER_EVENT, handleFilterEvt);
      return () => {
        window.removeEventListener(MY_WORK_FILTER_EVENT, handleFilterEvt);
      };
    }
  }, []);

  // Determine active target user being viewed (default: logged-in user)
  const targetUser = useMemo(() => {
    if (!currentUser) return null;
    const isViewingSelf =
      !selectedStaffEmail ||
      selectedStaffEmail.toLowerCase().trim() === currentUser.email.toLowerCase().trim();

    if (isViewingSelf) {
      return { name: currentUser.name, email: currentUser.email };
    }

    const ns = nhanSuList.find(
      (n) => n.email?.toLowerCase().trim() === selectedStaffEmail.toLowerCase().trim()
    );
    if (ns) {
      return { name: ns.ten_nhan_su, email: ns.email, maNhanSu: ns.ma_nhan_su };
    }
    return { name: currentUser.name, email: currentUser.email };
  }, [currentUser, selectedStaffEmail, nhanSuList]);

  const loadData = async (isManualRefresh = false) => {
    if (!targetUser) return;
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await fetchMyWorkBundle(targetUser, nhanSuList, isManualRefresh);
      setBundle(data);
      if (isManualRefresh) {
        notifyMyWorkUpdated();
      }
    } catch (err) {
      console.error("Error loading My Work:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (targetUser) {
      loadData(false);
    }
  }, [targetUser?.email, targetUser?.name, nhanSuList.length]);

  // Filtering helpers
  const matchesStatus = (isCompleted: boolean, isOverdue: boolean, alertLevel: MyWorkAlertLevel) => {
    if (statusFilter === "active") return !isCompleted;
    if (statusFilter === "completed") return isCompleted;
    if (statusFilter === "overdue") return isOverdue;
    if (statusFilter === "due_not_started") return !isCompleted && alertLevel === "yellow";
    if (statusFilter === "overdue_48h") return !isCompleted && alertLevel === "orange";
    if (statusFilter === "overdue_over_48h") return !isCompleted && alertLevel === "red";
    return true;
  };

  const q = search.toLowerCase().trim();

  const filteredTickets = useMemo(() => {
    return bundle.tickets.filter((t) => {
      if (!matchesStatus(t.isCompleted, t.isOverdue, t.alertLevel)) return false;
      if (!q) return true;
      return (
        t.ticketId.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        (t.customerCode || "").toLowerCase().includes(q) ||
        t.status.toLowerCase().includes(q)
      );
    });
  }, [bundle.tickets, statusFilter, q]);

  const filteredMaintenance = useMemo(() => {
    return bundle.maintenanceTasks.filter((m) => {
      if (!matchesStatus(m.isCompleted, m.isOverdue, m.alertLevel)) return false;
      if (!q) return true;
      return (
        m.planCode.toLowerCase().includes(q) ||
        m.planTitle.toLowerCase().includes(q) ||
        m.customerName.toLowerCase().includes(q) ||
        (m.customerCode || "").toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        (m.parentTaskName || "").toLowerCase().includes(q)
      );
    });
  }, [bundle.maintenanceTasks, statusFilter, q]);

  // Organize maintenance rows as Main Task -> its Subtasks (per plan + cycle)
  const maintenanceDisplayRows = useMemo(() => {
    type DisplayRow = {
      rowKey: string;
      item: MyWorkMaintenanceTaskItem;
      isSubtask: boolean;
    };

    const planCycleOrder: string[] = [];
    const byPlanCycle = new Map<string, MyWorkMaintenanceTaskItem[]>();

    filteredMaintenance.forEach((m) => {
      const pcKey = `${m.planDbId}__c${m.cycleNum}`;
      if (!byPlanCycle.has(pcKey)) {
        planCycleOrder.push(pcKey);
        byPlanCycle.set(pcKey, []);
      }
      byPlanCycle.get(pcKey)!.push(m);
    });

    const rows: DisplayRow[] = [];

    planCycleOrder.forEach((pcKey) => {
      const items = byPlanCycle.get(pcKey) || [];
      const mainById = new Map<string, MyWorkMaintenanceTaskItem>();
      const subsByParentKey = new Map<string, MyWorkMaintenanceTaskItem[]>();
      const standaloneMains: MyWorkMaintenanceTaskItem[] = [];

      items.forEach((it) => {
        const isSub = !it.isPlanLevel && Boolean(it.parentTaskId || it.parentTaskName);
        if (isSub) {
          const pKey = it.parentTaskId || `name:${it.parentTaskName}`;
          const list = subsByParentKey.get(pKey) || [];
          list.push(it);
          subsByParentKey.set(pKey, list);
        } else if (it.taskId) {
          mainById.set(it.taskId, it);
        } else {
          standaloneMains.push(it);
        }
      });

      type MainGroup = {
        order: number;
        mainItem: MyWorkMaintenanceTaskItem;
        subtasks: MyWorkMaintenanceTaskItem[];
      };

      const groups: MainGroup[] = [];
      const consumedParentKeys = new Set<string>();

      mainById.forEach((mainItem, taskId) => {
        const byIdSubs = subsByParentKey.get(taskId) || [];
        const byNameKey = `name:${mainItem.title}`;
        const byNameSubs = subsByParentKey.get(byNameKey) || [];
        consumedParentKeys.add(taskId);
        consumedParentKeys.add(byNameKey);

        const subs = [...byIdSubs, ...byNameSubs].sort(
          (a, b) => (a.orderIndex ?? 9999) - (b.orderIndex ?? 9999)
        );
        groups.push({
          order: mainItem.orderIndex ?? 9999,
          mainItem,
          subtasks: subs,
        });
      });

      subsByParentKey.forEach((subs, pKey) => {
        if (consumedParentKeys.has(pKey)) return;
        const sortedSubs = [...subs].sort(
          (a, b) => (a.orderIndex ?? 9999) - (b.orderIndex ?? 9999)
        );
        const sample = sortedSubs[0];
        const pm = sample.parentTask;

        const syntheticMain: MyWorkMaintenanceTaskItem = {
          key: `mt-parent-${sample.planDbId}-c${sample.cycleNum}-${pm?.taskId || pKey}`,
          planDbId: sample.planDbId,
          planCode: sample.planCode,
          planTitle: sample.planTitle,
          customerName: sample.customerName,
          customerCode: sample.customerCode,
          cycleNum: sample.cycleNum,
          totalCycles: sample.totalCycles,
          taskListName: sample.taskListName,
          isPlanLevel: !pm?.taskId,
          taskId: pm?.taskId || sample.parentTaskId,
          orderIndex: pm?.orderIndex,
          title: pm?.title || sample.parentTaskName || "Main task",
          assignees: pm?.assignees || [],
          startDate: pm?.startDate || sample.startDate,
          endDate: pm?.endDate || sample.endDate,
          status: pm?.status || sample.status,
          progress: pm?.progress ?? 0,
          notes: pm?.notes || "",
          updatedAt: pm?.updatedAt,
          isCompleted: pm?.isCompleted ?? false,
          isOverdue: pm?.isOverdue ?? sample.isOverdue,
          alertLevel: pm?.alertLevel ?? sample.alertLevel,
          overdueHours: pm?.overdueHours ?? sample.overdueHours,
          href: sample.href,
          rawRemark: sample.rawRemark,
        };

        groups.push({
          order: pm?.orderIndex ?? (sortedSubs[0]?.orderIndex ?? 9999) - 0.5,
          mainItem: syntheticMain,
          subtasks: sortedSubs,
        });
      });

      standaloneMains.forEach((mainItem) => {
        groups.push({
          order: mainItem.orderIndex ?? 9999,
          mainItem,
          subtasks: [],
        });
      });

      groups.sort((a, b) => a.order - b.order);

      groups.forEach((g) => {
        rows.push({
          rowKey: g.mainItem.key,
          item: g.mainItem,
          isSubtask: false,
        });
        g.subtasks.forEach((sub) => {
          rows.push({
            rowKey: sub.key,
            item: sub,
            isSubtask: true,
          });
        });
      });
    });

    return rows;
  }, [filteredMaintenance]);

  const filteredProjectTasks = useMemo(() => {
    return bundle.projectTasks.filter((p) => {
      if (!matchesStatus(p.isCompleted, p.isOverdue, p.alertLevel)) return false;
      if (!q) return true;
      return (
        p.projectCode.toLowerCase().includes(q) ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectCustomer.toLowerCase().includes(q) ||
        (p.projectCustomerCode || "").toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        (p.taskIndex || "").toLowerCase().includes(q)
      );
    });
  }, [bundle.projectTasks, statusFilter, q]);

  // Group project tasks by projectId for clean project cards
  const groupedProjects = useMemo(() => {
    const map = new Map<
      string,
      {
        projectId: string;
        projectCode: string;
        projectName: string;
        projectCustomer: string;
        projectCustomerCode?: string;
        projectStatus: string;
        href: string;
        tasks: MyWorkProjectTaskItem[];
      }
    >();
    filteredProjectTasks.forEach((pt) => {
      const existing = map.get(pt.projectId);
      if (existing) {
        existing.tasks.push(pt);
      } else {
        map.set(pt.projectId, {
          projectId: pt.projectId,
          projectCode: pt.projectCode,
          projectName: pt.projectName,
          projectCustomer: pt.projectCustomer,
          projectCustomerCode: pt.projectCustomerCode,
          projectStatus: pt.projectStatus,
          href: pt.href,
          tasks: [pt],
        });
      }
    });
    return Array.from(map.values());
  }, [filteredProjectTasks]);

  // Stale tickets (> 48h without update)
  const stale48hTickets = useMemo(
    () => bundle.tickets.filter((t) => t.isStale48h),
    [bundle.tickets]
  );

  // Summary KPIs
  const kpi = useMemo(() => {
    const activeTickets = bundle.tickets.filter((t) => !t.isCompleted).length;
    const activeMaint = bundle.maintenanceTasks.filter((m) => !m.isCompleted).length;
    const activeProj = bundle.projectTasks.filter((p) => !p.isCompleted).length;
    const overdueTotal =
      bundle.tickets.filter((t) => t.isOverdue).length +
      bundle.maintenanceTasks.filter((m) => m.isOverdue).length +
      bundle.projectTasks.filter((p) => p.isOverdue).length;

    return {
      totalActive: activeTickets + activeMaint + activeProj,
      totalAll: bundle.tickets.length + bundle.maintenanceTasks.length + bundle.projectTasks.length,
      activeTickets,
      totalTickets: bundle.tickets.length,
      activeMaint,
      totalMaint: bundle.maintenanceTasks.length,
      activeProj,
      totalProj: bundle.projectTasks.length,
      overdueTotal,
    };
  }, [bundle]);

  // Open Quick Update Modal
  const openEditTicket = (item: MyWorkTicketItem) => {
    setTkStatus(item.status || "In progress");
    setTkUpdateNote("");
    setSaveFeedback(null);
    setEditing({ kind: "ticket", item });
  };

  const openEditMaintenance = (item: MyWorkMaintenanceTaskItem) => {
    const normalizedStatus = item.isCompleted
      ? "Hoàn thành"
      : item.progress > 0 || item.status === "Đang thực hiện" || item.status === "In Progress"
      ? "Đang thực hiện"
      : "Chưa thực hiện";
    setMtStatus(normalizedStatus);
    setMtProgress(item.progress);
    setMtStartDate(toDateInputVal(item.startDate));
    setMtEndDate(toDateInputVal(item.endDate));
    setMtNotes(item.notes || "");
    setSaveFeedback(null);
    setEditing({ kind: "maintenance", item });
  };

  const openEditProjectTask = (item: MyWorkProjectTaskItem) => {
    setPjStatus(item.status);
    setPjProgress(item.progress);
    setPjActualStart(toDateInputVal(item.actualStartDate || item.startDate));
    setPjActualEnd(toDateInputVal(item.actualEndDate || item.endDate));
    setPjNotes(item.notes || "");
    setSaveFeedback(null);
    setEditing({ kind: "project", item });
  };

  const handleSaveQuickUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setSaveFeedback(null);

    try {
      if (editing.kind === "ticket") {
        const res = await quickUpdateMyTicket({
          ticketDbId: editing.item.id,
          ttStatus: tkStatus,
          updateNote: tkUpdateNote,
          updatedBy: currentUser?.name || currentUser?.email,
        });
        if (!res.success) {
          setSaveFeedback(res.error || "Lỗi cập nhật Ticket.");
          return;
        }
      } else if (editing.kind === "maintenance") {
        const res = await quickUpdateMyMaintenanceTask({
          planDbId: editing.item.planDbId,
          cycleNum: editing.item.cycleNum,
          taskId: editing.item.taskId,
          isPlanLevel: editing.item.isPlanLevel,
          status: mtStatus,
          progress: mtProgress,
          startDate: mtStartDate,
          endDate: mtEndDate,
          notes: mtNotes,
        });
        if (!res.success) {
          setSaveFeedback(res.error || "Lỗi cập nhật task bảo trì.");
          return;
        }
      } else if (editing.kind === "project") {
        if (!editing.item.taskId) {
          setEditing(null);
          return;
        }
        const res = await quickUpdateMyProjectTask({
          projectId: editing.item.projectId,
          planId: editing.item.planId,
          taskId: editing.item.taskId,
          status: pjStatus,
          progress: pjProgress,
          actualStartDate: pjActualStart,
          actualEndDate: pjActualEnd,
          notes: pjNotes,
        });
        if (!res.success) {
          setSaveFeedback(res.error || "Lỗi cập nhật task dự án.");
          return;
        }
      }

      setEditing(null);
      await loadData(true);
    } finally {
      setSaving(false);
    }
  };

  const canSwitchStaff = currentUser?.role === "Admin" || currentUser?.role === "PM";

  return (
    <MainLayout>
      <Header
        title="Công việc của tôi"
        description="Quản lý toàn bộ Ticket, Bảo trì và Dự án được phân công cho bạn."
        className="mb-2"
      />

      <div className="space-y-2 text-xs text-[#1b2230]">
        {/* Compact Single-Row KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          <div className="bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <ClipboardCheck size={13} className="text-[#1f4fd1] shrink-0" />
              <span className="text-[11px] font-semibold text-slate-600 truncate">Đang thực hiện</span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <span className="text-base font-bold text-[#1b2230] leading-none">{kpi.totalActive}</span>
              <span className="text-[10.5px] text-slate-400">/{kpi.totalAll}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCategory("tickets")}
            className={`bg-white border rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition cursor-pointer ${
              category === "tickets"
                ? "border-[#1f4fd1] bg-blue-50/30"
                : "border-slate-200/80 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle size={13} className="text-blue-600 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-600 truncate">Ticket</span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <span className="text-base font-bold text-[#1a3f9e] leading-none">{kpi.activeTickets}</span>
              <span className="text-[10.5px] text-slate-400">/{kpi.totalTickets}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategory("maintenance")}
            className={`bg-white border rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition cursor-pointer ${
              category === "maintenance"
                ? "border-teal-600 bg-teal-50/30"
                : "border-slate-200/80 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Wrench size={13} className="text-teal-600 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-600 truncate">Bảo trì</span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <span className="text-base font-bold text-teal-700 leading-none">{kpi.activeMaint}</span>
              <span className="text-[10.5px] text-slate-400">/{kpi.totalMaint}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategory("projects")}
            className={`bg-white border rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition cursor-pointer ${
              category === "projects"
                ? "border-indigo-600 bg-indigo-50/30"
                : "border-slate-200/80 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <FolderKanban size={13} className="text-indigo-600 shrink-0" />
              <span className="text-[11px] font-semibold text-slate-600 truncate">Dự án</span>
            </div>
            <div className="flex items-baseline gap-1 shrink-0 tabular-nums">
              <span className="text-base font-bold text-indigo-700 leading-none">{kpi.activeProj}</span>
              <span className="text-[10.5px] text-slate-400">/{kpi.totalProj}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setStatusFilter("overdue");
            }}
            className={`border rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 transition cursor-pointer ${
              kpi.overdueTotal > 0
                ? "bg-red-50/70 border-red-200 hover:border-red-300"
                : "bg-white border-slate-200/80 hover:border-slate-300"
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle
                size={13}
                className={kpi.overdueTotal > 0 ? "text-red-600 shrink-0" : "text-slate-400 shrink-0"}
              />
              <span className={`text-[11px] font-semibold truncate ${kpi.overdueTotal > 0 ? "text-red-700" : "text-slate-600"}`}>
                Quá hạn
              </span>
            </div>
            <span
              className={`text-base font-bold leading-none tabular-nums shrink-0 ${
                kpi.overdueTotal > 0 ? "text-red-600" : "text-emerald-700"
              }`}
            >
              {kpi.overdueTotal}
            </span>
          </button>
        </div>

        {/* Compact Filter & Toolbar */}
        <div className="bg-white border border-slate-200/80 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5">
          {/* Category Segmented Tabs + Status Filter */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex bg-slate-100 p-0.5 rounded-md text-[11px] font-semibold border border-slate-200/60">
              {(
                [
                  { id: "all", label: `Tất cả (${filteredTickets.length + filteredMaintenance.length + filteredProjectTasks.length})` },
                  { id: "tickets", label: `Ticket (${filteredTickets.length})` },
                  { id: "maintenance", label: `Bảo trì (${filteredMaintenance.length})` },
                  { id: "projects", label: `Dự án (${filteredProjectTasks.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`px-2 py-0.5 rounded transition cursor-pointer ${
                    category === tab.id
                      ? "bg-[#1f4fd1] text-white"
                      : "text-slate-700 hover:bg-white/70"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-[#1f4fd1] cursor-pointer"
              aria-label="Lọc theo trạng thái"
            >
              <option value="active">Chưa hoàn thành</option>
              <option value="due_not_started">Đến hạn chưa làm (Vàng)</option>
              <option value="overdue_48h">Hết hạn ≤48h (Cam)</option>
              <option value="overdue_over_48h">Hết hạn &gt;48h (Đỏ)</option>
              <option value="overdue">Tất cả quá hạn</option>
              <option value="all">Tất cả trạng thái</option>
              <option value="completed">Đã hoàn thành</option>
            </select>
          </div>

          {/* Right Controls: Search + Optional Staff Switcher + Refresh */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative">
              <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã, tiêu đề, khách hàng..."
                className="h-7 pl-7 pr-2.5 w-44 sm:w-52 rounded-md border border-slate-200 text-[11px] focus:outline-none focus:border-[#1f4fd1]"
              />
            </div>

            {canSwitchStaff && nhanSuList.length > 0 && (
              <div className="inline-flex items-center gap-1 h-7 px-2 rounded-md border border-slate-200 bg-slate-50/70 text-[11px]">
                <User size={12} className="text-slate-400 shrink-0" />
                <select
                  value={selectedStaffEmail}
                  onChange={(e) => setSelectedStaffEmail(e.target.value)}
                  className="bg-transparent font-semibold text-slate-700 focus:outline-none max-w-[155px] cursor-pointer"
                  title="Xem công việc được giao cho nhân sự"
                >
                  {currentUser && (
                    <option value={currentUser.email.toLowerCase().trim()}>
                      Tôi ({currentUser.name})
                    </option>
                  )}
                  {nhanSuList
                    .filter(
                      (ns) =>
                        ns.email &&
                        ns.email.toLowerCase().trim() !==
                          currentUser?.email?.toLowerCase().trim()
                    )
                    .map((ns) => (
                      <option key={ns.id} value={ns.email.toLowerCase().trim()}>
                        {ns.ten_nhan_su}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="h-7 px-2 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              title="Làm mới dữ liệu"
            >
              <RefreshCw size={12} className={refreshing ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Làm mới</span>
            </button>
          </div>
        </div>

        {/* Compact Inline 48h No-Update Ticket Alert Bar */}
        {!loading && stale48hTickets.length > 0 && (
          <div className="bg-amber-50/90 border border-amber-300/80 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-950">
            <span className="inline-flex items-center gap-1 font-bold text-amber-900 shrink-0">
              <AlertTriangle size={13} className="text-amber-600" />
              Quá 48h chưa cập nhật ({stale48hTickets.length}):
            </span>
            {stale48hTickets.map((tk) => (
              <button
                key={tk.id}
                type="button"
                onClick={() => openEditTicket(tk)}
                className="px-1.5 py-0.5 rounded bg-white border border-amber-300/90 hover:bg-amber-100 text-amber-900 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                title={`Bấm để cập nhật ngay Ticket ${tk.ticketId}`}
              >
                <span>{tk.ticketId}</span>
                <span className="text-red-600 font-bold">{tk.hoursSinceUpdate}h</span>
              </button>
            ))}
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw size={18} className="animate-spin text-[#1f4fd1]" />
            <span>Đang tổng hợp danh sách Ticket, Bảo trì và Dự án được phân công...</span>
          </div>
        ) : (
          <div className="space-y-2">
            {/* SECTION 1: TICKETS */}
            {(category === "all" || category === "tickets") && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 bg-blue-50/60 border-b border-blue-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <AlertCircle size={13} className="text-blue-600" />
                    <h3 className="text-xs font-bold text-slate-800">Danh sách Ticket</h3>
                    <span className="px-1.5 py-0.2 rounded-full bg-blue-100 text-blue-700 text-[10.5px] font-bold">
                      {filteredTickets.length}
                    </span>
                  </div>
                  <Link
                    href="/tickets"
                    className="text-[11px] font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Quản lý Ticket</span>
                    <ExternalLink size={11} />
                  </Link>
                </div>

                {filteredTickets.length === 0 ? (
                  <div className="py-4 text-center text-[11px] text-slate-400">
                    Không có Ticket nào phù hợp bộ lọc hiện tại.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[880px]">
                      <thead>
                        <tr className="bg-[#eff6ff]/80 text-slate-600 text-[11px] font-semibold border-b border-blue-200/70">
                          <th className="py-1.5 px-2.5 w-32 border-r border-blue-200/60">Mã Ticket</th>
                          <th className="py-1.5 px-2.5 w-28 border-r border-blue-200/60">Khách hàng</th>
                          <th className="py-1.5 px-2.5 border-r border-blue-200/60">Công việc</th>
                          <th className="py-1.5 px-2.5 w-28 border-r border-blue-200/60">Mức / SLA</th>
                          <th className="py-1.5 px-2.5 w-36 border-r border-blue-200/60">Duration / Cập nhật</th>
                          <th className="py-1.5 px-2.5 w-24 border-r border-blue-200/60 text-center">Trạng thái</th>
                          <th className="py-1.5 px-2 w-16 text-center">Sửa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 text-xs">
                        {filteredTickets.map((tk) => (
                          <tr
                            key={tk.id}
                            onClick={() => openEditTicket(tk)}
                            className={`transition-colors cursor-pointer ${
                              tk.isStale48h
                                ? "bg-amber-50/40 hover:bg-amber-50/90"
                                : "bg-white hover:bg-blue-50/35"
                            }`}
                          >
                            <td className="py-1 px-2.5 font-semibold text-[#1f4fd1] whitespace-nowrap border-r border-slate-200/80 align-middle">
                              {tk.ticketId}
                            </td>
                            <td
                              className="py-1 px-2.5 text-[11px] border-r border-slate-200/80 align-middle max-w-[120px] truncate whitespace-nowrap"
                              title={tk.customerName}
                            >
                              {tk.customerCode ? (
                                <span className="inline-block px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200/80 text-slate-700 font-semibold text-[11px]">
                                  {tk.customerCode}
                                </span>
                              ) : (
                                <span className="text-slate-600">{tk.customerName}</span>
                              )}
                            </td>
                            <td
                              className="py-1 px-2.5 border-r border-slate-200/80 align-middle max-w-[440px]"
                              title={tk.title}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-medium text-slate-800 truncate">
                                  {tk.title}
                                </span>
                                {tk.isOverdue && (
                                  <span className="px-1.5 py-0.2 rounded bg-red-50 border border-red-200 text-[10px] font-semibold text-red-700 shrink-0">
                                    Quá SLA
                                  </span>
                                )}
                                {tk.isStale48h && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-100/90 border border-amber-300 text-[10px] font-semibold text-amber-900 shrink-0">
                                    &gt;48h
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-1 px-2.5 text-[11px] text-slate-600 whitespace-nowrap border-r border-slate-200/80 align-middle">
                              {tk.priority}
                              {tk.sla && tk.sla !== "—" ? ` · ${tk.sla}` : ""}
                            </td>
                            <td className="py-1 px-2.5 text-[11px] border-r border-slate-200/80 align-middle whitespace-nowrap">
                              <span className="font-semibold text-slate-700 inline-flex items-center gap-1 tabular-nums">
                                <Clock size={11} className="text-blue-500 shrink-0" />
                                <span>{tk.durationLabel}</span>
                              </span>
                              <span
                                className={`ml-1.5 text-[10.5px] ${
                                  tk.isStale48h ? "text-red-600 font-semibold" : "text-slate-400"
                                }`}
                              >
                                ({tk.hoursSinceUpdate}h)
                              </span>
                            </td>
                            <td className="py-1 px-2.5 whitespace-nowrap border-r border-slate-200/80 text-center align-middle">
                              <span
                                className={`inline-block px-2 py-0.2 rounded-full text-[10.5px] font-semibold ${getStatusPillClass(
                                  tk.isCompleted,
                                  tk.isOverdue,
                                  tk.isCompleted ? 100 : 50
                                )}`}
                              >
                                {tk.status}
                              </span>
                            </td>
                            <td
                              className="py-1 px-2 text-center whitespace-nowrap align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditTicket(tk)}
                                  className="p-1 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-700 cursor-pointer"
                                  title="Cập nhật nhanh"
                                >
                                  <Pencil size={11} />
                                </button>
                                <Link
                                  href={tk.href}
                                  className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[#1f4fd1]"
                                  title="Mở chi tiết Ticket"
                                >
                                  <ExternalLink size={11} />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* SECTION 2: MAINTENANCE & SUBTASKS */}
            {(category === "all" || category === "maintenance") && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 bg-teal-50/60 border-b border-teal-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Wrench size={13} className="text-teal-600" />
                    <h3 className="text-xs font-bold text-slate-800">
                      Danh sách Bảo trì &amp; Task con
                    </h3>
                    <span className="px-1.5 py-0.2 rounded-full bg-teal-100 text-teal-700 text-[10.5px] font-bold">
                      {filteredMaintenance.length}
                    </span>
                  </div>
                  <Link
                    href="/maintenance"
                    className="text-[11px] font-semibold text-teal-700 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Kế hoạch Bảo trì</span>
                    <ExternalLink size={11} />
                  </Link>
                </div>

                {filteredMaintenance.length === 0 ? (
                  <div className="py-4 text-center text-[11px] text-slate-400">
                    Không có kế hoạch bảo trì hoặc task con nào phù hợp bộ lọc hiện tại.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[860px]">
                      <thead>
                        <tr className="bg-[#f0fdfa]/90 text-slate-600 text-[11px] font-semibold border-b border-teal-200/70">
                          <th className="py-1.5 px-2.5 w-40 border-r border-teal-200/60">Kế hoạch / Lần</th>
                          <th className="py-1.5 px-2.5 w-28 border-r border-teal-200/60">Khách hàng</th>
                          <th className="py-1.5 px-2.5 border-r border-teal-200/60">Công việc</th>
                          <th className="py-1.5 px-2.5 w-36 border-r border-teal-200/60">Thời gian</th>
                          <th className="py-1.5 px-2.5 w-24 border-r border-teal-200/60">Tiến độ</th>
                          <th className="py-1.5 px-2.5 w-28 border-r border-teal-200/60 text-center">Trạng thái</th>
                          <th className="py-1.5 px-2 w-16 text-center">Sửa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/75 text-xs">
                        {maintenanceDisplayRows.map(({ rowKey, item: mt, isSubtask }) => (
                          <tr
                            key={rowKey}
                            onClick={() => openEditMaintenance(mt)}
                            className={`transition-colors cursor-pointer ${
                              isSubtask
                                ? "bg-white hover:bg-teal-50/30"
                                : "bg-teal-50/35 hover:bg-teal-50/75"
                            }`}
                          >
                            <td
                              className="py-1 px-2.5 align-middle border-r border-slate-200/80 whitespace-nowrap"
                              title={`${mt.planCode} · Lần ${mt.cycleNum}/${mt.totalCycles} — ${mt.planTitle}`}
                            >
                              <div className="flex items-center gap-1">
                                <span
                                  className={`text-[11px] font-semibold ${
                                    isSubtask ? "text-slate-400 font-medium" : "text-teal-700"
                                  }`}
                                >
                                  {mt.planCode}
                                </span>
                                <span
                                  className={`px-1 py-0.2 rounded text-[10px] font-semibold border ${
                                    isSubtask
                                      ? "bg-slate-50 border-slate-200 text-slate-500"
                                      : "bg-teal-50 border-teal-200/80 text-teal-800"
                                  }`}
                                >
                                  Lần {mt.cycleNum}/{mt.totalCycles}
                                </span>
                              </div>
                            </td>
                            <td
                              className="py-1 px-2.5 text-[11px] border-r border-slate-200/80 align-middle max-w-[120px] truncate whitespace-nowrap"
                              title={mt.customerName}
                            >
                              {mt.customerCode ? (
                                <span
                                  className={`inline-block px-1.5 py-0.2 rounded border font-semibold text-[11px] ${
                                    isSubtask
                                      ? "bg-slate-50 border-slate-200/80 text-slate-600"
                                      : "bg-white border-teal-200/80 text-teal-800"
                                  }`}
                                >
                                  {mt.customerCode}
                                </span>
                              ) : (
                                <span className="text-slate-600">{mt.customerName}</span>
                              )}
                            </td>
                            <td
                              className="py-1 px-2.5 border-r border-slate-200/80 align-middle max-w-[440px]"
                              title={mt.notes ? `${mt.title}\nGhi chú: ${mt.notes}` : mt.title}
                            >
                              {isSubtask ? (
                                <div className="pl-4 flex items-center gap-1.5 min-w-0">
                                  <span className="text-teal-500 shrink-0 text-[11px] leading-none">↳</span>
                                  <span className="text-slate-700 truncate">{mt.title}</span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-teal-600 shrink-0" />
                                  <span className="font-semibold text-slate-800 truncate">{mt.title}</span>
                                </div>
                              )}
                            </td>
                            <td className="py-1 px-2.5 text-[11px] text-slate-600 whitespace-nowrap tabular-nums border-r border-slate-200/80 align-middle">
                              {fmtShortDate(mt.startDate)}
                              {mt.endDate ? ` → ${fmtShortDate(mt.endDate)}` : ""}
                            </td>
                            <td className="py-1 px-2.5 border-r border-slate-200/80 align-middle whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <div className="flex-1 h-1.5 rounded bg-slate-200/80 overflow-hidden">
                                  <div
                                    className="h-full rounded"
                                    style={{
                                      width: `${mt.progress}%`,
                                      backgroundColor:
                                        mt.progress >= 100
                                          ? "#10b981"
                                          : mt.progress > 0
                                          ? "#0f766e"
                                          : "#94a3b8",
                                    }}
                                  />
                                </div>
                                <span className="text-[11px] font-semibold w-7 text-right tabular-nums text-slate-700">
                                  {mt.progress}%
                                </span>
                              </div>
                            </td>
                            <td className="py-1 px-2.5 whitespace-nowrap border-r border-slate-200/80 text-center align-middle">
                              <span
                                className={`inline-block px-2 py-0.2 rounded-full text-[10.5px] font-semibold ${
                                  mt.alertLevel === "red"
                                    ? "bg-red-50 text-red-700 border border-red-200"
                                    : mt.alertLevel === "orange"
                                    ? "bg-orange-50 text-orange-800 border border-orange-300"
                                    : mt.alertLevel === "yellow"
                                    ? "bg-yellow-50 text-yellow-800 border border-yellow-300"
                                    : getStatusPillClass(mt.isCompleted, mt.isOverdue, mt.progress)
                                }`}
                              >
                                {mt.isCompleted
                                  ? "Hoàn thành"
                                  : mt.alertLevel === "red"
                                  ? `Quá hạn (${mt.overdueHours}h)`
                                  : mt.alertLevel === "orange"
                                  ? "Quá hạn (≤48h)"
                                  : mt.alertLevel === "yellow"
                                  ? "Đến hạn"
                                  : mt.progress > 0
                                  ? "Đang làm"
                                  : "Chưa làm"}
                              </span>
                            </td>
                            <td
                              className="py-1 px-2 text-center whitespace-nowrap align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditMaintenance(mt)}
                                  className="p-1 rounded border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-300 text-slate-700 cursor-pointer"
                                  title="Cập nhật nhanh"
                                >
                                  <Pencil size={11} />
                                </button>
                                <Link
                                  href={mt.href}
                                  className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[#1f4fd1]"
                                  title="Mở trang Kế hoạch Bảo trì"
                                >
                                  <ExternalLink size={11} />
                                </Link>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}

            {/* SECTION 3: PROJECTS & ASSIGNED TASKS */}
            {(category === "all" || category === "projects") && (
              <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-1.5 bg-indigo-50/60 border-b border-indigo-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <FolderKanban size={13} className="text-indigo-600" />
                    <h3 className="text-xs font-bold text-slate-800">
                      Danh sách Dự án &amp; Task triển khai
                    </h3>
                    <span className="px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-700 text-[10.5px] font-bold">
                      {groupedProjects.length} dự án · {filteredProjectTasks.length} task
                    </span>
                  </div>
                  <Link
                    href="/projects"
                    className="text-[11px] font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Quản lý Dự án</span>
                    <ExternalLink size={11} />
                  </Link>
                </div>

                {groupedProjects.length === 0 ? (
                  <div className="py-4 text-center text-[11px] text-slate-400 space-y-1.5">
                    <p>
                      {bundle.projectTasks.length > 0 && statusFilter === "active"
                        ? `Bạn không có task dự án nào chưa hoàn thành (hiện có ${bundle.projectTasks.length} task đã hoàn thành).`
                        : "Không có Dự án hoặc Task dự án nào phù hợp bộ lọc hiện tại."}
                    </p>
                    {bundle.projectTasks.length > 0 && statusFilter !== "all" && (
                      <button
                        type="button"
                        onClick={() => setStatusFilter("all")}
                        className="px-2.5 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 cursor-pointer"
                      >
                        Xem tất cả ({bundle.projectTasks.length} task)
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[860px]">
                      <thead>
                        <tr className="bg-[#eef2ff]/90 text-slate-600 text-[11px] font-semibold border-b border-indigo-200/70">
                          <th className="py-1.5 px-2.5 w-24 border-r border-indigo-200/60">STT / Plan</th>
                          <th className="py-1.5 px-2.5 border-r border-indigo-200/60">Công việc</th>
                          <th className="py-1.5 px-2.5 w-44 border-r border-indigo-200/60">Thời gian (KH / TT)</th>
                          <th className="py-1.5 px-2.5 w-24 border-r border-indigo-200/60">Tiến độ</th>
                          <th className="py-1.5 px-2.5 w-28 border-r border-indigo-200/60 text-center">Trạng thái</th>
                          <th className="py-1.5 px-2 w-16 text-center">Sửa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 text-xs">
                        {groupedProjects.map((grp) => (
                          <React.Fragment key={grp.projectId}>
                            {/* Project Group Banner Row */}
                            <tr className="bg-slate-50/90 border-b border-slate-200/80">
                              <td colSpan={6} className="px-2.5 py-1">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                    <span className="px-1.5 py-0.2 rounded bg-white border border-indigo-200 text-indigo-700 text-[11px] font-bold shrink-0">
                                      {grp.projectCode}
                                    </span>
                                    <span
                                      className="px-1.5 py-0.2 rounded bg-teal-50 border border-teal-200/80 text-teal-800 text-[11px] font-semibold shrink-0"
                                      title={grp.projectCustomer}
                                    >
                                      {grp.projectCustomerCode || grp.projectCustomer}
                                    </span>
                                    <Link
                                      href={grp.href}
                                      className="font-bold text-xs text-slate-800 hover:text-[#4338ca] hover:underline truncate"
                                    >
                                      {grp.projectName}
                                    </Link>
                                  </div>
                                  <Link
                                    href={grp.href}
                                    className="text-[11px] font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1 shrink-0"
                                  >
                                    <span>Mở Dự án</span>
                                    <ExternalLink size={11} />
                                  </Link>
                                </div>
                              </td>
                            </tr>

                            {/* Tasks inside this Project */}
                            {grp.tasks.map((pt) => (
                              <tr
                                key={pt.key}
                                onClick={() =>
                                  pt.isProjectManagerOnly ? undefined : openEditProjectTask(pt)
                                }
                                className="bg-white hover:bg-indigo-50/30 transition-colors cursor-pointer"
                              >
                                <td className="py-1 px-2.5 w-24 text-[11px] text-slate-500 whitespace-nowrap border-r border-slate-200/80 align-middle">
                                  <span className="font-semibold text-slate-700">
                                    {pt.taskIndex || "—"}
                                  </span>
                                  {pt.planName && (
                                    <span className="ml-1 text-[10px] text-slate-400" title={pt.planName}>
                                      · {pt.planName}
                                    </span>
                                  )}
                                </td>
                                <td
                                  className="py-1 px-2.5 border-r border-slate-200/80 align-middle max-w-[440px]"
                                  title={pt.notes ? `${pt.title}\nGhi chú: ${pt.notes}` : pt.title}
                                >
                                  <div className="font-medium text-slate-800 truncate">
                                    {pt.title}
                                  </div>
                                </td>
                                <td className="py-1 px-2.5 w-44 text-[11px] text-slate-600 whitespace-nowrap tabular-nums border-r border-slate-200/80 align-middle">
                                  <div className="leading-tight">
                                    KH: {fmtShortDate(pt.startDate)} → {fmtShortDate(pt.endDate)}
                                  </div>
                                  {(pt.actualStartDate || pt.actualEndDate) && (
                                    <div className="text-[10.5px] text-blue-700 leading-tight">
                                      TT: {fmtShortDate(pt.actualStartDate)} → {fmtShortDate(pt.actualEndDate)}
                                    </div>
                                  )}
                                </td>
                                <td className="py-1 px-2.5 w-24 border-r border-slate-200/80 align-middle whitespace-nowrap">
                                  <div className="flex items-center gap-1.5">
                                    <div className="flex-1 h-1.5 rounded bg-slate-200/80 overflow-hidden">
                                      <div
                                        className="h-full rounded"
                                        style={{
                                          width: `${pt.progress}%`,
                                          backgroundColor:
                                            pt.progress >= 100
                                              ? "#10b981"
                                              : pt.progress > 0
                                              ? "#4338ca"
                                              : "#94a3b8",
                                        }}
                                      />
                                    </div>
                                    <span className="text-[11px] font-semibold w-7 text-right tabular-nums text-slate-700">
                                      {pt.progress}%
                                    </span>
                                  </div>
                                </td>
                                <td className="py-1 px-2.5 w-28 whitespace-nowrap border-r border-slate-200/80 text-center align-middle">
                                  <span
                                    className={`inline-block px-2 py-0.2 rounded-full text-[10.5px] font-semibold ${
                                      pt.alertLevel === "red"
                                        ? "bg-red-50 text-red-700 border border-red-200"
                                        : pt.alertLevel === "orange"
                                        ? "bg-orange-50 text-orange-800 border border-orange-300"
                                        : pt.alertLevel === "yellow"
                                        ? "bg-yellow-50 text-yellow-800 border border-yellow-300"
                                        : getStatusPillClass(pt.isCompleted, pt.isOverdue, pt.progress)
                                    }`}
                                  >
                                    {pt.isCompleted
                                      ? "Hoàn thành"
                                      : pt.alertLevel === "red"
                                      ? `Quá hạn (${pt.overdueHours}h)`
                                      : pt.alertLevel === "orange"
                                      ? "Quá hạn (≤48h)"
                                      : pt.alertLevel === "yellow"
                                      ? "Đến hạn"
                                      : pt.progress > 0
                                      ? "Đang làm"
                                      : "Chưa làm"}
                                  </span>
                                </td>
                                <td
                                  className="py-1 px-2 w-16 text-center whitespace-nowrap align-middle"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1">
                                    {!pt.isProjectManagerOnly && (
                                      <button
                                        type="button"
                                        onClick={() => openEditProjectTask(pt)}
                                        className="p-1 rounded border border-slate-200 bg-white hover:bg-indigo-50 hover:border-indigo-300 text-slate-700 cursor-pointer"
                                        title="Cập nhật nhanh"
                                      >
                                        <Pencil size={11} />
                                      </button>
                                    )}
                                    <Link
                                      href={pt.href}
                                      className="p-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[#1f4fd1]"
                                      title="Mở chi tiết Dự án"
                                    >
                                      <ExternalLink size={11} />
                                    </Link>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </React.Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </div>

      {/* QUICK UPDATE MODAL */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg border border-slate-200 overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1f4fd1]">
                  {editing.kind === "ticket"
                    ? `Cập nhật Ticket · ${editing.item.ticketId}`
                    : editing.kind === "maintenance"
                    ? `Cập nhật Bảo trì · ${editing.item.planCode} (Lần ${editing.item.cycleNum})`
                    : `Cập nhật Task Dự án · ${editing.item.projectCode}`}
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-0.5 line-clamp-2">
                  {editing.item.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveQuickUpdate} className="p-5 space-y-4 text-sm">
              {/* TICKET FORM */}
              {editing.kind === "ticket" && (
                <>
                  <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 rounded-xl p-3 border border-slate-200/70">
                    <div>
                      <span className="text-slate-500">Khách hàng:</span>{" "}
                      <b className="text-slate-800">{editing.item.customerName}</b>
                    </div>
                    <div>
                      <span className="text-slate-500">Ưu tiên / SLA:</span>{" "}
                      <b className="text-slate-800">
                        {editing.item.priority} ({editing.item.sla})
                      </b>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Trạng thái Ticket
                    </label>
                    <select
                      value={tkStatus}
                      onChange={(e) => setTkStatus(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1f4fd1]"
                    >
                      {TICKET_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Ghi chú cập nhật xử lý (lưu vào lịch sử Ticket)
                    </label>
                    <textarea
                      rows={3}
                      value={tkUpdateNote}
                      onChange={(e) => setTkUpdateNote(e.target.value)}
                      placeholder="Nhập tiến trình xử lý, nguyên nhân, kết quả kiểm tra..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                    />
                  </div>
                </>
              )}

              {/* MAINTENANCE FORM */}
              {editing.kind === "maintenance" && (
                <>
                  <div className="text-xs bg-slate-50 rounded-xl p-3 border border-slate-200/70 space-y-0.5">
                    <div>
                      <span className="text-slate-500">Kế hoạch:</span>{" "}
                      <b className="text-slate-800">
                        {editing.item.planCode} — {editing.item.planTitle}
                      </b>
                    </div>
                    <div>
                      <span className="text-slate-500">Khách hàng:</span>{" "}
                      <b className="text-slate-800">{editing.item.customerName}</b> · Lần{" "}
                      <b>
                        {editing.item.cycleNum}/{editing.item.totalCycles}
                      </b>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Trạng thái
                      </label>
                      <select
                        value={mtStatus}
                        onChange={(e) => {
                          const v = e.target.value;
                          setMtStatus(v);
                          if (v === "Hoàn thành") setMtProgress(100);
                          else if (v === "Chưa thực hiện") setMtProgress(0);
                          else if (mtProgress === 0 || mtProgress === 100) setMtProgress(50);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1f4fd1]"
                      >
                        {MAINT_TASK_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        % Hoàn thành ({mtProgress}%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={mtProgress}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                          setMtProgress(val);
                          if (val === 100) setMtStatus("Hoàn thành");
                          else if (val === 0) setMtStatus("Chưa thực hiện");
                          else setMtStatus("Đang thực hiện");
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Ngày bắt đầu
                      </label>
                      <input
                        type="date"
                        value={mtStartDate}
                        onChange={(e) => setMtStartDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Ngày kết thúc
                      </label>
                      <input
                        type="date"
                        value={mtEndDate}
                        onChange={(e) => setMtEndDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  </div>

                  {!editing.item.isPlanLevel && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Ghi chú thực hiện
                      </label>
                      <textarea
                        rows={3}
                        value={mtNotes}
                        onChange={(e) => setMtNotes(e.target.value)}
                        placeholder="Nhập ghi chú kết quả bảo trì..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  )}
                </>
              )}

              {/* PROJECT TASK FORM */}
              {editing.kind === "project" && (
                <>
                  <div className="text-xs bg-slate-50 rounded-xl p-3 border border-slate-200/70 space-y-0.5">
                    <div>
                      <span className="text-slate-500">Dự án:</span>{" "}
                      <b className="text-slate-800">
                        {editing.item.projectCode} — {editing.item.projectName}
                      </b>
                    </div>
                    <div>
                      <span className="text-slate-500">Kế hoạch:</span>{" "}
                      <b className="text-slate-800">{editing.item.planName}</b>
                      {editing.item.taskIndex ? ` · Mục ${editing.item.taskIndex}` : ""}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Trạng thái
                      </label>
                      <select
                        value={pjStatus}
                        onChange={(e) => {
                          const v = e.target.value as ProjectTask["status"];
                          setPjStatus(v);
                          if (v === "Completed") setPjProgress(100);
                          else if (v === "Todo") setPjProgress(0);
                          else if (pjProgress === 0 || pjProgress === 100) setPjProgress(50);
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#1f4fd1]"
                      >
                        {PROJECT_TASK_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        % Hoàn thành ({pjProgress}%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={pjProgress}
                        onChange={(e) => {
                          const val = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                          setPjProgress(val);
                          if (val === 100) setPjStatus("Completed");
                          else if (val === 0) setPjStatus("Todo");
                          else setPjStatus("In Progress");
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Thời gian bắt đầu TT
                      </label>
                      <input
                        type="date"
                        value={pjActualStart}
                        onChange={(e) => setPjActualStart(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">
                        Thời gian kết thúc TT
                      </label>
                      <input
                        type="date"
                        value={pjActualEnd}
                        onChange={(e) => setPjActualEnd(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Ghi chú công việc
                    </label>
                    <textarea
                      rows={3}
                      value={pjNotes}
                      onChange={(e) => setPjNotes(e.target.value)}
                      placeholder="Nhập ghi chú tiến độ thực tế..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1f4fd1]"
                    />
                  </div>
                </>
              )}

              {saveFeedback && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                  {saveFeedback}
                </div>
              )}

              {/* Modal Footer */}
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <Link
                  href={editing.item.href}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#1f4fd1] inline-flex items-center gap-1.5"
                >
                  <ExternalLink size={13} />
                  <span>Mở trang chi tiết</span>
                </Link>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditing(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-xl bg-[#1f4fd1] hover:bg-[#1941b0] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save size={13} />
                    <span>{saving ? "Đang lưu..." : "Lưu cập nhật"}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </MainLayout>
  );
}
