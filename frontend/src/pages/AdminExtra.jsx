import { useEffect, useMemo, useState } from 'react'
import EventList from '../components/EventList.jsx'
import Icon from '../components/Icon.jsx'
import { Address, Badge, Button, Card, Empty, Eth, Notice, Stat } from '../components/ui.jsx'
import { AUCTION_STATUS, AUCTION_STATUS_META, CATEGORIES } from '../lib/config.js'
import { describeEvent } from '../lib/events.js'
import { downloadCsv, formatDateTime, formatEth, formatFileSize, formatRemaining, lower } from '../lib/format.js'
import { deletePreview, loadVaultStats, PREVIEW_LABELS } from '../lib/preview.js'
import { useNow, useUI, useWeb3 } from '../state/contexts.js'

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0n)

// ------------------------------------------------------------- đấu giá
export function AuctionsAdmin() {
  const web3 = useWeb3()
  const { confirm, openWork } = useUI()
  const now = useNow(1000) / 1000
  const [filter, setFilter] = useState('all')

  const rows = web3.auctions
    .filter((a) => filter === 'all' || a.status === Number(filter))
    .sort((a, b) => b.id - a.id)
  const active = web3.auctions.filter((a) => a.status === AUCTION_STATUS.ACTIVE)
  const due = active.filter((a) => a.endTime <= now)
  const locked = sum(active.filter((a) => a.bidCount > 0), (a) => a.highestBid)

  const cancel = async (auction) => {
    const ok = await confirm({
      title: `Hủy phiên đấu giá #${auction.id}`,
      message: auction.bidCount
        ? `Người đang dẫn đầu sẽ được hoàn ${formatEth(auction.highestBid)} ETH (tự rút về ví). NFT vẫn thuộc người bán.`
        : 'Phiên chưa có ai đặt giá. NFT vẫn thuộc người bán.',
      confirmLabel: 'Hủy phiên',
      danger: true,
    })
    if (ok) web3.send('Hủy phiên đấu giá', (c) => c.auction.cancelAuction(auction.id), `Đã hủy phiên #${auction.id}`)
  }

  const exportCsv = () => downloadCsv(
    'phien-dau-gia.csv',
    ['Phiên', 'Tác phẩm', 'Người bán', 'Giá khởi điểm (ETH)', 'Giá cao nhất (ETH)', 'Người dẫn đầu', 'Số lượt đặt', 'Kết thúc', 'Trạng thái'],
    rows.map((a) => [
      a.id, `#${a.tokenId} ${web3.worksById[a.tokenId]?.title || ''}`, a.seller, formatEth(a.startPrice, 6),
      a.bidCount ? formatEth(a.highestBid, 6) : '', a.highestBidder, a.bidCount, formatDateTime(a.endTime), AUCTION_STATUS_META[a.status]?.label,
    ]),
  )

  return (
    <>
      <div className="stat-row">
        <Stat icon="gavel" tone="info" label="Phiên đang mở" value={active.length} hint={`${due.length} phiên đã hết giờ chờ chốt`} />
        <Stat icon="award" tone="success" label="Phiên đã chốt" value={web3.auctionPlatform.settled} />
        <Stat icon="trending" label="Giá trị đã chốt" value={formatEth(web3.auctionPlatform.volume, 3)} unit="ETH" />
        <Stat icon="lock" tone="warning" label="Tiền đặt giá đang giữ" value={formatEth(locked)} unit="ETH" />
      </div>

      {due.length > 0 && (
        <Notice tone="warning" icon="clock" title={`${due.length} phiên đã hết giờ nhưng chưa được chốt`}>
          Bất kỳ ai cũng chốt được phiên đã hết giờ; Admin có thể chốt thay để tiền và NFT về đúng người.
        </Notice>
      )}

      <Card
        padded={false}
        title={`Tất cả phiên đấu giá (${rows.length})`}
        actions={
          <>
            <select className="input select input-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Mọi trạng thái</option>
              {Object.entries(AUCTION_STATUS_META).map(([value, meta]) => <option key={value} value={value}>{meta.label}</option>)}
            </select>
            <Button size="sm" icon="download" disabled={rows.length === 0} onClick={exportCsv}>CSV</Button>
          </>
        }
      >
        {rows.length === 0 ? (
          <p className="muted pad">Chưa có phiên đấu giá nào.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Phiên</th><th>Tác phẩm</th><th>Người bán</th><th className="num">Khởi điểm</th><th className="num">Cao nhất</th><th>Thời gian</th><th>Trạng thái</th><th className="num">Thao tác</th></tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const isActive = a.status === AUCTION_STATUS.ACTIVE
                  const ended = a.endTime <= now
                  const meta = AUCTION_STATUS_META[a.status]
                  return (
                    <tr key={a.id}>
                      <td>#{a.id}</td>
                      <td>
                        <button type="button" className="link" onClick={() => openWork(a.tokenId)}>{web3.worksById[a.tokenId]?.title || `#${a.tokenId}`}</button>
                        <div className="muted small">{a.bidCount} lượt đặt giá</div>
                      </td>
                      <td><Address address={a.seller} /></td>
                      <td className="num"><Eth value={a.startPrice} /></td>
                      <td className="num">
                        {a.bidCount ? <Eth value={a.highestBid} /> : <span className="muted">—</span>}
                        {a.highestBidder && <div className="muted small">{web3.displayName(a.highestBidder)}</div>}
                      </td>
                      <td>
                        {isActive && !ended ? `Còn ${formatRemaining(a.endTime - now)}` : formatDateTime(a.endTime)}
                      </td>
                      <td><Badge tone={isActive && ended ? 'warning' : meta?.tone}>{isActive && ended ? 'Hết giờ, chờ chốt' : meta?.label}</Badge></td>
                      <td className="num">
                        {isActive ? (
                          <div className="btn-row btn-row-end">
                            {ended && (
                              <Button size="sm" variant="primary" icon="check" disabled={web3.busy || web3.paused} onClick={() => web3.send('Chốt phiên đấu giá', (c) => c.auction.settle(a.id), `Đã chốt phiên #${a.id}`)}>
                                Chốt
                              </Button>
                            )}
                            <Button size="sm" variant="danger-soft" icon="x" disabled={web3.busy} onClick={() => cancel(a)}>Hủy</Button>
                          </div>
                        ) : <span className="muted small">—</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}

// ------------------------------------------------------------ tài chính
export function Finance() {
  const web3 = useWeb3()
  const { platform, auctionPlatform } = web3

  const report = useMemo(() => {
    const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c.name, { works: 0, rentals: 0, sales: 0, volume: 0n, fees: 0n }]))
    const bucket = (tokenId) => {
      const category = web3.worksById[tokenId]?.category
      return byCategory[category] || (byCategory[category || 'Lĩnh vực Khác'] ||= { works: 0, rentals: 0, sales: 0, volume: 0n, fees: 0n })
    }
    const source = { rent: { count: 0, volume: 0n, fees: 0n }, sale: { count: 0, volume: 0n, fees: 0n }, auction: { count: 0, volume: 0n, fees: 0n } }
    const authors = {}
    let royalties = 0n
    let tips = 0n
    const withdrawals = []

    for (const work of web3.works) bucket(work.id).works += 1
    for (const e of web3.events) {
      const a = e.args
      let kind = ''
      let amount = 0n
      if (e.name === 'UsageRightsPurchased') { kind = 'rent'; amount = a.price }
      else if (e.name === 'OwnershipTransferred' && a.price > 0n) { kind = 'sale'; amount = a.price }
      else if (e.name === 'AuctionSettled') { kind = 'auction'; amount = a.amount }
      else if (e.name === 'AuthorTipped') tips += a.amount
      else if (e.name === 'TreasuryWithdrawn' || e.name === 'FeesWithdrawn') withdrawals.push(e)
      if (!kind) continue

      const fee = a.platformFee ?? 0n
      source[kind].count += 1
      source[kind].volume += amount
      source[kind].fees += fee
      royalties += a.royaltyPaid ?? 0n
      const row = bucket(a.tokenId)
      row.volume += amount
      row.fees += fee
      if (kind === 'rent') row.rentals += 1
      else row.sales += 1
      const author = web3.worksById[a.tokenId]?.originalAuthor
      if (author) authors[lower(author)] = { address: author, volume: (authors[lower(author)]?.volume ?? 0n) + amount }
    }

    const compare = (x, y) => (y.volume > x.volume ? 1 : y.volume < x.volume ? -1 : 0)
    return {
      byCategory: Object.entries(byCategory).map(([name, row]) => ({ name, ...row })),
      source,
      royalties,
      tips,
      withdrawals,
      topWorks: [...web3.works].filter((w) => w.volume > 0n).sort(compare).slice(0, 5),
      topAuthors: Object.values(authors).sort(compare).slice(0, 5),
    }
  }, [web3.works, web3.worksById, web3.events])

  const totalVolume = platform.volume + auctionPlatform.volume
  const totalFees = report.source.rent.fees + report.source.sale.fees + report.source.auction.fees
  const maxVolume = report.byCategory.reduce((max, row) => (row.volume > max ? row.volume : max), 0n)
  const SOURCES = [['rent', 'Cho thuê'], ['sale', 'Mua đứt & trả giá'], ['auction', 'Đấu giá']]

  const exportCsv = () => downloadCsv(
    'bao-cao-tai-chinh.csv',
    ['Nhóm', 'Hạng mục', 'Số tác phẩm', 'Lượt thuê', 'Lượt bán', 'Giá trị giao dịch (ETH)', 'Phí nền tảng (ETH)'],
    [
      ...SOURCES.map(([key, label]) => ['Nguồn thu', label, '', key === 'rent' ? report.source[key].count : '', key === 'rent' ? '' : report.source[key].count, formatEth(report.source[key].volume, 6), formatEth(report.source[key].fees, 6)]),
      ...report.byCategory.map((row) => ['Lĩnh vực', row.name, row.works, row.rentals, row.sales, formatEth(row.volume, 6), formatEth(row.fees, 6)]),
      ['Tổng', 'Toàn hệ thống', platform.worksCount, platform.rentals, platform.sales + auctionPlatform.settled, formatEth(totalVolume, 6), formatEth(totalFees, 6)],
    ],
  )

  return (
    <>
      <div className="stat-row">
        <Stat icon="trending" tone="info" label="Tổng giá trị giao dịch" value={formatEth(totalVolume, 3)} unit="ETH" />
        <Stat icon="coins" tone="success" label="Phí nền tảng đã thu" value={formatEth(totalFees)} unit="ETH" hint={`Còn trong quỹ ${formatEth(platform.treasury + auctionPlatform.feeBalance)} ETH`} />
        <Stat icon="award" tone="warning" label="Hoa hồng trả tác giả gốc" value={formatEth(report.royalties)} unit="ETH" />
        <Stat icon="gift" label="Tiền ủng hộ tác giả" value={formatEth(report.tips)} unit="ETH" hint="Không thu phí" />
      </div>

      <div className="two-col">
        <Card title="Nguồn thu theo nghiệp vụ" actions={<Button size="sm" icon="download" onClick={exportCsv}>Xuất báo cáo CSV</Button>}>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nghiệp vụ</th><th className="num">Số lượt</th><th className="num">Giá trị</th><th className="num">Phí thu được</th></tr></thead>
              <tbody>
                {SOURCES.map(([key, label]) => (
                  <tr key={key}>
                    <td>{label}</td>
                    <td className="num">{report.source[key].count}</td>
                    <td className="num"><Eth value={report.source[key].volume} /></td>
                    <td className="num"><Eth value={report.source[key].fees} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Doanh số theo lĩnh vực">
          <div className="fin-bars">
            {report.byCategory.map((row) => (
              <div key={row.name} className="fin-bar-row">
                <span className="fin-bar-label">{row.name}<small>{row.works} tác phẩm · {row.rentals} thuê · {row.sales} bán</small></span>
                <span className="fin-bar-track"><span className="fin-bar-fill" style={{ width: `${maxVolume > 0n ? Number((row.volume * 100n) / maxVolume) : 0}%` }} /></span>
                <span className="fin-bar-value">{formatEth(row.volume, 3)} ETH</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="two-col">
        <Card padded={false} title="Tác phẩm doanh số cao nhất">
          {report.topWorks.length === 0 ? <p className="muted pad">Chưa có giao dịch.</p> : (
            <table className="table">
              <tbody>
                {report.topWorks.map((work, index) => (
                  <tr key={work.id}>
                    <td>{index + 1}</td>
                    <td>{work.title}<div className="muted small">{work.category} · {work.rentCount} thuê · {work.saleCount} bán</div></td>
                    <td className="num"><Eth value={work.volume} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card padded={false} title="Tác giả có doanh số cao nhất">
          {report.topAuthors.length === 0 ? <p className="muted pad">Chưa có giao dịch.</p> : (
            <table className="table">
              <tbody>
                {report.topAuthors.map((author, index) => (
                  <tr key={author.address}>
                    <td>{index + 1}</td>
                    <td><Address address={author.address} /></td>
                    <td className="num"><Eth value={author.volume} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <Card padded={false} title={`Lịch sử rút quỹ (${report.withdrawals.length})`}>
        <EventList events={report.withdrawals} emptyText="Admin chưa rút quỹ lần nào." />
      </Card>
    </>
  )
}

// ----------------------------------------------------- nhật ký quản trị
const AUDIT_FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'moderation', label: 'Kiểm duyệt nội dung' },
  { value: 'users', label: 'Tài khoản' },
  { value: 'system', label: 'Hệ thống & phí' },
  { value: 'treasury', label: 'Quỹ' },
]

export function AuditLog() {
  const web3 = useWeb3()
  const [filter, setFilter] = useState('all')

  // Chỉ những thao tác do Admin thực hiện
  const entries = useMemo(() => web3.events.flatMap((event) => {
    const a = event.args
    let type = ''
    if (event.name === 'DisputeResolved') type = 'moderation'
    else if (event.name === 'WorkStatusChanged' && lower(a.by) === lower(web3.admin)) type = 'moderation'
    else if (event.name === 'AuctionCancelled' && lower(a.by) === lower(web3.admin)) type = 'moderation'
    else if (event.name === 'UserBanStatusChanged') type = 'users'
    else if (['PausedStateChanged', 'PlatformFeeUpdated', 'AdminTransferStarted', 'AdminTransferred'].includes(event.name)) type = 'system'
    else if (event.name === 'TreasuryWithdrawn' || event.name === 'FeesWithdrawn') type = 'treasury'
    return type ? [{ event, type }] : []
  }), [web3.events, web3.admin])

  const shown = entries.filter((entry) => filter === 'all' || entry.type === filter)

  const exportCsv = () => downloadCsv(
    'nhat-ky-quan-tri.csv',
    ['Khối', 'Thời gian', 'Thao tác', 'Tác phẩm', 'Nội dung', 'Giá trị (ETH)', 'Mã giao dịch'],
    shown.map(({ event }) => {
      const info = describeEvent(event, web3.displayName)
      return [
        event.blockNumber, event.timestamp ? formatDateTime(event.timestamp) : '', info.label,
        event.args.tokenId !== undefined ? `#${event.args.tokenId} ${web3.worksById[event.args.tokenId]?.title || ''}` : '',
        info.text, info.amount !== undefined ? formatEth(info.amount, 6) : '', event.txHash,
      ]
    }),
  )

  return (
    <>
      <div className="toolbar">
        <div className="chips">
          {AUDIT_FILTERS.map((f) => (
            <button key={f.value} type="button" className={`chip ${filter === f.value ? 'is-active' : ''}`} onClick={() => setFilter(f.value)}>
              {f.label}
              <span>{f.value === 'all' ? entries.length : entries.filter((e) => e.type === f.value).length}</span>
            </button>
          ))}
        </div>
        <Button icon="download" disabled={shown.length === 0} onClick={exportCsv}>Xuất CSV</Button>
      </div>
      <Card className="card-flush" padded={false}>
        <EventList events={shown.map((entry) => entry.event)} showWork emptyText="Chưa có thao tác quản trị nào được ghi nhận." />
      </Card>
      <p className="muted small">Mọi thao tác của Admin đều phát sự kiện on-chain nên không thể sửa hay xóa khỏi nhật ký này.</p>
    </>
  )
}

// --------------------------------------------------------------- kho file
export function Storage() {
  const web3 = useWeb3()
  const { confirm, openModal, openWork, toast } = useUI()
  const [stats, setStats] = useState(undefined) // undefined: đang tải, null: không có kho
  const [busy, setBusy] = useState('')

  const reload = () => loadVaultStats().then(setStats)
  useEffect(() => {
    let cancelled = false
    loadVaultStats().then((next) => { if (!cancelled) setStats(next) })
    return () => { cancelled = true }
  }, [web3.works.length])

  if (stats === undefined) return <div className="preview-loading"><span className="spinner" /></div>
  if (stats === null) {
    return <Empty icon="folder" title="Không kết nối được kho file">Kho file gốc chỉ chạy cùng máy chủ giao diện (npm start / npm run frontend).</Empty>
  }

  const rows = [...web3.works].sort((a, b) => b.id - a.id).map((work) => ({ work, file: stats[work.contentHash] || null }))
  const stored = rows.filter((row) => row.file)
  const totalBytes = stored.reduce((total, row) => total + row.file.size + (row.file.preview?.size || 0), 0)
  const registered = new Set(web3.works.map((w) => w.contentHash))
  const orphans = Object.keys(stats).filter((hash) => !registered.has(hash))

  const removePreview = async (work) => {
    const ok = await confirm({
      title: 'Gỡ bản xem trước công khai',
      message: `Khách sẽ không còn xem thử được “${work.title}”. File gốc và bản ghi on-chain không bị ảnh hưởng; chủ sở hữu có thể tạo lại.`,
      confirmLabel: 'Gỡ bản xem trước',
      danger: true,
    })
    if (!ok) return
    setBusy(work.contentHash)
    try {
      await deletePreview({ hash: work.contentHash, signMessage: web3.signMessage })
      await reload()
      toast('success', 'Đã gỡ bản xem trước')
    } catch (error) {
      toast('error', 'Không gỡ được bản xem trước', { detail: error?.code === 'ACTION_REJECTED' ? 'Bạn đã từ chối ký xác nhận.' : error.message })
    } finally {
      setBusy('')
    }
  }

  return (
    <>
      <div className="stat-row">
        <Stat icon="folder" label="File gốc trong kho" value={`${stored.length} / ${rows.length}`} hint={rows.length - stored.length ? `${rows.length - stored.length} tác phẩm thiếu file gốc` : 'Đủ file cho mọi tác phẩm'} tone={rows.length - stored.length ? 'warning' : 'success'} />
        <Stat icon="eye" tone="info" label="Có bản xem trước" value={stored.filter((row) => row.file.preview).length} hint="Công khai, không cần ví" />
        <Stat icon="box" label="Dung lượng sử dụng" value={formatFileSize(totalBytes)} />
        <Stat icon="alert" tone={orphans.length ? 'warning' : 'success'} label="File chưa đăng ký on-chain" value={orphans.length} hint="Tải lên nhưng giao dịch không thành công" />
      </div>

      <Card padded={false} title="File của từng tác phẩm" actions={<Button size="sm" icon="refresh" onClick={reload}>Tải lại</Button>}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>#</th><th>Tác phẩm</th><th>File gốc</th><th>Bản xem trước</th><th className="num">Thao tác</th></tr>
            </thead>
            <tbody>
              {rows.map(({ work, file }) => {
                const label = PREVIEW_LABELS[file?.preview?.kind]
                return (
                  <tr key={work.id}>
                    <td>{work.id}</td>
                    <td>
                      <button type="button" className="link" onClick={() => openWork(work.id)}>{work.title}</button>
                      <div className="muted small">{work.category}</div>
                    </td>
                    <td>
                      {file ? (
                        <>{formatFileSize(file.size)}<div className="muted small">{file.type}</div></>
                      ) : <Badge tone="warning" icon="alert">Thiếu trong kho</Badge>}
                    </td>
                    <td>
                      {file?.preview ? (
                        <Badge tone="info" icon={label?.icon}>{label?.verb} · {formatFileSize(file.preview.size)}</Badge>
                      ) : <span className="muted small">Chưa có</span>}
                    </td>
                    <td className="num">
                      <div className="btn-row btn-row-end">
                        {file && <Button size="sm" icon="eye" onClick={() => openModal('viewer', { workId: work.id })}>Xem gốc</Button>}
                        {file?.preview && (
                          <Button size="sm" variant="danger-soft" icon="trash" loading={busy === work.contentHash} onClick={() => removePreview(work)}>
                            Gỡ xem trước
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <p className="muted small">
        <Icon name="info" size={13} /> Admin xem được nội dung gốc để xét duyệt tranh chấp và gỡ được bản xem trước vi phạm; mọi yêu cầu đều phải ký bằng ví Admin.
      </p>
    </>
  )
}
