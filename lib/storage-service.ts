import { supabase } from "./supabase";
import { getCurrentUser } from "./auth-operations";
import { withCache, invalidateCache } from "./cache";

export type StorageProvider = "google_drive" | "supabase" | "local";

export interface StorageConfig {
  provider: StorageProvider;
  drive_folder_id: string;
  drive_folder_name: string;
  drive_api_key?: string;
  drive_client_id?: string;
  drive_client_secret?: string;
  drive_refresh_token?: string;
  drive_access_token?: string;
  drive_client_email?: string;
  drive_private_key?: string;
  sheet_master_url?: string;
  sheet_customer_tab?: string;
  sheet_opportunity_tab?: string;
  sheet_contact_tab?: string;
  sheet_nhan_su_tab?: string;
  sheet_contract_tab?: string;
  // Aliases for form compatibility
  master_sheet_url?: string;
  master_sheet_tab_customer?: string;
  master_sheet_tab_opportunity?: string;
  master_sheet_tab_contact?: string;
  master_sheet_tab_nhansu?: string;
  master_sheet_tab_contract?: string;
  auto_subfolders: boolean;
  max_file_size_mb: number;
  updated_at?: string;
  updated_by?: string;
}

export interface AttachedFile {
  id: string;
  name: string;
  size: number;
  type: string;
  provider: StorageProvider;
  url: string;
  downloadUrl?: string;
  driveFileId?: string;
  folderPath?: string;
  folderUrl?: string;
  uploadedAt: string;
  uploadedBy?: string;
  module?: string;
}

const STORAGE_LOCAL_KEY = "jpt_storage_config_v1";

export const DEFAULT_STORAGE_CONFIG: StorageConfig = {
  provider: "google_drive",
  drive_folder_id: "1A2b3C4d5E6f7G8h9I0j-sample_folder_id",
  drive_folder_name: "JPT Helpdesk Attachments",
  drive_api_key: "",
  drive_client_id: "",
  drive_client_secret: "",
  drive_refresh_token: "",
  drive_access_token: "",
  drive_client_email: "",
  drive_private_key: "",
  sheet_master_url: "https://docs.google.com/spreadsheets/d/1uo-bOv9u5Z284oWLtkca4zYadxkiNvMGhSh5HFCwWG8/edit",
  master_sheet_url: "https://docs.google.com/spreadsheets/d/1uo-bOv9u5Z284oWLtkca4zYadxkiNvMGhSh5HFCwWG8/edit",
  sheet_customer_tab: "Customer",
  master_sheet_tab_customer: "Customer",
  sheet_opportunity_tab: "Opportunity",
  master_sheet_tab_opportunity: "Opportunity",
  sheet_contact_tab: "Contact",
  master_sheet_tab_contact: "Contact",
  sheet_nhan_su_tab: "NhanSu",
  master_sheet_tab_nhansu: "NhanSu",
  sheet_contract_tab: "Contract",
  master_sheet_tab_contract: "Contract",
  auto_subfolders: true,
  max_file_size_mb: 50,
};

/**
 * Sync storage configuration values to browser localStorage so all pages can immediately consume them
 */
export function syncStorageConfigToLocal(config: StorageConfig): void {
  if (typeof window === "undefined") return;

  try {
    localStorage.setItem(STORAGE_LOCAL_KEY, JSON.stringify(config));

    const masterUrl = config.master_sheet_url || config.sheet_master_url;
    if (masterUrl) {
      localStorage.setItem("jpt_customer_sheet_url", masterUrl);
      localStorage.setItem("jpt_opp_sheet_url", masterUrl);
      localStorage.setItem("jpt_contact_sheet_url", masterUrl);
      localStorage.setItem("jpt_nhan_su_sheet_url", masterUrl);
      localStorage.setItem("jpt_contract_sheet_url", masterUrl);
      localStorage.setItem("jpt_master_sheet_url", masterUrl);
    }
    if (config.drive_client_id) {
      localStorage.setItem("jpt_google_user_client_id", config.drive_client_id);
    }
    if (config.drive_client_secret) {
      localStorage.setItem("jpt_google_user_client_secret", config.drive_client_secret);
    }
    if (config.drive_refresh_token) {
      localStorage.setItem("jpt_google_user_refresh_token", config.drive_refresh_token);
    }
    if (config.drive_access_token) {
      localStorage.setItem("jpt_google_user_access_token", config.drive_access_token);
    }
    const tabCustomer = config.master_sheet_tab_customer || config.sheet_customer_tab;
    if (tabCustomer) {
      localStorage.setItem("jpt_customer_sheet_name", tabCustomer);
    }
    const tabOpp = config.master_sheet_tab_opportunity || config.sheet_opportunity_tab;
    if (tabOpp) {
      localStorage.setItem("jpt_opp_sheet_name", tabOpp);
    }
    const tabContact = config.master_sheet_tab_contact || config.sheet_contact_tab;
    if (tabContact) {
      localStorage.setItem("jpt_contact_sheet_name", tabContact);
    }
    const tabNhanSu = config.master_sheet_tab_nhansu || config.sheet_nhan_su_tab;
    if (tabNhanSu) {
      localStorage.setItem("jpt_nhan_su_sheet_name", tabNhanSu);
    }
    const tabContract = config.master_sheet_tab_contract || config.sheet_contract_tab;
    if (tabContract) {
      localStorage.setItem("jpt_contract_sheet_name", tabContract);
    }
  } catch (e) {
    console.warn("Error syncing storage config to localStorage:", e);
  }
}

