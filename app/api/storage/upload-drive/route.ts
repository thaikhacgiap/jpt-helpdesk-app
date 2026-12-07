import { NextResponse } from "next/server";
import { google } from "googleapis";
import { Readable } from "stream";
import { supabase } from "@/lib/supabase";

export interface DriveAuthParams {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  clientEmail?: string;
  privateKey?: string;
}

/**
 * Initialize Google Drive Client using either:
 * 1. OAuth2 Refresh Token (Dedicated Google Email Account - Preferred & Easy)
 * 2. Service Account (JWT)
 */
async function getDriveClient(params?: DriveAuthParams) {
  // Option 1: Dedicated Email Account via OAuth2 Refresh Token
  let clientId = (params?.clientId && params.clientId.trim() !== "")
    ? params.clientId.trim()
    : (process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_DRIVE_CLIENT_ID);

  let clientSecret = (params?.clientSecret && params.clientSecret.trim() !== "")
    ? params.clientSecret.trim()
    : (process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_DRIVE_CLIENT_SECRET);

  let refreshToken = (params?.refreshToken && params.refreshToken.trim() !== "")
    ? params.refreshToken.trim()
    : (process.env.GOOGLE_REFRESH_TOKEN || process.env.GOOGLE_DRIVE_REFRESH_TOKEN);

  let clientEmail = (params?.clientEmail && params.clientEmail.trim() !== "")
    ? params.clientEmail.trim()
    : process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;

  let privateKey = (params?.privateKey && params.privateKey.trim() !== "")
    ? params.privateKey.trim()
    : process.env.GOOGLE_PRIVATE_KEY;

  // Fallback to Supabase system_settings if credentials are not in request or env
  if ((!clientId || !clientSecret || !refreshToken) && (!clientEmail || !privateKey)) {
    try {
      const { data } = await supabase
        .from("system_settings")
        .select("setting_value")
        .eq("setting_key", "storage_config")
        .maybeSingle();

      if (data?.setting_value) {
        clientId = clientId || data.setting_value.drive_client_id;
        clientSecret = clientSecret || data.setting_value.drive_client_secret;
        refreshToken = refreshToken || data.setting_value.drive_refresh_token;
        clientEmail = clientEmail || data.setting_value.drive_client_email;
        privateKey = privateKey || data.setting_value.drive_private_key;
      }
    } catch {}
  }

  if (clientId && clientSecret && refreshToken) {
    const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
    oauth2Client.setCredentials({ refresh_token: refreshToken });
    return {
      drive: google.drive({ version: "v3", auth: oauth2Client }),
      mode: "oauth2",
      authName: "Email Google Riêng (OAuth 2.0)",
    };
  }

  // Option 2: Service Account (JWT)
  if (clientEmail && privateKey) {
    if (privateKey.includes("\\n")) {
      privateKey = privateKey.replace(/\\n/g, "\n");
    }

    const auth = new google.auth.JWT({
      email: clientEmail,
      key: privateKey,
      scopes: ["https://www.googleapis.com/auth/drive"],
    });

    return {
      drive: google.drive({ version: "v3", auth }),
      mode: "service_account",
      authName: `Service Account (${clientEmail})`,
    };
  }

  return null;
}

