"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Activity,
  Users,
  UserCheck,
  Building2,
  Search,
  Clock,
  Globe,
  RefreshCw,
  Wifi,
  WifiOff
} from "lucide-react";
import {
  OnlineUserPresence,
  subscribeOnlineUsers,
  getOnlineUsersSnapshot
} from "@/lib/presence-service";
import { getCurrentUser, UserSession } from "@/lib/auth-operations";

const ROUTE_LABELS: Record<string, string> = {
  "/dashboard": "Bảng điều khiển",
  "/requests": "Yêu cầu dịch vụ",
  "/tickets": "Vé hỗ trợ (Tickets)",
  "/maintenance": "Bảo trì định kỳ",
  "/projects": "Quản lý Dự án",
  "/customers": "Khách hàng",
  "/opportunities": "Cơ hội kinh doanh",
  "/contacts": "Danh bạ Liên hệ",
  "/nhan-su": "Hồ sơ Nhân sự",
  "/contracts": "Hợp đồng dịch vụ",
  "/sla": "Cam kết SLA",
  "/users": "Quản lý Hệ thống",
  "/settings": "Cấu hình hệ thống",
  "/system": "Sao lưu & Phục hồi",
  "/portal": "Cổng khách hàng (Portal)",
  "/notifications": "Thông báo",
  "/guide": "Hướng dẫn sử dụng"
};

function getReadableRoute(path: string): string {
  if (!path) return "Bảng điều khiển";
  if (ROUTE_LABELS[path]) return ROUTE_LABELS[path];
  const matchedKey = Object.keys(ROUTE_LABELS).find((key) => path.startsWith(key + "/"));
  if (matchedKey) return `${ROUTE_LABELS[matchedKey]} (Chi tiết)`;
  return path;
}

function formatStartTime(isoString: string): string {
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return "—";
  const pad = (n: number) => String(n).padStart(2, "0");
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
  return `${time} • ${day}`;
}

