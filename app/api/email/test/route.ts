import { NextRequest, NextResponse } from "next/server";
import { sendSmtpMail } from "@/lib/smtp-client";
import {
  appendEmailSendLog,
  buildJptEmailHtml,
  loadServerEmailSmtpConfig,
} from "@/lib/email-server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const saved = await loadServerEmailSmtpConfig();

    const toEmail = String(body.to || "").trim();
    if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(toEmail)) {
      return NextResponse.json(
        { success: false, error: "Vui lòng nhập địa chỉ email người nhận thử hợp lệ." },
        { status: 400 }
      );
    }

    const host = String(body.host || saved.host || "smtp.gmail.com").trim();
    const port = Number(body.port || saved.port || 465);
    const secure = body.secure !== undefined ? Boolean(body.secure) : port === 465;
    const user = String(body.user || saved.user || "techsupport@jprotech.vn").trim();
    const password = String(body.password !== undefined ? body.password : saved.password || "").replace(
      /\s+/g,
      ""
    );
    const fromName = String(body.fromName || saved.fromName || "JProTech Helpdesk").trim();
    const replyTo = String(body.replyTo || saved.replyTo || user).trim();

    if (!password) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Chưa nhập Mật khẩu ứng dụng (Google App Password 16 ký tự) cho tài khoản " + user,
        },
        { status: 400 }
      );
    }

    const nowStr = new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
    const subject = `[JPT Helpdesk] Kiểm tra kết nối gửi Email từ ${user}`;
    const html = buildJptEmailHtml({
      headline: "Kiểm tra cấu hình gửi Email thành công!",
      eventLabel: "Email Test",
      summary:
        "Đây là email kiểm tra kết nối SMTP được gửi từ hệ thống JProTech Helpdesk. Nếu bạn nhận được thư này, cấu hình gửi email tự động đã sẵn sàng hoạt động.",
      details: [
        { label: "Email gửi (SMTP)", value: user },
        { label: "Máy chủ SMTP", value: `${host}:${port} (${secure ? "SSL/TLS" : "STARTTLS"})` },
        { label: "Người nhận thử", value: toEmail },
        { label: "Thời gian gửi", value: nowStr },
      ],
      senderEmail: user,
    });

    const result = await sendSmtpMail({
      host,
      port,
      secure,
      user,
      password,
      fromName,
      fromEmail: user,
      replyTo,
      to: [toEmail],
      subject,
      html,
    });

    await appendEmailSendLog({
      eventKey: "test_email",
      eventLabel: "Kiểm tra gửi Email (Test)",
      recipients: [toEmail],
      subject,
      status: "sent",
    });

    return NextResponse.json({
      success: true,
      message: `Đã gửi email kiểm tra thành công tới ${toEmail} từ ${user}.`,
      messageId: result.messageId,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Lỗi gửi email thử.";
    await appendEmailSendLog({
      eventKey: "test_email",
      eventLabel: "Kiểm tra gửi Email (Test)",
      recipients: [],
      subject: "[JPT Helpdesk] Kiểm tra kết nối gửi Email",
      status: "failed",
      error: message,
    });
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
