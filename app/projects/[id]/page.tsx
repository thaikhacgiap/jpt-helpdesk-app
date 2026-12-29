"use client";

import { useState, useEffect, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import MainLayout from "@/components/layout/main-layout";
import Header from "@/components/layout/header";
import {
  getProjectById,
  fetchProjectById,
  updateProject,
  updateProjectAsync,
  deleteProject,
  addTask,
  updateTask,
  deleteTask,
  addMilestone,
  updateMilestone,
  addDocument,
  addDocumentAsync,
  updateDocumentAsync,
  deleteDocumentAsync,
  addProjectChatMessageAsync,
  deleteProjectChatMessageAsync,
  addDiaryEntry,
  addDiaryEntryAsync,
  updateProjectPlan,
  updateProjectPlanAsync,
  ProjectSubPlan,
  updateSpecificPlanTasks,
  updateSpecificPlanTasksAsync,
  renameProjectPlan,
  renameProjectPlanAsync,
  createProjectSubPlan,
  createProjectSubPlanAsync,
  deleteProjectSubPlan,
  deleteProjectSubPlanAsync,
  subscribeToProjects,
  Project,
  ProjectTask,
  TaskLevel,
  ProjectMilestone,
  ProjectChatMessage,
  ProjectDocument,
  ProjectDiaryEntry,
  ProjectSowItem,
  ProjectRiskItem,
  ProjectMeeting,
  ProjectMeetingTemplate,
  ProjectStage,
  PROJECT_STATUS_OPTIONS,
  PROJECT_STAGE_OPTIONS
} from "@/lib/project-operations";
import ProjectMeetingsTab from "@/components/projects/project-meetings-tab";
import ProjectReportTab from "@/components/projects/project-report-tab";
import ProjectDashboardTab from "@/components/projects/project-dashboard-tab";
import { fetchNhanSu, NhanSu } from "@/lib/nhan-su-operations";
import StaffSearchSelect from "@/components/common/staff-search-select";
import { fetchCustomers, Customer } from "@/lib/customer-operations";
import CustomerSearchSelect from "@/components/common/customer-search-select";
import { fetchContractsByCustomer, fetchContracts, Contract } from "@/lib/contract-operations";
import { fetchOpportunitiesByCustomer, Opportunity } from "@/lib/opportunity-operations";
import { uploadFileToStorage, deleteFileFromStorage, formatFileSize } from "@/lib/storage-service";
import { getCurrentUser, canDeleteResource, UserSession } from "@/lib/auth-operations";
import { createRequest } from "@/lib/request-operations";
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  Clock,
  Download,
  FileText,
  Flag,
  ListTodo,
  MessageSquare,
  Plus,
  Trash2,
  Upload,
  User,
  X,
  PlusCircle,
  CheckCircle2,
  AlertCircle,
  FileUp,
  Tag,
  MessageCircle,
  BookOpen,
  CalendarDays,
  Building2,
  DollarSign,
  Info,
  Edit,
  FileSpreadsheet,
  ChevronDown,
  Loader2,
  Eye,
  EyeOff,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Lock,
  Unlock,
  RotateCcw,
  Sparkles,
  RefreshCw,
  FolderOpen,
  ExternalLink,
  Check,
  Send,
  Search,
  ClipboardList,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  AlertTriangle,
  Settings
} from "lucide-react";

const TABLE_COLUMNS = [
  { key: "row", label: "Hàng", width: 64 },
  { key: "no", label: "No", width: 56 },
  { key: "name", label: "Công việc", width: 280 },
  { key: "duration", label: "Số ngày", width: 72 },
  { key: "startDate", label: "Bắt đầu kế hoạch", width: 122 },
  { key: "endDate", label: "Kết thúc kế hoạch", width: 122 },
  { key: "actualStartDate", label: "Bắt đầu TT", width: 128 },
  { key: "actualEndDate", label: "Kết thúc TT", width: 128 },
  { key: "assignees", label: "Người thực hiện", width: 140 },
  { key: "progress", label: "% Hoàn thành", width: 96 },
  { key: "status", label: "Trạng thái", width: 128 },
  { key: "notes", label: "Ghi chú", width: 160 },
  { key: "actions", label: "Thao tác", width: 168 },
] as const;

type ColumnKey = typeof TABLE_COLUMNS[number]["key"];

const DEFAULT_COLUMN_WIDTHS: Record<ColumnKey, number> = {
  row: 64,
  no: 56,
  name: 280,
  duration: 72,
  startDate: 122,
  endDate: 122,
  actualStartDate: 128,
  actualEndDate: 128,
  assignees: 140,
  progress: 96,
  status: 128,
  notes: 160,
  actions: 168,
};

const MIN_COLUMN_WIDTHS: Record<ColumnKey, number> = {
  row: 48,
  no: 44,
  name: 140,
  duration: 56,
  startDate: 85,
  endDate: 85,
  actualStartDate: 90,
  actualEndDate: 90,
  assignees: 90,
  progress: 75,
  status: 90,
  notes: 90,
  actions: 60,
};

// Helper functions for project SOW data (strictly real data, no mock/default)
const getSowData = (project: Project): ProjectSowItem[] => {
  return project.sow || [];
};

const getImplementationNotes = (project: Project) => {
  if (project.notes && project.notes.length > 0) {
    return project.notes;
  }
  const projectId = project.id;
  switch (projectId) {
    case "proj-1":
      return [
        "Chú ý cấu hình RLS (Row Level Security) trên Supabase cực kỳ nghiêm ngặt để bảo mật thông tin khách hàng và vé hỗ trợ.",
        "Thời gian phản hồi các API xử lý ticket phải dưới 200ms nhằm đảm bảo trải nghiệm mượt mà cho nhân viên tổng đài.",
        "Phối hợp với IT của ACME Corp để lấy thông tin kết nối AD/LDAP phục vụ đồng bộ tài khoản người dùng cuối.",
        "Thực hiện viết Unit Test kỹ càng cho luồng tự động tính toán thời gian phản hồi SLA để tránh sai sót pháp lý."
      ];
    case "proj-2":
      return [
        "Quy trình đi dây cáp âm trần phải phối hợp sát sao với nhà thầu xây dựng/trần thạch cao để tránh xung đột vật lý.",
        "Cần đăng ký làm việc ngoài giờ với ban quản lý tòa nhà đối với các hạng mục đục tường hoặc thi công khu vực hành lang.",
        "Đảm bảo kiểm tra tín hiệu (Fluke Test) và dán nhãn (labelling) ở cả hai đầu cáp mạng trước khi đóng trần thạch cao.",
        "Thiết bị Switch Core và Firewall cần cấu hình chạy High Availability (HA) dự phòng lỗi thiết bị."
      ];
    case "proj-3":
      return [
        "Tập trung rà soát các Store Procedure phức tạp chứa cú pháp Oracle (CONNECT BY PRIOR, MERGE...) chưa được Postgres hỗ trợ.",
        "Thực hiện ít nhất 3 lần Dry-run (di trú thử nghiệm) ngoài giờ giao dịch để xác định chính xác tổng thời gian downtime.",
        "Thời gian downtime tối đa được phép là 30 phút, bắt buộc triển khai vào tối thứ Bảy rạng sáng Chủ Nhật.",
        "Phải chuẩn bị sẵn phương án Rollback chi tiết về DB cũ trong trường hợp di trú chính thức gặp sự cố quá 30 phút."
      ];
    default:
      return [
        "Bám sát tiến độ của các mốc thời gian (Timeline) đã phê duyệt để tránh phạt hợp đồng trễ hạn.",
        "Mọi thay đổi về phạm vi công việc (Scope of Work) phải được sự đồng ý bằng văn bản từ cả PM và Đại diện khách hàng.",
        "Thực hiện lưu trữ tất cả các tài liệu bàn giao lên thư viện tài liệu của dự án phục vụ kiểm toán chất lượng."
      ];
  }
};

const getSowStatusClass = (status: string) => {
  switch (status) {
    case "Đã hoàn thành":
      return "bg-emerald-50 text-emerald-700 border-emerald-200/50";
    case "Đang triển khai":
    case "Đang xử lý":
    case "Đang mua sắm":
      return "bg-blue-50 text-blue-700 border-blue-200/50";
    case "Chưa triển khai":
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
};

const ROW_HIGHLIGHT_COLORS = [
  {
    id: "yellow",
    label: "Vàng nhạt",
    swatchBg: "bg-[#FEF08A]",
    swatchBorder: "border-[#EAB308]",
    rowBg: "bg-[#FEF9C3] hover:bg-[#FEF08A]/80",
    stickyBg: "bg-[#FEF9C3] group-hover:bg-[#FEF08A]/80",
  },
  {
    id: "green",
    label: "Xanh lá nhạt",
    swatchBg: "bg-[#BBF7D0]",
    swatchBorder: "border-[#22C55E]",
    rowBg: "bg-[#DCFCE7] hover:bg-[#BBF7D0]/80",
    stickyBg: "bg-[#DCFCE7] group-hover:bg-[#BBF7D0]/80",
  },
  {
    id: "sky",
    label: "Xanh nhạt",
    swatchBg: "bg-[#BAE6FD]",
    swatchBorder: "border-[#0EA5E9]",
    rowBg: "bg-[#E0F2FE] hover:bg-[#BAE6FD]/80",
    stickyBg: "bg-[#E0F2FE] group-hover:bg-[#BAE6FD]/80",
  },
  {
    id: "pink",
    label: "Hồng nhạt",
    swatchBg: "bg-[#FBCFE8]",
    swatchBorder: "border-[#EC4899]",
    rowBg: "bg-[#FCE7F3] hover:bg-[#FBCFE8]/80",
    stickyBg: "bg-[#FCE7F3] group-hover:bg-[#FBCFE8]/80",
  },
  {
    id: "purple",
    label: "Tím nhạt",
    swatchBg: "bg-[#E9D5FF]",
    swatchBorder: "border-[#A855F7]",
    rowBg: "bg-[#F3E8FF] hover:bg-[#E9D5FF]/80",
    stickyBg: "bg-[#F3E8FF] group-hover:bg-[#E9D5FF]/80",
  },
] as const;

// Dedicated component for moving rows by direct number input
function MoveRowInput({
  rowIndex,
  totalRows,
  onMoveToRow,
}: {
  rowIndex: number;
  totalRows: number;
  onMoveToRow: (fromIdx: number, targetRow: number) => void;
}) {
  const currentNum = rowIndex + 1;
  const [val, setVal] = useState<string>(String(currentNum));

  useEffect(() => {
    setVal(String(rowIndex + 1));
  }, [rowIndex]);

  const submitChange = (newValStr: string) => {
    const num = parseInt(newValStr.trim(), 10);
    if (isNaN(num) || num < 1 || num > totalRows || num === currentNum) {
      setVal(String(currentNum));
      return;
    }
    onMoveToRow(rowIndex, num);
  };

  return (
    <input
      type="number"
      min={1}
      max={totalRows}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          submitChange(val);
          (e.target as HTMLInputElement).blur();
        }
      }}
      onBlur={() => {
        submitChange(val);
      }}
      className="w-10 text-center font-mono text-xs font-black bg-white border border-indigo-400 text-indigo-850 rounded px-1 py-0.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs"
      title="Nhập số hàng và nhấn Enter để chuyển đến vị trí cần"
    />
  );
}

// Helper: detect if a date string (YYYY-MM-DD or DD/MM/YYYY) falls on Saturday or Sunday
function getWeekendDayLabel(valStr?: string | null): "Thứ 7" | "Chủ Nhật" | null {
  if (!valStr) return null;
  const str = String(valStr).trim();
  let iso = "";
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    iso = str.slice(0, 10);
  } else {
    const dmy = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
    if (dmy) iso = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  if (isNaN(d.getTime())) return null;
  const dow = d.getDay();
  if (dow === 6) return "Thứ 7";
  if (dow === 0) return "Chủ Nhật";
  return null;
}

// Click-to-edit Date Cell
function InlineDateCell({
  value,
  onChange,
  disabled = false,
}: {
  value?: string;
  onChange: (val: string) => void;
  disabled?: boolean;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      try {
        if (typeof inputRef.current.showPicker === 'function') {
          inputRef.current.showPicker();
        }
      } catch (e) {}
    }
  }, [isEditing]);

  const normalizeToIso = (valStr?: string) => {
    if (!valStr) return "";
    const str = String(valStr).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
    const dmy = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
    if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return str;
  };

  const isoValue = normalizeToIso(value);
  const weekendLabel = getWeekendDayLabel(isoValue);

  const formatDisplay = (valStr?: string) => {
    const iso = normalizeToIso(valStr);
    if (!iso) return "";
    const parts = iso.split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return iso;
  };

  if (disabled) {
    return <span className="text-slate-400 text-xs">—</span>;
  }

  if (isEditing) {
    return (
      <input
        ref={inputRef}
        type="date"
        defaultValue={isoValue}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          onChange(e.target.value);
        }}
        onBlur={(e) => {
          onChange(e.target.value);
          setIsEditing(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === "Escape") {
            setIsEditing(false);
          }
        }}
        className={`w-full px-1.5 py-0.5 border border-blue-500 rounded text-xs bg-white outline-none cursor-pointer text-center shadow-xs ${
          weekendLabel ? "text-red-700 font-bold" : "text-slate-800"
        }`}
      />
    );
  }

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        setIsEditing(true);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className="cursor-pointer py-1 px-1.5 rounded hover:bg-blue-50/80 border border-transparent hover:border-blue-300 transition text-center select-none"
      title={
        weekendLabel
          ? `Rơi vào ${weekendLabel} — Bấm vào để thay đổi thời gian`
          : "Bấm vào để thay đổi thời gian"
      }
    >
      <span
        className={
          isoValue
            ? weekendLabel
              ? "text-red-700 font-bold text-xs"
              : "text-slate-700 font-medium text-xs"
            : "text-slate-400 text-xs"
        }
      >
        {isoValue ? formatDisplay(isoValue) : "—"}
      </span>
    </div>
  );
}

// Click-to-edit Staff Assignee Cell
function InlineStaffCell({
  value,
  staffList,
  onChange,
}: {
  value?: string;
  staffList: NhanSu[];
  onChange: (val: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isEditing) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        const target = e.target as HTMLElement;
        if (target.closest('.staff-search-dropdown') || target.closest('[data-staff-select-portal]')) {
          return;
        }
        setIsEditing(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isEditing]);

  if (isEditing) {
    return (
      <div
        ref={containerRef}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="w-full min-w-[150px] max-w-[220px] mx-auto py-0.5"
      >
        <StaffSearchSelect
          mode="multiple"
          size="sm"
          defaultOpen={true}
          staffList={staffList}
          value={value || ""}
          outputFormat="string"
          onChange={(newVal) => {
            onChange(newVal as string);
          }}
          placeholder="Chọn nhân sự..."
        />
        <div className="flex justify-end mt-1">
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="text-[10px] text-blue-600 hover:text-blue-800 font-bold px-1.5 py-0.5 hover:bg-blue-50 rounded cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        setIsEditing(true);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      className="flex items-center justify-center cursor-pointer py-1 px-1.5 rounded hover:bg-blue-50/80 border border-transparent hover:border-blue-300 transition"
      title="Bấm vào để thay đổi người thực hiện"
    >
      {value ? (
        <span 
          className="inline-block max-w-[130px] truncate text-[11px] px-2.5 py-0.5 bg-slate-100 hover:bg-blue-100 border border-slate-200 hover:border-blue-300 text-slate-700 hover:text-blue-800 rounded-full font-semibold align-middle transition"
          title={value}
        >
          {value}
        </span>
      ) : (
        <span className="text-slate-400 text-xs italic">—</span>
      )}
    </div>
  );
}

// Inline Duration Days Cell: stops row click/dblclick bubbling and updates live on ▲/▼ spinner clicks
function InlineDurationCell({
  value,
  onChange,
  title,
  className,
}: {
  value: number | null;
  onChange: (rawVal: string) => void;
  title?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string>(value !== null ? String(value) : "");
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(value !== null ? String(value) : "");
    }
  }, [value]);

  return (
    <input
      type="number"
      min={1}
      value={draft}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onChange={(e) => {
        const nextVal = e.target.value;
        setDraft(nextVal);
        const parsed = parseInt(nextVal, 10);
        if (!isNaN(parsed) && parsed >= 1) {
          onChange(String(parsed));
        }
      }}
      onBlur={() => {
        isFocusedRef.current = false;
        const parsed = parseInt(draft, 10);
        if (!isNaN(parsed) && parsed >= 1) {
          onChange(String(parsed));
          setDraft(String(parsed));
        } else {
          setDraft(value !== null ? String(value) : "");
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          (e.target as HTMLInputElement).blur();
        }
      }}
      placeholder="—"
      title={title}
      className={className}
    />
  );
}