function formatDuration(isoString: string, nowMs: number): string {
  const startMs = new Date(isoString).getTime();
  if (isNaN(startMs)) return "—";
  const diffSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  if (diffSec < 60) return "Vừa truy cập";
  const totalMin = Math.floor(diffSec / 60);
  if (totalMin < 60) return `${totalMin} phút`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours} giờ ${mins} phút` : `${hours} giờ`;
}

export default function AccessStatus() {
  const [onlineUsers, setOnlineUsers] = useState<OnlineUserPresence[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("All");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);

  useEffect(() => {
    setCurrentUser(getCurrentUser());
    const unsubscribe = subscribeOnlineUsers((users, connected) => {
      setOnlineUsers(users);
      setIsConnected(connected);
    });

    // Cập nhật bộ đếm thời lượng truy cập ở client mỗi 30s (không tốn tài nguyên mạng)
    const tick = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);

    return () => {
      unsubscribe();
      clearInterval(tick);
    };
  }, []);

  const handleManualRefresh = () => {
    const snap = getOnlineUsersSnapshot();
    setOnlineUsers(snap.users);
    setIsConnected(snap.connected);
    setNowMs(Date.now());
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return onlineUsers.filter((u) => {
      const matchesSearch =
        !q ||
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department || "").toLowerCase().includes(q) ||
        (u.roleLabel || "").toLowerCase().includes(q);
      const matchesRole = roleFilter === "All" || u.role === roleFilter;
      return matchesSearch && matchesRole;
    });
  }, [onlineUsers, searchQuery, roleFilter]);

  const internalOnlineCount = useMemo(
    () => onlineUsers.filter((u) => u.role !== "Customer").length,
    [onlineUsers]
  );

  const customerOnlineCount = useMemo(
    () => onlineUsers.filter((u) => u.role === "Customer").length,
    [onlineUsers]
  );

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case "Admin":
        return "bg-rose-50 text-rose-700 border-rose-200/50";
      case "PM":
        return "bg-purple-50 text-purple-700 border-purple-200/50";
      case "Technical":
        return "bg-amber-50 text-amber-700 border-amber-200/50";
      case "Customer":
        return "bg-blue-50 text-blue-700 border-blue-200/50";
      default:
        return "bg-slate-50 text-slate-700 border-slate-200";
    }
  };

  return (
    <div>
      {/* KPI Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-6">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/60 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Đang truy cập (Online)
            </p>
            <div className="flex items-center gap-2.5 mt-1">
              <h3 className="text-2xl font-bold text-emerald-600">{onlineUsers.length}</h3>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Realtime
              </span>
            </div>
          </div>
          <div className="w-11 h-11 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600">
            <Activity size={20} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/60 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Nhân sự nội bộ Online
            </p>
            <h3 className="text-2xl font-bold text-slate-800 mt-1">{internalOnlineCount}</h3>
          </div>
          <div className="w-11 h-11 bg-slate-100 rounded-xl flex items-center justify-center text-slate-600">
            <UserCheck size={20} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/60 shadow-xs flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Khách hàng đang truy cập
            </p>
            <h3 className="text-2xl font-bold text-blue-600 mt-1">{customerOnlineCount}</h3>
          </div>
          <div className="w-11 h-11 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
            <Users size={20} />
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200/60 shadow-xs mb-6">
        <div className="flex flex-1 flex-col sm:flex-row items-center gap-3">
          <div className="relative w-full sm:max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm user đang truy cập..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition"
            />
          </div>

          <div className="w-full sm:w-auto">
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full sm:w-auto px-3 py-2 border border-slate-200 rounded-xl text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 transition cursor-pointer"
            >
              <option value="All">Tất cả vai trò</option>
              <option value="Admin">Quản trị viên (Admin)</option>
              <option value="PM">Quản lý Dự án (PM)</option>
              <option value="Technical">Kỹ sư Kỹ thuật (Technical)</option>
              <option value="Customer">Đại diện Khách hàng (Customer)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
              isConnected
                ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
                : "bg-amber-50 text-amber-700 border-amber-200/70"
            }`}
          >
            {isConnected ? <Wifi size={14} /> : <WifiOff size={14} />}
            <span>{isConnected ? "Đang đồng bộ trực tiếp" : "Đang kết nối lại..."}</span>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Online Users Table */}
      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3.5 px-4 w-12 text-center">STT</th>
                <th className="py-3.5 px-4">Người dùng</th>
                <th className="py-3.5 px-4">Email tài khoản</th>
                <th className="py-3.5 px-4">Nhóm phân quyền</th>
                <th className="py-3.5 px-4">Phòng ban</th>
                <th className="py-3.5 px-4">Trang đang xem</th>
                <th className="py-3.5 px-4">Thời gian bắt đầu truy cập</th>
                <th className="py-3.5 px-4">Thời lượng</th>
                <th className="py-3.5 px-4 text-center">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    <div className="flex flex-col items-center gap-2">
                      <Activity size={28} className="text-slate-300" />
                      <p className="text-sm font-medium text-slate-500">
                        {onlineUsers.length === 0
                          ? "Đang đồng bộ danh sách người dùng truy cập..."
                          : "Không tìm thấy người dùng phù hợp với bộ lọc."}
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u, idx) => {
                  const isSelf =
                    currentUser?.email?.toLowerCase().trim() === u.email.toLowerCase().trim();
                  const initial = (u.name || u.email || "U").trim().charAt(0).toUpperCase();

                  return (
                    <tr
                      key={u.email}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-4 text-center font-semibold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative shrink-0">
                            <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-xs font-bold text-slate-700">
                              {initial}
                            </div>
                            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-800">{u.name}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-600 text-[10px] font-bold border border-blue-200/60">
                                  Bạn
                                </span>
                              )}
                              {u.tabCount > 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                  {u.tabCount} tab
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 font-medium">{u.email}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-semibold text-slate-800">{u.roleLabel}</span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${getRoleBadgeColor(
                              u.role
                            )}`}
                          >
                            {u.role}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        <div className="flex items-center gap-1.5">
                          <Building2 size={13} className="text-slate-400 shrink-0" />
                          <span>{u.department || "—"}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/80 text-slate-700 font-medium">
                          <Globe size={12} className="text-blue-500 shrink-0" />
                          <span>{getReadableRoute(u.currentPath)}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-700 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <Clock size={13} className="text-slate-400 shrink-0" />
                          <span>{formatStartTime(u.startedAt)}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-medium text-blue-700 whitespace-nowrap">
                        {formatDuration(u.startedAt, nowMs)}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/70 whitespace-nowrap">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          Đang trực tuyến
                        </span>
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
  );
}
