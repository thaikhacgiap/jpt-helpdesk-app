import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { supabase } from "@/lib/supabase";
import { ProjectTask, TaskLevel } from "@/lib/project-operations";
import {
  callGeminiJsonWithFallback,
  verifyAdminAiAccess,
} from "@/lib/ai-agent-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatCellValue(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "object") {
    if ("text" in val && typeof (val as any).text === "string") {
      return (val as any).text.trim();
    }
    if ("richText" in val && Array.isArray((val as any).richText)) {
      return (val as any).richText.map((rt: any) => rt.text || "").join("").trim();
    }
    if ("result" in val) {
      const res = (val as any).result;
      if (res instanceof Date) {
        const y = res.getFullYear();
        const m = String(res.getMonth() + 1).padStart(2, "0");
        const d = String(res.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
      }
      return res !== null && res !== undefined ? String(res).trim() : "";
    }
    if ("hyperlink" in val) {
      return String((val as any).text || (val as any).hyperlink || "").trim();
    }
  }
  return String(val).trim();
}

async function extractExcelToRows(buffer: Buffer): Promise<string[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  const sheet = workbook.worksheets.find((ws) => ws.rowCount > 0) || workbook.worksheets[0];
  if (!sheet) return [];

  const lines: string[] = [];
  const maxCols = Math.min(sheet.columnCount || 20, 24);

  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    for (let c = 1; c <= maxCols; c++) {
      cells.push(formatCellValue(row.getCell(c)).replace(/\s+/g, " "));
    }
    while (cells.length > 0 && cells[cells.length - 1] === "") {
      cells.pop();
    }
    if (cells.some((v) => v !== "")) {
      lines.push(cells.join(" | "));
    }
  });

  return lines;
}

function normalizeIsoDate(raw?: string | null): string {
  if (!raw) return "";
  const s = String(raw).trim();
  if (!s || s === "-" || s === "—" || s.toLowerCase() === "n/a" || s.toLowerCase() === "null") {
    return "";
  }
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) {
    const y = parseInt(iso[1], 10);
    const m = parseInt(iso[2], 10);
    const d = parseInt(iso[3], 10);
    if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  const vn = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (vn) {
    const d = parseInt(vn[1], 10);
    const m = parseInt(vn[2], 10);
    const y = parseInt(vn[3], 10);
    if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }
  return "";
}

function normalizeProgress(raw: any, status?: string): number {
  if (raw !== undefined && raw !== null && raw !== "") {
    const str = String(raw).replace("%", "").trim();
    const num = Number(str);
    if (!isNaN(num)) {
      if (num > 0 && num <= 1 && !String(raw).includes("%")) {
        return Math.max(0, Math.min(100, Math.round(num * 100)));
      }
      return Math.max(0, Math.min(100, Math.round(num)));
    }
  }
  const s = String(status || "").toLowerCase();
  if (s.includes("completed") || s.includes("done") || s.includes("hoàn thành")) return 100;
  return 0;
}

function normalizeStatus(raw: any, progress: number): ProjectTask["status"] {
  if (progress >= 100) return "Completed";
  const s = String(raw || "").toLowerCase().trim();
  if (s.includes("complete") || s.includes("done") || s.includes("hoàn thành") || s.includes("xong")) {
    return "Completed";
  }
  if (
    progress > 0 ||
    s.includes("progress") ||
    s.includes("đang") ||
    s.includes("doing") ||
    s.includes("active")
  ) {
    return "In Progress";
  }
  return "Todo";
}

function normalizeLevel(raw: any, taskIndex?: string): TaskLevel {
  const s = String(raw || "").toLowerCase().trim();
  if (s === "phase" || s.includes("giai đoạn") || s === "1" || s === "header") return "phase";
  if (s === "sub" || s === "subtask" || s === "child" || s.includes("con") || s === "3") return "sub";
  if (s === "main" || s === "main task" || s === "2") return "main";

  const idx = String(taskIndex || "").trim();
  if (idx) {
    const dots = (idx.match(/\./g) || []).length;
    if (dots >= 2) return "sub";
    if (dots === 1) return "main";
    if (/^\d+$/.test(idx) || /^phase/i.test(idx) || /^[IVX]+$/i.test(idx)) return "phase";
  }
  return "main";
}

