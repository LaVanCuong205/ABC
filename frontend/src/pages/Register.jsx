import { useEffect, useRef, useState } from 'react'
import Icon from '../components/Icon.jsx'
import { PreviewContent } from '../components/Preview.jsx'
import { Button, Card, ConnectGate, Cover, EthInput, Field, HashText, Notice, PageHeader, Tabs } from '../components/ui.jsx'
import { CATEGORIES, MAX_ROYALTY } from '../lib/config.js'
import { cidFromSha256, sha256Hex, storeOriginalFile } from '../lib/files.js'
import { bpsToPercent, formatEth, formatFileSize, parseEthInput } from '../lib/format.js'
import { byteLength, MAX_DESCRIPTION_BYTES, MAX_TITLE_BYTES } from '../lib/importList.js'
import { buildPreview, uploadPreview } from '../lib/preview.js'
import ImportWorks from './ImportWorks.jsx'
import { useUI, useWeb3 } from '../state/contexts.js'

const EMPTY_FORM = {
  title: '',
  category: CATEGORIES[0].name,
  description: '',
  uri: '',
  price: '',
  transferPrice: '',
  royalty: 10,
}

function RegisterForm() {
  const web3 = useWeb3()
  const { navigate, toast } = useUI()
  const [form, setForm] = useState(EMPTY_FORM)
  const [file, setFile] = useState(null) // { file, buffer, hash }
  const [hashing, setHashing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [uriEdited, setUriEdited] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  // Bản xem trước công khai tạo từ file vừa chọn: { status: idle | building | ready | none, preview, src, posterSrc }
  const [draft, setDraft] = useState({ status: 'idle' })
  const [publishPreview, setPublishPreview] = useState(true)
  const pickSeq = useRef(0)

  useEffect(() => () => {
    if (draft.src) URL.revokeObjectURL(draft.src)
    if (draft.posterSrc) URL.revokeObjectURL(draft.posterSrc)
  }, [draft])

  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }))

  const onFile = async (picked) => {
    if (!picked) return
    const seq = ++pickSeq.current
    setHashing(true)
    setDraft({ status: 'idle' })
    try {
      const buffer = await picked.arrayBuffer()
      const hash = await sha256Hex(buffer)
      setFile({ file: picked, buffer, hash })
      setForm((current) => ({
        ...current,
        // Gợi ý tên từ tên file và CID tính từ nội dung, người dùng vẫn sửa được
        title: current.title || picked.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
        uri: uriEdited && current.uri ? current.uri : `ipfs://${cidFromSha256(hash)}`,
      }))
      setHashing(false)
      setDraft({ status: 'building' })
      const preview = await buildPreview(picked, buffer)
      if (seq !== pickSeq.current) return
      setDraft(preview
        ? {
            status: 'ready',
            preview,
            src: URL.createObjectURL(preview.blob),
            posterSrc: preview.poster ? URL.createObjectURL(preview.poster) : '',
          }
        : { status: 'none' })
    } catch {
      toast('error', 'Không đọc được file')
    } finally {
      setHashing(false)
    }
  }

  const priceWei = parseEthInput(form.price)
  const transferWei = form.transferPrice.trim() === '' ? 0n : parseEthInput(form.transferPrice)
  const duplicate = file ? web3.works.find((w) => w.contentHash === file.hash) : null
  const uriTaken = form.uri.trim() ? web3.works.some((w) => w.uri === form.uri.trim()) : false

  const errors = {
    file: !file ? 'Hãy chọn file gốc của tác phẩm' : duplicate ? 'Nội dung này đã được đăng ký' : '',
    // Hợp đồng giới hạn theo byte UTF-8: chữ có dấu chiếm 2–3 byte
    title: !form.title.trim() ? 'Hãy nhập tên tác phẩm' : byteLength(form.title.trim()) > MAX_TITLE_BYTES ? `Tên quá dài (${byteLength(form.title.trim())}/${MAX_TITLE_BYTES} byte)` : '',
    description: byteLength(form.description.trim()) > MAX_DESCRIPTION_BYTES ? `Mô tả quá dài (${byteLength(form.description.trim())}/${MAX_DESCRIPTION_BYTES} byte)` : '',
    uri: !form.uri.trim() ? 'Hãy nhập định danh IPFS' : uriTaken ? 'Định danh này đã được dùng cho tác phẩm khác' : '',
    price: priceWei === null || priceWei <= 0n ? 'Giá thuê phải lớn hơn 0' : '',
    transferPrice:
      transferWei === null
        ? 'Giá không hợp lệ'
        : transferWei > 0n && priceWei !== null && transferWei < priceWei
          ? 'Giá bán đứt phải ≥ giá thuê'
          : '',
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const show = (key) => (submitted ? errors[key] : '')
  const feePercent = bpsToPercent(web3.platform.feeBps)

  const submit = async () => {
    setSubmitted(true)
    if (hasErrors) return
    const ok = await web3.send(
      'Đăng ký bản quyền',
      (c) => c.manager.registerWork(
        form.title.trim(), form.category, form.description.trim(), form.uri.trim(), file.hash,
        priceWei, transferWei, form.royalty,
      ),
      'Tác phẩm đã được ghi nhận trên blockchain',
    )
    if (!ok) return

    const stored = await storeOriginalFile(file.hash, file.file, file.buffer)
    if (!stored.vault) {
      toast('info', 'File gốc chưa lưu được lên kho máy chủ', {
        detail: stored.local
          ? 'Bản lưu chỉ nằm trên trình duyệt này; người thuê ở máy khác sẽ lấy file qua IPFS.'
          : 'Hãy giữ file gốc để cung cấp cho người thuê.',
        duration: 9000,
      })
    }
    if (stored.vault && publishPreview && draft.preview) {
      try {
        await uploadPreview({ hash: file.hash, preview: draft.preview, signMessage: web3.signMessage })
      } catch (error) {
        toast('info', 'Chưa công bố được bản xem trước', {
          detail: `${error?.code === 'ACTION_REJECTED' ? 'Bạn đã từ chối ký xác nhận.' : error.message} Bạn có thể tạo lại trong trang chi tiết tác phẩm.`,
          duration: 9000,
        })
      }
    }
    pickSeq.current++
    setDraft({ status: 'idle' })
    setForm(EMPTY_FORM)
    setFile(null)
    setUriEdited(false)
    setSubmitted(false)
    navigate('library')
  }

  const preview = {
    id: web3.platform.worksCount,
    category: form.category,
    contentHash: file?.hash || '0'.repeat(64),
  }

  return (
    <div className="two-col two-col-wide">
      <div className="stack">
        <Card title="1. File gốc của tác phẩm" subtitle="SHA-256 của file là “dấu vân tay” bất biến được ghi lên blockchain">
          <label
            className={`dropzone ${dragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`}
            onDragOver={(event) => {
              event.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              onFile(event.dataTransfer.files?.[0])
            }}
          >
            <input type="file" hidden onChange={(event) => onFile(event.target.files?.[0])} />
            {hashing ? <span className="spinner spinner-lg" /> : <Icon name={file ? 'fileCheck' : 'upload'} size={28} />}
            {file ? (
              <>
                <strong>{file.file.name}</strong>
                <span className="muted">{formatFileSize(file.file.size)} · bấm để chọn file khác</span>
              </>
            ) : (
              <>
                <strong>{hashing ? 'Đang tính SHA-256…' : 'Kéo thả file vào đây hoặc bấm để chọn'}</strong>
                <span className="muted">Mọi định dạng: văn bản, ảnh, âm thanh, video, mã nguồn…</span>
              </>
            )}
          </label>
          {file && (
            <div className="hash-line">
              <span className="label">SHA-256</span>
              <HashText value={file.hash} head={22} tail={18} />
            </div>
          )}
          {duplicate && (
            <Notice tone="danger" title="Nội dung này đã được đăng ký bản quyền">
              Trùng với tác phẩm #{duplicate.id} “{duplicate.title}”. Hợp đồng sẽ từ chối đăng ký trùng.
            </Notice>
          )}
          {show('file') && !duplicate && <span className="field-error">{show('file')}</span>}
        </Card>

        <Card title="2. Thông tin tác phẩm">
          <Field label="Tên tác phẩm" required error={show('title') || (byteLength(form.title.trim()) > MAX_TITLE_BYTES ? errors.title : '')} hint={`${byteLength(form.title)}/${MAX_TITLE_BYTES} byte`}>
            <input className="input" maxLength={150} value={form.title} onChange={(e) => set('title')(e.target.value)} placeholder="Ví dụ: Bộ ảnh Hà Nội mùa thu" />
          </Field>
          <Field label="Lĩnh vực" required>
            <div className="chips">
              {CATEGORIES.map((c) => (
                <button key={c.name} type="button" className={`chip ${form.category === c.name ? 'is-active' : ''}`} onClick={() => set('category')(c.name)}>
                  <Icon name={c.icon} size={14} /> {c.name}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Mô tả" error={errors.description} hint={`${byteLength(form.description)}/${MAX_DESCRIPTION_BYTES} byte`}>
            <textarea className="input" rows={4} maxLength={2000} value={form.description} onChange={(e) => set('description')(e.target.value)} placeholder="Nội dung, phạm vi sử dụng được cấp phép…" />
          </Field>
          <Field
            label="Định danh IPFS (CID / URI)"
            required
            error={show('uri')}
            hint="Tự tính từ nội dung file (CIDv1, raw, sha2-256). Nếu đã ghim file lên IPFS, hãy dán CID thực tế."
          >
            <input
              className="input mono"
              value={form.uri}
              spellCheck={false}
              onChange={(e) => {
                setUriEdited(true)
                set('uri')(e.target.value)
              }}
              placeholder="ipfs://…"
            />
          </Field>
        </Card>

        <Card title="3. Giá và hoa hồng">
          <div className="form-grid">
            <Field label="Giá thuê mỗi 30 ngày" required error={show('price')}>
              <EthInput value={form.price} onChange={set('price')} />
            </Field>
            <Field label="Giá bán đứt" error={show('transferPrice')} hint="Để trống nếu không bán đứt">
              <EthInput value={form.transferPrice} onChange={set('transferPrice')} placeholder="Không bán" />
            </Field>
          </div>
          <Field label={`Hoa hồng tác giả gốc: ${form.royalty}%`} hint="Bạn nhận tỷ lệ này mỗi khi tác phẩm được bán lại (chuẩn ERC-2981), kể cả sau khi đã chuyển nhượng.">
            <input type="range" className="range" min={0} max={MAX_ROYALTY} step={1} value={form.royalty} onChange={(e) => set('royalty')(Number(e.target.value))} />
          </Field>
        </Card>
      </div>

      <aside className="stack sticky">
        <Card title="Xem trước">
          <div className="preview">
            <Cover
              work={preview}
              kind={draft.preview?.kind}
              thumb={draft.preview?.kind === 'image' ? draft.src : draft.posterSrc}
            />
            <span className="work-card-category">{form.category}</span>
            <h3>{form.title || 'Tên tác phẩm'}</h3>
            <p className="muted">{form.description || 'Mô tả sẽ hiển thị ở đây.'}</p>
          </div>

          {draft.status !== 'idle' && (
            <div className="work-preview work-preview-draft">
              <header className="work-preview-head">
                <strong><Icon name="eye" size={16} /> Bản xem trước công khai</strong>
              </header>
              {draft.status === 'building' && (
                <div className="preview-loading">
                  <span className="spinner" />
                  <span className="muted small">Đang tạo bản xem trước… (video cần khoảng 10 giây)</span>
                </div>
              )}
              {draft.status === 'none' && (
                <p className="work-preview-empty muted">Định dạng này không tạo được bản xem trước. Khách sẽ chỉ thấy mô tả và ảnh bìa mặc định.</p>
              )}
              {draft.status === 'ready' && (
                <>
                  <PreviewContent
                    kind={draft.preview.kind}
                    src={draft.src}
                    posterSrc={draft.posterSrc}
                    text={draft.preview.text}
                    format={draft.preview.format}
                    title={form.title}
                  />
                  <span className="muted small">{draft.preview.note} · {formatFileSize(draft.preview.blob.size)}</span>
                  <label className="check">
                    <input type="checkbox" checked={publishPreview} onChange={(e) => setPublishPreview(e.target.checked)} />
                    <span>Cho mọi người xem thử bản rút gọn này trước khi thuê</span>
                  </label>
                </>
              )}
            </div>
          )}
          <dl className="kv kv-tight">
            <div><dt>Giá thuê / 30 ngày</dt><dd>{priceWei ? `${formatEth(priceWei)} ETH` : '—'}</dd></div>
            <div><dt>Bạn nhận mỗi lượt thuê</dt><dd>{priceWei ? `${formatEth(priceWei - (priceWei * BigInt(web3.platform.feeBps)) / 10000n)} ETH` : '—'}</dd></div>
            <div><dt>Giá bán đứt</dt><dd>{transferWei ? `${formatEth(transferWei)} ETH` : 'Không bán'}</dd></div>
            <div><dt>Hoa hồng bán lại</dt><dd>{form.royalty}%</dd></div>
            <div><dt>Phí nền tảng</dt><dd>{feePercent}%</dd></div>
          </dl>
          <Button
            variant="primary"
            size="lg"
            block
            icon="shieldCheck"
            disabled={web3.busy || web3.paused || web3.isBanned || hashing || draft.status === 'building'}
            onClick={submit}
          >
            Đăng ký lên blockchain
          </Button>
          {submitted && hasErrors && <span className="field-error">Hãy hoàn thiện các mục còn thiếu ở bên trái.</span>}
        </Card>
        <Notice tone="info" title="Điều gì được ghi lên chuỗi?">
          Tên, mô tả, mã băm SHA-256, định danh IPFS, giá và hoa hồng. File gốc không lên blockchain — nó được giữ trong kho và chỉ ví
          đang thuê hoặc sở hữu mới tải được. Bản xem trước là bản rút gọn (ảnh nhỏ có watermark, vài giây đầu, đoạn trích) ai cũng xem được.
        </Notice>
      </aside>
    </div>
  )
}

export default function Register() {
  const [mode, setMode] = useState('single')
  return (
    <>
      <PageHeader
        title="Đăng ký tác phẩm"
        description="Phát hành tác phẩm thành NFT bản quyền: xác lập mốc thời gian sở hữu, đặt giá cho thuê, giá bán và hoa hồng trọn đời."
      />
      <ConnectGate>
        <Tabs
          value={mode}
          onChange={setMode}
          tabs={[
            { value: 'single', label: 'Đăng ký một tác phẩm', icon: 'upload' },
            { value: 'bulk', label: 'Nhập theo danh sách', icon: 'layers' },
          ]}
        />
        {mode === 'single' ? <RegisterForm /> : <ImportWorks />}
      </ConnectGate>
    </>
  )
}
