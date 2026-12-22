"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import MainLayout from "@/components/layout/main-layout";
import Header from "@/components/layout/header";
import { getCurrentUser, UserSession } from "@/lib/auth-operations";
import { fetchNhanSu, NhanSu } from "@/lib/nhan-su-operations";
import { ProjectTask } from "@/lib/project-operations";
import {
  fetchTeamWorkBundle,
  isExecutiveUser,
  MyWorkAlertLevel,
  notifyMyWorkUpdated,
  quickUpdateMyMaintenanceTask,
  quickUpdateMyProjectTask,
  quickUpdateMyTicket,
  resolveUserTeam,
  TeamWorkBundle,
  TeamWorkMaintenanceTaskItem,
  TeamWorkProjectTaskItem,
  TeamWorkTicketItem,
  UNASSIGNED_TEAM_LABEL,
} from "@/lib/my-work-operations";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FolderKanban,
  Globe2,
  Pencil,
  RefreshCw,
  Save,
  Search,
  User,
  UsersRound,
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
  | { kind: "ticket"; item: TeamWorkTicketItem }
  | { kind: "maintenance"; item: TeamWorkMaintenanceTaskItem }
  | { kind: "project"; item: TeamWorkProjectTaskItem };

const ALL_TEAMS_KEY = "__ALL__";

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

function normalizeCompare(raw?: string | null): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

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

