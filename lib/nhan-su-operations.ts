import { supabase } from '@/lib/supabase'
import { withCache, invalidateCache } from '@/lib/cache'

export const BO_PHAN_OPTIONS = [
  "Ban Iso",
  "CSDL & Middleware",
  "DV và TK dự án",
  "Giải pháp bảo mật",
  "Giám đốc điều hành",
  "Giám đốc kỹ thuật",
  "Hạ tầng & Cloud",
  "Hành chính nhân sự",
  "Hỗ trợ KD",
  "Kỹ thuật",
  "Marketing",
  "Phát triển kinh doanh",
  "Phát triển phần mềm",
  "Tài chính kế toán",
  "TTKD 01-HN",
  "TTKD 02-HCM",
  "TTKD 03-VN",
] as const

export interface NhanSu {
  id: string
  ma_nhan_su: string
  ten_nhan_su: string
  bo_phan: string
  chuc_vu: string
  phu_trach: string
  ngay_sinh: string | null
  so_cccd: string
  cap_ngay: string | null
  email: string
  so_dien_thoai: string
  dia_chi: string
  created_at?: string
  updated_at?: string
}

export function sanitizeDate(raw: string | null | undefined): string | null {
  if (!raw) return null
  const str = String(raw).trim()
  if (!str) return null

  // Check Excel serial number (e.g., 32145 or 44521)
  if (/^\d{5}$/.test(str)) {
    const serial = parseInt(str, 10)
    const utcDays = serial - 25569
    const date = new Date(utcDays * 86400 * 1000)
    if (!isNaN(date.getTime())) {
      return date.toISOString().slice(0, 10)
    }
  }

  // Check DD/MM/YYYY, M/D/YYYY, MM/DD/YYYY with slash or dash
  const slashMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/)
  if (slashMatch) {
    const n1 = parseInt(slashMatch[1], 10)
    const n2 = parseInt(slashMatch[2], 10)
    const y = slashMatch[3]

    // If first number > 12, it must be DAY (DD/MM/YYYY)
    if (n1 > 12 && n2 <= 12) {
      return `${y}-${String(n2).padStart(2, '0')}-${String(n1).padStart(2, '0')}`
    }
    // If second number > 12, it must be DAY (MM/DD/YYYY)
    if (n2 > 12 && n1 <= 12) {
      return `${y}-${String(n1).padStart(2, '0')}-${String(n2).padStart(2, '0')}`
    }
    // Default to DD/MM/YYYY for Vietnamese data
    return `${y}-${String(n2).padStart(2, '0')}-${String(n1).padStart(2, '0')}`
  }

  // Check YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/)
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  }

  const d = new Date(str)
  if (!isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10)
  }

  return null
}

// Generate next mã nhân sự: NS-001, NS-002, ...
export async function generateNextMaNhanSu(): Promise<string> {
  const { data, error } = await supabase
    .from('nhan_su')
    .select('ma_nhan_su')

  if (error || !data || data.length === 0) return 'NS-001'

  let max = 0
  for (const row of data) {
    const match = (row.ma_nhan_su as string)?.match(/NS-(\d+)/i)
    if (match) {
      const n = parseInt(match[1], 10)
      if (n > max) max = n
    }
  }
  return `NS-${String(max + 1).padStart(3, '0')}`
}

// Fetch all nhan su (Uncapped with Chunked Pagination & 10-Minute Cache)
export async function fetchNhanSu(forceRefresh: boolean = false): Promise<NhanSu[]> {
  return withCache<NhanSu[]>(
    'nhan_su:all',
    async () => {
      try {
        const PAGE_SIZE = 1000
        let allData: NhanSu[] = []
        let from = 0

        while (true) {
          const { data, error } = await supabase
            .from('nhan_su')
            .select('*')
            .order('created_at', { ascending: true })
            .range(from, from + PAGE_SIZE - 1)

          if (error) {
            console.error('Error fetching nhan_su:', error)
            break
          }

          if (!data || data.length === 0) break
          allData = allData.concat(data)
          if (data.length < PAGE_SIZE) break
          from += PAGE_SIZE
        }

        return allData
      } catch (error) {
        console.error('Error fetching nhan_su:', error)
        return []
      }
    },
    600, // 10 phút
    forceRefresh
  )
}

