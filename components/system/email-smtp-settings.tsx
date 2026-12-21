"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  DEFAULT_EMAIL_SMTP_CONFIG,
  EmailSendLog,
  EmailSmtpConfig,
  fetchEmailSendLogs,
  fetchEmailSmtpConfig,
  saveEmailSmtpConfig,
} from "@/lib/email-config";
import { getCurrentUser } from "@/lib/auth-operations";
import { logOperation } from "@/lib/logger";
import {
  Mail,
  Save,
  Send,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Eye,
  EyeOff,
  Clock,
  ShieldCheck,
  Play,
  ExternalLink,
  KeyRound,
  Info,
} from "lucide-react";

function parseDaysList(raw: string, fallback: number[]): number[] {
  const nums = raw
    .split(/[,;\s]+/)
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => !isNaN(n) && n >= 0 && n <= 365);
  return nums.length > 0 ? Array.from(new Set(nums)).sort((a, b) => b - a) : fallback;
}

export default function EmailSmtpSettings() {
  const currentUser = getCurrentUser();
  const [config, setConfig] = useState<EmailSmtpConfig>(DEFAULT_EMAIL_SMTP_CONFIG);
  const [maintDaysText, setMaintDaysText] = useState("7, 1");
  const [contractDaysText, setContractDaysText] = useState("30, 7");
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Test email state
  const [testRecipient, setTestRecipient] = useState(() => currentUser?.email || "techsupport@jprotech.vn");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Cron scan state
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);

  // Logs
  const [logs, setLogs] = useState<EmailSendLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadAll = async (force = false) => {
    setLoading(true);
    try {
      const [cfg, recentLogs] = await Promise.all([
        fetchEmailSmtpConfig(force),
        fetchEmailSendLogs(force),
      ]);
      const baseOrigin = typeof window !== "undefined" ? window.location.origin : "";
      setConfig({
        ...cfg,
        appBaseUrl: cfg.appBaseUrl || baseOrigin,
      });
      setMaintDaysText((cfg.maintenanceDaysBefore || [7, 1]).join(", "));
      setContractDaysText((cfg.contractDaysBefore || [30, 7]).join(", "));
      setLogs(recentLogs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll(true);
  }, []);

  const refreshLogs = async () => {
    setLoadingLogs(true);
    try {
      const recentLogs = await fetchEmailSendLogs(true);
      setLogs(recentLogs);
    } finally {
      setLoadingLogs(false);
    }
  };

  const handleProviderChange = (provider: "gmail" | "custom") => {
    if (provider === "gmail") {
      setConfig((prev) => ({
        ...prev,
        provider: "gmail",
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        user: prev.user || "techsupport@jprotech.vn",
      }));
    } else {
      setConfig((prev) => ({ ...prev, provider: "custom" }));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveMsg(null);
    try {
      const payload: EmailSmtpConfig = {
        ...config,
        maintenanceDaysBefore: parseDaysList(maintDaysText, [7, 1]),
        contractDaysBefore: parseDaysList(contractDaysText, [30, 7]),
      };
      const res = await saveEmailSmtpConfig(payload);
      if (res.success) {
        setSaveMsg({
          type: "success",
          text: `Đã lưu cấu hình Email (${payload.user}) thành công lên Supabase!`,
        });
        await logOperation(
          "Cấu hình Email (SMTP)",
          `Cập nhật máy chủ gửi mail ${payload.user} (${payload.host}:${payload.port}) - Trạng thái: ${
            payload.enabled ? "Đang bật" : "Đang tắt"
          }`
        );
        await loadAll(true);
      } else {
        setSaveMsg({ type: "error", text: res.error || "Không thể lưu cấu hình." });
      }
    } catch (err: unknown) {
      setSaveMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Lỗi hệ thống.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestEmail = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch("/api/email/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: testRecipient.trim(),
          host: config.host,
          port: config.port,
          secure: config.secure,
          user: config.user,
          password: config.password,
          fromName: config.fromName,
          replyTo: config.replyTo,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setTestResult({ success: true, message: data.message });
      } else {
        setTestResult({
          success: false,
          message: data.error || "Gửi email kiểm tra thất bại.",
        });
      }
      await refreshLogs();
    } catch (err: unknown) {
      setTestResult({
        success: false,
        message: err instanceof Error ? err.message : "Không thể kết nối máy chủ gửi mail.",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleRunCronNow = async (dryRun: boolean) => {
    setScanning(true);
    setScanResult(null);
    try {
      const res = await fetch("/api/email/cron-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (dryRun) {
          setScanResult(
            `Xem trước: tìm thấy ${data.totalFound} thông báo định kỳ (${data.pendingCount} thông báo chưa gửi hôm nay).`
          );
        } else {
          setScanResult(
            `Hoàn tất quét định kỳ: tìm thấy ${data.totalFound} mục · Đã gửi ${data.sentCount} · Bỏ qua ${data.skippedCount} · Lỗi ${data.failedCount}.`
          );
          await refreshLogs();
        }
      } else {
        setScanResult(`Lỗi: ${data.error || "Không thể quét thông báo."}`);
      }
    } catch (err: unknown) {
      setScanResult(`Lỗi kết nối: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setScanning(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-xs text-slate-500">
        Đang tải cấu hình Email SMTP...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-blue-50 via-indigo-50/70 to-emerald-50/60 border border-blue-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Mail size={20} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Cấu hình Máy chủ Gửi Email tự động (Gmail / Google Workspace)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Tài khoản gửi mặc định: <b className="text-blue-700">techsupport@jprotech.vn</b> qua{" "}
              <code className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[11px]">
                smtp.gmail.com:465
              </code>
              . Quyền nhận email từng nhóm được thiết lập tại{" "}
              <Link
                href="/users?tab=groups"
                className="text-blue-700 font-semibold hover:underline inline-flex items-center gap-0.5"
              >
                Administrator → Phân quyền nhóm <ExternalLink size={11} />
              </Link>
              .
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 cursor-pointer shrink-0 select-none">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
            className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
          />
          <span>{config.enabled ? "Đang bật gửi Email" : "Đang tạm tắt"}</span>
        </label>
      </div>

      {/* Google App Password Guide */}
      <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
        <KeyRound size={16} className="text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-bold">Hướng dẫn lấy Mật khẩu ứng dụng (App Password) cho Gmail techsupport@jprotech.vn:</div>
          <ol className="list-decimal pl-4 space-y-0.5 text-amber-900">
            <li>
              Đăng nhập tài khoản <b>techsupport@jprotech.vn</b> vào{" "}
              <a
                href="https://myaccount.google.com/security"
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold text-blue-700"
              >
                myaccount.google.com/security
              </a>{" "}
              và đảm bảo đã bật <b>Xác minh 2 bước (2-Step Verification)</b>.
            </li>
            <li>
              Mở mục{" "}
              <a
                href="https://myaccount.google.com/apppasswords"
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold text-blue-700"
              >
                Mật khẩu ứng dụng (App Passwords)
              </a>
              , đặt tên ứng dụng (VD: <i>JPT Helpdesk</i>) và bấm <b>Tạo</b>.
            </li>
            <li>
              Sao chép chuỗi <b>16 ký tự</b> vừa tạo dán vào ô <b>Mật khẩu ứng dụng</b> bên dưới → bấm <b>Lưu cấu hình</b> → bấm <b>Gửi email thử</b> để kiểm tra.
            </li>
          </ol>
        </div>
      </div>

      {/* Main Config Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: SMTP Server Config */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-blue-600" />
              <span>Thông số kết nối SMTP</span>
            </h3>
            <div className="inline-flex bg-slate-100 p-0.5 rounded-lg text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleProviderChange("gmail")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  config.provider === "gmail"
                    ? "bg-white text-blue-700 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                Gmail / Workspace
              </button>
              <button
                type="button"
                onClick={() => handleProviderChange("custom")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  config.provider === "custom"
                    ? "bg-white text-blue-700 shadow-2xs"
                    : "text-slate-600"
                }`}
              >
                SMTP khác
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Email gửi (SMTP User) <span className="text-red-500">*</span>
              </label>
              <input
                type="email"
                value={config.user}
                onChange={(e) => setConfig((prev) => ({ ...prev, user: e.target.value }))}
                placeholder="techsupport@jprotech.vn"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Mật khẩu ứng dụng (App Password) <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={config.password}
                  onChange={(e) => setConfig((prev) => ({ ...prev, password: e.target.value }))}
                  placeholder="xxxx xxxx xxxx xxxx (16 ký tự)"
                  className="w-full px-3 py-2 pr-9 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">Tên người gửi hiển thị</label>
              <input
                type="text"
                value={config.fromName}
                onChange={(e) => setConfig((prev) => ({ ...prev, fromName: e.target.value }))}
                placeholder="JProTech Helpdesk"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">Email phản hồi (Reply-To)</label>
              <input
                type="email"
                value={config.replyTo || ""}
                onChange={(e) => setConfig((prev) => ({ ...prev, replyTo: e.target.value }))}
                placeholder="techsupport@jprotech.vn"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-600 mb-1">SMTP Host</label>
              <input
                type="text"
                value={config.host}
                onChange={(e) => setConfig((prev) => ({ ...prev, host: e.target.value }))}
                placeholder="smtp.gmail.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Port</label>
                <input
                  type="number"
                  value={config.port}
                  onChange={(e) => {
                    const p = parseInt(e.target.value, 10) || 465;
                    setConfig((prev) => ({ ...prev, port: p, secure: p === 465 }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Bảo mật</label>
                <select
                  value={config.secure ? "ssl" : "starttls"}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      secure: e.target.value === "ssl",
                      port: e.target.value === "ssl" ? 465 : 587,
                    }))
                  }
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-blue-500 text-sm cursor-pointer"
                >
                  <option value="ssl">SSL/TLS (465)</option>
                  <option value="starttls">STARTTLS (587)</option>
                </select>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 mb-1">
                Đường dẫn phần mềm (gắn nút mở nhanh trong email)
              </label>
              <input
                type="url"
                value={config.appBaseUrl || ""}
                onChange={(e) => setConfig((prev) => ({ ...prev, appBaseUrl: e.target.value }))}
                placeholder="https://jpt-helpdesk.vercel.app"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm font-mono"
              />
            </div>
          </div>

          {/* Scheduled Reminder Lead Times */}
          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <Clock size={14} className="text-amber-600" />
              <span>Cấu hình thời điểm nhắc định kỳ (tự động chạy 08:00 sáng hằng ngày)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Nhắc kỳ bảo trì trước (ngày, cách nhau dấu phẩy)
                </label>
                <input
                  type="text"
                  value={maintDaysText}
                  onChange={(e) => setMaintDaysText(e.target.value)}
                  placeholder="7, 1"
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Nhắc hợp đồng hết hạn trước (ngày)
                </label>
                <input
                  type="text"
                  value={contractDaysText}
                  onChange={(e) => setContractDaysText(e.target.value)}
                  placeholder="30, 7"
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Cảnh báo Ticket sắp quá hạn SLA trước (giờ)
                </label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={config.slaHoursBefore}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      slaHoursBefore: Math.max(1, parseInt(e.target.value, 10) || 2),
                    }))
                  }
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Nhắc Task dự án sắp đến hạn trước (ngày)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={config.projectTaskDaysBefore}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      projectTaskDaysBefore: Math.max(0, parseInt(e.target.value, 10) || 2),
                    }))
                  }
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-sm"
                />
              </div>
            </div>
          </div>

          {saveMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 border ${
                saveMsg.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                  : "bg-red-50 border-red-200 text-red-700"
              }`}
            >
              {saveMsg.type === "success" ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
              <span>{saveMsg.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <span className="text-[11px] text-slate-400">
              {config.updated_at
                ? `Cập nhật gần nhất: ${new Date(config.updated_at).toLocaleString("vi-VN")}`
                : "Chưa lưu cấu hình lên hệ thống"}
            </span>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Save size={14} />
              <span>{saving ? "Đang lưu..." : "Lưu cấu hình Email"}</span>
            </button>
          </div>
        </div>

        {/* Right: Test Email & Manual Scheduled Scan */}
        <div className="lg:col-span-5 space-y-4">
          {/* Test Send Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <Send size={15} className="text-blue-600" />
              <span>Kiểm tra gửi Email (Test)</span>
            </h3>
            <p className="text-xs text-slate-500">
              Gửi thử 1 email từ <b>{config.user || "techsupport@jprotech.vn"}</b> để xác nhận kết nối Gmail SMTP hoạt động.
            </p>
            <div className="flex gap-2">
              <input
                type="email"
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="nhap-email-nhan-thu@jprotech.vn"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500 text-xs"
              />
              <button
                type="button"
                onClick={handleTestEmail}
                disabled={testing}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Send size={13} />
                <span>{testing ? "Đang gửi..." : "Gửi thử"}</span>
              </button>
            </div>
            {testResult && (
              <div
                className={`p-3 rounded-xl text-xs border flex items-start gap-2 ${
                  testResult.success
                    ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                    : "bg-red-50 border-red-200 text-red-700"
                }`}
              >
                {testResult.success ? (
                  <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}
          </div>

          {/* Manual Cron Scan Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <Clock size={15} className="text-amber-600" />
              <span>Quét thông báo định kỳ (Bảo trì · SLA · Dự án · Hợp đồng)</span>
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Hệ thống tự động quét lúc <b>08:00 sáng hằng ngày</b> (chống gửi trùng trong ngày). Admin có thể chủ động kiểm tra hoặc kích hoạt gửi ngay tại đây.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleRunCronNow(true)}
                disabled={scanning}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Info size={13} />
                <span>Xem trước danh sách</span>
              </button>
              <button
                type="button"
                onClick={() => handleRunCronNow(false)}
                disabled={scanning}
                className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play size={13} />
                <span>{scanning ? "Đang quét..." : "Quét & gửi ngay"}</span>
              </button>
            </div>
            {scanResult && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                {scanResult}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Email Send Logs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-800">Lịch sử gửi Email gần đây</h3>
            <p className="text-[11px] text-slate-500">Lưu 100 lượt gửi gần nhất để đối soát trạng thái</p>
          </div>
          <button
            type="button"
            onClick={refreshLogs}
            disabled={loadingLogs}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={12} className={loadingLogs ? "animate-spin" : ""} />
            <span>Làm mới</span>
          </button>
        </div>

        {logs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Chưa có lượt gửi email nào được ghi nhận.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[320px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] sticky top-0 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Thời gian</th>
                  <th className="px-4 py-2.5">Loại sự kiện</th>
                  <th className="px-4 py-2.5">Tiêu đề</th>
                  <th className="px-4 py-2.5">Người nhận</th>
                  <th className="px-4 py-2.5">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 whitespace-nowrap text-slate-500 tabular-nums">
                      {new Date(log.timestamp).toLocaleString("vi-VN")}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap font-semibold text-slate-700">
                      {log.eventLabel}
                    </td>
                    <td className="px-4 py-2.5 max-w-[260px] truncate text-slate-800" title={log.subject}>
                      {log.subject}
                    </td>
                    <td
                      className="px-4 py-2.5 max-w-[220px] truncate text-slate-600"
                      title={log.recipients.join(", ")}
                    >
                      {log.recipients.length > 0 ? log.recipients.join(", ") : "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {log.status === "sent" ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                          Đã gửi
                        </span>
                      ) : log.status === "skipped" ? (
                        <span
                          className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-semibold text-[11px]"
                          title={log.error}
                        >
                          Bỏ qua
                        </span>
                      ) : (
                        <span
                          className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 font-semibold text-[11px]"
                          title={log.error}
                        >
                          Lỗi
                        </span>
                      )}
                      {log.error && (
                        <div className="text-[10px] text-red-600 mt-0.5 max-w-[260px] truncate" title={log.error}>
                          {log.error}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
