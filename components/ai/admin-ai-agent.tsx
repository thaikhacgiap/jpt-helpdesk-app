"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserSession } from "@/lib/auth-operations";
import {
  Bot,
  Check,
  Database,
  ExternalLink,
  KeyRound,
  Loader2,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  modelUsed?: string;
  isError?: boolean;
}

interface AdminAiConfigState {
  loaded: boolean;
  authorized: boolean;
  canUseAgent: boolean;
  enabled: boolean;
  hasApiKey: boolean;
  apiKeySource: "env" | "db" | "none";
  maskedKey: string;
  model: string;
  availableModels: string[];
  allowedAdminEmails: string[];
  adminUsers: Array<{ email: string; name: string }>;
}

const TOOL_LABELS: Record<string, string> = {
  get_system_overview: "Tổng quan hệ thống",
  search_tickets: "Tra cứu Ticket",
  search_projects: "Tra cứu Dự án",
  search_maintenance: "Tra cứu Bảo trì",
  get_team_workload: "Tải công việc Team",
  search_customers_and_contracts: "Khách hàng & Hợp đồng",
};

const QUICK_PROMPTS = [
  "Tổng quan tình hình hệ thống hôm nay",
  "Liệt kê các ticket quá hạn hoặc quá 48h chưa cập nhật",
  "Thống kê tải công việc của từng team và nhân sự đang bận nhất",
  "Tình trạng các dự án đang triển khai và rủi ro đang mở",
  "Hợp đồng nào sắp hết hạn trong 60 ngày tới?",
];

