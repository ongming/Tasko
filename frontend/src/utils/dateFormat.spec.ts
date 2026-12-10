import { describe, it, expect } from 'vitest'
import {
  formatLocalDateKey,
  toDateKey,
  toDateInputValue,
  dateKeyToDayIndex,
  dayIndexToDateKey,
  addDaysToDateKey,
  diffDateKeys,
  getRemainingDaysUntil,
  isDateKeyOverdue,
  isDateKeyToday,
  dateInputToIso,
  formatShortDayMonth,
} from './dateFormat'

describe('dateFormat - Unified Date & Timezone Helpers', () => {
  it('giữ nguyên ngày lịch cho chuỗi YYYY-MM-DD và UTC midnight ISO mà không lệch múi giờ', () => {
    expect(toDateKey('2026-12-10')).toBe('2026-12-10')
    expect(toDateKey('2026-12-10T00:00:00.000Z')).toBe('2026-12-10')
    expect(toDateKey('2026-12-10T00:00:00Z')).toBe('2026-12-10')
    expect(toDateInputValue('2026-12-10T00:00:00.000Z')).toBe('2026-12-10')
    expect(toDateInputValue(null)).toBe('')
    expect(toDateKey('2026-02-30')).toBeNull()
  })

  it('formatLocalDateKey trả đúng ngày theo giờ địa phương kể cả khung 00:30 sáng', () => {
    const earlyMorning = new Date(2026, 11, 10, 0, 30, 0) // 10/12/2026 00:30 local
    expect(formatLocalDateKey(earlyMorning)).toBe('2026-12-10')
  })

  it('cộng/trừ ngày và tính khoảng cách lịch chính xác qua ranh giới tháng và năm nhuận', () => {
    expect(addDaysToDateKey('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDaysToDateKey('2024-02-28', 2)).toBe('2024-03-01')
    expect(diffDateKeys('2026-12-10', '2026-12-15')).toBe(5)
    expect(diffDateKeys('2026-12-15', '2026-12-10')).toBe(-5)
    expect(dayIndexToDateKey(dateKeyToDayIndex('2026-12-10'))).toBe('2026-12-10')
  })

  it('kiểm tra quá hạn, hôm nay và số ngày còn lại theo ngày lịch chuẩn', () => {
    const fakeNow = new Date(2026, 11, 10, 1, 15, 0) // 10/12/2026 01:15 local
    expect(isDateKeyOverdue('2026-12-09T00:00:00.000Z', fakeNow)).toBe(true)
    expect(isDateKeyOverdue('2026-12-10T00:00:00.000Z', fakeNow)).toBe(false)
    expect(isDateKeyToday('2026-12-10T00:00:00.000Z', fakeNow)).toBe(true)
    expect(isDateKeyToday('2026-12-11T00:00:00.000Z', fakeNow)).toBe(false)

    expect(getRemainingDaysUntil('2026-12-10T00:00:00.000Z', fakeNow)).toBe(0)
    expect(getRemainingDaysUntil('2026-12-13T00:00:00.000Z', fakeNow)).toBe(3)
    expect(getRemainingDaysUntil('2026-12-08T00:00:00.000Z', fakeNow)).toBe(-2)
  })

  it('chuyển date input sang ISO chuẩn UTC midnight và định dạng DD/MM', () => {
    expect(dateInputToIso('2026-12-10')).toBe('2026-12-10T00:00:00.000Z')
    expect(dateInputToIso('')).toBeUndefined()
    expect(formatShortDayMonth('2026-12-05T00:00:00.000Z')).toBe('05/12')
  })
})
