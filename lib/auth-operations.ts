import { supabase } from "./supabase";
import { logOperation } from "./logger";
import { withCache, invalidateCache } from "./cache";
import { triggerEmailNotification } from "./email-config";

export interface UserSession {
  email: string;
  name: string;
  role: 'Admin' | 'PM' | 'Technical' | 'Customer';
  roleLabel: string;
  department?: string;
  phone?: string;
  customerId?: string; // Associated customer ID from customers table
  permissions?: string[]; // Paths authorized, e.g., ["/dashboard", "/requests"]
  loginAt?: string; // Timestamp when the user started the current session
  avatarUrl?: string; // User avatar image (base64 data URL or URL)
}

export interface SystemUser {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: 'Admin' | 'PM' | 'Technical' | 'Customer';
  roleLabel: string;
  department?: string;
  active: boolean; // true = unlocked, false = locked
  password?: string;
  created_at: string;
  groupId: string; // Group association ID
  customerId?: string; // Associated customer ID from customers table
  avatarUrl?: string;
}

export interface UserGroup {
  id: string;
  name: string;
  description: string;
  role: 'Admin' | 'PM' | 'Technical' | 'Customer';
  permissions: string[]; // Paths authorized, e.g., ["/dashboard", "/requests"]
}

const SEED_GROUPS: UserGroup[] = [
  {
    id: "g-admin",
    name: "Admin",
    description: "Quản trị hệ thống toàn quyền (Người dùng, phân quyền, email, backup/restore, AI Agent)",
    role: "Admin",
    permissions: ["/dashboard", "/my-work", "/team-work", "/requests", "/tickets", "/maintenance", "/projects", "/customers", "/opportunities", "/contacts", "/nhan-su", "/contracts", "/sla", "/users", "/system", "/settings", "/portal"]
  },
  {
    id: "g-1",
    name: "Ban Giám Đốc",
    description: "Xem tổng thể toàn công ty, công việc các team, báo cáo dự án, hợp đồng, SLA và nhân sự",
    role: "PM",
    permissions: ["/dashboard", "/my-work", "/team-work", "/requests", "/tickets", "/maintenance", "/projects", "/customers", "/contacts", "/opportunities", "/contracts", "/sla", "/nhan-su", "/users", "/settings", "/system"]
  },
  {
    id: "g-2",
    name: "Quản lý-Điều phối Dự án (SC-PM)",
    description: "Điều phối yêu cầu (CR/SR/TR), tạo & phân công Ticket, quản lý bảo trì, dự án, hợp đồng & SLA",
    role: "PM",
    permissions: ["/dashboard", "/my-work", "/team-work", "/requests", "/tickets", "/maintenance", "/projects", "/customers", "/contacts", "/opportunities", "/contracts", "/sla", "/nhan-su", "/portal"]
  },
  {
    id: "g-3",
    name: "Đội Kỹ thuật & Support",
    description: "Xử lý Ticket, bảo trì, dự án theo team; không tạo mới Ticket/SR, chỉ tạo Task Request (TR)",
    role: "Technical",
    permissions: ["/dashboard", "/my-work", "/team-work", "/requests", "/tickets", "/maintenance", "/projects", "/customers", "/contacts", "/contracts", "/sla"]
  },
  {
    id: "g-4",
    name: "Khách hàng Doanh nghiệp",
    description: "Cổng thông tin tự phục vụ dành cho đối tác, khách hàng (/portal)",
    role: "Customer",
    permissions: ["/portal"]
  }
];

const SEED_USERS: SystemUser[] = [
  {
    id: "u-1",
    email: "admin@jpt.vn",
    name: "Nguyễn Văn Q.Trị",
    role: "Admin",
    roleLabel: "Quản trị viên",
    department: "Ban Giám Đốc",
    phone: "0901234567",
    active: true,
    password: "123",
    groupId: "g-1",
    created_at: new Date().toISOString()
  },
  {
    id: "u-2",
    email: "pm@jpt.vn",
    name: "Trần Thị Q.Lý",
    role: "PM",
    roleLabel: "Quản lý Dự án (PM)",
    department: "Phòng Quản lý dự án",
    phone: "0902345678",
    active: true,
    password: "123",
    groupId: "g-2",
    created_at: new Date().toISOString()
  },
  {
    id: "u-3",
    email: "technical@jpt.vn",
    name: "Lê Văn K.Thuật",
    role: "Technical",
    roleLabel: "Kỹ sư Kỹ thuật",
    department: "Phòng Kỹ thuật & Support",
    phone: "0903456789",
    active: true,
    password: "123",
    groupId: "g-3",
    created_at: new Date().toISOString()
  },
  {
    id: "u-4",
    email: "customer@jpt.vn",
    name: "Công ty TNHH J-TECH",
    role: "Customer",
    roleLabel: "Đại diện Khách hàng",
    department: "Khách hàng doanh nghiệp",
    phone: "0904567890",
    active: true,
    password: "123",
    groupId: "g-4",
    customerId: "80c26b95-f7bd-4115-a07b-72748d483ab5",
    created_at: new Date().toISOString()
  }
];

