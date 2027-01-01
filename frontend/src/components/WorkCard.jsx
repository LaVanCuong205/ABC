import { Badge, Cover, Eth, IconButton, Stars } from './ui.jsx'
import { sameAddress } from '../lib/format.js'
import { useUI, useWeb3 } from '../state/contexts.js'

export default function WorkCard({ work }) {
  const { account, userState, displayName } = useWeb3()
  const { openWork, favorites, toggleFavorite } = useUI()
  const state = userState(work.id)
  const isOwner = sameAddress(work.owner, account)
  const isRenting = !isOwner && state?.hasAccess
  const isFavorite = favorites.includes(work.id)

  return (
    <article className="work-card" onClick={() => openWork(work.id)}>
      <div className="work-card-media">
        <Cover work={work} />
        <div className="work-card-badges">
          {isOwner && <Badge tone="primary">Của bạn</Badge>}
          {isRenting && <Badge tone="success" icon="key">Đang thuê</Badge>}
          {work.auction && <Badge tone="info" icon="gavel">Đấu giá</Badge>}
          {work.status === 'flagged' && <Badge tone="warning" icon="flag">Bị báo cáo</Badge>}
        </div>
        <IconButton
          icon="heart"
          label={isFavorite ? 'Bỏ yêu thích' : 'Yêu thích'}
          active={isFavorite}
          className="work-card-fav"
          onClick={(event) => {
            event.stopPropagation()
            toggleFavorite(work.id)
          }}
        />
      </div>

      <div className="work-card-body">
        <span className="work-card-category">{work.category}</span>
        <h3 title={work.title}>{work.title}</h3>
        <span className="work-card-author">bởi {displayName(work.originalAuthor)}</span>
        <Stars value={work.rating} count={work.ratingCount} size={13} />
      </div>

      <div className="work-card-footer">
        <div>
          <span className="label">Thuê / 30 ngày</span>
          <Eth value={work.price} />
        </div>
        {work.transferPrice > 0n ? (
          <div className="align-right">
            <span className="label">Mua đứt</span>
            <Eth value={work.transferPrice} className="eth-accent" />
          </div>
        ) : work.auction ? (
          <div className="align-right">
            <span className="label">Giá đấu hiện tại</span>
            <Eth value={work.auction.bidCount ? work.auction.highestBid : work.auction.startPrice} className="eth-accent" />
          </div>
        ) : null}
      </div>
    </article>
  )
}
