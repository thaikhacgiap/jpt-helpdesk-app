"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardCheck,
  LayoutDashboard,
  Users,
  FileText,
  FolderGit2,
  Wrench,
  ShieldCheck,
  Settings,
  HelpCircle,
  UserCheck,
  PhoneCall,
  User,
  UsersRound,
  Server,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth-operations";
import { fetchNhanSu } from "@/lib/nhan-su-operations";
import {
  computeMyWorkAlerts,
  fetchMyWorkBundle,
  MY_WORK_FILTER_EVENT,
  MY_WORK_UPDATED_EVENT,
  MyWorkAlertSummary,
} from "@/lib/my-work-operations";

export interface NavTabItem {
  href: string;
  label: string;
  icon?: any;
}

interface HeaderProps {
  title: string;
  description: string;
  tabs?: { id: string; label: string; icon?: any }[];
  activeTab?: string;
  setActiveTab?: (id: string) => void;
  navTabs?: NavTabItem[];
  className?: string;
  hideExtraActions?: boolean;
}

const EMPTY_ALERTS: MyWorkAlertSummary = {
  green: 0,
  yellow: 0,
  orange: 0,
  red: 0,
  breakdown: {
    tickets: { total: 0, yellow: 0, orange: 0, red: 0 },
    maintenance: { total: 0, yellow: 0, orange: 0, red: 0 },
    projects: { total: 0, yellow: 0, orange: 0, red: 0 },
  },
};

const getIconForTitle = (title: string) => {
  const t = title.toLowerCase();
  if (t.includes("công việc của team") || t.includes("team")) return <UsersRound size={18} />;
  if (t.includes("công việc")) return <ClipboardCheck size={18} />;
  if (t.includes("bảng điều khiển") || t.includes("dashboard")) return <LayoutDashboard size={18} />;
  if (t.includes("khách hàng")) return <Users size={18} />;
  if (t.includes("hợp đồng")) return <FileText size={18} />;
  if (t.includes("dự án")) return <FolderGit2 size={18} />;
  if (t.includes("nhân sự")) return <UserCheck size={18} />;
  if (t.includes("liên hệ")) return <PhoneCall size={18} />;
  if (t.includes("sla")) return <ShieldCheck size={18} />;
  if (t.includes("hệ thống")) return <Server size={18} />;
  if (t.includes("người dùng") || t.includes("phân quyền")) return <User size={18} />;
  if (t.includes("cài đặt")) return <Settings size={18} />;
  if (t.includes("bảo trì")) return <Wrench size={18} />;
  return <HelpCircle size={18} />;
};

