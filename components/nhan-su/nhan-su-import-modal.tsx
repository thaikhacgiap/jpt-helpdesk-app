"use client";

import React, { useState, useRef } from "react";
import {
  X,
  Upload,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  UserCheck,
  Download,
  FileText,
  ClipboardList,
  ArrowRight,
  RefreshCw,
  Replace,
} from "lucide-react";
import {
  replaceAllNhanSuFromImport,
  upsertNhanSuFromImport,
} from "@/lib/nhan-su-operations";

interface NhanSuImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type ImportMode = "upsert" | "replace";

// Normalize header key (strip Vietnamese accents, punctuation, spaces) for flexible matching
function normalizeHeaderKey(raw: string): string {
  return String(raw || "")
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function getField(row: Record<string, any>, ...keys: string[]): string {
  if (!row || typeof row !== "object") return "";

  // 1. Exact match
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== "") {
      return String(row[k]).trim();
    }
  }

  // 2. Normalized accent-insensitive match
  const rowKeys = Object.keys(row);
  const normRowKeys = rowKeys.map((rk) => ({ raw: rk, norm: normalizeHeaderKey(rk) }));

  for (const k of keys) {
    const target = normalizeHeaderKey(k);
    if (!target) continue;
    const found = normRowKeys.find((entry) => entry.norm === target);
    if (found && row[found.raw] !== undefined && row[found.raw] !== null && String(row[found.raw]).trim() !== "") {
      return String(row[found.raw]).trim();
    }
  }

  // 3. Partial contains fallback for longer descriptive headers (e.g. "Họ và tên (*)")
  for (const k of keys) {
    const target = normalizeHeaderKey(k);
    if (target.length < 4) continue;
    const found = normRowKeys.find(
      (entry) => entry.norm.includes(target) || target.includes(entry.norm)
    );
    if (found && found.norm.length >= 4 && row[found.raw] !== undefined && row[found.raw] !== null && String(row[found.raw]).trim() !== "") {
      return String(row[found.raw]).trim();
    }
  }

  return "";
}

function mapRawRowToNhanSu(r: Record<string, any>) {
  const ten_nhan_su = getField(
    r,
    "Họ và Tên",
    "Họ và tên",
    "Họ tên",
    "Họ & tên",
    "Tên Nhân Sự",
    "Tên nhân sự",
    "Tên nhân viên",
    "Tên cán bộ",
    "ten_nhan_su",
    "Full Name",
    "FullName",
    "Staff Name",
    "Employee Name",
    "Nhân sự",
    "Tên",
    "name"
  );

  const ma_nhan_su = getField(
    r,
    "Mã Nhân Sự",
    "Mã nhân sự",
    "Mã NV",
    "Mã nhân viên",
    "ma_nhan_su",
    "manv",
    "Mã",
    "Code",
    "code"
  );

  return {
    ma_nhan_su,
    ten_nhan_su,
    bo_phan: getField(r, "Bộ Phận", "Bộ phận", "Phòng ban", "Đơn vị", "bo_phan", "Department", "Khối"),
    chuc_vu: getField(r, "Chức Vụ", "Chức vụ", "Chức danh", "chuc_vu", "Position", "Vị trí"),
    phu_trach: getField(r, "Phụ Trách", "Phụ trách", "Công việc phụ trách", "Quản lý", "phu_trach", "Manager", "Trung tâm"),
    ngay_sinh: getField(r, "Ngày Sinh", "Ngày sinh", "Năm sinh", "ngay_sinh", "DOB", "Birthday"),
    so_cccd: getField(r, "Số CCCD", "CCCD", "Số CMND", "CMND", "CCCD/CMND", "so_cccd"),
    cap_ngay: getField(r, "Cấp Ngày", "Cấp ngày", "Ngày cấp", "Ngày cấp CCCD", "cap_ngay"),
    email: getField(r, "Email", "Email công ty", "Mail", "Hòm thư", "email"),
    so_dien_thoai: getField(r, "Số Điện Thoại", "Điện thoại", "Số ĐT", "SĐT", "SDT", "so_dien_thoai", "Phone", "Mobile"),
    dia_chi: getField(r, "Địa Chỉ", "Địa chỉ", "Nơi ở", "Thường trú", "dia_chi", "Address"),
  };
}