function isClient() {
  return typeof window !== 'undefined';
}

// Group Fetch/Save operations (5-Minute Cache)
export async function fetchGroups(forceRefresh: boolean = false): Promise<UserGroup[]> {
  return withCache<UserGroup[]>(
    "auth_groups:all",
    async () => {
      const { data, error } = await supabase
        .from("user_groups")
        .select("*")
        .order("name", { ascending: true });
      
      if (error) {
        console.error("Error fetching user groups:", error);
        return SEED_GROUPS;
      }
      const order: Record<string, number> = {
        "g-admin": 0,
        "g-1": 1,
        "g-2": 2,
        "g-3": 3,
        "g-4": 4,
      };
      return (data || [])
        .map((g: any) => {
          const perms: string[] = Array.isArray(g.permissions) ? [...g.permissions] : [];
          // Đảm bảo nhóm Kỹ thuật & Support có quyền truy cập Dự án (/projects)
          if (g.role === "Technical" && !perms.includes("/projects")) {
            perms.push("/projects");
            supabase
              .from("user_groups")
              .update({ permissions: perms })
              .eq("id", g.id)
              .then(() => {});
          }
          return { ...g, permissions: perms };
        })
        .sort((a: any, b: any) => {
          const oa = order[a.id] ?? 99;
          const ob = order[b.id] ?? 99;
          if (oa !== ob) return oa - ob;
          return (a.name || "").localeCompare(b.name || "", "vi");
        });
    },
    300,
    forceRefresh
  );
}

export function setStoredGroups(groups: UserGroup[]) {
  // Deprecated - groups now saved directly to Supabase via createGroup/updateGroup/deleteGroup
}

// User Fetch/Save operations (5-Minute Cache)
export async function fetchUsers(forceRefresh: boolean = false): Promise<SystemUser[]> {
  return withCache<SystemUser[]>(
    "auth_users:all",
    async () => {
      const [{ data, error }, { data: nsData }, avatarsMap] = await Promise.all([
        supabase
          .from("system_users")
          .select("*")
          .order("created_at", { ascending: true }),
        supabase
          .from("nhan_su")
          .select("email, ten_nhan_su, so_dien_thoai, bo_phan"),
        fetchAllUserAvatars(forceRefresh),
      ]);
      
      if (error) {
        console.error("Error fetching system users:", error);
        return SEED_USERS;
      }

      const nsByEmail = new Map<string, { ten_nhan_su: string; so_dien_thoai: string | null; bo_phan: string | null }>();
      (nsData || []).forEach((ns: any) => {
        if (ns.email) {
          nsByEmail.set(ns.email.toLowerCase().trim(), ns);
        }
      });

      return (data || []).map(u => {
        const emailLower = u.email ? u.email.toLowerCase().trim() : "";
        const nsMatch = u.role !== "Customer" && emailLower
          ? nsByEmail.get(emailLower)
          : undefined;
        return {
          id: u.id,
          email: u.email,
          name: nsMatch?.ten_nhan_su?.trim() || u.name,
          phone: nsMatch ? (nsMatch.so_dien_thoai || "").trim() : u.phone,
          role: u.role,
          roleLabel: u.role_label,
          department: nsMatch ? (nsMatch.bo_phan || "").trim() : u.department,
          active: u.active,
          password: u.password,
          groupId: u.group_id,
          customerId: u.customer_id,
          created_at: u.created_at,
          avatarUrl: emailLower ? avatarsMap[emailLower] : undefined,
        };
      });
    },
    300,
    forceRefresh
  );
}

export function setStoredUsers(users: SystemUser[]) {
  // Deprecated - users now saved directly to Supabase via createUser/deleteUser/toggleUserLock/resetUserPassword
}

export function getCurrentUser(): UserSession | null {
  if (!isClient()) return null;
  const stored = localStorage.getItem("jpt_auth_session");
  if (!stored) return null;
  try {
    return JSON.parse(stored) as UserSession;
  } catch (e) {
    return null;
  }
}

