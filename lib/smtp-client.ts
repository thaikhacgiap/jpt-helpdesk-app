import net from "node:net";
import tls from "node:tls";

export interface SmtpSendOptions {
  host: string;
  port: number;
  secure: boolean; // true for 465 (implicit TLS), false for 587 (STARTTLS)
  user: string;
  password: string;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  to: string[];
  subject: string;
  html: string;
  text?: string;
  timeoutMs?: number;
}

function encodeMimeWord(str: string): string {
  // Always RFC 2047 UTF-8 Base64 encode non-ASCII headers cleanly
  if (/^[\x20-\x7E]*$/.test(str)) {
    return str.replace(/[\r\n]+/g, " ");
  }
  const b64 = Buffer.from(str, "utf8").toString("base64");
  return `=?UTF-8?B?${b64}?=`;
}

function wrapBase64(b64: string, width = 76): string {
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += width) {
    chunks.push(b64.slice(i, i + width));
  }
  return chunks.join("\r\n");
}

function sanitizeEmail(email: string): string {
  return String(email || "")
    .trim()
    .replace(/[\r\n<>]/g, "");
}

function formatSmtpError(raw: string, host: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("535") || lower.includes("username and password not accepted") || lower.includes("badcredentials")) {
    if (host.toLowerCase().includes("gmail")) {
      return "Xác thực Gmail thất bại (535). Với tài khoản Gmail/Google Workspace, bạn bắt buộc bật Xác minh 2 bước (2-Step Verification) và dùng Mật khẩu ứng dụng (App Password 16 ký tự), không dùng mật khẩu đăng nhập Gmail thông thường.";
    }
    return "Sai tên đăng nhập hoặc mật khẩu SMTP (535). Vui lòng kiểm tra lại.";
  }
  if (lower.includes("enotfound") || lower.includes("econnrefused") || lower.includes("etimedout")) {
    return `Không kết nối được máy chủ SMTP (${host}). Kiểm tra lại Host, Port (465 SSL hoặc 587 TLS) và kết nối mạng.`;
  }
  return raw;
}

class SmtpLineReader {
  private buffer = "";
  private waiters: Array<{
    resolve: (res: { code: number; lines: string[] }) => void;
    reject: (err: Error) => void;
  }> = [];
  private queued: Array<{ code: number; lines: string[] }> = [];
  private closedError: Error | null = null;
  private currentLines: string[] = [];

  attach(socket: net.Socket | tls.TLSSocket) {
    socket.on("data", (chunk: Buffer) => {
      this.buffer += chunk.toString("utf8");
      let idx: number;
      while ((idx = this.buffer.indexOf("\r\n")) !== -1) {
        const line = this.buffer.slice(0, idx);
        this.buffer = this.buffer.slice(idx + 2);
        this.handleLine(line);
      }
    });

    socket.on("error", (err) => {
      this.failAll(err);
    });

    socket.on("close", () => {
      this.failAll(new Error("Kết nối SMTP bị đóng đột ngột."));
    });
  }

  private handleLine(line: string) {
    this.currentLines.push(line);
    // Multi-line response has "-" after 3-digit code; final line has space or end of string
    if (/^\d{3}(\s|$)/.test(line)) {
      const code = parseInt(line.slice(0, 3), 10);
      const response = { code, lines: [...this.currentLines] };
      this.currentLines = [];
      const waiter = this.waiters.shift();
      if (waiter) {
        waiter.resolve(response);
      } else {
        this.queued.push(response);
      }
    }
  }

  private failAll(err: Error) {
    if (!this.closedError) this.closedError = err;
    while (this.waiters.length > 0) {
      const w = this.waiters.shift();
      w?.reject(err);
    }
  }

  readResponse(timeoutMs = 15000): Promise<{ code: number; lines: string[] }> {
    if (this.queued.length > 0) {
      return Promise.resolve(this.queued.shift()!);
    }
    if (this.closedError) {
      return Promise.reject(this.closedError);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.resolve === wrappedResolve);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error("Quá thời gian chờ phản hồi từ máy chủ SMTP."));
      }, timeoutMs);

      const wrappedResolve = (res: { code: number; lines: string[] }) => {
        clearTimeout(timer);
        resolve(res);
      };
      const wrappedReject = (err: Error) => {
        clearTimeout(timer);
        reject(err);
      };

      this.waiters.push({ resolve: wrappedResolve, reject: wrappedReject });
    });
  }
}

