import { NextRequest, NextResponse } from "next/server";
import { dispatchEventEmail } from "@/lib/email-server";
import { EmailNotifyPayload } from "@/lib/email-config";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as EmailNotifyPayload & { origin?: string };
    if (!body?.eventKey || !body?.subject || !body?.headline) {
      return NextResponse.json(
        { success: false, error: "Thiếu thông tin sự kiện gửi email." },
        { status: 400 }
      );
    }

    const origin =
      body.origin ||
      req.headers.get("origin") ||
      (req.headers.get("host") ? `https://${req.headers.get("host")}` : "");

    const result = await dispatchEventEmail({
      ...body,
      details: Array.isArray(body.details) ? body.details : [],
      origin,
    });

    return NextResponse.json({
      success: result.sent,
      recipients: result.recipients,
      reason: result.reason,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi xử lý gửi email.";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
