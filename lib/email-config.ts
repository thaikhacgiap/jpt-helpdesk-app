import { supabase } from "./supabase";
import { withCache, invalidateCache } from "./cache";
import { getCurrentUser, UserGroup } from "./auth-operations";

export type EmailEventKey =
  | "request_created"
  | "request_assigned"
  | "request_completed"
  | "ticket_assigned"
  | "ticket_status_updated"
  | "ticket_sla_warning"
  | "maintenance_upcoming"
  | "maintenance_overdue"
  | "maintenance_completed"
  | "project_task_assigned"
  | "project_task_overdue"
  | "project_mom_report_sent"
  | "contract_expiring"
  | "system_account_security";

export type EmailNotificationScope = "all" | "assigned";

export interface EmailEventRule {
  enabled: boolean;
  scope: EmailNotificationScope;
}

export type GroupEmailRuleMap = Record<EmailEventKey, EmailEventRule>;

// Keyed by groupId (e.g. "g-1", "g-2", ...)
export type AllGroupEmailPermissions = Record<string, GroupEmailRuleMap>;

export interface EmailEventDefinition {
  key: EmailEventKey;
  module: "Yêu cầu" | "Ticket & SLA" | "Bảo trì định kỳ" | "Quản lý Dự án" | "Hợp đồng" | "Hệ thống";
  label: string;
  description: string;
  triggerType: "instant" | "scheduled";
  supportsScope: boolean;
  defaultByRole: Record<UserGroup["role"], EmailEventRule>;
}

