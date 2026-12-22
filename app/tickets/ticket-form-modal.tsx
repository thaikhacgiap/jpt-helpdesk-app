"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  X, ChevronDown, Save, Edit2, CheckCircle, CheckCircle2,
  Search, Building2, FileText, Check, Maximize2, Download, Plus,
  Trash2, Pause, Info, Calendar, Clock, Flag, Layers, LayoutGrid, List, HelpCircle, Users, Wrench, Lock, Send, Shield, User, UserCheck, Eye, Activity, Rocket, ClipboardList,
  Filter, AlertCircle, HardDrive, MessageSquare, Loader2, Printer, Paperclip, Link2, UploadCloud, Upload, AlertTriangle, TrendingUp, Sparkles, ExternalLink, Award, Timer, BarChart3, Hash
} from "lucide-react";
import { createTicket, updateTicket, fetchTickets, fetchTicketUpdates, addTicketUpdate, safeTicketUpdate, getTicketRequestCode, syncTicketToRequest } from "@/lib/ticket-operations";
import { fetchCustomers } from "@/lib/customer-operations";
import { fetchContractsByCustomer, isContractValid } from "@/lib/contract-operations";
import type { Customer } from "@/lib/customer-operations";
import type { Contract } from "@/lib/contract-operations";
import { fetchProjects } from "@/lib/project-operations";
import { NhanSu, fetchNhanSu } from "@/lib/nhan-su-operations";
import { Contact, fetchContactsByCustomerCode } from "@/lib/contact-operations";
import { supabase } from "@/lib/supabase";
import AttachmentUploader from "@/components/common/attachment-uploader";
import DateTimePicker from "@/components/common/datetime-picker";
import RequestSearchSelect, { RequestOption } from "@/components/common/request-search-select";
import StaffSearchSelect from "@/components/common/staff-search-select";
import { AttachedFile, uploadFileToStorage, formatFileSize } from "@/lib/storage-service";
import { getCurrentUser, fetchAllUserAvatars } from "@/lib/auth-operations";

/* ═══════════════════════════════════════════════════════════ */
/* Types                                                       */
/* ═══════════════════════════════════════════════════════════ */
export interface TicketData {
  id?: string;
  ticket_id?: string;
  title?: string;
  description?: string;
  customer_id?: string;
  customer_name?: string;
  contract_no?: string;
  contract_id?: string;
  project_id?: string;
  projectId?: string;
  request_code?: string;
  request_id?: string;
  request_status?: string;
  tt_type?: string;
  contract_scope?: string;
  category?: string;
  priority?: string;
  creator_name?: string;
  assigned?: string;
  following?: string;
  tt_status?: string;
  sla_status?: string;
  sla_time?: string;
  progress?: string;
  request_time?: string;
  start_time?: string;
  resolve_time?: string;
  end_time?: string;
  tt_close_time?: string;
  close_time?: string;
  hold_time?: string;
  hold_reason?: string;
  remark?: string;
  document_link?: string;
  unhold_time?: string;
  onsite?: string;
  runbook?: string;
  created_at?: string;
  updated_at?: string;
}

interface TicketFormModalProps {
  mode: "create" | "view";
  ticket?: TicketData | null;
  isOpen?: boolean;
  onClose?: () => void;
  onSuccess?: () => void;
}

/* ═══════════════════════════════════════════════════════════ */
/* Options                                                     */
/* ═══════════════════════════════════════════════════════════ */
const TT_TYPE_OPTIONS = ["Xử Lý Sự Cố", "Hỗ Trợ Kỹ Thuật", "Tư Vấn Kỹ Thuật", "Bảo Trì", "Triển Khai Dự Án"];
const CATEGORY_OPTIONS = ["Phần mềm", "Phần cứng", "Database", "Network", "Security", "Cloud", "Khác"];
const PRIORITY_OPTIONS = ["L1(Critical)", "L2(Major)", "L3(Minor)", "L4(Warning)"];
const TT_STATUS_OPTIONS = ["In progress", "On Hold", "Reporting", "Cancel", "Completed", "Closed"];
const SCOPE_OPTIONS = ["In scope", "Out scope", "Presale"];

/* ═══════════════════════════════════════════════════════════ */
/* Process steps                                               */
/* ═══════════════════════════════════════════════════════════ */
type StepKey = "create" | "check" | "arrange" | "troubleshoot" | "completed";

const STEPS: { key: StepKey; label: string }[] = [
  { key: "create", label: "Create Ticket" },
  { key: "check", label: "Check Contract" },
  { key: "arrange", label: "Arrange resource" },
  { key: "troubleshoot", label: "Troubleshooting" },
  { key: "completed", label: "Completed" },
];

const STATUS_TO_STEP: Record<string, StepKey> = {
  "In progress": "troubleshoot",
  "On Hold": "arrange",
  "Reporting": "completed",
  "Completed": "completed",
  "Cancel": "completed",
  "Closed": "completed",
};

const getHeaderStepIcon = (step: StepKey) => {
  switch (step) {
    case "create": return <ClipboardList className="text-blue-500" size={18} />;
    case "check": return <Shield className="text-blue-500" size={18} />;
    case "arrange": return <Users className="text-blue-500" size={18} />;
    case "troubleshoot": return <Wrench className="text-blue-500" size={18} />;
    case "completed": return <CheckCircle className="text-emerald-500" size={18} />;
    default: return <Wrench className="text-blue-500" size={18} />;
  }
};

export const parseServerDate = (dateStr?: string | Date | null, isServerUtc: boolean = false): Date | null => {
  if (!dateStr) return null;
  if (dateStr instanceof Date) return isNaN(dateStr.getTime()) ? null : dateStr;
  try {
    let s = String(dateStr).trim();
    if (!s || s === "—" || s === "null" || s === "undefined") return null;

    // Handle format DD-MM-YYYY or DD/MM/YYYY
    if (/^\d{2}[-/]\d{2}[-/]\d{4}/.test(s)) {
      const parts = s.split(/[-/ :]/);
      if (parts.length >= 3) {
        const day = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const year = parseInt(parts[2], 10);
        const hour = parts[3] ? parseInt(parts[3], 10) : 0;
        const min = parts[4] ? parseInt(parts[4], 10) : 0;
        const sec = parts[5] ? parseInt(parts[5], 10) : 0;
        return new Date(year, month, day, hour, min, sec);
      }
    }

    // If it has timezone offset or 'Z' (e.g. Supabase created_at ISO strings)
    if (s.endsWith("Z") || /[+-]\d{2}(:?\d{2})?$/.test(s)) {
      const d = new Date(s);
      return isNaN(d.getTime()) ? null : d;
    }

    // If it's a server UTC timestamp (e.g. created_at, or contains microseconds like .123456)
    if (isServerUtc || /\.\d{3,6}/.test(s)) {
      const d = new Date(s.replace(" ", "T") + "Z");
      return isNaN(d.getTime()) ? null : d;
    }

    // Format YYYY-MM-DD or YYYY-MM-DD HH:mm:ss or YYYY-MM-DDTHH:mm without timezone -> local time
    if (/^\d{4}[-/]\d{2}[-/]\d{2}/.test(s)) {
      const parts = s.split(/[-/ T:]/);
      if (parts.length >= 3) {
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10) - 1;
        const day = parseInt(parts[2], 10);
        const hour = parts[3] ? parseInt(parts[3], 10) : 0;
        const min = parts[4] ? parseInt(parts[4], 10) : 0;
        const sec = parts[5] ? parseInt(parts[5], 10) : 0;
        return new Date(year, month, day, hour, min, sec);
      }
    }

    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
};

