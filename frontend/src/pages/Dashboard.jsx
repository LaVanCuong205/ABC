import { useMemo, useState } from 'react'
import { Address, Badge, Button, Card, ConnectGate, Empty, Eth, PageHeader, Stat, Tabs } from '../components/ui.jsx'
import { downloadCsv, formatDate, formatDateTime, formatEth, sameAddress } from '../lib/format.js'
import { useUI, useWeb3 } from '../state/contexts.js'

// Ba nguồn thu, gán màu cố định theo thứ tự bảng màu phân loại
const SOURCES = [
  { key: 'rent', label: 'Cho thuê', color: 'var(--series-1)' },
  { key: 'sale', label: 'Chuyển nhượng', color: 'var(--series-2)' },
  { key: 'royalty', label: 'Hoa hồng & ủng hộ', color: 'var(--series-3)' },
]
const SOURCE_BY_KEY = Object.fromEntries(SOURCES.map((s) => [s.key, s]))
const DAYS = 14

/**
 * Dựng sổ thu - chi của một ví từ nhật ký sự kiện.
 * Chủ sở hữu thay đổi theo thời gian nên phải "phát lại" sự kiện từ cũ đến mới
 * để biết tiền thuê của từng lượt về ví nào.
 */
function buildLedger(events, works, account) {
  const originalAuthor = Object.fromEntries(works.map((w) => [w.id, w.originalAuthor]))
  const ownerOf = {}
  const income = []
  const spending = []
  const mine = (address) => sameAddress(address, account)

  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    const a = e.args
    const base = { key: e.key, tokenId: a.tokenId, timestamp: e.timestamp, txHash: e.txHash }

    switch (e.name) {
      case 'WorkRegistered':
        ownerOf[a.tokenId] = a.originalAuthor
        break
      case 'UsageRightsPurchased':
        if (mine(ownerOf[a.tokenId])) {
          income.push({ ...base, source: 'rent', type: 'Cho thuê', counterparty: a.renter, amount: a.price - a.platformFee })
        }
        if (mine(a.renter)) spending.push({ ...base, type: 'Thuê quyền sử dụng', counterparty: ownerOf[a.tokenId], amount: a.price })
        break
      case 'OwnershipTransferred':
        if (a.price > 0n) {
          if (mine(a.from)) {
            income.push({ ...base, source: 'sale', type: 'Bán đứt', counterparty: a.to, amount: a.price - a.royaltyPaid - a.platformFee })
          }
          if (a.royaltyPaid > 0n && mine(originalAuthor[a.tokenId])) {
            income.push({ ...base, key: `${e.key}-r`, source: 'royalty', type: 'Hoa hồng bán lại', counterparty: a.to, amount: a.royaltyPaid })
          }
          if (mine(a.to)) spending.push({ ...base, type: 'Mua đứt', counterparty: a.from, amount: a.price })
        }
        ownerOf[a.tokenId] = a.to
        break
      case 'AuctionSettled':
        if (mine(a.seller)) {
          income.push({ ...base, source: 'sale', type: 'Bán qua đấu giá', counterparty: a.winner, amount: a.amount - a.royaltyPaid - a.platformFee })
        }
        if (a.royaltyPaid > 0n && mine(originalAuthor[a.tokenId])) {
          income.push({ ...base, key: `${e.key}-r`, source: 'royalty', type: 'Hoa hồng đấu giá', counterparty: a.winner, amount: a.royaltyPaid })
        }
        if (mine(a.winner)) spending.push({ ...base, type: 'Thắng đấu giá', counterparty: a.seller, amount: a.amount })
        ownerOf[a.tokenId] = a.winner
        break
      case 'AuthorTipped':
        if (mine(a.to)) income.push({ ...base, source: 'royalty', type: 'Được ủng hộ', counterparty: a.from, amount: a.amount })
        if (mine(a.from)) spending.push({ ...base, type: 'Ủng hộ tác giả', counterparty: a.to, amount: a.amount })
        break
      default:
    }
  }
  return { income: income.reverse(), spending: spending.reverse() }
}

const sum = (list) => list.reduce((total, item) => total + item.amount, 0n)
const toNumber = (wei) => Number(wei) / 1e18