export async function sendSmtpMail(options: SmtpSendOptions): Promise<{ messageId: string }> {
  const {
    host,
    port,
    secure,
    user,
    password,
    fromName,
    fromEmail,
    replyTo,
    to,
    subject,
    html,
    timeoutMs = 15000,
  } = options;

  const recipients = Array.from(
    new Set(
      to
        .map(sanitizeEmail)
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    )
  );

  if (recipients.length === 0) {
    throw new Error("Không có địa chỉ email người nhận hợp lệ.");
  }

  const cleanFrom = sanitizeEmail(fromEmail || user);
  const cleanUser = sanitizeEmail(user);
  const cleanPass = String(password || "").trim();

  if (!host || !cleanUser || !cleanPass) {
    throw new Error("Chưa cấu hình đầy đủ thông tin SMTP (Host, Email hoặc Mật khẩu ứng dụng).");
  }

  let socket: net.Socket | tls.TLSSocket;
  let reader = new SmtpLineReader();

  const connectInitial = (): Promise<net.Socket | tls.TLSSocket> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`ETIMEDOUT: Không kết nối được tới ${host}:${port}`));
      }, timeoutMs);

      const onConnect = (sock: net.Socket | tls.TLSSocket) => {
        clearTimeout(timer);
        resolve(sock);
      };

      const onError = (err: Error) => {
        clearTimeout(timer);
        reject(err);
      };

      if (secure || port === 465) {
        const s = tls.connect(
          { host, port, servername: host, rejectUnauthorized: true },
          () => onConnect(s)
        );
        s.once("error", onError);
      } else {
        const s = net.connect({ host, port }, () => onConnect(s));
        s.once("error", onError);
      }
    });

  const sendCmd = async (
    cmd: string,
    expectedCodes: number[]
  ): Promise<{ code: number; lines: string[] }> => {
    socket.write(`${cmd}\r\n`);
    const res = await reader.readResponse(timeoutMs);
    if (!expectedCodes.includes(res.code)) {
      throw new Error(res.lines.join(" | "));
    }
    return res;
  };

  try {
    socket = await connectInitial();
    reader.attach(socket);

    const greeting = await reader.readResponse(timeoutMs);
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting lỗi: ${greeting.lines.join(" ")}`);
    }

    await sendCmd("EHLO jprotech-helpdesk.local", [250]);

    // Upgrade via STARTTLS if not already TLS
    if (!secure && port !== 465) {
      await sendCmd("STARTTLS", [220]);
      socket.removeAllListeners("data");
      socket.removeAllListeners("error");
      socket.removeAllListeners("close");

      socket = await new Promise<tls.TLSSocket>((resolve, reject) => {
        const tlsSock = tls.connect(
          { socket, servername: host, rejectUnauthorized: true },
          () => resolve(tlsSock)
        );
        tlsSock.once("error", reject);
      });
      reader = new SmtpLineReader();
      reader.attach(socket);
      await sendCmd("EHLO jprotech-helpdesk.local", [250]);
    }

    // AUTH LOGIN
    await sendCmd("AUTH LOGIN", [334]);
    await sendCmd(Buffer.from(cleanUser, "utf8").toString("base64"), [334]);
    await sendCmd(Buffer.from(cleanPass, "utf8").toString("base64"), [235]);

    // Envelope
    await sendCmd(`MAIL FROM:<${cleanFrom}>`, [250]);
    for (const rcpt of recipients) {
      await sendCmd(`RCPT TO:<${rcpt}>`, [250, 251]);
    }

    await sendCmd("DATA", [354]);

    const messageId = `<jpt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}@jprotech.vn>`;
    const encodedFrom = fromName
      ? `${encodeMimeWord(fromName)} <${cleanFrom}>`
      : `<${cleanFrom}>`;
    const encodedSubject = encodeMimeWord(subject);
    const bodyBase64 = wrapBase64(Buffer.from(html, "utf8").toString("base64"));

    const headers = [
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${messageId}`,
      `From: ${encodedFrom}`,
      `To: ${recipients.join(", ")}`,
      replyTo ? `Reply-To: ${sanitizeEmail(replyTo)}` : "",
      `Subject: ${encodedSubject}`,
      `MIME-Version: 1.0`,
      `Content-Type: text/html; charset="UTF-8"`,
      `Content-Transfer-Encoding: base64`,
    ].filter(Boolean);

    const mimePayload = `${headers.join("\r\n")}\r\n\r\n${bodyBase64}\r\n.\r\n`;
    socket.write(mimePayload);

    const dataRes = await reader.readResponse(timeoutMs);
    if (dataRes.code !== 250) {
      throw new Error(`Gửi nội dung email thất bại: ${dataRes.lines.join(" ")}`);
    }

    try {
      socket.write("QUIT\r\n");
    } catch {
      // Ignore quit errors
    }
    socket.end();

    return { messageId };
  } catch (err: unknown) {
    try {
      socket!?.destroy();
    } catch {
      // Ignore
    }
    const raw = err instanceof Error ? err.message : String(err);
    throw new Error(formatSmtpError(raw, host));
  }
}
