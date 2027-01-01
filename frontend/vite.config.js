import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { Buffer } from 'node:buffer'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { ethers } from 'ethers'
import {
  MAX_POSTER_BYTES, MAX_PREVIEW_BYTES, PREVIEW_FORMATS, PREVIEW_TYPES, VAULT_PATH, VAULT_SIGNATURE_TTL_MS, vaultMessage,
} from './src/lib/vaultMessage.js'

const ROOT = process.cwd()
const STORAGE_DIR = path.resolve(ROOT, '.sha_storage')
const CONTRACTS_DIR = path.resolve(ROOT, 'src', 'contracts')
const DEMO_IMPORT_DIR = path.resolve(ROOT, '..', 'scripts', 'demo-assets', 'import')
const SHA256_REGEX = /^[a-f0-9]{64}$/
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024

const env = loadEnv('', ROOT, 'VITE_')
const CHAIN_ID = env.VITE_CHAIN_ID || '31337'
const RPC_URL = env.VITE_RPC_URL || 'http://127.0.0.1:8545'

function send(res, status, body, headers = {}) {
  res.statusCode = status
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  res.end(body)
}

/** Hợp đồng chính, đọc lại địa chỉ ở mỗi yêu cầu để luôn khớp với lần deploy mới nhất. */
function loadManager() {
  const deployments = JSON.parse(fs.readFileSync(path.join(CONTRACTS_DIR, 'deployments.json'), 'utf8'))
  const address = deployments[CHAIN_ID]?.manager
  if (!address) throw new Error('Chưa có địa chỉ hợp đồng')
  const { abi } = JSON.parse(fs.readFileSync(path.join(CONTRACTS_DIR, 'CopyrightManager.json'), 'utf8'))
  const provider = new ethers.JsonRpcProvider(RPC_URL, Number(CHAIN_ID), { staticNetwork: true })
  return new ethers.Contract(address, abi, provider)
}

/**
 * Kho file gốc có kiểm soát truy cập (token-gating).
 * Mã băm SHA-256 là công khai trên blockchain nên KHÔNG thể dùng làm "mật khẩu" tải file.
 * Người tải phải ký một thông điệp bằng ví; máy chủ khôi phục địa chỉ từ chữ ký rồi hỏi
 * hợp đồng `checkAccess` xem ví đó có đang thuê / sở hữu tác phẩm hay không.
 */
async function authorizeDownload(hash, query) {
  const tokenId = query.get('tokenId')
  const ts = Number(query.get('ts'))
  const signature = query.get('sig')
  if (!/^\d+$/.test(tokenId || '') || !Number.isFinite(ts) || !signature) {
    return { status: 401, message: 'Thiếu chữ ký truy cập' }
  }
  if (Math.abs(Date.now() - ts) > VAULT_SIGNATURE_TTL_MS) {
    return { status: 401, message: 'Chữ ký đã hết hạn' }
  }

  let signer
  try {
    signer = ethers.verifyMessage(vaultMessage({ tokenId, hash, ts }), signature)
  } catch {
    return { status: 401, message: 'Chữ ký không hợp lệ' }
  }

  const manager = loadManager()
  const work = await manager.works(tokenId)
  if (work.contentHash !== hash) {
    return { status: 403, message: 'Mã băm không thuộc tác phẩm này' }
  }
  const [[hasAccess], admin] = await Promise.all([manager.checkAccess(tokenId, signer), manager.admin()])
  // Admin được xem nội dung để xét duyệt tranh chấp bản quyền
  if (!hasAccess && signer.toLowerCase() !== admin.toLowerCase()) {
    return { status: 403, message: 'Ví này chưa thuê hoặc không sở hữu tác phẩm' }
  }
  return { status: 200 }
}