export const toDatetimeLocalValue = (dateStr?: string | Date | null, isServerUtc: boolean = false): string => {
  if (!dateStr) return "";
  const d = parseServerDate(dateStr, isServerUtc);
  if (!d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const formatDisplayDateTime = (dateStr?: string | Date | null, isServerUtc: boolean = false): string => {
  if (!dateStr) return "—";
  const d = parseServerDate(dateStr, isServerUtc);
  if (!d) return typeof dateStr === "string" ? dateStr : "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const splitDateTime = (dateStr: string) => {
  try {
    const d = parseServerDate(dateStr);
    if (!d) return { datePart: dateStr, timePart: "" };
    const pad = (num: number) => String(num).padStart(2, "0");
    const datePart = `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
    const timePart = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return { datePart, timePart };
  } catch {
    return { datePart: dateStr, timePart: "" };
  }
};

function parseProgress(progressStr: string | null | undefined, currentStep: StepKey): { completed: Set<StepKey>; saved: Set<StepKey> } {
  const completed = new Set<StepKey>();
  const saved = new Set<StepKey>();

  if (progressStr && progressStr.length === STEPS.length) {
    for (let i = 0; i < STEPS.length; i++) {
      const char = progressStr[i];
      const key = STEPS[i].key;
      if (char === "2") {
        completed.add(key);
      } else if (char === "1") {
        saved.add(key);
      }
    }
  } else {
    // Fallback: everything before currentStep is completed
    const currentIdx = STEPS.findIndex((s) => s.key === currentStep);
    for (let i = 0; i < currentIdx; i++) {
      completed.add(STEPS[i].key);
    }
  }

  return { completed, saved };
}

function serializeProgress(completed: Set<StepKey>, saved: Set<StepKey>): string {
  let str = "";
  for (let i = 0; i < STEPS.length; i++) {
    const key = STEPS[i].key;
    if (completed.has(key)) {
      str += "2";
    } else if (saved.has(key)) {
      str += "1";
    } else {
      str += "0";
    }
  }
  return str;
}


/* ═══════════════════════════════════════════════════════════ */
/* Shared UI: Fixed-position dropdown (escapes overflow:hidden) */
/* ═══════════════════════════════════════════════════════════ */
function TealSelect({
  value, onChange, options, placeholder, readOnly, fullWidth, dropUp,
}: {
  value: string; onChange: (v: string) => void;
  options: string[]; placeholder?: string;
  readOnly?: boolean; fullWidth?: boolean;
  dropUp?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const getSelectStyle = (val: string) => {
    switch (val) {
      case "Closed":
      case "Completed":
        return {
          bg: "bg-emerald-50 hover:bg-emerald-100/50",
          text: "text-emerald-700",
          border: "border-emerald-200 focus-within:border-emerald-500",
          dot: "bg-emerald-500",
          readOnlyBg: "bg-emerald-50/50",
          readOnlyText: "text-emerald-700",
          readOnlyBorder: "border-emerald-250"
        };
      case "On Hold":
        return {
          bg: "bg-amber-50 hover:bg-amber-100/50",
          text: "text-amber-700",
          border: "border-amber-200 focus-within:border-amber-500",
          dot: "bg-amber-500",
          readOnlyBg: "bg-amber-50/50",
          readOnlyText: "text-amber-700",
          readOnlyBorder: "border-amber-200"
        };
      case "Cancel":
        return {
          bg: "bg-red-50 hover:bg-red-100/50",
          text: "text-red-700",
          border: "border-red-200 focus-within:border-red-500",
          dot: "bg-red-500",
          readOnlyBg: "bg-red-50/50",
          readOnlyText: "text-red-700",
          readOnlyBorder: "border-red-200"
        };
      case "Reporting":
        return {
          bg: "bg-purple-50 hover:bg-purple-100/50",
          text: "text-purple-700",
          border: "border-purple-200 focus-within:border-purple-500",
          dot: "bg-purple-500",
          readOnlyBg: "bg-purple-50/50",
          readOnlyText: "text-purple-700",
          readOnlyBorder: "border-purple-200"
        };
      case "onsite":
      case "onsite/remote":
      case "onsite and remote":
      case "In progress":
        return {
          bg: "bg-blue-50 hover:bg-blue-100/50",
          text: "text-blue-700",
          border: "border-blue-200 focus-within:border-blue-500",
          dot: "bg-blue-500",
          readOnlyBg: "bg-blue-50/50",
          readOnlyText: "text-blue-700",
          readOnlyBorder: "border-blue-200"
        };
      default:
        return {
          bg: "bg-slate-50 hover:bg-slate-100",
          text: "text-slate-700",
          border: "border-slate-200 focus-within:border-slate-400",
          dot: "bg-slate-400",
          readOnlyBg: "bg-slate-50/50",
          readOnlyText: "text-slate-500",
          readOnlyBorder: "border-slate-100"
        };
    }
  };

  const style = getSelectStyle(value);
  const displayed = value || placeholder || "— Chọn —";

  if (readOnly) {
    return (
      <div className={`flex items-center gap-2 border ${style.readOnlyBorder} rounded-lg px-3 h-9 text-xs font-semibold ${style.readOnlyText} ${style.readOnlyBg} ${fullWidth ? "w-full" : "min-w-[140px]"}`}>
        {value && <span className={`w-1.5 h-1.5 rounded-full ${style.dot} shrink-0`} />}
        <span className="truncate">{displayed}</span>
      </div>
    );
  }

  const isUp = dropUp || (rect ? (window.innerHeight - rect.bottom < 260) : false);

  return (
    <div ref={ref} className={`relative ${fullWidth ? "w-full" : "inline-block min-w-[140px]"}`}>
      <button
        ref={btnRef}
        type="button"
        onClick={() => { if (btnRef.current) setRect(btnRef.current.getBoundingClientRect()); setOpen((o) => !o); }}
        className={`w-full flex items-center gap-2 border ${style.border} rounded-lg px-3 h-9 text-xs font-semibold ${style.text} ${style.bg} transition cursor-pointer shadow-2xs`}
      >
        {value && <span className={`w-1.5 h-1.5 rounded-full ${style.dot} shrink-0`} />}
        <span className="flex-1 truncate text-left">{displayed}</span>
        <ChevronDown size={13} className={`shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && rect && (
        <div
          style={{
            position: "fixed",
            ...(isUp
              ? { bottom: window.innerHeight - rect.top + 4, left: rect.left }
              : { top: rect.bottom + 2, left: rect.left }),
            width: Math.max(rect.width, 140),
            zIndex: 9999
          }}
          className="bg-white border border-slate-200 rounded-lg shadow-2xl overflow-hidden py-1 animate-fade-in"
        >
          <div className="max-h-52 overflow-y-auto">
            {options.map((opt) => {
              const optStyle = getSelectStyle(opt);
              return (
                <button key={opt} type="button"
                  onClick={() => { onChange(opt); setOpen(false); }}
                  className={`w-full flex items-center gap-2 text-left px-3 py-2 text-xs transition hover:bg-slate-50 cursor-pointer ${value === opt ? "text-slate-900 font-bold bg-slate-50" : "text-slate-600"}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${optStyle.dot} shrink-0`} />
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* Shared UI: TealField                                        */
/* ═══════════════════════════════════════════════════════════ */
function TealField({ value, placeholder, editing, onChange, type = "text", rows, center = false }: {
  value: string; placeholder?: string; editing: boolean;
  onChange?: (v: string) => void; type?: string; rows?: number; center?: boolean;
}) {
  const base = `border border-[#0099cc] rounded px-4 text-sm outline-none w-full transition
    ${center ? "text-center" : "text-left"}
    ${editing
      ? "bg-white text-slate-800 focus:ring-1 focus:ring-[#0099cc]"
      : "bg-[#fafeff] text-[#0099cc] pointer-events-none"}`;
  if (rows) {
    return (
      <textarea value={value} readOnly={!editing} placeholder={placeholder}
        rows={rows} onChange={(e) => onChange?.(e.target.value)}
        className={`${base} py-2 resize-none`} />
    );
  }

  if (type === "datetime-local" || type === "datetime") {
    if (!editing) {
      return (
        <div className={`${base} h-10 flex items-center font-medium`}>
          {formatDisplayDateTime(value) || "—"}
        </div>
      );
    }
    return (
      <DateTimePicker
        value={value}
        onChange={(v) => onChange?.(v)}
        placeholder={placeholder || "DD/MM/YYYY HH:mm"}
        className="h-10 border-[#0099cc] rounded"
      />
    );
  }

  return (
    <input
      type={type}
      value={value || ""}
      readOnly={!editing}
      placeholder={placeholder}
      onChange={(e) => onChange?.(e.target.value)}
      className={`${base} h-10`}
    />
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* Shared UI: CustomerPicker                                   */
/* ═══════════════════════════════════════════════════════════ */
function CustomerPicker({ customers, value, onChange, loading, readOnly }: {
  customers: Customer[]; value: Customer | null;
  onChange: (c: Customer | null) => void; loading: boolean; readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const filtered = customers.filter(
    (c) => c.name.toLowerCase().includes(q.toLowerCase()) || c.code.toLowerCase().includes(q.toLowerCase())
  );

  if (readOnly) {
    return (
      <div className="flex items-center gap-2 border border-[#0099cc] rounded px-4 h-10 text-sm text-[#0099cc] bg-[#fafeff] w-full">
        <Building2 size={13} className="shrink-0" />
        <span className="truncate">{value?.name || "—"}</span>
      </div>
    );
  }

  return (
    <div ref={ref} className="relative w-full">
      <button ref={btnRef} type="button"
        onClick={() => { if (btnRef.current) setRect(btnRef.current.getBoundingClientRect()); setOpen((o) => !o); }}
        className={`w-full flex items-center gap-2 border rounded h-10 px-4 text-sm transition
          ${value ? "border-[#0099cc] bg-[#f0faff] text-[#0099cc]" : "border-[#0099cc] text-slate-400 bg-white hover:bg-[#f0faff]"}`}
      >
        <Building2 size={13} className="shrink-0" />
        <span className="flex-1 text-left truncate">{loading ? "Đang tải..." : value?.name || "Chọn khách hàng..."}</span>
        <ChevronDown size={13} className={`shrink-0 text-[#0099cc] transition ${open ? "rotate-180" : ""}`} />
      </button>
      {value && (
        <button type="button" onClick={() => onChange(null)}
          className="absolute right-8 top-1/2 -translate-y-1/2 text-slate-300 hover:text-red-400">
          <X size={11} />
        </button>
      )}
      {open && rect && (
        <div style={{ position: "fixed", top: rect.bottom + 2, left: rect.left, width: rect.width, zIndex: 9999 }}
          className="bg-white border border-slate-200 rounded-lg shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <Search size={11} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input autoFocus type="text" placeholder="Tìm khách hàng..."
                value={q} onChange={(e) => setQ(e.target.value)}
                className="w-full pl-7 pr-3 py-1.5 text-xs border border-slate-200 rounded outline-none focus:ring-1 focus:ring-[#0099cc]" />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto">
            {filtered.map((c) => (
              <button key={c.id} type="button"
                onClick={() => { onChange(c); setOpen(false); setQ(""); }}
                className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-[#f0faff] text-xs transition ${value?.id === c.id ? "bg-[#e6f6fc]" : ""}`}>
                <Building2 size={11} className="text-slate-400 shrink-0" />
                <span className="font-medium text-slate-700 truncate">{c.name}</span>
                <span className="text-slate-400 shrink-0">{c.code}</span>
                {value?.id === c.id && <Check size={11} className="text-[#0099cc] ml-auto" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* Shared UI: ContractPicker                                   */
/* ═══════════════════════════════════════════════════════════ */
function ContractPicker({ contracts, value, onChange, loading, disabled, readOnly }: {
  contracts: Contract[]; value: Contract | null;
  onChange: (c: Contract | null) => void; loading: boolean; disabled: boolean; readOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"valid" | "all">("valid");
  const ref = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (disabled) setOpen(false);
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setSearchQuery("");
      }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [disabled]);

  const validContracts = useMemo(() => {
    return contracts.filter((c) => isContractValid(c));
  }, [contracts]);

  // If there are contracts but none valid, default to 'all' so list isn't empty
  useEffect(() => {
    if (contracts.length > 0 && validContracts.length === 0) {
      setFilterMode("all");
    }
  }, [contracts.length, validContracts.length]);

  const handleToggle = () => {
    if (disabled) return;
    if (!open && btnRef.current) {
      setRect(btnRef.current.getBoundingClientRect());
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
    setOpen((o) => !o);
  };

  const handleSelect = (c: Contract | null) => {
    onChange(c);
    setOpen(false);
    setSearchQuery("");
  };

  // Filtered list by tab & search
  const filteredContracts = useMemo(() => {
    let list = filterMode === "valid" ? validContracts : contracts;
    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter((c) => {
      const cNo = (c.contract_no || "").toLowerCase();
      const cCode = (c.code || c.project_id || "").toLowerCase();
      const cName = (c.name || c.description || "").toLowerCase();
      const cService = (c.service || "").toLowerCase();
      return cNo.includes(q) || cCode.includes(q) || cName.includes(q) || cService.includes(q);
    });
  }, [filterMode, validContracts, contracts, searchQuery]);

  if (readOnly) {
    if (!value) {
      return (
        <div className="flex items-center gap-2 border border-slate-200 rounded-xl px-4 h-10 text-sm text-slate-400 bg-slate-50 w-full">
          <FileText size={14} className="shrink-0 text-slate-400" />
          <span>—</span>
        </div>
      );
    }
    const cNo = value.contract_no || value.code || "—";
    const cCode = (value.project_id && value.project_id !== cNo) ? value.project_id : (value.code && value.code !== cNo ? value.code : "");
    const cName = value.name || (value as any).description || (value as any).service || "";

    return (
      <div className="flex items-center gap-2 border border-[#0099cc] rounded-xl px-3.5 h-10 text-sm text-[#0099cc] bg-[#fafeff] w-full min-w-0">
        <FileText size={14} className="shrink-0" />
        <span className="font-bold truncate">{cNo}</span>
        {cCode && (
          <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-purple-50 text-purple-700 border border-purple-200 shrink-0">
            Mã: {cCode}
          </span>
        )}
        {cName && <span className="text-slate-600 truncate text-xs">— {cName}</span>}
      </div>
    );
  }

  const selectedNo = value?.contract_no || value?.code || "";
  const selectedCode = value?.project_id && value.project_id !== selectedNo ? value.project_id : (value?.code && value.code !== selectedNo ? value.code : "");
  const selectedName = value?.name || (value as any)?.description || (value as any)?.service || "";

  return (
    <div ref={ref} className="relative w-full">
      {/* Trigger Button */}
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        className={`w-full flex items-center justify-between gap-2 border rounded-xl h-10 px-3.5 text-xs sm:text-sm transition outline-none cursor-pointer ${disabled
          ? "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
          : open
            ? "border-teal-500 ring-2 ring-teal-500/10 shadow-xs bg-white"
            : value
              ? "border-[#0099cc] bg-[#f0faff] text-[#0099cc] hover:bg-[#e6f6fc]"
              : "border-slate-200 text-slate-400 bg-white hover:border-slate-300"
          }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FileText size={14} className={`shrink-0 ${value ? "text-[#0099cc]" : "text-slate-400"}`} />
          {loading ? (
            <span className="text-slate-400 italic">Đang tải hợp đồng...</span>
          ) : disabled ? (
            <span className="text-slate-400">Chọn khách hàng trước</span>
          ) : value ? (
            <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate text-left">
              <span className="font-bold text-slate-800 text-xs sm:text-sm shrink-0">{selectedNo}</span>
              {selectedCode && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-purple-100 text-purple-700 border border-purple-200 shrink-0">
                  Mã: {selectedCode}
                </span>
              )}
              {selectedName && (
                <span className="text-slate-600 truncate text-xs hidden sm:inline">
                  — {selectedName}
                </span>
              )}
            </div>
          ) : (
            <span className="text-slate-400 truncate">Chọn số HĐ, mã HĐ, tên HĐ...</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0 ml-1">
          {value && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange(null);
              }}
              className="p-1 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 transition cursor-pointer"
              title="Xóa lựa chọn"
            >
              <X size={13} />
            </span>
          )}
          {!disabled && (
            <ChevronDown
              size={14}
              className={`text-[#0099cc] transition-transform duration-200 ${open ? "rotate-180" : ""}`}
            />
          )}
        </div>
      </button>

      {/* Dropdown Menu */}
      {open && !disabled && rect && (
        <div
          style={{
            position: "fixed",
            top: `${rect.bottom + 4}px`,
            left: `${Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 420) - 8))}px`,
            width: `${Math.max(rect.width, 420)}px`,
            maxHeight: "380px",
            zIndex: 99999,
          }}
          className="bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in-0 zoom-in-95 duration-150"
        >
          {/* Header: Search Box */}
          <div className="p-2.5 border-b border-slate-100 bg-slate-50/80 space-y-2">
            <div className="relative flex items-center">
              <Search size={13} className="absolute left-3 text-slate-400 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm số hợp đồng, mã HĐ, tên HĐ..."
                className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Filter Tabs: Còn hạn vs Tất cả */}
            <div className="flex items-center gap-1.5 p-0.5 bg-slate-200/60 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setFilterMode("valid")}
                className={`flex-1 py-1 px-2 rounded-lg text-center transition flex items-center justify-center gap-1.5 cursor-pointer ${filterMode === "valid"
                  ? "bg-white text-emerald-700 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                <span>Hợp đồng còn hạn</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${filterMode === "valid" ? "bg-emerald-100 text-emerald-800" : "bg-slate-300/60 text-slate-700"}`}>
                  {validContracts.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`flex-1 py-1 px-2 rounded-lg text-center transition flex items-center justify-center gap-1.5 cursor-pointer ${filterMode === "all"
                  ? "bg-white text-teal-800 shadow-xs font-bold"
                  : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                <span>Tất cả hợp đồng</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${filterMode === "all" ? "bg-teal-100 text-teal-800" : "bg-slate-300/60 text-slate-700"}`}>
                  {contracts.length}
                </span>
              </button>
            </div>
          </div>

          {/* Contract List */}
          <div className="overflow-y-auto flex-1 p-1.5 space-y-1">
            {/* Option: Không hợp đồng */}
            <button
              type="button"
              onClick={() =>
                handleSelect({
                  id: "no-contract",
                  contract_no: "No Contract",
                  code: "No Contract",
                  name: "Không hợp đồng",
                } as any)
              }
              className={`w-full text-left p-2 rounded-xl text-xs transition flex items-center justify-between cursor-pointer border ${value?.id === "no-contract"
                ? "bg-teal-50 border-teal-300 text-teal-900 font-semibold"
                : "hover:bg-slate-50 border-transparent text-slate-600"
                }`}
            >
              <div className="flex items-center gap-2">
                <FileText size={14} className="text-slate-400 shrink-0" />
                <span className="font-semibold text-slate-700">Không có hợp đồng (No Contract)</span>
              </div>
              {value?.id === "no-contract" && <Check size={14} className="text-teal-600 shrink-0" />}
            </button>

            {filteredContracts.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                {filterMode === "valid" ? (
                  <div>
                    <p className="font-medium text-slate-600 mb-1">Không có hợp đồng còn hạn nào</p>
                    <button
                      type="button"
                      onClick={() => setFilterMode("all")}
                      className="text-teal-600 underline text-[11px] hover:text-teal-800 cursor-pointer"
                    >
                      Bấm để xem tất cả hợp đồng ({contracts.length})
                    </button>
                  </div>
                ) : (
                  <span>Không tìm thấy hợp đồng nào phù hợp</span>
                )}
              </div>
            ) : (
              filteredContracts.map((c) => {
                const cNo = c.contract_no || c.code || "";
                const cCode = (c.project_id && c.project_id !== cNo) ? c.project_id : (c.code && c.code !== cNo ? c.code : "");
                const cName = c.name || (c as any).description || (c as any).service || "";
                const isValid = isContractValid(c);
                const isSelected = value?.id === c.id || (cNo && value?.contract_no === cNo);

                return (
                  <button
                    key={c.id || cNo}
                    type="button"
                    onClick={() => handleSelect(c)}
                    className={`w-full text-left p-2.5 rounded-xl text-xs transition flex items-start justify-between gap-2.5 cursor-pointer border ${isSelected
                      ? "bg-teal-50 border-teal-300 shadow-xs"
                      : "hover:bg-slate-50/80 border-transparent text-slate-700"
                      }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <FileText
                        size={15}
                        className={`shrink-0 mt-0.5 ${isValid ? "text-emerald-500" : "text-slate-400"
                          }`}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        {/* Row 1: Số HĐ, Mã HĐ, Trạng thái hạn */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-800 text-[13px]">{cNo}</span>
                          {cCode && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-purple-50 text-purple-700 border border-purple-200">
                              Mã: {cCode}
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border ${isValid
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                              }`}
                          >
                            {isValid ? "Còn hạn" : "Hết hạn"}
                          </span>
                        </div>

                        {/* Row 2: Tên hợp đồng */}
                        <p className="text-xs text-slate-700 font-medium line-clamp-2" title={cName}>
                          {cName || <span className="text-slate-400 italic">Chưa có tên hợp đồng</span>}
                        </p>

                        {/* Row 3: Dịch vụ & Hạn */}
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
                          {c.service && c.service !== cName && (
                            <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                              Dịch vụ: {c.service}
                            </span>
                          )}
                          {(c.expiry_date || c.end_date) && (
                            <span>Hạn: {c.expiry_date || c.end_date}</span>
                          )}
                          {(c.am || (c as any).owner_name) && (
                            <span>• AM: {c.am || (c as any).owner_name}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    {isSelected && <Check size={15} className="text-teal-600 shrink-0 mt-1" />}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="p-2 border-t border-slate-100 bg-slate-50/60 flex items-center justify-between text-[11px] text-slate-400 px-3">
            <span>
              Hiển thị: <b>{filteredContracts.length}</b> / {contracts.length} hợp đồng
            </span>
            {value && (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="text-red-500 hover:text-red-700 font-semibold cursor-pointer"
              >
                Bỏ chọn
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* Process Panel                                               */
/* ═══════════════════════════════════════════════════════════ */
const getStepIcon = (key: StepKey) => {
  switch (key) {
    case "create": return FileText;
    case "check": return Shield;
    case "arrange": return Users;
    case "troubleshoot": return Wrench;
    case "completed": return CheckCircle;
    default: return FileText;
  }
};

const getStepSublabel = (key: StepKey) => {
  switch (key) {
    case "create": return "Tạo ticket mới";
    case "check": return "Kiểm tra hợp đồng";
    case "arrange": return "Sắp xếp tài nguyên";
    case "troubleshoot": return "Khắc phục sự cố";
    case "completed": return "Hoàn thành & Báo cáo";
    default: return "";
  }
};

function ProcessPanel({
  currentStep,
  completedSteps,
  savedSteps,
  editing,
  onStepClick,
  ttStatus,
  setTtStatus,
  ticketId,
  ticketTitle,
  assigned,
  following,
  customerId,
  customerName,
  startTime,
  description,
}: {
  currentStep: StepKey;
  completedSteps: Set<StepKey>;
  savedSteps: Set<StepKey>;
  editing: boolean;
  onStepClick: (key: StepKey) => void;
  ttStatus: string;
  setTtStatus: (v: string) => void;
  ticketId?: string;
  ticketTitle?: string;
  assigned?: string;
  following?: string;
  customerId?: string;
  customerName?: string;
  startTime?: string;
  description?: string;
}) {
  const handleCreateTaskRequest = () => {
    if (!ticketId) {
      alert("Vui lòng lưu thông tin ticket trước để có mã ticket tạo yêu cầu!");
      return;
    }
    const token = Date.now().toString();
    const query = new URLSearchParams({
      tab: "task",
      create: "task",
      ticketId: ticketId,
      ttTitle: ticketTitle || "",
      assignee: assigned || "",
      follower: following || "",
      customerId: customerId || "",
      customerName: customerName || "",
      startTime: startTime || "",
      description: description || "",
      token: token,
    });
    window.location.href = `/requests?${query.toString()}`;
  };

  const handleViewRelatedRequests = () => {
    if (!ticketId) {
      alert("Vui lòng lưu thông tin ticket trước để có mã ticket xem yêu cầu liên quan!");
      return;
    }
    const url = `/requests?tab=task&search=${encodeURIComponent(ticketId)}`;
    window.location.href = url;
  };

  return (
    <div className="flex flex-col justify-between py-5 px-3.5 border-r border-slate-200/80 bg-slate-50/60 shrink-0 h-full overflow-y-auto" style={{ width: 255 }}>
      {/* ── KHU VỰC 1: PROCESS ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3.5 mb-2.5">
        <div className="flex items-center justify-between mb-3.5 pb-2 border-b border-slate-100">
          <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pl-0.5 flex items-center gap-1.5">
            <Activity size={13} className="text-blue-500" />
            <span>Process</span>
          </p>
          <span className="text-[10px] text-slate-400 font-semibold bg-slate-100 px-2 py-0.5 rounded-full">
            {STEPS.findIndex(s => s.key === currentStep) + 1} / {STEPS.length}
          </span>
        </div>

        <div className="flex flex-col">
          {STEPS.map((step, i) => {
            const isCompleted = completedSteps.has(step.key);
            const isSaved = savedSteps.has(step.key);
            const isActive = step.key === currentStep;

            let circleColorClass = "bg-white border border-slate-200 text-slate-400";
            let iconColorClass = "text-slate-400";
            let titleColorClass = "text-slate-500 font-medium";

            if (isActive) {
              circleColorClass = "bg-blue-600 border border-blue-600 text-white shadow-md shadow-blue-500/20";
              iconColorClass = "text-blue-600";
              titleColorClass = "text-blue-600 font-bold";
            } else if (isCompleted) {
              circleColorClass = "bg-green-500 border border-green-500 text-white";
              iconColorClass = "text-green-600";
              titleColorClass = "text-slate-800";
            } else if (isSaved) {
              circleColorClass = "bg-rose-500 border border-rose-500 text-white";
              iconColorClass = "text-rose-600";
              titleColorClass = "text-slate-800";
            }

            const StepIcon = getStepIcon(step.key);
            const stepSublabel = getStepSublabel(step.key);

            // Connector line color calculation
            const nextStepKey = STEPS[i + 1]?.key;
            const isLineActive = nextStepKey && (completedSteps.has(step.key) || savedSteps.has(step.key));

            return (
              <div
                key={step.key}
                onClick={() => onStepClick(step.key)}
                className={`relative flex items-stretch gap-2.5 cursor-pointer group select-none transition ${i < STEPS.length - 1 ? "pb-3.5" : "pb-0.5"
                  }`}
              >
                {/* Connector Line */}
                {i < STEPS.length - 1 && (
                  <div
                    className={`absolute left-3 top-6 bottom-0 w-0.5 -translate-x-1/2 transition ${isLineActive ? "bg-green-400" : "bg-slate-200"
                      }`}
                  />
                )}

                {/* Step Circle Indicator */}
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold z-10 shrink-0 transition group-hover:scale-105 duration-200 ${circleColorClass}`}
                >
                  {i + 1}
                </div>

                {/* Step Label Content */}
                <div className="flex items-start gap-2 pt-0.5 min-w-0">
                  <StepIcon size={13} className={`shrink-0 transition mt-0.5 ${iconColorClass}`} />
                  <div className="space-y-0.5 min-w-0">
                    <span className={`text-xs block leading-tight transition truncate ${titleColorClass}`}>
                      {step.label}
                    </span>
                    <span className="text-[10px] font-medium text-slate-400 block leading-tight truncate">
                      {stepSublabel}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── KHU VỰC 2: HANDLE TICKET ── */}
      <div className="mt-auto">
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-3 space-y-2.5">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div className="flex items-center gap-1.5">
              <Wrench size={13} className="text-teal-600" />
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Handle Ticket
              </span>
            </div>
            {ticketId ? (
              <span className="font-mono text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 truncate max-w-[100px]" title={`Mã Ticket: ${ticketId}`}>
                {ticketId}
              </span>
            ) : (
              <span className="text-[10px] text-slate-400 italic">Mới</span>
            )}
          </div>

          {/* Status Dropdown inside Handle Ticket */}
          <div className="space-y-1">
            <span className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
              Status
            </span>
            <TealSelect
              value={ttStatus}
              onChange={setTtStatus}
              options={TT_STATUS_OPTIONS}
              placeholder="In progress"
              dropUp={true}
              fullWidth={true}
            />
          </div>

          {/* Action buttons */}
          <div className="space-y-1.5 pt-0.5">
            {/* Nút Yêu cầu (Tạo yêu cầu trong task request tự động điền mã ticket) */}
            <button
              type="button"
              onClick={handleCreateTaskRequest}
              className="w-full py-2 px-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold shadow-xs hover:shadow transition flex items-center justify-center gap-1.5 cursor-pointer group"
              title="Tạo yêu cầu công việc mới tự động điền mã ticket này"
            >
              <ClipboardList size={13} className="transition group-hover:scale-110" />
              <span>Yêu Cầu (Task)</span>
            </button>

            {/* Nút Yêu cầu liên quan (Chuyển sang trang yêu cầu và filter mã ticket) */}
            <button
              type="button"
              onClick={handleViewRelatedRequests}
              className="w-full py-1.5 px-2.5 bg-slate-50 hover:bg-teal-50 text-slate-700 hover:text-teal-700 border border-slate-200 hover:border-teal-200 rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer group"
              title="Chuyển sang trang Yêu cầu và lọc các yêu cầu có cùng mã ticket này"
            >
              <ExternalLink size={12} className="text-slate-400 group-hover:text-teal-600 transition" />
              <span>Yêu Cầu Liên Quan</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* Footer Bar                                                  */
/* ═══════════════════════════════════════════════════════════ */
function FooterBar({
  currentStep,
  onsite, setOnsite, showOnsite,
  editing, isStepDone, onEdit, onSave, onConfirm, submitting,
  hasUnstoppedHold,
  onFullScreen, showFullScreen, extraLeftButtons, extraRightButtons,
}: {
  currentStep: StepKey;
  onsite: string; setOnsite: (v: string) => void;
  showOnsite: boolean;
  editing: boolean; isStepDone: boolean;
  onEdit: () => void; onSave: () => void; onConfirm: () => void;
  submitting: boolean;
  hasUnstoppedHold?: boolean;
  onFullScreen?: () => void; showFullScreen?: boolean;
  extraLeftButtons?: React.ReactNode;
  extraRightButtons?: React.ReactNode;
}) {
  return (
    <div className="px-8 py-4 border-t border-slate-100 bg-white flex items-center justify-between shrink-0">
      <div className="flex items-center gap-3">
        {showOnsite && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 ml-3">Onsite</span>
            <TealSelect
              value={onsite} onChange={setOnsite}
              options={["onsite", "remote", "onsite/remote", "onsite and remote"]} placeholder="— Chọn Onsite —"
              readOnly={isStepDone && !editing} fullWidth={false}
              dropUp={true}
            />
          </div>
        )}
        {extraLeftButtons}
      </div>
      <div className="flex items-center gap-2">
        {extraRightButtons}
        {editing ? (
          <button type="button" onClick={onSave} disabled={submitting}
            className="flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-200 hover:border-[#0099cc] text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition cursor-pointer">
            <Save size={13} className="text-[#0099cc]" />
            <span>Save</span>
          </button>
        ) : (
          currentStep !== "troubleshoot" && (
            <button type="button" onClick={onEdit}
              className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition cursor-pointer">
              <Edit2 size={13} className="text-slate-500" />
              <span>Edit</span>
            </button>
          )
        )}
        {/* Confirm = Save + Mark complete */}
        <button
          type="button"
          onClick={onConfirm}
          disabled={submitting || isStepDone || hasUnstoppedHold}
          title={hasUnstoppedHold ? "Không thể hoàn thành Troubleshoot khi vẫn còn phiên Hold chưa kết thúc (chưa có Stop Time)" : undefined}
          className={`flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-bold transition shadow-md cursor-pointer disabled:opacity-40 disabled:pointer-events-none
            ${isStepDone
              ? "bg-green-600 text-white border border-green-600 cursor-default"
              : hasUnstoppedHold
                ? "bg-slate-300 text-slate-500 border border-slate-300 cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-700 text-white border border-blue-600"}`}
        >
          <CheckCircle size={13} />
          <span>{isStepDone ? "Confirmed" : "Confirm"}</span>
        </button>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* FORM 1: Create Ticket (all state from parent)               */
/* ═══════════════════════════════════════════════════════════ */
interface CreateFormData {
  requestCode?: string;
  title: string; description: string;
  ttType: string; category: string; requestTime?: string; startTime: string; priority: string;
}
function CreateTicketForm({ editing, data, onChange, onRequestSelect, currentTicketId, currentRequestCode }: {
  editing: boolean; data: CreateFormData;
  onChange: (patch: Partial<CreateFormData>) => void;
  onRequestSelect?: (req: RequestOption | null) => void;
  currentTicketId?: string;
  currentRequestCode?: string;
}) {
  const req = <span className="text-red-500 ml-0.5">*</span>;

  const labelStyle = "text-xs font-bold text-slate-500 flex items-center gap-1 uppercase tracking-wider mb-1.5";
  const inputWrapperStyle = (hasValue: boolean) => `relative flex items-center border rounded-xl bg-white transition shadow-sm h-11 px-3.5
    ${editing
      ? "border-slate-200 focus-within:border-[#0099cc] focus-within:ring-1 focus-within:ring-[#0099cc]"
      : "border-slate-100 bg-slate-50/50 pointer-events-none"}`;

  return (
    <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
      {/* Mã Yêu Cầu (Request Code) */}
      <div className="space-y-1">
        <div className="flex justify-between items-center">
          <label className={labelStyle}>
            Mã yêu cầu {req}
            <span title="Gắn ticket với Mã yêu cầu dịch vụ / sự cố (CR-, SR-)"><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
          </label>
          {data.requestCode && (
            <span className="text-[11px] font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded">
              Liên kết: {data.requestCode}
            </span>
          )}
        </div>
        {editing ? (
          <RequestSearchSelect
            value={data.requestCode}
            onlyUnassigned={true}
            currentTicketId={currentTicketId}
            currentRequestCode={currentRequestCode || data.requestCode}
            onChange={(code, req) => {
              const patch: Partial<CreateFormData> = { requestCode: code };
              if (req) {
                if (!data.title || data.title.trim() === "") patch.title = req.title;
                if (!data.description || data.description.trim() === "") patch.description = req.description || "";
                if (req.priority) {
                  const p = req.priority;
                  patch.priority = p.includes("L1") || p.includes("Critical") ? "L1(Critical)"
                    : p.includes("L2") || p.includes("Major") ? "L2(Major)"
                      : p.includes("L3") || p.includes("Minor") ? "L3(Minor)" : "L4(Warning)";
                }
                if (req.category) patch.category = req.category;
                if (req.ttType) patch.ttType = req.ttType;
                if (req.startTime) patch.startTime = toDatetimeLocalValue(req.startTime);
              }
              onChange(patch);
              if (onRequestSelect) {
                onRequestSelect(req || null);
              }
            }}
            placeholder="-- Chọn hoặc tìm mã yêu cầu liên quan (CR-, SR-) --"
          />
        ) : (
          <div className={inputWrapperStyle(!!data.requestCode)}>
            <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 mr-2">
              {data.requestCode || "— Chưa gắn mã yêu cầu —"}
            </span>
          </div>
        )}
      </div>

      {/* Tiêu đề */}
      <div className="space-y-1">
        <div className="flex justify-between items-center">
          <label className={labelStyle}>Tiêu đề {req}</label>
          <span className="text-[10px] font-semibold text-slate-400">{(data.title || "").length}/200</span>
        </div>
        <div className={inputWrapperStyle(!!data.title)}>
          <FileText size={16} className="text-slate-400 mr-2.5 shrink-0" />
          <input
            type="text"
            value={data.title}
            maxLength={200}
            readOnly={!editing}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder="Nhập tiêu đề ticket..."
            className="w-full bg-transparent text-sm text-slate-800 placeholder-slate-400 outline-none"
          />
        </div>
      </div>

      {/* Detail */}
      <div className="space-y-1">
        <div className="flex justify-between items-center">
          <label className={labelStyle}>Detail</label>
          <span className="text-[10px] font-semibold text-slate-400">{(data.description || "").length}/2000</span>
        </div>
        <div className={`relative border rounded-xl bg-white transition shadow-sm p-3.5 flex gap-2.5
          ${editing
            ? "border-slate-200 focus-within:border-[#0099cc] focus-within:ring-1 focus-within:ring-[#0099cc]"
            : "border-slate-100 bg-slate-50/50 pointer-events-none"}`}>
          <List size={16} className="text-slate-400 mt-1 shrink-0" />
          <textarea
            value={data.description}
            maxLength={2000}
            readOnly={!editing}
            onChange={(e) => onChange({ description: e.target.value })}
            placeholder="Mô tả chi tiết vấn đề, yêu cầu hỗ trợ..."
            rows={5}
            className="w-full bg-transparent text-sm text-slate-800 placeholder-slate-400 outline-none resize-none min-h-[120px]"
          />
        </div>
      </div>

      {/* TT Type and Category */}
      <div className="grid grid-cols-2 gap-6">
        {/* Loại yêu cầu */}
        <div className="space-y-1">
          <label className={labelStyle}>
            Loại yêu cầu {req}
            <span title="Loại yêu cầu hỗ trợ kỹ thuật"><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
          </label>
          <div className={inputWrapperStyle(!!data.ttType)}>
            <LayoutGrid size={16} className="text-slate-400 mr-2.5 shrink-0" />
            <select
              value={data.ttType}
              disabled={!editing}
              onChange={(e) => onChange({ ttType: e.target.value })}
              className="w-full bg-transparent text-sm text-slate-800 outline-none appearance-none cursor-pointer pr-6"
            >
              <option value="" disabled>-- Chọn Loại yêu cầu --</option>
              {TT_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <ChevronDown size={14} className="text-slate-400 absolute right-3.5 pointer-events-none" />
          </div>
        </div>

        {/* Danh mục */}
        <div className="space-y-1">
          <label className={labelStyle}>
            Danh mục {req}
            <span title="Phân mục lỗi hoặc yêu cầu"><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
          </label>
          <div className={inputWrapperStyle(!!data.category)}>
            <Layers size={16} className="text-slate-400 mr-2.5 shrink-0" />
            <select
              value={data.category}
              disabled={!editing}
              onChange={(e) => onChange({ category: e.target.value })}
              className="w-full bg-transparent text-sm text-slate-800 outline-none appearance-none cursor-pointer pr-6"
            >
              <option value="" disabled>-- Chọn Danh mục --</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
              {data.category && !CATEGORY_OPTIONS.includes(data.category) && (
                <option value={data.category}>{data.category}</option>
              )}
            </select>
            <ChevronDown size={14} className="text-slate-400 absolute right-3.5 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Request Time and Start Time */}
      <div className="grid grid-cols-2 gap-6">
        {/* Thời gian nhận yêu cầu */}
        <div className="space-y-1">
          <label className={labelStyle}>
            Thời gian nhận yêu cầu {req}
            <span title="Thời điểm nhận yêu cầu từ khách hàng"><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
          </label>
          <div className={inputWrapperStyle(!!data.requestTime)}>
            <Clock size={16} className="text-slate-400 mr-2.5 shrink-0" />
            <input
              type={editing ? "datetime-local" : "text"}
              value={editing ? toDatetimeLocalValue(data.requestTime) : formatDisplayDateTime(data.requestTime)}
              readOnly={!editing}
              required
              onChange={(e) => onChange({ requestTime: e.target.value })}
              placeholder="—"
              className="w-full bg-transparent text-sm text-slate-800 outline-none"
            />
          </div>
        </div>

        {/* Thời gian bắt đầu DV/Sự cố */}
        <div className="space-y-1">
          <label className={labelStyle}>
            Thời gian bắt đầu DV/Sự cố
            <span title="Thời điểm bắt đầu phát sinh sự cố / tiếp nhận"><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
          </label>
          <div className={inputWrapperStyle(!!data.startTime)}>
            <Calendar size={16} className="text-slate-400 mr-2.5 shrink-0" />
            <input
              type={editing ? "datetime-local" : "text"}
              value={editing ? toDatetimeLocalValue(data.startTime) : formatDisplayDateTime(data.startTime)}
              readOnly={!editing}
              onChange={(e) => onChange({ startTime: e.target.value })}
              placeholder="—"
              className="w-full bg-transparent text-sm text-slate-800 outline-none"
            />
          </div>
        </div>
      </div>

      {/* Priority */}
      <div className="grid grid-cols-2 gap-6">
        <div className="space-y-1">
          <label className={labelStyle}>
            Priority {req}
            <span title="Mức độ nghiêm trọng của sự cố"><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
          </label>
          <div className={inputWrapperStyle(!!data.priority)}>
            <Flag size={16} className="text-slate-400 mr-2.5 shrink-0" />
            <select
              value={data.priority}
              disabled={!editing}
              onChange={(e) => onChange({ priority: e.target.value })}
              className="w-full bg-transparent text-sm text-slate-800 outline-none appearance-none cursor-pointer pr-6"
            >
              <option value="" disabled>-- Chọn Priority --</option>
              {PRIORITY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
            <ChevronDown size={14} className="text-slate-400 absolute right-3.5 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Info Warning Card */}
      <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 flex items-start gap-3 mt-2 shadow-2xs">
        <Info size={16} className="text-blue-500 mt-0.5 shrink-0" />
        <div className="text-xs">
          <span className="font-bold text-slate-700">Lưu ý</span>
          <p className="mt-0.5 text-slate-500 font-medium">Các trường có dấu (*) là bắt buộc. Vui lòng nhập đầy đủ thông tin để tạo ticket.</p>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* FORM 2: Check Contract (all state from parent)              */
/* ═══════════════════════════════════════════════════════════ */
interface CheckFormData {
  customerId: string; customerName: string;
  contractId: string; contractNo: string; contractName: string;
  scope: string; saleResp: string;
  contractStart: string; contractEnd: string; contractStatus: string;
  saleName: string; confirmStatus: string; saleRemark: string;
  healthCheckRound?: string;
  projectId?: string;
}
function CheckContractForm({
  editing, data, onChange, customers, loadingCustomers, ticketType,
}: {
  editing: boolean; data: CheckFormData;
  onChange: (patch: Partial<CheckFormData>) => void;
  customers: Customer[]; loadingCustomers: boolean;
  ticketType?: string;
}) {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [loadingContracts, setLoadingContracts] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [selectedContract, setSelectedContract] = useState<Contract | null>(null);
  const [maintenancePeriods, setMaintenancePeriods] = useState<string[]>([]);
  const [projectSuggestions, setProjectSuggestions] = useState<any[]>([]);

  /* Load project list for suggestion dropdown */
  useEffect(() => {
    fetchProjects()
      .then((projs) => {
        if (Array.isArray(projs)) setProjectSuggestions(projs);
      })
      .catch(() => { });
  }, []);

  /* Sync customer from data.customerId when customers load */
  useEffect(() => {
    if (!data.customerId || customers.length === 0) return;
    const found = customers.find((c) => c.id === data.customerId);
    if (found && found.id !== selectedCustomer?.id) setSelectedCustomer(found);
  }, [data.customerId, customers]);

  /* Load contracts when customer changes + auto-fill contract fields */
  useEffect(() => {
    if (!selectedCustomer) { setContracts([]); setSelectedContract(null); return; }
    setLoadingContracts(true);
    fetchContractsByCustomer(selectedCustomer.id)
      .then((list) => {
        setContracts(list);
        /* Re-select contract if we have a contractId and propagate all auto-fill fields */
        if (data.contractId) {
          if (data.contractId === "no-contract") {
            setSelectedContract({
              id: "no-contract",
              contract_no: "No Contract",
              code: "No Contract",
              name: "Không hợp đồng"
            } as any);
            onChange({
              contractName: "Không hợp đồng",
              saleResp: "",
              contractStart: "",
              contractEnd: "",
              contractStatus: "",
            });
          } else {
            const found = list.find((c) => c.id === data.contractId);
            if (found) {
              setSelectedContract(found);
              const foundProjId = (found as any).project_id || (found as any).projectId || "";
              /* Propagate auto-filled fields to parent so they display */
              onChange({
                contractName: found.name || (found as any).description || (found as any).service || "",
                saleResp: found.owner_name || (found as any).am || "",
                contractStart: found.start_date || (found as any).signed_date || "",
                contractEnd: found.end_date || (found as any).expiry_date || "",
                contractStatus: found.status || "",
                ...(foundProjId && !data.projectId ? { projectId: foundProjId } : {}),
              });
            }
          }
        }
      })
      .finally(() => setLoadingContracts(false));
  }, [selectedCustomer]);

  /* Load maintenance periods when contract is selected */
  useEffect(() => {
    if (!selectedContract?.id) {
      setMaintenancePeriods([]);
      return;
    }
    supabase
      .from("tickets")
      .select("hold_time")
      .eq("contract_id", selectedContract.id)
      .eq("tt_type", "Maintenance")
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) {
          console.error("Error fetching maintenance plan:", error);
          setMaintenancePeriods([]);
          return;
        }
        if (data) {
          const totalCycles = parseInt(data.hold_time) || 1;
          const cycles = Array.from({ length: totalCycles }, (_, i) => String(i + 1));
          setMaintenancePeriods(cycles);
        } else {
          setMaintenancePeriods([]);
        }
      });
  }, [selectedContract?.id]);

  /* Propagate customer selection up */
  const handleCustomerChange = (c: Customer | null) => {
    setSelectedCustomer(c);
    setSelectedContract(null);
    onChange({
      customerId: c?.id || "", customerName: c?.name || "",
      contractId: "", contractNo: "", contractName: "",
      saleResp: "", contractStart: "", contractEnd: "", contractStatus: "",
      healthCheckRound: "",
      projectId: "",
      scope: data.scope || "In scope",
    });
  };

  /* Propagate contract selection up and auto-fill fields */
  const handleContractChange = (c: Contract | null) => {
    setSelectedContract(c);
    const projId = (c as any)?.project_id || (c as any)?.projectId || "";
    onChange({
      contractId: c?.id || "",
      contractNo: c?.contract_no || c?.code || "",
      contractName: c?.name || (c as any)?.description || (c as any)?.service || "",
      saleResp: (c as any)?.owner_name || (c as any)?.am || "",
      contractStart: (c as any)?.start_date || (c as any)?.signed_date || "",
      contractEnd: (c as any)?.end_date || (c as any)?.expiry_date || "",
      contractStatus: (c as any)?.status || "",
      projectId: projId || data.projectId || "",
      healthCheckRound: "",
    });
  };

  const isHealthCheckType = (ticketType || "").toLowerCase().replace(/[\s-_]/g, "") === "healthcheck";

  const labelCls = "text-[11px] font-bold text-slate-500 uppercase tracking-wider w-32 shrink-0";
  const req = <span className="text-red-500 ml-0.5">*</span>;

  // Format date helper: YYYY-MM-DD -> DD/MM/YYYY
  const formatReadableDate = (dateStr?: string) => {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const pad = (num: number) => String(num).padStart(2, "0");
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    } catch {
      return dateStr;
    }
  };

  // Get initials for profile circle badge
  const getInitials = (nameStr: string) => {
    if (!nameStr) return "QP";
    const parts = nameStr.trim().split(" ");
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Timeline Math calculations
  const getTimelineStats = () => {
    if (!data.contractStart || !data.contractEnd) return null;
    const start = new Date(data.contractStart);
    const end = new Date(data.contractEnd);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return null;

    const totalMs = end.getTime() - start.getTime();
    const totalDays = Math.ceil(totalMs / (1000 * 60 * 60 * 24));

    const now = new Date();
    // Normalize date parts to compare just the date
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfEndVal = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    const isExpired = startOfToday.getTime() > startOfEndVal.getTime();

    const elapsedMs = now.getTime() - start.getTime();
    let elapsedDays = Math.ceil(elapsedMs / (1000 * 60 * 60 * 24));

    elapsedDays = Math.max(0, Math.min(totalDays, elapsedDays));
    const remainingDays = Math.max(0, totalDays - elapsedDays);
    const percent = totalDays > 0 ? (elapsedDays / totalDays) * 100 : 0;

    return {
      startText: formatReadableDate(data.contractStart),
      endText: formatReadableDate(data.contractEnd),
      totalDays,
      elapsedDays,
      remainingDays,
      percent,
      isExpired,
    };
  };

  const timelineStats = getTimelineStats();
  const isExpired = timelineStats?.isExpired || false;
  const isContractActive = !isExpired && (data.contractStatus || "").toLowerCase() === "active";
  const isContractExpired = isExpired || (data.contractStatus || "").toLowerCase() === "expired" || (data.contractStatus || "").toLowerCase() === "quá hạn";

  return (
    <div className="flex-1 overflow-y-auto px-8 py-5 space-y-3.5 bg-white text-xs">
      {/* 1. CONTRACT INFORMATION */}
      <div className="space-y-3">
        <h3 className="text-[11px] font-bold text-slate-400 block uppercase tracking-wider border-b border-slate-100 pb-1.5">
          Contract Information
        </h3>

        {/* Customer Select */}
        <div className="flex items-center gap-3">
          <label className={labelCls}>Customer {req}</label>
          <div className="flex-1 min-w-0">
            <CustomerPicker
              customers={customers}
              value={selectedCustomer}
              onChange={handleCustomerChange}
              loading={loadingCustomers}
              readOnly={!editing}
            />
          </div>
        </div>

        {/* Contract No & Project ID inline */}
        <div className="flex items-center gap-6">
          {/* Contract No Select */}
          <div className="flex-1 flex items-center gap-3">
            <label className={labelCls}>Contract No {req}</label>
            <div className="flex-1 min-w-0">
              <ContractPicker
                contracts={contracts}
                value={selectedContract}
                onChange={handleContractChange}
                loading={loadingContracts}
                disabled={!selectedCustomer}
                readOnly={!editing}
              />
            </div>
          </div>

          {/* Project ID */}
          <div className="flex-1 flex items-center gap-3">
            <label className={labelCls}>Project ID</label>
            {editing ? (
              <div className="flex-1 relative flex items-center">
                <Hash size={15} className="absolute left-3 text-purple-500 pointer-events-none" />
                <input
                  type="text"
                  list="contract-project-suggestions"
                  value={data.projectId || ""}
                  onChange={(e) => onChange({ projectId: e.target.value })}
                  placeholder="Nhập hoặc chọn Project ID..."
                  className="w-full bg-white border border-slate-200/80 rounded-xl text-sm font-mono outline-none pl-8 pr-8 h-10 text-slate-800 placeholder:text-slate-400 focus:border-[#0099cc] focus:ring-1 focus:ring-[#0099cc] transition-all"
                />
                {data.projectId && (
                  <button
                    type="button"
                    onClick={() => onChange({ projectId: "" })}
                    className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-600 rounded-md"
                    title="Xóa Project ID"
                  >
                    <X size={14} />
                  </button>
                )}
                <datalist id="contract-project-suggestions">
                  {projectSuggestions.map((p) => (
                    <option key={p.id} value={p.code}>
                      {p.code} - {p.name}
                    </option>
                  ))}
                </datalist>
              </div>
            ) : (
              <div className="flex-1 border border-slate-200/80 rounded-xl px-3.5 h-10 flex items-center bg-slate-50/30">
                {data.projectId ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-bold bg-purple-50 text-purple-700 border border-purple-200">
                    <Hash size={13} className="text-purple-500" />
                    {data.projectId}
                  </span>
                ) : (
                  <span className="text-slate-400 font-normal italic">Chưa gắn Project ID</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Contract Name & Health check round inline */}
        <div className="flex items-center gap-6">
          {/* Contract Name */}
          <div className="flex-1 flex items-center gap-3">
            <label className={labelCls}>Contract Name</label>
            <div className="flex-1 border border-slate-200/80 rounded-xl px-3.5 h-10 flex items-center text-slate-700 bg-slate-50/30 truncate font-semibold">
              {data.contractName || selectedContract?.name || (selectedContract as any)?.description || (selectedContract as any)?.service || (
                <span className="text-slate-400 font-normal italic">Chưa có tên hợp đồng</span>
              )}
            </div>
          </div>

          {/* Health check round Select */}
          <div className="flex-1 flex items-center gap-3">
            <label className={labelCls}>Health check round</label>
            <div className="flex-1 relative flex items-center">
              <select
                value={data.healthCheckRound || ""}
                disabled={!editing || !isHealthCheckType}
                onChange={(e) => onChange({ healthCheckRound: e.target.value })}
                className="w-full bg-white border border-slate-200/80 rounded-xl text-sm outline-none px-3.5 h-10 appearance-none cursor-pointer pr-8 disabled:bg-slate-50/50 disabled:text-slate-400 disabled:cursor-not-allowed"
              >
                <option value="">-- Chọn kỳ --</option>
                {maintenancePeriods.map((cycleNum) => (
                  <option key={cycleNum} value={cycleNum}>
                    Lần {cycleNum}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="text-slate-400 absolute right-3.5 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Scope & Sale responsible inline */}
        <div className="flex items-center gap-6">
          {/* Scope */}
          <div className="flex-1 flex items-center gap-3">
            <label className={labelCls}>Scope {req}</label>
            <div className="flex-1">
              <TealSelect
                value={data.scope || "In scope"}
                onChange={(v) => onChange({ scope: v })}
                options={SCOPE_OPTIONS}
                placeholder="In scope"
                readOnly={!editing}
                fullWidth
              />
            </div>
          </div>

          {/* Sale responsible */}
          <div className="flex-1 flex items-center gap-3">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider w-32 shrink-0">Sale responsible</label>
            <div className="flex-1 border border-slate-200/80 rounded-xl px-3.5 h-10 flex items-center gap-2 bg-slate-50/30 font-semibold">
              {data.saleResp ? (
                <>
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[9px] font-bold shrink-0">
                    {getInitials(data.saleResp)}
                  </span>
                  <span className="text-slate-700 font-bold truncate">{data.saleResp}</span>
                </>
              ) : (
                <span className="text-slate-400 font-normal italic">Chưa gán</span>
              )}
            </div>
          </div>
        </div>

        {/* Start Date and End Date inline */}
        <div className="flex items-center gap-6">
          {/* Start Date */}
          <div className="flex-1 flex items-center gap-3">
            <label className={labelCls}>Start Date {req}</label>
            <div className="flex-1 flex items-center border border-slate-200/80 rounded-xl px-3.5 h-10 text-slate-700 bg-slate-50/30 gap-2 font-semibold">
              <Calendar size={13} className="text-slate-400" />
              <span>{formatReadableDate(data.contractStart) || "—"}</span>
            </div>
          </div>

          {/* End Date */}
          <div className="flex-1 flex items-center gap-3">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider w-32 shrink-0">End Date {req}</label>
            <div className="flex-1 flex items-center border border-slate-200/80 rounded-xl px-3.5 h-10 text-slate-700 bg-slate-50/30 gap-2 font-semibold">
              <Calendar size={13} className="text-slate-400" />
              <span>{formatReadableDate(data.contractEnd) || "—"}</span>
            </div>
          </div>
        </div>

        {/* CONTRACT TIMELINE */}
        {timelineStats && (
          <div className="flex items-start gap-3">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider w-32 shrink-0 pt-1">Timeline</div>
            <div className="flex-1 border border-slate-100 rounded-2xl bg-slate-50/20 px-4 py-3 space-y-2.5 shadow-2xs">
              <div className="flex justify-between items-center text-[9px] font-semibold text-slate-400">
                <span>{timelineStats.startText}</span>
                <div className="flex gap-4 font-bold text-[9px] uppercase tracking-wide">
                  {timelineStats.isExpired ? (
                    <>
                      <span className="text-rose-600 font-bold">{timelineStats.totalDays} days elapsed (Expired)</span>
                      <span className="text-rose-400 font-medium">0 days remaining</span>
                    </>
                  ) : (
                    <>
                      <span className="text-emerald-600">{timelineStats.elapsedDays} days elapsed</span>
                      <span className="text-blue-500">{timelineStats.remainingDays} days remaining</span>
                    </>
                  )}
                </div>
                <span>{timelineStats.endText}</span>
              </div>

              <div className="relative h-1.5 w-full bg-slate-100 rounded-full">
                <div
                  className={`absolute left-0 top-0 h-full rounded-full transition-colors ${timelineStats.isExpired ? "bg-rose-500" : "bg-emerald-500"
                    }`}
                  style={{ width: `${timelineStats.percent}%` }}
                />
                <div
                  className={`absolute top-1/2 w-2.5 h-2.5 rounded-full border border-white -translate-y-1/2 -translate-x-1/2 z-10 transition-colors ${timelineStats.isExpired ? "bg-rose-600" : "bg-emerald-600"
                    }`}
                  style={{ left: `${timelineStats.percent}%` }}
                />
                <div
                  className="absolute top-1/2 w-2.5 h-2.5 rounded-full bg-blue-500 border border-white -translate-y-1/2 -translate-x-1/2 z-10"
                  style={{ left: "100%" }}
                />
              </div>

              <div className="text-center text-[10px] font-bold text-slate-400">
                Total Duration: {timelineStats.totalDays} days
              </div>
            </div>
          </div>
        )}

        {/* Contract Status Banner */}
        <div className="flex items-center gap-3">
          <label className={labelCls}>Contract Status</label>
          <div className={`flex-1 flex items-center justify-center rounded-xl h-10 text-xs font-bold border transition ${isContractActive
            ? "bg-[#ecfbf5] border-[#c3f2dd] text-[#27ae60]"
            : isContractExpired
              ? "bg-[#fdf2f2] border-[#fde8e8] text-[#e02424]"
              : "bg-slate-50 border-slate-200 text-slate-500"
            }`}>
            <span className="flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${isContractActive
                ? 'bg-[#27ae60]'
                : isContractExpired
                  ? 'bg-[#e02424]'
                  : 'bg-slate-400'
                }`} />
              {isExpired ? "Expired" : (data.contractStatus || "Chưa xác định")}
            </span>
          </div>
        </div>
      </div>

      {/* 2. OUT OF SCOPE */}
      <div className="space-y-3 pt-3 border-t border-slate-100">
        <h3 className="text-[11px] font-bold text-slate-400 block uppercase tracking-wider">
          Out of Scope
        </h3>

        {/* Sale support name & status inline */}
        <div className="flex items-center gap-6">
          <div className="flex-1 flex items-center gap-3">
            <label className={labelCls}>Sale support</label>
            <div className={`relative flex-1 flex items-center border rounded-xl bg-white transition shadow-sm h-10 px-3
              ${editing
                ? "border-slate-200 focus-within:border-[#0099cc]"
                : "border-slate-100 bg-slate-50/50 pointer-events-none"}`}>
              <User size={14} className="text-slate-400 mr-2 shrink-0" />
              <input
                type="text"
                value={data.saleName}
                readOnly={!editing}
                onChange={(e) => onChange({ saleName: e.target.value })}
                placeholder="Sale name"
                className="w-full bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none font-semibold"
              />
            </div>
          </div>

          <div className="flex-1 flex items-center gap-3">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider w-32 shrink-0">Confirm Status</label>
            <div className={`relative flex-1 flex items-center border rounded-xl bg-white transition shadow-sm h-10 px-3
              ${editing
                ? "border-slate-200 focus-within:border-[#0099cc]"
                : "border-slate-100 bg-slate-50/50 pointer-events-none"}`}>
              <Shield size={14} className="text-slate-400 mr-2 shrink-0" />
              <select
                value={data.confirmStatus}
                disabled={!editing}
                onChange={(e) => onChange({ confirmStatus: e.target.value })}
                className="w-full bg-transparent text-xs text-slate-800 outline-none appearance-none cursor-pointer pr-4 font-semibold"
              >
                <option value="" disabled>Confirm status</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Rejected">Rejected</option>
                <option value="Pending">Pending</option>
              </select>
              <ChevronDown size={12} className="text-slate-400 absolute right-3 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* Remark Textarea */}
        <div className="flex items-start gap-3">
          <div className="space-y-1 shrink-0 w-32">
            <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">Remark</label>
            {editing && (
              <span className="text-[9px] font-semibold text-slate-400 block pt-0.5">
                {(data.saleRemark || "").length}/500
              </span>
            )}
          </div>

          <div className={`relative flex-1 border rounded-xl bg-white transition shadow-sm p-2.5 flex gap-2
            ${editing
              ? "border-slate-200 focus-within:border-[#0099cc]"
              : "border-slate-100 bg-slate-50/50 pointer-events-none"}`}>
            <textarea
              value={data.saleRemark}
              maxLength={500}
              readOnly={!editing}
              onChange={(e) => onChange({ saleRemark: e.target.value })}
              placeholder="Sale remark"
              rows={2}
              className="w-full bg-transparent text-xs text-slate-800 placeholder-slate-400 outline-none resize-none min-h-[50px] leading-tight"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* Drop search list, multi choice components for Nhan Su      */
/* ═══════════════════════════════════════════════════════════ */
interface ArrangeFormData {
  lead: string[];       // Người phụ trách (chịu trách nhiệm chính, có thống kê task)
  supporters: string[]; // Người hỗ trợ (phối hợp xử lý, có thống kê task)
  following: string[];  // Người theo dõi (chỉ nhận thông tin, không thống kê task)
}

function getCombinedAssignedList(data: ArrangeFormData): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  [...(data.lead || []), ...(data.supporters || [])].forEach((raw) => {
    const name = String(raw || "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(name);
    }
  });
  return result;
}

function MultiSelectNhanSu({
  value, onChange, disabled, placeholder = "— Chọn nhân sự —"
}: {
  value: string[]; onChange: (val: string[]) => void;
  disabled: boolean; placeholder?: string;
}) {
  return (
    <StaffSearchSelect
      mode="multiple"
      value={value}
      outputFormat="array"
      onChange={(val) => onChange(val as string[])}
      disabled={disabled}
      placeholder={placeholder}
    />
  );
}

interface ResourceTaskCount {
  name: string;
  role: "lead" | "support";
  healthCheck: number;
  techSupport: number;
  implementation: number;
  total: number;
}

function ArrangeResourceForm({
  editing, data, onChange, nhanSuList = [],
}: {
  editing: boolean;
  data: ArrangeFormData;
  onChange: (patch: Partial<ArrangeFormData>) => void;
  nhanSuList?: NhanSu[];
}) {
  const [userAvatars, setUserAvatars] = useState<Record<string, string>>({});

  useEffect(() => {
    fetchAllUserAvatars().then(setUserAvatars).catch(() => {});
  }, []);

  const avatarByName = useMemo(() => {
    const map = new Map<string, { avatarUrl?: string; department?: string }>();
    nhanSuList.forEach((ns) => {
      const nameKey = (ns.ten_nhan_su || "").trim().toLowerCase();
      if (!nameKey) return;
      const emailKey = (ns.email || "").trim().toLowerCase();
      map.set(nameKey, {
        avatarUrl: emailKey ? userAvatars[emailKey] : undefined,
        department: ns.bo_phan || "",
      });
    });
    return map;
  }, [nhanSuList, userAvatars]);

  // Combined tracked resources: Người phụ trách + Người hỗ trợ (Người theo dõi không tính tải task)
  const trackedResources = useMemo(() => {
    const leadSet = new Set(data.lead.map((n) => n.trim().toLowerCase()));
    return getCombinedAssignedList(data).map((name) => ({
      name,
      role: (leadSet.has(name.trim().toLowerCase()) ? "lead" : "support") as "lead" | "support",
    }));
  }, [data.lead, data.supporters]);

  const trackedNames = useMemo(() => trackedResources.map((r) => r.name), [trackedResources]);

  const getInitials = (nameStr: string) => {
    if (!nameStr) return "NS";
    const parts = nameStr.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const getAvatarColor = (name: string) => {
    const colors = [
      "bg-blue-600", "bg-teal-600", "bg-indigo-600",
      "bg-emerald-600", "bg-purple-600", "bg-rose-500", "bg-amber-600"
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % colors.length;
    return colors[index];
  };

  const categorizeTicketType = (typeStr?: string | null): "healthCheck" | "techSupport" | "implementation" | "other" => {
    if (!typeStr) return "other";
    const norm = typeStr.toLowerCase().trim().replace(/[-_]/g, " ");

    if (
      norm.includes("health") ||
      norm.includes("bảo trì") ||
      norm.includes("bao tri") ||
      norm.includes("maintenance") ||
      norm.includes("định kỳ") ||
      norm.includes("dinh ky")
    ) {
      return "healthCheck";
    }

    if (
      norm.includes("hỗ trợ") ||
      norm.includes("ho tro") ||
      norm.includes("htkt") ||
      norm.includes("technical") ||
      norm.includes("support") ||
      norm.includes("sự cố") ||
      norm.includes("su co") ||
      norm.includes("incident") ||
      norm.includes("bug")
    ) {
      return "techSupport";
    }

    if (
      norm.includes("triển khai") ||
      norm.includes("trien khai") ||
      norm.includes("implementation") ||
      norm.includes("thay đổi") ||
      norm.includes("thay doi") ||
      norm.includes("điều chỉnh") ||
      norm.includes("dieu chinh") ||
      norm.includes("dự án") ||
      norm.includes("du an") ||
      norm.includes("công việc") ||
      norm.includes("cong viec") ||
      norm.includes("request") ||
      norm.includes("feature") ||
      norm.includes("tư vấn") ||
      norm.includes("tu van") ||
      norm.includes("consult")
    ) {
      return "implementation";
    }

    return "other";
  };

  const [resourceFilter, setResourceFilter] = useState<"ongoing" | "all" | "monthly">("ongoing");
  const [ongoingTaskCounts, setOngoingTaskCounts] = useState<ResourceTaskCount[]>([]);
  const [allTaskCounts, setAllTaskCounts] = useState<ResourceTaskCount[]>([]);
  const [monthlyTaskCounts, setMonthlyTaskCounts] = useState<ResourceTaskCount[]>([]);
  const [allCounts, setAllCounts] = useState<{ [name: string]: number }>({});
  const [ongoingCounts, setOngoingCounts] = useState<{ [name: string]: number }>({});
  const [monthlyCounts, setMonthlyCounts] = useState<{ [name: string]: number }>({});

  useEffect(() => {
    if (trackedResources.length === 0) {
      setOngoingTaskCounts([]);
      setAllTaskCounts([]);
      setMonthlyTaskCounts([]);
      setOngoingCounts({});
      setAllCounts({});
      setMonthlyCounts({});
      return;
    }

    async function loadStats() {
      try {
        const tickets = await fetchTickets();

        const now = new Date();
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();

        const calcCounts = (filterType: "ongoing" | "all" | "monthly"): ResourceTaskCount[] => {
          return trackedResources.map(({ name, role }) => {
            let healthCheck = 0;
            let techSupport = 0;
            let implementation = 0;
            let other = 0;

            tickets.forEach((t) => {
              const assignedNames = t.assigned ? t.assigned.split(",").map((s) => s.trim()) : [];
              if (!assignedNames.includes(name)) return;

              const st = (t.tt_status || "").toLowerCase().trim();
              const isDone = st === "completed" || st === "closed" || st === "cancel" || st === "cancelled" || st === "finished" || st === "resolved";

              const dateInput = t.created_at || t.start_time || (t as any).request_time;
              let isCurrentMonth = false;
              if (dateInput) {
                const d = parseServerDate(dateInput) || new Date(dateInput);
                if (d && d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
                  isCurrentMonth = true;
                }
              }

              if (filterType === "ongoing" && isDone) return;
              if (filterType === "monthly" && !isCurrentMonth) return;

              const cat = categorizeTicketType(t.tt_type);
              if (cat === "healthCheck") healthCheck++;
              else if (cat === "techSupport") techSupport++;
              else if (cat === "implementation") implementation++;
              else other++;
            });

            return {
              name,
              role,
              healthCheck,
              techSupport,
              implementation,
              total: healthCheck + techSupport + implementation + other,
            };
          });
        };

        setOngoingTaskCounts(calcCounts("ongoing"));
        setAllTaskCounts(calcCounts("all"));
        setMonthlyTaskCounts(calcCounts("monthly"));

        const ongoingMap: { [name: string]: number } = {};
        const allMap: { [name: string]: number } = {};
        const monthlyMap: { [name: string]: number } = {};

        trackedNames.forEach((name) => {
          ongoingMap[name] = 0;
          allMap[name] = 0;
          monthlyMap[name] = 0;
        });

        tickets.forEach((t) => {
          const assignedNames = t.assigned ? t.assigned.split(",").map((s) => s.trim()) : [];
          assignedNames.forEach((name) => {
            if (!trackedNames.includes(name)) return;

            allMap[name] = (allMap[name] || 0) + 1;

            const st = (t.tt_status || "").toLowerCase().trim();
            const isDone = st === "completed" || st === "closed" || st === "cancel" || st === "cancelled" || st === "finished" || st === "resolved";
            if (!isDone) {
              ongoingMap[name] = (ongoingMap[name] || 0) + 1;
            }

            const dateInput = t.created_at || t.start_time || (t as any).request_time;
            if (dateInput) {
              const d = parseServerDate(dateInput) || new Date(dateInput);
              if (d && d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
                monthlyMap[name] = (monthlyMap[name] || 0) + 1;
              }
            }
          });
        });

        setOngoingCounts(ongoingMap);
        setAllCounts(allMap);
        setMonthlyCounts(monthlyMap);
      } catch (e) {
        console.error("Error loading stats:", e);
      }
    }

    loadStats();
  }, [trackedResources, trackedNames]);

  const displayTaskCounts =
    resourceFilter === "all"
      ? allTaskCounts
      : resourceFilter === "monthly"
        ? monthlyTaskCounts
        : ongoingTaskCounts;

  const isChart1All = resourceFilter === "all";
  const getChart1Val = (name: string) => isChart1All ? (allCounts[name] || 0) : (ongoingCounts[name] || 0);
  const getMonthlyVal = (name: string) => monthlyCounts[name] || 0;

  const finalTotalChart1 = trackedNames.reduce((sum, name) => sum + getChart1Val(name), 0);
  const finalTotalMonthly = trackedNames.reduce((sum, name) => sum + getMonthlyVal(name), 0);
  const isRotated = trackedNames.length > 4;

  const maxChart1Val = Math.max(1, ...trackedNames.map(getChart1Val));
  const maxChart1Scale = Math.max(6, Math.ceil(maxChart1Val * 1.25));
  const chart1GridTicks = [6, 5, 4, 3, 2, 1, 0].map(v => Math.round((v / 6) * maxChart1Scale));

  const maxMonthlyVal = Math.max(1, ...trackedNames.map(getMonthlyVal));
  const maxMonthlyScale = Math.max(14, Math.ceil(maxMonthlyVal * 1.25));
  const monthlyGridTicks = [14, 12, 10, 8, 6, 4, 2, 0].map(v => Math.round((v / 14) * maxMonthlyScale));

  const currentMonthYearStr = `${String(new Date().getMonth() + 1).padStart(2, "0")}/${new Date().getFullYear()}`;

  return (
    <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5 bg-slate-50/40 text-xs">
      {/* Row 1: Professional 3-Role Assignment Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 min-w-0">
        {/* Card 1: Người phụ trách (Lead) */}
        <div className="bg-white rounded-xl border border-blue-200/80 shadow-2xs flex flex-col">
          <div className="px-3.5 py-2.5 bg-blue-50/70 border-b border-blue-100 rounded-t-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                <UserCheck size={14} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1">
                  <span>Người phụ trách</span>
                  <span className="text-red-500">*</span>
                </div>
                <p className="text-[10px] text-blue-700/80 truncate">
                  Chịu trách nhiệm chính · Thống kê task
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold shrink-0">
              {data.lead.length}
            </span>
          </div>
          <div className="p-3 flex-1">
            <MultiSelectNhanSu
              value={data.lead}
              onChange={(val) => onChange({ lead: val })}
              disabled={!editing}
              placeholder="Chọn người phụ trách chính..."
            />
          </div>
        </div>

        {/* Card 2: Người hỗ trợ (Supporters) */}
        <div className="bg-white rounded-xl border border-teal-200/80 shadow-2xs flex flex-col">
          <div className="px-3.5 py-2.5 bg-teal-50/70 border-b border-teal-100 rounded-t-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                <Users size={14} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">Người hỗ trợ</div>
                <p className="text-[10px] text-teal-700/80 truncate">
                  Phối hợp xử lý · Thống kê task
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-700 text-[10px] font-bold shrink-0">
              {data.supporters.length}
            </span>
          </div>
          <div className="p-3 flex-1">
            <MultiSelectNhanSu
              value={data.supporters}
              onChange={(val) => onChange({ supporters: val })}
              disabled={!editing}
              placeholder="Chọn người hỗ trợ xử lý..."
            />
          </div>
        </div>

        {/* Card 3: Người theo dõi (Followers) */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs flex flex-col">
          <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200/70 rounded-t-xl flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-slate-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
                <Eye size={14} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900">Người theo dõi</div>
                <p className="text-[10px] text-slate-500 truncate">
                  Nhận thông tin tiến độ · Không tính tải
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[10px] font-bold shrink-0">
              {data.following.length}
            </span>
          </div>
          <div className="p-3 flex-1">
            <MultiSelectNhanSu
              value={data.following}
              onChange={(val) => onChange({ following: val })}
              disabled={!editing}
              placeholder="Chọn người theo dõi..."
            />
          </div>
        </div>
      </div>

      {/* Row 2: Resource Workload Table (Người phụ trách + Người hỗ trợ) */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 shadow-2xs space-y-3">
        <div className="flex items-center justify-between border-b border-slate-100 pb-2 flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-xs font-bold text-slate-800 flex items-center gap-2">
              <ClipboardList size={15} className="text-blue-600 shrink-0" />
              <span>Thống kê công việc (Người phụ trách &amp; Người hỗ trợ)</span>
            </h3>
            <span className="text-[10px] text-blue-700 font-semibold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200/60">
              {resourceFilter === "all" ? "Tất cả trạng thái" : resourceFilter === "monthly" ? `Tháng ${currentMonthYearStr}` : "Đang xử lý (Ongoing)"}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-semibold text-slate-600">
              <button
                type="button"
                onClick={() => setResourceFilter("ongoing")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${resourceFilter === "ongoing"
                  ? "bg-blue-600 text-white font-bold shadow-xs"
                  : "hover:bg-slate-200/60 text-slate-600"
                  }`}
              >
                Đang xử lý
              </button>
              <button
                type="button"
                onClick={() => setResourceFilter("all")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${resourceFilter === "all"
                  ? "bg-blue-600 text-white font-bold shadow-xs"
                  : "hover:bg-slate-200/60 text-slate-600"
                  }`}
              >
                Tất cả
              </button>
              <button
                type="button"
                onClick={() => setResourceFilter("monthly")}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${resourceFilter === "monthly"
                  ? "bg-blue-600 text-white font-bold shadow-xs"
                  : "hover:bg-slate-200/60 text-slate-600"
                  }`}
              >
                Tháng này ({currentMonthYearStr})
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[10px] text-slate-600 bg-slate-50 border border-slate-200/80 px-2.5 py-1 rounded-lg font-bold">
              <Users size={12} className="text-slate-400" />
              <span>{trackedResources.length} nhân sự</span>
            </div>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl overflow-y-auto max-h-[220px] relative">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-600 font-semibold">
                <th className="sticky top-0 bg-slate-50 z-20 py-2 px-2 text-center font-bold w-10 border-r border-slate-200 border-b border-slate-200">#</th>
                <th className="sticky top-0 bg-slate-50 z-20 py-2 px-3 text-left font-bold border-r border-slate-200 border-b border-slate-200">Nhân sự</th>
                <th className="sticky top-0 bg-slate-50 z-20 py-2 px-2.5 text-center font-bold w-28 border-r border-slate-200 border-b border-slate-200">Vai trò</th>
                <th className="sticky top-0 bg-slate-50 z-20 py-2 px-2 text-center font-bold border-r border-slate-200 border-b border-slate-200">
                  <span className="flex items-center justify-center gap-1.5">
                    <Activity size={13} className="text-emerald-500" /> Health check
                  </span>
                </th>
                <th className="sticky top-0 bg-slate-50 z-20 py-2 px-2 text-center font-bold border-r border-slate-200 border-b border-slate-200">
                  <span className="flex items-center justify-center gap-1.5">
                    <Wrench size={13} className="text-blue-500" /> Technical support
                  </span>
                </th>
                <th className="sticky top-0 bg-slate-50 z-20 py-2 px-2 text-center font-bold border-r border-slate-200 border-b border-slate-200">
                  <span className="flex items-center justify-center gap-1.5">
                    <Rocket size={13} className="text-purple-500" /> Implementation
                  </span>
                </th>
                <th className="sticky top-0 bg-slate-50 z-20 py-2 px-2 text-center font-bold w-24 border-b border-slate-200">
                  <span className="flex items-center justify-center gap-1.5">
                    <ClipboardList size={13} className="text-blue-600" /> Tổng task
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {displayTaskCounts.map((row, i) => {
                const staffMeta = avatarByName.get(row.name.trim().toLowerCase());
                return (
                  <tr key={row.name} className="hover:bg-slate-50/70 transition">
                    <td className="py-2 px-2 text-center font-semibold text-slate-400 border-r border-slate-200/80">{i + 1}</td>
                    <td className="py-2 px-3 font-semibold text-slate-800 border-r border-slate-200/80">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 h-6 rounded-full text-white flex items-center justify-center text-[9px] font-bold shrink-0 overflow-hidden ring-2 ${
                            row.role === "lead" ? "ring-blue-200" : "ring-teal-200"
                          } ${staffMeta?.avatarUrl ? "bg-slate-100" : getAvatarColor(row.name)}`}
                        >
                          {staffMeta?.avatarUrl ? (
                            <img src={staffMeta.avatarUrl} alt={row.name} className="w-full h-full object-cover" />
                          ) : (
                            getInitials(row.name)
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-800">{row.name}</div>
                          {staffMeta?.department && (
                            <div className="text-[10px] text-slate-400 font-normal truncate">{staffMeta.department}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-center border-r border-slate-200/80">
                      {row.role === "lead" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold whitespace-nowrap">
                          Phụ trách
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-bold whitespace-nowrap">
                          Hỗ trợ
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2 text-center text-slate-600 border-r border-slate-200/80 font-semibold tabular-nums">{row.healthCheck}</td>
                    <td className="py-2 px-2 text-center text-slate-600 border-r border-slate-200/80 font-semibold tabular-nums">{row.techSupport}</td>
                    <td className="py-2 px-2 text-center text-slate-600 border-r border-slate-200/80 font-semibold tabular-nums">{row.implementation}</td>
                    <td className="py-2 px-2 text-center font-extrabold text-blue-600 tabular-nums">{row.total}</td>
                  </tr>
                );
              })}
              {displayTaskCounts.length === 0 && (
                <tr className="h-12">
                  <td colSpan={7} className="text-center text-slate-400 italic bg-slate-50/30">
                    Chưa phân công Người phụ trách hoặc Người hỗ trợ
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Row 3: Charts Section (Side-by-side) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left Chart: Tasks Ongoing / All */}
        <div className={`border border-slate-200/80 rounded-xl bg-white p-4 shadow-2xs transition-all duration-200 ${isRotated ? "space-y-11 pb-5" : "space-y-4"
          }`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              <span>{isChart1All ? "Tổng task theo nhân sự" : "Task đang xử lý theo nhân sự"}</span>
              <span title={isChart1All ? "Tổng công việc tất cả trạng thái (Phụ trách & Hỗ trợ)" : "Số lượng công việc đang xử lý (Phụ trách & Hỗ trợ)"}><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
            </div>
            <div className="flex items-center gap-1">
              <select
                value={isChart1All ? "all" : "ongoing"}
                onChange={(e) => setResourceFilter(e.target.value as any)}
                className="text-[10px] font-bold text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-lg cursor-pointer focus:outline-none"
              >
                <option value="ongoing">Đang xử lý</option>
                <option value="all">Tất cả trạng thái</option>
              </select>
            </div>
          </div>

          <div className="relative h-36 w-full flex items-end justify-around border-b border-slate-200 pl-6 pb-2.5 pr-2">
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[8px] text-slate-400/80 pt-1 pb-2.5">
              {chart1GridTicks.map((val, idx) => (
                <div key={idx} className="w-full flex items-center gap-2">
                  <span className="w-3 text-right font-semibold">{val}</span>
                  <div className="flex-1 border-t border-slate-100" />
                </div>
              ))}
            </div>

            {trackedResources.map(({ name, role }) => {
              const val = getChart1Val(name);
              const heightPercent = Math.min(100, Math.max(0, (val / maxChart1Scale) * 100));
              const barColor =
                role === "lead"
                  ? "bg-blue-500/85 hover:bg-blue-600"
                  : "bg-teal-500/85 hover:bg-teal-600";
              return (
                <div key={name} className="flex flex-col items-center z-10 overflow-visible relative">
                  <div className="relative w-8 flex flex-col justify-end" style={{ height: "100px" }}>
                    <div
                      className={`w-full rounded-t-sm transition-all duration-500 relative ${barColor}`}
                      style={{ height: `${heightPercent}%` }}
                      title={`${name} (${role === "lead" ? "Phụ trách" : "Hỗ trợ"}): ${val} task`}
                    >
                      <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[9px] font-bold text-slate-700">
                        {val}
                      </span>
                    </div>
                  </div>
                  <div className="h-4 relative overflow-visible mt-2 flex justify-center w-full">
                    <span
                      className={`text-[8px] font-bold text-slate-600 whitespace-nowrap absolute transition-transform duration-200 ${isRotated
                        ? "origin-top-left rotate-[40deg] translate-x-1.5 translate-y-1 block max-w-none text-left"
                        : "truncate max-w-[75px] text-center"
                        }`}
                      title={name}
                    >
                      {name}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between border border-slate-100 rounded-xl bg-slate-50/50 px-3 py-2">
            <span className="flex items-center gap-1.5 text-[10px] text-slate-600 font-semibold">
              <User size={12} className="text-slate-400" /> {isChart1All ? "Tổng task (Tất cả)" : "Tổng task đang xử lý"}
            </span>
            <span className="text-xs font-bold text-blue-600 tabular-nums">{finalTotalChart1}</span>
          </div>
        </div>

        {/* Right Chart: Monthly Total Tasks */}
        <div className={`border border-slate-200/80 rounded-xl bg-white p-4 shadow-2xs transition-all duration-200 ${isRotated ? "space-y-11 pb-5" : "space-y-4"
          }`}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1 text-[10px] font-bold text-slate-500 uppercase tracking-wider">
              <span>Tổng task trong tháng theo nhân sự</span>
              <span title="Tổng công việc trong tháng này (Phụ trách & Hỗ trợ)"><HelpCircle size={12} className="text-slate-400 cursor-help" /></span>
            </div>
            <div className="flex items-center gap-1 text-[10px] font-bold text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-lg">
              {currentMonthYearStr}
            </div>
          </div>

          <div className="relative h-36 w-full flex items-end justify-around border-b border-slate-200 pl-6 pb-2.5 pr-2">
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none text-[8px] text-slate-400/80 pt-1 pb-2.5">
              {monthlyGridTicks.map((val, idx) => (
                <div key={idx} className="w-full flex items-center gap-2">
                  <span className="w-3 text-right font-semibold">{val}</span>
                  <div className="flex-1 border-t border-slate-100" />
                </div>
              ))}
            </div>

            {trackedResources.map(({ name, role }) => {
              const val = getMonthlyVal(name);
              const heightPercent = Math.min(100, Math.max(0, (val / maxMonthlyScale) * 100));
              const barColor =
                role === "lead"
                  ? "bg-emerald-500/85 hover:bg-emerald-600"
                  : "bg-indigo-400/85 hover:bg-indigo-500";
              return (
                <div key={name} className="flex flex-col items-center z-10 overflow-visible relative">
                  <div className="relative w-8 flex flex-col justify-end" style={{ height: "100px" }}>
                    <div
                      className={`w-full rounded-t-sm transition-all duration-500 relative ${barColor}`}
                      style={{ height: `${heightPercent}%` }}
                      title={`${name} (${role === "lead" ? "Phụ trách" : "Hỗ trợ"}): ${val} task tháng ${currentMonthYearStr}`}
                    >
                      <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-[9px] font-bold text-slate-700">
                        {val}
                      </span>
                    </div>
                  </div>
                  <div className="h-4 relative overflow-visible mt-2 flex justify-center w-full">
                    <span
                      className={`text-[8px] font-bold text-slate-600 whitespace-nowrap absolute transition-transform duration-200 ${isRotated
                        ? "origin-top-left rotate-[40deg] translate-x-1.5 translate-y-1 block max-w-none text-left"
                        : "truncate max-w-[75px] text-center"
                        }`}
                      title={name}
                    >
                      {name}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between border border-slate-100 rounded-xl bg-slate-50/50 px-3 py-2">
            <span className="flex items-center gap-1.5 text-[10px] text-slate-600 font-semibold">
              <User size={12} className="text-slate-400" /> Tổng task trong tháng
            </span>
            <span className="text-xs font-bold text-emerald-600 tabular-nums">{finalTotalMonthly}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface FinishedFormData {
  ticketStatus: string;
  startTime: string;
  resolveTime: string;
  customerConfirm?: string;
  briefSummary: string;
  rootcause: string;
  currentStatus?: string;
  reportUrl?: string;
  reportFileName?: string;
  reportFileSize?: string;
  reportFileId?: string;
  templateFileName?: string;
  approver?: string;
  approvalStatus?: string;
  rejectReason?: string;
}

function CompletedForm({
  editing,
  createData,
  onCreateDataChange,
  finishedData,
  onFinishedDataChange,
  reportingData,
  onReportingDataChange,
  closeTime,
  onCloseTimeChange,
  holdsList,
  contacts,
  nhanSuList,
  ticket,
  onPrintReport,
  onSave,
  onConfirm,
  submitting,
  ttStatus,
  setTtStatus,
  onEdit,
  isStepDone,
}: {
  editing: boolean;
  isStepDone?: boolean;
  createData: CreateFormData;
  onCreateDataChange: (patch: Partial<CreateFormData>) => void;
  finishedData: FinishedFormData;
  onFinishedDataChange: (patch: Partial<FinishedFormData>) => void;
  reportingData: ReportingFormData;
  onReportingDataChange: (patch: Partial<ReportingFormData>) => void;
  closeTime: string;
  onCloseTimeChange: (v: string) => void;
  holdsList: any[];
  contacts: Contact[];
  nhanSuList: NhanSu[];
  ticket: TicketData | null;
  onPrintReport: () => void;
  onSave?: () => Promise<void> | void;
  onConfirm?: () => Promise<void> | void;
  submitting?: boolean;
  ttStatus?: string;
  setTtStatus?: (v: string) => void;
  onEdit?: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const templateInputRef = useRef<HTMLInputElement>(null);
  const [customTemplateName, setCustomTemplateName] = useState<string>(
    finishedData.templateFileName || "Mau_bao_cao_su_co_v2.docx"
  );
  const [templateUploadSuccess, setTemplateUploadSuccess] = useState(false);
  const [isUploadingReport, setIsUploadingReport] = useState(false);
  const [uploadReportError, setUploadReportError] = useState<string | null>(null);
  const [uploadReportSuccess, setUploadReportSuccess] = useState<string | null>(null);

  // Time calculations & formatters
  const effectiveStartTime = finishedData.startTime || createData.startTime || ticket?.start_time || "";
  const effectiveResolveTime = finishedData.resolveTime || closeTime || ticket?.close_time || ticket?.resolve_time || "";
  const ticketCreatedAt = createData.requestTime || ticket?.request_time || ticket?.created_at || "";
  const ticketReceivedAt = ticket?.created_at || createData.requestTime || "";

  const getMinutesBetween = (startStr: string, stopStr: string) => {
    if (!startStr) return 0;
    const start = new Date(startStr);
    if (isNaN(start.getTime())) return 0;
    const end = stopStr ? new Date(stopStr) : new Date();
    if (isNaN(end.getTime())) return 0;
    const diffMs = end.getTime() - start.getTime();
    return diffMs > 0 ? Math.floor(diffMs / 60000) : 0;
  };

  const formatMinsToShortReadable = (mins: number) => {
    if (mins <= 0) return "0 phút";
    const days = Math.floor(mins / 1440);
    const hrs = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (days > 0) {
      if (hrs > 0) return `${days}d ${hrs}h ${m > 0 ? `${m}m` : ''}`.trim();
      return `${days}d ${m > 0 ? `${m}m` : ''}`.trim();
    }
    if (hrs > 0 && m > 0) return `${hrs}h ${m < 10 ? '0' : ''}${m}m`;
    if (hrs > 0) return `${hrs}h 00m`;
    return `${m} phút`;
  };

  const formatMinsToReadableVietnamese = (mins: number) => {
    if (mins <= 0) return "0 phút";
    const days = Math.floor(mins / 1440);
    const hrs = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    if (days > 0) {
      let res = `${days} ngày`;
      if (hrs > 0) res += ` ${hrs} giờ`;
      if (m > 0) res += ` ${m} phút`;
      return res;
    }
    if (hrs > 0 && m > 0) return `${hrs} giờ ${m} phút`;
    if (hrs > 0) return `${hrs} giờ`;
    return `${m} phút`;
  };

  const formatTimeOnly = (dateStr?: string | null, fallback: string = "—") => {
    if (!dateStr) return fallback;
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return fallback;
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch {
      return fallback;
    }
  };

  const formatDateShort = (dateStr?: string | null) => {
    if (!dateStr) return "";
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return "";
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
    } catch {
      return "";
    }
  };

  const formatDateOnly = (dateStr?: string | null) => {
    try {
      const d = dateStr ? new Date(dateStr) : new Date();
      if (isNaN(d.getTime())) return "21/09/2026";
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
    } catch {
      return "21/09/2026";
    }
  };

  // Hold calculations strictly from troubleshoot holdsList
  const realHoldsList = Array.isArray(holdsList) ? holdsList.filter((h) => h && (h.reason || h.startTime)) : [];

  const calculateHoldMinutes = (list: any[]) => {
    if (!list || list.length === 0) return 0;
    const intervals: { start: number; end: number }[] = [];
    list.forEach((h) => {
      if (!h || !h.startTime) return;
      const s = new Date(h.startTime).getTime();
      if (isNaN(s)) return;
      const e = h.stopTime ? new Date(h.stopTime).getTime() : Date.now();
      if (isNaN(e) || e <= s) return;
      intervals.push({ start: s, end: e });
    });
    if (intervals.length === 0) return 0;
    intervals.sort((a, b) => a.start - b.start);
    const merged: { start: number; end: number }[] = [];
    intervals.forEach((interval) => {
      if (merged.length === 0) {
        merged.push({ ...interval });
      } else {
        const last = merged[merged.length - 1];
        if (interval.start <= last.end) {
          last.end = Math.max(last.end, interval.end);
        } else {
          merged.push({ ...interval });
        }
      }
    });
    let totalMs = 0;
    merged.forEach((i) => (totalMs += i.end - i.start));
    return Math.floor(totalMs / 60000);
  };

  const calculatedHoldMins = calculateHoldMinutes(realHoldsList);

  // Lifecycle & Work time calculations
  const totalLifecycleMins = effectiveResolveTime ? getMinutesBetween(ticketCreatedAt || effectiveStartTime, effectiveResolveTime) : 0;
  const totalProcessingMins = effectiveResolveTime ? getMinutesBetween(effectiveStartTime, effectiveResolveTime) : 0;
  const netMins = Math.max(0, totalProcessingMins - calculatedHoldMins);
  const responseTimeMins = getMinutesBetween(ticketCreatedAt, effectiveStartTime);

  // SLA Calculation
  const priorityStr = createData.priority || ticket?.priority || "P2 – Cao";
  let slaTargetMins = 480;
  let slaLabel = "SLA P2: xử lý trong 8h";
  if (priorityStr.includes("L1") || priorityStr.toLowerCase().includes("critical") || priorityStr.includes("P1")) {
    slaTargetMins = 120;
    slaLabel = "SLA P1: xử lý trong 2h";
  } else if (priorityStr.includes("L2") || priorityStr.toLowerCase().includes("major") || priorityStr.includes("P2")) {
    slaTargetMins = 480;
    slaLabel = "SLA P2: xử lý trong 8h";
  } else if (priorityStr.includes("L3") || priorityStr.toLowerCase().includes("minor") || priorityStr.includes("P3")) {
    slaTargetMins = 1440;
    slaLabel = "SLA P3: xử lý trong 24h";
  } else {
    slaTargetMins = 2880;
    slaLabel = "SLA P4: xử lý trong 48h";
  }

  const isInSla = netMins <= slaTargetMins;
  const slaRemainingMins = Math.max(0, slaTargetMins - netMins);
  const slaOverdueMins = Math.max(0, netMins - slaTargetMins);
  const slaPercentage = Math.min(100, Math.round((netMins / slaTargetMins) * 100)) || 100;

  // Form completion validations
  const isTimeFilled = Boolean(effectiveStartTime && effectiveResolveTime);
  const isSummaryFilled = Boolean(finishedData.briefSummary && finishedData.briefSummary.trim().length > 0);
  const isRootcauseFilled = Boolean((finishedData.rootcause && finishedData.rootcause.trim().length > 0) || reportingData.chanDoan);
  const isReportFilled = Boolean(finishedData.reportFileName || finishedData.reportUrl || ticket?.document_link);
  const isApproverFilled = Boolean(finishedData.approver);

  // Handlers
  const handleTriggerUpload = () => {
    if (!editing && onEdit) {
      onEdit();
    }
    fileInputRef.current?.click();
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!editing && onEdit) {
      onEdit();
    }

    setIsUploadingReport(true);
    setUploadReportError(null);
    setUploadReportSuccess(null);

    try {
      const result = await uploadFileToStorage(file, "tickets");
      if (result.success && result.attachedFile) {
        onFinishedDataChange({
          reportFileName: file.name,
          reportUrl: result.attachedFile.url,
          reportFileSize: formatFileSize(file.size),
          reportFileId: result.attachedFile.id,
        });
        const providerName = result.attachedFile.provider === "google_drive" ? "Google Drive" : "Hệ thống";
        setUploadReportSuccess(`Đã tải lên tệp "${file.name}" lên ${providerName} thành công!`);
        setTimeout(() => setUploadReportSuccess(null), 5000);
      } else {
        setUploadReportError(result.error || `Tải tệp "${file.name}" lên lưu trữ thất bại.`);
      }
    } catch (err: any) {
      setUploadReportError(`Lỗi kết nối khi tải tệp: ${err.message || String(err)}`);
    } finally {
      setIsUploadingReport(false);
      if (e.target) e.target.value = "";
    }
  };

  const handleTemplateUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCustomTemplateName(file.name);
    onFinishedDataChange({ templateFileName: file.name });
    setTemplateUploadSuccess(true);
    setTimeout(() => setTemplateUploadSuccess(false), 3500);
  };

  const handleDownloadTemplate = () => {
    onPrintReport();
  };

  const currentApprovalStatus = finishedData.approvalStatus || "Chưa gửi duyệt";

  // Segmented progress calculations
  const totalTrackedMins = Math.max(1, responseTimeMins + netMins + calculatedHoldMins);
  const pResponse = Math.max(5, Math.min(60, Math.round((responseTimeMins / totalTrackedMins) * 100)));
  const pHold = calculatedHoldMins > 0 ? Math.max(8, Math.min(40, Math.round((calculatedHoldMins / totalTrackedMins) * 100))) : 0;
  const pWork = Math.max(10, 100 - pResponse - pHold);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#eef4f2] text-slate-800">
      {/* Scrollable content area */}
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4.5 pt-3 pb-2 flex flex-col space-y-2.5">
        {/* ═══════════════════════════════════════════════════════════ */}
        {/* HEADER: TICKET CODE, TITLE, STATUS & METADATA               */}
        {/* ═══════════════════════════════════════════════════════════ */}
        <div className="space-y-1 shrink-0 px-0.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xl sm:text-2xl font-black text-[#0f433f] tracking-tight">
                {ticket?.ticket_id || ticket?.request_code || "INC-20458"}
              </span>
              <span className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">
                {ticket?.title || createData.title || "Lỗi VPN không kết nối được từ chi nhánh Hải Phòng"}
              </span>
            </div>

            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-[#d4ede6] text-[#0f544a] border border-[#aee0d4]">
              <span className="w-2 h-2 rounded-full bg-[#0d9488]" />
              <span>{ttStatus || ticket?.tt_status || "Đang xử lý"}</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-500 font-normal">
            <div>
              <span>Người yêu cầu: </span>
              <strong className="text-slate-900 font-semibold">{ticket?.creator_name || createData.requestCode || "Trần Minh Anh"}</strong>
            </div>
            <div>
              <span>Nhóm xử lý: </span>
              <strong className="text-slate-900 font-semibold">{ticket?.category || createData.category || "Network Ops"}</strong>
            </div>
            <div>
              <span>Người xử lý: </span>
              <strong className="text-slate-900 font-semibold">{ticket?.assigned || getCurrentUser()?.name || "Lê Quốc Bảo"}</strong>
            </div>
            <div>
              <span>Ưu tiên: </span>
              <strong className="text-slate-900 font-semibold">{ticket?.priority || createData.priority || "P2 – Cao"}</strong>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════════════ */}
        {/* 3-COLUMN DASHBOARD (WIDER SUMMARY, STRETCHED TO BOTTOM)    */}
        {/* ═══════════════════════════════════════════════════════════ */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.3fr_1fr_1fr] gap-2.5 sm:gap-3 items-stretch flex-1 min-h-0">
          {/* ─────────────────────────────────────────────────────────── */}
          {/* COLUMN 1: HOÀN THÀNH                                        */}
          {/* ─────────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col justify-between h-full space-y-3">
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-900 tracking-tight">Hoàn thành</h3>

              {/* Row: Start & Resolve Times */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 block">
                    Thời gian bắt đầu <span className="text-red-500">*</span>
                  </label>
                  <DateTimePicker
                    value={effectiveStartTime}
                    onChange={(v) => {
                      onFinishedDataChange({ startTime: v });
                      onCreateDataChange({ startTime: v });
                      onReportingDataChange({ thoiGianTiepNhan: v });
                    }}
                    readOnly={!editing}
                    placeholder="09/21/2026 09:00 AM"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-600 block">
                    Thời gian hoàn thành
                  </label>
                  <DateTimePicker
                    value={effectiveResolveTime}
                    onChange={(v) => {
                      onFinishedDataChange({ resolveTime: v });
                      onCloseTimeChange(v);
                      onReportingDataChange({ thoiGianKetThuc: v });
                    }}
                    readOnly={!editing}
                    placeholder="DD/MM/YYYY HH:mm"
                  />
                </div>
              </div>

              {/* Field: Tóm tắt xử lý */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Tóm tắt xử lý
                </label>
                <div className="relative">
                  <textarea
                    value={finishedData.briefSummary}
                    onChange={(e) => onFinishedDataChange({ briefSummary: e.target.value.slice(0, 1000) })}
                    disabled={!editing}
                    rows={13}
                    className="w-full text-xs leading-relaxed p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#0d9488] focus:ring-1 focus:ring-[#0d9488] resize-none disabled:bg-slate-50/70 disabled:text-slate-700 min-h-[280px]"
                  />
                  <div className="text-[11px] text-slate-400 text-right pr-1 pt-0.5">
                    {(finishedData.briefSummary || "").length}/1000
                  </div>
                </div>
              </div>

              {/* Field: Kết luận / Nguyên nhân gốc */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">
                  Kết luận / Nguyên nhân gốc
                </label>
                <div className="relative">
                  <textarea
                    value={finishedData.rootcause || reportingData.chanDoan || ""}
                    onChange={(e) => {
                      const val = e.target.value.slice(0, 500);
                      onFinishedDataChange({ rootcause: val });
                      onReportingDataChange({ chanDoan: val });
                    }}
                    disabled={!editing}
                    rows={6}
                    className="w-full text-xs leading-relaxed p-2.5 rounded-xl border border-slate-200 bg-white focus:outline-none focus:border-[#0d9488] focus:ring-1 focus:ring-[#0d9488] resize-none disabled:bg-slate-50/70 disabled:text-slate-700"
                  />
                  <div className="text-[11px] text-slate-400 text-right pr-1 pt-0.5">
                    {(finishedData.rootcause || reportingData.chanDoan || "").length}/500
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Status inside Column 1 */}
            <div className="pt-1 flex items-center gap-2 text-xs">
              <span className={`w-2 h-2 rounded-full ${isTimeFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
              <span className={isTimeFilled ? "text-slate-600 font-medium" : "text-slate-400"}>
                {isTimeFilled ? "Các trường bắt buộc đã hoàn tất" : "Vui lòng nhập đủ các trường bắt buộc"}
              </span>
            </div>
          </div>

          {/* ─────────────────────────────────────────────────────────── */}
          {/* COLUMN 2: REPORT                                            */}
          {/* ─────────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col justify-between h-full space-y-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 tracking-tight">Report</h3>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                  <span>{currentApprovalStatus}</span>
                </span>
              </div>

              {/* Template Download & Upload Box */}
              <div className="p-3 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2.5 shadow-2xs">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-bold text-slate-900 truncate" title={customTemplateName}>
                      {customTemplateName}
                    </p>
                    {editing && (
                      <button
                        type="button"
                        onClick={() => templateInputRef.current?.click()}
                        className="text-slate-400 hover:text-teal-700 transition cursor-pointer"
                        title="Tải lên template thay thế (.doc, .docx)"
                      >
                        <Upload size={12} />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">Template báo cáo sự cố · 48 KB</p>
                </div>

                <div className="shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="flex flex-col items-center justify-center px-3.5 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 transition shadow-2xs cursor-pointer group"
                    title="Tải mẫu template về máy"
                  >
                    <Download size={13} className="text-slate-500 mb-0.5 group-hover:text-teal-700 transition" />
                    <span className="text-[10.5px] font-bold">Tải template</span>
                  </button>
                </div>

                {/* Hidden template file input */}
                <input
                  type="file"
                  ref={templateInputRef}
                  onChange={handleTemplateUpload}
                  className="hidden"
                  accept=".doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                />
              </div>

              {templateUploadSuccess && (
                <div className="text-[11px] text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200 flex items-center gap-1.5">
                  <Check size={12} className="text-emerald-600" />
                  <span>Đã cập nhật template mới thành công!</span>
                </div>
              )}

              {/* File Report Upload Box */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 block">
                  File report <span className="text-red-500">*</span>
                </label>

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  className="hidden"
                  accept=".doc,.docx,.pdf,.xls,.xlsx"
                />

                {finishedData.reportFileName || finishedData.reportUrl || ticket?.document_link ? (
                  <div className="p-2.5 bg-white border border-teal-200/80 rounded-xl flex items-center justify-between gap-2 shadow-2xs">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center shrink-0">
                        <FileText size={16} />
                      </div>
                      <div className="min-w-0">
                        {finishedData.reportUrl || ticket?.document_link ? (
                          <a
                            href={finishedData.reportUrl || ticket?.document_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-bold text-teal-700 hover:text-teal-800 hover:underline truncate block flex items-center gap-1"
                            title="Bấm để mở file trên Google Drive"
                          >
                            <span className="truncate">{finishedData.reportFileName || (ticket?.document_link ? "Tài liệu báo cáo sự cố" : "BaoCao_INC-20458.docx")}</span>
                            <ExternalLink size={12} className="shrink-0 text-teal-600" />
                          </a>
                        ) : (
                          <p className="text-xs font-bold text-slate-800 truncate">
                            {finishedData.reportFileName || "BaoCao_INC-20458.docx"}
                          </p>
                        )}
                        <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                          <span>{finishedData.reportFileSize || "Đã tải lên"}</span>
                          <span>•</span>
                          <span className="text-emerald-600 font-medium flex items-center gap-0.5">
                            <HardDrive size={11} /> Google Drive
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleTriggerUpload}
                        disabled={isUploadingReport}
                        className="p-1 text-slate-400 hover:text-teal-600 transition cursor-pointer"
                        title="Tải lại file khác"
                      >
                        <UploadCloud size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!editing && onEdit) onEdit();
                          onFinishedDataChange({ reportFileName: "", reportUrl: "", reportFileSize: "", reportFileId: "" });
                        }}
                        className="p-1 text-slate-400 hover:text-red-500 transition cursor-pointer"
                        title="Xóa file đính kèm"
                      >
                        <X size={15} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isUploadingReport}
                    onClick={handleTriggerUpload}
                    className="w-full py-2.5 px-3 border border-dashed border-slate-300 hover:border-[#0d9488] bg-[#f8fafc] hover:bg-teal-50/30 rounded-xl text-center transition cursor-pointer flex flex-col items-center justify-center gap-1 group"
                  >
                    {isUploadingReport ? (
                      <>
                        <Loader2 size={18} className="text-[#0d9488] animate-spin" />
                        <span className="text-xs font-semibold text-teal-700">Đang đẩy file lên Google Drive...</span>
                        <span className="text-[11px] text-slate-400">Vui lòng chờ trong giây lát</span>
                      </>
                    ) : (
                      <>
                        <UploadCloud size={18} className="text-[#0d9488] group-hover:scale-110 transition-transform" />
                        <span className="text-xs font-semibold text-slate-700 group-hover:text-teal-800">Tải lên file báo cáo sự cố</span>
                        <span className="text-[11px] text-slate-400">Hỗ trợ định dạng .doc, .docx, .pdf, .xlsx (Tự động đẩy lên Google Drive)</span>
                      </>
                    )}
                  </button>
                )}

                {uploadReportError && (
                  <div className="text-[11px] text-red-600 bg-red-50 p-2 rounded-lg border border-red-200 flex items-center gap-1.5">
                    <AlertCircle size={13} className="shrink-0 text-red-500" />
                    <span>{uploadReportError}</span>
                  </div>
                )}
                {uploadReportSuccess && (
                  <div className="text-[11px] text-emerald-700 bg-emerald-50 p-2 rounded-lg border border-emerald-200 flex items-center gap-1.5">
                    <CheckCircle2 size={13} className="shrink-0 text-emerald-600" />
                    <span>{uploadReportSuccess}</span>
                  </div>
                )}
              </div>

              {/* Row: Người duyệt & Trạng thái duyệt */}
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-7 space-y-1">
                  <label className="text-xs font-medium text-slate-600 block">
                    Người duyệt <span className="text-red-500">*</span>
                  </label>
                  <StaffSearchSelect
                    mode="single"
                    size="sm"
                    staffList={nhanSuList}
                    value={finishedData.approver?.split(" – ")[0] || finishedData.approver || ""}
                    onChange={(val) => {
                      if (!editing && onEdit) onEdit();
                      const ns = nhanSuList.find(s => s.ten_nhan_su === val);
                      const formatted = ns ? `${ns.ten_nhan_su} – ${ns.chuc_vu || "Kỹ thuật"}` : (val as string);
                      onFinishedDataChange({ approver: formatted });
                    }}
                    disabled={!editing}
                    placeholder="Chọn người duyệt..."
                  />
                </div>

                <div className="col-span-5 space-y-1">
                  <label className="text-xs font-medium text-slate-600 block">Trạng thái duyệt</label>
                  <div className="h-8.5 px-2.5 rounded-xl bg-slate-100/90 border border-slate-200 flex items-center gap-1.5 text-xs font-medium text-slate-600 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                    <span className="truncate">{currentApprovalStatus}</span>
                  </div>
                </div>
              </div>

              {/* Field: Lý do từ chối */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-600 block">Lý do từ chối</label>
                <textarea
                  value={finishedData.rejectReason || ""}
                  onChange={(e) => onFinishedDataChange({ rejectReason: e.target.value })}
                  disabled={currentApprovalStatus !== "Từ chối" || !editing}
                  rows={2}
                  placeholder="Chỉ hiển thị khi người duyệt từ chối report."
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-[#f9fafb] text-slate-600 placeholder:text-slate-400 resize-none disabled:text-slate-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Checklist bàn giao */}
            <div className="space-y-1.5 pt-0.5">
              <h4 className="text-xs font-bold text-slate-700">Checklist bàn giao</h4>
              <div className="space-y-1 text-xs font-medium">
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${isSummaryFilled && isRootcauseFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
                  <span className={isSummaryFilled && isRootcauseFilled ? "text-slate-700" : "text-slate-400"}>
                    Nội dung xử lý đã cập nhật
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${isReportFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
                  <span className={isReportFilled ? "text-slate-700" : "text-slate-400"}>
                    Đã đính kèm file báo cáo
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${currentApprovalStatus === "Đã phê duyệt" ? "bg-[#0d9488]" : "bg-slate-300"}`} />
                  <span className={currentApprovalStatus === "Đã phê duyệt" ? "text-slate-700" : "text-slate-400"}>
                    {currentApprovalStatus === "Đã phê duyệt" ? "Đã duyệt báo cáo" : "Chờ gửi duyệt"}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ─────────────────────────────────────────────────────────── */}
          {/* COLUMN 3: TỔNG KẾT                                          */}
          {/* ─────────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3.5 sm:p-4 flex flex-col justify-between h-full space-y-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 tracking-tight">Tổng kết</h3>
                <span className="text-xs font-medium text-slate-500">
                  {formatDateOnly(effectiveResolveTime || effectiveStartTime)}
                </span>
              </div>

              {/* Segmented Timeline Progress Bar */}
              <div className="space-y-1">
                <div className="w-full h-2.5 rounded-md overflow-hidden flex bg-slate-100 border border-slate-200/80">
                  <div style={{ width: `${pResponse}%` }} className="bg-slate-400 h-full" title={`Chờ tiếp nhận: ${pResponse}%`} />
                  <div style={{ width: `${pWork}%` }} className="bg-[#0d9488] h-full" title={`Đang xử lý: ${pWork}%`} />
                  {pHold > 0 && (
                    <div
                      style={{
                        width: `${pHold}%`,
                        backgroundImage: "repeating-linear-gradient(45deg, #f59e0b, #f59e0b 4px, #d97706 4px, #d97706 8px)"
                      }}
                      className="h-full"
                      title={`Hold: ${pHold}%`}
                    />
                  )}
                </div>

                {/* Legend */}
                <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium pt-0.5">
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs bg-slate-400" />
                    <span>Chờ tiếp nhận</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-xs bg-[#0d9488]" />
                    <span>Đang xử lý</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <span
                      style={{ backgroundImage: "repeating-linear-gradient(45deg, #f59e0b, #f59e0b 2px, #d97706 2px, #d97706 4px)" }}
                      className="w-2 h-2 rounded-xs"
                    />
                    <span>Hold</span>
                  </span>
                </div>
              </div>

              {/* 4-Milestone Grid (Shows Date & Time) */}
              <div className="bg-[#f8fafc] border border-slate-200 rounded-xl p-2 grid grid-cols-4 gap-1 text-center">
                {/* Milestone 1: Tạo Ticket */}
                <div className="border-r border-slate-200 pr-1">
                  <span className="text-[9.5px] font-bold text-slate-400 block uppercase tracking-tight">TẠO TICKET</span>
                  <span className="text-xs font-bold text-slate-900 block mt-0.5">
                    {formatTimeOnly(ticketCreatedAt, "08:30")}
                  </span>
                </div>

                {/* Milestone 2: Tiếp nhận */}
                <div className="border-r border-slate-200 px-1">
                  <span className="text-[9.5px] font-bold text-slate-400 block uppercase tracking-tight">TIẾP NHẬN</span>
                  <span className="text-xs font-bold text-slate-900 block mt-0.5">
                    {formatTimeOnly(ticketReceivedAt, "08:42")}
                  </span>
                  <span className="text-[9.5px] text-teal-700 font-semibold block">
                    +{getMinutesBetween(ticketCreatedAt, ticketReceivedAt) || 12} phút
                  </span>
                </div>

                {/* Milestone 3: Bắt đầu xử lý */}
                <div className="border-r border-slate-200 px-1">
                  <span className="text-[9.5px] font-bold text-slate-400 block uppercase tracking-tight truncate" title="BẮT ĐẦU XỬ LÝ">
                    BẮT ĐẦU XỬ LÝ
                  </span>
                  <span className="text-xs font-bold text-slate-900 block mt-0.5">
                    {formatTimeOnly(effectiveStartTime, "09:00")}
                  </span>
                  <span className="text-[9.5px] text-teal-700 font-semibold block">
                    +{getMinutesBetween(ticketReceivedAt, effectiveStartTime) || 18} phút
                  </span>
                </div>

                {/* Milestone 4: Hoàn thành */}
                <div className="pl-1">
                  <span className="text-[9.5px] font-bold text-slate-400 block uppercase tracking-tight truncate">HOÀN THÀNH</span>
                  <span className="text-xs font-bold text-slate-900 block mt-0.5">
                    {effectiveResolveTime ? formatTimeOnly(effectiveResolveTime, "—") : "—"}
                  </span>
                  <span className="text-[9.5px] text-slate-500 font-medium block truncate" title={effectiveResolveTime ? `+${formatMinsToShortReadable(totalProcessingMins)}` : "—"}>
                    {effectiveResolveTime ? `+${formatMinsToShortReadable(totalProcessingMins)}` : "—"}
                  </span>
                </div>
              </div>

              {/* Metrics List */}
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                  <div>
                    <p className="font-semibold text-slate-800">Thời gian phản hồi</p>
                    <p className="text-[10.5px] text-slate-400">Tạo ticket → bắt đầu xử lý</p>
                  </div>
                  <span className="font-semibold text-slate-800">{formatMinsToReadableVietnamese(responseTimeMins)}</span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <div>
                    <p className="font-semibold text-slate-800">Tổng thời gian xử lý</p>
                    <p className="text-[10.5px] text-slate-400">Bắt đầu xử lý → hoàn thành</p>
                  </div>
                  <span className="font-semibold text-slate-800">{effectiveResolveTime ? formatMinsToShortReadable(totalProcessingMins) : "—"}</span>
                </div>

                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <div>
                    <p className="font-semibold text-slate-800">Tổng thời gian hold</p>
                    <p className="text-[10.5px] text-slate-400">Số lần hold: {realHoldsList.length}</p>
                  </div>
                  <span className="font-semibold text-slate-800">{formatMinsToShortReadable(calculatedHoldMins)}</span>
                </div>

                {/* Highlight Box: Thời gian xử lý thực */}
                <div className="p-2.5 bg-[#dff3eb] border border-[#aee0d4] rounded-xl flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-[#0d544a]">Thời gian xử lý thực</p>
                    <p className="text-[10.5px] text-slate-500 mt-0.5">Tổng xử lý trừ hold</p>
                  </div>
                  <span className="text-lg font-black text-[#0d544a]">
                    {effectiveResolveTime ? formatMinsToShortReadable(netMins) : "—"}
                  </span>
                </div>

                {/* Tổng vòng đời ticket */}
                <div className="flex items-center justify-between py-1 border-b border-slate-100">
                  <div>
                    <p className="font-semibold text-slate-800">Tổng vòng đời ticket</p>
                    <p className="text-[10.5px] text-slate-400">Tạo ticket → hoàn thành</p>
                  </div>
                  <span className="font-semibold text-slate-800">{effectiveResolveTime ? formatMinsToShortReadable(totalLifecycleMins) : "—"}</span>
                </div>

                {/* SLA Section */}
                <div className="space-y-0.5 py-1 border-b border-slate-100">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-800">{slaLabel}</span>
                    <span className={`font-bold ${effectiveResolveTime ? (isInSla ? "text-teal-700" : "text-rose-600") : "text-slate-500"}`}>
                      {effectiveResolveTime
                        ? (isInSla ? `Đạt SLA · còn ${formatMinsToShortReadable(slaRemainingMins)}` : `Vi phạm SLA · quá ${formatMinsToShortReadable(slaOverdueMins)}`)
                        : "Chưa hoàn thành"}
                    </span>
                  </div>

                  {/* SLA Progress Bar */}
                  <div className="space-y-0.5">
                    <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                      <div
                        style={{ width: `${slaPercentage}%` }}
                        className={`h-full rounded-full ${isInSla ? "bg-[#0d9488]" : "bg-rose-500"}`}
                      />
                    </div>
                    <div className="flex justify-between text-[10px] text-slate-500 font-medium">
                      <span>{formatMinsToShortReadable(netMins)} đã dùng</span>
                      <span>{slaPercentage}%</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Real Hold Breakdown Table from Troubleshoot */}
            <div className="space-y-1 pt-0.5">
              <div className="grid grid-cols-12 text-[10px] font-semibold text-slate-400 pb-0.5">
                <span className="col-span-4">Các lần hold</span>
                <span className="col-span-5">Lý do</span>
                <span className="col-span-3 text-right">Thời lượng</span>
              </div>

              <div className="space-y-0.5 max-h-20 overflow-y-auto">
                {realHoldsList.length > 0 ? (
                  realHoldsList.map((h: any, idx: number) => {
                    const durationStr = h.duration || formatMinsToReadableVietnamese(getMinutesBetween(h.startTime, h.stopTime));
                    const rangeStr = h.timeRange || (h.startTime ? `${formatTimeOnly(h.startTime)} - ${formatTimeOnly(h.stopTime)}` : "—");
                    return (
                      <div key={idx} className="grid grid-cols-12 text-[10.5px] items-center text-slate-700 py-0.5">
                        <span className="col-span-4 text-slate-500 truncate" title={rangeStr}>{rangeStr}</span>
                        <span className="col-span-5 truncate pr-1" title={h.reason}>{h.reason || "Tạm dừng xử lý"}</span>
                        <span className="col-span-3 text-right font-medium text-slate-800">{durationStr}</span>
                      </div>
                    );
                  })
                ) : (
                  <div className="text-[10.5px] text-slate-400 italic py-0.5 text-center">
                    Không có lần hold nào trong Troubleshoot (0 phút)
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* BOTTOM STATUS & ACTION BAR PINNED TO BOTTOM (SÁT LỀ DƯỚI)   */}
      {/* ═══════════════════════════════════════════════════════════ */}
      <div className="shrink-0 px-6 py-3 border-t border-slate-200/90 bg-white flex flex-wrap items-center justify-between gap-3">
        {/* Left Side: Step Completion Pills */}
        <div className="flex items-center gap-3.5 text-xs font-semibold text-slate-600 flex-wrap">
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isTimeFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
            <span>Thời gian</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isSummaryFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
            <span>Tóm tắt</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isRootcauseFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
            <span>Nguyên nhân gốc</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isReportFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
            <span>File report</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${isApproverFilled ? "bg-[#0d9488]" : "bg-slate-300"}`} />
            <span>Người duyệt</span>
          </span>
        </div>

        {/* Right Side: Edit/Save & Confirm Buttons */}
        <div className="flex items-center gap-2">
          {!editing ? (
            <button
              type="button"
              onClick={onEdit}
              className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition cursor-pointer"
            >
              <Edit2 size={13} className="text-slate-500" />
              <span>Edit</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSave}
              disabled={submitting}
              className="flex items-center gap-1.5 px-4 py-2 bg-white border border-slate-200 hover:border-[#0099cc] text-slate-700 rounded-lg text-xs font-semibold shadow-2xs transition cursor-pointer"
            >
              <Save size={13} className="text-[#0099cc]" />
              <span>Save</span>
            </button>
          )}

          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting || isStepDone}
            className={`flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-bold transition shadow-md cursor-pointer disabled:opacity-40 disabled:pointer-events-none
              ${isStepDone
                ? "bg-green-600 text-white border border-green-600 cursor-default"
                : "bg-blue-600 hover:bg-blue-700 text-white border border-blue-600"}`}
          >
            <CheckCircle size={13} />
            <span>{isStepDone ? "Confirmed" : "Confirm"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* FORM 4: Troubleshoot (all state from parent)                */
/* ═══════════════════════════════════════════════════════════ */
interface TroubleshootFormData {
  holdTime: string;
  unholdTime: string;
  holdReason: string;
  runbook: string;
  newUpdate: string;
}

interface TroubleshootFormProps {
  editing: boolean;
  data: TroubleshootFormData;
  onChange: (patch: Partial<TroubleshootFormData>) => void;
  updatesLog: any[];
  ttStatus: string;
  runbookSteps: any[];
  setRunbookSteps: React.Dispatch<React.SetStateAction<any[]>>;
  runbooksList: any[];
  setRunbooksList: (v: any[]) => void;
  activeRunbookName: string;
  setActiveRunbookName: (v: string) => void;
  activeSubTab: "troubleshoot" | "hold" | "runbook";
  setActiveSubTab: (v: "troubleshoot" | "hold" | "runbook") => void;
  onSave: (overrideHolds?: any[]) => Promise<void>;
  onEdit: () => void;
  submitting: boolean;
  holdsList: any[];
  setHoldsList: React.Dispatch<React.SetStateAction<any[]>>;
  nhanSuList?: any[];
  ticket?: any;
  savedTicketId?: string;
  setUpdatesLog?: React.Dispatch<React.SetStateAction<any[]>>;
  setTtStatus?: (v: string) => void;
  createData?: any;
}

const DEFAULT_RUNBOOKS = [
  {
    name: "Standard Troubleshooting Runbook",
    purpose: "Quy trình tiêu chuẩn để gỡ lỗi và khắc phục các sự cố dịch vụ thông thường.",
    steps: [
      { task: "Identify issues", desc: "Thu thập log và thông báo lỗi từ máy chủ", commands: "tail -n 100 /var/log/syslog", duration: "15", runOn: "Server", status: "In progress", notes: "" },
      { task: "Check DB connectivity", desc: "Kiểm tra kết nối và độ trễ database", commands: "ping db.server.local", duration: "10", runOn: "DB Server", status: "", notes: "" },
      { task: "Restart services", desc: "Khởi động lại dịch vụ ứng dụng một cách an toàn", commands: "sudo systemctl restart jpt-app", duration: "5", runOn: "App Server", status: "", notes: "" },
      { task: "Verify resolution", desc: "Kiểm tra trạng thái hoạt động của endpoint", commands: "curl http://localhost:3000/api/health", duration: "10", runOn: "Localhost", status: "", notes: "" }
    ]
  },
  {
    name: "Database Migration & Backup Runbook",
    purpose: "Các bước thực hiện backup dữ liệu và chạy migration an toàn.",
    steps: [
      { task: "Enable maintenance mode", desc: "Chuyển trang web sang chế độ bảo trì", commands: "npm run maintenance:on", duration: "5", runOn: "Web Server", status: "", notes: "" },
      { task: "Backup database", desc: "Xuất dữ liệu schema và dữ liệu hiện tại", commands: "pg_dump -h localhost -U postgres > backup.sql", duration: "20", runOn: "DB Server", status: "", notes: "" },
      { task: "Run migrations", desc: "Thực thi các script cập nhật cấu trúc DB", commands: "npm run db:migrate", duration: "15", runOn: "DB Server", status: "", notes: "" },
      { task: "Verify data", desc: "Kiểm tra tính nhất quán của dữ liệu mới", commands: "SELECT COUNT(*) FROM tickets;", duration: "10", runOn: "DB Server", status: "", notes: "" },
      { task: "Disable maintenance mode", desc: "Mở lại trang web hoạt động bình thường", commands: "npm run maintenance:off", duration: "5", runOn: "Web Server", status: "", notes: "" }
    ]
  }
];

const padSteps = (steps: any[]) => {
  if (steps.length < 10) {
    return [...steps, ...Array.from({ length: 10 - steps.length }).map(() => ({
      task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
    }))];
  }
  return steps;
};

function TroubleshootForm({
  editing, data, onChange, updatesLog, ttStatus,
  runbookSteps, setRunbookSteps,
  runbooksList, setRunbooksList,
  activeRunbookName, setActiveRunbookName,
  activeSubTab, setActiveSubTab,
  onSave, onEdit, submitting,
  holdsList, setHoldsList,
  nhanSuList, ticket,
  savedTicketId, setUpdatesLog,
  setTtStatus, createData,
}: TroubleshootFormProps) {
  const isOnHold = ttStatus === "On Hold";
  const [isFullScreenRunbook, setIsFullScreenRunbook] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newRunbookName, setNewRunbookName] = useState("");
  const [newRunbookPurpose, setNewRunbookPurpose] = useState("");

  const [showRenameForm, setShowRenameForm] = useState(false);
  const [renameName, setRenameName] = useState("");
  const [renamePurpose, setRenamePurpose] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [filterOrder, setFilterOrder] = useState<"asc" | "desc">("desc");
  const [quickInput, setQuickInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  const [editingHoldIdx, setEditingHoldIdx] = useState<number | null>(null);
  const [editingHoldBackup, setEditingHoldBackup] = useState<any | null>(null);

  const currentUser = getCurrentUser();
  const currentUserName = currentUser?.name || currentUser?.email || "Kỹ thuật viên";

  const getInitials = (name: string) => {
    if (!name) return "KT";
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const resolveUpdaterName = (upd: any) => {
    if (upd.updated_by) {
      const match = nhanSuList?.find((ns: any) => ns.id === upd.updated_by || ns.ma_nhan_su === upd.updated_by || ns.ten_nhan_su === upd.updated_by);
      if (match) return match.ten_nhan_su;
      return upd.updated_by;
    }
    if (upd.updater_name) return upd.updater_name;
    if (upd.user_name) return upd.user_name;
    if (upd.creator_name) return upd.creator_name;
    return ticket?.creator_name || "Kỹ thuật viên";
  };

  const handleQuickSend = async () => {
    const text = quickInput.trim();
    if (!text) return;
    const dbId = savedTicketId || ticket?.id || "";
    if (!dbId) {
      alert("Vui lòng Confirm bước đầu tiên hoặc lưu Ticket trước khi cập nhật.");
      return;
    }
    setIsSending(true);
    try {
      const success = await addTicketUpdate(dbId, {
        updates: text,
        ttStatus,
        updated_by: currentUserName,
      });
      if (success) {
        setQuickInput("");
        const freshLogs = await fetchTicketUpdates(dbId);
        setUpdatesLog?.(freshLogs);
        setTimeout(() => {
          chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 100);
      } else {
        alert("Không thể gửi cập nhật. Vui lòng thử lại.");
      }
    } catch (err: any) {
      alert("Lỗi khi gửi cập nhật: " + (err?.message || err));
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleQuickSend();
    }
  };

  const filteredUpdates = [...updatesLog]
    .filter((upd) => {
      if (!searchQuery.trim()) return true;
      const content = (upd.update_content || "").toLowerCase();
      const user = (resolveUpdaterName(upd) || "").toLowerCase();
      const q = searchQuery.toLowerCase();
      return content.includes(q) || user.includes(q);
    })
    .sort((a, b) => {
      const timeA = new Date(a.created_at || 0).getTime();
      const timeB = new Date(b.created_at || 0).getTime();
      return filterOrder === "asc" ? timeA - timeB : timeB - timeA;
    });

  const formatUDTime = (dateStr: string) => {
    if (!dateStr) return "—";
    try {
      const { datePart, timePart } = splitDateTime(dateStr);
      if (datePart && timePart) return `${datePart} ${timePart}`;
      const d = parseServerDate(dateStr, true);
      if (!d) return dateStr;
      const pad = (num: number) => String(num).padStart(2, "0");
      return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    } catch {
      return dateStr;
    }
  };

  const calculateUpdateDuration = (updateTimeStr: string) => {
    if (!updateTimeStr) return "—";
    const updateDate = parseServerDate(updateTimeStr, true);
    if (!updateDate) return "—";

    // Thời gian bắt đầu xử lý ticket (start_time -> request_time -> created_at)
    const baseTimeStr = ticket?.start_time || createData?.startTime || ticket?.request_time || createData?.requestTime || ticket?.created_at;
    if (!baseTimeStr) return "—";
    const startDate = parseServerDate(baseTimeStr);
    if (!startDate) return "—";

    const updateMs = updateDate.getTime();
    const startMs = startDate.getTime();
    const grossMs = updateMs - startMs;
    if (grossMs < 0) return "0m";

    // Tính tổng thời gian tạm dừng (Hold) đã diễn ra trước thời điểm cập nhật này
    let holdMs = 0;
    if (Array.isArray(holdsList) && holdsList.length > 0) {
      const intervals: { start: number; end: number }[] = [];
      holdsList.forEach((h: any) => {
        if (!h || !h.startTime) return;
        const hs = parseServerDate(h.startTime);
        if (!hs) return;
        const s = Math.max(hs.getTime(), startMs);
        const he = h.stopTime ? parseServerDate(h.stopTime) : null;
        const e = Math.min(he ? he.getTime() : updateMs, updateMs);
        if (s < e) {
          intervals.push({ start: s, end: e });
        }
      });

      if (intervals.length > 0) {
        intervals.sort((a, b) => a.start - b.start);
        const merged: { start: number; end: number }[] = [];
        intervals.forEach((interval) => {
          if (merged.length === 0) {
            merged.push({ ...interval });
          } else {
            const last = merged[merged.length - 1];
            if (interval.start <= last.end) {
              last.end = Math.max(last.end, interval.end);
            } else {
              merged.push({ ...interval });
            }
          }
        });
        merged.forEach((i) => (holdMs += (i.end - i.start)));
      }
    }

    // Thời gian xử lý thực của ticket tính tại thời điểm cập nhật (trừ hold)
    const netMs = Math.max(0, grossMs - holdMs);
    const totalMinutes = Math.floor(netMs / 60000);
    const days = Math.floor(totalMinutes / 1440);
    const hours = Math.floor((totalMinutes % 1440) / 60);
    const mins = totalMinutes % 60;

    if (days > 0) {
      if (hours > 0) return `${days}d ${hours}h`;
      return `${days}d`;
    }
    if (hours > 0) {
      if (mins > 0) return `${hours}h ${mins}m`;
      return `${hours}h`;
    }
    return `${mins}m`;
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return "";
      return `${d.getDate()}-${d.getMonth() + 1}-${d.getFullYear()}`;
    } catch {
      return "";
    }
  };

  const handleStepRowChange = (idx: number, field: string, val: string) => {
    setRunbookSteps((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const handleTemplateChange = (nextName: string) => {
    if (!nextName) return;

    // Save current steps to the currently active runbook in the list
    const updatedList = runbooksList.map((r) => {
      if (r.name === activeRunbookName) {
        return { ...r, steps: runbookSteps };
      }
      return r;
    });

    const nextRunbook = updatedList.find((r) => r.name === nextName);
    if (nextRunbook) {
      setRunbooksList(updatedList);
      setActiveRunbookName(nextName);
      setRunbookSteps(padSteps(nextRunbook.steps));
    }
  };

  const handleSaveNewRunbook = () => {
    const trimmedName = newRunbookName.trim();
    if (!trimmedName) {
      alert("Vui lòng nhập tên Runbook");
      return;
    }
    if (runbooksList.some((r) => r.name.toLowerCase() === trimmedName.toLowerCase())) {
      alert("Tên Runbook này đã tồn tại");
      return;
    }

    // Save current steps of active runbook to the list first
    const updatedList = runbooksList.map((r) => {
      if (r.name === activeRunbookName) {
        return { ...r, steps: runbookSteps };
      }
      return r;
    });

    const newRunbook = {
      name: trimmedName,
      purpose: newRunbookPurpose.trim(),
      steps: Array.from({ length: 10 }).map(() => ({
        task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
      }))
    };

    const nextList = [...updatedList, newRunbook];
    setRunbooksList(nextList);
    setActiveRunbookName(trimmedName);
    setRunbookSteps(newRunbook.steps);

    setShowNewForm(false);
    setNewRunbookName("");
    setNewRunbookPurpose("");
  };

  const handleStartRename = () => {
    setRenameName(activeRunbookName);
    const activeRb = runbooksList.find(r => r.name === activeRunbookName);
    setRenamePurpose(activeRb?.purpose || "");
    setShowRenameForm(true);
  };

  const handleSaveRename = () => {
    const trimmedName = renameName.trim();
    if (!trimmedName) {
      alert("Vui lòng nhập tên Runbook");
      return;
    }
    if (trimmedName.toLowerCase() !== activeRunbookName.toLowerCase() &&
      runbooksList.some((r) => r.name.toLowerCase() === trimmedName.toLowerCase())) {
      alert("Tên Runbook này đã tồn tại");
      return;
    }

    const updatedList = runbooksList.map((r) => {
      if (r.name === activeRunbookName) {
        return { ...r, name: trimmedName, purpose: renamePurpose.trim(), steps: runbookSteps };
      }
      return r;
    });

    setRunbooksList(updatedList);
    setActiveRunbookName(trimmedName);
    setShowRenameForm(false);
  };

  const handleDeleteRunbook = () => {
    if (!confirm(`Bạn có chắc chắn muốn xóa runbook "${activeRunbookName}"?`)) {
      return;
    }

    const nextList = runbooksList.filter((r) => r.name !== activeRunbookName);

    if (nextList.length === 0) {
      const defaultName = "Default Runbook";
      const defaultList = [{
        name: defaultName,
        purpose: "Quy trình xử lý mặc định",
        steps: Array.from({ length: 10 }).map(() => ({
          task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
        }))
      }];
      setRunbooksList(defaultList);
      setActiveRunbookName(defaultName);
      setRunbookSteps(defaultList[0].steps);
    } else {
      const nextActive = nextList[0];
      setRunbooksList(nextList);
      setActiveRunbookName(nextActive.name);
      setRunbookSteps(padSteps(nextActive.steps));
    }
  };

  const formatDateWithTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      const pad = (num: number) => String(num).padStart(2, "0");
      return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()}`;
    } catch {
      return dateStr;
    }
  };

  const calculateDuration = (startStr: string, stopStr: string) => {
    if (!startStr) return "—";
    const start = new Date(startStr);
    if (isNaN(start.getTime())) return "—";
    const end = stopStr ? new Date(stopStr) : new Date();
    if (isNaN(end.getTime())) return "—";
    const diffMs = end.getTime() - start.getTime();
    if (diffMs < 0) return "0m";
    const totalMins = Math.floor(diffMs / 60000);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins}m`;
  };

  const calculateTotalDuration = (list: any[]) => {
    // 1. Gather all valid intervals
    const intervals: { start: number; end: number }[] = [];
    list.forEach((h) => {
      if (!h.startTime) return;
      const start = new Date(h.startTime).getTime();
      if (isNaN(start)) return;
      const end = h.stopTime ? new Date(h.stopTime).getTime() : Date.now();
      if (isNaN(end)) return;
      if (start < end) {
        intervals.push({ start, end });
      }
    });

    if (intervals.length === 0) return "0m";

    // 2. Sort intervals by start time
    intervals.sort((a, b) => a.start - b.start);

    // 3. Merge overlapping intervals
    const merged: { start: number; end: number }[] = [];
    intervals.forEach((interval) => {
      if (merged.length === 0) {
        merged.push({ ...interval });
      } else {
        const last = merged[merged.length - 1];
        if (interval.start <= last.end) {
          // Overlap: merge by extending the end time
          last.end = Math.max(last.end, interval.end);
        } else {
          // No overlap: add as a new interval
          merged.push({ ...interval });
        }
      }
    });

    // 4. Calculate sum of non-overlapping durations
    let totalMs = 0;
    merged.forEach((interval) => {
      totalMs += (interval.end - interval.start);
    });

    const totalMins = Math.floor(totalMs / 60000);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    return `${mins}m`;
  };

  const handleHoldRowChange = (idx: number, field: string, val: string) => {
    setHoldsList((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      return next;
    });
  };

  const handleAddHoldRow = () => {
    const tzoffset = new Date().getTimezoneOffset() * 60000;
    const localISOTime = new Date(Date.now() - tzoffset).toISOString().slice(0, 16);
    const newHold = {
      reason: "",
      startTime: localISOTime,
      stopTime: ""
    };
    const next = [...holdsList, newHold];
    setHoldsList(next);
    setEditingHoldIdx(next.length - 1);
    setEditingHoldBackup(null);
    setTtStatus?.("On Hold");
  };

  const handleEditHoldRow = (idx: number) => {
    setEditingHoldIdx(idx);
    setEditingHoldBackup({ ...holdsList[idx] });
  };

  const handleCancelHoldRow = (idx: number) => {
    if (editingHoldBackup) {
      setHoldsList((prev) => {
        const next = [...prev];
        next[idx] = editingHoldBackup;
        return next;
      });
    } else {
      const target = holdsList[idx];
      if (!target?.reason?.trim() && !target?.stopTime) {
        setHoldsList((prev) => prev.filter((_, i) => i !== idx));
      }
    }
    setEditingHoldIdx(null);
    setEditingHoldBackup(null);
  };

  const handleSaveHoldRow = async (idx: number) => {
    setEditingHoldIdx(null);
    setEditingHoldBackup(null);
    await onSave?.(holdsList);
  };

  const handleDeleteHoldRow = async (idx: number) => {
    if (!confirm("Bạn có chắc chắn muốn xóa dòng Hold này?")) return;
    const nextList = holdsList.filter((_, i) => i !== idx);
    setHoldsList(nextList);
    if (editingHoldIdx === idx) {
      setEditingHoldIdx(null);
      setEditingHoldBackup(null);
    } else if (editingHoldIdx !== null && editingHoldIdx > idx) {
      setEditingHoldIdx(editingHoldIdx - 1);
    }
    await onSave?.(nextList);
  };

  return (
    <div className="flex-1 flex flex-col px-6 py-3 space-y-3 overflow-hidden h-full">
      {/* Tabs */}
      <div className="flex border-b border-slate-200 shrink-0 gap-2">
        <button
          type="button"
          onClick={() => setActiveSubTab("troubleshoot")}
          className={`flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-t-lg transition border-t border-x -mb-px cursor-pointer
            ${activeSubTab === "troubleshoot"
              ? "bg-white text-orange-600 border-t-2 border-t-orange-500 border-x-slate-200 border-b-white"
              : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700"}`}
        >
          <Wrench size={14} className={activeSubTab === "troubleshoot" ? "text-orange-500" : "text-slate-400"} />
          Troubleshoot
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("hold")}
          className={`flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-t-lg transition border-t border-x -mb-px cursor-pointer
            ${activeSubTab === "hold"
              ? "bg-white text-amber-600 border-t-2 border-t-amber-500 border-x-slate-200 border-b-white"
              : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700"}`}
        >
          <Pause size={14} className={activeSubTab === "hold" ? "text-amber-500" : "text-slate-400"} />
          Hold (Tạm dừng)
          {holdsList.length > 0 && (
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${activeSubTab === "hold" ? "bg-amber-100 text-amber-700" : "bg-slate-200 text-slate-600"}`}>
              {holdsList.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("runbook")}
          className={`flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-t-lg transition border-t border-x -mb-px cursor-pointer
            ${activeSubTab === "runbook"
              ? "bg-white text-[#0099cc] border-t-2 border-t-[#0099cc] border-x-slate-200 border-b-white"
              : "bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 hover:text-slate-700"}`}
        >
          <ClipboardList size={14} className={activeSubTab === "runbook" ? "text-[#0099cc]" : "text-slate-400"} />
          Runbook
        </button>
      </div>

      {/* Tab Contents */}
      <div className="flex-1 flex flex-col border border-slate-200 rounded-lg bg-white overflow-hidden shadow-sm min-h-0">
        {activeSubTab === "troubleshoot" && (
          <div className="flex-1 flex flex-col p-4 min-h-0 overflow-hidden bg-slate-50/30">
            {/* Updates History (Modern Interactive Chat UI) */}
            <div className="bg-white border border-slate-200 rounded-xl flex-1 flex flex-col min-h-0 shadow-2xs overflow-hidden">
              {/* Chat Top Bar */}
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 bg-slate-50/70 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
                    <MessageSquare size={14} />
                  </div>
                  <span className="text-xs font-bold text-slate-800">Nhật ký xử lý (Log / Chat)</span>
                  <span className="bg-blue-50 text-blue-600 border border-blue-200 text-[10px] font-bold px-2 py-0.2 rounded-full">
                    {updatesLog.length}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {/* Search input */}
                  <div className="relative w-44">
                    <input
                      type="text"
                      placeholder="Tìm kiếm nội dung..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full text-xs pl-3 pr-7 py-1.5 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 bg-white"
                    />
                    <Search size={13} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  </div>
                  {/* Filter button */}
                  <button
                    type="button"
                    onClick={() => setFilterOrder((prev) => (prev === "desc" ? "asc" : "desc"))}
                    className="flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-lg text-xs font-medium transition cursor-pointer"
                    title={filterOrder === "desc" ? "Mới nhất trước" : "Cũ nhất trước"}
                  >
                    <Filter size={12} className="text-slate-400" />
                    <span>{filterOrder === "desc" ? "Mới nhất" : "Cũ nhất"}</span>
                  </button>
                </div>
              </div>

              {/* Updates Table View */}
              <div className="flex-1 overflow-auto bg-white p-3 min-h-[160px]">
                <table className="w-full border-collapse text-xs border border-slate-300">
                  <thead>
                    <tr className="bg-[#bce3f7] text-slate-800">
                      <th className="border border-slate-300 px-3 py-2 text-center font-bold w-48 min-w-[150px]">Name</th>
                      <th className="border border-slate-300 px-3 py-2 text-center font-bold w-48 min-w-[170px]">UD time</th>
                      <th className="border border-slate-300 px-3 py-2 text-center font-bold w-24 min-w-[80px]">Duration</th>
                      <th className="border border-slate-300 px-3 py-2 text-center font-bold">Update</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUpdates.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="border border-slate-300 p-8 text-center text-slate-400 italic">
                          {searchQuery ? "Không tìm thấy kết quả phù hợp" : "Chưa có tiến độ cập nhật nào"}
                        </td>
                      </tr>
                    ) : (
                      filteredUpdates.map((upd, idx) => {
                        const updaterName = resolveUpdaterName(upd);
                        const udTime = formatUDTime(upd.created_at);
                        const duration = calculateUpdateDuration(upd.created_at);

                        return (
                          <tr key={upd.id || idx} className="hover:bg-slate-50 transition-colors">
                            <td className="border border-slate-300 px-3 py-2.5 text-center font-medium text-slate-800">
                              {updaterName}
                            </td>
                            <td className="border border-slate-300 px-3 py-2.5 text-center font-mono text-slate-700">
                              {udTime}
                            </td>
                            <td className="border border-slate-300 px-3 py-2.5 text-center font-semibold text-slate-700">
                              {duration}
                            </td>
                            <td className="border border-slate-300 px-3 py-2.5 text-left text-slate-800 whitespace-pre-wrap break-words">
                              {upd.update_content}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
                <div ref={chatBottomRef} />
              </div>

              {/* Chat Input Bar */}
              <div className="p-3 bg-white border-t border-slate-200 shrink-0 space-y-2">
                {/* Account info strip */}
                <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
                  <div className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                    <span>Account đang cập nhật:</span>
                    <span className="font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200 inline-flex items-center gap-1">
                      <User size={11} className="text-blue-600" />
                      {currentUserName}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 hidden sm:inline">
                    Nhấn <strong>Enter</strong> để gửi nhanh, <strong>Shift + Enter</strong> để xuống dòng
                  </span>
                </div>

                {/* Textarea + Send button */}
                <div className="flex items-end gap-2">
                  <div className="flex-1 relative">
                    <textarea
                      value={quickInput}
                      onChange={(e) => setQuickInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Nhập nội dung cập nhật tiến độ xử lý..."
                      rows={2}
                      className="w-full text-xs p-2.5 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none bg-slate-50/50 hover:bg-white focus:bg-white transition"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isSending || !quickInput.trim()}
                    onClick={handleQuickSend}
                    className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shrink-0 transition shadow-sm cursor-pointer ${isSending || !quickInput.trim()
                      ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed"
                      : "bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/20 hover:shadow-md"
                      }`}
                  >
                    {isSending ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Đang gửi...</span>
                      </>
                    ) : (
                      <>
                        <Send size={14} />
                        <span>Gửi</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Hold Details Table (Dedicated Sub-tab for maximum workspace) */}
        {activeSubTab === "hold" && (
          <div className="flex-1 flex flex-col p-4 space-y-4 min-h-0 overflow-y-auto bg-slate-50/30">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shrink-0 space-y-4 shadow-2xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2 text-sm font-bold text-amber-600">
                  <Pause size={16} className="text-amber-500" />
                  <span>Bảng chi tiết Hold (Tạm dừng)</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-lg shadow-sm">
                    Tổng thời gian tạm dừng: <span className="text-amber-600 font-bold ml-1">{calculateTotalDuration(holdsList)}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddHoldRow}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-sm cursor-pointer"
                    title="Thêm phiên Hold (Tạm dừng) mới"
                  >
                    <Plus size={14} />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg shadow-xs">
                <table className="w-full min-w-[750px] border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      <th className="p-2.5 text-center font-semibold w-12 border-r border-slate-200">STT</th>
                      <th className="p-2.5 text-left font-semibold border-r border-slate-200">Lý do</th>
                      <th className="p-2.5 text-center font-semibold w-56 min-w-[210px] border-r border-slate-200">Start Time</th>
                      <th className="p-2.5 text-center font-semibold w-56 min-w-[210px] border-r border-slate-200">Stop Time</th>
                      <th className="p-2.5 text-center font-semibold w-24 border-r border-slate-200">Duration</th>
                      <th className="p-2.5 text-center font-semibold w-36">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {holdsList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400 italic">
                          Chưa có bản ghi Hold nào. Bấm nút "+ Add" để thêm mới.
                        </td>
                      </tr>
                    ) : (
                      holdsList.map((row, idx) => {
                        const isRowEditing = editingHoldIdx === idx || (editing && editingHoldIdx === null);
                        return (
                          <tr key={idx} className={`border-b border-slate-150 last:border-0 transition-colors ${isRowEditing ? "bg-amber-50/40" : "hover:bg-slate-50"}`}>
                            <td className="p-2.5 text-center font-medium text-slate-500 border-r border-slate-200">{idx + 1}</td>
                            <td className="p-2.5 border-r border-slate-200">
                              {isRowEditing ? (
                                <input
                                  type="text"
                                  value={row.reason}
                                  onChange={(e) => handleHoldRowChange(idx, "reason", e.target.value)}
                                  placeholder="Nhập lý do tạm dừng..."
                                  className="w-full bg-white border border-slate-200 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-amber-500 p-2 rounded-lg focus:border-amber-500"
                                  autoFocus={editingHoldIdx === idx}
                                />
                              ) : (
                                <span className="px-1.5 text-slate-800 block truncate" title={row.reason}>{row.reason || "—"}</span>
                              )}
                            </td>
                            <td className="p-2.5 text-center border-r border-slate-200">
                              {isRowEditing ? (
                                <DateTimePicker
                                  value={row.startTime}
                                  onChange={(v) => handleHoldRowChange(idx, "startTime", v)}
                                  placeholder="Bắt đầu tạm dừng..."
                                  className="min-h-[36px] py-1 px-2.5 text-xs"
                                />
                              ) : (
                                <span className="px-1.5 text-slate-800 font-mono">{row.startTime ? formatDateWithTime(row.startTime) : "—"}</span>
                              )}
                            </td>
                            <td className="p-2.5 text-center border-r border-slate-200">
                              {isRowEditing ? (
                                <div className="flex items-center gap-1.5 justify-center">
                                  <DateTimePicker
                                    value={row.stopTime}
                                    onChange={(v) => handleHoldRowChange(idx, "stopTime", v)}
                                    placeholder="Kết thúc tạm dừng..."
                                    className="min-h-[36px] py-1 px-2.5 text-xs flex-1"
                                  />
                                  {!row.stopTime && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const tzoffset = new Date().getTimezoneOffset() * 60000;
                                        const localISOTime = new Date(Date.now() - tzoffset).toISOString().slice(0, 16);
                                        handleHoldRowChange(idx, "stopTime", localISOTime);
                                      }}
                                      className="px-2 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                                      title="Đặt giờ hiện tại làm Stop Time"
                                    >
                                      Kết thúc
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 justify-center">
                                  <span className={`px-1.5 font-mono ${!row.stopTime && row.startTime ? "text-amber-600 font-semibold" : "text-slate-800"}`}>
                                    {row.stopTime ? formatDateWithTime(row.stopTime) : (row.startTime ? "Đang tạm dừng..." : "—")}
                                  </span>
                                  {!row.stopTime && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const tzoffset = new Date().getTimezoneOffset() * 60000;
                                        const localISOTime = new Date(Date.now() - tzoffset).toISOString().slice(0, 16);
                                        const nextList = [...holdsList];
                                        nextList[idx] = { ...nextList[idx], stopTime: localISOTime };
                                        setHoldsList(nextList);
                                        await onSave?.(nextList);
                                      }}
                                      className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 rounded text-[10px] font-semibold whitespace-nowrap cursor-pointer ml-1"
                                      title="Kết thúc tạm dừng ngay bây giờ và lưu"
                                    >
                                      Kết thúc
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="p-2.5 text-center font-bold text-slate-700 border-r border-slate-200">
                              {calculateDuration(row.startTime, row.stopTime)}
                            </td>
                            <td className="p-2.5 text-center whitespace-nowrap">
                              {isRowEditing ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleSaveHoldRow(idx)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-semibold transition shadow-xs cursor-pointer"
                                    title="Lưu dòng này"
                                  >
                                    <Save size={12} />
                                    <span>Save</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCancelHoldRow(idx)}
                                    className="inline-flex items-center gap-1 px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md text-xs font-medium transition cursor-pointer"
                                    title="Hủy"
                                  >
                                    <X size={12} />
                                    <span>Cancel</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteHoldRow(idx)}
                                    className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-md transition cursor-pointer"
                                    title="Xóa dòng này"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => handleEditHoldRow(idx)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-md text-xs font-semibold transition cursor-pointer"
                                    title="Chỉnh sửa dòng này"
                                  >
                                    <Edit2 size={12} />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteHoldRow(idx)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-md text-xs font-semibold transition cursor-pointer"
                                    title="Xóa dòng này"
                                  >
                                    <Trash2 size={12} />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Runbook Tab */}
        {activeSubTab === "runbook" && (
          <div className="flex-1 p-3 flex flex-col min-h-0 space-y-3">
            {/* Spreadsheet step list */}
            <div className="flex-1 overflow-auto bg-white border border-slate-200 rounded-lg shadow-sm min-h-0">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 p-1.5 text-center font-semibold w-12 bg-[#bce3f7]">Step</th>
                    <th className="border border-slate-300 p-1.5 text-left font-semibold w-1/4 bg-[#bce3f7]">Task</th>
                    <th className="border border-slate-300 p-1.5 text-left font-semibold bg-[#bce3f7]">Descript</th>
                    <th className="border border-slate-300 p-1.5 text-left font-semibold bg-[#bce3f7]">Commands</th>
                    <th className="border border-slate-300 p-1.5 text-center font-semibold w-24 bg-[#bce3f7]">Duration(Minute)</th>
                    <th className="border border-slate-300 p-1.5 text-center font-semibold w-20 bg-[#bce3f7]">run on</th>
                    <th className="border border-slate-300 p-1.5 text-center font-semibold w-24 bg-[#bce3f7]">Status</th>
                    <th className="border border-slate-300 p-1.5 text-left font-semibold bg-[#bce3f7]">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {runbookSteps.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 odd:bg-white even:bg-slate-50/50">
                      <td className="border border-slate-200 p-1 text-center font-medium text-slate-500 bg-slate-50/50">{idx + 1}</td>
                      <td className="border border-slate-200 p-1">
                        {editing ? (
                          <input
                            type="text"
                            value={row.task}
                            onChange={(e) => handleStepRowChange(idx, "task", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.task}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1">
                        {editing ? (
                          <input
                            type="text"
                            value={row.desc}
                            onChange={(e) => handleStepRowChange(idx, "desc", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.desc}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1">
                        {editing ? (
                          <input
                            type="text"
                            value={row.commands}
                            onChange={(e) => handleStepRowChange(idx, "commands", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.commands}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1 text-center">
                        {editing ? (
                          <input
                            type="text"
                            value={row.duration}
                            onChange={(e) => handleStepRowChange(idx, "duration", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-[#0099cc] text-center p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800">{row.duration}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1 text-center">
                        {editing ? (
                          <input
                            type="text"
                            value={row.runOn}
                            onChange={(e) => handleStepRowChange(idx, "runOn", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-[#0099cc] text-center p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800">{row.runOn}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1 text-center">
                        {editing ? (
                          <select
                            value={row.status}
                            onChange={(e) => handleStepRowChange(idx, "status", e.target.value)}
                            className="bg-transparent border-0 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-[#0099cc] w-full text-center p-0"
                          >
                            <option value="">—</option>
                            <option value="In progress">In progress</option>
                            <option value="Completed">Completed</option>
                            <option value="Failed">Failed</option>
                          </select>
                        ) : (
                          <span className={`px-1 rounded-full text-[10px] font-semibold py-0.5
                            ${row.status === "Completed" ? "bg-green-50 text-green-700" : ""}
                            ${row.status === "In progress" ? "bg-amber-50 text-amber-700" : ""}
                            ${row.status === "Failed" ? "bg-red-50 text-red-700" : ""}
                          `}>{row.status}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1">
                        {editing ? (
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) => handleStepRowChange(idx, "notes", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-xs text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.notes}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Runbook Management layout */}
            {!showNewForm && !showRenameForm ? (
              <div className="bg-slate-50/50 p-2.5 rounded-lg border border-slate-200 shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 flex-1">
                    <span className="text-xs font-semibold text-slate-700 w-24 shrink-0">Danh sách Runbook</span>
                    <div className="flex-1 max-w-md">
                      <select
                        value={activeRunbookName}
                        onChange={(e) => handleTemplateChange(e.target.value)}
                        className="w-full border border-[#0099cc] rounded px-3 h-9 text-xs text-slate-700 bg-white focus:outline-none focus:ring-1 focus:ring-[#0099cc]"
                      >
                        <option value="">— Chọn runbook —</option>
                        {runbooksList.map((r) => (
                          <option key={r.name} value={r.name}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 shrink-0">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowNewForm(true)}
                        className="flex items-center justify-center gap-1 px-3 py-1.5 bg-[#0099cc] hover:bg-[#007aa3] text-white rounded text-xs transition font-semibold w-28 cursor-pointer"
                      >
                        + New runbook
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFullScreenRunbook(true)}
                        className="flex items-center justify-center gap-1 px-3 py-1.5 border border-[#0099cc] hover:bg-[#f0faff] text-[#0099cc] bg-white rounded text-xs transition font-semibold w-24 cursor-pointer"
                      >
                        <Maximize2 size={12} /> Fullscreen
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleStartRename}
                        className="flex items-center justify-center gap-1 px-3 py-1 bg-amber-500 hover:bg-amber-600 text-white rounded text-[11px] transition font-semibold w-28 cursor-pointer"
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteRunbook}
                        className="flex items-center justify-center gap-1 px-3 py-1 bg-red-500 hover:bg-red-600 text-white rounded text-[11px] transition font-semibold w-24 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>

                {activeRunbookName && (
                  <div className="text-[11px] text-slate-500 bg-white/60 p-2 rounded border border-slate-100">
                    <span className="font-semibold text-slate-700">Mục đích:</span>{" "}
                    {runbooksList.find((r) => r.name === activeRunbookName)?.purpose || "—"}
                  </div>
                )}
              </div>
            ) : showNewForm ? (
              <div className="bg-slate-50/50 p-2.5 rounded-lg border border-slate-200 shrink-0 space-y-3">
                <h4 className="text-xs font-bold text-[#0099cc]">Tạo Runbook Mới</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">Tên Runbook <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={newRunbookName}
                      onChange={(e) => setNewRunbookName(e.target.value)}
                      placeholder="Nhập tên runbook..."
                      className="w-full border border-slate-200 rounded px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-[#0099cc]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">Purpose (Mục đích)</label>
                    <input
                      type="text"
                      value={newRunbookPurpose}
                      onChange={(e) => setNewRunbookPurpose(e.target.value)}
                      placeholder="Mô tả mục đích..."
                      className="w-full border border-slate-200 rounded px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-[#0099cc]"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowNewForm(false)}
                    className="px-3 py-1.5 border border-slate-300 hover:bg-slate-100 text-slate-600 rounded text-xs transition font-semibold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveNewRunbook}
                    className="px-3 py-1.5 bg-[#0099cc] hover:bg-[#007aa3] text-white rounded text-xs transition font-semibold cursor-pointer"
                  >
                    Lưu Runbook
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-slate-50/50 p-2.5 rounded-lg border border-slate-200 shrink-0 space-y-3">
                <h4 className="text-xs font-bold text-amber-500">Đổi Tên & Mục Đích Runbook</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">Tên Runbook <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={renameName}
                      onChange={(e) => setRenameName(e.target.value)}
                      placeholder="Nhập tên mới..."
                      className="w-full border border-slate-200 rounded px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-600 block">Purpose (Mục đích)</label>
                    <input
                      type="text"
                      value={renamePurpose}
                      onChange={(e) => setRenamePurpose(e.target.value)}
                      placeholder="Nhập mục đích mới..."
                      className="w-full border border-slate-200 rounded px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRenameForm(false)}
                    className="px-3 py-1.5 border border-slate-300 hover:bg-slate-100 text-slate-600 rounded text-xs transition font-semibold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveRename}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded text-xs transition font-semibold cursor-pointer"
                  >
                    Lưu
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full screen runbook overlay */}
      {isFullScreenRunbook && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-6 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Bảng Runbook (Chế độ toàn màn hình)</h3>
                <p className="text-xs text-slate-400 mt-0.5">Xem và chỉnh sửa các bước trong quy trình xử lý</p>
              </div>
              <button
                type="button"
                onClick={() => setIsFullScreenRunbook(false)}
                className="p-2 rounded-lg hover:bg-slate-200 transition text-slate-400 hover:text-slate-600"
              >
                <X size={20} />
              </button>
            </div>
            {/* Table Content */}
            <div className="flex-1 overflow-auto p-6 min-h-0 bg-white">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 p-2 text-center font-semibold w-16 bg-[#bce3f7]">Step</th>
                    <th className="border border-slate-300 p-2 text-left font-semibold w-1/4 bg-[#bce3f7]">Task</th>
                    <th className="border border-slate-300 p-2 text-left font-semibold bg-[#bce3f7]">Descript</th>
                    <th className="border border-slate-300 p-2 text-left font-semibold bg-[#bce3f7]">Commands</th>
                    <th className="border border-slate-300 p-2 text-center font-semibold w-32 bg-[#bce3f7]">Duration(Minute)</th>
                    <th className="border border-slate-300 p-2 text-center font-semibold w-28 bg-[#bce3f7]">run on</th>
                    <th className="border border-slate-300 p-2 text-center font-semibold w-32 bg-[#bce3f7]">Status</th>
                    <th className="border border-slate-300 p-2 text-left font-semibold bg-[#bce3f7]">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {runbookSteps.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50 odd:bg-white even:bg-slate-50/50">
                      <td className="border border-slate-200 p-1.5 text-center font-medium text-slate-500 bg-slate-50/50">{idx + 1}</td>
                      <td className="border border-slate-200 p-1.5">
                        {editing ? (
                          <input
                            type="text"
                            value={row.task}
                            onChange={(e) => handleStepRowChange(idx, "task", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-sm text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.task}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1.5">
                        {editing ? (
                          <input
                            type="text"
                            value={row.desc}
                            onChange={(e) => handleStepRowChange(idx, "desc", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-sm text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.desc}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1.5">
                        {editing ? (
                          <input
                            type="text"
                            value={row.commands}
                            onChange={(e) => handleStepRowChange(idx, "commands", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-sm text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.commands}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1.5 text-center">
                        {editing ? (
                          <input
                            type="text"
                            value={row.duration}
                            onChange={(e) => handleStepRowChange(idx, "duration", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-sm text-slate-800 focus:ring-1 focus:ring-[#0099cc] text-center p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800">{row.duration}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1.5 text-center">
                        {editing ? (
                          <input
                            type="text"
                            value={row.runOn}
                            onChange={(e) => handleStepRowChange(idx, "runOn", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-sm text-slate-800 focus:ring-1 focus:ring-[#0099cc] text-center p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800">{row.runOn}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1.5 text-center">
                        {editing ? (
                          <select
                            value={row.status}
                            onChange={(e) => handleStepRowChange(idx, "status", e.target.value)}
                            className="bg-transparent border-0 outline-none text-sm text-slate-800 focus:ring-1 focus:ring-[#0099cc] w-full text-center p-0"
                          >
                            <option value="">—</option>
                            <option value="In progress">In progress</option>
                            <option value="Completed">Completed</option>
                            <option value="Failed">Failed</option>
                          </select>
                        ) : (
                          <span className={`px-2 rounded-full text-xs font-semibold py-0.5
                            ${row.status === "Completed" ? "bg-green-50 text-green-700" : ""}
                            ${row.status === "In progress" ? "bg-amber-50 text-amber-700" : ""}
                            ${row.status === "Failed" ? "bg-red-50 text-red-700" : ""}
                          `}>{row.status}</span>
                        )}
                      </td>
                      <td className="border border-slate-200 p-1.5">
                        {editing ? (
                          <input
                            type="text"
                            value={row.notes}
                            onChange={(e) => handleStepRowChange(idx, "notes", e.target.value)}
                            className="w-full bg-transparent border-0 outline-none text-sm text-slate-800 focus:ring-1 focus:ring-[#0099cc] p-0.5"
                          />
                        ) : (
                          <span className="px-1 text-slate-800 block truncate">{row.notes}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-3">
              {!editing ? (
                <button
                  type="button"
                  onClick={onEdit}
                  className="flex items-center justify-center gap-1.5 px-5 py-2.5 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-100 transition font-medium cursor-pointer"
                >
                  <Edit2 size={14} /> Edit
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    // Sync current steps in memory to active runbook in list
                    const updatedList = runbooksList.map((r) => {
                      if (r.name === activeRunbookName) {
                        return { ...r, steps: runbookSteps };
                      }
                      return r;
                    });
                    setRunbooksList(updatedList);
                    await onSave();
                  }}
                  disabled={submitting}
                  className="flex items-center justify-center gap-1.5 px-5 py-2.5 bg-white border border-slate-300 hover:border-[#0099cc] text-slate-700 rounded-lg text-sm transition font-medium disabled:opacity-50 cursor-pointer"
                >
                  <Save size={14} className="text-[#0099cc]" />
                  {submitting ? "Saving..." : "Save"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsFullScreenRunbook(false)}
                className="px-5 py-2.5 bg-[#0099cc] hover:bg-[#007aa3] text-white rounded-lg text-sm font-semibold transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


/* ═══════════════════════════════════════════════════════════ */
export interface ReportingFormData {
  benA: string;
  daiDien: string;
  chucVuA: string;
  benB: string;
  nguoiTiepNhan: string;
  chucVuTiepNhan: string;
  nguoiThucHien: string;
  chucVuThucHien: string;
  loaiYeuCau: string;
  heThong: string;
  hinhThuc: string;
  moTaSuCo: string;
  tanSuat: string;
  phamVi: string;
  thoiGianTiepNhan: string;
  thoiGianKetThuc: string;
  ketQuaKiemTra: string;
  chanDoan: string;
  giaiPhap: string;
  ketQuaThucHien: string;
}

function ReportingForm({
  editing,
  data,
  onChange,
  contacts,
  nhanSuList,
}: {
  editing: boolean;
  data: ReportingFormData;
  onChange: (patch: Partial<ReportingFormData>) => void;
  contacts: Contact[];
  nhanSuList: NhanSu[];
}) {
  const handleDaiDienChange = (name: string) => {
    const found = contacts.find(c => c.ho_ten === name);
    onChange({
      daiDien: name,
      chucVuA: found?.chuc_danh || ""
    });
  };

  const handleNguoiTiepNhanChange = (name: string) => {
    const found = nhanSuList.find(n => n.ten_nhan_su === name);
    onChange({
      nguoiTiepNhan: name,
      chucVuTiepNhan: found?.chuc_vu || ""
    });
  };

  const handleNguoiThucHienChange = (name: string) => {
    const found = nhanSuList.find(n => n.ten_nhan_su === name);
    onChange({
      nguoiThucHien: name,
      chucVuThucHien: found?.chuc_vu || ""
    });
  };

  const labelCls = "text-xs font-semibold text-slate-500 block";

  return (
    <div className="flex-1 overflow-y-auto px-8 py-6 space-y-6">
      {/* THÔNG TIN CÁC BÊN */}
      <div className="bg-[#fafeff] p-5 rounded-xl border border-[#b2e5f5] space-y-4">
        <h4 className="text-sm font-bold text-[#0099cc] border-b border-[#e1f5fe] pb-2">Thông tin các bên tham gia</h4>

        <div className="grid grid-cols-2 gap-8">
          {/* BÊN A */}
          <div className="space-y-4">
            <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Bên A (Khách hàng)</h5>

            <div className="space-y-1.5">
              <label className={labelCls}>Khách hàng (Bên A)</label>
              <TealField
                value={data.benA}
                onChange={(v) => onChange({ benA: v })}
                editing={editing}
                placeholder="Tên khách hàng..."
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className={labelCls}>Đại diện</label>
                <TealSelect
                  value={data.daiDien}
                  onChange={handleDaiDienChange}
                  readOnly={!editing}
                  options={contacts.map(c => c.ho_ten)}
                  placeholder="— Chọn người đại diện —"
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelCls}>Chức vụ</label>
                <TealField
                  value={data.chucVuA}
                  onChange={(v) => onChange({ chucVuA: v })}
                  editing={editing}
                  placeholder="Chức vụ..."
                />
              </div>
            </div>
          </div>

          {/* BÊN B */}
          <div className="space-y-4">
            <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Bên B (Đơn vị hỗ trợ)</h5>

            <div className="space-y-1.5">
              <label className={labelCls}>Đơn vị (Bên B)</label>
              <TealField
                value={data.benB}
                onChange={(v) => onChange({ benB: v })}
                editing={editing}
                placeholder="Tên đơn vị..."
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className={labelCls}>Người tiếp nhận</label>
                <TealSelect
                  value={data.nguoiTiepNhan}
                  onChange={handleNguoiTiepNhanChange}
                  readOnly={!editing}
                  options={nhanSuList.map(n => n.ten_nhan_su)}
                  placeholder="— Chọn nhân sự —"
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelCls}>Chức vụ tiếp nhận</label>
                <TealField
                  value={data.chucVuTiepNhan}
                  onChange={(v) => onChange({ chucVuTiepNhan: v })}
                  editing={editing}
                  placeholder="Chức vụ tiếp nhận..."
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className={labelCls}>Người thực hiện</label>
                <TealSelect
                  value={data.nguoiThucHien}
                  onChange={handleNguoiThucHienChange}
                  readOnly={!editing}
                  options={nhanSuList.map(n => n.ten_nhan_su)}
                  placeholder="— Chọn nhân sự —"
                />
              </div>

              <div className="space-y-1.5">
                <label className={labelCls}>Chức vụ thực hiện</label>
                <TealField
                  value={data.chucVuThucHien}
                  onChange={(v) => onChange({ chucVuThucHien: v })}
                  editing={editing}
                  placeholder="Chức vụ thực hiện..."
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* CHI TIẾT SỰ CỐ VÀ YÊU CẦU */}
      <div className="bg-[#fafeff] p-5 rounded-xl border border-[#b2e5f5] space-y-4">
        <h4 className="text-sm font-bold text-[#0099cc] border-b border-[#e1f5fe] pb-2">Thông tin yêu cầu & sự cố</h4>

        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className={labelCls}>Loại yêu cầu</label>
            <TealSelect
              value={data.loaiYeuCau}
              onChange={(v) => onChange({ loaiYeuCau: v })}
              readOnly={!editing}
              options={["HTKT", "Tư Vấn", "Yêu cầu thay đổi"]}
              placeholder="— Chọn loại yêu cầu —"
            />
          </div>

          <div className="space-y-1.5">
            <label className={labelCls}>Hệ thống</label>
            <TealField
              value={data.heThong}
              onChange={(v) => onChange({ heThong: v })}
              editing={editing}
              placeholder="Tên hệ thống..."
            />
          </div>

          <div className="space-y-1.5">
            <label className={labelCls}>Hình thức thực hiện</label>
            <TealSelect
              value={data.hinhThuc}
              onChange={(v) => onChange({ hinhThuc: v })}
              readOnly={!editing}
              options={["Remote", "Onsite"]}
              placeholder="— Chọn hình thức —"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className={labelCls}>Thời gian tiếp nhận</label>
            <TealField
              value={data.thoiGianTiepNhan}
              onChange={(v) => onChange({ thoiGianTiepNhan: v })}
              editing={editing}
              type="datetime-local"
            />
          </div>

          <div className="space-y-1.5">
            <label className={labelCls}>Thời gian kết thúc</label>
            <TealField
              value={data.thoiGianKetThuc}
              onChange={(v) => onChange({ thoiGianKetThuc: v })}
              editing={editing}
              type="datetime-local"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className={labelCls}>Mô tả sự cố</label>
          <TealField
            value={data.moTaSuCo}
            onChange={(v) => onChange({ moTaSuCo: v })}
            editing={editing}
            rows={3}
            placeholder="Mô tả sự cố chi tiết..."
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className={labelCls}>Tần suất lỗi</label>
            <TealField
              value={data.tanSuat}
              onChange={(v) => onChange({ tanSuat: v })}
              editing={editing}
              placeholder="Ví dụ: Thỉnh thoảng, Liên tục, Chỉ xảy ra khi..."
            />
          </div>
          <div className="space-y-1.5">
            <label className={labelCls}>Phạm vi ảnh hưởng</label>
            <TealField
              value={data.phamVi}
              onChange={(v) => onChange({ phamVi: v })}
              editing={editing}
              placeholder="Ví dụ: Một vài tài khoản, Toàn bộ hệ thống..."
            />
          </div>
        </div>
      </div>

      {/* KẾT QUẢ VÀ GIẢI PHÁP */}
      <div className="bg-[#fafeff] p-5 rounded-xl border border-[#b2e5f5] space-y-4">
        <h4 className="text-sm font-bold text-[#0099cc] border-b border-[#e1f5fe] pb-2">Kết quả kiểm tra & Giải pháp xử lý</h4>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className={labelCls}>Kết quả kiểm tra</label>
            <TealField
              value={data.ketQuaKiemTra}
              onChange={(v) => onChange({ ketQuaKiemTra: v })}
              editing={editing}
              rows={3}
              placeholder="Kết quả ghi nhận khi kiểm tra hệ thống..."
            />
          </div>

          <div className="space-y-1.5">
            <label className={labelCls}>Chẩn đoán nguyên nhân</label>
            <TealField
              value={data.chanDoan}
              onChange={(v) => onChange({ chanDoan: v })}
              editing={editing}
              rows={3}
              placeholder="Nguyên nhân gây ra sự cố..."
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className={labelCls}>Giải pháp thực hiện</label>
            <TealField
              value={data.giaiPhap}
              onChange={(v) => onChange({ giaiPhap: v })}
              editing={editing}
              rows={3}
              placeholder="Các bước giải quyết hoặc phương án xử lý..."
            />
          </div>

          <div className="space-y-1.5">
            <label className={labelCls}>Kết quả thực hiện</label>
            <TealField
              value={data.ketQuaThucHien}
              onChange={(v) => onChange({ ketQuaThucHien: v })}
              editing={editing}
              rows={3}
              placeholder="Trạng thái hệ thống sau khi áp dụng giải pháp..."
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* Placeholder for upcoming forms                              */
/* ═══════════════════════════════════════════════════════════ */
function PlaceholderForm({ title }: { title: string }) {
  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="text-center">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
          <FileText size={28} className="text-slate-300" />
        </div>
        <p className="text-lg font-semibold text-slate-400">{title}</p>
        <p className="text-sm text-slate-300 mt-1">Form này sẽ được bổ sung</p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
/* MAIN MODAL — all state lifted here                          */
/* ═══════════════════════════════════════════════════════════ */
export default function TicketFormModal({
  mode, ticket, isOpen, onClose, onSuccess, isPage = false
}: TicketFormModalProps & { isPage?: boolean }) {
  const router = useRouter();
  const handleClose = () => {
    if (isPage) {
      router.push("/tickets");
    } else {
      onClose?.();
    }
  };

  /* Navigation */
  const [currentStep, setCurrentStep] = useState<StepKey>("create");
  const [completedSteps, setCompletedSteps] = useState<Set<StepKey>>(new Set());
  const [savedSteps, setSavedSteps] = useState<Set<StepKey>>(new Set());
  const [editing, setEditing] = useState(mode === "create");
  const [submitting, setSubmitting] = useState(false);
  const [ttStatus, setTtStatus] = useState("In progress");
  const [savedTicketId, setSavedTicketId] = useState<string>("");  // DB id after create
  const [savedTicketCode, setSavedTicketCode] = useState<string>(""); // Display ticket_id (TK-...) after create

  /* Shared customer list */
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);

  /* ── Form 1: Create Ticket data ── */
  const [createData, setCreateData] = useState<CreateFormData>({
    title: "", description: "", ttType: "", category: "", requestTime: "", startTime: "", priority: "",
  });

  /* ── Form 2: Check Contract data ── */
  const [checkData, setCheckData] = useState<CheckFormData>({
    customerId: "", customerName: "", contractId: "", contractNo: "", contractName: "",
    scope: "In scope", saleResp: "", contractStart: "", contractEnd: "", contractStatus: "",
    saleName: "", confirmStatus: "", saleRemark: "",
    healthCheckRound: "",
    projectId: "",
  });

  /* ── Form 3: Arrange Resource data ── */
  const [arrangeData, setArrangeData] = useState<ArrangeFormData>({
    lead: [], supporters: [], following: [],
  });

  /* ── Form 4: Troubleshoot data ── */
  const [troubleshootData, setTroubleshootData] = useState<TroubleshootFormData>({
    holdTime: "", unholdTime: "", holdReason: "", runbook: "", newUpdate: "",
  });
  const [updatesLog, setUpdatesLog] = useState<any[]>([]);
  const [onsite, setOnsite] = useState("");
  const [isFullScreenUpdate, setIsFullScreenUpdate] = useState(false);
  /* Runbook states */
  const [activeSubTab, setActiveSubTab] = useState<"troubleshoot" | "hold" | "runbook">("troubleshoot");
  const [runbooksList, setRunbooksList] = useState<any[]>([]);
  const [activeRunbookName, setActiveRunbookName] = useState<string>("");
  const [runbookSteps, setRunbookSteps] = useState<any[]>(() =>
    Array.from({ length: 10 }).map(() => ({
      task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
    }))
  );

  /* Hold states */
  const [holdsList, setHoldsList] = useState<any[]>([]);

  /* Finished states */
  const [finishedData, setFinishedData] = useState<FinishedFormData>({
    ticketStatus: "Completed",
    startTime: "",
    resolveTime: "",
    briefSummary: "",
    rootcause: "",
    currentStatus: "",
    customerConfirm: "Yes",
    reportUrl: "",
    reportFileName: "",
  });

  /* Closed states */
  const [closeTime, setCloseTime] = useState<string>("");

  /* Reporting states */
  const [reportingData, setReportingData] = useState<ReportingFormData>({
    benA: "",
    daiDien: "",
    chucVuA: "",
    benB: "JPROTECH",
    nguoiTiepNhan: "",
    chucVuTiepNhan: "",
    nguoiThucHien: "",
    chucVuThucHien: "",
    loaiYeuCau: "",
    heThong: "",
    hinhThuc: "",
    moTaSuCo: "",
    tanSuat: "",
    phamVi: "",
    thoiGianTiepNhan: "",
    thoiGianKetThuc: "",
    ketQuaKiemTra: "",
    chanDoan: "",
    giaiPhap: "",
    ketQuaThucHien: "",
  });

  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(false);
  const [nhanSuList, setNhanSuList] = useState<NhanSu[]>([]);
  const [loadingNhanSu, setLoadingNhanSu] = useState(false);

  const getUpdatedRunbookObj = (currentSteps: any[], currentList: any[], activeName: string) => {
    const updatedList = currentList.map(r => {
      if (r.name === activeName) {
        return { ...r, steps: currentSteps };
      }
      return r;
    });
    return {
      runbooks: updatedList,
      activeRunbookName: activeName
    };
  };

  /* ── Initialise on open ── */
  useEffect(() => {
    if (!isOpen && !isPage) return;
    setSavedTicketId("");
    setSavedTicketCode("");
    if (mode === "create") {
      setCurrentStep("create");
      setCompletedSteps(new Set());
      setSavedSteps(new Set());
      setEditing(true);
      setTtStatus("In progress");

      let initialTitle = ticket?.title || "";
      let initialDescription = ticket?.description || "";
      let initialTtType = ticket?.tt_type || "";
      let initialCategory = ticket?.category || "";
      let initialRequestTime = ticket?.request_time ? toDatetimeLocalValue(ticket.request_time) : "";
      let initialStartTime = toDatetimeLocalValue(ticket?.start_time || (ticket as any)?.startTime || new Date());
      let initialPriority = ticket?.priority || "";
      let initialCustomerId = ticket?.customer_id || "";
      let initialCustomerName = ticket?.customer_name || "";
      let initialContractId = ticket?.contract_id || "";
      let initialContractNo = ticket?.contract_no || "";
      let initialContractScope = ticket?.contract_scope || "In scope";
      let initialRemark = ticket?.remark || "";

      let initialRequestCode = (ticket as any)?.request_code || (ticket as any)?.requestCode || "";
      if (!initialRequestCode && ticket) {
        initialRequestCode = getTicketRequestCode(ticket as any);
      }

      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const requestTicketId = params.get("requestTicketId");
        if (requestTicketId) {
          initialRequestCode = requestTicketId.replace(/^TH-/, "CR-");
          initialTitle = params.get("title") || initialTitle;
          initialDescription = params.get("description") || initialDescription;
          initialCustomerId = params.get("customerId") || initialCustomerId;

          const priority = params.get("priority") || "";
          initialPriority = priority === "Critical" ? "L1(Critical)" :
            priority === "High" ? "L2(Major)" :
              priority === "Medium" ? "L3(Minor)" : "L4(Warning)";

          const paramCat = params.get("category");
          if (paramCat) {
            initialCategory = paramCat;
          }

          const paramTtType = params.get("ttType");
          if (paramTtType) {
            initialTtType = paramTtType;
          }

          const paramStartTime = params.get("startTime");
          if (paramStartTime) {
            initialStartTime = toDatetimeLocalValue(paramStartTime);
          }

          const paramRequestTime = params.get("requestTime");
          if (paramRequestTime) {
            initialRequestTime = toDatetimeLocalValue(paramRequestTime);
          }

          initialRemark = `Tạo từ yêu cầu: ${initialRequestCode}`;

          const requestDbId = params.get("requestDbId");
          if (requestDbId) {
            sessionStorage.setItem("jpt_linked_request_db_id", requestDbId);
            sessionStorage.setItem("jpt_linked_customer_id", initialCustomerId);
          }

          // Dynamically load customer details to get name
          import("@/lib/customer-operations").then(async ({ fetchCustomerById }) => {
            if (initialCustomerId) {
              try {
                const cust = await fetchCustomerById(initialCustomerId);
                if (cust) {
                  setCheckData(prev => ({
                    ...prev,
                    customerName: cust.name
                  }));
                }
              } catch (err) {
                console.error(err);
              }
            }
          });
        }
      }

      setCreateData({
        requestCode: initialRequestCode,
        title: initialTitle,
        description: initialDescription,
        ttType: initialTtType,
        category: initialCategory,
        requestTime: initialRequestTime,
        startTime: initialStartTime,
        priority: initialPriority,
      });

      setCheckData({
        customerId: initialCustomerId,
        customerName: initialCustomerName,
        contractId: initialContractId,
        contractNo: initialContractNo,
        contractName: "",
        scope: initialContractScope,
        saleResp: "",
        contractStart: "",
        contractEnd: "",
        contractStatus: (ticket as any)?.contract_status || "",
        saleName: "",
        confirmStatus: "",
        saleRemark: initialRemark,
        healthCheckRound: "",
        projectId: (ticket as any)?.project_id || (ticket as any)?.projectId || "",
      }); setArrangeData({ lead: [], supporters: [], following: [] });
      setTroubleshootData({ holdTime: "", unholdTime: "", holdReason: "", runbook: "", newUpdate: "" });
      setUpdatesLog([]);
      setOnsite("");
      setHoldsList([]);
      setFinishedData({
        ticketStatus: "Completed",
        startTime: initialStartTime,
        resolveTime: "",
        briefSummary: "",
        rootcause: "",
        currentStatus: "",
        customerConfirm: "Yes",
        reportUrl: "",
        reportFileName: "",
      });
      setCloseTime("");
      setReportingData({
        benA: "",
        daiDien: "",
        chucVuA: "",
        benB: "JPROTECH",
        nguoiTiepNhan: "",
        chucVuTiepNhan: "",
        nguoiThucHien: "",
        chucVuThucHien: "",
        loaiYeuCau: "",
        heThong: "",
        hinhThuc: "",
        moTaSuCo: "",
        tanSuat: "",
        phamVi: "",
        thoiGianTiepNhan: initialStartTime,
        thoiGianKetThuc: "",
        ketQuaKiemTra: "",
        chanDoan: "",
        giaiPhap: "",
        ketQuaThucHien: "",
      });
      const defaultName = "Default Runbook";
      const defaultList = [{
        name: defaultName,
        purpose: "Quy trình xử lý mặc định",
        steps: Array.from({ length: 10 }).map(() => ({
          task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
        }))
      }];
      setRunbooksList(defaultList);
      setActiveRunbookName(defaultName);
      setRunbookSteps(defaultList[0].steps);
      setActiveSubTab("troubleshoot");
    } else if (ticket) {
      const step = STATUS_TO_STEP[ticket.tt_status || ""] || "create";
      setCurrentStep(step);
      setEditing(false);
      setTtStatus(ticket.tt_status || "In progress");
      setSavedTicketId(ticket.id || "");
      setSavedTicketCode(ticket.ticket_id || "");

      /* Restore completed and saved steps from the progress serialization */
      let done = new Set<StepKey>();
      let saved = new Set<StepKey>();
      if (ticket.progress) {
        const parsed = parseProgress(ticket.progress, step);
        done = parsed.completed;
        saved = parsed.saved;
      } else {
        /* Fallback for legacy tickets: everything BEFORE the current step is completed */
        const stepIdx = STEPS.findIndex((s) => s.key === step);
        for (let i = 0; i < stepIdx; i++) done.add(STEPS[i].key);
      }
      setCompletedSteps(done);
      setSavedSteps(saved);

      /* Pre-populate Create Ticket form */
      setCreateData({
        requestCode: (ticket as any).request_code || (ticket as any).requestCode || getTicketRequestCode(ticket as any),
        title: ticket.title || "",
        description: ticket.description || "",
        ttType: ticket.tt_type || "",
        category: ticket.category || "",
        requestTime: toDatetimeLocalValue(ticket.request_time || (ticket as any).requestTime || ticket.created_at),
        startTime: toDatetimeLocalValue(ticket.start_time || (ticket as any).startTime),
        priority: ticket.priority || "",
      });
      /* Parse remark (JSON or legacy string) */
      let saleRemark = "";
      let healthCheckRound = "";
      let initialProjectId = (ticket as any)?.project_id || (ticket as any)?.projectId || "";
      let briefSummary = "";
      let rootcause = "";
      let currentStatus = "";
      let customerConfirm = "";
      let reportUrl = ticket.document_link || "";
      let reportObj: any = {};
      let parsedResourceRoles: { lead?: string[]; supporters?: string[] } | null = null;

      if (ticket.remark) {
        try {
          const parsed = JSON.parse(ticket.remark);
          if (parsed && typeof parsed === 'object') {
            saleRemark = parsed.saleRemark || "";
            healthCheckRound = parsed.healthCheckRound || "";
            if (parsed.projectId && !initialProjectId) {
              initialProjectId = parsed.projectId;
            }
            if (parsed.resourceRoles && typeof parsed.resourceRoles === 'object') {
              parsedResourceRoles = parsed.resourceRoles;
            }
            if (parsed.finished) {
              briefSummary = parsed.finished.briefSummary || "";
              rootcause = parsed.finished.rootcause || "";
              currentStatus = parsed.finished.currentStatus || "";
              customerConfirm = parsed.finished.customerConfirm || "";
              if (parsed.finished.reportUrl) reportUrl = parsed.finished.reportUrl;
            }
            if (parsed.report) {
              reportObj = parsed.report;
            }
          } else {
            saleRemark = ticket.remark || "";
          }
        } catch {
          saleRemark = ticket.remark || "";
        }
      }

      /* Fallback to document_link if finished/report data not populated from remark */
      if (!briefSummary && !currentStatus && ticket.document_link) {
        try {
          const parsed = JSON.parse(ticket.document_link);
          if (parsed && typeof parsed === 'object') {
            briefSummary = parsed.briefSummary || "";
            rootcause = parsed.rootcause || "";
            currentStatus = parsed.currentStatus || "";
            customerConfirm = parsed.customerConfirm || "";
            if (parsed.report) {
              reportObj = parsed.report;
            }
          } else {
            reportUrl = ticket.document_link || "";
          }
        } catch {
          reportUrl = ticket.document_link || "";
        }
      }

      if (!rootcause && reportObj?.chanDoan) {
        rootcause = reportObj.chanDoan;
      }

      /* Pre-populate Check Contract form */
      setCheckData({
        customerId: ticket.customer_id || "",
        customerName: ticket.customer_name || "",
        contractId: ticket.contract_id || (ticket.contract_no === "No Contract" ? "no-contract" : ""),
        contractNo: ticket.contract_no || "",
        contractName: "",   // filled when contract loads
        scope: ticket.contract_scope || "In scope",
        saleResp: "",   // filled when contract loads
        contractStart: "",
        contractEnd: "",
        contractStatus: "",
        saleName: "",
        confirmStatus: "",
        saleRemark: saleRemark,
        healthCheckRound: healthCheckRound,
        projectId: initialProjectId,
      });
      /* Pre-populate Arrange Resource form (Người phụ trách, Người hỗ trợ, Người theo dõi) */
      const assignedArr = ticket.assigned ? ticket.assigned.split(",").map((s) => s.trim()).filter(Boolean) : [];
      const followingArr = ticket.following ? ticket.following.split(",").map((s) => s.trim()).filter(Boolean) : [];
      let leadArr: string[] = [];
      let supportersArr: string[] = [];
      if (parsedResourceRoles && (Array.isArray(parsedResourceRoles.lead) || Array.isArray(parsedResourceRoles.supporters))) {
        leadArr = Array.isArray(parsedResourceRoles.lead)
          ? parsedResourceRoles.lead.map((s) => String(s || "").trim()).filter(Boolean)
          : [];
        supportersArr = Array.isArray(parsedResourceRoles.supporters)
          ? parsedResourceRoles.supporters.map((s) => String(s || "").trim()).filter(Boolean)
          : [];
        const known = new Set([...leadArr, ...supportersArr].map((s) => s.toLowerCase()));
        assignedArr.forEach((n) => {
          if (!known.has(n.toLowerCase())) {
            if (leadArr.length === 0) leadArr.push(n);
            else supportersArr.push(n);
            known.add(n.toLowerCase());
          }
        });
      } else if (assignedArr.length > 0) {
        leadArr = [assignedArr[0]];
        supportersArr = assignedArr.slice(1);
      }
      setArrangeData({
        lead: leadArr,
        supporters: supportersArr,
        following: followingArr,
      });

      /* Pre-populate Troubleshoot form */
      let unholdLocal = "";
      if (ticket.unhold_time) {
        try {
          const ud = new Date(ticket.unhold_time);
          if (!isNaN(ud.getTime())) {
            const tzoffset = ud.getTimezoneOffset() * 60000;
            unholdLocal = (new Date(ud.getTime() - tzoffset)).toISOString().slice(0, 16);
          }
        } catch { }
      }

      setTroubleshootData({
        holdTime: ticket.hold_time || "",
        unholdTime: unholdLocal,
        holdReason: ticket.hold_reason || "",
        runbook: ticket.runbook || "",
        newUpdate: "",
      });
      setOnsite(ticket.onsite || "");

      let hList: any[] = [];

      if (ticket.hold_reason) {
        try {
          const parsed = JSON.parse(ticket.hold_reason);
          if (parsed && typeof parsed === 'object' && Array.isArray(parsed.holds)) {
            hList = parsed.holds;
          } else {
            // Text fallback: parsed was plain text
            let legacyStart = "";
            if (ticket.hold_time) {
              try {
                const ud = new Date(ticket.hold_time);
                if (!isNaN(ud.getTime())) {
                  const tzoffset = ud.getTimezoneOffset() * 60000;
                  legacyStart = (new Date(ud.getTime() - tzoffset)).toISOString().slice(0, 16);
                }
              } catch { }
            }
            let legacyStop = "";
            if (ticket.unhold_time) {
              try {
                const ud = new Date(ticket.unhold_time);
                if (!isNaN(ud.getTime())) {
                  const tzoffset = ud.getTimezoneOffset() * 60000;
                  legacyStop = (new Date(ud.getTime() - tzoffset)).toISOString().slice(0, 16);
                }
              } catch { }
            }
            hList = [{
              reason: ticket.hold_reason || "",
              startTime: legacyStart,
              stopTime: legacyStop
            }];
          }
        } catch (e) {
          // If JSON parse fails, it's legacy text
          let legacyStart = "";
          if (ticket.hold_time) {
            try {
              const ud = new Date(ticket.hold_time);
              if (!isNaN(ud.getTime())) {
                const tzoffset = ud.getTimezoneOffset() * 60000;
                legacyStart = (new Date(ud.getTime() - tzoffset)).toISOString().slice(0, 16);
              }
            } catch { }
          }
          let legacyStop = "";
          if (ticket.unhold_time) {
            try {
              const ud = new Date(ticket.unhold_time);
              if (!isNaN(ud.getTime())) {
                const tzoffset = ud.getTimezoneOffset() * 60000;
                legacyStop = (new Date(ud.getTime() - tzoffset)).toISOString().slice(0, 16);
              }
            } catch { }
          }
          hList = [{
            reason: ticket.hold_reason || "",
            startTime: legacyStart,
            stopTime: legacyStop
          }];
        }
      } else {
        // Check legacy columns
        let legacyStart = "";
        if (ticket.hold_time) {
          try {
            const ud = new Date(ticket.hold_time);
            if (!isNaN(ud.getTime())) {
              const tzoffset = ud.getTimezoneOffset() * 60000;
              legacyStart = (new Date(ud.getTime() - tzoffset)).toISOString().slice(0, 16);
            }
          } catch { }
        }
        let legacyStop = "";
        if (ticket.unhold_time) {
          try {
            const ud = new Date(ticket.unhold_time);
            if (!isNaN(ud.getTime())) {
              const tzoffset = ud.getTimezoneOffset() * 60000;
              legacyStop = (new Date(ud.getTime() - tzoffset)).toISOString().slice(0, 16);
            }
          } catch { }
        }
        if (ticket.hold_reason || legacyStart || legacyStop) {
          hList = [{
            reason: ticket.hold_reason || "",
            startTime: legacyStart,
            stopTime: legacyStop
          }];
        }
      }
      setHoldsList(hList);

      let steps = Array.from({ length: 10 }).map(() => ({
        task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
      }));
      let list = [{
        name: "Default Runbook",
        purpose: "Quy trình xử lý mặc định",
        steps: steps
      }];
      let activeName = "Default Runbook";

      if (ticket.runbook) {
        try {
          const parsed = JSON.parse(ticket.runbook);
          if (parsed && typeof parsed === 'object') {
            if (Array.isArray(parsed.runbooks)) {
              list = parsed.runbooks;
              activeName = parsed.activeRunbookName || (list[0]?.name || "Default Runbook");
              const activeRunbook = list.find((r: any) => r.name === activeName) || list[0];
              if (activeRunbook) {
                const loadedSteps = activeRunbook.steps;
                if (loadedSteps.length < 10) {
                  steps = [...loadedSteps, ...Array.from({ length: 10 - loadedSteps.length }).map(() => ({
                    task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
                  }))];
                } else {
                  steps = loadedSteps;
                }
              }
            } else if (Array.isArray(parsed.steps)) {
              // Legacy fallback
              const loadedSteps = parsed.steps;
              if (loadedSteps.length < 10) {
                steps = [...loadedSteps, ...Array.from({ length: 10 - loadedSteps.length }).map(() => ({
                  task: "", desc: "", commands: "", duration: "", runOn: "", status: "", notes: ""
                }))];
              } else {
                steps = loadedSteps;
              }
              list = [{
                name: "Default Runbook",
                purpose: "Quy trình xử lý mặc định",
                steps: steps
              }];
              activeName = "Default Runbook";
            }
          }
        } catch (e) {
          console.error("Failed to parse runbook JSON:", e);
        }
      }

      setRunbooksList(list);
      setActiveRunbookName(activeName);
      setRunbookSteps(steps);
      setActiveSubTab("troubleshoot");

      let resolveLocal = "";
      if (ticket.end_time || ticket.tt_close_time || (ticket as any).resolve_time) {
        try {
          const rd = new Date(ticket.end_time || ticket.tt_close_time || (ticket as any).resolve_time || "");
          if (!isNaN(rd.getTime())) {
            const tzoffset = rd.getTimezoneOffset() * 60000;
            resolveLocal = (new Date(rd.getTime() - tzoffset)).toISOString().slice(0, 16);
          }
        } catch { }
      }

      setFinishedData({
        ticketStatus: ticket.tt_status || "Completed",
        startTime: toDatetimeLocalValue(ticket.start_time || (ticket as any).startTime),
        resolveTime: resolveLocal,
        briefSummary,
        rootcause,
        currentStatus,
        customerConfirm: customerConfirm || "Yes",
        reportUrl,
        reportFileName: "",
      });

      let closeLocal = "";
      if (ticket.tt_close_time || ticket.end_time || (ticket as any).resolve_time) {
        try {
          const cd = new Date(ticket.tt_close_time || ticket.end_time || (ticket as any).resolve_time || "");
          if (!isNaN(cd.getTime())) {
            const tzoffset = cd.getTimezoneOffset() * 60000;
            closeLocal = (new Date(cd.getTime() - tzoffset)).toISOString().slice(0, 16);
          }
        } catch { }
      }
      setCloseTime(closeLocal);

      setReportingData({
        benA: reportObj.benA || ticket.customer_name || "",
        daiDien: reportObj.daiDien || "",
        chucVuA: reportObj.chucVuA || "",
        benB: reportObj.benB || "JPROTECH",
        nguoiTiepNhan: reportObj.nguoiTiepNhan || "",
        chucVuTiepNhan: reportObj.chucVuTiepNhan || "",
        nguoiThucHien: reportObj.nguoiThucHien || "",
        chucVuThucHien: reportObj.chucVuThucHien || "",
        loaiYeuCau: reportObj.loaiYeuCau || (ticket.tt_type === "Consultation" ? "Tư Vấn" : (ticket.tt_type === "Technical support" || ticket.tt_type === "Health-Check") ? "HTKT" : "Yêu cầu thay đổi"),
        heThong: reportObj.heThong || "",
        hinhThuc: reportObj.hinhThuc || (ticket.onsite === "remote" ? "Remote" : ticket.onsite === "onsite" ? "Onsite" : ""),
        moTaSuCo: reportObj.moTaSuCo || ticket.description || "",
        tanSuat: reportObj.tanSuat || "",
        phamVi: reportObj.phamVi || "",
        thoiGianTiepNhan: reportObj.thoiGianTiepNhan || (ticket.start_time ? new Date(ticket.start_time).toISOString().slice(0, 16) : ""),
        thoiGianKetThuc: reportObj.thoiGianKetThuc || resolveLocal,
        ketQuaKiemTra: reportObj.ketQuaKiemTra || "",
        chanDoan: reportObj.chanDoan || "",
        giaiPhap: reportObj.giaiPhap || "",
        ketQuaThucHien: reportObj.ketQuaThucHien || "",
      });

      if (ticket.id) {
        fetchTicketUpdates(ticket.id).then(setUpdatesLog);
      }
    }

    setLoadingCustomers(true);
    fetchCustomers().then(setCustomers).finally(() => setLoadingCustomers(false));
  }, [isOpen, mode, ticket]);

  // Fetch contacts for selected customer whenever customer changes
  useEffect(() => {
    const parentCustomer = customers.find(c => c.id === checkData.customerId);
    if (!parentCustomer?.code) {
      setContacts([]);
      return;
    }
    setLoadingContacts(true);
    fetchContactsByCustomerCode(parentCustomer.code)
      .then(setContacts)
      .finally(() => setLoadingContacts(false));
  }, [checkData.customerId, customers]);

  // Fetch nhan_su list when modal opens
  useEffect(() => {
    if (!isOpen && !isPage) return;
    setLoadingNhanSu(true);
    fetchNhanSu()
      .then(setNhanSuList)
      .finally(() => setLoadingNhanSu(false));
  }, [isOpen, isPage]);

  // Sync auto-fill fields in reportingData if they are empty
  useEffect(() => {
    setReportingData(prev => {
      let updated = false;
      const patch: Partial<ReportingFormData> = {};

      if (!prev.benA && checkData.customerName) {
        patch.benA = checkData.customerName;
        updated = true;
      }
      if (!prev.heThong && checkData.contractName) {
        patch.heThong = checkData.contractName;
        updated = true;
      }
      if (!prev.thoiGianKetThuc && finishedData.resolveTime) {
        patch.thoiGianKetThuc = finishedData.resolveTime;
        updated = true;
      }
      if (!prev.moTaSuCo && createData.description) {
        patch.moTaSuCo = createData.description;
        updated = true;
      }
      if (!prev.thoiGianTiepNhan && createData.startTime) {
        try {
          const sd = new Date(createData.startTime);
          if (!isNaN(sd.getTime())) {
            const tzoffset = sd.getTimezoneOffset() * 60000;
            patch.thoiGianTiepNhan = (new Date(sd.getTime() - tzoffset)).toISOString().slice(0, 16);
            updated = true;
          }
        } catch { }
      }

      if (updated) {
        return { ...prev, ...patch };
      }
      return prev;
    });
  }, [checkData.customerName, checkData.contractName, finishedData.resolveTime, createData.description, createData.startTime]);

  if (!isOpen && !isPage) return null;

  /* ── Step navigation ── */
  const handleStepClick = (key: StepKey) => {
    setCurrentStep(key);
  };

  /* ── EDIT clicked ── */
  const handleEditClick = () => {
    setEditing(true);
    if (currentStep === "troubleshoot") {
      setActiveSubTab("hold");
    }
    setCompletedSteps((prev) => {
      const next = new Set(prev);
      next.delete(currentStep);
      return next;
    });
  };

  /* ── SAVE = Save DB + Keep step pink (saved) ── */
  const handleSave = async (overrideHolds?: any[]) => {
    setSubmitting(true);
    try {
      const dbId = savedTicketId || ticket?.id || "";
      if (!dbId) { alert("Không tìm thấy ticket ID. Vui lòng Confirm bước đầu tiên trước."); return; }

      // Update local states
      const nextSaved = new Set(savedSteps);
      nextSaved.add(currentStep);
      const nextCompleted = new Set(completedSteps);
      nextCompleted.delete(currentStep);

      const progressStr = serializeProgress(nextCompleted, nextSaved);

      if (currentStep === "create") {
        let finalRemark = checkData.saleRemark || "";
        if (createData.requestCode && (!finalRemark || !finalRemark.includes(createData.requestCode))) {
          finalRemark = finalRemark ? `${finalRemark} | [Mã yêu cầu: ${createData.requestCode}]` : `[Mã yêu cầu: ${createData.requestCode}]`;
        }

        const updatePayload: any = {
          request_code: createData.requestCode || null,
          title: createData.title || null,
          description: createData.description || null,
          tt_type: createData.ttType || null,
          category: createData.category || null,
          priority: createData.priority || null,
          tt_status: ttStatus,
          request_time: createData.requestTime || null,
          start_time: createData.startTime || null,
          remark: finalRemark || null,
          progress: progressStr,
          updated_at: new Date().toISOString(),
        };

        const { error } = await safeTicketUpdate(dbId, updatePayload);
        if (error) { alert("Lỗi lưu ticket: " + (error.message || String(error))); return; }

      } else if (currentStep === "check") {
        const { error } = await safeTicketUpdate(dbId, {
          customer_id: checkData.customerId || null,
          customer_name: checkData.customerName || null,
          contract_id: checkData.contractId === "no-contract" ? null : (checkData.contractId || null),
          contract_no: checkData.contractNo || null,
          contract_scope: checkData.scope || null,
          project_id: checkData.projectId || null,
          remark: JSON.stringify({
            saleRemark: checkData.saleRemark || "",
            healthCheckRound: checkData.healthCheckRound || "",
            projectId: checkData.projectId || "",
            resourceRoles: {
              lead: arrangeData.lead,
              supporters: arrangeData.supporters,
            },
            finished: {
              briefSummary: finishedData.briefSummary,
              currentStatus: finishedData.currentStatus,
              customerConfirm: finishedData.customerConfirm
            },
            report: reportingData
          }),
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu contract: " + (error.message || String(error))); return; }

      } else if (currentStep === "arrange") {
        const combinedAssigned = getCombinedAssignedList(arrangeData);
        const { error } = await safeTicketUpdate(dbId, {
          assigned: combinedAssigned.join(", ") || null,
          following: arrangeData.following.join(", ") || null,
          remark: JSON.stringify({
            saleRemark: checkData.saleRemark || "",
            healthCheckRound: checkData.healthCheckRound || "",
            projectId: checkData.projectId || "",
            resourceRoles: {
              lead: arrangeData.lead,
              supporters: arrangeData.supporters,
            },
            finished: finishedData,
            report: reportingData,
          }),
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu arrange resource: " + (error.message || String(error))); return; }

      } else if (currentStep === "troubleshoot") {
        const currentHolds = Array.isArray(overrideHolds) ? overrideHolds : holdsList;
        const runbookObj = getUpdatedRunbookObj(runbookSteps, runbooksList, activeRunbookName);
        const lastHold = currentHolds[currentHolds.length - 1];
        const holdReasonStr = JSON.stringify({ holds: currentHolds });
        const { error } = await safeTicketUpdate(dbId, {
          tt_status: ttStatus,
          hold_time: lastHold?.startTime || null,
          unhold_time: lastHold?.stopTime || null,
          hold_reason: holdReasonStr,
          runbook: JSON.stringify(runbookObj),
          onsite: onsite || null,
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu troubleshoot: " + (error.message || String(error))); return; }

        if (troubleshootData.newUpdate.trim()) {
          const currentUser = getCurrentUser();
          const success = await addTicketUpdate(dbId, {
            updates: troubleshootData.newUpdate.trim(),
            ttStatus,
            updated_by: currentUser?.name || currentUser?.email || "Kỹ thuật viên",
          });
          if (success) {
            setTroubleshootData(prev => ({ ...prev, newUpdate: "" }));
            const logs = await fetchTicketUpdates(dbId);
            setUpdatesLog(logs);
          }
        }

      } else if (currentStep === "completed") {
        const updatePayload: any = {
          tt_status: ttStatus || finishedData.ticketStatus || "Completed",
          start_time: finishedData.startTime || createData.startTime || null,
          end_time: finishedData.resolveTime || null,
          resolve_time: finishedData.resolveTime || null,
          close_time: closeTime || null,
          tt_close_time: closeTime || finishedData.resolveTime || null,
          document_link: finishedData.reportUrl || ticket?.document_link || null,
          remark: JSON.stringify({
            saleRemark: checkData.saleRemark || "",
            healthCheckRound: checkData.healthCheckRound || "",
            projectId: checkData.projectId || "",
            resourceRoles: {
              lead: arrangeData.lead,
              supporters: arrangeData.supporters,
            },
            finished: finishedData,
            report: reportingData
          }),
          progress: progressStr,
          updated_at: new Date().toISOString(),
        };
        const { error } = await safeTicketUpdate(dbId, updatePayload);
        if (error) { alert("Lỗi lưu completed: " + (error.message || String(error))); return; }

      } else {
        // Generic step save
        const { error } = await safeTicketUpdate(dbId, {
          tt_status: ttStatus,
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu step: " + (error.message || String(error))); return; }
      }

      // Đồng bộ trạng thái sang Yêu cầu liên kết (CR-, TH-)
      const targetSyncTicketId = ticket?.ticket_id || savedTicketId || dbId;
      if (targetSyncTicketId) {
        const finalStatus = currentStep === "completed" ? (ttStatus || finishedData.ticketStatus || "Completed") : ttStatus;
        const finalEndTime = currentStep === "completed" ? (closeTime || finishedData.resolveTime) : undefined;
        syncTicketToRequest(targetSyncTicketId, {
          ttStatus: finalStatus,
          endTime: finalEndTime,
          startTime: createData.startTime,
          title: createData.title,
          ttType: createData.ttType,
        }).catch((e) => console.warn("Background syncTicketToRequest in handleSaveOnly failed:", e));
      }

      setSavedSteps(nextSaved);
      setCompletedSteps(nextCompleted);
      setEditing(false);
      onSuccess?.();
    } finally {
      setSubmitting(false);
    }
  };

  /* ── CONFIRM = Validate + Save DB + Mark step green + Advance ── */
  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      const dbId = savedTicketId || ticket?.id || "";

      if (currentStep === "create") {
        /* Validate */
        if (!createData.requestCode || !createData.requestCode.trim()) { alert("Vui lòng chọn hoặc nhập Mã yêu cầu"); return; }
        if (!createData.title.trim()) { alert("Vui lòng nhập Tiêu đề"); return; }
        if (!createData.ttType) { alert("Vui lòng chọn Loại yêu cầu"); return; }
        if (!createData.category) { alert("Vui lòng chọn Danh mục"); return; }
        if (!createData.requestTime || !createData.requestTime.trim()) { alert("Vui lòng chọn Thời gian nhận yêu cầu"); return; }
        if (!createData.priority) { alert("Vui lòng chọn Priority"); return; }
      } else if (currentStep === "arrange") {
        /* Validate */
        if (arrangeData.lead.length === 0) { alert("Vui lòng chọn ít nhất 1 Người phụ trách"); return; }
      }

      const nextCompleted = new Set(completedSteps);
      nextCompleted.add(currentStep);
      const nextSaved = new Set(savedSteps);
      nextSaved.delete(currentStep);

      const progressStr = serializeProgress(nextCompleted, nextSaved);

      if (currentStep === "create") {
        if (mode === "create" && !savedTicketId) {
          /* Create new ticket */
          // Double check request code is not already assigned to another ticket
          const reqCode = (createData.requestCode || "").trim();
          if (reqCode) {
            if (reqCode.toUpperCase().startsWith("TR-")) {
              alert("Hệ thống chỉ cho phép tạo ticket từ mã yêu cầu CR hoặc SR, không hỗ trợ mã TR!");
              setSubmitting(false);
              return;
            }

            const altCode = reqCode.startsWith("CR-")
              ? reqCode.replace(/^CR-/, "TH-")
              : reqCode.startsWith("TH-")
              ? reqCode.replace(/^TH-/, "CR-")
              : reqCode;

            const { data: existingTk } = await supabase
              .from("tickets")
              .select("ticket_id")
              .or(`request_code.eq.${reqCode},request_code.eq.${altCode},document_link.eq.${reqCode},document_link.eq.${altCode},remark.ilike.%${reqCode}%,remark.ilike.%${altCode}%`)
              .ilike("ticket_id", "TK-%")
              .limit(1);

            if (existingTk && existingTk.length > 0) {
              alert(`Mã yêu cầu "${reqCode}" đã được gán cho ticket ${existingTk[0].ticket_id}. Vui lòng chọn mã yêu cầu chưa được gán!`);
              setSubmitting(false);
              return;
            }
          }

          const currentUser = getCurrentUser();
          const res = await createTicket({
            requestCode: createData.requestCode,
            title: createData.title,
            description: createData.description,
            ttType: createData.ttType,
            category: createData.category,
            priority: createData.priority,
            ttStatus,
            requestTime: createData.requestTime ? new Date(createData.requestTime).toISOString() : undefined,
            startTime: createData.startTime,
            progress: progressStr,
            customerId: checkData.customerId || null,
            customerName: checkData.customerName || null,
            contractId: checkData.contractId === "no-contract" ? null : (checkData.contractId || null),
            contractNo: checkData.contractNo || null,
            projectId: checkData.projectId || null,
            creatorName: currentUser?.name || checkData.saleName || undefined,
          });
          if (!res.success) { alert("Lỗi tạo ticket: " + res.error); return; }
          setSavedTicketId(res.dbId || "");
          if (res.ticketId) setSavedTicketCode(res.ticketId);

          if (typeof window !== "undefined") {
            const reqCode = createData.requestCode;
            if (reqCode) {
              const formattedStart = createData.startTime ? (createData.startTime.length === 16 ? `${createData.startTime}:00` : createData.startTime) : undefined;
              syncTicketToRequest(res.ticketId || res.dbId || "", {
                ttStatus: ttStatus || "In progress",
                startTime: formattedStart,
                title: createData.title || undefined,
                ttType: createData.ttType || undefined,
                category: createData.category || undefined,
              }).catch((e) => console.warn("Failed to sync ticket to request:", e));
            }
            sessionStorage.removeItem("jpt_linked_request_db_id");
            sessionStorage.removeItem("jpt_linked_customer_id");
          }
        } else {
          /* Update existing ticket */
          if (!dbId) { alert("Không tìm thấy ticket ID"); return; }
          let finalRemark = checkData.saleRemark || "";
          if (createData.requestCode && (!finalRemark || !finalRemark.includes(createData.requestCode))) {
            finalRemark = finalRemark ? `${finalRemark} | [Mã yêu cầu: ${createData.requestCode}]` : `[Mã yêu cầu: ${createData.requestCode}]`;
          }

          const updatePayload: any = {
            request_code: createData.requestCode || null,
            title: createData.title || null,
            description: createData.description || null,
            tt_type: createData.ttType || null,
            category: createData.category || null,
            priority: createData.priority || null,
            tt_status: ttStatus,
            request_time: createData.requestTime || null,
            start_time: createData.startTime || null,
            remark: finalRemark || null,
            progress: progressStr,
            updated_at: new Date().toISOString(),
          };
          const { error } = await safeTicketUpdate(dbId, updatePayload);
          if (error) { alert("Lỗi cập nhật ticket: " + (error.message || String(error))); return; }

          // Đồng bộ 2 chiều: nếu ticket gắn mã yêu cầu (CR-/TH-), cập nhật sang yêu cầu đó
          const targetReqCode = createData.requestCode;
          if (targetReqCode) {
            const formattedStart = createData.startTime ? (createData.startTime.length === 16 ? `${createData.startTime}:00` : createData.startTime) : undefined;
            syncTicketToRequest(ticket?.ticket_id || dbId, {
              ttStatus: ttStatus || undefined,
              title: createData.title || undefined,
              ttType: createData.ttType || undefined,
              category: createData.category || undefined,
              startTime: formattedStart,
            }).catch((e) => console.warn("Error syncTicketToRequest on info step:", e));
          }
        }

      } else if (currentStep === "check") {
        if (!dbId) { alert("Không tìm thấy ticket ID"); return; }
        const { error } = await safeTicketUpdate(dbId, {
          customer_id: checkData.customerId || null,
          customer_name: checkData.customerName || null,
          contract_id: checkData.contractId === "no-contract" ? null : (checkData.contractId || null),
          contract_no: checkData.contractNo || null,
          contract_scope: checkData.scope || null,
          project_id: checkData.projectId || null,
          remark: JSON.stringify({
            saleRemark: checkData.saleRemark || "",
            healthCheckRound: checkData.healthCheckRound || "",
            projectId: checkData.projectId || "",
            resourceRoles: {
              lead: arrangeData.lead,
              supporters: arrangeData.supporters,
            },
            finished: {
              briefSummary: finishedData.briefSummary,
              currentStatus: finishedData.currentStatus,
              customerConfirm: finishedData.customerConfirm
            },
            report: reportingData
          }),
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu contract: " + (error.message || String(error))); return; }

      } else if (currentStep === "arrange") {
        if (!dbId) { alert("Không tìm thấy ticket ID"); return; }
        const combinedAssigned = getCombinedAssignedList(arrangeData);
        const { error } = await safeTicketUpdate(dbId, {
          assigned: combinedAssigned.join(", ") || null,
          following: arrangeData.following.join(", ") || null,
          remark: JSON.stringify({
            saleRemark: checkData.saleRemark || "",
            healthCheckRound: checkData.healthCheckRound || "",
            projectId: checkData.projectId || "",
            resourceRoles: {
              lead: arrangeData.lead,
              supporters: arrangeData.supporters,
            },
            finished: finishedData,
            report: reportingData,
          }),
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu arrange resource: " + (error.message || String(error))); return; }

      } else if (currentStep === "troubleshoot") {
        if (!dbId) { alert("Không tìm thấy ticket ID"); return; }
        const hasUnstoppedHold = holdsList.some((h) => !h.stopTime || !String(h.stopTime).trim());
        if (hasUnstoppedHold) {
          alert("Không thể hoàn thành bước Troubleshoot vì vẫn còn phiên Hold chưa có Stop Time (chưa kết thúc tạm dừng)! Vui lòng cập nhật Stop Time cho tất cả các phiên Hold trước khi Confirm.");
          return;
        }
        const runbookObj = getUpdatedRunbookObj(runbookSteps, runbooksList, activeRunbookName);
        const lastHold = holdsList[holdsList.length - 1];
        const holdReasonStr = JSON.stringify({ holds: holdsList });
        const { error } = await safeTicketUpdate(dbId, {
          hold_time: lastHold?.startTime || null,
          unhold_time: lastHold?.stopTime || null,
          hold_reason: holdReasonStr,
          runbook: JSON.stringify(runbookObj),
          onsite: onsite || null,
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu troubleshoot: " + (error.message || String(error))); return; }

        if (troubleshootData.newUpdate.trim()) {
          const currentUser = getCurrentUser();
          const success = await addTicketUpdate(dbId, {
            updates: troubleshootData.newUpdate.trim(),
            ttStatus,
            updated_by: currentUser?.name || currentUser?.email || "Kỹ thuật viên",
          });
          if (success) {
            setTroubleshootData(prev => ({ ...prev, newUpdate: "" }));
            const logs = await fetchTicketUpdates(dbId);
            setUpdatesLog(logs);
          }
        }

      } else if (currentStep === "completed") {
        if (!dbId) { alert("Không tìm thấy ticket ID"); return; }
        const updatePayload: any = {
          tt_status: ttStatus || finishedData.ticketStatus || "Completed",
          start_time: finishedData.startTime || createData.startTime || null,
          end_time: finishedData.resolveTime || null,
          resolve_time: finishedData.resolveTime || null,
          close_time: closeTime || null,
          tt_close_time: closeTime || finishedData.resolveTime || null,
          document_link: finishedData.reportUrl || ticket?.document_link || null,
          remark: JSON.stringify({
            saleRemark: checkData.saleRemark || "",
            healthCheckRound: checkData.healthCheckRound || "",
            projectId: checkData.projectId || "",
            resourceRoles: {
              lead: arrangeData.lead,
              supporters: arrangeData.supporters,
            },
            finished: finishedData,
            report: reportingData
          }),
          progress: progressStr,
          updated_at: new Date().toISOString(),
        };
        const { error } = await safeTicketUpdate(dbId, updatePayload);
        if (error) { alert("Lỗi lưu completed: " + (error.message || String(error))); return; }

      } else {
        if (!dbId) { alert("Không tìm thấy ticket ID"); return; }
        const { error } = await safeTicketUpdate(dbId, {
          tt_status: ttStatus,
          progress: progressStr,
          updated_at: new Date().toISOString(),
        });
        if (error) { alert("Lỗi lưu step: " + (error.message || String(error))); return; }
      }

      // Đồng bộ trạng thái và thông tin hoàn thành sang Yêu cầu liên kết (CR-, TH-)
      const targetSyncTicketId = ticket?.ticket_id || savedTicketId || dbId;
      if (targetSyncTicketId) {
        const finalStatus = currentStep === "completed" ? (ttStatus || finishedData.ticketStatus || "Completed") : ttStatus;
        const finalEndTime = currentStep === "completed" ? (closeTime || finishedData.resolveTime) : undefined;
        syncTicketToRequest(targetSyncTicketId, {
          ttStatus: finalStatus,
          endTime: finalEndTime,
          startTime: createData.startTime,
          title: createData.title,
          ttType: createData.ttType,
          category: createData.category,
        }).catch((e) => console.warn("Background syncTicketToRequest failed:", e));
      }

      setCompletedSteps(nextCompleted);
      setSavedSteps(nextSaved);

      // Advance to next step
      const idx = STEPS.findIndex((s) => s.key === currentStep);
      if (idx < STEPS.length - 1) {
        setCurrentStep(STEPS[idx + 1].key);
        setEditing(true);
      } else {
        setEditing(false);
      }
      onSuccess?.();

    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintReport = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Không thể mở cửa sổ in. Vui lòng kiểm tra cài đặt pop-up của trình duyệt.");
      return;
    }

    const formatDate = (isoString: string) => {
      if (!isoString) return "—";
      try {
        const d = new Date(isoString);
        if (isNaN(d.getTime())) return isoString;
        return d.toLocaleString("vi-VN", {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit"
        });
      } catch {
        return isoString;
      }
    };

    const now = new Date();
    const dateStr = `Ngày ${now.getDate()} tháng ${now.getMonth() + 1} năm ${now.getFullYear()}`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>BIÊN BẢN HỖ TRỢ KỸ THUẬT - ${ticket?.ticket_id || ""}</title>
        <meta charset="utf-8" />
        <style>
          body {
            font-family: "Arial", sans-serif;
            color: #0f172a;
            line-height: 1.6;
            padding: 30px;
            max-width: 800px;
            margin: 0 auto;
            font-size: 14px;
          }
          .header-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 20px;
          }
          .header-table td {
            border: none;
            padding: 0;
            vertical-align: top;
          }
          .header-left {
            text-align: center;
            width: 45%;
          }
          .header-right {
            text-align: center;
            width: 55%;
          }
          .org-name {
            font-weight: bold;
            font-size: 14px;
            text-transform: uppercase;
          }
          .national-title {
            font-weight: bold;
            font-size: 13px;
            text-transform: uppercase;
          }
          .national-subtitle {
            font-size: 13px;
            font-weight: bold;
          }
          .divider {
            width: 120px;
            height: 1px;
            background-color: #000;
            margin: 5px auto;
          }
          .doc-title {
            text-align: center;
            font-weight: bold;
            font-size: 20px;
            margin-top: 25px;
            margin-bottom: 5px;
            text-transform: uppercase;
          }
          .doc-subtitle {
            text-align: center;
            font-size: 13px;
            font-style: italic;
            margin-bottom: 30px;
          }
          .section-title {
            font-weight: bold;
            font-size: 14px;
            margin-top: 25px;
            margin-bottom: 10px;
            text-transform: uppercase;
            border-bottom: 1px solid #94a3b8;
            padding-bottom: 3px;
          }
          .info-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 15px;
          }
          .info-table td {
            padding: 6px 4px;
            vertical-align: top;
          }
          .info-label {
            font-weight: bold;
            width: 20%;
          }
          .info-val {
            width: 80%;
          }
          .grid-2 {
            display: flex;
            justify-content: space-between;
            margin-bottom: 10px;
          }
          .grid-col {
            width: 48%;
          }
          .content-block {
            background-color: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 4px;
            padding: 10px 15px;
            white-space: pre-wrap;
            margin-bottom: 15px;
            min-height: 40px;
          }
          .signature-table {
            width: 100%;
            margin-top: 40px;
            border-collapse: collapse;
          }
          .signature-table td {
            text-align: center;
            width: 50%;
            vertical-align: top;
          }
          .signature-title {
            font-weight: bold;
            text-transform: uppercase;
            margin-bottom: 80px;
          }
          @media print {
            body { padding: 10px; }
            .content-block { background-color: transparent; border: 1px solid #cbd5e1; }
            @page { margin: 1.5cm; }
          }
        </style>
      </head>
      <body>
        <table class="header-table">
          <tr>
            <td class="header-left">
              <div class="org-name">${reportingData.benB || "JPROTECH"}</div>
              <div class="divider"></div>
            </td>
            <td class="header-right">
              <div class="national-title">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
              <div class="national-subtitle">Độc lập - Tự do - Hạnh phúc</div>
              <div class="divider"></div>
            </td>
          </tr>
        </table>

        <div class="doc-title">BIÊN BẢN HỖ TRỢ KỸ THUẬT / TƯ VẤN</div>
        <div class="doc-subtitle">Số ticket: ${ticket?.ticket_id || ""} &nbsp;&nbsp;|&nbsp;&nbsp; Thời gian tạo: ${formatDate(ticket?.created_at || "")}</div>

        <div class="section-title">I. Thành phần tham gia</div>
        
        <div class="grid-2">
          <div class="grid-col">
            <div style="font-weight: bold; margin-bottom: 8px; text-transform: uppercase; border-bottom: 1px dashed #cbd5e1; padding-bottom: 2px;">Bên A (Khách hàng)</div>
            <table class="info-table">
              <tr>
                <td class="info-label" style="width: 30%">Khách hàng:</td>
                <td class="info-val" style="width: 70%">${reportingData.benA || "—"}</td>
              </tr>
              <tr>
                <td class="info-label">Đại diện:</td>
                <td class="info-val">${reportingData.daiDien || "—"}</td>
              </tr>
              <tr>
                <td class="info-label">Chức vụ:</td>
                <td class="info-val">${reportingData.chucVuA || "—"}</td>
              </tr>
            </table>
          </div>
          
          <div class="grid-col">
            <div style="font-weight: bold; margin-bottom: 8px; text-transform: uppercase; border-bottom: 1px dashed #cbd5e1; padding-bottom: 2px;">Bên B (Đơn vị hỗ trợ)</div>
            <table class="info-table">
              <tr>
                <td class="info-label" style="width: 30%">Đơn vị:</td>
                <td class="info-val" style="width: 70%">${reportingData.benB || "—"}</td>
              </tr>
              <tr>
                <td class="info-label">Tiếp nhận:</td>
                <td class="info-val">${reportingData.nguoiTiepNhan || "—"} &nbsp;&nbsp;(${reportingData.chucVuTiepNhan || "—"})</td>
              </tr>
              <tr>
                <td class="info-label">Thực hiện:</td>
                <td class="info-val">${reportingData.nguoiThucHien || "—"} &nbsp;&nbsp;(${reportingData.chucVuThucHien || "—"})</td>
              </tr>
            </table>
          </div>
        </div>

        <div class="section-title">II. Nội dung yêu cầu</div>
        <table class="info-table">
          <tr>
            <td class="info-label" style="width: 15%">Loại yêu cầu:</td>
            <td class="info-val" style="width: 35%">${reportingData.loaiYeuCau || "—"}</td>
            <td class="info-label" style="width: 15%">Hệ thống:</td>
            <td class="info-val" style="width: 35%">${reportingData.heThong || "—"}</td>
          </tr>
          <tr>
            <td class="info-label">Hình thức:</td>
            <td class="info-val">${reportingData.hinhThuc || "—"}</td>
            <td class="info-label">Tần suất:</td>
            <td class="info-val">${reportingData.tanSuat || "—"}</td>
          </tr>
          <tr>
            <td class="info-label">Tiếp nhận:</td>
            <td class="info-val">${formatDate(reportingData.thoiGianTiepNhan)}</td>
            <td class="info-label">Kết thúc:</td>
            <td class="info-val">${formatDate(reportingData.thoiGianKetThuc)}</td>
          </tr>
          <tr>
            <td class="info-label">Phạm vi:</td>
            <td class="info-val" colspan="3">${reportingData.phamVi || "—"}</td>
          </tr>
        </table>

        <div style="font-weight: bold; margin-bottom: 5px;">Mô tả chi tiết sự cố:</div>
        <div class="content-block">${reportingData.moTaSuCo || "—"}</div>

        <div class="section-title">III. Kết quả kiểm tra & Giải pháp xử lý</div>
        
        <div style="font-weight: bold; margin-top: 10px; margin-bottom: 5px;">1. Kết quả kiểm tra:</div>
        <div class="content-block">${reportingData.ketQuaKiemTra || "—"}</div>
        
        <div style="font-weight: bold; margin-top: 10px; margin-bottom: 5px;">2. Chẩn đoán nguyên nhân:</div>
        <div class="content-block">${reportingData.chanDoan || "—"}</div>
        
        <div style="font-weight: bold; margin-top: 10px; margin-bottom: 5px;">3. Giải pháp thực hiện:</div>
        <div class="content-block">${reportingData.giaiPhap || "—"}</div>
        
        <div style="font-weight: bold; margin-top: 10px; margin-bottom: 5px;">4. Kết quả thực hiện:</div>
        <div class="content-block">${reportingData.ketQuaThucHien || "—"}</div>

        <table class="signature-table">
          <tr>
            <td colspan="2" style="text-align: right; font-style: italic; padding-bottom: 15px;">
              ${dateStr}
            </td>
          </tr>
          <tr>
            <td>
              <div class="signature-title">Đại diện bên A</div>
              <div style="font-size: 12px; color: #64748b; font-style: italic;">(Ký và ghi rõ họ tên)</div>
            </td>
            <td>
              <div class="signature-title">Đại diện bên B</div>
              <div style="font-size: 12px; color: #64748b; font-style: italic;">(Ký và ghi rõ họ tên)</div>
            </td>
          </tr>
        </table>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const isStepDone = completedSteps.has(currentStep);
  const stepLabel = STEPS.find((s) => s.key === currentStep)?.label || "";
  const headerTicketCode = ticket?.ticket_id || savedTicketCode || "";
  const headerTicketTitle = (createData.title || ticket?.title || "").trim();

  /* Extra buttons for Check Contract */
  // Removed unused checkExtra helper to avoid unused variable warnings.

  const outerContainer = (
    <div
      className={isPage
        ? "bg-white rounded-xl border border-slate-200 flex overflow-hidden w-full h-[calc(100vh-28px)] shadow-xs animate-in fade-in duration-200"
        : "bg-white rounded-2xl shadow-2xl border border-slate-200 flex overflow-hidden"}
      style={isPage ? undefined : { width: "min(1250px, 95vw)", height: "min(800px, 92vh)" }}
    >
      {/* LEFT */}
      <ProcessPanel
        currentStep={currentStep}
        completedSteps={completedSteps}
        savedSteps={savedSteps}
        editing={editing}
        onStepClick={handleStepClick}
        ttStatus={ttStatus}
        setTtStatus={setTtStatus}
        ticketId={ticket?.ticket_id || savedTicketCode || savedTicketId}
        ticketTitle={ticket?.title || createData.title}
        assigned={
          getCombinedAssignedList(arrangeData).length > 0
            ? getCombinedAssignedList(arrangeData).join(", ")
            : (ticket?.assigned || "")
        }
        following={
          arrangeData.following.length > 0
            ? arrangeData.following.join(", ")
            : (ticket?.following || "")
        }
        customerId={checkData.customerId || ticket?.customer_id}
        customerName={checkData.customerName || ticket?.customer_name}
        startTime={createData.startTime || ticket?.start_time}
        description={createData.description || ticket?.description}
      />

      {/* RIGHT */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-8 py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center shadow-xs shrink-0">
              {getHeaderStepIcon(currentStep)}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-bold text-slate-900 leading-tight">{stepLabel}</h2>
              {(headerTicketCode || headerTicketTitle) && (
                <div className="flex items-center gap-2 mt-0.5 min-w-0">
                  {headerTicketCode && (
                    <span className="text-[11px] text-slate-500 font-mono font-semibold shrink-0">
                      {headerTicketCode}
                    </span>
                  )}
                  {headerTicketCode && headerTicketTitle && (
                    <span className="text-slate-300 text-xs shrink-0">—</span>
                  )}
                  {headerTicketTitle && (
                    <span
                      className="text-xs text-slate-700 font-medium truncate"
                      title={headerTicketTitle}
                    >
                      {headerTicketTitle}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
          <button onClick={handleClose} className="p-2 rounded-lg hover:bg-slate-100 transition cursor-pointer shrink-0">
            <X size={20} className="text-slate-400" />
          </button>
        </div>

        {/* Active form */}
        {currentStep === "create" && (
          <CreateTicketForm
            editing={editing}
            data={createData}
            currentTicketId={savedTicketId || ticket?.ticket_id || ticket?.id}
            currentRequestCode={ticket?.request_code || createData.requestCode}
            onChange={(patch) => setCreateData((p) => ({ ...p, ...patch }))}
            onRequestSelect={(req) => {
              if (req?.customerId || req?.customerName) {
                setCheckData((prev) => ({
                  ...prev,
                  customerId: req.customerId || prev.customerId,
                  customerName: req.customerName || prev.customerName,
                }));
              }
            }}
          />
        )}
        {currentStep === "check" && (
          <CheckContractForm
            editing={editing}
            data={checkData}
            onChange={(patch) => setCheckData((p) => ({ ...p, ...patch }))}
            customers={customers}
            loadingCustomers={loadingCustomers}
            ticketType={createData.ttType}
          />
        )}
        {currentStep === "arrange" && (
          <ArrangeResourceForm
            editing={editing}
            data={arrangeData}
            onChange={(patch) => setArrangeData((p) => ({ ...p, ...patch }))}
            nhanSuList={nhanSuList}
          />
        )}
        {currentStep === "troubleshoot" && (
          <TroubleshootForm
            editing={editing}
            data={troubleshootData}
            onChange={(patch) => setTroubleshootData((p) => ({ ...p, ...patch }))}
            updatesLog={updatesLog}
            ttStatus={ttStatus}
            runbookSteps={runbookSteps}
            setRunbookSteps={setRunbookSteps}
            runbooksList={runbooksList}
            setRunbooksList={setRunbooksList}
            activeRunbookName={activeRunbookName}
            setActiveRunbookName={setActiveRunbookName}
            activeSubTab={activeSubTab}
            setActiveSubTab={setActiveSubTab}
            onSave={handleSave}
            onEdit={handleEditClick}
            submitting={submitting}
            holdsList={holdsList}
            setHoldsList={setHoldsList}
            nhanSuList={nhanSuList}
            ticket={ticket}
            savedTicketId={savedTicketId}
            setUpdatesLog={setUpdatesLog}
            setTtStatus={setTtStatus}
            createData={createData}
          />
        )}
        {currentStep === "completed" && (
          <CompletedForm
            editing={editing}
            isStepDone={isStepDone}
            createData={createData}
            onCreateDataChange={(patch) => setCreateData((p) => ({ ...p, ...patch }))}
            finishedData={finishedData}
            onFinishedDataChange={(patch) => setFinishedData((p) => ({ ...p, ...patch }))}
            reportingData={reportingData}
            onReportingDataChange={(patch) => setReportingData((p) => ({ ...p, ...patch }))}
            closeTime={closeTime}
            onCloseTimeChange={setCloseTime}
            holdsList={holdsList}
            contacts={contacts}
            nhanSuList={nhanSuList}
            ticket={ticket || null}
            onPrintReport={handlePrintReport}
            onSave={handleSave}
            onConfirm={handleConfirm}
            submitting={submitting}
            ttStatus={ttStatus}
            setTtStatus={setTtStatus}
            onEdit={handleEditClick}
          />
        )}
        {currentStep !== "create" && currentStep !== "check" && currentStep !== "arrange" && currentStep !== "troubleshoot" && currentStep !== "completed" && (
          <PlaceholderForm title={stepLabel} />
        )}

        {/* Footer (hidden on completed step because CompletedForm renders its own integrated bottom bar) */}
        {currentStep !== "completed" && (
          <FooterBar
            currentStep={currentStep}
            onsite={onsite}
            setOnsite={setOnsite}
            showOnsite={currentStep === "troubleshoot" && activeSubTab !== "runbook"}
            editing={editing}
            isStepDone={isStepDone}
            onEdit={handleEditClick}
            onSave={handleSave}
            onConfirm={handleConfirm}
            submitting={submitting}
            hasUnstoppedHold={currentStep === "troubleshoot" && holdsList.some((h) => !h.stopTime || !String(h.stopTime).trim())}
            extraLeftButtons={
              currentStep === "check" ? (
                <button
                  type="button"
                  className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-semibold transition shadow-2xs cursor-pointer"
                >
                  <Send size={13} className="text-slate-400" />
                  Request sale
                </button>
              ) : (currentStep === "troubleshoot" && activeSubTab === "runbook") ? (
                <button
                  type="button"
                  className="flex items-center gap-1.5 px-4 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 rounded-xl text-xs font-semibold transition shadow-2xs cursor-pointer"
                >
                  <Send size={13} className="text-slate-400" />
                  Request approve
                </button>
              ) : null
            }
            extraRightButtons={
              (currentStep === "troubleshoot" && activeSubTab === "runbook") ? (
                <>
                  <button type="button" className="flex items-center gap-1.5 px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-100 transition font-medium">
                    Import
                  </button>
                  <button type="button" className="flex items-center gap-1.5 px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-100 transition font-medium">
                    Export
                  </button>
                </>
              ) : null
            }
          />
        )}
      </div>

      {/* Full screen update overlay */}
      {isFullScreenUpdate && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-6 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/50">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Cập nhật tiến độ xử lý (Troubleshoot Log)</h3>
                <p className="text-xs text-slate-400 mt-0.5">Xem lịch sử và thêm cập nhật ở chế độ toàn màn hình</p>
              </div>
              <button
                type="button"
                onClick={() => setIsFullScreenUpdate(false)}
                className="p-2 rounded-lg hover:bg-slate-200 transition text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            {/* Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4 flex flex-col min-h-0 bg-slate-50/20">
              {/* History list (Timeline format) */}
              <div className="flex-1 overflow-y-auto bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-2xs min-h-[150px]">
                {updatesLog.length === 0 ? (
                  <div className="text-slate-400 italic text-center py-12 text-sm">Chưa có tiến độ cập nhật nào</div>
                ) : (
                  [...updatesLog]
                    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
                    .map((upd, idx, arr) => {
                      const { datePart, timePart } = splitDateTime(upd.created_at);
                      const updaterName = upd.updated_by || upd.updater_name || upd.user_name || upd.creator_name || ticket?.creator_name || "Kỹ thuật viên";
                      return (
                        <div key={upd.id || idx} className="relative flex gap-4">
                          {/* Left: Date/Time */}
                          <div className="w-24 shrink-0 text-right pr-2">
                            <p className="text-xs font-semibold text-slate-500 font-mono">{datePart}</p>
                            <p className="text-[11px] text-slate-400 font-mono">{timePart}</p>
                          </div>

                          {/* Middle: Timeline Node & Line */}
                          <div className="relative flex flex-col items-center shrink-0">
                            <div className="w-3 h-3 rounded-full bg-blue-500 border-2 border-white shadow-xs z-10 mt-1" />
                            {idx < arr.length - 1 && (
                              <div className="w-0.5 bg-blue-100 absolute top-3.5 bottom-0 left-1/2 -translate-x-1/2" />
                            )}
                          </div>

                          {/* Right: Content */}
                          <div className="flex-1 pb-4 border-b border-slate-100 last:border-0 pl-2">
                            <div className="flex items-start gap-2.5 flex-wrap sm:flex-nowrap">
                              <div className="flex items-center gap-1.5 shrink-0 mt-0.5">
                                <span className="text-blue-500 text-xs font-bold">(updated)</span>
                                {updaterName && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 text-xs font-medium rounded border border-slate-200 shadow-2xs">
                                    <User size={11} className="text-slate-500" />
                                    <span>{updaterName}</span>
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-700 text-sm whitespace-pre-wrap leading-relaxed flex-1">
                                {upd.update_content}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
              {/* Input */}
              <div className="pt-3 border-t border-slate-200 shrink-0 space-y-2">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span>Account cập nhật:</span>
                  <span className="font-semibold text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {getCurrentUser()?.name || getCurrentUser()?.email || "Kỹ thuật viên"}
                  </span>
                </div>
                <textarea
                  value={troubleshootData.newUpdate}
                  onChange={(e) => setTroubleshootData((prev) => ({ ...prev, newUpdate: e.target.value }))}
                  placeholder="Nhập ghi chú / tiến độ xử lý mới..."
                  className="w-full text-sm p-4 border border-slate-200 rounded-xl focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none bg-white shadow-2xs"
                  rows={3}
                />
              </div>
            </div>
            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setTroubleshootData((prev) => ({ ...prev, newUpdate: "" }));
                  setIsFullScreenUpdate(false);
                }}
                className="px-4 py-2 border border-slate-200 hover:bg-slate-100 bg-white rounded-lg text-sm text-slate-700 font-semibold transition cursor-pointer shadow-2xs"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={async () => {
                  const dbId = savedTicketId || ticket?.id || "";
                  if (!dbId) {
                    alert("Không tìm thấy ticket ID. Vui lòng Confirm bước đầu tiên trước.");
                    return;
                  }
                  if (!troubleshootData.newUpdate.trim()) {
                    alert("Vui lòng nhập nội dung cập nhật");
                    return;
                  }
                  const currentUser = getCurrentUser();
                  const success = await addTicketUpdate(dbId, {
                    updates: troubleshootData.newUpdate.trim(),
                    ttStatus,
                    updated_by: currentUser?.name || currentUser?.email || "Kỹ thuật viên",
                  });
                  if (success) {
                    setTroubleshootData((prev) => ({ ...prev, newUpdate: "" }));
                    const logs = await fetchTicketUpdates(dbId);
                    setUpdatesLog(logs);
                  }
                }}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white border border-blue-600 rounded-lg text-sm font-bold transition cursor-pointer shadow-md hover:shadow-lg"
              >
                Update
              </button>

              <button
                type="button"
                onClick={async () => {
                  const dbId = savedTicketId || ticket?.id || "";
                  if (!dbId) {
                    alert("Không tìm thấy ticket ID. Vui lòng Confirm bước đầu tiên trước.");
                    return;
                  }
                  // Save log first if there's text
                  if (troubleshootData.newUpdate.trim()) {
                    const currentUser = getCurrentUser();
                    const success = await addTicketUpdate(dbId, {
                      updates: troubleshootData.newUpdate.trim(),
                      ttStatus,
                      updated_by: currentUser?.name || currentUser?.email || "Kỹ thuật viên",
                    });
                    if (success) {
                      setTroubleshootData((prev) => ({ ...prev, newUpdate: "" }));
                      const logs = await fetchTicketUpdates(dbId);
                      setUpdatesLog(logs);
                    }
                  }
                  // Run global save
                  await handleSave();
                  setIsFullScreenUpdate(false);
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 rounded-lg text-sm font-bold transition cursor-pointer shadow-md hover:shadow-lg"
              >
                Save & Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (isPage) {
    return outerContainer;
  }

  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      {outerContainer}
    </div>
  );
}