export async function login(email: string, password?: string): Promise<{ success: boolean; user?: UserSession; error?: string }> {
  const { data: userData, error: userError } = await supabase
    .from("system_users")
    .select("*")
    .eq("email", email.toLowerCase().trim())
    .maybeSingle();

  if (userError || !userData) {
    return { success: false, error: "Tài khoản không chính xác hoặc chưa được đăng ký." };
  }
  
  if (!userData.active) {
    return { success: false, error: "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ Quản trị viên." };
  }

  if (password && password !== "••••••••" && userData.password && userData.password !== password) {
    return { success: false, error: "Mật khẩu đăng nhập không chính xác." };
  }

  // Load user's group to get the latest role/label & permissions
  const { data: groupData } = await supabase
    .from("user_groups")
    .select("*")
    .eq("id", userData.group_id)
    .maybeSingle();

  const resolvedRole = groupData ? groupData.role : userData.role;
  let resolvedName = userData.name;
  let resolvedPhone = userData.phone;
  let resolvedDepartment = userData.department;

  // Đồng bộ cố định Họ tên, SĐT, Phòng ban từ bảng Danh sách Nhân sự cho tài khoản nội bộ
  if (resolvedRole !== "Customer") {
    const { data: nsMatch } = await supabase
      .from("nhan_su")
      .select("ten_nhan_su, so_dien_thoai, bo_phan")
      .ilike("email", userData.email.trim())
      .maybeSingle();

    if (nsMatch) {
      if (nsMatch.ten_nhan_su) resolvedName = nsMatch.ten_nhan_su.trim();
      if (nsMatch.so_dien_thoai !== null && nsMatch.so_dien_thoai !== undefined) {
        resolvedPhone = nsMatch.so_dien_thoai.trim();
      }
      if (nsMatch.bo_phan) resolvedDepartment = nsMatch.bo_phan.trim();

      if (
        resolvedName !== userData.name ||
        (resolvedPhone || "") !== (userData.phone || "") ||
        (resolvedDepartment || "") !== (userData.department || "")
      ) {
        supabase
          .from("system_users")
          .update({
            name: resolvedName,
            phone: resolvedPhone || "",
            department: resolvedDepartment || "",
          })
          .eq("id", userData.id)
          .then(() => {});
      }
    }
  }
  
  const resolvedPermissions: string[] = Array.isArray(groupData?.permissions)
    ? [...groupData.permissions]
    : [];
  if (resolvedRole === "Technical" && !resolvedPermissions.includes("/projects")) {
    resolvedPermissions.push("/projects");
    if (groupData?.id) {
      supabase
        .from("user_groups")
        .update({ permissions: resolvedPermissions })
        .eq("id", groupData.id)
        .then(() => {});
    }
  }

  const avatarUrl = await fetchUserAvatar(userData.email);

  const session: UserSession = {
    email: userData.email,
    name: resolvedName,
    role: resolvedRole,
    roleLabel: groupData ? groupData.name : userData.role_label,
    department: resolvedDepartment,
    phone: resolvedPhone,
    customerId: userData.customer_id,
    permissions: resolvedPermissions,
    loginAt: new Date().toISOString(),
    avatarUrl: avatarUrl || undefined,
  };

  if (isClient()) {
    localStorage.setItem("jpt_auth_session", JSON.stringify(session));
    localStorage.setItem("jpt_last_activity_at", String(Date.now()));
    try {
      sessionStorage.setItem("jpt_presence_started_at", session.loginAt!);
      window.dispatchEvent(new Event("jpt-auth-change"));
    } catch {}
  }
  
  // Log successful login
  logOperation("Đăng nhập", `Người dùng ${session.name} (${session.email}) đăng nhập hệ thống.`);
  return { success: true, user: session };
}

export function logout(): void {
  if (isClient()) {
    localStorage.removeItem("jpt_auth_session");
    localStorage.removeItem("jpt_last_activity_at");
    try {
      sessionStorage.removeItem("jpt_presence_started_at");
      window.dispatchEvent(new Event("jpt-auth-change"));
    } catch {}
  }
}

export function hasAccess(role: UserSession["role"], pathname: string): boolean {
  const path = pathname.toLowerCase();
  if (path === "/guide" || path.startsWith("/guide/")) return true;

  // STRICT RULE: Chỉ tài khoản Quản trị viên (Admin) mới có quyền truy cập Cấu hình hệ thống /settings
  if (path === "/settings" || path.startsWith("/settings/")) {
    return role === "Admin";
  }

  if (role === "Admin") return true;

  // Mọi tài khoản nội bộ (PM, Kỹ thuật) đều được phép truy cập Công việc của tôi (/my-work) và Công việc của team (/team-work)
  if (
    role !== "Customer" &&
    (path === "/my-work" ||
      path.startsWith("/my-work/") ||
      path === "/team-work" ||
      path.startsWith("/team-work/"))
  ) {
    return true;
  }

  // Tài khoản Kỹ thuật & Support luôn được phép vào phân hệ Dự án (/projects)
  if (role === "Technical" && (path === "/projects" || path.startsWith("/projects/"))) {
    return true;
  }

  const session = getCurrentUser();
  if (!session) return false;

  if (session.permissions && session.permissions.length > 0) {
    return session.permissions.some(p => {
      const cleanP = p.toLowerCase();
      return path === cleanP || path.startsWith(cleanP + "/");
    });
  }

  // Static Fallback
  if (role === "PM") {
    const pmAllowedPaths = ["/dashboard", "/requests", "/tickets", "/maintenance", "/projects", "/customers", "/opportunities", "/contracts", "/notifications"];
    return pmAllowedPaths.some(p => path === p || path.startsWith(p + "/"));
  }

  if (role === "Technical") {
    const techAllowedPaths = ["/dashboard", "/requests", "/tickets", "/maintenance", "/projects", "/notifications"];
    return techAllowedPaths.some(p => path === p || path.startsWith(p + "/"));
  }

  if (role === "Customer") {
    return path === "/portal" || path.startsWith("/portal/");
  }

  return false;
}