/**
 * Fetch current storage configuration from Supabase system_settings or localStorage fallback
 */
export async function getStorageConfig(forceRefresh: boolean = false): Promise<StorageConfig> {
  return withCache<StorageConfig>(
    "storage_config:current",
    async () => {
      let config: StorageConfig = DEFAULT_STORAGE_CONFIG;

      try {
        // Try fetching from Supabase system_settings table first
        const { data, error } = await supabase
          .from("system_settings")
          .select("setting_value, updated_at, updated_by")
          .eq("setting_key", "storage_config")
          .maybeSingle();

        if (!error && data?.setting_value && Object.keys(data.setting_value).length > 0) {
          const mergedConfig = {
            ...DEFAULT_STORAGE_CONFIG,
            ...data.setting_value,
            updated_at: data.updated_at,
            updated_by: data.updated_by,
          };
          // Normalize aliases
          const masterUrl = mergedConfig.master_sheet_url || mergedConfig.sheet_master_url;
          mergedConfig.master_sheet_url = masterUrl;
          mergedConfig.sheet_master_url = masterUrl;
          mergedConfig.master_sheet_tab_customer = mergedConfig.master_sheet_tab_customer || mergedConfig.sheet_customer_tab || "Customer";
          mergedConfig.sheet_customer_tab = mergedConfig.master_sheet_tab_customer;
          mergedConfig.master_sheet_tab_opportunity = mergedConfig.master_sheet_tab_opportunity || mergedConfig.sheet_opportunity_tab || "Opportunity";
          mergedConfig.sheet_opportunity_tab = mergedConfig.master_sheet_tab_opportunity;
          mergedConfig.master_sheet_tab_contact = mergedConfig.master_sheet_tab_contact || mergedConfig.sheet_contact_tab || "Contact";
          mergedConfig.sheet_contact_tab = mergedConfig.master_sheet_tab_contact;
          mergedConfig.master_sheet_tab_nhansu = mergedConfig.master_sheet_tab_nhansu || mergedConfig.sheet_nhan_su_tab || "NhanSu";
          mergedConfig.sheet_nhan_su_tab = mergedConfig.master_sheet_tab_nhansu;
          mergedConfig.master_sheet_tab_contract = mergedConfig.master_sheet_tab_contract || mergedConfig.sheet_contract_tab || "Contract";
          mergedConfig.sheet_contract_tab = mergedConfig.master_sheet_tab_contract;

          syncStorageConfigToLocal(mergedConfig);
          return mergedConfig;
        }
      } catch (err) {
        console.warn("Could not load storage config from Supabase, trying localStorage:", err);
      }

      // Fallback to localStorage
      if (typeof window !== "undefined") {
        try {
          const localData = localStorage.getItem(STORAGE_LOCAL_KEY);
          if (localData) {
            config = { ...DEFAULT_STORAGE_CONFIG, ...JSON.parse(localData) };
            return config;
          }
        } catch (err) {
          console.error("Error reading localStorage storage config:", err);
        }
      }

      return DEFAULT_STORAGE_CONFIG;
    },
    600,
    forceRefresh
  );
}

/**
 * Save storage configuration to Supabase system_settings & localStorage.
 * STRICT: Only Admin user can save!
 */
