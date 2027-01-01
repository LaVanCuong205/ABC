import { useMemo, useState } from 'react'
import { ethers } from 'ethers'
import Icon from '../components/Icon.jsx'
import {
  Address, Badge, Button, Card, Empty, Eth, EthInput, Field, Notice, PageHeader, Stat, StatusBadge,
} from '../components/ui.jsx'
import EventList from '../components/EventList.jsx'
import {
  ADDRESSES, APPEAL, AUCTION_STATUS, CATEGORIES, CHAIN_ID, CHAIN_NAME, FLAG_THRESHOLD, LEASE_TERMS, MAX_ROYALTY, TRANSFER_COOLDOWN_DAYS,
} from '../lib/config.js'
import { bpsToPercent, downloadCsv, ethPlain, formatDateTime, formatEth, lower, parseEthInput, sameAddress } from '../lib/format.js'
import { useNow, useUI, useWeb3 } from '../state/contexts.js'
import { AuctionsAdmin, AuditLog, Finance, Storage } from './AdminExtra.jsx'

const ADMIN_EVENTS = new Set([
  'DisputeResolved', 'PausedStateChanged', 'PlatformFeeUpdated', 'TreasuryWithdrawn', 'FeesWithdrawn',
  'UserBanStatusChanged', 'AdminTransferStarted', 'AdminTransferred',
])

