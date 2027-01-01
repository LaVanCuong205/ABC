import { useMemo, useState } from 'react'
import EventList from '../components/EventList.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Card, PageHeader } from '../components/ui.jsx'
import { EVENT_GROUPS, describeEvent } from '../lib/events.js'
import { downloadCsv, formatDateTime, formatEth, lower } from '../lib/format.js'
import { useWeb3 } from '../state/contexts.js'

const PAGE_SIZE = 30

export default function Activity() {
  const web3 = useWeb3()
  const [group, setGroup] = useState('all')
  const [query, setQuery] = useState('')
  const [onlyMine, setOnlyMine] = useState(false)
  const [limit, setLimit] = useState(PAGE_SIZE)

  const described = useMemo(
    () => web3.events.map((event) => ({ event, info: describeEvent(event, web3.displayName) })),
    [web3.events, web3.displayName],
  )

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase()
    const me = lower(web3.account)
    return described.filter(({ event, info }) => {
      if (group !== 'all' && info.group !== group) return false
      if (onlyMine) {
        const involved = Object.values(event.args).some((value) => typeof value === 'string' && lower(value) === me)
        if (!involved) return false
      }
      if (!text) return true
      const title = web3.worksById[event.args.tokenId]?.title.toLowerCase() || ''
      return (
        info.text.toLowerCase().includes(text) ||
        info.label.toLowerCase().includes(text) ||
        title.includes(text) ||
        event.txHash.toLowerCase().includes(text) ||
        `#${event.args.tokenId}` === text
      )
    })
  }, [described, group, query, onlyMine, web3.account, web3.worksById])

  const exportCsv = () => {
    downloadCsv(
      'nhat-ky-on-chain.csv',
      ['Khối', 'Thời gian', 'Loại', 'Tác phẩm', 'Nội dung', 'Giá trị (ETH)', 'Mã giao dịch'],
      filtered.map(({ event, info }) => [
        event.blockNumber,
        event.timestamp ? formatDateTime(event.timestamp) : '',
        info.label,
        event.args.tokenId !== undefined ? `#${event.args.tokenId} ${web3.worksById[event.args.tokenId]?.title || ''}` : '',
        info.text,
        info.amount !== undefined ? formatEth(info.amount, 6) : '',
        event.txHash,
      ]),
    )
  }

  return (
    <>
      <PageHeader
        title="Nhật ký on-chain"
        description="Mọi thao tác đều phát sự kiện trên blockchain và không thể sửa xóa. Đây là sổ cái công khai của toàn hệ thống."
        actions={<Button icon="download" disabled={filtered.length === 0} onClick={exportCsv}>Xuất CSV</Button>}
      />

      <section className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input placeholder="Tìm theo nội dung, tên tác phẩm, mã giao dịch…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        {web3.account && (
          <button type="button" className={`chip chip-toggle ${onlyMine ? 'is-active' : ''}`} onClick={() => setOnlyMine((v) => !v)}>
            <Icon name="user" size={14} /> Chỉ liên quan đến tôi
          </button>
        )}
      </section>

      <div className="chips">
        {EVENT_GROUPS.map((g) => (
          <button
            key={g.value}
            type="button"
            className={`chip ${group === g.value ? 'is-active' : ''}`}
            onClick={() => {
              setGroup(g.value)
              setLimit(PAGE_SIZE)
            }}
          >
            {g.label}
            <span>{g.value === 'all' ? described.length : described.filter((d) => d.info.group === g.value).length}</span>
          </button>
        ))}
      </div>

      <Card className="card-flush">
        <EventList events={filtered.slice(0, limit).map((d) => d.event)} showWork emptyText="Không có sự kiện nào khớp bộ lọc." />
        {filtered.length > limit && (
          <div className="load-more">
            <Button onClick={() => setLimit((n) => n + PAGE_SIZE)}>Xem thêm ({filtered.length - limit} sự kiện)</Button>
          </div>
        )}
      </Card>
    </>
  )
}