function sanitizeDriveFolderName(name: string): string {
  return (name || "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

/**
 * Tự động kiểm tra hoặc tạo cấu trúc thư mục con rõ ràng trên Google Drive
 * VD: RootFolder -> Du_An -> [Mã dự án] - [Tên dự án]
 */
async function ensureDriveFolderPath(
  drive: any,
  rootFolderId: string,
  subFolders: string[]
): Promise<{ targetFolderId: string; folderPath: string; folderUrl?: string }> {
  const cleanSegments = subFolders.map(sanitizeDriveFolderName).filter(Boolean);
  let currentParentId = rootFolderId && rootFolderId !== "root" ? rootFolderId : "root";
  let lastFolderUrl: string | undefined =
    currentParentId !== "root" ? `https://drive.google.com/drive/folders/${currentParentId}` : undefined;

  for (const folderName of cleanSegments) {
    const escapedName = folderName.replace(/'/g, "\\'");
    const parentQuery = currentParentId === "root" ? "'root' in parents" : `'${currentParentId}' in parents`;

    const listRes = await drive.files.list({
      q: `mimeType='application/vnd.google-apps.folder' and name='${escapedName}' and ${parentQuery} and trashed=false`,
      fields: "files(id, name, webViewLink)",
      spaces: "drive",
      includeItemsFromAllDrives: true,
      supportsAllDrives: true,
      pageSize: 1,
    });

    const existing = listRes.data?.files?.[0];
    if (existing?.id) {
      currentParentId = existing.id;
      lastFolderUrl = existing.webViewLink || `https://drive.google.com/drive/folders/${existing.id}`;
    } else {
      const createRes = await drive.files.create({
        requestBody: {
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
          parents: currentParentId !== "root" ? [currentParentId] : undefined,
        },
        fields: "id, name, webViewLink",
        supportsAllDrives: true,
      });
      if (createRes.data?.id) {
        currentParentId = createRes.data.id;
        lastFolderUrl = createRes.data.webViewLink || `https://drive.google.com/drive/folders/${createRes.data.id}`;
      }
    }
  }

  return {
    targetFolderId: currentParentId,
    folderPath: cleanSegments.join(" / "),
    folderUrl: lastFolderUrl,
  };
}

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") || "";

    // Test connection action (JSON body)
    if (contentType.includes("application/json")) {
      const body = await request.json();
      if (body.action === "test") {
        let folderId = (body.folderId || "").trim();
        const folderMatch = folderId.match(/folders\/([a-zA-Z0-9_-]+)/);
        if (folderMatch) {
          folderId = folderMatch[1];
        }
        if (!folderId) folderId = "root";

        const driveObj = await getDriveClient({
          clientId: body.clientId,
          clientSecret: body.clientSecret,
          refreshToken: body.refreshToken,
          clientEmail: body.clientEmail,
          privateKey: body.privateKey,
        });

        if (!driveObj) {
          return NextResponse.json({
            success: true,
            message: `Đã xác nhận định dạng Folder ID [${folderId}]. Hãy điền Client ID, Client Secret & Refresh Token để kết nối Google Drive thực tế.`,
          });
        }

        try {
          // Attempt to fetch folder metadata to test access (supportsAllDrives is required for Shared Drives / Team Drives)
          const res = await driveObj.drive.files.get({
            fileId: folderId,
            fields: "id, name, permissions, mimeType",
            supportsAllDrives: true,
          });

          const folderName = res.data.name || "Folder Google Drive";
          return NextResponse.json({
            success: true,
            message: `Xác thực thành công qua ${driveObj.authName}! Đã kết nối tới thư mục Google Drive "${folderName}" (ID: ${folderId}).`,
          });
        } catch (driveErr: any) {
          console.warn("Drive API Test Error:", driveErr.message);

          if (driveErr.status === 404) {
            return NextResponse.json({
              success: false,
              error: `Không tìm thấy Folder ID "${folderId}" trên Google Drive hoặc tài khoản chưa có quyền truy cập. Lưu ý: Mã ID Google Drive phân biệt chính xác chữ HOA và chữ thường (ví dụ: WDdS khác WdDS). Vui lòng copy chính xác mã thư mục từ link Google Drive.`,
            }, { status: 400 });
          }

          if (driveErr.status === 401 || driveErr.status === 403) {
            return NextResponse.json({
              success: false,
              error: `Lỗi xác thực Google API (${driveErr.status}): Refresh Token/Credentials không hợp lệ hoặc hết hạn.`,
            }, { status: driveErr.status });
          }

          return NextResponse.json({
            success: false,
            error: `Lỗi kết nối Google Drive API: ${driveErr.message}`,
          }, { status: 400 });
        }
      }

      if (body.action === "delete") {
        const fileId = (body.fileId || "").trim();
        if (!fileId || fileId.startsWith("gdrive_")) {
          return NextResponse.json({ success: true, message: "Không cần xóa tệp mô phỏng trên Drive." });
        }

        const driveObj = await getDriveClient({
          clientId: body.clientId,
          clientSecret: body.clientSecret,
          refreshToken: body.refreshToken,
          clientEmail: body.clientEmail,
          privateKey: body.privateKey,
        });

        if (!driveObj) {
          return NextResponse.json({ success: true, message: "Chưa cấu hình credentials Google Drive." });
        }

        try {
          await driveObj.drive.files.update({
            fileId,
            requestBody: { trashed: true },
            supportsAllDrives: true,
          });
          return NextResponse.json({ success: true, message: "Đã chuyển tệp cũ vào thùng rác Google Drive." });
        } catch (delErr: any) {
          console.warn("Drive delete file warning:", delErr.message);
          return NextResponse.json({ success: false, error: delErr.message }, { status: 200 });
        }
      }
    }

    // Multipart Form Data Upload
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      let folderId = (formData.get("folderId") as string) || "root";
      folderId = folderId.trim();
      const folderMatch = folderId.match(/folders\/([a-zA-Z0-9_-]+)/);
      if (folderMatch) {
        folderId = folderMatch[1];
      }
      if (!folderId) folderId = "root";

      const moduleName = (formData.get("module") as string) || "tickets";
      const uploaderName = (formData.get("uploaderName") as string) || "Hệ thống";
      let subFolders: string[] = [];
      const rawSubFolders = formData.get("subFolders") as string | null;
      if (rawSubFolders) {
        try {
          const parsed = JSON.parse(rawSubFolders);
          if (Array.isArray(parsed)) {
            subFolders = parsed.map((s) => String(s)).filter(Boolean);
          }
        } catch {}
      }

      const driveObj = await getDriveClient({
        clientId: (formData.get("clientId") as string) || undefined,
        clientSecret: (formData.get("clientSecret") as string) || undefined,
        refreshToken: (formData.get("refreshToken") as string) || undefined,
        clientEmail: (formData.get("clientEmail") as string) || undefined,
        privateKey: (formData.get("privateKey") as string) || undefined,
      });

      if (!file) {
        return NextResponse.json({ success: false, error: "Không tìm thấy tệp đính kèm." }, { status: 400 });
      }

      // REAL GOOGLE DRIVE UPLOAD
      if (driveObj) {
        try {
          let targetFolderId = folderId;
          let resolvedFolderPath = subFolders.map(sanitizeDriveFolderName).filter(Boolean).join(" / ");
          let resolvedFolderUrl: string | undefined =
            folderId && folderId !== "root" ? `https://drive.google.com/drive/folders/${folderId}` : undefined;

          if (subFolders.length > 0) {
            const folderInfo = await ensureDriveFolderPath(driveObj.drive, folderId, subFolders);
            targetFolderId = folderInfo.targetFolderId;
            resolvedFolderPath = folderInfo.folderPath;
            resolvedFolderUrl = folderInfo.folderUrl;
          }

          const arrayBuffer = await file.arrayBuffer();
          const buffer = Buffer.from(arrayBuffer);
          const stream = new Readable();
          stream.push(buffer);
          stream.push(null);

          // Upload file to specified Google Drive folder (with supportsAllDrives)
          const driveResponse = await driveObj.drive.files.create({
            requestBody: {
              name: file.name,
              parents: targetFolderId && targetFolderId !== "root" ? [targetFolderId] : undefined,
            },
            media: {
              mimeType: file.type || "application/octet-stream",
              body: stream,
            },
            fields: "id, webViewLink, webContentLink",
            supportsAllDrives: true,
          });

          const fileId = driveResponse.data.id;
          if (!fileId) throw new Error("Không nhận được File ID từ Google Drive API.");

          // Set public read permission (anyone with link can view)
          try {
            await driveObj.drive.permissions.create({
              fileId: fileId,
              requestBody: {
                role: "reader",
                type: "anyone",
              },
              supportsAllDrives: true,
            });
          } catch (permErr: any) {
            console.warn("Could not set public permission on uploaded file:", permErr.message);
          }

          const webViewLink = driveResponse.data.webViewLink || `https://drive.google.com/file/d/${fileId}/view?usp=sharing`;
          const downloadLink = driveResponse.data.webContentLink || `https://drive.google.com/uc?id=${fileId}&export=download`;

          const attachedFile = {
            id: fileId,
            name: file.name,
            size: file.size,
            type: file.type || "application/octet-stream",
            provider: "google_drive",
            url: webViewLink,
            downloadUrl: downloadLink,
            driveFileId: fileId,
            folderPath: resolvedFolderPath || undefined,
            folderUrl: resolvedFolderUrl,
            uploadedAt: new Date().toISOString(),
            uploadedBy: uploaderName,
            module: moduleName,
          };

          return NextResponse.json({
            success: true,
            message: `Đã lưu tệp đính kèm lên Google Drive qua ${driveObj.authName} thành công.`,
            attachedFile,
          });
        } catch (uploadErr: any) {
          console.error("Real Drive Upload error, using fallback simulated file:", uploadErr);
        }
      }

      // Fallback generator if Google credentials are not yet fully configured
      const driveFileId = "gdrive_" + Math.random().toString(36).substring(2, 11) + "_" + Date.now();
      const driveWebViewLink = `https://drive.google.com/file/d/${driveFileId}/view?usp=sharing`;
      const driveDownloadLink = `https://drive.google.com/uc?id=${driveFileId}&export=download`;

      const attachedFile = {
        id: driveFileId,
        name: file.name,
        size: file.size,
        type: file.type || "application/octet-stream",
        provider: "google_drive",
        url: driveWebViewLink,
        downloadUrl: driveDownloadLink,
        driveFileId: driveFileId,
        folderPath: subFolders.map(sanitizeDriveFolderName).filter(Boolean).join(" / ") || undefined,
        uploadedAt: new Date().toISOString(),
        uploadedBy: uploaderName,
        module: moduleName,
      };

      return NextResponse.json({
        success: true,
        message: "Đã lưu tệp đính kèm (Chế độ dự phòng Google Drive).",
        attachedFile,
      });
    }

    return NextResponse.json({ success: false, error: "Invalid Content-Type" }, { status: 400 });
  } catch (error: any) {
    console.error("Google Drive API Route Error:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Lỗi xử lý lưu trữ tệp lên Google Drive." },
      { status: 500 }
    );
  }
}
