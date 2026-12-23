"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  createGroup,
  deleteGroup,
  fetchGroups,
  fetchUsers,
  updateGroup,
  UserGroup,
} from "@/lib/auth-operations";
import {
  AllGroupEmailPermissions,
  buildDefaultGroupEmailRules,
  EMAIL_MODULES_ORDER,
  EMAIL_NOTIFICATION_EVENTS,
  EmailEventKey,
  EmailNotificationScope,
  fetchAllGroupEmailPermissions,
  GroupEmailRuleMap,
  normalizeGroupEmailRules,
  saveGroupEmailPermissions,
} from "@/lib/email-config";
import {
  AllGroupGranularPerms,
  buildDefaultGrantsForGroup,
  buildDefaultGrantsForKind,
  deriveMenuPathsFromGrants,
  detectGroupPresetKind,
  fetchAllGroupGranularPermissions,
  getGroupScopeDescription,
  GroupGrantMap,
  GroupPresetKind,
  PERM_LEVEL_OPTIONS,
  PERMISSION_CATALOG,
  PERMISSION_MODULES,
  PermLevel,
  saveGroupGranularPermissions,
  sortGroupsForDisplay,
  SYSTEM_DEFAULT_GROUP_IDS,
} from "@/lib/permission-matrix";
import {
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Edit2,
  ExternalLink,
  Lock,
  Mail,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  Users,
  X,
  Zap,
} from "lucide-react";

export const SYSTEM_MENUS = [
  { path: "/dashboard", label: "Dashboard (Bảng điều khiển)" },
  { path: "/my-work", label: "Công việc của tôi (Ticket, Bảo trì & Dự án được gán)" },
  { path: "/team-work", label: "Công việc của team (Theo dõi công việc theo team/phòng ban)" },
  { path: "/requests", label: "Yêu cầu (Danh sách & Phân công)" },
  { path: "/tickets", label: "Quản lý Ticket (Xử lý vé hỗ trợ)" },
  { path: "/maintenance", label: "Dịch vụ Bảo trì (Kế hoạch định kỳ)" },
  { path: "/projects", label: "Triển khai Dự án (Plan & Dashboard)" },
  { path: "/customers", label: "Khách hàng (Danh sách đối tác)" },
  { path: "/contacts", label: "Liên hệ (Danh bạ khách hàng)" },
  { path: "/nhan-su", label: "Nhân sự (Quản lý nội bộ)" },
  { path: "/contracts", label: "Hợp đồng (Hồ sơ pháp lý)" },
  { path: "/sla", label: "Quản lý SLA (Mức độ cam kết dịch vụ)" },
  { path: "/users", label: "Administrator (Quản trị người dùng & phân quyền)" },
  { path: "/system", label: "Backup / Restore (Sao lưu & Phục hồi dữ liệu)" },
  { path: "/settings", label: "Setting (Cấu hình lưu trữ & Nhật ký hoạt động)" },
  { path: "/portal", label: "Cổng dịch vụ Khách hàng (Portal)" },
];

export const ROLES: Array<{ value: UserGroup["role"]; label: string }> = [
  { value: "Admin", label: "Quản trị viên (Admin)" },
  { value: "PM", label: "Quản lý dịch vụ (SC, PM)" },
  { value: "Technical", label: "Kỹ thuật" },
  { value: "Customer", label: "Khách hàng" },
];

const CREATE_PRESETS: Array<{
  id: GroupPresetKind;
  label: string;
  defaultName: string;
  defaultDesc: string;
  role: UserGroup["role"];
}> = [
  {
    id: "bod",
    label: "Ban Giám Đốc (BOD)",
    defaultName: "Ban Giám Đốc",
    defaultDesc: "Xem tổng thể toàn công ty, báo cáo dự án, SLA, hợp đồng và công việc các team.",
    role: "PM",
  },
  {
    id: "sc_pm",
    label: "Quản lý dịch vụ (SC, PM)",
    defaultName: "Quản lý dịch vụ (SC, PM)",
    defaultDesc: "Điều phối yêu cầu, tạo Ticket, phân công nhân sự, quản lý bảo trì & dự án.",
    role: "PM",
  },
  {
    id: "technical",
    label: "Kỹ thuật (Không tạo TK/SR, chỉ tạo TR)",
    defaultName: "Đội Kỹ thuật & Support",
    defaultDesc: "Xử lý Ticket, bảo trì, dự án theo team; không tạo mới Ticket/SR, chỉ tạo Task Request.",
    role: "Technical",
  },
  {
    id: "customer",
    label: "Khách hàng (Portal)",
    defaultName: "Khách hàng Doanh nghiệp",
    defaultDesc: "Chỉ truy cập Cổng dịch vụ Khách hàng (/portal) trong phạm vi đơn vị mình.",
    role: "Customer",
  },
  {
    id: "custom",
    label: "Nhóm tự tạo (Mặc định chỉ xem cơ bản)",
    defaultName: "",
    defaultDesc: "Nhóm phân quyền tùy chỉnh (VD: Kinh doanh/AM, HC-NS, Ban ISO, Kế toán, Team Lead).",
    role: "Technical",
  },
];