export default function ProjectDetailPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [project, setProject] = useState<Project | null>(null);
  const [staffList, setStaffList] = useState<NhanSu[]>([]);
  const [customerList, setCustomerList] = useState<Customer[]>([]);
  const [customerContracts, setCustomerContracts] = useState<Contract[]>([]);
  const [allContracts, setAllContracts] = useState<Contract[]>([]);
  const [customerOpportunities, setCustomerOpportunities] = useState<Opportunity[]>([]);
  const [editLinkSource, setEditLinkSource] = useState<"contract" | "opportunity">("contract");
  const [activeTab, setActiveTab] = useState<"overview" | "plan" | "dashboard" | "timeline" | "document" | "meetings" | "report">(() => {
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (
        t === "overview" ||
        t === "plan" ||
        t === "dashboard" ||
        t === "timeline" ||
        t === "document" ||
        t === "meetings" ||
        t === "report"
      ) {
        return t;
      }
    }
    return "overview";
  });

  // Overview Tab Edit States
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [editedName, setEditedName] = useState("");
  const [editedCode, setEditedCode] = useState("");
  const [editedDesc, setEditedDesc] = useState("");
  const [editedCustomer, setEditedCustomer] = useState("");
  const [editedCustomerId, setEditedCustomerId] = useState("");
  const [editedManager, setEditedManager] = useState("");
  const [editedContractNo, setEditedContractNo] = useState("");
  const [editedContractId, setEditedContractId] = useState("");
  const [editedOpportunityCode, setEditedOpportunityCode] = useState("");
  const [editedOpportunityName, setEditedOpportunityName] = useState("");
  const [editedOpportunityId, setEditedOpportunityId] = useState("");
  const [editedStartDate, setEditedStartDate] = useState("");
  const [editedEndDate, setEditedEndDate] = useState("");
  const [editedStage, setEditedStage] = useState<ProjectStage | string>("Tiếp nhận");
  const [editedStatus, setEditedStatus] = useState<Project["status"]>("Chuẩn bị");

  const [isSowModalOpen, setIsSowModalOpen] = useState(false);
  const [editedSows, setEditedSows] = useState<ProjectSowItem[]>([]);

  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [editedNotesRaw, setEditedNotesRaw] = useState("");

  // Header overflow menu, Quick Description edit & Risks Modal States
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [currentUserRole, setCurrentUserRole] = useState<UserSession["role"] | null>(null);
  const canDeleteProject = canDeleteResource(currentUserRole, "project");

  useEffect(() => {
    setCurrentUserRole(getCurrentUser()?.role ?? null);
  }, []);
  const [isEditingOnlyDesc, setIsEditingOnlyDesc] = useState(false);
  const [quickDescDraft, setQuickDescDraft] = useState("");
  const [isRiskModalOpen, setIsRiskModalOpen] = useState(false);
  const [editedRisks, setEditedRisks] = useState<ProjectRiskItem[]>([]);

  // Plan Edit State
  const lastLocalActionTime = useRef<number>(0);
  const [isEditingPlan, setIsEditingPlan] = useState(false);
  const [isPlanFullscreen, setIsPlanFullscreen] = useState(false);
  // Plan Scheduling Settings: mode ("duration" | "dates") & includeWeekends (T7/CN)
  const PLAN_SCHEDULE_SETTINGS_KEY = "jpt_project_plan_schedule_settings_v1";
  const [planScheduleMode, setPlanScheduleMode] = useState<"duration" | "dates">("dates");
  const [planIncludeWeekends, setPlanIncludeWeekends] = useState<boolean>(false);
  const [isPlanSettingOpen, setIsPlanSettingOpen] = useState<boolean>(false);
  const planSettingRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(PLAN_SCHEDULE_SETTINGS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.mode === "duration" || parsed?.mode === "dates") {
          setPlanScheduleMode(parsed.mode);
        }
        if (typeof parsed?.includeWeekends === "boolean") {
          setPlanIncludeWeekends(parsed.includeWeekends);
        }
      }
    } catch {}
  }, []);

  const updatePlanScheduleSettings = (patch: {
    mode?: "duration" | "dates";
    includeWeekends?: boolean;
  }) => {
    const nextMode = patch.mode ?? planScheduleMode;
    const nextIncludeWeekends = patch.includeWeekends ?? planIncludeWeekends;
    if (patch.mode !== undefined) setPlanScheduleMode(patch.mode);
    if (patch.includeWeekends !== undefined) setPlanIncludeWeekends(patch.includeWeekends);
    try {
      localStorage.setItem(
        PLAN_SCHEDULE_SETTINGS_KEY,
        JSON.stringify({ mode: nextMode, includeWeekends: nextIncludeWeekends })
      );
    } catch {}
  };

  useEffect(() => {
    if (!isPlanSettingOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (planSettingRef.current && !planSettingRef.current.contains(e.target as Node)) {
        setIsPlanSettingOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsPlanSettingOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isPlanSettingOpen]);
  const [isMoveMode, setIsMoveMode] = useState(false);
  const [moveModeDragIdx, setMoveModeDragIdx] = useState<number | null>(null);
  const [moveModeOverIdx, setMoveModeOverIdx] = useState<number | null>(null);
  const [tempPlan, setTempPlan] = useState<ProjectTask[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isExportDropdownOpen, setIsExportDropdownOpen] = useState(false);
  const [isImportingPlan, setIsImportingPlan] = useState(false);
  const [isExportingPlan, setIsExportingPlan] = useState(false);
  const [isTaskDropdownOpen, setIsTaskDropdownOpen] = useState(false);

  // Multi-Plan States (M-Plan, S-Plans)
  const [activePlanId, setActivePlanId] = useState<string>("main"); // "main" or subPlan.id
  const [isRenamePlanModalOpen, setIsRenamePlanModalOpen] = useState(false);
  const [planToRename, setPlanToRename] = useState<{ id: string; name: string } | null>(null);
  const [renamePlanInput, setRenamePlanInput] = useState("");
  const [isAddSubPlanModalOpen, setIsAddSubPlanModalOpen] = useState(false);
  const [newSubPlanName, setNewSubPlanName] = useState("");
  const [newSubPlanCopySource, setNewSubPlanCopySource] = useState<string>("empty");
  const [isSubPlanSubmitting, setIsSubPlanSubmitting] = useState(false);

  // Resolved active plan variables
  const currentSubPlan = project?.subPlans?.find(sp => sp.id === activePlanId);
  const resolvedPlanId = (activePlanId === "main" || currentSubPlan) ? activePlanId : "main";
  const currentPlanName = resolvedPlanId === "main" ? (project?.mainPlanName || "M-Plan") : (currentSubPlan?.name || "S-Plan");
  const currentPlanTasks: ProjectTask[] = resolvedPlanId === "main" ? (project?.plan || []) : (currentSubPlan?.tasks || []);

  // Selected task row(s) & column freeze states for project plan table
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set());
  const [lastSelectedRowIdx, setLastSelectedRowIdx] = useState<number | null>(null);
  const [selectedColKey, setSelectedColKey] = useState<ColumnKey>("name");
  const [lockedColKey, setLockedColKey] = useState<ColumnKey | null>("name");

  // Clear row selection when switching between plans
  useEffect(() => {
    setSelectedTaskId(null);
    setSelectedTaskIds(new Set());
    setLastSelectedRowIdx(null);
  }, [resolvedPlanId]);

  const handleSelectPlanRow = (
    e: React.MouseEvent,
    rowKey: string,
    idx: number,
    tasksList: ProjectTask[]
  ) => {
    if (e.shiftKey && lastSelectedRowIdx !== null) {
      const start = Math.min(lastSelectedRowIdx, idx);
      const end = Math.max(lastSelectedRowIdx, idx);
      const nextSet = new Set<string>(e.ctrlKey || e.metaKey ? selectedTaskIds : []);
      for (let i = start; i <= end; i++) {
        const t = tasksList[i];
        if (t) nextSet.add(t.id || String(i));
      }
      setSelectedTaskIds(nextSet);
      setSelectedTaskId(rowKey);
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      setSelectedTaskIds((prev) => {
        const next = new Set(prev);
        if (next.has(rowKey)) {
          next.delete(rowKey);
        } else {
          next.add(rowKey);
        }
        return next;
      });
      setSelectedTaskId(rowKey);
      setLastSelectedRowIdx(idx);
      return;
    }

    setSelectedTaskIds(new Set([rowKey]));
    setSelectedTaskId(rowKey);
    setLastSelectedRowIdx(idx);
  };

  const getSelectedRowKeys = (): Set<string> => {
    if (selectedTaskIds.size > 0) return selectedTaskIds;
    if (selectedTaskId) return new Set([selectedTaskId]);
    return new Set();
  };

  const handleApplyRowHighlight = (colorId: string | null) => {
    const targetKeys = getSelectedRowKeys();
    if (targetKeys.size === 0) return;

    const activeList = isEditingPlan ? tempPlan : currentPlanTasks;
    const selectedTasks = activeList.filter((t, i) => targetKeys.has(t.id || String(i)));
    if (selectedTasks.length === 0) return;

    // Clicking the same highlight color that is already applied to all selected rows clears it
    const allHaveSameColor =
      colorId !== null && selectedTasks.every((t) => t.highlightColor === colorId);
    const nextColor = allHaveSameColor ? undefined : (colorId || undefined);

    const updatedTasks = activeList.map((t, i) => {
      const key = t.id || String(i);
      if (!targetKeys.has(key)) return t;
      if (nextColor) {
        return { ...t, highlightColor: nextColor };
      }
      const { highlightColor: _removed, ...rest } = t;
      return rest;
    });

    if (isEditingPlan) {
      setTempPlan(updatedTasks);
    } else {
      saveCurrentPlanTasks(updatedTasks);
    }
  };

  // Task Detail Modal State (double click on task row)
  const [isTaskDetailModalOpen, setIsTaskDetailModalOpen] = useState(false);
  const [taskDetailModalTarget, setTaskDetailModalTarget] = useState<{ task: ProjectTask; index: number } | null>(null);
  const [taskDetailForm, setTaskDetailForm] = useState<ProjectTask | null>(null);

  // Dynamic Column Widths & Resizing
  const [colWidths, setColWidths] = useState<Record<ColumnKey, number>>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("jpt_project_plan_col_widths");
        if (saved) {
          return { ...DEFAULT_COLUMN_WIDTHS, ...JSON.parse(saved) };
        }
      } catch {}
    }
    return DEFAULT_COLUMN_WIDTHS;
  });

  const getColWidth = (key: ColumnKey): number => {
    const w = colWidths[key] ?? DEFAULT_COLUMN_WIDTHS[key] ?? 100;
    if (key === "actions") return Math.max(w, 164);
    return w;
  };

  const getColIndex = (key: ColumnKey) => TABLE_COLUMNS.findIndex(c => c.key === key);

  const getColLeftOffset = (key: ColumnKey): number => {
    let left = 0;
    for (const c of TABLE_COLUMNS) {
      if (c.key === key) break;
      left += getColWidth(c.key);
    }
    return left;
  };

  const totalTableWidth = TABLE_COLUMNS.reduce((sum, c) => sum + getColWidth(c.key), 0);

  const resizingRef = useRef<{
    colKey: ColumnKey;
    startX: number;
    startWidth: number;
  } | null>(null);

  const handleResizeMouseDown = (e: React.MouseEvent, key: ColumnKey) => {
    e.preventDefault();
    e.stopPropagation();

    resizingRef.current = {
      colKey: key,
      startX: e.clientX,
      startWidth: getColWidth(key),
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizingRef.current) return;
      const { colKey, startX, startWidth } = resizingRef.current;
      const delta = moveEvent.clientX - startX;
      const minW = MIN_COLUMN_WIDTHS[colKey] || 50;
      const newWidth = Math.max(minW, Math.round(startWidth + delta));
      setColWidths(prev => ({
        ...prev,
        [colKey]: newWidth
      }));
    };

    const handleMouseUp = () => {
      if (resizingRef.current) {
        setColWidths(current => {
          try {
            localStorage.setItem("jpt_project_plan_col_widths", JSON.stringify(current));
          } catch {}
          return current;
        });
        resizingRef.current = null;
      }
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const handleResetColumnWidths = () => {
    setColWidths(DEFAULT_COLUMN_WIDTHS);
    try {
      localStorage.removeItem("jpt_project_plan_col_widths");
    } catch {}
  };

  const renderColResizeHandle = (key: ColumnKey) => (
    <div
      onMouseDown={(e) => handleResizeMouseDown(e, key)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        setColWidths(prev => {
          const next = { ...prev, [key]: DEFAULT_COLUMN_WIDTHS[key] };
          try { localStorage.setItem("jpt_project_plan_col_widths", JSON.stringify(next)); } catch {}
          return next;
        });
      }}
      onClick={(e) => e.stopPropagation()}
      className="absolute top-0 right-0 h-full w-2.5 cursor-col-resize hover:bg-amber-400 active:bg-amber-500 z-40 transition-colors flex items-center justify-center select-none group/resizer"
      title="Kéo chuột để chỉnh độ rộng cột (Nhấp đúp để đặt lại mặc định)"
    >
      <div className="w-[1.5px] h-3.5 bg-white/40 group-hover/resizer:bg-white rounded-full pointer-events-none" />
    </div>
  );

  const isColFrozen = (key: ColumnKey): boolean => {
    if (!lockedColKey) return false;
    return getColIndex(key) <= getColIndex(lockedColKey);
  };

  const isLastFrozenCol = (key: ColumnKey): boolean => {
    return lockedColKey === key;
  };

  const getColumnLabel = (key: ColumnKey | null): string => {
    if (!key) return "";
    const found = TABLE_COLUMNS.find(c => c.key === key);
    return found ? found.label : "";
  };

  const handleSaveProjectMeetings = async (
    nextMeetings: ProjectMeeting[],
    nextTemplates?: ProjectMeetingTemplate[]
  ) => {
    if (!project) return;
    lastLocalActionTime.current = Date.now();
    const updates: {
      meetings: ProjectMeeting[];
      meetingTemplates?: ProjectMeetingTemplate[];
    } = { meetings: nextMeetings };
    if (nextTemplates !== undefined) {
      updates.meetingTemplates = nextTemplates;
    }
    setProject((prev) => (prev ? { ...prev, ...updates } : null));
    const updated = await updateProjectAsync(project.id, updates);
    if (updated) {
      setProject({ ...updated });
    }
  };

  const handleSaveProjectReportNotes = async (nextReportNotes: Record<string, string>) => {
    if (!project) return;
    lastLocalActionTime.current = Date.now();
    setProject((prev) => (prev ? { ...prev, reportNotes: nextReportNotes } : null));
    const updated = await updateProjectAsync(project.id, { reportNotes: nextReportNotes });
    if (updated) {
      setProject({ ...updated });
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    if (!canDeleteResource(getCurrentUser()?.role, "project")) {
      alert("Tài khoản Kỹ thuật & Support không có quyền xóa dự án.");
      return;
    }
    if (window.confirm(`Bạn có chắc chắn muốn xóa dự án "${project.name}" (${project.code})? Toàn bộ kế hoạch, tài liệu và nhật ký sẽ bị xóa vĩnh viễn.`)) {
      await deleteProject(project.id);
      router.push("/projects");
    }
  };

  // Overview Tab Edit Handlers
  const handleStartEditDesc = async () => {
    if (!project) return;
    setEditedName(project.name || "");
    setEditedCode(project.code || "");
    setEditedDesc(project.description || "");

    let foundCustomerId = project.customerId || "";
    let foundCustomerCode = "";
    if (customerList.length > 0) {
      const match = customerList.find(c => 
        (foundCustomerId && c.id === foundCustomerId) ||
        (project.customer && c.name.toLowerCase() === project.customer.toLowerCase())
      );
      if (match) {
        foundCustomerId = match.id;
        foundCustomerCode = match.code || "";
      }
    }
    setEditedCustomerId(foundCustomerId);
    setEditedCustomer(project.customer || "");
    setEditedManager(project.manager || "");
    setEditedContractNo(project.contractNo || "");
    setEditedContractId(project.contractId || "");
    setEditedOpportunityCode(project.opportunityCode || "");
    setEditedOpportunityName(project.opportunityName || "");
    setEditedOpportunityId(project.opportunityId || "");
    setEditedStartDate(project.startDate || "");
    setEditedEndDate(project.endDate || "");
    setEditedStage(project.stage || "Tiếp nhận");
    setEditedStatus(project.status || "Chuẩn bị");

    // Phân loại nguồn liên kết: nếu có thông tin cơ hội thì mặc định tab cơ hội, ngược lại tab hợp đồng
    if (project.opportunityId || project.opportunityCode) {
      setEditLinkSource("opportunity");
    } else {
      setEditLinkSource("contract");
    }

    try {
      const searchIdent = foundCustomerId || project.customer;
      const [contracts, opps, allCont] = await Promise.all([
        searchIdent ? fetchContractsByCustomer(searchIdent, foundCustomerCode, project.customer).catch(() => []) : Promise.resolve([]),
        searchIdent ? fetchOpportunitiesByCustomer(searchIdent, foundCustomerCode, project.customer).catch(() => []) : Promise.resolve([]),
        fetchContracts().catch(() => [])
      ]);
      setCustomerContracts(contracts);
      setCustomerOpportunities(opps);
      setAllContracts(allCont);
    } catch (err) {
      console.warn("Could not load customer contracts/opps:", err);
      setCustomerContracts([]);
      setCustomerOpportunities([]);
      setAllContracts([]);
    }

    setIsEditingDesc(true);
  };

  const handleCustomerSelect = async (val: string, cust?: Customer | null) => {
    const customerName = cust ? cust.name : val;
    const customerId = cust ? cust.id : (customerList.find(c => c.name === val)?.id || "");
    const customerCode = cust ? cust.code : (customerList.find(c => c.name === val)?.code || "");
    setEditedCustomerId(customerId);
    setEditedCustomer(customerName);
    setEditedContractId("");
    setEditedContractNo("");
    setEditedOpportunityId("");
    setEditedOpportunityCode("");
    setEditedOpportunityName("");

    const searchIdent = customerId || customerName;
    if (searchIdent) {
      try {
        const [contracts, opps, allCont] = await Promise.all([
          fetchContractsByCustomer(searchIdent, customerCode, customerName).catch(() => []),
          fetchOpportunitiesByCustomer(searchIdent, customerCode, customerName).catch(() => []),
          allContracts.length > 0 ? Promise.resolve(allContracts) : fetchContracts().catch(() => [])
        ]);
        setCustomerContracts(contracts);
        setCustomerOpportunities(opps);
        if (allContracts.length === 0) setAllContracts(allCont);
      } catch {
        setCustomerContracts([]);
        setCustomerOpportunities([]);
      }
    } else {
      setCustomerContracts([]);
      setCustomerOpportunities([]);
    }
  };

  const handleContractSelect = (contractId: string) => {
    const list = customerContracts.length > 0 ? customerContracts.concat(allContracts.filter(ac => !customerContracts.some(cc => cc.id === ac.id))) : allContracts;
    const c = list.find(item => item.id === contractId);
    if (c) {
      setEditedContractId(c.id);
      setEditedContractNo(c.contract_no || c.code || "");
      setEditedOpportunityId("");
      setEditedOpportunityCode("");
      setEditedOpportunityName("");
      // Match mã dự án theo hợp đồng (lấy từ project_id của hợp đồng, hoặc code / contract_no)
      const nextCode = c.project_id || c.code || c.contract_no;
      if (nextCode) {
        setEditedCode(nextCode);
      }
    } else {
      setEditedContractId("");
      setEditedContractNo("");
    }
  };

  const handleOpportunitySelect = (oppId: string) => {
    const opp = customerOpportunities.find(o => o.id === oppId);
    if (opp) {
      setEditedOpportunityId(opp.id);
      setEditedOpportunityCode(opp.code || "");
      setEditedOpportunityName(opp.name || "");
      setEditedContractId("");
      setEditedContractNo("");
      // Match mã dự án theo cơ hội (lấy từ code của cơ hội)
      if (opp.code) {
        setEditedCode(opp.code);
      }
    } else {
      setEditedOpportunityId("");
      setEditedOpportunityCode("");
      setEditedOpportunityName("");
    }
  };

  const handleSaveDesc = async () => {
    if (!project) return;
    if ((editedStatus === "Hoàn thành" || editedStatus === "Completed") && (project.progress || 0) < 100) {
      alert(`Tiến trình dự án chưa đạt 100% (hiện tại: ${project.progress || 0}%). Không thể chuyển sang trạng thái "Hoàn thành"!`);
      return;
    }
    const updates = {
      name: editedName.trim() || project.name,
      code: editedCode.trim() || project.code,
      description: editedDesc,
      customer: editedCustomer,
      customerId: editedCustomerId,
      manager: editedManager,
      contractNo: editLinkSource === "contract" ? editedContractNo : "",
      contractId: editLinkSource === "contract" ? editedContractId : "",
      opportunityCode: editLinkSource === "opportunity" ? editedOpportunityCode : "",
      opportunityName: editLinkSource === "opportunity" ? editedOpportunityName : "",
      opportunityId: editLinkSource === "opportunity" ? editedOpportunityId : "",
      startDate: editedStartDate || project.startDate,
      endDate: editedEndDate || project.endDate,
      stage: editedStage,
      status: editedStatus,
    };

    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, ...updates } : null);
    setIsEditingDesc(false);

    const updated = await updateProjectAsync(project.id, updates);
    if (updated) {
      await addDiaryEntryAsync(project.id, {
        author: getCurrentUser()?.name || "Admin",
        content: `Cập nhật thông tin tổng quan dự án (Mã: "${updates.code}", Trạng thái: "${getStatusLabel(editedStatus)}", Giai đoạn: "${editedStage || 'Tiếp nhận'}", PM: "${editedManager || 'Chưa phân công'}", Khách hàng: "${editedCustomer || 'Chưa chọn'}")`,
        category: "Update"
      });
      const latest = getProjectById(project.id);
      if (latest) setProject({ ...latest });
    }
  };

  // SOW Edit Handlers
  const handleStartEditSow = () => {
    if (!project) return;
    const current = getSowData(project);
    if (current.length === 0) {
      setEditedSows([{ item: "", deliverable: "", assignee: "", dueDate: "", status: "Chưa triển khai" }]);
    } else {
      setEditedSows(current.map(s => ({ assignee: "", dueDate: "", ...s })));
    }
    setIsSowModalOpen(true);
  };

  const handleAddSowRow = () => {
    setEditedSows(prev => [...prev, { item: "", deliverable: "", assignee: "", dueDate: "", status: "Chưa triển khai" }]);
  };

  const handleRemoveSowRow = (index: number) => {
    setEditedSows(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleSowInputChange = (index: number, field: keyof ProjectSowItem, value: string) => {
    setEditedSows(prev => prev.map((s, idx) => idx === index ? { ...s, [field]: value } : s));
  };

  // Inline update for SOW status / assignee / dueDate directly from table
  const handleInlineSowFieldChange = async (index: number, field: keyof ProjectSowItem, value: string) => {
    if (!project) return;
    const currentSows = getSowData(project);
    if (!currentSows[index]) return;
    const nextSows = currentSows.map((s, idx) => idx === index ? { ...s, [field]: value } : s);
    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, sow: nextSows } : null);
    await updateProjectAsync(project.id, { sow: nextSows });
  };

  const handleSaveSow = async () => {
    if (!project) return;
    // Validate rows - only keep rows with item name
    const validSows = editedSows
      .filter(s => s.item && s.item.trim() !== "")
      .map(s => ({
        ...s,
        item: s.item.trim(),
        deliverable: (s.deliverable || "").trim(),
        assignee: (s.assignee || "").trim(),
        dueDate: (s.dueDate || "").trim(),
      }));

    // Cập nhật ngay trên UI trước để người dùng thấy tức thì (tránh race condition fetch cũ từ Supabase)
    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, sow: validSows } : null);
    setIsSowModalOpen(false);

    const updated = await updateProjectAsync(project.id, { sow: validSows });
    if (updated) {
      await addDiaryEntryAsync(project.id, {
        author: getCurrentUser()?.name || "Admin",
        content: `Cập nhật bảng phạm vi công việc (SOW) dự án (${validSows.length} hạng mục)`,
        category: "Update"
      });
      const latest = getProjectById(project.id);
      if (latest) setProject({ ...latest, sow: validSows });
    }
  };

  // Quick Description inline edit handlers
  const handleStartQuickDesc = () => {
    if (!project) return;
    setQuickDescDraft(project.description || "");
    setIsEditingOnlyDesc(true);
  };

  const handleSaveQuickDesc = async () => {
    if (!project) return;
    const nextDesc = quickDescDraft.trim();
    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, description: nextDesc } : null);
    setIsEditingOnlyDesc(false);
    const updated = await updateProjectAsync(project.id, { description: nextDesc });
    if (updated) {
      await addDiaryEntryAsync(project.id, {
        author: getCurrentUser()?.name || "Admin",
        content: "Cập nhật mô tả dự án",
        category: "Update"
      });
      const latest = getProjectById(project.id);
      if (latest) setProject({ ...latest, description: nextDesc });
    }
  };

  // Risk Modal Handlers
  const handleOpenRiskModal = () => {
    if (!project) return;
    const current = project.risks || [];
    if (current.length === 0) {
      setEditedRisks([{ id: `risk-${Date.now()}`, title: "", severity: "Trung bình", mitigation: "", status: "Đang theo dõi" }]);
    } else {
      setEditedRisks(current.map(r => ({ ...r })));
    }
    setIsRiskModalOpen(true);
  };

  const handleAddRiskRow = () => {
    setEditedRisks(prev => [...prev, { id: `risk-${Date.now()}-${prev.length}`, title: "", severity: "Trung bình", mitigation: "", status: "Đang theo dõi" }]);
  };

  const handleRemoveRiskRow = (index: number) => {
    setEditedRisks(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleRiskChange = (index: number, field: keyof ProjectRiskItem, value: string) => {
    setEditedRisks(prev => prev.map((r, idx) => idx === index ? { ...r, [field]: value } : r));
  };

  const handleSaveRisks = async () => {
    if (!project) return;
    const validRisks = editedRisks
      .filter(r => r.title && r.title.trim() !== "")
      .map((r, i) => ({
        ...r,
        id: r.id || `risk-${Date.now()}-${i}`,
        title: r.title.trim(),
        mitigation: (r.mitigation || "").trim(),
      }));
    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, risks: validRisks } : null);
    setIsRiskModalOpen(false);
    const updated = await updateProjectAsync(project.id, { risks: validRisks });
    if (updated) {
      await addDiaryEntryAsync(project.id, {
        author: getCurrentUser()?.name || "Admin",
        content: `Cập nhật danh sách rủi ro dự án (${validRisks.length} mục)`,
        category: "Update"
      });
      const latest = getProjectById(project.id);
      if (latest) setProject({ ...latest, risks: validRisks });
    }
  };

  // Notes Edit Handlers
  const handleStartEditNotes = () => {
    if (!project) return;
    const currentNotes = getImplementationNotes(project);
    setEditedNotesRaw(currentNotes.join("\n"));
    setIsEditingNotes(true);
  };

  const handleSaveNotes = async () => {
    if (!project) return;
    const parsedNotes = editedNotesRaw
      .split("\n")
      .map(line => line.trim())
      .filter(line => line !== "");

    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, notes: parsedNotes } : null);
    setIsEditingNotes(false);

    const updated = await updateProjectAsync(project.id, { notes: parsedNotes });
    if (updated) {
      await addDiaryEntryAsync(project.id, {
        author: getCurrentUser()?.name || "Admin",
        content: `Cập nhật ghi chú triển khai dự án`,
        category: "Update"
      });
      const latest = getProjectById(project.id);
      if (latest) setProject({ ...latest, notes: parsedNotes });
    }
  };

  // Add Task Modal State
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskAssignees, setTaskAssignees] = useState<string[]>([]);
  const [taskForm, setTaskForm] = useState({
    title: "",
    phase: "Phase 1: Chuẩn bị",
    assignee: "",
    startDate: "",
    endDate: "",
    status: "Todo" as ProjectTask["status"]
  });

  // Add Milestone Form State
  const [isMilestoneFormOpen, setIsMilestoneFormOpen] = useState(false);
  const [milestoneForm, setMilestoneForm] = useState({
    title: "",
    description: "",
    plannedDate: "",
    type: "Milestone" as ProjectMilestone["type"]
  });

  // Add Document Form State
  const [isDocFormOpen, setIsDocFormOpen] = useState(false);
  const [docForm, setDocForm] = useState({
    purpose: "",
    category: "Design" as ProjectDocument["category"]
  });
  const [selectedDocFile, setSelectedDocFile] = useState<File | null>(null);
  const [docUploading, setDocUploading] = useState(false);
  const [docUploadError, setDocUploadError] = useState<string | null>(null);
  const [docDragOver, setDocDragOver] = useState(false);
  const [replacingDocId, setReplacingDocId] = useState<string | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [editingPurposeDocId, setEditingPurposeDocId] = useState<string | null>(null);
  const [editingPurposeValue, setEditingPurposeValue] = useState<string>("");
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceDocInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetDocRef = useRef<ProjectDocument | null>(null);

  // Work Discussion Chat State (Tab "Trao đổi công việc")
  const [chatInput, setChatInput] = useState("");
  const [chatTaskRef, setChatTaskRef] = useState("");
  const [chatSearch, setChatSearch] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [isChatFullscreen, setIsChatFullscreen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Browser Fullscreen API sync (ESC / F11 exit)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const fsEl =
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).msFullscreenElement;
      if (!fsEl) {
        setIsPlanFullscreen(false);
        setIsChatFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
    };
  }, []);

  const enterBrowserFullscreen = async () => {
    const docEl = document.documentElement as any;
    const fsEl =
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).msFullscreenElement;
    if (!fsEl) {
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen();
      } else if (docEl.msRequestFullscreen) {
        await docEl.msRequestFullscreen();
      }
    }
  };

  const exitBrowserFullscreen = async () => {
    const fsEl =
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).msFullscreenElement;
    if (fsEl) {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else if ((document as any).webkitExitFullscreen) {
        await (document as any).webkitExitFullscreen();
      } else if ((document as any).msExitFullscreen) {
        await (document as any).msExitFullscreen();
      }
    }
  };

  const togglePlanFullscreen = async () => {
    if (!isPlanFullscreen) {
      setIsPlanFullscreen(true);
      try {
        await enterBrowserFullscreen();
      } catch {
        // Fallback: keep fixed full-viewport overlay if browser blocks Fullscreen API
      }
    } else {
      setIsPlanFullscreen(false);
      try {
        await exitBrowserFullscreen();
      } catch {}
    }
  };

  const toggleChatFullscreen = async () => {
    if (!isChatFullscreen) {
      setIsChatFullscreen(true);
      try {
        await enterBrowserFullscreen();
      } catch {}
    } else {
      setIsChatFullscreen(false);
      try {
        await exitBrowserFullscreen();
      } catch {}
    }
  };

  // Create Task Request Modal State (from Plan row action button)
  const [taskRequestModalOpen, setTaskRequestModalOpen] = useState(false);
  const [taskRequestSourceTask, setTaskRequestSourceTask] = useState<ProjectTask | null>(null);
  const [taskRequestSubmitting, setTaskRequestSubmitting] = useState(false);
  const [taskRequestError, setTaskRequestError] = useState("");
  const [taskRequestToast, setTaskRequestToast] = useState<{ code: string; title: string } | null>(null);
  const [taskRequestForm, setTaskRequestForm] = useState({
    title: "",
    description: "",
    startTime: "",
    deadlineTime: "",
    requester: "",
    assignee: "",
    follower: ""
  });

  // Add Diary Form State
  const [diaryForm, setDiaryForm] = useState({
    author: "John D.",
    content: "",
    category: "Update" as ProjectDiaryEntry["category"]
  });

  // Load project data
  useEffect(() => {
    const loadedProj = getProjectById(projectId);
    if (loadedProj) {
      setProject(loadedProj);
    }
    fetchProjectById(projectId).then(fresh => {
      if (fresh) setProject(fresh);
    });
    fetchNhanSu().then(setStaffList).catch(err => console.error("Error loading staff:", err));
    fetchCustomers().then(setCustomerList).catch(err => console.error("Error loading customers:", err));

    // Auto Realtime sync for this project
    const unsubscribe = subscribeToProjects((latestProjects) => {
      const match = latestProjects.find(p => p.id === projectId);
      if (match) {
        setProject(prev => {
          if (!prev) return match;
          // If user just updated locally (SOW, notes, info, stage, status), protect against stale realtime echoes
          const isRecentLocalChange = Date.now() - lastLocalActionTime.current < 3000;
          if (isRecentLocalChange) {
            return prev;
          }
          return match;
        });
      }
    });

    // Listen for AI Agent Plan Import completion to refresh live without reload
    const handleAiPlanUpdated = (ev: Event) => {
      const custom = ev as CustomEvent<{ projectId?: string; planId?: string }>;
      if (custom.detail?.projectId === projectId) {
        fetchProjectById(projectId).then((fresh) => {
          if (fresh) {
            setProject(fresh);
            if (custom.detail?.planId) {
              setActivePlanId(custom.detail.planId);
            }
          }
        });
      }
    };
    window.addEventListener("jpt:project-plan-updated", handleAiPlanUpdated);

    return () => {
      unsubscribe();
      window.removeEventListener("jpt:project-plan-updated", handleAiPlanUpdated);
    };
  }, [projectId]);

  // Auto-scroll Work Discussion chat to bottom when switching tab or receiving new messages
  useEffect(() => {
    if (activeTab === "timeline" && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeTab, project?.chatMessages?.length]);

  // Refresh current project from cache and Supabase
  const refreshProjectData = () => {
    const loadedProj = getProjectById(projectId);
    if (loadedProj) {
      setProject(loadedProj);
    }
    // Tránh race condition khi vừa lưu cục bộ (Supabase chưa kịp commit)
    if (Date.now() - lastLocalActionTime.current < 3000) {
      return;
    }
    fetchProjectById(projectId).then(fresh => {
      if (fresh) {
        setProject(prev => {
          if (!prev) return fresh;
          const isRecentLocalChange = Date.now() - lastLocalActionTime.current < 3000;
          if (isRecentLocalChange) {
            return prev;
          }
          return fresh;
        });
      }
    });
  };

  if (!project) {
    return (
      <MainLayout>
        <div className="bg-white p-8 rounded-2xl border border-slate-200 shadow-sm text-center">
          <AlertCircle size={48} className="mx-auto text-red-500 mb-4" />
          <h3 className="text-xl font-bold text-slate-800">Không tìm thấy dự án</h3>
          <p className="text-sm text-slate-500 mt-2">Dự án này không tồn tại hoặc đã bị xóa khỏi hệ thống.</p>
          <Link href="/projects" className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-medium text-sm transition">
            <ArrowLeft size={16} />
            <span>Quay lại danh sách</span>
          </Link>
        </div>
      </MainLayout>
    );
  }

  // Handle Project Status Change
  const handleStatusChange = (status: Project["status"]) => {
    if (!project) return;
    if ((status === "Hoàn thành" || status === "Completed") && (project.progress || 0) < 100) {
      alert(`Tiến trình dự án chưa đạt 100% (hiện tại: ${project.progress || 0}%). Không thể chọn trạng thái "Hoàn thành" khi tiến trình chưa đạt 100%!`);
      return;
    }
    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, status } : null);
    const updated = updateProject(project.id, { status });
    if (updated) {
      // Log status change in diary
      addDiaryEntry(project.id, {
        author: "John D.",
        content: `Thay đổi trạng thái dự án thành "${getStatusLabel(status)}"`,
        category: "Milestone"
      });
    }
  };

  // Handle Project Stage Change
  const handleStageChange = (stage: ProjectStage | string) => {
    if (!project) return;
    lastLocalActionTime.current = Date.now();
    setProject(prev => prev ? { ...prev, stage: stage as ProjectStage } : null);
    const updated = updateProject(project.id, { stage: stage as ProjectStage });
    if (updated) {
      addDiaryEntry(project.id, {
        author: "John D.",
        content: `Chuyển giai đoạn dự án sang "${stage}"`,
        category: "Milestone"
      });
    }
  };

  // Multi-Plan Helpers & Persistence
  const saveCurrentPlanTasks = (tasks: ProjectTask[], diaryMsg?: string) => {
    if (!project) return;
    if (resolvedPlanId === "main") {
      setProject(prev => prev ? { ...prev, plan: tasks } : null);
      updateProjectPlan(project.id, tasks);
    } else {
      const updatedSubPlans = (project.subPlans || []).map(sp =>
        sp.id === resolvedPlanId ? { ...sp, tasks, updatedAt: new Date().toISOString() } : sp
      );
      setProject(prev => prev ? { ...prev, subPlans: updatedSubPlans } : null);
      updateSpecificPlanTasks(project.id, resolvedPlanId, tasks);
    }
    if (diaryMsg) {
      addDiaryEntry(project.id, {
        author: "Admin",
        content: diaryMsg,
        category: "Update"
      });
    }
  };

  const saveCurrentPlanTasksAsync = async (tasks: ProjectTask[], diaryMsg?: string) => {
    if (!project) return;
    if (resolvedPlanId === "main") {
      const updated = await updateProjectPlanAsync(project.id, tasks);
      if (updated) setProject({ ...updated });
    } else {
      const updated = await updateSpecificPlanTasksAsync(project.id, resolvedPlanId, tasks);
      if (updated) setProject({ ...updated });
    }
    if (diaryMsg) {
      await addDiaryEntryAsync(project.id, {
        author: "Admin",
        content: diaryMsg,
        category: "Update"
      });
    }
  };

  const handleOpenRenamePlan = (planId: string, currentName: string) => {
    setPlanToRename({ id: planId, name: currentName });
    setRenamePlanInput(currentName);
    setIsRenamePlanModalOpen(true);
  };

  const handleConfirmRenamePlan = async () => {
    if (!project || !planToRename || !renamePlanInput.trim()) return;
    setIsSubPlanSubmitting(true);
    try {
      const updated = await renameProjectPlanAsync(project.id, planToRename.id, renamePlanInput.trim());
      if (updated) {
        setProject({ ...updated });
        await addDiaryEntryAsync(project.id, {
          author: "Admin",
          content: `Đã đổi tên kế hoạch "${planToRename.name}" thành "${renamePlanInput.trim()}"`,
          category: "Update"
        });
      }
      setIsRenamePlanModalOpen(false);
      setPlanToRename(null);
      setRenamePlanInput("");
    } finally {
      setIsSubPlanSubmitting(false);
    }
  };

  const handleOpenAddSubPlan = () => {
    const nextIdx = (project?.subPlans?.length || 0) + 1;
    setNewSubPlanName(`S-Plan ${nextIdx}`);
    setNewSubPlanCopySource("empty");
    setIsAddSubPlanModalOpen(true);
  };

  const handleConfirmAddSubPlan = async () => {
    if (!project || !newSubPlanName.trim()) return;
    setIsSubPlanSubmitting(true);
    try {
      const res = await createProjectSubPlanAsync(
        project.id,
        newSubPlanName.trim(),
        newSubPlanCopySource === "empty" ? undefined : newSubPlanCopySource
      );
      if (res) {
        setProject({ ...res.project });
        setActivePlanId(res.newSubPlan.id);
        setActiveTab("plan");
        await addDiaryEntryAsync(project.id, {
          author: "Admin",
          content: `Đã tạo Sub-plan mới: "${res.newSubPlan.name}" (${res.newSubPlan.tasks.length} công việc)`,
          category: "Update"
        });
      }
      setIsAddSubPlanModalOpen(false);
      setNewSubPlanName("");
    } finally {
      setIsSubPlanSubmitting(false);
    }
  };

  const handleDeleteSubPlan = async (subPlanId: string) => {
    if (!project) return;
    const sp = project.subPlans?.find(s => s.id === subPlanId);
    const spName = sp?.name || "Sub-Plan";
    if (!window.confirm(`Bạn có chắc chắn muốn xóa Sub-Plan "${spName}" cùng toàn bộ công việc bên trong không? Thao tác này không thể hoàn tác.`)) {
      return;
    }
    const updated = await deleteProjectSubPlanAsync(project.id, subPlanId);
    if (updated) {
      setProject({ ...updated });
      if (activePlanId === subPlanId) {
        setActivePlanId("main");
      }
      await addDiaryEntryAsync(project.id, {
        author: "Admin",
        content: `Đã xóa Sub-plan: "${spName}"`,
        category: "Update"
      });
    }
  };

  // Task Operations
  const handleToggleTaskStatus = (taskId: string, currentStatus: ProjectTask["status"]) => {
    const nextStatus: ProjectTask["status"] = currentStatus === 'Completed' ? 'Todo' : 'Completed';
    if (resolvedPlanId === "main") {
      updateTask(project.id, taskId, { status: nextStatus });
    } else {
      const nextPlan = currentPlanTasks.map(t => t.id === taskId ? { ...t, status: nextStatus, progress: nextStatus === 'Completed' ? 100 : 0 } : t);
      saveCurrentPlanTasks(nextPlan);
    }
    refreshProjectData();
  };

  const handleTaskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskForm.title.trim() || !taskForm.startDate || !taskForm.endDate) {
      alert("Vui lòng nhập đầy đủ các trường bắt buộc.");
      return;
    }
    const assigneeStr = taskAssignees.join(", ");
    const newTask: ProjectTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      ...taskForm,
      assignee: assigneeStr,
      progress: taskForm.status === 'Completed' ? 100 : 0,
      level: 'main',
      isHeader: false
    };
    const nextPlan = [...currentPlanTasks, newTask];
    const reindexed = autoAssignTaskIndices(nextPlan);
    const synced = syncPlanProgressHierarchy(reindexed);
    saveCurrentPlanTasks(synced, `Thêm công việc mới: "${taskForm.title}" giao cho ${assigneeStr || 'Chưa phân công'} (${currentPlanName})`);

    setIsTaskModalOpen(false);
    setTaskAssignees([]);
    setTaskForm({
      title: "",
      phase: "Phase 1: Chuẩn bị",
      assignee: "",
      startDate: "",
      endDate: "",
      status: "Todo"
    });
    refreshProjectData();
  };

  const handleDeleteTask = (taskId: string, taskTitle: string) => {
    if (window.confirm(`Xóa công việc "${taskTitle}"?`)) {
      deleteTask(project.id, taskId);
      
      // Log diary
      addDiaryEntry(project.id, {
        author: "John D.",
        content: `Đã xóa công việc: "${taskTitle}"`,
        category: "Update"
      });
      
      refreshProjectData();
    }
  };

  // Milestone Operations
  const handleMilestoneSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!milestoneForm.title.trim() || !milestoneForm.plannedDate) {
      alert("Vui lòng nhập đầy đủ các trường.");
      return;
    }
    addMilestone(project.id, {
      ...milestoneForm,
      status: "Pending"
    });

    // Log diary
    addDiaryEntry(project.id, {
      author: "John D.",
      content: `Thêm mốc mốc thời gian quan trọng: "${milestoneForm.title}" vào ngày ${formatDate(milestoneForm.plannedDate)}`,
      category: "Milestone"
    });

    setIsMilestoneFormOpen(false);
    setMilestoneForm({
      title: "",
      description: "",
      plannedDate: "",
      type: "Milestone"
    });
    refreshProjectData();
  };

  const handleReachMilestone = (milestoneId: string, milestoneTitle: string) => {
    updateMilestone(project.id, milestoneId, {
      status: "Reached",
      actualDate: new Date().toISOString().split('T')[0]
    });

    // Log diary
    addDiaryEntry(project.id, {
      author: "John D.",
      content: `Đạt cột mốc quan trọng: "${milestoneTitle}"`,
      category: "Resolve"
    });

    refreshProjectData();
  };

  // Document Operations
  const getProjectFolderSegments = (proj: Project): string[] => {
    const cleanPart = (s: string) =>
      (s || "")
        .replace(/[\\/:*?"<>|]/g, "-")
        .replace(/\s+/g, " ")
        .trim();
    const codePart = cleanPart(proj.code || "");
    const namePart = cleanPart(proj.name || "Du_An");
    const folderLabel = codePart ? `${codePart} - ${namePart}` : namePart;
    return ["Du_An", folderLabel.slice(0, 90)];
  };

  const formatDocDateTime = (dateStr?: string): string => {
    if (!dateStr) return "—";
    // Legacy date-only string YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
      const [y, m, d] = dateStr.trim().split("-");
      return `${d}/${m}/${y}`;
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  };

  const getDefaultPurposeFromCategory = (category?: ProjectDocument["category"]): string => {
    switch (category) {
      case "Contract": return "Hợp đồng & Phụ lục";
      case "Survey": return "Khảo sát yêu cầu";
      case "Design": return "Thiết kế kỹ thuật / Giải pháp";
      case "Report": return "Báo cáo tiến độ / Nghiệm thu";
      case "Minutes": return "Biên bản họp / Làm việc";
      default: return "Tài liệu dự án";
    }
  };

  const handleSelectDocFile = (file: File | null) => {
    if (!file) return;
    setDocUploadError(null);
    setSelectedDocFile(file);
    setIsDocFormOpen(true);
  };

  const handleDocSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    if (!selectedDocFile) {
      setDocUploadError("Vui lòng chọn tệp tài liệu cần tải lên.");
      return;
    }

    setDocUploading(true);
    setDocUploadError(null);

    try {
      const currentUser = getCurrentUser();
      const uploaderName = currentUser?.name || currentUser?.email || project.manager || "Hệ thống";
      const subFolders = getProjectFolderSegments(project);

      const uploadRes = await uploadFileToStorage(selectedDocFile, "projects", uploaderName, { subFolders });
      if (!uploadRes.success || !uploadRes.attachedFile) {
        setDocUploadError(uploadRes.error || "Không thể tải tệp lên kho lưu trữ.");
        return;
      }

      const uploaded = uploadRes.attachedFile;
      const ext = selectedDocFile.name.includes(".")
        ? selectedDocFile.name.split(".").pop()?.toLowerCase() || "file"
        : "file";
      const purposeText = docForm.purpose.trim() || getDefaultPurposeFromCategory(docForm.category);

      await addDocumentAsync(project.id, {
        name: uploaded.name || selectedDocFile.name,
        purpose: purposeText,
        type: ext,
        size: formatFileSize(selectedDocFile.size),
        uploadedDate: uploaded.uploadedAt || new Date().toISOString(),
        uploader: uploaderName,
        category: docForm.category,
        url: uploaded.url,
        downloadUrl: uploaded.downloadUrl || uploaded.url,
        driveFileId: uploaded.driveFileId,
        provider: uploaded.provider,
        folderPath: uploaded.folderPath || subFolders.join(" / "),
        folderUrl: uploaded.folderUrl
      });

      await addDiaryEntryAsync(project.id, {
        author: uploaderName,
        content: `Đã tải lên tài liệu: "${uploaded.name}" (Mục đích: ${purposeText} • Thư mục: ${uploaded.folderPath || subFolders.join(" / ")})`,
        category: "Update"
      });

      setSelectedDocFile(null);
      if (docFileInputRef.current) docFileInputRef.current.value = "";
      setDocForm({ purpose: "", category: "Design" });
      setIsDocFormOpen(false);
      refreshProjectData();
    } catch (err: any) {
      setDocUploadError(err?.message || "Lỗi khi tải lên tài liệu.");
    } finally {
      setDocUploading(false);
    }
  };

  const handleDownloadDoc = (doc: ProjectDocument) => {
    const targetUrl = doc.downloadUrl || doc.url;
    if (!targetUrl) {
      alert("Tài liệu này chưa có đường dẫn tệp tải xuống (tài liệu cũ). Bạn có thể bấm 'Thay thế' để tải tệp thật lên.");
      return;
    }
    const a = document.createElement("a");
    a.href = targetUrl;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.download = doc.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleTriggerReplaceDoc = (doc: ProjectDocument) => {
    replaceTargetDocRef.current = doc;
    if (replaceDocInputRef.current) {
      replaceDocInputRef.current.value = "";
      replaceDocInputRef.current.click();
    }
  };

  const handleReplaceDocFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetDoc = replaceTargetDocRef.current;
    if (!file || !targetDoc || !project) return;

    setReplacingDocId(targetDoc.id);
    setDocUploadError(null);

    try {
      const currentUser = getCurrentUser();
      const uploaderName = currentUser?.name || currentUser?.email || project.manager || "Hệ thống";
      const subFolders = getProjectFolderSegments(project);

      const uploadRes = await uploadFileToStorage(file, "projects", uploaderName, { subFolders });
      if (!uploadRes.success || !uploadRes.attachedFile) {
        alert(uploadRes.error || "Không thể tải tệp thay thế lên kho lưu trữ.");
        return;
      }

      const uploaded = uploadRes.attachedFile;
      const ext = file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() || "file" : "file";

      // Dọn tệp cũ trên Google Drive / Storage nếu có
      if (targetDoc.driveFileId || targetDoc.url) {
        deleteFileFromStorage({
          provider: targetDoc.provider,
          driveFileId: targetDoc.driveFileId,
          url: targetDoc.url
        }).catch(() => {});
      }

      await updateDocumentAsync(project.id, targetDoc.id, {
        name: uploaded.name || file.name,
        type: ext,
        size: formatFileSize(file.size),
        uploadedDate: uploaded.uploadedAt || new Date().toISOString(),
        uploader: uploaderName,
        url: uploaded.url,
        downloadUrl: uploaded.downloadUrl || uploaded.url,
        driveFileId: uploaded.driveFileId,
        provider: uploaded.provider,
        folderPath: uploaded.folderPath || subFolders.join(" / "),
        folderUrl: uploaded.folderUrl
      });

      await addDiaryEntryAsync(project.id, {
        author: uploaderName,
        content: `Đã thay thế tài liệu "${targetDoc.name}" bằng phiên bản mới "${uploaded.name}"`,
        category: "Update"
      });

      refreshProjectData();
    } catch (err: any) {
      alert(err?.message || "Lỗi khi thay thế tài liệu.");
    } finally {
      setReplacingDocId(null);
      replaceTargetDocRef.current = null;
      if (replaceDocInputRef.current) replaceDocInputRef.current.value = "";
    }
  };

  const handleDeleteDoc = async (doc: ProjectDocument) => {
    if (!project) return;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa tài liệu "${doc.name}" khỏi dự án?`)) return;

    setDeletingDocId(doc.id);
    try {
      if (doc.driveFileId || doc.url) {
        deleteFileFromStorage({
          provider: doc.provider,
          driveFileId: doc.driveFileId,
          url: doc.url
        }).catch(() => {});
      }

      await deleteDocumentAsync(project.id, doc.id);

      const currentUser = getCurrentUser();
      const uploaderName = currentUser?.name || currentUser?.email || project.manager || "Hệ thống";
      await addDiaryEntryAsync(project.id, {
        author: uploaderName,
        content: `Đã xóa tài liệu: "${doc.name}"`,
        category: "Update"
      });

      refreshProjectData();
    } catch (err: any) {
      alert(err?.message || "Lỗi khi xóa tài liệu.");
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleSaveDocPurpose = async (docId: string) => {
    if (!project) return;
    await updateDocumentAsync(project.id, docId, {
      purpose: editingPurposeValue.trim() || "Tài liệu dự án"
    });
    setEditingPurposeDocId(null);
    setEditingPurposeValue("");
    refreshProjectData();
  };

  // Work Discussion Chat Operations
  const handleSendChatMessage = async () => {
    if (!project || !chatInput.trim() || chatSending) return;
    setChatSending(true);
    try {
      const currentUser = getCurrentUser();
      const senderName = currentUser?.name || currentUser?.email || project.manager || "Thành viên";
      await addProjectChatMessageAsync(project.id, {
        sender: senderName,
        senderEmail: currentUser?.email,
        senderRole: currentUser?.roleLabel || currentUser?.role,
        content: chatInput.trim(),
        taskRef: chatTaskRef || undefined
      });
      setChatInput("");
      setChatTaskRef("");
      refreshProjectData();
    } catch (err) {
      console.error("Error sending chat message:", err);
    } finally {
      setChatSending(false);
    }
  };

  const handleDeleteChatMessage = async (msgId: string) => {
    if (!project) return;
    if (!window.confirm("Bạn có chắc chắn muốn xóa tin nhắn này?")) return;
    await deleteProjectChatMessageAsync(project.id, msgId);
    refreshProjectData();
  };

  // Create Task Request (TR-) directly from a Plan row
  const toLocalDateTimeInput = (dateStr?: string): string => {
    if (!dateStr) {
      const now = new Date();
      const pad = (n: number) => String(n).padStart(2, "0");
      return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
      return `${dateStr.trim()}T09:00`;
    }
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const handleOpenTaskRequestModal = (task: ProjectTask) => {
    if (!project) return;
    const currentUser = getCurrentUser();
    const requesterName = currentUser?.name || project.manager || "";
    const idxLabel = task.taskIndex ? `[${task.taskIndex}] ` : "";
    const planLabel = activePlanId === "main"
      ? (project.mainPlanName || "M-Plan")
      : (project.subPlans?.find((sp) => sp.id === activePlanId)?.name || "Sub-Plan");

    const descLines = [
      `Dự án: ${project.code ? `[${project.code}] ` : ""}${project.name}`,
      project.customer ? `Khách hàng: ${project.customer}` : "",
      `Kế hoạch: ${planLabel}`,
      `Hạng mục công việc: ${idxLabel}${task.title || ""}`,
      task.notes ? `Ghi chú: ${task.notes}` : ""
    ].filter(Boolean);

    setTaskRequestSourceTask(task);
    setTaskRequestError("");
    setTaskRequestForm({
      title: task.title ? `${idxLabel}${task.title}` : `Yêu cầu công việc - ${project.code || project.name}`,
      description: descLines.join("\n"),
      startTime: toLocalDateTimeInput(task.startDate),
      deadlineTime: task.endDate ? toLocalDateTimeInput(task.endDate).replace("T09:00", "T17:30") : "",
      requester: requesterName,
      assignee: task.assignee || "",
      follower: project.manager && project.manager !== task.assignee ? project.manager : ""
    });
    setTaskRequestModalOpen(true);
  };

  const handleSubmitTaskRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    if (!taskRequestForm.title.trim()) {
      setTaskRequestError("Vui lòng nhập tiêu đề yêu cầu công việc.");
      return;
    }

    setTaskRequestSubmitting(true);
    setTaskRequestError("");
    try {
      const startIso = taskRequestForm.startTime
        ? new Date(taskRequestForm.startTime).toISOString()
        : new Date().toISOString();
      const deadlineIso = taskRequestForm.deadlineTime
        ? new Date(taskRequestForm.deadlineTime).toISOString()
        : undefined;

      const created = await createRequest({
        title: taskRequestForm.title.trim(),
        type: "Yêu cầu công việc",
        taskCategory: "Mã dự án",
        taskRefCode: project.code || project.id,
        taskRefTitle: project.name,
        description: taskRequestForm.description.trim(),
        requester: taskRequestForm.requester.trim() || project.manager || "Hệ thống",
        assignee: taskRequestForm.assignee.trim(),
        follower: taskRequestForm.follower.trim(),
        startTime: startIso,
        requestTime: new Date().toISOString(),
        deadlineTime: deadlineIso,
        status: "New",
        customerId: project.customerId,
        customerName: project.customer,
        projectId: project.id,
        projectName: project.name
      });

      const currentUser = getCurrentUser();
      await addDiaryEntryAsync(project.id, {
        author: currentUser?.name || taskRequestForm.requester || project.manager || "Hệ thống",
        content: `Đã tạo Yêu cầu công việc (${created.code}): "${created.title}"${created.assignee ? ` — Giao cho: ${created.assignee}` : ""}`,
        category: "Update"
      });

      setTaskRequestModalOpen(false);
      setTaskRequestSourceTask(null);
      setTaskRequestToast({ code: created.code, title: created.title });
      setTimeout(() => {
        setTaskRequestToast((prev) => (prev?.code === created.code ? null : prev));
      }, 8000);
      refreshProjectData();
    } catch (err: any) {
      setTaskRequestError(err?.message || "Không thể tạo yêu cầu công việc.");
    } finally {
      setTaskRequestSubmitting(false);
    }
  };

  // Diary Operations
  const handleDiarySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!diaryForm.content.trim()) return;

    addDiaryEntry(project.id, diaryForm);
    setDiaryForm(prev => ({
      ...prev,
      content: ""
    }));
    refreshProjectData();
  };


  // Helper to determine 4-level hierarchy: 1 -> Phase, 1.1 -> Main task, 1.1.1 -> Sub task, 1.1.1.1 -> Child task
  const resolveTaskLevel = (task: ProjectTask): 'Phase' | 'Main task' | 'Sub task' | 'Child task' => {
    // 1. Primary rule: Explicit level property on task
    if (task.level === 'phase' || task.isHeader) return 'Phase';
    if (task.level === 'child') return 'Child task';
    if (task.level === 'sub') return 'Sub task';
    if (task.level === 'main') return 'Main task';

    // 2. Secondary rule: Determine by taskIndex (STT) if level not set
    if (task.taskIndex) {
      const clean = String(task.taskIndex).trim();
      const dots = (clean.match(/\./g) || []).length;
      if (dots >= 3) return 'Child task';
      if (dots === 2) return 'Sub task';
      if (dots === 1) return 'Main task';
      if (dots === 0 && (/^\d+$/.test(clean) || clean.toLowerCase().includes('phase'))) return 'Phase';
    }
    return 'Main task';
  };

  // Re-indexing logic for 4 levels: Level 1 (1, 2), Level 2 (1.1, 1.2), Level 3 (1.1.1, 1.1.2), Level 4 (1.1.1.1, 1.1.1.2)
  const autoAssignTaskIndices = (tasks: ProjectTask[]): ProjectTask[] => {
    let phaseCount = 0;
    let mainCount = 0;
    let subCount = 0;
    let childCount = 0;

    return tasks.map(task => {
      const lvl = resolveTaskLevel(task);
      if (lvl === 'Phase') {
        phaseCount++;
        mainCount = 0;
        subCount = 0;
        childCount = 0;
        return { 
          ...task, 
          level: 'phase' as TaskLevel,
          isHeader: true,
          taskIndex: `${phaseCount}`,
          phase: `Phase ${phaseCount}: ${task.title}` 
        };
      } else if (lvl === 'Main task') {
        mainCount++;
        subCount = 0;
        childCount = 0;
        const curPhase = phaseCount > 0 ? phaseCount : 1;
        return { 
          ...task, 
          level: 'main' as TaskLevel,
          isHeader: false,
          taskIndex: `${curPhase}.${mainCount}`,
          phase: `Phase ${curPhase}` 
        };
      } else if (lvl === 'Sub task') {
        subCount++;
        childCount = 0;
        const curPhase = phaseCount > 0 ? phaseCount : 1;
        const curMain = mainCount > 0 ? mainCount : 1;
        return { 
          ...task, 
          level: 'sub' as TaskLevel,
          isHeader: false,
          taskIndex: `${curPhase}.${curMain}.${subCount}`,
          phase: `Phase ${curPhase}` 
        };
      } else {
        // Child task (Cấp 4)
        childCount++;
        const curPhase = phaseCount > 0 ? phaseCount : 1;
        const curMain = mainCount > 0 ? mainCount : 1;
        const curSub = subCount > 0 ? subCount : 1;
        return { 
          ...task, 
          level: 'child' as TaskLevel,
          isHeader: false,
          taskIndex: `${curPhase}.${curMain}.${curSub}.${childCount}`,
          phase: `Phase ${curPhase}` 
        };
      }
    });
  };

  
  // Inline Plan Table Operations (directly edit without entering edit mode)
  // Tính số ngày kế hoạch theo cấu hình Setting (có hoặc không bao gồm Thứ 7, Chủ Nhật)
  const computeDurationDays = (
    startStr?: string,
    endStr?: string,
    includeWeekendsOverride?: boolean
  ): number | null => {
    const sNorm = normalizeDateInput(startStr);
    const eNorm = normalizeDateInput(endStr);
    if (!sNorm || !eNorm) return null;
    const s = new Date(`${sNorm}T00:00:00`);
    const e = new Date(`${eNorm}T00:00:00`);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return null;
    if (e.getTime() < s.getTime()) return null;

    const incWeekends = includeWeekendsOverride ?? planIncludeWeekends;
    if (incWeekends) {
      return Math.round((e.getTime() - s.getTime()) / 86400000) + 1;
    }

    let workdays = 0;
    let calendarDays = 0;
    const cursor = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    while (cursor.getTime() <= e.getTime()) {
      calendarDays++;
      const dow = cursor.getDay();
      if (dow !== 0 && dow !== 6) {
        workdays++;
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return workdays > 0 ? workdays : calendarDays;
  };

  const toLocalIso = (d: Date): string => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  };

  const snapToWorkdayIfNeeded = (
    iso: string,
    direction: 1 | -1 = 1,
    includeWeekendsOverride?: boolean
  ): string => {
    const incWeekends = includeWeekendsOverride ?? planIncludeWeekends;
    if (incWeekends) return iso;
    const d = new Date(`${iso}T00:00:00`);
    if (isNaN(d.getTime())) return iso;
    while (d.getDay() === 0 || d.getDay() === 6) {
      d.setDate(d.getDate() + direction);
    }
    return toLocalIso(d);
  };

  const addPlanDaysIso = (
    iso: string,
    daysCount: number,
    direction: 1 | -1,
    includeWeekendsOverride?: boolean
  ): string => {
    const d = new Date(`${iso}T00:00:00`);
    if (isNaN(d.getTime())) return "";
    const incWeekends = includeWeekendsOverride ?? planIncludeWeekends;
    let remaining = Math.max(1, daysCount) - 1;
    if (incWeekends) {
      d.setDate(d.getDate() + direction * remaining);
      return toLocalIso(d);
    }
    while (remaining > 0) {
      d.setDate(d.getDate() + direction);
      const dow = d.getDay();
      if (dow !== 0 && dow !== 6) {
        remaining--;
      }
    }
    return toLocalIso(d);
  };

  // Tìm ngày Kết thúc kế hoạch gần nhất của task trước đó (bỏ qua dòng Phase và dòng tổng hợp cha)
  const findPreviousTaskEndDate = (sourceList: ProjectTask[], currentIdx: number): string => {
    for (let i = currentIdx - 1; i >= 0; i--) {
      const prevTask = sourceList[i];
      if (!prevTask) continue;
      const lvl = resolveTaskLevel(prevTask);
      if (lvl === "Phase" || prevTask.isHeader) continue;
      const resolved = getResolvedTaskDates(sourceList, i);
      if (resolved.isAuto) continue;
      const eNorm = normalizeDateInput(prevTask.endDate);
      if (eNorm) return eNorm;
      const sNorm = normalizeDateInput(prevTask.startDate);
      if (sNorm) return sNorm;
    }
    return "";
  };

  const handleDurationDaysChange = (idx: number, rawVal: string, isTemp: boolean) => {
    const days = parseInt(rawVal, 10);
    if (isNaN(days) || days < 1) return;
    const sourceList = isTemp ? tempPlan : currentPlanTasks;
    const target = sourceList[idx];
    if (!target) return;

    let effectiveStart = normalizeDateInput(target.startDate);
    if (!effectiveStart) {
      const prevEnd = findPreviousTaskEndDate(sourceList, idx);
      if (prevEnd) {
        effectiveStart = snapToWorkdayIfNeeded(prevEnd, 1);
      } else {
        const projStart = normalizeDateInput(project?.startDate);
        effectiveStart = snapToWorkdayIfNeeded(
          projStart || new Date().toISOString().split("T")[0],
          1
        );
      }
    }

    const nextEnd = addPlanDaysIso(effectiveStart, days, 1);
    if (!nextEnd) return;

    if (isTemp) {
      setTempPlan((prev) =>
        prev.map((task, i) =>
          i === idx ? { ...task, startDate: effectiveStart, endDate: nextEnd } : task
        )
      );
    } else {
      if (!project) return;
      const newPlan = [...currentPlanTasks];
      newPlan[idx] = {
        ...newPlan[idx],
        startDate: effectiveStart,
        endDate: nextEnd,
      };
      const synced = syncPlanProgressHierarchy(newPlan);
      saveCurrentPlanTasks(synced);
    }
  };

  const handleInlineTaskFieldChange = (idx: number, field: keyof ProjectTask, value: any) => {
    if (!project) return;
    const currentTask = currentPlanTasks[idx];
    const currentVal = currentTask?.[field];
    if (currentVal === value) return;

    const newPlan = [...currentPlanTasks];
    const updatedTask: ProjectTask = {
      ...newPlan[idx],
      [field]: value,
    };

    // Ở chế độ "Theo số ngày": khi đổi Bắt đầu kế hoạch của task đã có số ngày -> tự nhảy Kết thúc kế hoạch giữ nguyên số ngày
    if (field === "startDate" && planScheduleMode === "duration" && value) {
      const prevDays = computeDurationDays(currentTask?.startDate, currentTask?.endDate);
      const newStartNorm = normalizeDateInput(String(value));
      if (prevDays !== null && newStartNorm) {
        const nextEnd = addPlanDaysIso(newStartNorm, prevDays, 1);
        if (nextEnd) updatedTask.endDate = nextEnd;
      }
    }

    newPlan[idx] = updatedTask;

    const reindexed = field === 'title' ? autoAssignTaskIndices(newPlan) : newPlan;
    const synced = syncPlanProgressHierarchy(reindexed);
    saveCurrentPlanTasks(synced);
  };

  const handleInlineTaskStatusChange = (task: ProjectTask, idx: number, newStatus: ProjectTask["status"]) => {
    if (!project) return;
    let newProgress = task.progress;
    if (newStatus === "Completed") newProgress = 100;
    else if (newStatus === "Todo") newProgress = 0;
    else if (newStatus === "In Progress" && (newProgress === 0 || newProgress === 100)) newProgress = 50;

    const newPlan = [...currentPlanTasks];
    newPlan[idx] = {
      ...newPlan[idx],
      status: newStatus,
      progress: newProgress,
      actualEndDate: newStatus === "Completed" ? (newPlan[idx].actualEndDate || new Date().toISOString().split("T")[0]) : (newStatus === "Todo" ? "" : newPlan[idx].actualEndDate)
    };

    const synced = syncPlanProgressHierarchy(newPlan);
    saveCurrentPlanTasks(synced);
  };

  const handleInlineTaskProgressChange = (task: ProjectTask, idx: number, progressVal: number) => {
    if (!project) return;
    const validProgress = Math.max(0, Math.min(100, isNaN(progressVal) ? 0 : progressVal));
    if (validProgress === task.progress) return;
    let newStatus = task.status;
    if (validProgress === 100) newStatus = "Completed";
    else if (validProgress > 0) newStatus = "In Progress";
    else newStatus = "Todo";

    const newPlan = [...currentPlanTasks];
    newPlan[idx] = {
      ...newPlan[idx],
      progress: validProgress,
      status: newStatus,
      actualEndDate: validProgress === 100 ? (newPlan[idx].actualEndDate || new Date().toISOString().split("T")[0]) : (validProgress === 0 ? "" : newPlan[idx].actualEndDate)
    };

    const synced = syncPlanProgressHierarchy(newPlan);
    saveCurrentPlanTasks(synced);
  };

  const handleInlineTaskTitleBlur = (task: ProjectTask, idx: number, newTitle: string) => {
    if (!project) return;
    if ((task.title || "") === newTitle.trim()) return;
    handleInlineTaskFieldChange(idx, "title", newTitle.trim());
  };

  const handleInlineTaskNotesBlur = (task: ProjectTask, idx: number, newNotes: string) => {
    if (!project) return;
    if ((task.notes || "") === newNotes.trim()) return;
    const newPlan = [...currentPlanTasks];
    newPlan[idx] = {
      ...newPlan[idx],
      notes: newNotes.trim()
    };
    saveCurrentPlanTasks(newPlan);
  };

  const handleDeletePlanTask = (task: ProjectTask, idx: number) => {
    if (!project) return;
    const isPhase = resolveTaskLevel(task) === 'Phase' || task.isHeader;
    if (isPhase) {
      const childTasks = getSubTasksForHeader(currentPlanTasks, idx);
      let confirmMsg = `Bạn có chắc chắn muốn xóa Giai đoạn (Phase) "${task.title || 'Phase'}"?`;
      if (childTasks.length > 0) {
        confirmMsg += `\nLưu ý: Giai đoạn này đang có ${childTasks.length} công việc trực thuộc. Toàn bộ các công việc này cũng sẽ bị xóa cùng với giai đoạn.`;
      }
      if (window.confirm(confirmMsg)) {
        const deleteCount = 1 + childTasks.length;
        const newPlan = [...currentPlanTasks];
        newPlan.splice(idx, deleteCount);
        const reindexed = autoAssignTaskIndices(newPlan);
        const synced = syncPlanProgressHierarchy(reindexed);
        saveCurrentPlanTasks(synced, `Đã xóa giai đoạn: "${task.title || 'Phase'}"${childTasks.length > 0 ? ` kèm ${childTasks.length} công việc trực thuộc` : ''} trong ${currentPlanName}`);
      }
    } else {
      if (window.confirm(`Bạn có chắc chắn muốn xóa công việc "${task.title || 'Công việc'}"?`)) {
        const newPlan = currentPlanTasks.filter((_, i) => i !== idx);
        const reindexed = autoAssignTaskIndices(newPlan);
        const synced = syncPlanProgressHierarchy(reindexed);
        saveCurrentPlanTasks(synced, `Đã xóa công việc: "${task.title}" trong ${currentPlanName}`);
      }
    }
  };

  const handleStartEditPlan = () => {
    if (!project) return;
    setIsMoveMode(false);
    setTempPlan(currentPlanTasks || []);
    setIsEditingPlan(true);
  };

  const handleSavePlanEdits = async () => {
    if (!project) return;
    const reindexed = autoAssignTaskIndices(tempPlan);
    const synced = syncPlanProgressHierarchy(reindexed);
    await saveCurrentPlanTasksAsync(synced, `Cập nhật trực tiếp danh sách công việc dự án trong [${currentPlanName}]`);
    const latest = getProjectById(project.id);
    if (latest) setProject({ ...latest });
    setIsEditingPlan(false);
  };

  const handleCancelPlanEdits = () => {
    setIsEditingPlan(false);
  };

  // Quick add task right below the currently selected row (or at the end) without entering edit mode
  const handleAddTaskAtSelection = (level: TaskLevel = 'main') => {
    setIsTaskDropdownOpen(false);

    const newTask: ProjectTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title: "",
      phase: "Phase 1: Chuẩn bị",
      assignee: "",
      startDate: "",
      endDate: "",
      status: "Todo" as ProjectTask["status"],
      progress: 0,
      level,
      isHeader: level === 'phase',
      notes: ""
    };

    if (isEditingPlan) {
      setTempPlan(prev => {
        const targetIdx = selectedTaskId 
          ? prev.findIndex((t, i) => (t.id && t.id === selectedTaskId) || (t.id || String(i)) === selectedTaskId || String(i) === selectedTaskId)
          : -1;
        const insertAt = targetIdx >= 0 ? targetIdx + 1 : prev.length;
        const nextPlan = [...prev];
        nextPlan.splice(insertAt, 0, newTask);
        return autoAssignTaskIndices(nextPlan);
      });
      setSelectedTaskId(newTask.id);
    } else {
      if (!project) return;
      const prevPlan = currentPlanTasks || [];
      const targetIdx = selectedTaskId 
        ? prevPlan.findIndex((t, i) => (t.id && t.id === selectedTaskId) || (t.id || String(i)) === selectedTaskId || String(i) === selectedTaskId)
        : -1;
      const insertAt = targetIdx >= 0 ? targetIdx + 1 : prevPlan.length;
      const nextPlan = [...prevPlan];
      nextPlan.splice(insertAt, 0, newTask);
      const reindexed = autoAssignTaskIndices(nextPlan);
      const synced = syncPlanProgressHierarchy(reindexed);

      saveCurrentPlanTasks(synced);
      setSelectedTaskId(newTask.id);
    }
  };

  // Task Detail Modal Handlers (double click on task row)
  const handleOpenTaskDetailModal = (task: ProjectTask, index: number) => {
    const lvl = task.level || (resolveTaskLevel(task) === 'Phase' ? 'phase' : resolveTaskLevel(task) === 'Sub task' ? 'sub' : resolveTaskLevel(task) === 'Child task' ? 'child' : 'main');
    setTaskDetailModalTarget({ task, index });
    setTaskDetailForm({ ...task, level: lvl });
    setIsTaskDetailModalOpen(true);
  };

  const handleCloseTaskDetailModal = () => {
    setIsTaskDetailModalOpen(false);
    setTaskDetailModalTarget(null);
    setTaskDetailForm(null);
  };

  const handleSaveTaskDetail = async () => {
    if (!taskDetailModalTarget || !taskDetailForm) return;
    const { index } = taskDetailModalTarget;

    const updatedTask: ProjectTask = {
      ...taskDetailForm,
      isHeader: taskDetailForm.level === 'phase',
    };

    if (isEditingPlan) {
      setTempPlan(prev => {
        const next = [...prev];
        next[index] = updatedTask;
        return autoAssignTaskIndices(next);
      });
      handleCloseTaskDetailModal();
    } else {
      if (!project) return;
      const nextPlan = [...currentPlanTasks];
      nextPlan[index] = updatedTask;
      const reindexed = autoAssignTaskIndices(nextPlan);
      const synced = syncPlanProgressHierarchy(reindexed);
      await saveCurrentPlanTasksAsync(synced, `Cập nhật chi tiết công việc: "${updatedTask.title || updatedTask.taskIndex}" trong ${currentPlanName}`);
      handleCloseTaskDetailModal();
    }
  };

  const handleDeleteFromDetailModal = () => {
    if (!taskDetailModalTarget || !project) return;
    const { task, index } = taskDetailModalTarget;
    handleCloseTaskDetailModal();
    if (isEditingPlan) {
      handleRemoveTempTask(index);
    } else {
      handleDeletePlanTask(task, index);
    }
  };

  const renderTaskDropdownMenu = () => (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={() => setIsTaskDropdownOpen(false)}
      />
      <div className="absolute left-0 mt-1.5 w-60 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-150">
        <div className="px-3 py-1.5 font-bold text-[10px] text-slate-400 uppercase tracking-wider border-b border-slate-100">
          Chọn loại công việc
        </div>
        <button
          type="button"
          onClick={() => handleAddTaskAtSelection('phase')}
          className="w-full text-left px-3 py-2 hover:bg-blue-50 text-slate-700 hover:text-blue-700 flex items-center gap-2.5 transition cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 inline-block shrink-0" />
          <div className="flex flex-col">
            <span className="font-bold text-xs text-blue-950">Phase</span>
            <span className="text-[10px] text-slate-500">Giai đoạn lớn (Cấp 1)</span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleAddTaskAtSelection('main')}
          className="w-full text-left px-3 py-2 hover:bg-amber-50 text-slate-700 hover:text-amber-800 flex items-center gap-2.5 transition cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block shrink-0" />
          <div className="flex flex-col">
            <span className="font-bold text-xs text-slate-800">Main task</span>
            <span className="text-[10px] text-slate-500">Công việc chính (Cấp 2)</span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleAddTaskAtSelection('sub')}
          className="w-full text-left px-3 py-2 hover:bg-violet-50 text-slate-700 hover:text-violet-700 flex items-center gap-2.5 transition cursor-pointer"
        >
          <span className="w-2.5 h-2.5 rounded-sm bg-violet-500 inline-block shrink-0" />
          <div className="flex flex-col">
            <span className="font-bold text-xs text-slate-700">Sub task</span>
            <span className="text-[10px] text-slate-500">Công việc con (Cấp 3)</span>
          </div>
        </button>
        <button
          type="button"
          onClick={() => handleAddTaskAtSelection('child')}
          className="w-full text-left px-3 py-2 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 flex items-center gap-2.5 transition cursor-pointer border-t border-slate-100"
        >
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block shrink-0" />
          <div className="flex flex-col">
            <span className="font-bold text-xs text-emerald-900">Task cấp 4 (Mục con)</span>
            <span className="text-[10px] text-slate-500">Chi tiết dưới Sub task (Cấp 4)</span>
          </div>
        </button>
      </div>
    </>
  );

  const handleTaskLevelChange = (index: number, newLevel: TaskLevel) => {
    setTempPlan(prev => {
      const nextPlan = prev.map((task, idx) => {
        if (idx === index) {
          return {
            ...task,
            level: newLevel,
            isHeader: newLevel === 'phase'
          };
        }
        return task;
      });
      return autoAssignTaskIndices(nextPlan);
    });
  };

  const handleRemoveTempTask = (index: number) => {
    setTempPlan(prev => {
      const task = prev[index];
      const isPhase = task && (resolveTaskLevel(task) === 'Phase' || task.isHeader);
      if (isPhase) {
        const childTasks = getSubTasksForHeader(prev, index);
        const count = 1 + childTasks.length;
        const next = [...prev];
        next.splice(index, count);
        return autoAssignTaskIndices(next);
      }
      const nextPlan = prev.filter((_, idx) => idx !== index);
      return autoAssignTaskIndices(nextPlan);
    });
  };

  const handleTempTaskChange = (index: number, field: keyof ProjectTask, value: any) => {
    setTempPlan(prev => {
      const nextPlan = prev.map((task, idx) => {
        if (idx === index) {
          const updated = { ...task, [field]: value };
          if (field === "startDate" && planScheduleMode === "duration" && value) {
            const prevDays = computeDurationDays(task.startDate, task.endDate);
            const newStartNorm = normalizeDateInput(String(value));
            if (prevDays !== null && newStartNorm) {
              const nextEnd = addPlanDaysIso(newStartNorm, prevDays, 1);
              if (nextEnd) updated.endDate = nextEnd;
            }
          }
          if (field === 'status' && value === 'Completed') {
            updated.progress = 100;
          }
          if (field === 'progress') {
            const pVal = Number(value);
            updated.progress = pVal;
            if (pVal === 100) {
              updated.status = 'Completed';
            } else if (pVal === 0) {
              updated.status = 'Todo';
            } else {
              updated.status = 'In Progress';
            }
          }
          return updated;
        }
        return task;
      });
      return autoAssignTaskIndices(nextPlan);
    });
  };

  const moveTaskUp = (index: number) => {
    if (index === 0) return;
    setTempPlan(prev => {
      const nextPlan = [...prev];
      const temp = nextPlan[index];
      nextPlan[index] = nextPlan[index - 1];
      nextPlan[index - 1] = temp;
      return autoAssignTaskIndices(nextPlan);
    });
  };

  const moveTaskDown = (index: number) => {
    setTempPlan(prev => {
      if (index === prev.length - 1) return prev;
      const nextPlan = [...prev];
      const temp = nextPlan[index];
      nextPlan[index] = nextPlan[index + 1];
      nextPlan[index + 1] = temp;
      return autoAssignTaskIndices(nextPlan);
    });
  };

  // Drag-and-drop handlers for plan tasks
  const handleDragStart = (idx: number) => {
    setDragIndex(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    setDragOverIndex(idx);
  };

  const handleDrop = (idx: number) => {
    if (dragIndex === null || dragIndex === idx) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    setTempPlan(prev => {
      const next = [...prev];
      const [dragged] = next.splice(dragIndex, 1);
      next.splice(idx, 0, dragged);
      return autoAssignTaskIndices(next);
    });
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  // Move mode operations for current plan tasks
  const handleMovePlanRow = (fromIdx: number, toIdx: number) => {
    if (!project) return;
    const total = currentPlanTasks.length;
    if (fromIdx < 0 || fromIdx >= total || toIdx < 0 || toIdx >= total || fromIdx === toIdx) return;
    const newPlan = [...currentPlanTasks];
    const [movedItem] = newPlan.splice(fromIdx, 1);
    newPlan.splice(toIdx, 0, movedItem);
    const reindexed = autoAssignTaskIndices(newPlan);
    const synced = syncPlanProgressHierarchy(reindexed);
    
    // Cập nhật state và lưu
    saveCurrentPlanTasks(synced);
  };

  const handleMovePlanRowToPosition = (fromIdx: number, targetRowVal: string | number) => {
    if (!project) return;
    const targetRow = typeof targetRowVal === "number" ? targetRowVal : parseInt(String(targetRowVal).trim(), 10);
    const total = currentPlanTasks.length;
    if (isNaN(targetRow) || targetRow < 1 || targetRow > total) return;
    const toIdx = targetRow - 1;
    if (toIdx === fromIdx) return;
    handleMovePlanRow(fromIdx, toIdx);
  };

  const handleMoveTempPlanRowToPosition = (fromIdx: number, targetRowVal: string | number) => {
    const targetRow = typeof targetRowVal === "number" ? targetRowVal : parseInt(String(targetRowVal).trim(), 10);
    const total = tempPlan.length;
    if (isNaN(targetRow) || targetRow < 1 || targetRow > total) return;
    const toIdx = targetRow - 1;
    if (toIdx === fromIdx) return;
    setTempPlan(prev => {
      const next = [...prev];
      const [dragged] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, dragged);
      return autoAssignTaskIndices(next);
    });
  };

  const handleMoveModeDragStart = (idx: number) => {
    setMoveModeDragIdx(idx);
  };

  const handleMoveModeDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (moveModeOverIdx !== idx) {
      setMoveModeOverIdx(idx);
    }
  };

  const handleMoveModeDrop = (idx: number) => {
    if (moveModeDragIdx === null || moveModeDragIdx === idx) {
      setMoveModeDragIdx(null);
      setMoveModeOverIdx(null);
      return;
    }
    handleMovePlanRow(moveModeDragIdx, idx);
    setMoveModeDragIdx(null);
    setMoveModeOverIdx(null);
  };

  const handleMoveModeDragEnd = () => {
    setMoveModeDragIdx(null);
    setMoveModeOverIdx(null);
  };

  // Normalization helper for dates (returns clean YYYY-MM-DD or empty string)
  const normalizeDateInput = (val?: any): string => {
    if (!val) return "";
    const str = String(val).trim();
    if (!str) return "";

    // ISO timestamp e.g. 2026-07-05T00:00:00 or 2026-07-05
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      return str.slice(0, 10);
    }

    // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    const dmyMatch = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
    if (dmyMatch) {
      const d = dmyMatch[1].padStart(2, "0");
      const m = dmyMatch[2].padStart(2, "0");
      const y = dmyMatch[3];
      return `${y}-${m}-${d}`;
    }

    // YYYY/MM/DD or YYYY.MM.DD
    const ymdMatch = str.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
    if (ymdMatch) {
      const y = ymdMatch[1];
      const m = ymdMatch[2].padStart(2, "0");
      const d = ymdMatch[3].padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    // Excel serial number (e.g. 45200)
    const num = Number(str);
    if (!isNaN(num) && num > 30000 && num < 60000) {
      try {
        const d = new Date(Math.round((num - 25569) * 86400 * 1000));
        if (!isNaN(d.getTime())) {
          return d.toISOString().slice(0, 10);
        }
      } catch {}
    }

    // General ISO / parse
    const parsed = Date.parse(str);
    if (!isNaN(parsed)) {
      const d = new Date(parsed);
      if (!isNaN(d.getTime())) {
        return d.toISOString().slice(0, 10);
      }
    }
    return "";
  };

  // Helper to extract values by fuzzy column headers
  const getCellVal = (row: Record<string, any>, candidateKeys: string[]): string => {
    const keys = Object.keys(row);
    for (const cand of candidateKeys) {
      const normCand = cand.toLowerCase().trim().replace(/[\s_\-]+/g, "");

      // 1. Exact match (ignore spaces & casing)
      const exactKey = keys.find(k => {
        if (k.length > 50) return false;
        const normK = k.toLowerCase().trim().replace(/[\s_\-]+/g, "");
        return normK === normCand;
      });
      if (exactKey && row[exactKey] !== undefined && row[exactKey] !== null) {
        const val = String(row[exactKey]).trim();
        if (val !== "") return val;
      }

      // 2. Substring match (only for short keys <= 40 chars)
      const foundKey = keys.find(k => {
        if (k.length > 40) return false;
        const normK = k.toLowerCase().trim().replace(/[\s_\-]+/g, "");
        return normK.includes(normCand);
      });
      if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null) {
        const val = String(row[foundKey]).trim();
        if (val !== "") return val;
      }
    }
    return "";
  };

  // Export Plan to Excel (.xlsx)
  const handleExportExcel = async (isTemplate: boolean = false) => {
    if (!project) return;
    setIsExportingPlan(true);
    setIsExportDropdownOpen(false);

    try {
      const syncedForExcel = isTemplate
        ? []
        : syncPlanProgressHierarchy(currentPlanTasks).map((t, idx, arr) => {
            const resolved = getResolvedTaskDates(arr, idx);
            return {
              ...t,
              startDate: resolved.startDate,
              endDate: resolved.endDate,
              actualStartDate: resolved.actualStartDate,
              actualEndDate: resolved.actualEndDate,
            };
          });

      const res = await fetch("/api/projects/export-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectCode: project.code,
          projectName: project.name,
          customer: project.customer,
          manager: project.manager,
          startDate: project.startDate,
          endDate: project.endDate,
          plan: syncedForExcel,
          isTemplate,
          includeWeekends: planIncludeWeekends,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Không thể tạo file Excel.");
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const downloadAnchor = document.createElement("a");
      downloadAnchor.href = url;
      downloadAnchor.download = isTemplate
        ? "mau_ke_hoach_du_an.xlsx"
        : `ke_hoach_${project.code || "du_an"}_${currentPlanName.replace(/\s+/g, "_")}.xlsx`;
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      window.URL.revokeObjectURL(url);

      addDiaryEntry(project.id, {
        author: "John D.",
        content: isTemplate
          ? `Tải tệp mẫu kế hoạch dự án Excel (.xlsx)`
          : `Xuất dữ liệu kế hoạch [${currentPlanName}] ra tệp Excel (.xlsx)`,
        category: "Update",
      });
    } catch (err: any) {
      console.error("Export Excel error:", err);
      alert("Lỗi khi xuất file Excel: " + (err?.message || "Không xác định"));
    } finally {
      setIsExportingPlan(false);
    }
  };

  // Export Plan to CSV (.csv)
  const handleExportCsv = (isTemplate: boolean = false) => {
    if (!project) return;
    setIsExportDropdownOpen(false);

    const headers = [
      "STT",
      "Công việc",
      "Số ngày",
      "Bắt đầu kế hoạch",
      "Kết thúc kế hoạch",
      "Bắt đầu TT",
      "Kết thúc TT",
      "Người thực hiện",
      "% Hoàn thành",
      "Trạng thái",
      "Ghi chú",
    ];

    const escapeCsv = (val: any) => {
      if (val === null || val === undefined) return '""';
      const str = String(val);
      if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return `"${str}"`;
    };

    const statusMapVi: Record<string, string> = {
      "Todo": "Chưa thực hiện",
      "In Progress": "Đang thực hiện",
      "Completed": "Hoàn thành",
    };

    let rows: string[][] = [];

    if (isTemplate) {
      rows = [
        ["1", "Phase 1: Khảo sát & Chuẩn bị", "7", "2026-10-01", "2026-10-07", "", "", "", "100%", "Hoàn thành", "Giai đoạn chuẩn bị"],
        ["1.1", "Khảo sát hiện trạng & thống nhất SOW", "4", "2026-10-01", "2026-10-04", "2026-10-01", "2026-10-04", "Nguyễn Văn A", "100%", "Hoàn thành", "Đã hoàn thành khảo sát"],
        ["1.1.1", "Họp Kick-off và thống nhất yêu cầu kỹ thuật", "2", "2026-10-01", "2026-10-02", "2026-10-01", "2026-10-02", "Nguyễn Văn A", "100%", "Hoàn thành", "Biên bản họp đầy đủ"],
        ["1.1.2", "Khảo sát hạ tầng mạng và server phòng máy", "2", "2026-10-03", "2026-10-04", "2026-10-03", "2026-10-04", "Trần Thị B", "100%", "Hoàn thành", "Hạ tầng đạt tiêu chuẩn"],
        ["1.2", "Lập hồ sơ thiết kế chi tiết & Kế hoạch triển khai", "3", "2026-10-05", "2026-10-07", "2026-10-05", "2026-10-07", "Nguyễn Văn A", "100%", "Hoàn thành", "Đã phê duyệt hồ sơ"],
        ["2", "Phase 2: Triển khai cài đặt hệ thống", "18", "2026-10-08", "2026-10-25", "", "", "", "40%", "Đang thực hiện", "Giai đoạn cài đặt chính"],
        ["2.1", "Cài đặt phần mềm máy chủ & Database AVDF", "11", "2026-10-08", "2026-10-18", "2026-10-08", "", "Lê Văn C", "75%", "Đang thực hiện", "Đang cài đặt cụm DB"],
        ["2.1.1", "Cài đặt hệ điều hành và môi trường máy chủ", "5", "2026-10-08", "2026-10-12", "2026-10-08", "2026-10-12", "Lê Văn C", "100%", "Hoàn thành", "Cấu hình OS hoàn tất"],
        ["2.1.2", "Cấu hình phần mềm AVDF và cơ sở dữ liệu Audit", "6", "2026-10-13", "2026-10-18", "2026-10-13", "", "Lê Văn C", "50%", "Đang thực hiện", "Đang kiểm tra kết nối DB"],
        ["2.2", "Cấu hình phân quyền & kiểm thử tích hợp", "7", "2026-10-19", "2026-10-25", "", "", "Nguyễn Văn A", "0%", "Chưa thực hiện", "Chờ xong cài đặt máy chủ"],
        ["2.2.1", "Phân quyền tài khoản người dùng & Chính sách Audit", "4", "2026-10-19", "2026-10-22", "", "", "Nguyễn Văn A", "0%", "Chưa thực hiện", "Đã lập danh sách user"],
        ["2.2.2", "Kiểm thử thu thập log và cảnh báo thời gian thực", "3", "2026-10-23", "2026-10-25", "", "", "Trần Thị B", "0%", "Chưa thực hiện", "Kịch bản kiểm thử"],
        ["3", "Phase 3: Nghiệm thu & Chuyển giao", "6", "2026-10-26", "2026-10-31", "", "", "", "0%", "Chưa thực hiện", "Giai đoạn bàn giao"],
        ["3.1", "Đào tạo người dùng & Chuyển giao tài liệu", "3", "2026-10-26", "2026-10-28", "", "", "Trần Thị B", "0%", "Chưa thực hiện", "Slide đào tạo"],
        ["3.1.1", "Đào tạo cán bộ quản trị hệ thống", "2", "2026-10-26", "2026-10-27", "", "", "Trần Thị B", "0%", "Chưa thực hiện", "Giáo trình quản trị"],
        ["3.1.2", "Bàn giao tài liệu kỹ thuật & Hướng dẫn vận hành", "1", "2026-10-28", "2026-10-28", "", "", "Nguyễn Văn A", "0%", "Chưa thực hiện", "Bộ tài liệu PDF"],
        ["3.2", "Ký biên bản nghiệm thu đưa vào vận hành", "3", "2026-10-29", "2026-10-31", "", "", "John D.", "0%", "Chưa thực hiện", "Nghiệm thu chính thức"],
      ];
    } else {
      const syncedExportTasks = syncPlanProgressHierarchy(currentPlanTasks);
      rows = syncedExportTasks.map((t, idx) => {
        const levelLabel = resolveTaskLevel(t);
        const isPhase = levelLabel === "Phase";
        const viStatus = statusMapVi[t.status] || t.status || "Chưa thực hiện";
        let displayTitle = t.title || "";
        if (levelLabel === "Child task") displayTitle = `      ↳↳ ${displayTitle}`;
        else if (levelLabel === "Sub task") displayTitle = `    ↳ ${displayTitle}`;
        else if (levelLabel === "Main task") displayTitle = `  ${displayTitle}`;
        const resolvedExportDates = getResolvedTaskDates(syncedExportTasks, idx);
        const durDays = computeDurationDays(resolvedExportDates.startDate, resolvedExportDates.endDate);

        return [
          t.taskIndex || (isPhase ? `${idx + 1}` : `${idx + 1}.1`),
          displayTitle,
          durDays !== null ? String(durDays) : "",
          resolvedExportDates.startDate || "",
          resolvedExportDates.endDate || "",
          resolvedExportDates.actualStartDate || "",
          resolvedExportDates.actualEndDate || "",
          isPhase ? "" : (t.assignee || ""),
          `${typeof t.progress === "number" ? t.progress : 0}%`,
          viStatus,
          t.notes || "",
        ];
      });
    }

    // UTF-8 BOM (\uFEFF) ensures Excel opens Vietnamese accents properly
    const csvContent = "\uFEFF" + [
      headers.map(escapeCsv).join(","),
      ...rows.map(row => row.map(escapeCsv).join(","))
    ].join("\r\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);
    const downloadAnchor = document.createElement("a");
    downloadAnchor.href = url;
    downloadAnchor.download = isTemplate
      ? "mau_ke_hoach_du_an.csv"
      : `ke_hoach_${project.code || "du_an"}_${currentPlanName.replace(/\s+/g, "_")}.csv`;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    window.URL.revokeObjectURL(url);

    addDiaryEntry(project.id, {
      author: "John D.",
      content: isTemplate
        ? `Tải tệp mẫu kế hoạch dự án CSV (.csv)`
        : `Xuất dữ liệu kế hoạch [${currentPlanName}] ra tệp CSV (.csv)`,
      category: "Update",
    });
  };

  // Export Plan to JSON backup
  const handleExportJson = () => {
    if (!project) return;
    setIsExportDropdownOpen(false);
    const cleanPlan = currentPlanTasks.map(({ id, ...rest }) => rest);
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(cleanPlan, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `ke_hoach_${project.code}_${currentPlanName.replace(/\s+/g, "_")}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    addDiaryEntry(project.id, {
      author: "John D.",
      content: `Xuất dữ liệu kế hoạch [${currentPlanName}] ra tệp sao lưu JSON (.json)`,
      category: "Update"
    });
  };

  const handleImportPlanClick = () => {
    document.getElementById("plan-import-file")?.click();
  };

  // Import Plan from Excel (.xlsx, .xls), CSV (.csv) or JSON (.json)
  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !project) return;

    const fileName = file.name.toLowerCase();
    setIsImportingPlan(true);

    try {
      // 1. JSON parsing
      if (fileName.endsWith(".json")) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const validated = parsed.map((t, idx) => ({
            id: `imported-task-${idx}-${Date.now()}`,
            title: t.title || "Công việc chưa đặt tên",
            phase: t.phase || "Phase 1: Chuẩn bị",
            assignee: t.assignee || "",
            startDate: normalizeDateInput(t.startDate),
            endDate: normalizeDateInput(t.endDate),
            status: (t.status === "Completed" || t.status === "In Progress" || t.status === "Todo") ? t.status : "Todo",
            progress: typeof t.progress === "number" ? t.progress : (t.status === "Completed" ? 100 : 0),
            taskIndex: t.taskIndex,
            actualStartDate: normalizeDateInput(t.actualStartDate) || "",
            actualEndDate: normalizeDateInput(t.actualEndDate) || "",
            notes: t.notes || "",
            isHeader: !!t.isHeader,
            level: t.level || (t.isHeader ? 'phase' : 'main')
          }));

          const reindexed = autoAssignTaskIndices(validated);
          const synced = syncPlanProgressHierarchy(reindexed);
          await saveCurrentPlanTasksAsync(synced, `Nhập dữ liệu kế hoạch [${currentPlanName}] từ tệp JSON thành công (${synced.length} công việc)`);
          const latest = getProjectById(project.id);
          if (latest) setProject({ ...latest });
          setTempPlan(synced);
          alert(`Đã nhập thành công ${synced.length} công việc vào [${currentPlanName}] từ file JSON!`);
          return;
        } else {
          throw new Error("File JSON không chứa danh sách mảng công việc hợp lệ.");
        }
      }

      // 2. Spreadsheet parsing (.xlsx, .xls, .csv) via parse-file API
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/system/parse-file", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Không thể phân tích dữ liệu từ file.");
      }

      const rows: Record<string, any>[] = data.rows || [];
      if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error("Tệp không chứa dữ liệu hoặc bảng tính bị trống.");
      }

      const parsedTasks: ProjectTask[] = [];
      let currentPhaseTitle = "Phase 1: Chuẩn bị";

      for (let idx = 0; idx < rows.length; idx++) {
        const row = rows[idx];

        const title = getCellVal(row, ["công việc", "tên công việc", "nội dung", "hạng mục", "task", "title", "name", "cong viec", "ten cong viec"]);
        if (!title) continue;

        // Clean tree indentation prefix if imported from formatted export
        const cleanTitle = title.replace(/^[\s\t↳\->\*\•]+/, '').trim();
        const normClean = cleanTitle.toLowerCase();

        // Skip banner / instruction / table header repeat rows
        if (
          !cleanTitle ||
          normClean.startsWith("hướng dẫn") ||
          normClean.startsWith("mẫu kế hoạch") ||
          normClean.startsWith("lưu ý") ||
          normClean.startsWith("chú thích") ||
          normClean === "công việc" ||
          normClean === "tên công việc" ||
          normClean === "stt" ||
          normClean === "loại dòng" ||
          normClean === "ghi chú"
        ) {
          continue;
        }

        const rawIndex = getCellVal(row, ["stt", "no", "số thứ tự", "index", "taskindex", "so thu tu"]);
        const rawType = getCellVal(row, ["loại dòng", "loại", "phase", "giai đoạn", "isheader", "header", "loai dong", "loai", "level"]);
        const rawDuration = getCellVal(row, ["số ngày", "so ngay", "duration", "days", "ngày"]);
        const rawStart = getCellVal(row, ["bắt đầu kế hoạch", "bat dau ke hoach", "thời gian bắt đầu", "ngày bắt đầu", "bắt đầu", "start date", "startdate", "start", "ngay bat dau"]);
        const rawEnd = getCellVal(row, ["kết thúc kế hoạch", "ket thuc ke hoach", "thời gian kết thúc", "ngày kết thúc", "kết thúc", "hạn chót", "end date", "enddate", "end", "deadline", "ngay ket thuc"]);
        const rawActualStart = getCellVal(row, ["bắt đầu tt", "bat dau tt", "thời gian bắt đầu tt", "thời gian bắt đầu thực tế", "bắt đầu thực tế", "ngày bắt đầu thực tế", "actual start date", "actualstartdate", "actual start"]);
        const rawActualEnd = getCellVal(row, ["kết thúc tt", "ket thuc tt", "thời gian kết thúc tt", "thời gian kết thúc thực tế", "kết thúc thực tế", "ngày kết thúc thực tế", "actual end date", "actualenddate", "actual end"]);
        const assignee = getCellVal(row, ["người thực hiện", "phụ trách", "nhân sự", "assignee", "assigned to", "owner", "nguoi thuc hien"]);
        const rawProgress = getCellVal(row, ["% hoàn thành", "tiến độ", "% tiến độ", "phần trăm", "progress", "%", "% hoan thanh", "tien do"]);
        const rawStatus = getCellVal(row, ["trạng thái", "status", "tình trạng", "trang thai"]);
        const notes = getCellVal(row, ["ghi chú", "notes", "note", "comment", "mô tả", "ghi chu"]);

        // Determine 4 levels primarily from STT (1 -> Phase, 1.1 -> Main task, 1.1.1 -> Sub task, 1.1.1.1 -> Child task)
        let taskLevel: TaskLevel = 'main';

        if (rawIndex) {
          const cleanIdx = rawIndex.trim();
          const dots = (cleanIdx.match(/\./g) || []).length;
          if (dots >= 3) {
            taskLevel = 'child';
          } else if (dots === 2) {
            taskLevel = 'sub';
          } else if (dots === 1) {
            taskLevel = 'main';
          } else if (dots === 0) {
            taskLevel = 'phase';
          }
        } else if (title.includes("↳↳")) {
          taskLevel = 'child';
        } else if (title.includes("↳")) {
          taskLevel = 'sub';
        } else if (cleanTitle.toLowerCase().startsWith("phase ") || cleanTitle.toLowerCase().startsWith("giai đoạn ")) {
          taskLevel = 'phase';
        } else if (rawType) {
          const normType = rawType.toLowerCase().trim();
          if (normType.includes("phase") || normType.includes("giai đoạn") || normType === "header") {
            taskLevel = 'phase';
          } else if (normType.includes("cấp 4") || normType.includes("mục con") || normType.includes("child")) {
            taskLevel = 'child';
          } else if (normType.includes("sub") || normType.includes("con") || normType.includes("phụ")) {
            taskLevel = 'sub';
          } else if (normType.includes("main") || normType.includes("chính")) {
            taskLevel = 'main';
          }
        }

        const isHeader = taskLevel === 'phase';
        if (isHeader) {
          currentPhaseTitle = cleanTitle;
        }

        // Parse progress
        let progress = 0;
        if (rawProgress) {
          const cleanProg = rawProgress.replace("%", "").trim();
          const pNum = parseFloat(cleanProg);
          if (!isNaN(pNum)) {
            progress = pNum <= 1 && pNum > 0 ? Math.round(pNum * 100) : Math.min(100, Math.max(0, Math.round(pNum)));
          }
        }

        // Parse status
        let status: ProjectTask["status"] = "Todo";
        const normStatus = rawStatus.toLowerCase();
        if (normStatus.includes("hoàn thành") || normStatus.includes("completed") || normStatus.includes("done") || progress === 100) {
          status = "Completed";
          if (progress === 0) progress = 100;
        } else if (
          normStatus.includes("kế hoạch") ||
          normStatus.includes("chưa") ||
          normStatus.includes("todo") ||
          normStatus.includes("chờ") ||
          normStatus.includes("mới")
        ) {
          status = progress > 0 ? "In Progress" : "Todo";
        } else if (
          normStatus.includes("đang") ||
          normStatus.includes("in progress") ||
          normStatus.includes("tiến hành") ||
          normStatus.includes("triển khai") ||
          normStatus.includes("doing") ||
          (progress > 0 && progress < 100)
        ) {
          status = "In Progress";
        }

        const importedStart = normalizeDateInput(rawStart);
        let importedEnd = normalizeDateInput(rawEnd);
        if (importedStart && !importedEnd && rawDuration) {
          const parsedDays = parseInt(rawDuration.replace(/[^\d]/g, ""), 10);
          if (!isNaN(parsedDays) && parsedDays >= 1) {
            importedEnd = addPlanDaysIso(importedStart, parsedDays, 1);
          }
        }

        parsedTasks.push({
          id: `imported-task-${idx}-${Date.now()}`,
          title: cleanTitle,
          phase: isHeader ? cleanTitle : currentPhaseTitle,
          assignee: isHeader ? "" : assignee,
          startDate: importedStart,
          endDate: importedEnd,
          actualStartDate: normalizeDateInput(rawActualStart),
          actualEndDate: normalizeDateInput(rawActualEnd),
          status,
          progress,
          notes,
          level: taskLevel,
          isHeader,
          taskIndex: rawIndex || undefined,
        });
      }

      if (parsedTasks.length === 0) {
        throw new Error(
          "Không tìm thấy cột dữ liệu hợp lệ trong file. Vui lòng đảm bảo bảng tính có cột 'Công việc' hoặc tải File mẫu để kiểm tra."
        );
      }

      const reindexed = autoAssignTaskIndices(parsedTasks);
      const synced = syncPlanProgressHierarchy(reindexed);
      const phaseCount = synced.filter(t => t.level === 'phase').length;
      const mainCount = synced.filter(t => t.level === 'main').length;
      const subCount = synced.filter(t => t.level === 'sub').length;

      await saveCurrentPlanTasksAsync(
        synced,
        `Nhập dữ liệu kế hoạch [${currentPlanName}] từ tệp "${file.name}" thành công (${synced.length} dòng: ${phaseCount} Phase, ${mainCount} Main task, ${subCount} Sub task)`
      );

      const latest = getProjectById(project.id);
      if (latest) setProject({ ...latest });
      setTempPlan(synced);

      alert(
        `Đã nhập thành công ${reindexed.length} hạng mục (${phaseCount} Phase, ${mainCount} Main task, ${subCount} Sub task) vào [${currentPlanName}] từ file "${file.name}"!`
      );
    } catch (err: any) {
      console.error("Lỗi khi nhập file kế hoạch:", err);
      alert("Lỗi khi nhập file kế hoạch: " + (err?.message || "Không thể xử lý tệp."));
    } finally {
      setIsImportingPlan(false);
      e.target.value = "";
    }
  };

  // Formatting Helpers
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(val);
  };

  const formatDate = (dateStr: string | undefined) => {
    if (!dateStr) return "";
    const iso = normalizeDateInput(dateStr);
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      const parts = iso.split('-');
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    const parts = dateStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
    return dateStr;
  };

  // Helper: chronological min & max from an array of date strings (returns YYYY-MM-DD)
  const getChronologicalDateBounds = (dates: (string | undefined | null)[]): { min: string; max: string } => {
    const valid = dates
      .map(d => normalizeDateInput(d))
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    return {
      min: valid.length > 0 ? valid[0] : "",
      max: valid.length > 0 ? valid[valid.length - 1] : "",
    };
  };

  // Helper: map task level to numeric depth (Phase=1, Main=2, Sub=3, Child=4)
  const getTaskDepth = (task: ProjectTask): number => {
    const lvl = resolveTaskLevel(task);
    if (lvl === 'Phase') return 1;
    if (lvl === 'Main task') return 2;
    if (lvl === 'Sub task') return 3;
    return 4;
  };

  // Helper: get direct child tasks (with their indices) under any parent row
  const getDirectChildrenWithIndex = (plan: ProjectTask[], parentIdx: number): { task: ProjectTask; index: number }[] => {
    const parent = plan[parentIdx];
    if (!parent) return [];
    const parentDepth = getTaskDepth(parent);
    const result: { task: ProjectTask; index: number }[] = [];
    let minChildDepthSeen = Infinity;

    for (let i = parentIdx + 1; i < plan.length; i++) {
      const t = plan[i];
      const d = getTaskDepth(t);
      if (d <= parentDepth) break;
      if (d < minChildDepthSeen) {
        minChildDepthSeen = d;
      }
      if (d === parentDepth + 1) {
        result.push({ task: t, index: i });
      }
    }

    // Fallback: if a parent skips a level (e.g. Phase directly containing Sub tasks, or Main directly containing Child tasks)
    if (result.length === 0 && minChildDepthSeen < Infinity) {
      for (let i = parentIdx + 1; i < plan.length; i++) {
        const t = plan[i];
        const d = getTaskDepth(t);
        if (d <= parentDepth) break;
        if (d === minChildDepthSeen) {
          result.push({ task: t, index: i });
        }
      }
    }

    return result;
  };

  // Helper: get all descendant leaf tasks under a parent row (smallest tasks in its subtree)
  const getDescendantLeafTasks = (plan: ProjectTask[], parentIdx: number): ProjectTask[] => {
    const parent = plan[parentIdx];
    if (!parent) return [];
    const parentDepth = getTaskDepth(parent);
    const subtreeIndices: number[] = [];
    for (let i = parentIdx + 1; i < plan.length; i++) {
      const d = getTaskDepth(plan[i]);
      if (d <= parentDepth) break;
      subtreeIndices.push(i);
    }
    if (subtreeIndices.length === 0) return [];
    return subtreeIndices
      .filter((idx) => {
        const curDepth = getTaskDepth(plan[idx]);
        const nextDepth = idx + 1 < plan.length ? getTaskDepth(plan[idx + 1]) : 0;
        return nextDepth <= curDepth;
      })
      .map(idx => plan[idx]);
  };

  // Helper: compute overall plan min startDate and max endDate from all leaf tasks
  const getPlanDateBounds = (plan?: ProjectTask[]): { startDate: string; endDate: string } => {
    if (!plan || plan.length === 0) return { startDate: "", endDate: "" };
    const leafTasks = plan.filter((t, i) => {
      const d = getTaskDepth(t);
      if (d === 1) return false;
      const nextDepth = i + 1 < plan.length ? getTaskDepth(plan[i + 1]) : 0;
      return nextDepth <= d;
    });
    const source = leafTasks.length > 0 ? leafTasks : plan;
    return {
      startDate: getChronologicalDateBounds(source.map(t => t.startDate)).min,
      endDate: getChronologicalDateBounds(source.map(t => t.endDate)).max,
    };
  };

  // 1. Get sub-tasks belonging to a header by position (reliable — no phase string matching)
  const getSubTasksForHeader = (plan: ProjectTask[], headerIdx: number): ProjectTask[] => {
    const result: ProjectTask[] = [];
    for (let i = headerIdx + 1; i < plan.length; i++) {
      if (plan[i].isHeader || resolveTaskLevel(plan[i]) === 'Phase') break;
      result.push(plan[i]);
    }
    return result;
  };

  // 2. Get sub-tasks belonging to a specific Main task
  const getSubTasksForMainTask = (plan: ProjectTask[], mainIdx: number): ProjectTask[] => {
    const mainTask = plan[mainIdx];
    if (!mainTask) return [];
    const result: ProjectTask[] = [];
    const mainIndexStr = String(mainTask.taskIndex || '').trim();

    for (let i = mainIdx + 1; i < plan.length; i++) {
      const t = plan[i];
      const lvl = resolveTaskLevel(t);
      if (lvl === 'Phase' || lvl === 'Main task' || t.isHeader) break;

      if (mainIndexStr && t.taskIndex) {
        const cleanSub = String(t.taskIndex).trim();
        if (cleanSub.startsWith(mainIndexStr + '.')) {
          if (lvl === 'Sub task') {
            result.push(t);
            continue;
          }
        }
      }
      if (lvl === 'Sub task') {
        result.push(t);
      }
    }
    return result;
  };

  // 2b. Get child tasks (Level 4) belonging to a specific Sub task (Level 3)
  const getChildrenForSubTask = (plan: ProjectTask[], subIdx: number): ProjectTask[] => {
    const subTask = plan[subIdx];
    if (!subTask) return [];
    const result: ProjectTask[] = [];
    const subIndexStr = String(subTask.taskIndex || '').trim();

    for (let i = subIdx + 1; i < plan.length; i++) {
      const t = plan[i];
      const lvl = resolveTaskLevel(t);
      if (lvl === 'Phase' || lvl === 'Main task' || lvl === 'Sub task' || t.isHeader) break;

      if (subIndexStr && t.taskIndex) {
        const cleanChild = String(t.taskIndex).trim();
        if (cleanChild.startsWith(subIndexStr + '.')) {
          if (lvl === 'Child task') {
            result.push(t);
            continue;
          }
        }
      }
      if (lvl === 'Child task') {
        result.push(t);
      }
    }
    return result;
  };

  // Helper to normalize task progress (handles decimal inputs like 1 -> 100%, and completed status)
  const normalizeTaskProgress = (task?: ProjectTask | null): number => {
    if (!task) return 0;
    let p = task.progress !== undefined ? Number(task.progress) : (task.status === "Completed" ? 100 : 0);
    if (isNaN(p)) p = 0;
    if (task.status === "Completed" && p <= 1) return 100;
    if (p > 0 && p <= 1 && task.status !== "Completed") return Math.round(p * 100);
    return Math.max(0, Math.min(100, p));
  };

  // 2c. Compute stats for a Sub task: % và thời gian (min start / max end) từ child tasks (nếu có)
  const getSubTaskStats = (plan: ProjectTask[], subIdx: number) => {
    const task = plan[subIdx];
    if (!task) {
      return {
        hasChildren: false,
        progress: 0,
        children: [] as ProjectTask[],
        startDate: "",
        endDate: "",
        actualStartDate: "",
        actualEndDate: ""
      };
    }
    const children = getChildrenForSubTask(plan, subIdx);
    if (children.length === 0) {
      return {
        hasChildren: false,
        progress: normalizeTaskProgress(task),
        children: [] as ProjectTask[],
        startDate: normalizeDateInput(task.startDate),
        endDate: normalizeDateInput(task.endDate),
        actualStartDate: normalizeDateInput(task.actualStartDate),
        actualEndDate: normalizeDateInput(task.actualEndDate)
      };
    }
    const progress = Math.round(children.reduce((s, t) => s + normalizeTaskProgress(t), 0) / children.length);
    const startDate = getChronologicalDateBounds(children.map(c => c.startDate)).min;
    const endDate = getChronologicalDateBounds(children.map(c => c.endDate)).max;
    const actualStartDate = getChronologicalDateBounds(children.map(c => c.actualStartDate)).min;
    const allDone = children.every(c => c.status === 'Completed' || normalizeTaskProgress(c) === 100);
    const actualEndDate = allDone ? getChronologicalDateBounds(children.map(c => c.actualEndDate)).max : "";
    return {
      hasChildren: true,
      progress,
      children,
      startDate,
      endDate,
      actualStartDate,
      actualEndDate
    };
  };

  // 3. Compute stats for a Main task: % và thời gian (min start / max end) từ các task nhỏ trực thuộc
  const getMainTaskStats = (plan: ProjectTask[], mainIdx: number) => {
    const task = plan[mainIdx];
    if (!task) {
      return {
        hasSubs: false,
        progress: 0,
        subs: [] as ProjectTask[],
        startDate: "",
        endDate: "",
        actualStartDate: "",
        actualEndDate: ""
      };
    }
    const directChildren = getDirectChildrenWithIndex(plan, mainIdx);
    if (directChildren.length === 0) {
      return {
        hasSubs: false,
        progress: normalizeTaskProgress(task),
        subs: [] as ProjectTask[],
        startDate: normalizeDateInput(task.startDate),
        endDate: normalizeDateInput(task.endDate),
        actualStartDate: normalizeDateInput(task.actualStartDate),
        actualEndDate: normalizeDateInput(task.actualEndDate)
      };
    }

    const childStats = directChildren.map(item => {
      if (resolveTaskLevel(item.task) === 'Sub task') {
        return getSubTaskStats(plan, item.index);
      }
      return {
        progress: normalizeTaskProgress(item.task),
        startDate: normalizeDateInput(item.task.startDate),
        endDate: normalizeDateInput(item.task.endDate),
        actualStartDate: normalizeDateInput(item.task.actualStartDate),
        actualEndDate: normalizeDateInput(item.task.actualEndDate),
      };
    });

    const progress = Math.round(childStats.reduce((s, cs) => s + cs.progress, 0) / childStats.length);
    const leafTasks = getDescendantLeafTasks(plan, mainIdx);
    const startDate = getChronologicalDateBounds(leafTasks.map(t => t.startDate)).min;
    const endDate = getChronologicalDateBounds(leafTasks.map(t => t.endDate)).max;
    const actualStartDate = getChronologicalDateBounds(leafTasks.map(t => t.actualStartDate)).min;
    const allDone = leafTasks.length > 0 && leafTasks.every(t => t.status === 'Completed' || normalizeTaskProgress(t) === 100);
    const actualEndDate = allDone ? getChronologicalDateBounds(leafTasks.map(t => t.actualEndDate)).max : "";

    return {
      hasSubs: true,
      progress,
      subs: directChildren.map(d => d.task),
      startDate,
      endDate,
      actualStartDate,
      actualEndDate
    };
  };

  // 4. Get all Main tasks directly belonging to a Phase
  const getMainTasksForPhase = (plan: ProjectTask[], headerIdx: number): { task: ProjectTask; index: number }[] => {
    const result: { task: ProjectTask; index: number }[] = [];
    for (let i = headerIdx + 1; i < plan.length; i++) {
      const t = plan[i];
      if (t.isHeader || resolveTaskLevel(t) === 'Phase') break;
      if (resolveTaskLevel(t) === 'Main task') {
        result.push({ task: t, index: i });
      }
    }
    return result;
  };

  // 5. Compute stats for a Phase: % từ main tasks, thời gian (min start / max end) từ các task nhỏ nhất trực thuộc
  const getPhaseStats = (plan: ProjectTask[], headerIdx: number) => {
    const subs = getSubTasksForHeader(plan, headerIdx);
    const mainTasks = getMainTasksForPhase(plan, headerIdx);
    const leafTasks = getDescendantLeafTasks(plan, headerIdx);

    // Assignees: unique union from all tasks under this phase
    const allNames = subs.flatMap(t => t.assignee ? t.assignee.split(',').map(n => n.trim()).filter(Boolean) : []);
    const assignees = [...new Set(allNames)];

    // % của Phase = tỷ lệ % của main tasks
    let progress = 0;
    if (mainTasks.length > 0) {
      const mainSum = mainTasks.reduce((sum, item) => {
        const mtStats = getMainTaskStats(plan, item.index);
        return sum + mtStats.progress;
      }, 0);
      progress = Math.round(mainSum / mainTasks.length);
    } else if (subs.length > 0) {
      progress = Math.round(subs.reduce((s, t) => s + normalizeTaskProgress(t), 0) / subs.length);
    }

    // Dates: strict chronological min startDate & max endDate of descendant leaf tasks (never polluted by stale parent dates)
    const dateSource = leafTasks.length > 0 ? leafTasks : subs;
    const startDate = getChronologicalDateBounds(dateSource.map(t => t.startDate)).min;
    const endDate = getChronologicalDateBounds(dateSource.map(t => t.endDate)).max;
    const actualStartDate = getChronologicalDateBounds(dateSource.map(t => t.actualStartDate)).min;
    const allDone = dateSource.length > 0 && dateSource.every(t => t.status === 'Completed' || normalizeTaskProgress(t) === 100);
    const actualEndDate = allDone ? getChronologicalDateBounds(dateSource.map(t => t.actualEndDate)).max : '';

    return { assignees, progress, startDate, endDate, actualStartDate, actualEndDate };
  };

  // 5b. Get resolved dates (min startDate, max endDate, min actualStartDate, max actualEndDate) for any row in hierarchy
  const getResolvedTaskDates = (plan: ProjectTask[], idx: number): {
    startDate: string;
    endDate: string;
    actualStartDate: string;
    actualEndDate: string;
    isAuto: boolean;
  } => {
    const task = plan[idx];
    if (!task) {
      return { startDate: "", endDate: "", actualStartDate: "", actualEndDate: "", isAuto: false };
    }
    const lvl = resolveTaskLevel(task);

    if (lvl === 'Phase' || task.isHeader) {
      const stats = getPhaseStats(plan, idx);
      return {
        startDate: stats.startDate,
        endDate: stats.endDate,
        actualStartDate: stats.actualStartDate,
        actualEndDate: stats.actualEndDate,
        isAuto: true
      };
    }
    if (lvl === 'Main task') {
      const stats = getMainTaskStats(plan, idx);
      if (stats.hasSubs) {
        return {
          startDate: stats.startDate,
          endDate: stats.endDate,
          actualStartDate: stats.actualStartDate,
          actualEndDate: stats.actualEndDate,
          isAuto: true
        };
      }
    }
    if (lvl === 'Sub task') {
      const stats = getSubTaskStats(plan, idx);
      if (stats.hasChildren) {
        return {
          startDate: stats.startDate,
          endDate: stats.endDate,
          actualStartDate: stats.actualStartDate,
          actualEndDate: stats.actualEndDate,
          isAuto: true
        };
      }
    }
    return {
      startDate: normalizeDateInput(task.startDate),
      endDate: normalizeDateInput(task.endDate),
      actualStartDate: normalizeDateInput(task.actualStartDate),
      actualEndDate: normalizeDateInput(task.actualEndDate),
      isAuto: false
    };
  };

  // 6. Get resolved progress for any task in hierarchy
  const getResolvedTaskProgress = (plan: ProjectTask[], idx: number): { progress: number; isAuto: boolean } => {
    const task = plan[idx];
    if (!task) return { progress: 0, isAuto: false };
    const lvl = resolveTaskLevel(task);

    if (lvl === 'Phase' || task.isHeader) {
      return { progress: getPhaseStats(plan, idx).progress, isAuto: true };
    }
    if (lvl === 'Main task') {
      const stats = getMainTaskStats(plan, idx);
      if (stats.hasSubs) {
        return { progress: stats.progress, isAuto: true };
      }
    }
    if (lvl === 'Sub task') {
      const stats = getSubTaskStats(plan, idx);
      if (stats.hasChildren) {
        return { progress: stats.progress, isAuto: true };
      }
    }
    return { progress: normalizeTaskProgress(task), isAuto: false };
  };

  // 7. Synchronize progress, status, and min/max dates across the 4-level hierarchy:
  // Child task -> Sub task -> Main task -> Phase
  const syncPlanProgressHierarchy = (plan: ProjectTask[]): ProjectTask[] => {
    const updated = plan.map(t => ({
      ...t,
      startDate: normalizeDateInput(t.startDate),
      endDate: normalizeDateInput(t.endDate),
      actualStartDate: normalizeDateInput(t.actualStartDate),
      actualEndDate: normalizeDateInput(t.actualEndDate),
    }));

    // Step A: Update Sub tasks from Child tasks (Level 4 -> Level 3)
    for (let i = 0; i < updated.length; i++) {
      const t = updated[i];
      if (resolveTaskLevel(t) === 'Sub task' && !t.isHeader) {
        const children = getChildrenForSubTask(updated, i);
        if (children.length > 0) {
          const avg = Math.round(children.reduce((s, c) => s + normalizeTaskProgress(c), 0) / children.length);
          t.progress = avg;
          t.startDate = getChronologicalDateBounds(children.map(c => c.startDate)).min;
          t.endDate = getChronologicalDateBounds(children.map(c => c.endDate)).max;
          t.actualStartDate = getChronologicalDateBounds(children.map(c => c.actualStartDate)).min;
          if (avg === 100) {
            t.status = 'Completed';
            t.actualEndDate = getChronologicalDateBounds(children.map(c => c.actualEndDate)).max || t.actualEndDate || new Date().toISOString().split('T')[0];
          } else if (avg > 0) {
            t.status = 'In Progress';
            t.actualEndDate = '';
          } else {
            t.status = 'Todo';
            t.actualEndDate = '';
          }
        }
      }
    }

    // Step B: Update Main tasks from Sub/Child tasks (Level 3/4 -> Level 2)
    for (let i = 0; i < updated.length; i++) {
      const t = updated[i];
      if (resolveTaskLevel(t) === 'Main task' && !t.isHeader) {
        const directChildren = getDirectChildrenWithIndex(updated, i);
        if (directChildren.length > 0) {
          const avg = Math.round(directChildren.reduce((s, item) => s + normalizeTaskProgress(updated[item.index]), 0) / directChildren.length);
          const leafTasks = getDescendantLeafTasks(updated, i);
          t.progress = avg;
          t.startDate = getChronologicalDateBounds(leafTasks.map(c => c.startDate)).min;
          t.endDate = getChronologicalDateBounds(leafTasks.map(c => c.endDate)).max;
          t.actualStartDate = getChronologicalDateBounds(leafTasks.map(c => c.actualStartDate)).min;
          if (avg === 100) {
            t.status = 'Completed';
            t.actualEndDate = getChronologicalDateBounds(leafTasks.map(c => c.actualEndDate)).max || t.actualEndDate || new Date().toISOString().split('T')[0];
          } else if (avg > 0) {
            t.status = 'In Progress';
            t.actualEndDate = '';
          } else {
            t.status = 'Todo';
            t.actualEndDate = '';
          }
        }
      }
    }

    // Step C: Update Phases from Main tasks & descendant leaf tasks (Level 2/3/4 -> Level 1)
    for (let i = 0; i < updated.length; i++) {
      const t = updated[i];
      if (resolveTaskLevel(t) === 'Phase' || t.isHeader) {
        const mainTasks = getMainTasksForPhase(updated, i);
        const subs = getSubTasksForHeader(updated, i);
        const leafTasks = getDescendantLeafTasks(updated, i);
        const dateSource = leafTasks.length > 0 ? leafTasks : subs;

        let avg = 0;
        if (mainTasks.length > 0) {
          const sum = mainTasks.reduce((s, mt) => s + normalizeTaskProgress(updated[mt.index]), 0);
          avg = Math.round(sum / mainTasks.length);
        } else if (subs.length > 0) {
          avg = Math.round(subs.reduce((s, sub) => s + normalizeTaskProgress(sub), 0) / subs.length);
        }
        t.progress = avg;
        t.startDate = getChronologicalDateBounds(dateSource.map(c => c.startDate)).min;
        t.endDate = getChronologicalDateBounds(dateSource.map(c => c.endDate)).max;
        t.actualStartDate = getChronologicalDateBounds(dateSource.map(c => c.actualStartDate)).min;
        if (avg === 100 && dateSource.length > 0) {
          t.status = 'Completed';
          t.actualEndDate = getChronologicalDateBounds(dateSource.map(c => c.actualEndDate)).max || t.actualEndDate || new Date().toISOString().split('T')[0];
        } else if (avg > 0) {
          t.status = 'In Progress';
          t.actualEndDate = '';
        } else {
          t.status = 'Todo';
          t.actualEndDate = '';
        }
      }
    }

    return updated;
  };

  const getStatusLabel = (status: Project["status"]) => {
    switch (status) {
      case "Chuẩn bị":
      case "Planning":
        return "Chuẩn bị";
      case "Đang triển khai":
      case "Active":
        return "Đang triển khai";
      case "Tạm dừng":
      case "On Hold":
        return "Tạm dừng";
      case "Hủy bỏ":
      case "Delayed":
        return "Hủy bỏ";
      case "Hoàn thành":
      case "Completed":
        return "Hoàn thành";
      default:
        return status;
    }
  };

  const getStatusBadgeClass = (status: Project["status"]) => {
    switch (status) {
      case "Chuẩn bị":
      case "Planning":
        return "bg-slate-100 text-slate-700 border-slate-200";
      case "Đang triển khai":
      case "Active":
        return "bg-teal-50 text-teal-700 border-teal-200/50";
      case "Tạm dừng":
      case "On Hold":
        return "bg-amber-50 text-amber-700 border-amber-200/50";
      case "Hủy bỏ":
      case "Delayed":
        return "bg-rose-50 text-rose-700 border-rose-200/50";
      case "Hoàn thành":
      case "Completed":
        return "bg-emerald-50 text-emerald-700 border-emerald-200/50";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  const getStageBadgeClass = (stage?: string) => {
    switch (stage) {
      case "Tiếp nhận":
        return "bg-sky-50 text-sky-700 border-sky-200";
      case "Kick-off":
        return "bg-indigo-50 text-indigo-700 border-indigo-200";
      case "Khảo sát":
        return "bg-violet-50 text-violet-700 border-violet-200";
      case "Thiết kế":
        return "bg-purple-50 text-purple-700 border-purple-200";
      case "Triển khai":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "Bàn giao":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "Nghiệm thu":
        return "bg-orange-50 text-orange-700 border-orange-200";
      case "Hoàn thành":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      default:
        return "bg-slate-50 text-slate-700 border-slate-200";
    }
  };

  // Organize tasks by Phase
  const phases = ["Phase 1: Chuẩn bị", "Phase 2: Triển khai", "Phase 3: Bàn giao"];
  const tasksByPhase = (phaseName: string) => {
    return currentPlanTasks.filter(t => t.phase.toLowerCase().includes(phaseName.split(':')[0].toLowerCase().trim()));
  };

  return (
    <MainLayout>
      <div className={activeTab === "plan" ? "h-[calc(100vh-20px)] flex flex-col min-h-0" : ""}>
      {/* Compact Project Banner Header + Clean Underline Tabs */}
      <div
        className={`bg-white rounded-xl border border-slate-200/70 shadow-2xs shrink-0 ${
          activeTab === "plan" ? "mb-2" : "mb-3"
        }`}
      >
        {/* Single-line Compact Title + Code + Customer + Controllers */}
        <div className="px-3.5 py-2 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <Link
              href="/projects"
              className="inline-flex items-center justify-center w-6 h-6 rounded-md text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition shrink-0"
              title="Quay lại danh sách dự án"
            >
              <ArrowLeft size={15} />
            </Link>
            <span className="text-[11px] font-mono font-bold text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-md shrink-0">
              {project.code}
            </span>
            {project.customer && (
              <>
                <span
                  className="hidden md:inline text-xs font-medium text-slate-500 truncate max-w-[260px]"
                  title={project.customer}
                >
                  {project.customer}
                </span>
                <span className="hidden md:inline text-slate-300 shrink-0">·</span>
              </>
            )}
            <h1
              className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-tight truncate"
              title={project.name}
            >
              {project.name}
            </h1>
          </div>

          {/* Right Controllers */}
          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {/* Giai đoạn Dropdown */}
            <div className="relative inline-flex items-center">
              <span className="pointer-events-none absolute left-2.5 text-[11px] font-medium text-slate-500">
                Giai đoạn:
              </span>
              <select
                value={project.stage || "Tiếp nhận"}
                onChange={(e) => handleStageChange(e.target.value as ProjectStage)}
                className="text-[11px] font-bold text-slate-800 bg-white border border-slate-200 hover:border-slate-300 rounded-lg pl-[64px] pr-6 py-1 outline-none appearance-none cursor-pointer transition shadow-3xs"
                title="Thay đổi giai đoạn dự án"
              >
                {PROJECT_STAGE_OPTIONS.map((stg) => (
                  <option key={stg} value={stg}>{stg}</option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-2 text-[9px] text-slate-400">▾</span>
            </div>

            {/* Trạng thái Dropdown */}
            <div className="relative inline-flex items-center">
              <select
                value={project.status}
                onChange={(e) => handleStatusChange(e.target.value as Project["status"])}
                className={`text-[11px] font-bold pl-2.5 pr-6 py-1 border rounded-lg outline-none appearance-none cursor-pointer transition shadow-3xs ${getStatusBadgeClass(project.status)}`}
                title="Thay đổi trạng thái dự án"
              >
                {PROJECT_STATUS_OPTIONS.map((opt) => {
                  const isDisabled = opt.value === "Hoàn thành" && (project.progress || 0) < 100;
                  return (
                    <option key={opt.value} value={opt.value} disabled={isDisabled} className="bg-white text-slate-800">
                      {opt.label}{isDisabled ? " (Cần 100%)" : ""}
                    </option>
                  );
                })}
              </select>
              <span className="pointer-events-none absolute right-2 text-[9px] opacity-70">▾</span>
            </div>

            {/* Overflow Menu (...) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsHeaderMenuOpen(prev => !prev)}
                className="w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center transition cursor-pointer shadow-3xs"
                title="Tùy chọn khác"
              >
                <MoreHorizontal size={15} />
              </button>
              {isHeaderMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setIsHeaderMenuOpen(false)}
                  />
                  <div className="absolute right-0 mt-1.5 w-48 bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        handleStartEditDesc();
                      }}
                      className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2 cursor-pointer"
                    >
                      <Edit size={13} className="text-blue-600" />
                      <span>Sửa thông tin dự án</span>
                    </button>
                    <Link
                      href="/projects"
                      onClick={() => setIsHeaderMenuOpen(false)}
                      className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 font-semibold flex items-center gap-2"
                    >
                      <ArrowLeft size={13} className="text-slate-400" />
                      <span>Danh sách dự án</span>
                    </Link>
                    {canDeleteProject && (
                      <>
                        <div className="my-1 border-t border-slate-100" />
                        <button
                          type="button"
                          onClick={() => {
                            setIsHeaderMenuOpen(false);
                            handleDeleteProject();
                          }}
                          className="w-full px-3.5 py-2 text-left text-red-600 hover:bg-red-50 font-semibold flex items-center gap-2 cursor-pointer"
                        >
                          <Trash2 size={13} />
                          <span>Xóa dự án</span>
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Clean Compact Underline Tabs Navigation */}
        <div className="flex items-center gap-1 border-t border-slate-100 px-3.5 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab("overview")}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "overview"
                ? "border-blue-600 text-blue-600 font-bold"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>Tổng quan</span>
          </button>

          <button
            onClick={() => setActiveTab("plan")}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "plan"
                ? "border-blue-600 text-blue-600 font-bold"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>Kế hoạch</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
              activeTab === "plan" ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-600"
            }`}>
              {project.plan.length + (project.subPlans?.reduce((sum, sp) => sum + (sp.tasks?.length || 0), 0) || 0)}
            </span>
          </button>

          <button
            onClick={() => setActiveTab("dashboard")}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "dashboard"
                ? "border-blue-600 text-blue-600 font-bold"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>Dashboard</span>
          </button>

          <button
            onClick={() => setActiveTab("timeline")}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "timeline"
                ? "border-blue-600 text-blue-600 font-bold"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>Trao đổi</span>
            {(project.chatMessages || []).length > 0 && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                activeTab === "timeline" ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-600"
              }`}>
                {(project.chatMessages || []).length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("document")}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "document"
                ? "border-blue-600 text-blue-600 font-bold"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>Tài liệu</span>
            {project.documents.length > 0 && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                activeTab === "document" ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-600"
              }`}>
                {project.documents.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("meetings")}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "meetings"
                ? "border-blue-600 text-blue-600 font-bold"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>Họp dự án</span>
            {(project.meetings?.length || 0) > 0 && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                activeTab === "meetings" ? "bg-blue-50 text-blue-600" : "bg-slate-100 text-slate-600"
              }`}>
                {project.meetings?.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab("report")}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "report"
                ? "border-blue-600 text-blue-600 font-bold"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <span>Báo cáo</span>
          </button>
        </div>
      </div>

      {/* Tabs Content */}
      <div className={activeTab === "plan" ? "flex-1 min-h-0 flex flex-col" : "space-y-6"}>

        {/* TAB 0: OVERVIEW */}
        {activeTab === "overview" && (() => {
          const effStart = project.startDate || "";
          const effEnd = project.endDate || "";
          const normStart = normalizeDateInput(effStart);
          const normEnd = normalizeDateInput(effEnd);

          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const startMs = normStart ? new Date(normStart + "T00:00:00").getTime() : NaN;
          const endMs = normEnd ? new Date(normEnd + "T00:00:00").getTime() : NaN;

          const plannedDays = !isNaN(startMs) && !isNaN(endMs) && endMs >= startMs
            ? Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)) + 1
            : null;

          const isFinishedOrCancelled =
            project.status === "Hoàn thành" ||
            project.status === "Completed" ||
            project.status === "Hủy bỏ";

          const overdueDays = !isFinishedOrCancelled && !isNaN(endMs) && today.getTime() > endMs
            ? Math.round((today.getTime() - endMs) / (1000 * 60 * 60 * 24))
            : 0;

          const remainingDays = !isFinishedOrCancelled && !isNaN(endMs) && today.getTime() <= endMs
            ? Math.round((endMs - today.getTime()) / (1000 * 60 * 60 * 24))
            : null;

          const formatShortStart = (startIso: string, endIso: string) => {
            if (!startIso) return "—";
            const sp = startIso.split("-");
            const ep = endIso ? endIso.split("-") : [];
            if (sp.length === 3) {
              if (ep.length === 3 && sp[0] === ep[0]) return `${sp[2]}/${sp[1]}`;
              return `${sp[2]}/${sp[1]}/${sp[0]}`;
            }
            return formatDate(startIso);
          };

          const totalPlanTasks = project.plan.length + (project.subPlans?.reduce((sum, sp) => sum + (sp.tasks?.length || 0), 0) || 0);
          const sowList = getSowData(project);
          const riskList = project.risks || [];
          const activeRisksCount = riskList.filter(r => r.status !== "Đã xử lý").length;
          const hasContract = Boolean(project.contractNo);
          const hasOpportunity = Boolean(project.opportunityCode || project.opportunityName);
          const minVisualRows = Math.max(7, sowList.length);

          return (
            <div className="space-y-4">
              {/* Row 1: Overdue Alert Banner */}
              {overdueDays > 0 && (
                <div className="bg-red-50/90 border border-red-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-red-700 font-semibold">
                    <AlertTriangle size={15} className="text-red-500 shrink-0" />
                    <span>
                      Dự án quá hạn {overdueDays} ngày so với kế hoạch (kết thúc {formatDate(effEnd)}).
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartEditDesc}
                    className="font-bold text-red-700 hover:text-red-900 underline underline-offset-2 cursor-pointer"
                  >
                    Điều chỉnh mốc thời gian
                  </button>
                </div>
              )}

              {/* Row 2: 4 KPI Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {/* KPI 1: TIẾN ĐỘ */}
                <div className="bg-white rounded-2xl border border-slate-200/70 shadow-2xs p-4 flex flex-col justify-between gap-2.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      TIẾN ĐỘ
                    </span>
                    <div className="text-2xl font-extrabold text-slate-900 mt-1">
                      {project.progress || 0}%
                    </div>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${(project.progress || 0) === 100 ? "bg-emerald-500" : "bg-blue-600"}`}
                      style={{ width: `${project.progress || 0}%` }}
                    />
                  </div>
                </div>

                {/* KPI 2: THỜI GIAN */}
                <div className="bg-white rounded-2xl border border-slate-200/70 shadow-2xs p-4 flex flex-col justify-between gap-1.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      THỜI GIAN
                    </span>
                    <div className={`text-2xl font-extrabold mt-1 ${
                      overdueDays > 0
                        ? "text-red-600"
                        : isFinishedOrCancelled
                          ? "text-emerald-600"
                          : "text-slate-900"
                    }`}>
                      {overdueDays > 0
                        ? `+${overdueDays} ngày`
                        : isFinishedOrCancelled
                          ? getStatusLabel(project.status)
                          : remainingDays !== null
                            ? `Còn ${remainingDays} ngày`
                            : "—"}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium truncate" title={`${formatDate(effStart) || "—"} → ${formatDate(effEnd) || "—"}`}>
                    {plannedDays !== null ? `Kế hoạch ${plannedDays} ngày · ` : ""}
                    {normStart || normEnd
                      ? `${formatShortStart(normStart, normEnd)} → ${formatDate(effEnd) || "—"}`
                      : "Chưa thiết lập mốc thời gian"}
                  </div>
                </div>

                {/* KPI 3: KẾ HOẠCH */}
                <div
                  onClick={() => setActiveTab("plan")}
                  className="bg-white rounded-2xl border border-slate-200/70 hover:border-blue-300 shadow-2xs p-4 flex flex-col justify-between gap-1.5 cursor-pointer transition"
                  title="Bấm để mở tab Kế hoạch"
                >
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      KẾ HOẠCH
                    </span>
                    <div className="text-2xl font-extrabold text-slate-900 mt-1">
                      {totalPlanTasks}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium">
                    hạng mục công việc
                  </div>
                </div>

                {/* KPI 4: RỦI RO */}
                <div className="bg-white rounded-2xl border border-slate-200/70 shadow-2xs p-4 flex flex-col justify-between gap-1.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                      RỦI RO
                    </span>
                    <div className={`text-2xl font-extrabold mt-1 ${activeRisksCount > 0 ? "text-amber-600" : "text-slate-900"}`}>
                      {riskList.length > 0 ? activeRisksCount : "—"}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium flex items-center gap-1 flex-wrap">
                    <span>
                      {riskList.length === 0
                        ? "Chưa ghi nhận"
                        : activeRisksCount > 0
                          ? `${activeRisksCount}/${riskList.length} đang theo dõi`
                          : `${riskList.length} đã xử lý`}
                    </span>
                    <span>·</span>
                    <button
                      type="button"
                      onClick={handleOpenRiskModal}
                      className="text-blue-600 hover:text-blue-700 hover:underline font-semibold cursor-pointer"
                    >
                      {riskList.length === 0 ? "+ Thêm" : "Quản lý"}
                    </button>
                  </div>
                </div>
              </div>

              {/* Row 3: Two-Column Main Content (Left 1/3: Thông tin chung + Mô tả dự án | Right 2/3: SOW) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                {/* Left Column */}
                <div className="lg:col-span-4 flex flex-col gap-4">
                  {/* Card 1: Thông tin chung */}
                  <div className="bg-white rounded-2xl border border-slate-200/70 shadow-2xs p-5">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-bold text-slate-900 text-sm">Thông tin chung</h3>
                      <button
                        type="button"
                        onClick={handleStartEditDesc}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                      >
                        Sửa
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 text-xs">
                      <div className="py-2.5 flex items-start justify-between gap-4">
                        <span className="text-slate-400 font-medium shrink-0">Khách hàng</span>
                        <span className="font-bold text-slate-800 text-right leading-snug break-words">
                          {project.customer || "Chưa chọn"}
                        </span>
                      </div>

                      <div className="py-2.5 flex items-start justify-between gap-4">
                        <span className="text-slate-400 font-medium shrink-0">
                          {hasOpportunity && !hasContract ? "Cơ hội" : "Hợp đồng"}
                        </span>
                        <div className="text-right min-w-0">
                          {hasContract ? (
                            <span className="font-bold text-blue-600 leading-snug break-all block">
                              {project.contractNo}
                            </span>
                          ) : hasOpportunity ? (
                            <span className="font-bold text-amber-700 leading-snug break-words block">
                              {project.opportunityCode ? `[${project.opportunityCode}] ` : ""}{project.opportunityName || ""}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Chưa gắn</span>
                          )}
                        </div>
                      </div>

                      <div className="py-2.5 flex items-start justify-between gap-4">
                        <span className="text-slate-400 font-medium shrink-0">PM</span>
                        <span className="font-bold text-slate-800 text-right leading-snug">
                          {project.manager || "Chưa phân công"}
                        </span>
                      </div>

                      <div className="py-2.5 flex items-start justify-between gap-4">
                        <span className="text-slate-400 font-medium shrink-0">Thời gian</span>
                        <span className="font-bold text-slate-800 text-right leading-snug whitespace-nowrap">
                          {formatDate(effStart) || "—"} → {formatDate(effEnd) || "—"}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Mô tả dự án */}
                  <div className="bg-white rounded-2xl border border-slate-200/70 shadow-2xs p-5 flex-1 flex flex-col">
                    <div className="flex items-center justify-between mb-2.5">
                      <h3 className="font-bold text-slate-900 text-sm">Mô tả dự án</h3>
                      {!isEditingOnlyDesc && (
                        <button
                          type="button"
                          onClick={handleStartQuickDesc}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                        >
                          Sửa
                        </button>
                      )}
                    </div>

                    {isEditingOnlyDesc ? (
                      <div className="space-y-2.5 flex-1 flex flex-col">
                        <textarea
                          value={quickDescDraft}
                          onChange={(e) => setQuickDescDraft(e.target.value)}
                          rows={5}
                          className="w-full flex-1 px-3 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-xs bg-white text-slate-700 leading-relaxed resize-none"
                          placeholder="Nhập mô tả chi tiết cho dự án..."
                        />
                        <div className="flex justify-end gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setIsEditingOnlyDesc(false)}
                            className="px-3 py-1.5 border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-600 font-semibold cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveQuickDesc}
                            className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold cursor-pointer"
                          >
                            Lưu
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className={`text-xs sm:text-[13px] leading-relaxed whitespace-pre-line ${project.description ? "text-slate-600" : "text-slate-400 italic"}`}>
                        {project.description || "Chưa có mô tả chi tiết cho dự án này."}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right Column: Phạm vi công việc (SOW) */}
                <div className="lg:col-span-8 flex flex-col">
                  <div className="bg-white rounded-2xl border border-slate-200/70 shadow-2xs p-5 flex-1 flex flex-col">
                    <div className="flex items-center justify-between gap-3 mb-3.5">
                      <h3 className="font-bold text-slate-900 text-sm">Phạm vi công việc (SOW)</h3>
                      <button
                        type="button"
                        onClick={handleStartEditSow}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition shadow-xs cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Thêm hạng mục</span>
                      </button>
                    </div>

                    <div className="flex-1 max-h-[360px] overflow-y-auto overflow-x-auto border border-slate-200/70 rounded-xl scrollbar-thin">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 z-10">
                          <tr className="bg-slate-50 border-b border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            <th className="w-12 py-2.5 px-3 text-center">STT</th>
                            <th className="py-2.5 px-3 min-w-[130px]">HẠNG MỤC</th>
                            <th className="py-2.5 px-3 min-w-[150px]">BÀN GIAO</th>
                            <th className="py-2.5 px-3 min-w-[110px]">PHỤ TRÁCH</th>
                            <th className="py-2.5 px-3 min-w-[95px]">HẠN</th>
                            <th className="py-2.5 px-3 min-w-[135px]">TRẠNG THÁI</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-700">
                          {Array.from({ length: minVisualRows }).map((_, idx) => {
                            const sow = sowList[idx];
                            if (!sow) {
                              return (
                                <tr
                                  key={`empty-${idx}`}
                                  onClick={handleStartEditSow}
                                  className="hover:bg-slate-50/60 transition cursor-pointer h-[42px]"
                                  title="Bấm để thêm hạng mục SOW"
                                >
                                  <td className="py-2.5 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                                  <td className="py-2.5 px-3"></td>
                                  <td className="py-2.5 px-3"></td>
                                  <td className="py-2.5 px-3"></td>
                                  <td className="py-2.5 px-3"></td>
                                  <td className="py-2.5 px-3"></td>
                                </tr>
                              );
                            }

                            return (
                              <tr key={`sow-${idx}`} className="hover:bg-slate-50/70 transition">
                                <td className="py-2.5 px-3 text-center font-mono text-slate-500 font-medium">{idx + 1}</td>
                                <td
                                  onClick={handleStartEditSow}
                                  className="py-2.5 px-3 font-bold text-slate-800 cursor-pointer hover:text-blue-600"
                                  title="Bấm để chỉnh sửa SOW"
                                >
                                  {sow.item}
                                </td>
                                <td
                                  onClick={handleStartEditSow}
                                  className="py-2.5 px-3 text-slate-600 leading-snug cursor-pointer"
                                >
                                  {sow.deliverable || <span className="text-slate-300">—</span>}
                                </td>
                                <td
                                  onClick={handleStartEditSow}
                                  className="py-2.5 px-3 cursor-pointer"
                                  title="Bấm để gán người phụ trách"
                                >
                                  {sow.assignee ? (
                                    <span className="font-medium text-slate-700">{sow.assignee}</span>
                                  ) : (
                                    <span className="text-slate-400 hover:text-blue-600">[Chưa gán]</span>
                                  )}
                                </td>
                                <td
                                  onClick={handleStartEditSow}
                                  className="py-2.5 px-3 cursor-pointer whitespace-nowrap"
                                  title="Bấm để đặt hạn bàn giao"
                                >
                                  {sow.dueDate ? (
                                    <span className="font-medium text-slate-700">{formatDate(sow.dueDate)}</span>
                                  ) : (
                                    <span className="text-slate-400 hover:text-blue-600">[Chưa đặt]</span>
                                  )}
                                </td>
                                <td className="py-2 px-3">
                                  <select
                                    value={sow.status || "Chưa triển khai"}
                                    onChange={(e) => handleInlineSowFieldChange(idx, "status", e.target.value)}
                                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border outline-none cursor-pointer transition ${getSowStatusClass(sow.status)}`}
                                  >
                                    <option value="Chưa triển khai" className="bg-white text-slate-800">Chưa triển khai</option>
                                    <option value="Đang triển khai" className="bg-white text-slate-800">Đang triển khai</option>
                                    <option value="Đang xử lý" className="bg-white text-slate-800">Đang xử lý</option>
                                    <option value="Đang mua sắm" className="bg-white text-slate-800">Đang mua sắm</option>
                                    <option value="Đã hoàn thành" className="bg-white text-slate-800">Đã hoàn thành</option>
                                  </select>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-3 text-[11px] text-slate-400 font-medium">
                      Tiến độ {project.progress || 0}% đang tính theo kế hoạch ({totalPlanTasks} hạng mục), không theo SOW.
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 4: Full-Width Highlight Card - Chú ý khi triển khai */}
              <div className="bg-amber-50/75 border border-amber-200/80 rounded-2xl px-5 py-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-amber-950 text-xs sm:text-[13px]">
                    Chú ý khi triển khai
                  </h3>
                  {!isEditingNotes && (
                    <button
                      type="button"
                      onClick={handleStartEditNotes}
                      className="text-xs font-semibold text-amber-700 hover:text-amber-950 hover:underline cursor-pointer"
                    >
                      Sửa
                    </button>
                  )}
                </div>

                {isEditingNotes ? (
                  <div className="space-y-2.5">
                    <textarea
                      value={editedNotesRaw}
                      onChange={(e) => setEditedNotesRaw(e.target.value)}
                      rows={4}
                      className="w-full px-3 py-2 border border-amber-300 rounded-xl outline-none focus:ring-2 focus:ring-amber-400/30 text-xs bg-white text-slate-700 resize-none"
                      placeholder="Mỗi dòng nhập vào là một lưu ý khi triển khai..."
                    />
                    <div className="flex justify-end gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setIsEditingNotes(false)}
                        className="px-3 py-1.5 border border-amber-300 rounded-lg hover:bg-amber-100/60 text-amber-900 font-semibold cursor-pointer"
                      >
                        Hủy
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveNotes}
                        className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold cursor-pointer"
                      >
                        Lưu lại
                      </button>
                    </div>
                  </div>
                ) : (
                  <ul className="space-y-1.5 text-xs text-amber-950/85">
                    {getImplementationNotes(project).map((note, idx) => (
                      <li key={idx} className="flex items-start gap-2 leading-relaxed">
                        <span className="mt-1.5 w-1 h-1 rounded-full bg-amber-800/70 shrink-0" />
                        <span>{note}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })()}

        {/* TAB 1: PLAN */}
        {activeTab === "plan" && (
          <div
            className={`bg-white overflow-hidden flex flex-col ${
              isPlanFullscreen
                ? "fixed inset-0 z-40 h-screen w-screen rounded-none border-0"
                : "flex-1 min-h-0 rounded-xl border border-slate-200/70 shadow-xs"
            }`}
          >
            {/* Unified Compact Single-Line Toolbar Header */}
            <div className="shrink-0 px-3 py-1.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
              {/* Left: Sub-Plan Switcher Pills */}
              <div className="flex items-center gap-1 p-0.5 bg-slate-200/60 rounded-lg border border-slate-300/50 flex-wrap">
                {/* M-Plan Pill */}
                <div className="flex items-center group">
                  <button
                    type="button"
                    onClick={() => setActivePlanId("main")}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                      resolvedPlanId === "main"
                        ? "bg-white text-blue-700 shadow-xs ring-1 ring-blue-500/20"
                        : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-blue-600 inline-block" />
                    <span>{project.mainPlanName || "M-Plan"}</span>
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 font-bold">
                      {project.plan.length}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleOpenRenamePlan("main", project.mainPlanName || "M-Plan");
                    }}
                    className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-blue-600 transition cursor-pointer"
                    title="Đổi tên Main Plan"
                  >
                    <Edit size={11} />
                  </button>
                </div>

                {/* Sub-Plan Pills */}
                {project.subPlans?.map((sp) => {
                  const isActive = resolvedPlanId === sp.id;
                  return (
                    <div key={sp.id} className="flex items-center group">
                      <button
                        type="button"
                        onClick={() => setActivePlanId(sp.id)}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                          isActive
                            ? "bg-white text-indigo-700 shadow-xs ring-1 ring-indigo-500/20"
                            : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-indigo-500 inline-block" />
                        <span>{sp.name}</span>
                        <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-700 font-bold">
                          {sp.tasks?.length || 0}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenRenamePlan(sp.id, sp.name);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-indigo-600 transition cursor-pointer"
                        title="Đổi tên Sub-Plan"
                      >
                        <Edit size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSubPlan(sp.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-red-600 transition cursor-pointer"
                        title="Xóa Sub-Plan"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  );
                })}

                {/* Button Tạo Sub-Plan (Single Plus) */}
                <button
                  type="button"
                  onClick={handleOpenAddSubPlan}
                  className="flex items-center gap-1 px-2 py-1 text-xs font-bold text-blue-600 hover:text-blue-800 hover:bg-white/70 rounded-md transition cursor-pointer"
                  title="Tạo Sub-Plan mới cho dự án"
                >
                  <Plus size={12} />
                  <span>Sub-Plan</span>
                </button>
              </div>

              {/* Right: Action Buttons */}
              {isEditingPlan ? (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsTaskDropdownOpen(!isTaskDropdownOpen)}
                      className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition cursor-pointer shadow-xs"
                      title="Thêm công việc mới vào kế hoạch (chọn Phase, Main task hoặc Sub task)"
                    >
                      <Plus size={13} />
                      <span>Task</span>
                      <ChevronDown size={11} className={`transition-transform duration-200 ${isTaskDropdownOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isTaskDropdownOpen && renderTaskDropdownMenu()}
                  </div>
                  <button
                    onClick={handleSavePlanEdits}
                    className="px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-semibold transition cursor-pointer shadow-sm shadow-green-200"
                  >
                    Lưu kế hoạch
                  </button>
                  <button
                    onClick={handleCancelPlanEdits}
                    className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  {/* Nút Setting lập bảng kế hoạch */}
                  <div className="relative" ref={isEditingPlan ? planSettingRef : undefined}>
                    <button
                      type="button"
                      onClick={() => setIsPlanSettingOpen((prev) => !prev)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        isPlanSettingOpen
                          ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                          : "bg-white hover:bg-slate-50 text-slate-700 border-slate-300"
                      }`}
                      title="Cài đặt lập bảng kế hoạch (Theo số ngày / Theo ngày, Thứ 7 & Chủ Nhật)"
                    >
                      <Settings size={13} className={isPlanSettingOpen ? "text-white" : "text-slate-600"} />
                      <span>{planScheduleMode === "duration" ? "Theo số ngày" : "Theo ngày"}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          isPlanSettingOpen
                            ? "bg-white/20 text-white"
                            : planIncludeWeekends
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-50 text-blue-700"
                        }`}
                      >
                        {planIncludeWeekends ? "Gồm T7/CN" : "Trừ T7/CN"}
                      </span>
                    </button>

                    {isPlanSettingOpen && isEditingPlan && (
                      <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-xl border border-slate-200 shadow-xl z-50 p-3.5 space-y-3 text-left">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                            <Settings size={13} className="text-blue-600" />
                            <span>Cài đặt lập bảng kế hoạch</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsPlanSettingOpen(false)}
                            className="p-0.5 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                            Chế độ tính thời gian
                          </div>
                          <label
                            onClick={() => updatePlanScheduleSettings({ mode: "duration" })}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                              planScheduleMode === "duration"
                                ? "bg-blue-50/80 border-blue-300 ring-1 ring-blue-200"
                                : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={planScheduleMode === "duration"}
                              onChange={() => updatePlanScheduleSettings({ mode: "duration" })}
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800">Theo số ngày</div>
                              <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                Đổi số ngày → <b>Kết thúc kế hoạch</b> tự nhảy theo. Nếu trống <b>Bắt đầu kế hoạch</b>, tự lấy ngày kết thúc của task trước.
                              </div>
                            </div>
                          </label>

                          <label
                            onClick={() => updatePlanScheduleSettings({ mode: "dates" })}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                              planScheduleMode === "dates"
                                ? "bg-blue-50/80 border-blue-300 ring-1 ring-blue-200"
                                : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={planScheduleMode === "dates"}
                              onChange={() => updatePlanScheduleSettings({ mode: "dates" })}
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800">Theo ngày</div>
                              <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                Điền trực tiếp <b>Bắt đầu</b> &amp; <b>Kết thúc kế hoạch</b> → cột <b>Số ngày</b> tự động tính toán theo.
                              </div>
                            </div>
                          </label>
                        </div>

                        <div className="pt-2 border-t border-slate-100 space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                            Ngày nghỉ cuối tuần
                          </div>
                          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                            <input
                              type="checkbox"
                              checked={planIncludeWeekends}
                              onChange={(e) =>
                                updatePlanScheduleSettings({ includeWeekends: e.target.checked })
                              }
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800">
                                Bao gồm Thứ 7, Chủ Nhật
                              </div>
                              <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                {planIncludeWeekends
                                  ? "Đang tính cả Thứ 7 & Chủ Nhật (tính theo ngày lịch)."
                                  : "Đang bỏ qua Thứ 7 & Chủ Nhật (chỉ tính ngày làm việc T2 – T6)."}
                              </div>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={togglePlanFullscreen}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      isPlanFullscreen
                        ? "bg-blue-600 hover:bg-blue-700 text-white border-blue-600 shadow-sm"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-250"
                    }`}
                    title={isPlanFullscreen ? "Thoát chế độ toàn màn hình (ESC)" : "Hiển thị toàn màn hình"}
                  >
                    {isPlanFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                    <span>{isPlanFullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* Bảng màu 5 màu nhạt để highlight dòng đang chọn */}
                  {(() => {
                    const selectedKeys = getSelectedRowKeys();
                    const hasSelection = selectedKeys.size > 0;
                    const selectedRows = hasSelection
                      ? currentPlanTasks.filter((t, i) => selectedKeys.has(t.id || String(i)))
                      : [];
                    const hasAnyHighlight = selectedRows.some((t) => Boolean(t.highlightColor));
                    const commonColor =
                      selectedRows.length > 0 &&
                      selectedRows.every(
                        (t) => t.highlightColor && t.highlightColor === selectedRows[0].highlightColor
                      )
                        ? selectedRows[0].highlightColor
                        : null;

                    return (
                      <div
                        className="flex items-center gap-1.5 px-2 py-1 bg-slate-50 border border-slate-200 rounded-lg"
                        title={
                          hasSelection
                            ? `Tô màu highlight cho ${selectedRows.length} dòng đang chọn (giữ Ctrl/Shift để chọn nhiều dòng)`
                            : "Chọn dòng trong bảng trước để tô màu highlight"
                        }
                      >
                        {ROW_HIGHLIGHT_COLORS.map((color) => {
                          const isActive = commonColor === color.id;
                          return (
                            <button
                              key={color.id}
                              type="button"
                              onClick={() => handleApplyRowHighlight(color.id)}
                              disabled={!hasSelection}
                              className={`w-4 h-4 rounded-full border transition-all ${color.swatchBg} ${color.swatchBorder} ${
                                hasSelection
                                  ? "cursor-pointer hover:scale-125"
                                  : "opacity-45 cursor-not-allowed"
                              } ${
                                isActive
                                  ? "ring-2 ring-offset-1 ring-slate-700 scale-110"
                                  : ""
                              }`}
                              title={
                                hasSelection
                                  ? isActive
                                    ? `Bỏ tô màu ${color.label}`
                                    : `Tô màu ${color.label}`
                                  : `Chọn dòng để tô màu ${color.label}`
                              }
                            />
                          );
                        })}
                        {hasSelection && hasAnyHighlight && (
                          <button
                            type="button"
                            onClick={() => handleApplyRowHighlight(null)}
                            className="ml-0.5 w-4 h-4 rounded-full border border-slate-300 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center transition cursor-pointer"
                            title="Bỏ màu highlight của dòng đang chọn"
                          >
                            <X size={10} />
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => setIsMoveMode(!isMoveMode)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      isMoveMode
                        ? "bg-indigo-600 hover:bg-indigo-700 text-white border-indigo-700 shadow-sm ring-2 ring-indigo-200"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-250"
                    }`}
                    title={isMoveMode ? "Thoát chế độ di chuyển hàng" : "Bật chế độ di chuyển hàng (kéo thả hoặc nhập số hàng)"}
                  >
                    <ArrowUpDown size={13} className={isMoveMode ? "text-white" : "text-slate-600"} />
                    <span>{isMoveMode ? "Xong di chuyển" : "Di chuyển"}</span>
                  </button>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsTaskDropdownOpen(!isTaskDropdownOpen)}
                      className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition cursor-pointer shadow-xs"
                      title="Thêm công việc mới vào kế hoạch (chọn Phase, Main task hoặc Sub task)"
                    >
                      <Plus size={13} />
                      <span>Task</span>
                      <ChevronDown size={11} className={`transition-transform duration-200 ${isTaskDropdownOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isTaskDropdownOpen && renderTaskDropdownMenu()}
                  </div>
                  {/* Nút Nhập File (Excel / CSV / JSON) */}
                  <button
                    onClick={handleImportPlanClick}
                    disabled={isImportingPlan}
                    className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                    title="Nhập tệp kế hoạch từ Excel (.xlsx, .xls), CSV (.csv) hoặc JSON"
                  >
                    {isImportingPlan ? (
                      <Loader2 size={13} className="animate-spin text-blue-600" />
                    ) : (
                      <Upload size={13} />
                    )}
                    <span>{isImportingPlan ? "Đang nhập..." : "Nhập"}</span>
                  </button>

                  {/* Nút AI Nhập Kế Hoạch (chỉ hiển thị với Admin) */}
                  {currentUserRole === "Admin" && (
                    <button
                      type="button"
                      onClick={() => {
                        window.dispatchEvent(
                          new CustomEvent("jpt:open-ai-plan-import", {
                            detail: { projectId: project.id, planId: activePlanId },
                          })
                        );
                      }}
                      className="flex items-center gap-1.5 px-2.5 py-1 bg-gradient-to-r from-teal-600 to-[#1f4fd1] hover:from-teal-700 hover:to-[#193fa8] text-white rounded-lg text-xs font-semibold transition cursor-pointer shadow-xs"
                      title="Đưa bảng kế hoạch bất kỳ (Excel, PDF, ảnh chụp, text) để AI chuẩn hóa về form chuẩn và nhập vào dự án"
                    >
                      <Sparkles size={13} className="text-amber-300" />
                      <span>AI Nhập</span>
                    </button>
                  )}

                  {/* Nút Xuất File (Excel / CSV / Mẫu) kèm Dropdown */}
                  <div className="relative">
                    <button
                      onClick={() => setIsExportDropdownOpen(!isExportDropdownOpen)}
                      disabled={isExportingPlan}
                      className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                      title="Xuất kế hoạch ra Excel, CSV hoặc tải File mẫu"
                    >
                      {isExportingPlan ? (
                        <Loader2 size={13} className="animate-spin text-blue-600" />
                      ) : (
                        <Download size={13} />
                      )}
                      <span>{isExportingPlan ? "Đang xuất..." : "Xuất"}</span>
                      <ChevronDown size={11} className={`transition-transform duration-200 ${isExportDropdownOpen ? "rotate-180" : ""}`} />
                    </button>

                    {isExportDropdownOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-40"
                          onClick={() => setIsExportDropdownOpen(false)}
                        />
                        <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-150">
                          <div className="px-3 py-1.5 font-bold text-[10px] text-slate-400 uppercase tracking-wider border-b border-slate-100">
                            Xuất dữ liệu kế hoạch
                          </div>
                          <button
                            type="button"
                            onClick={() => handleExportExcel(false)}
                            className="w-full text-left px-3 py-2 flex items-center gap-2.5 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition cursor-pointer"
                          >
                            <FileSpreadsheet size={16} className="text-emerald-600 shrink-0" />
                            <div className="flex flex-col">
                              <span className="font-semibold text-slate-800">Xuất file Excel (.xlsx)</span>
                              <span className="text-[10px] text-slate-400">Định dạng bảng màu chuẩn đẹp</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportCsv(false)}
                            className="w-full text-left px-3 py-2 flex items-center gap-2.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition cursor-pointer"
                          >
                            <FileText size={16} className="text-blue-600 shrink-0" />
                            <div className="flex flex-col">
                              <span className="font-semibold text-slate-800">Xuất file CSV (.csv)</span>
                              <span className="text-[10px] text-slate-400">Chuẩn UTF-8 mở trên mọi máy</span>
                            </div>
                          </button>

                          <div className="px-3 py-1.5 font-bold text-[10px] text-slate-400 uppercase tracking-wider border-t border-b border-slate-100 mt-1">
                            Tải file mẫu soạn thảo
                          </div>
                          <button
                            type="button"
                            onClick={() => handleExportExcel(true)}
                            className="w-full text-left px-3 py-2 flex items-center gap-2.5 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition cursor-pointer"
                          >
                            <FileSpreadsheet size={16} className="text-emerald-500 shrink-0" />
                            <div className="flex flex-col">
                              <span className="font-semibold text-slate-800">Tải file mẫu Excel (.xlsx)</span>
                              <span className="text-[10px] text-slate-400">Có sẵn Phase & Công việc mẫu</span>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExportCsv(true)}
                            className="w-full text-left px-3 py-2 flex items-center gap-2.5 text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition cursor-pointer"
                          >
                            <FileText size={16} className="text-blue-500 shrink-0" />
                            <div className="flex flex-col">
                              <span className="font-semibold text-slate-800">Tải file mẫu CSV (.csv)</span>
                              <span className="text-[10px] text-slate-400">Dễ mở & chỉnh sửa nhanh</span>
                            </div>
                          </button>

                          <div className="border-t border-slate-100 mt-1 pt-1">
                            <button
                              type="button"
                              onClick={handleExportJson}
                              className="w-full text-left px-3 py-1.5 flex items-center gap-2 text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition cursor-pointer"
                            >
                              <Download size={13} className="text-slate-400 shrink-0" />
                              <span className="text-[11px]">Xuất file JSON sao lưu</span>
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Nút Khóa / Mở khóa cột */}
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
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition cursor-pointer border shadow-2xs ${
                        lockedColKey === selectedColKey
                          ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-600 shadow-amber-200"
                          : "bg-white hover:bg-slate-50 text-slate-700 border-slate-300 hover:border-blue-500"
                      }`}
                      title={
                        lockedColKey === selectedColKey
                          ? `Mở khóa cột ${getColumnLabel(selectedColKey)}`
                          : `Khóa cột đến "${getColumnLabel(selectedColKey)}" khi cuộn ngang`
                      }
                    >
                      {lockedColKey === selectedColKey ? (
                        <>
                          <Unlock size={13} className="shrink-0 text-white" />
                          <span>Mở khóa ({getColumnLabel(selectedColKey)})</span>
                        </>
                      ) : (
                        <>
                          <Lock size={13} className="shrink-0 text-amber-600" />
                          <span>Khóa cột: <b>{getColumnLabel(selectedColKey)}</b></span>
                        </>
                      )}
                    </button>
                  )}

                  {Object.keys(DEFAULT_COLUMN_WIDTHS).some(k => colWidths[k as ColumnKey] !== DEFAULT_COLUMN_WIDTHS[k as ColumnKey]) && (
                    <button
                      type="button"
                      onClick={handleResetColumnWidths}
                      className="flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 hover:border-slate-400 rounded-lg text-xs font-bold transition cursor-pointer shadow-2xs"
                      title="Đặt lại tất cả các cột về độ rộng mặc định ban đầu"
                    >
                      <RotateCcw size={12} className="text-slate-500" />
                      <span>Đặt lại cột</span>
                    </button>
                  )}

                  {/* Nút Setting lập bảng kế hoạch */}
                  <div className="relative" ref={!isEditingPlan ? planSettingRef : undefined}>
                    <button
                      type="button"
                      onClick={() => setIsPlanSettingOpen((prev) => !prev)}
                      className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                        isPlanSettingOpen
                          ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                          : "bg-white hover:bg-slate-50 text-slate-700 border-slate-300"
                      }`}
                      title="Cài đặt lập bảng kế hoạch (Theo số ngày / Theo ngày, Thứ 7 & Chủ Nhật)"
                    >
                      <Settings size={13} className={isPlanSettingOpen ? "text-white" : "text-slate-600"} />
                      <span>{planScheduleMode === "duration" ? "Theo số ngày" : "Theo ngày"}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          isPlanSettingOpen
                            ? "bg-white/20 text-white"
                            : planIncludeWeekends
                              ? "bg-amber-100 text-amber-800"
                              : "bg-blue-50 text-blue-700"
                        }`}
                      >
                        {planIncludeWeekends ? "Gồm T7/CN" : "Trừ T7/CN"}
                      </span>
                    </button>

                    {isPlanSettingOpen && !isEditingPlan && (
                      <div className="absolute right-0 mt-1.5 w-80 bg-white rounded-xl border border-slate-200 shadow-xl z-50 p-3.5 space-y-3 text-left">
                        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                            <Settings size={13} className="text-blue-600" />
                            <span>Cài đặt lập bảng kế hoạch</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsPlanSettingOpen(false)}
                            className="p-0.5 text-slate-400 hover:text-slate-600 rounded cursor-pointer"
                          >
                            <X size={13} />
                          </button>
                        </div>

                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                            Chế độ tính thời gian
                          </div>
                          <label
                            onClick={() => updatePlanScheduleSettings({ mode: "duration" })}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                              planScheduleMode === "duration"
                                ? "bg-blue-50/80 border-blue-300 ring-1 ring-blue-200"
                                : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={planScheduleMode === "duration"}
                              onChange={() => updatePlanScheduleSettings({ mode: "duration" })}
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800">Theo số ngày</div>
                              <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                Đổi số ngày → <b>Kết thúc kế hoạch</b> tự nhảy theo. Nếu trống <b>Bắt đầu kế hoạch</b>, tự lấy ngày kết thúc của task trước.
                              </div>
                            </div>
                          </label>

                          <label
                            onClick={() => updatePlanScheduleSettings({ mode: "dates" })}
                            className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${
                              planScheduleMode === "dates"
                                ? "bg-blue-50/80 border-blue-300 ring-1 ring-blue-200"
                                : "bg-slate-50/50 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={planScheduleMode === "dates"}
                              onChange={() => updatePlanScheduleSettings({ mode: "dates" })}
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800">Theo ngày</div>
                              <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                Điền trực tiếp <b>Bắt đầu</b> &amp; <b>Kết thúc kế hoạch</b> → cột <b>Số ngày</b> tự động tính toán theo.
                              </div>
                            </div>
                          </label>
                        </div>

                        <div className="pt-2 border-t border-slate-100 space-y-1.5">
                          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">
                            Ngày nghỉ cuối tuần
                          </div>
                          <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer transition">
                            <input
                              type="checkbox"
                              checked={planIncludeWeekends}
                              onChange={(e) =>
                                updatePlanScheduleSettings({ includeWeekends: e.target.checked })
                              }
                              className="mt-0.5 w-3.5 h-3.5 rounded accent-blue-600 shrink-0 cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-800">
                                Bao gồm Thứ 7, Chủ Nhật
                              </div>
                              <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                {planIncludeWeekends
                                  ? "Đang tính cả Thứ 7 & Chủ Nhật (tính theo ngày lịch)."
                                  : "Đang bỏ qua Thứ 7 & Chủ Nhật (chỉ tính ngày làm việc T2 – T6)."}
                              </div>
                            </div>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Nút Fullscreen (ngoài cùng bên phải) */}
                  <button
                    type="button"
                    onClick={togglePlanFullscreen}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      isPlanFullscreen
                        ? "bg-blue-600 hover:bg-blue-700 text-white border-blue-600 shadow-sm"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-250"
                    }`}
                    title={isPlanFullscreen ? "Thoát chế độ toàn màn hình (ESC)" : "Hiển thị toàn bộ màn hình"}
                  >
                    {isPlanFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
                    <span>{isPlanFullscreen ? "Exit Fullscreen" : "Fullscreen"}</span>
                  </button>

                  <input
                    id="plan-import-file"
                    type="file"
                    accept=".xlsx,.xls,.csv,.json"
                    onChange={handleImportFileChange}
                    className="hidden"
                  />
                </div>
              )}
            </div>

            {/* Move Mode Notice Banner */}
            {isMoveMode && (
              <div className="shrink-0 mx-6 my-2.5 px-4 py-2 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between gap-3 text-xs text-indigo-900 shadow-2xs">
                <div className="flex items-center gap-2">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-600"></span>
                  </span>
                  <span>
                    <strong>Chế độ Di chuyển hàng đang bật:</strong> Bạn có thể nhập số hàng mới vào ô tại cột <strong>"Hàng"</strong> rồi nhấn <strong>Enter</strong> để chuyển ngay đến vị trí đó, hoặc dùng nút <strong>▲ / ▼</strong>, hoặc kéo thả hàng.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMoveMode(false)}
                  className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[11px] font-bold transition cursor-pointer shrink-0"
                >
                  Xong di chuyển
                </button>
              </div>
            )}

            {/* Plan Spreadsheet Table Container with Sticky Header & Scrollable Body */}
            <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0 relative bg-white scrollbar-thin">
              <table 
                style={{ minWidth: `${totalTableWidth}px`, width: "max-content", tableLayout: "fixed" }} 
                className="w-full text-left border-separate border-spacing-0 text-xs border-l border-slate-200"
              >
                <thead className="select-none">
                  <tr className="bg-[#1E40AF] text-white">
                    {/* Cột Hàng */}
                    <th 
                      onClick={() => setSelectedColKey("row")}
                      style={{ 
                        width: `${getColWidth("row")}px`, 
                        minWidth: `${getColWidth("row")}px`, 
                        maxWidth: `${getColWidth("row")}px`,
                        left: isColFrozen("row") ? `${getColLeftOffset("row")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("row") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "row" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("row") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Hàng${isColFrozen("row") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("row") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Hàng</span>
                      </div>
                      {renderColResizeHandle("row")}
                    </th>

                    {/* Cột No */}
                    <th 
                      onClick={() => setSelectedColKey("no")}
                      style={{ 
                        width: `${getColWidth("no")}px`, 
                        minWidth: `${getColWidth("no")}px`, 
                        maxWidth: `${getColWidth("no")}px`,
                        left: isColFrozen("no") ? `${getColLeftOffset("no")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("no") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "no" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("no") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột No${isColFrozen("no") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("no") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>No</span>
                      </div>
                      {renderColResizeHandle("no")}
                    </th>

                    {/* Cột Công việc */}
                    <th 
                      onClick={() => setSelectedColKey("name")}
                      style={{ 
                        width: `${getColWidth("name")}px`, 
                        minWidth: `${getColWidth("name")}px`,
                        maxWidth: `${getColWidth("name")}px`,
                        left: isColFrozen("name") ? `${getColLeftOffset("name")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-4 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("name") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "name" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("name") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Công việc${isColFrozen("name") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        {isColFrozen("name") && <Lock size={12} className="text-amber-300 shrink-0" />}
                        <span>Công việc</span>
                      </div>
                      {renderColResizeHandle("name")}
                    </th>

                    {/* Cột Số ngày */}
                    <th 
                      onClick={() => setSelectedColKey("duration")}
                      style={{ 
                        width: `${getColWidth("duration")}px`, 
                        minWidth: `${getColWidth("duration")}px`,
                        maxWidth: `${getColWidth("duration")}px`,
                        left: isColFrozen("duration") ? `${getColLeftOffset("duration")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-1.5 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("duration") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "duration" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("duration") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Số ngày${isColFrozen("duration") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("duration") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Số ngày</span>
                      </div>
                      {renderColResizeHandle("duration")}
                    </th>

                    {/* Cột Bắt đầu kế hoạch */}
                    <th 
                      onClick={() => setSelectedColKey("startDate")}
                      style={{ 
                        width: `${getColWidth("startDate")}px`, 
                        minWidth: `${getColWidth("startDate")}px`,
                        maxWidth: `${getColWidth("startDate")}px`,
                        left: isColFrozen("startDate") ? `${getColLeftOffset("startDate")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("startDate") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "startDate" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("startDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Bắt đầu kế hoạch${isColFrozen("startDate") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("startDate") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Bắt đầu kế hoạch</span>
                      </div>
                      {renderColResizeHandle("startDate")}
                    </th>

                    {/* Cột Kết thúc kế hoạch */}
                    <th 
                      onClick={() => setSelectedColKey("endDate")}
                      style={{ 
                        width: `${getColWidth("endDate")}px`, 
                        minWidth: `${getColWidth("endDate")}px`,
                        maxWidth: `${getColWidth("endDate")}px`,
                        left: isColFrozen("endDate") ? `${getColLeftOffset("endDate")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("endDate") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "endDate" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("endDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Kết thúc kế hoạch${isColFrozen("endDate") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("endDate") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Kết thúc kế hoạch</span>
                      </div>
                      {renderColResizeHandle("endDate")}
                    </th>

                    {/* Cột Bắt đầu thực tế */}
                    <th 
                      onClick={() => setSelectedColKey("actualStartDate")}
                      style={{ 
                        width: `${getColWidth("actualStartDate")}px`, 
                        minWidth: `${getColWidth("actualStartDate")}px`,
                        maxWidth: `${getColWidth("actualStartDate")}px`,
                        left: isColFrozen("actualStartDate") ? `${getColLeftOffset("actualStartDate")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("actualStartDate") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "actualStartDate" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("actualStartDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Bắt đầu TT${isColFrozen("actualStartDate") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("actualStartDate") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Bắt đầu TT</span>
                      </div>
                      {renderColResizeHandle("actualStartDate")}
                    </th>

                    {/* Cột Kết thúc thực tế */}
                    <th 
                      onClick={() => setSelectedColKey("actualEndDate")}
                      style={{ 
                        width: `${getColWidth("actualEndDate")}px`, 
                        minWidth: `${getColWidth("actualEndDate")}px`,
                        maxWidth: `${getColWidth("actualEndDate")}px`,
                        left: isColFrozen("actualEndDate") ? `${getColLeftOffset("actualEndDate")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("actualEndDate") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "actualEndDate" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("actualEndDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Kết thúc TT${isColFrozen("actualEndDate") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("actualEndDate") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Kết thúc TT</span>
                      </div>
                      {renderColResizeHandle("actualEndDate")}
                    </th>

                    {/* Cột Người thực hiện */}
                    <th 
                      onClick={() => setSelectedColKey("assignees")}
                      style={{ 
                        width: `${getColWidth("assignees")}px`, 
                        minWidth: `${getColWidth("assignees")}px`,
                        maxWidth: `${getColWidth("assignees")}px`,
                        left: isColFrozen("assignees") ? `${getColLeftOffset("assignees")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("assignees") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "assignees" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("assignees") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Người thực hiện${isColFrozen("assignees") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("assignees") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Người thực hiện</span>
                      </div>
                      {renderColResizeHandle("assignees")}
                    </th>

                    {/* Cột % Hoàn thành */}
                    <th 
                      onClick={() => setSelectedColKey("progress")}
                      style={{ 
                        width: `${getColWidth("progress")}px`, 
                        minWidth: `${getColWidth("progress")}px`,
                        maxWidth: `${getColWidth("progress")}px`,
                        left: isColFrozen("progress") ? `${getColLeftOffset("progress")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("progress") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "progress" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("progress") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột % Hoàn thành${isColFrozen("progress") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("progress") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>% Hoàn thành</span>
                      </div>
                      {renderColResizeHandle("progress")}
                    </th>

                    {/* Cột Trạng thái */}
                    <th 
                      onClick={() => setSelectedColKey("status")}
                      style={{ 
                        width: `${getColWidth("status")}px`, 
                        minWidth: `${getColWidth("status")}px`,
                        maxWidth: `${getColWidth("status")}px`,
                        left: isColFrozen("status") ? `${getColLeftOffset("status")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("status") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "status" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("status") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Trạng thái${isColFrozen("status") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("status") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Trạng thái</span>
                      </div>
                      {renderColResizeHandle("status")}
                    </th>

                    {/* Cột Ghi chú */}
                    <th 
                      onClick={() => setSelectedColKey("notes")}
                      style={{ 
                        width: `${getColWidth("notes")}px`, 
                        minWidth: `${getColWidth("notes")}px`,
                        maxWidth: `${getColWidth("notes")}px`,
                        left: isColFrozen("notes") ? `${getColLeftOffset("notes")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-3 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("notes") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "notes" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("notes") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Ghi chú${isColFrozen("notes") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("notes") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Ghi chú</span>
                      </div>
                      {renderColResizeHandle("notes")}
                    </th>

                    {/* Cột Thao tác */}
                    <th 
                      onClick={() => setSelectedColKey("actions")}
                      style={{ 
                        width: `${getColWidth("actions")}px`, 
                        minWidth: `${getColWidth("actions")}px`,
                        maxWidth: `${getColWidth("actions")}px`,
                        left: isColFrozen("actions") ? `${getColLeftOffset("actions")}px` : undefined 
                      }}
                      className={`relative group/col py-2 px-2 text-center font-bold border-b-2 border-blue-950 border-r border-blue-800/80 text-[13px] sm:text-sm whitespace-nowrap cursor-pointer transition select-none ${
                        isColFrozen("actions") ? "sticky top-0 z-30" : "sticky top-0 z-20"
                      } ${
                        selectedColKey === "actions" 
                          ? "bg-[#172554] text-amber-300 ring-2 ring-inset ring-amber-400" 
                          : "bg-[#1E40AF] text-white hover:bg-blue-800"
                      } ${
                        isLastFrozenCol("actions") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.25)] border-r-2 border-blue-950" : ""
                      }`}
                      title={`Nhấp để chọn cột Thao tác${isColFrozen("actions") ? " (Đang khóa)" : ""} - Kéo cạnh phải để đổi độ rộng`}
                    >
                      <div className="flex items-center justify-center gap-1">
                        {isColFrozen("actions") && <Lock size={11} className="text-amber-300 shrink-0" />}
                        <span>Thao tác</span>
                      </div>
                      {renderColResizeHandle("actions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isEditingPlan ? (
                    tempPlan.length === 0 ? (
                      <tr>
                        <td colSpan={13} className="py-12 text-center text-slate-400 font-medium italic whitespace-nowrap">
                          Chưa có công việc nào. Hãy thêm Phase, Main task hoặc Sub task bằng các nút phía trên.
                        </td>
                      </tr>
                    ) : (
                      tempPlan.map((task, idx) => {
                        const level = resolveTaskLevel(task);
                        const isPhase = level === 'Phase';
                        const isMain = level === 'Main task';
                        const isSub = level === 'Sub task';
                        const isChild = level === 'Child task';
                        const rowKey = task.id || String(idx);
                        const isSelected = selectedTaskIds.has(rowKey) || selectedTaskId === rowKey;
                        const highlightPreset = task.highlightColor
                          ? ROW_HIGHLIGHT_COLORS.find((c) => c.id === task.highlightColor)
                          : undefined;

                        let rowBg = "border-slate-200 bg-white hover:bg-slate-50/40 text-slate-700";
                        let stickyBg = "bg-white group-hover:bg-slate-50/40";

                        if (dragOverIndex === idx && dragIndex !== idx) {
                          rowBg = 'border-t-2 border-t-blue-500 bg-blue-50/60 ring-1 ring-blue-300';
                          stickyBg = 'bg-blue-50/60';
                        } else if (dragIndex === idx) {
                          rowBg = 'opacity-40 bg-blue-50/40';
                          stickyBg = 'bg-blue-50/40';
                        } else if (highlightPreset) {
                          const levelText = isPhase
                            ? "font-black text-blue-950"
                            : isMain
                              ? "font-bold text-slate-900"
                              : "text-slate-800";
                          rowBg = `${highlightPreset.rowBg} ${levelText}${isSelected ? " ring-2 ring-inset ring-blue-500/80" : ""}`;
                          stickyBg = highlightPreset.stickyBg;
                        } else if (isSelected) {
                          if (isPhase) {
                            rowBg = "bg-[#93C5FD] font-black text-blue-950 shadow-sm ring-2 ring-inset ring-blue-600";
                            stickyBg = "bg-[#93C5FD]";
                          } else {
                            rowBg = "bg-blue-50/90 font-medium text-slate-900 hover:bg-blue-100/70 shadow-sm ring-2 ring-inset ring-blue-400";
                            stickyBg = "bg-blue-50 group-hover:bg-blue-100/70";
                          }
                        } else if (isPhase) {
                          rowBg = 'border-slate-300 bg-[#BFDBFE] font-black text-blue-950';
                          stickyBg = 'bg-[#BFDBFE]';
                        } else if (isMain) {
                          rowBg = 'border-slate-200 bg-[#E2EAF4] font-bold text-slate-900';
                          stickyBg = 'bg-[#E2EAF4]';
                        }

                        return (
                          <tr 
                            key={task.id || idx} 
                            onClick={(e) => handleSelectPlanRow(e, rowKey, idx, tempPlan)}
                            onDoubleClick={(e) => {
                              const target = e.target as HTMLElement | null;
                              if (target?.closest("input, select, textarea, button, a")) return;
                              handleOpenTaskDetailModal(task, idx);
                            }}
                            onDragOver={(e) => handleDragOver(e, idx)}
                            onDrop={() => handleDrop(idx)}
                            className={`border-b transition group cursor-pointer ${rowBg}`}
                            title="Nhấp để chọn hàng - Nhấp đúp để mở form chi tiết công việc"
                          >
                            {/* Cột Hàng */}
                            <td 
                              style={{ 
                                width: `${getColWidth("row")}px`, 
                                minWidth: `${getColWidth("row")}px`, 
                                maxWidth: `${getColWidth("row")}px`,
                                left: isColFrozen("row") ? `${getColLeftOffset("row")}px` : undefined 
                              }}
                              className={`p-1 text-center border-b border-r border-slate-200 select-none whitespace-nowrap ${
                                isColFrozen("row") ? `sticky z-10 ${stickyBg}` : "bg-blue-50/30"
                              } ${
                                isLastFrozenCol("row") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <MoveRowInput
                                rowIndex={idx}
                                totalRows={tempPlan.length}
                                onMoveToRow={handleMoveTempPlanRowToPosition}
                              />
                            </td>

                            {/* Cột No */}
                            <td 
                              style={{ 
                                width: `${getColWidth("no")}px`, 
                                minWidth: `${getColWidth("no")}px`, 
                                maxWidth: `${getColWidth("no")}px`,
                                left: isColFrozen("no") ? `${getColLeftOffset("no")}px` : undefined 
                              }}
                              className={`p-1 text-center border-b border-r border-slate-200 select-none whitespace-nowrap ${
                                isColFrozen("no") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("no") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <div 
                                draggable={true}
                                onDragStart={(e) => {
                                  e.dataTransfer.effectAllowed = "move";
                                  e.dataTransfer.setData("text/plain", `${idx}`);
                                  handleDragStart(idx);
                                }}
                                onDragEnd={handleDragEnd}
                                className="flex flex-col items-center justify-center gap-0.5 cursor-grab active:cursor-grabbing p-1 rounded hover:bg-blue-100" 
                                title="Kéo biểu tượng này để di chuyển hàng"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 hover:text-blue-500 transition">
                                  <circle cx="9" cy="5" r="1" fill="currentColor" stroke="none"/>
                                  <circle cx="15" cy="5" r="1" fill="currentColor" stroke="none"/>
                                  <circle cx="9" cy="12" r="1" fill="currentColor" stroke="none"/>
                                  <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none"/>
                                  <circle cx="9" cy="19" r="1" fill="currentColor" stroke="none"/>
                                  <circle cx="15" cy="19" r="1" fill="currentColor" stroke="none"/>
                                </svg>
                                <span className="font-mono text-[10px] font-bold text-slate-500">
                                  {task.taskIndex || (idx + 1)}
                                </span>
                              </div>
                            </td>

                            {/* Công việc Input */}
                            <td 
                              style={{ 
                                width: `${getColWidth("name")}px`, 
                                minWidth: `${getColWidth("name")}px`, 
                                maxWidth: `${getColWidth("name")}px`,
                                left: isColFrozen("name") ? `${getColLeftOffset("name")}px` : undefined 
                              }}
                              className={`p-1.5 border-b border-r border-slate-200 whitespace-nowrap ${
                                isColFrozen("name") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("name") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <div className={`space-y-1 ${isChild ? 'pl-8' : isSub ? 'pl-4' : isMain ? 'pl-2' : ''}`}>
                                <div className="flex items-center gap-1.5">
                                  {isChild && <span className="text-emerald-500 font-mono text-xs font-bold select-none">↳↳</span>}
                                  {isSub && <span className="text-slate-400 font-mono text-xs select-none">↳</span>}
                                  <input
                                    type="text"
                                    value={task.title}
                                    onChange={(e) => handleTempTaskChange(idx, "title", e.target.value)}
                                    className={`w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 ${isPhase ? "font-bold text-slate-900" : isMain ? "font-semibold text-slate-800" : isChild ? "text-slate-650 text-[11px]" : "text-slate-700"}`}
                                    placeholder={isPhase ? "Tên Phase (Giai đoạn)..." : isMain ? "Tên Main task (Công việc chính)..." : isSub ? "Tên Sub task (Công việc con)..." : "Tên Task cấp 4 (Mục con)..."}
                                  />
                                </div>
                              </div>
                            </td>

                            {/* Duration Days (Số ngày) */}
                            <td 
                              style={{ 
                                width: `${getColWidth("duration")}px`, 
                                minWidth: `${getColWidth("duration")}px`, 
                                maxWidth: `${getColWidth("duration")}px`,
                                left: isColFrozen("duration") ? `${getColLeftOffset("duration")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("duration") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("duration") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {(() => {
                                const d = getResolvedTaskDates(tempPlan, idx);
                                const days = computeDurationDays(d.startDate, d.endDate);
                                const unitHint = planIncludeWeekends ? "ngày lịch (gồm T7/CN)" : "ngày làm việc (trừ T7/CN)";
                                if (d.isAuto || planScheduleMode === "dates") {
                                  return (
                                    <span
                                      className={`text-[11px] px-1 tabular-nums ${
                                        d.isAuto
                                          ? isPhase
                                            ? "font-bold text-blue-900"
                                            : "font-semibold text-slate-700"
                                          : "font-medium text-slate-700"
                                      }`}
                                      title={
                                        days
                                          ? `${days} ${unitHint} (${formatDate(d.startDate)} → ${formatDate(d.endDate)})`
                                          : "Tự động tính từ Bắt đầu & Kết thúc kế hoạch"
                                      }
                                    >
                                      {days !== null ? days : "—"}
                                    </span>
                                  );
                                }
                                return (
                                  <InlineDurationCell
                                    value={days}
                                    onChange={(val) => handleDurationDaysChange(idx, val, true)}
                                    title={`Nhập số ngày (${unitHint}) → tự nhảy Kết thúc kế hoạch (nếu trống Bắt đầu sẽ lấy Kết thúc của task trước)`}
                                    className="w-full px-1 py-1 border border-blue-200 rounded-lg text-xs text-center font-semibold tabular-nums bg-blue-50/40 focus:bg-white focus:border-blue-500 text-slate-800 outline-none"
                                  />
                                );
                              })()}
                            </td>

                            {/* Start Date */}
                            <td 
                              style={{ 
                                width: `${getColWidth("startDate")}px`, 
                                minWidth: `${getColWidth("startDate")}px`, 
                                maxWidth: `${getColWidth("startDate")}px`,
                                left: isColFrozen("startDate") ? `${getColLeftOffset("startDate")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("startDate") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("startDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {(() => {
                                const d = getResolvedTaskDates(tempPlan, idx);
                                const wk = getWeekendDayLabel(d.startDate);
                                return d.isAuto ? (
                                  <span
                                    className={`text-[11px] px-1.5 py-1 ${wk ? "font-bold text-red-700" : isPhase ? "font-semibold text-blue-900" : "font-semibold text-slate-700"}`}
                                    title={wk ? `Rơi vào ${wk} — Tự động lấy thời gian bắt đầu nhỏ nhất (Min) từ các công việc con` : "Tự động lấy thời gian bắt đầu nhỏ nhất (Min) từ các công việc con"}
                                  >
                                    {formatDate(d.startDate) || '—'}
                                  </span>
                                ) : (
                                  <input type="date" value={d.startDate}
                                    onChange={(e) => handleTempTaskChange(idx, "startDate", e.target.value)}
                                    title={wk ? `Rơi vào ${wk}` : undefined}
                                    className={`w-full px-1.5 py-1 border border-slate-200 rounded-lg text-xs bg-white outline-none ${wk ? "text-red-700 font-bold" : "text-slate-700"}`}
                                  />
                                );
                              })()}
                            </td>

                            {/* End Date */}
                            <td 
                              style={{ 
                                width: `${getColWidth("endDate")}px`, 
                                minWidth: `${getColWidth("endDate")}px`, 
                                maxWidth: `${getColWidth("endDate")}px`,
                                left: isColFrozen("endDate") ? `${getColLeftOffset("endDate")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("endDate") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("endDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {(() => {
                                const d = getResolvedTaskDates(tempPlan, idx);
                                const wk = getWeekendDayLabel(d.endDate);
                                return d.isAuto ? (
                                  <span
                                    className={`text-[11px] px-1.5 py-1 ${wk ? "font-bold text-red-700" : isPhase ? "font-semibold text-blue-900" : "font-semibold text-slate-700"}`}
                                    title={wk ? `Rơi vào ${wk} — Tự động lấy thời gian kết thúc lớn nhất (Max) từ các công việc con` : "Tự động lấy thời gian kết thúc lớn nhất (Max) từ các công việc con"}
                                  >
                                    {formatDate(d.endDate) || '—'}
                                  </span>
                                ) : (
                                  <input type="date" value={d.endDate}
                                    onChange={(e) => handleTempTaskChange(idx, "endDate", e.target.value)}
                                    title={wk ? `Rơi vào ${wk}` : undefined}
                                    className={`w-full px-1.5 py-1 border border-slate-200 rounded-lg text-xs bg-white outline-none ${wk ? "text-red-700 font-bold" : "text-slate-700"}`}
                                  />
                                );
                              })()}
                            </td>

                            {/* Actual Start Date */}
                            <td 
                              style={{ 
                                width: `${getColWidth("actualStartDate")}px`, 
                                minWidth: `${getColWidth("actualStartDate")}px`, 
                                maxWidth: `${getColWidth("actualStartDate")}px`,
                                left: isColFrozen("actualStartDate") ? `${getColLeftOffset("actualStartDate")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("actualStartDate") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("actualStartDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {(() => {
                                const d = getResolvedTaskDates(tempPlan, idx);
                                const wk = getWeekendDayLabel(d.actualStartDate);
                                return d.isAuto ? (
                                  <span
                                    className={`text-[11px] px-1.5 ${wk ? "text-red-700 font-bold" : "text-slate-600 font-medium"}`}
                                    title={wk ? `Rơi vào ${wk} — Tự động lấy ngày bắt đầu thực tế sớm nhất (Min) từ các công việc con` : "Tự động lấy ngày bắt đầu thực tế sớm nhất (Min) từ các công việc con"}
                                  >
                                    {formatDate(d.actualStartDate) || '—'}
                                  </span>
                                ) : (
                                  <input type="date" value={d.actualStartDate}
                                    onChange={(e) => handleTempTaskChange(idx, "actualStartDate", e.target.value)}
                                    title={wk ? `Rơi vào ${wk}` : undefined}
                                    className={`w-full px-1.5 py-1 border border-slate-200 rounded-lg text-xs bg-white outline-none ${wk ? "text-red-700 font-bold" : "text-slate-700"}`}
                                  />
                                );
                              })()}
                            </td>

                            {/* Actual End Date */}
                            <td 
                              style={{ 
                                width: `${getColWidth("actualEndDate")}px`, 
                                minWidth: `${getColWidth("actualEndDate")}px`, 
                                maxWidth: `${getColWidth("actualEndDate")}px`, 
                                left: isColFrozen("actualEndDate") ? `${getColLeftOffset("actualEndDate")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("actualEndDate") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("actualEndDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {(() => {
                                const d = getResolvedTaskDates(tempPlan, idx);
                                const wk = getWeekendDayLabel(d.actualEndDate);
                                return d.isAuto ? (
                                  <span
                                    className={`text-[11px] px-1.5 py-1 font-bold ${wk ? "text-red-700" : "text-emerald-600"}`}
                                    title={wk ? `Rơi vào ${wk} — Tự động lấy ngày kết thúc thực tế lớn nhất (Max) khi toàn bộ công việc con hoàn thành` : "Tự động lấy ngày kết thúc thực tế lớn nhất (Max) khi toàn bộ công việc con hoàn thành"}
                                  >
                                    {d.actualEndDate ? formatDate(d.actualEndDate) : '—'}
                                  </span>
                                ) : (
                                  <input type="date" value={d.actualEndDate}
                                    onChange={(e) => handleTempTaskChange(idx, "actualEndDate", e.target.value)}
                                    title={wk ? `Rơi vào ${wk}` : undefined}
                                    className={`w-full px-1.5 py-1 border border-slate-200 rounded-lg text-xs bg-white outline-none ${wk ? "text-red-700 font-bold" : "text-slate-700"}`}
                                  />
                                );
                              })()}
                            </td>

                            {/* Assignee - multi select from staff */}
                            <td 
                              style={{ 
                                width: `${getColWidth("assignees")}px`, 
                                minWidth: `${getColWidth("assignees")}px`, 
                                maxWidth: `${getColWidth("assignees")}px`, 
                                left: isColFrozen("assignees") ? `${getColLeftOffset("assignees")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("assignees") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("assignees") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {isPhase ? (
                                <div className="text-[10px] text-blue-600 font-medium px-1 flex flex-wrap gap-1 items-center justify-center">
                                  {(() => {
                                    const { assignees } = getPhaseStats(tempPlan, idx);
                                    return assignees.length > 0
                                      ? assignees.map(n => <span key={n} className="px-1.5 py-0.5 bg-blue-50 border border-blue-200 text-blue-700 rounded-full text-[9px] font-semibold">{n}</span>)
                                      : <span className="text-slate-400 italic">Tự động từ tasks</span>;
                                  })()}
                                </div>
                              ) : (
                                <div className="w-full min-w-[150px]">
                                  <StaffSearchSelect
                                    mode="multiple"
                                    size="sm"
                                    staffList={staffList}
                                    value={task.assignee || ''}
                                    outputFormat="string"
                                    onChange={(val) => handleTempTaskChange(idx, 'assignee', val as string)}
                                    placeholder="Chọn nhân sự..."
                                  />
                                </div>
                              )}
                            </td>

                            {/* Progress % */}
                            <td 
                              style={{ 
                                width: `${getColWidth("progress")}px`, 
                                minWidth: `${getColWidth("progress")}px`, 
                                maxWidth: `${getColWidth("progress")}px`, 
                                left: isColFrozen("progress") ? `${getColLeftOffset("progress")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("progress") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("progress") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {(() => {
                                const resolved = getResolvedTaskProgress(tempPlan, idx);
                                if (resolved.isAuto) {
                                  return (
                                    <div className="flex items-center justify-center gap-1" title={isPhase ? "Tự động tính từ % các Main tasks" : "Tự động tính từ % các Sub tasks"}>
                                      <span className="w-12 px-1 py-1.5 text-xs bg-slate-50 border border-slate-100 rounded-lg font-bold text-right text-blue-700 block">
                                        {resolved.progress}
                                      </span>
                                      <span className="text-[10px] font-bold text-slate-450">%</span>
                                    </div>
                                  );
                                }
                                return (
                                  <div className="inline-flex items-center justify-center gap-0.5 bg-slate-50 hover:bg-white border border-slate-200 hover:border-blue-400 rounded-md px-1.5 py-0.5 transition focus-within:ring-1 focus-within:ring-blue-500 focus-within:border-blue-500 focus-within:bg-white shadow-2xs">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={task.progress}
                                      onChange={(e) => handleTempTaskChange(idx, "progress", e.target.value)}
                                      className="w-10 text-right font-extrabold text-slate-800 text-xs bg-transparent outline-none p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    />
                                    <span className="text-[10px] font-bold text-slate-400 select-none shrink-0">%</span>
                                  </div>
                                );
                              })()}
                            </td>

                            {/* Status */}
                            <td 
                              style={{ 
                                width: `${getColWidth("status")}px`, 
                                minWidth: `${getColWidth("status")}px`, 
                                maxWidth: `${getColWidth("status")}px`, 
                                left: isColFrozen("status") ? `${getColLeftOffset("status")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap text-center ${
                                isColFrozen("status") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("status") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <select
                                value={task.status}
                                onChange={(e) => handleTempTaskChange(idx, "status", e.target.value)}
                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white font-bold outline-none text-slate-700"
                              >
                                <option value="Todo">Chưa thực hiện</option>
                                <option value="In Progress">Đang thực hiện</option>
                                <option value="Completed">Hoàn thành</option>
                              </select>
                            </td>

                            {/* Notes */}
                            <td 
                              style={{ 
                                width: `${getColWidth("notes")}px`, 
                                minWidth: `${getColWidth("notes")}px`, 
                                maxWidth: `${getColWidth("notes")}px`, 
                                left: isColFrozen("notes") ? `${getColLeftOffset("notes")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 whitespace-nowrap ${
                                isColFrozen("notes") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("notes") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <input
                                type="text"
                                value={task.notes || ""}
                                onChange={(e) => handleTempTaskChange(idx, "notes", e.target.value)}
                                className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white text-slate-700 outline-none"
                                placeholder="Ghi chú..."
                              />
                            </td>

                            {/* Delete Button */}
                            <td 
                              style={{ 
                                width: `${getColWidth("actions")}px`, 
                                minWidth: `${getColWidth("actions")}px`, 
                                maxWidth: `${getColWidth("actions")}px`, 
                                left: isColFrozen("actions") ? `${getColLeftOffset("actions")}px` : undefined 
                              }}
                              className={`p-1 border-b border-r border-slate-200 text-center whitespace-nowrap ${
                                isColFrozen("actions") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("actions") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => handleRemoveTempTask(idx)}
                                className="p-1 text-slate-455 hover:text-red-500 hover:bg-red-50 rounded transition cursor-pointer mx-auto block"
                                title="Xóa dòng này"
                              >
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )
                  ) : (
                    // READ ONLY VIEW
                    currentPlanTasks.length === 0 ? (
                      <tr>
                        <td colSpan={13} className="py-12 text-center text-slate-400 font-medium italic whitespace-nowrap">
                          Chưa có công việc nào được thiết lập. Hãy bấm &quot;+ Task&quot; hoặc &quot;Nhập&quot; để bắt đầu.
                        </td>
                      </tr>
                    ) : (
                      currentPlanTasks.map((task, idx) => {
                        const level = resolveTaskLevel(task);
                        const isPhase = level === 'Phase';
                        const isMain = level === 'Main task';
                        const isSub = level === 'Sub task';
                        const isChild = level === 'Child task';
                        const rowKey = task.id || String(idx);
                        const isSelected = selectedTaskIds.has(rowKey) || selectedTaskId === rowKey;
                        const highlightPreset = task.highlightColor
                          ? ROW_HIGHLIGHT_COLORS.find((c) => c.id === task.highlightColor)
                          : undefined;

                        let rowBg = "bg-white hover:bg-slate-50/70 text-slate-700";
                        let stickyBg = "bg-white group-hover:bg-slate-50/70";

                        if (isMoveMode && moveModeOverIdx === idx && moveModeDragIdx !== idx) {
                          rowBg = "border-t-2 border-t-indigo-600 bg-indigo-100/80 shadow-xs";
                          stickyBg = "bg-indigo-100/80";
                        } else if (isMoveMode && moveModeDragIdx === idx) {
                          rowBg = "opacity-40 bg-indigo-50/50";
                          stickyBg = "bg-indigo-50/50";
                        } else if (highlightPreset) {
                          const levelText = isPhase
                            ? "font-black text-blue-950"
                            : isMain
                              ? "font-bold text-slate-900"
                              : "text-slate-800";
                          rowBg = `${highlightPreset.rowBg} ${levelText}${isSelected ? " ring-2 ring-inset ring-blue-500/80" : ""}`;
                          stickyBg = highlightPreset.stickyBg;
                        } else if (isSelected) {
                          if (isPhase) {
                            rowBg = "bg-[#93C5FD] font-black text-blue-950 shadow-sm ring-2 ring-inset ring-blue-600";
                            stickyBg = "bg-[#93C5FD]";
                          } else {
                            rowBg = "bg-blue-50/90 font-medium text-slate-900 hover:bg-blue-100/70 shadow-sm ring-2 ring-inset ring-blue-400";
                            stickyBg = "bg-blue-50 group-hover:bg-blue-100/70";
                          }
                        } else if (isPhase) {
                          rowBg = "bg-[#BFDBFE] font-black text-blue-950 animate-fade-in";
                          stickyBg = "bg-[#BFDBFE]";
                        } else if (isMain) {
                          rowBg = "bg-[#E2EAF4] font-bold text-slate-900 hover:bg-[#D7E3F1]";
                          stickyBg = "bg-[#E2EAF4] group-hover:bg-[#D7E3F1]";
                        }

                        return (
                          <tr 
                            key={task.id || idx} 
                            onClick={(e) => handleSelectPlanRow(e, rowKey, idx, currentPlanTasks)}
                            onDoubleClick={(e) => {
                              const target = e.target as HTMLElement | null;
                              if (target?.closest("input, select, textarea, button, a")) return;
                              handleOpenTaskDetailModal(task, idx);
                            }}
                            onDragOver={(e) => isMoveMode && handleMoveModeDragOver(e, idx)}
                            onDrop={(e) => isMoveMode && handleMoveModeDrop(idx)}
                            className={`border-b border-slate-200 transition group cursor-pointer ${rowBg}`}
                            title="Nhấp để chọn hàng (giữ Ctrl/Shift để chọn nhiều hàng) - Nhấp đúp để mở form chi tiết công việc"
                          >
                            {/* Cột Hàng (1, 2, 3...) */}
                            {isMoveMode ? (
                              <td 
                                style={{ 
                                  width: `${getColWidth("row")}px`, 
                                  minWidth: `${getColWidth("row")}px`, 
                                  maxWidth: `${getColWidth("row")}px`, 
                                  left: isColFrozen("row") ? `${getColLeftOffset("row")}px` : undefined 
                                }}
                                className={`py-0.5 px-1 text-center border-b border-r border-slate-200 whitespace-nowrap select-none ${
                                  isColFrozen("row") ? `sticky z-10 ${stickyBg}` : "bg-indigo-50/70"
                                } ${
                                  isLastFrozenCol("row") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                                }`}
                              >
                                <div className="inline-flex items-center justify-center gap-0.5">
                                  <MoveRowInput
                                    rowIndex={idx}
                                    totalRows={currentPlanTasks.length}
                                    onMoveToRow={handleMovePlanRowToPosition}
                                  />
                                  <div className="flex flex-col">
                                    <button
                                      type="button"
                                      disabled={idx === 0}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        handleMovePlanRow(idx, idx - 1);
                                      }}
                                      className="p-1 hover:bg-indigo-200 active:bg-indigo-300 text-indigo-700 rounded disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed leading-none transition"
                                      title="Chuyển lên 1 hàng"
                                    >
                                      <ArrowUp size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={idx === currentPlanTasks.length - 1}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        handleMovePlanRow(idx, idx + 1);
                                      }}
                                      className="p-1 hover:bg-indigo-200 active:bg-indigo-300 text-indigo-700 rounded disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed leading-none transition"
                                      title="Chuyển xuống 1 hàng"
                                    >
                                      <ArrowDown size={11} />
                                    </button>
                                  </div>
                                </div>
                              </td>
                            ) : (
                              <td 
                                style={{ 
                                  width: `${getColWidth("row")}px`, 
                                  minWidth: `${getColWidth("row")}px`, 
                                  maxWidth: `${getColWidth("row")}px`, 
                                  left: isColFrozen("row") ? `${getColLeftOffset("row")}px` : undefined 
                                }}
                                className={`py-1 px-2 text-center font-mono font-bold text-slate-500 border-b border-r border-slate-200 whitespace-nowrap text-xs ${
                                  isColFrozen("row") ? `sticky z-10 ${stickyBg}` : (highlightPreset ? "" : "bg-slate-50/40")
                                } ${
                                  isLastFrozenCol("row") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                                }`}
                              >
                                {idx + 1}
                              </td>
                            )}

                            {/* Cột No (1, 1.1, 1.1.1...) */}
                            <td 
                              style={{ 
                                width: `${getColWidth("no")}px`, 
                                minWidth: `${getColWidth("no")}px`, 
                                maxWidth: `${getColWidth("no")}px`, 
                                left: isColFrozen("no") ? `${getColLeftOffset("no")}px` : undefined 
                              }}
                              className={`py-1 px-2 text-center font-mono font-bold text-slate-700 border-b border-r border-slate-200 whitespace-nowrap ${
                                isColFrozen("no") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("no") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {isMoveMode ? (
                                <div 
                                  draggable={true}
                                  onDragStart={(e) => {
                                    e.dataTransfer.effectAllowed = "move";
                                    e.dataTransfer.setData("text/plain", `${idx}`);
                                    handleMoveModeDragStart(idx);
                                  }}
                                  onDragEnd={handleMoveModeDragEnd}
                                  className="flex items-center justify-center gap-1 cursor-grab active:cursor-grabbing text-indigo-700 font-bold select-none px-1 py-0.5 rounded hover:bg-indigo-100 active:bg-indigo-200 transition"
                                  title="Giữ chuột vào đây để kéo hàng đến vị trí mong muốn"
                                >
                                  <GripVertical size={14} className="text-indigo-500 shrink-0" />
                                  <span>{task.taskIndex}</span>
                                </div>
                              ) : (
                                <span>{task.taskIndex}</span>
                              )}
                            </td>

                            {/* Công việc */}
                            <td 
                              style={{ 
                                width: `${getColWidth("name")}px`, 
                                minWidth: `${getColWidth("name")}px`, 
                                maxWidth: `${getColWidth("name")}px`, 
                                left: isColFrozen("name") ? `${getColLeftOffset("name")}px` : undefined 
                              }}
                              className={`py-1 px-3 border-b border-r border-slate-200 whitespace-nowrap ${
                                isColFrozen("name") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("name") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {isPhase ? (
                                <input
                                  type="text"
                                  defaultValue={task.title || ""}
                                  key={`${task.id || idx}-title-${task.title || ''}`}
                                  onBlur={(e) => handleInlineTaskTitleBlur(task, idx, e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                  }}
                                  placeholder="Nhập tên giai đoạn (Phase)..."
                                  className="w-full px-1.5 py-0.5 text-slate-900 text-xs font-extrabold uppercase tracking-wide bg-transparent hover:bg-blue-100/60 focus:bg-white focus:ring-1 focus:ring-blue-400 border border-transparent focus:border-blue-400 rounded outline-none transition placeholder:text-slate-400 placeholder:normal-case placeholder:font-normal truncate focus:overflow-visible"
                                  title={task.title || "Bấm để đổi tên Phase"}
                                />
                              ) : isMain ? (
                                <div className="pl-3 pr-1">
                                  <input
                                    type="text"
                                    defaultValue={task.title || ""}
                                    key={`${task.id || idx}-title-${task.title || ''}`}
                                    onBlur={(e) => handleInlineTaskTitleBlur(task, idx, e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                    }}
                                    placeholder="Nhập tên công việc chính..."
                                    className="w-full px-1.5 py-0.5 font-bold text-slate-800 text-xs bg-transparent hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-400 border border-transparent focus:border-blue-400 rounded outline-none transition placeholder:text-slate-400 placeholder:font-normal truncate focus:overflow-visible"
                                    title={task.title || "Bấm để đổi tên công việc chính"}
                                  />
                                </div>
                              ) : isChild ? (
                                <div className="pl-11 flex items-center gap-1.5 text-slate-650 font-medium text-xs whitespace-nowrap">
                                  <span className="text-emerald-500 font-mono shrink-0 font-bold">↳↳</span>
                                  <input
                                    type="text"
                                    defaultValue={task.title || ""}
                                    key={`${task.id || idx}-title-${task.title || ''}`}
                                    onBlur={(e) => handleInlineTaskTitleBlur(task, idx, e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                    }}
                                    placeholder="Nhập tên mục con (cấp 4)..."
                                    className="w-full px-1.5 py-0.5 text-slate-650 text-xs bg-transparent hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-emerald-400 border border-transparent focus:border-emerald-400 rounded outline-none transition placeholder:text-slate-400 placeholder:font-normal truncate focus:overflow-visible"
                                    title={task.title || "Bấm để đổi tên mục con"}
                                  />
                                </div>
                              ) : (
                                <div className="pl-7 flex items-center gap-1.5 text-slate-650 font-medium text-xs whitespace-nowrap">
                                  <span className="text-slate-400 font-mono shrink-0">↳</span>
                                  <input
                                    type="text"
                                    defaultValue={task.title || ""}
                                    key={`${task.id || idx}-title-${task.title || ''}`}
                                    onBlur={(e) => handleInlineTaskTitleBlur(task, idx, e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                                    }}
                                    placeholder="Nhập tên công việc con..."
                                    className="w-full px-1.5 py-0.5 text-slate-700 text-xs bg-transparent hover:bg-slate-100/60 focus:bg-white focus:ring-1 focus:ring-blue-400 border border-transparent focus:border-blue-400 rounded outline-none transition placeholder:text-slate-400 placeholder:font-normal truncate focus:overflow-visible"
                                    title={task.title || "Bấm để đổi tên công việc con"}
                                  />
                                </div>
                              )}
                            </td>

                            {/* Duration, Start Date, End Date, Actual Start Date, Actual End Date (auto min/max for parent tasks) */}
                            {(() => {
                              const resolvedDates = getResolvedTaskDates(currentPlanTasks, idx);
                              const durationDays = computeDurationDays(resolvedDates.startDate, resolvedDates.endDate);
                              return (
                                <>
                                  {/* Số ngày */}
                                  <td 
                                    style={{ 
                                      width: `${getColWidth("duration")}px`, 
                                      minWidth: `${getColWidth("duration")}px`, 
                                      maxWidth: `${getColWidth("duration")}px`, 
                                      left: isColFrozen("duration") ? `${getColLeftOffset("duration")}px` : undefined 
                                    }}
                                    className={`py-1 px-1 border-b border-r border-slate-200 text-slate-700 font-medium text-center whitespace-nowrap ${
                                      isColFrozen("duration") ? `sticky z-10 ${stickyBg}` : ""
                                    } ${
                                      isLastFrozenCol("duration") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                                    }`}
                                  >
                                    {resolvedDates.isAuto || planScheduleMode === "dates" ? (
                                      <span
                                        className={`text-xs tabular-nums ${
                                          resolvedDates.isAuto
                                            ? isPhase
                                              ? "font-bold text-blue-900"
                                              : "font-semibold text-slate-800"
                                            : "font-medium text-slate-700"
                                        }`}
                                        title={
                                          durationDays
                                            ? `${durationDays} ${planIncludeWeekends ? "ngày lịch (gồm T7/CN)" : "ngày làm việc (trừ T7/CN)"} (${formatDate(resolvedDates.startDate)} → ${formatDate(resolvedDates.endDate)})`
                                            : "Tự động tính từ Bắt đầu & Kết thúc kế hoạch"
                                        }
                                      >
                                        {durationDays !== null ? durationDays : "—"}
                                      </span>
                                    ) : (
                                      <InlineDurationCell
                                        value={durationDays}
                                        onChange={(val) => handleDurationDaysChange(idx, val, false)}
                                        title={`Chế độ Theo số ngày (${planIncludeWeekends ? "gồm T7/CN" : "trừ T7/CN"}) — nhập số ngày để tự nhảy Kết thúc kế hoạch (trống Bắt đầu sẽ lấy Kết thúc của task trước)`}
                                        className="w-full px-1 py-0.5 text-center text-xs font-semibold tabular-nums text-slate-800 bg-blue-50/40 hover:bg-blue-50 focus:bg-white focus:ring-1 focus:ring-blue-500 border border-blue-200/70 focus:border-blue-500 rounded outline-none transition"
                                      />
                                    )}
                                  </td>

                                  {/* Start Date */}
                                  <td 
                                    style={{ 
                                      width: `${getColWidth("startDate")}px`, 
                                      minWidth: `${getColWidth("startDate")}px`, 
                                      maxWidth: `${getColWidth("startDate")}px`, 
                                      left: isColFrozen("startDate") ? `${getColLeftOffset("startDate")}px` : undefined 
                                    }}
                                    className={`py-1 px-1.5 border-b border-r border-slate-200 text-slate-650 font-medium text-center whitespace-nowrap ${
                                      isColFrozen("startDate") ? `sticky z-10 ${stickyBg}` : ""
                                    } ${
                                      isLastFrozenCol("startDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                                    }`}
                                  >
                                    {resolvedDates.isAuto ? (() => {
                                      const wk = getWeekendDayLabel(resolvedDates.startDate);
                                      return (
                                        <span
                                          className={`text-xs ${wk ? "font-bold text-red-700" : isPhase ? "font-bold text-blue-900" : "font-semibold text-slate-800"}`}
                                          title={wk ? `Rơi vào ${wk} — Tự động lấy thời gian bắt đầu nhỏ nhất (Min) từ các công việc con` : "Tự động lấy thời gian bắt đầu nhỏ nhất (Min) từ các công việc con"}
                                        >
                                          {formatDate(resolvedDates.startDate) || '—'}
                                        </span>
                                      );
                                    })() : (
                                      <InlineDateCell
                                        value={resolvedDates.startDate}
                                        onChange={(val) => handleInlineTaskFieldChange(idx, "startDate", val)}
                                      />
                                    )}
                                  </td>

                                  {/* End Date */}
                                  <td 
                                    style={{ 
                                      width: `${getColWidth("endDate")}px`, 
                                      minWidth: `${getColWidth("endDate")}px`, 
                                      maxWidth: `${getColWidth("endDate")}px`, 
                                      left: isColFrozen("endDate") ? `${getColLeftOffset("endDate")}px` : undefined 
                                    }}
                                    className={`py-1 px-1.5 border-b border-r border-slate-200 text-slate-650 font-medium text-center whitespace-nowrap ${
                                      isColFrozen("endDate") ? `sticky z-10 ${stickyBg}` : ""
                                    } ${
                                      isLastFrozenCol("endDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                                    }`}
                                  >
                                    {resolvedDates.isAuto ? (() => {
                                      const wk = getWeekendDayLabel(resolvedDates.endDate);
                                      return (
                                        <span
                                          className={`text-xs ${wk ? "font-bold text-red-700" : isPhase ? "font-bold text-blue-900" : "font-semibold text-slate-800"}`}
                                          title={wk ? `Rơi vào ${wk} — Tự động lấy thời gian kết thúc lớn nhất (Max) từ các công việc con` : "Tự động lấy thời gian kết thúc lớn nhất (Max) từ các công việc con"}
                                        >
                                          {formatDate(resolvedDates.endDate) || '—'}
                                        </span>
                                      );
                                    })() : (
                                      <InlineDateCell
                                        value={resolvedDates.endDate}
                                        onChange={(val) => handleInlineTaskFieldChange(idx, "endDate", val)}
                                      />
                                    )}
                                  </td>

                                  {/* Actual Start Date */}
                                  <td 
                                    style={{ 
                                      width: `${getColWidth("actualStartDate")}px`, 
                                      minWidth: `${getColWidth("actualStartDate")}px`, 
                                      maxWidth: `${getColWidth("actualStartDate")}px`, 
                                      left: isColFrozen("actualStartDate") ? `${getColLeftOffset("actualStartDate")}px` : undefined 
                                    }}
                                    className={`py-1 px-1.5 border-b border-r border-slate-200 text-slate-650 font-medium text-center whitespace-nowrap ${
                                      isColFrozen("actualStartDate") ? `sticky z-10 ${stickyBg}` : ""
                                    } ${
                                      isLastFrozenCol("actualStartDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                                    }`}
                                  >
                                    {resolvedDates.isAuto ? (() => {
                                      const wk = getWeekendDayLabel(resolvedDates.actualStartDate);
                                      return (
                                        <span
                                          className={
                                            resolvedDates.actualStartDate
                                              ? wk
                                                ? "text-red-700 font-bold text-xs"
                                                : "text-slate-700 font-medium text-xs"
                                              : "text-slate-400 text-xs"
                                          }
                                          title={wk ? `Rơi vào ${wk} — Tự động lấy ngày bắt đầu thực tế sớm nhất (Min) từ các công việc con` : "Tự động lấy ngày bắt đầu thực tế sớm nhất (Min) từ các công việc con"}
                                        >
                                          {formatDate(resolvedDates.actualStartDate) || '—'}
                                        </span>
                                      );
                                    })() : (
                                      <InlineDateCell
                                        value={resolvedDates.actualStartDate}
                                        onChange={(val) => handleInlineTaskFieldChange(idx, "actualStartDate", val)}
                                      />
                                    )}
                                  </td>

                                  {/* Actual End Date - parent: latest when ALL descendant tasks done */}
                                  <td 
                                    style={{ 
                                      width: `${getColWidth("actualEndDate")}px`, 
                                      minWidth: `${getColWidth("actualEndDate")}px`, 
                                      maxWidth: `${getColWidth("actualEndDate")}px`, 
                                      left: isColFrozen("actualEndDate") ? `${getColLeftOffset("actualEndDate")}px` : undefined 
                                    }}
                                    className={`py-1 px-1.5 border-b border-r border-slate-200 text-slate-650 font-medium text-center whitespace-nowrap ${
                                      isColFrozen("actualEndDate") ? `sticky z-10 ${stickyBg}` : ""
                                    } ${
                                      isLastFrozenCol("actualEndDate") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                                    }`}
                                  >
                                    {resolvedDates.isAuto ? (
                                      resolvedDates.actualEndDate ? (() => {
                                        const wk = getWeekendDayLabel(resolvedDates.actualEndDate);
                                        return (
                                          <span
                                            className={`font-bold text-xs ${wk ? "text-red-700" : "text-emerald-700"}`}
                                            title={wk ? `Rơi vào ${wk} — Tự động lấy ngày kết thúc thực tế lớn nhất (Max) khi toàn bộ công việc con hoàn thành` : "Tự động lấy ngày kết thúc thực tế lớn nhất (Max) khi toàn bộ công việc con hoàn thành"}
                                          >
                                            {formatDate(resolvedDates.actualEndDate)}
                                          </span>
                                        );
                                      })() : (
                                        <span className="text-slate-400 text-xs">—</span>
                                      )
                                    ) : (
                                      <InlineDateCell
                                        value={resolvedDates.actualEndDate}
                                        onChange={(val) => handleInlineTaskFieldChange(idx, "actualEndDate", val)}
                                      />
                                    )}
                                  </td>
                                </>
                              );
                            })()}

                            {/* Assignee - inline click-to-edit via StaffSearchSelect */}
                            <td 
                              style={{ 
                                width: `${getColWidth("assignees")}px`, 
                                minWidth: `${getColWidth("assignees")}px`, 
                                maxWidth: `${getColWidth("assignees")}px`, 
                                left: isColFrozen("assignees") ? `${getColLeftOffset("assignees")}px` : undefined 
                              }}
                              className={`py-0.5 px-1.5 border-b border-r border-slate-200 text-center whitespace-nowrap ${
                                isColFrozen("assignees") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("assignees") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {isPhase ? (() => {
                                const { assignees } = getPhaseStats(currentPlanTasks, idx);
                                return assignees.length > 0 ? (
                                  <div className="flex items-center justify-center">
                                    <span 
                                      className="inline-block max-w-[140px] truncate text-[11px] px-2 py-0.5 bg-blue-100/80 border border-blue-300 text-blue-900 rounded-full font-bold align-middle"
                                      title={assignees.join(', ')}
                                    >
                                      {assignees.join(', ')}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-slate-400 italic text-[10px]">Tự động từ tasks</span>
                                );
                              })() : (
                                <InlineStaffCell
                                  value={task.assignee}
                                  staffList={staffList}
                                  onChange={(val) => handleInlineTaskFieldChange(idx, "assignee", val)}
                                />
                              )}
                            </td>

                            {/* Progress */}
                            <td 
                              style={{ 
                                width: `${getColWidth("progress")}px`, 
                                minWidth: `${getColWidth("progress")}px`, 
                                maxWidth: `${getColWidth("progress")}px`, 
                                left: isColFrozen("progress") ? `${getColLeftOffset("progress")}px` : undefined 
                              }}
                              className={`py-0.5 px-1 border-b border-r border-slate-200 text-center whitespace-nowrap ${
                                isColFrozen("progress") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("progress") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {(() => {
                                const resolved = getResolvedTaskProgress(currentPlanTasks, idx);
                                if (resolved.isAuto) {
                                  return (
                                    <div className="flex items-center justify-center gap-0.5" title={isPhase ? "Tự động tính từ tỷ lệ % các Main tasks" : "Tự động tính từ tỷ lệ % các Sub tasks"}>
                                      <span className={`font-black text-xs ${isPhase ? 'text-blue-900' : 'text-slate-800'}`}>
                                        {resolved.progress}%
                                      </span>
                                      <span className="text-[10px] text-slate-400 font-semibold select-none">⚙</span>
                                    </div>
                                  );
                                }
                                return (
                                  <div className="inline-flex items-center justify-center gap-0.5 bg-slate-50 hover:bg-white border border-slate-200 hover:border-blue-400 rounded-md px-1.5 py-0.5 transition focus-within:ring-1 focus-within:ring-blue-500 focus-within:border-blue-500 focus-within:bg-white shadow-2xs">
                                    <input
                                      type="number"
                                      min={0}
                                      max={100}
                                      value={resolved.progress}
                                      onChange={(e) => {
                                        const val = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0));
                                        handleInlineTaskProgressChange(task, idx, val);
                                      }}
                                      className="w-10 text-right font-extrabold text-slate-800 text-xs bg-transparent outline-none p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      title="Bấm để đổi % hoàn thành"
                                    />
                                    <span className="text-[10px] font-bold text-slate-400 select-none shrink-0">%</span>
                                  </div>
                                );
                              })()}
                            </td>

                            {/* Status */}
                            <td 
                              style={{ 
                                width: `${getColWidth("status")}px`, 
                                minWidth: `${getColWidth("status")}px`, 
                                maxWidth: `${getColWidth("status")}px`, 
                                left: isColFrozen("status") ? `${getColLeftOffset("status")}px` : undefined 
                              }}
                              className={`py-0.5 px-1 border-b border-r border-slate-200 text-center whitespace-nowrap ${
                                isColFrozen("status") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("status") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              {isPhase ? (() => {
                                const s = getPhaseStats(currentPlanTasks, idx);
                                const isCompleted = s.progress === 100;
                                const isDoing = s.progress > 0 && s.progress < 100;
                                return (
                                  <span className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded tracking-wide whitespace-nowrap ${
                                    isCompleted 
                                      ? 'bg-[#2ecc71] text-white' 
                                      : isDoing 
                                      ? 'bg-[#e67e22] text-white' 
                                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                                  }`}>
                                    {isCompleted ? 'Hoàn thành' : isDoing ? 'Đang thực hiện' : 'Chưa thực hiện'}
                                  </span>
                                );
                              })() : (
                                <select
                                  value={task.status}
                                  onChange={(e) => handleInlineTaskStatusChange(task, idx, e.target.value as ProjectTask["status"])}
                                  className={`px-2 py-0.5 text-[10px] font-bold rounded tracking-wide border cursor-pointer outline-none transition ${
                                    task.status === 'Completed' 
                                      ? 'bg-[#2ecc71] text-white border-emerald-600' 
                                      : task.status === 'In Progress' 
                                      ? 'bg-[#e67e22] text-white border-amber-600' 
                                      : 'bg-slate-100 text-slate-700 border-slate-300'
                                  }`}
                                  title="Bấm để chọn trạng thái"
                                >
                                  <option value="Todo" className="bg-white text-slate-800">Chưa thực hiện</option>
                                  <option value="In Progress" className="bg-white text-slate-800">Đang thực hiện</option>
                                  <option value="Completed" className="bg-white text-slate-800">Hoàn thành</option>
                                </select>
                              )}
                            </td>

                            {/* Notes - Bấm để viết trực tiếp */}
                            <td 
                              style={{ 
                                width: `${getColWidth("notes")}px`, 
                                minWidth: `${getColWidth("notes")}px`, 
                                maxWidth: `${getColWidth("notes")}px`, 
                                left: isColFrozen("notes") ? `${getColLeftOffset("notes")}px` : undefined 
                              }}
                              className={`py-0.5 px-2 border-b border-r border-slate-200 whitespace-nowrap min-w-[140px] max-w-[200px] ${
                                isColFrozen("notes") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("notes") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <input
                                type="text"
                                defaultValue={task.notes || ""}
                                key={`${task.id || idx}-notes-${task.notes || ''}`}
                                onBlur={(e) => handleInlineTaskNotesBlur(task, idx, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    (e.target as HTMLInputElement).blur();
                                  }
                                }}
                                placeholder="Bấm để ghi chú..."
                                className="w-full px-1.5 py-0.5 text-xs text-slate-650 italic bg-transparent hover:bg-slate-50 focus:bg-white focus:not-italic focus:text-slate-800 focus:ring-1 focus:ring-blue-400 border border-transparent focus:border-blue-400 rounded outline-none transition truncate focus:overflow-visible"
                                title={task.notes ? task.notes : "Bấm vào đây để viết ghi chú"}
                              />
                            </td>

                            {/* Action column (Tạo yêu cầu & Xóa buttons) */}
                            <td 
                              style={{ 
                                width: `${getColWidth("actions")}px`, 
                                minWidth: `${getColWidth("actions")}px`, 
                                maxWidth: `${getColWidth("actions")}px`, 
                                left: isColFrozen("actions") ? `${getColLeftOffset("actions")}px` : undefined 
                              }}
                              className={`py-1 px-2 border-b border-r border-slate-200 text-center whitespace-nowrap ${
                                isColFrozen("actions") ? `sticky z-10 ${stickyBg}` : ""
                              } ${
                                isLastFrozenCol("actions") ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300" : ""
                              }`}
                            >
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleOpenTaskRequestModal(task)}
                                  className="flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:text-blue-700 px-1.5 py-1 hover:bg-blue-50 rounded transition cursor-pointer"
                                  title="Tạo yêu cầu công việc (Task Request) từ hạng mục này"
                                >
                                  <PlusCircle size={12} />
                                  <span>Tạo yêu cầu</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePlanTask(task, idx)}
                                  className="flex items-center gap-1 text-[11px] font-semibold text-red-500 hover:text-red-700 px-1.5 py-1 hover:bg-red-50 rounded transition cursor-pointer"
                                  title={isPhase ? "Xóa giai đoạn (Phase) này" : "Xóa công việc này"}
                                >
                                  <Trash2 size={12} />
                                  <span>Xóa</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {/* TAB 2: PROJECT DASHBOARD */}
        {activeTab === "dashboard" && (
          <ProjectDashboardTab
            project={project}
            onNavigateTab={setActiveTab}
          />
        )}

        {/* TAB 3: TRAO ĐỔI CÔNG VIỆC (CHAT) */}
        {activeTab === "timeline" && (() => {
          const currentUser = getCurrentUser();
          const currentEmail = (currentUser?.email || "").toLowerCase().trim();
          const currentName = currentUser?.name || currentUser?.email || project.manager || "Thành viên";
          const allMessages: ProjectChatMessage[] = project.chatMessages || [];
          const q = chatSearch.toLowerCase().trim();
          const displayedMessages = q
            ? allMessages.filter(
                (m) =>
                  (m.content || "").toLowerCase().includes(q) ||
                  (m.sender || "").toLowerCase().includes(q) ||
                  (m.taskRef || "").toLowerCase().includes(q)
              )
            : allMessages;

          const formatChatTime = (iso: string) => {
            const d = new Date(iso);
            if (isNaN(d.getTime())) return "";
            const pad = (n: number) => String(n).padStart(2, "0");
            return `${pad(d.getHours())}:${pad(d.getMinutes())} • ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
          };

          return (
            <div
              className={`bg-white overflow-hidden flex flex-col ${
                isChatFullscreen
                  ? "fixed inset-0 z-40 h-screen w-screen rounded-none border-0"
                  : "rounded-2xl border border-slate-200/70 shadow-sm h-[calc(100vh-204px)] min-h-[480px]"
              }`}
            >
              {/* Chat Header */}
              <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-slate-100 bg-white">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                    <MessageSquare size={18} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-800 text-base">Trao đổi công việc</h3>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200/70">
                        {allMessages.length} tin nhắn
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Kênh thảo luận trực tiếp giữa PM và đội ngũ triển khai cho dự án {project.code || project.name}.
                    </p>
                  </div>
                </div>

                {/* Search Chat & Fullscreen Toggle */}
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <div className="relative flex-1 sm:w-64">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={chatSearch}
                      onChange={(e) => setChatSearch(e.target.value)}
                      placeholder="Tìm kiếm trao đổi..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
                    />
                    {chatSearch && (
                      <button
                        type="button"
                        onClick={() => setChatSearch("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={toggleChatFullscreen}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer shrink-0 ${
                      isChatFullscreen
                        ? "bg-blue-600 text-white border-blue-600 hover:bg-blue-700"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-800"
                    }`}
                    title={isChatFullscreen ? "Thoát chế độ toàn màn hình (ESC)" : "Hiển thị toàn bộ màn hình"}
                  >
                    {isChatFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    <span className="hidden md:inline">{isChatFullscreen ? "Thu gọn" : "Toàn màn hình"}</span>
                  </button>
                </div>
              </div>

              {/* Chat Messages Area */}
              <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 bg-slate-50/70 space-y-4">
                {displayedMessages.length === 0 ? (
                  <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center text-slate-400">
                    <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/70 flex items-center justify-center mb-3 shadow-2xs">
                      <MessageCircle size={22} className="text-slate-300" />
                    </div>
                    <p className="text-sm font-semibold text-slate-500">
                      {allMessages.length === 0
                        ? "Chưa có nội dung trao đổi nào trong dự án này"
                        : "Không tìm thấy tin nhắn phù hợp"}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Nhập nội dung phía dưới và nhấn Enter để bắt đầu trao đổi cùng nhóm dự án.
                    </p>
                  </div>
                ) : (
                  displayedMessages.map((msg) => {
                    const isMine =
                      (currentEmail && msg.senderEmail && msg.senderEmail.toLowerCase().trim() === currentEmail) ||
                      (!msg.senderEmail && msg.sender === currentName);
                    const initial = (msg.sender || "U").trim().charAt(0).toUpperCase();

                    return (
                      <div
                        key={msg.id}
                        className={`flex items-end gap-2.5 group ${isMine ? "justify-end" : "justify-start"}`}
                      >
                        {!isMine && (
                          <div className="w-8 h-8 rounded-full bg-white border border-slate-200 flex items-center justify-center text-xs font-bold text-blue-700 shrink-0 shadow-2xs">
                            {initial}
                          </div>
                        )}

                        <div className={`max-w-[78%] sm:max-w-[68%] flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                          <div className={`flex items-center gap-2 mb-1 px-1 text-[11px] ${isMine ? "flex-row-reverse" : ""}`}>
                            <span className="font-bold text-slate-700">{msg.sender}</span>
                            {msg.senderRole && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600 text-[10px] font-semibold">
                                {msg.senderRole}
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400">{formatChatTime(msg.timestamp)}</span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {isMine && (
                              <button
                                type="button"
                                onClick={() => handleDeleteChatMessage(msg.id)}
                                className="opacity-0 group-hover:opacity-100 p-1 text-slate-300 hover:text-rose-500 hover:bg-rose-50 rounded-lg transition cursor-pointer"
                                title="Xóa tin nhắn"
                              >
                                <Trash2 size={12} />
                              </button>
                            )}

                            <div
                              className={`px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap break-words shadow-2xs ${
                                isMine
                                  ? "bg-blue-600 text-white rounded-br-sm"
                                  : "bg-white text-slate-800 border border-slate-200/80 rounded-bl-sm"
                              }`}
                            >
                              {msg.taskRef && (
                                <div
                                  className={`mb-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                    isMine
                                      ? "bg-blue-500/70 text-blue-50 border border-blue-400/50"
                                      : "bg-indigo-50 text-indigo-700 border border-indigo-200/60"
                                  }`}
                                >
                                  <Tag size={10} />
                                  <span>{msg.taskRef}</span>
                                </div>
                              )}
                              <div>{msg.content}</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input Bar */}
              <div className="shrink-0 p-4 bg-white border-t border-slate-200/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-slate-500">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      <span>Tài khoản đang trao đổi:</span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold border border-slate-200/70">
                        {currentName}
                      </span>
                    </span>

                    {currentPlanTasks.length > 0 && (
                      <select
                        value={chatTaskRef}
                        onChange={(e) => setChatTaskRef(e.target.value)}
                        className="max-w-[260px] px-2.5 py-1 text-[11px] border border-slate-200 rounded-lg bg-slate-50 text-slate-700 focus:outline-none focus:border-blue-400 cursor-pointer"
                        title="Gắn thẻ công việc đang trao đổi (tùy chọn)"
                      >
                        <option value="">— Gắn thẻ công việc (tùy chọn) —</option>
                        {currentPlanTasks
                          .filter((t) => t.title)
                          .slice(0, 100)
                          .map((t) => {
                            const label = `${t.taskIndex ? `[${t.taskIndex}] ` : ""}${t.title}`;
                            return (
                              <option key={t.id} value={label}>
                                {label.slice(0, 60)}
                              </option>
                            );
                          })}
                      </select>
                    )}
                  </div>

                  <span className="text-[10px] text-slate-400 hidden sm:inline">
                    Nhấn <b>Enter</b> để gửi nhanh, <b>Shift + Enter</b> để xuống dòng
                  </span>
                </div>

                <div className="flex items-end gap-2.5">
                  <textarea
                    rows={2}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendChatMessage();
                      }
                    }}
                    placeholder="Nhập nội dung trao đổi công việc..."
                    className="flex-1 px-3.5 py-2.5 text-xs border border-slate-200 rounded-xl bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none transition"
                  />
                  <button
                    type="button"
                    onClick={handleSendChatMessage}
                    disabled={chatSending || !chatInput.trim()}
                    className="h-[58px] px-5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-45 shadow-xs shrink-0"
                  >
                    {chatSending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                    <span>Gửi</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* TAB 4: DOCUMENT */}
        {activeTab === "document" && (() => {
          const projectFolderSegments = getProjectFolderSegments(project);
          const projectFolderDisplay = projectFolderSegments.join(" / ");
          const existingFolderUrl = project.documents.find((d) => d.folderUrl)?.folderUrl;
          const PURPOSE_SUGGESTIONS = [
            "Hợp đồng & Phụ lục",
            "Khảo sát yêu cầu",
            "Thiết kế giải pháp (HLD/LLD)",
            "Kế hoạch triển khai",
            "Biên bản họp",
            "Biên bản bàn giao / Nghiệm thu",
            "Tài liệu hướng dẫn vận hành"
          ];

          return (
            <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm p-6">
              {/* Hidden file input for Replace action */}
              <input
                ref={replaceDocInputRef}
                type="file"
                className="hidden"
                onChange={handleReplaceDocFileSelected}
              />

              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4 mb-5">
                <div>
                  <h3 className="font-bold text-slate-800 text-base">Thư viện Hồ sơ Tài liệu</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Nơi lưu trữ hợp đồng, thiết kế, biên bản bàn giao của dự án.
                  </p>
                  <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600">
                    <FolderOpen size={13} className="text-amber-500 shrink-0" />
                    <span className="font-semibold text-slate-500">Thư mục lưu trữ:</span>
                    <span className="font-mono font-semibold text-slate-700 truncate max-w-[420px]" title={projectFolderDisplay}>
                      {projectFolderDisplay}
                    </span>
                    {existingFolderUrl && (
                      <a
                        href={existingFolderUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ml-1 inline-flex items-center gap-0.5 text-blue-600 hover:text-blue-700 font-semibold"
                        title="Mở thư mục dự án trên Google Drive"
                      >
                        <ExternalLink size={11} />
                        <span>Mở Drive</span>
                      </a>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDocUploadError(null);
                    setIsDocFormOpen(!isDocFormOpen);
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-semibold transition cursor-pointer shrink-0 self-start sm:self-center shadow-xs"
                >
                  <Upload size={14} />
                  <span>Tải tài liệu lên</span>
                </button>
              </div>

              {/* Real Document Upload Form */}
              {isDocFormOpen && (
                <form
                  onSubmit={handleDocSubmit}
                  className="bg-slate-50/90 p-4 rounded-xl border border-blue-200/80 mb-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      <Upload size={14} className="text-blue-600" />
                      <span>Tải tài liệu lên thư mục dự án</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDocFormOpen(false);
                        setSelectedDocFile(null);
                        setDocUploadError(null);
                      }}
                      className="text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {docUploadError && (
                    <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{docUploadError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">
                        Chọn tệp tài liệu *
                      </label>
                      <input
                        ref={docFileInputRef}
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          setSelectedDocFile(f);
                          setDocUploadError(null);
                        }}
                        className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 bg-white border border-slate-200 rounded-lg p-1 cursor-pointer"
                      />
                      {selectedDocFile && (
                        <p className="mt-1.5 text-[11px] text-emerald-700 font-medium flex items-center gap-1.5">
                          <CheckCircle2 size={12} className="shrink-0" />
                          <span className="truncate">{selectedDocFile.name}</span>
                          <span className="text-slate-400">({formatFileSize(selectedDocFile.size)})</span>
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1.5">
                        Mục đích tài liệu *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="VD: Thiết kế kiến trúc giải pháp, Biên bản nghiệm thu..."
                        value={docForm.purpose}
                        onChange={(e) => setDocForm((prev) => ({ ...prev, purpose: e.target.value }))}
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {PURPOSE_SUGGESTIONS.map((item) => (
                          <button
                            key={item}
                            type="button"
                            onClick={() => setDocForm((prev) => ({ ...prev, purpose: item }))}
                            className="px-2 py-0.5 rounded-md text-[10px] bg-white border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 transition cursor-pointer"
                          >
                            {item}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/70">
                    <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <FolderOpen size={13} className="text-amber-500" />
                      <span>Tự động lưu vào: <strong className="text-slate-700">{projectFolderDisplay}</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={docUploading}
                        onClick={() => {
                          setIsDocFormOpen(false);
                          setSelectedDocFile(null);
                          setDocUploadError(null);
                        }}
                        className="px-3 py-1.5 border border-slate-200 rounded-lg text-slate-600 text-xs font-semibold hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                      >
                        Hủy
                      </button>
                      <button
                        type="submit"
                        disabled={docUploading || !selectedDocFile}
                        className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {docUploading ? (
                          <>
                            <Loader2 size={13} className="animate-spin" />
                            <span>Đang tải lên...</span>
                          </>
                        ) : (
                          <>
                            <Upload size={13} />
                            <span>Xác nhận tải lên</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Real Drag & Drop Upload Zone */}
              <div
                onClick={() => {
                  setIsDocFormOpen(true);
                  setTimeout(() => docFileInputRef.current?.click(), 50);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDocDragOver(true);
                }}
                onDragLeave={() => setDocDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDocDragOver(false);
                  const droppedFile = e.dataTransfer.files?.[0] || null;
                  if (droppedFile) {
                    handleSelectDocFile(droppedFile);
                  }
                }}
                className={`border-2 border-dashed p-5 rounded-2xl text-center mb-6 cursor-pointer transition ${
                  docDragOver
                    ? "border-blue-500 bg-blue-50/70"
                    : "border-slate-200 hover:border-blue-400 bg-slate-50/50 hover:bg-slate-50"
                }`}
              >
                <FileUp size={28} className={`mx-auto mb-1.5 ${docDragOver ? "text-blue-600" : "text-slate-400"}`} />
                <h4 className="font-bold text-slate-700 text-xs">
                  Kéo thả tệp vào đây hoặc bấm để chọn tệp tải lên
                </h4>
                <p className="text-[10px] text-slate-400 mt-1">
                  Hỗ trợ PDF, DOCX, XLSX, PPTX, ZIP, Hình ảnh... Tối đa 50MB • Lưu vào thư mục riêng của dự án.
                </p>
              </div>

              {/* Document Table matching exact requested columns: No | Tên tài liệu | Mục đích tài liệu | Ngày cập nhật | Thao tác */}
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold">
                      <th className="py-3 px-3 w-14 text-center border-r border-slate-200/80">No</th>
                      <th className="py-3 px-4 border-r border-slate-200/80">Tên tài liệu</th>
                      <th className="py-3 px-4 border-r border-slate-200/80">Mục đích tài liệu</th>
                      <th className="py-3 px-4 w-44 border-r border-slate-200/80 whitespace-nowrap">Ngày cập nhật</th>
                      <th className="py-3 px-4 w-44 text-center whitespace-nowrap">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 bg-white">
                    {project.documents.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400 text-xs italic">
                          Chưa có tài liệu nào tải lên dự án.
                        </td>
                      </tr>
                    ) : (
                      project.documents.map((doc, idx) => {
                        const isReplacing = replacingDocId === doc.id;
                        const isDeleting = deletingDocId === doc.id;
                        const isEditingPurpose = editingPurposeDocId === doc.id;
                        const displayPurpose = doc.purpose || getDefaultPurposeFromCategory(doc.category);

                        return (
                          <tr key={doc.id} className="hover:bg-slate-50/70 transition">
                            {/* No */}
                            <td className="py-3 px-3 text-center font-semibold text-slate-600 border-r border-slate-200/60">
                              {idx + 1}
                            </td>

                            {/* Tên tài liệu */}
                            <td className="py-3 px-4 border-r border-slate-200/60">
                              <div className="flex items-start gap-2.5">
                                <FileText size={16} className="text-blue-600 shrink-0 mt-0.5" />
                                <div className="min-w-0">
                                  {doc.url ? (
                                    <a
                                      href={doc.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="font-semibold text-slate-800 hover:text-blue-600 hover:underline break-all inline-flex items-center gap-1"
                                      title="Mở xem tài liệu"
                                    >
                                      <span>{doc.name}</span>
                                      <ExternalLink size={11} className="text-slate-400 shrink-0" />
                                    </a>
                                  ) : (
                                    <span className="font-semibold text-slate-800 break-all" title={doc.name}>
                                      {doc.name}
                                    </span>
                                  )}
                                  <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-2">
                                    {doc.size && <span className="font-mono">{doc.size}</span>}
                                    {doc.uploader && <span>• {doc.uploader}</span>}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Mục đích tài liệu */}
                            <td className="py-3 px-4 text-slate-700 border-r border-slate-200/60">
                              {isEditingPurpose ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingPurposeValue}
                                    onChange={(e) => setEditingPurposeValue(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") handleSaveDocPurpose(doc.id);
                                      if (e.key === "Escape") setEditingPurposeDocId(null);
                                    }}
                                    className="flex-1 px-2 py-1 border border-blue-400 rounded-md text-xs focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveDocPurpose(doc.id)}
                                    className="p-1 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                                    title="Lưu mục đích"
                                  >
                                    <Check size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingPurposeDocId(null)}
                                    className="p-1 text-slate-400 hover:bg-slate-100 rounded cursor-pointer"
                                    title="Hủy"
                                  >
                                    <X size={14} />
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center justify-between gap-2 group">
                                  <span>{displayPurpose}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingPurposeDocId(doc.id);
                                      setEditingPurposeValue(displayPurpose);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition cursor-pointer shrink-0"
                                    title="Chỉnh sửa mục đích tài liệu"
                                  >
                                    <Edit size={12} />
                                  </button>
                                </div>
                              )}
                            </td>

                            {/* Ngày cập nhật (thời gian upload) */}
                            <td className="py-3 px-4 text-slate-600 font-medium whitespace-nowrap border-r border-slate-200/60">
                              <div className="flex items-center gap-1.5">
                                <Clock size={12} className="text-slate-400 shrink-0" />
                                <span>{formatDocDateTime(doc.uploadedDate)}</span>
                              </div>
                            </td>

                            {/* Thao tác: Tải xuống / Thay thế / Xóa */}
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              <div className="inline-flex items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleDownloadDoc(doc)}
                                  disabled={isReplacing || isDeleting}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-[11px] transition cursor-pointer disabled:opacity-50"
                                  title="Tải xuống tài liệu"
                                >
                                  <Download size={12} />
                                  <span>Tải xuống</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleTriggerReplaceDoc(doc)}
                                  disabled={isReplacing || isDeleting}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 font-semibold text-[11px] transition cursor-pointer disabled:opacity-50"
                                  title="Tải tệp mới thay thế tệp hiện tại"
                                >
                                  {isReplacing ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <RefreshCw size={12} />
                                  )}
                                  <span>Thay thế</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDeleteDoc(doc)}
                                  disabled={isReplacing || isDeleting}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] transition cursor-pointer disabled:opacity-50"
                                  title="Xóa tài liệu"
                                >
                                  {isDeleting ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Trash2 size={12} />
                                  )}
                                  <span>Xóa</span>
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
            </div>
          );
        })()}

        {/* TAB 5: HỌP DỰ ÁN (MOM) */}
        {activeTab === "meetings" && (
          <ProjectMeetingsTab
            project={project}
            staffList={staffList}
            onSaveMeetings={handleSaveProjectMeetings}
          />
        )}

        {/* TAB 6: BÁO CÁO DỰ ÁN */}
        {activeTab === "report" && (
          <ProjectReportTab
            project={project}
            staffList={staffList}
            onSaveReportNotes={handleSaveProjectReportNotes}
          />
        )}

      </div>
      </div>

      {/* Task Modal Popup Dialog */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
              <h2 className="text-sm font-bold text-slate-800">Thêm công việc kế hoạch mới</h2>
              <button 
                onClick={() => setIsTaskModalOpen(false)} 
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleTaskSubmit} className="px-5 py-4 space-y-4">
              <div>
                <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">Tên công việc *</label>
                <input
                  type="text"
                  required
                  placeholder="VD: Cấu hình switch trung tâm, Vẽ sơ đồ..."
                  value={taskForm.title}
                  onChange={(e) => setTaskForm(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">Giai đoạn (Phase)</label>
                <select
                  value={taskForm.phase}
                  onChange={(e) => setTaskForm(prev => ({ ...prev, phase: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none"
                >
                  {currentPlanTasks.filter(t => t.isHeader).map(phase => (
                    <option key={phase.id} value={phase.phase}>{phase.phase}</option>
                  ))}
                  {currentPlanTasks.filter(t => t.isHeader).length === 0 && (
                    <option value="Phase 1: Chuẩn bị">Phase 1: Chuẩn bị</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">Người đảm nhận (chọn nhiều có tìm kiếm)</label>
                <StaffSearchSelect
                  mode="multiple"
                  outputFormat="array"
                  value={taskAssignees}
                  onChange={(val) => setTaskAssignees(Array.isArray(val) ? val : [val].filter(Boolean))}
                  staffList={staffList}
                  placeholder="-- Tìm kiếm và chọn người đảm nhận --"
                  colorClass="bg-blue-50 text-blue-700 border border-blue-200"
                  size="sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">Ngày bắt đầu *</label>
                  <input
                    type="date"
                    required
                    value={taskForm.startDate}
                    onChange={(e) => setTaskForm(prev => ({ ...prev, startDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">Ngày kết thúc *</label>
                  <input
                    type="date"
                    required
                    value={taskForm.endDate}
                    onChange={(e) => setTaskForm(prev => ({ ...prev, endDate: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-1">Trạng thái ban đầu</label>
                <select
                  value={taskForm.status}
                  onChange={(e) => setTaskForm(prev => ({ ...prev, status: e.target.value as ProjectTask["status"] }))}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none"
                >
                  <option value="Todo">Chưa chạy (Todo)</option>
                  <option value="In Progress">Đang chạy (In Progress)</option>
                  <option value="Completed">Hoàn thành (Completed)</option>
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-semibold text-xs transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-xs transition cursor-pointer"
                >
                  Thêm công việc
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SOW Modal Popup Dialog */}
      {isSowModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
              <h2 className="text-sm font-bold text-slate-800">Cập nhật phạm vi công việc (SOW)</h2>
              <button 
                onClick={() => setIsSowModalOpen(false)} 
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* List */}
            <div className="p-5 space-y-4">
              {editedSows.length === 0 ? (
                <div className="py-8 text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl space-y-2">
                  <ListTodo size={28} className="text-slate-300 mx-auto stroke-[1.5]" />
                  <p className="text-xs font-semibold text-slate-600">Hiện chưa có hạng mục SOW nào cho dự án này</p>
                  <p className="text-[11px] text-slate-400">Bấm nút &quot;Thêm hạng mục công việc&quot; bên dưới để bắt đầu tạo hạng mục đầu tiên.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {editedSows.map((sow, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/70 relative group">
                      <div className="w-6 pt-5 text-center font-mono text-xs font-bold text-slate-400 shrink-0">
                        {idx + 1}
                      </div>
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2.5">
                        <div className="md:col-span-3">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Hạng mục *</label>
                          <input
                            type="text"
                            required
                            value={sow.item}
                            onChange={(e) => handleSowInputChange(idx, 'item', e.target.value)}
                            placeholder="VD: Khảo sát..."
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-3">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Bàn giao</label>
                          <input
                            type="text"
                            value={sow.deliverable}
                            onChange={(e) => handleSowInputChange(idx, 'deliverable', e.target.value)}
                            placeholder="VD: Tài liệu khảo sát..."
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Phụ trách</label>
                          <select
                            value={sow.assignee || ""}
                            onChange={(e) => handleSowInputChange(idx, 'assignee', e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500"
                          >
                            <option value="">-- Chưa gán --</option>
                            {staffList.map((st) => (
                              <option key={st.id} value={st.ten_nhan_su}>{st.ten_nhan_su}</option>
                            ))}
                          </select>
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Hạn</label>
                          <input
                            type="date"
                            value={normalizeDateInput(sow.dueDate)}
                            onChange={(e) => handleSowInputChange(idx, 'dueDate', e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Trạng thái</label>
                          <select
                            value={sow.status}
                            onChange={(e) => handleSowInputChange(idx, 'status', e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500"
                          >
                            <option value="Chưa triển khai">Chưa triển khai</option>
                            <option value="Đang triển khai">Đang triển khai</option>
                            <option value="Đang xử lý">Đang xử lý</option>
                            <option value="Đang mua sắm">Đang mua sắm</option>
                            <option value="Đã hoàn thành">Đã hoàn thành</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSowRow(idx)}
                        className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition mt-5 cursor-pointer"
                        title="Xóa hạng mục"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleAddSowRow}
                className="w-full py-2 border-2 border-dashed border-slate-200 hover:border-blue-400 hover:bg-slate-50 text-slate-500 hover:text-blue-600 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus size={14} />
                <span>Thêm hạng mục công việc</span>
              </button>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsSowModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-semibold text-xs transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveSow}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-xs transition cursor-pointer"
                >
                  Lưu thay đổi SOW
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT PROJECT INFO MODAL (Sửa thông tin chung & mốc thời gian) */}
      {isEditingDesc && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
              <h2 className="text-sm font-bold text-slate-800">Chỉnh sửa thông tin dự án</h2>
              <button
                type="button"
                onClick={() => setIsEditingDesc(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {/* Row 1: Project Name & Code */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-8">
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Tên dự án <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    placeholder="Nhập tên dự án..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white font-medium"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Mã dự án</label>
                  <input
                    type="text"
                    value={editedCode}
                    onChange={(e) => setEditedCode(e.target.value)}
                    placeholder="VD: TT03-PJ-0991"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white font-mono uppercase font-semibold text-blue-700"
                  />
                </div>
              </div>

              {/* Row 2: Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mô tả dự án</label>
                <textarea
                  value={editedDesc}
                  onChange={(e) => setEditedDesc(e.target.value)}
                  rows={3}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white resize-none"
                  placeholder="Nhập mô tả chi tiết của dự án..."
                />
              </div>

              {/* Row 3: Customer & PM */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Khách hàng</label>
                  <CustomerSearchSelect
                    value={editedCustomerId}
                    valueKey="id"
                    onChange={(val, cust) => handleCustomerSelect(val, cust)}
                    customers={customerList}
                    placeholder="-- Tìm và chọn khách hàng --"
                    className="w-full text-xs"
                    size="sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Chủ nhiệm dự án (PM)</label>
                  <StaffSearchSelect
                    value={editedManager}
                    valueKey="name"
                    onChange={(val) => setEditedManager(val)}
                    staffList={staffList}
                    placeholder="-- Tìm và chọn PM --"
                    className="w-full text-xs"
                    size="sm"
                  />
                </div>
              </div>

              {/* Row 4: Contract vs Opportunity */}
              <div className="space-y-2 p-3 bg-slate-50/70 border border-slate-200/80 rounded-xl">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-xs font-semibold text-slate-700">Liên kết dự án từ (chọn 1 trong 2)</label>
                  <div className="inline-flex items-center bg-white p-1 rounded-lg border border-slate-200 gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditLinkSource("contract");
                        setEditedOpportunityId("");
                        setEditedOpportunityCode("");
                        setEditedOpportunityName("");
                        const list = customerContracts.length > 0 ? customerContracts : allContracts;
                        const c = list.find(item => item.id === editedContractId);
                        if (c) {
                          const nextCode = c.project_id || c.code || c.contract_no;
                          if (nextCode) setEditedCode(nextCode);
                        }
                      }}
                      className={`px-2.5 py-1 text-xs font-bold rounded-md transition cursor-pointer ${
                        editLinkSource === "contract" ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Hợp đồng
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditLinkSource("opportunity");
                        setEditedContractId("");
                        setEditedContractNo("");
                        const o = customerOpportunities.find(item => item.id === editedOpportunityId);
                        if (o && o.code) setEditedCode(o.code);
                      }}
                      className={`px-2.5 py-1 text-xs font-bold rounded-md transition cursor-pointer ${
                        editLinkSource === "opportunity" ? "bg-amber-600 text-white" : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Cơ hội
                    </button>
                  </div>
                </div>

                {editLinkSource === "contract" ? (
                  <select
                    value={editedContractId || ""}
                    onChange={(e) => handleContractSelect(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white cursor-pointer font-medium"
                  >
                    <option value="">-- Không gắn hợp đồng --</option>
                    {(customerContracts.length > 0 ? customerContracts : allContracts).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.contract_no || c.code} {c.project_id ? `(Project ID: ${c.project_id})` : ""} - {c.service || c.name || c.customer || "Hợp đồng"}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={editedOpportunityId || ""}
                    onChange={(e) => handleOpportunitySelect(e.target.value)}
                    disabled={customerOpportunities.length === 0}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-amber-500 text-xs bg-white cursor-pointer font-medium disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="">
                      {customerOpportunities.length === 0 ? "-- Không có cơ hội cho khách hàng này --" : "-- Chọn cơ hội liên kết --"}
                    </option>
                    {customerOpportunities.map((o) => (
                      <option key={o.id} value={o.id}>[{o.code}] {o.name}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* Row 5: Start & End Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ngày bắt đầu dự án</label>
                  <input
                    type="date"
                    value={editedStartDate}
                    onChange={(e) => setEditedStartDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Ngày kết thúc dự kiến</label>
                  <input
                    type="date"
                    value={editedEndDate}
                    onChange={(e) => setEditedEndDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white"
                  />
                </div>
              </div>

              {/* Row 6: Stage & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Giai đoạn</label>
                  <select
                    value={editedStage}
                    onChange={(e) => setEditedStage(e.target.value as ProjectStage)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white cursor-pointer font-medium"
                  >
                    {PROJECT_STAGE_OPTIONS.map((stg) => (
                      <option key={stg} value={stg}>{stg}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Trạng thái</label>
                  <select
                    value={editedStatus}
                    onChange={(e) => setEditedStatus(e.target.value as Project["status"])}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs bg-white cursor-pointer font-medium"
                  >
                    {PROJECT_STATUS_OPTIONS.map((opt) => {
                      const isDisabled = opt.value === "Hoàn thành" && (project.progress || 0) < 100;
                      return (
                        <option key={opt.value} value={opt.value} disabled={isDisabled}>
                          {opt.label}{isDisabled ? " (Cần 100%)" : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsEditingDesc(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-semibold text-xs transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveDesc}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-xs transition cursor-pointer"
                >
                  Lưu thay đổi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RISKS MODAL POPUP */}
      {isRiskModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 sticky top-0 bg-white z-10">
              <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <AlertTriangle size={16} className="text-amber-500" />
                <span>Quản lý rủi ro dự án</span>
              </h2>
              <button
                type="button"
                onClick={() => setIsRiskModalOpen(false)}
                className="p-1 hover:bg-slate-100 rounded-lg text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {editedRisks.length === 0 ? (
                <div className="py-8 text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                  Chưa có rủi ro nào được ghi nhận. Nhấn &quot;+ Thêm rủi ro&quot; bên dưới để bổ sung.
                </div>
              ) : (
                <div className="space-y-3">
                  {editedRisks.map((risk, idx) => (
                    <div key={risk.id || idx} className="flex items-start gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200/70">
                      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 gap-2.5">
                        <div className="md:col-span-4">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Nội dung rủi ro *</label>
                          <input
                            type="text"
                            value={risk.title}
                            onChange={(e) => handleRiskChange(idx, "title", e.target.value)}
                            placeholder="VD: Chậm bàn giao hạ tầng..."
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Phương án xử lý</label>
                          <input
                            type="text"
                            value={risk.mitigation || ""}
                            onChange={(e) => handleRiskChange(idx, "mitigation", e.target.value)}
                            placeholder="Biện pháp giảm thiểu..."
                            className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-500"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Mức độ</label>
                          <select
                            value={risk.severity}
                            onChange={(e) => handleRiskChange(idx, "severity", e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none"
                          >
                            <option value="Thấp">Thấp</option>
                            <option value="Trung bình">Trung bình</option>
                            <option value="Cao">Cao</option>
                          </select>
                        </div>
                        <div className="md:col-span-2">
                          <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Trạng thái</label>
                          <select
                            value={risk.status}
                            onChange={(e) => handleRiskChange(idx, "status", e.target.value)}
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none"
                          >
                            <option value="Đang theo dõi">Đang theo dõi</option>
                            <option value="Đã xử lý">Đã xử lý</option>
                          </select>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveRiskRow(idx)}
                        className="p-1 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition mt-5 cursor-pointer"
                        title="Xóa rủi ro"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleAddRiskRow}
                className="w-full py-2 border-2 border-dashed border-slate-200 hover:border-blue-400 hover:bg-slate-50 text-slate-500 hover:text-blue-600 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus size={14} />
                <span>Thêm rủi ro</span>
              </button>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRiskModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-semibold text-xs transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveRisks}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-xs transition cursor-pointer"
                >
                  Lưu rủi ro
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TASK DETAIL MODAL (Nhấp đúp chuột vào hàng để mở form chi tiết) */}
      {isTaskDetailModalOpen && taskDetailForm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="relative bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 animate-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shrink-0">
                  <CheckSquare size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-slate-800">Chi tiết công việc</h3>
                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                      STT: {taskDetailForm.taskIndex || (taskDetailModalTarget?.index !== undefined ? `${taskDetailModalTarget.index + 1}` : '—')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">Xem và chỉnh sửa toàn diện thông tin công việc trong kế hoạch</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseTaskDetailModal}
                className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                title="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form Fields */}
            <div className="space-y-4 py-4 max-h-[75vh] overflow-y-auto px-0.5">
              {/* Level & Phase */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Phân cấp công việc <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={taskDetailForm.level || 'main'}
                    onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, level: e.target.value as TaskLevel, isHeader: e.target.value === 'phase' } : null)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-medium"
                  >
                    <option value="phase">Phase (Giai đoạn - Cấp 1)</option>
                    <option value="main">Main task (Công việc chính - Cấp 2)</option>
                    <option value="sub">Sub task (Công việc con - Cấp 3)</option>
                    <option value="child">Task cấp 4 (Mục con - Cấp 4)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Giai đoạn (Phase)
                  </label>
                  <input
                    type="text"
                    value={taskDetailForm.phase || ''}
                    onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, phase: e.target.value } : null)}
                    placeholder="VD: Phase 1, Giai đoạn chuẩn bị..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tên công việc <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={taskDetailForm.title || ''}
                  onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, title: e.target.value } : null)}
                  placeholder="Nhập tiêu đề / nội dung công việc..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-semibold bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              {/* Assignee (StaffSearchSelect) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Người thực hiện
                </label>
                <StaffSearchSelect
                  mode="multiple"
                  size="md"
                  staffList={staffList}
                  value={taskDetailForm.assignee || ''}
                  outputFormat="string"
                  placeholder="Chọn nhân sự thực hiện..."
                  onChange={(val) => setTaskDetailForm(prev => prev ? { ...prev, assignee: (val as string) || '' } : null)}
                />
              </div>

              {/* Planned & Actual Dates */}
              {(() => {
                const sourcePlan = isEditingPlan ? tempPlan : currentPlanTasks;
                const modalDates = taskDetailModalTarget
                  ? getResolvedTaskDates(sourcePlan, taskDetailModalTarget.index)
                  : {
                      startDate: normalizeDateInput(taskDetailForm.startDate),
                      endDate: normalizeDateInput(taskDetailForm.endDate),
                      actualStartDate: normalizeDateInput(taskDetailForm.actualStartDate),
                      actualEndDate: normalizeDateInput(taskDetailForm.actualEndDate),
                      isAuto: false,
                    };
                return (
                  <>
                    {/* Planned Dates */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50/70 rounded-xl border border-slate-100">
                      {modalDates.isAuto && (
                        <div className="sm:col-span-2 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-2.5 py-1.5">
                          Thời gian bắt đầu (Min) và kết thúc (Max) của hạng mục này được tự động tổng hợp từ các công việc con.
                        </div>
                      )}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Ngày bắt đầu (Kế hoạch)
                        </label>
                        {(() => {
                          const val = modalDates.isAuto ? modalDates.startDate : (normalizeDateInput(taskDetailForm.startDate) || '');
                          const wk = getWeekendDayLabel(val);
                          return (
                            <input
                              type="date"
                              disabled={modalDates.isAuto}
                              value={val}
                              onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, startDate: e.target.value } : null)}
                              title={wk ? `Rơi vào ${wk}` : undefined}
                              className={`w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 ${modalDates.isAuto ? "bg-slate-100 cursor-not-allowed" : "bg-white"} ${wk ? "text-red-700 font-bold" : modalDates.isAuto ? "text-slate-500" : "text-slate-800"}`}
                            />
                          );
                        })()}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Ngày kết thúc (Kế hoạch)
                        </label>
                        {(() => {
                          const val = modalDates.isAuto ? modalDates.endDate : (normalizeDateInput(taskDetailForm.endDate) || '');
                          const wk = getWeekendDayLabel(val);
                          return (
                            <input
                              type="date"
                              disabled={modalDates.isAuto}
                              value={val}
                              onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, endDate: e.target.value } : null)}
                              title={wk ? `Rơi vào ${wk}` : undefined}
                              className={`w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 ${modalDates.isAuto ? "bg-slate-100 cursor-not-allowed" : "bg-white"} ${wk ? "text-red-700 font-bold" : modalDates.isAuto ? "text-slate-500" : "text-slate-800"}`}
                            />
                          );
                        })()}
                      </div>
                    </div>

                    {/* Actual Dates */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50/70 rounded-xl border border-slate-100">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Ngày bắt đầu thực tế
                        </label>
                        {(() => {
                          const val = modalDates.isAuto ? modalDates.actualStartDate : (normalizeDateInput(taskDetailForm.actualStartDate) || '');
                          const wk = getWeekendDayLabel(val);
                          return (
                            <input
                              type="date"
                              disabled={modalDates.isAuto}
                              value={val}
                              onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, actualStartDate: e.target.value } : null)}
                              title={wk ? `Rơi vào ${wk}` : undefined}
                              className={`w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 ${modalDates.isAuto ? "bg-slate-100 cursor-not-allowed" : "bg-white"} ${wk ? "text-red-700 font-bold" : modalDates.isAuto ? "text-slate-500" : "text-slate-800"}`}
                            />
                          );
                        })()}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Ngày kết thúc thực tế
                        </label>
                        {(() => {
                          const val = modalDates.isAuto ? modalDates.actualEndDate : (normalizeDateInput(taskDetailForm.actualEndDate) || '');
                          const wk = getWeekendDayLabel(val);
                          return (
                            <input
                              type="date"
                              disabled={modalDates.isAuto}
                              value={val}
                              onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, actualEndDate: e.target.value } : null)}
                              title={wk ? `Rơi vào ${wk}` : undefined}
                              className={`w-full px-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500 ${modalDates.isAuto ? "bg-slate-100 cursor-not-allowed" : "bg-white"} ${wk ? "text-red-700 font-bold" : modalDates.isAuto ? "text-slate-500" : "text-slate-800"}`}
                            />
                          );
                        })()}
                      </div>
                    </div>
                  </>
                );
              })()}

              {/* Progress & Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Tiến độ hoàn thành
                    </label>
                    <span className="text-xs font-mono font-bold text-blue-600">
                      {taskDetailForm.progress ?? 0}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={taskDetailForm.progress ?? 0}
                      onChange={(e) => {
                        const val = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                        setTaskDetailForm(prev => {
                          if (!prev) return null;
                          const next = { ...prev, progress: val };
                          if (val === 100) {
                            next.status = 'Completed';
                            if (!next.actualEndDate) next.actualEndDate = new Date().toISOString().split('T')[0];
                          } else if (val > 0 && prev.status === 'Todo') {
                            next.status = 'In Progress';
                          }
                          return next;
                        });
                      }}
                      className="w-24 px-3 py-2 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={taskDetailForm.progress ?? 0}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTaskDetailForm(prev => {
                          if (!prev) return null;
                          const next = { ...prev, progress: val };
                          if (val === 100) {
                            next.status = 'Completed';
                            if (!next.actualEndDate) next.actualEndDate = new Date().toISOString().split('T')[0];
                          } else if (val > 0 && prev.status === 'Todo') {
                            next.status = 'In Progress';
                          }
                          return next;
                        });
                      }}
                      className="flex-1 accent-blue-600 cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Trạng thái công việc
                  </label>
                  <select
                    value={taskDetailForm.status || 'Todo'}
                    onChange={(e) => {
                      const newStatus = e.target.value as ProjectTask["status"];
                      setTaskDetailForm(prev => {
                        if (!prev) return null;
                        const next = { ...prev, status: newStatus };
                        if (newStatus === 'Completed') {
                          next.progress = 100;
                          if (!next.actualEndDate) next.actualEndDate = new Date().toISOString().split('T')[0];
                        }
                        return next;
                      });
                    }}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs font-medium bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  >
                    <option value="Todo">Chưa thực hiện (Todo)</option>
                    <option value="In Progress">Đang thực hiện (In Progress)</option>
                    <option value="On Hold">Tạm hoãn (On Hold)</option>
                    <option value="Completed">Hoàn thành (Completed)</option>
                    <option value="Delayed">Chậm tiến độ (Delayed)</option>
                  </select>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Ghi chú / Chi tiết mô tả
                </label>
                <textarea
                  rows={3}
                  value={taskDetailForm.notes || ''}
                  onChange={(e) => setTaskDetailForm(prev => prev ? { ...prev, notes: e.target.value } : null)}
                  placeholder="Ghi chú chi tiết thêm về công việc này..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
                />
              </div>
            </div>

            {/* Footer Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-100 gap-3">
              <button
                type="button"
                onClick={handleDeleteFromDetailModal}
                className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-600 rounded-xl font-semibold text-xs transition cursor-pointer flex items-center gap-1.5"
                title="Xóa công việc này"
              >
                <Trash2 size={14} />
                <span>Xóa công việc</span>
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCloseTaskDetailModal}
                  className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-semibold text-xs transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveTaskDetail}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold text-xs transition cursor-pointer shadow-sm hover:shadow"
                >
                  Lưu thay đổi
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TẠO SUB-PLAN MỚI */}
      {isAddSubPlanModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-100 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                  <Plus size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Tạo Sub-Plan Mới</h3>
                  <p className="text-xs text-slate-500">Tạo phân kỳ hoặc kế hoạch phụ bên cạnh Main Plan</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddSubPlanModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tên Sub-Plan *
                </label>
                <input
                  type="text"
                  value={newSubPlanName}
                  onChange={(e) => setNewSubPlanName(e.target.value)}
                  placeholder="Ví dụ: S-Plan 1, Phân kỳ 2, Kế hoạch dự phòng..."
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newSubPlanName.trim() && !isSubPlanSubmitting) {
                      handleConfirmAddSubPlan();
                    }
                  }}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Nguồn dữ liệu công việc ban đầu
                </label>
                <select
                  value={newSubPlanCopySource}
                  onChange={(e) => setNewSubPlanCopySource(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 bg-white"
                >
                  <option value="empty">Tạo kế hoạch trống (0 công việc)</option>
                  <option value="main">
                    Sao chép toàn bộ công việc từ {project?.mainPlanName || "M-Plan"} ({project?.plan?.length || 0} công việc)
                  </option>
                  {project?.subPlans?.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      Sao chép từ {sp.name} ({sp.tasks?.length || 0} công việc)
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Sao chép giúp bạn tái sử dụng cấu trúc công việc sẵn có để điều chỉnh tiến độ hoặc phân công riêng.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsAddSubPlanModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!newSubPlanName.trim() || isSubPlanSubmitting}
                onClick={handleConfirmAddSubPlan}
                className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition disabled:opacity-50 shadow-sm shadow-indigo-200 flex items-center gap-1.5 cursor-pointer"
              >
                {isSubPlanSubmitting && <Loader2 size={13} className="animate-spin" />}
                <span>Tạo Sub-Plan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ĐỔI TÊN KẾ HOẠCH (M-Plan hoặc S-Plan) */}
      {isRenamePlanModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-slate-100 animate-in fade-in zoom-in duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  <Edit size={16} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Đổi Tên Kế Hoạch</h3>
                  <p className="text-xs text-slate-500">
                    {planToRename?.id === "main" ? "Đổi tên Main Plan (M-Plan)" : "Đổi tên Sub-Plan (S-Plan)"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsRenamePlanModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tên hiển thị mới *
              </label>
              <input
                type="text"
                value={renamePlanInput}
                onChange={(e) => setRenamePlanInput(e.target.value)}
                placeholder="Nhập tên kế hoạch..."
                className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter" && renamePlanInput.trim() && !isSubPlanSubmitting) {
                    handleConfirmRenamePlan();
                  }
                }}
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsRenamePlanModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={!renamePlanInput.trim() || isSubPlanSubmitting}
                onClick={handleConfirmRenamePlan}
                className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition disabled:opacity-50 shadow-sm shadow-blue-200 flex items-center gap-1.5 cursor-pointer"
              >
                {isSubPlanSubmitting && <Loader2 size={13} className="animate-spin" />}
                <span>Lưu thay đổi</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Tạo Yêu Cầu Công Việc (Task Request) từ dòng Plan */}
      {taskRequestModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                  <ClipboardList size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Tạo Yêu Cầu Công Việc (Task Request)</h3>
                  <p className="text-[11px] text-slate-500">
                    Tự động tạo phiếu <span className="font-mono font-bold text-purple-600">TR-...</span> liên kết với dự án{" "}
                    <span className="font-semibold text-slate-700">{project.code || project.name}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTaskRequestModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200/60 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmitTaskRequest} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {taskRequestError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{taskRequestError}</span>
                </div>
              )}

              {/* Project & Source Task Info Badge */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-blue-50/60 border border-blue-100 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Loại công việc</span>
                  <span className="font-bold text-blue-700">Mã dự án • {project.code || "Dự án"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-500 uppercase block">Hạng mục nguồn</span>
                  <span className="font-semibold text-slate-700 truncate block" title={taskRequestSourceTask?.title || ""}>
                    {taskRequestSourceTask?.taskIndex ? `[${taskRequestSourceTask.taskIndex}] ` : ""}
                    {taskRequestSourceTask?.title || "Công việc dự án"}
                  </span>
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Tiêu đề yêu cầu (Task Request) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={taskRequestForm.title}
                  onChange={(e) => setTaskRequestForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Nhập tiêu đề yêu cầu công việc..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              {/* Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Thời gian bắt đầu
                  </label>
                  <input
                    type="datetime-local"
                    value={taskRequestForm.startTime}
                    onChange={(e) => setTaskRequestForm((prev) => ({ ...prev, startTime: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Thời gian yêu cầu hoàn thành
                  </label>
                  <input
                    type="datetime-local"
                    value={taskRequestForm.deadlineTime}
                    onChange={(e) => setTaskRequestForm((prev) => ({ ...prev, deadlineTime: e.target.value }))}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                </div>
              </div>

              {/* People */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Người yêu cầu
                  </label>
                  <StaffSearchSelect
                    value={taskRequestForm.requester}
                    onChange={(val) => setTaskRequestForm((prev) => ({ ...prev, requester: typeof val === "string" ? val : val.join(", ") }))}
                    staffList={staffList}
                    placeholder="-- Chọn người yêu cầu --"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                    Người tiếp nhận / Được giao
                  </label>
                  <StaffSearchSelect
                    value={taskRequestForm.assignee}
                    onChange={(val) => setTaskRequestForm((prev) => ({ ...prev, assignee: typeof val === "string" ? val : val.join(", ") }))}
                    staffList={staffList}
                    placeholder="-- Chọn người thực hiện --"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Người theo dõi (chọn nhiều)
                </label>
                <StaffSearchSelect
                  mode="multiple"
                  outputFormat="string"
                  value={taskRequestForm.follower}
                  onChange={(val) => setTaskRequestForm((prev) => ({ ...prev, follower: typeof val === "string" ? val : (Array.isArray(val) ? val.join(", ") : "") }))}
                  staffList={staffList}
                  placeholder="-- Chọn người theo dõi --"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Mô tả yêu cầu
                </label>
                <textarea
                  rows={4}
                  value={taskRequestForm.description}
                  onChange={(e) => setTaskRequestForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Mô tả cụ thể nội dung công việc, mục tiêu cần hỗ trợ..."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-y"
                />
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={taskRequestSubmitting}
                  onClick={() => setTaskRequestModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={taskRequestSubmitting || !taskRequestForm.title.trim()}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition disabled:opacity-50 shadow-sm shadow-blue-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {taskRequestSubmitting ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      <span>Đang tạo...</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle size={13} />
                      <span>Tạo Yêu Cầu</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Success Toast after creating Task Request */}
      {taskRequestToast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl border border-slate-700 flex items-center gap-3 max-w-md">
          <CheckCircle2 size={18} className="text-emerald-400 shrink-0" />
          <div className="text-xs min-w-0">
            <div className="font-bold">
              Đã tạo Task Request <span className="text-emerald-300 font-mono">{taskRequestToast.code}</span>
            </div>
            <div className="text-slate-300 truncate">{taskRequestToast.title}</div>
          </div>
          <Link
            href="/requests"
            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold whitespace-nowrap transition"
          >
            Xem Task
          </Link>
          <button
            type="button"
            onClick={() => setTaskRequestToast(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </MainLayout>
  );
}