export function canDeleteResource(
  role: UserSession["role"] | undefined | null,
  resource: "request" | "ticket" | "project"
): boolean {
  if (!role) return false;
  if (role === "Customer") return false;
  // Tài khoản Kỹ thuật & Support không có quyền xóa Yêu cầu, Ticket, Dự án
  if (role === "Technical" && (resource === "request" || resource === "ticket" || resource === "project")) {
    return false;
  }
  return true;
}

// User CRUD Helpers
export async function createUser(data: Omit<SystemUser, 'id' | 'role' | 'roleLabel' | 'created_at'> & { role?: SystemUser["role"], roleLabel?: string }): Promise<{ success: boolean; error?: string }> {
  // Check duplicate email
  const { data: duplicate, error: checkError } = await supabase
    .from("system_users")
    .select("id")
    .eq("email", data.email.toLowerCase().trim())
    .maybeSingle();

  if (checkError) {
    console.error("Error checking duplicate email:", checkError);
    return { success: false, error: "Lỗi hệ thống khi kiểm tra email." };
  }

  if (duplicate) {
    return { success: false, error: "Email này đã được đăng ký tài khoản khác." };
  }

  // Derive role and label from group
  const { data: groupData } = await supabase
    .from("user_groups")
    .select("*")
    .eq("id", data.groupId)
    .maybeSingle();

  const role = groupData ? groupData.role : (data.role || "Technical");
  const roleLabel = groupData ? groupData.name : (data.roleLabel || "Kỹ sư Kỹ thuật");
  const normalizedEmail = data.email.toLowerCase().trim();

  let finalName = data.name.trim();
  let finalPhone = (data.phone || "").trim();
  let finalDepartment = (data.department || "").trim();

  // Tài khoản nội bộ bắt buộc lấy thông tin khớp từ bảng Danh sách Nhân sự
  if (role !== "Customer") {
    const { data: nsMatch, error: nsErr } = await supabase
      .from("nhan_su")
      .select("ten_nhan_su, email, so_dien_thoai, bo_phan")
      .ilike("email", normalizedEmail)
      .maybeSingle();

    if (nsErr) {
      console.error("Error verifying nhan_su on createUser:", nsErr);
      return { success: false, error: "Lỗi hệ thống khi đối chiếu Danh sách Nhân sự." };
    }

    if (!nsMatch) {
      return {
        success: false,
        error: "Tài khoản nội bộ phải được chọn từ bảng Danh sách Nhân sự (không tìm thấy email tương ứng).",
      };
    }

    finalName = (nsMatch.ten_nhan_su || "").trim();
    finalPhone = (nsMatch.so_dien_thoai || "").trim();
    finalDepartment = (nsMatch.bo_phan || "").trim();
  }

  const newUser = {
    id: `u-${Date.now()}`,
    email: normalizedEmail,
    name: finalName,
    phone: finalPhone,
    role: role,
    role_label: roleLabel,
    department: finalDepartment,
    active: data.active,
    password: data.password,
    group_id: data.groupId,
    customer_id: data.customerId
  };

  const { error } = await supabase
    .from("system_users")
    .insert([newUser]);

  if (error) {
    console.error("Error creating user:", error);
    return { success: false, error: "Lỗi hệ thống khi tạo tài khoản." };
  }

  invalidateCache("auth_users");
  logOperation("Tạo người dùng", `Đã tạo tài khoản ${newUser.name} (${newUser.email}) với vai trò ${roleLabel}.`);

  triggerEmailNotification({
    eventKey: "system_account_security",
    subject: `[JPT Helpdesk] Tài khoản hệ thống của bạn đã được khởi tạo`,
    headline: `Chào mừng ${newUser.name} đến với JProTech Helpdesk`,
    summary: "Quản trị viên đã khởi tạo tài khoản đăng nhập hệ thống JPT Helpdesk cho bạn. Vui lòng đổi mật khẩu sau lần đăng nhập đầu tiên.",
    details: [
      { label: "Họ và tên", value: newUser.name },
      { label: "Email đăng nhập", value: newUser.email },
      { label: "Vai trò", value: roleLabel },
      { label: "Phòng ban", value: newUser.department || "—" },
    ],
    actionPath: "/login",
    actionLabel: "Đăng nhập hệ thống",
    relatedUserEmails: [newUser.email],
    extraRecipients: [newUser.email],
  });

  return { success: true };
}

export async function deleteUser(id: string): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase
    .from("system_users")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Error deleting user:", error);
    return { success: false, error: "Lỗi hệ thống khi xóa tài khoản." };
  }
  
  invalidateCache("auth_users");
  logOperation("Xóa người dùng", `Đã xóa người dùng có ID ${id}.`);
  return { success: true };
}

