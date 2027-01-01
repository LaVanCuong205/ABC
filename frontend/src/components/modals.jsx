import { useEffect, useState } from 'react'
import { ethers } from 'ethers'
import Icon from './Icon.jsx'
import { RichText } from './Preview.jsx'
import { Address, Avatar, Badge, Button, Eth, EthInput, Field, HashText, Modal, Notice } from './ui.jsx'
import {
  ADDRESSES, APP_NAME, AUCTION_DURATIONS, CATEGORIES, CHAIN_ID, CHAIN_NAME, FLAG_REASONS, FLAG_THRESHOLD,
  TRANSFER_COOLDOWN_DAYS,
} from '../lib/config.js'
import { isTextPreviewable, loadOriginalFile, sha256Hex } from '../lib/files.js'
import { byteLength, MAX_DESCRIPTION_BYTES, MAX_TITLE_BYTES } from '../lib/importList.js'
import { textFormat } from '../lib/preview.js'
import {
  bpsToPercent, downloadBlob, escapeHtml, ethPlain, formatDateTime, formatEth, formatFileSize, parseEthInput,
  safeExternalUrl, sameAddress, shortAddress,
} from '../lib/format.js'
import { useNow, useUI, useWeb3 } from '../state/contexts.js'
import { useWorkActions } from '../state/useWorkActions.js'

