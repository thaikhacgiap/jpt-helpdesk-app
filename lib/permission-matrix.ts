import { supabase } from "./supabase";
import { withCache, invalidateCache } from "./cache";
import { UserGroup, UserSession } from "./auth-operations";

export type PermLevel = "V" | "U" | "T" | "S" | "G" | "F";

export const PERM_LEVEL_OPTIONS: Array<{ value: PermLevel; label: string }> = [
  { value: "V", label: "Chỉ xem" },
  { value: "U", label: "Xem + Cập nhật" },
  { value: "T", label: "Xem + Tạo" },
  { value: "S", label: "Xem + Tạo + Sửa" },
  { value: "G", label: "Xem + Gửi YC" },
  { value: "F", label: "Toàn quyền" },
];

export interface PermissionModuleDef {
  id: number;
  name: string;
}

export const PERMISSION_MODULES: PermissionModuleDef[] = [
  { id: 0, name: "Điều hành & công việc" },
  { id: 1, name: "Yêu cầu" },
  { id: 2, name: "Ticket" },
  { id: 3, name: "Bảo trì" },
  { id: 4, name: "Dự án" },
  { id: 5, name: "Khách hàng, hợp đồng, SLA" },
  { id: 6, name: "Nhân sự & hệ thống" },
  { id: 7, name: "Cổng khách hàng" },
];

export interface PermissionItemDef {
  key: string;
  moduleId: number;
  name: string;
  menuPath: string;
  adminOnly?: boolean;
  /** Default levels for: [BOD, SC/PM, Technical, Customer] ('-' = not granted) */
  defaults: [PermLevel | "-", PermLevel | "-", PermLevel | "-", PermLevel | "-"];
}