export async function toggleUserLock(id: string): Promise<{ success: boolean; error?: string }> {
  const { data, error: fetchError } = await supabase
    .from("system_users")
    .select("active")
    .eq("id", id)
    .maybeSingle();

  if (fetchError || !data) {
    return { success: false, error: "Không tìm thấy người dùng." };
  }

  const { error: updateError } = await supabase
    .from("system_users")
    .update({ active: !data.active })
    .eq("id", id);

  if (updateError) {
    console.error("Error toggling user lock:", updateError);
    return { success: false, error: "Lỗi hệ thống khi thay đổi trạng thái tài khoản." };
  }
  
  invalidateCache("auth_users");
  logOperation(
    !data.active ? "Mở khóa người dùng" : "Khóa người dùng",
    `Đã ${!data.active ? "mở khóa" : "khóa"} tài khoản người dùng ID ${id}.`
  );
  return { success: true };
}

export async function resetUserPassword(id: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
  const { data: targetUser } = await supabase
    .from("system_users")
    .select("email, name")
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase
    .from("system_users")
    .update({ password: newPassword })
    .eq("id", id);

  if (error) {
    console.error("Error resetting user password:", error);
    return { success: false, error: "Lỗi hệ thống khi đặt lại mật khẩu." };
  }
  
  invalidateCache("auth_users");
  logOperation("Đặt lại mật khẩu", `Đã đặt lại mật khẩu của người dùng ID ${id}.`);

  if (targetUser?.email) {
    triggerEmailNotification({
      eventKey: "system_account_security",
      subject: `[JPT Helpdesk] Mật khẩu tài khoản của bạn đã được cấp lại`,
      headline: `Cấp lại mật khẩu cho tài khoản ${targetUser.name || targetUser.email}`,
      summary: "Quản trị viên vừa đặt lại mật khẩu đăng nhập hệ thống JPT Helpdesk của bạn. Vui lòng liên hệ Admin nếu bạn không yêu cầu thao tác này.",
      details: [
        { label: "Tài khoản", value: targetUser.email },
        { label: "Thời gian cập nhật", value: new Date().toLocaleString("vi-VN") },
      ],
      actionPath: "/login",
      actionLabel: "Đăng nhập JPT Helpdesk",
      relatedUserEmails: [targetUser.email],
      extraRecipients: [targetUser.email],
    });
  }

  return { success: true };
}

export async function updateUserRole(
  id: string,
  groupId: string,
  department?: string,
  customerId?: string | null
): Promise<{ success: boolean; error?: string }> {
  // Fetch group to get role and role_label
  const { data: groupData, error: groupError } = await supabase
    .from("user_groups")
    .select("*")
    .eq("id", groupId)
    .maybeSingle();

  if (groupError || !groupData) {
    return { success: false, error: "Không tìm thấy nhóm phân quyền tương ứng." };
  }

  const updates: Record<string, any> = {
    group_id: groupId,
    role: groupData.role,
    role_label: groupData.name,
  };

  // Đối với nhân sự nội bộ, giữ đồng bộ thông tin từ bảng Danh sách Nhân sự
  if (groupData.role !== "Customer") {
    const { data: targetUser } = await supabase
      .from("system_users")
      .select("email")
      .eq("id", id)
      .maybeSingle();

    if (targetUser?.email) {
      const { data: nsMatch } = await supabase
        .from("nhan_su")
        .select("ten_nhan_su, so_dien_thoai, bo_phan")
        .ilike("email", targetUser.email.trim())
        .maybeSingle();

      if (nsMatch) {
        if (nsMatch.ten_nhan_su) updates.name = nsMatch.ten_nhan_su.trim();
        updates.phone = (nsMatch.so_dien_thoai || "").trim();
        updates.department = (nsMatch.bo_phan || "").trim();
      } else if (department !== undefined) {
        updates.department = department;
      }
    } else if (department !== undefined) {
      updates.department = department;
    }
  } else if (department !== undefined) {
    updates.department = department;
  }

  if (customerId !== undefined) {
    updates.customer_id = customerId;
  }

  const { error: updateError } = await supabase
    .from("system_users")
    .update(updates)
    .eq("id", id);

  if (updateError) {
    console.error("Error updating user role:", updateError);
    return { success: false, error: "Lỗi hệ thống khi cập nhật quyền hạn người dùng." };
  }

  // Update current session if the updated user is the active user
  if (isClient()) {
    const session = getCurrentUser();
    if (session) {
      const { data: updatedUser } = await supabase
        .from("system_users")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (updatedUser && session.email.toLowerCase() === updatedUser.email.toLowerCase()) {
        const newSession: UserSession = {
          ...session,
          role: groupData.role,
          roleLabel: groupData.name,
          department: updatedUser.department,
          customerId: updatedUser.customer_id,
          permissions: groupData.permissions
        };
        localStorage.setItem("jpt_auth_session", JSON.stringify(newSession));
      }
    }
  }

  invalidateCache("auth_users");
  logOperation("Thay đổi quyền người dùng", `Đã cập nhật quyền hạn cho người dùng ID ${id} sang nhóm "${groupData.name}" (${groupData.role}).`);
  return { success: true };
}