function renderInlineMarkdown(text: string): React.ReactNode[] {
  // Supports [label](/path), **bold**, and `code`
  const tokenRegex = /(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);
  return parts.map((part, i) => {
    if (!part) return null;
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const href = linkMatch[2];
      if (href.startsWith("/")) {
        return (
          <Link
            key={i}
            href={href}
            className="font-semibold text-[#1f4fd1] underline decoration-blue-300 hover:text-blue-800"
          >
            {label}
          </Link>
        );
      }
      return (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[#1f4fd1] underline"
        >
          {label}
        </a>
      );
    }
    const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
    if (boldMatch) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {boldMatch[1]}
        </strong>
      );
    }
    const codeMatch = part.match(/^`([^`]+)`$/);
    if (codeMatch) {
      return (
        <code
          key={i}
          className="px-1 py-0.2 rounded bg-slate-100 border border-slate-200 text-[11px] font-mono text-slate-800"
        >
          {codeMatch[1]}
        </code>
      );
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div className="space-y-1 text-xs leading-relaxed text-slate-800 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) return <div key={idx} className="h-1" />;

        if (line.startsWith("### ")) {
          return (
            <div key={idx} className="font-bold text-slate-900 pt-1 text-[12.5px]">
              {renderInlineMarkdown(line.slice(4))}
            </div>
          );
        }
        if (line.startsWith("## ")) {
          return (
            <div key={idx} className="font-bold text-slate-900 pt-1 text-[13px]">
              {renderInlineMarkdown(line.slice(3))}
            </div>
          );
        }
        if (/^[-*•]\s+/.test(line.trim())) {
          return (
            <div key={idx} className="flex items-start gap-1.5 pl-1">
              <span className="text-[#1f4fd1] font-bold leading-relaxed shrink-0">•</span>
              <span className="min-w-0 flex-1">
                {renderInlineMarkdown(line.trim().replace(/^[-*•]\s+/, ""))}
              </span>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(line.trim())) {
          const m = line.trim().match(/^(\d+\.)\s+(.*)$/);
          if (m) {
            return (
              <div key={idx} className="flex items-start gap-1.5 pl-1">
                <span className="text-slate-500 font-semibold shrink-0 tabular-nums">{m[1]}</span>
                <span className="min-w-0 flex-1">{renderInlineMarkdown(m[2])}</span>
              </div>
            );
          }
        }
        return <div key={idx}>{renderInlineMarkdown(line)}</div>;
      })}
    </div>
  );
}

export default function AdminAiAgent({ user }: { user: UserSession | null }) {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [config, setConfig] = useState<AdminAiConfigState>({
    loaded: false,
    authorized: false,
    canUseAgent: false,
    enabled: true,
    hasApiKey: false,
    apiKeySource: "none",
    maskedKey: "",
    model: "auto",
    availableModels: [],
    allowedAdminEmails: [],
    adminUsers: [],
  });

  // Settings form state
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [modelInput, setModelInput] = useState("auto");
  const [enabledInput, setEnabledInput] = useState(true);
  const [allowedEmailsInput, setAllowedEmailsInput] = useState<string[]>([]);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const isAdmin = user?.role === "Admin" && Boolean(user?.email);

  const loadConfig = async () => {
    if (!isAdmin || !user?.email) return;
    try {
      const res = await fetch(`/api/ai/config?email=${encodeURIComponent(user.email)}`);
      const data = await res.json();
      if (res.ok && data.authorized) {
        setConfig({
          loaded: true,
          authorized: true,
          canUseAgent: Boolean(data.canUseAgent),
          enabled: Boolean(data.enabled),
          hasApiKey: Boolean(data.hasApiKey),
          apiKeySource: data.apiKeySource || "none",
          maskedKey: data.maskedKey || "",
          model: data.model || "auto",
          availableModels: Array.isArray(data.availableModels) ? data.availableModels : [],
          allowedAdminEmails: Array.isArray(data.allowedAdminEmails) ? data.allowedAdminEmails : [],
          adminUsers: Array.isArray(data.adminUsers) ? data.adminUsers : [],
        });
        setModelInput(data.model || "auto");
        setEnabledInput(Boolean(data.enabled));
        setAllowedEmailsInput(Array.isArray(data.allowedAdminEmails) ? data.allowedAdminEmails : []);
      } else {
        setConfig((prev) => ({ ...prev, loaded: true, authorized: false, canUseAgent: false }));
      }
    } catch {
      setConfig((prev) => ({ ...prev, loaded: true }));
    }
  };

  useEffect(() => {
    loadConfig();
  }, [user?.email, user?.role]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, isOpen]);

  // Only render for authorized Admin accounts (and strictly those in allowlist if configured)
  if (!isAdmin) return null;
  if (config.loaded && (!config.authorized || !config.canUseAgent)) return null;

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email) return;
    setSavingConfig(true);
    setConfigMsg(null);
    try {
      const res = await fetch("/api/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userEmail: user.email,
          enabled: enabledInput,
          geminiApiKey: apiKeyInput.trim() || undefined,
          model: modelInput,
          allowedAdminEmails: allowedEmailsInput,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setApiKeyInput("");
        setConfigMsg({ ok: true, text: "Đã lưu cấu hình AI Agent thành công." });
        await loadConfig();
        setTimeout(() => {
          setConfigMsg(null);
          if (data.hasApiKey) setShowSettings(false);
        }, 1200);
      } else {
        setConfigMsg({ ok: false, text: data.error || "Không thể lưu cấu hình." });
      }
    } catch (err: unknown) {
      setConfigMsg({
        ok: false,
        text: err instanceof Error ? err.message : "Lỗi kết nối máy chủ.",
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const toggleAllowedAdmin = (email: string) => {
    const eLower = email.toLowerCase().trim();
    setAllowedEmailsInput((prev) =>
      prev.includes(eLower) ? prev.filter((item) => item !== eLower) : [...prev, eLower]
    );
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || sending || !user?.email) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);
    setShowSettings(false);

    try {
      const res = await fetch("/api/ai/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userEmail: user.email,
          userName: user.name,
          currentPath: pathname,
          messages: nextHistory
            .filter((m) => !m.isError)
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: data.reply,
            toolsUsed: data.toolsUsed || [],
            modelUsed: data.modelUsed,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: data.error || "Không thể nhận phản hồi từ AI Agent.",
            isError: true,
          },
        ]);
      }
    } catch (err: unknown) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: err instanceof Error ? err.message : "Lỗi kết nối tới AI Agent.",
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      {/* Floating Launcher Button (Bottom-Right, Admin Only) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            if (config.loaded && !config.hasApiKey) {
              setShowSettings(true);
            }
          }}
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-gradient-to-r from-teal-700 to-[#1f4fd1] hover:from-teal-800 hover:to-[#193fa8] text-white text-xs font-bold shadow-lg hover:shadow-xl transition-all cursor-pointer border border-white/20"
          title="Mở JPT AI Agent (chỉ dành cho Admin · Miễn phí)"
        >
          <Sparkles size={14} className="text-amber-300" />
          <span>JPT AI</span>
          <span
            className={`w-2 h-2 rounded-full ${
              config.hasApiKey ? "bg-emerald-400" : "bg-amber-300 animate-pulse"
            }`}
          />
        </button>
      )}

      {/* Floating AI Agent Panel */}
      {isOpen && (
        <div className="fixed bottom-4 right-4 z-50 w-[430px] max-w-[calc(100vw-24px)] h-[600px] max-h-[84vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#0f5b55] to-[#1f4fd1] text-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                <Bot size={16} className="text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-bold tracking-tight truncate">JPT AI Agent</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[9.5px] font-semibold">
                    Admin · Free
                  </span>
                </div>
                <div className="text-[10px] text-white/80 truncate">
                  {config.hasApiKey
                    ? `Gemini (${config.model === "auto" ? "Tự động chọn model mới" : config.model}) · Chỉ đọc dữ liệu thật`
                    : "Chưa nhập Gemini API Key miễn phí"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && !showSettings && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 transition cursor-pointer"
                  title="Bắt đầu hội thoại mới"
                >
                  <RotateCcw size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSettings((s) => !s)}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  showSettings ? "bg-white/25 text-white" : "hover:bg-white/15 text-white/90"
                }`}
                title="Cài đặt Gemini API Key & Danh sách Admin"
              >
                <Settings size={14} />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 transition cursor-pointer"
                title="Thu gọn"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Body: Settings View OR Chat View */}
          {showSettings ? (
            <form
              onSubmit={handleSaveConfig}
              className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs bg-slate-50/50"
            >
              <div className="bg-blue-50/80 border border-blue-200/80 rounded-xl p-3 space-y-1.5">
                <div className="font-bold text-blue-900 flex items-center gap-1.5">
                  <KeyRound size={13} />
                  <span>Cách lấy Gemini API Key miễn phí ($0)</span>
                </div>
                <ol className="list-decimal list-inside space-y-0.5 text-[11px] text-blue-900/90 leading-relaxed">
                  <li>
                    Mở{" "}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold underline inline-flex items-center gap-0.5 text-[#1f4fd1]"
                    >
                      Google AI Studio <ExternalLink size={10} />
                    </a>{" "}
                    và đăng nhập bằng tài khoản Google.
                  </li>
                  <li>Bấm <b>Create API key</b> (không cần thẻ tín dụng).</li>
                  <li>Dán key vào ô bên dưới và bấm <b>Lưu cấu hình</b>.</li>
                </ol>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Gemini API Key
                  </label>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={
                      config.hasApiKey
                        ? `Đang dùng: ${config.maskedKey} (${config.apiKeySource === "env" ? ".env" : "DB"}) — nhập mới để thay`
                        : "Dán AIzaSy... vào đây"
                    }
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:border-[#1f4fd1]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Model miễn phí
                    </label>
                    <select
                      value={modelInput}
                      onChange={(e) => setModelInput(e.target.value)}
                      className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-medium focus:outline-none focus:border-[#1f4fd1]"
                    >
                      <option value="auto">Tự động chọn model mới nhất (Khuyên dùng)</option>
                      {Array.from(
                        new Set([
                          "gemini-3.5-flash-lite",
                          "gemini-3.5-flash",
                          "gemini-flash-latest",
                          ...config.availableModels,
                          ...(modelInput && modelInput !== "auto" ? [modelInput] : []),
                        ])
                      ).map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={enabledInput}
                        onChange={(e) => setEnabledInput(e.target.checked)}
                        className="w-4 h-4 rounded accent-[#1f4fd1]"
                      />
                      <span className="text-xs font-semibold text-slate-700">Bật AI Agent</span>
                    </label>
                  </div>
                </div>
              </div>

              {/* Admin Allowlist (2-3 Admin Users) */}
              <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-700 inline-flex items-center gap-1.5">
                    <Users size={13} className="text-teal-600" />
                    <span>Chọn tài khoản Admin được dùng AI</span>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {allowedEmailsInput.length === 0
                      ? "Tất cả Admin"
                      : `${allowedEmailsInput.length} Admin`}
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-500">
                  Bỏ trống = tất cả tài khoản nhóm Admin đều dùng được. Tích chọn 2–3 email nếu muốn giới hạn cụ thể.
                </p>

                {config.adminUsers.length === 0 ? (
                  <div className="text-[11px] text-slate-400 italic">
                    Chưa tải được danh sách tài khoản Admin.
                  </div>
                ) : (
                  <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                    {config.adminUsers.map((adm) => {
                      const checked = allowedEmailsInput.includes(adm.email);
                      return (
                        <label
                          key={adm.email}
                          className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border cursor-pointer transition ${
                            checked
                              ? "bg-blue-50/70 border-blue-200"
                              : "bg-slate-50/60 border-slate-200/70 hover:bg-slate-100/70"
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAllowedAdmin(adm.email)}
                              className="w-3.5 h-3.5 rounded accent-[#1f4fd1] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-800 truncate text-[11.5px]">
                                {adm.name}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">{adm.email}</div>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl px-2.5 py-2 text-[10.5px] text-amber-900 flex items-start gap-1.5">
                <ShieldCheck size={13} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Chế độ an toàn: Agent chỉ đọc dữ liệu vận hành (Ticket, Dự án, Bảo trì, Hợp đồng) và tự động loại bỏ mật khẩu, CCCD, số điện thoại cá nhân.
                </span>
              </div>

              {configMsg && (
                <div
                  className={`px-2.5 py-2 rounded-lg text-[11px] font-medium border ${
                    configMsg.ok
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : "bg-red-50 border-red-200 text-red-700"
                  }`}
                >
                  {configMsg.text}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Quay lại Chat
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-3.5 py-1.5 rounded-lg bg-[#1f4fd1] hover:bg-[#193fa8] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {savingConfig ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                  <span>Lưu cấu hình</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Messages Area */}
              <div
                ref={scrollRef}
                className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50/60"
              >
                {!config.hasApiKey && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-950 space-y-2">
                    <div className="font-bold text-amber-900 flex items-center gap-1.5">
                      <KeyRound size={14} />
                      <span>Cần nhập Gemini API Key miễn phí để bắt đầu</span>
                    </div>
                    <p className="text-[11px] leading-relaxed">
                      Tạo key $0 tại Google AI Studio (không cần thẻ) rồi dán vào phần Cài đặt AI.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowSettings(true)}
                      className="px-3 py-1.5 rounded-lg bg-[#1f4fd1] hover:bg-[#193fa8] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Settings size={12} />
                      <span>Cấu hình API Key ngay</span>
                    </button>
                  </div>
                )}

                {messages.length === 0 ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="bg-white border border-slate-200/80 rounded-xl p-3 space-y-1">
                      <div className="text-xs font-bold text-slate-800">
                        Xin chào {user?.name || "Admin"} 👋
                      </div>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Tôi có thể tra cứu trực tiếp dữ liệu <b>Ticket</b>, <b>Dự án</b>, <b>Bảo trì</b>, <b>Tải công việc Team</b> và <b>Hợp đồng</b> theo thời gian thực.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[10.5px] font-semibold text-slate-400 uppercase tracking-wider px-0.5">
                        Câu hỏi gợi ý
                      </div>
                      {QUICK_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={sending || !config.hasApiKey}
                          onClick={() => handleSend(q)}
                          className="w-full text-left px-2.5 py-2 rounded-lg bg-white border border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/40 disabled:opacity-50 text-[11.5px] text-slate-700 font-medium transition cursor-pointer"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`max-w-[90%] rounded-xl px-3 py-2 ${
                          msg.role === "user"
                            ? "bg-[#1f4fd1] text-white text-xs leading-relaxed"
                            : msg.isError
                            ? "bg-red-50 border border-red-200 text-red-700 text-xs"
                            : "bg-white border border-slate-200/90 shadow-2xs"
                        }`}
                      >
                        {msg.role === "user" ? (
                          <span className="whitespace-pre-wrap">{msg.content}</span>
                        ) : (
                          <FormattedMessage content={msg.content} />
                        )}
                      </div>

                      {msg.role === "assistant" && msg.toolsUsed && msg.toolsUsed.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mt-1 px-0.5">
                          {msg.toolsUsed.map((tool) => (
                            <span
                              key={tool}
                              className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200/80 text-[9.5px] font-medium text-slate-500"
                            >
                              <Database size={9} className="text-teal-600" />
                              {TOOL_LABELS[tool] || tool}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}

                {sending && (
                  <div className="flex items-start">
                    <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-500 inline-flex items-center gap-2">
                      <Loader2 size={13} className="animate-spin text-[#1f4fd1]" />
                      <span>Đang truy vấn dữ liệu &amp; phân tích...</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSend();
                }}
                className="p-2.5 border-t border-slate-200 bg-white flex items-center gap-1.5 shrink-0"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending || !config.hasApiKey}
                  placeholder={
                    config.hasApiKey
                      ? "Hỏi về Ticket, Dự án, Bảo trì, Hợp đồng..."
                      : "Nhập API Key trong Cài đặt để hỏi..."
                  }
                  className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#1f4fd1] disabled:bg-slate-50"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim() || !config.hasApiKey}
                  className="h-8 px-3 rounded-lg bg-[#1f4fd1] hover:bg-[#193fa8] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center cursor-pointer transition"
                  title="Gửi câu hỏi"
                >
                  <Send size={13} />
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}
