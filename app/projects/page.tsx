"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import MainLayout from "@/components/layout/main-layout";
import Header from "@/components/layout/header";
import {
  fetchProjects,
  createProject,
  deleteProject,
  subscribeToProjects,
  Project,
  ProjectType,
  ProjectStage,
  ProjectStatus,
  PROJECT_STATUS_OPTIONS,
  PROJECT_STAGE_OPTIONS
} from "@/lib/project-operations";
import { fetchNhanSu, NhanSu } from "@/lib/nhan-su-operations";
import { fetchCustomers, Customer } from "@/lib/customer-operations";
import CustomerSearchSelect from "@/components/common/customer-search-select";
import StaffSearchSelect from "@/components/common/staff-search-select";
import ContractSearchSelect from "@/components/common/contract-search-select";
import OpportunitySearchSelect from "@/components/common/opportunity-search-select";
import { fetchContracts, fetchContractsByCustomer, Contract } from "@/lib/contract-operations";
import { fetchOpportunities, fetchOpportunitiesByCustomer, Opportunity } from "@/lib/opportunity-operations";
import { getCurrentUser, canDeleteResource, UserSession } from "@/lib/auth-operations";
import {
  Search,
  Plus,
  Trash2,
  User,
  Building2,
  Calendar,
  DollarSign,
  CheckSquare,
  CheckCircle2,
  FileText,
  Flag,
  MessageSquare,
  ArrowRight,
  X,
  Briefcase,
  AlertTriangle,
  FolderOpen,
  TrendingUp,
  Clock,
  LayoutGrid,
  List,
  Sparkles,
  ShoppingCart,
  Home,
  Target,
  Cloud,
  Lock,
  Unlock,
  GripVertical,
  Pencil,
  ChevronLeft,
  ChevronRight,
  RotateCcw
} from "lucide-react";

const PROJECT_DEFAULT_COL_ORDER = [
  "code",
  "name",
  "customer_short",
  "customer",
  "contract_opp",
  "manager",
  "start_date",
  "end_date",
  "progress",
  "stage",
  "status"
] as const;

type ProjectColKey = (typeof PROJECT_DEFAULT_COL_ORDER)[number];

const PROJECT_COL_LABELS: Record<ProjectColKey, string> = {
  code: "Mã DA",
  name: "Tên dự án",
  customer_short: "Tên KH viết tắt",
  customer: "Khách hàng",
  contract_opp: "Hợp đồng / Cơ hội",
  manager: "Chủ nhiệm (PM)",
  start_date: "Thời gian bắt đầu",
  end_date: "Thời gian kết thúc",
  progress: "Tiến độ",
  stage: "Giai đoạn",
  status: "Trạng thái"
};

const PROJECT_DEFAULT_COL_WIDTHS: Record<string, number> = {
  select: 40,
  code: 120,
  name: 240,
  customer_short: 120,
  customer: 210,
  contract_opp: 185,
  manager: 135,
  start_date: 125,
  end_date: 125,
  progress: 120,
  stage: 110,
  status: 125,
  actions: 82
};

const PROJECTS_COL_WIDTHS_KEY = "jpt_projects_col_widths_v2";
const PROJECTS_COL_ORDER_KEY = "jpt_projects_col_order_v2";