export async function updateUser(
  id: string,
  updates: {
    name?: string;
    phone?: string;
    groupId?: string;
    department?: string;
    customerId?: string | null;
  }
): Promise<{ success: boolean; error?: string }> {
  const dbUpdates: Record<string, any> = {};
  if (updates.name !== undefined) dbUpdates.name = updates.name.trim();
  if (updates.phone !== undefined) dbUpdates.phone = updates.phone.trim();
  if (updates.department !== undefined) dbUpdates.department = updates.department;
  if (updates.customerId !== undefined) dbUpdates.customer_id = updates.customerId;

  let groupData: UserGroup | null = null;
  if (updates.groupId) {
    const { data: gData } = await supabase
      .from("user_groups")
      .select("*")
      .eq("id", updates.groupId)
      .maybeSingle();

    if (gData) {
      groupData = gData;
      dbUpdates.group_id = updates.groupId;
      dbUpdates.role = gData.role;
      dbUpdates.role_label = gData.name;
    }
  }

  const { error } = await supabase
    .from("system_users")
    .update(dbUpdates)
    .eq("id", id);

  if (error) {
    console.error("Error updating user:", error);
    return { success: false, error: "Lỗi hệ thống khi cập nhật người dùng." };
  }

  if (isClient() && groupData) {
    const session = getCurrentUser();
    if (session) {
      const { data: updatedUser } = await supabase
        .from("system_users")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (updatedUser && session.email.toLowerCase() === updatedUser.email.toLowerCase()) {
        const newSession: UserSession = {
          ...session,
          name: updatedUser.name,
          phone: updatedUser.phone,
          role: groupData.role,
          roleLabel: groupData.name,
          department: updatedUser.department,
          customerId: updatedUser.customer_id,
          permissions: groupData.permissions
        };
        localStorage.setItem("jpt_auth_session", JSON.stringify(newSession));
      }
    }
  }

  invalidateCache("auth_users");
  logOperation("Cập nhật thông tin người dùng", `Đã cập nhật thông tin tài khoản người dùng ID ${id}.`);
  return { success: true };
}

// Group CRUD Helpers
export async function createGroup(data: Omit<UserGroup, 'id'>): Promise<{ success: boolean; group?: UserGroup; error?: string }> {
  const { data: duplicate } = await supabase
    .from("user_groups")
    .select("id")
    .eq("name", data.name.toLowerCase().trim())
    .maybeSingle();

  if (duplicate) {
    return { success: false, error: "Tên nhóm này đã tồn tại." };
  }

  const newGroup = {
    id: `g-${Date.now()}`,
    name: data.name.trim(),
    description: data.description.trim(),
    role: data.role,
    permissions: data.permissions
  };

  const { error } = await supabase
    .from("user_groups")
    .insert([newGroup]);

  if (error) {
    console.error("Error creating group:", error);
    return { success: false, error: "Lỗi hệ thống khi tạo nhóm phân quyền." };
  }

  invalidateCache("auth_groups");
  logOperation("Tạo nhóm phân quyền", `Đã tạo nhóm phân quyền mới "${newGroup.name}".`);
  return { success: true, group: newGroup };
}

export async function updateGroup(id: string, updates: Partial<UserGroup>): Promise<{ success: boolean; group?: UserGroup; error?: string }> {
  const { error } = await supabase
    .from("user_groups")
    .update(updates)
    .eq("id", id);

  if (error) {
    console.error("Error updating group:", error);
    return { success: false, error: "Lỗi hệ thống khi cập nhật nhóm." };
  }

  invalidateCache("auth_groups");
  logOperation("Cập nhật nhóm phân quyền", `Đã cấu hình lại quyền hạn cho nhóm ID ${id}.`);
  const { data: updatedGroup } = await supabase
    .from("user_groups")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  return { success: true, group: updatedGroup || undefined };
}

export async function deleteGroup(id: string): Promise<{ success: boolean; error?: string }> {
  if (["g-admin", "g-1", "g-2", "g-3", "g-4"].includes(id)) {
    return { success: false, error: "Không thể xóa các nhóm mặc định của hệ thống." };
  }

  const { data: hasMembers, error: checkError } = await supabase
    .from("system_users")
    .select("id")
    .eq("group_id", id)
    .limit(1);

  if (checkError) {
    return { success: false, error: "Lỗi hệ thống khi kiểm tra thành viên nhóm." };
  }

  if (hasMembers && hasMembers.length > 0) {
    return { success: false, error: "Không thể xóa nhóm đang có thành viên. Vui lòng chuyển thành viên sang nhóm khác trước." };
  }

  const { error } = await supabase
    .from("user_groups")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Error deleting group:", error);
    return { success: false, error: "Lỗi hệ thống khi xóa nhóm." };
  }

  invalidateCache("auth_groups");
  logOperation("Xóa nhóm phân quyền", `Đã xóa nhóm phân quyền ID ${id}.`);
  return { success: true };
}

/**
 * Change password for the current user
 */
