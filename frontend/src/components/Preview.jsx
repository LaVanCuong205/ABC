import { useEffect, useState } from 'react'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import { loadOriginalFile } from '../lib/files.js'
import { buildPreview, loadPreviewIndex, previewUrl, uploadPreview, usePreviewIndex } from '../lib/preview.js'
import { sameAddress } from '../lib/format.js'
import { useUI, useWeb3 } from '../state/contexts.js'

// ------------------------------------------------------------- văn bản
const INLINE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g

function inline(text) {
  return text.split(INLINE).map((part, i) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
    if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>
    if (part.length > 2 && part.startsWith('*') && part.endsWith('*')) return <em key={i}>{part.slice(1, -1)}</em>
    return part
  })
}

const BLOCK_START = /^(#{1,6}\s|```|>\s?|\s*[-*]\s+|\s*\d+\.\s+|(-{3,}|\*{3,})\s*$)/

/** Trình hiển thị Markdown tối giản, chỉ sinh phần tử React nên không chèn được HTML lạ. */
function Markdown({ text }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const key = blocks.length
    if (!line.trim()) {
      i++
    } else if (line.startsWith('```')) {
      const code = []
      for (i++; i < lines.length && !lines[i].startsWith('```'); i++) code.push(lines[i])
      i++
      blocks.push(<pre key={key} className="md-code"><code>{code.join('\n')}</code></pre>)
    } else if (/^#{1,6}\s/.test(line)) {
      const level = line.match(/^#+/)[0].length
      const Tag = `h${Math.min(level + 1, 6)}`
      blocks.push(<Tag key={key} className={`md-h${level}`}>{inline(line.replace(/^#+\s+/, ''))}</Tag>)
      i++
    } else if (/^(-{3,}|\*{3,})\s*$/.test(line)) {
      blocks.push(<hr key={key} />)
      i++
    } else if (/^>\s?/.test(line)) {
      const quote = []
      for (; i < lines.length && /^>\s?/.test(lines[i]); i++) quote.push(lines[i].replace(/^>\s?/, ''))
      blocks.push(<blockquote key={key}>{inline(quote.join(' '))}</blockquote>)
    } else if (/^\s*([-*]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line)
      const marker = ordered ? /^\s*\d+\.\s+/ : /^\s*[-*]\s+/
      const items = []
      for (; i < lines.length && marker.test(lines[i]); i++) items.push(lines[i].replace(marker, ''))
      const List = ordered ? 'ol' : 'ul'
      blocks.push(<List key={key}>{items.map((item, n) => <li key={n}>{inline(item)}</li>)}</List>)
    } else {
      const paragraph = []
      for (; i < lines.length && lines[i].trim() && !(paragraph.length && BLOCK_START.test(lines[i])); i++) paragraph.push(lines[i])
      blocks.push(<p key={key}>{inline(paragraph.join(' '))}</p>)
    }
  }
  return <div className="rich rich-markdown">{blocks}</div>
}

/** Hiển thị văn bản theo định dạng: Markdown, mã nguồn có số dòng, hoặc văn bản thường. */
export function RichText({ text, format = 'text' }) {
  if (format === 'markdown') return <Markdown text={text} />
  if (format === 'code') {
    return (
      <pre className="rich rich-code">
        {text.replace(/\r\n?/g, '\n').split('\n').map((line, i) => <span key={i} className="code-line">{line || ' '}{'\n'}</span>)}
      </pre>
    )
  }
  return <pre className="rich rich-text">{text}</pre>
}

// -------------------------------------------------------- nội dung xem trước
/** Trình phát / hiển thị dùng chung cho bản xem trước trên kho lẫn bản vừa tạo ở trang đăng ký. */
export function PreviewContent({ kind, src, posterSrc, text, format, title }) {
  if (kind === 'image') return <img className="preview-image" src={src} alt={`Xem trước: ${title}`} />
  if (kind === 'video') {
    return <video className="preview-video" src={src} poster={posterSrc || undefined} controls playsInline preload="metadata" controlsList="nodownload" />
  }
  if (kind === 'audio') {
    return (
      <div className="preview-audio">
        <span className="preview-audio-disc"><Icon name="music" size={22} /></span>
        <audio src={src} controls preload="metadata" controlsList="nodownload" />
      </div>
    )
  }
  if (kind === 'text') {
    if (text === null || text === undefined) return <div className="preview-loading"><span className="spinner" /></div>
    return (
      <div className="preview-text">
        <RichText text={text} format={format} />
        <div className="preview-text-fade"><span>… còn tiếp</span></div>
      </div>
    )
  }
  return null
}

/** Khung "Xem trước" trong trang chi tiết: ai cũng xem được, không cần ví. */
export function WorkPreview({ work }) {
  const web3 = useWeb3()
  const { openModal, toast } = useUI()
  const entry = usePreviewIndex()[work.contentHash]
  const [text, setText] = useState(null)
  const [creating, setCreating] = useState(false)

  const isOwner = sameAddress(work.owner, web3.account)
  const hasAccess = isOwner || web3.isAdmin || Boolean(web3.userState(work.id)?.hasAccess)
  const src = entry ? previewUrl(work.contentHash, entry) : ''

  useEffect(() => {
    if (entry?.kind !== 'text') return undefined
    let cancelled = false
    fetch(src)
      .then((response) => (response.ok ? response.text() : ''))
      .then((body) => { if (!cancelled) setText(body) })
      .catch(() => { if (!cancelled) setText('') })
    return () => { cancelled = true }
  }, [entry?.kind, src])

  // Chủ sở hữu tạo (lại) bản xem trước từ file gốc đang nằm trong kho
  const create = async () => {
    setCreating(true)
    try {
      const file = await loadOriginalFile({ work, account: web3.account, signMessage: web3.signMessage, preferLocal: true })
      if (!file) throw new Error('Kho chưa có file gốc của tác phẩm này.')
      const preview = await buildPreview({ name: file.name, type: file.type }, file.buffer)
      if (!preview) throw new Error('Định dạng file này không tạo được bản xem trước.')
      await uploadPreview({ hash: work.contentHash, preview, signMessage: web3.signMessage })
      toast('success', 'Đã công bố bản xem trước')
    } catch (error) {
      toast('error', 'Không tạo được bản xem trước', {
        detail: error?.code === 'ACTION_REJECTED' ? 'Bạn đã từ chối ký xác nhận.' : error.message,
      })
    } finally {
      setCreating(false)
    }
  }

  const ownerAction = isOwner && (
    <Button size="sm" variant="ghost" icon="refresh" loading={creating} onClick={create}>
      {entry ? 'Tạo lại' : 'Tạo bản xem trước'}
    </Button>
  )

  return (
    <section className="work-preview">
      <header className="work-preview-head">
        <strong><Icon name="eye" size={16} /> Xem trước</strong>
        {entry?.note && <span className="muted small">{entry.note}</span>}
        {ownerAction}
      </header>

      {entry ? (
        <PreviewContent
          kind={entry.kind}
          src={src}
          posterSrc={entry.poster ? previewUrl(work.contentHash, entry, 'poster') : ''}
          text={text}
          format={entry.format}
          title={work.title}
        />
      ) : (
        <p className="work-preview-empty muted">
          {isOwner
            ? 'Tác phẩm chưa có bản xem trước công khai. Bấm “Tạo bản xem trước” để khách xem thử trước khi thuê.'
            : 'Tác giả chưa công bố bản xem trước cho tác phẩm này.'}
        </p>
      )}

      <footer className="work-preview-foot">
        {hasAccess ? (
          <>
            <span className="muted small"><Icon name="key" size={14} /> {web3.isAdmin ? 'Admin được xem bản đầy đủ để thẩm định.' : 'Bạn có quyền với bản đầy đủ.'}</span>
            <Button size="sm" variant="primary" icon="eye" onClick={() => openModal('viewer', { workId: work.id })}>Mở nội dung đầy đủ</Button>
          </>
        ) : (
          <span className="muted small">
            <Icon name="lock" size={14} /> Đây là bản rút gọn công khai. Thuê hoặc mua tác phẩm để mở và tải nội dung gốc đầy đủ.
          </span>
        )}
      </footer>
    </section>
  )
}

/** Nạp lại danh mục bản xem trước mỗi khi số tác phẩm trên chuỗi thay đổi. */
export function PreviewSync() {
  const { works } = useWeb3()
  useEffect(() => {
    loadPreviewIndex()
  }, [works.length])
  return null
}