// Create nhan su
export async function createNhanSu(formData: {
  ma_nhan_su?: string
  ten_nhan_su: string
  bo_phan?: string
  chuc_vu?: string
  phu_trach?: string
  ngay_sinh?: string | null
  so_cccd?: string
  cap_ngay?: string | null
  email?: string
  so_dien_thoai?: string
  dia_chi?: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    const ma_nhan_su = formData.ma_nhan_su?.trim() || await generateNextMaNhanSu()

    const { error } = await supabase
      .from('nhan_su')
      .insert([{
        ma_nhan_su,
        ten_nhan_su: formData.ten_nhan_su.trim(),
        bo_phan: formData.bo_phan?.trim() || '',
        chuc_vu: formData.chuc_vu?.trim() || '',
        phu_trach: formData.phu_trach?.trim() || '',
        ngay_sinh: sanitizeDate(formData.ngay_sinh),
        so_cccd: formData.so_cccd?.trim() || '',
        cap_ngay: sanitizeDate(formData.cap_ngay),
        email: formData.email?.trim() || '',
        so_dien_thoai: formData.so_dien_thoai?.trim() || '',
        dia_chi: formData.dia_chi?.trim() || '',
      }])

    if (error) {
      console.error('Error creating nhan_su:', error)
      return { success: false, error: error.message }
    }

    invalidateCache('nhan_su')
    return { success: true }
  } catch (error) {
    console.error('Error creating nhan_su:', error)
    return { success: false, error: String(error) }
  }
}

// Sync a single staff record's info (name, department, phone) to matching internal system_users row
async function syncSingleNhanSuToSystemUser(params: {
  email?: string | null
  previousEmail?: string | null
  ten_nhan_su?: string | null
  bo_phan?: string | null
  so_dien_thoai?: string | null
}) {
  try {
    const newEmail = (params.email || '').trim().toLowerCase()
    const oldEmail = (params.previousEmail || '').trim().toLowerCase()
    const lookupEmails = Array.from(new Set([oldEmail, newEmail].filter(Boolean)))
    if (lookupEmails.length === 0) return

    const { data: matchedUsers } = await supabase
      .from('system_users')
      .select('id, email, role, name, department, phone')
      .neq('role', 'Customer')

    if (!matchedUsers || matchedUsers.length === 0) return

    const targets = matchedUsers.filter((u: any) =>
      lookupEmails.includes((u.email || '').trim().toLowerCase())
    )
    if (targets.length === 0) return

    for (const u of targets) {
      const userUpdate: Record<string, any> = {}
      if (params.ten_nhan_su !== undefined && params.ten_nhan_su !== null && params.ten_nhan_su.trim() !== '') {
        userUpdate.name = params.ten_nhan_su.trim()
      }
      if (params.bo_phan !== undefined && params.bo_phan !== null) {
        userUpdate.department = params.bo_phan.trim()
      }
      if (params.so_dien_thoai !== undefined && params.so_dien_thoai !== null) {
        userUpdate.phone = params.so_dien_thoai.trim()
      }
      if (newEmail && oldEmail && newEmail !== oldEmail) {
        userUpdate.email = newEmail
      }

      if (Object.keys(userUpdate).length > 0) {
        await supabase.from('system_users').update(userUpdate).eq('id', u.id)
      }
    }

    invalidateCache('auth_users')

    // Update active browser session immediately if the current logged-in user was updated
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('jpt_auth_session')
        if (raw) {
          const session = JSON.parse(raw)
          const sessEmail = (session?.email || '').trim().toLowerCase()
          if (sessEmail && lookupEmails.includes(sessEmail)) {
            if (params.ten_nhan_su?.trim()) session.name = params.ten_nhan_su.trim()
            if (params.bo_phan !== undefined && params.bo_phan !== null) {
              session.department = params.bo_phan.trim()
            }
            if (params.so_dien_thoai !== undefined && params.so_dien_thoai !== null) {
              session.phone = params.so_dien_thoai.trim()
            }
            if (newEmail && oldEmail && newEmail !== oldEmail) {
              session.email = newEmail
            }
            localStorage.setItem('jpt_auth_session', JSON.stringify(session))
            window.dispatchEvent(new CustomEvent('jpt-auth-change'))
          }
        }
      } catch {}
    }
  } catch (err) {
    console.warn('Warning syncing nhan_su to system_users:', err)
  }
}