function parseJsonLoose(rawText: string): any {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    // Try extracting outermost JSON object or array
    const objStart = candidate.indexOf("{");
    const arrStart = candidate.indexOf("[");
    if (objStart !== -1 && (arrStart === -1 || objStart < arrStart)) {
      const objEnd = candidate.lastIndexOf("}");
      if (objEnd > objStart) {
        return JSON.parse(candidate.slice(objStart, objEnd + 1));
      }
    }
    if (arrStart !== -1) {
      const arrEnd = candidate.lastIndexOf("]");
      if (arrEnd > arrStart) {
        return JSON.parse(candidate.slice(arrStart, arrEnd + 1));
      }
    }
    throw new Error("AI trả về định dạng JSON không hợp lệ. Vui lòng thử lại.");
  }
}

function postProcessTasks(rawItems: any[]): {
  tasks: ProjectTask[];
  stats: { total: number; phases: number; mainTasks: number; subTasks: number };
} {
  let phaseNum = 0;
  let mainNum = 0;
  let subNum = 0;
  let currentPhaseTitle = "";

  const nowTs = Date.now();
  const tasks: ProjectTask[] = [];

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    if (!item || typeof item !== "object") continue;
    const title = String(item.title || item.name || item.task || "").trim();
    if (!title) continue;

    const rawIndex = String(item.taskIndex || item.code || item.stt || "").trim();
    const level = normalizeLevel(item.level || item.type, rawIndex);

    let taskIndex = rawIndex;
    if (level === "phase") {
      phaseNum++;
      mainNum = 0;
      subNum = 0;
      currentPhaseTitle = title;
      if (!taskIndex || taskIndex.includes(".")) {
        taskIndex = String(phaseNum);
      }
    } else if (level === "main") {
      if (phaseNum === 0) phaseNum = 1;
      mainNum++;
      subNum = 0;
      if (!taskIndex) {
        taskIndex = `${phaseNum}.${mainNum}`;
      }
    } else {
      if (phaseNum === 0) phaseNum = 1;
      if (mainNum === 0) mainNum = 1;
      subNum++;
      if (!taskIndex) {
        taskIndex = `${phaseNum}.${mainNum}.${subNum}`;
      }
    }

    const startDate = normalizeIsoDate(item.startDate || item.planStartDate);
    const endDate = normalizeIsoDate(item.endDate || item.planEndDate);
    const actualStartDate = normalizeIsoDate(item.actualStartDate);
    const actualEndDate = normalizeIsoDate(item.actualEndDate);
    const progress = normalizeProgress(item.progress, item.status);
    const status = normalizeStatus(item.status, progress);

    tasks.push({
      id: `ai-preview-${nowTs}-${i}`,
      taskIndex,
      level,
      isHeader: level === "phase",
      phase: currentPhaseTitle || String(item.phase || ""),
      title,
      assignee: String(item.assignee || "").trim(),
      startDate,
      endDate,
      actualStartDate,
      actualEndDate,
      status,
      progress,
      notes: String(item.notes || "").trim(),
    });
  }

  const phases = tasks.filter((t) => t.level === "phase").length;
  const mainTasks = tasks.filter((t) => t.level === "main").length;
  const subTasks = tasks.filter((t) => t.level === "sub" || t.level === "child").length;

  return {
    tasks,
    stats: {
      total: tasks.length,
      phases,
      mainTasks,
      subTasks,
    },
  };
}

