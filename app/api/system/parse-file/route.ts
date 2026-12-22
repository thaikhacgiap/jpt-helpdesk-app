import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";

export const dynamic = "force-dynamic";

function findHeaderRowIndex(allRows: string[][]): number {
  if (allRows.length === 0) return 0;

  const KNOWN_KEYWORDS = [
    "stt", "no", "số tt", "số thứ tự", "index",
    // Nhân sự / HR / CRM
    "mã nhân sự", "mã nv", "mã nhân viên", "manv", "ma_nhan_su",
    "họ và tên", "họ tên", "họ & tên", "tên nhân sự", "tên nhân viên", "tên cán bộ", "ten_nhan_su", "full name", "fullname",
    "bộ phận", "phòng ban", "đơn vị", "khối", "bo_phan", "department",
    "chức vụ", "chức danh", "chuc_vu", "position", "role",
    "ngày sinh", "ngay_sinh", "dob", "birthday",
    "số cccd", "cccd", "cmnd", "số cmnd", "so_cccd",
    "cấp ngày", "ngày cấp", "cap_ngay",
    "email", "mail", "hòm thư",
    "số điện thoại", "điện thoại", "sđt", "sdt", "so_dien_thoai", "phone", "mobile",
    "địa chỉ", "dia_chi", "address",
    "khách hàng", "customer", "hợp đồng", "contract",
    // Project plan
    "công việc", "tên công việc", "nội dung", "hạng mục", "task", "title", "name",
    "loại dòng", "loại", "phase", "giai đoạn", "level", "cấp",
    "thời gian bắt đầu", "ngày bắt đầu", "bắt đầu", "start date", "start",
    "thời gian kết thúc", "ngày kết thúc", "kết thúc", "hạn chót", "end date", "end", "deadline",
    "thời gian bắt đầu thực tế", "bắt đầu thực tế", "actual start",
    "thời gian kết thúc thực tế", "kết thúc thực tế", "actual end",
    "người thực hiện", "phụ trách", "nhân sự", "assignee", "owner",
    "% hoàn thành", "tiến độ", "phần trăm", "progress", "%",
    "trạng thái", "status", "tình trạng",
    "ghi chú", "notes", "note", "comment", "mô tả",
    "mã", "code", "id"
  ];

  let bestIdx = 0;
  let bestScore = -1;

  const maxScan = Math.min(allRows.length, 15);
  for (let i = 0; i < maxScan; i++) {
    const row = allRows[i];
    if (!row || row.length === 0) continue;

    const nonEmpty = row.map((c) => String(c || "").trim()).filter((c) => c !== "");
    if (nonEmpty.length < 2) continue;

    // Ignore merged cells banners (all cells have identical text)
    const uniqueVals = new Set(nonEmpty.map((c) => c.toLowerCase()));
    if (uniqueVals.size <= 1) continue;

    // Ignore rows where texts are long paragraphs/instructions
    const hasLongText = nonEmpty.some((c) => c.length > 70);
    if (hasLongText && uniqueVals.size < 4) continue;

    let score = 0;
    for (const cell of nonEmpty) {
      const norm = cell.toLowerCase().replace(/[\s_\-]+/g, "");
      if (norm.includes("hướngdẫn") || norm.includes("mẫukếhoạch") || norm.includes("phânchia3cấp")) {
        score -= 50;
        continue;
      }

      const isKeyword = KNOWN_KEYWORDS.some((kw) => {
        const normKw = kw.replace(/[\s_\-]+/g, "");
        return norm === normKw || norm.startsWith(normKw);
      });

      if (isKeyword) {
        score += 20;
      } else if (cell.length <= 35) {
        score += 2;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  if (bestScore > 10) {
    return bestIdx;
  }

  // Fallback: first row with at least 2 distinct non-empty values
  for (let i = 0; i < maxScan; i++) {
    const nonEmpty = allRows[i].filter((c) => c.trim() !== "");
    const uniqueVals = new Set(nonEmpty.map((c) => c.trim().toLowerCase()));
    if (uniqueVals.size >= 2) {
      return i;
    }
  }

  return 0;
}

function parseCsvBuffer(buffer: Buffer): { headers: string[]; rows: any[] } {
  // Decode text (try UTF-8, strip BOM)
  let text = buffer.toString("utf-8");
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }

  // Detect delimiter
  const firstLines = text.split(/\r?\n/).slice(0, 5).join("\n");
  const commaCount = (firstLines.match(/,/g) || []).length;
  const semiCount = (firstLines.match(/;/g) || []).length;
  const tabCount = (firstLines.match(/\t/g) || []).length;

  let delimiter = ",";
  if (semiCount > commaCount && semiCount > tabCount) delimiter = ";";
  else if (tabCount > commaCount && tabCount > semiCount) delimiter = "\t";

  // Parse CSV rows respecting quotes
  const allRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentCell += '"';
          i++; // skip escaped quote
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === delimiter) {
        currentRow.push(currentCell.trim());
        currentCell = "";
      } else if (char === "\r") {
        // ignore CR
      } else if (char === "\n") {
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c !== "")) {
          allRows.push(currentRow);
        }
        currentRow = [];
        currentCell = "";
      } else {
        currentCell += char;
      }
    }
  }

  if (currentCell || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== "")) {
      allRows.push(currentRow);
    }
  }

  if (allRows.length === 0) return { headers: [], rows: [] };

  const headerRowIdx = findHeaderRowIndex(allRows);

  const rawHeaders = allRows[headerRowIdx].map((h) => h.replace(/^["']|["']$/g, "").trim());
  const headers = rawHeaders.filter((h) => h !== "");

  const rows: any[] = [];
  for (let i = headerRowIdx + 1; i < allRows.length; i++) {
    const row = allRows[i];
    if (!row || row.every((c) => !c || c.trim() === "")) continue;

    const obj: Record<string, string> = {};
    rawHeaders.forEach((h, idx) => {
      if (h) {
        obj[h] = row[idx] ? row[idx].trim() : "";
      }
    });
    rows.push(obj);
  }

  return { headers, rows };
}

function extractCellString(cell: ExcelJS.Cell): string {
  const val: any = cell.value;
  if (val === null || val === undefined) return "";

  if (val instanceof Date) {
    if (!isNaN(val.getTime())) {
      const y = val.getUTCFullYear();
      const m = String(val.getUTCMonth() + 1).padStart(2, "0");
      const d = String(val.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }
    return "";
  }

  if (typeof val === "object") {
    // Rich text
    if (Array.isArray(val.richText)) {
      return val.richText.map((part: any) => part?.text || "").join("").trim();
    }
    // Hyperlink (e.g. mailto:user@company.vn)
    if (typeof val.text === "string" || typeof val.hyperlink === "string") {
      if (val.text && typeof val.text === "object" && Array.isArray(val.text.richText)) {
        return val.text.richText.map((part: any) => part?.text || "").join("").trim();
      }
      const rawText = typeof val.text === "string" && val.text.trim() ? val.text.trim() : "";
      if (rawText) return rawText.replace(/^mailto:/i, "").trim();
      if (typeof val.hyperlink === "string") return val.hyperlink.replace(/^mailto:/i, "").trim();
    }
    // Formula cell
    if ("result" in val) {
      const r = val.result;
      if (r === null || r === undefined) return "";
      if (r instanceof Date && !isNaN(r.getTime())) {
        const y = r.getUTCFullYear();
        const m = String(r.getUTCMonth() + 1).padStart(2, "0");
        const d = String(r.getUTCDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
      }
      if (typeof r === "object" && "error" in r) return "";
      return String(r).trim();
    }
  }

  try {
    if (cell.text !== undefined && cell.text !== null && String(cell.text).trim() !== "") {
      return String(cell.text).trim();
    }
  } catch {
    // Fallback to raw value if cell.text getter throws on complex values
  }

  return String(val).trim();
}

async function parseExcelBuffer(
  buffer: Buffer,
  targetSheetName?: string
): Promise<{ sheets: string[]; activeSheet: string; headers: string[]; rows: any[] }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as any);

  const sheets: string[] = [];
  wb.eachSheet((ws) => {
    sheets.push(ws.name);
  });

  let worksheet: ExcelJS.Worksheet | undefined;
  if (targetSheetName) {
    worksheet = wb.getWorksheet(targetSheetName);
  }
  if (!worksheet) {
    worksheet = wb.worksheets[0];
  }

  if (!worksheet) {
    return { sheets: [], activeSheet: "", headers: [], rows: [] };
  }

  const activeSheet = worksheet.name;
  const allRowValues: string[][] = [];

  worksheet.eachRow({ includeEmpty: false }, (row) => {
    const vals: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      vals[colNumber - 1] = extractCellString(cell);
    });
    // Fill gaps
    for (let i = 0; i < vals.length; i++) {
      if (vals[i] === undefined) vals[i] = "";
    }
    if (vals.some((v) => v !== "")) {
      allRowValues.push(vals);
    }
  });

  if (allRowValues.length === 0) {
    return { sheets, activeSheet, headers: [], rows: [] };
  }

  // Find header row intelligently using keyword scoring and merged row detection
  const headerRowIdx = findHeaderRowIndex(allRowValues);

  const rawHeaders = allRowValues[headerRowIdx].map((h) => String(h || "").trim());
  const headers = rawHeaders.filter((h) => h !== "");

  const rows: any[] = [];
  for (let i = headerRowIdx + 1; i < allRowValues.length; i++) {
    const row = allRowValues[i];
    if (!row || row.every((c) => !c || String(c).trim() === "")) continue;

    const obj: Record<string, string> = {};
    rawHeaders.forEach((h, idx) => {
      if (h) {
        obj[h] = row[idx] !== undefined && row[idx] !== null ? String(row[idx]).trim() : "";
      }
    });
    rows.push(obj);
  }

  return { sheets, activeSheet, headers, rows };
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const sheetName = (formData.get("sheetName") as string) || undefined;

    if (!file) {
      return NextResponse.json({ success: false, error: "Vui lòng chọn file để tải lên." }, { status: 400 });
    }

    const fileName = file.name || "upload.xlsx";
    const ext = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (ext === ".csv" || ext === ".tsv" || ext === ".txt") {
      const parsed = parseCsvBuffer(buffer);
      return NextResponse.json({
        success: true,
        fileName,
        sheets: ["CSV"],
        activeSheet: "CSV",
        headers: parsed.headers,
        rows: parsed.rows,
        total: parsed.rows.length,
      });
    }

    if (ext === ".xlsx" || ext === ".xls" || ext === ".xlsm") {
      const parsed = await parseExcelBuffer(buffer, sheetName);
      return NextResponse.json({
        success: true,
        fileName,
        sheets: parsed.sheets,
        activeSheet: parsed.activeSheet,
        headers: parsed.headers,
        rows: parsed.rows,
        total: parsed.rows.length,
      });
    }

    // Try Excel first, fallback to CSV
    try {
      const parsed = await parseExcelBuffer(buffer, sheetName);
      if (parsed.rows.length > 0) {
        return NextResponse.json({
          success: true,
          fileName,
          sheets: parsed.sheets,
          activeSheet: parsed.activeSheet,
          headers: parsed.headers,
          rows: parsed.rows,
          total: parsed.rows.length,
        });
      }
    } catch {}

    const parsed = parseCsvBuffer(buffer);
    return NextResponse.json({
      success: true,
      fileName,
      sheets: ["Data"],
      activeSheet: "Data",
      headers: parsed.headers,
      rows: parsed.rows,
      total: parsed.rows.length,
    });
  } catch (err: any) {
    console.error("parse-file error:", err);
    const rawMsg = String(err?.message || "");
    const isLegacyXls =
      rawMsg.includes("central directory") ||
      rawMsg.includes("zip") ||
      rawMsg.includes("Corrupted");
    return NextResponse.json(
      {
        success: false,
        error: isLegacyXls
          ? "Định dạng file Excel cũ (.xls) không tương thích trực tiếp. Vui lòng mở bằng Excel và lưu lại dưới dạng .xlsx hoặc .csv (UTF-8) rồi tải lên lại."
          : rawMsg || "Không thể đọc nội dung file. Vui lòng kiểm tra định dạng file.",
      },
      { status: 500 }
    );
  }
}