// Sync ALL internal system_users (name, department, phone) from latest nhan_su table
export async function syncAllSystemUsersFromNhanSu(): Promise<{
  success: boolean
  updated: number
  error?: string
}> {
  try {
    const [{ data: nsRows, error: nsErr }, { data: userRows, error: uErr }] = await Promise.all([
      supabase.from('nhan_su').select('email, ten_nhan_su, bo_phan, so_dien_thoai'),
      supabase.from('system_users').select('id, email, role, name, department, phone').neq('role', 'Customer'),
    ])

    if (nsErr) return { success: false, updated: 0, error: nsErr.message }
    if (uErr) return { success: false, updated: 0, error: uErr.message }

    const nsByEmail = new Map<string, any>()
    ;(nsRows || []).forEach((ns: any) => {
      const em = (ns.email || '').trim().toLowerCase()
      if (em) nsByEmail.set(em, ns)
    })

    let updated = 0
    for (const u of userRows || []) {
      const em = (u.email || '').trim().toLowerCase()
      const ns = nsByEmail.get(em)
      if (!ns) continue

      const nextName = (ns.ten_nhan_su || '').trim() || u.name
      const nextDept = (ns.bo_phan || '').trim()
      const nextPhone = (ns.so_dien_thoai || '').trim()

      if (
        nextName !== (u.name || '').trim() ||
        nextDept !== (u.department || '').trim() ||
        nextPhone !== (u.phone || '').trim()
      ) {
        const { error: updErr } = await supabase
          .from('system_users')
          .update({
            name: nextName,
            department: nextDept,
            phone: nextPhone,
          })
          .eq('id', u.id)
        if (!updErr) updated++
      }
    }

    invalidateCache('auth_users')

    // Also refresh current browser session if matched
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('jpt_auth_session')
        if (raw) {
          const session = JSON.parse(raw)
          const sessEmail = (session?.email || '').trim().toLowerCase()
          const ns = sessEmail ? nsByEmail.get(sessEmail) : null
          if (ns && session.role !== 'Customer') {
            session.name = (ns.ten_nhan_su || '').trim() || session.name
            session.department = (ns.bo_phan || '').trim()
            session.phone = (ns.so_dien_thoai || '').trim()
            localStorage.setItem('jpt_auth_session', JSON.stringify(session))
            window.dispatchEvent(new CustomEvent('jpt-auth-change'))
          }
        }
      } catch {}
    }

    return { success: true, updated }
  } catch (err: any) {
    return { success: false, updated: 0, error: err?.message || 'Lỗi đồng bộ người dùng' }
  }
}

