"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  Sparkles,
  ChevronDown,
  Check,
  X,
  Loader2,
  Building2,
  Globe,
  User,
} from "lucide-react";
import { Opportunity, fetchOpportunities } from "@/lib/opportunity-operations";

export interface OpportunitySearchSelectProps {
  value?: string | null;
  onChange: (oppId: string, opportunity?: Opportunity | null) => void;
  opportunities?: Opportunity[];
  allOpportunities?: Opportunity[];
  hasCustomerFilter?: boolean;
  loading?: boolean;
  placeholder?: string;
  allowClear?: boolean;
  disabled?: boolean;
  className?: string;
}

function stripAccents(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function matchesOppQuery(o: Opportunity, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const qNoAccent = stripAccents(q);
  const fields = [
    o.code,
    o.system_code,
    o.name,
    o.customer_name,
    o.customer_code,
    o.phu_trach,
    o.giai_doan,
    o.tinh_trang,
  ];
  return fields.some((f) => {
    if (!f) return false;
    const fl = f.toLowerCase();
    return fl.includes(q) || stripAccents(fl).includes(qNoAccent);
  });
}

export default function OpportunitySearchSelect({
  value = "",
  onChange,
  opportunities,
  allOpportunities: propAllOpportunities,
  hasCustomerFilter = false,
  loading = false,
  placeholder = "-- Tìm theo mã cơ hội, tên cơ hội, khách hàng... --",
  allowClear = true,
  disabled = false,
  className = "",
}: OpportunitySearchSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [scope, setScope] = useState<"customer" | "all">(hasCustomerFilter ? "customer" : "all");
  const [internalAll, setInternalAll] = useState<Opportunity[]>(propAllOpportunities || []);
  const [loadingAll, setLoadingAll] = useState(false);
  const [dropdownRect, setDropdownRect] = useState<DOMRect | null>(null);
  const [mounted, setMounted] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const triggerBtnRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setScope(hasCustomerFilter ? "customer" : "all");
  }, [hasCustomerFilter]);

  useEffect(() => {
    if (propAllOpportunities && propAllOpportunities.length > 0) {
      setInternalAll(propAllOpportunities);
    }
  }, [propAllOpportunities]);

  useEffect(() => {
    if (!isOpen || internalAll.length > 0) return;
    let alive = true;
    setLoadingAll(true);
    fetchOpportunities()
      .then((data) => {
        if (alive) setInternalAll(data || []);
      })
      .catch((err) => console.error("OpportunitySearchSelect load all error:", err))
      .finally(() => {
        if (alive) setLoadingAll(false);
      });
    return () => {
      alive = false;
    };
  }, [isOpen, internalAll.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
        setSearchQuery("");
      }
    };
    const updateRect = () => {
      if (triggerBtnRef.current) {
        setDropdownRect(triggerBtnRef.current.getBoundingClientRect());
      }
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", updateRect, true);
    window.addEventListener("resize", updateRect);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", updateRect, true);
      window.removeEventListener("resize", updateRect);
    };
  }, [isOpen]);

  const customerList = opportunities || [];
  const allList = internalAll.length > 0 ? internalAll : customerList;

  const selectedOpp = useMemo(() => {
    if (!value) return null;
    return customerList.find((o) => o.id === value) || allList.find((o) => o.id === value) || null;
  }, [value, customerList, allList]);

  const { primaryList, extraGlobalMatches } = useMemo(() => {
    const activeSource = scope === "customer" && hasCustomerFilter ? customerList : allList;
    const filtered = activeSource.filter((o) => matchesOppQuery(o, searchQuery));

    let extra: Opportunity[] = [];
    if (scope === "customer" && hasCustomerFilter && searchQuery.trim().length >= 2) {
      const existingIds = new Set(filtered.map((o) => o.id));
      extra = allList
        .filter((o) => !existingIds.has(o.id) && matchesOppQuery(o, searchQuery))
        .slice(0, 30);
    }

    return {
      primaryList: filtered.slice(0, 120),
      extraGlobalMatches: extra,
    };
  }, [scope, hasCustomerFilter, customerList, allList, searchQuery]);

  const handleToggle = () => {
    if (disabled) return;
    if (!isOpen && triggerBtnRef.current) {
      setDropdownRect(triggerBtnRef.current.getBoundingClientRect());
      setIsOpen(true);
      setTimeout(() => searchInputRef.current?.focus(), 30);
    } else {
      setIsOpen(false);
      setSearchQuery("");
    }
  };

  const handleSelect = (o: Opportunity) => {
    onChange(o.id, o);
    setIsOpen(false);
    setSearchQuery("");
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("", null);
    setSearchQuery("");
  };

  const dropdownStyle = useMemo<React.CSSProperties>(() => {
    if (!dropdownRect) return {};
    const spaceBelow = window.innerHeight - dropdownRect.bottom - 16;
    const openUp = spaceBelow < 260 && dropdownRect.top > 300;
    const width = Math.max(dropdownRect.width, 400);
    const maxLeft = window.innerWidth - width - 12;
    return {
      position: "fixed",
      left: Math.max(12, Math.min(dropdownRect.left, maxLeft)),
      width: Math.min(width, window.innerWidth - 24),
      ...(openUp
        ? { bottom: window.innerHeight - dropdownRect.top + 6 }
        : { top: dropdownRect.bottom + 6 }),
      zIndex: 9999,
    };
  }, [dropdownRect]);

  const renderOppRow = (o: Opportunity) => {
    const isSelected = o.id === value;
    return (
      <button
        key={o.id}
        type="button"
        onClick={() => handleSelect(o)}
        className={`w-full text-left px-3 py-2 rounded-xl transition cursor-pointer border ${
          isSelected
            ? "bg-amber-50/90 border-amber-200"
            : "border-transparent hover:bg-slate-50 hover:border-slate-200/80"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-mono font-bold">
              {o.code}
            </span>
            {o.giai_doan && (
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                {o.giai_doan}
              </span>
            )}
          </div>
          {isSelected && <Check size={14} className="text-amber-600 shrink-0 mt-0.5" />}
        </div>
        <p className="text-xs font-medium text-slate-800 mt-1 line-clamp-2 leading-snug">{o.name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500">
          {o.customer_name && (
            <span className="inline-flex items-center gap-1 truncate max-w-[260px]">
              <Building2 size={10} className="text-slate-400 shrink-0" />
              <span className="truncate">{o.customer_name}</span>
            </span>
          )}
          {o.phu_trach && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <User size={10} className="text-slate-400" />
              <span>{o.phu_trach}</span>
            </span>
          )}
        </div>
      </button>
    );
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        ref={triggerBtnRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        className={`w-full px-3 py-2.5 bg-white border rounded-xl text-left text-sm flex items-center justify-between gap-2 transition ${
          isOpen
            ? "border-amber-500 ring-2 ring-amber-500/20"
            : "border-slate-200 hover:border-slate-300"
        } ${disabled ? "bg-slate-100 text-slate-400 cursor-not-allowed" : "cursor-pointer"}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Sparkles
            size={15}
            className={selectedOpp ? "text-amber-600 shrink-0" : "text-slate-400 shrink-0"}
          />
          {selectedOpp ? (
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-mono font-bold shrink-0">
                {selectedOpp.code}
              </span>
              <span className="text-xs font-medium text-slate-800 truncate">{selectedOpp.name}</span>
            </div>
          ) : (
            <span className="text-slate-400 truncate">
              {loading ? "Đang tải danh sách cơ hội..." : placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(loading || loadingAll) && <Loader2 size={14} className="animate-spin text-amber-500" />}
          {allowClear && selectedOpp && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") handleClear(e as any);
              }}
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              title="Bỏ chọn cơ hội"
            >
              <X size={14} />
            </span>
          )}
          <ChevronDown
            size={15}
            className={`text-slate-400 transition-transform ${isOpen ? "rotate-180" : ""}`}
          />
        </div>
      </button>

      {mounted &&
        isOpen &&
        dropdownRect &&
        createPortal(
          <div
            ref={dropdownRef}
            style={dropdownStyle}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[360px]"
          >
            <div className="p-2.5 border-b border-slate-100 bg-slate-50/70 space-y-2 shrink-0">
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm mã cơ hội, tên cơ hội, khách hàng, phụ trách..."
                  className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {hasCustomerFilter && (
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="inline-flex items-center bg-white border border-slate-200 rounded-lg p-0.5 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setScope("customer")}
                      className={`px-2 py-0.5 rounded-md font-semibold transition cursor-pointer ${
                        scope === "customer"
                          ? "bg-amber-600 text-white"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      Theo khách hàng ({customerList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setScope("all")}
                      className={`px-2 py-0.5 rounded-md font-semibold transition cursor-pointer inline-flex items-center gap-1 ${
                        scope === "all"
                          ? "bg-amber-600 text-white"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <Globe size={11} />
                      <span>Tất cả ({allList.length})</span>
                    </button>
                  </div>
                  <span className="text-slate-400">Hiển thị {primaryList.length} kết quả</span>
                </div>
              )}
            </div>

            <div className="overflow-y-auto p-1.5 space-y-1 flex-1">
              {loading || (scope === "all" && loadingAll && allList.length === 0) ? (
                <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin text-amber-500" />
                  <span>Đang tải cơ hội...</span>
                </div>
              ) : primaryList.length === 0 && extraGlobalMatches.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-2">
                  <p className="text-xs text-slate-500">Không tìm thấy cơ hội phù hợp.</p>
                  {hasCustomerFilter && scope === "customer" && allList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScope("all")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold transition cursor-pointer"
                    >
                      <Globe size={12} />
                      <span>Tìm trong tất cả {allList.length} cơ hội</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {primaryList.map(renderOppRow)}
                  {extraGlobalMatches.length > 0 && (
                    <div className="pt-2 mt-2 border-t border-slate-200/80 space-y-1">
                      <div className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide text-amber-700 bg-amber-50 rounded-lg flex items-center gap-1.5">
                        <Globe size={11} />
                        <span>
                          Tìm thấy thêm trong toàn bộ cơ hội ({extraGlobalMatches.length})
                        </span>
                      </div>
                      {extraGlobalMatches.map(renderOppRow)}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
