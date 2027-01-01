import { VAULT_PATH, vaultMessage } from './vaultMessage.js'

export async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export const isSha256Hex = (text) => /^[a-f0-9]{64}$/.test(text || '')

const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567'

/**
 * CIDv1 của nội dung dạng một khối thô (codec raw 0x55, multihash sha2-256).
 * Đây là đúng CID mà IPFS sinh ra cho file nhỏ khi thêm với `--raw-leaves`,
 * nên tác giả có thể ghim file lên IPFS sau và CID vẫn khớp.
 */
export function cidFromSha256(hashHex) {
  const bytes = [0x01, 0x55, 0x12, 0x20]
  for (let i = 0; i < hashHex.length; i += 2) bytes.push(parseInt(hashHex.slice(i, i + 2), 16))
  let bits = 0
  let value = 0
  let out = 'b'
  for (const byte of bytes) {
    value = ((value << 8) | byte) & 0xffff
    bits += 8
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31]
  return out
}

export function isTextPreviewable(mimeType, fileName) {
  if (mimeType?.startsWith('text/')) return true
  if (mimeType === 'application/json' || mimeType === 'application/javascript') return true
  return /\.(txt|md|json|csv|js|jsx|ts|tsx|sol|html|css|xml|yaml|yml|log)$/i.test(fileName || '')
}

// ---------------------------------------------------------------------------
// Bản lưu cục bộ trong trình duyệt của tác giả (IndexedDB)
// ---------------------------------------------------------------------------
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB không khả dụng'))
    const request = indexedDB.open('nexus_copyright_files', 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('files')) {
        request.result.createObjectStore('files', { keyPath: 'hash' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function idbPut(record) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    tx.objectStore('files').put(record)
    tx.oncomplete = () => { db.close(); resolve() }
    tx.onerror = () => { db.close(); reject(tx.error) }
  })
}

async function idbGet(hash) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = db.transaction('files', 'readonly').objectStore('files').get(hash)
    request.onsuccess = () => { db.close(); resolve(request.result || null) }
    request.onerror = () => { db.close(); reject(request.error) }
  })
}

/** Lưu file gốc sau khi đăng ký: bản cục bộ + kho file của máy chủ. Trả về nơi đã lưu được. */
export async function storeOriginalFile(hash, file, buffer) {
  const type = file.type || 'application/octet-stream'
  const result = { local: false, vault: false }
  try {
    await idbPut({ hash, name: file.name, type, size: file.size, buffer })
    result.local = true
  } catch (err) {
    console.warn('Không lưu được vào IndexedDB:', err)
  }
  try {
    const response = await fetch(`${VAULT_PATH}/${hash}`, {
      method: 'POST',
      headers: { 'x-file-name': encodeURIComponent(file.name), 'x-file-type': type },
      body: buffer,
    })
    result.vault = response.ok
  } catch (err) {
    console.warn('Không lưu được lên kho file:', err)
  }
  return result
}

// Chữ ký truy cập còn hạn được giữ trong bộ nhớ để không bắt người dùng ký lại liên tục
const signatureCache = new Map()
const SIGNATURE_REUSE_MS = 8 * 60 * 1000

/**
 * Tải file gốc của một tác phẩm.
 * - Bản cục bộ (nếu chính trình duyệt này đã đăng ký) không cần ký.
 * - Kho máy chủ yêu cầu chữ ký ví và kiểm tra quyền thuê / sở hữu trên blockchain.
 * @returns {Promise<{name,type,size,buffer,source}|null>} null nếu kho chưa có bản lưu
 */
export async function loadOriginalFile({ work, account, signMessage, preferLocal }) {
  const hash = work.contentHash
  if (preferLocal) {
    try {
      const record = await idbGet(hash)
      if (record?.buffer) return { ...record, source: 'local' }
    } catch { /* thử kho máy chủ */ }
  }

  const cacheKey = `${account.toLowerCase()}:${work.id}:${hash}`
  let cached = signatureCache.get(cacheKey)
  if (!cached || Date.now() - cached.ts > SIGNATURE_REUSE_MS) {
    const ts = Date.now()
    const sig = await signMessage(vaultMessage({ tokenId: work.id, hash, ts }))
    cached = { ts, sig }
    signatureCache.set(cacheKey, cached)
  }

  const query = new URLSearchParams({ tokenId: String(work.id), ts: String(cached.ts), sig: cached.sig })
  const response = await fetch(`${VAULT_PATH}/${hash}?${query}`)
  if (response.status === 404) return null
  if (!response.ok) {
    signatureCache.delete(cacheKey)
    throw new Error((await response.text()) || 'Không tải được file từ kho')
  }
  // Máy chủ không phải kho file (ví dụ bản build tĩnh) sẽ trả về trang HTML
  if (!response.headers.get('x-file-name')) return null

  const buffer = await response.arrayBuffer()
  return {
    name: decodeURIComponent(response.headers.get('x-file-name')),
    type: response.headers.get('x-file-type') || 'application/octet-stream',
    size: buffer.byteLength,
    buffer,
    source: 'vault',
  }
}