export async function POST(req: NextRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    let userEmail = "";
    let rawText = "";
    let instructions = "";
    let fileName = "";
    let fileMime = "";
    let fileBuffer: Buffer | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      userEmail = String(formData.get("userEmail") || "").trim();
      rawText = String(formData.get("rawText") || "").trim();
      instructions = String(formData.get("instructions") || "").trim();
      const uploaded = formData.get("file");
      if (uploaded && typeof uploaded !== "string") {
        fileName = uploaded.name || "plan";
        fileMime = uploaded.type || "";
        const ab = await uploaded.arrayBuffer();
        fileBuffer = Buffer.from(ab);
      }
    } else {
      const body = await req.json();
      userEmail = String(body?.userEmail || "").trim();
      rawText = String(body?.rawText || "").trim();
      instructions = String(body?.instructions || "").trim();
    }

    const access = await verifyAdminAiAccess(userEmail);
    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: access.reason || "Chỉ Admin được phép sử dụng AI thực thi." },
        { status: 403 }
      );
    }

    if (!fileBuffer && !rawText) {
      return NextResponse.json(
        { success: false, error: "Vui lòng đính kèm file kế hoạch hoặc dán nội dung bảng kế hoạch." },
        { status: 400 }
      );
    }

    // Fetch official staff directory so AI maps names accurately (PII-safe: names & dept only)
    const { data: staffRows } = await supabase
      .from("nhan_su")
      .select("ten_nhan_su, bo_phan");
    const staffDirectory = (staffRows || [])
      .filter((s: any) => s.ten_nhan_su)
      .map((s: any) => `${s.ten_nhan_su}${s.bo_phan ? ` (${s.bo_phan})` : ""}`)
      .join("; ");

    const systemInstruction = [
      "Bạn là chuyên gia chuẩn hóa Kế hoạch Dự án CNTT cho hệ thống JPT Helpdesk.",
      "Nhiệm vụ: Đọc bảng kế hoạch đầu vào (từ Excel, CSV, PDF, ảnh chụp hoặc văn bản thô) và chuyển đổi CHÍNH XÁC về mảng JSON chuẩn 3 cấp của phần mềm.",
      "Quy tắc BẮT BUỘC:",
      '1. Trả về đúng JSON object: {"tasks": [...], "warnings": ["..."]}.',
      '2. Mỗi phần tử trong "tasks" có cấu trúc:',
      '   {"taskIndex": "1" | "1.1" | "1.1.1", "level": "phase" | "main" | "sub", "title": "...", "assignee": "...", "startDate": "YYYY-MM-DD hoặc chuỗi rỗng", "endDate": "YYYY-MM-DD hoặc chuỗi rỗng", "actualStartDate": "YYYY-MM-DD hoặc chuỗi rỗng", "actualEndDate": "YYYY-MM-DD hoặc chuỗi rỗng", "progress": 0..100, "status": "Todo" | "In Progress" | "Completed", "notes": "..."}',
      "3. Phân cấp chuẩn:",
      '   - "phase": Giai đoạn lớn (VD: Phase 1, Giai đoạn I, 1, 2, Phần A...).',
      '   - "main": Hạng mục chính trong Phase (VD: 1.1, 1.2, đầu mục chính).',
      '   - "sub": Công việc chi tiết / subtask thuộc Main task (VD: 1.1.1, 1.1.2, các dòng thụt lề chi tiết).',
      "   - Giữ đúng thứ tự từ trên xuống dưới của tài liệu gốc. Bỏ qua các dòng tiêu đề bảng, dòng trống, dòng hướng dẫn mẫu.",
      "4. NGÀY THÁNG (RẤT QUAN TRỌNG):",
      "   - Chuyển đổi mọi ngày có trong dữ liệu gốc về định dạng YYYY-MM-DD (chú ý ngày Việt Nam thường là DD/MM/YYYY).",
      '   - TUYỆT ĐỐI KHÔNG TỰ BỊA NGÀY: Dòng nào (kể cả subtask) không ghi ngày trong nguồn thì ĐỂ RỖNG "" (không tự kế thừa ngày từ dòng cha).',
      "5. NGƯỜI THỰC HIỆN:",
      `   - Nếu dữ liệu gốc có tên người phụ trách viết tắt hoặc gần giống, hãy khớp sang họ tên đầy đủ trong danh sách nhân sự sau (nếu không khớp thì giữ nguyên chuỗi gốc, nếu trống thì để ""): ${staffDirectory || "(chưa có)"}`,
      "6. Không bỏ sót công việc nào trong đoạn dữ liệu được cung cấp.",
    ].join("\n");

    const ext = fileName.toLowerCase().split(".").pop() || "";
    const isBinaryMultimodal =
      fileBuffer &&
      (fileMime.startsWith("image/") ||
        fileMime === "application/pdf" ||
        ["pdf", "png", "jpg", "jpeg", "webp"].includes(ext));

    let allRawTasks: any[] = [];
    const allWarnings: string[] = [];
    let modelUsed = "";

    if (isBinaryMultimodal && fileBuffer) {
      if (fileBuffer.byteLength > 12 * 1024 * 1024) {
        return NextResponse.json(
          { success: false, error: "File PDF/ảnh vượt quá 12MB. Vui lòng nén nhỏ hơn rồi thử lại." },
          { status: 400 }
        );
      }

      const resolvedMime =
        fileMime ||
        (ext === "pdf"
          ? "application/pdf"
          : ext === "png"
          ? "image/png"
          : ext === "webp"
          ? "image/webp"
          : "image/jpeg");

      const promptParts: any[] = [
        {
          inlineData: {
            mimeType: resolvedMime,
            data: fileBuffer.toString("base64"),
          },
        },
        {
          text: [
            `Hãy trích xuất toàn bộ bảng kế hoạch triển khai từ tệp "${fileName}" về JSON chuẩn của JPT Helpdesk.`,
            rawText ? `Nội dung bổ sung kèm theo:\n${rawText}` : "",
            instructions ? `Yêu cầu bổ sung của Admin: ${instructions}` : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ];

      const aiRes = await callGeminiJsonWithFallback({
        systemInstruction,
        userParts: promptParts,
        maxOutputTokens: 8192,
      });
      modelUsed = aiRes.modelUsed;
      const parsed = parseJsonLoose(aiRes.text);
      const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.tasks) ? parsed.tasks : [];
      allRawTasks = list;
      if (Array.isArray(parsed?.warnings)) {
        allWarnings.push(...parsed.warnings.map((w: any) => String(w)));
      }
    } else {
      // Tabular / text input (Excel, CSV, TXT, pasted table)
      let lines: string[] = [];
      if (fileBuffer) {
        if (ext === "xlsx" || ext === "xls") {
          lines = await extractExcelToRows(fileBuffer);
        } else {
          const decoded = fileBuffer.toString("utf-8").replace(/^\uFEFF/, "");
          lines = decoded
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
        }
      }
      if (rawText) {
        const extraLines = rawText
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        lines = [...lines, ...extraLines];
      }

      if (lines.length === 0) {
        return NextResponse.json(
          { success: false, error: "Không đọc được dòng dữ liệu nào từ file/văn bản đầu vào." },
          { status: 400 }
        );
      }

      // Chunk large tables (up to 90 rows per Gemini call) to prevent JSON truncation on free tier
      const CHUNK_SIZE = 90;
      const headerContext = lines.slice(0, Math.min(3, lines.length)).join("\n");
      const totalChunks = Math.ceil(lines.length / CHUNK_SIZE);

      if (totalChunks > 6) {
        allWarnings.push(
          `File có ${lines.length} dòng — hệ thống đã xử lý 540 dòng đầu tiên để đảm bảo tốc độ và giới hạn gói miễn phí.`
        );
      }

      const maxChunks = Math.min(totalChunks, 6);
      for (let cIdx = 0; cIdx < maxChunks; cIdx++) {
        const chunkLines = lines.slice(cIdx * CHUNK_SIZE, (cIdx + 1) * CHUNK_SIZE);
        const promptText = [
          fileName ? `Nguồn tệp: ${fileName} (Phần ${cIdx + 1}/${maxChunks})` : `Dữ liệu kế hoạch (Phần ${cIdx + 1}/${maxChunks})`,
          cIdx > 0 ? `Dòng tiêu đề tham khảo từ đầu file:\n${headerContext}` : "",
          instructions ? `Yêu cầu bổ sung của Admin: ${instructions}` : "",
          "Dữ liệu thô cần chuẩn hóa:",
          chunkLines.join("\n"),
        ]
          .filter(Boolean)
          .join("\n\n");

        const aiRes = await callGeminiJsonWithFallback({
          systemInstruction,
          userParts: [{ text: promptText }],
          maxOutputTokens: 8192,
        });
        modelUsed = aiRes.modelUsed;

        const parsed = parseJsonLoose(aiRes.text);
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.tasks) ? parsed.tasks : [];
        allRawTasks.push(...list);
        if (Array.isArray(parsed?.warnings)) {
          allWarnings.push(...parsed.warnings.map((w: any) => String(w)));
        }
      }
    }

    const { tasks, stats } = postProcessTasks(allRawTasks);
    if (tasks.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "AI không tìm thấy công việc hợp lệ nào trong nội dung đầu vào. Vui lòng kiểm tra lại file hoặc thử mô tả rõ hơn.",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      tasks,
      stats,
      warnings: Array.from(new Set(allWarnings)),
      modelUsed,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi chuẩn hóa kế hoạch dự án.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