function ShareBar({ totals, total }) {
  const parts = SOURCES.filter((s) => totals[s.key] > 0n)
  return (
    <div className="chart">
      <div className="share-bar" role="img" aria-label="Cơ cấu doanh thu theo nguồn">
        {parts.map((s) => (
          <span
            key={s.key}
            className="has-tip"
            data-tip={`${s.label}: ${formatEth(totals[s.key])} ETH`}
            style={{ flexGrow: toNumber(totals[s.key]), background: s.color }}
          />
        ))}
      </div>
      <ul className="legend">
        {SOURCES.map((s) => (
          <li key={s.key}>
            <i style={{ background: s.color }} />
            <span>{s.label}</span>
            <strong>{formatEth(totals[s.key])} ETH</strong>
            <em>{total > 0n ? `${Math.round((toNumber(totals[s.key]) / toNumber(total)) * 100)}%` : '0%'}</em>
          </li>
        ))}
      </ul>
    </div>
  )
}

function DailyChart({ income }) {
  const days = useMemo(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const buckets = Array.from({ length: DAYS }, (_, i) => {
      const start = new Date(today)
      start.setDate(today.getDate() - (DAYS - 1 - i))
      return { start: start.getTime() / 1000, rent: 0, sale: 0, royalty: 0 }
    })
    for (const item of income) {
      const index = Math.floor((item.timestamp - buckets[0].start) / 86400)
      if (index >= 0 && index < DAYS) buckets[index][item.source] += toNumber(item.amount)
    }
    return buckets.map((b) => ({ ...b, total: b.rent + b.sale + b.royalty }))
  }, [income])

  const max = Math.max(...days.map((d) => d.total), 0)
  if (max === 0) return <p className="muted pad">Chưa có doanh thu trong {DAYS} ngày gần đây.</p>

  const format = (value) => value.toLocaleString('vi-VN', { maximumFractionDigits: 4 })
  return (
    <div className="chart">
      <div className="column-chart" role="img" aria-label={`Doanh thu ${DAYS} ngày gần nhất`}>
        <span className="column-axis">{format(max)} ETH</span>
        {days.map((day) => (
          <div
            key={day.start}
            className="column has-tip"
            data-tip={`${formatDate(day.start)} · ${format(day.total)} ETH${day.total ? ` (thuê ${format(day.rent)} · chuyển nhượng ${format(day.sale)} · hoa hồng ${format(day.royalty)})` : ''}`}
          >
            <div className="column-stack" style={{ height: `${(day.total / max) * 100}%` }}>
              {SOURCES.filter((s) => day[s.key] > 0).map((s) => (
                <span key={s.key} style={{ flexGrow: day[s.key], background: s.color }} />
              ))}
            </div>
            <small>{new Date(day.start * 1000).getDate()}</small>
          </div>
        ))}
      </div>
      <ul className="legend legend-inline">
        {SOURCES.map((s) => (
          <li key={s.key}><i style={{ background: s.color }} /><span>{s.label}</span></li>
        ))}
      </ul>
    </div>
  )
}

function TopWorks({ income, worksById }) {
  const { openWork } = useUI()
  const rows = useMemo(() => {
    const byWork = {}
    for (const item of income) byWork[item.tokenId] = (byWork[item.tokenId] || 0n) + item.amount
    return Object.entries(byWork)
      .map(([id, amount]) => ({ id: Number(id), amount }))
      .sort((a, b) => (b.amount > a.amount ? 1 : -1))
      .slice(0, 6)
  }, [income])

  if (rows.length === 0) return <p className="muted pad">Chưa có tác phẩm nào tạo doanh thu.</p>
  const max = toNumber(rows[0].amount)

  return (
    <ul className="bar-list">
      {rows.map((row) => (
        <li key={row.id}>
          <button type="button" className="link-plain" onClick={() => openWork(row.id)}>
            {worksById[row.id]?.title || `Tác phẩm #${row.id}`}
          </button>
          <div className="bar-track">
            <span style={{ width: `${Math.max(2, (toNumber(row.amount) / max) * 100)}%` }} />
          </div>
          <strong>{formatEth(row.amount)} ETH</strong>
        </li>
      ))}
    </ul>
  )
}