export async function changeCurrentUserPassword(
  email: string,
  oldPassword: string,
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const cleanEmail = email.toLowerCase().trim();
    const { data: userData, error: fetchError } = await supabase
      .from("system_users")
      .select("id, password, name, email")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (fetchError || !userData) {
      return { success: false, error: "Không tìm thấy thông tin tài khoản." };
    }

    if (userData.password && userData.password !== oldPassword) {
      return { success: false, error: "Mật khẩu hiện tại không chính xác." };
    }

    if (!newPassword || newPassword.length < 3) {
      return { success: false, error: "Mật khẩu mới phải có ít nhất 3 ký tự." };
    }

    const { error: updateError } = await supabase
      .from("system_users")
      .update({ password: newPassword })
      .eq("id", userData.id);

    if (updateError) {
      console.error("Error updating user password:", updateError);
      return { success: false, error: "Lỗi hệ thống khi cập nhật mật khẩu mới: " + updateError.message };
    }

    logOperation("Đổi mật khẩu", `Người dùng ${userData.name} (${userData.email}) đã đổi mật khẩu thành công.`);
    return { success: true };
  } catch (err: any) {
    return { success: false, error: `Lỗi hệ thống: ${err.message || String(err)}` };
  }
}

/**
 * Sync current user's name, phone, and department from nhan_su (if matched by email)
 */
export async function syncCurrentUserFromNhanSu(
  email: string
): Promise<{ matched: boolean; updatedUser?: UserSession; nhanSu?: { ma_nhan_su?: string; ten_nhan_su: string; so_dien_thoai?: string; bo_phan?: string } }> {
  try {
    const cleanEmail = email.toLowerCase().trim();
    const { data: nsMatch } = await supabase
      .from("nhan_su")
      .select("ma_nhan_su, ten_nhan_su, so_dien_thoai, bo_phan")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (!nsMatch) return { matched: false };

    const syncedName = (nsMatch.ten_nhan_su || "").trim();
    const syncedPhone = (nsMatch.so_dien_thoai || "").trim();
    const syncedDept = (nsMatch.bo_phan || "").trim();

    const { data: userData } = await supabase
      .from("system_users")
      .select("id, name, phone, department")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (
      userData &&
      ((syncedName && syncedName !== userData.name) ||
        syncedPhone !== (userData.phone || "") ||
        (syncedDept && syncedDept !== (userData.department || "")))
    ) {
      await supabase
        .from("system_users")
        .update({
          ...(syncedName ? { name: syncedName } : {}),
          phone: syncedPhone,
          ...(syncedDept ? { department: syncedDept } : {}),
        })
        .eq("id", userData.id);
    }

    const avatarUrl = await fetchUserAvatar(cleanEmail);
    const current = getCurrentUser();
    if (current && isClient() && current.email.toLowerCase().trim() === cleanEmail) {
      const updatedSession: UserSession = {
        ...current,
        name: syncedName || current.name,
        phone: syncedPhone,
        department: syncedDept || current.department,
        avatarUrl: avatarUrl !== null ? (avatarUrl || undefined) : current.avatarUrl,
      };
      localStorage.setItem("jpt_auth_session", JSON.stringify(updatedSession));
      return { matched: true, updatedUser: updatedSession, nhanSu: nsMatch };
    }

    return { matched: true, nhanSu: nsMatch };
  } catch (err) {
    console.warn("syncCurrentUserFromNhanSu warning:", err);
    return { matched: false };
  }
}

/**
 * Update profile details for current user.
 * Note: Họ và tên không được phép tự đổi (luôn đồng bộ theo bảng Danh sách Nhân sự).
 * Với nhân sự nội bộ có trong bảng nhan_su, SĐT và Phòng ban cũng được khóa theo nhan_su.
 */
export async function updateCurrentUserProfile(
  email: string,
  updates: { phone?: string; department?: string }
): Promise<{ success: boolean; updatedUser?: UserSession; error?: string }> {
  try {
    const cleanEmail = email.toLowerCase().trim();
    const { data: userData, error: fetchError } = await supabase
      .from("system_users")
      .select("*")
      .eq("email", cleanEmail)
      .maybeSingle();

    if (fetchError || !userData) {
      return { success: false, error: "Không tìm thấy thông tin tài khoản." };
    }

    // Kiểm tra xem tài khoản có thuộc bảng Nhân sự không
    const { data: nsMatch } = await supabase
      .from("nhan_su")
      .select("ten_nhan_su, so_dien_thoai, bo_phan")
      .ilike("email", cleanEmail)
      .maybeSingle();

    if (nsMatch) {
      return {
        success: false,
        error: "Thông tin nhân sự nội bộ được đồng bộ cố định từ bảng Danh sách Nhân sự và không thể tự chỉnh sửa tại đây.",
      };
    }

    const payload: any = {};
    if (updates.phone !== undefined) payload.phone = updates.phone.trim();
    if (updates.department !== undefined) payload.department = updates.department.trim();

    const { error: updateError } = await supabase
      .from("system_users")
      .update(payload)
      .eq("id", userData.id);

    if (updateError) {
      return { success: false, error: "Lỗi cập nhật thông tin: " + updateError.message };
    }

    const current = getCurrentUser();
    if (current && isClient()) {
      const updatedSession: UserSession = {
        ...current,
        phone: updates.phone !== undefined ? updates.phone.trim() : current.phone,
        department: updates.department !== undefined ? updates.department.trim() : current.department,
      };
      localStorage.setItem("jpt_auth_session", JSON.stringify(updatedSession));
      logOperation("Cập nhật thông tin", `Người dùng ${updatedSession.name} đã cập nhật thông tin cá nhân.`);
      return { success: true, updatedUser: updatedSession };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: `Lỗi hệ thống: ${err.message || String(err)}` };
  }
}

