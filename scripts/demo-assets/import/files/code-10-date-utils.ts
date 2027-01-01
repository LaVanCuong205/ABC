const DAY_MS = 24 * 60 * 60 * 1000

/** Định dạng ngày kiểu Việt Nam: 05/03/2026. */
export function formatDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`
}

/** Khoảng cách thời gian dạng lời: "vừa xong", "5 phút trước", "3 ngày trước". */
export function timeAgo(date: Date, now: Date = new Date()): string {
  const seconds = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 1000))
  if (seconds < 60) return 'vừa xong'
  if (seconds < 3600) return `${Math.floor(seconds / 60)} phút trước`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} giờ trước`
  if (seconds < 30 * 86400) return `${Math.floor(seconds / 86400)} ngày trước`
  return formatDate(date)
}

/** Số ngày trọn vẹn giữa hai mốc, không phụ thuộc giờ trong ngày. */
export function daysBetween(from: Date, to: Date): number {
  const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())
  const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate())
  return Math.round((end - start) / DAY_MS)
}

/** Cộng thêm số ngày làm việc, bỏ qua thứ Bảy và Chủ nhật. */
export function addBusinessDays(date: Date, days: number): Date {
  const result = new Date(date)
  let remaining = days
  while (remaining > 0) {
    result.setDate(result.getDate() + 1)
    const weekday = result.getDay()
    if (weekday !== 0 && weekday !== 6) remaining--
  }
  return result
}