function Overview() {
  const web3 = useWeb3()
  const { confirm, navigate } = useUI()
  const now = useNow(30000) / 1000
  const { platform, auctionPlatform } = web3
  const activeAuctions = web3.auctions.filter((a) => a.status === AUCTION_STATUS.ACTIVE).length
  const pendingAppeals = web3.works.filter((w) => w.appealStatus === APPEAL.PENDING).length
  const openReports = web3.works.filter((w) => w.flagCount > 0 && w.appealStatus !== APPEAL.REJECTED).length
  const dueAuctions = web3.auctions.filter((a) => a.status === AUCTION_STATUS.ACTIVE && a.endTime <= now).length
  const funds = platform.treasury + auctionPlatform.feeBalance
  const todos = [
    pendingAppeals > 0 && { icon: 'message', tone: 'info', text: `${pendingAppeals} kháng nghị đang chờ bạn xét duyệt`, route: 'admin-disputes' },
    openReports - pendingAppeals > 0 && { icon: 'flag', tone: 'warning', text: `${openReports - pendingAppeals} tác phẩm bị báo cáo chưa xử lý`, route: 'admin-disputes' },
    dueAuctions > 0 && { icon: 'gavel', tone: 'warning', text: `${dueAuctions} phiên đấu giá đã hết giờ chờ chốt`, route: 'admin-auctions' },
    funds > 0n && { icon: 'coins', tone: 'success', text: `${formatEth(funds)} ETH phí nền tảng có thể rút`, route: 'admin-settings' },
    web3.pendingAdmin && { icon: 'shield', tone: 'info', text: `Đang chờ ${web3.displayName(web3.pendingAdmin)} nhận quyền Admin`, route: 'admin-settings' },
  ].filter(Boolean)
  const recent = web3.events.filter((e) => ADMIN_EVENTS.has(e.name)).slice(0, 6)
  const escrow = web3.works.reduce((total, w) => total + w.offers.reduce((s, o) => s + o.amount, 0n), 0n)

  const togglePause = async () => {
    const next = !web3.paused
    const ok = await confirm({
      title: next ? 'Tạm dừng khẩn cấp toàn hệ thống' : 'Mở lại hệ thống',
      message: next
        ? 'Mọi thao tác đăng ký, thuê, mua bán, đấu giá, báo cáo và chuyển NFT sẽ bị khóa. Người dùng vẫn rút được tiền ký quỹ.'
        : 'Giao dịch sẽ hoạt động trở lại bình thường.',
      confirmLabel: next ? 'Tạm dừng ngay' : 'Mở lại',
      danger: next,
    })
    if (ok) web3.send(next ? 'Tạm dừng hệ thống' : 'Mở lại hệ thống', (c) => c.manager.togglePause(next))
  }

  return (
    <>
      <div className="stat-row">
        <Stat icon="layers" label="Tác phẩm" value={platform.worksCount} hint={`${web3.works.filter((w) => w.isActive).length} đang hiển thị`} />
        <Stat icon="key" tone="success" label="Lượt thuê / lượt bán" value={`${platform.rentals} / ${platform.sales + auctionPlatform.settled}`} />
        <Stat icon="trending" tone="info" label="Tổng giá trị giao dịch" value={formatEth(platform.volume + auctionPlatform.volume, 3)} unit="ETH" />
        <Stat icon="coins" tone="warning" label="Quỹ nền tảng có thể rút" value={formatEth(platform.treasury + auctionPlatform.feeBalance)} unit="ETH" hint={`Phí hiện tại ${bpsToPercent(platform.feeBps)}%`} />
      </div>

      <div className="two-col">
        <Card title="Công tắc khẩn cấp" subtitle="Dùng khi phát hiện sự cố hoặc tấn công">
          <div className={`pause-state ${web3.paused ? 'is-paused' : ''}`}>
            <Icon name={web3.paused ? 'pause' : 'play'} size={22} />
            <div>
              <strong>{web3.paused ? 'Hệ thống đang TẠM DỪNG' : 'Hệ thống đang hoạt động'}</strong>
              <span className="muted">{web3.paused ? 'Chỉ còn các lệnh rút tiền và xét duyệt của Admin.' : 'Mọi giao dịch được xử lý bình thường.'}</span>
            </div>
          </div>
          <Button variant={web3.paused ? 'success' : 'danger'} block icon={web3.paused ? 'play' : 'pause'} disabled={web3.busy} onClick={togglePause}>
            {web3.paused ? 'Mở lại hệ thống' : 'Tạm dừng khẩn cấp'}
          </Button>
        </Card>

        <Card title="Tình hình vận hành">
          <dl className="kv">
            <div><dt>Báo cáo chờ xử lý</dt><dd>{web3.works.filter((w) => w.flagCount > 0 && w.appealStatus !== APPEAL.REJECTED).length} tác phẩm</dd></div>
            <div><dt>Kháng nghị chờ duyệt</dt><dd>{web3.works.filter((w) => w.appealStatus === APPEAL.PENDING).length}</dd></div>
            <div><dt>Phiên đấu giá đang mở</dt><dd>{activeAuctions}</dd></div>
            <div><dt>Tiền trả giá đang ký quỹ</dt><dd>{formatEth(escrow)} ETH</dd></div>
            <div><dt>Tổng phí đã thu (thuê + bán)</dt><dd>{formatEth(platform.feesCollected)} ETH</dd></div>
            <div><dt>Tài khoản đang bị khóa</dt><dd>{Object.values(web3.bans).filter(Boolean).length}</dd></div>
          </dl>
        </Card>
      </div>

      <div className="two-col">
        <Card title="Việc cần làm">
          {todos.length === 0 ? (
            <p className="muted pad">Không có việc nào đang chờ. Hệ thống vận hành ổn định.</p>
          ) : (
            <ul className="todo-list">
              {todos.map((todo) => (
                <li key={todo.text}>
                  <span className={`timeline-icon tone-${todo.tone}`}><Icon name={todo.icon} size={15} /></span>
                  <span>{todo.text}</span>
                  <Button size="sm" variant="ghost" icon="arrowRight" onClick={() => navigate(todo.route)}>Mở</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card padded={false} title="Thao tác quản trị gần đây" actions={<Button size="sm" variant="ghost" onClick={() => navigate('admin-audit')}>Xem tất cả</Button>}>
          <EventList events={recent} showWork emptyText="Chưa có thao tác quản trị nào." />
        </Card>
      </div>
    </>
  )
}

function Disputes() {
  const web3 = useWeb3()
  const { confirm, openModal, openWork } = useUI()
  const queue = web3.works
    .filter((w) => w.flagCount > 0 && w.appealStatus !== APPEAL.REJECTED)
    .sort((a, b) => Number(b.appealStatus === APPEAL.PENDING) - Number(a.appealStatus === APPEAL.PENDING) || b.flagCount - a.flagCount)

  const resolve = async (work, restore) => {
    const ok = await confirm({
      title: restore ? 'Bác báo cáo và khôi phục tác phẩm' : 'Xác nhận vi phạm bản quyền',
      message: restore
        ? `Toàn bộ cờ của “${work.title}” sẽ bị xóa, tác phẩm giao dịch lại bình thường.`
        : `“${work.title}” sẽ bị khóa và ẩn khỏi sàn. Chủ sở hữu không thể kháng nghị lại.`,
      confirmLabel: restore ? 'Khôi phục' : 'Khóa tác phẩm',
      danger: !restore,
    })
    if (ok) {
      web3.send(
        restore ? 'Khôi phục tác phẩm' : 'Khóa tác phẩm vi phạm',
        (c) => c.manager.resolveDispute(work.id, restore),
        restore ? 'Đã gỡ cờ và khôi phục tác phẩm' : 'Đã khóa tác phẩm vi phạm',
      )
    }
  }

  if (queue.length === 0) {
    return <Empty icon="checkCircle" title="Không có tranh chấp nào cần xử lý">Các báo cáo vi phạm và kháng nghị sẽ xuất hiện tại đây.</Empty>
  }

  return (
    <div className="stack">
      {queue.map((work) => {
        const flags = (web3.flagsByWork[work.id] || []).filter((f) => f.round === work.flagRound)
        const pending = work.appealStatus === APPEAL.PENDING
        return (
          <Card
            key={work.id}
            title={`#${work.id} · ${work.title}`}
            subtitle={`${work.category} · ${work.flagCount}/${FLAG_THRESHOLD} báo cáo · ${work.isActive ? 'đang tạm ngưng giao dịch' : 'đã ẩn khỏi sàn'}`}
            actions={<Badge tone={pending ? 'info' : 'warning'} icon={pending ? 'message' : 'flag'}>{pending ? 'Có kháng nghị chờ duyệt' : 'Chưa có kháng nghị'}</Badge>}
          >
            <div className="dispute">
              <div>
                <span className="label">Chủ sở hữu</span>
                <Address address={work.owner} copy />
              </div>
              <div>
                <span className="label">Nội dung báo cáo</span>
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
              </div>
              {pending && (
                <Notice tone="info" icon="message" title={`Kháng nghị của chủ sở hữu · ${formatDateTime(work.appealedAt)}`}>
                  “{work.appealReason}”
                </Notice>
              )}
              <div className="btn-row">
                <Button variant="success" icon="check" disabled={web3.busy} onClick={() => resolve(work, true)}>Bác báo cáo, khôi phục</Button>
                <Button variant="danger" icon="ban" disabled={web3.busy} onClick={() => resolve(work, false)}>Xác nhận vi phạm, khóa</Button>
                <Button icon="eye" onClick={() => openModal('viewer', { workId: work.id })}>Xem nội dung gốc</Button>
                <Button variant="ghost" icon="external" onClick={() => openWork(work.id)}>Chi tiết</Button>
              </div>
            </div>
          </Card>
        )
      })}
    </div>
  )
}

const WORK_STATUS_LABELS = {
  active: 'Đang hoạt động',
  flagged: 'Bị báo cáo',
  locked: 'Tạm khóa (3 cờ)',
  rejected: 'Vi phạm - đã khóa',
  delisted: 'Chủ sở hữu tự gỡ',
  removed: 'Admin đã gỡ',
}

function WorksTable() {
  const web3 = useWeb3()
  const { confirm, openModal, openWork } = useUI()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [category, setCategory] = useState('all')
  const text = query.trim().toLowerCase()
  const rows = web3.works
    .filter((w) => status === 'all' || w.status === status)
    .filter((w) => category === 'all' || w.category === category)
    .filter((w) => !text || w.title.toLowerCase().includes(text) || lower(w.owner).includes(text) || String(w.id) === text
      || web3.displayName(w.owner).toLowerCase().includes(text))
    .sort((a, b) => b.id - a.id)

  const exportCsv = () => downloadCsv(
    'danh-sach-tac-pham.csv',
    ['Mã', 'Tên tác phẩm', 'Lĩnh vực', 'Tác giả gốc', 'Chủ sở hữu', 'Trạng thái', 'Giá thuê (ETH)', 'Giá bán (ETH)', 'Lượt thuê', 'Lượt bán', 'Doanh số (ETH)', 'Số cờ', 'Ngày đăng ký', 'SHA-256'],
    rows.map((w) => [
      w.id, w.title, w.category, w.originalAuthor, w.owner, WORK_STATUS_LABELS[w.status] || w.status, formatEth(w.price, 6),
      w.transferPrice > 0n ? formatEth(w.transferPrice, 6) : '', w.rentCount, w.saleCount, formatEth(w.volume, 6), w.flagCount,
      formatDateTime(w.createdAt), w.contentHash,
    ]),
  )

  const forceRemove = async (work) => {
    const ok = await confirm({
      title: 'Cưỡng chế gỡ tác phẩm',
      message: `“${work.title}” sẽ bị ẩn khỏi sàn và chủ sở hữu không tự mở lại được.`,
      confirmLabel: 'Gỡ tác phẩm',
      danger: true,
    })
    if (ok) web3.send('Gỡ tác phẩm', (c) => c.manager.adminForceDelete(work.id), 'Đã gỡ tác phẩm khỏi sàn')
  }

  return (
    <Card
      padded={false}
      title={`Tác phẩm (${rows.length}/${web3.works.length})`}
      actions={
        <>
          <select className="input select input-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Lọc theo trạng thái">
            <option value="all">Mọi trạng thái</option>
            {Object.entries(WORK_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          <select className="input select input-sm" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Lọc theo lĩnh vực">
            <option value="all">Mọi lĩnh vực</option>
            {CATEGORIES.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </select>
          <div className="search search-sm">
            <Icon name="search" size={16} />
            <input placeholder="Tìm tên, mã số, ví…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <Button size="sm" icon="download" disabled={rows.length === 0} onClick={exportCsv}>CSV</Button>
        </>
      }
    >
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th>#</th><th>Tác phẩm</th><th>Chủ sở hữu</th><th>Trạng thái</th><th className="num">Doanh số</th><th className="num">Thao tác</th></tr>
          </thead>
          <tbody>
            {rows.map((work) => (
              <tr key={work.id}>
                <td>{work.id}</td>
                <td>
                  <button type="button" className="link" onClick={() => openWork(work.id)}>{work.title}</button>
                  <div className="muted small">{work.category}</div>
                </td>
                <td><Address address={work.owner} /></td>
                <td><StatusBadge status={work.status} /></td>
                <td className="num"><Eth value={work.volume} /></td>
                <td className="num">
                  <div className="btn-row btn-row-end">
                  <Button size="sm" icon="eye" onClick={() => openModal('viewer', { workId: work.id })}>Xem gốc</Button>
                  {work.isActive ? (
                    <Button size="sm" variant="danger-soft" icon="ban" disabled={web3.busy} onClick={() => forceRemove(work)}>Gỡ</Button>
                  ) : work.status !== 'delisted' ? (
                    <Button
                      size="sm"
                      icon="refresh"
                      disabled={web3.busy}
                      onClick={() => web3.send('Khôi phục tác phẩm', (c) => c.manager.resolveDispute(work.id, true), 'Đã khôi phục tác phẩm')}
                    >
                      Khôi phục
                    </Button>
                  ) : (
                    <span className="muted small">Chủ sở hữu tự gỡ</span>
                  )}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={6} className="muted">Không có tác phẩm nào khớp bộ lọc.</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function Users() {
  const web3 = useWeb3()
  const { confirm } = useUI()
  const [target, setTarget] = useState('')
  const [query, setQuery] = useState('')
  const [onlyBanned, setOnlyBanned] = useState(false)

  // Danh bạ người dùng suy ra từ sự kiện: ai đã đăng ký, thuê, mua, trả giá, báo cáo
  const users = useMemo(() => {
    const map = new Map()
    const touch = (address) => {
      if (!address || address === ethers.ZeroAddress) return null
      const key = lower(address)
      if (!map.has(key)) map.set(key, { address, owned: 0, created: 0, rentals: 0, flags: 0, spent: 0n, flagged: 0 })
      return map.get(key)
    }
    for (const w of web3.works) {
      const owner = touch(w.owner)
      owner.owned += 1
      if (w.flagCount > 0) owner.flagged += 1
      touch(w.originalAuthor).created += 1
    }
    for (const e of web3.events) {
      if (e.name === 'UsageRightsPurchased') {
        const renter = touch(e.args.renter)
        renter.rentals += 1
        renter.spent += e.args.price
      }
      if (e.name === 'OwnershipTransferred' && e.args.price > 0n) touch(e.args.to).spent += e.args.price
      if (e.name === 'AuctionSettled') touch(e.args.winner).spent += e.args.amount
      if (e.name === 'WorkFlagged') touch(e.args.reporter).flags += 1
      if (e.name === 'OfferMade' || e.name === 'BidPlaced') touch(e.args.bidder)
      if (e.name === 'UserBanStatusChanged') touch(e.args.user)
    }
    return [...map.values()].filter((u) => !sameAddress(u.address, web3.admin))
  }, [web3.works, web3.events, web3.admin])

  const setBan = async (address, banned) => {
    const ok = await confirm({
      title: banned ? 'Khóa tài khoản' : 'Mở khóa tài khoản',
      message: banned
        ? `Ví ${web3.displayName(address)} sẽ không thể đăng ký, thuê, mua, trả giá, đấu giá hay báo cáo. Tiền ký quỹ vẫn rút được.`
        : `Ví ${web3.displayName(address)} sẽ giao dịch lại bình thường.`,
      confirmLabel: banned ? 'Khóa' : 'Mở khóa',
      danger: banned,
    })
    if (!ok) return false
    return web3.send(banned ? 'Khóa tài khoản' : 'Mở khóa tài khoản', (c) => c.manager.setBanned(address, banned))
  }

  const targetValid = ethers.isAddress(target.trim())
  const text = query.trim().toLowerCase()
  const shown = users
    .filter((u) => !onlyBanned || web3.bans[lower(u.address)])
    .filter((u) => !text || lower(u.address).includes(text) || web3.displayName(u.address).toLowerCase().includes(text))

  const exportCsv = () => downloadCsv(
    'nguoi-dung.csv',
    ['Ví', 'Tên hiển thị', 'Đang sở hữu', 'Đã sáng tác', 'Lượt thuê', 'Đã chi (ETH)', 'Báo cáo đã gửi', 'Tác phẩm đang bị báo cáo', 'Trạng thái'],
    shown.map((u) => [
      u.address, web3.profileOf(u.address)?.name || '', u.owned, u.created, u.rentals, formatEth(u.spent, 6), u.flags, u.flagged,
      web3.bans[lower(u.address)] ? 'Bị khóa' : 'Bình thường',
    ]),
  )

  return (
    <div className="stack">
      <Card title="Khóa một địa chỉ ví bất kỳ">
        <div className="inline-form">
          <input className="input mono" placeholder="0x…" value={target} spellCheck={false} onChange={(e) => setTarget(e.target.value)} />
          <Button
            variant="danger"
            icon="ban"
            disabled={web3.busy || !targetValid || sameAddress(target.trim(), web3.admin)}
            onClick={async () => {
              if (await setBan(ethers.getAddress(target.trim()), true)) setTarget('')
            }}
          >
            Khóa ví
          </Button>
        </div>
      </Card>

      <Card
        padded={false}
        title={`Người dùng đã tương tác (${shown.length}/${users.length})`}
        actions={
          <>
            <button type="button" className={`chip chip-toggle ${onlyBanned ? 'is-active' : ''}`} onClick={() => setOnlyBanned((v) => !v)}>
              <Icon name="ban" size={14} /> Chỉ ví bị khóa
            </button>
            <div className="search search-sm">
              <Icon name="search" size={16} />
              <input placeholder="Tìm tên hoặc địa chỉ ví…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <Button size="sm" icon="download" disabled={shown.length === 0} onClick={exportCsv}>CSV</Button>
          </>
        }
      >
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Ví</th><th className="num">Sở hữu</th><th className="num">Sáng tác</th><th className="num">Lượt thuê</th><th className="num">Đã chi</th><th className="num">Báo cáo đã gửi</th><th className="num">Bị báo cáo</th><th>Trạng thái</th><th className="num">Thao tác</th></tr>
            </thead>
            <tbody>
              {shown.length === 0 && <tr><td colSpan={9} className="muted">Không có người dùng nào khớp bộ lọc.</td></tr>}
              {shown.map((user) => {
                const banned = Boolean(web3.bans[lower(user.address)])
                return (
                  <tr key={user.address}>
                    <td><Address address={user.address} copy /></td>
                    <td className="num">{user.owned}</td>
                    <td className="num">{user.created}</td>
                    <td className="num">{user.rentals}</td>
                    <td className="num"><Eth value={user.spent} /></td>
                    <td className="num">{user.flags}</td>
                    <td className="num">{user.flagged > 0 ? <Badge tone="warning">{user.flagged}</Badge> : 0}</td>
                    <td><Badge tone={banned ? 'danger' : 'success'}>{banned ? 'Bị khóa' : 'Bình thường'}</Badge></td>
                    <td className="num">
                      <Button size="sm" variant={banned ? 'secondary' : 'danger-soft'} icon={banned ? 'unlock' : 'ban'} disabled={web3.busy} onClick={() => setBan(user.address, !banned)}>
                        {banned ? 'Mở khóa' : 'Khóa'}
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}

function Settings() {
  const web3 = useWeb3()
  const { confirm } = useUI()
  const { platform, auctionPlatform } = web3
  const [fee, setFee] = useState(String(bpsToPercent(platform.feeBps)))
  const [amount, setAmount] = useState('')
  const [recipient, setRecipient] = useState('')
  const [newAdmin, setNewAdmin] = useState('')

  const feeNumber = Number(fee.replace(',', '.'))
  const feeBps = Math.round(feeNumber * 100)
  const feeValid = Number.isFinite(feeNumber) && feeBps >= 0 && feeBps <= 1000
  const amountWei = parseEthInput(amount)
  const to = recipient.trim() || web3.account
  const toValid = ethers.isAddress(to)
  const amountValid = amountWei !== null && amountWei > 0n && amountWei <= platform.treasury

  const transferAdmin = async () => {
    const address = ethers.getAddress(newAdmin.trim())
    const ok = await confirm({
      title: 'Đề cử Admin mới',
      message: `Ví ${address} phải tự bấm "Nhận quyền quản trị" để hoàn tất. Cho tới lúc đó bạn vẫn là Admin.`,
      confirmLabel: 'Đề cử',
      danger: true,
    })
    if (ok && (await web3.send('Đề cử Admin mới', (c) => c.manager.transferAdmin(address), 'Đã đề cử, chờ ví mới xác nhận'))) setNewAdmin('')
  }

  return (
    <div className="two-col">
      <Card title="Phí nền tảng" subtitle="Áp dụng cho thuê, mua đứt, trả giá và đấu giá">
        <Field label="Tỷ lệ phí" hint="Từ 0% đến tối đa 10% (giới hạn cứng trong hợp đồng)" error={feeValid ? '' : 'Phí phải từ 0 đến 10%'}>
          <div className="input-affix">
            <input className="input" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value.replace(/[^\d.,]/g, ''))} />
            <span>%</span>
          </div>
        </Field>
        <Button
          variant="primary"
          icon="check"
          disabled={web3.busy || !feeValid || feeBps === platform.feeBps}
          onClick={() => web3.send('Đổi phí nền tảng', (c) => c.manager.setPlatformFee(feeBps), `Phí nền tảng mới: ${feeBps / 100}%`)}
        >
          Lưu phí mới
        </Button>
      </Card>

      <Card title="Quỹ nền tảng" subtitle="Phí thu được nằm trong hợp đồng cho tới khi Admin rút">
        <dl className="kv">
          <div><dt>Quỹ thuê & mua bán</dt><dd>{formatEth(platform.treasury)} ETH</dd></div>
          <div><dt>Quỹ phí đấu giá</dt><dd>{formatEth(auctionPlatform.feeBalance)} ETH</dd></div>
        </dl>
        <div className="form-grid">
          <Field label="Số tiền rút" error={amount && !amountValid ? 'Vượt quá số dư quỹ' : ''}>
            <EthInput value={amount} onChange={setAmount} />
          </Field>
          <Field label="Ví nhận" hint="Để trống để rút về ví Admin" error={toValid ? '' : 'Địa chỉ không hợp lệ'}>
            <input className="input mono" placeholder="0x…" value={recipient} spellCheck={false} onChange={(e) => setRecipient(e.target.value)} />
          </Field>
        </div>
        <div className="btn-row">
          <Button
            variant="primary"
            icon="download"
            disabled={web3.busy || !amountValid || !toValid}
            onClick={async () => {
              if (await web3.send('Rút quỹ nền tảng', (c) => c.manager.withdrawTreasury(to, amountWei), 'Đã rút quỹ')) setAmount('')
            }}
          >
            Rút quỹ
          </Button>
          <Button size="sm" variant="ghost" disabled={platform.treasury === 0n} onClick={() => setAmount(ethPlain(platform.treasury))}>Rút toàn bộ</Button>
          <Button
            icon="gavel"
            disabled={web3.busy || auctionPlatform.feeBalance === 0n || !toValid}
            onClick={() => web3.send('Rút phí đấu giá', (c) => c.auction.withdrawFees(to, auctionPlatform.feeBalance), 'Đã rút phí đấu giá')}
          >
            Rút phí đấu giá
          </Button>
        </div>
      </Card>

      <Card title="Hợp đồng và tham số cố định" subtitle="Các giá trị này được ghi cứng trong hợp đồng, Admin không đổi được">
        <dl className="kv">
          <div><dt>CopyrightManager</dt><dd className="mono small">{ADDRESSES.manager}</dd></div>
          <div><dt>CopyrightAuction</dt><dd className="mono small">{ADDRESSES.auction}</dd></div>
          <div><dt>AuthorRegistry</dt><dd className="mono small">{ADDRESSES.registry}</dd></div>
          <div><dt>Mạng</dt><dd>{CHAIN_NAME} · chain {CHAIN_ID}</dd></div>
          <div><dt>Phí nền tảng tối đa</dt><dd>10%</dd></div>
          <div><dt>Hoa hồng tác giả tối đa</dt><dd>{MAX_ROYALTY}%</dd></div>
          <div><dt>Ngưỡng tự ẩn tác phẩm</dt><dd>{FLAG_THRESHOLD} báo cáo</dd></div>
          <div><dt>Khóa giao dịch sau chuyển nhượng</dt><dd>{TRANSFER_COOLDOWN_DAYS} ngày</dd></div>
          <div><dt>Chiết khấu thuê dài hạn</dt><dd>{LEASE_TERMS.filter((t) => t.discount).map((t) => `${t.months} tháng −${t.discount}%`).join(' · ')}</dd></div>
        </dl>
      </Card>

      <Card title="Chuyển quyền quản trị" subtitle="Quy trình 2 bước để không chuyển nhầm sang ví sai">
        <dl className="kv">
          <div><dt>Admin hiện tại</dt><dd><Address address={web3.admin} copy /></dd></div>
          <div><dt>Đang được đề cử</dt><dd>{web3.pendingAdmin ? <Address address={web3.pendingAdmin} copy /> : <span className="muted">Không có</span>}</dd></div>
        </dl>
        <Field label="Ví Admin mới" error={newAdmin.trim() && !ethers.isAddress(newAdmin.trim()) ? 'Địa chỉ không hợp lệ' : ''}>
          <input className="input mono" placeholder="0x…" value={newAdmin} spellCheck={false} onChange={(e) => setNewAdmin(e.target.value)} />
        </Field>
        <Button variant="danger" icon="shield" disabled={web3.busy || !ethers.isAddress(newAdmin.trim())} onClick={transferAdmin}>
          Đề cử Admin mới
        </Button>
      </Card>
    </div>
  )
}

const SECTIONS = {
  admin: { title: 'Tổng quan', description: 'Tình hình vận hành, việc cần xử lý và công tắc khẩn cấp của toàn hệ thống.', Component: Overview },
  'admin-disputes': { title: 'Tranh chấp bản quyền', description: 'Xét duyệt báo cáo vi phạm và kháng nghị của chủ sở hữu.', Component: Disputes },
  'admin-works': { title: 'Quản lý tác phẩm', description: 'Tra cứu, lọc, xuất danh sách, xem nội dung gốc và cưỡng chế gỡ / khôi phục tác phẩm.', Component: WorksTable },
  'admin-users': { title: 'Quản lý người dùng', description: 'Danh bạ ví đã tương tác, mức chi tiêu, lịch sử báo cáo và khóa / mở khóa tài khoản.', Component: Users },
  'admin-auctions': { title: 'Giám sát đấu giá', description: 'Theo dõi mọi phiên, chốt phiên đã hết giờ và hủy phiên có dấu hiệu bất thường.', Component: AuctionsAdmin },
  'admin-finance': { title: 'Báo cáo tài chính', description: 'Doanh số, phí nền tảng, hoa hồng tác giả theo nghiệp vụ và theo lĩnh vực.', Component: Finance },
  'admin-audit': { title: 'Nhật ký quản trị', description: 'Toàn bộ thao tác của Admin được ghi bất biến trên blockchain.', Component: AuditLog },
  'admin-storage': { title: 'Kho file và bản xem trước', description: 'Kiểm tra file gốc, dung lượng kho và gỡ bản xem trước vi phạm.', Component: Storage },
  'admin-settings': { title: 'Cấu hình và quỹ', description: 'Phí nền tảng, rút quỹ, tham số hợp đồng và chuyển quyền quản trị.', Component: Settings },
}

export default function Admin() {
  const web3 = useWeb3()
  const { route } = useUI()

  if (!web3.isAdmin) {
    return (
      <Empty icon="lock" title="Khu vực dành cho Admin">
        Chỉ ví quản trị của hợp đồng mới truy cập được trang này.
        {web3.admin && <> Admin hiện tại: <code>{web3.admin}</code></>}
      </Empty>
    )
  }

  const section = SECTIONS[route] || SECTIONS.admin
  return (
    <>
      <PageHeader title={section.title} description={section.description} />
      <section.Component />
    </>
  )
}
