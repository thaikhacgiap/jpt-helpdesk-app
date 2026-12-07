"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { getCurrentUser, logout } from "@/lib/auth-operations";
import { trackUserPresence, untrackUserPresence } from "@/lib/presence-service";
import { clearAllCache } from "@/lib/cache";
import { logOperation } from "@/lib/logger";

const IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 1 giờ (3.600.000 ms)
const ACTIVITY_THROTTLE_MS = 10 * 1000; // Cập nhật mốc thao tác tối đa 10 giây/lần
const CHECK_INTERVAL_MS = 30 * 1000; // Kiểm tra nhàn rỗi mỗi 30 giây
const LAST_ACTIVITY_KEY = "jpt_last_activity_at";

/**
 * Component chạy ngầm toàn cục:
 * 1. Ghi nhận trạng thái truy cập trực tuyến qua Supabase Realtime Presence.
 * 2. Tự động đăng xuất user nếu không có bất kỳ thao tác nào trong vòng 1 giờ (đồng bộ đa tab).
 */
export default function PresenceTracker() {
  const pathname = usePathname();
  const router = useRouter();
  const lastWriteRef = useRef<number>(0);
  const isLoggingOutRef = useRef<boolean>(false);

  useEffect(() => {
    const performIdleLogout = async () => {
      if (isLoggingOutRef.current) return;
      const user = getCurrentUser();
      if (!user) return;

      isLoggingOutRef.current = true;
      try {
        logOperation(
          "Tự động đăng xuất",
          `Người dùng ${user.name} (${user.email}) đã tự động đăng xuất do không có thao tác trong vòng 1 giờ.`
        ).catch(() => {});
        await untrackUserPresence();
        clearAllCache();
        logout();
        router.replace("/login?reason=idle");
      } finally {
        setTimeout(() => {
          isLoggingOutRef.current = false;
        }, 2000);
      }
    };

    const getLastActivity = (): number => {
      try {
        const raw = localStorage.getItem(LAST_ACTIVITY_KEY);
        const parsed = raw ? Number(raw) : NaN;
        if (!isNaN(parsed) && parsed > 0) return parsed;
      } catch {}
      const now = Date.now();
      try {
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {}
      return now;
    };

    const checkIdleTimeout = (): boolean => {
      if (pathname === "/login") return false;
      const user = getCurrentUser();
      if (!user) return false;

      const lastActivity = getLastActivity();
      if (Date.now() - lastActivity >= IDLE_TIMEOUT_MS) {
        performIdleLogout();
        return true;
      }
      return false;
    };

    const recordActivity = () => {
      if (pathname === "/login") return;
      const user = getCurrentUser();
      if (!user) return;

      const now = Date.now();
      // Nếu đã quá 1 giờ kể từ thao tác cuối (VD: vừa mở máy sau khi sleep), lập tức đăng xuất thay vì gia hạn
      const lastActivity = getLastActivity();
      if (now - lastActivity >= IDLE_TIMEOUT_MS) {
        performIdleLogout();
        return;
      }

      if (now - lastWriteRef.current >= ACTIVITY_THROTTLE_MS) {
        lastWriteRef.current = now;
        try {
          localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
        } catch {}
      }
    };

    const syncPresence = () => {
      const user = getCurrentUser();
      if (user && user.email && pathname !== "/login") {
        // Kiểm tra xem phiên cũ đã quá hạn 1 giờ chưa trước khi đánh dấu online
        if (checkIdleTimeout()) return;
        trackUserPresence(user, pathname || "/dashboard");
      } else {
        untrackUserPresence();
      }
    };

    syncPresence();

    const activityEvents: (keyof WindowEventMap)[] = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
      "click",
      "pointerdown"
    ];

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, recordActivity, { passive: true });
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        checkIdleTimeout();
      }
    };

    const handleAuthChange = () => syncPresence();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "jpt_auth_session") {
        if (!e.newValue && pathname !== "/login") {
          untrackUserPresence();
          router.replace("/login");
        } else {
          syncPresence();
        }
      }
    };

    const idleCheckTimer = setInterval(checkIdleTimeout, CHECK_INTERVAL_MS);

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("jpt-auth-change", handleAuthChange);
    window.addEventListener("storage", handleStorage);

    return () => {
      clearInterval(idleCheckTimer);
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, recordActivity);
      });
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("jpt-auth-change", handleAuthChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [pathname, router]);

  return null;
}
