import { useState } from 'react'
import AuctionBox from '../components/AuctionBox.jsx'
import { Address, Badge, Button, Cover, Empty, Eth, PageHeader, Stat, Tabs } from '../components/ui.jsx'
import { AUCTION_STATUS, AUCTION_STATUS_META } from '../lib/config.js'
import { formatDateTime, formatEth, sameAddress } from '../lib/format.js'
import { useNow, useUI, useWeb3 } from '../state/contexts.js'

function AuctionCard({ auction }) {
  const { worksById, account } = useWeb3()
  const { openWork } = useUI()
  const work = worksById[auction.tokenId]
  if (!work) return null

  return (
    <article className="auction-card">
      <button type="button" className="auction-card-media" onClick={() => openWork(work.id)}>
        <Cover work={work} />
      </button>
      <div className="auction-card-body">
        <div className="auction-card-head">
          <div>
            <span className="work-card-category">Phiên #{auction.id} · {work.category}</span>
            <h3>
              <button type="button" className="link-plain" onClick={() => openWork(work.id)}>{work.title}</button>
            </h3>
          </div>
          <div className="badge-row">
            {sameAddress(auction.seller, account) && <Badge tone="primary">Phiên của bạn</Badge>}
            {sameAddress(auction.highestBidder, account) && auction.status === AUCTION_STATUS.ACTIVE && (
              <Badge tone="success" icon="trending">Bạn đang dẫn đầu</Badge>
            )}
          </div>
        </div>
        <div className="auction-card-seller">
          <span className="muted">Người bán</span>
          <Address address={auction.seller} />
        </div>
        <AuctionBox auction={auction} />
      </div>
    </article>
  )
}

export default function Auctions() {
  const web3 = useWeb3()
  const { navigate, openWork } = useUI()
  const now = useNow(5000)
  const [tab, setTab] = useState('live')

  const nowSec = now / 1000
  const active = web3.auctions.filter((a) => a.status === AUCTION_STATUS.ACTIVE)
  const live = active.filter((a) => a.endTime > nowSec).sort((a, b) => a.endTime - b.endTime)
  const awaiting = active.filter((a) => a.endTime <= nowSec)
  const closed = web3.auctions.filter((a) => a.status !== AUCTION_STATUS.ACTIVE).sort((a, b) => b.id - a.id)
  const mine = web3.account
    ? web3.auctions.filter(
        (a) =>
          sameAddress(a.seller, web3.account) ||
          web3.events.some((e) => e.name === 'BidPlaced' && e.args.auctionId === a.id && sameAddress(e.args.bidder, web3.account)),
      ).sort((a, b) => b.id - a.id)
    : []

  const lists = { live, awaiting, mine }

  return (
    <>
      <PageHeader
        title="Đấu giá quyền sở hữu"
        description="Đấu giá kiểu Anh, minh bạch on-chain. NFT không rời ví người bán cho tới khi chốt phiên; tiền bị vượt giá được hoàn để tự rút."
        actions={<Button icon="folder" onClick={() => navigate('library')}>Mở phiên từ tài sản của tôi</Button>}
      />

      <div className="stat-row">
        <Stat icon="gavel" tone="info" label="Phiên đang diễn ra" value={live.length} />
        <Stat icon="clock" tone="warning" label="Chờ chốt phiên" value={awaiting.length} />
        <Stat icon="award" tone="success" label="Phiên đã chốt" value={web3.auctionPlatform.settled} />
        <Stat icon="trending" label="Giá trị đã đấu" value={formatEth(web3.auctionPlatform.volume, 3)} unit="ETH" />
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'live', label: 'Đang diễn ra', icon: 'gavel', count: live.length },
          { value: 'awaiting', label: 'Chờ chốt', icon: 'clock', count: awaiting.length },
          { value: 'mine', label: 'Liên quan đến tôi', icon: 'user', count: mine.length },
          { value: 'closed', label: 'Lịch sử', icon: 'activity', count: closed.length },
        ]}
      />

      {tab !== 'closed' &&
        (lists[tab].length === 0 ? (
          <Empty icon="gavel" title={tab === 'mine' ? 'Bạn chưa tham gia phiên nào' : 'Không có phiên nào'}>
            {tab === 'awaiting'
              ? 'Phiên hết giờ sẽ xuất hiện ở đây. Bất kỳ ai cũng có thể bấm chốt để chuyển NFT và chia tiền.'
              : 'Chủ sở hữu có thể mở đấu giá từ trang “Tài sản của tôi”.'}
          </Empty>
        ) : (
          <div className="auction-list">
            {lists[tab].map((auction) => (
              <AuctionCard key={auction.id} auction={auction} />
            ))}
          </div>
        ))}

      {tab === 'closed' &&
        (closed.length === 0 ? (
          <Empty icon="activity" title="Chưa có phiên nào kết thúc" />
        ) : (
          <div className="card">
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th>Phiên</th><th>Tác phẩm</th><th>Người bán</th><th>Người thắng</th><th>Kết thúc</th><th>Kết quả</th><th className="num">Giá chốt</th></tr>
                </thead>
                <tbody>
                  {closed.map((a) => {
                    const work = web3.worksById[a.tokenId]
                    return (
                      <tr key={a.id}>
                        <td>#{a.id}</td>
                        <td>
                          <button type="button" className="link" onClick={() => openWork(a.tokenId)}>
                            {work ? work.title : `#${a.tokenId}`}
                          </button>
                        </td>
                        <td><Address address={a.seller} /></td>
                        <td>{a.status === AUCTION_STATUS.SETTLED ? <Address address={a.highestBidder} /> : <span className="muted">—</span>}</td>
                        <td>{formatDateTime(a.endTime)}</td>
                        <td><Badge tone={AUCTION_STATUS_META[a.status].tone}>{AUCTION_STATUS_META[a.status].label}</Badge></td>
                        <td className="num">{a.status === AUCTION_STATUS.SETTLED ? <Eth value={a.highestBid} /> : <span className="muted">—</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}
    </>
  )
}