export const EMAIL_NOTIFICATION_EVENTS: EmailEventDefinition[] = [
  // 1. Yêu cầu (Requests)
  {
    key: "request_created",
    module: "Yêu cầu",
    label: "Có yêu cầu mới (CR / SR / TR)",
    description: "Gửi ngay khi tạo yêu cầu mới hoặc khách hàng gửi từ Portal",
    triggerType: "instant",
    supportsScope: false,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: true, scope: "all" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },
  {
    key: "request_assigned",
    module: "Yêu cầu",
    label: "Yêu cầu được gán người tiếp nhận",
    description: "Gửi khi phân công hoặc thay đổi người tiếp nhận yêu cầu",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: false, scope: "all" },
      PM: { enabled: true, scope: "assigned" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },
  {
    key: "request_completed",
    module: "Yêu cầu",
    label: "Yêu cầu hoàn thành / đã đóng",
    description: "Gửi khi yêu cầu chuyển sang trạng thái Hoàn thành hoặc Đã đóng",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: false, scope: "assigned" },
      Customer: { enabled: true, scope: "assigned" },
    },
  },

  // 2. Ticket & SLA
  {
    key: "ticket_assigned",
    module: "Ticket & SLA",
    label: "Nhận Ticket Assign (được phân công xử lý)",
    description: "Gửi ngay khi Ticket được assign cho kỹ sư ở bước Arrange Resource",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: false, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },
  {
    key: "ticket_status_updated",
    module: "Ticket & SLA",
    label: "Ticket chuyển bước xử lý / Hoàn thành",
    description: "Gửi khi Ticket cập nhật tiến trình xử lý hoặc hoàn tất",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: false, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: false, scope: "assigned" },
      Customer: { enabled: true, scope: "assigned" },
    },
  },
  {
    key: "ticket_sla_warning",
    module: "Ticket & SLA",
    label: "Cảnh báo Ticket sắp quá hạn / vi phạm SLA",
    description: "Quét định kỳ và cảnh báo trước giờ SLA hoặc khi Ticket đã quá hạn",
    triggerType: "scheduled",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },

  // 3. Bảo trì định kỳ
  {
    key: "maintenance_upcoming",
    module: "Bảo trì định kỳ",
    label: "Thông báo sắp đến kỳ bảo trì",
    description: "Nhắc lịch hằng ngày trước ngày thực hiện bảo trì (mặc định trước 7 ngày & 1 ngày)",
    triggerType: "scheduled",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },
  {
    key: "maintenance_overdue",
    module: "Bảo trì định kỳ",
    label: "Cảnh báo kỳ bảo trì quá hạn chưa thực hiện",
    description: "Thông báo khi đợt bảo trì đã quá ngày kế hoạch nhưng chưa hoàn thành",
    triggerType: "scheduled",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },
  {
    key: "maintenance_completed",
    module: "Bảo trì định kỳ",
    label: "Hoàn thành đợt bảo trì",
    description: "Gửi khi một lần bảo trì được cập nhật sang trạng thái Hoàn thành",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: false, scope: "assigned" },
      Customer: { enabled: true, scope: "assigned" },
    },
  },

  // 4. Quản lý Dự án
  {
    key: "project_task_assigned",
    module: "Quản lý Dự án",
    label: "Được gán công việc (Task) / Action Item dự án",
    description: "Gửi khi nhân sự được phân công vào task trong Bảng kế hoạch hoặc Action Item cuộc họp",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: false, scope: "all" },
      PM: { enabled: true, scope: "assigned" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },
  {
    key: "project_task_overdue",
    module: "Quản lý Dự án",
    label: "Cảnh báo Task dự án sắp đến hạn / quá hạn",
    description: "Quét định kỳ các task dự án chưa hoàn thành sắp đến hạn hoặc đã trễ tiến độ",
    triggerType: "scheduled",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: false, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },
  {
    key: "project_mom_report_sent",
    module: "Quản lý Dự án",
    label: "Gửi Biên bản họp (MOM) / Báo cáo tiến độ dự án",
    description: "Gửi email trực tiếp khi PM bấm gửi Biên bản họp hoặc Báo cáo dự án",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },

  // 5. Hợp đồng
  {
    key: "contract_expiring",
    module: "Hợp đồng",
    label: "Cảnh báo Hợp đồng sắp hết hạn",
    description: "Nhắc tự động trước khi hợp đồng hết hiệu lực (mặc định trước 30 ngày & 7 ngày)",
    triggerType: "scheduled",
    supportsScope: false,
    defaultByRole: {
      Admin: { enabled: true, scope: "all" },
      PM: { enabled: true, scope: "all" },
      Technical: { enabled: false, scope: "all" },
      Customer: { enabled: false, scope: "assigned" },
    },
  },

  // 6. Hệ thống
  {
    key: "system_account_security",
    module: "Hệ thống",
    label: "Tạo tài khoản mới / Cấp lại mật khẩu",
    description: "Gửi thông tin đăng nhập khi Admin khởi tạo tài khoản hoặc đặt lại mật khẩu",
    triggerType: "instant",
    supportsScope: true,
    defaultByRole: {
      Admin: { enabled: true, scope: "assigned" },
      PM: { enabled: true, scope: "assigned" },
      Technical: { enabled: true, scope: "assigned" },
      Customer: { enabled: true, scope: "assigned" },
    },
  },
];

export const EMAIL_MODULES_ORDER: EmailEventDefinition["module"][] = [
  "Yêu cầu",
  "Ticket & SLA",
  "Bảo trì định kỳ",
  "Quản lý Dự án",
  "Hợp đồng",
  "Hệ thống",
];

export function buildDefaultGroupEmailRules(role: UserGroup["role"]): GroupEmailRuleMap {
  const result = {} as GroupEmailRuleMap;
  for (const ev of EMAIL_NOTIFICATION_EVENTS) {
    result[ev.key] = { ...ev.defaultByRole[role] };
  }
  return result;
}

