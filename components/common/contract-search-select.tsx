"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  FileText,
  ChevronDown,
  Check,
  X,
  Loader2,
  Building2,
  Calendar,
  Globe,
  User,
} from "lucide-react";
import { Contract, fetchContracts } from "@/lib/contract-operations";

export interface ContractSearchSelectProps {
  value?: string | null;
  /** Which field to read/emit as `value`. Defaults to `"contract_no"` for Ticket filter compatibility; pass `"id"` for Project link. */
  valueKey?: "contract_no" | "id";
  onChange: (value: string, contract?: Contract | null) => void;
  /** Primary contract list (e.g. filtered for currently selected customer) */
  contracts?: Contract[];
  /** Full list of all contracts so user can also search across the whole system */
  allContracts?: Contract[];
  /** Whether a customer filter is currently active */
  hasCustomerFilter?: boolean;
  loading?: boolean;
  placeholder?: string;
  allowAll?: boolean;
  allValue?: string;
  allLabel?: string;
  allowClear?: boolean;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  size?: "sm" | "md";
  dropdownPosition?: "fixed" | "absolute";
}

function stripAccents(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

function matchesContractQuery(c: Contract, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const qNoAccent = stripAccents(q);
  const fields = [
    c.contract_no,
    c.project_id,
    c.code,
    c.description,
    c.service,
    c.name,
    c.customer,
    c.end_user,
    c.supplier,
    c.am,
    c.status,
    c.fy,
  ];
  return fields.some((f) => {
    if (!f) return false;
    const fl = f.toLowerCase();
    return fl.includes(q) || stripAccents(fl).includes(qNoAccent);
  });
}

function getStatusPillClass(status?: string): string {
  const s = (status || "").toLowerCase();
  if (s.includes("đang") || s.includes("active") || s.includes("hiệu lực")) {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (s.includes("hoàn thành") || s.includes("completed")) {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  if (s.includes("hết hạn") || s.includes("hủy") || s.includes("expired")) {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-slate-100 text-slate-600 border-slate-200";
}

export default function ContractSearchSelect({
  value = "",
  valueKey = "contract_no",
  onChange,
  contracts,
  allContracts: propAllContracts,
  hasCustomerFilter = false,
  loading = false,
  placeholder = "-- Tìm theo số HĐ, Project ID, nội dung, khách hàng... --",
  allowAll = false,
  allValue = "",
  allLabel = "Tất cả hợp đồng",
  allowClear = true,
  disabled = false,
  required = false,
  className = "",
  size = "md",
}: ContractSearchSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [scope, setScope] = useState<"customer" | "all">(hasCustomerFilter ? "customer" : "all");
  const [internalAll, setInternalAll] = useState<Contract[]>(propAllContracts || []);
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
    if (propAllContracts && propAllContracts.length > 0) {
      setInternalAll(propAllContracts);
    }
  }, [propAllContracts]);

  useEffect(() => {
    if (!isOpen) return;
    if (internalAll.length > 0) return;
    if (!hasCustomerFilter && contracts && contracts.length > 0) return;
    let alive = true;
    setLoadingAll(true);
    fetchContracts()
      .then((data) => {
        if (alive) setInternalAll(data || []);
      })
      .catch((err) => console.error("ContractSearchSelect load all error:", err))
      .finally(() => {
        if (alive) setLoadingAll(false);
      });
    return () => {
      alive = false;
    };
  }, [isOpen, internalAll.length, hasCustomerFilter, contracts]);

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

  const customerList = contracts || [];
  const allList = internalAll.length > 0 ? internalAll : customerList;

  const isAllSelected = allowAll && (!value || value === allValue);

  const selectedContract = useMemo(() => {
    if (isAllSelected || !value) return null;
    const cleanVal = String(value).trim().toLowerCase();
    const matchFn = (c: Contract) => {
      if (valueKey === "id") return c.id === value;
      const no = (c.contract_no || c.code || "").trim().toLowerCase();
      return no === cleanVal || c.id === value;
    };
    return customerList.find(matchFn) || allList.find(matchFn) || null;
  }, [value, valueKey, customerList, allList, isAllSelected]);

  const { primaryList, extraGlobalMatches } = useMemo(() => {
    const activeSource = scope === "customer" && hasCustomerFilter ? customerList : allList;
    const filtered = activeSource.filter((c) => matchesContractQuery(c, searchQuery));

    let extra: Contract[] = [];
    if (scope === "customer" && hasCustomerFilter && searchQuery.trim().length >= 2) {
      const existingIds = new Set(filtered.map((c) => c.id));
      extra = allList
        .filter((c) => !existingIds.has(c.id) && matchesContractQuery(c, searchQuery))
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

  const handleSelect = (c: Contract) => {
    const outVal = valueKey === "id" ? c.id : c.contract_no || c.code || c.id;
    onChange(outVal, c);
    setIsOpen(false);
    setSearchQuery("");
  };

  const handleSelectAll = () => {
    onChange(allValue, null);
    setIsOpen(false);
    setSearchQuery("");
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(allowAll ? allValue : "", null);
    setSearchQuery("");
  };

  const isRowSelected = (c: Contract) => {
    if (isAllSelected || !value) return false;
    if (valueKey === "id") return c.id === value;
    const no = (c.contract_no || c.code || "").trim().toLowerCase();
    return no === String(value).trim().toLowerCase() || c.id === value;
  };

  const renderContractRow = (c: Contract) => {
    const isSelected = isRowSelected(c);
    const titleDesc = c.description || c.name || c.service || "Chưa có mô tả hợp đồng";
    const showEndUser =
      c.end_user &&
      c.customer &&
      c.end_user.trim().toLowerCase() !== c.customer.trim().toLowerCase();

    return (
      <button
        key={c.id}
        type="button"
        onClick={() => handleSelect(c)}
        className={`w-full text-left px-3 py-2 rounded-xl transition cursor-pointer border ${
          isSelected
            ? "bg-blue-50/90 border-blue-200"
            : "border-transparent hover:bg-slate-50 hover:border-slate-200/80"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <span className="text-xs font-bold text-slate-900 font-mono">
              {c.contract_no || c.code || "(Chưa có số HĐ)"}
            </span>
            {c.project_id && (
              <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono font-bold">
                {c.project_id}
              </span>
            )}
            {c.service && (
              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-semibold">
                {c.service}
              </span>
            )}
            {c.status && (
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getStatusPillClass(
                  c.status
                )}`}
              >
                {c.status}
              </span>
            )}
          </div>
          {isSelected && <Check size={14} className="text-blue-600 shrink-0 mt-0.5" />}
        </div>

        <p
          className="text-[11.5px] text-slate-700 mt-1 line-clamp-2 leading-snug"
          title={titleDesc}
        >
          {titleDesc}
        </p>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10.5px] text-slate-500">
          {c.customer && (
            <span className="inline-flex items-center gap-1 truncate max-w-[260px]" title={c.customer}>
              <Building2 size={10} className="text-slate-400 shrink-0" />
              <span className="truncate">{c.customer}</span>
            </span>
          )}
          {showEndUser && (
            <span
              className="inline-flex items-center gap-1 text-teal-700 font-medium truncate max-w-[240px]"
              title={`End User: ${c.end_user}`}
            >
              <span>EU: {c.end_user}</span>
            </span>
          )}
          {(c.signed_date || c.expiry_date) && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <Calendar size={10} className="text-slate-400" />
              <span>
                {c.signed_date || "?"} → {c.expiry_date || "?"}
              </span>
            </span>
          )}
          {c.am && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <User size={10} className="text-slate-400" />
              <span>{c.am}</span>
            </span>
          )}
        </div>
      </button>
    );
  };

  const dropdownStyle = useMemo<React.CSSProperties>(() => {
    if (!dropdownRect) return {};
    const spaceBelow = window.innerHeight - dropdownRect.bottom - 16;
    const openUp = spaceBelow < 260 && dropdownRect.top > 300;
    const width = Math.max(dropdownRect.width, 420);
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

  const isSmall = size === "sm";

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {required && (
        <input
          type="text"
          value={value || ""}
          required
          tabIndex={-1}
          className="sr-only"
          onChange={() => {}}
        />
      )}

      <button
        ref={triggerBtnRef}
        type="button"
        disabled={disabled}
        onClick={handleToggle}
        className={`w-full bg-white border rounded-xl text-left flex items-center justify-between gap-2 transition ${
          isSmall ? "px-3 py-1.5 text-xs h-[38px]" : "px-3 py-2.5 text-sm"
        } ${
          isOpen
            ? "border-blue-500 ring-2 ring-blue-500/20"
            : "border-slate-200 hover:border-slate-300"
        } ${disabled ? "bg-slate-100 text-slate-400 cursor-not-allowed" : "cursor-pointer"}`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <FileText
            size={isSmall ? 13 : 15}
            className={
              selectedContract || (value && !isAllSelected)
                ? "text-blue-600 shrink-0"
                : "text-slate-400 shrink-0"
            }
          />
          {isAllSelected ? (
            <span className="text-slate-700 font-medium truncate">{allLabel}</span>
          ) : selectedContract ? (
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span className="font-mono font-bold text-slate-800 shrink-0">
                {selectedContract.contract_no || selectedContract.code}
              </span>
              {selectedContract.project_id && (
                <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-mono font-bold shrink-0">
                  {selectedContract.project_id}
                </span>
              )}
              <span className="text-xs text-slate-500 truncate">
                {selectedContract.description || selectedContract.service || ""}
              </span>
            </div>
          ) : value ? (
            <span className="font-mono font-bold text-slate-800 truncate">{value}</span>
          ) : (
            <span className="text-slate-400 truncate">
              {loading ? "Đang tải danh sách hợp đồng..." : placeholder}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(loading || loadingAll) && <Loader2 size={14} className="animate-spin text-blue-500" />}
          {allowClear && !isAllSelected && (selectedContract || value) && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") handleClear(e as any);
              }}
              className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
              title="Bỏ chọn hợp đồng"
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
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[380px]"
          >
            {/* Search Bar + Scope Switcher */}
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
                  placeholder="Tìm số HĐ, Project ID, nội dung, khách hàng, End User, AM..."
                  className="w-full pl-8 pr-7 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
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
                          ? "bg-blue-600 text-white"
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
                          ? "bg-blue-600 text-white"
                          : "text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      <Globe size={11} />
                      <span>Tất cả HĐ ({allList.length})</span>
                    </button>
                  </div>
                  <span className="text-slate-400">
                    Hiển thị {primaryList.length} kết quả
                  </span>
                </div>
              )}
            </div>

            {/* Results List */}
            <div className="overflow-y-auto p-1.5 space-y-1 flex-1">
              {allowAll && !searchQuery.trim() && (
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition cursor-pointer border ${
                    isAllSelected
                      ? "bg-blue-50/90 border-blue-200 text-blue-700"
                      : "border-transparent text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span>{allLabel}</span>
                  {isAllSelected && <Check size={14} className="text-blue-600" />}
                </button>
              )}

              {loading || (scope === "all" && loadingAll && allList.length === 0) ? (
                <div className="py-8 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <Loader2 size={14} className="animate-spin text-blue-500" />
                  <span>Đang tải hợp đồng...</span>
                </div>
              ) : primaryList.length === 0 && extraGlobalMatches.length === 0 ? (
                <div className="py-8 px-4 text-center space-y-2">
                  <p className="text-xs text-slate-500">
                    Không tìm thấy hợp đồng phù hợp
                    {searchQuery ? ` với "${searchQuery}"` : ""}.
                  </p>
                  {hasCustomerFilter && scope === "customer" && allList.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScope("all")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold transition cursor-pointer"
                    >
                      <Globe size={12} />
                      <span>Tìm trong tất cả {allList.length} hợp đồng</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {primaryList.map(renderContractRow)}

                  {extraGlobalMatches.length > 0 && (
                    <div className="pt-2 mt-2 border-t border-slate-200/80 space-y-1">
                      <div className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide text-amber-700 bg-amber-50 rounded-lg flex items-center gap-1.5">
                        <Globe size={11} />
                        <span>
                          Tìm thấy thêm trong toàn bộ hợp đồng ({extraGlobalMatches.length})
                        </span>
                      </div>
                      {extraGlobalMatches.map(renderContractRow)}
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
