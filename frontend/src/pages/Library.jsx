import { useState } from 'react'
import WorkCard from '../components/WorkCard.jsx'
import {
  Address, Badge, Button, ConnectGate, Cover, Empty, Eth, PageHeader, Stars, StatusBadge, Tabs,
} from '../components/ui.jsx'
import { APPEAL } from '../lib/config.js'
import { formatDate, formatDateTime, formatEth, sameAddress } from '../lib/format.js'
import { useNow, useUI, useWeb3 } from '../state/contexts.js'
import { useWorkActions } from '../state/useWorkActions.js'

function WorkRow({ work, meta, actions }) {
  const { openWork } = useUI()
  return (
    <article className="row-card">
      <button type="button" className="row-card-media" onClick={() => openWork(work.id)}>
        <Cover work={work} />
      </button>
      <div className="row-card-main">
        <div className="row-card-head">
          <button type="button" className="link-plain" onClick={() => openWork(work.id)}>
            <h3>{work.title}</h3>
          </button>
          <StatusBadge status={work.status} />
          {work.auction && <Badge tone="info" icon="gavel">Đang đấu giá</Badge>}
          {work.appealStatus === APPEAL.PENDING && <Badge tone="info" icon="clock">Chờ duyệt kháng nghị</Badge>}
        </div>
        <span className="muted small">#{work.id} · {work.category} · đăng ký {formatDate(work.createdAt)}</span>
        <div className="row-card-meta">{meta}</div>
      </div>
      <div className="row-card-actions">{actions}</div>
    </article>
  )
}

