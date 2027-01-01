import { useState } from 'react'
import Icon from '../components/Icon.jsx'
import { Address, Button, Card, Cover, HashText, Notice, PageHeader, StatusBadge } from '../components/ui.jsx'
import { isSha256Hex, sha256Hex } from '../lib/files.js'
import { formatDateTime, formatFileSize } from '../lib/format.js'
import { useUI, useWeb3 } from '../state/contexts.js'

/**
 * Tra cứu công khai: một file (hoặc mã băm) đã được đăng ký bản quyền chưa.
 * File được băm ngay trong trình duyệt, không tải lên bất kỳ máy chủ nào.
 */
export default function Verify() {
  const web3 = useWeb3()
  const { openWork, openModal } = useUI()
  const [hashText, setHashText] = useState('')
  const [file, setFile] = useState(null)
  const [hashing, setHashing] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [checked, setChecked] = useState('')

  const check = (hash) => setChecked(hash.trim().toLowerCase())

  const onFile = async (picked) => {
    if (!picked) return
    setHashing(true)
    try {
      const hash = await sha256Hex(await picked.arrayBuffer())
      setFile({ name: picked.name, size: picked.size })
      setHashText(hash)
      check(hash)
    } finally {
      setHashing(false)
    }
  }

  // Dữ liệu sàn đã tải sẵn nên đối chiếu ngay, tương đương lời gọi `verifyByHash` của hợp đồng
  const match = checked ? web3.works.find((w) => w.contentHash === checked) : null
  const invalid = checked && !isSha256Hex(checked)

  return (
    <>
      <PageHeader
        title="Xác thực bản quyền"
        description="Kiểm tra một file có trùng khớp với tác phẩm nào đã đăng ký trên blockchain hay không. Ai cũng dùng được, không cần ví."
      />

      <div className="two-col">
        <Card title="1. Chọn file hoặc dán mã băm">
          <label
            className={`dropzone ${dragging ? 'is-dragging' : ''}`}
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
            {hashing ? <span className="spinner spinner-lg" /> : <Icon name="upload" size={28} />}
            <strong>{hashing ? 'Đang tính SHA-256…' : 'Kéo thả file vào đây hoặc bấm để chọn'}</strong>
            <span className="muted">File chỉ được băm trong trình duyệt của bạn, không gửi đi đâu cả.</span>
            {file && !hashing && (
              <span className="dropzone-file">
                <Icon name="file" size={15} /> {file.name} · {formatFileSize(file.size)}
              </span>
            )}
          </label>

          <div className="divider"><span>hoặc</span></div>

          <div className="inline-form">
            <input
              className="input mono"
              placeholder="Dán mã băm SHA-256 (64 ký tự hex)"
              value={hashText}
              spellCheck={false}
              onChange={(event) => {
                setHashText(event.target.value)
                setFile(null)
              }}
              onKeyDown={(event) => event.key === 'Enter' && check(hashText)}
            />
            <Button variant="primary" icon="search" disabled={!hashText.trim()} onClick={() => check(hashText)}>
              Tra cứu
            </Button>
          </div>
        </Card>

        <Card title="2. Kết quả">
          {!checked && (
            <div className="verify-idle">
              <Icon name="shieldCheck" size={40} />
              <p className="muted">Kết quả đối chiếu với sổ đăng ký on-chain sẽ hiện ở đây.</p>
            </div>
          )}
          {invalid && <Notice tone="danger" title="Mã băm không hợp lệ">SHA-256 phải gồm đúng 64 ký tự hex (0-9, a-f).</Notice>}
          {checked && !invalid && !match && (
            <>
              <Notice tone="warning" icon="alertCircle" title="Chưa có tác phẩm nào đăng ký nội dung này">
                Mã băm không tồn tại trong sổ đăng ký. Nếu đây là tác phẩm của bạn, hãy đăng ký để xác lập mốc thời gian sở hữu.
              </Notice>
              <HashText value={checked} head={24} tail={20} />
            </>
          )}
          {match && (
            <>
              <Notice tone="success" title="Nội dung đã được đăng ký bản quyền">
                Trùng khớp 100% với tác phẩm #{match.id}, đăng ký lúc {formatDateTime(match.createdAt)}.
              </Notice>
              <div className="verify-result">
                <Cover work={match} />
                <div>
                  <h3>{match.title}</h3>
                  <span className="muted">{match.category}</span>
                  <StatusBadge status={match.status} />
                </div>
              </div>
              <dl className="kv">
                <div><dt>Tác giả gốc</dt><dd><Address address={match.originalAuthor} copy /></dd></div>
                <div><dt>Chủ sở hữu hiện tại</dt><dd><Address address={match.owner} copy /></dd></div>
                <div><dt>SHA-256</dt><dd><HashText value={match.contentHash} head={20} tail={16} /></dd></div>
                <div><dt>Giao dịch đăng ký</dt><dd><HashText value={web3.registrationTx[match.id] || ''} head={14} tail={12} /></dd></div>
              </dl>
              <div className="btn-row">
                <Button variant="primary" icon="eye" onClick={() => openWork(match.id)}>Xem tác phẩm</Button>
                <Button icon="flag" onClick={() => openModal('flag', { workId: match.id })}>Báo cáo nếu bị đạo nhái</Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  )
}
