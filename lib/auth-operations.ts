import { supabase } from "./supabase";
import { logOperation } from "./logger";
import { withCache, invalidateCache } from "./cache";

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
    id: "g-1",
    name: "Ban Giám Đốc",
    description: "Quyền quản lý toàn diện hệ thống IT Helpdesk",
    role: "Admin",
    permissions: ["/dashboard", "/requests", "/tickets", "/maintenance", "/projects", "/customers", "/opportunities", "/contacts", "/nhan-su", "/contracts", "/sla", "/users", "/settings"]
  },
  {
    id: "g-2",
    name: "Quản lý Dự án (PM)",
    description: "Cấp độ quản lý phân phối dự án và theo dõi hợp đồng",
    role: "PM",
    permissions: ["/dashboard", "/requests", "/tickets", "/maintenance", "/projects", "/customers", "/opportunities", "/contracts", "/notifications"]
  },
  {
    id: "g-3",
    name: "Đội Kỹ thuật & Support",
    description: "Nhóm kỹ thuật tiếp nhận vé hỗ trợ và triển khai bảo trì",
    role: "Technical",
    permissions: ["/dashboard", "/requests", "/tickets", "/maintenance"]
  },
  {
    id: "g-4",
    name: "Khách hàng Doanh nghiệp",
    description: "Cổng thông tin tự phục vụ dành cho đối tác, khách hàng",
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
      return data || [];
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
      const { data, error } = await supabase
        .from("system_users")
        .select("*")
        .order("created_at", { ascending: true });
      
      if (error) {
        console.error("Error fetching system users:", error);
        return SEED_USERS;
      }

      return (data || []).map(u => ({
        id: u.id,
        email: u.email,
        name: u.name,
        phone: u.phone,
        role: u.role,
        roleLabel: u.role_label,
        department: u.department,
        active: u.active,
        password: u.password,
        groupId: u.group_id,
        customerId: u.customer_id,
        created_at: u.created_at
      }));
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
  
  const session: UserSession = {
    email: userData.email,
    name: userData.name,
    role: groupData ? groupData.role : userData.role,
    roleLabel: groupData ? groupData.name : userData.role_label,
    department: userData.department,
    phone: userData.phone,
    customerId: userData.customer_id,
    permissions: groupData ? groupData.permissions : [],
    loginAt: new Date().toISOString()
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
    const techAllowedPaths = ["/dashboard", "/requests", "/tickets", "/maintenance", "/notifications"];
    return techAllowedPaths.some(p => path === p || path.startsWith(p + "/"));
  }

  if (role === "Customer") {
    return path === "/portal" || path.startsWith("/portal/");
  }

  return false;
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

  const newUser = {
    id: `u-${Date.now()}`,
    email: data.email.toLowerCase().trim(),
    name: data.name,
    phone: data.phone,
    role: role,
    role_label: roleLabel,
    department: data.department,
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

  if (department !== undefined) {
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
  if (["g-1", "g-2", "g-3", "g-4"].includes(id)) {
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
 * Update profile details (Name, Phone, Department) for current user
 */
export async function updateCurrentUserProfile(
  email: string,
  updates: { name?: string; phone?: string; department?: string }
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

    const payload: any = {};
    if (updates.name !== undefined) payload.name = updates.name.trim();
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
        name: updates.name !== undefined ? updates.name.trim() : current.name,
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
