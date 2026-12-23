"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import MainLayout from "@/components/layout/main-layout";
import TicketFormModal from "./ticket-form-modal";
import { fetchTickets, deleteTicket, getTicketRequestCode, getTicketRequestStatus, syncAllTicketRequestStatuses } from "@/lib/ticket-operations";
import { fetchAllAvailableRequests } from "@/components/common/request-search-select";
import { fetchCustomers, Customer } from "@/lib/customer-operations";
import { fetchContracts, Contract } from "@/lib/contract-operations";
import { fetchNhanSu, NhanSu } from "@/lib/nhan-su-operations";
import { getCurrentUser, canDeleteResource, fetchAllUserAvatars, UserSession } from "@/lib/auth-operations";
import { canCreateTicketRole } from "@/lib/permission-matrix";
import CustomerSearchSelect from "@/components/common/customer-search-select";
import ContractSearchSelect from "@/components/common/contract-search-select";
import {
  Plus, Trash2, Search, ChevronDown, Pencil, MoreVertical, X,
  Download, SlidersHorizontal, RotateCcw, Settings, ChevronLeft, ChevronRight,
  Ticket, GripVertical, Layout, Calendar, Building2, User, UserCheck, FileText, Check,
  Lock, Unlock
} from "lucide-react";
import ColumnConfigModal, {
  DEFAULT_COLUMN_ORDER, COLUMN_LABELS, DEFAULT_COL_WIDTHS, SYSTEM_TEMPLATES, ColumnTemplate
} from "./column-config-modal";

/* ─── Dropdown options ─────────────────────────────────────── */
const TT_TYPE_OPTIONS = ["Xử Lý Sự Cố", "Hỗ Trợ Kỹ Thuật", "Tư Vấn Kỹ Thuật", "Bảo Trì", "Triển Khai Dự Án"];
const CONTRACT_SCOPE_OPTIONS = ["In scope", "Out scope", "Presale"];
const CATEGORY_OPTIONS = ["Hardware", "Software", "Network", "Security", "Cloud", "Other"];
const PRIORITY_OPTIONS = ["L1(Critical)", "L2(Major)", "L3(Minor)", "L4(Warning)"];
const TT_STATUS_OPTIONS = ["In progress", "On Hold", "Reporting", "Cancel", "Completed"];
const SLA_STATUS_OPTIONS = ["Under SLA", "Going to breach SLA", "Failure SLA"];

/* ─── Types ────────────────────────────────────────────────── */
interface Ticket {
  id: string;
  ticket_id: string;
  title: string;
  description?: string;
  customer_id?: string;
  customer_name?: string;
  customer_short?: string;
  customer_code?: string;
  contract_no?: string;
  contract_id?: string;
  project_id?: string;
  request_code?: string;
  request_id?: string;
  request_status?: string;
  tt_type?: string;
  contract_scope?: string;
  category?: string;
  priority?: string;
  creator_id?: string;
  creator_name?: string;
  created_at?: string;
  created_time?: string;
  request_time?: string;
  start_time?: string;
  startTime?: string;
  resolve_time?: string;
  resolveTime?: string;
  event_time?: string;
  end_time?: string;
  endTime?: string;
  close_time?: string;
  tt_close_time?: string;
  duration?: string;
  assigned?: string;
  following?: string;
  tt_status?: string;
  progress?: string;
  hold_time?: string;
  holdTime?: string;
  unhold_time?: string;
  paused_time?: string;
  resumed_time?: string;
  pause_duration?: string;
  work_duration?: string;
  hold_reason?: string;
  sla_time?: string;
  sla_status?: string;
  remark?: string;
  updated_at?: string;
}

interface Filters {
  tt_type: string[];
  contract_scope: string[];
  category: string[];
  priority: string[];
  tt_status: string[];
  sla_status: string[];
  customer: string;
  contract: string;
  creator: string[];
  createdAtFrom: string;
  createdAtTo: string;
  closedAtFrom: string;
  closedAtTo: string;
}

