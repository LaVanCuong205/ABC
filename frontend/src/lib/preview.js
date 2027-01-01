import { useSyncExternalStore } from 'react'
import { isTextPreviewable } from './files.js'
import { VAULT_PATH, vaultMessage } from './vaultMessage.js'

// Bản xem trước công khai: bản rút gọn của tác phẩm mà ai cũng xem được trước khi thuê.
// - Ảnh: thu nhỏ + watermark        - Nhạc: vài chục giây đầu
// - Video: vài giây đầu, độ phân giải thấp + watermark   - Văn bản / mã nguồn: đoạn trích đầu
// Bản xem trước do trình duyệt của tác giả tạo ra lúc đăng ký; file gốc vẫn chỉ mở được khi có quyền.

const WATERMARK = 'NEXUS · XEM TRƯỚC'
const MAX_DECODE_BYTES = 80 * 1024 * 1024

export const PREVIEW_LABELS = {
  image: { icon: 'image', verb: 'Xem thử' },
  audio: { icon: 'music', verb: 'Nghe thử' },
  video: { icon: 'play', verb: 'Xem thử' },
  text: { icon: 'book', verb: 'Đọc thử' },
}

// ---------------------------------------------------------------------------
// Danh mục bản xem trước trên kho (tải một lần, dùng chung cho mọi thẻ tác phẩm)
// ---------------------------------------------------------------------------
let index = {}
const listeners = new Set()

export async function loadPreviewIndex() {
  try {
    const response = await fetch(`${VAULT_PATH}/index`)
    // Bản build tĩnh không có kho file sẽ trả về trang HTML
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return
    index = await response.json()
    listeners.forEach((listener) => listener())
  } catch { /* không có kho: giao diện tự dùng ảnh bìa sinh sẵn */ }
}

const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** @returns {Record<string, {kind,type,note,format,poster,size}>} */
export function usePreviewIndex() {
  return useSyncExternalStore(subscribe, () => index)
}

export const previewUrl = (hash, entry, part = 'preview') => `${VAULT_PATH}/${hash}/${part}?v=${entry?.size || 0}`

// ---------------------------------------------------------------------------
// Văn bản
// ---------------------------------------------------------------------------
export function textFormat(mimeType, fileName) {
  if (mimeType === 'text/markdown' || /\.(md|markdown)$/i.test(fileName || '')) return 'markdown'
  if (/\.(js|jsx|ts|tsx|sol|json|css|html|xml|yaml|yml|py|java|c|cpp|cs|go|rs|sh|sql)$/i.test(fileName || '')) return 'code'
  if (mimeType === 'application/json' || mimeType === 'application/javascript') return 'code'
  return 'text'
}

/** Khoảng 22% đầu của văn bản, cắt tại cuối dòng (cùng quy tắc với scripts/demo-assets/build.py). */
export function textExcerpt(text) {
  const size = text.length
  const take = Math.max(Math.min(400, Math.floor(size / 2)), Math.min(1800, Math.round(size * 0.22)))
  const cut = text.lastIndexOf('\n', take)
  const excerpt = text.slice(0, cut >= Math.floor(take * 0.7) ? cut : take).trimEnd()
  return { excerpt, percent: Math.round((excerpt.length * 100) / Math.max(size, 1)) }
}

// ---------------------------------------------------------------------------
// Tạo bản xem trước trong trình duyệt
// ---------------------------------------------------------------------------
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, '0')}`
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

function once(target, event, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(reject, new Error(`Quá thời gian chờ ${event}`)), timeoutMs)
    const onEvent = () => done(resolve)
    const onError = () => done(reject, new Error('Không đọc được file'))
    function done(settle, value) {
      clearTimeout(timer)
      target.removeEventListener(event, onEvent)
      target.removeEventListener('error', onError)
      settle(value)
    }
    target.addEventListener(event, onEvent)
    target.addEventListener('error', onError)
  })
}

const canvasBlob = (canvas, type, quality) =>
  new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Không xuất được ảnh'))), type, quality))

function drawWatermark(ctx, width, height) {
  ctx.save()
  ctx.translate(width / 2, height / 2)
  ctx.rotate((-24 * Math.PI) / 180)
  const size = Math.max(13, Math.round(width / 34))
  ctx.font = `700 ${size}px "Segoe UI", Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255, 255, 255, 0.26)'
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)'
  ctx.lineWidth = 1
  const stepX = size * 13
  const stepY = size * 5
  const reach = Math.hypot(width, height)
  let row = 0
  for (let y = -reach; y <= reach; y += stepY, row++) {
    for (let x = -reach + (row % 2) * (stepX / 2); x <= reach; x += stepX) {
      ctx.strokeText(WATERMARK, x, y)
      ctx.fillText(WATERMARK, x, y)
    }
  }
  ctx.restore()
}

