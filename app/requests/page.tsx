"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import MainLayout from "@/components/layout/main-layout";
import { 
  fetchRequests, 
  getStoredRequests,
  createRequest, 
  updateRequest, 
  deleteRequest, 
  RequestTask,
  ticketRowToRequest,
  getDeletedRequestIds,
  addDeletedRequestId
} from "@/lib/request-operations";
import { fetchNhanSu, NhanSu } from "@/lib/nhan-su-operations";
import { fetchAllTickets, updateServiceTicket, createServiceRequest, deleteServiceTicket, ServiceTicket } from "@/lib/portal-operations";
import { fetchCustomers, Customer } from "@/lib/customer-operations";
import CustomerSearchSelect from "@/components/common/customer-search-select";
import StaffSearchSelect from "@/components/common/staff-search-select";
import MaintenanceSearchSelect from "@/components/common/maintenance-search-select";
import { fetchContractsByCustomer, fetchContracts, Contract } from "@/lib/contract-operations";
import { fetchProjects, Project } from "@/lib/project-operations";
import AttachmentUploader from "@/components/common/attachment-uploader";
import { AttachedFile } from "@/lib/storage-service";
import { getCurrentUser, canDeleteResource, UserSession } from "@/lib/auth-operations";
import {
  canCreateCustomerRequestRole,
  canCreateServiceRequestRole,
  canCreateTaskRequestRole,
  canCreateTicketRole,
} from "@/lib/permission-matrix";
import { supabase } from "@/lib/supabase";
import { invalidateCache } from "@/lib/cache";
import { 
  Search, 
  Plus, 
  Pencil, 
  Trash2, 
  Clock, 
  AlertCircle, 
  X, 
  Inbox, 
  Filter, 
  Users, 
  CheckSquare, 
  Check, 
  FileText,
  Tag, 
  Calendar,
  Link as LinkIcon,
  ExternalLink,
  Paperclip,
  Briefcase,
  Eye,
  EyeOff,
  Maximize2,
  Minimize2
} from "lucide-react";

const TT_TYPE_OPTIONS = [
  "Xử Lý Sự Cố",
  "Hỗ Trợ Kỹ Thuật",
  "Tư Vấn Kỹ Thuật",
  "Bảo Trì",
  "Triển Khai Dự Án"
];

