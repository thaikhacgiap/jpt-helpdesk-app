import { supabase } from "./supabase";
import {
  AllGroupEmailPermissions,
  DEFAULT_EMAIL_SMTP_CONFIG,
  EMAIL_NOTIFICATION_EVENTS,
  EmailEventKey,
  EmailNotifyPayload,
  EmailSendLog,
  EmailSmtpConfig,
  normalizeGroupEmailRules,
  SETTING_KEY_EMAIL_LOGS,
  SETTING_KEY_EMAIL_SMTP,
  SETTING_KEY_GROUP_EMAIL_PERMS,
} from "./email-config";
import { sendSmtpMail } from "./smtp-client";
import { UserGroup } from "./auth-operations";

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeName(str?: string | null): string {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export async function loadServerEmailSmtpConfig(): Promise<EmailSmtpConfig> {
  let saved: Partial<EmailSmtpConfig> = {};
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("setting_value")
      .eq("setting_key", SETTING_KEY_EMAIL_SMTP)
      .maybeSingle();
    if (data?.setting_value && typeof data.setting_value === "object") {
      saved = data.setting_value as Partial<EmailSmtpConfig>;
    }
  } catch (err) {
    console.warn("[EmailServer] Could not read SMTP settings:", err);
  }

  const merged: EmailSmtpConfig = {
    ...DEFAULT_EMAIL_SMTP_CONFIG,
    ...saved,
    host: (saved.host || process.env.SMTP_HOST || DEFAULT_EMAIL_SMTP_CONFIG.host).trim(),
    port: Number(saved.port || process.env.SMTP_PORT || DEFAULT_EMAIL_SMTP_CONFIG.port),
    user: (saved.user || process.env.SMTP_USER || DEFAULT_EMAIL_SMTP_CONFIG.user).trim(),
    password: (saved.password || process.env.SMTP_PASS || "").replace(/\s+/g, ""),
    fromName: (saved.fromName || process.env.SMTP_FROM_NAME || DEFAULT_EMAIL_SMTP_CONFIG.fromName).trim(),
  };

  return merged;
}

export async function loadServerGroupEmailPermissions(): Promise<AllGroupEmailPermissions> {
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("setting_value")
      .eq("setting_key", SETTING_KEY_GROUP_EMAIL_PERMS)
      .maybeSingle();
    if (data?.setting_value && typeof data.setting_value === "object") {
      return data.setting_value as AllGroupEmailPermissions;
    }
  } catch (err) {
    console.warn("[EmailServer] Could not read group email permissions:", err);
  }
  return {};
}