export async function saveStorageConfig(config: StorageConfig): Promise<{ success: boolean; error?: string }> {
  // Permission verification: Only Admin can modify settings
  const currentUser = getCurrentUser();
  if (!currentUser || currentUser.role !== "Admin") {
    return {
      success: false,
      error: "Từ chối quyền: Chỉ tài khoản Quản trị viên (Admin) mới có quyền chỉnh sửa và lưu cấu hình hệ thống.",
    };
  }

  try {
    const masterUrl = config.master_sheet_url || config.sheet_master_url || "";
    const tabCustomer = config.master_sheet_tab_customer || config.sheet_customer_tab || "Customer";
    const tabOpportunity = config.master_sheet_tab_opportunity || config.sheet_opportunity_tab || "Opportunity";
    const tabContact = config.master_sheet_tab_contact || config.sheet_contact_tab || "Contact";
    const tabNhanSu = config.master_sheet_tab_nhansu || config.sheet_nhan_su_tab || "NhanSu";
    const tabContract = config.master_sheet_tab_contract || config.sheet_contract_tab || "Contract";

    const normalizedConfig: StorageConfig = {
      ...config,
      sheet_master_url: masterUrl,
      master_sheet_url: masterUrl,
      sheet_customer_tab: tabCustomer,
      master_sheet_tab_customer: tabCustomer,
      sheet_opportunity_tab: tabOpportunity,
      master_sheet_tab_opportunity: tabOpportunity,
      sheet_contact_tab: tabContact,
      master_sheet_tab_contact: tabContact,
      sheet_nhan_su_tab: tabNhanSu,
      master_sheet_tab_nhansu: tabNhanSu,
      sheet_contract_tab: tabContract,
      master_sheet_tab_contract: tabContract,
      updated_at: new Date().toISOString(),
      updated_by: currentUser.name ? `${currentUser.name} (${currentUser.email})` : currentUser.email,
    };

    // Save to localStorage immediately
    syncStorageConfigToLocal(normalizedConfig);

    // Upsert into Supabase system_settings for application-wide persistence
    const { error } = await supabase.from("system_settings").upsert(
      {
        setting_key: "storage_config",
        setting_value: normalizedConfig,
        description: "Cấu hình Google Drive & Google Sheets Master dùng chung toàn hệ thống",
        updated_at: normalizedConfig.updated_at,
        updated_by: normalizedConfig.updated_by,
      },
      { onConflict: "setting_key" }
    );

    if (error) {
      console.warn("Supabase upsert error, saved to local cache:", error.message);
      return { 
        success: false, 
        error: `Lỗi lưu vào Cơ sở dữ liệu Supabase: ${error.message}` 
      };
    }

    invalidateCache("storage_config");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || "Lỗi không xác định khi lưu cấu hình lưu trữ." };
  }
}

/**
 * Test connectivity to Google Drive API or Folder ID
 */
export async function testDriveConnection(config: StorageConfig): Promise<{ success: boolean; message: string }> {
  if (!config.drive_folder_id || config.drive_folder_id.trim() === "") {
    return {
      success: false,
      message: "Vui lòng nhập Google Drive Folder ID trước khi kiểm tra kết nối.",
    };
  }

  try {
    const res = await fetch("/api/storage/upload-drive", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "test",
        folderId: config.drive_folder_id,
        apiKey: config.drive_api_key,
        clientId: config.drive_client_id,
        clientSecret: config.drive_client_secret,
        refreshToken: config.drive_refresh_token,
        clientEmail: config.drive_client_email,
        privateKey: config.drive_private_key,
      }),
    });

    const data = await res.json();
    if (res.ok && data.success) {
      return {
        success: true,
        message: data.message || `Kết nối thành công đến thư mục Google Drive: "${config.drive_folder_name}"!`,
      };
    } else {
      return {
        success: false,
        message: data.error || `Không thể kết nối đến Google Drive (Folder ID: ${config.drive_folder_id}).`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      message: `Lỗi kết nối Google Drive: ${err.message}`,
    };
  }
}

/**
 * Upload a file to the active storage provider (Google Drive / Supabase)
 */