/** Chỉ chủ sở hữu NFT (theo chữ ký ví) mới được đăng bản xem trước công khai của tác phẩm. */
async function authorizeOwner(hash, query, { allowAdmin = false } = {}) {
  const ts = Number(query.get('ts'))
  const signature = query.get('sig')
  if (!Number.isFinite(ts) || !signature) return { status: 401, message: 'Thiếu chữ ký của chủ sở hữu' }
  if (Math.abs(Date.now() - ts) > VAULT_SIGNATURE_TTL_MS) return { status: 401, message: 'Chữ ký đã hết hạn' }

  let signer
  try {
    signer = ethers.verifyMessage(vaultMessage({ hash, ts, purpose: 'preview' }), signature)
  } catch {
    return { status: 401, message: 'Chữ ký không hợp lệ' }
  }

  const manager = loadManager()
  const [found, tokenId] = await manager.verifyByHash(hash)
  if (!found) return { status: 404, message: 'Mã băm này chưa được đăng ký bản quyền' }
  const [owner, admin] = await Promise.all([manager.ownerOf(tokenId), manager.admin()])
  const isOwner = owner.toLowerCase() === signer.toLowerCase()
  const isAdmin = allowAdmin && admin.toLowerCase() === signer.toLowerCase()
  if (!isOwner && !isAdmin) {
    return { status: 403, message: allowAdmin ? 'Chỉ chủ sở hữu hoặc Admin mới được gỡ bản xem trước' : 'Chỉ chủ sở hữu mới được đăng bản xem trước' }
  }
  return { status: 200 }
}

function readMeta(hash) {
  try {
    return JSON.parse(fs.readFileSync(path.join(STORAGE_DIR, `${hash}.meta.json`), 'utf8'))
  } catch {
    return null
  }
}

const writeMeta = (hash, meta) => fs.writeFileSync(path.join(STORAGE_DIR, `${hash}.meta.json`), JSON.stringify(meta))

/** Đọc toàn bộ thân yêu cầu, trả về null (và tự phản hồi 413) nếu vượt giới hạn. */
function readBody(req, res, limit, tooLargeMessage) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let received = 0
    let aborted = false
    req.on('data', (chunk) => {
      if (aborted) return
      received += chunk.length
      if (received > limit) {
        aborted = true
        send(res, 413, tooLargeMessage)
        req.destroy()
        resolve(null)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => { if (!aborted) resolve(Buffer.concat(chunks)) })
    req.on('error', reject)
  })
}

/** Thông tin công khai của một bản xem trước, đã lọc theo danh sách định dạng cho phép. */
function publicPreview(meta) {
  const preview = meta?.preview
  if (!preview || !PREVIEW_TYPES[preview.kind]?.includes(preview.type)) return null
  return {
    kind: preview.kind,
    type: preview.type,
    note: typeof preview.note === 'string' ? preview.note.slice(0, 160) : '',
    format: PREVIEW_FORMATS.includes(preview.format) ? preview.format : 'text',
    poster: Boolean(preview.poster),
    size: Number(preview.size) || 0,
  }
}

/** Danh mục bản xem trước của mọi tác phẩm có trong kho: { [hash]: { kind, type, note, format, poster } } */
function previewIndex() {
  const index = {}
  if (!fs.existsSync(STORAGE_DIR)) return index
  for (const name of fs.readdirSync(STORAGE_DIR)) {
    if (!name.endsWith('.meta.json')) continue
    const hash = name.slice(0, -'.meta.json'.length)
    const preview = SHA256_REGEX.test(hash) ? publicPreview(readMeta(hash)) : null
    if (preview && fs.existsSync(path.join(STORAGE_DIR, `${hash}.preview`))) index[hash] = preview
  }
  return index
}