// Client-side CSV/TSV parser supporting quotes and delimiters (, ; \t)
function parseDelimitedText(text: string): { headers: string[]; rows: any[] } {
  if (!text || !text.trim()) return { headers: [], rows: [] };

  const firstLine = text.split(/\r?\n/)[0] || "";
  let delimiter = ",";
  if (firstLine.includes("\t")) delimiter = "\t";
  else if (firstLine.includes(";") && !firstLine.includes(",")) delimiter = ";";

  const lines: string[][] = [];
  let row: string[] = [];
  let inQuotes = false;
  let cur = "";

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      row.push(cur.trim());
      cur = "";
    } else if ((ch === "\r" || ch === "\n") && !inQuotes) {
      if (ch === "\r" && next === "\n") i++;
      row.push(cur.trim());
      if (row.length > 1 || (row.length === 1 && row[0] !== "")) {
        lines.push(row);
      }
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur || row.length > 0) {
    row.push(cur.trim());
    lines.push(row);
  }

  if (lines.length === 0) return { headers: [], rows: [] };

  const headers = lines[0].map((h) => h.trim());
  const rows: any[] = [];

  for (let i = 1; i < lines.length; i++) {
    const r = lines[i];
    if (r.every((cell) => !cell || cell.trim() === "")) continue;
    const obj: any = {};
    headers.forEach((h, idx) => {
      obj[h] = r[idx] !== undefined ? r[idx].trim() : "";
    });
    rows.push(obj);
  }

  return { headers, rows };
}