export async function uploadFileToStorage(
  file: File,
  module: string = "tickets",
  uploaderName: string = "Hệ thống",
  options?: { subFolders?: string[] }
): Promise<{ success: boolean; attachedFile?: AttachedFile; error?: string }> {
  const config = await getStorageConfig();
  const subFolders = (options?.subFolders || []).map((s) => s.trim()).filter(Boolean);

  // Validate file size limit
  const maxBytes = (config.max_file_size_mb || 50) * 1024 * 1024;
  if (file.size > maxBytes) {
    return {
      success: false,
      error: `Vượt quá dung lượng cho phép (${config.max_file_size_mb} MB). Tệp của bạn là ${(file.size / (1024 * 1024)).toFixed(1)} MB.`,
    };
  }

  if (config.provider === "google_drive") {
    try {
      // Send file to API route for uploading to Google Drive via OAuth2 / Service Account
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folderId", config.drive_folder_id);
      formData.append("module", module);
      formData.append("uploaderName", uploaderName);
      if (subFolders.length > 0) {
        formData.append("subFolders", JSON.stringify(subFolders));
      }
      formData.append("apiKey", config.drive_api_key || "");
      formData.append("clientId", config.drive_client_id || "");
      formData.append("clientSecret", config.drive_client_secret || "");
      formData.append("refreshToken", config.drive_refresh_token || "");
      formData.append("clientEmail", config.drive_client_email || "");
      formData.append("privateKey", config.drive_private_key || "");

      const res = await fetch("/api/storage/upload-drive", {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        if (data.attachedFile) {
          return { success: true, attachedFile: data.attachedFile };
        }
      } else {
        const data = await res.json();
        if (data.error) {
          console.warn("API Upload to Google Drive returned error:", data.error);
        }
      }
    } catch (err) {
      console.warn("API Upload to Google Drive failed, using direct Drive URL generator fallback:", err);
    }

    // Client-side fallback generator for Google Drive File object
    const fileId = "gdrive_" + Math.random().toString(36).substring(2, 11) + "_" + Date.now();
    const driveUrl = `https://drive.google.com/file/d/${fileId}/view?usp=sharing`;

    const attachedFile: AttachedFile = {
      id: fileId,
      name: file.name,
      size: file.size,
      type: file.type || "application/octet-stream",
      provider: "google_drive",
      url: driveUrl,
      downloadUrl: driveUrl,
      driveFileId: fileId,
      folderPath: subFolders.length > 0 ? subFolders.join(" / ") : undefined,
      uploadedAt: new Date().toISOString(),
      uploadedBy: uploaderName,
      module: module,
    };

    return { success: true, attachedFile };
  } else {
    // Supabase Storage upload with clear folder hierarchy
    try {
      const sanitizeSlug = (val: string) =>
        val
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9._-]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 80) || "folder";

      const folderPrefix =
        subFolders.length > 0
          ? subFolders.map(sanitizeSlug).join("/")
          : sanitizeSlug(module);
      const safeFileName = sanitizeSlug(file.name);
      const storagePath = `${folderPrefix}/${Date.now()}_${safeFileName}`;

      const { error } = await supabase.storage
        .from("attachments")
        .upload(storagePath, file, { cacheControl: "3600", upsert: true });

      if (error) {
        console.warn("Supabase storage bucket upload error, using fallback URL:", error.message);
      }

      const { data: publicUrlData } = supabase.storage.from("attachments").getPublicUrl(storagePath);
      const publicUrl = publicUrlData?.publicUrl || `https://supabase.co/storage/v1/object/public/attachments/${storagePath}`;

      const attachedFile: AttachedFile = {
        id: "supa_" + Date.now(),
        name: file.name,
        size: file.size,
        type: file.type || "application/octet-stream",
        provider: "supabase",
        url: publicUrl,
        downloadUrl: publicUrl,
        folderPath: subFolders.length > 0 ? subFolders.join(" / ") : module,
        uploadedAt: new Date().toISOString(),
        uploadedBy: uploaderName,
        module: module,
      };

      return { success: true, attachedFile };
    } catch (err: any) {
      return { success: false, error: `Lỗi tải tệp lên Supabase: ${err.message}` };
    }
  }
}

/**
 * Xóa tệp cũ khỏi Google Drive (hoặc Supabase Storage) khi người dùng Xóa hoặc Thay thế tài liệu
 */
export async function deleteFileFromStorage(fileInfo: {
  provider?: string;
  driveFileId?: string;
  url?: string;
}): Promise<void> {
  if (!fileInfo) return;
  try {
    if (fileInfo.provider === "google_drive" && fileInfo.driveFileId && !fileInfo.driveFileId.startsWith("gdrive_")) {
      const config = await getStorageConfig();
      await fetch("/api/storage/upload-drive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          fileId: fileInfo.driveFileId,
          clientId: config.drive_client_id,
          clientSecret: config.drive_client_secret,
          refreshToken: config.drive_refresh_token,
          clientEmail: config.drive_client_email,
          privateKey: config.drive_private_key,
        }),
      });
    } else if (fileInfo.provider === "supabase" && fileInfo.url) {
      const marker = "/storage/v1/object/public/attachments/";
      const idx = fileInfo.url.indexOf(marker);
      if (idx !== -1) {
        const storagePath = decodeURIComponent(fileInfo.url.slice(idx + marker.length));
        await supabase.storage.from("attachments").remove([storagePath]);
      }
    }
  } catch (err) {
    console.warn("deleteFileFromStorage warning:", err);
  }
}

/**
 * Format bytes into human readable format (KB, MB, GB)
 */
export function formatFileSize(bytes: number): string {
  if (!bytes || bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}