export async function appendEmailSendLog(entry: Omit<EmailSendLog, "id" | "timestamp">): Promise<void> {
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("setting_value")
      .eq("setting_key", SETTING_KEY_EMAIL_LOGS)
      .maybeSingle();

    const current: EmailSendLog[] = Array.isArray(data?.setting_value)
      ? (data.setting_value as EmailSendLog[])
      : [];

    const nextLog: EmailSendLog = {
      id: `em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };

    const updated = [nextLog, ...current].slice(0, 100);
    await supabase.from("system_settings").upsert(
      {
        setting_key: SETTING_KEY_EMAIL_LOGS,
        setting_value: updated,
        updated_at: new Date().toISOString(),
        updated_by: "email_service",
      },
      { onConflict: "setting_key" }
    );
  } catch (err) {
    console.warn("[EmailServer] Failed to write email log:", err);
  }
}

export function buildJptEmailHtml(params: {
  headline: string;
  eventLabel: string;
  summary?: string;
  details: { label: string; value: string }[];
  actionUrl?: string;
  actionLabel?: string;
  senderEmail: string;
}): string {
  const { headline, eventLabel, summary, details, actionUrl, actionLabel, senderEmail } = params;

  const rowsHtml = details
    .filter((d) => d.value && String(d.value).trim() !== "")
    .map(
      (d) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#4b5563;font-weight:600;width:34%;vertical-align:top;background:#f8fafc;">${escapeHtml(d.label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;color:#111827;vertical-align:top;white-space:pre-line;">${escapeHtml(d.value)}</td>
      </tr>`
    )
    .join("");

  const buttonHtml = actionUrl
    ? `<div style="margin-top:20px;">
        <a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#1f4fd1;color:#ffffff;text-decoration:none;font-weight:600;font-size:13px;padding:10px 20px;border-radius:8px;">
          ${escapeHtml(actionLabel || "Mở trên JPT Helpdesk")} →
        </a>
      </div>`
    : "";

  return `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:20px;background:#f4f5f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#1b2230;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #dde1e8;border-radius:12px;overflow:hidden;">
    <div style="background:#1f4fd1;padding:18px 24px;color:#ffffff;">
      <div style="font-size:11px;letter-spacing:0.6px;text-transform:uppercase;opacity:0.85;font-weight:600;">
        JPROTECH HELPDESK · ${escapeHtml(eventLabel)}
      </div>
      <h1 style="margin:6px 0 0;font-size:18px;line-height:1.35;font-weight:700;color:#ffffff;">
        ${escapeHtml(headline)}
      </h1>
    </div>

    <div style="padding:20px 24px;font-size:14px;line-height:1.55;">
      ${summary ? `<p style="margin:0 0 16px;color:#374151;white-space:pre-line;">${escapeHtml(summary)}</p>` : ""}
      ${
        rowsHtml
          ? `<table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;font-size:13px;">
              ${rowsHtml}
            </table>`
          : ""
      }
      ${buttonHtml}
    </div>

    <div style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280;">
      Email tự động từ hệ thống <b>JProTech Helpdesk</b> (${escapeHtml(senderEmail)}).<br/>
      Quản trị viên có thể bật/tắt loại thông báo này tại mục <b>Administrator → Phân quyền nhóm</b>.
    </div>
  </div>
</body>
</html>`;
}

/**
 * Resolve all recipient email addresses permitted for a given eventKey according to
 * Administrator -> Phân quyền nhóm email notification matrix.
 */
export async function resolveEventRecipients(params: {
  eventKey: EmailEventKey;
  relatedUserEmails?: string[];
  relatedUserNames?: string[];
  relatedCustomerId?: string;
  extraRecipients?: string[];
}): Promise<string[]> {
  const { eventKey, relatedUserEmails = [], relatedUserNames = [], relatedCustomerId, extraRecipients = [] } = params;

  const [{ data: groupsData }, { data: usersData }, { data: nsData }, allPerms] = await Promise.all([
    supabase.from("user_groups").select("id, role"),
    supabase.from("system_users").select("id, email, name, role, group_id, customer_id, active"),
    supabase.from("nhan_su").select("email, ten_nhan_su"),
    loadServerGroupEmailPermissions(),
  ]);

  const groupRoleMap = new Map<string, UserGroup["role"]>();
  (groupsData || []).forEach((g: { id: string; role: UserGroup["role"] }) => {
    groupRoleMap.set(g.id, g.role);
  });

  // Map normalized staff names to emails so matching by name ("Nguyễn Văn A" or "JPT Tuan.hm") works reliably
  const relatedEmailSet = new Set<string>(
    relatedUserEmails
      .map((e) => String(e || "").toLowerCase().trim())
      .filter((e) => e.includes("@"))
  );

  const normalizedRelatedNames = new Set<string>(
    relatedUserNames
      .flatMap((raw) => String(raw || "").split(/[,;/]+/))
      .map((n) => normalizeName(n))
      .filter(Boolean)
  );

  (nsData || []).forEach((ns: { email?: string; ten_nhan_su?: string }) => {
    const emailLower = (ns.email || "").toLowerCase().trim();
    const nsNameNorm = normalizeName(ns.ten_nhan_su);
    if (emailLower && nsNameNorm && normalizedRelatedNames.has(nsNameNorm)) {
      relatedEmailSet.add(emailLower);
    }
  });

  const recipients = new Set<string>();

  (usersData || []).forEach(
    (u: {
      email?: string;
      name?: string;
      role?: UserGroup["role"];
      group_id?: string;
      customer_id?: string;
      active?: boolean;
    }) => {
      if (u.active === false) return;
      const email = (u.email || "").toLowerCase().trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return;

      const groupId = u.group_id || "";
      const role: UserGroup["role"] = groupRoleMap.get(groupId) || u.role || "Technical";
      const rules = normalizeGroupEmailRules(allPerms[groupId], role);
      const rule = rules[eventKey];
      if (!rule || !rule.enabled) return;

      if (rule.scope === "all") {
        // For Customer role, even if scope is "all", restrict to matching customer when relatedCustomerId is provided
        if (role === "Customer" && relatedCustomerId && u.customer_id !== relatedCustomerId) {
          return;
        }
        recipients.add(email);
        return;
      }

      // scope === "assigned"
      const userNameNorm = normalizeName(u.name);
      const isRelatedByEmail = relatedEmailSet.has(email);
      const isRelatedByName = userNameNorm && normalizedRelatedNames.has(userNameNorm);
      const isRelatedByCustomer =
        role === "Customer" && !!relatedCustomerId && u.customer_id === relatedCustomerId;

      if (isRelatedByEmail || isRelatedByName || isRelatedByCustomer) {
        recipients.add(email);
      }
    }
  );

  extraRecipients.forEach((e) => {
    const clean = String(e || "").toLowerCase().trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      recipients.add(clean);
    }
  });

  return Array.from(recipients);
}