/** Thống kê kho cho trang quản trị: dung lượng và loại file của từng mã băm (không lộ tên hay nội dung file). */
function vaultStats() {
  const stats = {}
  if (!fs.existsSync(STORAGE_DIR)) return stats
  for (const name of fs.readdirSync(STORAGE_DIR)) {
    if (!name.endsWith('.meta.json')) continue
    const hash = name.slice(0, -'.meta.json'.length)
    if (!SHA256_REGEX.test(hash) || !fs.existsSync(path.join(STORAGE_DIR, hash))) continue
    const meta = readMeta(hash)
    const preview = publicPreview(meta)
    stats[hash] = {
      size: Number(meta?.size) || 0,
      type: typeof meta?.type === 'string' ? meta.type : 'application/octet-stream',
      preview: preview ? { kind: preview.kind, size: preview.size } : null,
    }
  }
  return stats
}

/**
 * Bản xem trước công khai: ai cũng tải được (không cần ví), nhưng chỉ là bản rút gọn do tác giả
 * chủ động công bố (ảnh thu nhỏ có watermark, vài giây đầu của nhạc / video, một đoạn trích văn bản).
 */
function handlePreview(req, res, url, hash, part) {
  const isPoster = part === 'poster'
  const target = path.join(STORAGE_DIR, `${hash}.${part}`)

  if (req.method === 'GET') {
    const preview = publicPreview(readMeta(hash))
    if (!preview || (isPoster && !preview.poster) || !fs.existsSync(target)) return send(res, 404, 'Chưa có bản xem trước')
    const type = isPoster ? 'image/jpeg' : preview.type
    const data = fs.readFileSync(target)
    const headers = {
      'Content-Type': type === 'text/plain' ? 'text/plain; charset=utf-8' : type,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=60',
      'Accept-Ranges': 'bytes',
    }
    // Trình phát nhạc / video của trình duyệt tua bằng yêu cầu Range
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]))
      const end = range[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1
      if (start > end || start >= data.length) return send(res, 416, '', { 'Content-Range': `bytes */${data.length}` })
      return send(res, 206, data.subarray(start, end + 1), { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}` })
    }
    return send(res, 200, data, headers)
  }

  if (req.method === 'POST') {
    const work = async () => {
      const auth = await authorizeOwner(hash, url.searchParams)
      if (auth.status !== 200) return send(res, auth.status, auth.message)
      const meta = readMeta(hash)
      if (!meta) return send(res, 409, 'Kho chưa có file gốc của tác phẩm này')

      const limit = isPoster ? MAX_POSTER_BYTES : MAX_PREVIEW_BYTES
      const buffer = await readBody(req, res, limit, 'Bản xem trước quá lớn')
      if (!buffer) return undefined
      if (buffer.length === 0) return send(res, 400, 'Bản xem trước rỗng')

      if (isPoster) {
        if (!meta.preview) return send(res, 409, 'Hãy đăng bản xem trước trước khi đăng ảnh bìa')
        fs.writeFileSync(target, buffer)
        writeMeta(hash, { ...meta, preview: { ...meta.preview, poster: true } })
        return send(res, 200, JSON.stringify({ ok: true }), { 'Content-Type': 'application/json' })
      }

      let info
      try {
        info = JSON.parse(decodeURIComponent(String(req.headers['x-preview-info'] || '')))
      } catch {
        return send(res, 400, 'Thiếu thông tin bản xem trước')
      }
      const type = String(req.headers['x-preview-type'] || '')
      if (!PREVIEW_TYPES[info?.kind]?.includes(type)) return send(res, 415, 'Định dạng bản xem trước không được hỗ trợ')

      fs.writeFileSync(target, buffer)
      fs.rmSync(path.join(STORAGE_DIR, `${hash}.poster`), { force: true })
      writeMeta(hash, {
        ...meta,
        preview: {
          kind: info.kind,
          type,
          size: buffer.length,
          note: typeof info.note === 'string' ? info.note.slice(0, 160) : '',
          format: PREVIEW_FORMATS.includes(info.format) ? info.format : 'text',
          poster: false,
        },
      })
      return send(res, 200, JSON.stringify({ ok: true, size: buffer.length }), { 'Content-Type': 'application/json' })
    }
    work().catch((err) => {
      if (!res.writableEnded) send(res, 502, `Không kiểm tra được quyền trên blockchain: ${err?.shortMessage || err?.message || err}`)
    })
    return undefined
  }

  // Gỡ bản xem trước: chủ sở hữu tự gỡ, hoặc Admin gỡ khi bản xem trước vi phạm
  if (req.method === 'DELETE' && !isPoster) {
    authorizeOwner(hash, url.searchParams, { allowAdmin: true })
      .then((auth) => {
        if (auth.status !== 200) return send(res, auth.status, auth.message)
        const meta = readMeta(hash)
        fs.rmSync(target, { force: true })
        fs.rmSync(path.join(STORAGE_DIR, `${hash}.poster`), { force: true })
        if (meta?.preview) {
          const rest = { ...meta }
          delete rest.preview
          writeMeta(hash, rest)
        }
        return send(res, 200, JSON.stringify({ ok: true }), { 'Content-Type': 'application/json' })
      })
      .catch((err) => send(res, 502, `Không kiểm tra được quyền trên blockchain: ${err?.shortMessage || err?.message || err}`))
    return undefined
  }

  return send(res, 405, 'Phương thức không được hỗ trợ')
}

function registerVaultMiddleware(middlewares) {
  middlewares.use(VAULT_PATH, (req, res, next) => {
    const url = new URL(req.url || '/', 'http://localhost')
    const [first = '', part = ''] = url.pathname.replace(/^\/+|\/+$/g, '').toLowerCase().split('/')

    if (first === 'index' && !part && req.method === 'GET') {
      return send(res, 200, JSON.stringify(previewIndex()), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    }

    if (first === 'stats' && !part && req.method === 'GET') {
      return send(res, 200, JSON.stringify(vaultStats()), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    }

    const hash = first
    if (!SHA256_REGEX.test(hash)) return send(res, 400, 'Mã băm SHA-256 không hợp lệ')
    if (part === 'preview' || part === 'poster') return handlePreview(req, res, url, hash, part)
    if (part) return send(res, 404, 'Không tìm thấy')

    const filePath = path.join(STORAGE_DIR, hash)
    const metaPath = path.join(STORAGE_DIR, `${hash}.meta.json`)

    if (req.method === 'POST') {
      readBody(req, res, MAX_UPLOAD_BYTES, 'File vượt quá 100MB')
        .then((buffer) => {
          if (!buffer) return
          // Kho định danh theo nội dung: chỉ nhận file có SHA-256 đúng bằng tên lưu
          if (crypto.createHash('sha256').update(buffer).digest('hex') !== hash) {
            return send(res, 400, 'Nội dung không khớp mã băm SHA-256')
          }
          const rawName = req.headers['x-file-name']
          const name = typeof rawName === 'string' && rawName ? decodeURIComponent(rawName) : `${hash}.bin`
          const type = typeof req.headers['x-file-type'] === 'string' && req.headers['x-file-type']
            ? req.headers['x-file-type']
            : 'application/octet-stream'

          fs.mkdirSync(STORAGE_DIR, { recursive: true })
          const previous = readMeta(hash)
          fs.writeFileSync(filePath, buffer)
          // Giữ lại bản xem trước đã đăng nếu file gốc được tải lên lại
          writeMeta(hash, { name, type, size: buffer.length, ...(previous?.preview ? { preview: previous.preview } : {}) })
          send(res, 200, JSON.stringify({ ok: true, hash, size: buffer.length }), { 'Content-Type': 'application/json' })
        })
        .catch((err) => {
          if (!res.writableEnded) send(res, 500, err?.message || 'Lỗi lưu trữ')
        })
      return
    }

    if (req.method === 'GET') {
      authorizeDownload(hash, url.searchParams)
        .then((auth) => {
          if (auth.status !== 200) return send(res, auth.status, auth.message)
          if (!fs.existsSync(filePath) || !fs.existsSync(metaPath)) {
            return send(res, 404, 'Kho chưa có bản lưu của file này')
          }
          const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'))
          const encodedName = encodeURIComponent(meta.name || `${hash}.bin`)
          send(res, 200, fs.readFileSync(filePath), {
            // Luôn trả về dạng nhị phân + nosniff để file HTML/SVG tải lên không chạy được trên origin này
            'Content-Type': 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
            'X-File-Name': encodedName,
            'X-File-Type': meta.type || 'application/octet-stream',
            'Content-Disposition': `attachment; filename*=UTF-8''${encodedName}`,
            'Cache-Control': 'no-store',
          })
        })
        .catch((err) => send(res, 502, `Không kiểm tra được quyền trên blockchain: ${err?.shortMessage || err?.message || err}`))
      return
    }

    next()
  })
}

/**
 * Dev server của Vite mặc định phục vụ mọi file trong thư mục dự án (kể cả qua /@fs/),
 * nên phải chặn đường dẫn trỏ thẳng vào kho; nếu không ai cũng tải được file gốc
 * mà không cần chữ ký hay quyền thuê.
 */
function blockDirectStorageAccess(middlewares) {
  middlewares.use((req, res, next) => {
    let url = req.url || ''
    try {
      url = decodeURIComponent(url)
    } catch { /* giữ nguyên chuỗi gốc */ }
    if (url.replace(/\\/g, '/').toLowerCase().includes('.sha_storage')) return send(res, 403, 'Không được truy cập trực tiếp kho file')
    next()
  })
}

const DEMO_MIME = {
  '.md': 'text/markdown', '.txt': 'text/plain', '.csv': 'text/csv', '.json': 'application/json', '.sol': 'text/plain',
  '.js': 'text/javascript', '.ts': 'text/plain', '.py': 'text/x-python', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.png': 'image/png',
}

/** Bộ dữ liệu mẫu để nhập hàng loạt: chỉ phục vụ đúng các file có tên trong import-list.json. */
function registerDemoImportMiddleware(middlewares) {
  middlewares.use('/__demo-import', (req, res) => {
    if (req.method !== 'GET') return send(res, 405, 'Chỉ hỗ trợ GET')
    const listPath = path.join(DEMO_IMPORT_DIR, 'import-list.json')
    if (!fs.existsSync(listPath)) return send(res, 404, 'Không có bộ dữ liệu mẫu')
    const url = new URL(req.url || '/', 'http://localhost')
    let pathname
    try {
      pathname = decodeURIComponent(url.pathname)
    } catch {
      return send(res, 400, 'Đường dẫn không hợp lệ')
    }
    if (pathname === '/import-list.json') {
      return send(res, 200, fs.readFileSync(listPath), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
    }
    const name = pathname.startsWith('/files/') ? pathname.slice('/files/'.length) : ''
    const allowed = JSON.parse(fs.readFileSync(listPath, 'utf8')).items?.some((item) => item.file === name)
    const filePath = path.join(DEMO_IMPORT_DIR, 'files', name)
    if (!name || !allowed || !fs.existsSync(filePath)) return send(res, 404, 'Không tìm thấy file mẫu')
    return send(res, 200, fs.readFileSync(filePath), {
      // Phục vụ dạng tải về + nosniff: nội dung mẫu không bao giờ được trình duyệt chạy như một trang
      'Content-Type': DEMO_MIME[path.extname(name).toLowerCase()] || 'application/octet-stream',
      'Content-Disposition': 'attachment',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    })
  })
}

function fileVaultPlugin() {
  return {
    name: 'nexus-file-vault',
    configureServer(server) {
      blockDirectStorageAccess(server.middlewares)
      registerVaultMiddleware(server.middlewares)
      registerDemoImportMiddleware(server.middlewares)
    },
    configurePreviewServer(server) {
      blockDirectStorageAccess(server.middlewares)
      registerVaultMiddleware(server.middlewares)
      registerDemoImportMiddleware(server.middlewares)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), fileVaultPlugin()],
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.sha_storage/**'] } },
})