export default function Header({
  title,
  description,
  tabs,
  activeTab,
  setActiveTab,
  navTabs,
  className,
  hideExtraActions,
}: HeaderProps) {
  const pathname = usePathname();
  const [alerts, setAlerts] = useState<MyWorkAlertSummary>(EMPTY_ALERTS);
  const [alertsLoaded, setAlertsLoaded] = useState(false);

  const isMaintenanceOrProjects =
    pathname?.startsWith("/maintenance") ||
    pathname?.startsWith("/projects") ||
    title.toLowerCase().includes("bảo trì") ||
    title.toLowerCase().includes("dự án") ||
    title.toLowerCase().includes("triển khai");

  const shouldHideActions = hideExtraActions ?? isMaintenanceOrProjects;

  const loadAlerts = useCallback(async (forceRefresh = false) => {
    const user = getCurrentUser();
    if (!user?.email && !user?.name) return;
    try {
      const nhanSu = await fetchNhanSu().catch(() => []);
      const bundle = await fetchMyWorkBundle(
        { name: user.name, email: user.email },
        nhanSu || [],
        forceRefresh
      );
      setAlerts(computeMyWorkAlerts(bundle));
      setAlertsLoaded(true);
    } catch {
      // Non-blocking indicator fetch
    }
  }, []);

  useEffect(() => {
    if (shouldHideActions) return;
    let active = true;
    const run = async (force = false) => {
      if (!active) return;
      await loadAlerts(force);
    };
    run(false);

    const handleUpdated = () => {
      run(true);
    };
    window.addEventListener(MY_WORK_UPDATED_EVENT, handleUpdated);
    return () => {
      active = false;
      window.removeEventListener(MY_WORK_UPDATED_EVENT, handleUpdated);
    };
  }, [shouldHideActions, loadAlerts]);

  const handleIndicatorClick = (
    filter: "active" | "due_not_started" | "overdue_48h" | "overdue_over_48h"
  ) => {
    if (pathname === "/my-work" && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(MY_WORK_FILTER_EVENT, { detail: { filter } }));
    }
  };

  const b = alerts.breakdown;

  return (
    <div className={`flex items-center justify-between gap-3 ${className || "mb-6"} bg-gradient-to-r from-teal-800/90 via-teal-900/95 to-slate-900/95 backdrop-blur-md border border-teal-700/30 text-white py-2.5 px-4 rounded-xl shadow-[0_4px_20px_rgba(13,148,136,0.15)] relative overflow-hidden shrink-0`}>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_-20%,rgba(20,184,166,0.15),transparent_60%)] pointer-events-none" />

      {/* LEFT TITLE BLOCK */}
      <div className="flex items-center gap-3 relative z-10 py-1">
        <div className="w-10 h-10 rounded-xl bg-white/10 backdrop-blur-xs flex items-center justify-center text-white border border-white/10 shrink-0">
          {getIconForTitle(title)}
        </div>
        <div className="space-y-0 text-left">
          <h1 className="text-[17px] font-bold tracking-tight text-white leading-tight">
            {title}
          </h1>
          <p className="text-xs text-teal-200/70 font-medium leading-normal">
            {description}
          </p>
        </div>
      </div>

      {/* CENTER/RIGHT TABS & ACTIONS */}
      <div className="flex items-center gap-2.5 relative z-10">
        {/* LINK-BASED NAV TABS (For Quản lý thông tin & Quản lý hệ thống) */}
        {navTabs && navTabs.length > 0 && (
          <div className="flex bg-slate-900/60 p-1 rounded-xl border border-slate-700/50 shadow-inner gap-1 max-h-10 overflow-x-auto custom-scrollbar">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = pathname === tab.href || pathname.startsWith(tab.href + "/");
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
                    isActive
                      ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold border-amber-300/40 shadow-[0_2px_10px_rgba(245,158,11,0.3)]"
                      : "bg-white/5 text-slate-200 border-white/5 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {Icon && <Icon size={13} className={isActive ? "text-slate-950" : "text-slate-300"} />}
                  <span>{tab.label}</span>
                </Link>
              );
            })}
          </div>
        )}

        {/* STATE-BASED BUTTON TABS (Optional) */}
        {tabs && tabs.length > 0 && setActiveTab && (
          <div className="flex bg-slate-900/60 p-1 rounded-xl border border-slate-700/50 shadow-inner gap-1 max-h-10 overflow-x-auto custom-scrollbar">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
                    isActive
                      ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-extrabold border-amber-300/40 shadow-[0_2px_10px_rgba(245,158,11,0.3)]"
                      : "bg-white/5 text-slate-200 border-white/5 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {Icon && <Icon size={13} className={isActive ? "text-slate-950" : "text-slate-300"} />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* GUIDE LINK & 3-COLOR TASK STATUS INDICATORS */}
        {!shouldHideActions && (
          <>
            <Link
              href="/guide"
              title="Hướng dẫn sử dụng & Tải PDF"
              className="cursor-pointer w-9 h-9 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center border border-white/10 transition shrink-0 text-slate-200 hover:text-cyan-300"
            >
              <HelpCircle size={16} />
            </Link>

            <div
              className="flex items-center gap-1.5 px-1.5 py-1 rounded-xl bg-slate-950/35 border border-white/15 shrink-0"
              aria-label="Chỉ thị trạng thái công việc của tôi"
            >
              {/* GREEN: Tổng các task đang thực hiện */}
              <Link
                href="/my-work"
                onClick={() => handleIndicatorClick("active")}
                title={`Tổng công việc đang thực hiện: ${alerts.green} (Ticket: ${b.tickets.total} · Bảo trì: ${b.maintenance.total} · Dự án: ${b.projects.total})`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/40 transition cursor-pointer"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)] shrink-0" />
                <span className="text-xs font-bold text-emerald-100 tabular-nums leading-none">
                  {alertsLoaded ? alerts.green : "–"}
                </span>
              </Link>

              {/* YELLOW: Đến hạn nhưng vẫn ở trạng thái chưa thực hiện */}
              <Link
                href="/my-work?alert=yellow"
                onClick={() => handleIndicatorClick("due_not_started")}
                title={`Đến hạn nhưng vẫn chưa thực hiện: ${alerts.yellow} (Ticket: ${b.tickets.yellow} · Bảo trì: ${b.maintenance.yellow} · Dự án: ${b.projects.yellow})`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-yellow-400/20 hover:bg-yellow-400/35 border border-yellow-300/50 transition cursor-pointer"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-yellow-300 shadow-[0_0_8px_rgba(253,224,71,0.9)] shrink-0" />
                <span className="text-xs font-bold text-yellow-100 tabular-nums leading-none">
                  {alertsLoaded ? alerts.yellow : "–"}
                </span>
              </Link>

              {/* ORANGE: Hết hạn chưa update trong vòng 48h */}
              <Link
                href="/my-work?alert=orange"
                onClick={() => handleIndicatorClick("overdue_48h")}
                title={`Hết hạn chưa cập nhật trong vòng 48h: ${alerts.orange} (Ticket theo duration: ${b.tickets.orange} · Bảo trì: ${b.maintenance.orange} · Dự án: ${b.projects.orange})`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-500/25 hover:bg-orange-500/40 border border-orange-400/55 transition cursor-pointer"
              >
                <span className="w-2.5 h-2.5 rounded-full bg-orange-500 shadow-[0_0_8px_rgba(249,115,22,0.9)] shrink-0" />
                <span className="text-xs font-bold text-orange-100 tabular-nums leading-none">
                  {alertsLoaded ? alerts.orange : "–"}
                </span>
              </Link>

              {/* RED: Hết hạn quá 48h chưa update */}
              <Link
                href="/my-work?alert=red"
                onClick={() => handleIndicatorClick("overdue_over_48h")}
                title={`Hết hạn quá 48h chưa cập nhật: ${alerts.red} (Ticket theo duration: ${b.tickets.red} · Bảo trì: ${b.maintenance.red} · Dự án: ${b.projects.red})`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-500/25 hover:bg-red-500/40 border border-red-400/55 transition cursor-pointer"
              >
                <span
                  className={`w-2.5 h-2.5 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.95)] shrink-0 ${
                    alerts.red > 0 ? "animate-pulse" : ""
                  }`}
                />
                <span className="text-xs font-bold text-red-100 tabular-nums leading-none">
                  {alertsLoaded ? alerts.red : "–"}
                </span>
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}