export function normalizeGroupEmailRules(
  raw: Partial<GroupEmailRuleMap> | undefined,
  role: UserGroup["role"]
): GroupEmailRuleMap {
  const defaults = buildDefaultGroupEmailRules(role);
  if (!raw) return defaults;
  const merged = {} as GroupEmailRuleMap;
  for (const ev of EMAIL_NOTIFICATION_EVENTS) {
    const entry = raw[ev.key];
    if (entry && typeof entry.enabled === "boolean") {
      merged[ev.key] = {
        enabled: entry.enabled,
        scope: entry.scope === "assigned" ? "assigned" : "all",
      };
    } else {
      merged[ev.key] = { ...defaults[ev.key] };
    }
  }
  return merged;
}

export interface EmailSmtpConfig {
  enabled: boolean;
  provider: "gmail" | "custom";
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string; // Google App Password (16 chars)
  fromName: string;
  replyTo?: string;
  appBaseUrl?: string;
  // Scheduled lead times
  maintenanceDaysBefore: number[]; // e.g. [7, 1]
  contractDaysBefore: number[]; // e.g. [30, 7]
  projectTaskDaysBefore: number; // e.g. 2
  slaHoursBefore: number; // e.g. 2
  updated_at?: string;
  updated_by?: string;
}

export const DEFAULT_EMAIL_SMTP_CONFIG: EmailSmtpConfig = {
  enabled: true,
  provider: "gmail",
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  user: "techsupport@jprotech.vn",
  password: "",
  fromName: "JProTech Helpdesk",
  replyTo: "techsupport@jprotech.vn",
  appBaseUrl: "",
  maintenanceDaysBefore: [7, 1],
  contractDaysBefore: [30, 7],
  projectTaskDaysBefore: 2,
  slaHoursBefore: 2,
};

export interface EmailSendLog {
  id: string;
  timestamp: string;
  eventKey: EmailEventKey | "test_email";
  eventLabel: string;
  recipients: string[];
  subject: string;
  status: "sent" | "failed" | "skipped";
  error?: string;
}

export const SETTING_KEY_EMAIL_SMTP = "email_smtp_config";
export const SETTING_KEY_GROUP_EMAIL_PERMS = "group_email_permissions";
export const SETTING_KEY_EMAIL_LOGS = "email_send_logs";
export const SETTING_KEY_EMAIL_CRON_SENT = "email_cron_sent_keys";

export async function fetchEmailSmtpConfig(forceRefresh = false): Promise<EmailSmtpConfig> {
  return withCache<EmailSmtpConfig>(
    "email_smtp_config:current",
    async () => {
      try {
        const { data, error } = await supabase
          .from("system_settings")
          .select("setting_value, updated_at, updated_by")
          .eq("setting_key", SETTING_KEY_EMAIL_SMTP)
          .maybeSingle();

        if (!error && data?.setting_value) {
          return {
            ...DEFAULT_EMAIL_SMTP_CONFIG,
            ...data.setting_value,
            updated_at: data.updated_at,
            updated_by: data.updated_by,
          };
        }
      } catch (err) {
        console.warn("Could not load email SMTP config:", err);
      }
      return { ...DEFAULT_EMAIL_SMTP_CONFIG };
    },
    180,
    forceRefresh
  );
}

export async function saveEmailSmtpConfig(
  config: EmailSmtpConfig
): Promise<{ success: boolean; error?: string }> {
  const currentUser = getCurrentUser();
  if (!currentUser || currentUser.role !== "Admin") {
    return {
      success: false,
      error: "Chỉ tài khoản Quản trị viên (Admin) mới có quyền lưu cấu hình Email.",
    };
  }

  try {
    const normalized: EmailSmtpConfig = {
      ...DEFAULT_EMAIL_SMTP_CONFIG,
      ...config,
      host: (config.host || "smtp.gmail.com").trim(),
      port: Number(config.port) || 465,
      user: (config.user || "techsupport@jprotech.vn").trim(),
      password: (config.password || "").replace(/\s+/g, ""), // strip spaces from Google App Password
      fromName: (config.fromName || "JProTech Helpdesk").trim(),
      replyTo: (config.replyTo || config.user || "techsupport@jprotech.vn").trim(),
      updated_at: new Date().toISOString(),
      updated_by: currentUser.name ? `${currentUser.name} (${currentUser.email})` : currentUser.email,
    };

    const { error } = await supabase.from("system_settings").upsert(
      {
        setting_key: SETTING_KEY_EMAIL_SMTP,
        setting_value: normalized,
        updated_at: normalized.updated_at,
        updated_by: normalized.updated_by,
      },
      { onConflict: "setting_key" }
    );

    if (error) {
      return { success: false, error: `Lỗi lưu Supabase: ${error.message}` };
    }

    invalidateCache("email_smtp_config");
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi không xác định";
    return { success: false, error: message };
  }
}