export const PERMISSION_CATALOG: PermissionItemDef[] = [
  // 0. Điều hành & công việc
  { key: "dash_view", moduleId: 0, name: "Dashboard", menuPath: "/dashboard", defaults: ["V", "V", "V", "-"] },
  { key: "my_work", moduleId: 0, name: "Công việc của tôi", menuPath: "/my-work", defaults: ["U", "U", "U", "-"] },
  { key: "team_work", moduleId: 0, name: "Công việc của team", menuPath: "/team-work", defaults: ["V", "U", "U", "-"] },
  { key: "header_alerts", moduleId: 0, name: "Chỉ thị 4 màu trên Header", menuPath: "/my-work", defaults: ["V", "V", "V", "-"] },

  // 1. Yêu cầu (Tách rõ SR và TR: Kỹ thuật KHÔNG được tạo SR, CHỈ được tạo TR)
  { key: "req_cr", moduleId: 1, name: "Yêu cầu khách hàng (CR/TH)", menuPath: "/requests", defaults: ["V", "S", "V", "G"] },
  { key: "req_sr", moduleId: 1, name: "Yêu cầu dịch vụ (SR)", menuPath: "/requests", defaults: ["V", "S", "V", "-"] },
  { key: "req_tr", moduleId: 1, name: "Yêu cầu công việc (Task Request - TR)", menuPath: "/requests", defaults: ["V", "S", "T", "-"] },
  { key: "req_to_ticket", moduleId: 1, name: "Chuyển yêu cầu thành Ticket", menuPath: "/requests", defaults: ["-", "S", "-", "-"] },
  { key: "req_delete", moduleId: 1, name: "Xóa yêu cầu", menuPath: "/requests", adminOnly: true, defaults: ["-", "-", "-", "-"] },

  // 2. Ticket (Kỹ thuật KHÔNG được tạo mới Ticket)
  { key: "ticket_view", moduleId: 2, name: "Danh sách & chi tiết Ticket", menuPath: "/tickets", defaults: ["V", "S", "V", "V"] },
  { key: "ticket_create", moduleId: 2, name: "Tạo mới Ticket & kiểm tra hợp đồng", menuPath: "/tickets", defaults: ["-", "S", "-", "-"] },
  { key: "ticket_assign", moduleId: 2, name: "Phân công nhân sự (Arrange Resource)", menuPath: "/tickets", defaults: ["V", "S", "V", "-"] },
  { key: "ticket_troubleshoot", moduleId: 2, name: "Xử lý sự cố & cập nhật (Troubleshooting)", menuPath: "/tickets", defaults: ["V", "U", "U", "-"] },
  { key: "ticket_close", moduleId: 2, name: "Hoàn thành / đóng Ticket", menuPath: "/tickets", defaults: ["V", "U", "U", "-"] },
  { key: "ticket_delete", moduleId: 2, name: "Xóa Ticket", menuPath: "/tickets", adminOnly: true, defaults: ["-", "-", "-", "-"] },

  // 3. Bảo trì
  { key: "maint_view", moduleId: 3, name: "Xem kế hoạch bảo trì", menuPath: "/maintenance", defaults: ["V", "S", "V", "V"] },
  { key: "maint_manage", moduleId: 3, name: "Tạo / sửa kế hoạch & chu kỳ bảo trì", menuPath: "/maintenance", defaults: ["-", "S", "-", "-"] },
  { key: "maint_subtask", moduleId: 3, name: "Cập nhật task con bảo trì", menuPath: "/maintenance", defaults: ["V", "U", "U", "-"] },
  { key: "maint_delete", moduleId: 3, name: "Xóa kế hoạch bảo trì", menuPath: "/maintenance", adminOnly: true, defaults: ["-", "-", "-", "-"] },

  // 4. Dự án
  { key: "proj_view", moduleId: 4, name: "Xem danh sách & chi tiết dự án", menuPath: "/projects", defaults: ["V", "S", "V", "V"] },
  { key: "proj_info", moduleId: 4, name: "Thông tin chung / SOW / rủi ro", menuPath: "/projects", defaults: ["V", "S", "V", "-"] },
  { key: "proj_plan", moduleId: 4, name: "Bảng kế hoạch M-Plan / S-Plan", menuPath: "/projects", defaults: ["V", "S", "U", "-"] },
  { key: "proj_dashboard", moduleId: 4, name: "Dashboard dự án", menuPath: "/projects", defaults: ["V", "V", "V", "-"] },
  { key: "proj_chat_tr", moduleId: 4, name: "Trao đổi công việc & tạo Task Request", menuPath: "/projects", defaults: ["U", "U", "U", "-"] },
  { key: "proj_docs", moduleId: 4, name: "Tài liệu dự án", menuPath: "/projects", defaults: ["V", "F", "T", "V"] },
  { key: "proj_meetings", moduleId: 4, name: "Họp dự án (Biên bản MOM)", menuPath: "/projects", defaults: ["V", "S", "U", "-"] },
  { key: "proj_reports", moduleId: 4, name: "Báo cáo dự án (Tuần / Tháng / Tổng kết)", menuPath: "/projects", defaults: ["V", "S", "V", "-"] },
  { key: "proj_delete", moduleId: 4, name: "Xóa dự án", menuPath: "/projects", adminOnly: true, defaults: ["-", "-", "-", "-"] },

  // 5. Khách hàng, hợp đồng, SLA
  { key: "crm_customers", moduleId: 5, name: "Khách hàng & liên hệ", menuPath: "/customers", defaults: ["V", "S", "V", "-"] },
  { key: "crm_opps", moduleId: 5, name: "Cơ hội kinh doanh", menuPath: "/opportunities", defaults: ["V", "S", "-", "-"] },
  { key: "crm_contracts", moduleId: 5, name: "Hợp đồng", menuPath: "/contracts", defaults: ["V", "S", "V", "-"] },
  { key: "crm_sla", moduleId: 5, name: "Quản lý SLA", menuPath: "/sla", defaults: ["V", "S", "V", "-"] },

  // 6. Nhân sự & hệ thống
  { key: "sys_hr", moduleId: 6, name: "Danh sách nhân sự", menuPath: "/nhan-su", defaults: ["V", "V", "-", "-"] },
  { key: "sys_users", moduleId: 6, name: "Người dùng & phân quyền", menuPath: "/users", defaults: ["V", "-", "-", "-"] },
  { key: "sys_online", moduleId: 6, name: "Tình trạng truy cập (Online)", menuPath: "/users", defaults: ["V", "-", "-", "-"] },
  { key: "sys_email", moduleId: 6, name: "Cấu hình email & thông báo", menuPath: "/users", adminOnly: true, defaults: ["-", "-", "-", "-"] },
  { key: "sys_backup_settings", moduleId: 6, name: "Backup / Restore & Setting", menuPath: "/settings", defaults: ["V", "-", "-", "-"] },
  { key: "sys_ai", moduleId: 6, name: "JPT AI Agent (Hỏi đáp & AI Nhập KH)", menuPath: "/dashboard", adminOnly: true, defaults: ["-", "-", "-", "-"] },

  // 7. Cổng khách hàng
  { key: "portal_access", moduleId: 7, name: "Gửi yêu cầu & theo dõi (Portal)", menuPath: "/portal", defaults: ["-", "V", "-", "G"] },
];

