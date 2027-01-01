import { ethers } from 'ethers'

export const lower = (address) => (address || '').toLowerCase()
export const sameAddress = (a, b) => Boolean(a && b) && lower(a) === lower(b)

export const shortAddress = (address, head = 6, tail = 4) =>
  address ? `${address.slice(0, head)}…${address.slice(-tail)}` : ''

export const shortHash = (hash, head = 10, tail = 8) =>
  hash && hash.length > head + tail + 1 ? `${hash.slice(0, head)}…${hash.slice(-tail)}` : hash || ''

/** Hiển thị số ETH gọn: bỏ số 0 thừa, tối đa `digits` chữ số thập phân. */
export function formatEth(wei, digits = 4) {
  if (wei === undefined || wei === null) return '0'
  const value = Number(ethers.formatEther(wei))
  if (value === 0) return '0'
  if (Math.abs(value) < 10 ** -digits) return `<${(10 ** -digits).toFixed(digits)}`
  return value.toLocaleString('vi-VN', { maximumFractionDigits: digits })
}

/** Số ETH dạng thuần (dấu chấm thập phân) để điền sẵn vào ô nhập. */
export const ethPlain = (wei) => ethers.formatEther(wei ?? 0n).replace(/\.0$/, '')

/** Chuyển chuỗi người dùng nhập ("0,5" hoặc "0.5") thành wei; trả về null nếu không hợp lệ. */
export function parseEthInput(text) {
  const normalized = String(text ?? '').trim().replace(',', '.')
  if (!/^\d*\.?\d+$/.test(normalized)) return null
  try {
    return ethers.parseEther(normalized)
  } catch {
    return null
  }
}

const dateTimeFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
})
const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })

export const formatDateTime = (seconds) => (seconds ? dateTimeFormat.format(new Date(Number(seconds) * 1000)) : '—')
export const formatDate = (seconds) => (seconds ? dateFormat.format(new Date(Number(seconds) * 1000)) : '—')

export function timeAgo(seconds, nowMs = Date.now()) {
  const diff = Math.max(0, Math.floor(nowMs / 1000 - Number(seconds)))
  if (diff < 60) return 'vừa xong'
  if (diff < 3600) return `${Math.floor(diff / 60)} phút trước`
  if (diff < 86400) return `${Math.floor(diff / 3600)} giờ trước`
  if (diff < 30 * 86400) return `${Math.floor(diff / 86400)} ngày trước`
  return formatDate(seconds)
}

/** Thời gian còn lại dạng "2 ngày 3 giờ" / "04:12". */
export function formatRemaining(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds))
  const days = Math.floor(s / 86400)
  const hours = Math.floor((s % 86400) / 3600)
  const minutes = Math.floor((s % 3600) / 60)
  const seconds = s % 60
  if (days > 0) return `${days} ngày ${hours} giờ`
  if (hours > 0) return `${hours} giờ ${minutes} phút`
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function ipfsGatewayUrl(uri) {
  if (!uri) return ''
  if (/^https?:\/\//i.test(uri)) return uri
  const cid = uri.startsWith('ipfs://') ? uri.slice(7) : uri
  return /^[a-zA-Z0-9]+(\/.*)?$/.test(cid) ? `https://ipfs.io/ipfs/${cid}` : ''
}

/** Chỉ cho phép liên kết http(s) do người dùng khai báo (hồ sơ tác giả). */
export const safeExternalUrl = (url) => (/^https?:\/\/[^\s]+$/i.test(url || '') ? url : '')

export const bpsToPercent = (bps) => Number(bps) / 100

export function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function downloadCsv(fileName, header, rows) {
  const escape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
  const lines = [header, ...rows].map((row) => row.map(escape).join(','))
  // BOM để Excel đọc đúng tiếng Việt
  downloadBlob(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }), fileName)
}

export const escapeHtml = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