export async function fetchAllGroupEmailPermissions(
  forceRefresh = false
): Promise<AllGroupEmailPermissions> {
  return withCache<AllGroupEmailPermissions>(
    "group_email_permissions:all",
    async () => {
      try {
        const { data, error } = await supabase
          .from("system_settings")
          .select("setting_value")
          .eq("setting_key", SETTING_KEY_GROUP_EMAIL_PERMS)
          .maybeSingle();

        if (!error && data?.setting_value && typeof data.setting_value === "object") {
          return data.setting_value as AllGroupEmailPermissions;
        }
      } catch (err) {
        console.warn("Could not load group email permissions:", err);
      }
      return {};
    },
    180,
    forceRefresh
  );
}

export async function saveGroupEmailPermissions(
  groupId: string,
  rules: GroupEmailRuleMap
): Promise<{ success: boolean; error?: string }> {
  const currentUser = getCurrentUser();
  try {
    const existing = await fetchAllGroupEmailPermissions(true);
    const updated: AllGroupEmailPermissions = {
      ...existing,
      [groupId]: rules,
    };

    const { error } = await supabase.from("system_settings").upsert(
      {
        setting_key: SETTING_KEY_GROUP_EMAIL_PERMS,
        setting_value: updated,
        updated_at: new Date().toISOString(),
        updated_by: currentUser?.email || "system",
      },
      { onConflict: "setting_key" }
    );

    if (error) {
      return { success: false, error: `Lỗi lưu cấu hình email nhóm: ${error.message}` };
    }

    invalidateCache("group_email_permissions");
    return { success: true };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi không xác định";
    return { success: false, error: message };
  }
}

export async function fetchEmailSendLogs(forceRefresh = false): Promise<EmailSendLog[]> {
  return withCache<EmailSendLog[]>(
    "email_send_logs:recent",
    async () => {
      try {
        const { data, error } = await supabase
          .from("system_settings")
          .select("setting_value")
          .eq("setting_key", SETTING_KEY_EMAIL_LOGS)
          .maybeSingle();

        if (!error && Array.isArray(data?.setting_value)) {
          return data.setting_value as EmailSendLog[];
        }
      } catch (err) {
        console.warn("Could not load email send logs:", err);
      }
      return [];
    },
    30,
    forceRefresh
  );
}

export interface EmailNotifyPayload {
  eventKey: EmailEventKey;
  subject: string;
  headline: string;
  summary?: string;
  details: { label: string; value: string }[];
  actionPath?: string;
  actionLabel?: string;
  relatedUserEmails?: string[];
  relatedUserNames?: string[];
  relatedCustomerId?: string;
  extraRecipients?: string[];
}

/**
 * Client-side non-blocking fire-and-forget trigger for instant email notifications.
 * Safe to call anywhere — never throws or blocks UI operations.
 */
export function triggerEmailNotification(payload: EmailNotifyPayload): void {
  if (typeof window === "undefined") return;
  const origin = window.location.origin;
  fetch("/api/email/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...payload, origin }),
  }).catch((err) => {
    console.warn("[EmailNotify] Background dispatch failed:", err);
  });
}