/* ─── Dropdown component (Multi-Choice) ─────────────────────── */
function FilterDropdown({
  label,
  options,
  value,
  onChange,
  counts,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange: (v: string[]) => void;
  counts?: Record<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const toggleOption = (opt: string) => {
    if (value.includes(opt)) {
      onChange(value.filter((v) => v !== opt));
    } else {
      onChange([...value, opt]);
    }
  };

  const selectAll = () => {
    onChange([...options]);
  };

  const clearAll = () => {
    onChange([]);
  };

  const isAllSelected = options.length > 0 && options.every((opt) => value.includes(opt));
  const isSelected = value.length > 0;

  return (
    <div ref={ref} className="relative w-full">
      <div
        onClick={() => setOpen((o) => !o)}
        className={`w-full h-[44px] px-3 rounded-xl border text-left flex items-center justify-between transition shadow-2xs cursor-pointer select-none ${
          isSelected
            ? "border-teal-500 bg-teal-50/20 text-teal-800"
            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
        }`}
      >
        <div className="flex flex-col min-w-0 pr-1 flex-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider leading-tight truncate">
            {label}
          </span>
          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
            {value.length === 0 ? (
              <span className="text-xs sm:text-sm font-normal text-slate-600 truncate">Tất cả</span>
            ) : value.length === 1 ? (
              <span className="text-xs sm:text-sm font-medium text-teal-800 truncate">{value[0]}</span>
            ) : (
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-xs sm:text-sm font-medium text-teal-800 truncate">{value[0]}</span>
                <span className="shrink-0 px-1.5 py-0.2 rounded-full text-[10px] font-semibold bg-teal-600 text-white">
                  +{value.length - 1}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isSelected && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                clearAll();
              }}
              title="Bỏ chọn tất cả"
              className="p-1 rounded-md text-slate-400 hover:text-red-500 hover:bg-red-50 transition cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
          <ChevronDown
            size={13}
            className={`text-slate-400 transition-transform ${open ? "rotate-180 text-teal-600" : ""}`}
          />
        </div>
      </div>

      {open && (
        <div className="absolute top-full left-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-xl py-2 min-w-[200px] max-w-[280px] w-full animate-in fade-in slide-in-from-top-1 duration-150">
          {/* Quick actions: Chọn tất cả / Bỏ chọn */}
          <div className="flex items-center justify-between px-3 pb-2 border-b border-slate-100 text-[11px]">
            <button
              type="button"
              onClick={selectAll}
              disabled={isAllSelected}
              className={`font-medium transition cursor-pointer ${
                isAllSelected
                  ? "text-slate-300 cursor-not-allowed"
                  : "text-teal-600 hover:text-teal-700 hover:underline"
              }`}
            >
              Chọn tất cả
            </button>
            <button
              type="button"
              onClick={clearAll}
              disabled={!isSelected}
              className={`font-medium transition cursor-pointer ${
                !isSelected
                  ? "text-slate-300 cursor-not-allowed"
                  : "text-red-600 hover:text-red-700 hover:underline"
              }`}
            >
              Bỏ chọn ({value.length})
            </button>
          </div>

          {/* Options with checkboxes */}
          <div className="max-h-60 overflow-y-auto custom-scrollbar py-1">
            {options.map((opt) => {
              const checked = value.includes(opt);
              const count = counts ? counts[opt] : undefined;
              return (
                <div
                  key={opt}
                  onClick={() => toggleOption(opt)}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-xs sm:text-sm hover:bg-slate-50 transition cursor-pointer select-none ${
                    checked ? "bg-teal-50/60 text-teal-900 font-medium" : "text-slate-700"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0 pr-2">
                    <div
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition ${
                        checked
                          ? "bg-teal-600 border-teal-600 text-white"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {checked && <Check size={11} strokeWidth={3} />}
                    </div>
                    <span className="truncate">{opt}</span>
                  </div>
                  {count !== undefined && (
                    <span
                      className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-full ${
                        checked ? "bg-teal-100 text-teal-800 font-medium" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="px-3 pt-2 border-t border-slate-100 flex items-center justify-end">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="px-2.5 py-1 text-xs font-medium rounded-lg bg-teal-600 text-white hover:bg-teal-700 transition cursor-pointer shadow-xs"
            >
              Đóng ({value.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Helpers ──────────────────────────────────────────────── */
const parseServerDate = (dateStr?: string | Date | null, isServerUtc: boolean = false): Date | null => {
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

const timeAgo = (dateStr?: string) => {
  const date = parseServerDate(dateStr, true);
  if (!date) return dateStr || "—";
  try {
    const now = new Date();
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    
    if (seconds < 0) {
      return "vừa xong";
    }

    const intervals = [
      { label: "năm trước", seconds: 31536000 },
      { label: "tháng trước", seconds: 2592000 },
      { label: "ngày trước", seconds: 86400 },
      { label: "giờ trước", seconds: 3600 },
      { label: "phút trước", seconds: 60 }
    ];

    for (const interval of intervals) {
      const count = Math.floor(seconds / interval.seconds);
      if (count >= 1) {
        return `${count} ${interval.label}`;
      }
    }
    return "vừa xong";
  } catch {
    return dateStr || "—";
  }
};

const formatDateTime = (dateStr?: string, isServerUtc: boolean = false) => {
  const d = parseServerDate(dateStr, isServerUtc);
  if (!d) return dateStr || "—";
  const pad = (num: number) => String(num).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const getTicketResolveTime = (ticket: Ticket): string | undefined => {
  return ticket.resolve_time || ticket.resolveTime || ticket.end_time || ticket.endTime || ticket.tt_close_time || ticket.close_time || undefined;
};

const getTicketHolds = (ticket: Ticket): Array<{ startTime?: string; stopTime?: string; reason?: string }> => {
  if (ticket.hold_reason) {
    try {
      const parsed = JSON.parse(ticket.hold_reason);
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.holds) && parsed.holds.length > 0) {
        return parsed.holds;
      }
    } catch {}
  }

  const startTime = ticket.paused_time || ticket.hold_time || ticket.holdTime;
  const stopTime = ticket.resumed_time || ticket.unhold_time;
  if (startTime || stopTime) {
    return [{
      startTime: startTime || undefined,
      stopTime: stopTime || undefined,
      reason: ticket.hold_reason || undefined,
    }];
  }

  return [];
};

const getTicketPausedTime = (ticket: Ticket): string | undefined => {
  if (ticket.paused_time) return ticket.paused_time;
  const holds = getTicketHolds(ticket);
  if (holds.length > 0) {
    const last = holds[holds.length - 1];
    if (last?.startTime) return last.startTime;
  }
  return ticket.hold_time || ticket.holdTime || undefined;
};

const getTicketResumedTime = (ticket: Ticket): string | undefined => {
  if (ticket.resumed_time) return ticket.resumed_time;
  const holds = getTicketHolds(ticket);
  if (holds.length > 0) {
    const last = holds[holds.length - 1];
    if (last?.stopTime) return last.stopTime;
  }
  return ticket.unhold_time || undefined;
};

const getTicketPauseMinutes = (ticket: Ticket): number => {
  if (ticket.pause_duration) {
    const customMatch = String(ticket.pause_duration).match(/^(\d+)/);
    if (customMatch) {
      const parsedVal = parseInt(customMatch[1], 10);
      if (!isNaN(parsedVal) && parsedVal > 0) return parsedVal;
    }
  }

  const resolveDate = parseServerDate(getTicketResolveTime(ticket));
  const fallbackNow = resolveDate || new Date();

  const holds = getTicketHolds(ticket);
  let totalMinutes = 0;

  if (holds.length > 0) {
    holds.forEach((h) => {
      const start = parseServerDate(h.startTime);
      if (start) {
        const stop = parseServerDate(h.stopTime) || fallbackNow;
        const diff = stop.getTime() - start.getTime();
        if (diff > 0) totalMinutes += Math.floor(diff / 60000);
      }
    });
  } else {
    // Fallback: tính trực tiếp từ Paused time và Resumed time của ticket
    const pausedStr = getTicketPausedTime(ticket);
    const start = parseServerDate(pausedStr);
    if (start) {
      const resumedStr = getTicketResumedTime(ticket);
      const stop = parseServerDate(resumedStr) || fallbackNow;
      const diff = stop.getTime() - start.getTime();
      if (diff > 0) totalMinutes += Math.floor(diff / 60000);
    }
  }

  // If hold_time is a numeric string (e.g. integer hours in older seed data)
  if (totalMinutes === 0 && ticket.hold_time && !isNaN(Number(ticket.hold_time)) && !ticket.hold_time.includes("-") && !ticket.hold_time.includes("T")) {
    const num = Number(ticket.hold_time);
    if (num > 0) {
      totalMinutes = num * 60;
    }
  }

  return totalMinutes;
};

const getTicketTotalDurationMinutes = (ticket: Ticket): number | null => {
  const start = parseServerDate(ticket.start_time || ticket.startTime || ticket.created_at || ticket.created_time);
  if (!start) return null;

  const resolveDate = parseServerDate(getTicketResolveTime(ticket));
  const end = resolveDate || new Date();

  const diffMs = end.getTime() - start.getTime();
  return diffMs > 0 ? Math.floor(diffMs / 60000) : 0;
};

const formatMinutesToReadable = (totalMinutes: number): string => {
  if (totalMinutes <= 0) return "0 phút";
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    if (hours > 0) return `${days} ngày ${hours}h`;
    if (minutes > 0) return `${days} ngày ${minutes}p`;
    return `${days} ngày`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours} giờ ${minutes}p` : `${hours} giờ`;
  }
  return `${minutes} phút`;
};

const formatDuration = (ticket: Ticket) => {
  const totalMins = getTicketTotalDurationMinutes(ticket);
  if (totalMins === null) return "—";
  return formatMinutesToReadable(totalMins);
};

const formatPauseDuration = (ticket: Ticket) => {
  const pausedTime = getTicketPausedTime(ticket);
  if (!pausedTime) return "—";
  const pauseMins = getTicketPauseMinutes(ticket);
  if (pauseMins <= 0) return "0 phút";
  return formatMinutesToReadable(pauseMins);
};

const formatWorkDuration = (ticket: Ticket) => {
  const totalMins = getTicketTotalDurationMinutes(ticket);
  if (totalMins === null) return "—";
  const pauseMins = getTicketPauseMinutes(ticket);
  const workMins = Math.max(0, totalMins - pauseMins);
  return formatMinutesToReadable(workMins);
};

const getTicketSlaInfo = (ticket: Ticket) => {
  let slaHours = 24;
  const p = (ticket.priority || "").toLowerCase();
  if (p.includes("l1") || p.includes("critical")) slaHours = 2;
  else if (p.includes("l2") || p.includes("major") || p.includes("high")) slaHours = 4;
  else if (p.includes("l3") || p.includes("minor") || p.includes("medium")) slaHours = 24;
  else if (p.includes("l4") || p.includes("warning") || p.includes("low")) slaHours = 48;

  if (ticket.sla_time) {
    const customMatch = String(ticket.sla_time).match(/^(\d+)/);
    if (customMatch) {
      const parsedVal = parseInt(customMatch[1], 10);
      if (parsedVal > 0) {
        slaHours = parsedVal;
      }
    }
  }

  const start = parseServerDate(ticket.start_time || ticket.startTime || ticket.created_at || ticket.created_time);
  if (!start) {
    return {
      durationLabel: `${slaHours}h`,
      deadlineLabel: "—",
      status: "Under SLA",
    };
  }

  const slaMins = slaHours * 60;
  const totalMins = getTicketTotalDurationMinutes(ticket) ?? 0;
  const pauseMins = getTicketPauseMinutes(ticket);
  const workMins = Math.max(0, totalMins - pauseMins);

  // Hạn deadline được cộng thêm thời gian tạm dừng (Pause duration)
  const deadline = new Date(start.getTime() + (slaMins + pauseMins) * 60000);
  const pad = (num: number) => String(num).padStart(2, "0");
  const deadlineLabel = `${pad(deadline.getHours())}:${pad(deadline.getMinutes())} ${pad(deadline.getDate())}/${pad(deadline.getMonth() + 1)}`;

  const isCompleted = ticket.tt_status === "Completed" || ticket.tt_status === "Closed" || ticket.tt_status === "Cancel" || !!getTicketResolveTime(ticket);

  let status: "Under SLA" | "Going to breach SLA" | "Failure SLA" = "Under SLA";
  if (workMins >= slaMins) {
    status = "Failure SLA";
  } else if (isCompleted) {
    status = "Under SLA";
  } else {
    const remainingMins = slaMins - workMins;
    if (remainingMins <= 0) {
      status = "Failure SLA";
    } else if (remainingMins <= slaMins * 0.25) {
      status = "Going to breach SLA";
    } else {
      status = "Under SLA";
    }
  }

  return {
    durationLabel: `${slaHours}h`,
    deadlineLabel,
    status,
  };
};

const renderPriorityBadge = (priority?: string) => {
  if (!priority) return <span className="text-slate-400">—</span>;
  let dotColor = "bg-slate-400";
  let textColor = "text-slate-700";
  
  const pLower = priority.toLowerCase();
  if (pLower.includes("l1") || pLower.includes("critical")) {
    dotColor = "bg-red-500";
    textColor = "text-slate-800 font-normal";
  } else if (pLower.includes("l2") || pLower.includes("major")) {
    dotColor = "bg-orange-500";
    textColor = "text-slate-800 font-normal";
  } else if (pLower.includes("l3") || pLower.includes("minor") || pLower.includes("medium")) {
    dotColor = "bg-amber-500";
    textColor = "text-slate-800 font-normal";
  } else if (pLower.includes("l4") || pLower.includes("warning")) {
    dotColor = "bg-blue-500";
    textColor = "text-slate-800 font-normal";
  }

  let displayName = priority;
  const match = priority.match(/\(([^)]+)\)/);
  if (match && match[1]) {
    displayName = match[1];
  }

  return (
    <span className="flex items-center gap-1.5 font-normal whitespace-nowrap">
      <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
      <span className={`text-sm ${textColor}`}>{displayName}</span>
    </span>
  );
};

const renderStatusBadge = (status?: string) => {
  if (!status) return <span className="text-slate-400">—</span>;
  let styles = "bg-slate-50 text-slate-600 border-slate-200";
  
  const sLower = status.toLowerCase();
  if (sLower === "new" || sLower === "in progress" || sLower === "in-progress") {
    styles = "bg-blue-50/70 text-blue-600 border-blue-100";
  } else if (sLower === "closed" || sLower === "completed") {
    styles = "bg-slate-100 text-slate-700 border-slate-200";
  } else if (sLower === "on hold" || sLower === "on-hold" || sLower === "hold") {
    styles = "bg-amber-50/70 text-amber-700 border-amber-200";
  } else if (sLower === "reporting") {
    styles = "bg-purple-50/70 text-purple-700 border-purple-200";
  } else if (sLower === "cancel") {
    styles = "bg-red-50/70 text-red-700 border-red-200";
  } else {
    styles = "bg-teal-50/70 text-teal-700 border-teal-200";
  }

  return (
    <span className={`px-2.5 py-1 rounded text-sm font-normal border ${styles} whitespace-nowrap`}>
      {status}
    </span>
  );
};

const renderRequestStatusBadge = (status?: string) => {
  if (!status) return <span className="text-slate-400">—</span>;
  let styles = "bg-slate-50 text-slate-600 border-slate-200";
  let dotColor = "bg-slate-400";
  
  const sLower = status.toLowerCase();
  if (sLower === "new" || sLower === "mới") {
    styles = "bg-sky-50 text-sky-700 border-sky-200";
    dotColor = "bg-sky-500";
  } else if (sLower === "in progress" || sLower === "in-progress" || sLower === "đang xử lý" || sLower === "assigned") {
    styles = "bg-amber-50 text-amber-700 border-amber-200";
    dotColor = "bg-amber-500";
  } else if (sLower === "completed" || sLower === "resolved" || sLower === "closed" || sLower === "hoàn thành" || sLower === "đã đóng") {
    styles = "bg-emerald-50 text-emerald-700 border-emerald-200";
    dotColor = "bg-emerald-500";
  } else if (sLower === "on hold" || sLower === "on-hold" || sLower === "hold" || sLower === "tạm dừng") {
    styles = "bg-orange-50 text-orange-700 border-orange-200";
    dotColor = "bg-orange-500";
  } else if (sLower === "rejected" || sLower === "cancel" || sLower === "cancelled" || sLower === "hủy" || sLower === "từ chối") {
    styles = "bg-rose-50 text-rose-700 border-rose-200";
    dotColor = "bg-rose-500";
  } else {
    styles = "bg-indigo-50 text-indigo-700 border-indigo-200";
    dotColor = "bg-indigo-500";
  }

  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold border ${styles} whitespace-nowrap shadow-2xs`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
      <span>{status}</span>
    </span>
  );
};

const renderSlaStatusBadge = (slaStatus?: string) => {
  if (!slaStatus) return <span className="text-slate-400">—</span>;
  let styles = "bg-slate-50 text-slate-600 border-slate-200";
  
  const sLower = slaStatus.toLowerCase();
  if (sLower.includes("under") || sLower.includes("in scope") || sLower.includes("in-scope")) {
    styles = "bg-green-50 text-green-600 border-green-100";
  } else if (sLower.includes("going") || sLower.includes("breach") || sLower.includes("warning")) {
    styles = "bg-amber-50 text-amber-700 border-amber-200";
  } else if (sLower.includes("failure") || sLower.includes("out scope") || sLower.includes("out-scope")) {
    styles = "bg-red-50 text-red-600 border-red-100";
  }

  return (
    <span className={`px-2.5 py-1 rounded text-sm font-normal border ${styles} whitespace-nowrap`}>
      {slaStatus}
    </span>
  );
};

/* ─── Page ─────────────────────────────────────────────────── */
export default function TicketsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const [modalMode, setModalMode] = useState<"create" | "view" | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | undefined>();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const [filters, setFilters] = useState<Filters>({
    tt_type: [],
    contract_scope: [],
    category: [],
    priority: [],
    tt_status: [],
    sla_status: [],
    customer: "",
    contract: "",
    creator: [],
    createdAtFrom: "",
    createdAtTo: "",
    closedAtFrom: "",
    closedAtTo: "",
  });

  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [assignedToMe, setAssignedToMe] = useState(false);
  const [dbCustomers, setDbCustomers] = useState<Customer[]>([]);
  const [dbContracts, setDbContracts] = useState<Contract[]>([]);
  const [dbNhanSu, setDbNhanSu] = useState<NhanSu[]>([]);
  const [userAvatars, setUserAvatars] = useState<Record<string, string>>({});
  const [currentUserRole, setCurrentUserRole] = useState<UserSession["role"] | null>(null);
  const canDeleteTicket = canDeleteResource(currentUserRole, "ticket");
  const canCreateTicket = canCreateTicketRole(currentUserRole);

  useEffect(() => {
    setCurrentUserRole(getCurrentUser()?.role ?? null);
    fetchAllUserAvatars().then(setUserAvatars).catch(() => {});
  }, []);

  const staffAvatarLookup = useMemo(() => {
    const map = new Map<string, { avatarUrl?: string; department?: string }>();
    dbNhanSu.forEach((ns) => {
      const nameKey = (ns.ten_nhan_su || "").trim().toLowerCase();
      if (!nameKey) return;
      const emailKey = (ns.email || "").trim().toLowerCase();
      map.set(nameKey, {
        avatarUrl: emailKey ? userAvatars[emailKey] : undefined,
        department: ns.bo_phan || "",
      });
    });
    return map;
  }, [dbNhanSu, userAvatars]);

  const getAssigneeInitials = (name: string): string => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const getAssigneeColor = (name: string): string => {
    const palette = [
      "bg-blue-600",
      "bg-teal-600",
      "bg-indigo-600",
      "bg-emerald-600",
      "bg-purple-600",
      "bg-rose-500",
      "bg-amber-600",
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    return palette[Math.abs(hash) % palette.length];
  };

  const getTicketAssignedRoles = (ticket: Ticket): Array<{ name: string; role: "lead" | "support" }> => {
    const rawList = ticket.assigned
      ? String(ticket.assigned).split(",").map((s) => s.trim()).filter(Boolean)
      : [];
    if (rawList.length === 0) return [];

    let leadList: string[] = [];
    let supportList: string[] = [];
    if (ticket.remark && typeof ticket.remark === "string" && ticket.remark.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(ticket.remark);
        if (parsed?.resourceRoles) {
          if (Array.isArray(parsed.resourceRoles.lead)) {
            leadList = parsed.resourceRoles.lead.map((s: any) => String(s || "").trim()).filter(Boolean);
          }
          if (Array.isArray(parsed.resourceRoles.supporters)) {
            supportList = parsed.resourceRoles.supporters.map((s: any) => String(s || "").trim()).filter(Boolean);
          }
        }
      } catch {}
    }

    if (leadList.length > 0 || supportList.length > 0) {
      const seen = new Set<string>();
      const out: Array<{ name: string; role: "lead" | "support" }> = [];
      leadList.forEach((n) => {
        const k = n.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ name: n, role: "lead" });
        }
      });
      supportList.forEach((n) => {
        const k = n.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ name: n, role: "support" });
        }
      });
      rawList.forEach((n) => {
        const k = n.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          out.push({ name: n, role: out.length === 0 ? "lead" : "support" });
        }
      });
      return out;
    }

    return rawList.map((n, idx) => ({ name: n, role: idx === 0 ? "lead" : "support" }));
  };

  // Column Orders, Visibility, Widths, and Templates
  const [columnOrder, setColumnOrder] = useState<string[]>(DEFAULT_COLUMN_ORDER);
  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(() =>
    DEFAULT_COLUMN_ORDER.reduce((acc, k) => ({ ...acc, [k]: true }), {})
  );
  const [colWidths, setColWidths] = useState<Record<string, number>>(DEFAULT_COL_WIDTHS);
  const [templates, setTemplates] = useState<ColumnTemplate[]>(SYSTEM_TEMPLATES);
  const [activeTemplateId, setActiveTemplateId] = useState<string>("default");
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);

  // Drag and drop column headers
  const [draggedColKey, setDraggedColKey] = useState<string | null>(null);
  const [dragOverColKey, setDragOverColKey] = useState<string | null>(null);

  // Request Status Map for linked requests
  const [requestStatusMap, setRequestStatusMap] = useState<Record<string, string>>({});

  const loadRequestsMap = async () => {
    try {
      const list = await fetchAllAvailableRequests();
      const map: Record<string, string> = {};
      list.forEach((r) => {
        let s = r.status || "New";
        if (s.toLowerCase() === "resolved" || s.toLowerCase() === "closed") s = "Completed";
        if (s.toLowerCase() === "in progress" || s.toLowerCase() === "in-progress" || s.toLowerCase() === "processing") s = "In progress";
        if (s.toLowerCase() === "on hold" || s.toLowerCase() === "on-hold" || s.toLowerCase() === "hold") s = "On Hold";
        if (s.toLowerCase() === "cancel" || s.toLowerCase() === "cancelled") s = "Cancel";
        if (r.code) map[r.code.toUpperCase()] = s;
        if (r.id) map[r.id.toUpperCase()] = s;
      });
      setRequestStatusMap(map);
    } catch (err) {
      console.error("Error loading requests map:", err);
    }
  };

  const getTicketStatus = (ticket: Ticket): string => {
    const reqCode = getTicketRequestCode(ticket as any);
    if (!reqCode) return "";

    // Request status MUST synchronize with ticket status!
    let s = ticket.tt_status;
    if (!s) {
      s = (ticket as any).request_status || requestStatusMap[reqCode.toUpperCase()] || requestStatusMap[reqCode.replace(/^CR-/, "TH-").toUpperCase()];
    }
    if (!s) return "";
    const sLower = s.toLowerCase();
    if (sLower === "resolved" || sLower === "closed") return "Completed";
    if (sLower === "in progress" || sLower === "in-progress" || sLower === "processing") return "In progress";
    if (sLower === "on hold" || sLower === "on-hold" || sLower === "hold") return "On Hold";
    if (sLower === "cancel" || sLower === "cancelled") return "Cancel";
    return s;
  };

  // Helper lấy Tên KH Viết tắt từ ticket
  const getCustomerShortName = (t: Ticket): string => {
    if (t.customer_short) return String(t.customer_short);
    if ((t as any).customer_short_name) return String((t as any).customer_short_name);
    if (t.customer_code) return String(t.customer_code);
    if ((t as any).short_name) return String((t as any).short_name);

    if (t.customer_id) {
      const cust = dbCustomers.find((c) => c.id === t.customer_id || c.code === t.customer_id);
      if (cust?.code) return cust.code;
    }
    if (t.customer_name) {
      const cName = t.customer_name.trim().toLowerCase();
      const cust = dbCustomers.find((c) => c.name.trim().toLowerCase() === cName);
      if (cust?.code) return cust.code;
    }
    if (t.remark) {
      try {
        const parsed = typeof t.remark === "string" ? JSON.parse(t.remark) : t.remark;
        if (parsed?.customer_short_name) return String(parsed.customer_short_name);
        if (parsed?.customer_code) return String(parsed.customer_code);
        if (parsed?.short_name) return String(parsed.short_name);
      } catch {}
    }
    return "";
  };

  // Helper lấy Project ID từ ticket, remark hoặc tra cứu hợp đồng liên kết
  const getTicketProjectId = (t: Ticket): string => {
    if ((t as any).project_id) return String((t as any).project_id);
    if ((t as any).projectId) return String((t as any).projectId);

    // 1. Kiểm tra trong remark (JSON)
    if (t.remark) {
      try {
        const parsed = typeof t.remark === "string" ? JSON.parse(t.remark) : t.remark;
        if (parsed?.projectId) return String(parsed.projectId);
        if (parsed?.project_id) return String(parsed.project_id);
      } catch {}
    }

    // 2. Tra cứu từ danh sách Hợp đồng (dbContracts) dựa trên contract_id hoặc contract_no
    if (t.contract_id || t.contract_no) {
      const contr = dbContracts.find((c) =>
        (t.contract_id && c.id === t.contract_id) ||
        (t.contract_no && (c.contract_no === t.contract_no || c.code === t.contract_no))
      );
      if (contr?.project_id) return String(contr.project_id);
      if (contr?.code && contr.code !== contr.contract_no) return String(contr.code);
    }

    return "";
  };

  // On-behalf ticket linking states
  const [linkedRequestDbId, setLinkedRequestDbId] = useState<string | null>(null);
  const [linkedCustomerId, setLinkedCustomerId] = useState<string | null>(null);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const STORAGE_CONFIG_KEY = "jpt_ticket_column_config_v1";
  const STORAGE_TEMPLATES_KEY = "jpt_ticket_column_templates_v1";

  // Load saved configuration and templates on mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      // 1. Load custom templates
      const savedTemplates = localStorage.getItem(STORAGE_TEMPLATES_KEY);
      let allTemplates = [...SYSTEM_TEMPLATES];
      if (savedTemplates) {
        const parsed = JSON.parse(savedTemplates);
        if (Array.isArray(parsed)) {
          allTemplates = [...SYSTEM_TEMPLATES, ...parsed];
          setTemplates(allTemplates);
        }
      }

      // 2. Load active column configuration
      const savedConfig = localStorage.getItem(STORAGE_CONFIG_KEY);
      if (savedConfig) {
        const parsed = JSON.parse(savedConfig);
        if (parsed.order && Array.isArray(parsed.order)) {
          let loadedOrder = parsed.order.filter((k: string) => DEFAULT_COLUMN_ORDER.includes(k));
          if (!loadedOrder.includes("request_status")) {
            const reqCodeIdx = loadedOrder.indexOf("request_code");
            if (reqCodeIdx !== -1) {
              loadedOrder.splice(reqCodeIdx + 1, 0, "request_status");
            } else {
              loadedOrder.push("request_status");
            }
          }
          if (!loadedOrder.includes("customer_short")) {
            const custNameIdx = loadedOrder.indexOf("customer_name");
            if (custNameIdx !== -1) {
              loadedOrder.splice(custNameIdx + 1, 0, "customer_short");
            } else {
              loadedOrder.push("customer_short");
            }
          }
          if (!loadedOrder.includes("project_id")) {
            const custShortIdx = loadedOrder.indexOf("customer_short");
            if (custShortIdx !== -1) {
              loadedOrder.splice(custShortIdx + 1, 0, "project_id");
            } else {
              loadedOrder.push("project_id");
            }
          }
          const fullOrder = [
            ...loadedOrder,
            ...DEFAULT_COLUMN_ORDER.filter((k) => !loadedOrder.includes(k)),
          ];
          setColumnOrder(fullOrder);
        }
        if (parsed.visible && typeof parsed.visible === "object") {
          const vis = { ...parsed.visible };
          if (vis.request_status === undefined) {
            vis.request_status = vis.request_code !== false;
          }
          if (vis.customer_short === undefined) {
            vis.customer_short = true;
          }
          if (vis.project_id === undefined) {
            vis.project_id = true;
          }
          setVisibleColumns((prev) => ({ ...prev, ...vis }));
        }
        if (parsed.widths && typeof parsed.widths === "object") {
          const w = { ...parsed.widths };
          if (!w.request_status) {
            w.request_status = DEFAULT_COL_WIDTHS.request_status || 140;
          }
          if (!w.customer_short) {
            w.customer_short = DEFAULT_COL_WIDTHS.customer_short || 110;
          }
          if (!w.project_id) {
            w.project_id = DEFAULT_COL_WIDTHS.project_id || 130;
          }
          setColWidths((prev) => ({ ...prev, ...w }));
        }
        if (parsed.templateId) {
          setActiveTemplateId(parsed.templateId);
        }
      }

      loadRequestsMap();
      syncAllTicketRequestStatuses().then(({ syncedCount }) => {
        if (syncedCount > 0) {
          loadRequestsMap();
        }
      }).catch(err => console.warn("Auto sync requests warning:", err));
    } catch (err) {
      console.error("Error loading column preferences:", err);
    }
  }, []);

  const saveActiveConfig = (patch: {
    order?: string[];
    visible?: Record<string, boolean>;
    widths?: Record<string, number>;
    templateId?: string;
  }) => {
    if (typeof window === "undefined") return;
    try {
      const current = {
        order: patch.order ?? columnOrder,
        visible: patch.visible ?? visibleColumns,
        widths: patch.widths ?? colWidths,
        templateId: patch.templateId ?? activeTemplateId,
      };
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(current));
    } catch (err) {
      console.error("Error saving column preferences:", err);
    }
  };

  const handleApplyTemplate = (tpl: ColumnTemplate) => {
    setColumnOrder(tpl.order);
    setVisibleColumns(tpl.visible);
    setColWidths(tpl.widths);
    setActiveTemplateId(tpl.id);
    saveActiveConfig({
      order: tpl.order,
      visible: tpl.visible,
      widths: tpl.widths,
      templateId: tpl.id,
    });
  };

  const handleSelectTemplate = (templateId: string) => {
    const tpl = templates.find((t) => t.id === templateId);
    if (tpl) {
      handleApplyTemplate(tpl);
    }
  };

  const handleSaveNewTemplate = (name: string) => {
    const newTpl: ColumnTemplate = {
      id: "custom_" + Date.now(),
      name,
      isSystem: false,
      order: [...columnOrder],
      visible: { ...visibleColumns },
      widths: { ...colWidths },
      createdAt: new Date().toISOString(),
    };
    const updated = [...templates, newTpl];
    setTemplates(updated);
    setActiveTemplateId(newTpl.id);

    const customOnly = updated.filter((t) => !t.isSystem);
    localStorage.setItem(STORAGE_TEMPLATES_KEY, JSON.stringify(customOnly));
    saveActiveConfig({ templateId: newTpl.id });
  };

  const handleDeleteTemplate = (templateId: string) => {
    const updated = templates.filter((t) => t.id !== templateId);
    setTemplates(updated);
    const customOnly = updated.filter((t) => !t.isSystem);
    localStorage.setItem(STORAGE_TEMPLATES_KEY, JSON.stringify(customOnly));
    if (activeTemplateId === templateId) {
      setActiveTemplateId("default");
      saveActiveConfig({ templateId: "default" });
    }
  };

  const handleResetToDefault = () => {
    const defaultVis = DEFAULT_COLUMN_ORDER.reduce((acc, k) => ({ ...acc, [k]: true }), {});
    setColumnOrder([...DEFAULT_COLUMN_ORDER]);
    setVisibleColumns(defaultVis);
    setColWidths({ ...DEFAULT_COL_WIDTHS });
    setActiveTemplateId("default");
    saveActiveConfig({
      order: DEFAULT_COLUMN_ORDER,
      visible: defaultVis,
      widths: DEFAULT_COL_WIDTHS,
      templateId: "default",
    });
  };

  // Column Resizer Handler
  const resizingRef = useRef<{ colKey: string; startX: number; startWidth: number } | null>(null);

  const handleMouseDown = (colKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    resizingRef.current = {
      colKey,
      startX: e.clientX,
      startWidth: colWidths[colKey] || DEFAULT_COL_WIDTHS[colKey] || 120,
    };

    let latestWidths = { ...colWidths };

    const onMouseMove = (moveEvent: MouseEvent) => {
      if (!resizingRef.current) return;
      const { colKey, startX, startWidth } = resizingRef.current;
      const delta = moveEvent.clientX - startX;
      const newWidth = Math.max(60, startWidth + delta);
      latestWidths = {
        ...latestWidths,
        [colKey]: newWidth,
      };
      setColWidths(latestWidths);
    };

    const onMouseUp = () => {
      resizingRef.current = null;
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      saveActiveConfig({ widths: latestWidths });
    };

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  };

  // Drag and drop column headers
  const handleHeaderDragStart = (e: React.DragEvent, colKey: string) => {
    setDraggedColKey(colKey);
    e.dataTransfer.setData("text/plain", colKey);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleHeaderDragOver = (e: React.DragEvent, colKey: string) => {
    e.preventDefault();
    if (draggedColKey && draggedColKey !== colKey) {
      setDragOverColKey(colKey);
    }
  };

  const handleHeaderDrop = (e: React.DragEvent, targetColKey: string) => {
    e.preventDefault();
    if (!draggedColKey || draggedColKey === targetColKey) {
      setDraggedColKey(null);
      setDragOverColKey(null);
      return;
    }
    const oldIdx = columnOrder.indexOf(draggedColKey);
    const newIdx = columnOrder.indexOf(targetColKey);
    if (oldIdx !== -1 && newIdx !== -1) {
      const newOrder = [...columnOrder];
      newOrder.splice(oldIdx, 1);
      newOrder.splice(newIdx, 0, draggedColKey);
      setColumnOrder(newOrder);
      saveActiveConfig({ order: newOrder });
    }
    setDraggedColKey(null);
    setDragOverColKey(null);
  };

  useEffect(() => {
    loadTickets();
    fetchCustomers().then(setDbCustomers).catch((err) => console.error("Error loading customers:", err));
    fetchContracts().then(setDbContracts).catch((err) => console.error("Error loading contracts:", err));
    fetchNhanSu().then(setDbNhanSu).catch((err) => console.error("Error loading nhan su:", err));
  }, []);

  // Check query params for on-behalf ticket creation or ticket search
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const action = params.get("action");
      const requestTicketId = params.get("requestTicketId");
      const searchQuery = params.get("search");

      if (searchQuery) {
        setSearch(searchQuery);
        // Clean URL parameters immediately
        window.history.replaceState({}, document.title, window.location.pathname);
      } else {
        setSearch("");
      }

      if (action === "create" && requestTicketId) {
        const customerId = params.get("customerId") || "";
        const title = params.get("title") || "";
        const description = params.get("description") || "";
        const priority = params.get("priority") || "";
        const category = params.get("category") || "";
        const ttType = params.get("ttType") || "";
        const startTime = params.get("startTime") || "";
        const requestTime = params.get("requestTime") || "";
        const requestDbId = params.get("requestDbId") || "";

        setLinkedRequestDbId(requestDbId);
        setLinkedCustomerId(customerId);

        import("@/lib/customer-operations").then(async ({ fetchCustomerById }) => {
          let customerName = "";
          if (customerId) {
            try {
              const cust = await fetchCustomerById(customerId);
              if (cust) customerName = cust.name;
            } catch (err) {
              console.error(err);
            }
          }

          setSelectedTicket({
            id: "",
            ticket_id: "",
            title: title,
            description: description,
            customer_id: customerId,
            customer_name: customerName,
            priority: priority === "Critical" ? "L1(Critical)" : 
                      priority === "High" ? "L2(Major)" : 
                      priority === "Medium" ? "L3(Minor)" : "L4(Warning)",
            category: category || "Khác",
            tt_type: ttType || "",
            start_time: startTime || undefined,
            request_time: requestTime || undefined,
            remark: `Tạo từ yêu cầu: ${requestTicketId}`,
          } as any);

          setModalMode("create");

          // Clean URL parameters
          window.history.replaceState({}, document.title, window.location.pathname);
        });
      }
    }

    return () => {
      setSearch("");
    };
  }, [pathname]);

  const loadTickets = async () => {
    try {
      setLoading(true);
      const data = await fetchTickets();
      setTickets(data as Ticket[]);
      loadRequestsMap();
      syncAllTicketRequestStatuses().then(({ syncedCount }) => {
        if (syncedCount > 0) {
          loadRequestsMap();
        }
      }).catch(err => console.warn("Auto sync requests warning:", err));
    } catch (err) {
      console.error("Error loading tickets:", err);
    } finally {
      setLoading(false);
    }
  };

  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [deletingTicketId, setDeletingTicketId] = useState<string | null>(null);

  // Selected ticket row highlight state
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  // Column freeze & highlight states for tickets table
  const [selectedColKey, setSelectedColKey] = useState<string>("ticket_id");
  const [lockedColKey, setLockedColKey] = useState<string | null>("ticket_id");

  // Helper functions for ticket column freezing & positioning
  const isTicketColFrozen = (key: string): boolean => {
    if (!lockedColKey) return false;
    if (key === "select") return true; // select checkbox column is frozen whenever columns are frozen
    const visibleOrder = columnOrder.filter((k) => visibleColumns[k]);
    const targetIdx = visibleOrder.indexOf(key);
    const lockedIdx = visibleOrder.indexOf(lockedColKey);
    return targetIdx !== -1 && lockedIdx !== -1 && targetIdx <= lockedIdx;
  };

  const isLastTicketFrozenCol = (key: string): boolean => {
    return lockedColKey === key;
  };

  const getTicketColLeftOffset = (key: string): number => {
    let left = colWidths.select || 40;
    if (key === "select") return 0;
    for (const colKey of columnOrder) {
      if (!visibleColumns[colKey]) continue;
      if (colKey === key) break;
      left += colWidths[colKey] || 120;
    }
    return left;
  };

  const handleDeleteTicket = async (ticket: Ticket) => {
    if (!canDeleteResource(getCurrentUser()?.role, "ticket")) {
      alert("Tài khoản Kỹ thuật & Support không có quyền xóa ticket.");
      return;
    }
    const confirmMsg = `Bạn có chắc chắn muốn xóa ticket "${ticket.ticket_id}${ticket.title ? ' - ' + ticket.title : ''}" không? Thao tác này không thể khôi phục.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const targetId = ticket.id || ticket.ticket_id;
      setDeletingTicketId(targetId);
      const res = await deleteTicket(targetId);
      if (!res.success) {
        alert("Lỗi khi xóa ticket: " + (res.error || "Không thể xóa."));
        return;
      }
      setSelectedRowIds((prev) => prev.filter((id) => id !== targetId));
      await loadTickets();
    } catch (err: any) {
      console.error("Error deleting ticket:", err);
      alert("Đã xảy ra lỗi trong quá trình xóa ticket.");
    } finally {
      setDeletingTicketId(null);
    }
  };

  const handleBulkDelete = async () => {
    if (!canDeleteResource(getCurrentUser()?.role, "ticket")) {
      alert("Tài khoản Kỹ thuật & Support không có quyền xóa ticket.");
      return;
    }
    if (selectedRowIds.length === 0) return;
    const confirmMsg = `Bạn có chắc chắn muốn xóa ${selectedRowIds.length} ticket đã chọn không? Thao tác này không thể khôi phục.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      setLoading(true);
      for (const id of selectedRowIds) {
        await deleteTicket(id);
      }
      setSelectedRowIds([]);
      await loadTickets();
    } catch (err) {
      console.error("Bulk delete error:", err);
      alert("Đã xảy ra lỗi khi xóa các ticket đã chọn.");
    } finally {
      setLoading(false);
    }
  };

  const handleOnSuccess = async () => {
    await loadTickets();

    if (linkedRequestDbId && linkedCustomerId) {
      try {
        const allTickets = await fetchTickets();
        const customerTickets = allTickets.filter(t => t.customer_id === linkedCustomerId);
        if (customerTickets.length > 0) {
          const newTicketId = customerTickets[0].ticket_id;
          const { updateServiceTicket } = await import("@/lib/portal-operations");
          await updateServiceTicket(linkedRequestDbId, { document_link: newTicketId });
          console.log("Successfully linked ticket", newTicketId, "to request", linkedRequestDbId);
        }
      } catch (err) {
        console.error("Failed to link ticket to customer request:", err);
      } finally {
        setLinkedRequestDbId(null);
        setLinkedCustomerId(null);
      }
    }
  };

  const setFilter = <K extends keyof Filters>(key: K) => (val: Filters[K]) =>
    setFilters((f) => ({ ...f, [key]: val }));

  type MultiFilterKey = "tt_type" | "contract_scope" | "category" | "priority" | "tt_status" | "sla_status" | "creator";

  const removeArrayFilterItem = (key: MultiFilterKey, item: string) => {
    setFilters((f) => ({
      ...f,
      [key]: f[key].filter((x) => x !== item),
    }));
    setCurrentPage(1);
  };

  // Precomputed counts for multi-choice filters
  const filterCounts = useMemo(() => {
    const counts = {
      tt_type: {} as Record<string, number>,
      contract_scope: {} as Record<string, number>,
      category: {} as Record<string, number>,
      priority: {} as Record<string, number>,
      tt_status: {} as Record<string, number>,
      sla_status: {} as Record<string, number>,
      creator: {} as Record<string, number>,
    };

    const validTickets = tickets.filter((t) => {
      const tid = (t.ticket_id || "").toUpperCase();
      if (tid.startsWith("CR-") || tid.startsWith("TH-") || tid.startsWith("SR-") || tid.startsWith("TR-") || tid.startsWith("BTR-")) {
        return false;
      }
      if (t.tt_type === "Maintenance" || t.tt_type?.toLowerCase() === "maintenance") {
        return false;
      }
      return true;
    });

    validTickets.forEach((t) => {
      if (t.tt_type) counts.tt_type[t.tt_type] = (counts.tt_type[t.tt_type] || 0) + 1;
      if (t.contract_scope) counts.contract_scope[t.contract_scope] = (counts.contract_scope[t.contract_scope] || 0) + 1;
      if (t.category) counts.category[t.category] = (counts.category[t.category] || 0) + 1;
      if (t.priority) counts.priority[t.priority] = (counts.priority[t.priority] || 0) + 1;
      if (t.tt_status) counts.tt_status[t.tt_status] = (counts.tt_status[t.tt_status] || 0) + 1;
      const sla = getTicketSlaInfo(t).status;
      if (sla) counts.sla_status[sla] = (counts.sla_status[sla] || 0) + 1;
      if (t.creator_name?.trim()) {
        const c = t.creator_name.trim();
        counts.creator[c] = (counts.creator[c] || 0) + 1;
      }
    });

    return counts;
  }, [tickets]);

  // Options for advanced filters
  const allFilterCustomers = useMemo(() => {
    const list: Customer[] = [...dbCustomers];
    const existingNames = new Set(
      dbCustomers.map((c) => (c.name || "").toLowerCase().trim()).filter(Boolean)
    );
    tickets.forEach((t) => {
      const name = (t.customer_name || "").trim();
      if (name && !existingNames.has(name.toLowerCase())) {
        existingNames.add(name.toLowerCase());
        list.push({
          id: t.customer_id || `cust-${name}`,
          name: name,
        } as Customer);
      }
    });
    return list;
  }, [dbCustomers, tickets]);

  const allFilterContracts = useMemo(() => {
    const list: Contract[] = [...dbContracts];
    const existingCodes = new Set(
      dbContracts.map((c) => (c.contract_no || c.code || "").toLowerCase().trim()).filter(Boolean)
    );
    tickets.forEach((t) => {
      const code = (t.contract_no || "").trim();
      if (code && !existingCodes.has(code.toLowerCase())) {
        existingCodes.add(code.toLowerCase());
        list.push({
          id: `contract-${code}`,
          contract_no: code,
          code: code,
        } as Contract);
      }
    });
    return list;
  }, [dbContracts, tickets]);

  const availableCreators = useMemo(() => {
    const set = new Set<string>();
    tickets.forEach((t) => {
      if (t.creator_name?.trim()) set.add(t.creator_name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tickets]);

  // Resolve current logged-in user identifiers (name, email, and matched nhan_su full name)
  const myIdentifiers = useMemo(() => {
    const ids = new Set<string>();
    const session = getCurrentUser();
    if (!session) return ids;
    const uName = (session.name || "").toLowerCase().trim();
    const uEmail = (session.email || "").toLowerCase().trim();
    if (uName) ids.add(uName);
    if (uEmail) ids.add(uEmail);
    dbNhanSu.forEach((ns) => {
      const nsEmail = (ns.email || "").toLowerCase().trim();
      const nsName = (ns.ten_nhan_su || "").toLowerCase().trim();
      if ((uEmail && nsEmail && nsEmail === uEmail) || (uName && nsName && nsName === uName)) {
        if (nsName) ids.add(nsName);
        if (nsEmail) ids.add(nsEmail);
      }
    });
    return ids;
  }, [dbNhanSu]);

  const isTicketAssignedToMe = (t: Ticket): boolean => {
    if (myIdentifiers.size === 0 || !t.assigned) return false;
    const tokens = String(t.assigned)
      .split(/[,;\n]+/)
      .map((s) => s.toLowerCase().trim())
      .filter(Boolean);
    return tokens.some((tok) => myIdentifiers.has(tok));
  };

  const baseValidTickets = useMemo(() => {
    return tickets.filter((t) => {
      const tid = (t.ticket_id || '').toUpperCase();
      if (tid.startsWith('CR-') || tid.startsWith('TH-') || tid.startsWith('SR-') || tid.startsWith('TR-') || tid.startsWith('BTR-')) {
        return false;
      }
      if (t.tt_type === 'Maintenance' || t.tt_type?.toLowerCase() === 'maintenance') {
        return false;
      }
      return true;
    });
  }, [tickets]);

  const assignedToMeCount = useMemo(
    () => baseValidTickets.filter((t) => isTicketAssignedToMe(t)).length,
    [baseValidTickets, myIdentifiers]
  );

  // Filter out requests (CR-, TH-, SR-, TR-) and maintenance plans (BTR-, Maintenance)
  const filtered = baseValidTickets.filter((t) => {
    if (assignedToMe && !isTicketAssignedToMe(t)) return false;
    if (search) {
      const q = search.toLowerCase();
      const matchObj = Object.values(t).some((v) => String(v ?? "").toLowerCase().includes(q));
      const matchReqCode = getTicketRequestCode(t as any).toLowerCase().includes(q);
      const matchReqStatus = getTicketStatus(t).toLowerCase().includes(q);
      const matchCustShort = getCustomerShortName(t).toLowerCase().includes(q);
      const matchProjId = getTicketProjectId(t).toLowerCase().includes(q);
      if (!matchObj && !matchReqCode && !matchReqStatus && !matchCustShort && !matchProjId) return false;
    }
    if (filters.tt_type.length > 0 && !filters.tt_type.includes(t.tt_type || "")) return false;
    if (filters.contract_scope.length > 0 && !filters.contract_scope.includes(t.contract_scope || "")) return false;
    if (filters.category.length > 0 && !filters.category.includes(t.category || "")) return false;
    if (filters.priority.length > 0 && !filters.priority.includes(t.priority || "")) return false;
    if (filters.tt_status.length > 0 && !filters.tt_status.includes(t.tt_status || "")) return false;
    if (filters.sla_status.length > 0 && !filters.sla_status.includes(getTicketSlaInfo(t).status)) return false;

    // Advanced Filters
    if (filters.customer) {
      const targetCust = filters.customer.toLowerCase().trim();
      const matchCust =
        (t.customer_name && t.customer_name.toLowerCase().trim() === targetCust) ||
        (t.customer_id && t.customer_id.toLowerCase().trim() === targetCust) ||
        (getCustomerShortName(t).toLowerCase().trim() === targetCust);
      if (!matchCust) return false;
    }

    if (filters.contract) {
      const targetContract = filters.contract.toLowerCase().trim();
      const matchContract = t.contract_no && t.contract_no.toLowerCase().trim().includes(targetContract);
      if (!matchContract) return false;
    }

    if (filters.creator.length > 0) {
      const tCreator = (t.creator_name || "").toLowerCase().trim();
      const matchCreator = filters.creator.some((c) => c.toLowerCase().trim() === tCreator);
      if (!matchCreator) return false;
    }

    if (filters.createdAtFrom) {
      const cDate = parseServerDate(t.created_at || t.created_time, true);
      if (!cDate) return false;
      const fromDate = new Date(`${filters.createdAtFrom}T00:00:00`);
      if (cDate < fromDate) return false;
    }

    if (filters.createdAtTo) {
      const cDate = parseServerDate(t.created_at || t.created_time, true);
      if (!cDate) return false;
      const toDate = new Date(`${filters.createdAtTo}T23:59:59.999`);
      if (cDate > toDate) return false;
    }

    if (filters.closedAtFrom) {
      const rDate = parseServerDate(getTicketResolveTime(t));
      if (!rDate) return false;
      const fromDate = new Date(`${filters.closedAtFrom}T00:00:00`);
      if (rDate < fromDate) return false;
    }

    if (filters.closedAtTo) {
      const rDate = parseServerDate(getTicketResolveTime(t));
      if (!rDate) return false;
      const toDate = new Date(`${filters.closedAtTo}T23:59:59.999`);
      if (rDate > toDate) return false;
    }

    return true;
  });

  const advancedFiltersCount = [
    filters.tt_type.length > 0,
    filters.contract_scope.length > 0,
    filters.category.length > 0,
    filters.priority.length > 0,
    filters.sla_status.length > 0,
    Boolean(filters.customer),
    Boolean(filters.contract),
    Boolean(filters.createdAtFrom),
    Boolean(filters.createdAtTo),
    Boolean(filters.closedAtFrom),
    Boolean(filters.closedAtTo),
  ].filter(Boolean).length;

  const basicFiltersCount = [
    assignedToMe,
    filters.creator.length > 0,
    filters.tt_status.length > 0,
  ].filter(Boolean).length;

  const activeFiltersCount = basicFiltersCount + advancedFiltersCount + (search.trim() ? 1 : 0);

  const clearAllFilters = () => {
    setAssignedToMe(false);
    setFilters({
      tt_type: [],
      contract_scope: [],
      category: [],
      priority: [],
      tt_status: [],
      sla_status: [],
      customer: "",
      contract: "",
      creator: [],
      createdAtFrom: "",
      createdAtTo: "",
      closedAtFrom: "",
      closedAtTo: "",
    });
    setSearch("");
    setCurrentPage(1);
  };

  const clearAdvancedFilters = () => {
    setFilters((prev) => ({
      ...prev,
      tt_type: [],
      contract_scope: [],
      category: [],
      priority: [],
      sla_status: [],
      customer: "",
      contract: "",
      createdAtFrom: "",
      createdAtTo: "",
      closedAtFrom: "",
      closedAtTo: "",
    }));
    setCurrentPage(1);
  };

  // Export CSV/Excel
  const handleExport = () => {
    if (filtered.length === 0) {
      alert("Không có ticket nào để xuất dữ liệu.");
      return;
    }

    const headers = [
      "Ticket ID",
      "Request ID",
      "Request Status",
      "Tiêu đề",
      "Khách hàng",
      "Tên KH viết tắt",
      "Project ID",
      "Người tạo",
      "Thời gian tạo",
      "Start time",
      "Resolve time",
      "Duration",
      "Paused time",
      "Resumed time",
      "Pause duration",
      "Work duration",
      "SLA time",
      "Contract No",
      "TT Type",
      "Contract Scope",
      "Category",
      "Priority",
      "TT Status",
      "SLA Status",
      "Người xử lý",
      "Cập nhật",
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = filtered.map((t) => [
      escapeCsv(t.ticket_id),
      escapeCsv(getTicketRequestCode(t)),
      escapeCsv(getTicketStatus(t)),
      escapeCsv(t.title),
      escapeCsv(t.customer_name || ""),
      escapeCsv(getCustomerShortName(t)),
      escapeCsv(getTicketProjectId(t)),
      escapeCsv(t.creator_name || ""),
      escapeCsv(formatDateTime(t.created_at || t.created_time, true)),
      escapeCsv(formatDateTime(t.start_time || t.startTime)),
      escapeCsv(formatDateTime(getTicketResolveTime(t))),
      escapeCsv(formatDuration(t)),
      escapeCsv(formatDateTime(getTicketPausedTime(t))),
      escapeCsv(formatDateTime(getTicketResumedTime(t))),
      escapeCsv(formatPauseDuration(t)),
      escapeCsv(formatWorkDuration(t)),
      escapeCsv(getTicketSlaInfo(t).durationLabel),
      escapeCsv(t.contract_no || ""),
      escapeCsv(t.tt_type || ""),
      escapeCsv(t.contract_scope || ""),
      escapeCsv(t.category || ""),
      escapeCsv(t.priority || ""),
      escapeCsv(t.tt_status || ""),
      escapeCsv(t.sla_status || getTicketSlaInfo(t).status),
      escapeCsv(t.assigned || ""),
      escapeCsv(timeAgo(t.created_time || t.start_time || t.created_at)),
    ]);

    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `tickets_export_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Pagination calculations
  const totalPages = Math.ceil(filtered.length / pageSize);
  const paginatedTickets = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const visibleCount = Object.values(visibleColumns).filter(Boolean).length + 2;

  // Render individual table cell based on colKey
  const renderRawTableCell = (colKey: string, ticket: Ticket, slaInfo: any) => {
    switch (colKey) {
      case "ticket_id":
        return (
          <td
            key="ticket_id"
            style={{ width: `${colWidths.ticket_id}px`, minWidth: `${colWidths.ticket_id}px` }}
            className="px-3 py-2 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={ticket.ticket_id}
          >
            <Link
              href={`/tickets/${ticket.id}`}
              onClick={(e) => e.stopPropagation()}
              className="block w-full truncate text-teal-600 hover:underline hover:text-teal-800 cursor-pointer"
            >
              {ticket.ticket_id}
            </Link>
          </td>
        );

      case "request_code":
        return (
          <td
            key="request_code"
            style={{ width: `${colWidths.request_code}px`, minWidth: `${colWidths.request_code}px` }}
            className="px-3 py-2 whitespace-nowrap text-sm font-normal border-b border-slate-200"
          >
            {(() => {
              const reqCode = getTicketRequestCode(ticket as any);
              if (!reqCode) return <span className="text-slate-400">—</span>;
              return (
                <Link
                  href={`/requests?search=${encodeURIComponent(reqCode)}`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1 font-mono text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold hover:bg-blue-100 hover:text-blue-800 transition cursor-pointer"
                  title={`Xem chi tiết yêu cầu: ${reqCode}`}
                >
                  <span>{reqCode}</span>
                </Link>
              );
            })()}
          </td>
        );

      case "request_status":
        return (
          <td
            key="request_status"
            style={{ width: `${colWidths.request_status || 140}px`, minWidth: `${colWidths.request_status || 140}px` }}
            className="px-3 py-2 whitespace-nowrap text-sm font-normal border-b border-slate-200"
          >
            {(() => {
              const reqStatus = getTicketStatus(ticket);
              const reqCode = getTicketRequestCode(ticket as any);
              if (!reqStatus) return <span className="text-slate-400">—</span>;
              if (!reqCode) {
                return (
                  <span className="inline-block text-left" title={`Trạng thái yêu cầu: ${reqStatus}`}>
                    {renderRequestStatusBadge(reqStatus)}
                  </span>
                );
              }
              return (
                <Link
                  href={`/requests?search=${encodeURIComponent(reqCode)}`}
                  onClick={(e) => e.stopPropagation()}
                  className="inline-block text-left cursor-pointer transition-transform hover:scale-105 active:scale-95"
                  title={`Xem chi tiết yêu cầu: ${reqCode} (${reqStatus})`}
                >
                  {renderRequestStatusBadge(reqStatus)}
                </Link>
              );
            })()}
          </td>
        );

      case "title":
        return (
          <td
            key="title"
            style={{ width: `${colWidths.title}px`, minWidth: `${colWidths.title}px` }}
            className="px-3 py-2 text-slate-800 font-normal truncate whitespace-nowrap text-sm border-b border-slate-200"
            title={ticket.title}
          >
            <Link
              href={`/tickets/${ticket.id}`}
              onClick={(e) => e.stopPropagation()}
              className="block w-full truncate text-slate-800 hover:text-teal-700 hover:underline cursor-pointer"
            >
              {ticket.title}
            </Link>
          </td>
        );

      case "customer_name":
        return (
          <td
            key="customer_name"
            style={{ width: `${colWidths.customer_name}px`, minWidth: `${colWidths.customer_name}px` }}
            className="px-3 py-2 text-slate-700 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={ticket.customer_name || ""}
          >
            {ticket.customer_name || "—"}
          </td>
        );

      case "customer_short": {
        const shortName = getCustomerShortName(ticket);
        return (
          <td
            key="customer_short"
            style={{ width: `${colWidths.customer_short || 110}px`, minWidth: `${colWidths.customer_short || 110}px` }}
            className="px-3 py-2 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={shortName ? `${shortName} (${ticket.customer_name || ""})` : (ticket.customer_name || "")}
          >
            {shortName ? (
              <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-bold text-xs border border-slate-200 font-mono tracking-tight shadow-2xs">
                {shortName}
              </span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </td>
        );
      }

      case "project_id": {
        const projId = getTicketProjectId(ticket);
        return (
          <td
            key="project_id"
            style={{ width: `${colWidths.project_id || 130}px`, minWidth: `${colWidths.project_id || 130}px` }}
            className="px-3 py-2 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={projId || ""}
          >
            {projId ? (
              <span className="inline-block px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 font-bold text-xs border border-purple-200 font-mono tracking-tight shadow-2xs">
                {projId}
              </span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </td>
        );
      }

      case "creator_name":
        return (
          <td
            key="creator_name"
            style={{ width: `${colWidths.creator_name}px`, minWidth: `${colWidths.creator_name}px` }}
            className="px-3 py-2 text-slate-700 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={ticket.creator_name || ""}
          >
            {ticket.creator_name || "—"}
          </td>
        );

      case "created_at":
        return (
          <td
            key="created_at"
            style={{ width: `${colWidths.created_at}px`, minWidth: `${colWidths.created_at}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap text-sm font-normal border-b border-slate-200"
            title={ticket.created_at || ticket.created_time || ""}
          >
            {formatDateTime(ticket.created_at || ticket.created_time, true)}
          </td>
        );

      case "start_time":
        return (
          <td
            key="start_time"
            style={{ width: `${colWidths.start_time}px`, minWidth: `${colWidths.start_time}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap text-sm font-normal border-b border-slate-200"
            title={ticket.start_time || ticket.startTime || ""}
          >
            {formatDateTime(ticket.start_time || ticket.startTime)}
          </td>
        );

      case "resolve_time":
        return (
          <td
            key="resolve_time"
            style={{ width: `${colWidths.resolve_time}px`, minWidth: `${colWidths.resolve_time}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap text-sm font-normal border-b border-slate-200"
            title={getTicketResolveTime(ticket) || ""}
          >
            {formatDateTime(getTicketResolveTime(ticket))}
          </td>
        );

      case "duration":
        return (
          <td
            key="duration"
            style={{ width: `${colWidths.duration}px`, minWidth: `${colWidths.duration}px` }}
            className="px-3 py-2 text-slate-700 whitespace-nowrap text-sm font-medium border-b border-slate-200"
          >
            {formatDuration(ticket)}
          </td>
        );

      case "paused_time":
        return (
          <td
            key="paused_time"
            style={{ width: `${colWidths.paused_time}px`, minWidth: `${colWidths.paused_time}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap text-sm font-normal border-b border-slate-200"
            title={getTicketPausedTime(ticket) || ""}
          >
            {formatDateTime(getTicketPausedTime(ticket))}
          </td>
        );

      case "resumed_time":
        return (
          <td
            key="resumed_time"
            style={{ width: `${colWidths.resumed_time}px`, minWidth: `${colWidths.resumed_time}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap text-sm font-normal border-b border-slate-200"
            title={getTicketResumedTime(ticket) || ""}
          >
            {formatDateTime(getTicketResumedTime(ticket))}
          </td>
        );

      case "pause_duration":
        return (
          <td
            key="pause_duration"
            style={{ width: `${colWidths.pause_duration}px`, minWidth: `${colWidths.pause_duration}px` }}
            className="px-3 py-2 text-slate-700 whitespace-nowrap text-sm font-medium border-b border-slate-200"
          >
            {formatPauseDuration(ticket)}
          </td>
        );

      case "work_duration":
        return (
          <td
            key="work_duration"
            style={{ width: `${colWidths.work_duration}px`, minWidth: `${colWidths.work_duration}px` }}
            className="px-3 py-2 whitespace-nowrap text-sm font-medium border-b border-slate-200"
            title="Thời gian làm việc = Duration - Pause duration"
          >
            <span className="text-teal-700 font-semibold">{formatWorkDuration(ticket)}</span>
          </td>
        );

      case "sla_time":
        return (
          <td
            key="sla_time"
            style={{ width: `${colWidths.sla_time}px`, minWidth: `${colWidths.sla_time}px` }}
            className="px-3 py-2 text-slate-700 whitespace-nowrap text-sm font-medium border-b border-slate-200"
          >
            <div className="flex flex-col min-w-0" title={slaInfo.deadlineLabel !== "—" ? `Hạn xử lý SLA: ${slaInfo.deadlineLabel}` : undefined}>
              <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold border border-slate-200 inline-block w-fit">
                {slaInfo.durationLabel}
              </span>
              {slaInfo.deadlineLabel !== "—" && (
                <span className="text-[10px] text-slate-400 font-normal leading-tight mt-0.5 truncate">
                  Hạn: {slaInfo.deadlineLabel}
                </span>
              )}
            </div>
          </td>
        );

      case "contract_no":
        return (
          <td
            key="contract_no"
            style={{ width: `${colWidths.contract_no}px`, minWidth: `${colWidths.contract_no}px` }}
            className="px-3 py-2 text-slate-500 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={ticket.contract_no || ""}
          >
            {ticket.contract_no || "—"}
          </td>
        );

      case "tt_type":
        return (
          <td
            key="tt_type"
            style={{ width: `${colWidths.tt_type}px`, minWidth: `${colWidths.tt_type}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={ticket.tt_type || ""}
          >
            {ticket.tt_type || "—"}
          </td>
        );

      case "contract_scope":
        return (
          <td
            key="contract_scope"
            style={{ width: `${colWidths.contract_scope}px`, minWidth: `${colWidths.contract_scope}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={ticket.contract_scope || ""}
          >
            {ticket.contract_scope || "—"}
          </td>
        );

      case "category":
        return (
          <td
            key="category"
            style={{ width: `${colWidths.category}px`, minWidth: `${colWidths.category}px` }}
            className="px-3 py-2 text-slate-600 whitespace-nowrap truncate text-sm font-normal border-b border-slate-200"
            title={ticket.category || ""}
          >
            {ticket.category || "—"}
          </td>
        );

      case "priority":
        return (
          <td
            key="priority"
            style={{ width: `${colWidths.priority}px`, minWidth: `${colWidths.priority}px` }}
            className="px-3 py-2 whitespace-nowrap border-b border-slate-200"
          >
            {renderPriorityBadge(ticket.priority)}
          </td>
        );

      case "tt_status":
        return (
          <td
            key="tt_status"
            style={{ width: `${colWidths.tt_status}px`, minWidth: `${colWidths.tt_status}px` }}
            className="px-3 py-2 whitespace-nowrap border-b border-slate-200"
          >
            {renderStatusBadge(ticket.tt_status)}
          </td>
        );

      case "sla_status":
        return (
          <td
            key="sla_status"
            style={{ width: `${colWidths.sla_status}px`, minWidth: `${colWidths.sla_status}px` }}
            className="px-3 py-2 whitespace-nowrap border-b border-slate-200"
          >
            {renderSlaStatusBadge(slaInfo.status)}
          </td>
        );

      case "assigned": {
        const people = getTicketAssignedRoles(ticket);
        const visiblePeople = people.slice(0, 4);
        const overflowPeople = people.slice(4);
        const fullTooltip = people
          .map((p) => `${p.name} (${p.role === "lead" ? "Phụ trách" : "Hỗ trợ"})`)
          .join(", ");

        return (
          <td
            key="assigned"
            style={{ width: `${colWidths.assigned}px`, minWidth: `${colWidths.assigned}px` }}
            className="px-3 py-1.5 text-slate-700 whitespace-nowrap overflow-visible text-sm font-normal border-b border-slate-200"
            title={fullTooltip}
          >
            {people.length === 0 ? (
              <span className="text-slate-300">—</span>
            ) : (
              <div className="flex items-center -space-x-1.5">
                {visiblePeople.map((person, idx) => {
                  const meta = staffAvatarLookup.get(person.name.toLowerCase());
                  const roleLabel = person.role === "lead" ? "Phụ trách" : "Hỗ trợ";
                  return (
                    <div
                      key={`${person.name}-${idx}`}
                      className="relative group/av inline-flex"
                      title={`${person.name} (${roleLabel}${meta?.department ? ` · ${meta.department}` : ""})`}
                    >
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white overflow-hidden shadow-2xs ring-2 transition-transform duration-150 group-hover/av:scale-110 group-hover/av:z-30 ${
                          person.role === "lead" ? "ring-blue-500" : "ring-teal-400"
                        } ${meta?.avatarUrl ? "bg-slate-100" : getAssigneeColor(person.name)}`}
                      >
                        {meta?.avatarUrl ? (
                          <img
                            src={meta.avatarUrl}
                            alt={person.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          getAssigneeInitials(person.name)
                        )}
                      </span>
                      {/* Hover tooltip showing full name & role */}
                      <div className="pointer-events-none opacity-0 invisible group-hover/av:opacity-100 group-hover/av:visible transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-50 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white shadow-lg whitespace-nowrap text-left">
                        <div className="text-[11px] font-bold leading-tight">{person.name}</div>
                        <div className="text-[10px] text-slate-300 leading-tight mt-0.5 flex items-center gap-1">
                          <span
                            className={`w-1.5 h-1.5 rounded-full inline-block ${
                              person.role === "lead" ? "bg-blue-400" : "bg-teal-400"
                            }`}
                          />
                          <span>
                            {roleLabel}
                            {meta?.department ? ` · ${meta.department}` : ""}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {overflowPeople.length > 0 && (
                  <div
                    className="relative group/av inline-flex"
                    title={overflowPeople.map((p) => p.name).join(", ")}
                  >
                    <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 ring-2 ring-white flex items-center justify-center text-[10px] font-bold">
                      +{overflowPeople.length}
                    </span>
                    <div className="pointer-events-none opacity-0 invisible group-hover/av:opacity-100 group-hover/av:visible transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-50 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white shadow-lg whitespace-nowrap text-[11px] space-y-0.5">
                      {overflowPeople.map((p, i) => (
                        <div key={i} className="font-semibold">
                          {p.name}{" "}
                          <span className="text-slate-400 font-normal">
                            ({p.role === "lead" ? "Phụ trách" : "Hỗ trợ"})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </td>
        );
      }

      case "updated_at":
        return (
          <td
            key="updated_at"
            style={{ width: `${colWidths.updated_at}px`, minWidth: `${colWidths.updated_at}px` }}
            className="px-3 py-2 text-slate-500 whitespace-nowrap text-sm font-normal border-b border-slate-200"
          >
            {timeAgo(ticket.created_time || ticket.start_time || ticket.created_at)}
          </td>
        );

      default:
        return null;
    }
  };

  const renderTableCell = (colKey: string, ticket: Ticket, slaInfo: any, isSelectedRow: boolean) => {
    const cell = renderRawTableCell(colKey, ticket, slaInfo);
    if (!cell) return null;
    const isFrozen = isTicketColFrozen(colKey);
    const isLast = isLastTicketFrozenCol(colKey);
    const leftOffset = getTicketColLeftOffset(colKey);
    const stickyBg = isSelectedRow ? "bg-[#FEF3C7]" : "bg-white group-hover:bg-slate-50";

    const baseClass = (cell.props as any).className || "";
    const selectedClass = isSelectedRow ? "bg-[#FEF3C7]" : "";

    if (!isFrozen) {
      if (isSelectedRow) {
        return {
          ...cell,
          props: {
            ...cell.props,
            className: `${baseClass} ${selectedClass}`.trim(),
          },
        };
      }
      return cell;
    }

    return {
      ...cell,
      props: {
        ...cell.props,
        style: {
          ...((cell.props as any).style || {}),
          left: `${leftOffset}px`,
        },
        className: `${baseClass} sticky z-10 ${stickyBg} ${
          isLast ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
        }`.trim(),
      },
    };
  };

  return (
    <MainLayout>
      {/* Header Block Banner */}
      <div className="flex items-center justify-between gap-3 mb-3 bg-gradient-to-r from-teal-800/90 via-teal-900/95 to-slate-900/95 backdrop-blur-md border border-teal-700/30 text-white py-3.5 px-5 rounded-2xl shadow-[0_4px_20px_rgba(13,148,136,0.15)] relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_-20%,rgba(20,184,166,0.15),transparent_60%)] pointer-events-none" />
        <div className="flex items-center gap-3 relative z-10">
          <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-xs flex items-center justify-center text-white border border-white/20 shrink-0">
            <Ticket size={18} className="text-white" />
          </div>
          <div className="space-y-0 text-left">
            <h1 className="text-[18px] font-semibold tracking-tight leading-tight text-white">Quản lý Ticket</h1>
            <p className="text-sm text-teal-200/70 font-normal leading-normal">Trang chủ &nbsp;/&nbsp; Ticket</p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-1 justify-end relative z-10">
          {/* Search Input inside Header */}
          <div className="relative w-full max-w-[340px]">
            <input
              ref={searchInputRef}
              value={search}
              onChange={(e) => { setSearch(e.target.value); setCurrentPage(1); }}
              type="text"
              placeholder="Tìm kiếm ticket, khách hàng, người tạo..."
              className="h-9 w-full rounded-xl border border-white/10 bg-white/5 pl-9 pr-14 text-sm text-white placeholder-white/40 outline-none focus:bg-white/10 focus:border-white/20 shadow-inner transition font-normal"
            />
            <div className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/50 pointer-events-none">
              <Search size={14} />
            </div>
            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 text-white/40">
              {search ? (
                <button
                  type="button"
                  onClick={() => { setSearch(""); setCurrentPage(1); }}
                  className="p-0.5 text-white/60 hover:text-white rounded-md hover:bg-white/10 transition cursor-pointer"
                  title="Xóa tìm kiếm"
                >
                  <X size={14} />
                </button>
              ) : (
                <span className="text-[8px] font-normal border border-white/10 rounded px-1 py-0.5 bg-white/5 shadow-2xs">Ctrl + K</span>
              )}
            </div>
          </div>

          <button
            onClick={handleExport}
            className="h-9 px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-sm font-normal flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download size={14} className="text-white" />
            Xuất Excel
          </button>
          
          {canCreateTicket && (
            <button
              onClick={() => router.push("/tickets/create")}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-500 hover:to-orange-600 border border-amber-300/40 text-slate-950 text-sm font-semibold flex items-center gap-1.5 transition shadow-[0_0_15px_rgba(245,158,11,0.35)] hover:shadow-[0_0_20px_rgba(245,158,11,0.5)] cursor-pointer relative overflow-hidden"
            >
              <Plus size={14} className="text-slate-950" />
              <span>Tạo Ticket</span>
              <span className="absolute top-1 right-1 text-[8px] opacity-80 animate-pulse text-slate-900">✦</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Filter Bar: Assigned to me, Created by me, TT Status, Bộ lọc nâng cao */}
      <div className="flex flex-wrap items-center gap-2.5 mb-3">
        {/* 1. Assigned to me */}
        <button
          type="button"
          onClick={() => {
            setAssignedToMe((prev) => !prev);
            setCurrentPage(1);
          }}
          className={`h-[44px] px-4 rounded-xl border text-sm font-medium flex items-center gap-2 transition shadow-2xs cursor-pointer ${
            assignedToMe
              ? "border-teal-600 bg-teal-600 text-white shadow-sm"
              : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
          }`}
          title="Lọc các ticket được phân công cho bạn"
        >
          <UserCheck size={15} className={assignedToMe ? "text-white" : "text-teal-600"} />
          <span>Assigned to me</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[11px] font-bold ${
              assignedToMe ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {assignedToMeCount}
          </span>
        </button>

        {/* 2. Created by dropdown list */}
        <div className="w-full sm:w-52">
          <FilterDropdown
            label="Created by"
            options={availableCreators}
            value={filters.creator}
            counts={filterCounts.creator}
            onChange={(v) => { setFilter("creator")(v); setCurrentPage(1); }}
          />
        </div>

        {/* 3. TT Status (kept outside on filter bar) */}
        <div className="w-full sm:w-52">
          <FilterDropdown
            label="TT Status"
            options={TT_STATUS_OPTIONS}
            value={filters.tt_status}
            counts={filterCounts.tt_status}
            onChange={(v) => { setFilter("tt_status")(v); setCurrentPage(1); }}
          />
        </div>

        {/* 4. Bộ lọc nâng cao + Reset */}
        <div className="flex items-center gap-2 sm:ml-auto w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            className={`flex-1 sm:flex-initial min-w-[180px] h-[44px] flex items-center justify-between gap-2 border rounded-xl px-3.5 text-sm font-medium transition shadow-2xs cursor-pointer ${
              showAdvancedFilters || advancedFiltersCount > 0
                ? "border-teal-500 bg-teal-50/40 text-teal-800"
                : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
            }`}
          >
            <div className="flex items-center gap-1.5 truncate">
              <SlidersHorizontal size={14} className={advancedFiltersCount > 0 ? "text-teal-600" : "text-slate-400"} />
              <span className="truncate">Bộ lọc nâng cao</span>
              {advancedFiltersCount > 0 && (
                <span className="px-1.5 py-0.2 text-[10px] font-bold bg-teal-600 text-white rounded-full shrink-0">
                  {advancedFiltersCount}
                </span>
              )}
            </div>
            <ChevronDown size={13} className={`text-slate-400 shrink-0 transition-transform ${showAdvancedFilters ? "rotate-180" : ""}`} />
          </button>

          {activeFiltersCount > 0 && (
            <button
              type="button"
              onClick={() => { clearAllFilters(); setCurrentPage(1); }}
              className="h-[44px] px-3 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200/50 text-teal-700 flex items-center justify-center transition shadow-2xs cursor-pointer"
              title="Đặt lại tất cả bộ lọc"
            >
              <RotateCcw size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Advanced Filters Panel */}
      {showAdvancedFilters && (
        <div className="mb-3.5 bg-white border border-teal-200/80 rounded-2xl p-4 shadow-md animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200/60 flex items-center justify-center text-teal-700">
                <SlidersHorizontal size={15} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Bộ lọc nâng cao</h3>
                <p className="text-xs text-slate-400">Lọc chi tiết danh sách ticket theo phân loại, ưu tiên, SLA, khách hàng, hợp đồng, người tạo và thời gian</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {advancedFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={clearAdvancedFilters}
                  className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg transition border border-slate-200 hover:border-red-200 cursor-pointer flex items-center gap-1"
                >
                  <RotateCcw size={12} />
                  <span>Xóa bộ lọc nâng cao</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAdvancedFilters(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition cursor-pointer"
                title="Đóng bộ lọc"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Moved Ticket Classification Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mb-3.5 pb-3.5 border-b border-slate-100">
            <FilterDropdown
              label="TT Type"
              options={TT_TYPE_OPTIONS}
              value={filters.tt_type}
              counts={filterCounts.tt_type}
              onChange={(v) => { setFilter("tt_type")(v); setCurrentPage(1); }}
            />
            <FilterDropdown
              label="Contract Scope"
              options={CONTRACT_SCOPE_OPTIONS}
              value={filters.contract_scope}
              counts={filterCounts.contract_scope}
              onChange={(v) => { setFilter("contract_scope")(v); setCurrentPage(1); }}
            />
            <FilterDropdown
              label="Category"
              options={CATEGORY_OPTIONS}
              value={filters.category}
              counts={filterCounts.category}
              onChange={(v) => { setFilter("category")(v); setCurrentPage(1); }}
            />
            <FilterDropdown
              label="Priority"
              options={PRIORITY_OPTIONS}
              value={filters.priority}
              counts={filterCounts.priority}
              onChange={(v) => { setFilter("priority")(v); setCurrentPage(1); }}
            />
            <FilterDropdown
              label="SLA Status"
              options={SLA_STATUS_OPTIONS}
              value={filters.sla_status}
              counts={filterCounts.sla_status}
              onChange={(v) => { setFilter("sla_status")(v); setCurrentPage(1); }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. Khách hàng */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1">
                <Building2 size={13} className="text-teal-600" />
                <span>Khách hàng</span>
              </label>
              <CustomerSearchSelect
                value={filters.customer}
                valueKey="name"
                customers={allFilterCustomers}
                allowAll={true}
                allLabel="-- Tất cả khách hàng --"
                placeholder="Tìm và chọn khách hàng..."
                onChange={(val, cust) => {
                  setFilter("customer")(cust?.name || val || "");
                  setCurrentPage(1);
                }}
              />
            </div>

            {/* 2. Hợp đồng */}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wide flex items-center gap-1">
                <FileText size={13} className="text-teal-600" />
                <span>Hợp đồng</span>
              </label>
              <ContractSearchSelect
                value={filters.contract}
                contracts={allFilterContracts}
                allowAll={true}
                allLabel="-- Tất cả hợp đồng --"
                placeholder="Tìm và chọn hợp đồng..."
                onChange={(val) => {
                  setFilter("contract")(val || "");
                  setCurrentPage(1);
                }}
              />
            </div>

            {/* 3. Khoảng thời gian tạo */}
            <div className="space-y-1 sm:col-span-2 bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                  <Calendar size={13} className="text-teal-600" />
                  <span>Khoảng thời gian tạo</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const today = new Date().toISOString().slice(0, 10);
                      setFilters((p) => ({ ...p, createdAtFrom: today, createdAtTo: today }));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-0.5 text-[11px] font-medium bg-white hover:bg-teal-50 hover:text-teal-700 border border-slate-200 rounded-md transition cursor-pointer"
                  >
                    Hôm nay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
                      setFilters((p) => ({ ...p, createdAtFrom: sevenDaysAgo, createdAtTo: now.toISOString().slice(0, 10) }));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-0.5 text-[11px] font-medium bg-white hover:bg-teal-50 hover:text-teal-700 border border-slate-200 rounded-md transition cursor-pointer"
                  >
                    7 ngày qua
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
                      setFilters((p) => ({ ...p, createdAtFrom: firstDayOfMonth, createdAtTo: now.toISOString().slice(0, 10) }));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-0.5 text-[11px] font-medium bg-white hover:bg-teal-50 hover:text-teal-700 border border-slate-200 rounded-md transition cursor-pointer"
                  >
                    Tháng này
                  </button>
                  {(filters.createdAtFrom || filters.createdAtTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilters((p) => ({ ...p, createdAtFrom: "", createdAtTo: "" }));
                        setCurrentPage(1);
                      }}
                      className="px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:text-red-600 transition cursor-pointer"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 shrink-0 w-16">Từ ngày:</span>
                  <input
                    type="date"
                    value={filters.createdAtFrom}
                    onChange={(e) => { setFilter("createdAtFrom")(e.target.value); setCurrentPage(1); }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 shrink-0 w-16">Đến ngày:</span>
                  <input
                    type="date"
                    value={filters.createdAtTo}
                    onChange={(e) => { setFilter("createdAtTo")(e.target.value); setCurrentPage(1); }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition"
                  />
                </div>
              </div>
            </div>

            {/* 4. Khoảng thời gian đóng (Thời gian đóng) */}
            <div className="space-y-1 sm:col-span-2 bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="text-[11px] font-semibold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                  <Calendar size={13} className="text-teal-600" />
                  <span>Khoảng thời gian đóng (Hoàn thành ticket)</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const today = new Date().toISOString().slice(0, 10);
                      setFilters((p) => ({ ...p, closedAtFrom: today, closedAtTo: today }));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-0.5 text-[11px] font-medium bg-white hover:bg-teal-50 hover:text-teal-700 border border-slate-200 rounded-md transition cursor-pointer"
                  >
                    Hôm nay
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const sevenDaysAgo = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
                      setFilters((p) => ({ ...p, closedAtFrom: sevenDaysAgo, closedAtTo: now.toISOString().slice(0, 10) }));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-0.5 text-[11px] font-medium bg-white hover:bg-teal-50 hover:text-teal-700 border border-slate-200 rounded-md transition cursor-pointer"
                  >
                    7 ngày qua
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const firstDayOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
                      setFilters((p) => ({ ...p, closedAtFrom: firstDayOfMonth, closedAtTo: now.toISOString().slice(0, 10) }));
                      setCurrentPage(1);
                    }}
                    className="px-2 py-0.5 text-[11px] font-medium bg-white hover:bg-teal-50 hover:text-teal-700 border border-slate-200 rounded-md transition cursor-pointer"
                  >
                    Tháng này
                  </button>
                  {(filters.closedAtFrom || filters.closedAtTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilters((p) => ({ ...p, closedAtFrom: "", closedAtTo: "" }));
                        setCurrentPage(1);
                      }}
                      className="px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:text-red-600 transition cursor-pointer"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 shrink-0 w-16">Từ ngày:</span>
                  <input
                    type="date"
                    value={filters.closedAtFrom}
                    onChange={(e) => { setFilter("closedAtFrom")(e.target.value); setCurrentPage(1); }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 shrink-0 w-16">Đến ngày:</span>
                  <input
                    type="date"
                    value={filters.closedAtTo}
                    onChange={(e) => { setFilter("closedAtTo")(e.target.value); setCurrentPage(1); }}
                    className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 outline-none focus:border-teal-500 focus:ring-1 focus:ring-teal-500 transition"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Active Filter Chips */}
      {activeFiltersCount > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3 px-1">
          <span className="text-xs font-semibold text-slate-500 mr-1">Đang lọc:</span>
          {filters.customer && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-50 text-teal-800 border border-teal-200">
              <Building2 size={11} className="text-teal-600" />
              <span>Khách hàng: <b>{filters.customer}</b></span>
              <button type="button" onClick={() => setFilter("customer")("")} className="hover:text-teal-950 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          )}
          {filters.contract && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-50 text-teal-800 border border-teal-200">
              <FileText size={11} className="text-teal-600" />
              <span>Hợp đồng: <b>{filters.contract}</b></span>
              <button type="button" onClick={() => setFilter("contract")("")} className="hover:text-teal-950 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          )}
          {filters.creator.map((creator) => (
            <span key={creator} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-50 text-teal-800 border border-teal-200">
              <User size={11} className="text-teal-600" />
              <span>Người tạo: <b>{creator}</b></span>
              <button type="button" onClick={() => removeArrayFilterItem("creator", creator)} className="hover:text-teal-950 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
          {(filters.createdAtFrom || filters.createdAtTo) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-50 text-teal-800 border border-teal-200">
              <Calendar size={11} className="text-teal-600" />
              <span>Tạo: <b>{filters.createdAtFrom || "..."} → {filters.createdAtTo || "..."}</b></span>
              <button type="button" onClick={() => setFilters(p => ({ ...p, createdAtFrom: "", createdAtTo: "" }))} className="hover:text-teal-950 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          )}
          {(filters.closedAtFrom || filters.closedAtTo) && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-50 text-teal-800 border border-teal-200">
              <Calendar size={11} className="text-teal-600" />
              <span>Đóng: <b>{filters.closedAtFrom || "..."} → {filters.closedAtTo || "..."}</b></span>
              <button type="button" onClick={() => setFilters(p => ({ ...p, closedAtFrom: "", closedAtTo: "" }))} className="hover:text-teal-950 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          )}
          {filters.tt_type.map((type) => (
            <span key={type} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span>Loại: <b>{type}</b></span>
              <button type="button" onClick={() => removeArrayFilterItem("tt_type", type)} className="hover:text-slate-900 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
          {filters.tt_status.map((status) => (
            <span key={status} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span>Trạng thái: <b>{status}</b></span>
              <button type="button" onClick={() => removeArrayFilterItem("tt_status", status)} className="hover:text-slate-900 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
          {filters.priority.map((pri) => (
            <span key={pri} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span>Ưu tiên: <b>{pri}</b></span>
              <button type="button" onClick={() => removeArrayFilterItem("priority", pri)} className="hover:text-slate-900 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
          {filters.category.map((cat) => (
            <span key={cat} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span>Danh mục: <b>{cat}</b></span>
              <button type="button" onClick={() => removeArrayFilterItem("category", cat)} className="hover:text-slate-900 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
          {filters.contract_scope.map((scope) => (
            <span key={scope} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span>Scope: <b>{scope}</b></span>
              <button type="button" onClick={() => removeArrayFilterItem("contract_scope", scope)} className="hover:text-slate-900 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
          {filters.sla_status.map((sla) => (
            <span key={sla} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
              <span>SLA: <b>{sla}</b></span>
              <button type="button" onClick={() => removeArrayFilterItem("sla_status", sla)} className="hover:text-slate-900 p-0.5 cursor-pointer"><X size={11} /></button>
            </span>
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs text-red-600 hover:underline font-medium ml-1 cursor-pointer"
          >
            Xóa tất cả
          </button>
        </div>
      )}

      {/* Selected Items Action Bar */}
      {selectedRowIds.length > 0 && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 mb-3 bg-red-50 border border-red-200 rounded-xl animate-in fade-in slide-in-from-top-1 shadow-2xs">
          <div className="flex items-center gap-2 text-sm text-red-800 font-medium">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            <span>Đang chọn <b>{selectedRowIds.length}</b> ticket</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedRowIds([])}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-white border border-transparent hover:border-slate-200 transition cursor-pointer"
            >
              Hủy chọn
            </button>
            {canDeleteTicket && (
              <button
                onClick={handleBulkDelete}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-600 hover:bg-red-700 text-white flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <Trash2 size={12} />
                <span>Xóa {selectedRowIds.length} ticket đã chọn</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Table Toolbar & Column Template Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5 px-0.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Template Dropdown */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 font-medium shadow-2xs">
            <Layout size={13} className="text-teal-600" />
            <span className="text-slate-500">Mẫu hiển thị:</span>
            <select
              value={activeTemplateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
              className="bg-transparent font-semibold text-slate-800 outline-none cursor-pointer hover:text-teal-700"
            >
              <optgroup label="Mẫu hệ thống">
                {SYSTEM_TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </optgroup>
              {templates.some(t => !t.isSystem) && (
                <optgroup label="Mẫu tùy chỉnh của bạn">
                  {templates.filter(t => !t.isSystem).map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Column Settings Button */}
          <button
            type="button"
            onClick={() => setIsConfigModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-200 hover:border-teal-500 text-slate-700 hover:text-teal-700 rounded-xl text-xs font-semibold shadow-2xs transition cursor-pointer"
          >
            <SlidersHorizontal size={13} className="text-slate-400" />
            <span>Tùy chỉnh cột ({Object.values(visibleColumns).filter(Boolean).length}/{DEFAULT_COLUMN_ORDER.length})</span>
          </button>

          {/* Reset to Default */}
          <button
            type="button"
            onClick={handleResetToDefault}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer border border-transparent hover:border-slate-200"
            title="Khôi phục thứ tự, độ rộng và hiển thị về mặc định ban đầu"
          >
            <RotateCcw size={12} />
            <span>Trả về default</span>
          </button>

          {/* Lock / Unlock Column Button */}
          {selectedColKey && (
            <button
              type="button"
              onClick={() => {
                if (lockedColKey === selectedColKey) {
                  setLockedColKey(null);
                } else {
                  setLockedColKey(selectedColKey);
                }
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shadow-2xs transition cursor-pointer border ${
                lockedColKey === selectedColKey
                  ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-600 shadow-amber-200"
                  : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 hover:border-teal-500"
              }`}
              title={
                lockedColKey === selectedColKey
                  ? `Mở khóa cột ${COLUMN_LABELS[selectedColKey] || selectedColKey}`
                  : `Khóa cột đến "${COLUMN_LABELS[selectedColKey] || selectedColKey}" khi cuộn ngang`
              }
            >
              {lockedColKey === selectedColKey ? (
                <>
                  <Unlock size={13} className="shrink-0 text-white" />
                  <span>Mở khóa ({COLUMN_LABELS[selectedColKey] || selectedColKey})</span>
                </>
              ) : (
                <>
                  <Lock size={13} className="shrink-0 text-teal-600" />
                  <span>Khóa cột: <b>{COLUMN_LABELS[selectedColKey] || selectedColKey}</b></span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="text-[11px] text-slate-500 hidden sm:block">
          💡 <span className="font-medium text-slate-600">Bấm cột để chọn khóa</span> • <span className="font-medium text-slate-600">Kéo thả tiêu đề</span> để đổi vị trí • <span className="font-medium text-slate-600">Kéo viền phải</span> để chỉnh kích thước
        </div>
      </div>

      {/* Redesigned Table Card with Column Resizing & Vertical Grid Borders */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-220px)] min-h-[300px]">
          <table className="w-full text-sm text-left border-collapse font-normal table-fixed">
            <thead className="sticky top-0 z-20">
              <tr className="bg-slate-50 divide-x divide-slate-200">
                {/* Select All Checkbox */}
                <th 
                  style={{ 
                    width: `${colWidths.select}px`, 
                    minWidth: `${colWidths.select}px`,
                    left: isTicketColFrozen("select") ? 0 : undefined,
                  }}
                  className={`px-3 py-2.5 text-center sticky top-0 bg-slate-50 border-b border-r border-slate-200 ${
                    isTicketColFrozen("select") ? "z-30 left-0" : "z-20"
                  }`}
                >
                  <input 
                    type="checkbox" 
                    checked={paginatedTickets.length > 0 && paginatedTickets.every(t => selectedRowIds.includes(t.id || t.ticket_id))}
                    onChange={() => {
                      const pageIds = paginatedTickets.map(t => t.id || t.ticket_id);
                      const isAllPageSelected = pageIds.every(id => selectedRowIds.includes(id));
                      if (isAllPageSelected) {
                        setSelectedRowIds(prev => prev.filter(id => !pageIds.includes(id)));
                      } else {
                        setSelectedRowIds(prev => Array.from(new Set([...prev, ...pageIds])));
                      }
                    }}
                    className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer" 
                  />
                </th>

                {/* Dynamic Draggable & Resizable Column Headers */}
                {columnOrder.map((colKey) => {
                  if (!visibleColumns[colKey]) return null;
                  const label = COLUMN_LABELS[colKey] || colKey;
                  const isDragging = draggedColKey === colKey;
                  const isDragOver = dragOverColKey === colKey;
                  const isFrozen = isTicketColFrozen(colKey);
                  const isLastFrozen = isLastTicketFrozenCol(colKey);
                  const leftOffset = getTicketColLeftOffset(colKey);
                  const isSelected = selectedColKey === colKey;

                  return (
                    <th
                      key={colKey}
                      draggable
                      onDragStart={(e) => handleHeaderDragStart(e, colKey)}
                      onDragOver={(e) => handleHeaderDragOver(e, colKey)}
                      onDrop={(e) => handleHeaderDrop(e, colKey)}
                      onDragEnd={() => { setDraggedColKey(null); setDragOverColKey(null); }}
                      onClick={() => setSelectedColKey(colKey)}
                      style={{ 
                        width: `${colWidths[colKey] || 120}px`, 
                        minWidth: `${colWidths[colKey] || 120}px`,
                        left: isFrozen ? `${leftOffset}px` : undefined,
                      }}
                      className={`relative px-3 py-2.5 text-sm font-medium text-slate-700 normal-case whitespace-nowrap sticky top-0 transition-colors select-none cursor-pointer group ${
                        isFrozen ? "z-30 bg-slate-100" : "z-20 bg-slate-50"
                      } ${
                        isSelected ? "ring-2 ring-inset ring-teal-500 font-bold bg-teal-50/80 text-teal-950" : ""
                      } ${
                        isLastFrozen ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : "border-r border-slate-200"
                      } border-b border-slate-200 ${
                        isDragging ? "opacity-30 bg-teal-50" : ""
                      } ${isDragOver ? "bg-teal-100 border-l-2 border-l-teal-600 shadow-inner" : ""}`}
                      title="Bấm để chọn cột cần khóa • Kéo thả để đổi thứ tự • Kéo viền phải để chỉnh kích thước"
                    >
                      <div className="flex items-center justify-between gap-1 pr-1.5">
                        <div className="flex items-center gap-1.5 truncate">
                          {isFrozen && <Lock size={12} className="text-amber-600 shrink-0" />}
                          <span className="truncate">{label}</span>
                        </div>
                        <GripVertical size={12} className="text-slate-300 opacity-0 group-hover:opacity-100 transition shrink-0 cursor-grab" />
                      </div>
                      <div
                        draggable={false}
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          handleMouseDown(colKey, e);
                        }}
                        className="absolute top-0 right-0 h-full w-2 cursor-col-resize hover:bg-teal-500/50 active:bg-teal-600 transition-colors z-40"
                      />
                    </th>
                  );
                })}

                {/* Actions / Column Settings Header */}
                <th 
                  style={{ width: `${colWidths.actions}px`, minWidth: `${colWidths.actions}px` }}
                  className="px-2 py-2.5 text-center whitespace-nowrap relative sticky top-0 z-20 bg-slate-50 border-b border-slate-200" 
                >
                  <button 
                    type="button"
                    onClick={() => setIsConfigModalOpen(true)}
                    className="p-1 hover:bg-slate-200/70 text-slate-500 hover:text-teal-700 rounded-lg transition cursor-pointer"
                    title="Cấu hình hiển thị cột & Template"
                  >
                    <Settings size={15} className="mx-auto" />
                  </button>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 text-slate-700 text-sm font-normal">
              {loading ? (
                <tr>
                  <td colSpan={visibleCount} className="px-6 py-12 text-center text-slate-500 text-sm font-normal border-b border-slate-200">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-4.5 h-4.5 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                      <span className="text-sm text-slate-600 font-normal">Đang tải ticket...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedTickets.length === 0 ? (
                <tr>
                  <td colSpan={visibleCount} className="px-6 py-12 text-center text-slate-400 text-sm font-normal border-b border-slate-200">
                    {tickets.length === 0
                      ? "Chưa có ticket nào. Tạo ticket mới để bắt đầu."
                      : "Không tìm thấy ticket phù hợp với bộ lọc."}
                  </td>
                </tr>
              ) : (
                paginatedTickets.map((ticket, index) => {
                  const slaInfo = getTicketSlaInfo(ticket);
                  const ticketKey = String(ticket.id || ticket.ticket_id || index);
                  const isSelectedRow = selectedTicketId === ticketKey;
                  const isSelectFrozen = isTicketColFrozen("select");

                  return (
                    <tr 
                      key={ticket.id || index} 
                      onClick={() => setSelectedTicketId(ticketKey)}
                      className={`group transition text-sm font-normal divide-x divide-slate-200 cursor-pointer ${
                        isSelectedRow ? "bg-[#FEF3C7] hover:bg-[#FDE68A]" : "hover:bg-slate-50/70"
                      }`}
                    >
                      {/* Checkbox */}
                      <td 
                        style={{ 
                          width: `${colWidths.select}px`, 
                          minWidth: `${colWidths.select}px`,
                          left: isSelectFrozen ? 0 : undefined,
                        }} 
                        className={`px-3 py-2 text-center whitespace-nowrap border-b border-slate-200 ${
                          isSelectFrozen ? `sticky left-0 z-10 ${isSelectedRow ? "bg-[#FEF3C7]" : "bg-white group-hover:bg-slate-50"}` : ""
                        }`}
                      >
                        <input 
                          type="checkbox" 
                          checked={selectedRowIds.includes(ticket.id || ticket.ticket_id)}
                          onChange={(e) => {
                            e.stopPropagation();
                            const targetId = ticket.id || ticket.ticket_id;
                            setSelectedRowIds((prev) =>
                              prev.includes(targetId) ? prev.filter((id) => id !== targetId) : [...prev, targetId]
                            );
                          }}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer" 
                        />
                      </td>

                      {/* Dynamic Columns */}
                      {columnOrder.map((colKey) => {
                        if (!visibleColumns[colKey]) return null;
                        return renderTableCell(colKey, ticket, slaInfo, isSelectedRow);
                      })}

                      {/* Actions */}
                      <td style={{ width: `${colWidths.actions}px`, minWidth: `${colWidths.actions}px` }} className={`px-2 py-2 whitespace-nowrap border-b border-slate-200 ${isSelectedRow ? "bg-[#FEF3C7]" : ""}`}>
                        <div className="flex items-center justify-center gap-1 text-slate-400">
                          <Link
                            href={`/tickets/${ticket.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="hover:text-teal-600 transition p-1.5 rounded-lg hover:bg-teal-50 inline-flex items-center justify-center"
                            title="Chỉnh sửa (Chuột phải để mở tab mới)"
                          >
                            <Pencil size={13} />
                          </Link>
                          {canDeleteTicket && (
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteTicket(ticket);
                              }}
                              disabled={deletingTicketId === (ticket.id || ticket.ticket_id)}
                              className={`hover:text-red-500 transition p-1.5 rounded-lg hover:bg-red-50 cursor-pointer ${
                                deletingTicketId === (ticket.id || ticket.ticket_id) ? "opacity-40 pointer-events-none text-red-300" : ""
                              }`}
                              title="Xóa ticket"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                          <button className="hover:text-slate-700 transition p-1.5 rounded-lg hover:bg-slate-100" title="Thêm">
                            <MoreVertical size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="flex items-center justify-between border-t border-slate-100 bg-white px-6 py-3 rounded-b-2xl">
          {/* Left side: Rows per page selection */}
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Hiển thị</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="border border-slate-200 rounded-lg px-2 py-1 outline-none bg-slate-50 focus:bg-white focus:ring-1 focus:ring-teal-400 transition cursor-pointer font-semibold"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
            </select>
            <span className="ml-2 font-medium">
              {filtered.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} – {Math.min(currentPage * pageSize, filtered.length)} của {filtered.length} ticket
            </span>
          </div>

          {/* Right side: Page numbers */}
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                disabled={currentPage === 1}
                className={`p-1.5 rounded-lg border border-slate-200 transition ${
                  currentPage === 1 ? "opacity-30 pointer-events-none" : "hover:bg-slate-50 text-slate-600"
                }`}
              >
                <ChevronLeft size={14} />
              </button>

              {Array.from({ length: totalPages }).map((_, i) => {
                const pageNum = i + 1;
                const isSelected = pageNum === currentPage;
                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`min-w-[28px] h-7 rounded-lg text-xs font-bold transition border ${
                      isSelected
                        ? "bg-teal-600 border-teal-600 text-white shadow-xs"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {pageNum}
                  </button>
                );
              })}

              <button
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                disabled={currentPage === totalPages}
                className={`p-1.5 rounded-lg border border-slate-200 transition ${
                  currentPage === totalPages ? "opacity-30 pointer-events-none" : "hover:bg-slate-50 text-slate-600"
                }`}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      {modalMode && (
        <TicketFormModal
          mode={modalMode}
          ticket={selectedTicket}
          isOpen={!!modalMode}
          onClose={() => {
            setModalMode(null);
            setSelectedTicket(undefined);
          }}
          onSuccess={handleOnSuccess}
        />
      )}

      {/* Column Customization & Templates Modal */}
      <ColumnConfigModal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        columnOrder={columnOrder}
        setColumnOrder={(order) => {
          setColumnOrder(order);
          saveActiveConfig({ order });
        }}
        visibleColumns={visibleColumns}
        setVisibleColumns={(vis) => {
          setVisibleColumns(vis);
          saveActiveConfig({ visible: typeof vis === "function" ? vis(visibleColumns) : vis });
        }}
        colWidths={colWidths}
        setColWidths={(widths) => {
          setColWidths(widths);
          saveActiveConfig({ widths: typeof widths === "function" ? widths(colWidths) : widths });
        }}
        templates={templates}
        activeTemplateId={activeTemplateId}
        onApplyTemplate={handleApplyTemplate}
        onSaveNewTemplate={handleSaveNewTemplate}
        onDeleteTemplate={handleDeleteTemplate}
        onResetDefault={handleResetToDefault}
      />
    </MainLayout>
  );
}