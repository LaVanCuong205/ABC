// Dùng chung cho trình duyệt (ký) và máy chủ kho file (kiểm tra chữ ký).
export const VAULT_PATH = '/__vault'
export const VAULT_SIGNATURE_TTL_MS = 10 * 60 * 1000

const PURPOSES = {
  read: 'Yeu cau truy cap noi dung goc',
  preview: 'Cap nhat ban xem truoc cong khai',
}

/**
 * Thông điệp ví phải ký để chứng minh quyền với một tác phẩm.
 * - `read`: người thuê / chủ sở hữu tải nội dung gốc.
 * - `preview`: chủ sở hữu đăng bản xem trước công khai (tác phẩm được xác định theo mã băm).
 */
export function vaultMessage({ tokenId, hash, ts, purpose = 'read' }) {
  return [
    `Nexus Copyright - ${PURPOSES[purpose]}`,
    `Tac pham: ${purpose === 'preview' ? 'theo ma bam' : `#${tokenId}`}`,
    `SHA-256: ${hash}`,
    `Thoi diem: ${ts}`,
  ].join('\n')
}

// Bản xem trước công khai: chỉ nhận các định dạng trình duyệt hiển thị được mà không chạy mã
export const PREVIEW_TYPES = {
  image: ['image/jpeg', 'image/png', 'image/webp'],
  audio: ['audio/wav', 'audio/mpeg', 'audio/webm', 'audio/ogg'],
  video: ['video/webm', 'video/mp4'],
  text: ['text/plain'],
}
export const PREVIEW_FORMATS = ['text', 'markdown', 'code']
export const MAX_PREVIEW_BYTES = 12 * 1024 * 1024
export const MAX_POSTER_BYTES = 1024 * 1024