function fitCanvas(sourceWidth, sourceHeight, maxSide) {
  const scale = Math.min(1, maxSide / Math.max(sourceWidth, sourceHeight))
  const canvas = document.createElement('canvas')
  // Bộ mã hóa video cần kích thước chẵn
  canvas.width = Math.max(2, Math.round((sourceWidth * scale) / 2) * 2)
  canvas.height = Math.max(2, Math.round((sourceHeight * scale) / 2) * 2)
  return canvas
}

async function imagePreview(file, buffer) {
  const url = URL.createObjectURL(new Blob([buffer], { type: file.type }))
  try {
    const image = new Image()
    image.src = url
    await once(image, 'load')
    const width = image.naturalWidth || 1200
    const height = image.naturalHeight || 800
    const canvas = fitCanvas(width, height, 760)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    drawWatermark(ctx, canvas.width, canvas.height)
    return {
      kind: 'image',
      type: 'image/jpeg',
      blob: await canvasBlob(canvas, 'image/jpeg', 0.72),
      note: `Ảnh thu nhỏ có watermark · bản gốc ${width}×${height}`,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function encodeWav(samples, sampleRate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const writeText = (offset, text) => [...text].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)))
  writeText(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeText(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    view.setInt16(44 + i * 2, clamp(samples[i], -1, 1) * 32767, true)
  }
  return new Blob([view], { type: 'audio/wav' })
}

async function audioPreview(buffer) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass || !window.OfflineAudioContext) return null
  const context = new AudioContextClass()
  let decoded
  try {
    decoded = await context.decodeAudioData(buffer.slice(0))
  } finally {
    context.close()
  }

  const seconds = Math.min(decoded.duration, clamp(decoded.duration * 0.3, 5, 20))
  const rate = 22050
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(seconds * rate)), rate)
  const source = offline.createBufferSource()
  const gain = offline.createGain()
  const fade = Math.min(1.5, seconds / 4)
  gain.gain.setValueAtTime(1, Math.max(0, seconds - fade))
  gain.gain.linearRampToValueAtTime(0, seconds)
  source.buffer = decoded
  source.connect(gain).connect(offline.destination)
  source.start(0)
  const rendered = await offline.startRendering()
  return {
    kind: 'audio',
    type: 'audio/wav',
    blob: encodeWav(rendered.getChannelData(0), rate),
    note: `Nghe thử ${Math.round(seconds)} giây đầu · bản gốc dài ${clock(decoded.duration)}`,
  }
}

async function seek(video, time) {
  if (Math.abs(video.currentTime - time) < 0.01) return
  video.currentTime = time
  await once(video, 'seeked')
}

/** Ghi vài giây đầu của video qua canvas (thu nhỏ + watermark). Trả về null nếu trình duyệt không hỗ trợ. */
async function recordClip(video, canvas, ctx, seconds) {
  if (!canvas.captureStream || typeof MediaRecorder === 'undefined') return null
  const mimeType = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((type) => MediaRecorder.isTypeSupported(type))
  if (!mimeType) return null

  await seek(video, 0)
  const stream = canvas.captureStream(24)
  try {
    const capture = video.captureStream || video.mozCaptureStream
    capture?.call(video).getAudioTracks().forEach((track) => stream.addTrack(track))
  } catch { /* không lấy được tiếng thì bản xem trước chỉ có hình */ }

  const chunks = []
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 700_000, audioBitsPerSecond: 64_000 })
  recorder.ondataavailable = (event) => event.data.size && chunks.push(event.data)
  const paint = () => {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    drawWatermark(ctx, canvas.width, canvas.height)
  }
  paint()
  const painter = setInterval(paint, 1000 / 24)
  try {
    recorder.start(250)
    await video.play()
    await new Promise((resolve) => {
      const deadline = setTimeout(resolve, (seconds + 6) * 1000)
      const check = setInterval(() => {
        if (video.currentTime >= seconds || video.ended) {
          clearTimeout(deadline)
          clearInterval(check)
          resolve()
        }
      }, 80)
    })
  } finally {
    clearInterval(painter)
    video.pause()
    if (recorder.state !== 'inactive') {
      const stopped = once(recorder, 'stop', 4000).catch(() => {})
      recorder.stop()
      await stopped
    }
    stream.getTracks().forEach((track) => track.stop())
  }
  const blob = new Blob(chunks, { type: 'video/webm' })
  return blob.size > 2000 ? blob : null
}

