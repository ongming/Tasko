const MS_PER_DAY = 24 * 60 * 60 * 1000
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
const UTC_MIDNIGHT_REGEX = /^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.\d+)?(?:Z|[+-]00:00)$/

function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const check = new Date(Date.UTC(year, month - 1, day))
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  )
}

/**
 * Định dạng đối tượng Date theo múi giờ địa phương thành chuỗi "YYYY-MM-DD".
 * Tránh dùng toISOString() vì bị dịch lùi sang múi giờ UTC (lệch 1 ngày ở UTC+7).
 */
export function formatLocalDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/**
 * Chuẩn hóa chuỗi ngày (YYYY-MM-DD hoặc ISO) hoặc Date về chuỗi lịch "YYYY-MM-DD".
 * - Chuỗi date-only ("2026-12-10") và UTC midnight ("2026-12-10T00:00:00.000Z") giữ nguyên đúng ngày lịch,
 *   tránh lệch ngày khi đổi múi giờ.
 * - Chuỗi timestamp có giờ thực tế (như completedAt/updatedAt) chuyển sang ngày theo múi giờ địa phương.
 */
export function toDateKey(input?: string | Date | null): string | null {
  if (!input) return null

  if (typeof input === 'string') {
    const trimmed = input.trim()
    if (!trimmed) return null

    const dateOnlyMatch = DATE_ONLY_REGEX.exec(trimmed)
    if (dateOnlyMatch) {
      const y = Number(dateOnlyMatch[1])
      const m = Number(dateOnlyMatch[2])
      const d = Number(dateOnlyMatch[3])
      return isValidYmd(y, m, d) ? `${dateOnlyMatch[1]}-${dateOnlyMatch[2]}-${dateOnlyMatch[3]}` : null
    }

    const utcMidnightMatch = UTC_MIDNIGHT_REGEX.exec(trimmed)
    if (utcMidnightMatch) {
      const y = Number(utcMidnightMatch[1])
      const m = Number(utcMidnightMatch[2])
      const d = Number(utcMidnightMatch[3])
      return isValidYmd(y, m, d)
        ? `${utcMidnightMatch[1]}-${utcMidnightMatch[2]}-${utcMidnightMatch[3]}`
        : null
    }

    const parsed = new Date(trimmed)
    if (Number.isNaN(parsed.getTime())) return null
    return formatLocalDateKey(parsed)
  }

  if (Number.isNaN(input.getTime())) return null
  return formatLocalDateKey(input)
}

/**
 * Chuyển đổi giá trị ngày sang chuỗi "YYYY-MM-DD" cho `<input type="date" />`.
 */
export function toDateInputValue(input?: string | Date | null): string {
  return toDateKey(input) ?? ''
}

/**
 * Trả về ngày hôm nay theo múi giờ địa phương dạng "YYYY-MM-DD".
 */
export function getTodayDateKey(now: Date = new Date()): string {
  return formatLocalDateKey(now)
}

/**
 * Chuyển chuỗi "YYYY-MM-DD" hoặc Date thành chỉ số ngày UTC nguyên (tránh sai lệch DST).
 */
export function dateKeyToDayIndex(input: string | Date): number {
  const key = toDateKey(input)
  if (!key) return 0
  const [y, m, d] = key.split('-').map(Number)
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY)
}

/**
 * Chuyển chỉ số ngày UTC nguyên về chuỗi "YYYY-MM-DD".
 */
export function dayIndexToDateKey(dayIndex: number): string {
  const dt = new Date(dayIndex * MS_PER_DAY)
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Cộng/trừ số ngày nguyên vào một ngày bất kỳ và trả về chuỗi "YYYY-MM-DD".
 */
export function addDaysToDateKey(input: string | Date, deltaDays: number): string {
  return dayIndexToDateKey(dateKeyToDayIndex(input) + Math.round(deltaDays))
}

/**
 * Tính số ngày lịch chênh lệch (toKey - fromKey).
 */
export function diffDateKeys(fromKey: string, toKey: string): number {
  return dateKeyToDayIndex(toKey) - dateKeyToDayIndex(fromKey)
}

/**
 * Tính số ngày còn lại từ hôm nay đến ngày đích (0 = hôm nay, < 0 = đã quá hạn).
 */
export function getRemainingDaysUntil(
  dueDate?: string | Date | null,
  now: Date = new Date(),
): number | null {
  const dueKey = toDateKey(dueDate)
  if (!dueKey) return null
  return diffDateKeys(getTodayDateKey(now), dueKey)
}

/**
 * Kiểm tra một ngày đích đã quá hạn so với hôm nay (theo lịch địa phương) hay chưa.
 */
export function isDateKeyOverdue(
  dueDate?: string | Date | null,
  now: Date = new Date(),
): boolean {
  const dueKey = toDateKey(dueDate)
  if (!dueKey) return false
  return dueKey < getTodayDateKey(now)
}

/**
 * Kiểm tra một ngày đích có trùng với hôm nay (theo lịch địa phương) hay không.
 */
export function isDateKeyToday(
  dueDate?: string | Date | null,
  now: Date = new Date(),
): boolean {
  const dueKey = toDateKey(dueDate)
  if (!dueKey) return false
  return dueKey === getTodayDateKey(now)
}

/**
 * Chuyển chuỗi ngày "YYYY-MM-DD" từ input sang ISO UTC 00:00:00.000Z chuẩn để gửi Backend.
 */
export function dateInputToIso(dateKey?: string | null): string | undefined {
  const normalized = toDateKey(dateKey)
  return normalized ? `${normalized}T00:00:00.000Z` : undefined
}

/**
 * Định dạng chuỗi ngày "YYYY-MM-DD" / ISO thành "DD/MM" để hiển thị ngắn gọn trên UI.
 */
export function formatShortDayMonth(input?: string | Date | null): string | null {
  const key = toDateKey(input)
  if (!key) return null
  const [, month, day] = key.split('-')
  return `${day}/${month}`
}
