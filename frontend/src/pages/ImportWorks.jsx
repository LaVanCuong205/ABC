import { useMemo, useRef, useState } from 'react'
import Icon from '../components/Icon.jsx'
import { Badge, Button, Card, Eth, Notice } from '../components/ui.jsx'
import { CATEGORIES } from '../lib/config.js'
import { describeError } from '../lib/errors.js'
import { cidFromSha256, sha256Hex, storeOriginalFile } from '../lib/files.js'
import { downloadBlob, formatFileSize } from '../lib/format.js'
import { DEMO_IMPORT_PATH, parseImportList, sampleCsv, SAMPLE_ITEMS, validateImportItem } from '../lib/importList.js'
import { buildPreview, uploadPreview } from '../lib/preview.js'
import { useUI, useWeb3 } from '../state/contexts.js'

const STATE_META = {
  ready: { tone: 'success', label: 'Sẵn sàng' },
  missing: { tone: 'warning', label: 'Thiếu file' },
  invalid: { tone: 'danger', label: 'Dữ liệu sai' },
  duplicate: { tone: 'neutral', label: 'Trùng trong danh sách' },
  registered: { tone: 'info', label: 'Đã có trên chuỗi' },
  running: { tone: 'info', label: 'Đang đăng ký…' },
  done: { tone: 'success', label: 'Đã đăng ký' },
  failed: { tone: 'danger', label: 'Thất bại' },
}