export type GroupGrantMap = Record<string, PermLevel>;
export type AllGroupGranularPerms = Record<string, GroupGrantMap>;

export const SETTING_KEY_GRANULAR_PERMS = "group_granular_permissions";

export type GroupPresetKind = "admin" | "bod" | "sc_pm" | "technical" | "customer" | "custom";

export const SYSTEM_DEFAULT_GROUP_IDS = ["g-admin", "g-1", "g-2", "g-3", "g-4"] as const;

export function sortGroupsForDisplay<T extends Pick<UserGroup, "id" | "name">>(groups: T[]): T[] {
  const order: Record<string, number> = {
    "g-admin": 0,
    "g-1": 1,
    "g-2": 2,
    "g-3": 3,
    "g-4": 4,
  };
  return [...groups].sort((a, b) => {
    const oa = order[a.id] ?? 99;
    const ob = order[b.id] ?? 99;
    if (oa !== ob) return oa - ob;
    return (a.name || "").localeCompare(b.name || "", "vi");
  });
}

export function detectGroupPresetKind(group: Pick<UserGroup, "role" | "name" | "id">): GroupPresetKind {
  const n = (group.name || "").toLowerCase();
  if (group.id === "g-admin") return "admin";
  if (group.id === "g-1") return "bod";
  if (group.id === "g-2") return "sc_pm";
  if (group.id === "g-3") return "technical";
  if (group.id === "g-4") return "customer";

  if ((n.includes("giám đốc") || n.includes("giam doc") || n.includes("bod")) && !n.includes("admin") && !n.includes("quản trị")) {
    return "bod";
  }
  if (group.role === "Admin" && (n.includes("admin") || n.includes("quản trị") || n.includes("quan tri"))) {
    return "admin";
  }
  if (group.role === "PM") return "sc_pm";
  if (group.role === "Technical") {
    if (!n.includes("kỹ thuật") && !n.includes("ky thuat") && !n.includes("support")) {
      return "custom";
    }
    return "technical";
  }
  if (group.role === "Customer") return "customer";
  return "custom";
}

export function getGroupScopeDescription(group: Pick<UserGroup, "role" | "name" | "id">): string {
  const kind = detectGroupPresetKind(group);
  switch (kind) {
    case "admin":
      return "Toàn hệ thống (Toàn quyền quản trị, cố định cho Admin)";
    case "bod":
      return "Toàn công ty (Xem tổng thể tất cả team, báo cáo & hợp đồng)";
    case "sc_pm":
      return "Ticket / Bảo trì / Dự án phụ trách hoặc của đơn vị";
    case "technical":
      return "Việc được giao và phạm vi team của mình (Không tạo Ticket/SR, chỉ tạo TR)";
    case "customer":
      return "Chỉ dữ liệu của đơn vị mình qua Cổng Khách hàng (/portal)";
    case "custom":
    default:
      return "Nhóm tự tạo · Cấu hình linh hoạt từng quyền theo phòng ban";
  }
}

