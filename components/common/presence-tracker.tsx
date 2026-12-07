"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { getCurrentUser } from "@/lib/auth-operations";
import { trackUserPresence, untrackUserPresence } from "@/lib/presence-service";

/**
 * Component chạy ngầm toàn cục để ghi nhận trạng thái truy cập trực tuyến
 * của tài khoản đang đăng nhập thông qua Supabase Realtime Presence.
 */
export default function PresenceTracker() {
  const pathname = usePathname();

  useEffect(() => {
    const syncPresence = () => {
      const user = getCurrentUser();
      if (user && user.email && pathname !== "/login") {
        trackUserPresence(user, pathname || "/dashboard");
      } else {
        untrackUserPresence();
      }
    };

    syncPresence();

    const handleAuthChange = () => syncPresence();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "jpt_auth_session") {
        syncPresence();
      }
    };

    window.addEventListener("jpt-auth-change", handleAuthChange);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("jpt-auth-change", handleAuthChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [pathname]);

  return null;
}