export default function ProjectsPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Project[]>([]);
  const [staffList, setStaffList] = useState<NhanSu[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerContracts, setCustomerContracts] = useState<Contract[]>([]);
  const [customerOpportunities, setCustomerOpportunities] = useState<Opportunity[]>([]);
  const [allContracts, setAllContracts] = useState<Contract[]>([]);
  const [allOpportunities, setAllOpportunities] = useState<Opportunity[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(false);
  const [currentUserRole, setCurrentUserRole] = useState<UserSession["role"] | null>(null);
  const canDeleteProject = canDeleteResource(currentUserRole, "project");

  useEffect(() => {
    setCurrentUserRole(getCurrentUser()?.role ?? null);
  }, []);

  // Tab State: 4 tabs
  const [activeTab, setActiveTab] = useState<ProjectType>("professional");

  // Search and Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [viewMode, setViewMode] = useState<"grid" | "table">("table");

  // Ticket-style Table States (Column Resizing, Reordering, Locking, Selection, Pagination)
  const [columnOrder, setColumnOrder] = useState<ProjectColKey[]>([...PROJECT_DEFAULT_COL_ORDER]);
  const [colWidths, setColWidths] = useState<Record<string, number>>({ ...PROJECT_DEFAULT_COL_WIDTHS });
  const [selectedColKey, setSelectedColKey] = useState<ProjectColKey | null>(null);
  const [lockedColKey, setLockedColKey] = useState<ProjectColKey | null>("name");
  const [draggedColKey, setDraggedColKey] = useState<ProjectColKey | null>(null);
  const [dragOverColKey, setDragOverColKey] = useState<ProjectColKey | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const resizingRef = useRef<{ colKey: string; startX: number; startWidth: number } | null>(null);

  // Load saved table layout preferences
  useEffect(() => {
    try {
      const savedWidths = localStorage.getItem(PROJECTS_COL_WIDTHS_KEY);
      if (savedWidths) {
        setColWidths((prev) => ({ ...prev, ...JSON.parse(savedWidths) }));
      }
      const savedOrder = localStorage.getItem(PROJECTS_COL_ORDER_KEY);
      if (savedOrder) {
        const parsed: ProjectColKey[] = JSON.parse(savedOrder);
        if (
          Array.isArray(parsed) &&
          parsed.length === PROJECT_DEFAULT_COL_ORDER.length &&
          PROJECT_DEFAULT_COL_ORDER.every((k) => parsed.includes(k))
        ) {
          setColumnOrder(parsed);
        }
      }
    } catch {}
  }, []);

  // Column Resizing handlers
  const handleResizeMouseDown = (colKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    resizingRef.current = {
      colKey,
      startX: e.clientX,
      startWidth: colWidths[colKey] || 130
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!resizingRef.current) return;
      const diff = moveEvent.clientX - resizingRef.current.startX;
      const nextWidth = Math.max(70, resizingRef.current.startWidth + diff);
      setColWidths((prev) => {
        const updated = { ...prev, [resizingRef.current!.colKey]: nextWidth };
        try {
          localStorage.setItem(PROJECTS_COL_WIDTHS_KEY, JSON.stringify(updated));
        } catch {}
        return updated;
      });
    };

    const handleMouseUp = () => {
      resizingRef.current = null;
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  // Drag & Drop Column Reorder handlers
  const handleHeaderDragStart = (e: React.DragEvent, colKey: ProjectColKey) => {
    setDraggedColKey(colKey);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleHeaderDragOver = (e: React.DragEvent, colKey: ProjectColKey) => {
    e.preventDefault();
    if (draggedColKey && draggedColKey !== colKey) {
      setDragOverColKey(colKey);
    }
  };

  const handleHeaderDrop = (e: React.DragEvent, targetKey: ProjectColKey) => {
    e.preventDefault();
    if (!draggedColKey || draggedColKey === targetKey) {
      setDraggedColKey(null);
      setDragOverColKey(null);
      return;
    }
    setColumnOrder((prev) => {
      const next = [...prev];
      const fromIdx = next.indexOf(draggedColKey);
      const toIdx = next.indexOf(targetKey);
      if (fromIdx === -1 || toIdx === -1) return prev;
      next.splice(fromIdx, 1);
      next.splice(toIdx, 0, draggedColKey);
      try {
        localStorage.setItem(PROJECTS_COL_ORDER_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    setDraggedColKey(null);
    setDragOverColKey(null);
  };

  const handleResetColumns = () => {
    setColumnOrder([...PROJECT_DEFAULT_COL_ORDER]);
    setColWidths({ ...PROJECT_DEFAULT_COL_WIDTHS });
    setLockedColKey("name");
    setSelectedColKey(null);
    try {
      localStorage.removeItem(PROJECTS_COL_WIDTHS_KEY);
      localStorage.removeItem(PROJECTS_COL_ORDER_KEY);
    } catch {}
  };

  // Freeze / Lock Columns Helpers
  const isProjectColFrozen = (colKey: string): boolean => {
    if (!lockedColKey) return false;
    if (colKey === "select") return true;
    const lockIdx = columnOrder.indexOf(lockedColKey);
    const curIdx = columnOrder.indexOf(colKey as ProjectColKey);
    return lockIdx !== -1 && curIdx !== -1 && curIdx <= lockIdx;
  };

  const isLastProjectFrozenCol = (colKey: ProjectColKey): boolean => {
    return lockedColKey === colKey;
  };

  const getProjectColLeftOffset = (colKey: ProjectColKey): number => {
    if (!isProjectColFrozen(colKey)) return 0;
    let offset = colWidths.select || 44;
    for (const k of columnOrder) {
      if (k === colKey) break;
      offset += colWidths[k] || 130;
    }
    return offset;
  };

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [error, setError] = useState("");
  const [linkSource, setLinkSource] = useState<"contract" | "opportunity">("contract");

  const [formData, setFormData] = useState({
    code: "",
    name: "",
    customerId: "",
    customer: "",
    contractId: "",
    contractNo: "",
    opportunityId: "",
    opportunityCode: "",
    opportunityName: "",
    projectType: "professional" as ProjectType,
    manager: "",
    startDate: "",
    endDate: "",
    budget: 0,
    status: "Chuẩn bị" as Project["status"],
    stage: "Tiếp nhận" as ProjectStage | string,
    description: ""
  });

  // Load Initial Data with Automatic Realtime Sync
  useEffect(() => {
    fetchProjects().then(setProjects).catch(err => console.error("Error loading projects:", err));
    fetchNhanSu().then(setStaffList).catch(err => console.error("Error loading staff:", err));
    fetchCustomers().then(setCustomers).catch(err => console.error("Error loading customers:", err));

    // Auto Realtime synchronization: automatically updates whenever database changes
    const unsubscribe = subscribeToProjects((latestProjects) => {
      setProjects(latestProjects);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const refreshProjects = async () => {
    try {
      const data = await fetchProjects();
      setProjects(data);
    } catch (err) {
      console.error("Error refreshing projects:", err);
    }
  };

  const handleOpenCreateModal = () => {
    setLinkSource("contract");
    setFormData({
      code: "",
      name: "",
      customerId: "",
      customer: "",
      contractId: "",
      contractNo: "",
      opportunityId: "",
      opportunityCode: "",
      opportunityName: "",
      projectType: activeTab,
      manager: "",
      startDate: new Date().toISOString().split('T')[0],
      endDate: "",
      budget: 0,
      status: "Chuẩn bị",
      stage: "Tiếp nhận",
      description: ""
    });
    setCustomerContracts([]);
    setCustomerOpportunities([]);
    setError("");
    setIsModalOpen(true);

    // Preload full paginated contracts & opportunities so the search dropdown has 100% records
    setLoadingLinks(true);
    Promise.all([fetchContracts(), fetchOpportunities()])
      .then(([contractsAll, oppsAll]) => {
        setAllContracts(contractsAll);
        setAllOpportunities(oppsAll);
      })
      .catch((err) => console.error("Error preloading contracts/opportunities:", err))
      .finally(() => setLoadingLinks(false));
  };

  const handleCustomerChange = async (customerId: string) => {
    const selectedCust = customers.find(c => c.id === customerId);
    setFormData(prev => ({
      ...prev,
      customerId,
      customer: selectedCust?.name || "",
      contractId: "",
      contractNo: "",
      opportunityId: "",
      opportunityCode: "",
      opportunityName: "",
      code: ""
    }));

    if (customerId) {
      setLoadingLinks(true);
      try {
        const [contracts, opportunities] = await Promise.all([
          fetchContractsByCustomer(customerId, selectedCust?.code, selectedCust?.name),
          fetchOpportunitiesByCustomer(customerId, selectedCust?.code, selectedCust?.name)
        ]);
        setCustomerContracts(contracts);
        setCustomerOpportunities(opportunities);
      } catch (err) {
        console.error("Error fetching customer related data:", err);
        setCustomerContracts([]);
        setCustomerOpportunities([]);
      } finally {
        setLoadingLinks(false);
      }
    } else {
      setCustomerContracts([]);
      setCustomerOpportunities([]);
    }
  };

  const resolveCustomerByText = (nameOrCode?: string | null): Customer | undefined => {
    const raw = (nameOrCode || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
    if (!raw) return undefined;
    return customers.find((c) => {
      const n = (c.name || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
      const code = (c.code || "").trim().toLowerCase();
      return n === raw || (code && code === raw) || (n && (n.includes(raw) || raw.includes(n)));
    });
  };

  const handleOpportunityChange = (oppId: string, oppObj?: Opportunity | null) => {
    const selectedOpp =
      oppObj ||
      customerOpportunities.find(o => o.id === oppId) ||
      allOpportunities.find(o => o.id === oppId);
    setFormData(prev => {
      const nextCode = selectedOpp?.code ? selectedOpp.code : prev.code;
      let nextCustomerId = prev.customerId;
      let nextCustomerName = prev.customer;
      if (!nextCustomerId && selectedOpp) {
        const matchedCust =
          (selectedOpp.customer_id && customers.find((c) => c.id === selectedOpp.customer_id)) ||
          resolveCustomerByText(selectedOpp.customer_name) ||
          resolveCustomerByText(selectedOpp.customer_code);
        if (matchedCust) {
          nextCustomerId = matchedCust.id;
          nextCustomerName = matchedCust.name;
        } else if (selectedOpp.customer_name) {
          nextCustomerName = selectedOpp.customer_name;
        }
      }
      return {
        ...prev,
        customerId: nextCustomerId,
        customer: nextCustomerName,
        opportunityId: oppId,
        opportunityCode: selectedOpp?.code || "",
        opportunityName: selectedOpp?.name || "",
        contractId: "",
        contractNo: "",
        // Lấy từ "code" trong bảng opportunity nếu chọn "cơ hội"
        code: oppId ? (nextCode || prev.code) : prev.code
      };
    });
  };

  const handleContractChange = (contractId: string, contrObj?: Contract | null) => {
    const selectedContr =
      contrObj ||
      customerContracts.find(c => c.id === contractId) ||
      allContracts.find(c => c.id === contractId);
    setFormData(prev => {
      // Lấy từ "PROJECT ID" trong bảng contract nếu chọn hợp đồng
      const nextCode = selectedContr?.project_id || selectedContr?.code || selectedContr?.contract_no;
      let nextCustomerId = prev.customerId;
      let nextCustomerName = prev.customer;
      if (!nextCustomerId && selectedContr) {
        const matchedCust =
          resolveCustomerByText(selectedContr.end_user) ||
          resolveCustomerByText(selectedContr.customer);
        if (matchedCust) {
          nextCustomerId = matchedCust.id;
          nextCustomerName = matchedCust.name;
        } else if (selectedContr.end_user || selectedContr.customer) {
          nextCustomerName = selectedContr.end_user || selectedContr.customer || "";
        }
      }
      return {
        ...prev,
        customerId: nextCustomerId,
        customer: nextCustomerName,
        contractId,
        contractNo: selectedContr?.contract_no || selectedContr?.code || "",
        opportunityId: "",
        opportunityCode: "",
        opportunityName: "",
        code: contractId ? (nextCode || prev.code) : prev.code,
        description:
          !prev.description.trim() && selectedContr?.description
            ? selectedContr.description
            : prev.description
      };
    });
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === "budget" ? parseFloat(value) || 0 : value
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!formData.name.trim()) {
      setError("Vui lòng nhập tên dự án.");
      return;
    }
    if (!formData.startDate) {
      setError("Vui lòng chọn ngày bắt đầu.");
      return;
    }
    if (!formData.endDate) {
      setError("Vui lòng chọn ngày kết thúc.");
      return;
    }
    if (new Date(formData.startDate) > new Date(formData.endDate)) {
      setError("Ngày bắt đầu không được lớn hơn ngày kết thúc.");
      return;
    }

    try {
      await createProject(formData);
      setIsModalOpen(false);
      refreshProjects();
    } catch (err) {
      setError("Không thể tạo dự án: " + String(err));
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.preventDefault(); // Stop click propagating to Card Link
    e.stopPropagation();

    if (!canDeleteResource(getCurrentUser()?.role, "project")) {
      alert("Tài khoản Kỹ thuật & Support không có quyền xóa dự án.");
      return;
    }

    if (window.confirm("Bạn có chắc chắn muốn xóa dự án này? Toàn bộ kế hoạch, tài liệu và nhật ký sẽ bị xóa vĩnh viễn.")) {
      setProjects(prev => prev.filter(p => p.id !== id));
      setSelectedRowIds(prev => prev.filter(rid => rid !== id));
      await deleteProject(id);
      await refreshProjects();
    }
  };

  const handleBulkDelete = async () => {
    if (!canDeleteResource(getCurrentUser()?.role, "project")) {
      alert("Tài khoản Kỹ thuật & Support không có quyền xóa dự án.");
      return;
    }
    if (selectedRowIds.length === 0) return;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa ${selectedRowIds.length} dự án đã chọn? Toàn bộ kế hoạch, tài liệu và nhật ký sẽ bị xóa vĩnh viễn.`)) {
      return;
    }
    const idsToDelete = [...selectedRowIds];
    setProjects(prev => prev.filter(p => !idsToDelete.includes(p.id)));
    setSelectedRowIds([]);
    for (const id of idsToDelete) {
      await deleteProject(id);
    }
    await refreshProjects();
  };

  // Resolve customer short name (code) from loaded customers list
  const getCustomerShortName = (project: Project): string => {
    if (project.customerId) {
      const byId = customers.find((c) => c.id === project.customerId);
      if (byId?.code) return byId.code;
    }
    const rawName = (project.customer || "").trim().toLowerCase();
    if (rawName) {
      const exact = customers.find(
        (c) =>
          (c.name || "").trim().toLowerCase() === rawName ||
          (c.code || "").trim().toLowerCase() === rawName ||
          (c.ten_tieng_anh || "").trim().toLowerCase() === rawName
      );
      if (exact?.code) return exact.code;
    }
    return "";
  };

  const isProjectOverdue = (project: Project): boolean => {
    if (!project.endDate) return false;
    if (
      project.status === "Hoàn thành" ||
      project.status === "Completed" ||
      project.status === "Hủy bỏ"
    ) {
      return false;
    }
    const end = new Date(project.endDate);
    if (isNaN(end.getTime())) return false;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    end.setHours(0, 0, 0, 0);
    return end < today;
  };

  // Filter projects by activeTab and search/status filters
  const filteredProjects = projects.filter(project => {
    const projType = project.projectType || 'professional';
    if (projType !== activeTab) return false;

    const query = searchQuery.toLowerCase();
    const customerShort = getCustomerShortName(project);
    const matchesSearch =
      project.name.toLowerCase().includes(query) ||
      project.code.toLowerCase().includes(query) ||
      customerShort.toLowerCase().includes(query) ||
      (project.customer || "").toLowerCase().includes(query) ||
      (project.contractNo || "").toLowerCase().includes(query) ||
      (project.opportunityCode || "").toLowerCase().includes(query);

    const matchesStatus = statusFilter === "All" ||
      project.status === statusFilter ||
      (statusFilter === "Chuẩn bị" && project.status === "Planning") ||
      (statusFilter === "Đang triển khai" && project.status === "Active") ||
      (statusFilter === "Tạm dừng" && project.status === "On Hold") ||
      (statusFilter === "Hủy bỏ" && project.status === "Delayed") ||
      (statusFilter === "Hoàn thành" && project.status === "Completed");

    return matchesSearch && matchesStatus;
  });

  // Reset pagination when filters/tab change
  useEffect(() => {
    setCurrentPage(1);
    setSelectedRowIds([]);
  }, [activeTab, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredProjects.length / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedProjects = filteredProjects.slice(
    (safeCurrentPage - 1) * pageSize,
    safeCurrentPage * pageSize
  );

  // Render individual cell matching Ticket table style
  const renderProjectCell = (colKey: ProjectColKey, project: Project, isSelectedRow: boolean) => {
    const isFrozen = isProjectColFrozen(colKey);
    const isLastFrozen = isLastProjectFrozenCol(colKey);
    const leftOffset = getProjectColLeftOffset(colKey);
    const widthPx = colWidths[colKey] || 130;

    const stickyStyle: React.CSSProperties = {
      width: `${widthPx}px`,
      minWidth: `${widthPx}px`,
      left: isFrozen ? `${leftOffset}px` : undefined
    };

    const stickyClass = isFrozen
      ? `sticky z-10 ${isSelectedRow ? "bg-[#FEF3C7]" : "bg-white group-hover:bg-slate-50"} ${
          isLastFrozen ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.12)] border-r-2 border-slate-300" : ""
        }`
      : "";

    switch (colKey) {
      case "code":
        return (
          <td
            key="code"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap truncate text-sm border-b border-slate-200 ${stickyClass}`}
            title={project.code}
          >
            <Link
              href={`/projects/${project.id}`}
              onClick={(e) => e.stopPropagation()}
              className="inline-block px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold text-xs border border-purple-200 font-mono tracking-tight shadow-2xs transition"
            >
              {project.code}
            </Link>
          </td>
        );

      case "name":
        return (
          <td
            key="name"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap truncate text-sm border-b border-slate-200 ${stickyClass}`}
            title={project.name}
          >
            <Link
              href={`/projects/${project.id}`}
              onClick={(e) => e.stopPropagation()}
              className="font-semibold text-slate-800 hover:text-teal-700 hover:underline transition"
            >
              {project.name}
            </Link>
          </td>
        );

      case "customer_short": {
        const shortName = getCustomerShortName(project);
        return (
          <td
            key="customer_short"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap truncate text-sm border-b border-slate-200 ${stickyClass}`}
            title={shortName ? `${shortName} — ${project.customer || ""}` : project.customer || ""}
          >
            {shortName ? (
              <span className="inline-block px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 font-semibold text-xs border border-teal-200/80 tracking-tight">
                {shortName}
              </span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </td>
        );
      }

      case "customer":
        return (
          <td
            key="customer"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap truncate text-sm text-slate-700 font-normal border-b border-slate-200 ${stickyClass}`}
            title={project.customer || ""}
          >
            {project.customer || <span className="text-slate-400">—</span>}
          </td>
        );

      case "contract_opp":
        return (
          <td
            key="contract_opp"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap truncate text-sm border-b border-slate-200 ${stickyClass}`}
            title={project.contractNo || project.opportunityCode || ""}
          >
            {project.contractNo ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-xs font-medium border border-indigo-200/70 max-w-full truncate">
                <FileText size={11} className="shrink-0" />
                <span className="truncate">{project.contractNo}</span>
              </span>
            ) : project.opportunityCode ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-xs font-medium border border-amber-200/70 max-w-full truncate">
                <Target size={11} className="shrink-0" />
                <span className="truncate">{project.opportunityCode}</span>
              </span>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </td>
        );

      case "manager":
        return (
          <td
            key="manager"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap truncate text-sm text-slate-700 font-normal border-b border-slate-200 ${stickyClass}`}
            title={project.manager || ""}
          >
            {project.manager || <span className="text-slate-400">—</span>}
          </td>
        );

      case "start_date":
        return (
          <td
            key="start_date"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap text-xs text-slate-600 font-normal border-b border-slate-200 ${stickyClass}`}
          >
            {formatDate(project.startDate)}
          </td>
        );

      case "end_date": {
        const overdue = isProjectOverdue(project);
        return (
          <td
            key="end_date"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap text-xs border-b border-slate-200 ${
              overdue ? "text-rose-600 font-semibold" : "text-slate-600 font-normal"
            } ${stickyClass}`}
            title={overdue ? "Đã quá thời gian kết thúc dự án" : undefined}
          >
            {formatDate(project.endDate)}
          </td>
        );
      }

      case "progress":
        return (
          <td
            key="progress"
            style={stickyStyle}
            className={`px-3 py-2 whitespace-nowrap border-b border-slate-200 ${stickyClass}`}
          >
            <div className="flex items-center gap-2">
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200/60">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    (project.progress || 0) >= 100 ? "bg-emerald-500" : "bg-teal-600"
                  }`}
                  style={{ width: `${project.progress || 0}%` }}
                />
              </div>
              <span className="text-xs font-semibold text-slate-700 w-8 text-right shrink-0">
                {project.progress || 0}%
              </span>
            </div>
          </td>
        );

      case "stage":
        return (
          <td
            key="stage"
            style={stickyStyle}
            className={`px-3 py-2 text-center whitespace-nowrap border-b border-slate-200 ${stickyClass}`}
          >
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${getStageBadgeClass(project.stage)}`}>
              {project.stage || "Tiếp nhận"}
            </span>
          </td>
        );

      case "status":
        return (
          <td
            key="status"
            style={stickyStyle}
            className={`px-3 py-2 text-center whitespace-nowrap border-b border-slate-200 ${stickyClass}`}
          >
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusBadgeClass(project.status)}`}>
              {getStatusLabel(project.status)}
            </span>
          </td>
        );
    }
  };

  // Calculate counts for 4 tabs
  const tabCounts = {
    professional: projects.filter(p => !p.projectType || p.projectType === "professional").length,
    poc: projects.filter(p => p.projectType === "poc").length,
    commercial: projects.filter(p => p.projectType === "commercial").length,
    internal: projects.filter(p => p.projectType === "internal").length,
  };

  // Define tabs header
  const PROJECT_TABS = [
    { id: "professional", label: `DA chuyên nghiệp (${tabCounts.professional})`, icon: Briefcase },
    { id: "poc", label: `DA POC (${tabCounts.poc})`, icon: Sparkles },
    { id: "commercial", label: `DA TM đơn thuần (${tabCounts.commercial})`, icon: ShoppingCart },
    { id: "internal", label: `DA nội bộ (${tabCounts.internal})`, icon: Home },
  ];

  // Calculate statistics for currently active tab
  const stats = {
    total: filteredProjects.length,
    active: filteredProjects.filter(p => p.status === "Đang triển khai" || p.status === "Active").length,
    planning: filteredProjects.filter(p => p.status === "Chuẩn bị" || p.status === "Planning").length,
    completed: filteredProjects.filter(p => p.status === "Hoàn thành" || p.status === "Completed").length,
    delayed: filteredProjects.filter(p => p.status === "Hủy bỏ" || p.status === "Tạm dừng" || p.status === "Delayed" || p.status === "On Hold").length,
    totalBudget: filteredProjects.reduce((sum, p) => sum + (p.budget || 0), 0)
  };

  const getStatusBadgeClass = (status: Project["status"]) => {
    switch (status) {
      case "Chuẩn bị":
      case "Planning":
        return "bg-slate-100 text-slate-700 border-slate-200";
      case "Đang triển khai":
      case "Active":
        return "bg-blue-50 text-blue-700 border-blue-200/60";
      case "Tạm dừng":
      case "On Hold":
        return "bg-amber-50 text-amber-700 border-amber-200/60";
      case "Hủy bỏ":
      case "Delayed":
        return "bg-red-50 text-red-700 border-red-200/60";
      case "Hoàn thành":
      case "Completed":
        return "bg-emerald-50 text-emerald-700 border-emerald-200/60";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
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

  const getProjectTypeLabel = (type?: ProjectType) => {
  switch (type) {
    case "poc": return "DA POC";
    case "commercial": return "DA TM đơn thuần";
    case "internal": return "DA nội bộ";
    case "professional":
    default:
      return "DA chuyên nghiệp";
  }
};

const formatDate = (dateStr: string) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
};

return (
  <MainLayout>
    {/* Header with 4 Tabs in the top-right corner */}
    <Header
      title="Quản Lý Dự Án Triển Khai"
      description="Theo dõi tiến độ, phân bổ nhân sự, mốc công việc và hồ sơ dự án"
      tabs={PROJECT_TABS}
      activeTab={activeTab}
      setActiveTab={(id: any) => setActiveTab(id as ProjectType)}
      hideExtraActions={true}
      className="mb-2.5"
    />

    {/* Compact Stats Cards Row */}
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-2.5">
      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/70 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <FolderOpen size={14} className="text-blue-500 shrink-0" />
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-tight truncate">Tổng dự án</span>
        </div>
        <span className="text-base font-bold text-slate-800 leading-none shrink-0">{stats.total}</span>
      </div>

      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/70 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <TrendingUp size={14} className="text-blue-500 shrink-0" />
          <span className="text-[11px] font-semibold text-blue-600 uppercase tracking-tight truncate">Đang chạy</span>
        </div>
        <span className="text-base font-bold text-blue-600 leading-none shrink-0">{stats.active}</span>
      </div>

      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/70 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Clock size={14} className="text-slate-400 shrink-0" />
          <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-tight truncate">Kế hoạch</span>
        </div>
        <span className="text-base font-bold text-slate-700 leading-none shrink-0">{stats.planning}</span>
      </div>

      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/70 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
          <span className="text-[11px] font-semibold text-emerald-600 uppercase tracking-tight truncate">Hoàn thành</span>
        </div>
        <span className="text-base font-bold text-emerald-600 leading-none shrink-0">{stats.completed}</span>
      </div>

      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/70 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <AlertTriangle size={14} className="text-rose-500 shrink-0" />
          <span className="text-[11px] font-semibold text-rose-600 uppercase tracking-tight truncate">Trễ hạn</span>
        </div>
        <span className="text-base font-bold text-rose-600 leading-none shrink-0">{stats.delayed}</span>
      </div>

      <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/70 shadow-2xs flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <DollarSign size={14} className="text-indigo-500 shrink-0" />
          <span className="text-[11px] font-semibold text-indigo-600 uppercase tracking-tight truncate">Ngân sách</span>
        </div>
        <span className="text-xs font-bold text-indigo-600 truncate font-mono leading-none shrink-0" title={`${stats.totalBudget.toLocaleString('vi-VN')} đ`}>
          {stats.totalBudget >= 1000000000
            ? `${(stats.totalBudget / 1000000000).toFixed(1)} tỷ`
            : stats.totalBudget >= 1000000
              ? `${(stats.totalBudget / 1000000).toFixed(0)} tr`
              : `${stats.totalBudget.toLocaleString('vi-VN')} đ`}
        </span>
      </div>
    </div>

    {/* Compact Action Toolbar */}
    <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/70 shadow-2xs mb-2.5 flex flex-wrap items-center justify-between gap-2">
      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
          <input
            type="text"
            placeholder={`Tìm ${getProjectTypeLabel(activeTab)} theo tên, mã, KH viết tắt, khách hàng, HĐ...`}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white font-medium text-slate-700"
        >
          <option value="All">Tất cả trạng thái</option>
          <option value="Chuẩn bị">Chuẩn bị</option>
          <option value="Đang triển khai">Đang triển khai</option>
          <option value="Tạm dừng">Tạm dừng</option>
          <option value="Hủy bỏ">Hủy bỏ</option>
          <option value="Hoàn thành">Hoàn thành</option>
        </select>
      </div>

      {/* View Switcher and Add Button */}
      <div className="flex items-center gap-2">
        <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200/60">
          <button
            onClick={() => setViewMode("grid")}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${viewMode === "grid"
              ? "bg-white text-slate-800 shadow-xs"
              : "text-slate-500 hover:text-slate-800 hover:bg-white/50"
              }`}
          >
            <LayoutGrid size={13} />
            <span>Thẻ</span>
          </button>
          <button
            onClick={() => setViewMode("table")}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer flex items-center gap-1 ${viewMode === "table"
              ? "bg-white text-slate-800 shadow-xs"
              : "text-slate-500 hover:text-slate-800 hover:bg-white/50"
              }`}
          >
            <List size={13} />
            <span>Bảng</span>
          </button>
        </div>

        {/* Automatic Cloud Sync Status Indicator */}
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 bg-emerald-50/90 border border-emerald-200/80 rounded-lg text-[11px] font-semibold text-emerald-700">
          <Cloud size={13} className="text-emerald-600" />
          <span>Đồng bộ Cloud</span>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        </div>

        <button
          onClick={handleOpenCreateModal}
          className="flex items-center justify-center gap-1.5 px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium text-xs transition shadow-xs hover:shadow-sm cursor-pointer shrink-0"
        >
          <Plus size={14} />
          <span>Thêm Dự Án Mới</span>
        </button>
      </div>
    </div>

    {/* Projects Grid / Table */}
    {filteredProjects.length === 0 ? (
      <div className="bg-white rounded-2xl border border-slate-200/60 p-12 text-center shadow-sm">
        <FolderOpen size={48} className="mx-auto text-slate-300 mb-4" />
        <h3 className="text-lg font-bold text-slate-800">Không tìm thấy dự án nào trong mục "{getProjectTypeLabel(activeTab)}"</h3>
        <p className="text-sm text-slate-500 mt-1">Thử thay đổi từ khóa tìm kiếm hoặc nhấn nút "Thêm Dự Án Mới" để khởi tạo.</p>
        <button
          onClick={handleOpenCreateModal}
          className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 hover:bg-blue-100 rounded-xl text-sm font-semibold transition cursor-pointer"
        >
          <Plus size={16} />
          <span>Khởi tạo {getProjectTypeLabel(activeTab)} đầu tiên</span>
        </button>
      </div>
    ) : viewMode === "grid" ? (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {filteredProjects.map((project) => {
          const customerShort = getCustomerShortName(project);
          const overdue = isProjectOverdue(project);
          return (
            <Link
              key={project.id}
              href={`/projects/${project.id}`}
              className="group bg-white rounded-xl border border-slate-200/70 shadow-2xs hover:shadow-md hover:border-blue-300 transition duration-200 flex flex-col justify-between overflow-hidden"
            >
              <div className="p-3.5">
                {/* Badge and Code */}
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-[11px] font-mono font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded truncate">
                      {project.code}
                    </span>
                    {customerShort && (
                      <span className="text-[10px] font-bold text-teal-800 bg-teal-50 border border-teal-200/80 px-1.5 py-0.5 rounded truncate">
                        {customerShort}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {project.stage && (
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${getStageBadgeClass(project.stage)}`}>
                        {project.stage}
                      </span>
                    )}
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getStatusBadgeClass(project.status)}`}>
                      {getStatusLabel(project.status)}
                    </span>
                  </div>
                </div>

                {/* Project Title */}
                <h3 className="text-sm font-bold text-slate-800 group-hover:text-blue-600 transition line-clamp-1 mb-1" title={project.name}>
                  {project.name}
                </h3>

                {/* Description */}
                <p className="text-xs text-slate-500 line-clamp-1 mb-2.5">
                  {project.description || "Dự án triển khai dịch vụ hệ thống CNTT."}
                </p>

                {/* Meta details */}
                <div className="space-y-1.5 border-t border-slate-100 pt-2.5 mb-2.5">
                  {/* Customer */}
                  <div className="flex items-center gap-1.5 text-[11.5px] text-slate-600">
                    <Building2 size={12} className="text-slate-400 shrink-0" />
                    <span className="font-medium text-slate-700 truncate" title={project.customer || ""}>
                      {project.customer || "Chưa chọn khách hàng"}
                    </span>
                  </div>
                  {/* Contract */}
                  {project.contractNo && (
                    <div className="flex items-center gap-1.5 text-[11.5px] text-slate-600">
                      <FileText size={12} className="text-indigo-500 shrink-0" />
                      <span className="text-indigo-700 font-medium truncate">{project.contractNo}</span>
                    </div>
                  )}
                  {/* Opportunity */}
                  {project.opportunityCode && (
                    <div className="flex items-center gap-1.5 text-[11.5px] text-slate-600">
                      <Target size={12} className="text-amber-500 shrink-0" />
                      <span className="text-amber-700 font-medium truncate">{project.opportunityCode}</span>
                    </div>
                  )}
                  {/* Manager */}
                  <div className="flex items-center gap-1.5 text-[11.5px] text-slate-600">
                    <User size={12} className="text-slate-400 shrink-0" />
                    <span className="truncate">PM: <span className="font-medium text-slate-700">{project.manager || "Chưa phân công"}</span></span>
                  </div>
                  {/* Start & End Date */}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                    <span className="flex items-center gap-1 truncate">
                      <Calendar size={11} className="text-slate-400 shrink-0" />
                      <span>BĐ: {formatDate(project.startDate)}</span>
                    </span>
                    <span className={`shrink-0 ${overdue ? "text-rose-600 font-semibold" : "text-slate-600"}`}>
                      KT: {formatDate(project.endDate)}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div>
                  <div className="flex justify-between items-center text-[11px] font-semibold mb-1">
                    <span className="text-slate-500">Tiến độ</span>
                    <span className="text-blue-600">{project.progress || 0}%</span>
                  </div>
                  <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-blue-600 h-full rounded-full transition-all duration-500"
                      style={{ width: `${project.progress || 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Card Footer Statistics */}
              <div className="bg-slate-50/50 border-t border-slate-100 px-3.5 py-2 flex items-center justify-between text-[11px] text-slate-400">
                <div className="flex items-center gap-2.5">
                  <span className="flex items-center gap-1" title="Tác vụ">
                    <CheckSquare size={12} className="text-slate-400" />
                    <span>{project.plan?.length || 0}</span>
                  </span>
                  <span className="flex items-center gap-1" title="Cột mốc">
                    <Flag size={12} className="text-slate-400" />
                    <span>{project.timeline?.length || 0}</span>
                  </span>
                  <span className="flex items-center gap-1" title="Tài liệu">
                    <FileText size={12} className="text-slate-400" />
                    <span>{project.documents?.length || 0}</span>
                  </span>
                  <span className="flex items-center gap-1" title="Nhật ký">
                    <MessageSquare size={12} className="text-slate-400" />
                    <span>{project.diary?.length || 0}</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {canDeleteProject && (
                    <button
                      onClick={(e) => handleDelete(project.id, e)}
                      className="p-1 hover:text-red-500 hover:bg-red-50 rounded transition duration-150 cursor-pointer"
                      title="Xóa dự án"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}
                  <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform text-slate-400 group-hover:text-blue-500" />
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    ) : (
      <div className="space-y-1.5">
        {/* Table Control Strip (matching Ticket Management Table) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            {canDeleteProject && selectedRowIds.length > 0 && (
              <button
                type="button"
                onClick={handleBulkDelete}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition cursor-pointer"
              >
                <Trash2 size={12} />
                <span>Xóa đã chọn ({selectedRowIds.length})</span>
              </button>
            )}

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
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                  lockedColKey === selectedColKey
                    ? "bg-amber-500 hover:bg-amber-600 text-white border-amber-600"
                    : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200 hover:border-teal-500"
                }`}
                title={
                  lockedColKey === selectedColKey
                    ? `Mở khóa cột ${PROJECT_COL_LABELS[selectedColKey]}`
                    : `Khóa cột đến "${PROJECT_COL_LABELS[selectedColKey]}" khi cuộn ngang`
                }
              >
                {lockedColKey === selectedColKey ? (
                  <>
                    <Unlock size={12} className="shrink-0 text-white" />
                    <span>Mở khóa ({PROJECT_COL_LABELS[selectedColKey]})</span>
                  </>
                ) : (
                  <>
                    <Lock size={12} className="shrink-0 text-teal-600" />
                    <span>Khóa cột: <b>{PROJECT_COL_LABELS[selectedColKey]}</b></span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleResetColumns}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 transition cursor-pointer"
              title="Khôi phục thứ tự và độ rộng cột mặc định"
            >
              <RotateCcw size={11} />
              <span>Đặt lại cột</span>
            </button>
          </div>

          <div className="text-[11px] text-slate-500 hidden sm:block">
            💡 <span className="font-medium text-slate-600">Bấm cột để chọn khóa</span> • <span className="font-medium text-slate-600">Kéo thả tiêu đề</span> để đổi vị trí • <span className="font-medium text-slate-600">Kéo viền phải</span> để chỉnh kích thước
          </div>
        </div>

        {/* Ticket-Style Table Card with Vertical & Horizontal Grid Borders */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-250px)] min-h-[360px]">
            <table className="w-full text-sm text-left border-collapse font-normal table-fixed">
              <thead className="sticky top-0 z-20">
                <tr className="bg-slate-50 divide-x divide-slate-200">
                  {/* Select All Checkbox */}
                  <th
                    style={{
                      width: `${colWidths.select}px`,
                      minWidth: `${colWidths.select}px`,
                      left: isProjectColFrozen("select") ? 0 : undefined
                    }}
                    className={`px-3 py-2.5 text-center sticky top-0 bg-slate-50 border-b border-r border-slate-200 ${
                      isProjectColFrozen("select") ? "z-30 left-0" : "z-20"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={
                        paginatedProjects.length > 0 &&
                        paginatedProjects.every((p) => selectedRowIds.includes(p.id))
                      }
                      onChange={() => {
                        const pageIds = paginatedProjects.map((p) => p.id);
                        const isAllPageSelected = pageIds.every((id) => selectedRowIds.includes(id));
                        if (isAllPageSelected) {
                          setSelectedRowIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                        } else {
                          setSelectedRowIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                        }
                      }}
                      className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                    />
                  </th>

                  {/* Dynamic Draggable, Lockable & Resizable Column Headers */}
                  {columnOrder.map((colKey) => {
                    const label = PROJECT_COL_LABELS[colKey];
                    const isDragging = draggedColKey === colKey;
                    const isDragOver = dragOverColKey === colKey;
                    const isFrozen = isProjectColFrozen(colKey);
                    const isLastFrozen = isLastProjectFrozenCol(colKey);
                    const leftOffset = getProjectColLeftOffset(colKey);
                    const isSelected = selectedColKey === colKey;

                    return (
                      <th
                        key={colKey}
                        draggable
                        onDragStart={(e) => handleHeaderDragStart(e, colKey)}
                        onDragOver={(e) => handleHeaderDragOver(e, colKey)}
                        onDrop={(e) => handleHeaderDrop(e, colKey)}
                        onDragEnd={() => {
                          setDraggedColKey(null);
                          setDragOverColKey(null);
                        }}
                        onClick={() => setSelectedColKey(colKey)}
                        style={{
                          width: `${colWidths[colKey] || 130}px`,
                          minWidth: `${colWidths[colKey] || 130}px`,
                          left: isFrozen ? `${leftOffset}px` : undefined
                        }}
                        className={`relative px-3 py-2.5 text-sm font-medium text-slate-700 normal-case whitespace-nowrap sticky top-0 transition-colors select-none cursor-pointer group ${
                          isFrozen ? "z-30 bg-slate-100" : "z-20 bg-slate-50"
                        } ${
                          isSelected ? "ring-2 ring-inset ring-teal-500 font-bold bg-teal-50/80 text-teal-950" : ""
                        } ${
                          isLastFrozen
                            ? "shadow-[3px_0_6px_-2px_rgba(0,0,0,0.15)] border-r-2 border-slate-300"
                            : "border-r border-slate-200"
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
                          <GripVertical
                            size={12}
                            className="text-slate-300 opacity-0 group-hover:opacity-100 transition shrink-0 cursor-grab"
                          />
                        </div>
                        <div
                          draggable={false}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            handleResizeMouseDown(colKey, e);
                          }}
                          className="absolute top-0 right-0 h-full w-2 cursor-col-resize hover:bg-teal-500/50 active:bg-teal-600 transition-colors z-40"
                        />
                      </th>
                    );
                  })}

                  {/* Actions Header */}
                  <th
                    style={{ width: `${colWidths.actions}px`, minWidth: `${colWidths.actions}px` }}
                    className="px-2 py-2.5 text-center text-sm font-medium text-slate-700 whitespace-nowrap relative sticky top-0 z-20 bg-slate-50 border-b border-slate-200"
                  >
                    Thao tác
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200 text-slate-700 text-sm font-normal">
                {paginatedProjects.map((project) => {
                  const isSelectedRow = selectedProjectId === project.id;
                  const isSelectFrozen = isProjectColFrozen("select");

                  return (
                    <tr
                      key={project.id}
                      onClick={() => setSelectedProjectId(project.id)}
                      onDoubleClick={() => router.push(`/projects/${project.id}`)}
                      className={`group transition text-sm font-normal divide-x divide-slate-200 cursor-pointer ${
                        isSelectedRow ? "bg-[#FEF3C7] hover:bg-[#FDE68A]" : "hover:bg-slate-50/70"
                      }`}
                    >
                      {/* Checkbox */}
                      <td
                        style={{
                          width: `${colWidths.select}px`,
                          minWidth: `${colWidths.select}px`,
                          left: isSelectFrozen ? 0 : undefined
                        }}
                        className={`px-3 py-2 text-center whitespace-nowrap border-b border-slate-200 ${
                          isSelectFrozen
                            ? `sticky left-0 z-10 ${isSelectedRow ? "bg-[#FEF3C7]" : "bg-white group-hover:bg-slate-50"}`
                            : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selectedRowIds.includes(project.id)}
                          onChange={(e) => {
                            e.stopPropagation();
                            setSelectedRowIds((prev) =>
                              prev.includes(project.id)
                                ? prev.filter((id) => id !== project.id)
                                : [...prev, project.id]
                            );
                          }}
                          className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
                        />
                      </td>

                      {/* Dynamic Columns */}
                      {columnOrder.map((colKey) => renderProjectCell(colKey, project, isSelectedRow))}

                      {/* Actions */}
                      <td
                        style={{ width: `${colWidths.actions}px`, minWidth: `${colWidths.actions}px` }}
                        className={`px-2 py-2 whitespace-nowrap border-b border-slate-200 ${
                          isSelectedRow ? "bg-[#FEF3C7]" : ""
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1 text-slate-400">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              router.push(`/projects/${project.id}`);
                            }}
                            className="hover:text-teal-600 transition p-1.5 rounded-lg hover:bg-teal-50 cursor-pointer"
                            title="Xem & chỉnh sửa dự án"
                          >
                            <Pencil size={13} />
                          </button>
                          {canDeleteProject && (
                            <button
                              type="button"
                              onClick={(e) => handleDelete(project.id, e)}
                              className="hover:text-red-500 transition p-1.5 rounded-lg hover:bg-red-50 cursor-pointer"
                              title="Xóa dự án"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar (matching Ticket Management Table) */}
          <div className="flex items-center justify-between border-t border-slate-100 bg-white px-4 py-2 rounded-b-xl">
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
                {filteredProjects.length > 0 ? (safeCurrentPage - 1) * pageSize + 1 : 0} –{" "}
                {Math.min(safeCurrentPage * pageSize, filteredProjects.length)} của {filteredProjects.length} dự án
              </span>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                  disabled={safeCurrentPage === 1}
                  className={`p-1.5 rounded-lg border border-slate-200 transition ${
                    safeCurrentPage === 1
                      ? "opacity-30 pointer-events-none"
                      : "hover:bg-slate-50 text-slate-600 cursor-pointer"
                  }`}
                >
                  <ChevronLeft size={14} />
                </button>

                {Array.from({ length: totalPages }).map((_, i) => {
                  const pageNum = i + 1;
                  const isSelected = pageNum === safeCurrentPage;
                  return (
                    <button
                      type="button"
                      key={pageNum}
                      onClick={() => setCurrentPage(pageNum)}
                      className={`min-w-[28px] h-7 rounded-lg text-xs font-bold transition border cursor-pointer ${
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
                  type="button"
                  onClick={() => setCurrentPage((prev) => Math.min(totalPages, prev + 1))}
                  disabled={safeCurrentPage === totalPages}
                  className={`p-1.5 rounded-lg border border-slate-200 transition ${
                    safeCurrentPage === totalPages
                      ? "opacity-30 pointer-events-none"
                      : "hover:bg-slate-50 text-slate-600 cursor-pointer"
                  }`}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    )}

    {/* Modal: Create Project */}
    {isModalOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
        <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[92vh] overflow-y-auto border border-slate-100 animate-scale-in">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white z-10">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
                <Plus size={20} />
              </div>
              <div>
                <h3 className="font-bold text-slate-800 text-lg">Khởi Tạo Dự Án Mới</h3>
                <p className="text-xs text-slate-500">Tạo dự án triển khai và liên kết thông tin khách hàng</p>
              </div>
            </div>
            <button
              onClick={() => setIsModalOpen(false)}
              className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition"
            >
              <X size={18} />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-sm flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Row 1: Tên dự án (người tạo điền) & Loại dự án */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Tên dự án <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  placeholder="Nhập tên dự án..."
                  required
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Loại dự án <span className="text-red-500">*</span>
                </label>
                <select
                  name="projectType"
                  value={formData.projectType}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white cursor-pointer font-medium text-slate-700"
                >
                  <option value="professional">DA chuyên nghiệp</option>
                  <option value="poc">DA POC</option>
                  <option value="commercial">DA TM đơn thuần</option>
                  <option value="internal">DA nội bộ</option>
                </select>
              </div>
            </div>

            {/* Row 2: Khách hàng & Mã dự án */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Khách hàng
                </label>
                <CustomerSearchSelect
                  value={formData.customerId}
                  onChange={(val) => handleCustomerChange(val)}
                  customers={customers}
                  placeholder="-- Chọn khách hàng --"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Mã dự án <span className="text-slate-400 font-normal">(Tự điền từ Cơ hội / Hợp đồng)</span>
                </label>
                <input
                  type="text"
                  name="code"
                  value={formData.code}
                  onChange={handleInputChange}
                  placeholder="VD: PROJ-2026-001 hoặc mã từ Cơ hội/HĐ"
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm transition font-mono uppercase bg-slate-50/50"
                />
              </div>
            </div>

            {/* Row 3: Option chọn Cơ hội hoặc Hợp đồng (Chỉ chọn 1 trong 2) */}
            <div className="space-y-2 p-3.5 bg-slate-50/70 border border-slate-200/80 rounded-2xl">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wide flex items-center gap-1.5">
                  <span>Liên kết dự án từ</span>
                  <span className="text-red-500">*</span>
                  <span className="text-[11px] text-slate-400 font-normal lowercase">(chọn 1 trong 2)</span>
                </label>

                {/* Radio Option Buttons */}
                <div className="inline-flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-2xs gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setLinkSource("contract");
                      setFormData(prev => ({
                        ...prev,
                        opportunityId: "",
                        opportunityCode: "",
                        opportunityName: "",
                        code: customerContracts.find(c => c.id === prev.contractId)?.project_id ||
                          customerContracts.find(c => c.id === prev.contractId)?.code ||
                          customerContracts.find(c => c.id === prev.contractId)?.contract_no ||
                          ""
                      }));
                    }}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer flex items-center gap-1.5 ${linkSource === "contract"
                      ? "bg-blue-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                      }`}
                  >
                    <FileText size={13} />
                    <span>Hợp đồng (Contract)</span>
                    {customerContracts.length > 0 && (
                      <span className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${linkSource === "contract" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                        }`}>
                        {customerContracts.length}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setLinkSource("opportunity");
                      setFormData(prev => ({
                        ...prev,
                        contractId: "",
                        contractNo: "",
                        code: customerOpportunities.find(o => o.id === prev.opportunityId)?.code || ""
                      }));
                    }}
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer flex items-center gap-1.5 ${linkSource === "opportunity"
                      ? "bg-amber-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                      }`}
                  >
                    <Sparkles size={13} />
                    <span>Cơ hội (Opportunity)</span>
                    {customerOpportunities.length > 0 && (
                      <span className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${linkSource === "opportunity" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                        }`}>
                        {customerOpportunities.length}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* Searchable Dropdown tương ứng với Option đã chọn */}
              {linkSource === "contract" ? (
                <div className="space-y-2">
                  <ContractSearchSelect
                    value={formData.contractId}
                    valueKey="id"
                    onChange={(id, contr) => handleContractChange(id, contr)}
                    contracts={customerContracts}
                    allContracts={allContracts}
                    hasCustomerFilter={Boolean(formData.customerId)}
                    loading={loadingLinks}
                    placeholder={
                      formData.customerId
                        ? `-- Tìm và chọn hợp đồng (${customerContracts.length} HĐ của KH / ${allContracts.length} toàn bộ) --`
                        : `-- Tìm và chọn hợp đồng theo số HĐ, Project ID, nội dung (${allContracts.length} HĐ) --`
                    }
                  />
                  {(() => {
                    const picked =
                      customerContracts.find((c) => c.id === formData.contractId) ||
                      allContracts.find((c) => c.id === formData.contractId);
                    if (!picked) return null;
                    const diffEndUser =
                      picked.end_user &&
                      picked.customer &&
                      picked.end_user.trim().toLowerCase() !== picked.customer.trim().toLowerCase();
                    return (
                      <div className="px-3 py-2 rounded-xl bg-white border border-blue-200/80 text-[11.5px] space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-bold text-blue-700">
                            {picked.contract_no || picked.code}
                          </span>
                          {picked.project_id && (
                            <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono font-bold">
                              {picked.project_id}
                            </span>
                          )}
                          {picked.service && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                              {picked.service}
                            </span>
                          )}
                          {picked.status && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                              {picked.status}
                            </span>
                          )}
                          {(picked.signed_date || picked.expiry_date) && (
                            <span className="text-[10.5px] text-slate-500 ml-auto">
                              {picked.signed_date || "?"} → {picked.expiry_date || "?"}
                            </span>
                          )}
                        </div>
                        {picked.description && (
                          <p className="text-slate-700 leading-snug">{picked.description}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500">
                          {picked.customer && <span>KH ký HĐ: <strong className="text-slate-700">{picked.customer}</strong></span>}
                          {diffEndUser && <span>End User: <strong className="text-teal-700">{picked.end_user}</strong></span>}
                          {picked.am && <span>AM: <strong className="text-slate-700">{picked.am}</strong></span>}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <div>
                  <OpportunitySearchSelect
                    value={formData.opportunityId}
                    onChange={(id, opp) => handleOpportunityChange(id, opp)}
                    opportunities={customerOpportunities}
                    allOpportunities={allOpportunities}
                    hasCustomerFilter={Boolean(formData.customerId)}
                    loading={loadingLinks}
                    placeholder={
                      formData.customerId
                        ? `-- Tìm và chọn cơ hội (${customerOpportunities.length} cơ hội của KH / ${allOpportunities.length} toàn bộ) --`
                        : `-- Tìm và chọn cơ hội theo mã, tên cơ hội (${allOpportunities.length} cơ hội) --`
                    }
                  />
                </div>
              )}
            </div>

            {/* Row 4: PM (Đã bỏ ngân sách dự toán) */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Chủ nhiệm dự án (PM)
              </label>
              <StaffSearchSelect
                value={formData.manager}
                onChange={(val) => setFormData(prev => ({ ...prev, manager: val }))}
                staffList={staffList}
                placeholder="-- Tìm và chọn chủ nhiệm dự án (PM) --"
              />
            </div>

            {/* Row 5: Dates */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Ngày bắt đầu <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  name="startDate"
                  value={formData.startDate}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Ngày kết thúc <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  name="endDate"
                  value={formData.endDate}
                  onChange={handleInputChange}
                  required
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm transition"
                />
              </div>
            </div>

            {/* Row 6: Status & Stage */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Trạng thái khởi tạo
                </label>
                <select
                  name="status"
                  value={formData.status}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white cursor-pointer"
                >
                  {PROJECT_STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value} disabled={opt.value === "Hoàn thành"}>
                      {opt.label}{opt.value === "Hoàn thành" ? " (cần 100% tiến độ)" : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                  Giai đoạn khởi tạo
                </label>
                <select
                  name="stage"
                  value={formData.stage}
                  onChange={handleInputChange}
                  className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm bg-white cursor-pointer"
                >
                  {PROJECT_STAGE_OPTIONS.map((stg) => (
                    <option key={stg} value={stg}>{stg}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Row 7: Description */}
            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Mô tả dự án
              </label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleInputChange}
                placeholder="Ghi tóm tắt mục tiêu, phạm vi triển khai của dự án..."
                rows={3}
                className="w-full px-3 py-2.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm transition resize-none"
              />
            </div>

            {/* Buttons */}
            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-5 py-2.5 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-medium transition text-sm cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 rounded-xl text-white font-medium transition text-sm cursor-pointer"
              >
                Tạo Dự Án
              </button>
            </div>
          </form>
        </div>
      </div>
    )}
  </MainLayout>
);
}