export function buildDefaultGrantsForKind(kind: GroupPresetKind): GroupGrantMap {
  const grants: GroupGrantMap = {};
  PERMISSION_CATALOG.forEach((p) => {
    if (kind === "admin") {
      grants[p.key] = "F";
      return;
    }
    if (kind === "custom") {
      if (p.key === "dash_view" || p.key === "my_work") {
        grants[p.key] = "V";
      }
      return;
    }
    const idx = kind === "bod" ? 0 : kind === "sc_pm" ? 1 : kind === "technical" ? 2 : 3;
    const v = p.defaults[idx];
    if (v !== "-") {
      grants[p.key] = v;
    }
  });
  return grants;
}

export function buildDefaultGrantsForGroup(group: Pick<UserGroup, "role" | "name" | "id">): GroupGrantMap {
  return buildDefaultGrantsForKind(detectGroupPresetKind(group));
}

export function deriveMenuPathsFromGrants(grants: GroupGrantMap, role: UserGroup["role"]): string[] {
  if (role === "Customer") {
    return ["/portal"];
  }
  if (role === "Admin") {
    return Array.from(
      new Set([
        ...PERMISSION_CATALOG.map((p) => p.menuPath),
        "/contacts",
        "/system",
      ])
    );
  }
  const paths = new Set<string>();
  PERMISSION_CATALOG.forEach((p) => {
    if (grants[p.key]) {
      paths.add(p.menuPath);
      if (p.key === "crm_customers") paths.add("/contacts");
      if (p.key === "sys_backup_settings") paths.add("/system");
    }
  });
  return Array.from(paths);
}

export async function fetchAllGroupGranularPermissions(
  forceRefresh = false
): Promise<AllGroupGranularPerms> {
  return withCache<AllGroupGranularPerms>(
    "granular_perms:all",
    async () => {
      try {
        const { data } = await supabase
          .from("system_settings")
          .select("setting_value")
          .eq("setting_key", SETTING_KEY_GRANULAR_PERMS)
          .maybeSingle();
        if (data?.setting_value && typeof data.setting_value === "object") {
          return data.setting_value as AllGroupGranularPerms;
        }
      } catch (err) {
        console.warn("[GranularPerms] Could not fetch:", err);
      }
      return {};
    },
    180,
    forceRefresh
  );
}

export async function saveGroupGranularPermissions(
  groupId: string,
  grants: GroupGrantMap
): Promise<{ success: boolean; error?: string }> {
  try {
    const existing = await fetchAllGroupGranularPermissions(true);
    const updated: AllGroupGranularPerms = {
      ...existing,
      [groupId]: grants,
    };

    const { error } = await supabase.from("system_settings").upsert(
      {
        setting_key: SETTING_KEY_GRANULAR_PERMS,
        setting_value: updated,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "setting_key" }
    );

    if (error) {
      return { success: false, error: error.message || "Không thể lưu ma trận quyền chi tiết." };
    }
    invalidateCache("granular_perms");
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Lỗi lưu ma trận phân quyền.",
    };
  }
}

// ============================================================================
// RUNTIME ACTION GUARDS (Enforces Technical restriction: NO Ticket, NO SR, YES TR)
// ============================================================================

export function canCreateTicketRole(role?: UserSession["role"] | null): boolean {
  if (!role) return false;
  return role === "Admin" || role === "PM";
}

export function canCreateServiceRequestRole(role?: UserSession["role"] | null): boolean {
  if (!role) return false;
  return role === "Admin" || role === "PM";
}

export function canCreateCustomerRequestRole(role?: UserSession["role"] | null): boolean {
  if (!role) return false;
  return role === "Admin" || role === "PM" || role === "Customer";
}

export function canCreateTaskRequestRole(role?: UserSession["role"] | null): boolean {
  if (!role) return false;
  return role === "Admin" || role === "PM" || role === "Technical";
}
