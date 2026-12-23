import { NextRequest, NextResponse } from "next/server";
import {
  AiChatTurn,
  runAdminAiAgent,
  verifyAdminAiAccess,
} from "@/lib/ai-agent-server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const userEmail = String(body?.userEmail || "").trim();
    const userName = String(body?.userName || userEmail || "Admin").trim();
    const currentPath = String(body?.currentPath || "/dashboard").trim();
    const messages = Array.isArray(body?.messages) ? (body.messages as AiChatTurn[]) : [];

    const access = await verifyAdminAiAccess(userEmail);
    if (!access.ok) {
      return NextResponse.json(
        { success: false, error: access.reason || "Không có quyền sử dụng AI Agent." },
        { status: 403 }
      );
    }

    if (messages.length === 0) {
      return NextResponse.json(
        { success: false, error: "Vui lòng nhập nội dung câu hỏi." },
        { status: 400 }
      );
    }

    const result = await runAdminAiAgent({
      messages,
      userName,
      userEmail,
      currentPath,
    });

    return NextResponse.json({
      success: true,
      reply: result.reply,
      toolsUsed: result.toolsUsed,
      modelUsed: result.modelUsed,
      proposedActions: result.proposedActions || [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi xử lý AI Agent.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