export default function GroupPermissions() {
  const [groups, setGroups] = useState<UserGroup[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>("");

  // Granular permissions map (per group)
  const [allGranular, setAllGranular] = useState<AllGroupGranularPerms>({});
  const [currentGrants, setCurrentGrants] = useState<GroupGrantMap>({});

  // Email rules map (per group)
  const [allEmailPerms, setAllEmailPerms] = useState<AllGroupEmailPermissions>({});
  const [selectedEmailRules, setSelectedEmailRules] = useState<GroupEmailRuleMap | null>(null);

  // Dual-listbox shuttle UI state
  const [subView, setSubView] = useState<"matrix" | "email">("matrix");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});

  // Save & feedback
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Create / Edit Group Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [modalPreset, setModalPreset] = useState<GroupPresetKind>("custom");
  const [modalForm, setModalForm] = useState({
    id: "",
    name: "",
    description: "",
    role: "Technical" as UserGroup["role"],
  });
  const [modalError, setModalError] = useState("");

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || groups[0] || null,
    [groups, activeGroupId]
  );

  const isLockedAdminGroup = useMemo(
    () => Boolean(activeGroup && detectGroupPresetKind(activeGroup) === "admin"),
    [activeGroup]
  );

  const loadData = async (forceRefresh = false, preferredGroupId?: string) => {
    try {
      const [loadedGroups, loadedUsers, loadedGranular, loadedEmailPerms] = await Promise.all([
        fetchGroups(forceRefresh),
        fetchUsers(forceRefresh),
        fetchAllGroupGranularPermissions(forceRefresh),
        fetchAllGroupEmailPermissions(forceRefresh),
      ]);

      const sortedGroups = sortGroupsForDisplay(loadedGroups);
      setGroups(sortedGroups);
      setUsers(loadedUsers);
      setAllGranular(loadedGranular);
      setAllEmailPerms(loadedEmailPerms);

      const targetId =
        preferredGroupId ||
        (activeGroupId && sortedGroups.some((g) => g.id === activeGroupId)
          ? activeGroupId
          : sortedGroups[0]?.id || "");

      setActiveGroupId(targetId);
      const targetGroup = sortedGroups.find((g) => g.id === targetId);
      if (targetGroup) {
        const savedG = loadedGranular[targetGroup.id];
        setCurrentGrants(
          savedG && Object.keys(savedG).length > 0
            ? { ...savedG }
            : buildDefaultGrantsForGroup(targetGroup)
        );
        setSelectedEmailRules(
          normalizeGroupEmailRules(loadedEmailPerms[targetGroup.id], targetGroup.role)
        );
      }
    } catch (err) {
      console.error("Error loading permissions data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  const handleSelectGroup = (group: UserGroup) => {
    setActiveGroupId(group.id);
    const savedG = allGranular[group.id];
    setCurrentGrants(
      savedG && Object.keys(savedG).length > 0
        ? { ...savedG }
        : buildDefaultGrantsForGroup(group)
    );
    setSelectedEmailRules(normalizeGroupEmailRules(allEmailPerms[group.id], group.role));
    setSelectedKeys({});
    setSaveSuccess(false);
  };

  const isItemLocked = (adminOnly?: boolean) => isLockedAdminGroup || Boolean(adminOnly);

  // Filter catalog by module + search
  const visibleCatalog = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return PERMISSION_CATALOG.filter((p) => {
      if (moduleFilter !== "all" && p.moduleId !== Number(moduleFilter)) return false;
      if (!q) return true;
      const modName = PERMISSION_MODULES[p.moduleId]?.name.toLowerCase() || "";
      return p.name.toLowerCase().includes(q) || modName.includes(q);
    });
  }, [moduleFilter, searchQuery]);

  // Split into Left (Unassigned / Chưa cấp) & Right (Granted / Đã cấp), grouped by module
  const { leftGroups, rightGroups, leftCount, rightCount } = useMemo(() => {
    const leftItems = visibleCatalog.filter((p) => !currentGrants[p.key]);
    const rightItems = visibleCatalog.filter((p) => Boolean(currentGrants[p.key]));

    const buildGrouped = (items: typeof visibleCatalog) =>
      PERMISSION_MODULES.map((mod) => {
        const modItems = items.filter((p) => p.moduleId === mod.id);
        const movable = modItems.filter((p) => !isItemLocked(p.adminOnly));
        const allSelected =
          movable.length > 0 && movable.every((p) => Boolean(selectedKeys[p.key]));
        return {
          moduleId: mod.id,
          name: mod.name,
          items: modItems,
          movable,
          locked: movable.length === 0,
          allSelected,
        };
      }).filter((g) => g.items.length > 0);

    return {
      leftGroups: buildGrouped(leftItems),
      rightGroups: buildGrouped(rightItems),
      leftCount: leftItems.length,
      rightCount: rightItems.length,
    };
  }, [visibleCatalog, currentGrants, selectedKeys, isLockedAdminGroup]);

  const toggleItemSelect = (key: string) => {
    setSelectedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleModuleSelect = (movableKeys: string[], currentlyAllSelected: boolean) => {
    setSelectedKeys((prev) => {
      const next = { ...prev };
      movableKeys.forEach((k) => {
        next[k] = !currentlyAllSelected;
      });
      return next;
    });
  };

  const handleMove = (grant: boolean, moveAll: boolean) => {
    if (isLockedAdminGroup) return;
    setSaveSuccess(false);
    setCurrentGrants((prev) => {
      const next = { ...prev };
      visibleCatalog.forEach((p) => {
        if (isItemLocked(p.adminOnly)) return;
        if (!moveAll && !selectedKeys[p.key]) return;
        if (grant) {
          if (!next[p.key]) {
            next[p.key] = "V";
          }
        } else {
          delete next[p.key];
        }
      });
      return next;
    });
    setSelectedKeys({});
  };

  const handleChangeLevel = (key: string, level: PermLevel) => {
    if (isLockedAdminGroup) return;
    setSaveSuccess(false);
    setCurrentGrants((prev) => ({ ...prev, [key]: level }));
  };

  const handleResetDefaults = () => {
    if (!activeGroup) return;
    setSaveSuccess(false);
    setCurrentGrants(buildDefaultGrantsForGroup(activeGroup));
    setSelectedEmailRules(buildDefaultGroupEmailRules(activeGroup.role));
    setSelectedKeys({});
  };

  const handleSaveAll = async () => {
    if (!activeGroup) return;
    setSaving(true);
    setSaveSuccess(false);
    try {
      const derivedPaths = deriveMenuPathsFromGrants(currentGrants, activeGroup.role);
      const tasks: Promise<{ success: boolean; error?: string }>[] = [
        saveGroupGranularPermissions(activeGroup.id, currentGrants),
      ];
      if (!isLockedAdminGroup) {
        tasks.push(updateGroup(activeGroup.id, { permissions: derivedPaths }));
      }
      if (selectedEmailRules) {
        tasks.push(saveGroupEmailPermissions(activeGroup.id, selectedEmailRules));
      }

      const results = await Promise.all(tasks);
      const failed = results.find((r) => !r.success);
      if (!failed) {
        setSaveSuccess(true);
        await loadData(true, activeGroup.id);
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        alert(failed.error || "Không thể lưu cấu hình phân quyền.");
      }
    } catch {
      alert("Lỗi hệ thống khi lưu cấu hình phân quyền.");
    } finally {
      setSaving(false);
    }
  };

  // Email rules handlers
  const handleEmailEventToggle = (key: EmailEventKey) => {
    setSaveSuccess(false);
    setSelectedEmailRules((prev) => {
      if (!prev) return prev;
      return { ...prev, [key]: { ...prev[key], enabled: !prev[key].enabled } };
    });
  };

  const handleEmailScopeChange = (key: EmailEventKey, scope: EmailNotificationScope) => {
    setSaveSuccess(false);
    setSelectedEmailRules((prev) => {
      if (!prev) return prev;
      return { ...prev, [key]: { ...prev[key], scope } };
    });
  };

  const handleEmailBulkAction = (mode: "all" | "none" | "default") => {
    if (!activeGroup) return;
    setSaveSuccess(false);
    if (mode === "default") {
      setSelectedEmailRules(buildDefaultGroupEmailRules(activeGroup.role));
      return;
    }
    setSelectedEmailRules((prev) => {
      const base = prev || buildDefaultGroupEmailRules(activeGroup.role);
      const next = { ...base };
      EMAIL_NOTIFICATION_EVENTS.forEach((ev) => {
        next[ev.key] = { ...base[ev.key], enabled: mode === "all" };
      });
      return next;
    });
  };

  // Group CRUD modal handlers
  const handleOpenCreate = () => {
    const preset = CREATE_PRESETS[4]; // custom default
    setModalMode("create");
    setModalPreset(preset.id);
    setModalForm({
      id: "",
      name: "",
      description: preset.defaultDesc,
      role: preset.role,
    });
    setModalError("");
    setIsModalOpen(true);
  };

  const handleOpenEdit = (group: UserGroup, e: React.MouseEvent) => {
    e.stopPropagation();
    setModalMode("edit");
    setModalForm({
      id: group.id,
      name: group.name,
      description: group.description,
      role: group.role,
    });
    setModalError("");
    setIsModalOpen(true);
  };

  const handlePresetPick = (kind: GroupPresetKind) => {
    setModalPreset(kind);
    const p = CREATE_PRESETS.find((item) => item.id === kind);
    if (!p) return;
    setModalForm((prev) => ({
      ...prev,
      name: p.defaultName || prev.name,
      description: p.defaultDesc,
      role: p.role,
    }));
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError("");
    if (!modalForm.name.trim()) {
      setModalError("Vui lòng nhập tên nhóm phân quyền.");
      return;
    }

    try {
      if (modalMode === "create") {
        const defaultGrants = buildDefaultGrantsForKind(modalPreset);
        const derivedMenus = deriveMenuPathsFromGrants(defaultGrants, modalForm.role);
        const res = await createGroup({
          name: modalForm.name.trim(),
          description: modalForm.description.trim(),
          role: modalForm.role,
          permissions: derivedMenus,
        });
        if (res.success && res.group) {
          await saveGroupGranularPermissions(res.group.id, defaultGrants);
          setIsModalOpen(false);
          await loadData(true, res.group.id);
        } else {
          setModalError(res.error || "Không thể tạo nhóm mới.");
        }
      } else {
        const res = await updateGroup(modalForm.id, {
          name: modalForm.name.trim(),
          description: modalForm.description.trim(),
        });
        if (res.success) {
          setIsModalOpen(false);
          await loadData(true, modalForm.id);
        } else {
          setModalError(res.error || "Không thể cập nhật nhóm.");
        }
      }
    } catch {
      setModalError("Lỗi hệ thống khi lưu nhóm phân quyền.");
    }
  };

  const handleDeleteGroup = async (group: UserGroup, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Xóa nhóm phân quyền "${group.name}"? Thao tác này không thể hoàn tác.`)) {
      return;
    }
    const res = await deleteGroup(group.id);
    if (res.success) {
      await loadData(true);
    } else {
      alert(res.error || "Không thể xóa nhóm này.");
    }
  };

  const getMemberCount = (groupId: string) => users.filter((u) => u.groupId === groupId).length;

  const selectedLeftCount = visibleCatalog.filter(
    (p) => !currentGrants[p.key] && selectedKeys[p.key] && !isItemLocked(p.adminOnly)
  ).length;
  const selectedRightCount = visibleCatalog.filter(
    (p) => Boolean(currentGrants[p.key]) && selectedKeys[p.key] && !isItemLocked(p.adminOnly)
  ).length;

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-xs text-slate-500">
        Đang tải ma trận phân quyền hệ thống...
      </div>
    );
  }

  return (
    <div
      className="w-full h-[calc(100vh-146px)] min-h-[560px] rounded-2xl p-3 sm:p-4 flex flex-col gap-2.5 border border-blue-200/70 shadow-sm overflow-hidden"
      style={{
        background:
          "radial-gradient(circle at 10% 12%, #c7dcff 0, transparent 36%), radial-gradient(circle at 88% 85%, #cddfff 0, transparent 38%), #eef4ff",
      }}
    >
      {/* Glassmorphic Main Window */}
      <div className="flex-1 min-h-0 bg-white/65 backdrop-blur-md border border-white/90 rounded-2xl p-3.5 shadow-[0_8px_28px_rgba(40,60,120,0.09)] flex flex-col gap-2.5 overflow-hidden">
        {/* Top Row: Title + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-[#172033] leading-tight">
                Cửa sổ phân quyền
              </h2>
              {saveSuccess && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-semibold">
                  <CheckCircle2 size={12} />
                  Đã lưu phân quyền
                </span>
              )}
            </div>
            <p className="text-xs text-[#465270]">
              JPT Helpdesk · Chọn quyền rồi chuyển sang cột &ldquo;Đã cấp&rdquo; (Kỹ thuật: không tạo mới Ticket/SR, chỉ tạo TR)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Switch between Permission Matrix and Email Rules */}
            <div className="inline-flex bg-white/80 border border-slate-300/60 p-0.5 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSubView("matrix")}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition cursor-pointer ${
                  subView === "matrix"
                    ? "bg-[#1d4ed8] text-white shadow-2xs"
                    : "text-[#172033] hover:bg-blue-50"
                }`}
              >
                <Shield size={12} />
                <span>Ma trận quyền</span>
              </button>
              <button
                type="button"
                onClick={() => setSubView("email")}
                className={`px-2.5 py-1 rounded-md inline-flex items-center gap-1 transition cursor-pointer ${
                  subView === "email"
                    ? "bg-[#1d4ed8] text-white shadow-2xs"
                    : "text-[#172033] hover:bg-blue-50"
                }`}
              >
                <Mail size={12} />
                <span>Email thông báo</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenCreate}
              className="h-8 px-3 rounded-lg bg-white/85 hover:bg-white border border-slate-300/70 text-[#172033] text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
            >
              <Plus size={13} />
              <span>Thêm nhóm</span>
            </button>

            <button
              type="button"
              onClick={handleResetDefaults}
              className="h-8 px-3 rounded-lg bg-white/85 hover:bg-white border border-slate-300/70 text-[#172033] text-xs font-semibold inline-flex items-center gap-1 transition cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Khôi phục mặc định</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAll}
              disabled={saving || !activeGroup}
              className="h-8 px-3.5 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition shadow-xs cursor-pointer"
            >
              <Save size={13} />
              <span>{saving ? "Đang lưu..." : "Lưu phân quyền"}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Role / Group Selector Pills */}
        <div
          role="group"
          aria-label="Nhóm quyền"
          className="flex flex-wrap items-center gap-1.5 shrink-0"
        >
          {groups.map((group) => {
            const isSelected = activeGroup?.id === group.id;
            const memberCount = getMemberCount(group.id);
            const isSystemDefault = (SYSTEM_DEFAULT_GROUP_IDS as readonly string[]).includes(group.id);

            return (
              <div
                key={group.id}
                onClick={() => handleSelectGroup(group)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") handleSelectGroup(group);
                }}
                aria-pressed={isSelected}
                className={`group/pill h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer select-none ${
                  isSelected
                    ? "bg-[#1d4ed8] text-white border-[#1d4ed8] shadow-xs"
                    : "bg-white/80 hover:bg-white text-[#172033] border-slate-300/60"
                }`}
              >
                <span>{group.name}</span>
                <span
                  className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    isSelected
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                  title={`${memberCount} thành viên`}
                >
                  <Users size={9} />
                  {memberCount}
                </span>
                <button
                  type="button"
                  onClick={(e) => handleOpenEdit(group, e)}
                  className={`p-0.5 rounded opacity-60 hover:opacity-100 transition cursor-pointer ${
                    isSelected ? "hover:bg-white/20 text-white" : "hover:bg-slate-200 text-slate-600"
                  }`}
                  title="Sửa tên / mô tả nhóm"
                >
                  <Edit2 size={11} />
                </button>
                {!isSystemDefault && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteGroup(group, e)}
                    className={`p-0.5 rounded opacity-60 hover:opacity-100 transition cursor-pointer ${
                      isSelected ? "hover:bg-red-500/80 text-white" : "hover:bg-red-100 text-red-600"
                    }`}
                    title="Xóa nhóm tự tạo"
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Row 3: Scope Info + Module Filter + Quick Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {subView === "matrix" && (
              <>
                <select
                  aria-label="Lọc theo phân hệ"
                  value={moduleFilter}
                  onChange={(e) => {
                    setModuleFilter(e.target.value);
                    setSelectedKeys({});
                  }}
                  className="h-8 px-2.5 rounded-lg bg-white/85 border border-slate-300/70 text-xs font-semibold text-[#172033] focus:outline-none focus:border-[#1d4ed8] cursor-pointer"
                >
                  <option value="all">Tất cả phân hệ ({PERMISSION_CATALOG.length})</option>
                  {PERMISSION_MODULES.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm chức năng..."
                    className="h-8 pl-7 pr-2.5 w-48 rounded-lg bg-white/85 border border-slate-300/70 text-xs text-[#172033] focus:outline-none focus:bg-white focus:border-[#1d4ed8]"
                  />
                </div>
              </>
            )}
          </div>

          {activeGroup && (
            <div className="text-xs text-[#465270] font-medium truncate">
              Phạm vi dữ liệu:{" "}
              <strong className="text-[#172033]">{getGroupScopeDescription(activeGroup)}</strong>
            </div>
          )}
        </div>

        {/* MAIN AREA: DUAL-LISTBOX SHUTTLE OR EMAIL RULES */}
        {subView === "matrix" ? (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 overflow-hidden">
            {/* LEFT PANE: CHƯA CẤP */}
            <section className="flex-1 min-w-0 min-h-0 bg-white/75 backdrop-blur-md border border-white/95 rounded-2xl p-3 shadow-xs flex flex-col overflow-hidden">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 shrink-0">
                <h3 className="text-sm font-bold text-[#172033]">
                  Chưa cấp <span className="text-slate-500 font-semibold">({leftCount})</span>
                </h3>
                {selectedLeftCount > 0 && (
                  <span className="text-[11px] font-semibold text-[#1d4ed8]">
                    Đã chọn {selectedLeftCount}
                  </span>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto mt-2 pr-1 space-y-1.5">
                {leftGroups.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 italic py-10">
                    {isLockedAdminGroup
                      ? "Nhóm Admin đã được cấp toàn bộ quyền hệ thống."
                      : "Tất cả quyền trong phân hệ đang lọc đã được cấp."}
                  </div>
                ) : (
                  leftGroups.map((grp) => (
                    <div key={grp.moduleId} className="space-y-1">
                      <label
                        className={`flex items-center gap-2.5 min-h-[36px] px-2.5 py-1 rounded-lg bg-[#dbe8ff] text-[#1e3a8a] font-bold text-xs select-none ${
                          grp.locked ? "opacity-75 cursor-not-allowed" : "cursor-pointer"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={grp.allSelected}
                          disabled={grp.locked}
                          onChange={() =>
                            toggleModuleSelect(
                              grp.movable.map((x) => x.key),
                              grp.allSelected
                            )
                          }
                          className="w-4 h-4 rounded accent-[#1d4ed8] cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span>
                          {grp.name} ({grp.items.length})
                        </span>
                      </label>

                      {grp.items.map((item) => {
                        const locked = isItemLocked(item.adminOnly);
                        const checked = Boolean(selectedKeys[item.key]);
                        return (
                          <div
                            key={item.key}
                            className={`ml-4 flex items-center gap-2 min-h-[36px] px-2.5 py-1 rounded-lg border transition ${
                              checked
                                ? "bg-blue-50/90 border-blue-300"
                                : "bg-white/85 border-slate-200/70 hover:bg-white"
                            }`}
                          >
                            <label
                              className={`flex items-center gap-2.5 flex-1 min-w-0 select-none ${
                                locked ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={locked}
                                onChange={() => toggleItemSelect(item.key)}
                                className="w-4 h-4 rounded accent-[#1d4ed8] shrink-0 cursor-pointer disabled:cursor-not-allowed"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-medium text-[#172033] leading-snug">
                                  {item.name}
                                </span>
                                {locked && (
                                  <span className="inline-flex items-center gap-1 text-[10.5px] text-[#465270]">
                                    <Lock size={9} />
                                    {isLockedAdminGroup ? "Cố định cho Admin" : "Chỉ Admin"}
                                  </span>
                                )}
                              </span>
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* MIDDLE SHUTTLE CONTROLS */}
            <div className="shrink-0 flex flex-row lg:flex-col items-center justify-center gap-2 py-1">
              <button
                type="button"
                disabled={isLockedAdminGroup || selectedLeftCount === 0}
                onClick={() => handleMove(true, false)}
                className="h-9 min-w-[112px] px-3 rounded-lg bg-white/90 hover:bg-[#1d4ed8] hover:text-white disabled:opacity-40 disabled:hover:bg-white/90 disabled:hover:text-[#172033] border border-slate-300/70 text-[#172033] text-xs font-semibold inline-flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs"
                title="Cấp các quyền đã chọn sang cột Đã cấp"
              >
                <span>Cấp</span>
                <ChevronRight size={14} />
              </button>

              <button
                type="button"
                disabled={isLockedAdminGroup || leftCount === 0}
                onClick={() => handleMove(true, true)}
                className="h-9 min-w-[112px] px-3 rounded-lg bg-white/90 hover:bg-[#1d4ed8] hover:text-white disabled:opacity-40 disabled:hover:bg-white/90 disabled:hover:text-[#172033] border border-slate-300/70 text-[#172033] text-xs font-semibold inline-flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs"
                title="Cấp tất cả quyền khả dụng đang lọc"
              >
                <span>Cấp tất cả</span>
                <ChevronsRight size={14} />
              </button>

              <button
                type="button"
                disabled={isLockedAdminGroup || selectedRightCount === 0}
                onClick={() => handleMove(false, false)}
                className="h-9 min-w-[112px] px-3 rounded-lg bg-white/90 hover:bg-rose-600 hover:text-white disabled:opacity-40 disabled:hover:bg-white/90 disabled:hover:text-[#172033] border border-slate-300/70 text-[#172033] text-xs font-semibold inline-flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs"
                title="Thu hồi các quyền đã chọn về cột Chưa cấp"
              >
                <ChevronLeft size={14} />
                <span>Thu hồi</span>
              </button>

              <button
                type="button"
                disabled={isLockedAdminGroup || rightCount === 0}
                onClick={() => handleMove(false, true)}
                className="h-9 min-w-[112px] px-3 rounded-lg bg-white/90 hover:bg-rose-600 hover:text-white disabled:opacity-40 disabled:hover:bg-white/90 disabled:hover:text-[#172033] border border-slate-300/70 text-[#172033] text-xs font-semibold inline-flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs"
                title="Thu hồi tất cả quyền đang lọc"
              >
                <ChevronsLeft size={14} />
                <span>Thu hồi tất cả</span>
              </button>
            </div>

            {/* RIGHT PANE: ĐÃ CẤP */}
            <section className="flex-1 min-w-0 min-h-0 bg-white/75 backdrop-blur-md border border-white/95 rounded-2xl p-3 shadow-xs flex flex-col overflow-hidden">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 shrink-0">
                <h3 className="text-sm font-bold text-[#172033]">
                  Đã cấp <span className="text-[#1d4ed8] font-bold">({rightCount})</span>
                </h3>
                {selectedRightCount > 0 && (
                  <span className="text-[11px] font-semibold text-rose-600">
                    Đã chọn {selectedRightCount}
                  </span>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto mt-2 pr-1 space-y-1.5">
                {rightGroups.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400 italic py-10">
                    Chưa có quyền nào được cấp trong phân hệ đang lọc.
                  </div>
                ) : (
                  rightGroups.map((grp) => (
                    <div key={grp.moduleId} className="space-y-1">
                      <label
                        className={`flex items-center gap-2.5 min-h-[36px] px-2.5 py-1 rounded-lg bg-[#dbe8ff] text-[#1e3a8a] font-bold text-xs select-none ${
                          grp.locked ? "opacity-75 cursor-not-allowed" : "cursor-pointer"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={grp.allSelected}
                          disabled={grp.locked}
                          onChange={() =>
                            toggleModuleSelect(
                              grp.movable.map((x) => x.key),
                              grp.allSelected
                            )
                          }
                          className="w-4 h-4 rounded accent-[#1d4ed8] cursor-pointer disabled:cursor-not-allowed"
                        />
                        <span>
                          {grp.name} ({grp.items.length})
                        </span>
                      </label>

                      {grp.items.map((item) => {
                        const locked = isItemLocked(item.adminOnly);
                        const checked = Boolean(selectedKeys[item.key]);
                        const level = currentGrants[item.key] || "V";
                        return (
                          <div
                            key={item.key}
                            className={`ml-4 flex items-center justify-between gap-2 min-h-[36px] px-2.5 py-1 rounded-lg border transition ${
                              checked
                                ? "bg-rose-50/80 border-rose-300"
                                : "bg-white/90 border-slate-200/70 hover:bg-white"
                            }`}
                          >
                            <label
                              className={`flex items-center gap-2.5 flex-1 min-w-0 select-none ${
                                locked ? "cursor-not-allowed opacity-75" : "cursor-pointer"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={locked}
                                onChange={() => toggleItemSelect(item.key)}
                                className="w-4 h-4 rounded accent-[#1d4ed8] shrink-0 cursor-pointer disabled:cursor-not-allowed"
                              />
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs font-medium text-[#172033] leading-snug truncate" title={item.name}>
                                  {item.name}
                                </span>
                                {locked && (
                                  <span className="inline-flex items-center gap-1 text-[10.5px] text-[#465270]">
                                    <Lock size={9} />
                                    {isLockedAdminGroup ? "Cố định cho Admin" : "Chỉ Admin"}
                                  </span>
                                )}
                              </span>
                            </label>

                            <select
                              aria-label={`Mức quyền ${item.name}`}
                              value={level}
                              disabled={locked}
                              onChange={(e) => handleChangeLevel(item.key, e.target.value as PermLevel)}
                              className="h-7 px-2 rounded-md border border-slate-300/70 bg-white text-[11.5px] font-semibold text-[#172033] focus:outline-none focus:border-[#1d4ed8] disabled:bg-slate-100 disabled:text-slate-500 cursor-pointer shrink-0"
                            >
                              {PERM_LEVEL_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        ) : (
          /* EMAIL NOTIFICATION RULES SUB-VIEW */
          <div className="flex-1 min-h-0 bg-white/80 backdrop-blur-md border border-white/95 rounded-2xl p-3.5 shadow-xs flex flex-col gap-2.5 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/70 shrink-0">
              <div className="flex items-center gap-2">
                <Bell size={15} className="text-[#1d4ed8]" />
                <span className="text-sm font-bold text-[#172033]">
                  Cấu hình nhận Email thông báo · {activeGroup?.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleEmailBulkAction("all")}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-blue-50 text-blue-700 font-semibold cursor-pointer"
                >
                  Bật tất cả
                </button>
                <button
                  type="button"
                  onClick={() => handleEmailBulkAction("none")}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 font-semibold cursor-pointer"
                >
                  Tắt tất cả
                </button>
                <button
                  type="button"
                  onClick={() => handleEmailBulkAction("default")}
                  className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Mặc định
                </button>
                <Link
                  href="/settings"
                  className="px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold inline-flex items-center gap-1"
                >
                  <span>Cấu hình SMTP</span>
                  <ExternalLink size={11} />
                </Link>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-1">
              {selectedEmailRules &&
                EMAIL_MODULES_ORDER.map((modName) => {
                  const modEvents = EMAIL_NOTIFICATION_EVENTS.filter((e) => e.module === modName);
                  if (modEvents.length === 0) return null;
                  return (
                    <div key={modName} className="space-y-1.5">
                      <div className="px-2.5 py-1 rounded-lg bg-[#dbe8ff] text-[#1e3a8a] text-xs font-bold">
                        {modName}
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {modEvents.map((ev) => {
                          const rule = selectedEmailRules[ev.key];
                          const enabled = Boolean(rule?.enabled);
                          return (
                            <div
                              key={ev.key}
                              className={`p-2.5 rounded-xl border flex items-start justify-between gap-2.5 transition ${
                                enabled
                                  ? "bg-white border-blue-300 shadow-2xs"
                                  : "bg-slate-50/70 border-slate-200/80 opacity-80"
                              }`}
                            >
                              <label className="flex items-start gap-2 flex-1 min-w-0 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={enabled}
                                  onChange={() => handleEmailEventToggle(ev.key)}
                                  className="mt-0.5 w-4 h-4 rounded accent-[#1d4ed8] shrink-0 cursor-pointer"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-xs font-bold text-slate-800">
                                      {ev.label}
                                    </span>
                                    {ev.triggerType === "scheduled" ? (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-amber-50 border border-amber-200 text-amber-700 text-[9.5px] font-semibold">
                                        <Clock size={9} /> Định kỳ
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9.5px] font-semibold">
                                        <Zap size={9} /> Tức thời
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                                    {ev.description}
                                  </p>
                                </div>
                              </label>

                              {enabled && (
                                <select
                                  value={rule.scope}
                                  onChange={(e) =>
                                    handleEmailScopeChange(
                                      ev.key,
                                      e.target.value as EmailNotificationScope
                                    )
                                  }
                                  className="h-7 px-2 rounded-md border border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer shrink-0"
                                >
                                  <option value="related">Chỉ việc liên quan</option>
                                  <option value="all">Toàn hệ thống</option>
                                </select>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </div>

      {/* CREATE / EDIT GROUP MODAL */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">
                {modalMode === "create" ? "Thêm nhóm phân quyền mới" : "Chỉnh sửa nhóm phân quyền"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="p-5 space-y-3.5 text-xs">
              {modalError && (
                <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 font-medium">
                  {modalError}
                </div>
              )}

              {modalMode === "create" && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Chọn mẫu quyền khởi tạo nhanh
                  </label>
                  <select
                    value={modalPreset}
                    onChange={(e) => handlePresetPick(e.target.value as GroupPresetKind)}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-medium text-slate-800 focus:outline-none focus:border-[#1d4ed8]"
                  >
                    {CREATE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tên nhóm phân quyền <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={modalForm.name}
                  onChange={(e) => setModalForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="VD: Ban Giám Đốc, Kinh doanh / AM, HC-NS, Ban ISO..."
                  required
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>

              {modalMode === "create" && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Vai trò nền hệ thống
                  </label>
                  <select
                    value={modalForm.role}
                    onChange={(e) =>
                      setModalForm((prev) => ({
                        ...prev,
                        role: e.target.value as UserGroup["role"],
                      }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white font-medium text-slate-800 focus:outline-none focus:border-[#1d4ed8]"
                  >
                    {ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mô tả phạm vi</label>
                <textarea
                  rows={2}
                  value={modalForm.description}
                  onChange={(e) =>
                    setModalForm((prev) => ({ ...prev, description: e.target.value }))
                  }
                  placeholder="Mô tả ngắn chức năng của nhóm người dùng này..."
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#1d4ed8] resize-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-bold cursor-pointer"
                >
                  {modalMode === "create" ? "Tạo nhóm" : "Lưu thay đổi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