function LedgerTable({ rows, worksById, sign }) {
  const { openWork } = useUI()
  if (rows.length === 0) return <p className="muted pad">Chưa có giao dịch nào.</p>
  return (
    <div className="table-wrap">
      <table className="table">
        <thead>
          <tr><th>Loại</th><th>Tác phẩm</th><th>Đối tác</th><th>Thời gian</th><th className="num">Số tiền</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <td>
                {row.source ? (
                  <span className="series-tag"><i style={{ background: SOURCE_BY_KEY[row.source].color }} />{row.type}</span>
                ) : (
                  <Badge>{row.type}</Badge>
                )}
              </td>
              <td>
                <button type="button" className="link" onClick={() => openWork(row.tokenId)}>
                  #{row.tokenId} · {worksById[row.tokenId]?.title}
                </button>
              </td>
              <td><Address address={row.counterparty} /></td>
              <td>{formatDateTime(row.timestamp)}</td>
              <td className="num">{sign}<Eth value={row.amount} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function DashboardContent() {
  const web3 = useWeb3()
  const [tab, setTab] = useState('income')

  const { income, spending } = useMemo(
    () => buildLedger(web3.events, web3.works, web3.account),
    [web3.events, web3.works, web3.account],
  )

  const totals = { rent: 0n, sale: 0n, royalty: 0n }
  for (const item of income) totals[item.source] += item.amount
  const totalIncome = sum(income)
  const totalSpending = sum(spending)
  const owned = web3.works.filter((w) => sameAddress(w.owner, web3.account))
  const renting = web3.works.filter((w) => !sameAddress(w.owner, web3.account) && web3.userState(w.id)?.hasAccess)
  const escrow = web3.works.reduce((total, w) => total + (web3.userState(w.id)?.offerAmount ?? 0n), 0n)

  const exportCsv = () => {
    const rows = (tab === 'income' ? income : spending).map((row) => [
      row.type,
      `#${row.tokenId} ${web3.worksById[row.tokenId]?.title || ''}`,
      row.counterparty,
      formatDateTime(row.timestamp),
      formatEth(row.amount, 8),
      row.txHash,
    ])
    downloadCsv(
      tab === 'income' ? 'doanh-thu.csv' : 'chi-tieu.csv',
      ['Loại', 'Tác phẩm', 'Đối tác', 'Thời gian', 'Số tiền (ETH)', 'Mã giao dịch'],
      rows,
    )
  }

  return (
    <>
      <div className="stat-row">
        <Stat icon="trending" tone="success" label="Tổng doanh thu thực nhận" value={formatEth(totalIncome)} unit="ETH" hint="Đã trừ phí nền tảng và hoa hồng" />
        <Stat icon="coins" tone="warning" label="Tổng chi tiêu" value={formatEth(totalSpending)} unit="ETH" />
        <Stat icon="shieldCheck" label="Tác phẩm đang sở hữu" value={owned.length} hint={`${renting.length} quyền sử dụng đang thuê`} />
        <Stat icon="scale" tone="info" label="Đang ký quỹ trả giá" value={formatEth(escrow)} unit="ETH" hint={`${formatEth(web3.pendingReturns)} ETH chờ rút từ đấu giá`} />
      </div>

      {income.length === 0 && spending.length === 0 ? (
        <Empty icon="chart" title="Chưa có giao dịch nào gắn với ví này">
          Doanh thu cho thuê, bán đứt, đấu giá, hoa hồng và các khoản bạn đã chi sẽ được tổng hợp tại đây từ sự kiện on-chain.
        </Empty>
      ) : (
        <>
          <div className="two-col">
            <Card title="Cơ cấu doanh thu" subtitle="Theo nguồn thu, số thực nhận">
              <ShareBar totals={totals} total={totalIncome} />
            </Card>
            <Card title="Tác phẩm sinh lời nhất" subtitle="Tổng thực nhận theo tác phẩm">
              <TopWorks income={income} worksById={web3.worksById} />
            </Card>
          </div>

          <Card title={`Doanh thu ${DAYS} ngày gần nhất`} subtitle="Cộng dồn theo ngày, đơn vị ETH">
            <DailyChart income={income} />
          </Card>

          <Card
            padded={false}
            title="Sổ giao dịch"
            actions={<Button size="sm" icon="download" onClick={exportCsv}>Xuất CSV</Button>}
          >
            <div className="card-tabs">
              <Tabs
                value={tab}
                onChange={setTab}
                tabs={[
                  { value: 'income', label: 'Khoản thu', count: income.length },
                  { value: 'spending', label: 'Khoản chi', count: spending.length },
                ]}
              />
            </div>
            <LedgerTable rows={tab === 'income' ? income : spending} worksById={web3.worksById} sign={tab === 'income' ? '+' : '−'} />
          </Card>
        </>
      )}
    </>
  )
}

export default function Dashboard() {
  return (
    <>
      <PageHeader
        title="Thống kê doanh thu"
        description="Tổng hợp thu - chi của ví bạn, tính trực tiếp từ nhật ký sự kiện trên blockchain."
      />
      <ConnectGate>
        <DashboardContent />
      </ConnectGate>
    </>
  )
}