export const parseServerDate = (dateInput?: string | Date | null): Date | null => {
  if (!dateInput) return null;
  if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? null : dateInput;

  try {
    const s = String(dateInput).trim();
    if (!s) return null;

    // If it has timezone offset or 'Z' (e.g. Supabase created_at ISO strings)
    if (s.endsWith("Z") || /[+-]\d{2}(:?\d{2})?$/.test(s)) {
      const d = new Date(s);
      return isNaN(d.getTime()) ? null : d;
    }

    // If it's a server UTC timestamp (e.g. contains microseconds like .123456 or millis .308)
    if (/\.\d{3,6}/.test(s)) {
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

const getLocalDateTimeString = (dateInput?: Date | string | null): string => {
  if (dateInput === undefined) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
  if (!dateInput) return "";
  const d = parseServerDate(dateInput);
  if (!d) return typeof dateInput === "string" ? dateInput : "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function RequestsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"customer" | "service" | "task">("customer");
  
  // Data States
  const [requests, setRequests] = useState<RequestTask[]>([]);
  const [staffList, setStaffList] = useState<NhanSu[]>([]);
  const [customerTickets, setCustomerTickets] = useState<ServiceTicket[]>([]);
  const [dbCustomers, setDbCustomers] = useState<Customer[]>([]);
  const [allContracts, setAllContracts] = useState<Contract[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  
  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  // Highlight selected row across wide horizontal tables
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const toggleSelectRow = (rowKey: string) => {
    setSelectedRowId((prev) => (prev === rowKey ? null : rowKey));
  };

  // Helper to find linked ticket and resolve synchronized data (Request Time, Status, Complete Time)
  const findLinkedTicket = (t: ServiceTicket) => {
    if (!customerTickets || customerTickets.length === 0) return null;
    if (t.document_link) {
      const doc = t.document_link.trim();
      const found = customerTickets.find(x => 
        (x.ticket_id.startsWith("TK-") || !x.ticket_id.startsWith("TH-")) &&
        (x.ticket_id.toUpperCase() === doc.toUpperCase() || x.id === doc)
      );
      if (found) return found;
    }
    const crCode = t.ticket_id.replace(/^TH-/, "CR-").toUpperCase();
    const thCode = t.ticket_id.replace(/^CR-/, "TH-").toUpperCase();
    const rawId = t.ticket_id.toUpperCase();
    const foundByReqCode = customerTickets.find(x => {
      if (!x.ticket_id.startsWith("TK-")) return false;
      const rc = ((x as any).request_code || "").toUpperCase();
      return rc === crCode || rc === thCode || rc === rawId;
    });
    if (foundByReqCode) return foundByReqCode;

    const foundByRemark = customerTickets.find(x => {
      if (!x.ticket_id.startsWith("TK-")) return false;
      const remark = (x.remark || "").toUpperCase();
      return remark.includes(crCode) || remark.includes(rawId) || (t.id && remark.includes(t.id));
    });
    return foundByRemark || null;
  };

  const getRequestLinkedData = (t: ServiceTicket) => {
    const linked = findLinkedTicket(t);
    const requestTime = linked?.request_time || (linked as any)?.requestTime || null;
    // Trạng thái của yêu cầu bắt buộc lấy theo trạng thái của ticket liên kết.
    // Nếu ticket liên kết đã bị xóa (document_link trỏ tới TK- không còn tồn tại), trả về "New" và bỏ liên kết.
    const hasOrphanedTicketLink = !linked && Boolean(t.document_link && t.document_link.trim().toUpperCase().startsWith("TK-"));
    let rawStatus = linked
      ? (linked.tt_status || "New")
      : hasOrphanedTicketLink
      ? "New"
      : (t.tt_status || "New");
    if (rawStatus.toLowerCase() === "resolved") rawStatus = "Completed";
    if (rawStatus.toLowerCase() === "in progress") rawStatus = "In progress";
    const status = rawStatus;
    const completeTime = linked
      ? ((linked as any)?.tt_close_time || (linked as any)?.close_time || linked?.end_time || null)
      : (hasOrphanedTicketLink ? null : (t.end_time || null));
    const linkedCode = linked ? linked.ticket_id : null;

    return { linked, requestTime, status, completeTime, linkedCode };
  };

  // Modal States
  const [currentUserRole, setCurrentUserRole] = useState<UserSession["role"] | null>(null);
  const canDeleteRequest = canDeleteResource(currentUserRole, "request");
  const canCreateTicket = canCreateTicketRole(currentUserRole);
  const canCreateSR = canCreateServiceRequestRole(currentUserRole);
  const canCreateCR = canCreateCustomerRequestRole(currentUserRole);
  const canCreateTR = canCreateTaskRequestRole(currentUserRole);

  // Bottom split panes visibility ("Đang xử lý" & "Đã xử lý xong")
  const [showInProgressPane, setShowInProgressPane] = useState(true);
  const [showCompletedPane, setShowCompletedPane] = useState(true);

  const handleToggleInProgressPane = () => {
    if (showInProgressPane && !showCompletedPane) {
      setShowCompletedPane(true);
      return;
    }
    setShowInProgressPane((prev) => !prev);
  };

  const handleToggleCompletedPane = () => {
    if (showCompletedPane && !showInProgressPane) {
      setShowInProgressPane(true);
      return;
    }
    setShowCompletedPane((prev) => !prev);
  };

  const handleFocusBottomPane = (pane: "in_progress" | "completed" | "both") => {
    if (pane === "both") {
      setShowInProgressPane(true);
      setShowCompletedPane(true);
    } else if (pane === "in_progress") {
      setShowInProgressPane(true);
      setShowCompletedPane(false);
    } else {
      setShowInProgressPane(false);
      setShowCompletedPane(true);
    }
  };

  const renderBottomPaneHeaderControls = (variant: TableVariant | boolean) => {
    const isInProgress = variant === "in_progress";
    const isCompleted = variant === "completed";
    if (!isInProgress && !isCompleted) return null;

    const bothVisible = showInProgressPane && showCompletedPane;

    if (!bothVisible) {
      return (
        <button
          type="button"
          onClick={() => handleFocusBottomPane("both")}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 text-[11px] font-medium transition cursor-pointer"
          title="Hiển thị lại cả 2 cửa sổ Đang xử lý và Đã xử lý xong"
        >
          <Minimize2 size={12} />
          <span>Hiện cả 2</span>
        </button>
      );
    }

    return (
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => handleFocusBottomPane(isInProgress ? "in_progress" : "completed")}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-teal-50 text-slate-600 hover:text-teal-700 hover:border-teal-200 text-[11px] font-medium transition cursor-pointer"
          title="Phóng to cửa sổ này (ẩn cửa sổ còn lại)"
        >
          <Maximize2 size={12} />
          <span>Mở rộng</span>
        </button>
        <button
          type="button"
          onClick={() =>
            isInProgress ? handleToggleInProgressPane() : handleToggleCompletedPane()
          }
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-[11px] font-medium transition cursor-pointer"
          title="Ẩn cửa sổ này để mở rộng cửa sổ còn lại"
        >
          <EyeOff size={12} />
          <span>Ẩn</span>
        </button>
      </div>
    );
  };

  useEffect(() => {
    setCurrentUserRole(getCurrentUser()?.role ?? null);
  }, []);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingRequest, setEditingRequest] = useState<RequestTask | null>(null);
  const [editingCustomerTicket, setEditingCustomerTicket] = useState<ServiceTicket | null>(null);
  const [error, setError] = useState("");
  
  const [formData, setFormData] = useState({
    code: "",
    title: "",
    type: "Triển khai dịch vụ" as RequestTask["type"],
    taskCategory: "Ticket", // 'Ticket' | 'Triển khai' | 'Bảo Trì' | 'Khác'
    taskRefCode: "",
    taskRefTitle: "",
    soKy: "",
    requestTime: "",
    deadlineTime: "",
    actualCompleteTime: "",
    description: "",
    requester: "",
    assignee: "",
    follower: "",
    startTime: "",
    receiveTime: "",
    completeTime: "",
    status: "New" as RequestTask["status"],
    customerId: "",
    customerName: "",
    projectId: "",
    projectName: "",
    contractLink: "",
    attachedFiles: [] as AttachedFile[]
  });

  // Customer On-Behalf Modal States
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerContracts, setCustomerContracts] = useState<Contract[]>([]);
  const [customerFormData, setCustomerFormData] = useState({
    customerId: "",
    title: "",
    description: "",
    tt_type: "",
    category: "",
    priority: "Medium",
    contract_no: "",
    incident_start_time: getLocalDateTimeString(),
    affected_service: "",
    requester: "",
    assigned: "",
    receive_time: getLocalDateTimeString(),
    end_time: "",
    tt_status: "New"
  });

  // Check URL parameters for search filter, tab selection, or auto-creating task request from ticket
  useEffect(() => {
    const handleUrlSearch = () => {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const searchParam = params.get("search") || params.get("code") || "";
        const tabParam = params.get("tab");
        const createParam = params.get("create");
        const ticketIdParam = params.get("ticketId") || params.get("ticketCode") || "";
        const ttTitleParam = params.get("ttTitle") || "";
        const titleParam = params.get("title") || "";
        const tokenParam = params.get("token") || params.get("t") || "";
        const assigneeParam = params.get("assignee") || params.get("assigned") || "";
        const followerParam = params.get("follower") || params.get("following") || "";
        const customerIdParam = params.get("customerId") || "";
        const customerNameParam = params.get("customerName") || "";
        const startTimeParam = params.get("startTime") || "";
        const descParam = params.get("description") || params.get("desc") || "";

        let hasParams = false;

        if (tabParam === "task") {
          setActiveTab("task");
          hasParams = true;
        } else if (tabParam === "service") {
          setActiveTab("service");
          hasParams = true;
        } else if (tabParam === "customer") {
          setActiveTab("customer");
          hasParams = true;
        }

        if (searchParam) {
          hasParams = true;
          const trimmed = searchParam.trim();
          setSearchQuery(trimmed);

          const upper = trimmed.toUpperCase();
          if (!tabParam) {
            if (upper.startsWith("SR-")) {
              setActiveTab("service");
            } else if (upper.startsWith("TR-")) {
              setActiveTab("task");
            } else if (upper.startsWith("TK-")) {
              setActiveTab("task");
            } else {
              setActiveTab("customer");
            }
          }
        }

        if (createParam === "task" && ticketIdParam) {
          hasParams = true;
          setActiveTab("task");

          // Kiểm tra xem token hoặc mã ticket này đã được xử lý (mở 1 lần) hay chưa
          const tokenKey = tokenParam ? `task_token_${tokenParam}` : `task_ticket_${ticketIdParam}`;
          const isConsumed = sessionStorage.getItem(tokenKey);

          if (!isConsumed) {
            // Đánh dấu đã dùng token này ngay lập tức để không bao giờ tự động mở lại khi back / đổi trang
            sessionStorage.setItem(tokenKey, "1");
            sessionStorage.setItem(`task_ticket_${ticketIdParam}`, "1");

            const nowLocal = getLocalDateTimeString();
            const currentUser = getCurrentUser();
            const defaultRequester = currentUser?.name || "";

            setEditingRequest(null);
            setFormData({
              code: "",
              title: titleParam || "", // Không chèn tiêu đề TT vào tiêu đề request!
              type: "Yêu cầu công việc",
              taskCategory: "Ticket",
              taskRefCode: ticketIdParam,
              taskRefTitle: ttTitleParam,
              soKy: "",
              requestTime: nowLocal,
              deadlineTime: "",
              actualCompleteTime: "",
              description: descParam || "",
              requester: defaultRequester,
              assignee: assigneeParam || "",
              follower: followerParam || "",
              startTime: startTimeParam ? getLocalDateTimeString(startTimeParam) : nowLocal,
              receiveTime: "",
              completeTime: "",
              status: "New",
              customerId: customerIdParam || "",
              customerName: customerNameParam || "",
              projectId: "",
              projectName: "",
              contractLink: "",
              attachedFiles: []
            });

            // Tự động load bổ sung người thực hiện / người theo dõi từ ticket nếu chưa có trong query
            if (ticketIdParam && (!assigneeParam || !followerParam)) {
              (async () => {
                try {
                  const { data: tkData } = await supabase
                    .from("tickets")
                    .select("assigned, following, customer_id, customer_name, start_time, description")
                    .or(`ticket_id.eq.${ticketIdParam},id.eq.${ticketIdParam}`)
                    .maybeSingle();
                  if (tkData) {
                    setFormData(prev => ({
                      ...prev,
                      assignee: prev.assignee || tkData.assigned || "",
                      follower: prev.follower || tkData.following || "",
                      customerId: prev.customerId || tkData.customer_id || "",
                      customerName: prev.customerName || tkData.customer_name || "",
                      startTime: (!startTimeParam && tkData.start_time) ? getLocalDateTimeString(tkData.start_time) : prev.startTime,
                      description: prev.description || tkData.description || "",
                    }));
                  }
                } catch (e) {
                  console.warn("Error loading ticket staff data:", e);
                }
              })();
            }

            setError("");
            setIsModalOpen(true);
          } else {
            // Đã mở hoặc hủy trước đó, giữ modal đóng
            setIsModalOpen(false);
          }
        } else if (!createParam) {
          // Khi người dùng bấm vào Yêu cầu từ sidebar hoặc điều hướng bình thường, đảm bảo modal luôn đóng
          setIsModalOpen(false);
          setIsCustomerModalOpen(false);
        }

        if (hasParams) {
          // Clean URL parameter so the filter does not persist across page transitions
          const cleanPath = tabParam === "task" ? "/requests?tab=task" : (tabParam ? `/requests?tab=${tabParam}` : window.location.pathname);
          window.history.replaceState({}, document.title, cleanPath);
          try {
            router.replace(cleanPath);
          } catch {
            // Ignore if router is busy
          }
        }
      }
    };

    handleUrlSearch();
    window.addEventListener("popstate", handleUrlSearch);
    return () => {
      window.removeEventListener("popstate", handleUrlSearch);
    };
  }, [router]);

  // Lắng nghe sự kiện click từ Sidebar để đảm bảo reset về bảng quản lý và đóng mọi modal tạo/sửa yêu cầu
  useEffect(() => {
    const handleSidebarNavigate = () => {
      setIsModalOpen(false);
      setIsCustomerModalOpen(false);
      setEditingRequest(null);
      setEditingCustomerTicket(null);
      setSearchQuery("");
      setError("");
      if (typeof window !== "undefined") {
        window.history.replaceState({}, document.title, "/requests");
        try {
          router.replace("/requests");
        } catch {
          // Ignore
        }
      }
    };

    window.addEventListener("sidebar-navigate-requests", handleSidebarNavigate);
    return () => {
      window.removeEventListener("sidebar-navigate-requests", handleSidebarNavigate);
    };
  }, [router]);

  const handleCloseTaskModal = () => {
    setIsModalOpen(false);
    setEditingRequest(null);
    setError("");
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const tokenParam = params.get("token") || params.get("t");
      const ticketIdParam = params.get("ticketId") || params.get("ticketCode") || "";
      if (tokenParam) {
        sessionStorage.setItem(`task_token_${tokenParam}`, "1");
      }
      if (ticketIdParam) {
        sessionStorage.setItem(`task_ticket_${ticketIdParam}`, "1");
      }
      const cleanPath = activeTab ? `/requests?tab=${activeTab}` : "/requests";
      window.history.replaceState({}, document.title, cleanPath);
      try {
        router.replace(cleanPath);
      } catch {
        // Ignore
      }
    }
  };

  // Load contracts when selected customer changes
  useEffect(() => {
    if (customerFormData.customerId) {
      fetchContractsByCustomer(customerFormData.customerId)
        .then(setCustomerContracts)
        .catch(err => console.error("Error loading contracts:", err));
    } else {
      setCustomerContracts([]);
    }
  }, [customerFormData.customerId]);

  const handleCustomerInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setCustomerFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleCustomerEditOpen = (ticket: ServiceTicket) => {
    setEditingCustomerTicket(ticket);
    
    // Extract contract no and requester from remark
    let contractNo = "";
    let requesterName = "";
    if (ticket.remark) {
      const contractMatch = ticket.remark.match(/Hợp đồng:\s*([^|]+)/i);
      if (contractMatch) contractNo = contractMatch[1].trim();

      const requesterMatch = ticket.remark.match(/Người yêu cầu:\s*([^|]+)/i);
      if (requesterMatch) requesterName = requesterMatch[1].trim();
    }
    
    // Split description and incident information if present
    let desc = ticket.description || "";
    const incidentInfoIndex = desc.indexOf("\n\n[Thông tin sự cố]");
    if (incidentInfoIndex !== -1) {
      desc = desc.substring(0, incidentInfoIndex);
    }

    const { linked, requestTime, status, completeTime } = getRequestLinkedData(ticket);

    setCustomerFormData({
      customerId: ticket.customer_id || (linked ? linked.customer_id : "") || "",
      title: ticket.title || "",
      description: desc,
      tt_type: ticket.tt_type || (linked ? linked.tt_type : "") || "",
      category: ticket.category || (linked ? linked.category : "") || "",
      priority: ticket.priority || (linked ? linked.priority : "Medium") || "Medium",
      contract_no: contractNo || (linked as any)?.contract_no || "",
      incident_start_time: getLocalDateTimeString((ticket as any).event_time || ticket.start_time || linked?.start_time),
      affected_service: ticket.hold_reason || (linked as any)?.hold_reason || "",
      requester: requesterName || ticket.creator_name || (linked as any)?.creator_name || "",
      assigned: ticket.assigned || (linked ? linked.assigned : "") || "",
      receive_time: getLocalDateTimeString(requestTime),
      end_time: getLocalDateTimeString(completeTime),
      tt_status: status
    });
    setError("");
    setIsCustomerModalOpen(true);
  };

  const handleCustomerCreateOpen = () => {
    const currentUser = getCurrentUser();
    if (!canCreateCustomerRequestRole(currentUser?.role)) {
      alert("Tài khoản Kỹ thuật không có quyền tạo yêu cầu hộ khách hàng, chỉ được tạo Task Request (TR).");
      return;
    }
    const matchedStaff = staffList.find(s => s.ten_nhan_su === currentUser?.name || s.email === currentUser?.email);
    const defaultAssigned = matchedStaff?.ten_nhan_su || currentUser?.name || "";

    setEditingCustomerTicket(null);
    setCustomerFormData({
      customerId: dbCustomers[0]?.id || "",
      title: "",
      description: "",
      tt_type: "",
      category: "",
      priority: "Medium",
      contract_no: "",
      incident_start_time: getLocalDateTimeString(),
      affected_service: "",
      requester: "",
      assigned: defaultAssigned,
      receive_time: getLocalDateTimeString(),
      end_time: "",
      tt_status: "New"
    });
    setError("");
    setIsCustomerModalOpen(true);
  };

  const handleCustomerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!customerFormData.customerId) {
      setError("Vui lòng chọn khách hàng.");
      return;
    }
    if (!customerFormData.title.trim()) {
      setError("Vui lòng nhập tiêu đề yêu cầu.");
      return;
    }
    if (!customerFormData.tt_type) {
      setError("Vui lòng chọn loại yêu cầu.");
      return;
    }
    if (!customerFormData.category) {
      setError("Vui lòng chọn danh mục.");
      return;
    }

    try {
      let finalDescription = customerFormData.description.trim();
      if (customerFormData.affected_service.trim()) {
        finalDescription += `\n\n[Dịch vụ bị ảnh hưởng]\n${customerFormData.affected_service.trim()}`;
      }

      const remarkParts: string[] = [];
      if (customerFormData.contract_no) remarkParts.push(`Hợp đồng: ${customerFormData.contract_no}`);
      if (customerFormData.requester.trim()) remarkParts.push(`Người yêu cầu: ${customerFormData.requester.trim()}`);

      // Format payload time ensuring local time string YYYY-MM-DDTHH:mm:ss without timezone shift
      const formatPayloadTime = (val?: string | null) => {
        if (!val || !val.trim()) return null;
        const v = val.trim();
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) {
          return `${v}:00`;
        }
        return v;
      };

      const nowLocal = getLocalDateTimeString();
      const incidentTimeValue = formatPayloadTime(customerFormData.incident_start_time) || formatPayloadTime(nowLocal);
      const receiveTimeValue = formatPayloadTime(customerFormData.receive_time) || incidentTimeValue;
      const startTimeValue = incidentTimeValue;
      const eventTimeValue = incidentTimeValue;
      const endTimeValue = formatPayloadTime(customerFormData.end_time);

      const updateData = {
        title: customerFormData.title.trim(),
        description: finalDescription,
        tt_type: customerFormData.tt_type,
        category: customerFormData.category,
        priority: customerFormData.priority,
        remark: remarkParts.length > 0 ? remarkParts.join(" | ") : null,
        hold_reason: customerFormData.affected_service || null,
        assigned: customerFormData.assigned || null,
        creator_name: customerFormData.requester.trim() || null,
        tt_status: customerFormData.tt_status || "New",
        start_time: startTimeValue,
        event_time: eventTimeValue,
        end_time: endTimeValue
      };

      if (editingCustomerTicket) {
        const linked = findLinkedTicket(editingCustomerTicket);
        const resolvedStatus = linked ? (linked.tt_status || "New") : "New";
        const completeTimeIso = (linked as any)?.tt_close_time || (linked as any)?.close_time || linked?.end_time || null;
        const requestTimeIso = linked?.request_time || (linked as any)?.requestTime || null;

        await updateServiceTicket(editingCustomerTicket.id, {
          title: customerFormData.title.trim(),
          description: finalDescription,
          tt_type: customerFormData.tt_type,
          category: customerFormData.category,
          priority: customerFormData.priority,
          remark: remarkParts.length > 0 ? remarkParts.join(" | ") : null,
          hold_reason: customerFormData.affected_service || null,
          assigned: customerFormData.assigned || null,
          creator_name: customerFormData.requester.trim() || null,
          start_time: startTimeValue,
          event_time: eventTimeValue,
          end_time: endTimeValue,
          tt_status: resolvedStatus,
          request_time: requestTimeIso || undefined,
          close_time: completeTimeIso || undefined,
          tt_close_time: completeTimeIso || undefined,
          customer_id: customerFormData.customerId
        });

        // Sync to linked ticket if present
        if (linked) {
          await updateServiceTicket(linked.id, {
            tt_type: customerFormData.tt_type,
            category: customerFormData.category,
            start_time: startTimeValue,
            event_time: eventTimeValue,
          });
        }
      } else {
        await createServiceRequest(customerFormData.customerId, {
          title: customerFormData.title.trim(),
          description: finalDescription,
          tt_type: customerFormData.tt_type,
          category: customerFormData.category,
          priority: customerFormData.priority,
          contract_no: customerFormData.contract_no,
          affected_service: customerFormData.affected_service,
          start_time: startTimeValue,
          event_time: eventTimeValue,
          assigned: updateData.assigned,
          end_time: endTimeValue,
          creator_name: customerFormData.requester.trim() || null,
          tt_status: updateData.tt_status,
          requester: customerFormData.requester.trim() || null
        });
      }
      setIsCustomerModalOpen(false);
      setEditingCustomerTicket(null);
      loadCustomerTicketsList();
    } catch (err) {
      setError("Không thể lưu yêu cầu: " + String(err));
    }
  };

  // Load Data
  const loadCustomerTicketsList = async () => {
    try {
      const ticketsData = await fetchAllTickets();
      setCustomerTickets(ticketsData || []);
    } catch (err) {
      console.error("Error loading customer tickets:", err);
    }
  };

  useEffect(() => {
    // Clear stale deleted IDs cache to ensure new and active requests are always visible
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("jpt_deleted_request_ids");
      } catch {}
    }

    // Initial render from local cache
    const initialRequests = getStoredRequests();
    if (initialRequests.length > 0) {
      setRequests(initialRequests);
    }
    // Fetch from Supabase as single source of truth
    fetchRequests().then(setRequests).catch(err => console.error("Error loading requests:", err));

    fetchNhanSu().then(setStaffList).catch(err => console.error("Error loading staff:", err));
    fetchContracts().then(setAllContracts).catch(err => console.error("Error loading all contracts:", err));
    fetchProjects().then(setProjects).catch(err => console.error("Error loading projects:", err));
    
    // Customer tickets and customers
    loadCustomerTicketsList();
    fetchCustomers().then(setDbCustomers).catch(err => console.error("Error loading customers:", err));

    return () => {
      setSearchQuery("");
    };
  }, []);

  // Realtime subscription for requests (Service requests, Task requests, Customer portal tickets)
  useEffect(() => {
    const channel = supabase
      .channel("requests-tickets-realtime")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tickets",
        },
        (payload) => {
          const newTicket = payload.new as any;
          const oldTicket = payload.old as any;
          const ticketId = (newTicket?.ticket_id || oldTicket?.ticket_id || "");
          
          const isSRorTR = ticketId.startsWith("SR-") || ticketId.startsWith("TR-");
          const isPortal = ticketId.startsWith("TH-") || ticketId.startsWith("CR-");
          const isTK = ticketId.startsWith("TK-");
          const isDeleteEvent = payload.eventType === "DELETE";

          if (!isSRorTR && !isPortal && !isTK && !isDeleteEvent) return;

          invalidateCache("requests");
          invalidateCache("portal_tickets");
          invalidateCache("tickets");
          invalidateCache("sidebar");
          invalidateCache("dashboard");

          // On DELETE, Postgres may only send primary key `id` (without `ticket_id`), so clean both states
          if (isDeleteEvent) {
            const delId = oldTicket?.id;
            const delCode = oldTicket?.ticket_id;
            if (isSRorTR) {
              if (delId) addDeletedRequestId(delId);
              if (delCode) addDeletedRequestId(delCode);
            }
            if (delId || delCode) {
              setRequests((prev) => prev.filter((r) => r.id !== delId && (!delCode || r.code !== delCode)));
              setCustomerTickets((prev) => prev.filter((t) => t.id !== delId && (!delCode || t.ticket_id !== delCode)));
            }
            return;
          }

          // 1. Handle Service Requests (SR-) and Task Requests (TR-)
          if (isSRorTR) {
            if (payload.eventType === "INSERT") {
              if (newTicket) {
                const reqItem = ticketRowToRequest(newTicket);
                setRequests((prev) => {
                  if (prev.some(r => r.id === reqItem.id || r.code === reqItem.code)) {
                    return prev.map(r => (r.id === reqItem.id || r.code === reqItem.code) ? reqItem : r);
                  }
                  return [reqItem, ...prev];
                });
              }
            } else if (payload.eventType === "UPDATE") {
              if (newTicket) {
                const reqItem = ticketRowToRequest(newTicket);
                setRequests((prev) =>
                  prev.map((r) => (r.id === reqItem.id || r.code === reqItem.code ? reqItem : r))
                );
              }
            }
            return;
          }

          // 2. Handle Customer Portal tickets (TH-/CR-) & linked Trouble Tickets (TK-)
          if (payload.eventType === "INSERT") {
            setCustomerTickets((prev) => {
              if (prev.some((t) => t.id === newTicket.id)) {
                return prev.map((t) => (t.id === newTicket.id ? { ...t, ...newTicket } : t));
              }
              return [newTicket, ...prev];
            });
          } else if (payload.eventType === "UPDATE") {
            setCustomerTickets((prev) =>
              prev.map((t) => (t.id === newTicket.id ? { ...t, ...newTicket } : t))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const refreshRequests = async () => {
    try {
      const data = await fetchRequests();
      setRequests(data);
    } catch (err) {
      console.error("Error refreshing requests:", err);
      setRequests(getStoredRequests());
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
  };

  const handleCreateOpen = (defaultType?: RequestTask["type"]) => {
    const curUser = getCurrentUser();
    const isTaskReq =
      defaultType === "Yêu cầu công việc" ||
      (!defaultType && activeTab === "task");
    if (!isTaskReq && !canCreateServiceRequestRole(curUser?.role)) {
      alert("Tài khoản Kỹ thuật không được tạo mới Yêu cầu dịch vụ (SR), chỉ được tạo Yêu cầu công việc (TR).");
      return;
    }
    setEditingRequest(null);
    const nowLocal = getLocalDateTimeString();
    const currentUser = getCurrentUser();
    const matchedStaff = staffList.find(s => s.ten_nhan_su === currentUser?.name || s.email === currentUser?.email);
    const defaultRequester = matchedStaff?.ten_nhan_su || currentUser?.name || "";

    setFormData({
      code: "",
      title: "",
      type: defaultType || (activeTab === "task" ? "Yêu cầu công việc" : "Triển khai dịch vụ"),
      taskCategory: "Ticket",
      taskRefCode: "",
      taskRefTitle: "",
      soKy: "",
      requestTime: nowLocal,
      deadlineTime: "",
      actualCompleteTime: "",
      description: "",
      requester: defaultRequester,
      assignee: "",
      follower: "",
      startTime: nowLocal,
      receiveTime: "",
      completeTime: "",
      status: "New",
      customerId: "",
      customerName: "",
      projectId: "",
      projectName: "",
      contractLink: "",
      attachedFiles: []
    });
    setError("");
    setIsModalOpen(true);
  };

  const handleEditOpen = (req: RequestTask) => {
    setEditingRequest(req);
    const parseLocalTime = (val?: string) => {
      if (!val) return "";
      if (val.length === 16 && val.includes("T")) return val;
      return getLocalDateTimeString(val);
    };

    setFormData({
      code: req.code || "",
      title: req.title || "",
      type: req.type || (activeTab === "task" ? "Yêu cầu công việc" : "Triển khai dịch vụ"),
      taskCategory: formatTaskCategory(req.taskCategory),
      taskRefCode: req.taskRefCode || "",
      taskRefTitle: req.taskRefTitle || "",
      soKy: req.soKy !== undefined ? String(req.soKy) : "",
      requestTime: parseLocalTime(req.requestTime) || (req.startTime ? parseLocalTime(req.startTime) : ""),
      deadlineTime: parseLocalTime(req.deadlineTime),
      actualCompleteTime: parseLocalTime(req.actualCompleteTime || (req.status === "Completed" ? req.completeTime : "")),
      description: req.description || "",
      requester: req.requester || "",
      assignee: req.assignee || "",
      follower: req.follower || "",
      startTime: parseLocalTime(req.startTime) || req.startTime || "",
      receiveTime: parseLocalTime(req.receiveTime),
      completeTime: parseLocalTime(req.completeTime || req.actualCompleteTime),
      status: req.status || "New",
      customerId: req.customerId || "",
      customerName: req.customerName || "",
      projectId: req.projectId || "",
      projectName: req.projectName || "",
      contractLink: req.contractLink || "",
      attachedFiles: req.attachedFiles || []
    });
    setError("");
    setIsModalOpen(true);
  };

  const handleCustomerReceive = async (ticket: ServiceTicket) => {
    try {
      const currentUser = getCurrentUser();
      const receiver = currentUser?.name || "Kỹ thuật viên";
      const nowLocal = getLocalDateTimeString() + ":00";
      await updateServiceTicket(ticket.id, {
        tt_status: "In progress",
        assigned: receiver,
        start_time: ticket.start_time || nowLocal,
        event_time: (ticket as any).event_time || ticket.start_time || nowLocal,
        updated_at: new Date().toISOString()
      });
      loadCustomerTicketsList();
    } catch (err) {
      console.error("Error receiving ticket:", err);
      alert("Lỗi khi tiếp nhận yêu cầu: " + String(err));
    }
  };

  const handleModalCustomerReceive = async () => {
    const currentUser = getCurrentUser();
    const receiverName = currentUser?.name || "Kỹ thuật viên";
    const nowLocal = getLocalDateTimeString();

    setCustomerFormData(prev => ({
      ...prev,
      assigned: receiverName,
      tt_status: "In progress",
      receive_time: prev.receive_time || nowLocal
    }));

    if (editingCustomerTicket) {
      try {
        const payloadStart = customerFormData.incident_start_time || customerFormData.receive_time || nowLocal;
        const formattedStart = payloadStart.length === 16 ? `${payloadStart}:00` : payloadStart;
        await updateServiceTicket(editingCustomerTicket.id, {
          tt_status: "In progress",
          assigned: receiverName,
          start_time: formattedStart,
          event_time: formattedStart,
          updated_at: new Date().toISOString()
        });
        loadCustomerTicketsList();
      } catch (err) {
        console.error("Error receiving customer ticket in modal:", err);
        alert("Lỗi khi tiếp nhận yêu cầu: " + String(err));
      }
    }
  };

  const handleCustomerReceiveAndCreate = async (ticket: ServiceTicket) => {
    try {
      const currentUser = getCurrentUser();
      const receiver = currentUser?.name || "Kỹ thuật viên";
      const nowIso = new Date().toISOString();

      // Chỉ gán người tiếp nhận nếu chưa có, KHÔNG đổi status thành In Progress
      // vì trạng thái của yêu cầu phải lấy theo ticket sau khi tạo ticket.
      if (!ticket.assigned) {
        await updateServiceTicket(ticket.id, {
          assigned: receiver,
          updated_at: nowIso
        });
      }
    } catch (err) {
      console.error("Error setting assignee before creating ticket:", err);
    }

    const incidentTime = getLocalDateTimeString((ticket as any).event_time || (ticket as any).incident_start_time || ticket.start_time);

    const query = new URLSearchParams({
      action: "create",
      customerId: ticket.customer_id || "",
      title: ticket.title || "",
      description: ticket.description || "",
      priority: ticket.priority || "",
      category: ticket.category || "",
      ttType: ticket.tt_type || "",
      startTime: incidentTime,
      requestTicketId: ticket.ticket_id,
      requestDbId: ticket.id
    });

    window.location.href = `/tickets/create?${query.toString()}`;
  };

  const handleModalCreateTicket = async () => {
    if (!editingCustomerTicket) return;
    try {
      const currentUser = getCurrentUser();
      const receiverName = currentUser?.name || "Kỹ thuật viên";
      const nowIso = new Date().toISOString();
      if (!customerFormData.assigned) {
        await updateServiceTicket(editingCustomerTicket.id, {
          assigned: receiverName,
          updated_at: nowIso
        });
      }
    } catch (err) {
      console.error("Error setting assignee in modal before creating ticket:", err);
    }

    const query = new URLSearchParams({
      action: "create",
      customerId: customerFormData.customerId || "",
      title: customerFormData.title || "",
      description: customerFormData.description || "",
      priority: customerFormData.priority || "",
      category: customerFormData.category || "",
      ttType: customerFormData.tt_type || "",
      startTime: customerFormData.incident_start_time || "",
      requestTicketId: editingCustomerTicket.ticket_id,
      requestDbId: editingCustomerTicket.id
    });

    window.location.href = `/tickets/create?${query.toString()}`;
  };

  const handleInternalReceive = async (req: RequestTask) => {
    try {
      const currentUser = getCurrentUser();
      const receiver = currentUser?.name || "Kỹ thuật viên";
      const receiveTime = new Date().toISOString();
      await updateRequest(req.id, {
        status: "In Progress",
        assignee: receiver,
        receiveTime: receiveTime
      });
      await refreshRequests();
    } catch (err) {
      console.error("Error receiving internal request:", err);
      alert("Lỗi khi tiếp nhận yêu cầu: " + String(err));
    }
  };

  const handleModalInternalReceive = async () => {
    const currentUser = getCurrentUser();
    const receiverName = currentUser?.name || "Kỹ thuật viên";
    const nowIso = new Date().toISOString();
    const nowLocal = nowIso.substring(0, 16);

    setFormData(prev => ({
      ...prev,
      assignee: receiverName,
      status: "In Progress",
      receiveTime: prev.receiveTime || nowLocal
    }));

    if (editingRequest) {
      await updateRequest(editingRequest.id, {
        status: "In Progress",
        assignee: receiverName,
        receiveTime: formData.receiveTime || nowIso
      });
      await refreshRequests();
    }
  };

  const handleCustomerDelete = async (ticket: ServiceTicket) => {
    if (!canDeleteResource(getCurrentUser()?.role, "request")) {
      alert("Tài khoản Kỹ thuật & Support không có quyền xóa yêu cầu.");
      return;
    }
    try {
      // Check if there is an active ticket attached/linked to this request
      const ticketIdToCheck = ticket.ticket_id;
      const altTicketId = ticket.ticket_id.startsWith("TH-")
        ? ticket.ticket_id.replace(/^TH-/, "CR-")
        : ticket.ticket_id.replace(/^CR-/, "TH-");
      const linkedCode = ticket.document_link;

      let query = supabase
        .from("tickets")
        .select("id, ticket_id, title")
        .neq("id", ticket.id);

      if (linkedCode && linkedCode.startsWith("TK-")) {
        query = query.or(`ticket_id.eq.${linkedCode},remark.ilike.%${ticketIdToCheck}%,remark.ilike.%${altTicketId}%`);
      } else {
        query = query.or(`remark.ilike.%${ticketIdToCheck}%,remark.ilike.%${altTicketId}%`);
      }

      const { data: linkedTickets, error } = await query;
      if (error) {
        console.error("Error checking linked tickets:", error);
      }

      const existingLinkedTickets = (linkedTickets || []).filter(
        (tk) => !tk.ticket_id.startsWith("CR-") && !tk.ticket_id.startsWith("TH-") && !tk.ticket_id.startsWith("SR-") && !tk.ticket_id.startsWith("TR-")
      );

      if (existingLinkedTickets.length > 0) {
        const ticketCodes = existingLinkedTickets.map((t) => t.ticket_id).join(", ");
        alert(
          `⚠️ Không thể xóa yêu cầu "${ticket.ticket_id.replace(/^TH-/, "CR-")}" vì đang có Ticket đi kèm (${ticketCodes}).\n\nVui lòng xóa Ticket (${ticketCodes}) trước khi xóa yêu cầu!`
        );
        return;
      }

      const displayCode = ticket.ticket_id.replace(/^TH-/, "CR-");
      if (window.confirm(`Bạn có chắc chắn muốn xóa yêu cầu "${displayCode}"?`)) {
        await deleteServiceTicket(ticket.id);
        setIsCustomerModalOpen(false);
        setEditingCustomerTicket(null);
        loadCustomerTicketsList();
      }
    } catch (err) {
      console.error("Error deleting customer ticket:", err);
      alert("Lỗi khi xóa yêu cầu: " + String(err));
    }
  };

  const handleDelete = async (req: RequestTask) => {
    if (!canDeleteResource(getCurrentUser()?.role, "request")) {
      alert("Tài khoản Kỹ thuật & Support không có quyền xóa yêu cầu.");
      return;
    }
    try {
      // Check if any ticket is linked to this request code in Supabase
      const { data: linkedTickets, error } = await supabase
        .from("tickets")
        .select("id, ticket_id, title")
        .or(`ticket_id.eq.${req.code},remark.ilike.%${req.code}%,document_link.eq.${req.code}`);

      if (error) {
        console.error("Error checking linked tickets:", error);
      }

      const existingLinkedTickets = (linkedTickets || []).filter(
        (tk) => !tk.ticket_id.startsWith("CR-") && !tk.ticket_id.startsWith("TH-") && !tk.ticket_id.startsWith("SR-") && !tk.ticket_id.startsWith("TR-")
      );

      if (existingLinkedTickets.length > 0) {
        const ticketCodes = existingLinkedTickets.map((t) => t.ticket_id).join(", ");
        alert(
          `⚠️ Không thể xóa yêu cầu "${req.code}" vì đang có Ticket đi kèm (${ticketCodes}).\n\nVui lòng xóa Ticket (${ticketCodes}) trước khi xóa yêu cầu!`
        );
        return;
      }

      if (window.confirm(`Bạn có chắc chắn muốn xóa yêu cầu "${req.code}" này?`)) {
        await deleteRequest(req.id, req.code);
        setIsModalOpen(false);
        setEditingRequest(null);
        await refreshRequests();
      }
    } catch (err) {
      console.error("Error deleting request:", err);
      alert("Lỗi khi xóa yêu cầu: " + String(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!formData.title.trim()) {
      setError("Vui lòng nhập tên công việc.");
      return;
    }
    if (!formData.startTime) {
      formData.startTime = getLocalDateTimeString();
    }

    const isTask = activeTab === "task" || 
                   (editingRequest && editingRequest.type === "Yêu cầu công việc") || 
                   formData.type === "Yêu cầu công việc" || 
                   Boolean(formData.code && formData.code.startsWith("TR-"));

    try {
      if (editingRequest) {
        await updateRequest(editingRequest.id, {
          title: formData.title,
          type: isTask ? "Yêu cầu công việc" : formData.type,
          taskCategory: isTask ? formatTaskCategory(formData.taskCategory) : undefined,
          taskRefCode: isTask ? (formData.taskRefCode || "") : undefined,
          taskRefTitle: isTask ? (formData.taskRefTitle || "") : undefined,
          soKy: isTask && formatTaskCategory(formData.taskCategory) === "Bảo Trì" ? formData.soKy : undefined,
          requestTime: isTask ? (formData.requestTime || undefined) : undefined,
          deadlineTime: isTask ? (formData.deadlineTime || undefined) : undefined,
          actualCompleteTime: isTask ? (formData.actualCompleteTime || undefined) : undefined,
          description: formData.description,
          requester: formData.requester,
          assignee: formData.assignee,
          follower: formData.follower,
          startTime: formData.startTime,
          receiveTime: formData.receiveTime || undefined,
          completeTime: formData.actualCompleteTime || (formData.status === "Completed" ? formData.completeTime : undefined) || undefined,
          status: formData.status,
          customerId: formData.customerId || undefined,
          customerName: formData.customerName || undefined,
          projectId: formData.projectId || undefined,
          projectName: formData.projectName || undefined,
          contractLink: formData.contractLink || undefined,
          attachedFiles: formData.attachedFiles || []
        });
      } else {
        await createRequest({
          code: formData.code?.trim() || undefined,
          title: formData.title,
          type: isTask ? "Yêu cầu công việc" : formData.type,
          taskCategory: isTask ? formatTaskCategory(formData.taskCategory) : undefined,
          taskRefCode: isTask ? (formData.taskRefCode || "") : undefined,
          taskRefTitle: isTask ? (formData.taskRefTitle || "") : undefined,
          soKy: isTask && formatTaskCategory(formData.taskCategory) === "Bảo Trì" ? formData.soKy : undefined,
          requestTime: isTask ? (formData.requestTime || undefined) : undefined,
          deadlineTime: isTask ? (formData.deadlineTime || undefined) : undefined,
          actualCompleteTime: isTask ? (formData.actualCompleteTime || undefined) : undefined,
          description: formData.description,
          requester: formData.requester,
          assignee: formData.assignee,
          follower: formData.follower,
          startTime: formData.startTime || getLocalDateTimeString(),
          receiveTime: formData.receiveTime || undefined,
          completeTime: formData.actualCompleteTime || (formData.status === "Completed" ? formData.completeTime : undefined) || undefined,
          status: formData.status || "New",
          customerId: formData.customerId || undefined,
          customerName: formData.customerName || undefined,
          projectId: formData.projectId || undefined,
          projectName: formData.projectName || undefined,
          contractLink: formData.contractLink || undefined,
          attachedFiles: formData.attachedFiles || []
        });
      }
      setIsModalOpen(false);
      await refreshRequests();
      if (typeof window !== "undefined") {
        const cleanPath = activeTab ? `/requests?tab=${activeTab}` : "/requests";
        window.history.replaceState({}, document.title, cleanPath);
        try {
          router.replace(cleanPath);
        } catch {
          // Ignore
        }
      }
    } catch (err) {
      setError("Không thể lưu yêu cầu: " + String(err));
    }
  };

  // Helper date formatter
  const formatDate = (dateStr?: string | null) => {
    if (!dateStr) return "—";
    const d = parseServerDate(dateStr);
    if (!d) {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return `${parts[2]}/${parts[1]}/${parts[0]}`;
      }
      return dateStr;
    }
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())} ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  };

  // Helper to extract contract code and description
  const getContractInfo = (remark?: string) => {
    if (!remark) return { code: "", desc: "" };
    let contractNo = "";
    if (remark.startsWith("Hợp đồng: ")) {
      contractNo = remark.replace(/^Hợp đồng:\s*/i, "").split(" | ")[0].trim();
    } else {
      contractNo = remark.trim();
    }
    if (!contractNo) return { code: "", desc: "" };

    const found = allContracts.find(
      c => (c.contract_no && c.contract_no.toLowerCase() === contractNo.toLowerCase()) ||
           (c.code && c.code.toLowerCase() === contractNo.toLowerCase()) ||
           (c.name && c.name.toLowerCase() === contractNo.toLowerCase()) ||
           c.id === contractNo
    );
    return {
      code: contractNo,
      name: found?.name || contractNo,
      desc: found?.description || ""
    };
  };

  // Status/Priority Helpers for customer tickets
  const getStatusLabel = (status: string) => {
    const s = (status || "").toLowerCase().trim();
    switch (s) {
      case "new": return "Chờ tiếp nhận";
      case "in progress": return "Đang xử lý";
      case "on hold": return "Tạm dừng";
      case "reporting": return "Báo cáo";
      case "resolved":
      case "completed": return "Hoàn thành";
      case "cancel":
      case "cancelled":
      case "rejected": return "Hủy bỏ";
      case "closed": return "Đã đóng";
      default: return status || "Chờ tiếp nhận";
    }
  };

  const getStatusBadge = (status: string) => {
    const s = (status || "").toLowerCase().trim();
    switch (s) {
      case "new":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "in progress":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "completed":
      case "resolved":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "rejected":
      case "cancel":
      case "closed":
        return "bg-rose-50 text-rose-700 border-rose-200";
      case "on hold":
      case "reporting":
        return "bg-purple-50 text-purple-700 border-purple-200";
      default:
        return "bg-slate-50 text-slate-650 border-slate-200";
    }
  };

  const getTtTypeBadge = (type?: string) => {
    if (!type) return "bg-slate-50 text-slate-650 border-slate-200";
    const t = type.toLowerCase();
    if (t.includes("sự cố") || t.includes("lỗi")) {
      return "bg-red-50 text-red-700 border-red-200";
    }
    if (t.includes("hỗ trợ kỹ thuật") || t.includes("htkt") || t.includes("tư vấn")) {
      return "bg-blue-50 text-blue-700 border-blue-200";
    }
    if (t.includes("điều chỉnh") || t.includes("thay đổi")) {
      return "bg-amber-50 text-amber-700 border-amber-200";
    }
    if (t.includes("bảo trì")) {
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    }
    if (t.includes("triển khai")) {
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    }
    return "bg-slate-50 text-slate-650 border-slate-200";
  };

  const getTypeColor = (type: RequestTask["type"]) => {
    switch (type) {
      case "Triển khai dịch vụ":
      case "Yêu cầu triển khai": return "bg-indigo-50 text-indigo-700 border-indigo-200/50";
      case "Xem xét hồ sơ": return "bg-teal-50 text-teal-700 border-teal-200/50";
      case "Yêu cầu hỗ trợ kỹ thuật": return "bg-rose-50 text-rose-700 border-rose-200/50";
      case "Yêu cầu tư vấn": return "bg-cyan-50 text-cyan-700 border-cyan-200/50";
      case "Yêu cầu công việc": return "bg-amber-50 text-amber-700 border-amber-200/50";
      default: return "bg-slate-50 text-slate-700 border-slate-200";
    }
  };

  const isCatTicket = (cat?: string | null) => {
    const c = (cat || "").toLowerCase();
    return c === "ticket" || c.includes("ticket");
  };
  const isCatProject = (cat?: string | null) => {
    const c = (cat || "").toLowerCase();
    return c === "triển khai" || c.includes("dự án") || c.includes("project");
  };
  const isCatMaintenance = (cat?: string | null) => {
    const c = (cat || "").toLowerCase();
    return c === "bảo trì" || c.includes("bảo trì") || c.includes("maintenance");
  };
  const isCatOther = (cat?: string | null) => {
    return !isCatTicket(cat) && !isCatProject(cat) && !isCatMaintenance(cat);
  };

  const formatTaskCategory = (cat?: string | null, type?: string | null): "Ticket" | "Triển khai" | "Bảo Trì" | "Khác" => {
    if (isCatTicket(cat) || isCatTicket(type)) return "Ticket";
    if (isCatProject(cat) || isCatProject(type)) return "Triển khai";
    if (isCatMaintenance(cat) || isCatMaintenance(type)) return "Bảo Trì";
    return "Khác";
  };

  const getTaskCategoryBadge = (cat?: string | null, type?: string | null): string => {
    const formatted = formatTaskCategory(cat, type);
    switch (formatted) {
      case "Ticket":
        return "bg-blue-50 text-blue-700 border-blue-200";
      case "Triển khai":
        return "bg-purple-50 text-purple-700 border-purple-200";
      case "Bảo Trì":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "Khác":
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  // 1. FILTER & SPLIT FOR CUSTOMER TAB
  const filteredCustomerTickets = customerTickets.filter(t => {
    // Only show customer requests from portal (which start with 'TH-' or 'CR-')
    if (!t.ticket_id.startsWith("TH-") && !t.ticket_id.startsWith("CR-")) return false;

    const { status } = getRequestLinkedData(t);

    const query = searchQuery.toLowerCase().trim();
    const altQuery = query.startsWith("cr-")
      ? query.replace(/^cr-/, "th-")
      : query.startsWith("th-")
        ? query.replace(/^th-/, "cr-")
        : query;
    const formattedId = t.ticket_id.replace(/^TH-/, "CR-").toLowerCase();
    const matchesSearch = 
      !query ||
      t.ticket_id.toLowerCase().includes(query) ||
      t.ticket_id.toLowerCase().includes(altQuery) ||
      formattedId.includes(query) ||
      formattedId.includes(altQuery) ||
      t.title.toLowerCase().includes(query) ||
      (t.description || "").toLowerCase().includes(query) ||
      (t.assigned || "").toLowerCase().includes(query) ||
      (t.remark || "").toLowerCase().includes(query);

    const matchesStatus = statusFilter === "All" || status.toLowerCase() === statusFilter.toLowerCase();
    const matchesType = typeFilter === "All" || (t.tt_type && t.tt_type.toLowerCase() === typeFilter.toLowerCase());

    return matchesSearch && matchesStatus && matchesType;
  });

  // Helper status checkers
  const isPendingStatus = (st?: string) => {
    if (!st) return true;
    const s = st.toLowerCase().trim();
    return s === "new" || s === "chờ tiếp nhận";
  };

  const isCompletedStatus = (st?: string) => {
    if (!st) return false;
    const s = st.toLowerCase().trim();
    return (
      s === "completed" ||
      s === "resolved" ||
      s === "closed" ||
      s === "hoàn thành" ||
      s === "đã đóng" ||
      s === "rejected" ||
      s === "cancel" ||
      s === "cancelled" ||
      s === "hủy bỏ" ||
      s === "hủy"
    );
  };

  const isInProgressStatus = (st?: string) => {
    if (!st) return false;
    return !isPendingStatus(st) && !isCompletedStatus(st);
  };

  type TableVariant = "pending" | "in_progress" | "completed";

  const pendingCustomerTickets = filteredCustomerTickets.filter(t => isPendingStatus(getRequestLinkedData(t).status));
  const inProgressCustomerTickets = filteredCustomerTickets.filter(t => isInProgressStatus(getRequestLinkedData(t).status));
  const completedCustomerTickets = filteredCustomerTickets.filter(t => isCompletedStatus(getRequestLinkedData(t).status));

  // Pending counts for tab alert badges
  const totalPendingCustomerCount = customerTickets.filter(
    t => (t.ticket_id.startsWith("TH-") || t.ticket_id.startsWith("CR-")) && isPendingStatus(getRequestLinkedData(t).status)
  ).length;

  const isTaskRequestItem = (req: RequestTask) => 
    req.type === "Yêu cầu công việc" || 
    Boolean(req.code && req.code.startsWith("TR-")) ||
    Boolean(req.taskCategory);

  // 2. FILTER & SPLIT FOR SERVICE REQUESTS (Tab 2)
  const serviceRequests = requests.filter(req => !isTaskRequestItem(req));
  const filteredServiceRequests = serviceRequests.filter(req => {
    const term = searchQuery.toLowerCase().trim();
    const matchesSearch = 
      !term ||
      req.title.toLowerCase().includes(term) || 
      req.code.toLowerCase().includes(term) ||
      (req.description || "").toLowerCase().includes(term) ||
      (req.requester || "").toLowerCase().includes(term) ||
      (req.assignee || "").toLowerCase().includes(term);

    const matchesType = typeFilter === "All" || req.type === typeFilter;
    const matchesStatus = statusFilter === "All" || req.status === statusFilter;

    return matchesSearch && matchesType && matchesStatus;
  });

  const pendingServiceRequests = filteredServiceRequests.filter(r => isPendingStatus(r.status));
  const inProgressServiceRequests = filteredServiceRequests.filter(r => isInProgressStatus(r.status));
  const completedServiceRequests = filteredServiceRequests.filter(r => isCompletedStatus(r.status));

  const totalPendingServiceCount = serviceRequests.filter(
    r => isPendingStatus(r.status)
  ).length;

  // 3. FILTER & SPLIT FOR TASK REQUESTS (Tab 3)
  const taskRequests = requests.filter(req => isTaskRequestItem(req));
  const filteredTaskRequests = taskRequests.filter(req => {
    const term = searchQuery.toLowerCase().trim();
    const matchesSearch = 
      !term ||
      req.title.toLowerCase().includes(term) || 
      req.code.toLowerCase().includes(term) ||
      (req.taskCategory || "").toLowerCase().includes(term) ||
      (req.taskRefCode || "").toLowerCase().includes(term) ||
      (req.description || "").toLowerCase().includes(term) ||
      (req.requester || "").toLowerCase().includes(term) ||
      (req.assignee || "").toLowerCase().includes(term);

    const matchesStatus = statusFilter === "All" || req.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const pendingTaskRequests = filteredTaskRequests.filter(r => isPendingStatus(r.status));
  const inProgressTaskRequests = filteredTaskRequests.filter(r => isInProgressStatus(r.status));
  const completedTaskRequests = filteredTaskRequests.filter(r => isCompletedStatus(r.status));

  const totalPendingTaskCount = taskRequests.filter(
    r => isPendingStatus(r.status)
  ).length;

  // 3. RENDER CUSTOMER TICKETS TABLE (Tab 1)
  const renderCustomerTicketsTable = (
    title: string, 
    list: ServiceTicket[], 
    emptyMsg: string, 
    variant: TableVariant | boolean
  ) => {
    const isPending = variant === "pending" || variant === true;
    const isInProgress = variant === "in_progress";
    const isCompleted = variant === "completed";

    const dotColor = isPending ? 'bg-blue-500 animate-pulse' : isInProgress ? 'bg-amber-500' : 'bg-emerald-500';
    const badgeColor = isPending ? 'bg-blue-100 text-blue-700' : isInProgress ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700';

    return (
      <div className={`bg-white rounded-xl border border-slate-200/60 shadow-xs overflow-hidden flex flex-col min-h-0 ${isPending ? 'h-[230px] shrink-0' : 'h-full flex-1'}`}>
        <div className="bg-slate-50 px-4 py-2 border-b border-slate-200 flex justify-between items-center gap-2 shrink-0">
          <h3 className="text-xs font-semibold text-slate-700 tracking-wide uppercase flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
            <span className="truncate">{title}</span>
            <span className={`ml-1.5 px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${badgeColor}`}>
              {list.length}
            </span>
          </h3>
          {renderBottomPaneHeaderControls(variant)}
        </div>

        <div className="table-scroll flex-1 min-h-0 overflow-auto">
          <table className="w-full text-sm" style={{minWidth:'1450px'}}>
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
              <tr className="text-sm text-slate-500 font-normal text-left bg-slate-50">
                <th className="px-4 py-1.5 w-40 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Mã yêu cầu</th>
                <th className="px-4 py-1.5 w-28 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Trạng thái</th>
                <th className="px-4 py-1.5 min-w-[260px] whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Tiêu đề</th>
                <th className="px-4 py-1.5 min-w-[160px] whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Mô tả</th>
                <th className="px-4 py-1.5 w-36 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Loại yêu cầu</th>
                <th className="px-4 py-1.5 w-28 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Danh mục</th>
                <th className="px-4 py-1.5 min-w-[130px] whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Hợp đồng</th>
                <th className="px-4 py-1.5 min-w-[180px] whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Mô tả HĐ</th>
                <th className="px-4 py-1.5 min-w-[140px] whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Khách hàng</th>
                <th className="px-4 py-1.5 w-36 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Người tiếp nhận</th>
                <th className="px-4 py-1.5 w-36 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Thời gian nhận yêu cầu</th>
                <th className="px-4 py-1.5 w-36 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Thời gian hoàn thành</th>
                <th className="px-4 py-1.5 w-28 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Ticket liên kết</th>
                <th className="px-4 py-1.5 text-center w-36 whitespace-nowrap sticky top-0 bg-slate-50 z-10 font-normal">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-20 text-center text-slate-400 text-sm font-normal">
                    <Inbox size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm font-normal">{emptyMsg}</p>
                  </td>
                </tr>
              ) : (
                list.map((t) => {
                  const customer = dbCustomers.find(c => c.id === t.customer_id);
                  const customerName = customer ? `${customer.name} (${customer.code})` : "Khách hàng Portal";
                  const contractInfo = getContractInfo(t.remark);
                  const { linked, requestTime, status, completeTime, linkedCode } = getRequestLinkedData(t);
                  const hasLinkedTicket = Boolean(linkedCode);
                  const rowKey = `cr:${t.id}`;
                  const isRowSelected = selectedRowId === rowKey;

                  return (
                    <tr
                      key={t.id}
                      onClick={() => toggleSelectRow(rowKey)}
                      className={`transition text-sm font-normal cursor-pointer ${
                        isRowSelected
                          ? "bg-sky-100/90 hover:bg-sky-100 ring-1 ring-inset ring-sky-400/70"
                          : "hover:bg-blue-50/35"
                      }`}
                    >
                      {/* Mã yêu cầu */}
                      <td
                        className={`px-4 py-1 text-blue-600 font-mono text-sm whitespace-nowrap font-normal ${
                          isRowSelected ? "shadow-[inset_4px_0_0_0_#0284c7]" : ""
                        }`}
                      >
                        <span
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCustomerEditOpen(t);
                          }}
                          className="cursor-pointer hover:underline text-blue-600 font-normal"
                        >
                          {t.ticket_id.replace(/^TH-/, "CR-")}
                        </span>
                      </td>

                      {/* Trạng thái - Chỉ xem, chỉnh sửa trong modal edit */}
                      <td className="px-4 py-1 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusBadge(status)}`}>
                          {getStatusLabel(status)}
                        </span>
                      </td>

                      {/* Tiêu đề */}
                      <td className="px-4 py-1">
                        <p className="text-slate-800 text-sm font-normal truncate max-w-[260px]" title={t.title}>{t.title}</p>
                      </td>

                      {/* Mô tả */}
                      <td className="px-4 py-1">
                        <p className="text-slate-500 text-sm font-normal truncate max-w-[160px]" title={t.description}>
                          {t.description || "—"}
                        </p>
                      </td>

                      {/* Loại yêu cầu */}
                      <td className="px-4 py-1">
                        <span className={`px-2 py-0.5 rounded-full text-sm font-normal border whitespace-nowrap ${getTtTypeBadge(t.tt_type)}`}>{t.tt_type || "—"}</span>
                      </td>

                      {/* Danh mục */}
                      <td className="px-4 py-1 text-slate-600 text-sm font-normal whitespace-nowrap">
                        {t.category || "—"}
                      </td>

                      {/* Hợp đồng */}
                      <td className="px-4 py-1">
                        {contractInfo.code ? (
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-xs font-normal whitespace-nowrap" title={contractInfo.name}>
                            {contractInfo.code}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Mô tả HĐ */}
                      <td className="px-4 py-1">
                        <p className="text-slate-600 text-xs font-normal truncate max-w-[180px]" title={contractInfo.desc}>
                          {contractInfo.desc || <span className="text-slate-300">—</span>}
                        </p>
                      </td>

                      {/* Khách hàng */}
                      <td className="px-4 py-1 text-slate-700 text-sm font-normal whitespace-nowrap">
                        {customerName}
                      </td>

                      {/* Người tiếp nhận */}
                      <td className="px-4 py-1 text-slate-700 text-sm font-normal whitespace-nowrap">
                        {t.assigned ? (
                          <div className="flex items-center gap-1.5">
                            <div className="w-5 h-5 rounded-full bg-blue-50 text-xs font-normal flex items-center justify-center text-blue-600 border border-blue-200">
                              {t.assigned.charAt(0)}
                            </div>
                            <span>{t.assigned}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs italic">Chưa tiếp nhận</span>
                        )}
                      </td>

                      {/* Thời gian yêu cầu */}
                      <td className="px-4 py-1 font-mono text-slate-500 text-xs font-normal whitespace-nowrap">
                        {requestTime ? formatDate(requestTime) : <span className="text-slate-300">—</span>}
                      </td>

                      {/* Thời gian hoàn thành */}
                      <td className="px-4 py-1 font-mono text-slate-500 text-xs font-normal whitespace-nowrap">
                        {completeTime ? formatDate(completeTime) : <span className="text-slate-300">—</span>}
                      </td>

                      {/* Ticket liên kết */}
                      <td className="px-4 py-1 whitespace-nowrap font-mono text-sm font-normal">
                        {hasLinkedTicket ? (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              router.push(`/tickets?search=${linkedCode}`);
                            }}
                            className="px-2.5 py-0.5 bg-green-50 text-green-700 border border-green-200/50 rounded-full text-xs font-normal cursor-pointer hover:bg-green-100 transition"
                            title="Bấm để xem chi tiết ticket"
                          >
                            {linkedCode}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>

                      {/* Thao tác */}
                      <td
                        className="px-4 py-1 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          {!hasLinkedTicket ? (
                            canCreateTicket ? (
                              <button
                                onClick={() => handleCustomerReceiveAndCreate(t)}
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-normal transition shadow-xs cursor-pointer whitespace-nowrap"
                                title="Tiếp nhận yêu cầu và tạo Ticket xử lý"
                              >
                                <Plus size={10} />
                                <span>Tiếp nhận & Tạo ticket</span>
                              </button>
                            ) : (
                              <span className="text-slate-400 text-xs italic">Chờ điều phối</span>
                            )
                          ) : (
                            <span className="text-slate-400 text-xs italic">Đã liên kết</span>
                          )}

                          <button
                            onClick={() => handleCustomerEditOpen(t)}
                            className="p-1 hover:bg-slate-100 text-slate-400 hover:text-blue-600 rounded transition cursor-pointer"
                            title="Chỉnh sửa yêu cầu"
                          >
                            <Pencil size={13} />
                          </button>

                          {canDeleteRequest && (
                            <button
                              onClick={() => handleCustomerDelete(t)}
                              className="p-1 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded transition cursor-pointer"
                              title="Xóa yêu cầu"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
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
  };

  // 4. RENDER INTERNAL TASKS TABLE (Tab 2 & 3)
  const renderInternalTasksTable = (
    title: string, 
    list: RequestTask[], 
    emptyMsg: string, 
    variant: TableVariant | boolean
  ) => {
    const isPending = variant === "pending" || variant === true;
    const isInProgress = variant === "in_progress";
    const isCompleted = variant === "completed";

    const dotColor = isPending ? 'bg-blue-500 animate-pulse' : isInProgress ? 'bg-amber-500' : 'bg-emerald-500';
    const badgeColor = isPending ? 'bg-blue-100 text-blue-700' : isInProgress ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700';

    return (
      <div className={`bg-white rounded-xl border border-slate-200/60 shadow-xs overflow-hidden flex flex-col min-h-0 ${isPending ? 'h-[230px] shrink-0' : 'h-full flex-1'}`}>
        <div className="bg-slate-50 px-4 py-2 border-b border-slate-200 flex justify-between items-center gap-2 shrink-0">
          <h3 className="text-xs font-semibold text-slate-700 tracking-wide uppercase flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
            <span className="truncate">{title}</span>
            <span className={`ml-1.5 px-2 py-0.5 rounded-full text-xs font-bold shrink-0 ${badgeColor}`}>
              {list.length}
            </span>
          </h3>
          {renderBottomPaneHeaderControls(variant)}
        </div>

        <div className="table-scroll flex-1 min-h-0 overflow-auto">
          <table className="w-full text-sm" style={{minWidth: activeTab === 'task' ? '1550px' : '1400px'}}>
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10 shadow-[0_1px_0_0_rgba(226,232,240,1)]">
              <tr className="text-sm text-slate-500 font-normal text-left bg-slate-50">
                <th className="px-6 py-1.5 w-36 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Mã công việc</th>
                <th className="px-4 py-1.5 w-28 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Tình trạng</th>
                <th className="px-4 py-1.5 min-w-[220px] sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">
                  {activeTab === "task" ? "Tiêu đề Request" : "Tên công việc / Yêu cầu"}
                </th>
                <th className="px-4 py-1.5 w-28 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Loại công việc</th>
                <th className="px-4 py-1.5 min-w-[150px] sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">
                  ID liên kết
                </th>
                <th className="px-4 py-1.5 min-w-[180px] sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">
                  Khách hàng
                </th>
                <th className="px-4 py-1.5 w-32 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Người yêu cầu</th>
                <th className="px-4 py-1.5 w-36 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Người tiếp nhận</th>
                <th className="px-4 py-1.5 w-32 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Người theo dõi</th>
                <th className="px-4 py-1.5 w-32 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">
                  Thời gian tạo
                </th>
                {activeTab === "task" && (
                  <th className="px-4 py-1.5 w-32 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">
                    Thời gian bắt đầu
                  </th>
                )}
                <th className="px-4 py-1.5 w-36 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Thời gian hoàn thành</th>
                <th className="px-4 py-1.5 text-center w-28 sticky top-0 bg-slate-50 z-10 font-normal whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.length === 0 ? (
                <tr>
                  <td colSpan={activeTab === "task" ? 13 : 11} className="py-20 text-center text-slate-400 text-sm font-normal">
                    <Inbox size={28} className="mx-auto mb-2 opacity-30" />
                    <p className="text-sm font-normal">{emptyMsg}</p>
                  </td>
                </tr>
              ) : (
                list.map((req) => {
                  const rowKey = `req:${req.id}`;
                  const isRowSelected = selectedRowId === rowKey;
                  return (
                  <tr
                    key={req.id}
                    onClick={() => toggleSelectRow(rowKey)}
                    className={`transition text-sm font-normal whitespace-nowrap h-10 cursor-pointer ${
                      isRowSelected
                        ? "bg-sky-100/90 hover:bg-sky-100 ring-1 ring-inset ring-sky-400/70"
                        : "hover:bg-slate-50/70"
                    }`}
                  >
                    <td
                      className={`px-6 py-1 text-blue-600 font-mono text-sm font-normal whitespace-nowrap ${
                        isRowSelected ? "shadow-[inset_4px_0_0_0_#0284c7]" : ""
                      }`}
                    >
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          handleEditOpen(req);
                        }}
                        className="cursor-pointer hover:underline text-blue-600 font-normal whitespace-nowrap"
                      >
                        {req.code}
                      </span>
                    </td>
                    
                    {/* Tình trạng */}
                    <td className="px-4 py-1 whitespace-nowrap text-left">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${getStatusBadge(req.status)}`}>
                        {getStatusLabel(req.status)}
                      </span>
                    </td>

                    {/* Tiêu đề Request - 1 dòng duy nhất */}
                    <td className="px-4 py-1 text-left whitespace-nowrap max-w-[260px]">
                      <div className="flex items-center gap-1.5 whitespace-nowrap">
                        <span className="text-slate-800 text-sm font-medium truncate" title={req.description || req.title}>
                          {req.title}
                        </span>
                        {req.contractLink && (
                          <a
                            href={req.contractLink.startsWith("http") ? req.contractLink : `https://${req.contractLink}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-teal-600 hover:underline shrink-0"
                            title="Xem hợp đồng"
                            onClick={e => e.stopPropagation()}
                          >
                            <LinkIcon size={12} />
                          </a>
                        )}
                        {req.attachedFiles && req.attachedFiles.length > 0 && (
                          <span className="text-amber-600 shrink-0 text-xs flex items-center" title={`${req.attachedFiles.length} file đính kèm`}>
                            <Paperclip size={12} />
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Loại công việc (Ticket, Triển khai, Bảo Trì, Khác) */}
                    <td className="px-4 py-1 text-left whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium border whitespace-nowrap ${getTaskCategoryBadge(req.taskCategory, req.type)}`}>
                        {formatTaskCategory(req.taskCategory, req.type)}
                      </span>
                    </td>

                    {/* ID liên kết (Mã ticket, mã dự án, mã bảo trì) */}
                    <td className="px-4 py-1 text-left whitespace-nowrap">
                      {(() => {
                        const cat = formatTaskCategory(req.taskCategory, req.type);
                        let rawRef = req.taskRefCode || "";
                        // Verify TK- reference still exists (hide deleted tickets)
                        if (
                          rawRef &&
                          rawRef.trim().toUpperCase().startsWith("TK-") &&
                          customerTickets.length > 0
                        ) {
                          const refUpper = rawRef.trim().toUpperCase();
                          const stillExists = customerTickets.some(
                            (tk) => (tk.ticket_id || "").toUpperCase() === refUpper
                          );
                          if (!stillExists) rawRef = "";
                        }
                        const linkedCode = rawRef || (req.projectId ? `PRJ-${req.projectId}` : "") || (req.soKy ? `Kỳ ${req.soKy}` : "");
                        if (!linkedCode) return <span className="text-slate-300 italic">—</span>;
                        
                        const badgeStyle = cat === "Ticket" 
                          ? "bg-blue-50 text-blue-700 border-blue-200" 
                          : cat === "Triển khai" 
                          ? "bg-purple-50 text-purple-700 border-purple-200" 
                          : cat === "Bảo Trì" 
                          ? "bg-amber-50 text-amber-700 border-amber-200" 
                          : "bg-slate-100 text-slate-700 border-slate-200";

                        return (
                          <span
                            className={`font-mono text-xs font-semibold px-2 py-0.5 rounded border inline-block max-w-[150px] truncate whitespace-nowrap ${badgeStyle}`}
                            title={req.taskRefTitle ? `${linkedCode}: ${req.taskRefTitle}` : (req.projectName ? `${linkedCode}: ${req.projectName}` : linkedCode)}
                          >
                            {linkedCode}
                          </span>
                        );
                      })()}
                    </td>

                    {/* Khách hàng */}
                    <td className="px-4 py-1 text-slate-700 text-sm font-normal text-left whitespace-nowrap max-w-[190px]">
                      {req.customerName ? (
                        <span className="truncate block font-medium text-slate-800" title={req.customerName}>
                          {req.customerName}
                        </span>
                      ) : (
                        <span className="text-slate-300 italic">—</span>
                      )}
                    </td>

                    {/* Người yêu cầu */}
                    <td className="px-4 py-1 text-slate-700 text-sm font-normal text-left whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <div className="w-5 h-5 rounded-full bg-slate-100 text-[10px] font-medium flex items-center justify-center text-slate-600 shrink-0">
                          {req.requester ? req.requester.charAt(0).toUpperCase() : "U"}
                        </div>
                        <span className="truncate max-w-[110px]" title={req.requester || undefined}>{req.requester || "—"}</span>
                      </div>
                    </td>

                    {/* Người tiếp nhận */}
                    <td className="px-4 py-1 text-slate-700 text-sm font-normal text-left whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        {req.assignee ? (
                          <>
                            <div className="w-5 h-5 rounded-full bg-blue-50 text-[10px] font-medium flex items-center justify-center text-blue-600 border border-blue-200 shrink-0">
                              {req.assignee.charAt(0).toUpperCase()}
                            </div>
                            <span className="truncate max-w-[110px]" title={req.assignee}>{req.assignee}</span>
                          </>
                        ) : (
                          <span className="text-slate-400 text-xs italic">Chưa giao</span>
                        )}
                      </div>
                    </td>

                    {/* Người theo dõi */}
                    <td className="px-4 py-1 text-slate-500 text-xs font-normal text-left whitespace-nowrap max-w-[150px]">
                      <span className="truncate block whitespace-nowrap" title={req.follower || undefined}>
                        {req.follower || "—"}
                      </span>
                    </td>

                    {/* Thời gian tạo */}
                    <td className="px-4 py-1 text-slate-500 font-mono text-xs font-normal text-left whitespace-nowrap" title={req.createdAt ? `Thời gian tạo: ${formatDate(req.createdAt)}` : undefined}>
                      {formatDate(req.createdAt || req.requestTime || req.startTime)}
                    </td>

                    {/* Thời gian bắt đầu (chỉ khi activeTab === 'task') */}
                    {activeTab === "task" && (
                      <td className="px-4 py-1 text-slate-500 font-mono text-xs font-normal text-left whitespace-nowrap" title={req.startTime ? `Thời gian bắt đầu: ${formatDate(req.startTime)}` : undefined}>
                        {formatDate(req.startTime)}
                      </td>
                    )}

                    {/* Thời gian hoàn thành */}
                    <td className="px-4 py-1 text-slate-500 font-mono text-xs font-normal text-left whitespace-nowrap" title={req.deadlineTime ? `Hạn yêu cầu: ${formatDate(req.deadlineTime)}` : undefined}>
                      {req.actualCompleteTime 
                        ? formatDate(req.actualCompleteTime) 
                        : (req.status === "Completed" && req.completeTime ? formatDate(req.completeTime) : <span className="text-slate-300 italic">—</span>)}
                    </td>

                    {/* Thao tác */}
                    <td
                      className="px-4 py-1 text-center whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
                        {isPending && (
                          <button
                            onClick={() => handleInternalReceive(req)}
                            className="inline-flex items-center justify-center gap-1 px-2.5 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-medium transition shadow-xs cursor-pointer whitespace-nowrap"
                            title="Tiếp nhận yêu cầu này"
                          >
                            <Check size={11} />
                            <span>Tiếp nhận</span>
                          </button>
                        )}
                        <button
                          onClick={() => handleEditOpen(req)}
                          className="p-1 hover:bg-slate-100 text-slate-400 hover:text-blue-600 rounded transition cursor-pointer"
                          title="Chỉnh sửa yêu cầu"
                        >
                          <Pencil size={13} />
                        </button>
                        {canDeleteRequest && (
                          <button
                            onClick={() => handleDelete(req)}
                            className="p-1 hover:bg-slate-100 text-slate-400 hover:text-red-500 rounded transition cursor-pointer"
                            title="Xóa yêu cầu"
                          >
                            <Trash2 size={13} />
                          </button>
                        )}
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
  };

  return (
    <MainLayout>
      <div className="flex flex-col h-[calc(100vh-28px)] overflow-hidden gap-3">
        {/* Header Block Banner */}
        <div className="flex items-center justify-between gap-3 mb-0 bg-gradient-to-r from-teal-800/90 via-teal-900/95 to-slate-900/95 backdrop-blur-md border border-teal-700/30 text-white py-3.5 px-5 rounded-2xl shadow-[0_4px_20px_rgba(13,148,136,0.15)] shrink-0 relative overflow-hidden">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_-20%,rgba(20,184,166,0.15),transparent_60%)] pointer-events-none" />
          <div className="flex items-center gap-3 relative z-10">
            <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-xs flex items-center justify-center text-white border border-white/20 shrink-0">
              <Inbox size={18} className="text-white" />
            </div>
            <div className="space-y-0 text-left">
              <h1 className="text-[18px] font-normal tracking-tight leading-tight text-white">Quản lý Yêu cầu &amp; Công việc</h1>
              <p className="text-sm text-teal-200/70 font-normal leading-normal">Trang chủ &nbsp;/&nbsp; Yêu cầu</p>
            </div>
          </div>

          {/* Tabs Selector Bar inside Header */}
          <div className="flex bg-slate-900/45 p-1 rounded-lg border border-slate-800/10 shadow-inner gap-1 relative z-10">
            <button
              onClick={() => {
                setActiveTab("customer");
                setTypeFilter("All");
                setStatusFilter("All");
                setSearchQuery("");
              }}
              className={`px-3 py-1.5 rounded-md text-sm transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
                activeTab === "customer" 
                  ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-semibold border-amber-300/40 shadow-[0_2px_10px_rgba(245,158,11,0.3)]" 
                  : "bg-white/5 text-slate-200 border-white/5 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Inbox size={12} className={activeTab === "customer" ? "text-slate-950" : ""} />
              <span>Customer request</span>
              {totalPendingCustomerCount > 0 ? (
                <span className="relative flex items-center justify-center shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex items-center justify-center px-1.5 py-0.5 min-w-[20px] rounded-full text-xs font-extrabold bg-red-600 text-white shadow-[0_0_8px_rgba(239,68,68,0.7)] animate-pulse">
                    {totalPendingCustomerCount}
                  </span>
                </span>
              ) : (
                <span className={`px-1.5 py-0.5 min-w-[20px] text-center rounded-full text-xs font-normal ${activeTab === "customer" ? "bg-orange-600/20 text-orange-950" : "bg-slate-800 text-slate-300"}`}>
                  0
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab("service");
                setTypeFilter("All");
                setStatusFilter("All");
                setSearchQuery("");
              }}
              className={`px-3 py-1.5 rounded-md text-sm transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
                activeTab === "service" 
                  ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-semibold border-amber-300/40 shadow-[0_2px_10px_rgba(245,158,11,0.3)]" 
                  : "bg-white/5 text-slate-200 border-white/5 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Users size={12} className={activeTab === "service" ? "text-slate-950" : ""} />
              <span>Service request</span>
              {totalPendingServiceCount > 0 ? (
                <span className="relative flex items-center justify-center shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex items-center justify-center px-1.5 py-0.5 min-w-[20px] rounded-full text-xs font-extrabold bg-red-600 text-white shadow-[0_0_8px_rgba(239,68,68,0.7)] animate-pulse">
                    {totalPendingServiceCount}
                  </span>
                </span>
              ) : (
                <span className={`px-1.5 py-0.5 min-w-[20px] text-center rounded-full text-xs font-normal ${activeTab === "service" ? "bg-orange-600/20 text-orange-950" : "bg-slate-800 text-slate-300"}`}>
                  0
                </span>
              )}
            </button>

            <button
              onClick={() => {
                setActiveTab("task");
                setTypeFilter("All");
                setStatusFilter("All");
                setSearchQuery("");
              }}
              className={`px-3 py-1.5 rounded-md text-sm transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
                activeTab === "task" 
                  ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-semibold border-amber-300/40 shadow-[0_2px_10px_rgba(245,158,11,0.3)]" 
                  : "bg-white/5 text-slate-200 border-white/5 hover:bg-white/10 hover:text-white"
              }`}
            >
              <CheckSquare size={12} className={activeTab === "task" ? "text-slate-950" : ""} />
              <span>Task request</span>
              {totalPendingTaskCount > 0 ? (
                <span className="relative flex items-center justify-center shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                  <span className="relative inline-flex items-center justify-center px-1.5 py-0.5 min-w-[20px] rounded-full text-xs font-extrabold bg-red-600 text-white shadow-[0_0_8px_rgba(239,68,68,0.7)] animate-pulse">
                    {totalPendingTaskCount}
                  </span>
                </span>
              ) : (
                <span className={`px-1.5 py-0.5 min-w-[20px] text-center rounded-full text-xs font-normal ${activeTab === "task" ? "bg-orange-600/20 text-orange-950" : "bg-slate-800 text-slate-300"}`}>
                  0
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Toolbar Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-3 rounded-xl border border-slate-200/60 shadow-xs mb-0 shrink-0">
          <div className="flex flex-1 flex-col sm:flex-row items-center gap-3">
            {/* Search bar */}
            <div className="relative w-full sm:max-w-xs">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Tìm kiếm mã, tiêu đề, người tiếp nhận..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-8 py-1.5 border border-slate-200 rounded-lg text-sm font-normal focus:outline-none focus:ring-1 focus:ring-teal-500 transition bg-white text-slate-800"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100 transition cursor-pointer"
                  title="Xóa tìm kiếm"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {searchQuery && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 border border-blue-200 text-blue-700 rounded-lg text-xs font-semibold shrink-0 animate-fade-in">
                <span>Đang lọc mã: <strong>{searchQuery}</strong></span>
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="p-0.5 hover:bg-blue-100 rounded text-blue-500 hover:text-blue-800 transition cursor-pointer"
                  title="Bỏ lọc"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Conditional Type Filter options */}
            {activeTab !== "task" && (
              <div className="flex items-center gap-2">
                <Filter size={13} className="text-slate-400" />
                {activeTab === "customer" ? (
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm font-normal bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 transition cursor-pointer"
                  >
                    <option value="All">Tất cả loại yêu cầu</option>
                    {TT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={typeFilter}
                    onChange={(e) => setTypeFilter(e.target.value)}
                    className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm font-normal bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 transition cursor-pointer"
                  >
                    <option value="All">Tất cả loại dịch vụ</option>
                    <option value="Triển khai dịch vụ">Triển khai dịch vụ</option>
                    <option value="Xem xét hồ sơ">Xem xét hồ sơ</option>
                    <option value="Yêu cầu triển khai">Yêu cầu triển khai</option>
                    <option value="Yêu cầu hỗ trợ kỹ thuật">Yêu cầu hỗ trợ kỹ thuật</option>
                    <option value="Yêu cầu tư vấn">Yêu cầu tư vấn</option>
                    <option value="Yêu cầu">Yêu cầu</option>
                  </select>
                )}
              </div>
            )}

            {/* Status Filter */}
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-1.5 border border-slate-200 rounded-lg text-sm font-normal bg-white focus:outline-none focus:ring-1 focus:ring-teal-500 transition cursor-pointer"
              >
                <option value="All">Tất cả tình trạng</option>
                <option value="New">Chờ tiếp nhận</option>
                <option value="In Progress">Đang xử lý</option>
                <option value="On Hold">Tạm dừng</option>
                <option value="Resolved">Hoàn thành</option>
                <option value="Rejected">Hủy bỏ / Từ chối</option>
              </select>
            </div>

            {/* Bottom Panes Visibility Toggle */}
            <div className="flex items-center gap-1.5 pl-1 sm:border-l sm:border-slate-200 sm:pl-3">
              <button
                type="button"
                onClick={handleToggleInProgressPane}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  showInProgressPane
                    ? "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                    : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
                title={
                  showInProgressPane
                    ? showCompletedPane
                      ? "Tắt cửa sổ Đang xử lý (mở rộng Đã xử lý xong)"
                      : "Đang hiển thị toàn chiều rộng — bấm để hiện lại cả 2 cửa sổ"
                    : "Bật lại cửa sổ Đang xử lý"
                }
              >
                <span className={`w-2 h-2 rounded-full ${showInProgressPane ? "bg-amber-500" : "bg-slate-300"}`} />
                <span>Đang xử lý</span>
                {showInProgressPane ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>

              <button
                type="button"
                onClick={handleToggleCompletedPane}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                  showCompletedPane
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                    : "bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
                title={
                  showCompletedPane
                    ? showInProgressPane
                      ? "Tắt cửa sổ Đã xử lý xong (mở rộng Đang xử lý)"
                      : "Đang hiển thị toàn chiều rộng — bấm để hiện lại cả 2 cửa sổ"
                    : "Bật lại cửa sổ Đã xử lý xong"
                }
              >
                <span className={`w-2 h-2 rounded-full ${showCompletedPane ? "bg-emerald-500" : "bg-slate-300"}`} />
                <span>Đã xử lý xong</span>
                {showCompletedPane ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </div>
          </div>

          {/* Create Button in Filter Bar */}
          <div>
            {activeTab === "customer" ? (
              canCreateCR && (
                <button
                  onClick={handleCustomerCreateOpen}
                  className="h-9 px-4 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 border border-teal-400/40 text-white text-sm font-semibold flex items-center gap-1.5 transition shadow-[0_2px_8px_rgba(20,184,166,0.2)] cursor-pointer whitespace-nowrap animate-fade-in"
                >
                  <Plus size={14} />
                  <span>Create Request</span>
                </button>
              )
            ) : activeTab === "service" ? (
              canCreateSR && (
                <button
                  onClick={() => handleCreateOpen("Triển khai dịch vụ")}
                  className="h-9 px-4 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 border border-teal-400/40 text-white text-sm font-semibold flex items-center gap-1.5 transition shadow-[0_2px_8px_rgba(20,184,166,0.2)] cursor-pointer whitespace-nowrap animate-fade-in"
                >
                  <Plus size={14} />
                  <span>Create Request</span>
                </button>
              )
            ) : (
              canCreateTR && (
                <button
                  onClick={() => handleCreateOpen("Yêu cầu công việc")}
                  className="h-9 px-4 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 border border-teal-400/40 text-white text-sm font-semibold flex items-center gap-1.5 transition shadow-[0_2px_8px_rgba(20,184,166,0.2)] cursor-pointer whitespace-nowrap animate-fade-in"
                >
                  <Plus size={14} />
                  <span>Create Request</span>
                </button>
              )
            )}
          </div>
        </div>

        {/* Tabs View Body */}
        <div className="flex-1 flex flex-col gap-3 min-h-0 overflow-hidden mb-1">
          {activeTab === "customer" ? (
            <>
              {renderCustomerTicketsTable(
                "Yêu cầu chờ tiếp nhận từ khách hàng", 
                pendingCustomerTickets, 
                "Không có yêu cầu mới nào từ khách hàng đang chờ tiếp nhận.", 
                "pending"
              )}
              {/* Bảng phía dưới chia thành 2 bảng riêng biệt: Trái (Đang xử lý) & Phải (Đã xử lý xong) */}
              <div
                className={`flex-1 grid grid-cols-1 ${
                  showInProgressPane && showCompletedPane ? "lg:grid-cols-2" : ""
                } gap-3 min-h-0 overflow-hidden`}
              >
                {showInProgressPane &&
                  renderCustomerTicketsTable(
                    "Yêu cầu khách hàng đang xử lý", 
                    inProgressCustomerTickets, 
                    "Không có yêu cầu khách hàng nào đang trong quá trình xử lý.", 
                    "in_progress"
                  )}
                {showCompletedPane &&
                  renderCustomerTicketsTable(
                    "Yêu cầu khách hàng đã xử lý xong", 
                    completedCustomerTickets, 
                    "Không có yêu cầu khách hàng nào đã hoàn thành.", 
                    "completed"
                  )}
              </div>
            </>
          ) : activeTab === "service" ? (
            <>
              {renderInternalTasksTable(
                "Yêu cầu thực hiện dịch vụ chờ tiếp nhận", 
                pendingServiceRequests, 
                "Hiện tại không có yêu cầu dịch vụ nào đang chờ tiếp nhận.", 
                "pending"
              )}
              {/* Bảng phía dưới chia thành 2 bảng riêng biệt: Trái (Đang xử lý) & Phải (Đã xử lý xong) */}
              <div
                className={`flex-1 grid grid-cols-1 ${
                  showInProgressPane && showCompletedPane ? "lg:grid-cols-2" : ""
                } gap-3 min-h-0 overflow-hidden`}
              >
                {showInProgressPane &&
                  renderInternalTasksTable(
                    "Yêu cầu thực hiện dịch vụ đang xử lý", 
                    inProgressServiceRequests, 
                    "Hiện tại không có yêu cầu dịch vụ nào đang được xử lý.", 
                    "in_progress"
                  )}
                {showCompletedPane &&
                  renderInternalTasksTable(
                    "Yêu cầu thực hiện dịch vụ đã xử lý xong", 
                    completedServiceRequests, 
                    "Hiện tại không có yêu cầu dịch vụ nào đã hoàn thành.", 
                    "completed"
                  )}
              </div>
            </>
          ) : (
            <>
              {renderInternalTasksTable(
                "Yêu cầu công việc cá nhân chờ tiếp nhận", 
                pendingTaskRequests, 
                "Hiện tại không có yêu cầu công việc cá nhân nào đang chờ tiếp nhận.", 
                "pending"
              )}
              {/* Bảng phía dưới chia thành 2 bảng riêng biệt: Trái (Đang xử lý) & Phải (Đã xử lý xong) */}
              <div
                className={`flex-1 grid grid-cols-1 ${
                  showInProgressPane && showCompletedPane ? "lg:grid-cols-2" : ""
                } gap-3 min-h-0 overflow-hidden`}
              >
                {showInProgressPane &&
                  renderInternalTasksTable(
                    "Yêu cầu công việc cá nhân đang xử lý", 
                    inProgressTaskRequests, 
                    "Hiện tại không có yêu cầu công việc cá nhân nào đang được xử lý.", 
                    "in_progress"
                  )}
                {showCompletedPane &&
                  renderInternalTasksTable(
                    "Yêu cầu công việc cá nhân đã xử lý xong", 
                    completedTaskRequests, 
                    "Hiện tại không có yêu cầu công việc cá nhân nào đã hoàn thành.", 
                    "completed"
                  )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Popup for internal requests creation/editing */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl my-6 max-h-[92vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 shrink-0 bg-white">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-100 flex items-center justify-center text-blue-600 shadow-2xs">
                  <Inbox size={18} />
                </div>
                <div className="text-left">
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
                    {editingRequest 
                      ? (editingRequest.type === "Yêu cầu công việc" ? "Chỉnh Sửa Yêu Cầu Công Việc" : "Chỉnh Sửa Yêu Cầu Dịch Vụ") 
                      : (activeTab === "task" ? "Tạo Yêu Cầu Công Việc Mới" : "Tạo Yêu Cầu Dịch Vụ Nội Bộ Mới")}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {editingRequest 
                      ? `Cập nhật thông tin phiếu: ${editingRequest.code}` 
                      : (activeTab === "task" ? "Lập phiếu phân công công việc cá nhân mới." : "Lập phiếu ghi nhận yêu cầu dịch vụ nội bộ mới.")}
                  </p>
                </div>
              </div>
              <button 
                onClick={handleCloseTaskModal} 
                className="p-1.5 hover:bg-slate-100 rounded-lg transition text-slate-500 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmit} className="p-5 sm:p-6 flex-1 overflow-y-auto flex flex-col justify-between space-y-4">
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2 shrink-0">
                  <AlertCircle size={15} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* 2-Column Responsive Layout */}
              {(() => {
                const isTaskForm = activeTab === "task" || 
                                   (editingRequest && editingRequest.type === "Yêu cầu công việc") || 
                                   formData.type === "Yêu cầu công việc" || 
                                   Boolean(formData.code && formData.code.startsWith("TR-"));

                return (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    
                    {/* Cột Trái (lg:col-span-6): Thông tin phân loại, thực hiện & tài liệu */}
                    {isTaskForm ? (
                      /* === FORM TẠO / SỬA TASK CHO CÁ NHÂN === */
                      <div className="lg:col-span-6 space-y-3.5">
                        {/* "Mã Yêu Cầu" (Tự động, không cần hiển thị trong form khi tạo yêu cầu. Khi sửa hiển thị chỉ đọc) */}
                        {editingRequest && (
                          <div className="p-2.5 bg-blue-50/80 border border-blue-200/80 rounded-xl flex items-center justify-between text-xs">
                            <span className="font-semibold text-blue-900 uppercase tracking-wide">Mã yêu cầu (Chỉ đọc)</span>
                            <span className="font-mono font-bold text-blue-700 bg-white px-2.5 py-0.5 rounded border border-blue-200">{formData.code}</span>
                          </div>
                        )}

                        {/* "Loại yêu cầu" ("Ticket", "Triển khai", "Bảo Trì", "Khác") */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Loại công việc <span className="text-red-500">*</span>
                            </label>
                            <select
                              name="taskCategory"
                              value={formatTaskCategory(formData.taskCategory)}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFormData(prev => ({
                                  ...prev,
                                  taskCategory: val,
                                  ...(val !== "Bảo Trì" ? { soKy: "" } : {})
                                }));
                              }}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer font-medium text-slate-800"
                            >
                              <option value="Ticket">Ticket</option>
                              <option value="Triển khai">Triển khai</option>
                              <option value="Bảo Trì">Bảo Trì</option>
                              <option value="Khác">Khác</option>
                            </select>
                          </div>

                          {/* Trường điền mã liên kết tương ứng theo loại yêu cầu */}
                          {isCatTicket(formData.taskCategory) && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                                TT ID (Mã Ticket)
                              </label>
                              <input
                                type="text"
                                name="taskRefCode"
                                list="tickets-datalist"
                                value={formData.taskRefCode}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const matchedTicket = customerTickets.find(t => t.ticket_id === val || t.id === val);
                                  setFormData(prev => ({
                                    ...prev,
                                    taskRefCode: val,
                                    taskRefTitle: matchedTicket ? matchedTicket.title : prev.taskRefTitle
                                  }));
                                }}
                                placeholder="Chọn hoặc nhập TT ID..."
                                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm font-mono transition"
                              />
                              <datalist id="tickets-datalist">
                                {customerTickets.map((t) => (
                                  <option key={t.id} value={t.ticket_id}>
                                    {t.ticket_id} - {t.title}
                                  </option>
                                ))}
                              </datalist>
                            </div>
                          )}

                          {isCatProject(formData.taskCategory) && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                                Dự án liên kết
                              </label>
                              <select
                                name="taskRefCode"
                                value={formData.taskRefCode}
                                onChange={(e) => {
                                  const pid = e.target.value;
                                  const proj = projects.find(p => p.id === pid || p.code === pid);
                                  setFormData(prev => ({
                                    ...prev,
                                    taskRefCode: pid,
                                    projectId: proj?.id || pid,
                                    projectName: proj?.name || ""
                                  }));
                                }}
                                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer"
                              >
                                <option value="">-- Chọn dự án --</option>
                                {projects.map((p) => (
                                  <option key={p.id} value={p.code || p.id}>
                                    {p.code ? `${p.code} - ` : ""}{p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          {isCatMaintenance(formData.taskCategory) && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                                Mã bảo trì
                              </label>
                              <MaintenanceSearchSelect
                                value={formData.taskRefCode}
                                onChange={(code, opt) => {
                                  setFormData(prev => ({
                                    ...prev,
                                    taskRefCode: code,
                                    taskRefTitle: opt?.title || prev.taskRefTitle
                                  }));
                                }}
                                placeholder="-- Chọn hoặc tìm mã bảo trì (BTR-...) hoặc hợp đồng --"
                              />
                            </div>
                          )}

                          {isCatOther(formData.taskCategory) && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                                Mã tham chiếu (tùy chọn)
                              </label>
                              <input
                                type="text"
                                name="taskRefCode"
                                value={formData.taskRefCode}
                                onChange={handleInputChange}
                                placeholder="Mã hồ sơ / văn bản /..."
                                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm font-mono transition"
                              />
                            </div>
                          )}
                        </div>

                        {/* Khi chọn mã bảo trì sẽ xuất hiện trường điền "số kỳ" */}
                        {isCatMaintenance(formData.taskCategory) && (
                          <div className="text-left">
                            <label className="block text-[11px] font-semibold text-amber-800 uppercase tracking-wide mb-1 flex items-center gap-1.5">
                              <span>Số kỳ <span className="text-red-500">*</span></span>
                              <span className="text-[10px] text-amber-600 font-normal">(VD: Kỳ 1, Kỳ 2, Quý 3/2026...)</span>
                            </label>
                            <input
                              type="text"
                              name="soKy"
                              value={formData.soKy}
                              onChange={handleInputChange}
                              placeholder="Nhập số kỳ (VD: Kỳ 1, Kỳ 2...)"
                              className="w-full px-3 py-1.5 border border-amber-300 bg-amber-50/50 rounded-lg outline-none focus:ring-2 focus:ring-amber-500 text-xs sm:text-sm font-medium text-amber-950 transition"
                            />
                          </div>
                        )}

                        {/* "Thời gian bắt đầu" & "Thời gian yêu cầu hoàn thành" */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Thời gian bắt đầu <span className="text-red-500">*</span>
                            </label>
                            <input
                              type="datetime-local"
                              name="startTime"
                              value={formData.startTime}
                              onChange={handleInputChange}
                              required
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition cursor-pointer"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Thời gian yêu cầu hoàn thành
                            </label>
                            <input
                              type="datetime-local"
                              name="deadlineTime"
                              value={formData.deadlineTime}
                              onChange={handleInputChange}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition cursor-pointer"
                            />
                          </div>
                        </div>

                        {/* "Thời gian hoàn thành thực tế" & "Người yêu cầu" */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Thời gian hoàn thành thực tế
                            </label>
                            <input
                              type="datetime-local"
                              name="actualCompleteTime"
                              value={formData.actualCompleteTime}
                              onChange={handleInputChange}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition cursor-pointer"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Người yêu cầu
                            </label>
                            <StaffSearchSelect
                              value={formData.requester}
                              onChange={(val) => setFormData(prev => ({ ...prev, requester: val }))}
                              staffList={staffList}
                              placeholder="-- Chọn người yêu cầu --"
                              size="sm"
                            />
                          </div>
                        </div>

                        {/* "Người tiếp nhận / Được giao" & "Người theo dõi" */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Người tiếp nhận / Được giao
                            </label>
                            <StaffSearchSelect
                              value={formData.assignee}
                              onChange={(val) => setFormData(prev => ({ ...prev, assignee: val }))}
                              staffList={staffList}
                              placeholder="-- Chưa giao / Chưa nhận --"
                              size="sm"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Người theo dõi (chọn nhiều)
                            </label>
                            <StaffSearchSelect
                              mode="multiple"
                              value={formData.follower}
                              onChange={(val) => setFormData(prev => ({ ...prev, follower: val }))}
                              staffList={staffList}
                              placeholder="-- Chọn người theo dõi --"
                              colorClass="bg-purple-50 text-purple-700 border border-purple-200"
                              size="sm"
                            />
                          </div>
                        </div>

                        {/* Tình trạng nếu editing */}
                        {editingRequest && (
                          <div className="text-left">
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Tình trạng <span className="text-red-500">*</span>
                            </label>
                            <select
                              name="status"
                              value={formData.status}
                              onChange={handleInputChange}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer font-medium"
                            >
                              <option value="New">Chờ tiếp nhận</option>
                              <option value="In Progress">Đang xử lý</option>
                              <option value="Completed">Hoàn thành</option>
                              <option value="Rejected">Hủy bỏ / Từ chối</option>
                              <option value="On Hold">Tạm dừng</option>
                            </select>
                          </div>
                        )}

                        {/* Tài liệu đính kèm */}
                        <div className="text-left pt-1">
                          <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                            Tài liệu đính kèm
                          </label>
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/80">
                            <AttachmentUploader
                              files={formData.attachedFiles || []}
                              onChange={(files) => setFormData(prev => ({ ...prev, attachedFiles: files }))}
                              module="requests"
                              maxFiles={5}
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* === FORM YÊU CẦU DỊCH VỤ NỘI BỘ === */
                      <div className="lg:col-span-6 space-y-3.5">
                        {/* Row 1: Code & Request Type */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Mã <span className="text-slate-400 font-normal">(Tự sinh)</span>
                            </label>
                            <input
                              type="text"
                              name="code"
                              value={formData.code}
                              onChange={handleInputChange}
                              placeholder="SR-..."
                              disabled={!!editingRequest}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition font-mono uppercase disabled:bg-slate-50 disabled:text-slate-400"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Loại yêu cầu <span className="text-red-500">*</span>
                            </label>
                            <select
                              name="type"
                              value={formData.type}
                              onChange={handleInputChange}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer font-medium text-slate-800"
                            >
                              <option value="Triển khai dịch vụ">Triển khai dịch vụ</option>
                              <option value="Xem xét hồ sơ">Xem xét hồ sơ</option>
                              <option value="Yêu cầu triển khai">Yêu cầu triển khai</option>
                              <option value="Yêu cầu hỗ trợ kỹ thuật">Hỗ trợ kỹ thuật</option>
                              <option value="Yêu cầu tư vấn">Tư vấn</option>
                              <option value="Yêu cầu">Chung</option>
                            </select>
                          </div>
                        </div>

                        {/* Row 2: Khách hàng & Dự án */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Khách hàng liên quan
                            </label>
                            <CustomerSearchSelect
                              value={formData.customerId}
                              onChange={(cid, cust) => {
                                setFormData(prev => ({
                                  ...prev,
                                  customerId: cid,
                                  customerName: cust ? cust.name : ""
                                }));
                              }}
                              customers={dbCustomers}
                              placeholder="-- Chọn khách hàng --"
                              size="sm"
                              allowClear={true}
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Dự án liên quan
                            </label>
                            <select
                              name="projectId"
                              value={formData.projectId}
                              onChange={(e) => {
                                const pid = e.target.value;
                                const proj = projects.find(p => p.id === pid);
                                setFormData(prev => {
                                  const next = {
                                    ...prev,
                                    projectId: pid,
                                    projectName: proj ? proj.name : ""
                                  };
                                  // Auto-match customer if not chosen
                                  if (proj?.customerId && !prev.customerId) {
                                    next.customerId = proj.customerId;
                                    next.customerName = proj.customer || "";
                                  }
                                  return next;
                                });
                              }}
                              className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer"
                            >
                              <option value="">-- Chọn dự án (tùy chọn) --</option>
                              {projects
                                .filter(p => !formData.customerId || p.customerId === formData.customerId || (formData.customerName && p.customer?.toLowerCase() === formData.customerName.toLowerCase()))
                                .map(p => (
                                  <option key={p.id} value={p.id}>
                                    {p.code ? `${p.code} - ` : ""}{p.name} {p.customer ? `(${p.customer})` : ""}
                                  </option>
                                ))}
                            </select>
                          </div>
                        </div>

                        {/* Row 3: Thời gian bắt đầu (hoặc Tình trạng) & Người yêu cầu */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          {editingRequest ? (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                                Tình trạng <span className="text-red-500">*</span>
                              </label>
                              <select
                                name="status"
                                value={formData.status}
                                onChange={handleInputChange}
                                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer font-medium"
                              >
                                <option value="New">Chờ tiếp nhận</option>
                                <option value="In Progress">Đang xử lý</option>
                                <option value="Completed">Hoàn thành</option>
                                <option value="Rejected">Hủy bỏ / Từ chối</option>
                                <option value="On Hold">Tạm dừng</option>
                              </select>
                            </div>
                          ) : (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                                Thời gian bắt đầu <span className="text-red-500">*</span>
                              </label>
                              <input
                                type="date"
                                name="startTime"
                                value={formData.startTime}
                                onChange={handleInputChange}
                                required
                                className="w-full px-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition cursor-pointer"
                              />
                            </div>
                          )}

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Người yêu cầu
                            </label>
                            <StaffSearchSelect
                              value={formData.requester}
                              onChange={(val) => setFormData(prev => ({ ...prev, requester: val }))}
                              staffList={staffList}
                              placeholder="-- Chọn người yêu cầu --"
                              size="sm"
                            />
                          </div>
                        </div>

                        {/* Row 4: Người tiếp nhận / Được giao & Người theo dõi */}
                        <div className="grid grid-cols-2 gap-3 text-left">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Người tiếp nhận / Được giao
                            </label>
                            <StaffSearchSelect
                              value={formData.assignee}
                              onChange={(val) => setFormData(prev => ({ ...prev, assignee: val }))}
                              staffList={staffList}
                              placeholder="-- Chưa giao / Chưa nhận --"
                              size="sm"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Người theo dõi (chọn nhiều)
                            </label>
                            <StaffSearchSelect
                              mode="multiple"
                              value={formData.follower}
                              onChange={(val) => setFormData(prev => ({ ...prev, follower: val }))}
                              staffList={staffList}
                              placeholder="-- Chọn người theo dõi --"
                              colorClass="bg-purple-50 text-purple-700 border border-purple-200"
                              size="sm"
                            />
                          </div>
                        </div>

                        {/* Row 5: Link lưu trữ hợp đồng */}
                        <div className="text-left">
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide">
                              Link lưu trữ hợp đồng
                            </label>
                            {formData.contractLink && (
                              <a
                                href={formData.contractLink.startsWith("http") ? formData.contractLink : `https://${formData.contractLink}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] text-blue-600 hover:text-blue-800 flex items-center gap-1 font-medium transition"
                              >
                                <ExternalLink size={11} /> Mở liên kết
                              </a>
                            )}
                          </div>
                          <div className="relative">
                            <LinkIcon size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              name="contractLink"
                              value={formData.contractLink}
                              onChange={handleInputChange}
                              placeholder="https://drive.google.com/... hoặc đường dẫn lưu hợp đồng"
                              className="w-full pl-8 pr-3 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition text-slate-700"
                            />
                          </div>
                        </div>

                        {/* Row 6: Attach Phiếu yêu cầu triển khai */}
                        <div className="text-left pt-1">
                          <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                            Phiếu yêu cầu triển khai / Tài liệu đính kèm
                          </label>
                          <div className="bg-slate-50/70 p-3 rounded-xl border border-slate-200/80">
                            <AttachmentUploader
                              files={formData.attachedFiles || []}
                              onChange={(files) => setFormData(prev => ({ ...prev, attachedFiles: files }))}
                              module="requests"
                              maxFiles={5}
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Cột Phải (lg:col-span-6): Tên công việc / Yêu cầu & Mô tả yêu cầu (GIỮ NGUYÊN) */}
                    <div className="lg:col-span-6 flex flex-col h-full text-left space-y-3.5">
                      {/* Tên công việc / Tiêu đề Request * */}
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide mb-1 flex items-center justify-between">
                          <span>
                            {isTaskForm ? "Tiêu đề Request" : "Tên công việc / Yêu cầu"} <span className="text-red-500">*</span>
                          </span>
                          {isTaskForm && (
                            <span className="text-[10px] text-slate-400 font-normal">(Độc lập với TT Title)</span>
                          )}
                        </label>
                        <input
                          type="text"
                          name="title"
                          value={formData.title}
                          onChange={handleInputChange}
                          placeholder={isTaskForm ? "Nhập tiêu đề request (VD: Khảo sát và cấu hình thiết bị)..." : "Nhập tên tóm tắt yêu cầu (VD: Triển khai dịch vụ máy chủ ảo)..."}
                          required
                          className="w-full px-3.5 py-2 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-sm font-medium transition shadow-2xs"
                        />
                      </div>

                      {/* Mô tả yêu cầu */}
                      <div className="flex-1 flex flex-col min-h-[220px]">
                        <label className="block text-[11px] font-semibold text-slate-700 uppercase tracking-wide mb-1">
                          Mô tả yêu cầu
                        </label>
                        <textarea
                          name="description"
                          value={formData.description}
                          onChange={handleInputChange}
                          placeholder="Mô tả cụ thể nội dung yêu cầu, mục tiêu cần hỗ trợ, kế hoạch phối hợp..."
                          className="w-full flex-1 min-h-[200px] p-3.5 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition resize-none leading-relaxed"
                        />
                      </div>

                      {/* Row 5: Receive & Complete Time (nếu editing Service request) */}
                      {editingRequest && !isTaskForm && (
                        <div className="grid grid-cols-2 gap-2.5 text-left pt-1">
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Thời gian tiếp nhận
                            </label>
                            <input
                              type="datetime-local"
                              value={formData.receiveTime || ""}
                              onChange={(e) => setFormData(prev => ({ ...prev, receiveTime: e.target.value }))}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white text-slate-700 cursor-pointer"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                              Thời gian hoàn thành
                            </label>
                            <input
                              type="datetime-local"
                              value={formData.completeTime || ""}
                              onChange={(e) => setFormData(prev => ({ ...prev, completeTime: e.target.value }))}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white text-slate-700 cursor-pointer"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Buttons Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 border-t border-slate-100 shrink-0">
                {editingRequest && canDeleteRequest ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (editingRequest) {
                        handleDelete(editingRequest);
                      }
                    }}
                    className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl font-semibold text-xs sm:text-sm transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Trash2 size={14} />
                    <span>Xóa Yêu Cầu</span>
                  </button>
                ) : <div />}

                <div className="flex flex-wrap items-center gap-2.5">
                  {editingRequest && (formData.status === "New" || !formData.assignee) && (
                    <button
                      type="button"
                      onClick={handleModalInternalReceive}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold text-xs sm:text-sm transition cursor-pointer flex items-center gap-1.5 shadow-xs"
                      title="Bấm để nhận tiếp nhận yêu cầu này"
                    >
                      <Check size={14} />
                      <span>Tiếp Nhận</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCloseTaskModal}
                    className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 rounded-xl text-white font-semibold text-xs sm:text-sm transition cursor-pointer shadow-xs"
                  >
                    {editingRequest ? "Cập Nhật" : "Tạo Yêu Cầu"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Popup for Customer On-Behalf Ticket Creation/Editing */}
      {isCustomerModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[96vh] flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 shrink-0 bg-white">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                  <Inbox size={16} />
                </div>
                <div className="text-left">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 leading-tight">
                    {editingCustomerTicket ? "Chi Tiết & Chỉnh Sửa Yêu Cầu Khách Hàng" : "Tạo Yêu Cầu Hộ Khách Hàng"}
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {editingCustomerTicket ? `Đang xem và chỉnh sửa mã yêu cầu ${editingCustomerTicket.ticket_id.replace(/^TH-/, "CR-")}` : "Ghi nhận sự cố hoặc yêu cầu dịch vụ thay mặt cho khách hàng."}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => {
                  setIsCustomerModalOpen(false);
                  setEditingCustomerTicket(null);
                }} 
                className="p-1.5 hover:bg-slate-100 rounded-lg transition text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleCustomerSubmit} className="p-4 sm:p-5 flex-1 overflow-y-auto flex flex-col justify-between space-y-3.5">
              {error && (
                <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center gap-2 shrink-0">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* 2-Column Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-3.5">
                {editingCustomerTicket ? (
                  /* Left Column (Chế độ Xem & Chỉnh sửa: Có đầy đủ Hợp đồng, Thời gian yêu cầu, Người tiếp nhận, Trạng thái) */
                  <div className="space-y-2.5">
                    {/* 1. Customer Selection */}
                    <div className="text-left">
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                        Khách hàng <span className="text-red-500">*</span>
                      </label>
                      <CustomerSearchSelect
                        value={customerFormData.customerId}
                        onChange={(val) => setCustomerFormData((prev) => ({ ...prev, customerId: val }))}
                        customers={dbCustomers}
                        disabled={!!editingCustomerTicket}
                        required
                        placeholder="-- Chọn khách hàng nhận yêu cầu --"
                      />
                    </div>

                    {/* 2. Chọn hợp đồng */}
                    <div className="text-left">
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                        Chọn hợp đồng
                      </label>
                      <select
                        name="contract_no"
                        value={customerFormData.contract_no}
                        onChange={handleCustomerInputChange}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer"
                      >
                        <option value="">-- Không liên kết hợp đồng --</option>
                        {customerContracts.map((c) => (
                          <option key={c.id} value={c.contract_no || c.code}>
                            {c.name} ({c.contract_no || c.code})
                          </option>
                        ))}
                      </select>

                      {/* Contract Description Display */}
                      {(() => {
                        const selectedContract = customerContracts.find(
                          c => (c.contract_no && c.contract_no === customerFormData.contract_no) ||
                               (c.code && c.code === customerFormData.contract_no) ||
                               (c.name && c.name === customerFormData.contract_no)
                        ) || allContracts.find(
                          c => (c.contract_no && c.contract_no === customerFormData.contract_no) ||
                               (c.code && c.code === customerFormData.contract_no) ||
                               (c.name && c.name === customerFormData.contract_no)
                        );
                        
                        if (!selectedContract?.description) return null;
                        return (
                          <div className="mt-1.5 p-2 bg-blue-50/80 border border-blue-200/60 rounded-lg text-xs text-slate-700 flex items-start gap-2 max-h-16 overflow-y-auto animate-fade-in">
                            <FileText size={14} className="text-blue-600 shrink-0 mt-0.5" />
                            <div className="leading-tight text-[11px]">
                              <span className="font-semibold text-blue-900 mr-1">Mô tả hợp đồng:</span>
                              <span className="text-slate-700 whitespace-pre-line">{selectedContract.description}</span>
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* 3. Type and Category */}
                    <div className="grid grid-cols-2 gap-2.5 text-left">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Loại yêu cầu <span className="text-red-500">*</span>
                        </label>
                        <select
                          name="tt_type"
                          value={customerFormData.tt_type}
                          onChange={handleCustomerInputChange}
                          required
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer"
                        >
                          <option value="">-- Loại yêu cầu --</option>
                          {TT_TYPE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Danh mục <span className="text-red-500">*</span>
                        </label>
                        <select
                          name="category"
                          value={customerFormData.category}
                          onChange={handleCustomerInputChange}
                          required
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer"
                        >
                          <option value="">-- Danh mục --</option>
                          <option value="Phần mềm">Phần mềm</option>
                          <option value="Phần cứng">Phần cứng</option>
                          <option value="Database">Database</option>
                          <option value="Network">Network</option>
                          <option value="Security">Security</option>
                          <option value="Cloud">Cloud</option>
                          <option value="Khác">Khác</option>
                        </select>
                      </div>
                    </div>

                    {/* 4. Dịch vụ bị ảnh hưởng */}
                    <div className="text-left">
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                        Dịch vụ bị ảnh hưởng
                      </label>
                      <input
                        type="text"
                        name="affected_service"
                        value={customerFormData.affected_service}
                        onChange={handleCustomerInputChange}
                        placeholder="Nhập dịch vụ bị ảnh hưởng (ERP, Website, Mail, Hệ thống mạng...)"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition"
                      />
                    </div>

                    {/* 5. Thời gian nhận yêu cầu & Thời gian bắt đầu dịch vụ/sự cố */}
                    <div className="grid grid-cols-2 gap-2.5 text-left">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Thời gian nhận yêu cầu
                        </label>
                        <input
                          type="datetime-local"
                          name="receive_time"
                          value={customerFormData.receive_time || ""}
                          disabled
                          readOnly
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none text-xs sm:text-sm bg-slate-100/70 text-slate-500 cursor-not-allowed"
                        />
                        <p className="text-[10px] text-slate-400 mt-0.5">Lấy từ ticket (không thể chỉnh sửa)</p>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Thời gian bắt đầu DV/sự cố
                        </label>
                        <input
                          type="datetime-local"
                          name="incident_start_time"
                          value={customerFormData.incident_start_time || ""}
                          onChange={handleCustomerInputChange}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white text-slate-700 cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* 6. Người yêu cầu & Người tiếp nhận */}
                    <div className="grid grid-cols-2 gap-2.5 text-left">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Người yêu cầu
                        </label>
                        <input
                          type="text"
                          name="requester"
                          value={customerFormData.requester}
                          onChange={handleCustomerInputChange}
                          placeholder="Nhập tên người yêu cầu..."
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Người tiếp nhận
                        </label>
                        <StaffSearchSelect
                          value={customerFormData.assigned}
                          onChange={(val) => setCustomerFormData(prev => ({ ...prev, assigned: val }))}
                          staffList={staffList}
                          placeholder="-- Chưa nhận --"
                          size="sm"
                        />
                      </div>
                    </div>

                    {/* 7. Trạng thái & Thời gian hoàn thành DV/Sự cố */}
                    <div className="grid grid-cols-2 gap-2.5 text-left">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Trạng thái <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={getStatusLabel(customerFormData.tt_status)}
                          disabled
                          readOnly
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none text-xs sm:text-sm bg-slate-100/70 text-slate-700 font-medium cursor-not-allowed"
                        />
                        <p className="text-[10px] text-slate-400 mt-0.5">Lấy từ ticket (không thể chỉnh sửa)</p>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Thời gian hoàn thành DV/Sự cố
                        </label>
                        <input
                          type="datetime-local"
                          name="end_time"
                          value={customerFormData.end_time || ""}
                          disabled
                          readOnly
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none text-xs sm:text-sm bg-slate-100/70 text-slate-500 cursor-not-allowed"
                        />
                        <p className="text-[10px] text-slate-400 mt-0.5">Lấy từ ticket (không thể chỉnh sửa)</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Left Column (Chế độ Tạo yêu cầu hộ: Giữ nguyên tối giản) */
                  <div className="space-y-2.5">
                    {/* 1. Customer Selection */}
                    <div className="text-left">
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                        Khách hàng <span className="text-red-500">*</span>
                      </label>
                      <CustomerSearchSelect
                        value={customerFormData.customerId}
                        onChange={(val) => setCustomerFormData((prev) => ({ ...prev, customerId: val }))}
                        customers={dbCustomers}
                        disabled={!!editingCustomerTicket}
                        required
                        placeholder="-- Chọn khách hàng nhận yêu cầu --"
                      />
                    </div>

                    {/* 2. Type and Category */}
                    <div className="grid grid-cols-2 gap-2.5 text-left">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Loại yêu cầu <span className="text-red-500">*</span>
                        </label>
                        <select
                          name="tt_type"
                          value={customerFormData.tt_type}
                          onChange={handleCustomerInputChange}
                          required
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer"
                        >
                          <option value="">-- Loại yêu cầu --</option>
                          {TT_TYPE_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Danh mục <span className="text-red-500">*</span>
                        </label>
                        <select
                          name="category"
                          value={customerFormData.category}
                          onChange={handleCustomerInputChange}
                          required
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white cursor-pointer"
                        >
                          <option value="">-- Danh mục --</option>
                          <option value="Phần mềm">Phần mềm</option>
                          <option value="Phần cứng">Phần cứng</option>
                          <option value="Database">Database</option>
                          <option value="Network">Network</option>
                          <option value="Security">Security</option>
                          <option value="Cloud">Cloud</option>
                          <option value="Khác">Khác</option>
                        </select>
                      </div>
                    </div>

                    {/* 3. Dịch vụ bị ảnh hưởng */}
                    <div className="text-left">
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                        Dịch vụ bị ảnh hưởng
                      </label>
                      <input
                        type="text"
                        name="affected_service"
                        value={customerFormData.affected_service}
                        onChange={handleCustomerInputChange}
                        placeholder="Nhập dịch vụ bị ảnh hưởng (ERP, Website, Mail, Hệ thống mạng...)"
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition"
                      />
                    </div>

                    {/* 4. Người yêu cầu */}
                    <div className="text-left">
                      <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                        Người yêu cầu
                      </label>
                      <input
                        type="text"
                        name="requester"
                        value={customerFormData.requester}
                        onChange={handleCustomerInputChange}
                        placeholder="Nhập tên người yêu cầu..."
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition"
                      />
                    </div>

                    {/* 5. Thời gian bắt đầu DV/sự cố & Thời gian hoàn thành DV/Sự cố */}
                    <div className="grid grid-cols-2 gap-2.5 text-left">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Thời gian bắt đầu DV/sự cố
                        </label>
                        <input
                          type="datetime-local"
                          name="incident_start_time"
                          value={customerFormData.incident_start_time || ""}
                          onChange={handleCustomerInputChange}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white text-slate-700 cursor-pointer"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                          Thời gian hoàn thành DV/Sự cố
                        </label>
                        <input
                          type="datetime-local"
                          name="end_time"
                          value={customerFormData.end_time || ""}
                          onChange={handleCustomerInputChange}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm bg-white text-slate-700 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Right Column: Tiêu đề yêu cầu & Mô tả chi tiết */}
                <div className="flex flex-col h-full text-left space-y-2.5">
                  {/* Title */}
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                      Tiêu đề yêu cầu <span className="text-red-500">*</span>
                    </label>
                    <textarea
                      name="title"
                      value={customerFormData.title}
                      onChange={handleCustomerInputChange}
                      placeholder="Nhập tên tóm tắt sự cố hoặc yêu cầu..."
                      required
                      rows={3}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition resize-none leading-relaxed"
                    />
                  </div>

                  {/* Description */}
                  <div className="flex flex-col flex-1 min-h-0">
                    <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                      Mô tả chi tiết
                    </label>
                    <textarea
                      name="description"
                      value={customerFormData.description}
                      onChange={handleCustomerInputChange}
                      placeholder="Mô tả cụ thể nội dung sự cố, thông tin máy chủ, mã lỗi, hoặc các hướng dẫn chi tiết..."
                      className="w-full flex-1 min-h-[200px] p-3 border border-slate-200 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 text-xs sm:text-sm transition resize-none leading-relaxed"
                    />
                  </div>
                </div>
              </div>

              {/* Buttons Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100 shrink-0">
                {editingCustomerTicket && canDeleteRequest ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (editingCustomerTicket) {
                        handleCustomerDelete(editingCustomerTicket);
                      }
                    }}
                    className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-xl font-semibold text-xs sm:text-sm transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Trash2 size={14} />
                    <span>Xóa Yêu Cầu</span>
                  </button>
                ) : <div />}

                <div className="flex flex-wrap items-center gap-2">
                  {/* Nút Tiếp nhận & Tạo Ticket trong Form */}
                  {editingCustomerTicket && (
                    !getRequestLinkedData(editingCustomerTicket).linkedCode ? (
                      canCreateTicket ? (
                        <button
                          type="button"
                          onClick={handleModalCreateTicket}
                          className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-semibold text-xs sm:text-sm transition cursor-pointer flex items-center gap-1.5 shadow-xs"
                          title="Tiếp nhận và tạo Ticket kỹ thuật từ yêu cầu này"
                        >
                          <Plus size={14} />
                          <span>Tiếp nhận & Tạo ticket</span>
                        </button>
                      ) : null
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          router.push(`/tickets?search=${getRequestLinkedData(editingCustomerTicket).linkedCode}`);
                        }}
                        className="px-3 py-2 bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 rounded-xl font-medium text-xs transition cursor-pointer flex items-center gap-1.5"
                        title="Xem chi tiết ticket liên kết"
                      >
                        <span>Đã liên kết: {getRequestLinkedData(editingCustomerTicket).linkedCode}</span>
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomerModalOpen(false);
                      setEditingCustomerTicket(null);
                    }}
                    className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 text-slate-700 font-semibold text-xs sm:text-sm transition cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 rounded-xl text-white font-semibold text-xs sm:text-sm transition cursor-pointer shadow-xs"
                  >
                    {editingCustomerTicket ? "Cập Nhật Yêu Cầu" : "Tạo Yêu Cầu Hộ"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </MainLayout>
  );
}