export async function dispatchEventEmail(
  payload: EmailNotifyPayload & { origin?: string }
): Promise<{ sent: boolean; recipients: string[]; reason?: string }> {
  const eventDef = EMAIL_NOTIFICATION_EVENTS.find((e) => e.key === payload.eventKey);
  const eventLabel = eventDef?.label || payload.eventKey;

  const smtp = await loadServerEmailSmtpConfig();
  if (!smtp.enabled) {
    return { sent: false, recipients: [], reason: "Cấu hình gửi Email đang tắt." };
  }

  if (!smtp.password) {
    await appendEmailSendLog({
      eventKey: payload.eventKey,
      eventLabel,
      recipients: [],
      subject: payload.subject,
      status: "skipped",
      error: "Chưa nhập Mật khẩu ứng dụng (App Password) cho techsupport@jprotech.vn trong mục Setting.",
    });
    return { sent: false, recipients: [], reason: "Chưa cấu hình mật khẩu ứng dụng Gmail." };
  }

  const recipients = await resolveEventRecipients({
    eventKey: payload.eventKey,
    relatedUserEmails: payload.relatedUserEmails,
    relatedUserNames: payload.relatedUserNames,
    relatedCustomerId: payload.relatedCustomerId,
    extraRecipients: payload.extraRecipients,
  });

  if (recipients.length === 0) {
    return { sent: false, recipients: [], reason: "Không có người nhận phù hợp theo cấu hình phân quyền." };
  }

  const baseUrl = (smtp.appBaseUrl || payload.origin || "").replace(/\/+$/, "");
  const actionUrl =
    payload.actionPath && baseUrl
      ? `${baseUrl}${payload.actionPath.startsWith("/") ? payload.actionPath : `/${payload.actionPath}`}`
      : undefined;

  const html = buildJptEmailHtml({
    headline: payload.headline,
    eventLabel,
    summary: payload.summary,
    details: payload.details,
    actionUrl,
    actionLabel: payload.actionLabel,
    senderEmail: smtp.user,
  });

  try {
    await sendSmtpMail({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      user: smtp.user,
      password: smtp.password,
      fromName: smtp.fromName,
      fromEmail: smtp.user,
      replyTo: smtp.replyTo || smtp.user,
      to: recipients,
      subject: payload.subject,
      html,
    });

    await appendEmailSendLog({
      eventKey: payload.eventKey,
      eventLabel,
      recipients,
      subject: payload.subject,
      status: "sent",
    });

    return { sent: true, recipients };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    await appendEmailSendLog({
      eventKey: payload.eventKey,
      eventLabel,
      recipients,
      subject: payload.subject,
      status: "failed",
      error: message,
    });
    return { sent: false, recipients, reason: message };
  }
}