export default function TeamWorkPage() {
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [nhanSuList, setNhanSuList] = useState<NhanSu[]>([]);
  const [nhanSuLoaded, setNhanSuLoaded] = useState(false);

  const [bundle, setBundle] = useState<TeamWorkBundle>({
    tickets: [],
    maintenanceTasks: [],
    projectTasks: [],
    teams: [],
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Selected team scope ("__ALL__" for Ban Giám Đốc overall, or exact team name)
  const [selectedTeam, setSelectedTeam] = useState<string>("");
  const [selectedMember, setSelectedMember] = useState<string>("__ALL__");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [search, setSearch] = useState("");

  // Quick-update modal states
  const [editing, setEditing] = useState<EditingItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  const [tkStatus, setTkStatus] = useState("In progress");
  const [tkUpdateNote, setTkUpdateNote] = useState("");

  const [mtStatus, setMtStatus] = useState("Đang thực hiện");
  const [mtProgress, setMtProgress] = useState<number>(0);
  const [mtStartDate, setMtStartDate] = useState("");
  const [mtEndDate, setMtEndDate] = useState("");
  const [mtNotes, setMtNotes] = useState("");

  const [pjStatus, setPjStatus] = useState<ProjectTask["status"]>("In Progress");
  const [pjProgress, setPjProgress] = useState<number>(0);
  const [pjActualStart, setPjActualStart] = useState("");
  const [pjActualEnd, setPjActualEnd] = useState("");
  const [pjNotes, setPjNotes] = useState("");

  useEffect(() => {
    const user = getCurrentUser();
    setCurrentUser(user);
    fetchNhanSu()
      .then((list) => {
        setNhanSuList(list || []);
      })
      .catch(() => {})
      .finally(() => setNhanSuLoaded(true));
  }, []);

  const isExecutive = useMemo(
    () => isExecutiveUser(currentUser, nhanSuList),
    [currentUser, nhanSuList]
  );

  const myTeam = useMemo(
    () => resolveUserTeam(currentUser, nhanSuList),
    [currentUser, nhanSuList]
  );

  // Initialize default team once user & nhanSu are loaded
  useEffect(() => {
    if (!currentUser || !nhanSuLoaded) return;
    setSelectedTeam((prev) => {
      if (prev) return prev;
      if (isExecutive) {
        const myTeamNorm = normalizeCompare(myTeam);
        // Default to own operational team if user has one (not Ban Giám Đốc), otherwise Tổng thể
        if (myTeam && !myTeamNorm.includes("ban giam doc")) {
          return myTeam;
        }
        return ALL_TEAMS_KEY;
      }
      return myTeam || ALL_TEAMS_KEY;
    });
  }, [currentUser, nhanSuLoaded, isExecutive, myTeam]);

  // Reset member filter when switching team
  useEffect(() => {
    setSelectedMember("__ALL__");
  }, [selectedTeam]);

  const loadData = async (isManualRefresh = false) => {
    if (!nhanSuLoaded) return;
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await fetchTeamWorkBundle(nhanSuList, isManualRefresh);
      setBundle(data);
      if (isManualRefresh) {
        notifyMyWorkUpdated();
      }
    } catch (err) {
      console.error("Error loading Team Work:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (nhanSuLoaded) {
      loadData(false);
    }
  }, [nhanSuLoaded, nhanSuList.length]);

  // Effective team scope: non-executives are strictly locked to their own team
  const effectiveTeam = isExecutive ? selectedTeam || ALL_TEAMS_KEY : myTeam;
  const isViewingAllTeams = isExecutive && effectiveTeam === ALL_TEAMS_KEY;

  // Build team summary metrics for Executive team filter pills & dropdown
  const teamStatsList = useMemo(() => {
    const map = new Map<
      string,
      { name: string; memberCount: number; active: number; overdue: number; red: number }
    >();

    bundle.teams.forEach((t) => {
      map.set(normalizeCompare(t.name), {
        name: t.name,
        memberCount: t.memberCount,
        active: 0,
        overdue: 0,
        red: 0,
      });
    });

    const addItem = (teamNames: string[], isCompleted: boolean, isOverdue: boolean, alertLevel: MyWorkAlertLevel) => {
      if (isCompleted) return;
      teamNames.forEach((tn) => {
        const key = normalizeCompare(tn);
        let entry = map.get(key);
        if (!entry) {
          entry = { name: tn, memberCount: 0, active: 0, overdue: 0, red: 0 };
          map.set(key, entry);
        }
        entry.active++;
        if (isOverdue) entry.overdue++;
        if (alertLevel === "red") entry.red++;
      });
    };

    bundle.tickets.forEach((t) => addItem(t.teamNames, t.isCompleted, t.isOverdue, t.alertLevel));
    bundle.maintenanceTasks.forEach((m) => addItem(m.teamNames, m.isCompleted, m.isOverdue, m.alertLevel));
    bundle.projectTasks.forEach((p) => addItem(p.teamNames, p.isCompleted, p.isOverdue, p.alertLevel));

    return Array.from(map.values()).sort((a, b) => {
      if (a.name === UNASSIGNED_TEAM_LABEL) return 1;
      if (b.name === UNASSIGNED_TEAM_LABEL) return -1;
      if (b.active !== a.active) return b.active - a.active;
      return a.name.localeCompare(b.name, "vi");
    });
  }, [bundle]);

  const activeTotalAllTeams = useMemo(() => {
    return (
      bundle.tickets.filter((t) => !t.isCompleted).length +
      bundle.maintenanceTasks.filter((m) => !m.isCompleted).length +
      bundle.projectTasks.filter((p) => !p.isCompleted).length
    );
  }, [bundle]);

  // Filter items by selected Team first (this is the baseline for KPIs and Member list)
  const matchesTeam = (teamNames: string[]) => {
    if (isViewingAllTeams) return true;
    if (!effectiveTeam) return false;
    const targetNorm = normalizeCompare(effectiveTeam);
    return teamNames.some((tn) => normalizeCompare(tn) === targetNorm);
  };

  const teamScopedTickets = useMemo(
    () => bundle.tickets.filter((t) => matchesTeam(t.teamNames)),
    [bundle.tickets, effectiveTeam, isViewingAllTeams]
  );

  const teamScopedMaintenance = useMemo(
    () => bundle.maintenanceTasks.filter((m) => matchesTeam(m.teamNames)),
    [bundle.maintenanceTasks, effectiveTeam, isViewingAllTeams]
  );

  const teamScopedProjects = useMemo(
    () => bundle.projectTasks.filter((p) => matchesTeam(p.teamNames)),
    [bundle.projectTasks, effectiveTeam, isViewingAllTeams]
  );

  // Members in current team scope (from nhan_su + any assignee present in tasks)
  const teamMembers = useMemo(() => {
    const set = new Set<string>();
    nhanSuList.forEach((ns) => {
      if (!ns.ten_nhan_su) return;
      if (isViewingAllTeams || (effectiveTeam && normalizeCompare(ns.bo_phan) === normalizeCompare(effectiveTeam))) {
        set.add(ns.ten_nhan_su.trim());
      }
    });
    teamScopedTickets.forEach((t) => t.matchedMembers.forEach((m) => set.add(m)));
    teamScopedMaintenance.forEach((m) => m.matchedMembers.forEach((n) => set.add(n)));
    teamScopedProjects.forEach((p) => p.matchedMembers.forEach((n) => set.add(n)));
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [nhanSuList, effectiveTeam, isViewingAllTeams, teamScopedTickets, teamScopedMaintenance, teamScopedProjects]);

  const matchesMember = (matchedMembers: string[], assigneeDisplay: string) => {
    if (selectedMember === "__ALL__") return true;
    const target = normalizeCompare(selectedMember);
    if (matchedMembers.some((m) => normalizeCompare(m) === target)) return true;
    return normalizeCompare(assigneeDisplay).includes(target);
  };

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
    return teamScopedTickets.filter((t) => {
      if (!matchesMember(t.matchedMembers, t.assigneeDisplay)) return false;
      if (!matchesStatus(t.isCompleted, t.isOverdue, t.alertLevel)) return false;
      if (!q) return true;
      return (
        t.ticketId.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.customerName.toLowerCase().includes(q) ||
        t.assigneeDisplay.toLowerCase().includes(q) ||
        t.teamNames.some((tn) => tn.toLowerCase().includes(q)) ||
        t.status.toLowerCase().includes(q)
      );
    });
  }, [teamScopedTickets, selectedMember, statusFilter, q]);

  const filteredMaintenance = useMemo(() => {
    return teamScopedMaintenance.filter((m) => {
      if (!matchesMember(m.matchedMembers, m.assigneeDisplay)) return false;
      if (!matchesStatus(m.isCompleted, m.isOverdue, m.alertLevel)) return false;
      if (!q) return true;
      return (
        m.planCode.toLowerCase().includes(q) ||
        m.planTitle.toLowerCase().includes(q) ||
        m.customerName.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.assigneeDisplay.toLowerCase().includes(q) ||
        m.teamNames.some((tn) => tn.toLowerCase().includes(q)) ||
        (m.parentTaskName || "").toLowerCase().includes(q)
      );
    });
  }, [teamScopedMaintenance, selectedMember, statusFilter, q]);

  const filteredProjectTasks = useMemo(() => {
    return teamScopedProjects.filter((p) => {
      if (!matchesMember(p.matchedMembers, p.assigneeDisplay)) return false;
      if (!matchesStatus(p.isCompleted, p.isOverdue, p.alertLevel)) return false;
      if (!q) return true;
      return (
        p.projectCode.toLowerCase().includes(q) ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectCustomer.toLowerCase().includes(q) ||
        p.title.toLowerCase().includes(q) ||
        p.assigneeDisplay.toLowerCase().includes(q) ||
        p.teamNames.some((tn) => tn.toLowerCase().includes(q)) ||
        (p.taskIndex || "").toLowerCase().includes(q)
      );
    });
  }, [teamScopedProjects, selectedMember, statusFilter, q]);

  const groupedProjects = useMemo(() => {
    const map = new Map<
      string,
      {
        projectId: string;
        projectCode: string;
        projectName: string;
        projectCustomer: string;
        projectStatus: string;
        href: string;
        tasks: TeamWorkProjectTaskItem[];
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
          projectStatus: pt.projectStatus,
          href: pt.href,
          tasks: [pt],
        });
      }
    });
    return Array.from(map.values());
  }, [filteredProjectTasks]);

  const stale48hTickets = useMemo(
    () =>
      teamScopedTickets.filter(
        (t) => t.isStale48h && matchesMember(t.matchedMembers, t.assigneeDisplay)
      ),
    [teamScopedTickets, selectedMember]
  );

  const kpi = useMemo(() => {
    const scopedTk = teamScopedTickets.filter((t) => matchesMember(t.matchedMembers, t.assigneeDisplay));
    const scopedMt = teamScopedMaintenance.filter((m) => matchesMember(m.matchedMembers, m.assigneeDisplay));
    const scopedPj = teamScopedProjects.filter((p) => matchesMember(p.matchedMembers, p.assigneeDisplay));

    const activeTickets = scopedTk.filter((t) => !t.isCompleted).length;
    const activeMaint = scopedMt.filter((m) => !m.isCompleted).length;
    const activeProj = scopedPj.filter((p) => !p.isCompleted).length;
    const overdueTotal =
      scopedTk.filter((t) => t.isOverdue).length +
      scopedMt.filter((m) => m.isOverdue).length +
      scopedPj.filter((p) => p.isOverdue).length;
    const yellowTotal =
      scopedTk.filter((t) => !t.isCompleted && t.alertLevel === "yellow").length +
      scopedMt.filter((m) => !m.isCompleted && m.alertLevel === "yellow").length +
      scopedPj.filter((p) => !p.isCompleted && p.alertLevel === "yellow").length;
    const redTotal =
      scopedTk.filter((t) => !t.isCompleted && t.alertLevel === "red").length +
      scopedMt.filter((m) => !m.isCompleted && m.alertLevel === "red").length +
      scopedPj.filter((p) => !p.isCompleted && p.alertLevel === "red").length;

    return {
      totalActive: activeTickets + activeMaint + activeProj,
      totalAll: scopedTk.length + scopedMt.length + scopedPj.length,
      activeTickets,
      totalTickets: scopedTk.length,
      activeMaint,
      totalMaint: scopedMt.length,
      activeProj,
      totalProj: scopedPj.length,
      overdueTotal,
      yellowTotal,
      redTotal,
    };
  }, [teamScopedTickets, teamScopedMaintenance, teamScopedProjects, selectedMember]);

  // Quick-update modals
  const openEditTicket = (item: TeamWorkTicketItem) => {
    setTkStatus(item.status || "In progress");
    setTkUpdateNote("");
    setSaveFeedback(null);
    setEditing({ kind: "ticket", item });
  };

  const openEditMaintenance = (item: TeamWorkMaintenanceTaskItem) => {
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

  const openEditProjectTask = (item: TeamWorkProjectTaskItem) => {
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

  const activeTeamsForQuickBar = useMemo(
    () => teamStatsList.filter((t) => t.active > 0 || normalizeCompare(t.name) === normalizeCompare(effectiveTeam)),
    [teamStatsList, effectiveTeam]
  );

  return (
    <MainLayout>
      <Header
        title="Công việc của team"
        description={
          isExecutive
            ? isViewingAllTeams
              ? "Tổng thể toàn bộ Ticket, Bảo trì và Dự án của tất cả các team trong công ty."
              : `Đang xem công việc của team: ${effectiveTeam}`
            : effectiveTeam
            ? `Theo dõi toàn bộ Ticket, Bảo trì và Dự án của team ${effectiveTeam}.`
            : "Theo dõi toàn bộ công việc được phân công trong team của bạn."
        }
      />

      <div className="space-y-4 text-sm text-[#1b2230]">
        {/* Team Scope Bar (Executive: Full filter per team + Tổng thể; Staff: Own team badge) */}
        <div className="bg-white border border-[#dde1e8] rounded-xl px-4 py-2.5 flex flex-col gap-2.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <Building2 size={14} className="text-teal-600" />
                <span>Phạm vi xem:</span>
              </div>

              {isExecutive ? (
                <div className="flex flex-wrap items-center gap-2">
                  {/* Overall button */}
                  <button
                    type="button"
                    onClick={() => setSelectedTeam(ALL_TEAMS_KEY)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      isViewingAllTeams
                        ? "bg-teal-600 text-white border-teal-700 shadow-2xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300"
                    }`}
                  >
                    <Globe2 size={13} />
                    <span>Tổng thể (Tất cả team)</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                        isViewingAllTeams ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {activeTotalAllTeams}
                    </span>
                  </button>

                  {/* Full dropdown for all teams */}
                  <select
                    value={effectiveTeam}
                    onChange={(e) => setSelectedTeam(e.target.value)}
                    className="h-8 px-2.5 rounded-lg border border-[#cfd5df] bg-white text-xs font-semibold text-[#1b2230] focus:outline-none focus:border-teal-600 cursor-pointer"
                    aria-label="Chọn team cần xem"
                  >
                    <option value={ALL_TEAMS_KEY}>
                      Tổng thể — Tất cả team ({activeTotalAllTeams} đang làm)
                    </option>
                    {teamStatsList.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.name} ({t.active} đang làm
                        {t.overdue > 0 ? ` · ${t.overdue} quá hạn` : ""})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs font-bold">
                  <UsersRound size={13} />
                  <span>{effectiveTeam || "Chưa gán bộ phận"}</span>
                  <span className="text-[11px] font-medium text-teal-600">
                    ({teamMembers.length} thành viên)
                  </span>
                </span>
              )}
            </div>

            {isExecutive && (
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full">
                Chế độ Ban Giám Đốc · Xem từng team &amp; Tổng thể
              </span>
            )}
          </div>

          {/* Quick Team Pills for Ban Giám Đốc */}
          {isExecutive && activeTeamsForQuickBar.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
              <span className="text-[11px] text-slate-400 font-medium mr-1">Chọn nhanh team:</span>
              {activeTeamsForQuickBar.map((t) => {
                const isSelected = !isViewingAllTeams && normalizeCompare(effectiveTeam) === normalizeCompare(t.name);
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => setSelectedTeam(t.name)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer ${
                      isSelected
                        ? "bg-[#1f4fd1] text-white border-[#1f4fd1]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50 hover:border-blue-300"
                    }`}
                  >
                    <span>{t.name}</span>
                    <span
                      className={`px-1.5 rounded-full text-[10px] font-bold ${
                        isSelected ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {t.active}
                    </span>
                    {t.overdue > 0 && (
                      <span
                        className={`px-1.5 rounded-full text-[10px] font-bold ${
                          isSelected
                            ? "bg-red-500 text-white"
                            : "bg-red-100 text-red-700"
                        }`}
                        title={`${t.overdue} task quá hạn`}
                      >
                        !{t.overdue}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Missing Team Notice for regular user without bo_phan */}
        {!loading && !isExecutive && !effectiveTeam && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 text-xs text-amber-900 flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>
              Tài khoản của bạn chưa được gán <strong>Bộ phận / Team</strong> trong Danh sách Nhân sự. Vui lòng liên hệ quản trị viên cập nhật bộ phận để xem công việc của team.
            </span>
          </div>
        )}

        {/* Top Compact KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <div className="bg-white border border-[#dde1e8] rounded-xl px-3.5 py-2.5">
            <div className="text-[11px] font-medium text-[#525b6b] flex items-center justify-between">
              <span>Việc đang thực hiện</span>
              <ClipboardCheck size={13} className="text-[#1f4fd1]" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold text-[#1b2230] tabular-nums">
                {kpi.totalActive}
              </span>
              <span className="text-[11px] text-[#525b6b]">/ {kpi.totalAll} tổng</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setCategory("tickets")}
            className={`text-left bg-white border rounded-xl px-3.5 py-2.5 transition cursor-pointer ${
              category === "tickets"
                ? "border-[#1f4fd1] ring-1 ring-[#1f4fd1]/20"
                : "border-[#dde1e8] hover:border-slate-300"
            }`}
          >
            <div className="text-[11px] font-medium text-[#525b6b] flex items-center justify-between">
              <span>Ticket của team</span>
              <AlertCircle size={13} className="text-blue-600" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold text-[#1a3f9e] tabular-nums">
                {kpi.activeTickets}
              </span>
              <span className="text-[11px] text-[#525b6b]">đang mở ({kpi.totalTickets})</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategory("maintenance")}
            className={`text-left bg-white border rounded-xl px-3.5 py-2.5 transition cursor-pointer ${
              category === "maintenance"
                ? "border-[#1f4fd1] ring-1 ring-[#1f4fd1]/20"
                : "border-[#dde1e8] hover:border-slate-300"
            }`}
          >
            <div className="text-[11px] font-medium text-[#525b6b] flex items-center justify-between">
              <span>Bảo trì &amp; Task con</span>
              <Wrench size={13} className="text-teal-600" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold text-teal-700 tabular-nums">
                {kpi.activeMaint}
              </span>
              <span className="text-[11px] text-[#525b6b]">chưa xong ({kpi.totalMaint})</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCategory("projects")}
            className={`text-left bg-white border rounded-xl px-3.5 py-2.5 transition cursor-pointer ${
              category === "projects"
                ? "border-[#1f4fd1] ring-1 ring-[#1f4fd1]/20"
                : "border-[#dde1e8] hover:border-slate-300"
            }`}
          >
            <div className="text-[11px] font-medium text-[#525b6b] flex items-center justify-between">
              <span>Dự án &amp; Task</span>
              <FolderKanban size={13} className="text-indigo-600" />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="text-xl font-bold text-indigo-700 tabular-nums">
                {kpi.activeProj}
              </span>
              <span className="text-[11px] text-[#525b6b]">chưa xong ({kpi.totalProj})</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setCategory("all");
              setStatusFilter("overdue");
            }}
            className={`text-left border rounded-xl px-3.5 py-2.5 transition cursor-pointer ${
              kpi.overdueTotal > 0
                ? "bg-red-50/60 border-red-200 hover:border-red-300"
                : "bg-white border-[#dde1e8] hover:border-slate-300"
            }`}
          >
            <div className="text-[11px] font-medium text-[#525b6b] flex items-center justify-between">
              <span className={kpi.overdueTotal > 0 ? "text-red-700" : ""}>Quá hạn</span>
              <AlertTriangle
                size={13}
                className={kpi.overdueTotal > 0 ? "text-red-600" : "text-slate-400"}
              />
            </div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span
                className={`text-xl font-bold tabular-nums ${
                  kpi.overdueTotal > 0 ? "text-red-600" : "text-emerald-700"
                }`}
              >
                {kpi.overdueTotal}
              </span>
              {kpi.redTotal > 0 && (
                <span className="text-[11px] text-red-600 font-semibold">
                  ({kpi.redTotal} &gt;48h)
                </span>
              )}
            </div>
          </button>
        </div>

        {/* Filter & Toolbar */}
        <div className="bg-white border border-[#dde1e8] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
          {/* Category Segmented Tabs + Status Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex bg-[#e6e9ef] p-0.5 rounded-lg text-xs font-semibold">
              {(
                [
                  {
                    id: "all",
                    label: `Tất cả (${
                      filteredTickets.length +
                      filteredMaintenance.length +
                      filteredProjectTasks.length
                    })`,
                  },
                  { id: "tickets", label: `Ticket (${filteredTickets.length})` },
                  { id: "maintenance", label: `Bảo trì (${filteredMaintenance.length})` },
                  { id: "projects", label: `Dự án (${filteredProjectTasks.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  className={`px-3 py-1.5 rounded-md transition cursor-pointer ${
                    category === tab.id
                      ? "bg-[#1f4fd1] text-white shadow-2xs"
                      : "text-[#1b2230] hover:bg-white/60"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="h-8 px-2.5 rounded-lg border border-[#cfd5df] bg-white text-xs font-semibold text-[#1b2230] focus:outline-none focus:border-[#1f4fd1] cursor-pointer"
              aria-label="Lọc theo trạng thái"
            >
              <option value="active">Chưa hoàn thành</option>
              <option value="due_not_started">Đến hạn chưa thực hiện (Vàng)</option>
              <option value="overdue_48h">Hết hạn ≤ 48h chưa update (Cam)</option>
              <option value="overdue_over_48h">Hết hạn &gt; 48h chưa update (Đỏ)</option>
              <option value="overdue">Tất cả quá hạn</option>
              <option value="all">Tất cả trạng thái</option>
              <option value="completed">Đã hoàn thành</option>
            </select>
          </div>

          {/* Right Controls: Member Filter + Search + Refresh */}
          <div className="flex flex-wrap items-center gap-2">
            {teamMembers.length > 0 && (
              <div className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#cfd5df] bg-slate-50 text-xs">
                <User size={13} className="text-slate-500 shrink-0" />
                <select
                  value={selectedMember}
                  onChange={(e) => setSelectedMember(e.target.value)}
                  className="bg-transparent font-semibold text-[#1b2230] focus:outline-none max-w-[170px] cursor-pointer"
                  title="Lọc theo thành viên"
                >
                  <option value="__ALL__">Tất cả thành viên ({teamMembers.length})</option>
                  {teamMembers.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã, tiêu đề, KH, người làm..."
                className="h-8 pl-8 pr-3 w-52 rounded-lg border border-[#cfd5df] text-xs focus:outline-none focus:border-[#1f4fd1]"
              />
            </div>

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="h-8 px-2.5 rounded-lg border border-[#cfd5df] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1b2230] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={13} className={refreshing ? "animate-spin" : ""} />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        {/* 48h No-Update Ticket Alert Banner */}
        {!loading && stale48hTickets.length > 0 && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-2xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950 space-y-1">
                <div className="font-bold text-sm text-amber-900">
                  Cảnh báo: Có {stale48hTickets.length} Ticket quá 48 giờ chưa có cập nhật mới!
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {stale48hTickets.slice(0, 10).map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => openEditTicket(tk)}
                      className="px-2 py-0.5 rounded-md bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                      title={`Người thực hiện: ${tk.assigneeDisplay} — Bấm để cập nhật`}
                    >
                      <span>{tk.ticketId}</span>
                      <span className="text-slate-500 font-normal">({tk.assigneeDisplay})</span>
                      <span className="text-red-600 font-bold">{tk.hoursSinceUpdate}h</span>
                    </button>
                  ))}
                  {stale48hTickets.length > 10 && (
                    <span className="text-[11px] text-amber-800 self-center">
                      +{stale48hTickets.length - 10} ticket khác
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="bg-white border border-[#dde1e8] rounded-xl p-12 text-center text-xs text-slate-500 flex flex-col items-center gap-2">
            <RefreshCw size={20} className="animate-spin text-[#1f4fd1]" />
            <span>Đang tổng hợp công việc của team...</span>
          </div>
        ) : (
          <div className="space-y-5">
            {/* SECTION 1: TICKETS */}
            {(category === "all" || category === "tickets") && (
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="px-4 py-2.5 bg-blue-50/50 border-b border-blue-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlertCircle size={15} className="text-blue-600" />
                    <h3 className="text-sm font-bold text-slate-800">Danh sách Ticket</h3>
                    <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[11px] font-bold">
                      {filteredTickets.length}
                    </span>
                  </div>
                  <Link
                    href="/tickets"
                    className="text-xs font-semibold text-blue-600 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Quản lý Ticket</span>
                    <ExternalLink size={12} />
                  </Link>
                </div>

                {filteredTickets.length === 0 ? (
                  <div className="py-7 text-center text-xs text-slate-400">
                    Không có Ticket nào phù hợp bộ lọc hiện tại.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[1080px]">
                      <thead>
                        <tr className="bg-[#eff6ff] text-slate-700 text-xs font-semibold border-b border-blue-200/80">
                          <th className="py-2.5 px-3 w-36 border-r border-blue-200/70">Mã Ticket</th>
                          <th className="py-2.5 px-3 border-r border-blue-200/70">Tiêu đề</th>
                          <th className="py-2.5 px-3 min-w-[220px] border-r border-blue-200/70">Khách hàng</th>
                          <th className="py-2.5 px-3 w-44 border-r border-blue-200/70">Người thực hiện</th>
                          <th className="py-2.5 px-3 w-32 border-r border-blue-200/70">Mức / SLA</th>
                          <th className="py-2.5 px-3 w-44 border-r border-blue-200/70">Duration / Cập nhật</th>
                          <th className="py-2.5 px-3 w-32 border-r border-blue-200/70 text-center">Trạng thái</th>
                          <th className="py-2.5 px-3 w-32 text-center">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {filteredTickets.map((tk) => (
                          <tr
                            key={tk.id}
                            onClick={() => openEditTicket(tk)}
                            className={`transition-colors cursor-pointer ${
                              tk.isStale48h
                                ? "bg-amber-50/60 hover:bg-amber-100/60"
                                : "bg-white hover:bg-blue-50/40"
                            }`}
                          >
                            <td className="py-2.5 px-3 font-semibold text-[#1f4fd1] whitespace-nowrap border-r border-slate-200 align-top">
                              {tk.ticketId}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 align-top">
                              <div className="font-medium text-[#1b2230] leading-snug">
                                {tk.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                {tk.isOverdue && (
                                  <span className="px-1.5 py-0.5 rounded bg-red-50 border border-red-200 text-[10px] font-bold text-red-700 inline-flex items-center gap-1">
                                    <AlertTriangle size={10} /> Quá hạn SLA
                                  </span>
                                )}
                                {tk.isStale48h && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-bold text-amber-900 inline-flex items-center gap-1">
                                    <AlertTriangle size={10} /> Quá 48h chưa cập nhật ({tk.hoursSinceUpdate}h)
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-700 border-r border-slate-200 whitespace-normal break-words leading-snug align-top">
                              {tk.customerName}
                            </td>
                            <td className="py-2.5 px-3 text-xs border-r border-slate-200 align-top">
                              <div className="font-semibold text-slate-800 leading-snug">
                                {tk.assigneeDisplay}
                              </div>
                              {isViewingAllTeams && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {tk.teamNames.map((tn) => (
                                    <span
                                      key={tn}
                                      className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-medium"
                                    >
                                      {tn}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap border-r border-slate-200 align-top">
                              {tk.priority}
                              {tk.sla && tk.sla !== "—" ? ` · ${tk.sla}` : ""}
                            </td>
                            <td className="py-2.5 px-3 text-xs border-r border-slate-200 align-top whitespace-nowrap">
                              <div className="font-semibold text-slate-800 inline-flex items-center gap-1 tabular-nums">
                                <Clock size={12} className="text-blue-600 shrink-0" />
                                <span>{tk.durationLabel}</span>
                              </div>
                              <div
                                className={`text-[11px] mt-0.5 ${
                                  tk.isStale48h ? "text-red-600 font-bold" : "text-slate-500"
                                }`}
                              >
                                {tk.isStale48h
                                  ? `⚠ ${tk.hoursSinceUpdate}h chưa cập nhật`
                                  : tk.hoursSinceUpdate === 0
                                  ? "Cập nhật vừa xong"
                                  : `Cập nhật ${tk.hoursSinceUpdate}h trước`}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200 text-center align-top">
                              <span
                                className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusPillClass(
                                  tk.isCompleted,
                                  tk.isOverdue,
                                  tk.isCompleted ? 100 : 50
                                )}`}
                              >
                                {tk.status}
                              </span>
                            </td>
                            <td
                              className="py-2.5 px-3 text-center whitespace-nowrap align-top"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditTicket(tk)}
                                  className="px-2 py-1 rounded-md border border-[#cfd5df] bg-white hover:bg-blue-50 hover:border-blue-300 text-xs font-semibold text-[#1b2230] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil size={11} />
                                  <span>Cập nhật</span>
                                </button>
                                <Link
                                  href={tk.href}
                                  className="p-1.5 rounded-md border border-[#cfd5df] bg-white hover:bg-slate-100 text-[#1f4fd1]"
                                  title="Mở chi tiết Ticket"
                                >
                                  <ExternalLink size={13} />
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
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="px-4 py-2.5 bg-teal-50/50 border-b border-teal-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wrench size={15} className="text-teal-600" />
                    <h3 className="text-sm font-bold text-slate-800">
                      Danh sách Bảo trì &amp; Task con
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-700 text-[11px] font-bold">
                      {filteredMaintenance.length}
                    </span>
                  </div>
                  <Link
                    href="/maintenance"
                    className="text-xs font-semibold text-teal-700 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Kế hoạch Bảo trì</span>
                    <ExternalLink size={12} />
                  </Link>
                </div>

                {filteredMaintenance.length === 0 ? (
                  <div className="py-7 text-center text-xs text-slate-400">
                    Không có kế hoạch bảo trì hoặc task con nào phù hợp bộ lọc hiện tại.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[1080px]">
                      <thead>
                        <tr className="bg-[#f0fdfa] text-slate-700 text-xs font-semibold border-b border-teal-200/80">
                          <th className="py-2.5 px-3 w-44 border-r border-teal-200/70">Kế hoạch / Lần</th>
                          <th className="py-2.5 px-3 border-r border-teal-200/70">Công việc (Task con)</th>
                          <th className="py-2.5 px-3 min-w-[210px] border-r border-teal-200/70">Khách hàng</th>
                          <th className="py-2.5 px-3 w-44 border-r border-teal-200/70">Người thực hiện</th>
                          <th className="py-2.5 px-3 w-40 border-r border-teal-200/70">Thời gian</th>
                          <th className="py-2.5 px-3 w-28 border-r border-teal-200/70">Tiến độ</th>
                          <th className="py-2.5 px-3 w-32 border-r border-teal-200/70 text-center">Trạng thái</th>
                          <th className="py-2.5 px-3 w-32 text-center">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {filteredMaintenance.map((mt) => (
                          <tr
                            key={mt.key}
                            onClick={() => openEditMaintenance(mt)}
                            className="bg-white hover:bg-teal-50/40 transition-colors cursor-pointer"
                          >
                            <td className="py-2.5 px-3 align-top border-r border-slate-200">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-teal-700 text-xs">{mt.planCode}</span>
                                <span className="px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-800 text-[10px] font-bold">
                                  Lần {mt.cycleNum}/{mt.totalCycles}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#525b6b] whitespace-normal break-words leading-snug mt-0.5">
                                {mt.planTitle}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 align-top">
                              {mt.parentTaskName && (
                                <div className="text-[11px] text-slate-400 leading-snug">
                                  {mt.parentTaskName} ↳
                                </div>
                              )}
                              <div className="font-medium text-[#1b2230] leading-snug">
                                {mt.title}
                              </div>
                              {mt.notes && (
                                <div className="text-[11px] text-[#525b6b] line-clamp-2 mt-0.5">
                                  Ghi chú: {mt.notes}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-700 border-r border-slate-200 whitespace-normal break-words leading-snug align-top">
                              {mt.customerName}
                            </td>
                            <td className="py-2.5 px-3 text-xs border-r border-slate-200 align-top">
                              <div className="font-semibold text-slate-800 leading-snug">
                                {mt.assigneeDisplay}
                              </div>
                              {isViewingAllTeams && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {mt.teamNames.map((tn) => (
                                    <span
                                      key={tn}
                                      className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-medium"
                                    >
                                      {tn}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap tabular-nums border-r border-slate-200 align-top">
                              {fmtShortDate(mt.startDate)}
                              {mt.endDate ? ` → ${fmtShortDate(mt.endDate)}` : ""}
                            </td>
                            <td className="py-2.5 px-3 border-r border-slate-200 align-top">
                              <div className="flex items-center gap-2 pt-0.5">
                                <div className="flex-1 h-2 rounded bg-[#e6e9ef] overflow-hidden">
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
                                <span className="text-xs font-semibold w-8 text-right tabular-nums">
                                  {mt.progress}%
                                </span>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap border-r border-slate-200 text-center align-top">
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${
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
                                  ? "Đến hạn · Chưa làm"
                                  : mt.progress > 0
                                  ? "Đang làm"
                                  : "Chưa làm"}
                              </span>
                            </td>
                            <td
                              className="py-2.5 px-3 text-center whitespace-nowrap align-top"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditMaintenance(mt)}
                                  className="px-2 py-1 rounded-md border border-[#cfd5df] bg-white hover:bg-teal-50 hover:border-teal-300 text-xs font-semibold text-[#1b2230] inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil size={11} />
                                  <span>Cập nhật</span>
                                </button>
                                <Link
                                  href={mt.href}
                                  className="p-1.5 rounded-md border border-[#cfd5df] bg-white hover:bg-slate-100 text-[#1f4fd1]"
                                  title="Mở trang Kế hoạch Bảo trì"
                                >
                                  <ExternalLink size={13} />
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
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="px-4 py-2.5 bg-indigo-50/50 border-b border-indigo-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FolderKanban size={15} className="text-indigo-600" />
                    <h3 className="text-sm font-bold text-slate-800">
                      Danh sách Dự án &amp; Task triển khai
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-bold">
                      {groupedProjects.length} dự án · {filteredProjectTasks.length} task
                    </span>
                  </div>
                  <Link
                    href="/projects"
                    className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
                  >
                    <span>Quản lý Dự án</span>
                    <ExternalLink size={12} />
                  </Link>
                </div>

                {groupedProjects.length === 0 ? (
                  <div className="py-7 text-center text-xs text-slate-400">
                    Không có Dự án hoặc Task dự án nào phù hợp bộ lọc hiện tại.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[1060px]">
                      <thead>
                        <tr className="bg-[#eef2ff] text-slate-700 text-xs font-semibold border-b border-indigo-200/80">
                          <th className="py-2.5 px-3 w-28 border-r border-indigo-200/70">STT / Plan</th>
                          <th className="py-2.5 px-3 border-r border-indigo-200/70">Công việc (Task dự án)</th>
                          <th className="py-2.5 px-3 w-48 border-r border-indigo-200/70">Người thực hiện</th>
                          <th className="py-2.5 px-3 w-48 border-r border-indigo-200/70">Thời gian (KH / TT)</th>
                          <th className="py-2.5 px-3 w-28 border-r border-indigo-200/70">Tiến độ</th>
                          <th className="py-2.5 px-3 w-32 border-r border-indigo-200/70 text-center">Trạng thái</th>
                          <th className="py-2.5 px-3 w-32 text-center">Thao tác</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-sm">
                        {groupedProjects.map((grp) => (
                          <React.Fragment key={grp.projectId}>
                            <tr className="bg-slate-50/80 border-b border-slate-200">
                              <td colSpan={7} className="px-4 py-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <span className="px-2 py-0.5 rounded bg-white border border-indigo-300 text-indigo-800 text-xs font-bold shrink-0">
                                      {grp.projectCode}
                                    </span>
                                    <Link
                                      href={grp.href}
                                      className="font-bold text-sm text-[#1b2230] hover:text-[#4338ca] hover:underline"
                                    >
                                      {grp.projectName}
                                    </Link>
                                    <span className="text-xs text-slate-600 whitespace-normal break-words">
                                      · {grp.projectCustomer}
                                    </span>
                                  </div>
                                  <Link
                                    href={grp.href}
                                    className="text-xs font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1 shrink-0"
                                  >
                                    <span>Mở Dự án</span>
                                    <ExternalLink size={12} />
                                  </Link>
                                </div>
                              </td>
                            </tr>

                            {grp.tasks.map((pt) => (
                              <tr
                                key={pt.key}
                                onClick={() =>
                                  pt.isProjectManagerOnly ? undefined : openEditProjectTask(pt)
                                }
                                className="bg-white hover:bg-indigo-50/35 transition-colors cursor-pointer"
                              >
                                <td className="py-2.5 px-3 w-28 text-xs text-[#525b6b] whitespace-nowrap border-r border-slate-200 align-top">
                                  <div className="font-semibold text-slate-700">
                                    {pt.taskIndex || "—"}
                                  </div>
                                  <div className="text-[10px] text-slate-400">{pt.planName}</div>
                                </td>
                                <td className="py-2.5 px-3 border-r border-slate-200 align-top">
                                  <div className="font-medium text-[#1b2230] leading-snug">
                                    {pt.title}
                                  </div>
                                  {pt.notes && (
                                    <div className="text-[11px] text-[#525b6b] line-clamp-2 mt-0.5">
                                      Ghi chú: {pt.notes}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-xs border-r border-slate-200 align-top">
                                  <div className="font-semibold text-slate-800 leading-snug">
                                    {pt.assigneeDisplay}
                                  </div>
                                  {isViewingAllTeams && (
                                    <div className="flex flex-wrap gap-1 mt-1">
                                      {pt.teamNames.map((tn) => (
                                        <span
                                          key={tn}
                                          className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-medium"
                                        >
                                          {tn}
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 w-48 text-xs text-slate-600 whitespace-nowrap tabular-nums border-r border-slate-200 align-top">
                                  <div>
                                    KH: {fmtShortDate(pt.startDate)} → {fmtShortDate(pt.endDate)}
                                  </div>
                                  {(pt.actualStartDate || pt.actualEndDate) && (
                                    <div className="text-[11px] text-blue-700 mt-0.5">
                                      TT: {fmtShortDate(pt.actualStartDate)} →{" "}
                                      {fmtShortDate(pt.actualEndDate)}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 w-28 border-r border-slate-200 align-top">
                                  <div className="flex items-center gap-2 pt-0.5">
                                    <div className="flex-1 h-2 rounded bg-[#e6e9ef] overflow-hidden">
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
                                    <span className="text-xs font-semibold w-8 text-right tabular-nums">
                                      {pt.progress}%
                                    </span>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 w-32 whitespace-nowrap border-r border-slate-200 text-center align-top">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold ${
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
                                      ? "Đến hạn · Chưa làm"
                                      : pt.progress > 0
                                      ? "Đang làm"
                                      : "Chưa làm"}
                                  </span>
                                </td>
                                <td
                                  className="py-2.5 px-3 w-32 text-center whitespace-nowrap align-top"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="inline-flex items-center gap-1.5">
                                    {!pt.isProjectManagerOnly && (
                                      <button
                                        type="button"
                                        onClick={() => openEditProjectTask(pt)}
                                        className="px-2 py-1 rounded-md border border-[#cfd5df] bg-white hover:bg-indigo-50 hover:border-indigo-300 text-xs font-semibold text-[#1b2230] inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Pencil size={11} />
                                        <span>Cập nhật</span>
                                      </button>
                                    )}
                                    <Link
                                      href={pt.href}
                                      className="p-1.5 rounded-md border border-[#cfd5df] bg-white hover:bg-slate-100 text-[#1f4fd1]"
                                      title="Mở chi tiết Dự án"
                                    >
                                      <ExternalLink size={13} />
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
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setEditing(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#dde1e8] shadow-xl w-full max-w-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-[#dde1e8] bg-slate-50/70 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#1f4fd1]">
                  {editing.kind === "ticket"
                    ? `Cập nhật nhanh Ticket · ${editing.item.ticketId}`
                    : editing.kind === "maintenance"
                    ? `Cập nhật nhanh Bảo trì · ${editing.item.planCode} (Lần ${editing.item.cycleNum})`
                    : `Cập nhật nhanh Dự án · ${editing.item.projectCode}`}
                </div>
                <h3 className="text-sm font-bold text-[#1b2230] mt-0.5 line-clamp-2">
                  {editing.item.title}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Người thực hiện: <strong className="text-slate-700">{editing.item.assigneeDisplay}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => !saving && setEditing(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveQuickUpdate} className="p-5 space-y-4 text-sm">
              {saveFeedback && (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {saveFeedback}
                </div>
              )}

              {editing.kind === "ticket" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                      Trạng thái Ticket (TT Status)
                    </label>
                    <select
                      value={tkStatus}
                      onChange={(e) => setTkStatus(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg border border-[#cfd5df] bg-white text-sm font-medium focus:outline-none focus:border-[#1f4fd1]"
                    >
                      {TICKET_STATUS_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                      Ghi chú xử lý mới (lưu vào lịch sử Troubleshooting)
                    </label>
                    <textarea
                      rows={4}
                      value={tkUpdateNote}
                      onChange={(e) => setTkUpdateNote(e.target.value)}
                      placeholder="Nhập tiến độ hoặc kết quả xử lý..."
                      className="w-full p-3 rounded-lg border border-[#cfd5df] text-sm focus:outline-none focus:border-[#1f4fd1]"
                    />
                  </div>
                </>
              )}

              {editing.kind === "maintenance" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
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
                        className="w-full h-9 px-3 rounded-lg border border-[#cfd5df] bg-white text-sm font-medium focus:outline-none focus:border-[#1f4fd1]"
                      >
                        {MAINT_TASK_STATUS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                        Tiến độ ({mtProgress}%)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={mtProgress}
                        onChange={(e) => {
                          const p = Number(e.target.value);
                          setMtProgress(p);
                          if (p >= 100) setMtStatus("Hoàn thành");
                          else if (p === 0) setMtStatus("Chưa thực hiện");
                          else setMtStatus("Đang thực hiện");
                        }}
                        className="w-full mt-2 accent-teal-600 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                        Ngày bắt đầu
                      </label>
                      <input
                        type="date"
                        value={mtStartDate}
                        onChange={(e) => setMtStartDate(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-[#cfd5df] text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                        Ngày kết thúc
                      </label>
                      <input
                        type="date"
                        value={mtEndDate}
                        onChange={(e) => setMtEndDate(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-[#cfd5df] text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  </div>
                  {!editing.item.isPlanLevel && (
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                        Ghi chú thực hiện
                      </label>
                      <textarea
                        rows={3}
                        value={mtNotes}
                        onChange={(e) => setMtNotes(e.target.value)}
                        placeholder="Nhập ghi chú, kết quả bảo trì..."
                        className="w-full p-3 rounded-lg border border-[#cfd5df] text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  )}
                </>
              )}

              {editing.kind === "project" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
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
                        className="w-full h-9 px-3 rounded-lg border border-[#cfd5df] bg-white text-sm font-medium focus:outline-none focus:border-[#1f4fd1]"
                      >
                        {PROJECT_TASK_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                        Tiến độ ({pjProgress}%)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={pjProgress}
                        onChange={(e) => {
                          const p = Number(e.target.value);
                          setPjProgress(p);
                          if (p >= 100) setPjStatus("Completed");
                          else if (p === 0) setPjStatus("Todo");
                          else setPjStatus("In Progress");
                        }}
                        className="w-full mt-2 accent-indigo-600 cursor-pointer"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                        Thời gian bắt đầu TT
                      </label>
                      <input
                        type="date"
                        value={pjActualStart}
                        onChange={(e) => setPjActualStart(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-[#cfd5df] text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                        Thời gian kết thúc TT
                      </label>
                      <input
                        type="date"
                        value={pjActualEnd}
                        onChange={(e) => setPjActualEnd(e.target.value)}
                        className="w-full h-9 px-3 rounded-lg border border-[#cfd5df] text-sm focus:outline-none focus:border-[#1f4fd1]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#525b6b] mb-1">
                      Ghi chú
                    </label>
                    <textarea
                      rows={3}
                      value={pjNotes}
                      onChange={(e) => setPjNotes(e.target.value)}
                      placeholder="Nhập ghi chú tiến độ, vướng mắc..."
                      className="w-full p-3 rounded-lg border border-[#cfd5df] text-sm focus:outline-none focus:border-[#1f4fd1]"
                    />
                  </div>
                </>
              )}

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                <Link
                  href={editing.item.href}
                  className="text-xs font-semibold text-[#1f4fd1] hover:underline inline-flex items-center gap-1"
                >
                  <span>Mở trang chi tiết</span>
                  <ExternalLink size={12} />
                </Link>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setEditing(null)}
                    className="px-3.5 py-2 rounded-lg border border-[#cfd5df] bg-white hover:bg-slate-50 text-xs font-semibold text-[#1b2230] cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-[#1f4fd1] hover:bg-[#193fa8] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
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
