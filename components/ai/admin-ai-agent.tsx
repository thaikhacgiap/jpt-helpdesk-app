"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserSession } from "@/lib/auth-operations";
import { fetchProjects, Project, ProjectTask } from "@/lib/project-operations";
import type { AiProposedAction } from "@/lib/ai-agent-server";
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Database,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  RotateCcw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";

export const AI_OPEN_PLAN_IMPORT_EVENT = "jpt:open-ai-plan-import";
export const PROJECT_PLAN_UPDATED_EVENT = "jpt:project-plan-updated";

type AgentViewMode = "chat" | "plan_import" | "settings";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
  modelUsed?: string;
  proposedActions?: AiProposedAction[];
  isError?: boolean;
}

type ActionExecutionState = {
  status: "pending" | "applying" | "applied" | "cancelled" | "error";
  updatedCount?: number;
  error?: string;
  expanded?: boolean;
};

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
  get_project_plan_tasks: "Đọc bảng Kế hoạch",
  propose_project_plan_updates: "Đề xuất cập nhật Kế hoạch",
};

const FIELD_LABELS: Record<string, string> = {
  assignee: "Người TH",
  startDate: "BĐ KH",
  endDate: "KT KH",
  actualStartDate: "BĐ TT",
  actualEndDate: "KT TT",
  status: "Trạng thái",
  progress: "Tiến độ",
  notes: "Ghi chú",
};

const QUICK_PROMPTS = [
  "Tổng quan tình hình hệ thống hôm nay",
  "Liệt kê các ticket quá hạn hoặc quá 48h chưa cập nhật",
  "Thống kê tải công việc của từng team và nhân sự đang bận nhất",
  "HN-PJ-1205 - M-Plan điền người thực hiện là Vương Nguyễn cho tất cả các task con",
  "HN-PJ-1205 - M-Plan điền ngày bắt đầu từ 05/01/2027, mỗi task con 1 ngày làm việc, bỏ qua Thứ 7 CN",
];