const USER_AVATAR_PREFIX = "user_avatar:";

/**
 * Fetch a single user's avatar URL from Supabase system_settings (5-min cache)
 */
export async function fetchUserAvatar(
  email: string,
  forceRefresh: boolean = false
): Promise<string | null> {
  const cleanEmail = email.toLowerCase().trim();
  if (!cleanEmail) return null;
  const key = `${USER_AVATAR_PREFIX}${cleanEmail}`;

  return withCache<string | null>(
    `user_avatar:${cleanEmail}`,
    async () => {
      try {
        const { data, error } = await supabase
          .from("system_settings")
          .select("setting_value")
          .eq("setting_key", key)
          .maybeSingle();

        if (error || !data) return null;
        const val = data.setting_value as any;
        return typeof val?.avatarUrl === "string" && val.avatarUrl.trim()
          ? val.avatarUrl
          : null;
      } catch {
        return null;
      }
    },
    300,
    forceRefresh
  );
}

/**
 * Fetch all user avatars as a map { [emailLower]: avatarUrl } (5-min cache)
 */
export async function fetchAllUserAvatars(
  forceRefresh: boolean = false
): Promise<Record<string, string>> {
  return withCache<Record<string, string>>(
    "user_avatar:all",
    async () => {
      try {
        const { data, error } = await supabase
          .from("system_settings")
          .select("setting_key, setting_value")
          .like("setting_key", `${USER_AVATAR_PREFIX}%`);

        if (error || !data) return {};
        const map: Record<string, string> = {};
        data.forEach((row: any) => {
          const email = String(row.setting_key || "").slice(USER_AVATAR_PREFIX.length).toLowerCase().trim();
          const url = row.setting_value?.avatarUrl;
          if (email && typeof url === "string" && url.trim()) {
            map[email] = url;
          }
        });
        return map;
      } catch {
        return {};
      }
    },
    300,
    forceRefresh
  );
}

/**
 * Save or clear current user's avatar image in Supabase system_settings & local session
 */
export async function updateCurrentUserAvatar(
  email: string,
  avatarUrl: string | null
): Promise<{ success: boolean; updatedUser?: UserSession; error?: string }> {
  try {
    const cleanEmail = email.toLowerCase().trim();
    if (!cleanEmail) {
      return { success: false, error: "Không xác định được email người dùng." };
    }
    const settingKey = `${USER_AVATAR_PREFIX}${cleanEmail}`;

    if (avatarUrl) {
      const { error } = await supabase
        .from("system_settings")
        .upsert(
          {
            setting_key: settingKey,
            setting_value: { avatarUrl },
            description: `Avatar người dùng ${cleanEmail}`,
            updated_at: new Date().toISOString(),
            updated_by: cleanEmail,
          },
          { onConflict: "setting_key" }
        );

      if (error) {
        console.error("Error saving user avatar:", error);
        return { success: false, error: "Lỗi khi lưu ảnh đại diện: " + error.message };
      }
    } else {
      const { error } = await supabase
        .from("system_settings")
        .delete()
        .eq("setting_key", settingKey);

      if (error) {
        console.error("Error removing user avatar:", error);
        return { success: false, error: "Lỗi khi xóa ảnh đại diện: " + error.message };
      }
    }

    invalidateCache("user_avatar");
    invalidateCache("auth_users");
    invalidateCache("sidebar:nhan_su_sync");

    const current = getCurrentUser();
    if (current && isClient() && current.email.toLowerCase().trim() === cleanEmail) {
      const updatedSession: UserSession = {
        ...current,
        avatarUrl: avatarUrl || undefined,
      };
      localStorage.setItem("jpt_auth_session", JSON.stringify(updatedSession));
      try {
        window.dispatchEvent(new Event("jpt-auth-change"));
      } catch {}
      logOperation(
        avatarUrl ? "Cập nhật ảnh đại diện" : "Xóa ảnh đại diện",
        `Người dùng ${updatedSession.name} (${cleanEmail}) đã ${avatarUrl ? "cập nhật" : "xóa"} ảnh đại diện.`
      );
      return { success: true, updatedUser: updatedSession };
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: `Lỗi hệ thống: ${err.message || String(err)}` };
  }
}
