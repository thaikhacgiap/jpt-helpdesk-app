"use client";

import { supabase } from "./supabase";
import type { UserSession } from "./auth-operations";
import type { RealtimeChannel } from "@supabase/supabase-js";

export interface OnlineUserPresence {
  email: string;
  name: string;
  role: string;
  roleLabel: string;
  department: string;
  startedAt: string;
  currentPath: string;
  tabCount: number;
}

interface RawPresencePayload {
  email: string;
  name: string;
  role: string;
  roleLabel: string;
  department: string;
  startedAt: string;
  currentPath: string;
  sessionTabId: string;
}

const CHANNEL_NAME = "jpt-online-presence-v1";
const SESSION_STARTED_KEY = "jpt_presence_started_at";
const SESSION_TAB_ID_KEY = "jpt_presence_tab_id";

let sharedChannel: RealtimeChannel | null = null;
let isSubscribed = false;
let currentTrackedPayload: RawPresencePayload | null = null;
let cachedOnlineUsers: OnlineUserPresence[] = [];
const listeners = new Set<(users: OnlineUserPresence[], connected: boolean) => void>();

function getOrCreateTabId(): string {
  if (typeof window === "undefined") return "server";
  let id = sessionStorage.getItem(SESSION_TAB_ID_KEY);
  if (!id) {
    id = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem(SESSION_TAB_ID_KEY, id);
  }
  return id;
}

function getOrCreateStartedAt(user: UserSession): string {
  if (typeof window === "undefined") return new Date().toISOString();
  const existing = sessionStorage.getItem(SESSION_STARTED_KEY);
  if (existing) return existing;

  const startTime = user.loginAt || new Date().toISOString();
  sessionStorage.setItem(SESSION_STARTED_KEY, startTime);
  return startTime;
}

function parsePresenceState(channel: RealtimeChannel): OnlineUserPresence[] {
  const state = channel.presenceState<RawPresencePayload>();
  const grouped = new Map<string, OnlineUserPresence>();

  Object.values(state).forEach((entries) => {
    entries.forEach((entry) => {
      if (!entry || !entry.email) return;
      const key = entry.email.toLowerCase().trim();
      const existing = grouped.get(key);

      if (!existing) {
        grouped.set(key, {
          email: entry.email,
          name: entry.name || entry.email,
          role: entry.role || "Technical",
          roleLabel: entry.roleLabel || entry.role || "Thành viên",
          department: entry.department || "",
          startedAt: entry.startedAt || new Date().toISOString(),
          currentPath: entry.currentPath || "/dashboard",
          tabCount: 1,
        });
      } else {
        existing.tabCount += 1;
        // Keep earliest access start time across multiple open tabs
        const existingTs = new Date(existing.startedAt).getTime();
        const entryTs = new Date(entry.startedAt || Date.now()).getTime();
        if (!isNaN(entryTs) && (isNaN(existingTs) || entryTs < existingTs)) {
          existing.startedAt = entry.startedAt;
        }
        if (entry.currentPath) {
          existing.currentPath = entry.currentPath;
        }
      }
    });
  });

  return Array.from(grouped.values()).sort((a, b) => {
    return new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime();
  });
}

function notifyListeners() {
  listeners.forEach((cb) => {
    try {
      cb(cachedOnlineUsers, isSubscribed);
    } catch (err) {
      console.warn("Presence listener error:", err);
    }
  });
}

function ensureChannel(): RealtimeChannel | null {
  if (typeof window === "undefined") return null;
  if (sharedChannel) return sharedChannel;

  const tabId = getOrCreateTabId();
  const channel = supabase.channel(CHANNEL_NAME, {
    config: {
      presence: {
        key: tabId,
      },
    },
  });

  channel
    .on("presence", { event: "sync" }, () => {
      cachedOnlineUsers = parsePresenceState(channel);
      notifyListeners();
    })
    .on("presence", { event: "join" }, () => {
      cachedOnlineUsers = parsePresenceState(channel);
      notifyListeners();
    })
    .on("presence", { event: "leave" }, () => {
      cachedOnlineUsers = parsePresenceState(channel);
      notifyListeners();
    })
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        isSubscribed = true;
        if (currentTrackedPayload) {
          try {
            await channel.track(currentTrackedPayload);
          } catch (err) {
            console.warn("Presence track error:", err);
          }
        }
        cachedOnlineUsers = parsePresenceState(channel);
        notifyListeners();
      } else if (status === "CLOSED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        isSubscribed = false;
        notifyListeners();
      }
    });

  sharedChannel = channel;
  return channel;
}

/**
 * Bắt đầu hoặc cập nhật trạng thái online của user hiện tại
 */
export async function trackUserPresence(user: UserSession, currentPath: string): Promise<void> {
  if (typeof window === "undefined" || !user?.email) return;

  const payload: RawPresencePayload = {
    email: user.email,
    name: user.name || user.email,
    role: user.role,
    roleLabel: user.roleLabel || user.role,
    department: user.department || "",
    startedAt: getOrCreateStartedAt(user),
    currentPath: currentPath || "/dashboard",
    sessionTabId: getOrCreateTabId(),
  };

  currentTrackedPayload = payload;
  const channel = ensureChannel();
  if (channel && isSubscribed) {
    try {
      await channel.track(payload);
    } catch (err) {
      console.warn("Presence update track warning:", err);
    }
  }
}

/**
 * Ngừng theo dõi khi user đăng xuất
 */
export async function untrackUserPresence(): Promise<void> {
  currentTrackedPayload = null;
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(SESSION_STARTED_KEY);
    } catch {}
  }

  if (sharedChannel) {
    try {
      await sharedChannel.untrack();
    } catch {}
    if (listeners.size === 0) {
      try {
        supabase.removeChannel(sharedChannel);
      } catch {}
      sharedChannel = null;
      isSubscribed = false;
      cachedOnlineUsers = [];
    }
  }
}

/**
 * Đăng ký nhận danh sách user đang truy cập theo thời gian thực
 */
export function subscribeOnlineUsers(
  callback: (users: OnlineUserPresence[], connected: boolean) => void
): () => void {
  listeners.add(callback);
  ensureChannel();
  callback(cachedOnlineUsers, isSubscribed);

  return () => {
    listeners.delete(callback);
  };
}

/**
 * Lấy danh sách đang online hiện tại từ bộ nhớ presence
 */
export function getOnlineUsersSnapshot(): { users: OnlineUserPresence[]; connected: boolean } {
  if (sharedChannel) {
    cachedOnlineUsers = parsePresenceState(sharedChannel);
  }
  return { users: cachedOnlineUsers, connected: isSubscribed };
}