export default function NhanSuImportModal({
  isOpen,
  onClose,
  onSuccess,
}: NhanSuImportModalProps) {
  const [activeTab, setActiveTab] = useState<"file" | "paste">("file");
  const [importMode, setImportMode] = useState<ImportMode>("upsert");

  // File Import state
  const [fileRows, setFileRows] = useState<any[]>([]);
  const [fileHeaders, setFileHeaders] = useState<string[]>([]);
  const [fileSheets, setFileSheets] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>("");
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [fileName, setFileName] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Paste Text state
  const [pasteText, setPasteText] = useState("");

  // Process state
  const [step, setStep] = useState<"input" | "preview" | "result">("input");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stats, setStats] = useState<{
    mode: ImportMode;
    created: number;
    updated: number;
    skipped: number;
    errors: number;
    total: number;
    errorMessages: string[];
  } | null>(null);

  const reset = () => {
    setFileRows([]);
    setFileHeaders([]);
    setFileSheets([]);
    setSelectedSheet("");
    setRawFile(null);
    setParsingFile(false);
    setFileName("");
    setIsDragging(false);
    setPasteText("");
    setImportMode("upsert");
    setStep("input");
    setImporting(false);
    setProgress(0);
    setStats(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const processSelectedFile = async (file: File) => {
    const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    const allowed = [".xlsx", ".xls", ".xlsm", ".csv", ".tsv", ".txt"];
    if (!allowed.includes(ext)) {
      alert("Định dạng file không được hỗ trợ. Vui lòng chọn file .xlsx, .csv hoặc .tsv.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert("Dung lượng file vượt quá 10MB. Vui lòng chọn file nhỏ hơn.");
      return;
    }
    setRawFile(file);
    setFileName(file.name);
    await parseFileOnServer(file);
  };

  // Upload file handler
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the exact same modified file always triggers onChange
    e.target.value = "";
    if (!file) return;
    await processSelectedFile(file);
  };

  // Drag & Drop handlers
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!parsingFile) setIsDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy";
    }
    if (!isDragging && !parsingFile) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    // Only reset drag state when actually leaving the dropzone container
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (parsingFile) return;

    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    await processSelectedFile(file);
  };

  const parseFileOnServer = async (file: File, sheet?: string) => {
    setParsingFile(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (sheet) fd.append("sheetName", sheet);

      const res = await fetch("/api/system/parse-file", {
        method: "POST",
        body: fd,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Không thể đọc file. Vui lòng kiểm tra lại định dạng.");
        return;
      }

      if (!data.rows || data.rows.length === 0) {
        alert("File không có dữ liệu hoặc không nhận diện được các cột dữ liệu.");
        return;
      }

      setFileRows(data.rows);
      setFileHeaders(data.headers || []);
      setFileSheets(data.sheets || []);
      setSelectedSheet(data.activeSheet || "");
      setStep("preview");
    } catch (err: any) {
      alert("Lỗi khi tải file: " + (err.message || String(err)));
    } finally {
      setParsingFile(false);
    }
  };

  const handleSheetChange = async (newSheet: string) => {
    if (!rawFile || newSheet === selectedSheet) return;
    setSelectedSheet(newSheet);
    await parseFileOnServer(rawFile, newSheet);
  };

  // Handle parse pasted text
  const handleParsePaste = () => {
    if (!pasteText.trim()) {
      alert("Vui lòng dán nội dung bảng hoặc CSV vào ô nhập liệu.");
      return;
    }
    const { headers, rows } = parseDelimitedText(pasteText);
    if (rows.length === 0) {
      alert("Không tìm thấy dòng dữ liệu nào hợp lệ.");
      return;
    }
    setFileHeaders(headers);
    setFileRows(rows);
    setFileName("Dữ liệu dán trực tiếp");
    setStep("preview");
  };

  // Download Sample Template
  const handleDownloadTemplate = () => {
    const headers = [
      "Mã Nhân Sự",
      "Họ và Tên",
      "Bộ Phận",
      "Chức Vụ",
      "Phụ Trách",
      "Ngày Sinh",
      "Số CCCD",
      "Cấp Ngày",
      "Email",
      "Số Điện Thoại",
      "Địa Chỉ",
    ];
    const sampleRows = [
      ["NS-001", "Nguyễn Văn A", "Phòng Kỹ thuật", "Trưởng phòng", "Mạng & Bảo mật", "12/05/1988", "001088012345", "15/08/2021", "van.a@jprotech.vn", "0901112221", "Cầu Giấy, Hà Nội"],
      ["NS-002", "Trần Thị B", "Phòng Hành chính", "Chuyên viên", "Hồ sơ & Nhân sự", "20/09/1992", "001092054321", "10/04/2020", "thi.b@jprotech.vn", "0901112222", "Đống Đa, Hà Nội"],
      ["NS-003", "Lê Văn C", "Phòng Kỹ thuật", "Kỹ sư", "Hệ thống Linux", "15/03/1994", "001094012456", "05/12/2019", "van.c@jprotech.vn", "0901112223", "Thanh Xuân, Hà Nội"],
    ];

    const escape = (v: string) => (v.includes(",") || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v);
    const csvContent =
      "\uFEFF" +
      [
        headers.map(escape).join(","),
        ...sampleRows.map((r) => r.map(escape).join(",")),
      ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mau_danh_sach_nhan_su.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  // Pre-mapped valid rows for preview & execution
  const mappedRows = fileRows.map(mapRawRowToNhanSu);
  const validRowsCount = mappedRows.filter((m) => m.ten_nhan_su || m.ma_nhan_su).length;

  // Perform Import Execution
  const handleExecuteImport = async () => {
    if (fileRows.length === 0) return;

    if (validRowsCount === 0) {
      alert(
        `Không nhận diện được cột "Họ và Tên" hoặc "Mã Nhân Sự" trong file.\nCác cột tìm thấy: ${fileHeaders.join(", ") || "(trống)"}`
      );
      return;
    }

    if (importMode === "replace") {
      const ok = window.confirm(
        `XÁC NHẬN THAY THẾ TOÀN BỘ?\n\nHệ thống sẽ XÓA SẠCH toàn bộ danh sách nhân sự hiện tại và thay bằng ${validRowsCount} nhân sự từ file "${fileName}".\n\nBạn có chắc chắn muốn tiếp tục?`
      );
      if (!ok) return;
    }

    setImporting(true);
    setProgress(5);

    try {
      if (importMode === "replace") {
        const res = await replaceAllNhanSuFromImport(mappedRows, (pct) => setProgress(pct));
        setStats({
          mode: "replace",
          total: fileRows.length,
          created: res.created,
          updated: 0,
          skipped: fileRows.length - validRowsCount,
          errors: res.errors,
          errorMessages: res.errorMessages,
        });
        setStep("result");
        onSuccess();
        return;
      }

      // Mode: upsert (Cập nhật mới & Bổ sung)
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let errorCount = 0;
      const errorMessages: string[] = [];

      for (let i = 0; i < mappedRows.length; i++) {
        const item = mappedRows[i];

        if (!item.ten_nhan_su && !item.ma_nhan_su) {
          skippedCount++;
          setProgress(Math.round(((i + 1) / mappedRows.length) * 100));
          continue;
        }

        // IMPORTANT: Do NOT fabricate NS-001 when file omits ma_nhan_su (that would overwrite NS-001!).
        // Pass empty ma_nhan_su so upsertNhanSuFromImport matches by Email/Name or auto-generates the next unused NS-xxx.
        const res = await upsertNhanSuFromImport({
          ma_nhan_su: item.ma_nhan_su || undefined,
          ten_nhan_su: item.ten_nhan_su || item.ma_nhan_su,
          bo_phan: item.bo_phan,
          chuc_vu: item.chuc_vu,
          phu_trach: item.phu_trach,
          ngay_sinh: item.ngay_sinh,
          so_cccd: item.so_cccd,
          cap_ngay: item.cap_ngay,
          email: item.email,
          so_dien_thoai: item.so_dien_thoai,
          dia_chi: item.dia_chi,
        });

        if (res.success) {
          if (res.action === "created") createdCount++;
          else updatedCount++;
        } else {
          errorCount++;
          if (errorMessages.length < 5) {
            errorMessages.push(
              `Dòng ${i + 1} (${item.ma_nhan_su || item.ten_nhan_su}): ${res.error || "Lỗi không xác định"}`
            );
          }
        }

        setProgress(Math.round(((i + 1) / mappedRows.length) * 100));
      }

      setStats({
        mode: "upsert",
        total: fileRows.length,
        created: createdCount,
        updated: updatedCount,
        skipped: skippedCount,
        errors: errorCount,
        errorMessages,
      });
      setStep("result");
      onSuccess();
    } finally {
      setImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-emerald-50/60 via-white to-teal-50/40">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-2xl shadow-sm">
              <UserCheck size={22} />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800">Nhập Danh Sách Nhân Sự</h3>
              <p className="text-xs text-slate-500">Hỗ trợ file Excel (.xlsx), CSV hoặc Dán trực tiếp</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="p-2 hover:bg-slate-100 text-slate-400 hover:text-slate-600 rounded-full transition cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        {/* Tab switcher (Only shown when on input step) */}
        {step === "input" && (
          <div className="flex border-b border-slate-100 bg-slate-50/50 px-6 gap-2 pt-2">
            {[
              { id: "file", label: "Tải file Excel / CSV", icon: Upload },
              { id: "paste", label: "Dán dữ liệu trực tiếp", icon: ClipboardList },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl transition border-b-2 cursor-pointer ${
                    isActive
                      ? "border-emerald-600 text-emerald-700 bg-white shadow-xs"
                      : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-white/60"
                  }`}
                >
                  <Icon size={14} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {/* STEP 1: INPUT */}
          {step === "input" && activeTab === "file" && (
            <div className="space-y-4">
              <div
                onClick={() => !parsingFile && fileRef.current?.click()}
                onDragEnter={handleDragEnter}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition flex flex-col items-center justify-center gap-3 group ${
                  isDragging
                    ? "border-emerald-500 bg-emerald-100/70 ring-4 ring-emerald-200/70 scale-[1.01]"
                    : "border-emerald-200 hover:border-emerald-400 bg-emerald-50/30 hover:bg-emerald-50/60"
                }`}
              >
                <div
                  className={`w-14 h-14 rounded-2xl flex items-center justify-center transition shadow-sm ${
                    isDragging
                      ? "bg-emerald-600 text-white scale-110"
                      : "bg-emerald-100 text-emerald-600 group-hover:scale-110"
                  }`}
                >
                  {parsingFile ? <Loader2 size={26} className="animate-spin" /> : <Upload size={26} />}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-700">
                    {parsingFile
                      ? "Đang đọc nội dung file..."
                      : isDragging
                      ? "Thả file vào đây để tải lên ngay"
                      : "Nhấp để chọn file hoặc kéo thả vào đây"}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Định dạng hỗ trợ: .xlsx, .csv, .tsv (Tối đa 10MB)
                  </p>
                </div>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </div>

              <div className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <FileText size={16} className="text-emerald-600" />
                  <span>Chưa có file mẫu chuẩn?</span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:border-emerald-400 hover:text-emerald-700 text-slate-700 rounded-xl text-xs font-semibold shadow-2xs transition cursor-pointer"
                >
                  <Download size={13} />
                  Tải file mẫu CSV
                </button>
              </div>
            </div>
          )}

          {step === "input" && activeTab === "paste" && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Dán nội dung bảng Excel hoặc CSV vào đây:
                </label>
                <textarea
                  rows={8}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={`Mã Nhân Sự,Họ và Tên,Bộ Phận,Chức Vụ,Phụ Trách,Ngày Sinh,Số CCCD,Cấp Ngày,Email,Số Điện Thoại,Địa Chỉ\nNS-001,Nguyễn Văn A,Phòng Kỹ thuật,Trưởng phòng,Mạng & Bảo mật,12/05/1988,001088012345,15/08/2021,van.a@jprotech.vn,0901112221,Hà Nội\nNS-002,Trần Thị B,Phòng Hành chính,Chuyên viên,Hồ sơ,20/09/1992,001092054321,10/04/2020,thi.b@jprotech.vn,0901112222,Hà Nội`}
                  className="w-full text-xs font-mono p-3 bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition"
                />
              </div>

              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="flex items-center gap-1.5 text-xs text-emerald-700 hover:underline font-medium cursor-pointer"
                >
                  <Download size={13} />
                  Tải file mẫu CSV
                </button>
                <button
                  type="button"
                  onClick={handleParsePaste}
                  disabled={!pasteText.trim()}
                  className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  Xem trước dữ liệu
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: PREVIEW */}
          {step === "preview" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200 p-3.5 rounded-2xl gap-3">
                <div>
                  <p className="text-xs font-bold text-emerald-900">
                    {fileName || "Dữ liệu đã nạp"}
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-0.5">
                    Đã nhận diện: <strong className="font-semibold">{validRowsCount}</strong> / {fileRows.length} dòng nhân sự hợp lệ
                  </p>
                </div>

                {fileSheets.length > 1 && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs text-slate-600 font-medium">Sheet:</span>
                    <select
                      value={selectedSheet}
                      onChange={(e) => handleSheetChange(e.target.value)}
                      className="text-xs bg-white border border-emerald-300 rounded-lg px-2.5 py-1 text-slate-700 font-semibold focus:outline-none cursor-pointer"
                    >
                      {fileSheets.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {validRowsCount === 0 && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-2xl text-xs text-amber-900 flex items-start gap-2">
                  <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Chưa khớp được cột dữ liệu nhân sự!</p>
                    <p className="mt-0.5 text-[11px]">
                      Các cột đọc được: <span className="font-mono">{fileHeaders.join(", ") || "(không có)"}</span>. Vui lòng đảm bảo file có cột <strong>Họ và Tên</strong> hoặc <strong>Mã Nhân Sự</strong>.
                    </p>
                  </div>
                </div>
              )}

              {/* Import Mode Selector: Cập nhật mới vs Thay thế toàn bộ */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700">Chế độ nhập dữ liệu:</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => setImportMode("upsert")}
                    className={`text-left p-3 rounded-2xl border-2 transition cursor-pointer ${
                      importMode === "upsert"
                        ? "border-emerald-500 bg-emerald-50/70 shadow-2xs"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          importMode === "upsert" ? "border-emerald-600" : "border-slate-300"
                        }`}
                      >
                        {importMode === "upsert" && (
                          <div className="w-2 h-2 rounded-full bg-emerald-600" />
                        )}
                      </div>
                      <RefreshCw size={14} className="text-emerald-600 shrink-0" />
                      <span className="text-xs font-bold text-slate-800">
                        Cập nhật mới &amp; Bổ sung
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5 pl-6 leading-relaxed">
                      Giữ danh sách cũ; tự cập nhật người trùng Mã NV / Email / Họ tên và thêm mới các nhân sự chưa có.
                    </p>
                  </button>

                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => setImportMode("replace")}
                    className={`text-left p-3 rounded-2xl border-2 transition cursor-pointer ${
                      importMode === "replace"
                        ? "border-red-500 bg-red-50/70 shadow-2xs"
                        : "border-slate-200 bg-white hover:border-slate-300"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          importMode === "replace" ? "border-red-600" : "border-slate-300"
                        }`}
                      >
                        {importMode === "replace" && (
                          <div className="w-2 h-2 rounded-full bg-red-600" />
                        )}
                      </div>
                      <Replace size={14} className="text-red-600 shrink-0" />
                      <span className="text-xs font-bold text-slate-800">
                        Thay thế toàn bộ
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5 pl-6 leading-relaxed">
                      Xóa sạch danh sách nhân sự cũ hiện có và nạp mới 100% theo dữ liệu trong file này.
                    </p>
                  </button>
                </div>

                {importMode === "replace" && (
                  <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-[11px] text-red-800 flex items-center gap-2">
                    <AlertTriangle size={14} className="text-red-600 shrink-0" />
                    <span>
                      <strong>Lưu ý:</strong> Chế độ này sẽ xóa toàn bộ nhân sự hiện tại trước khi nhập danh sách mới ({validRowsCount} nhân sự).
                    </span>
                  </div>
                )}
              </div>

              {/* Data table preview (first 5 rows) */}
              <div>
                <p className="text-xs font-bold text-slate-600 mb-2">
                  Xem trước dữ liệu ({Math.min(mappedRows.length, 5)} / {mappedRows.length} dòng):
                </p>
                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                  <div className="max-h-52 overflow-auto">
                    <table className="w-full text-left text-[11px] border-collapse">
                      <thead className="bg-slate-100 text-slate-700 sticky top-0 font-semibold">
                        <tr>
                          <th className="p-2 border-b border-slate-200">#</th>
                          <th className="p-2 border-b border-slate-200">Mã NV</th>
                          <th className="p-2 border-b border-slate-200">Họ và Tên</th>
                          <th className="p-2 border-b border-slate-200">Bộ Phận</th>
                          <th className="p-2 border-b border-slate-200">Chức Vụ</th>
                          <th className="p-2 border-b border-slate-200">Điện Thoại</th>
                          <th className="p-2 border-b border-slate-200">Email</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {mappedRows.slice(0, 5).map((m, idx) => (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="p-2 text-slate-400 font-mono">{idx + 1}</td>
                            <td className="p-2 font-mono font-medium text-slate-700">
                              {m.ma_nhan_su || <span className="text-slate-400 italic">Tự sinh</span>}
                            </td>
                            <td className="p-2 font-semibold text-slate-900">
                              {m.ten_nhan_su || "—"}
                            </td>
                            <td className="p-2 text-slate-600">{m.bo_phan || "—"}</td>
                            <td className="p-2 text-slate-600">{m.chuc_vu || "—"}</td>
                            <td className="p-2 font-mono text-slate-600">{m.so_dien_thoai || "—"}</td>
                            <td className="p-2 text-slate-500 font-mono">{m.email || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {importing && (
                <div className="space-y-2 p-3 bg-emerald-50/50 rounded-2xl border border-emerald-100">
                  <div className="flex justify-between text-xs font-semibold text-emerald-800">
                    <span>
                      {importMode === "replace"
                        ? "Đang thay thế toàn bộ danh sách nhân sự..."
                        : "Đang nạp dữ liệu vào hệ thống..."}
                    </span>
                    <span>{progress}%</span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-emerald-600 h-2 rounded-full transition-all duration-300"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: RESULT */}
          {step === "result" && stats && (
            <div className="space-y-4 text-center py-4">
              <div
                className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto shadow-sm ${
                  stats.created + stats.updated > 0
                    ? "bg-emerald-100 text-emerald-600"
                    : "bg-amber-100 text-amber-600"
                }`}
              >
                {stats.created + stats.updated > 0 ? (
                  <CheckCircle2 size={36} />
                ) : (
                  <AlertCircle size={36} />
                )}
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-800">
                  {stats.created + stats.updated > 0
                    ? stats.mode === "replace"
                      ? "Thay Thế Danh Sách Nhân Sự Thành Công!"
                      : "Nhập Dữ Liệu Thành Công!"
                    : "Không Có Dữ Liệu Mới Được Lưu"}
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  {stats.mode === "replace"
                    ? "Toàn bộ danh sách nhân sự đã được thay thế bằng dữ liệu mới từ file."
                    : "Dữ liệu nhân sự đã được đồng bộ trực tiếp vào cơ sở dữ liệu."}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto pt-2">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                  <p className="text-[11px] text-slate-500">Tổng dòng</p>
                  <p className="text-lg font-bold text-slate-800 mt-0.5">{stats.total}</p>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl">
                  <p className="text-[11px] text-emerald-700">Tạo mới</p>
                  <p className="text-lg font-bold text-emerald-700 mt-0.5">+{stats.created}</p>
                </div>
                <div className="p-3 bg-teal-50 border border-teal-200 rounded-2xl">
                  <p className="text-[11px] text-teal-700">Cập nhật</p>
                  <p className="text-lg font-bold text-teal-700 mt-0.5">{stats.updated}</p>
                </div>
              </div>

              {stats.skipped > 0 && (
                <p className="text-xs text-slate-500">
                  Đã bỏ qua {stats.skipped} dòng trống không có tên/mã nhân sự.
                </p>
              )}

              {(stats.errors > 0 || stats.errorMessages.length > 0) && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 text-left space-y-1">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertCircle size={15} className="text-amber-600 shrink-0" />
                    <span>Có {stats.errors} dòng gặp lỗi khi lưu:</span>
                  </div>
                  {stats.errorMessages.length > 0 && (
                    <ul className="list-disc pl-6 text-[11px] space-y-0.5 text-amber-800">
                      {stats.errorMessages.map((msg, i) => (
                        <li key={i}>{msg}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
          {step === "input" && (
            <>
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 transition cursor-pointer"
              >
                Hủy bỏ
              </button>
              <div />
            </>
          )}

          {step === "preview" && (
            <>
              <button
                type="button"
                onClick={() => setStep("input")}
                disabled={importing}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 disabled:opacity-50 transition cursor-pointer"
              >
                ← Chọn file khác
              </button>

              <button
                type="button"
                onClick={handleExecuteImport}
                disabled={importing || validRowsCount === 0}
                className={`flex items-center gap-1.5 px-5 py-2.5 disabled:opacity-50 text-white rounded-xl text-xs font-bold shadow-sm transition cursor-pointer ${
                  importMode === "replace"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {importing ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Đang xử lý {progress}%...
                  </>
                ) : importMode === "replace" ? (
                  <>
                    <Replace size={14} />
                    Thay thế toàn bộ ({validRowsCount} nhân sự)
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} />
                    Cập nhật &amp; Bổ sung ({validRowsCount} nhân sự)
                  </>
                )}
              </button>
            </>
          )}

          {step === "result" && (
            <div className="w-full flex justify-end">
              <button
                type="button"
                onClick={handleClose}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition cursor-pointer"
              >
                Hoàn tất &amp; Đóng
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