// ------------------------------------------------------------------- ví
function WalletModal({ onClose }) {
  const web3 = useWeb3()
  const pick = async (connect) => {
    if ((await connect()) !== false) onClose()
  }

  return (
    <Modal size="sm" title="Kết nối ví" subtitle={`Mạng ${CHAIN_NAME} · chain ${CHAIN_ID}`} onClose={onClose}>
      <button type="button" className="option" onClick={() => pick(web3.connectMetaMask)}>
        <span className="option-icon"><Icon name="wallet" size={20} /></span>
        <span>
          <strong>MetaMask</strong>
          <small>{web3.hasMetaMask ? 'Ví trình duyệt, tự ký mọi giao dịch' : 'Chưa phát hiện tiện ích MetaMask'}</small>
        </span>
        <Icon name="chevronRight" size={16} />
      </button>

      {web3.devAccounts.length > 0 && (
        <>
          <div className="divider"><span>Ví thử nghiệm của nút Hardhat</span></div>
          <p className="muted small">
            Dùng để demo nhanh nhiều vai trò mà không cần MetaMask. Chỉ có trên mạng local, khóa riêng do nút Hardhat giữ.
          </p>
          <div className="account-list">
            {web3.devAccounts.slice(0, 8).map((address, index) => (
              <button
                key={address}
                type="button"
                className={`option option-sm ${sameAddress(address, web3.account) ? 'is-active' : ''}`}
                onClick={() => pick(() => web3.connectDev(address))}
              >
                <Avatar address={address} size={26} />
                <span>
                  <strong>{web3.profileOf(address)?.name || `Tài khoản #${index}`}</strong>
                  <small>{shortAddress(address, 8, 6)}</small>
                </span>
                {sameAddress(address, web3.admin) && <Badge tone="danger">Admin</Badge>}
              </button>
            ))}
          </div>
        </>
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------- hồ sơ
function ProfileModal({ onClose }) {
  const web3 = useWeb3()
  const current = web3.profileOf(web3.account)
  const [name, setName] = useState(current?.name || '')
  const [bio, setBio] = useState(current?.bio || '')
  const [link, setLink] = useState(current?.link || '')
  const linkInvalid = link.trim() !== '' && !safeExternalUrl(link.trim())

  const save = async () => {
    const ok = await web3.send(
      'Cập nhật hồ sơ',
      (c) => c.registry.setProfile(name.trim(), bio.trim(), link.trim()),
      'Hồ sơ đã được lưu on-chain',
    )
    if (ok) onClose()
  }

  return (
    <Modal
      size="sm"
      title="Hồ sơ tác giả"
      subtitle="Tên hiển thị công khai thay cho địa chỉ ví"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Đóng</Button>
          <Button variant="primary" icon="check" disabled={web3.busy || !name.trim() || linkInvalid} onClick={save}>Lưu hồ sơ</Button>
        </>
      }
    >
      <div className="profile-head">
        <Avatar address={web3.account} size={52} />
        <div>
          <strong>{name.trim() || 'Chưa đặt tên'}</strong>
          <code>{shortAddress(web3.account, 10, 8)}</code>
        </div>
      </div>
      <Field label="Tên hiển thị" required>
        <input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Nguyễn Văn A" />
      </Field>
      <Field label="Giới thiệu" hint={`${bio.length}/400`}>
        <textarea className="input" rows={3} maxLength={400} value={bio} onChange={(e) => setBio(e.target.value)} />
      </Field>
      <Field label="Liên kết" error={linkInvalid ? 'Liên kết phải bắt đầu bằng http:// hoặc https://' : ''}>
        <input className="input" maxLength={200} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" />
      </Field>
    </Modal>
  )
}

// ------------------------------------------------------- giấy chứng nhận
function printCertificate({ heading, rows, note }) {
  const win = window.open('', '_blank', 'width=900,height=760')
  if (!win) return false
  const body = rows
    .map(([label, value, mono]) => `<div class="row"><div class="label">${escapeHtml(label)}</div><div class="val ${mono ? 'mono' : ''}">${escapeHtml(value)}</div></div>`)
    .join('')
  // Mọi dữ liệu do người dùng nhập (tên tác phẩm, CID...) đều được escape trước khi đưa vào HTML
  win.document.write(`<!DOCTYPE html><html lang="vi"><head><meta charset="UTF-8"><title>${escapeHtml(heading)}</title><style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; }
    .sheet { border: 3px double #4f46e5; padding: 28px 32px; min-height: 255mm; display: flex; flex-direction: column; justify-content: space-between; }
    .head { text-align: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { font-size: 12px; letter-spacing: 3px; color: #4f46e5; font-weight: 700; text-transform: uppercase; }
    h1 { margin: 8px 0 6px; font-size: 24px; }
    .ok { font-size: 13px; color: #059669; font-weight: 700; }
    .row { margin-bottom: 10px; padding: 9px 14px; border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; }
    .label { font-size: 10px; font-weight: 700; color: #64748b; letter-spacing: 1px; margin-bottom: 3px; text-transform: uppercase; }
    .val { font-size: 14px; word-break: break-all; }
    .mono { font-family: Consolas, monospace; font-size: 12.5px; }
    .foot { margin-top: 20px; display: flex; justify-content: space-between; font-size: 12px; color: #475569; border-top: 1px dashed #cbd5e1; padding-top: 12px; }
    .hint { background: #eef2ff; color: #3730a3; padding: 10px; text-align: center; font-size: 13px; margin-bottom: 12px; border-radius: 6px; }
    @media print { .hint { display: none; } }
  </style></head><body>
    <div class="hint">Trong hộp thoại in, chọn Đích là <b>Lưu dưới dạng PDF</b> để tải file PDF.</div>
    <div class="sheet"><div>
      <div class="head"><div class="brand">${escapeHtml(APP_NAME)} Registry</div><h1>${escapeHtml(heading)}</h1><div class="ok">✓ Đã xác thực trên hợp đồng thông minh</div></div>
      ${body}
    </div><div class="foot"><span>${escapeHtml(note)}</span><span>Ngày xuất: ${escapeHtml(new Date().toLocaleString('vi-VN'))}</span></div></div>
    <script>window.onload = function () { window.focus(); window.print(); }</script>
  </body></html>`)
  win.document.close()
  return true
}

function CertificateModal({ workId, kind = 'ownership', onClose }) {
  const web3 = useWeb3()
  const { toast } = useUI()
  const work = web3.worksById[workId]
  if (!work) return null

  const isLicense = kind === 'license'
  const state = web3.userState(work.id)
  const heading = isLicense ? 'Giấy phép sử dụng tác phẩm số' : 'Giấy chứng nhận bản quyền số'
  const rows = [
    ['Mã tài sản (Token ID)', `#${work.id}`, true],
    ['Tên tác phẩm', work.title],
    ['Lĩnh vực', work.category],
    ['Thời gian đăng ký', formatDateTime(work.createdAt)],
    ['Ví tác giả gốc', work.originalAuthor, true],
    ['Chủ sở hữu hiện tại', work.owner, true],
    ...(isLicense
      ? [
          ['Bên được cấp phép', web3.account, true],
          ['Hiệu lực giấy phép đến', state?.expiry ? formatDateTime(state.expiry) : 'Không xác định'],
        ]
      : [['Hoa hồng tác giả gốc', `${work.royaltyPercent}% mỗi lần bán lại (ERC-2981)`]]),
    ['Mã băm nội dung (SHA-256)', work.contentHash, true],
    ['Định danh IPFS', work.uri, true],
    ['Giao dịch đăng ký', web3.registrationTx[work.id] || 'Đã xác nhận on-chain', true],
    ['Hợp đồng thông minh', `${ADDRESSES.manager} (${CHAIN_NAME}, chain ${CHAIN_ID})`, true],
  ]

  const print = () => {
    const ok = printCertificate({
      heading,
      rows,
      note: isLicense ? 'Giấy phép không độc quyền, có thời hạn' : 'Chứng nhận quyền sở hữu NFT ERC-721',
    })
    if (!ok) toast('error', 'Trình duyệt đang chặn cửa sổ bật lên', { detail: 'Hãy cho phép popup để in / lưu PDF.' })
  }

  return (
    <Modal
      title={heading}
      subtitle="Dữ liệu lấy trực tiếp từ blockchain"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Đóng</Button>
          <Button variant="primary" icon="printer" onClick={print}>In / Lưu PDF</Button>
        </>
      }
    >
      <div className="certificate">
        <div className="certificate-seal">
          <Icon name={isLicense ? 'key' : 'award'} size={30} />
          <span>Đã xác thực trên hợp đồng thông minh</span>
        </div>
        <dl className="kv">
          {rows.map(([label, value, mono]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className={mono ? 'mono' : ''}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------ xem nội dung gốc
function ViewerModal({ workId, onClose }) {
  const web3 = useWeb3()
  const work = web3.worksById[workId]
  const [state, setState] = useState({ phase: 'loading' })
  const [check, setCheck] = useState(null)
  const { account, signMessage } = web3
  const isOwner = sameAddress(work?.owner, account)

  useEffect(() => {
    if (!work) return undefined
    let cancelled = false
    let objectUrl = ''

    const load = async () => {
      try {
        // Chỉ chủ sở hữu mới dùng bản lưu cục bộ; người thuê luôn phải qua kho có kiểm tra quyền
        const file = await loadOriginalFile({ work, account, signMessage, preferLocal: isOwner })
        if (cancelled) return
        if (!file) return setState({ phase: 'missing' })

        const verified = (await sha256Hex(file.buffer)) === work.contentHash
        const blob = new Blob([file.buffer], { type: file.type })
        objectUrl = URL.createObjectURL(blob)
        const text = isTextPreviewable(file.type, file.name) && file.size <= 2 * 1024 * 1024
          ? new TextDecoder('utf-8').decode(file.buffer)
          : null
        if (!cancelled) setState({ phase: 'ready', file, blob, objectUrl, text, verified })
      } catch (error) {
        if (!cancelled) setState({ phase: 'error', message: error?.code === 'ACTION_REJECTED' ? 'Bạn đã từ chối ký xác nhận quyền truy cập.' : error.message })
      }
    }
    load()

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
    // Chỉ tải lại khi đổi tác phẩm hoặc đổi ví
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [work?.id, account])

  if (!work) return null

  const verifyOther = async (file) => {
    if (!file) return
    const hash = await sha256Hex(await file.arrayBuffer())
    setCheck({ name: file.name, hash, match: hash === work.contentHash })
  }

  const downloadProof = () => {
    const lines = [
      `${APP_NAME} - Chung tu doi chieu SHA-256`,
      `Token ID       : #${work.id}`,
      `Ten tac pham   : ${work.title}`,
      `Tac gia goc    : ${work.originalAuthor}`,
      `Chu so huu     : ${work.owner}`,
      `IPFS           : ${work.uri}`,
      `Hop dong       : ${ADDRESSES.manager} (chain ${CHAIN_ID})`,
      '',
      `${work.contentHash}  *${state.file?.name || work.title}`,
    ]
    downloadBlob(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }), `token-${work.id}.sha256.txt`)
  }

  const { file } = state
  return (
    <Modal size="lg" title="Nội dung gốc" subtitle={`#${work.id} · ${work.title}`} onClose={onClose}>
      {state.phase === 'loading' && (
        <div className="viewer-status">
          <span className="spinner spinner-lg" />
          <strong>Đang xác minh quyền truy cập…</strong>
          <span className="muted">Ký thông điệp trong ví để chứng minh bạn đang thuê hoặc sở hữu tác phẩm. Việc ký không tốn gas.</span>
        </div>
      )}
      {state.phase === 'error' && <Notice tone="danger" title="Không mở được nội dung">{state.message}</Notice>}
      {state.phase === 'missing' && (
        <Notice tone="warning" title="Kho file chưa có bản lưu của tác phẩm này">
          Tác giả đăng ký trên một máy khác hoặc kho đã bị xóa. Bạn vẫn có thể lấy file qua IPFS rồi đối chiếu mã băm bên dưới.
        </Notice>
      )}

      {state.phase === 'ready' && (
        <>
          <Notice tone={state.verified ? 'success' : 'danger'} title={state.verified ? 'Nội dung khớp 100% với mã băm on-chain' : 'Cảnh báo: nội dung KHÔNG khớp mã băm on-chain'}>
            {file.name} · {formatFileSize(file.size)} · {file.type}
            {file.source === 'local' ? ' · bản lưu trên trình duyệt của bạn' : ' · tải từ kho sau khi kiểm tra quyền trên blockchain'}
          </Notice>
          <div className="viewer">
            {file.type.startsWith('image/') && <img src={state.objectUrl} alt={file.name} />}
            {file.type === 'application/pdf' && <iframe src={state.objectUrl} title={file.name} />}
            {file.type.startsWith('audio/') && <audio controls src={state.objectUrl} />}
            {file.type.startsWith('video/') && <video controls playsInline src={state.objectUrl} />}
            {state.text !== null && !file.type.startsWith('image/') && <RichText text={state.text} format={textFormat(file.type, file.name)} />}
            {state.text === null && !/^(image|audio|video)\//.test(file.type) && file.type !== 'application/pdf' && (
              <p className="muted pad">Định dạng này không xem trước được. Hãy tải file về máy.</p>
            )}
          </div>
          <div className="btn-row">
            <Button variant="primary" icon="download" onClick={() => downloadBlob(state.blob, file.name)}>Tải file gốc</Button>
            <Button icon="file" onClick={downloadProof}>Tải chứng từ SHA-256</Button>
          </div>
        </>
      )}

      <div className="panel">
        <div className="panel-title"><Icon name="hash" size={18} /> Đối chiếu một file bất kỳ</div>
        <HashText value={work.contentHash} head={24} tail={20} />
        <input className="input" type="file" onChange={(e) => verifyOther(e.target.files?.[0])} />
        {check && (
          <Notice tone={check.match ? 'success' : 'danger'} title={check.match ? `“${check.name}” khớp với bản gốc` : `“${check.name}” KHÔNG khớp bản gốc`}>
            <code className="break">{check.hash}</code>
          </Notice>
        )}
      </div>
    </Modal>
  )
}

// ------------------------------------------------------ báo cáo, kháng nghị
function FlagModal({ workId, onClose }) {
  const web3 = useWeb3()
  const actions = useWorkActions()
  const work = web3.worksById[workId]
  const [reason, setReason] = useState('')
  if (!work) return null
  const already = web3.userState(work.id)?.hasFlagged

  const submit = async () => {
    if (!actions.ready()) return
    const ok = await web3.send('Báo cáo vi phạm', (c) => c.manager.flagWork(work.id, reason.trim()), 'Đã ghi nhận báo cáo on-chain')
    if (ok) onClose()
  }

  return (
    <Modal
      title="Báo cáo vi phạm bản quyền"
      subtitle={`#${work.id} · ${work.title}`}
      tone="danger"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="danger" icon="flag" disabled={web3.busy || web3.paused || already || !reason.trim()} onClick={submit}>
            Gửi báo cáo
          </Button>
        </>
      }
    >
      <Notice tone="warning">
        Báo cáo được ghi công khai kèm địa chỉ ví của bạn. Khi có báo cáo, giao dịch tạm ngưng; đủ {FLAG_THRESHOLD} báo cáo tác phẩm bị ẩn
        chờ Admin xét duyệt.
      </Notice>
      {already && <Notice tone="info">Bạn đã báo cáo tác phẩm này trong vòng xét duyệt hiện tại.</Notice>}
      <div className="chips">
        {FLAG_REASONS.map((text) => (
          <button key={text} type="button" className={`chip ${reason === text ? 'is-active' : ''}`} onClick={() => setReason(text)}>
            {text}
          </button>
        ))}
      </div>
      <Field label="Lý do chi tiết" required hint={`${reason.length}/500`}>
        <textarea className="input" rows={4} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Mô tả bằng chứng vi phạm…" />
      </Field>
    </Modal>
  )
}

function AppealModal({ workId, onClose }) {
  const web3 = useWeb3()
  const work = web3.worksById[workId]
  const [reason, setReason] = useState('')
  if (!work) return null
  const flags = (web3.flagsByWork[work.id] || []).filter((f) => f.round === work.flagRound)

  const submit = async () => {
    const ok = await web3.send('Gửi kháng nghị', (c) => c.manager.submitAppeal(work.id, reason.trim()), 'Kháng nghị đã gửi tới Admin')
    if (ok) onClose()
  }

  return (
    <Modal
      title="Kháng nghị báo cáo vi phạm"
      subtitle={`#${work.id} · ${work.title}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" icon="send" disabled={web3.busy || web3.paused || !reason.trim()} onClick={submit}>Gửi kháng nghị</Button>
        </>
      }
    >
      <span className="label">Nội dung đang bị báo cáo ({flags.length})</span>
      <ul className="flag-list">
        {flags.map((flag) => (
          <li key={`${flag.reporter}-${flag.timestamp}`}>
            <Icon name="flag" size={15} />
            <div>
              <p>“{flag.reason}”</p>
              <span className="muted small">{web3.displayName(flag.reporter)} · {formatDateTime(flag.timestamp)}</span>
            </div>
          </li>
        ))}
      </ul>
      <Field label="Lý do kháng nghị" required hint={`${reason.length}/1000 · Mỗi vòng báo cáo chỉ kháng nghị được một lần`}>
        <textarea className="input" rows={5} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Trình bày bằng chứng chứng minh bạn là chủ bản quyền hợp lệ…" />
      </Field>
    </Modal>
  )
}

// ------------------------------------------------------------ khách hàng
function CustomersModal({ workId, onClose }) {
  const web3 = useWeb3()
  const now = useNow(60000) / 1000
  const work = web3.worksById[workId]
  if (!work) return null

  const rentals = web3.events.filter((e) => e.name === 'UsageRightsPurchased' && e.args.tokenId === work.id)
  const sales = web3.events.filter(
    (e) => e.args.tokenId === work.id && ((e.name === 'OwnershipTransferred' && e.args.price > 0n) || e.name === 'AuctionSettled'),
  )
  const rentalTotal = rentals.reduce((sum, e) => sum + e.args.price, 0n)

  return (
    <Modal size="lg" title="Khách hàng của tác phẩm" subtitle={`#${work.id} · ${work.title}`} onClose={onClose}>
      <div className="section-head">
        <h4>Lượt thuê ({rentals.length})</h4>
        <span className="muted">Tổng {formatEth(rentalTotal)} ETH</span>
      </div>
      {rentals.length === 0 ? (
        <p className="muted pad">Chưa có khách thuê.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Người thuê</th><th>Kỳ hạn</th><th>Thời điểm</th><th>Hết hạn</th><th className="num">Giá trị</th></tr></thead>
            <tbody>
              {rentals.map((e) => (
                <tr key={e.key}>
                  <td><Address address={e.args.renter} /></td>
                  <td>{e.args.months} tháng</td>
                  <td>{formatDateTime(e.timestamp)}</td>
                  <td>
                    {formatDateTime(e.args.expiry)}{' '}
                    <Badge tone={e.args.expiry > now ? 'success' : 'neutral'}>{e.args.expiry > now ? 'Còn hạn' : 'Hết hạn'}</Badge>
                  </td>
                  <td className="num"><Eth value={e.args.price} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="section-head">
        <h4>Lịch sử chuyển nhượng có trả tiền ({sales.length})</h4>
      </div>
      {sales.length === 0 ? (
        <p className="muted pad">Chưa có giao dịch mua bán.</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Hình thức</th><th>Người mua</th><th>Thời điểm</th><th className="num">Hoa hồng</th><th className="num">Giá trị</th></tr></thead>
            <tbody>
              {sales.map((e) => {
                const viaAuction = e.name === 'AuctionSettled'
                return (
                  <tr key={e.key}>
                    <td><Badge tone={viaAuction ? 'info' : 'warning'}>{viaAuction ? 'Đấu giá' : 'Mua đứt'}</Badge></td>
                    <td><Address address={viaAuction ? e.args.winner : e.args.to} /></td>
                    <td>{formatDateTime(e.timestamp)}</td>
                    <td className="num"><Eth value={e.args.royaltyPaid} /></td>
                    <td className="num"><Eth value={viaAuction ? e.args.amount : e.args.price} /></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

// ------------------------------------------------------------- sửa, giá
function EditPriceModal({ workId, onClose }) {
  const web3 = useWeb3()
  const work = web3.worksById[workId]
  const [rent, setRent] = useState(() => ethPlain(work?.price))
  const [sale, setSale] = useState(() => (work?.transferPrice > 0n ? ethPlain(work.transferPrice) : ''))
  if (!work) return null

  const rentWei = parseEthInput(rent)
  const saleWei = sale.trim() === '' ? 0n : parseEthInput(sale)
  const rentError = rentWei === null || rentWei <= 0n ? 'Giá thuê phải lớn hơn 0' : ''
  const saleError = saleWei === null ? 'Giá không hợp lệ' : saleWei > 0n && rentWei !== null && saleWei < rentWei ? 'Giá bán đứt phải ≥ giá thuê' : ''

  const save = async () => {
    const ok = await web3.send('Cập nhật giá', (c) => c.manager.updateWorkPrice(work.id, rentWei, saleWei), 'Đã cập nhật giá')
    if (ok) onClose()
  }

  return (
    <Modal
      size="sm"
      title="Cập nhật giá"
      subtitle={`#${work.id} · ${work.title}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" icon="check" disabled={web3.busy || Boolean(rentError || saleError)} onClick={save}>Lưu giá mới</Button>
        </>
      }
    >
      <Field label="Giá thuê mỗi 30 ngày" required error={rent && rentError}>
        <EthInput value={rent} onChange={setRent} />
      </Field>
      <Field label="Giá bán đứt" hint="Để trống nếu không muốn bán đứt" error={saleError}>
        <EthInput value={sale} onChange={setSale} placeholder="Không bán" />
      </Field>
    </Modal>
  )
}

function EditInfoModal({ workId, onClose }) {
  const web3 = useWeb3()
  const work = web3.worksById[workId]
  const [title, setTitle] = useState(work?.title || '')
  const [category, setCategory] = useState(work?.category || CATEGORIES[0].name)
  const [description, setDescription] = useState(work?.description || '')
  if (!work) return null

  const save = async () => {
    const ok = await web3.send(
      'Sửa thông tin tác phẩm',
      (c) => c.manager.updateWorkInfo(work.id, title.trim(), category, description.trim()),
      'Đã cập nhật thông tin',
    )
    if (ok) onClose()
  }

  return (
    <Modal
      title="Sửa thông tin tác phẩm"
      subtitle="Mã băm nội dung và định danh IPFS là bất biến, không thể sửa"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button
            variant="primary"
            icon="check"
            disabled={web3.busy || !title.trim() || byteLength(title.trim()) > MAX_TITLE_BYTES || byteLength(description.trim()) > MAX_DESCRIPTION_BYTES}
            onClick={save}
          >
            Lưu thay đổi
          </Button>
        </>
      }
    >
      <Field label="Tên tác phẩm" required error={byteLength(title.trim()) > MAX_TITLE_BYTES ? 'Tên quá dài (chữ có dấu chiếm 2–3 byte)' : ''} hint={`${byteLength(title)}/${MAX_TITLE_BYTES} byte`}>
        <input className="input" maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Lĩnh vực">
        <select className="input select" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
        </select>
      </Field>
      <Field label="Mô tả" error={byteLength(description.trim()) > MAX_DESCRIPTION_BYTES ? 'Mô tả quá dài' : ''} hint={`${byteLength(description)}/${MAX_DESCRIPTION_BYTES} byte`}>
        <textarea className="input" rows={5} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
    </Modal>
  )
}

// ---------------------------------------------------------------- đấu giá
function CreateAuctionModal({ workId, onClose }) {
  const web3 = useWeb3()
  const actions = useWorkActions()
  const work = web3.worksById[workId]
  const [startPrice, setStartPrice] = useState('')
  const [duration, setDuration] = useState(AUCTION_DURATIONS[2].seconds)
  if (!work) return null

  const startWei = parseEthInput(startPrice)
  const valid = startWei !== null && startWei > 0n

  const create = async () => {
    const ok = await web3.send(
      'Mở phiên đấu giá',
      (c) => c.auction.createAuction(work.id, startWei, duration),
      'Phiên đấu giá đã mở',
    )
    if (ok) onClose()
  }

  return (
    <Modal
      title="Mở phiên đấu giá quyền sở hữu"
      subtitle={`#${work.id} · ${work.title}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          {web3.auctionApproved ? (
            <Button variant="primary" icon="gavel" disabled={web3.busy || !valid} onClick={create}>Mở phiên</Button>
          ) : (
            <Button variant="primary" icon="unlock" disabled={web3.busy} onClick={actions.approveAuctionHouse}>Bước 1: Cấp quyền cho sàn</Button>
          )}
        </>
      }
    >
      <ol className="steps">
        <li className={web3.auctionApproved ? 'is-done' : 'is-current'}>
          <span>1</span>
          <div>
            <strong>Cấp quyền cho sàn đấu giá</strong>
            <p>NFT vẫn nằm trong ví của bạn; sàn chỉ được phép chuyển khi chốt phiên. Làm một lần cho mọi tác phẩm.</p>
          </div>
        </li>
        <li className={web3.auctionApproved ? 'is-current' : ''}>
          <span>2</span>
          <div>
            <strong>Đặt giá khởi điểm và thời lượng</strong>
            <p>Bước giá tối thiểu 5%. Đặt giá trong 2 phút cuối sẽ tự gia hạn thêm 2 phút.</p>
          </div>
        </li>
      </ol>
      <div className="form-grid">
        <Field label="Giá khởi điểm" required>
          <EthInput value={startPrice} onChange={setStartPrice} disabled={!web3.auctionApproved} />
        </Field>
        <Field label="Thời lượng">
          <select className="input select" value={duration} disabled={!web3.auctionApproved} onChange={(e) => setDuration(Number(e.target.value))}>
            {AUCTION_DURATIONS.map((d) => <option key={d.seconds} value={d.seconds}>{d.label}</option>)}
          </select>
        </Field>
      </div>
      <Notice tone="info">
        Khi chốt phiên: phí nền tảng {bpsToPercent(web3.platform.feeBps)}%
        {sameAddress(work.owner, work.originalAuthor) ? '' : `, hoa hồng ${work.royaltyPercent}% về tác giả gốc`}, phần còn lại về ví của bạn.
        Bạn chỉ hủy được phiên khi chưa có ai đặt giá.
      </Notice>
    </Modal>
  )
}

function TransferModal({ workId, onClose }) {
  const web3 = useWeb3()
  const { closeWork } = useUI()
  const work = web3.worksById[workId]
  const [to, setTo] = useState('')
  if (!work) return null

  const address = to.trim()
  const isValid = ethers.isAddress(address)
  const error = !address ? '' : !isValid ? 'Địa chỉ ví không hợp lệ' : sameAddress(address, web3.account) ? 'Không thể chuyển cho chính mình' : ''

  const submit = async () => {
    const ok = await web3.send(
      'Chuyển quyền sở hữu',
      (c) => c.manager.transferFrom(web3.account, ethers.getAddress(address), work.id),
      'Đã chuyển quyền sở hữu',
    )
    if (ok) {
      onClose()
      closeWork()
    }
  }

  return (
    <Modal
      size="sm"
      title="Tặng / chuyển quyền sở hữu"
      subtitle={`#${work.id} · ${work.title}`}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" icon="send" disabled={web3.busy || !isValid || Boolean(error)} onClick={submit}>Chuyển NFT</Button>
        </>
      }
    >
      <Notice tone="warning" title="Chuyển trực tiếp, không thu tiền">
        Người nhận trở thành chủ sở hữu mới. Giá bán đứt bị xóa và ví của bạn bị khóa giao dịch với tác phẩm này {TRANSFER_COOLDOWN_DAYS} ngày
        (chống giao dịch vòng). Bạn vẫn nhận hoa hồng nếu là tác giả gốc.
      </Notice>
      <Field label="Địa chỉ ví người nhận" required error={error}>
        <input className="input mono" value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" spellCheck={false} />
      </Field>
    </Modal>
  )
}

function TipModal({ workId, onClose }) {
  const web3 = useWeb3()
  const actions = useWorkActions()
  const work = web3.worksById[workId]
  const [amount, setAmount] = useState('0.005')
  if (!work) return null

  const wei = parseEthInput(amount)
  const self = sameAddress(work.originalAuthor, web3.account)

  const submit = async () => {
    if (!actions.ready()) return
    const ok = await web3.send(
      'Ủng hộ tác giả',
      (c) => c.manager.tipAuthor(work.id, { value: wei }),
      `Đã gửi ${formatEth(wei)} ETH tới tác giả`,
    )
    if (ok) onClose()
  }

  return (
    <Modal
      size="sm"
      title="Ủng hộ tác giả"
      subtitle="100% số tiền về ví tác giả gốc, không thu phí"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Hủy</Button>
          <Button variant="primary" icon="coins" disabled={web3.busy || web3.paused || self || !wei} onClick={submit}>Gửi ủng hộ</Button>
        </>
      }
    >
      <div className="tip-target">
        <span className="label">Người nhận</span>
        <Address address={work.originalAuthor} />
      </div>
      {self && <Notice tone="info">Bạn là tác giả gốc của tác phẩm này.</Notice>}
      <div className="chips">
        {['0.001', '0.005', '0.01', '0.05'].map((preset) => (
          <button key={preset} type="button" className={`chip ${amount === preset ? 'is-active' : ''}`} onClick={() => setAmount(preset)}>
            {preset} ETH
          </button>
        ))}
      </div>
      <Field label="Số tiền">
        <EthInput value={amount} onChange={setAmount} />
      </Field>
    </Modal>
  )
}

const MODALS = {
  wallet: WalletModal,
  profile: ProfileModal,
  certificate: CertificateModal,
  viewer: ViewerModal,
  flag: FlagModal,
  appeal: AppealModal,
  customers: CustomersModal,
  editPrice: EditPriceModal,
  editInfo: EditInfoModal,
  createAuction: CreateAuctionModal,
  transfer: TransferModal,
  tip: TipModal,
}

export default function ModalHost() {
  const { modal, closeModal } = useUI()
  if (!modal) return null
  const Component = MODALS[modal.type]
  return Component ? <Component {...modal.props} onClose={closeModal} /> : null
}