function fmtShortDate(raw?: string): string {
  if (!raw) return "—";
  const m = String(raw).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1].slice(2)}`;
  return raw;
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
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
  const [isExpanded, setIsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<AgentViewMode>("chat");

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
  const [actionStates, setActionStates] = useState<Record<string, ActionExecutionState>>({});
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  // AI Plan Import (Execution) state
  const [projectsList, setProjectsList] = useState<Project[]>([]);
  const [targetProjectId, setTargetProjectId] = useState<string>("");
  const [targetPlanId, setTargetPlanId] = useState<string>("main");
  const [newSubPlanName, setNewSubPlanName] = useState<string>("");
  const [applyMode, setApplyMode] = useState<"append" | "replace">("append");
  const [planFile, setPlanFile] = useState<File | null>(null);
  const [planRawText, setPlanRawText] = useState<string>("");
  const [planInstructions, setPlanInstructions] = useState<string>("");
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [parsingPlan, setParsingPlan] = useState(false);
  const [applyingPlan, setApplyingPlan] = useState(false);
  const [previewTasks, setPreviewTasks] = useState<ProjectTask[]>([]);
  const [previewWarnings, setPreviewWarnings] = useState<string[]>([]);
  const [previewModel, setPreviewModel] = useState<string>("");
  const [planError, setPlanError] = useState<string | null>(null);
  const [applySuccess, setApplySuccess] = useState<{
    projectId: string;
    projectCode: string;
    projectName: string;
    planName: string;
    insertedCount: number;
    totalTasksInPlan: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAdmin = user?.role === "Admin" && Boolean(user?.email);

  // Extract current projectId from pathname if user is viewing /projects/[id]
  const currentRouteProjectId = useMemo(() => {
    const m = pathname?.match(/^\/projects\/([^/?#]+)/);
    return m ? m[1] : "";
  }, [pathname]);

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

  // Load projects list when opening Plan Import tab
  useEffect(() => {
    if (isOpen && viewMode === "plan_import") {
      fetchProjects()
        .then((list) => {
          setProjectsList(list || []);
          if (!targetProjectId) {
            if (currentRouteProjectId && (list || []).some((p) => p.id === currentRouteProjectId)) {
              setTargetProjectId(currentRouteProjectId);
            } else if (list && list.length > 0) {
              setTargetProjectId(list[0].id);
            }
          }
        })
        .catch(() => {});
    }
  }, [isOpen, viewMode, currentRouteProjectId]);

  // Auto-sync targetProjectId when navigating to a project page
  useEffect(() => {
    if (currentRouteProjectId) {
      setTargetProjectId(currentRouteProjectId);
    }
  }, [currentRouteProjectId]);

  // Listen to custom event from Project Detail Page ("AI Nhập" button)
  useEffect(() => {
    const handleOpenImport = (ev: Event) => {
      const custom = ev as CustomEvent<{ projectId?: string; planId?: string }>;
      setIsOpen(true);
      setViewMode("plan_import");
      setIsExpanded(true);
      setApplySuccess(null);
      setPlanError(null);
      if (custom.detail?.projectId) setTargetProjectId(custom.detail.projectId);
      if (custom.detail?.planId) setTargetPlanId(custom.detail.planId);
    };
    window.addEventListener(AI_OPEN_PLAN_IMPORT_EVENT, handleOpenImport);
    return () => window.removeEventListener(AI_OPEN_PLAN_IMPORT_EVENT, handleOpenImport);
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending, isOpen, viewMode]);

  const selectedProject = useMemo(
    () => projectsList.find((p) => p.id === targetProjectId) || null,
    [projectsList, targetProjectId]
  );

  const previewStats = useMemo(() => {
    const phases = previewTasks.filter((t) => t.level === "phase").length;
    const mainTasks = previewTasks.filter((t) => t.level === "main").length;
    const subTasks = previewTasks.filter((t) => t.level === "sub" || t.level === "child").length;
    return { total: previewTasks.length, phases, mainTasks, subTasks };
  }, [previewTasks]);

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
          if (data.hasApiKey) setViewMode("chat");
        }, 1000);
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

  const handleSendChat = async (promptOverride?: string) => {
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
    setViewMode("chat");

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
        const proposed: AiProposedAction[] = Array.isArray(data.proposedActions)
          ? data.proposedActions
          : [];
        if (proposed.length > 0) {
          setActionStates((prev) => {
            const next = { ...prev };
            proposed.forEach((act) => {
              if (!next[act.id]) next[act.id] = { status: "pending", expanded: false };
            });
            return next;
          });
        }
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: data.reply,
            toolsUsed: data.toolsUsed || [],
            modelUsed: data.modelUsed,
            proposedActions: proposed,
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

  const handleConfirmAction = async (action: AiProposedAction) => {
    if (!user?.email) return;
    setActionStates((prev) => ({
      ...prev,
      [action.id]: { ...prev[action.id], status: "applying", error: undefined },
    }));

    try {
      const res = await fetch("/api/ai/execute-action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userEmail: user.email,
          userName: user.name,
          action,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setActionStates((prev) => ({
          ...prev,
          [action.id]: {
            ...prev[action.id],
            status: "applied",
            updatedCount: data.updatedCount || action.affectedCount,
            error: undefined,
          },
        }));
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent(PROJECT_PLAN_UPDATED_EVENT, {
              detail: { projectId: data.projectId, planId: data.planId },
            })
          );
        }
      } else {
        setActionStates((prev) => ({
          ...prev,
          [action.id]: {
            ...prev[action.id],
            status: "error",
            error: data.error || "Không thể áp dụng thay đổi.",
          },
        }));
      }
    } catch (err: unknown) {
      setActionStates((prev) => ({
        ...prev,
        [action.id]: {
          ...prev[action.id],
          status: "error",
          error: err instanceof Error ? err.message : "Lỗi kết nối khi áp dụng thay đổi.",
        },
      }));
    }
  };

  const handleCancelAction = (actionId: string) => {
    setActionStates((prev) => ({
      ...prev,
      [actionId]: { ...prev[actionId], status: "cancelled" },
    }));
  };

  const handleParsePlanWithAi = async () => {
    if (!user?.email || parsingPlan) return;
    if (!planFile && !planRawText.trim()) {
      setPlanError("Vui lòng chọn file (Excel/CSV/PDF/Ảnh) hoặc dán bảng kế hoạch vào ô bên dưới.");
      return;
    }

    setParsingPlan(true);
    setPlanError(null);
    setApplySuccess(null);
    setPreviewWarnings([]);

    try {
      const fd = new FormData();
      fd.append("userEmail", user.email);
      if (planFile) fd.append("file", planFile);
      if (planRawText.trim()) fd.append("rawText", planRawText.trim());
      if (planInstructions.trim()) fd.append("instructions", planInstructions.trim());

      const res = await fetch("/api/ai/parse-plan", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();

      if (res.ok && data.success) {
        setPreviewTasks(data.tasks || []);
        setPreviewWarnings(data.warnings || []);
        setPreviewModel(data.modelUsed || "");
        setIsExpanded(true);
      } else {
        setPlanError(data.error || "Không thể chuẩn hóa bảng kế hoạch.");
      }
    } catch (err: unknown) {
      setPlanError(err instanceof Error ? err.message : "Lỗi kết nối khi phân tích kế hoạch.");
    } finally {
      setParsingPlan(false);
    }
  };

  const handleApplyPlanToProject = async () => {
    if (!user?.email || applyingPlan || previewTasks.length === 0) return;
    if (!targetProjectId) {
      setPlanError("Vui lòng chọn dự án đích trước khi nhập.");
      return;
    }

    if (
      applyMode === "replace" &&
      targetPlanId !== "new_subplan" &&
      !window.confirm(
        `Bạn chọn chế độ "Thay thế toàn bộ" bảng kế hoạch đích bằng ${previewTasks.length} dòng mới. Tiếp tục?`
      )
    ) {
      return;
    }

    setApplyingPlan(true);
    setPlanError(null);
    try {
      const res = await fetch("/api/ai/apply-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userEmail: user.email,
          projectId: targetProjectId,
          targetPlan: targetPlanId,
          newSubPlanName: newSubPlanName.trim() || undefined,
          mode: applyMode,
          tasks: previewTasks,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setApplySuccess({
          projectId: data.projectId,
          projectCode: data.projectCode,
          projectName: data.projectName,
          planName: data.planName,
          insertedCount: data.insertedCount,
          totalTasksInPlan: data.totalTasksInPlan,
        });
        setPreviewTasks([]);
        setPlanFile(null);
        setPlanRawText("");
        setPlanInstructions("");
        // Notify currently open Project Detail page to reload plan live
        window.dispatchEvent(
          new CustomEvent(PROJECT_PLAN_UPDATED_EVENT, {
            detail: { projectId: data.projectId, planId: data.planId },
          })
        );
      } else {
        setPlanError(data.error || "Không thể lưu kế hoạch vào dự án.");
      }
    } catch (err: unknown) {
      setPlanError(err instanceof Error ? err.message : "Lỗi kết nối khi lưu kế hoạch.");
    } finally {
      setApplyingPlan(false);
    }
  };

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      setPlanFile(f);
      setPlanError(null);
      setApplySuccess(null);
    }
  };

  const panelSizeClass = isExpanded
    ? "w-[920px] max-w-[calc(100vw-24px)] h-[84vh]"
    : "w-[440px] max-w-[calc(100vw-24px)] h-[610px] max-h-[84vh]";

  return (
    <>
      {/* Floating Launcher Button (Bottom-Right, Admin Only) */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => {
            setIsOpen(true);
            if (config.loaded && !config.hasApiKey) {
              setViewMode("settings");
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
        <div
          className={`fixed bottom-4 right-4 z-50 ${panelSizeClass} bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden transition-all duration-200`}
        >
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
                    ? `Gemini (${config.model === "auto" ? "Tự động chọn model mới" : config.model}) · Hỏi đáp & Thực thi`
                    : "Chưa nhập Gemini API Key miễn phí"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {viewMode === "chat" && messages.length > 0 && (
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
                onClick={() => setIsExpanded((v) => !v)}
                className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 transition cursor-pointer"
                title={isExpanded ? "Thu nhỏ cửa sổ" : "Mở rộng cửa sổ để xem bảng"}
              >
                {isExpanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
              <button
                type="button"
                onClick={() => setViewMode((v) => (v === "settings" ? "chat" : "settings"))}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  viewMode === "settings" ? "bg-white/25 text-white" : "hover:bg-white/15 text-white/90"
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

          {/* Mode Tabs Bar (Chat vs AI Plan Import Execution) */}
          {viewMode !== "settings" && (
            <div className="px-3 py-1.5 bg-slate-100/80 border-b border-slate-200 flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode("chat")}
                className={`flex-1 py-1 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  viewMode === "chat"
                    ? "bg-white text-[#1f4fd1] shadow-2xs border border-slate-200/80"
                    : "text-slate-600 hover:bg-white/60"
                }`}
              >
                <MessageSquare size={12} />
                <span>Chat &amp; Thực thi AI</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("plan_import")}
                className={`flex-1 py-1 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  viewMode === "plan_import"
                    ? "bg-white text-teal-700 shadow-2xs border border-slate-200/80"
                    : "text-slate-600 hover:bg-white/60"
                }`}
              >
                <FileSpreadsheet size={12} />
                <span>Nhập Kế hoạch (AI)</span>
              </button>
            </div>
          )}

          {/* VIEW 1: SETTINGS */}
          {viewMode === "settings" ? (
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
                  Chế độ an toàn: Mọi thao tác ghi dữ liệu (nhập Kế hoạch dự án) đều hiển thị bản xem trước để Admin bấm xác nhận trước khi lưu vào Supabase.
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
                  onClick={() => setViewMode("chat")}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Quay lại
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
          ) : viewMode === "plan_import" ? (
            /* VIEW 2: AI PLAN NORMALIZATION & EXECUTION */
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs bg-slate-50/50">
              {!config.hasApiKey && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-amber-950 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium">
                    Cần nhập Gemini API Key miễn phí để AI chuẩn hóa kế hoạch.
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewMode("settings")}
                    className="px-2.5 py-1 rounded-lg bg-[#1f4fd1] text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Cài đặt Key
                  </button>
                </div>
              )}

              {applySuccess && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-emerald-900 space-y-1.5">
                  <div className="font-bold flex items-center gap-1.5 text-emerald-800">
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                    <span>
                      Đã nhập thành công {applySuccess.insertedCount} công việc vào {applySuccess.planName}!
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-800/90">
                    Dự án: <b>{applySuccess.projectCode} — {applySuccess.projectName}</b> (hiện có tổng {applySuccess.totalTasksInPlan} dòng trong bảng kế hoạch).
                  </div>
                  <div className="pt-0.5">
                    <Link
                      href={`/projects/${applySuccess.projectId}?tab=plan`}
                      onClick={() => setIsOpen(false)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                    >
                      <span>Mở bảng Kế hoạch dự án</span>
                      <ExternalLink size={11} />
                    </Link>
                  </div>
                </div>
              )}

              {planError && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-2.5 text-red-700 text-[11.5px] flex items-start gap-1.5">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                  <span>{planError}</span>
                </div>
              )}

              {/* Step 1: Upload / Paste Raw Plan */}
              {previewTasks.length === 0 ? (
                <div className="space-y-2.5">
                  {/* Target Project Selector */}
                  <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                    <label className="block text-[11px] font-bold text-slate-700">
                      1. Dự án đích cần nhập kế hoạch
                    </label>
                    <select
                      value={targetProjectId}
                      onChange={(e) => {
                        setTargetProjectId(e.target.value);
                        setTargetPlanId("main");
                      }}
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800 focus:outline-none focus:border-teal-600"
                    >
                      <option value="">-- Chọn dự án --</option>
                      {projectsList.map((p) => (
                        <option key={p.id} value={p.id}>
                          [{p.code}] {p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* File Dropzone + Raw Text */}
                  <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2">
                    <label className="block text-[11px] font-bold text-slate-700">
                      2. Đính kèm bảng kế hoạch bất kỳ hoặc dán nội dung
                    </label>

                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDraggingFile(true);
                      }}
                      onDragLeave={() => setIsDraggingFile(false)}
                      onDrop={handleDropFile}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-xl p-3 text-center cursor-pointer transition ${
                        isDraggingFile
                          ? "border-teal-500 bg-teal-50/70"
                          : planFile
                          ? "border-emerald-300 bg-emerald-50/40"
                          : "border-slate-200 hover:border-teal-400 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv,.txt,.pdf,.png,.jpg,.jpeg,.webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          setPlanFile(f);
                          setPlanError(null);
                          setApplySuccess(null);
                        }}
                      />
                      {planFile ? (
                        <div className="flex items-center justify-between gap-2 text-left">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileSpreadsheet size={16} className="text-emerald-600 shrink-0" />
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate">{planFile.name}</div>
                              <div className="text-[10.5px] text-slate-500">
                                {(planFile.size / 1024).toFixed(1)} KB · Bấm để chọn file khác
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPlanFile(null);
                              if (fileInputRef.current) fileInputRef.current.value = "";
                            }}
                            className="p-1 rounded hover:bg-red-100 text-slate-400 hover:text-red-600 cursor-pointer"
                            title="Gỡ file"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <Upload size={18} className="mx-auto text-teal-600" />
                          <div className="text-[11.5px] font-semibold text-slate-700">
                            Kéo thả hoặc bấm chọn file kế hoạch
                          </div>
                          <div className="text-[10.5px] text-slate-400">
                            Hỗ trợ Excel (.xlsx, .xls), CSV, PDF, Ảnh chụp bảng (.png, .jpg)
                          </div>
                        </div>
                      )}
                    </div>

                    <textarea
                      rows={4}
                      value={planRawText}
                      onChange={(e) => setPlanRawText(e.target.value)}
                      placeholder="Hoặc dán trực tiếp bảng copy từ Excel, Word, Zalo, Email vào đây..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/40 px-2.5 py-2 text-xs focus:outline-none focus:bg-white focus:border-teal-600 resize-y"
                    />

                    <input
                      type="text"
                      value={planInstructions}
                      onChange={(e) => setPlanInstructions(e.target.value)}
                      placeholder="Ghi chú thêm cho AI (tùy chọn): VD: Gán Phase 1 cho Đỗ Quang Bách, bỏ dòng tổng..."
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-teal-600"
                    />

                    <button
                      type="button"
                      disabled={parsingPlan || !config.hasApiKey || (!planFile && !planRawText.trim())}
                      onClick={handleParsePlanWithAi}
                      className="w-full h-9 rounded-xl bg-gradient-to-r from-teal-600 to-[#1f4fd1] hover:from-teal-700 hover:to-[#193fa8] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-xs"
                    >
                      {parsingPlan ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>AI đang đọc &amp; chuẩn hóa về form JPT...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles size={14} className="text-amber-300" />
                          <span>AI Phân tích &amp; Chuẩn hóa Kế hoạch</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                /* Step 2: Preview Normalized Plan & Confirm Apply */
                <div className="space-y-2.5">
                  {/* Summary & Destination Config */}
                  <div className="bg-white border border-teal-200 rounded-xl p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-teal-800 text-xs">
                          Bản xem trước chuẩn JPT
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10.5px] font-bold">
                          {previewStats.phases} Phase
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-blue-50 border border-blue-200 text-blue-700 text-[10.5px] font-bold">
                          {previewStats.mainTasks} Main
                        </span>
                        <span className="px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10.5px] font-bold">
                          {previewStats.subTasks} Sub
                        </span>
                        <span className="text-[10.5px] text-slate-500">
                          (Tổng {previewStats.total} dòng{previewModel ? ` · ${previewModel}` : ""})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewTasks([]);
                          setPreviewWarnings([]);
                          setPlanError(null);
                        }}
                        className="px-2 py-1 rounded-md border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer"
                      >
                        Chọn lại nguồn
                      </button>
                    </div>

                    {previewWarnings.length > 0 && (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 text-[11px] text-amber-900 space-y-0.5">
                        {previewWarnings.map((w, i) => (
                          <div key={i}>⚠ {w}</div>
                        ))}
                      </div>
                    )}

                    {/* Target Project + Target Plan + Mode */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-100">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                          Dự án đích
                        </label>
                        <select
                          value={targetProjectId}
                          onChange={(e) => {
                            setTargetProjectId(e.target.value);
                            setTargetPlanId("main");
                          }}
                          className="w-full h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-teal-600"
                        >
                          <option value="">-- Chọn dự án --</option>
                          {projectsList.map((p) => (
                            <option key={p.id} value={p.id}>
                              [{p.code}] {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                          Bảng kế hoạch đích
                        </label>
                        <select
                          value={targetPlanId}
                          onChange={(e) => setTargetPlanId(e.target.value)}
                          className="w-full h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-teal-600"
                        >
                          <option value="main">
                            {selectedProject?.mainPlanName || "M-Plan"} ({selectedProject?.plan?.length || 0} dòng)
                          </option>
                          {(selectedProject?.subPlans || []).map((sp) => (
                            <option key={sp.id} value={sp.id}>
                              {sp.name} ({sp.tasks?.length || 0} dòng)
                            </option>
                          ))}
                          <option value="new_subplan">+ Tạo S-Plan mới</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                          {targetPlanId === "new_subplan" ? "Tên S-Plan mới" : "Chế độ nhập"}
                        </label>
                        {targetPlanId === "new_subplan" ? (
                          <input
                            type="text"
                            value={newSubPlanName}
                            onChange={(e) => setNewSubPlanName(e.target.value)}
                            placeholder="VD: S-Plan Triển khai"
                            className="w-full h-7 px-2 rounded-md border border-slate-200 text-[11px] focus:outline-none focus:border-teal-600"
                          />
                        ) : (
                          <select
                            value={applyMode}
                            onChange={(e) => setApplyMode(e.target.value as "append" | "replace")}
                            className="w-full h-7 px-2 rounded-md border border-slate-200 bg-white text-[11px] font-semibold text-slate-800 focus:outline-none focus:border-teal-600"
                          >
                            <option value="append">Thêm tiếp vào cuối bảng</option>
                            <option value="replace">Thay thế toàn bộ bảng</option>
                          </select>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Preview Table (matching exact M-Plan / S-Plan 11 columns) */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                      <table className="w-full text-left border-collapse text-[11px] min-w-[960px]">
                        <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 text-slate-600 font-semibold">
                          <tr>
                            <th className="py-1.5 px-2 w-12 border-r border-slate-200/70">STT</th>
                            <th className="py-1.5 px-2 w-14 border-r border-slate-200/70">Cấp</th>
                            <th className="py-1.5 px-2 border-r border-slate-200/70">Công việc</th>
                            <th className="py-1.5 px-1.5 w-14 border-r border-slate-200/70 text-center">Số ngày</th>
                            <th className="py-1.5 px-2 w-24 border-r border-slate-200/70 text-center">Bắt đầu kế hoạch</th>
                            <th className="py-1.5 px-2 w-24 border-r border-slate-200/70 text-center">Kết thúc kế hoạch</th>
                            <th className="py-1.5 px-2 w-20 border-r border-slate-200/70 text-center">Bắt đầu TT</th>
                            <th className="py-1.5 px-2 w-20 border-r border-slate-200/70 text-center">Kết thúc TT</th>
                            <th className="py-1.5 px-2 w-28 border-r border-slate-200/70">Người thực hiện</th>
                            <th className="py-1.5 px-1.5 w-12 border-r border-slate-200/70 text-center">%</th>
                            <th className="py-1.5 px-2 w-24 border-r border-slate-200/70 text-center">Trạng thái</th>
                            <th className="py-1.5 px-2 w-28 border-r border-slate-200/70">Ghi chú</th>
                            <th className="py-1.5 px-1.5 w-8 text-center" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70">
                          {previewTasks.map((t, idx) => {
                            const isPhase = t.level === "phase";
                            const isSub = t.level === "sub" || t.level === "child";
                            const calcWorkdays = () => {
                              if (!t.startDate || !t.endDate) return null;
                              const s = new Date(`${t.startDate.slice(0, 10)}T00:00:00`);
                              const e = new Date(`${t.endDate.slice(0, 10)}T00:00:00`);
                              if (isNaN(s.getTime()) || isNaN(e.getTime()) || e < s) return null;
                              let wd = 0;
                              let cal = 0;
                              const c = new Date(s);
                              while (c <= e) {
                                cal++;
                                if (c.getDay() !== 0 && c.getDay() !== 6) wd++;
                                c.setDate(c.getDate() + 1);
                              }
                              return wd > 0 ? wd : cal;
                            };
                            const dur = calcWorkdays();
                            const statusVi =
                              t.status === "Completed"
                                ? "Hoàn thành"
                                : t.status === "In Progress"
                                ? "Đang thực hiện"
                                : "Chưa thực hiện";
                            return (
                              <tr
                                key={t.id}
                                className={
                                  isPhase
                                    ? "bg-indigo-50/70 font-bold text-slate-900"
                                    : isSub
                                    ? "bg-white text-slate-700"
                                    : "bg-slate-50/40 font-semibold text-slate-800"
                                }
                              >
                                <td className="py-1 px-2 border-r border-slate-200/60 whitespace-nowrap font-mono text-[10.5px]">
                                  {t.taskIndex || idx + 1}
                                </td>
                                <td className="py-1 px-2 border-r border-slate-200/60 whitespace-nowrap">
                                  <span
                                    className={`px-1.5 py-0.2 rounded text-[9.5px] font-bold ${
                                      isPhase
                                        ? "bg-indigo-100 text-indigo-800"
                                        : isSub
                                        ? "bg-slate-100 text-slate-600"
                                        : "bg-blue-100 text-blue-800"
                                    }`}
                                  >
                                    {isPhase ? "Phase" : isSub ? "Sub" : "Main"}
                                  </span>
                                </td>
                                <td
                                  className="py-1 px-2 border-r border-slate-200/60 max-w-[240px] truncate"
                                  title={t.title}
                                >
                                  <span className={isSub ? "pl-3" : ""}>
                                    {isSub ? "↳ " : ""}
                                    {t.title}
                                  </span>
                                </td>
                                <td className="py-1 px-1.5 border-r border-slate-200/60 text-center tabular-nums text-[10.5px] text-slate-700">
                                  {dur !== null ? dur : <span className="text-slate-400">—</span>}
                                </td>
                                <td className="py-1 px-2 border-r border-slate-200/60 text-center whitespace-nowrap tabular-nums text-[10.5px] text-slate-600">
                                  {fmtShortDate(t.startDate)}
                                </td>
                                <td className="py-1 px-2 border-r border-slate-200/60 text-center whitespace-nowrap tabular-nums text-[10.5px] text-slate-600">
                                  {fmtShortDate(t.endDate)}
                                </td>
                                <td className="py-1 px-2 border-r border-slate-200/60 text-center whitespace-nowrap tabular-nums text-[10.5px] text-slate-600">
                                  {fmtShortDate(t.actualStartDate)}
                                </td>
                                <td className="py-1 px-2 border-r border-slate-200/60 text-center whitespace-nowrap tabular-nums text-[10.5px] text-slate-600">
                                  {fmtShortDate(t.actualEndDate)}
                                </td>
                                <td
                                  className="py-1 px-2 border-r border-slate-200/60 max-w-[110px] truncate whitespace-nowrap"
                                  title={t.assignee || "—"}
                                >
                                  {t.assignee || <span className="text-slate-400">—</span>}
                                </td>
                                <td className="py-1 px-1.5 border-r border-slate-200/60 text-center tabular-nums">
                                  {t.progress || 0}%
                                </td>
                                <td className="py-1 px-2 border-r border-slate-200/60 text-center whitespace-nowrap text-[10.5px] text-slate-600">
                                  {statusVi}
                                </td>
                                <td
                                  className="py-1 px-2 border-r border-slate-200/60 max-w-[120px] truncate text-[10.5px] text-slate-500"
                                  title={t.notes || ""}
                                >
                                  {t.notes || <span className="text-slate-300">—</span>}
                                </td>
                                <td className="py-1 px-1 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPreviewTasks((prev) => prev.filter((item) => item.id !== t.id))
                                    }
                                    className="p-0.5 text-slate-400 hover:text-red-600 cursor-pointer"
                                    title="Bỏ dòng này"
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Confirm Action Button */}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={applyingPlan || !targetProjectId || previewTasks.length === 0}
                      onClick={handleApplyPlanToProject}
                      className="px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
                    >
                      {applyingPlan ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          <span>Đang nhập vào dự án...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={14} />
                          <span>
                            Xác nhận nhập {previewTasks.length} dòng vào{" "}
                            {selectedProject?.code || "Dự án"}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* VIEW 3: CHAT Q&A */
            <>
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
                      onClick={() => setViewMode("settings")}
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
                        Tôi có thể tra cứu trực tiếp dữ liệu <b>Ticket</b>, <b>Dự án</b>, <b>Bảo trì</b>, <b>Tải công việc Team</b>, <b>Hợp đồng</b> — hoặc chuyển sang tab <b>Nhập Kế hoạch (AI)</b> để chuẩn hóa file kế hoạch và nhập thẳng vào dự án.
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
                          onClick={() => handleSendChat(q)}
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

                      {/* Proposed Execution Action Cards (Propose -> Preview -> Confirm) */}
                      {msg.role === "assistant" &&
                        msg.proposedActions &&
                        msg.proposedActions.length > 0 && (
                          <div className="w-full max-w-[96%] mt-1.5 space-y-2">
                            {msg.proposedActions.map((act) => {
                              const st = actionStates[act.id] || {
                                status: "pending",
                                expanded: false,
                              };
                              const visibleChanges = st.expanded
                                ? act.changes
                                : act.changes.slice(0, 6);

                              return (
                                <div
                                  key={act.id}
                                  className={`rounded-xl border p-2.5 text-[11px] space-y-2 shadow-2xs ${
                                    st.status === "applied"
                                      ? "bg-emerald-50/90 border-emerald-200"
                                      : st.status === "cancelled"
                                      ? "bg-slate-100/80 border-slate-200 opacity-75"
                                      : "bg-white border-blue-200"
                                  }`}
                                >
                                  {/* Card Header */}
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                      <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold">
                                        Xem trước thực thi
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 font-mono font-bold text-[10px]">
                                        {act.projectCode}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 font-semibold text-[10px]">
                                        {act.planName}
                                      </span>
                                      <span className="font-bold text-slate-800">
                                        {act.affectedCount} dòng thay đổi
                                      </span>
                                    </div>
                                    <Link
                                      href={`/projects/${act.projectId}?tab=plan`}
                                      className="text-[10.5px] font-semibold text-[#1f4fd1] hover:underline inline-flex items-center gap-0.5 shrink-0"
                                    >
                                      <span>Mở dự án</span>
                                      <ExternalLink size={10} />
                                    </Link>
                                  </div>

                                  <div className="text-slate-600 font-medium leading-snug">
                                    {act.projectName} — <span className="text-slate-800">{act.summary}</span>
                                  </div>

                                  {act.resolvedStaffNote && (
                                    <div className="px-2 py-1 rounded-lg bg-teal-50/80 border border-teal-200/80 text-teal-800 text-[10.5px] flex items-center gap-1.5">
                                      <Users size={11} className="shrink-0" />
                                      <span>Chuẩn hóa nhân sự: <b>{act.resolvedStaffNote}</b></span>
                                    </div>
                                  )}

                                  {act.warnings && act.warnings.length > 0 && (
                                    <div className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[10.5px] space-y-0.5">
                                      {act.warnings.map((w, wi) => (
                                        <div key={wi} className="flex items-start gap-1">
                                          <AlertTriangle size={11} className="shrink-0 mt-0.5 text-amber-600" />
                                          <span>{w}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Diff Table */}
                                  <div className="border border-slate-200/90 rounded-lg overflow-hidden bg-white">
                                    <div className="max-h-48 overflow-y-auto">
                                      <table className="w-full text-[10.5px] border-collapse">
                                        <thead className="bg-slate-50 text-slate-500 sticky top-0">
                                          <tr className="border-b border-slate-200">
                                            <th className="py-1 px-2 text-left font-semibold w-12">STT</th>
                                            <th className="py-1 px-2 text-left font-semibold">Công việc</th>
                                            <th className="py-1 px-2 text-left font-semibold">Thay đổi (Trước → Sau)</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {visibleChanges.map((ch) => (
                                            <tr key={ch.taskId} className="hover:bg-slate-50/70">
                                              <td className="py-1 px-2 font-mono text-slate-500 whitespace-nowrap align-top">
                                                {ch.taskIndex || "—"}
                                              </td>
                                              <td className="py-1 px-2 text-slate-800 align-top">
                                                <span
                                                  className={`inline-block mr-1 px-1 py-0 rounded text-[9px] font-bold uppercase ${
                                                    ch.level === "phase"
                                                      ? "bg-indigo-100 text-indigo-700"
                                                      : ch.level === "main"
                                                      ? "bg-blue-100 text-blue-700"
                                                      : "bg-slate-100 text-slate-600"
                                                  }`}
                                                >
                                                  {ch.level}
                                                </span>
                                                <span className="font-medium">{ch.title}</span>
                                              </td>
                                              <td className="py-1 px-2 align-top space-y-0.5">
                                                {ch.changedFields.map((f) => {
                                                  const bv = (ch.before as any)[f];
                                                  const av = (ch.after as any)[f];
                                                  const fmtVal = (v: any) => {
                                                    if (v === undefined || v === null || v === "") return "(trống)";
                                                    if (f.toLowerCase().includes("date")) return fmtShortDate(String(v));
                                                    if (f === "progress") return `${v}%`;
                                                    return String(v);
                                                  };
                                                  return (
                                                    <div key={f} className="flex items-center gap-1 flex-wrap">
                                                      <span className="text-[9.5px] font-semibold text-slate-500">
                                                        {FIELD_LABELS[f] || f}:
                                                      </span>
                                                      <span className="text-slate-400 line-through">
                                                        {fmtVal(bv)}
                                                      </span>
                                                      <span className="text-slate-400">→</span>
                                                      <span className="font-semibold text-emerald-700">
                                                        {fmtVal(av)}
                                                      </span>
                                                    </div>
                                                  );
                                                })}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>

                                    {act.changes.length > 6 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setActionStates((prev) => ({
                                            ...prev,
                                            [act.id]: {
                                              ...(prev[act.id] || { status: "pending" }),
                                              expanded: !st.expanded,
                                            },
                                          }))
                                        }
                                        className="w-full py-1 bg-slate-50 hover:bg-slate-100 border-t border-slate-200 text-[10.5px] font-semibold text-[#1f4fd1] cursor-pointer transition"
                                      >
                                        {st.expanded
                                          ? "Thu gọn bảng xem trước"
                                          : `Xem tất cả ${act.changes.length} dòng thay đổi`}
                                      </button>
                                    )}
                                  </div>

                                  {/* Action Footer / Status */}
                                  {st.status === "applied" ? (
                                    <div className="flex items-center justify-between gap-2 pt-0.5 text-emerald-800 font-bold">
                                      <span className="inline-flex items-center gap-1.5">
                                        <CheckCircle2 size={14} className="text-emerald-600" />
                                        Đã áp dụng thành công {st.updatedCount || act.affectedCount} dòng lên {act.planName}!
                                      </span>
                                      <Link
                                        href={`/projects/${act.projectId}?tab=plan`}
                                        onClick={() => setIsOpen(false)}
                                        className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold inline-flex items-center gap-1"
                                      >
                                        <span>Xem bảng kế hoạch</span>
                                        <ExternalLink size={10} />
                                      </Link>
                                    </div>
                                  ) : st.status === "cancelled" ? (
                                    <div className="text-slate-500 italic">Đã hủy đề xuất này — không có dữ liệu nào bị thay đổi.</div>
                                  ) : (
                                    <div className="space-y-1.5">
                                      {st.status === "error" && st.error && (
                                        <div className="px-2 py-1 rounded bg-red-50 border border-red-200 text-red-700 text-[10.5px]">
                                          {st.error}
                                        </div>
                                      )}
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          disabled={st.status === "applying"}
                                          onClick={() => handleCancelAction(act.id)}
                                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-semibold cursor-pointer transition"
                                        >
                                          Hủy
                                        </button>
                                        <button
                                          type="button"
                                          disabled={st.status === "applying"}
                                          onClick={() => handleConfirmAction(act)}
                                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs transition"
                                        >
                                          {st.status === "applying" ? (
                                            <>
                                              <Loader2 size={12} className="animate-spin" />
                                              <span>Đang áp dụng...</span>
                                            </>
                                          ) : (
                                            <>
                                              <CheckCircle2 size={12} />
                                              <span>Xác nhận áp dụng ({act.affectedCount} dòng)</span>
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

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
                  handleSendChat();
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
                      ? "Hỏi dữ liệu hoặc lệnh thực thi (VD: M-Plan điền người TH, điền ngày bắt đầu/kết thúc...)"
                      : "Nhập API Key trong Cài đặt để sử dụng..."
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