function LibraryContent() {
  const web3 = useWeb3()
  const { openWork, openModal, favorites, navigate } = useUI()
  const actions = useWorkActions()
  const now = useNow(60000)
  const [tab, setTab] = useState('owned')
  const me = web3.account

  const owned = web3.works.filter((w) => sameAddress(w.owner, me)).sort((a, b) => b.id - a.id)
  const rented = web3.works
    .filter((w) => !sameAddress(w.owner, me) && web3.userState(w.id)?.hasAccess)
    .sort((a, b) => web3.userState(a.id).expiry - web3.userState(b.id).expiry)
  const created = web3.works.filter((w) => sameAddress(w.originalAuthor, me) && !sameAddress(w.owner, me))
  const myOffers = web3.works.filter((w) => (web3.userState(w.id)?.offerAmount ?? 0n) > 0n)
  const favoriteWorks = web3.works.filter((w) => favorites.includes(w.id))
  const incomingOffers = owned.reduce((sum, w) => sum + w.offers.length, 0)

  const royaltyOf = (workId) =>
    web3.events
      .filter((e) => (e.name === 'OwnershipTransferred' || e.name === 'AuctionSettled') && e.args.tokenId === workId)
      .reduce((sum, e) => sum + e.args.royaltyPaid, 0n)

  return (
    <>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'owned', label: 'Đang sở hữu', icon: 'shieldCheck', count: owned.length },
          { value: 'rented', label: 'Đang thuê', icon: 'key', count: rented.length },
          { value: 'offers', label: 'Trả giá của tôi', icon: 'scale', count: myOffers.length },
          { value: 'created', label: 'Đã sáng tác & bán', icon: 'award', count: created.length },
          { value: 'favorites', label: 'Yêu thích', icon: 'heart', count: favoriteWorks.length },
        ]}
      />

      {tab === 'owned' && (
        owned.length === 0 ? (
          <Empty
            icon="upload"
            title="Bạn chưa sở hữu tác phẩm nào"
            action={<Button variant="primary" icon="upload" onClick={() => navigate('register')}>Đăng ký tác phẩm</Button>}
          >
            Đăng ký tác phẩm của bạn hoặc mua đứt một tác phẩm trên sàn.
          </Empty>
        ) : (
          <div className="stack">
            {incomingOffers > 0 && (
              <p className="muted small">Bạn đang có {incomingOffers} lời trả giá chờ xử lý. Mở chi tiết tác phẩm để chấp nhận hoặc từ chối.</p>
            )}
            {owned.map((work) => (
              <WorkRow
                key={work.id}
                work={work}
                meta={
                  <>
                    <span><small>Giá thuê</small><Eth value={work.price} /></span>
                    <span><small>Giá bán đứt</small>{work.transferPrice > 0n ? <Eth value={work.transferPrice} /> : <em className="muted">Không bán</em>}</span>
                    <span><small>Lượt thuê</small><strong>{work.rentCount}</strong></span>
                    <span><small>Doanh số</small><Eth value={work.volume} /></span>
                    <span><small>Đánh giá</small><Stars value={work.rating} count={work.ratingCount} size={12} /></span>
                    {work.offers.length > 0 && (
                      <span><small>Trả giá cao nhất</small><Eth value={work.offers[0].amount} className="eth-accent" /></span>
                    )}
                  </>
                }
                actions={
                  <>
                    <Button variant="primary" size="sm" icon="settings" onClick={() => openWork(work.id)}>
                      Quản lý{work.offers.length > 0 ? ` (${work.offers.length} trả giá)` : ''}
                    </Button>
                    <Button size="sm" icon="award" onClick={() => openModal('certificate', { workId: work.id, kind: 'ownership' })}>Chứng nhận</Button>
                    <Button size="sm" icon="users" onClick={() => openModal('customers', { workId: work.id })}>Khách hàng</Button>
                    {work.flagCount > 0 && work.appealStatus !== APPEAL.PENDING && work.appealStatus !== APPEAL.REJECTED && (
                      <Button size="sm" variant="warning" icon="message" disabled={web3.paused} onClick={() => openModal('appeal', { workId: work.id })}>
                        Kháng nghị
                      </Button>
                    )}
                  </>
                }
              />
            ))}
          </div>
        )
      )}

      {tab === 'rented' && (
        rented.length === 0 ? (
          <Empty icon="key" title="Bạn chưa thuê tác phẩm nào" action={<Button variant="primary" icon="store" onClick={() => navigate('market')}>Khám phá sàn</Button>}>
            Thuê quyền sử dụng để mở nội dung gốc và nhận giấy phép có thời hạn.
          </Empty>
        ) : (
          <div className="stack">
            {rented.map((work) => {
              const expiry = web3.userState(work.id).expiry
              const daysLeft = Math.max(0, Math.ceil((expiry * 1000 - now) / 86400000))
              return (
                <WorkRow
                  key={work.id}
                  work={work}
                  meta={
                    <>
                      <span><small>Chủ sở hữu</small><Address address={work.owner} /></span>
                      <span><small>Hết hạn</small><strong>{formatDateTime(expiry)}</strong></span>
                      <span>
                        <small>Còn lại</small>
                        <Badge tone={daysLeft <= 3 ? 'danger' : daysLeft <= 7 ? 'warning' : 'success'}>{daysLeft} ngày</Badge>
                      </span>
                    </>
                  }
                  actions={
                    <>
                      <Button variant="primary" size="sm" icon="eye" onClick={() => openModal('viewer', { workId: work.id })}>Mở nội dung</Button>
                      <Button size="sm" icon="award" onClick={() => openModal('certificate', { workId: work.id, kind: 'license' })}>Giấy phép</Button>
                      <Button size="sm" icon="refresh" onClick={() => openWork(work.id)}>Gia hạn</Button>
                    </>
                  }
                />
              )
            })}
          </div>
        )
      )}

      {tab === 'offers' && (
        myOffers.length === 0 ? (
          <Empty icon="scale" title="Bạn chưa gửi lời trả giá nào">
            Trả giá ngay cả khi tác phẩm không niêm yết bán đứt; tiền ký quỹ rút lại được bất cứ lúc nào.
          </Empty>
        ) : (
          <div className="stack">
            {myOffers.map((work) => (
              <WorkRow
                key={work.id}
                work={work}
                meta={
                  <>
                    <span><small>Chủ sở hữu</small><Address address={work.owner} /></span>
                    <span><small>Bạn đang ký quỹ</small><Eth value={web3.userState(work.id).offerAmount} className="eth-accent" /></span>
                    <span><small>Giá niêm yết</small>{work.transferPrice > 0n ? <Eth value={work.transferPrice} /> : <em className="muted">Không niêm yết</em>}</span>
                  </>
                }
                actions={
                  <>
                    <Button size="sm" icon="download" disabled={web3.busy} onClick={() => actions.cancelOffer(work)}>Rút ký quỹ</Button>
                    <Button size="sm" variant="ghost" icon="eye" onClick={() => openWork(work.id)}>Chi tiết</Button>
                  </>
                }
              />
            ))}
          </div>
        )
      )}

      {tab === 'created' && (
        created.length === 0 ? (
          <Empty icon="award" title="Chưa có tác phẩm nào bạn sáng tác được chuyển nhượng">
            Khi tác phẩm của bạn đổi chủ, bạn vẫn là tác giả gốc và nhận hoa hồng ở mỗi lần bán lại.
          </Empty>
        ) : (
          <div className="stack">
            {created.map((work) => (
              <WorkRow
                key={work.id}
                work={work}
                meta={
                  <>
                    <span><small>Chủ sở hữu hiện tại</small><Address address={work.owner} /></span>
                    <span><small>Tỷ lệ hoa hồng</small><strong>{work.royaltyPercent}%</strong></span>
                    <span><small>Hoa hồng đã nhận</small><strong>{formatEth(royaltyOf(work.id))} ETH</strong></span>
                  </>
                }
                actions={<Button size="sm" icon="eye" onClick={() => openWork(work.id)}>Chi tiết</Button>}
              />
            ))}
          </div>
        )
      )}

      {tab === 'favorites' && (
        favoriteWorks.length === 0 ? (
          <Empty icon="heart" title="Chưa có tác phẩm yêu thích">Bấm biểu tượng trái tim trên thẻ tác phẩm để lưu lại.</Empty>
        ) : (
          <div className="work-grid">
            {favoriteWorks.map((work) => <WorkCard key={work.id} work={work} />)}
          </div>
        )
      )}
    </>
  )
}

export default function Library() {
  const { navigate } = useUI()
  return (
    <>
      <PageHeader
        title="Tài sản của tôi"
        description="Tác phẩm bạn sở hữu, quyền sử dụng đang thuê, lời trả giá đang ký quỹ và danh sách yêu thích."
        actions={<Button variant="primary" icon="plus" onClick={() => navigate('register')}>Đăng ký tác phẩm</Button>}
      />
      <ConnectGate>
        <LibraryContent />
      </ConnectGate>
    </>
  )
}