async function videoPreview(file, buffer) {
  const url = URL.createObjectURL(new Blob([buffer], { type: file.type }))
  const video = document.createElement('video')
  try {
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    video.src = url
    await once(video, 'loadeddata', 15000)
    if (!video.videoWidth) return null

    const duration = Number.isFinite(video.duration) ? video.duration : 0
    const canvas = fitCanvas(video.videoWidth, video.videoHeight, 640)
    const ctx = canvas.getContext('2d')

    await seek(video, Math.min(duration * 0.25, 3))
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const poster = await canvasBlob(canvas, 'image/jpeg', 0.75)

    const seconds = duration ? Math.min(duration, clamp(duration * 0.25, 3, 10)) : 6
    // Lần ghi đầu tiên của một phiên trình duyệt đôi khi ra file rỗng (bộ mã hóa chưa kịp khởi động) nên thử lại một lần
    let clip = await recordClip(video, canvas, ctx, seconds).catch(() => null)
    if (!clip) clip = await recordClip(video, canvas, ctx, seconds).catch(() => null)
    if (clip) {
      return {
        kind: 'video',
        type: 'video/webm',
        blob: clip,
        poster,
        note: `Xem thử ${Math.round(seconds)} giây đầu, độ phân giải thấp${duration ? ` · bản gốc dài ${clock(duration)}` : ''}`,
      }
    }
    // Không ghi được đoạn clip: dùng một khung hình có watermark
    drawWatermark(ctx, canvas.width, canvas.height)
    return {
      kind: 'image',
      type: 'image/jpeg',
      blob: await canvasBlob(canvas, 'image/jpeg', 0.72),
      note: `Một khung hình trích từ video${duration ? ` dài ${clock(duration)}` : ''}`,
    }
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}

function textPreview(file, buffer) {
  if (buffer.byteLength > 5 * 1024 * 1024) return null
  const text = new TextDecoder('utf-8').decode(buffer)
  if (!text.trim()) return null
  const { excerpt, percent } = textExcerpt(text)
  return {
    kind: 'text',
    type: 'text/plain',
    blob: new Blob([excerpt], { type: 'text/plain' }),
    text: excerpt,
    format: textFormat(file.type, file.name),
    note: `Trích khoảng ${percent}% nội dung`,
  }
}

/**
 * Tạo bản xem trước công khai cho một file gốc.
 * @returns {Promise<{kind,type,blob,note,format?,text?,poster?}|null>} null nếu định dạng không xem trước được
 */
export async function buildPreview(file, buffer) {
  const type = file.type || ''
  try {
    if (buffer.byteLength <= MAX_DECODE_BYTES) {
      if (type.startsWith('image/')) return await imagePreview(file, buffer)
      if (type.startsWith('audio/')) return await audioPreview(buffer)
    }
    if (type.startsWith('video/')) return await videoPreview(file, buffer)
    if (isTextPreviewable(type, file.name)) return textPreview(file, buffer)
  } catch (error) {
    console.warn('Không tạo được bản xem trước:', error)
  }
  return null
}

/** Gỡ bản xem trước khỏi kho (chủ sở hữu hoặc Admin). */
export async function deletePreview({ hash, signMessage }) {
  const ts = Date.now()
  const sig = await signMessage(vaultMessage({ hash, ts, purpose: 'preview' }))
  const response = await fetch(`${VAULT_PATH}/${hash}/preview?${new URLSearchParams({ ts: String(ts), sig })}`, { method: 'DELETE' })
  if (!response.ok) throw new Error((await response.text()) || 'Kho từ chối yêu cầu')
  await loadPreviewIndex()
}

/** Thống kê kho file cho trang quản trị: { [hash]: { size, type, preview } }; null nếu không có kho. */
export async function loadVaultStats() {
  try {
    const response = await fetch(`${VAULT_PATH}/stats`)
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null
    return await response.json()
  } catch {
    return null
  }
}

/** Đăng bản xem trước lên kho. Ví phải là chủ sở hữu tác phẩm (máy chủ kiểm tra bằng chữ ký). */
export async function uploadPreview({ hash, preview, signMessage }) {
  const ts = Date.now()
  const sig = await signMessage(vaultMessage({ hash, ts, purpose: 'preview' }))
  const query = new URLSearchParams({ ts: String(ts), sig })
  const info = { kind: preview.kind, note: preview.note || '', format: preview.format || 'text' }

  const response = await fetch(`${VAULT_PATH}/${hash}/preview?${query}`, {
    method: 'POST',
    headers: { 'x-preview-type': preview.type, 'x-preview-info': encodeURIComponent(JSON.stringify(info)) },
    body: preview.blob,
  })
  if (!response.ok) throw new Error((await response.text()) || 'Kho từ chối bản xem trước')
  if (preview.poster) {
    await fetch(`${VAULT_PATH}/${hash}/poster?${query}`, { method: 'POST', body: preview.poster }).catch(() => {})
  }
  await loadPreviewIndex()
}
