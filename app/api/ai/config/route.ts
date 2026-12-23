import { NextRequest, NextResponse } from "next/server";
import {
  listAvailableGeminiModels,
  loadServerAiAgentConfig,
  saveServerAiAgentConfig,
  verifyAdminAiAccess,
} from "@/lib/ai-agent-server";

export const runtime = "nodejs";

function maskApiKey(key: string): string {
  if (!key) return "";
  if (key.length <= 10) return "••••••••";
  return `${key.slice(0, 6)}••••••${key.slice(-4)}`;
}

export async function GET(req: NextRequest) {
  try {
    const email = req.nextUrl.searchParams.get("email") || "";
    const access = await verifyAdminAiAccess(email, { forConfigEdit: true });
    if (!access.isAdmin) {
      return NextResponse.json(
        { authorized: false, error: access.reason || "Chỉ Admin mới có quyền truy cập." },
        { status: 403 }
      );
    }

    const cfg = await loadServerAiAgentConfig();
    const availableModels = cfg.geminiApiKey
      ? await listAvailableGeminiModels(cfg.geminiApiKey)
      : [];
    return NextResponse.json({
      authorized: true,
      canUseAgent: access.isAllowedUser,
      enabled: cfg.enabled,
      hasApiKey: Boolean(cfg.geminiApiKey),
      apiKeySource: cfg.apiKeySource,
      maskedKey: maskApiKey(cfg.geminiApiKey),
      model: cfg.model,
      availableModels,
      allowedAdminEmails: cfg.allowedAdminEmails,
      adminUsers: access.adminUsers,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { authorized: false, error: err instanceof Error ? err.message : "Lỗi đọc cấu hình AI." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const email = String(body?.userEmail || "");
    const access = await verifyAdminAiAccess(email, { forConfigEdit: true });
    if (!access.isAdmin) {
      return NextResponse.json(
        { success: false, error: "Chỉ tài khoản Admin mới có quyền lưu cấu hình AI Agent." },
        { status: 403 }
      );
    }

    const saved = await saveServerAiAgentConfig({
      enabled: body?.enabled,
      geminiApiKey: typeof body?.geminiApiKey === "string" ? body.geminiApiKey : undefined,
      clearApiKey: Boolean(body?.clearApiKey),
      model: typeof body?.model === "string" ? body.model : undefined,
      allowedAdminEmails: Array.isArray(body?.allowedAdminEmails)
        ? body.allowedAdminEmails
        : undefined,
    });

    const refreshed = await loadServerAiAgentConfig();

    return NextResponse.json({
      success: true,
      enabled: saved.enabled,
      hasApiKey: Boolean(refreshed.geminiApiKey),
      apiKeySource: refreshed.apiKeySource,
      maskedKey: maskApiKey(refreshed.geminiApiKey),
      model: saved.model,
      allowedAdminEmails: saved.allowedAdminEmails,
    });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Lỗi lưu cấu hình AI." },
      { status: 500 }
    );
  }
}