/** Nhập bản quyền hàng loạt từ một danh sách (JSON / CSV) và thư mục file gốc đi kèm. */
export default function ImportWorks() {
  const web3 = useWeb3()
  const { toast, navigate } = useUI()
  const [list, setList] = useState(null) // { name, items }
  const [files, setFiles] = useState({}) // tên file -> { file, hash }
  const [hashing, setHashing] = useState(null) // { done, total }
  const [results, setResults] = useState({}) // chỉ số dòng -> { state, message }
  const [unchecked, setUnchecked] = useState(() => new Set())
  const [category, setCategory] = useState('all')
  const [withPreview, setWithPreview] = useState(true)
  const [progress, setProgress] = useState(null) // { done, total, title }
  const [loadingDemo, setLoadingDemo] = useState(false)
  const stopRef = useRef(false)
  const running = progress !== null

  const addFiles = async (picked) => {
    const incoming = [...picked]
    if (incoming.length === 0) return
    setHashing({ done: 0, total: incoming.length })
    const next = {}
    for (let i = 0; i < incoming.length; i++) {
      const file = incoming[i]
      try {
        next[file.name] = { file, hash: await sha256Hex(await file.arrayBuffer()) }
      } catch {
        toast('error', `Không đọc được file ${file.name}`)
      }
      setHashing({ done: i + 1, total: incoming.length })
    }
    setFiles((current) => ({ ...current, ...next }))
    setHashing(null)
  }

  const loadList = async (file) => {
    if (!file) return
    try {
      const parsed = parseImportList(await file.text(), file.name)
      setList({ name: file.name, items: parsed.items })
      setResults({})
      setUnchecked(new Set())
    } catch (error) {
      toast('error', 'Không đọc được danh sách', { detail: error.message })
    }
  }

  /** Nạp bộ dữ liệu mẫu 60 tác phẩm đi kèm dự án (scripts/demo-assets/import). */
  const loadDemo = async () => {
    setLoadingDemo(true)
    try {
      const response = await fetch(`${DEMO_IMPORT_PATH}/import-list.json`)
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) {
        throw new Error('Máy chủ giao diện không có bộ dữ liệu mẫu. Hãy chọn file danh sách và file gốc thủ công.')
      }
      const parsed = parseImportList(await response.text(), 'import-list.json')
      setList({ name: 'Bộ dữ liệu mẫu (60 tác phẩm)', items: parsed.items })
      setResults({})
      setUnchecked(new Set())
      setHashing({ done: 0, total: parsed.items.length })
      const next = {}
      for (let i = 0; i < parsed.items.length; i++) {
        const name = parsed.items[i].file
        const fileResponse = await fetch(`${DEMO_IMPORT_PATH}/files/${encodeURIComponent(name)}`)
        if (fileResponse.ok) {
          const blob = await fileResponse.blob()
          const file = new File([blob], name, { type: blob.type })
          next[name] = { file, hash: await sha256Hex(await file.arrayBuffer()) }
        }
        setHashing({ done: i + 1, total: parsed.items.length })
      }
      setFiles(next)
    } catch (error) {
      toast('error', 'Không nạp được bộ dữ liệu mẫu', { detail: error.message })
    } finally {
      setHashing(null)
      setLoadingDemo(false)
    }
  }

  const rows = useMemo(() => {
    if (!list) return []
    const onChain = new Map(web3.works.map((w) => [w.contentHash, w]))
    const seen = new Set()
    return list.items.map((item, index) => {
      const check = validateImportItem(item)
      const entry = files[item.file]
      const existing = entry ? onChain.get(entry.hash) : null
      let state = 'ready'
      let message = ''
      if (check.errors.length) { state = 'invalid'; message = check.errors.join(' · ') }
      else if (!entry) { state = 'missing'; message = `Chưa chọn file “${item.file}”` }
      else if (existing) { state = 'registered'; message = `Trùng nội dung với #${existing.id} “${existing.title}”` }
      else if (seen.has(entry.hash)) { state = 'duplicate'; message = 'Nội dung file trùng với một dòng phía trên' }
      if (entry && !check.errors.length) seen.add(entry.hash)
      const result = results[index]
      // Kết quả của lần chạy này được ưu tiên hiển thị
      if (result && (state === 'ready' || result.state === 'done')) { state = result.state; message = result.message || '' }
      return { index, item, check, entry, state, message }
    })
  }, [list, files, results, web3.works])

  const visible = rows.filter((row) => category === 'all' || row.item.category === category)
  const queue = rows.filter((row) => row.state === 'ready' && !unchecked.has(row.index))
  const counts = rows.reduce((acc, row) => ({ ...acc, [row.state]: (acc[row.state] || 0) + 1 }), {})
  const blocked = web3.paused || web3.isBanned || web3.wrongNetwork || web3.busy

  const toggle = (index) => setUnchecked((current) => {
    const next = new Set(current)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    return next
  })
  const setVisibleChecked = (checked) => setUnchecked((current) => {
    const next = new Set(current)
    for (const row of visible) {
      if (checked) next.delete(row.index)
      else next.add(row.index)
    }
    return next
  })

  const run = async () => {
    const jobs = queue
    if (jobs.length === 0) return
    stopRef.current = false
    let ok = 0
    let failed = 0
    for (let i = 0; i < jobs.length; i++) {
      if (stopRef.current) break
      const { index, item, check, entry } = jobs[i]
      setProgress({ done: i, total: jobs.length, title: item.title })
      setResults((current) => ({ ...current, [index]: { state: 'running' } }))
      try {
        const buffer = await entry.file.arrayBuffer()
        await web3.transact((c) => c.manager.registerWork(
          item.title, item.category, item.description, `ipfs://${cidFromSha256(entry.hash)}`, entry.hash,
          check.priceWei, check.transferWei, check.royalty,
        ))
        const notes = []
        const stored = await storeOriginalFile(entry.hash, entry.file, buffer)
        if (!stored.vault) notes.push('chưa lưu được file gốc lên kho')
        else if (withPreview) {
          try {
            const preview = await buildPreview(entry.file, buffer)
            if (preview) await uploadPreview({ hash: entry.hash, preview, signMessage: web3.signMessage })
            else notes.push('định dạng không có bản xem trước')
          } catch (error) {
            notes.push(`chưa đăng được bản xem trước (${error.message})`)
          }
        }
        ok++
        setResults((current) => ({ ...current, [index]: { state: 'done', message: notes.join(' · ') } }))
      } catch (error) {
        failed++
        setResults((current) => ({ ...current, [index]: { state: 'failed', message: describeError(error) } }))
        // Người dùng từ chối ký thì dừng cả lô, tránh hiện hàng chục hộp thoại
        if (error?.code === 'ACTION_REJECTED') break
      }
    }
    setProgress(null)
    await web3.refresh()
    toast(failed ? 'info' : 'success', `Đã đăng ký ${ok}/${jobs.length} tác phẩm`, {
      detail: failed ? `${failed} dòng thất bại, xem lý do trong bảng.` : stopRef.current ? 'Đã dừng theo yêu cầu.' : 'Tất cả đã được ghi lên blockchain.',
      duration: 8000,
    })
  }

  const reset = () => {
    setList(null)
    setFiles({})
    setResults({})
    setUnchecked(new Set())
    setCategory('all')
  }

  return (
    <div className="stack">
      <Card title="1. Danh sách và file gốc" subtitle="Danh sách mô tả từng tác phẩm; mỗi dòng trỏ tới một file gốc theo tên file">
        <div className="import-sources">
          <label className={`dropzone dropzone-sm ${list ? 'has-file' : ''}`}>
            <input type="file" accept=".json,.csv,application/json,text/csv" hidden disabled={running} onChange={(e) => { loadList(e.target.files?.[0]); e.target.value = '' }} />
            <Icon name={list ? 'fileCheck' : 'file'} size={24} />
            <strong>{list ? list.name : 'Chọn file danh sách'}</strong>
            <span className="muted small">{list ? `${list.items.length} tác phẩm · bấm để đổi` : 'JSON hoặc CSV'}</span>
          </label>
          <label className={`dropzone dropzone-sm ${Object.keys(files).length ? 'has-file' : ''}`}>
            <input type="file" multiple hidden disabled={running || Boolean(hashing)} onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
            {hashing ? <span className="spinner spinner-lg" /> : <Icon name="upload" size={24} />}
            <strong>{hashing ? `Đang tính SHA-256… ${hashing.done}/${hashing.total}` : Object.keys(files).length ? `${Object.keys(files).length} file gốc đã chọn` : 'Chọn các file gốc'}</strong>
            <span className="muted small">Chọn nhiều file cùng lúc (Ctrl+A trong thư mục)</span>
          </label>
        </div>
        <div className="btn-row">
          <Button variant="primary" icon="layers" loading={loadingDemo} disabled={running || Boolean(hashing)} onClick={loadDemo}>
            Nạp bộ dữ liệu mẫu (6 lĩnh vực × 10 tác phẩm)
          </Button>
          <Button size="sm" variant="ghost" icon="download" onClick={() => downloadBlob(new Blob([JSON.stringify({ version: 1, items: SAMPLE_ITEMS }, null, 2)], { type: 'application/json' }), 'mau-danh-sach.json')}>Mẫu JSON</Button>
          <Button size="sm" variant="ghost" icon="download" onClick={() => downloadBlob(new Blob(['\ufeff' + sampleCsv()], { type: 'text/csv;charset=utf-8' }), 'mau-danh-sach.csv')}>Mẫu CSV</Button>
          {list && <Button size="sm" variant="ghost" icon="x" disabled={running} onClick={reset}>Làm lại</Button>}
        </div>
        <span className="field-hint">
          Các cột: <code>file</code>, <code>title</code>, <code>category</code>, <code>description</code>, <code>price</code> (ETH / 30 ngày), <code>transferPrice</code> (để trống nếu không bán đứt), <code>royalty</code> (0–20).
          Bộ dữ liệu mẫu nằm trong <code>scripts/demo-assets/import</code>.
        </span>
      </Card>

      {list && (
        <Card
          padded={false}
          title={`2. Kiểm tra (${rows.length} dòng)`}
          subtitle={Object.entries(counts).map(([state, n]) => `${n} ${STATE_META[state].label.toLowerCase()}`).join(' · ')}
          actions={
            <select className="input select input-sm" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Lọc theo lĩnh vực">
              <option value="all">Mọi lĩnh vực</option>
              {CATEGORIES.map((c) => <option key={c.name} value={c.name}>{c.name} ({rows.filter((r) => r.item.category === c.name).length})</option>)}
            </select>
          }
        >
          <div className="table-wrap import-table">
            <table className="table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả dòng đang hiện"
                      disabled={running}
                      checked={visible.some((r) => r.state === 'ready') && visible.filter((r) => r.state === 'ready').every((r) => !unchecked.has(r.index))}
                      onChange={(e) => setVisibleChecked(e.target.checked)}
                    />
                  </th>
                  <th>#</th><th>Tác phẩm</th><th>File gốc</th><th className="num">Thuê</th><th className="num">Bán đứt</th><th className="num">Hoa hồng</th><th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const meta = STATE_META[row.state]
                  return (
                    <tr key={row.index}>
                      <td>
                        <input type="checkbox" aria-label={`Chọn ${row.item.title}`} disabled={running || row.state !== 'ready'} checked={row.state === 'ready' && !unchecked.has(row.index)} onChange={() => toggle(row.index)} />
                      </td>
                      <td>{row.index + 1}</td>
                      <td>
                        <strong>{row.item.title || <span className="muted">(chưa có tên)</span>}</strong>
                        <div className="muted small">{row.item.category}</div>
                      </td>
                      <td>
                        <code className="small">{row.item.file}</code>
                        {row.entry && <div className="muted small">{formatFileSize(row.entry.file.size)}</div>}
                      </td>
                      <td className="num">{row.check.priceWei ? <Eth value={row.check.priceWei} /> : '—'}</td>
                      <td className="num">{row.check.transferWei ? <Eth value={row.check.transferWei} /> : <span className="muted">Không bán</span>}</td>
                      <td className="num">{Number.isFinite(row.check.royalty) ? `${row.check.royalty}%` : '—'}</td>
                      <td>
                        <Badge tone={meta.tone}>{row.state === 'running' && <span className="spinner spinner-xs" />}{meta.label}</Badge>
                        {row.message && <div className="muted small import-message">{row.message}</div>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {list && (
        <Card title="3. Đăng ký lên blockchain" subtitle="Mỗi tác phẩm là một giao dịch riêng; dòng lỗi không làm hỏng các dòng khác">
          {(web3.paused || web3.isBanned) && (
            <Notice tone="danger">{web3.paused ? 'Hệ thống đang tạm dừng nên chưa thể đăng ký.' : 'Tài khoản của bạn đang bị khóa nên không thể đăng ký.'}</Notice>
          )}
          <label className="check">
            <input type="checkbox" checked={withPreview} disabled={running} onChange={(e) => setWithPreview(e.target.checked)} />
            <span>Tạo và công bố bản xem trước cho từng tác phẩm (video mất khoảng 5–10 giây mỗi file)</span>
          </label>
          {running && (
            <div className="import-progress">
              <div className="fin-bar-track"><span className="fin-bar-fill" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
              <span className="muted small">Đang đăng ký {progress.done + 1}/{progress.total}: {progress.title}</span>
            </div>
          )}
          <div className="btn-row">
            {running ? (
              <Button variant="danger" icon="x" onClick={() => { stopRef.current = true }}>Dừng sau tác phẩm này</Button>
            ) : (
              <Button variant="primary" size="lg" icon="shieldCheck" disabled={blocked || queue.length === 0 || Boolean(hashing)} onClick={run}>
                Đăng ký {queue.length} tác phẩm đã chọn
              </Button>
            )}
            {!running && counts.done > 0 && <Button icon="folder" onClick={() => navigate('library')}>Xem trong Tài sản của tôi</Button>}
          </div>
          {web3.walletType !== 'dev' && (
            <span className="field-hint">Với MetaMask, mỗi tác phẩm cần xác nhận một giao dịch và một chữ ký cho bản xem trước.</span>
          )}
        </Card>
      )}
    </div>
  )
}
