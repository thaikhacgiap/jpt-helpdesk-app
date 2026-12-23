"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import MainLayout from "@/components/layout/main-layout";
import TicketFormModal from "../ticket-form-modal";
import { getCurrentUser } from "@/lib/auth-operations";
import { canCreateTicketRole } from "@/lib/permission-matrix";
import { ShieldAlert, ArrowLeft } from "lucide-react";

export default function CreateTicketPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    const user = getCurrentUser();
    setAllowed(canCreateTicketRole(user?.role));
  }, []);

  return (
    <MainLayout>
      {allowed === false ? (
        <div className="h-[calc(100vh-140px)] flex items-center justify-center">
          <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md text-center space-y-3 shadow-sm">
            <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto">
              <ShieldAlert size={22} />
            </div>
            <h2 className="text-base font-bold text-slate-800">Không có quyền tạo mới Ticket</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Nhóm Kỹ thuật không được phép tạo mới Ticket hoặc Yêu cầu dịch vụ (SR), chỉ được tạo Yêu cầu công việc (TR).
            </p>
            <Link
              href="/tickets"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition"
            >
              <ArrowLeft size={13} />
              <span>Quay lại Danh sách Ticket</span>
            </Link>
          </div>
        </div>
      ) : (
        <TicketFormModal mode="create" isPage={true} />
      )}
    </MainLayout>
  );
}