// Update nhan su
export async function updateNhanSu(id: string, updates: Partial<NhanSu>): Promise<{ success: boolean; error?: string }> {
  try {
    // Capture previous email before update so system_users stays linked even if email changes
    const { data: beforeRow } = await supabase
      .from('nhan_su')
      .select('email, ten_nhan_su, bo_phan, so_dien_thoai')
      .eq('id', id)
      .maybeSingle()

    const payload: any = {
      updated_at: new Date().toISOString()
    }

    if (updates.ten_nhan_su !== undefined && updates.ten_nhan_su.trim() !== '') {
      payload.ten_nhan_su = updates.ten_nhan_su.trim()
    }
    if (updates.bo_phan !== undefined) payload.bo_phan = updates.bo_phan
    if (updates.chuc_vu !== undefined) payload.chuc_vu = updates.chuc_vu
    if (updates.phu_trach !== undefined) payload.phu_trach = updates.phu_trach
    if (updates.ngay_sinh !== undefined) payload.ngay_sinh = sanitizeDate(updates.ngay_sinh)
    if (updates.so_cccd !== undefined) payload.so_cccd = updates.so_cccd
    if (updates.cap_ngay !== undefined) payload.cap_ngay = sanitizeDate(updates.cap_ngay)
    if (updates.email !== undefined) payload.email = updates.email
    if (updates.so_dien_thoai !== undefined) payload.so_dien_thoai = updates.so_dien_thoai
    if (updates.dia_chi !== undefined) payload.dia_chi = updates.dia_chi

    const { error } = await supabase
      .from('nhan_su')
      .update(payload)
      .eq('id', id)

    if (error) {
      console.error('Error updating nhan_su:', error)
      return { success: false, error: error.message }
    }

    // Automatically sync updated staff info (name, bo_phan, phone, email) to system_users
    await syncSingleNhanSuToSystemUser({
      previousEmail: beforeRow?.email,
      email: updates.email !== undefined ? updates.email : beforeRow?.email,
      ten_nhan_su: updates.ten_nhan_su !== undefined ? updates.ten_nhan_su : beforeRow?.ten_nhan_su,
      bo_phan: updates.bo_phan !== undefined ? updates.bo_phan : beforeRow?.bo_phan,
      so_dien_thoai: updates.so_dien_thoai !== undefined ? updates.so_dien_thoai : beforeRow?.so_dien_thoai,
    })

    invalidateCache('nhan_su')
    return { success: true }
  } catch (error) {
    console.error('Error updating nhan_su:', error)
    return { success: false, error: String(error) }
  }
}

// Delete nhan su
export async function deleteNhanSu(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await supabase
      .from('nhan_su')
      .delete()
      .eq('id', id)

    if (error) {
      console.error('Error deleting nhan_su:', error)
      return { success: false, error: error.message }
    }

    invalidateCache('nhan_su')
    return { success: true }
  } catch (error) {
    console.error('Error deleting nhan_su:', error)
    return { success: false, error: String(error) }
  }
}

