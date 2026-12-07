/**
 * In-Memory Cache Service cho Helpdesk App
 * Giúp giảm tải triệt để các lượt query lặp đi lặp lại tới Supabase (giảm Egress)
 * và tăng tốc độ hiển thị giao diện tức thì (0ms).
 */

interface CacheEntry<T> {
  data: T
  expiry: number
}

// Bộ nhớ đệm trong RAM
const memoryCache = new Map<string, CacheEntry<any>>()

// Bộ nhớ theo dõi các Promise đang chạy để chống gọi trùng (Request Deduplication)
const pendingRequests = new Map<string, Promise<any>>()

/**
 * Lấy dữ liệu từ cache nếu còn hạn
 */
export function getCache<T>(key: string): T | null {
  const entry = memoryCache.get(key)
  if (!entry) return null

  // Đã hết hạn (TTL)
  if (Date.now() > entry.expiry) {
    memoryCache.delete(key)
    return null
  }

  return entry.data as T
}

/**
 * Lưu dữ liệu vào cache với thời gian sống (TTL tính bằng giây)
 */
export function setCache<T>(key: string, data: T, ttlSeconds: number = 300): void {
  memoryCache.set(key, {
    data,
    expiry: Date.now() + ttlSeconds * 1000
  })
}

/**
 * Xóa cache theo key hoặc tiền tố (prefix)
 * Ví dụ: invalidateCache('customers') sẽ xóa tất cả cache liên quan đến customers
 */
export function invalidateCache(prefixOrKey: string): void {
  for (const key of memoryCache.keys()) {
    if (key === prefixOrKey || key.startsWith(prefixOrKey + ':') || key.startsWith(prefixOrKey + '_')) {
      memoryCache.delete(key)
    }
  }
  for (const key of pendingRequests.keys()) {
    if (key === prefixOrKey || key.startsWith(prefixOrKey + ':') || key.startsWith(prefixOrKey + '_')) {
      pendingRequests.delete(key)
    }
  }
}

/**
 * Xóa toàn bộ cache
 */
export function clearAllCache(): void {
  memoryCache.clear()
  pendingRequests.clear()
}

/**
 * Hàm bọc cấp cao: Tự động lấy từ cache nếu có; nếu chưa có thì fetch và lưu cache.
 * Tự động gom các request gọi đồng thời (Deduplication) để tránh nhiều component cùng query một lúc.
 *
 * @param key Khóa cache (VD: 'customers:all')
 * @param fetcher Hàm lấy dữ liệu từ Supabase
 * @param ttlSeconds Thời gian lưu cache (mặc định 300s = 5 phút)
 * @param forceRefresh Ép buộc tải mới từ Supabase (bỏ qua cache)
 */
export async function withCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlSeconds: number = 300,
  forceRefresh: boolean = false
): Promise<T> {
  // 1. Kiểm tra cache nếu không bị ép buộc làm mới
  if (!forceRefresh) {
    const cached = getCache<T>(key)
    if (cached !== null) {
      return cached
    }

    // 2. Nếu đang có một request tương tự đang fetch dở, tái sử dụng luôn Promise đó
    if (pendingRequests.has(key)) {
      return pendingRequests.get(key) as Promise<T>
    }
  }

  // 3. Thực hiện fetch từ Supabase
  const requestPromise = (async () => {
    try {
      const data = await fetcher()
      // Lưu vào cache nếu fetch thành công; nếu là mảng rỗng chỉ cache ngắn 15s để tránh giữ nhầm khi mạng lỗi
      if (data !== undefined && data !== null) {
        const effectiveTtl = Array.isArray(data) && data.length === 0 ? Math.min(ttlSeconds, 15) : ttlSeconds
        setCache(key, data, effectiveTtl)
      }
      return data
    } finally {
      pendingRequests.delete(key)
    }
  })()

  pendingRequests.set(key, requestPromise)
  return requestPromise
}
