"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getCurrentUser, logout, hasAccess, syncCurrentUserFromNhanSu, UserSession } from "@/lib/auth-operations";

import {
  LayoutDashboard,
  Wrench,
  FolderOpen,
  FileText,
  Users,
  Settings,
  LogOut,
  AlertCircle,
  User,
  UsersRound,
  UserCheck,
  Inbox,
  Server,
  Bell,
  BookOpen,
  ClipboardCheck,
} from "lucide-react";

import { fetchRequests } from "@/lib/request-operations";
import { getTicketRequestCode } from "@/lib/ticket-operations";
import { withCache } from "@/lib/cache";
import UserProfileModal from "@/components/user/user-profile-modal";

interface MenuItemProps {
  isActive: boolean;
}

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<UserSession | null>(null);
  const [pendingRequestsCount, setPendingRequestsCount] = useState<number>(0);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  useEffect(() => {
    const current = getCurrentUser();
    setUser(current);

    if (current && current.role !== "Customer") {
      withCache(
        `sidebar:nhan_su_sync:${current.email.toLowerCase().trim()}`,
        async () => {
          await syncCurrentUserFromNhanSu(current.email);
          return true;
        },
        300
      )
        .then(() => {
          const latest = getCurrentUser();
          if (latest) {
            setUser(latest);
          }
        })
        .catch(() => {});
    }

    const handleAuthChange = () => {
      setUser(getCurrentUser());
    };
    window.addEventListener("jpt-auth-change", handleAuthChange);
    return () => {
      window.removeEventListener("jpt-auth-change", handleAuthChange);
    };
  }, []);

  useEffect(() => {
    const fetchCounts = async () => {
      // Skip polling when tab is hidden in the background to save Supabase Egress
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }

      try {
        const totalPending = await withCache<number>(
          "sidebar:pending_counts",
          async () => {
            // 1. Fetch tickets from Supabase for customer requests
            const { data, error } = await supabase
              .from("tickets")
              .select("ticket_id, tt_type, tt_status, request_code, document_link, remark");

            let pendingCustomer = 0;
            if (!error && data) {
              // Identify tickets that have already progressed beyond 'New'
              const activeTicketCodes = new Set<string>();
              data.forEach((t) => {
                const tid = (t.ticket_id || '').toUpperCase();
                if (tid.startsWith('TK-')) {
                  const st = (t.tt_status || '').toLowerCase().trim();
                  if (st !== 'new' && st !== 'chờ tiếp nhận') {
                    const rc = getTicketRequestCode(t);
                    if (rc) {
                      const upper = rc.toUpperCase();
                      activeTicketCodes.add(upper);
                      activeTicketCodes.add(upper.replace(/^CR-/, 'TH-'));
                      activeTicketCodes.add(upper.replace(/^TH-/, 'CR-'));
                    }
                  }
                }
              });

              pendingCustomer = data.filter((t) => {
                const tid = (t.ticket_id || '').toUpperCase();
                if (tid.startsWith('CR-') || tid.startsWith('TH-')) {
                  const st = (t.tt_status || '').toLowerCase().trim();
                  const isRawPending = st === 'new' || st === 'chờ tiếp nhận';
                  if (!isRawPending) return false;
                  // If an active ticket exists for this request, it is NOT pending
                  if (activeTicketCodes.has(tid)) return false;
                  if (t.document_link && t.document_link.toUpperCase().startsWith('TK-')) return false;
                  return true;
                }
                return false;
              }).length;
            }

            // 2. Internal Service requests & Task requests (uses cached fetchRequests)
            const localRequests = await fetchRequests();
            const pendingInternal = (localRequests || []).filter(
              (r) => r.status === 'New' || (r.status as string) === 'Chờ tiếp nhận'
            ).length;

            // Total of all 3 parts (Customer + Service + Task)
            return pendingCustomer + pendingInternal;
          },
          60 // Cache 60 giây để giảm tải Egress cho Supabase
        );

        setPendingRequestsCount(totalPending);
      } catch (err) {
        console.error("Error fetching counts:", err);
      }
    };

    fetchCounts();
    const interval = setInterval(fetchCounts, 60000); // 60 giây thay vì 5 giây
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchCounts();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const menuItemClass = ({ isActive }: MenuItemProps) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-lg transition-all duration-200 text-sm font-medium whitespace-nowrap overflow-hidden relative group ${
      isActive
        ? "bg-teal-500/20 text-teal-400 font-semibold"
        : "text-gray-300 hover:text-white hover:bg-white/5"
    }`;

  const handleLogoutClick = () => {
    logout();
    router.push("/login");
  };

  const showLink = (path: string) => {
    if (!user) return false;
    return hasAccess(user.role, path);
  };

  // Section visibility checks
  const showServiceSection = showLink("/requests") || showLink("/tickets") || showLink("/maintenance") || showLink("/projects") || showLink("/notifications");
  const showInfoSection = showLink("/customers") || showLink("/contacts") || showLink("/nhan-su") || showLink("/contracts") || showLink("/sla");
  const showSystemSection = showLink("/users") || showLink("/settings") || showLink("/system");

  return (
    <aside className="w-[230px] min-h-screen bg-slate-900 border-r border-slate-700/80 flex flex-col justify-between px-3.5 py-6 shrink-0">
      <div>
        {/* LOGO */}
        <div className="mb-6 px-1">
          <div className="flex items-center gap-2.5">
            <div className="h-11 w-12 flex items-center justify-center shrink-0">
              <img
                src="/jpt-logo.png"
                alt="JPT Logo"
                className="h-10 w-auto max-w-[90px] object-contain drop-shadow-md"
                style={{ mixBlendMode: 'screen' }}
              />
            </div>
            <div className="flex flex-col min-w-0">
              <h1 className="text-base font-black text-white tracking-tight leading-tight">Helpdesk</h1>
              <span className="text-[9.5px] text-cyan-400 font-extrabold uppercase tracking-wider mt-0.5 whitespace-nowrap">
                Portal & Management
              </span>
            </div>
          </div>
        </div>

        {/* DASHBOARD, CÔNG VIỆC CỦA TÔI & CÔNG VIỆC CỦA TEAM (STANDALONE AT TOP OUTSIDE DỊCH VỤ) */}
        {(showLink("/dashboard") || showLink("/my-work") || showLink("/team-work")) && (
          <div className="mb-5 space-y-1">
            {showLink("/dashboard") && (
              <Link
                href="/dashboard"
                className={menuItemClass({ isActive: pathname === "/dashboard" })}
              >
                <LayoutDashboard size={18} className="shrink-0" />
                <span className="truncate">Dashboard</span>
              </Link>
            )}
            {showLink("/my-work") && (
              <Link
                href="/my-work"
                className={menuItemClass({ isActive: pathname.startsWith("/my-work") })}
              >
                <ClipboardCheck size={18} className="shrink-0" />
                <span className="truncate">Công việc của tôi</span>
              </Link>
            )}
            {showLink("/team-work") && (
              <Link
                href="/team-work"
                className={menuItemClass({ isActive: pathname.startsWith("/team-work") })}
              >
                <UsersRound size={18} className="shrink-0" />
                <span className="truncate">Công việc của team</span>
              </Link>
            )}
          </div>
        )}

        {/* SECTION 1: DỊCH VỤ */}
        {showServiceSection && (
          <div className="mb-6">
            <p className="text-[11px] uppercase tracking-widest text-cyan-400 font-extrabold mb-2.5 px-2">
              DỊCH VỤ
            </p>

            <div className="space-y-1">
              {showLink("/requests") && (
                <Link
                  href="/requests"
                  onClick={() => {
                    if (typeof window !== "undefined") {
                      window.dispatchEvent(new CustomEvent("sidebar-navigate-requests"));
                    }
                  }}
                  className={menuItemClass({ isActive: pathname.startsWith("/requests") })}
                >
                  <Inbox size={18} className="shrink-0" />
                  <span className="truncate">Yêu cầu</span>
                  {pendingRequestsCount > 0 && (
                    <span className="ml-auto relative flex items-center justify-center shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                      <span className="relative bg-red-600 text-white text-[10px] font-extrabold rounded-full px-1.5 min-w-[20px] h-5 flex items-center justify-center animate-pulse shadow-sm">
                        {pendingRequestsCount}
                      </span>
                    </span>
                  )}
                </Link>
              )}

              {showLink("/tickets") && (
                <div className="relative group">
                  <Link
                    href="/tickets"
                    className={menuItemClass({
                      isActive: pathname.startsWith("/tickets"),
                    })}
                  >
                    <AlertCircle size={18} className="shrink-0" />
                    <span className="truncate">Quản Lý Ticket</span>
                  </Link>
                </div>
              )}

              {showLink("/maintenance") && (
                <Link
                  href="/maintenance"
                  className={menuItemClass({
                    isActive: pathname === "/maintenance" || pathname.startsWith("/maintenance/"),
                  })}
                >
                  <Wrench size={18} className="shrink-0" />
                  <span className="truncate">Dịch Vụ Bảo Trì</span>
                </Link>
              )}

              {showLink("/projects") && (
                <Link
                  href="/projects"
                  className={menuItemClass({ isActive: pathname.startsWith("/projects") })}
                >
                  <FolderOpen size={18} className="shrink-0" />
                  <span className="truncate">Triển khai dự án</span>
                </Link>
              )}

              {showLink("/notifications") && (
                <Link
                  href="/notifications"
                  className={menuItemClass({ isActive: pathname.startsWith("/notifications") })}
                >
                  <Bell size={18} className="shrink-0" />
                  <span className="truncate">Thông báo</span>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* SECTION 2: THÔNG TIN (Renamed from QUẢN LÝ THÔNG TIN) */}
        {showInfoSection && (
          <div className="mb-6">
            <p className="text-[11px] uppercase tracking-widest text-cyan-400 font-extrabold mb-2.5 px-2">
              THÔNG TIN
            </p>

            <div className="space-y-1">
              {(showLink("/customers") || showLink("/opportunities") || showLink("/contacts") || showLink("/nhan-su") || showLink("/contracts")) && (
                <Link
                  href="/customers"
                  className={menuItemClass({
                    isActive: ["/customers", "/opportunities", "/contacts", "/nhan-su", "/contracts"].some(path => pathname.startsWith(path)),
                  })}
                >
                  <FolderOpen size={18} className="shrink-0" />
                  <span className="truncate">Quản Lý Thông Tin</span>
                </Link>
              )}

              {showLink("/sla") && (
                <Link
                  href="/sla"
                  className={menuItemClass({
                    isActive: pathname.startsWith("/sla"),
                  })}
                >
                  <AlertCircle size={18} className="shrink-0" />
                  <span className="truncate">Quản lý SLA</span>
                </Link>
              )}
            </div>
          </div>
        )}

        {/* SECTION 3: HỆ THỐNG */}
        {showSystemSection && (
          <div className="mb-6">
            <p className="text-[11px] uppercase tracking-widest text-cyan-400 font-extrabold mb-2.5 px-2">
              HỆ THỐNG
            </p>

            <div className="space-y-1">
              {(showLink("/system") || showLink("/users") || showLink("/settings")) && (
                <Link
                  href="/users"
                  className={menuItemClass({
                    isActive: ["/system", "/users", "/settings"].some(path => pathname.startsWith(path)),
                  })}
                >
                  <Server size={18} className="shrink-0" />
                  <span className="truncate">Quản lý hệ thống</span>
                </Link>
              )}
            </div>
          </div>
        )}
      </div>

      {/* USER PROFILE & GUIDE & LOGOUT */}
      <div className="pt-3 border-t border-slate-700/80 space-y-1.5">
        {/* NÚT USER: MỞ FORM USER INFORMATION & ĐỔI MẬT KHẨU */}
        <button
          type="button"
          onClick={() => setIsProfileModalOpen(true)}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-750 border border-slate-700/70 hover:border-cyan-500/50 text-left transition-all duration-200 cursor-pointer group shadow-sm"
          title="Xem thông tin người dùng & Đổi mật khẩu"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-500 to-cyan-600 flex items-center justify-center text-white font-black text-xs shrink-0 shadow-xs group-hover:scale-105 transition-transform overflow-hidden">
            {user?.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name || "Avatar"}
                className="w-full h-full object-cover"
              />
            ) : user?.name ? (
              user.name.charAt(0).toUpperCase()
            ) : (
              <User size={15} />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-white truncate group-hover:text-cyan-300 transition-colors">
              {user?.name || "Tài khoản"}
            </p>
            <p className="text-[10px] text-gray-400 truncate">
              {user?.roleLabel || user?.role || "Người dùng"}
            </p>
          </div>
          <Settings size={14} className="text-gray-400 group-hover:text-cyan-300 transition shrink-0" />
        </button>

        <Link
          href="/guide"
          className={menuItemClass({ isActive: pathname.startsWith("/guide") })}
        >
          <BookOpen size={18} className="shrink-0 text-cyan-400" />
          <span className="truncate">Hướng dẫn sử dụng</span>
        </Link>

        <button
          onClick={handleLogoutClick}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-gray-300 hover:text-white hover:bg-white/5 transition-all text-sm font-medium cursor-pointer"
        >
          <LogOut size={18} />
          Đăng xuất
        </button>
      </div>

      {/* USER PROFILE & CHANGE PASSWORD MODAL */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        onUserUpdated={(updated) => setUser(updated)}
      />
    </aside>
  );
}