// Upsert Nhan Su from Import (Cập nhật mới & Bổ sung)
export async function upsertNhanSuFromImport(
  ns: Partial<NhanSu> & { ten_nhan_su?: string }
): Promise<{ success: boolean; action?: 'created' | 'updated'; error?: string }> {
  try {
    const ma_nhan_su = (ns.ma_nhan_su || '').trim().slice(0, 20)
    const ten_nhan_su = (ns.ten_nhan_su || '').trim()
    const email = (ns.email || '').trim()

    let existingRow: any = null

    if (ma_nhan_su) {
      const { data } = await supabase
        .from('nhan_su')
        .select('*')
        .ilike('ma_nhan_su', ma_nhan_su)
        .limit(1)
      if (data && data.length > 0) existingRow = data[0]
    }

    if (!existingRow && email) {
      const { data } = await supabase
        .from('nhan_su')
        .select('*')
        .ilike('email', email)
        .limit(1)
      if (data && data.length > 0) existingRow = data[0]
    }

    if (!existingRow && ten_nhan_su && !/^NS-\d+$/i.test(ten_nhan_su)) {
      const { data } = await supabase
        .from('nhan_su')
        .select('*')
        .ilike('ten_nhan_su', ten_nhan_su)
        .limit(1)
      if (data && data.length > 0) existingRow = data[0]
    }

    if (existingRow) {
      const payload: any = {
        updated_at: new Date().toISOString()
      }

      // Update name when non-empty and not a pure code
      if (ten_nhan_su && !/^NS-\d+$/i.test(ten_nhan_su)) {
        payload.ten_nhan_su = ten_nhan_su
      }
      if (ns.bo_phan !== undefined && ns.bo_phan.trim() !== '') payload.bo_phan = ns.bo_phan.trim().slice(0, 100)
      if (ns.chuc_vu !== undefined && ns.chuc_vu.trim() !== '') payload.chuc_vu = ns.chuc_vu.trim().slice(0, 100)
      if (ns.phu_trach !== undefined && ns.phu_trach.trim() !== '') payload.phu_trach = ns.phu_trach.trim().slice(0, 255)
      if (ns.ngay_sinh !== undefined && String(ns.ngay_sinh || '').trim() !== '') {
        const parsedDob = sanitizeDate(ns.ngay_sinh)
        if (parsedDob) payload.ngay_sinh = parsedDob
      }
      if (ns.so_cccd !== undefined && ns.so_cccd.trim() !== '') payload.so_cccd = ns.so_cccd.trim().slice(0, 20)
      if (ns.cap_ngay !== undefined && String(ns.cap_ngay || '').trim() !== '') {
        const parsedCap = sanitizeDate(ns.cap_ngay)
        if (parsedCap) payload.cap_ngay = parsedCap
      }
      if (email !== '') payload.email = email
      if (ns.so_dien_thoai !== undefined && ns.so_dien_thoai.trim() !== '') payload.so_dien_thoai = ns.so_dien_thoai.trim()
      if (ns.dia_chi !== undefined && ns.dia_chi.trim() !== '') payload.dia_chi = ns.dia_chi.trim()

      const { error } = await supabase
        .from('nhan_su')
        .update(payload)
        .eq('id', existingRow.id)

      if (error) return { success: false, error: error.message }
      await syncSingleNhanSuToSystemUser({
        previousEmail: existingRow.email,
        email: payload.email || existingRow.email,
        ten_nhan_su: payload.ten_nhan_su || existingRow.ten_nhan_su,
        bo_phan: payload.bo_phan !== undefined ? payload.bo_phan : existingRow.bo_phan,
        so_dien_thoai: payload.so_dien_thoai !== undefined ? payload.so_dien_thoai : existingRow.so_dien_thoai,
      })
      invalidateCache('nhan_su')
      return { success: true, action: 'updated' }
    } else {
      const finalCode = ma_nhan_su || await generateNextMaNhanSu()
      const finalName = (ten_nhan_su && !/^NS-\d+$/i.test(ten_nhan_su)) ? ten_nhan_su : `Nhân viên ${finalCode}`

      const { error } = await supabase
        .from('nhan_su')
        .insert([{
          ma_nhan_su: finalCode,
          ten_nhan_su: finalName,
          bo_phan: (ns.bo_phan || '').trim().slice(0, 100),
          chuc_vu: (ns.chuc_vu || '').trim().slice(0, 100),
          phu_trach: (ns.phu_trach || '').trim().slice(0, 255),
          ngay_sinh: sanitizeDate(ns.ngay_sinh),
          so_cccd: (ns.so_cccd || '').trim().slice(0, 20),
          cap_ngay: sanitizeDate(ns.cap_ngay),
          email: email,
          so_dien_thoai: (ns.so_dien_thoai || '').trim(),
          dia_chi: (ns.dia_chi || '').trim(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }])

      if (error) return { success: false, error: error.message }
      invalidateCache('nhan_su')
      return { success: true, action: 'created' }
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Lỗi upsert nhân sự' }
  }
}

// Replace ALL Nhan Su records from Import (Thay thế toàn bộ)
export async function replaceAllNhanSuFromImport(
  items: Array<Partial<NhanSu> & { ten_nhan_su?: string }>,
  onProgress?: (pct: number) => void
): Promise<{
  success: boolean
  created: number
  errors: number
  errorMessages: string[]
}> {
  const errorMessages: string[] = []
  const usedCodes = new Set<string>()
  let autoSeq = 1

  const nextUniqueCode = (): string => {
    while (true) {
      const candidate = `NS-${String(autoSeq++).padStart(3, '0')}`
      if (!usedCodes.has(candidate.toUpperCase())) {
        usedCodes.add(candidate.toUpperCase())
        return candidate
      }
    }
  }

  // First reserve all explicit codes from the file
  items.forEach((item) => {
    const rawCode = (item.ma_nhan_su || '').trim().slice(0, 20)
    if (rawCode) {
      const m = rawCode.match(/^NS-(\d+)$/i)
      if (m) {
        const n = parseInt(m[1], 10)
        if (n >= autoSeq) autoSeq = n + 1
      }
    }
  })

  const nowIso = new Date().toISOString()
  const preparedRows: any[] = []

  items.forEach((ns, idx) => {
    const rawName = (ns.ten_nhan_su || '').trim()
    const rawCode = (ns.ma_nhan_su || '').trim().slice(0, 20)
    if (!rawName && !rawCode) return

    let finalCode = rawCode
    if (!finalCode || usedCodes.has(finalCode.toUpperCase())) {
      finalCode = nextUniqueCode()
    } else {
      usedCodes.add(finalCode.toUpperCase())
    }

    const finalName = rawName && !/^NS-\d+$/i.test(rawName) ? rawName : `Nhân viên ${finalCode}`

    preparedRows.push({
      ma_nhan_su: finalCode,
      ten_nhan_su: finalName,
      bo_phan: (ns.bo_phan || '').trim().slice(0, 100),
      chuc_vu: (ns.chuc_vu || '').trim().slice(0, 100),
      phu_trach: (ns.phu_trach || '').trim().slice(0, 255),
      ngay_sinh: sanitizeDate(ns.ngay_sinh),
      so_cccd: (ns.so_cccd || '').trim().slice(0, 20),
      cap_ngay: sanitizeDate(ns.cap_ngay),
      email: (ns.email || '').trim(),
      so_dien_thoai: (ns.so_dien_thoai || '').trim(),
      dia_chi: (ns.dia_chi || '').trim(),
      created_at: new Date(Date.now() + idx).toISOString(),
      updated_at: nowIso,
    })
  })

  if (preparedRows.length === 0) {
    return {
      success: false,
      created: 0,
      errors: 1,
      errorMessages: ['Không có dòng nhân sự hợp lệ nào để thay thế.'],
    }
  }

  onProgress?.(15)

  // Delete all existing nhan_su rows
  const { error: deleteError } = await supabase
    .from('nhan_su')
    .delete()
    .not('id', 'is', null)

  if (deleteError) {
    return {
      success: false,
      created: 0,
      errors: preparedRows.length,
      errorMessages: [`Không thể xóa dữ liệu nhân sự cũ: ${deleteError.message}`],
    }
  }

  onProgress?.(35)

  // Insert in chunks of 50 with row-by-row fallback on chunk error
  let created = 0
  let errors = 0
  const CHUNK_SIZE = 50

  for (let start = 0; start < preparedRows.length; start += CHUNK_SIZE) {
    const chunk = preparedRows.slice(start, start + CHUNK_SIZE)
    const { error: chunkErr } = await supabase.from('nhan_su').insert(chunk)

    if (!chunkErr) {
      created += chunk.length
    } else {
      // Fallback row-by-row to salvage valid rows and pinpoint exact failures
      for (const row of chunk) {
        const { error: rowErr } = await supabase.from('nhan_su').insert([row])
        if (rowErr) {
          errors++
          if (errorMessages.length < 5) {
            errorMessages.push(`${row.ma_nhan_su} (${row.ten_nhan_su}): ${rowErr.message}`)
          }
        } else {
          created++
        }
      }
    }

    const done = Math.min(preparedRows.length, start + CHUNK_SIZE)
    onProgress?.(35 + Math.round((done / preparedRows.length) * 65))
  }

  invalidateCache('nhan_su')
  await syncAllSystemUsersFromNhanSu()
  return {
    success: created > 0,
    created,
    errors,
    errorMessages,
  }
}
