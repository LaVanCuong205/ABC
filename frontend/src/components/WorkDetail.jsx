import { useState } from 'react'
import AuctionBox from './AuctionBox.jsx'
import EventList from './EventList.jsx'
import Icon from './Icon.jsx'
import { WorkPreview } from './Preview.jsx'
import {
  Address, Avatar, Badge, Button, Cover, Eth, EthInput, HashText, IconButton, Modal, Notice, Segmented, Stars,
  StatusBadge, Tabs,
} from './ui.jsx'
import { APPEAL, FLAG_THRESHOLD, LEASE_TERMS, TRANSFER_COOLDOWN_DAYS } from '../lib/config.js'
import {
  bpsToPercent, formatDate, formatDateTime, formatEth, ipfsGatewayUrl, parseEthInput, sameAddress, timeAgo,
} from '../lib/format.js'
import { useNow, useUI, useWeb3 } from '../state/contexts.js'
import { quoteLease, saleBreakdown, useWorkActions } from '../state/useWorkActions.js'

export default function WorkDetail() {
  const { detailId, closeWork } = useUI()
  const { worksById } = useWeb3()
  const work = detailId === null ? null : worksById[detailId]
  if (!work) return null

  return (
    <Modal size="xl" title={work.title} subtitle={`Tác phẩm #${work.id} · ${work.category}`} onClose={closeWork}>
      <DetailBody key={work.id} work={work} />
    </Modal>
  )
}

function DetailBody({ work }) {
  const web3 = useWeb3()
  const { favorites, toggleFavorite, openModal } = useUI()
  const [tab, setTab] = useState('reviews')

  const isOwner = sameAddress(work.owner, web3.account)
  const reviews = web3.reviewsByWork[work.id] || []
  const flags = (web3.flagsByWork[work.id] || []).filter((f) => f.round === work.flagRound)
  const history = web3.events.filter(
    (e) => e.args.tokenId === work.id && e.name !== 'ReviewSubmitted',
  )
  const gateway = ipfsGatewayUrl(work.uri)
  const resold = !sameAddress(work.owner, work.originalAuthor)

  return (
    <div className="detail">
      <div className="detail-main">
        <div className="detail-cover">
          <Cover work={work} />
          <div className="detail-cover-badges">
            <StatusBadge status={work.status} />
            {work.auction && <Badge tone="info" icon="gavel">Đang đấu giá</Badge>}
          </div>
          <IconButton
            icon="heart"
            label={favorites.includes(work.id) ? 'Bỏ yêu thích' : 'Yêu thích'}
            active={favorites.includes(work.id)}
            className="work-card-fav"
            onClick={() => toggleFavorite(work.id)}
          />
        </div>

        <div className="detail-people">
          <div>
            <span className="label">Tác giả gốc</span>
            <Address address={work.originalAuthor} copy />
          </div>
          {resold && (
            <div>
              <span className="label">Chủ sở hữu hiện tại</span>
              <Address address={work.owner} copy />
            </div>
          )}
          <div>
            <span className="label">Đánh giá</span>
            <Stars value={work.rating} count={work.ratingCount} />
          </div>
        </div>

        {work.description && <p className="detail-description">{work.description}</p>}

        <WorkPreview work={work} />

        <dl className="kv kv-grid">
          <div><dt>Ngày đăng ký</dt><dd>{formatDateTime(work.createdAt)}</dd></div>
          <div><dt>Hoa hồng tác giả</dt><dd>{work.royaltyPercent}% mỗi lần bán lại</dd></div>
          <div><dt>Lượt thuê</dt><dd>{work.rentCount}</dd></div>
          <div><dt>Lượt chuyển nhượng</dt><dd>{work.saleCount}</dd></div>
          <div><dt>Tổng giá trị giao dịch</dt><dd>{formatEth(work.volume)} ETH</dd></div>
          <div><dt>Chuyển nhượng gần nhất</dt><dd>{work.lastTransferredAt ? formatDate(work.lastTransferredAt) : 'Chưa từng'}</dd></div>
          <div className="kv-wide">
            <dt>Mã băm nội dung (SHA-256)</dt>
            <dd><HashText value={work.contentHash} head={24} tail={20} /></dd>
          </div>
          <div className="kv-wide">
            <dt>Định danh IPFS</dt>
            <dd className="hash-text">
              <code>{work.uri}</code>
              {gateway && (
                <a href={gateway} target="_blank" rel="noreferrer" className="icon-btn icon-btn-sm" title="Mở qua cổng IPFS">
                  <Icon name="external" size={14} />
                </a>
              )}
            </dd>
          </div>
        </dl>

        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { value: 'reviews', label: 'Đánh giá', icon: 'star', count: reviews.length },
            { value: 'offers', label: 'Trả giá', icon: 'scale', count: work.offers.length },
            { value: 'history', label: 'Lịch sử on-chain', icon: 'activity', count: history.length },
            { value: 'flags', label: 'Báo cáo', icon: 'flag', count: flags.length || undefined },
          ]}
        />
        {tab === 'reviews' && <ReviewsTab work={work} reviews={reviews} />}
        {tab === 'offers' && <OffersTab work={work} isOwner={isOwner} />}
        {tab === 'history' && <EventList events={history} emptyText="Chưa có giao dịch nào." />}
        {tab === 'flags' && <FlagsTab work={work} flags={flags} />}
      </div>

      <aside className="detail-side">
        {work.flagCount > 0 && (
          <Notice tone="warning" icon="flag" title={`Đang bị báo cáo vi phạm (${work.flagCount}/${FLAG_THRESHOLD})`}>
            Giao dịch tạm ngưng cho tới khi Admin xét duyệt.
            {work.appealStatus === APPEAL.PENDING && ' Chủ sở hữu đã gửi kháng nghị.'}
          </Notice>
        )}
        {web3.isAdmin ? <AdminPanel work={work} /> : isOwner ? <OwnerPanel work={work} /> : <VisitorPanel work={work} />}
        {!isOwner && !web3.isAdmin && work.isActive && (
          <div className="detail-links">
            <button type="button" className="link" onClick={() => openModal('tip', { workId: work.id })}>
              <Icon name="coins" size={15} /> Ủng hộ tác giả
            </button>
            <button type="button" className="link link-danger" onClick={() => openModal('flag', { workId: work.id })}>
              <Icon name="flag" size={15} /> Báo cáo vi phạm
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}

// ------------------------------------------------------------------ admin
/** Admin chỉ kiểm duyệt: không thuê, mua, trả giá, ủng hộ hay báo cáo. */
function AdminPanel({ work }) {
  const web3 = useWeb3()
  const { confirm, openModal } = useUI()
  const ownerBanned = Boolean(web3.bans[work.owner.toLowerCase()])
  const restorable = !work.isActive && work.status !== 'delisted'

  const run = async (options, label, call, done) => {
    if (await confirm(options)) web3.send(label, call, done)
  }

  return (
    <>
      <div className="panel panel-primary">
        <div className="panel-title">
          <Icon name="shield" size={18} /> Chế độ quản trị
        </div>
        <p className="muted">Tài khoản Admin chỉ giám sát và kiểm duyệt, không tham gia thuê, mua bán hay đấu giá.</p>
        <dl className="kv kv-tight">
          <div><dt>Trạng thái</dt><dd><StatusBadge status={work.status} /></dd></div>
          <div><dt>Giá thuê / 30 ngày</dt><dd>{formatEth(work.price)} ETH</dd></div>
          <div><dt>Giá bán đứt</dt><dd>{work.transferPrice > 0n ? `${formatEth(work.transferPrice)} ETH` : 'Không bán'}</dd></div>
          <div><dt>Báo cáo vi phạm</dt><dd>{work.flagCount}/{FLAG_THRESHOLD}</dd></div>
          <div><dt>Chủ sở hữu</dt><dd>{ownerBanned ? <Badge tone="danger" icon="ban">Đang bị khóa</Badge> : 'Bình thường'}</dd></div>
        </dl>
        <Button variant="primary" block icon="eye" onClick={() => openModal('viewer', { workId: work.id })}>Xem nội dung gốc để thẩm định</Button>
      </div>

      {work.appealStatus === APPEAL.PENDING && (
        <Notice tone="info" icon="message" title="Chủ sở hữu đã kháng nghị">“{work.appealReason}”</Notice>
      )}

      <div className="panel">
        <div className="panel-title">
          <Icon name="scale" size={18} /> Kiểm duyệt
        </div>
        <div className="action-list">
          {work.flagCount > 0 && work.appealStatus !== APPEAL.REJECTED && (
            <>
              <Button
                variant="success" icon="check" disabled={web3.busy}
                onClick={() => run(
                  { title: 'Bác báo cáo và khôi phục', message: `Toàn bộ cờ của “${work.title}” sẽ bị xóa, tác phẩm giao dịch lại bình thường.`, confirmLabel: 'Khôi phục' },
                  'Khôi phục tác phẩm', (c) => c.manager.resolveDispute(work.id, true), 'Đã gỡ cờ và khôi phục tác phẩm',
                )}
              >
                Bác báo cáo
              </Button>
              <Button
                variant="danger" icon="ban" disabled={web3.busy}
                onClick={() => run(
                  { title: 'Xác nhận vi phạm bản quyền', message: `“${work.title}” sẽ bị khóa và ẩn khỏi sàn. Chủ sở hữu không thể kháng nghị lại.`, confirmLabel: 'Khóa tác phẩm', danger: true },
                  'Khóa tác phẩm vi phạm', (c) => c.manager.resolveDispute(work.id, false), 'Đã khóa tác phẩm vi phạm',
                )}
              >
                Xác nhận vi phạm
              </Button>
            </>
          )}
          {work.isActive && (
            <Button
              variant="danger-soft" icon="eyeOff" disabled={web3.busy}
              onClick={() => run(
                { title: 'Cưỡng chế gỡ tác phẩm', message: `“${work.title}” sẽ bị ẩn khỏi sàn và chủ sở hữu không tự mở lại được.`, confirmLabel: 'Gỡ tác phẩm', danger: true },
                'Gỡ tác phẩm', (c) => c.manager.adminForceDelete(work.id), 'Đã gỡ tác phẩm khỏi sàn',
              )}
            >
              Gỡ khỏi sàn
            </Button>
          )}
          {restorable && (
            <Button icon="refresh" disabled={web3.busy} onClick={() => web3.send('Khôi phục tác phẩm', (c) => c.manager.resolveDispute(work.id, true), 'Đã khôi phục tác phẩm')}>
              Khôi phục
            </Button>
          )}
          <Button
            variant={ownerBanned ? 'secondary' : 'danger-soft'} icon={ownerBanned ? 'unlock' : 'ban'} disabled={web3.busy}
            onClick={() => run(
              {
                title: ownerBanned ? 'Mở khóa chủ sở hữu' : 'Khóa tài khoản chủ sở hữu',
                message: ownerBanned
                  ? `Ví ${web3.displayName(work.owner)} sẽ giao dịch lại bình thường.`
                  : `Ví ${web3.displayName(work.owner)} sẽ không thể đăng ký, thuê, mua, trả giá, đấu giá hay báo cáo.`,
                confirmLabel: ownerBanned ? 'Mở khóa' : 'Khóa', danger: !ownerBanned,
              },
              ownerBanned ? 'Mở khóa tài khoản' : 'Khóa tài khoản', (c) => c.manager.setBanned(work.owner, !ownerBanned),
            )}
          >
            {ownerBanned ? 'Mở khóa chủ sở hữu' : 'Khóa chủ sở hữu'}
          </Button>
          <Button icon="users" onClick={() => openModal('customers', { workId: work.id })}>Khách hàng</Button>
        </div>
      </div>

      {work.auction && (
        <div className="panel">
          <div className="panel-title">
            <Icon name="gavel" size={18} /> Phiên đấu giá #{work.auction.id}
          </div>
          <dl className="kv kv-tight">
            <div><dt>Giá cao nhất</dt><dd>{work.auction.bidCount ? `${formatEth(work.auction.highestBid)} ETH` : 'Chưa có lượt đặt'}</dd></div>
            <div><dt>Kết thúc</dt><dd>{formatDateTime(work.auction.endTime)}</dd></div>
          </dl>
          <Button
            variant="danger-soft" icon="x" disabled={web3.busy}
            onClick={() => run(
              { title: `Hủy phiên đấu giá #${work.auction.id}`, message: 'Người đang dẫn đầu (nếu có) được hoàn tiền, NFT vẫn thuộc người bán.', confirmLabel: 'Hủy phiên', danger: true },
              'Hủy phiên đấu giá', (c) => c.auction.cancelAuction(work.auction.id), 'Đã hủy phiên đấu giá',
            )}
          >
            Hủy phiên đấu giá
          </Button>
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------------ khách
function VisitorPanel({ work }) {
  const web3 = useWeb3()
  const actions = useWorkActions()
  const { openModal } = useUI()
  const now = useNow(30000)
  const [months, setMonths] = useState(1)
  const [offerText, setOfferText] = useState('')

  const state = web3.userState(work.id)
  const hasAccess = Boolean(state?.hasAccess)
  const cooldown = state && state.cooldownUntil * 1000 > now
  const locked = web3.busy || web3.paused || web3.isBanned || web3.wrongNetwork || !work.tradable || cooldown
  const total = quoteLease(work.price, months)
  const term = LEASE_TERMS.find((t) => t.months === months)
  const offerAmount = parseEthInput(offerText)
  const myOffer = state?.offerAmount ?? 0n
  const buy = saleBreakdown(work, work.transferPrice, web3.platform.feeBps)

  if (!work.isActive) {
    return (
      <div className="panel">
        <Notice tone="danger" icon="lock" title="Tác phẩm không còn giao dịch">
          Tác phẩm đã bị gỡ khỏi sàn hoặc bị khóa do vi phạm.
        </Notice>
        {myOffer > 0n && (
          <Button block icon="download" disabled={web3.busy} onClick={() => actions.cancelOffer(work)}>
            Rút {formatEth(myOffer)} ETH ký quỹ
          </Button>
        )}
      </div>
    )
  }

  return (
    <>
      {cooldown && (
        <Notice tone="warning" icon="clock" title={`Ví bị khóa giao dịch với tác phẩm này ${TRANSFER_COOLDOWN_DAYS} ngày`}>
          Bạn vừa chuyển nhượng tác phẩm này. Mở khóa lúc {formatDateTime(state.cooldownUntil)}.
        </Notice>
      )}

      {hasAccess && (
        <div className="panel panel-success">
          <div className="panel-title">
            <Icon name="key" size={18} /> Bạn đang có quyền sử dụng
          </div>
          <p className="muted">Hiệu lực đến {formatDateTime(state.expiry)}</p>
          <div className="btn-row">
            <Button variant="primary" icon="eye" onClick={() => openModal('viewer', { workId: work.id })}>Mở nội dung</Button>
            <Button icon="award" onClick={() => openModal('certificate', { workId: work.id, kind: 'license' })}>Giấy phép</Button>
          </div>
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <Icon name="key" size={18} /> {hasAccess ? 'Gia hạn quyền sử dụng' : 'Thuê quyền sử dụng'}
        </div>
        <Segmented
          value={months}
          onChange={setMonths}
          options={LEASE_TERMS.map((t) => ({
            value: t.months,
            label: `${t.months} tháng`,
            note: t.discount ? `−${t.discount}%` : '',
          }))}
        />
        <dl className="kv kv-tight">
          <div><dt>Đơn giá</dt><dd>{formatEth(work.price)} ETH / 30 ngày</dd></div>
          {term.discount > 0 && (
            <div><dt>Chiết khấu dài hạn</dt><dd className="text-success">−{formatEth(work.price * BigInt(months) - total)} ETH</dd></div>
          )}
          <div className="kv-total"><dt>Thanh toán</dt><dd><Eth value={total} /></dd></div>
        </dl>
        <Button variant="primary" block size="lg" icon="key" disabled={locked} onClick={() => actions.rent(work, months)}>
          {hasAccess ? `Gia hạn thêm ${months * 30} ngày` : `Thuê ${months * 30} ngày`}
        </Button>
        <span className="field-hint">Tác giả nhận {100 - bpsToPercent(web3.platform.feeBps)}%, phí nền tảng {bpsToPercent(web3.platform.feeBps)}%.</span>
      </div>

      {work.auction && (
        <div className="panel">
          <div className="panel-title">
            <Icon name="gavel" size={18} /> Phiên đấu giá #{work.auction.id}
          </div>
          <AuctionBox auction={work.auction} compact />
        </div>
      )}

      {work.transferPrice > 0n && (
        <div className="panel">
          <div className="panel-title">
            <Icon name="tag" size={18} /> Mua đứt bản quyền
          </div>
          <Eth value={work.transferPrice} className="eth-lg" />
          <dl className="kv kv-tight">
            <div><dt>Phí nền tảng</dt><dd>{formatEth(buy.fee)} ETH</dd></div>
            {buy.royalty > 0n && <div><dt>Hoa hồng về tác giả gốc</dt><dd>{formatEth(buy.royalty)} ETH</dd></div>}
            <div><dt>Người bán nhận</dt><dd>{formatEth(buy.seller)} ETH</dd></div>
          </dl>
          <Button variant="warning" block icon="tag" disabled={locked} onClick={() => actions.buy(work)}>
            Mua đứt ngay
          </Button>
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <Icon name="scale" size={18} /> Trả giá mua đứt
        </div>
        {myOffer > 0n ? (
          <p className="muted">
            Bạn đang ký quỹ <strong className="text-strong">{formatEth(myOffer)} ETH</strong>. Nhập thêm để nâng giá hoặc rút lại bất cứ lúc nào.
          </p>
        ) : (
          <p className="muted">ETH được ký quỹ trong hợp đồng cho tới khi chủ sở hữu chấp nhận, từ chối hoặc bạn rút lại.</p>
        )}
        <div className="auction-bid">
          <EthInput value={offerText} onChange={setOfferText} placeholder={myOffer > 0n ? 'Số ETH nâng thêm' : 'Giá bạn trả'} />
          <Button
            icon="send"
            disabled={locked || !offerAmount}
            onClick={async () => {
              if (await actions.makeOffer(work, offerAmount)) setOfferText('')
            }}
          >
            {myOffer > 0n ? 'Nâng giá' : 'Gửi'}
          </Button>
        </div>
        {myOffer > 0n && (
          <Button size="sm" variant="ghost" icon="download" disabled={web3.busy} onClick={() => actions.cancelOffer(work)}>
            Rút lời trả giá
          </Button>
        )}
      </div>
    </>
  )
}

// ------------------------------------------------------------ chủ sở hữu
function OwnerPanel({ work }) {
  const web3 = useWeb3()
  const actions = useWorkActions()
  const { openModal } = useUI()
  const now = useNow(30000)
  const modal = (type, extra) => () => openModal(type, { workId: work.id, ...extra })
  const hasActiveLease = work.maxLeaseExpiry * 1000 > now
  const canAppeal = work.flagCount > 0 && (work.appealStatus === APPEAL.NONE || work.appealStatus === APPEAL.APPROVED)
  const locked = web3.busy || web3.paused

  return (
    <>
      <div className="panel panel-primary">
        <div className="panel-title">
          <Icon name="shieldCheck" size={18} /> Bạn là chủ sở hữu
        </div>
        <dl className="kv kv-tight">
          <div><dt>Giá thuê / 30 ngày</dt><dd>{formatEth(work.price)} ETH</dd></div>
          <div><dt>Giá bán đứt</dt><dd>{work.transferPrice > 0n ? `${formatEth(work.transferPrice)} ETH` : 'Không bán'}</dd></div>
          <div><dt>Khách thuê còn hạn đến</dt><dd>{hasActiveLease ? formatDate(work.maxLeaseExpiry) : 'Không có'}</dd></div>
        </dl>
        <div className="btn-row">
          <Button variant="primary" icon="award" onClick={modal('certificate', { kind: 'ownership' })}>Giấy chứng nhận</Button>
          <Button icon="eye" onClick={modal('viewer')}>Nội dung gốc</Button>
        </div>
      </div>

      {work.appealStatus === APPEAL.PENDING && (
        <Notice tone="info" icon="clock" title="Kháng nghị đang chờ Admin xét duyệt">“{work.appealReason}”</Notice>
      )}
      {work.status === 'rejected' && (
        <Notice tone="danger" icon="ban" title="Admin đã xác nhận vi phạm">Tác phẩm bị khóa vĩnh viễn trừ khi Admin khôi phục.</Notice>
      )}
      {work.status === 'removed' && (
        <Notice tone="danger" icon="ban" title="Admin đã gỡ tác phẩm này">Liên hệ Admin để được xem xét khôi phục.</Notice>
      )}
      {canAppeal && (
        <Button variant="warning" block icon="message" disabled={locked} onClick={modal('appeal')}>
          Gửi kháng nghị lên Admin
        </Button>
      )}

      {work.auction && (
        <div className="panel">
          <div className="panel-title">
            <Icon name="gavel" size={18} /> Phiên đấu giá #{work.auction.id} của bạn
          </div>
          <AuctionBox auction={work.auction} compact />
        </div>
      )}

      <div className="panel">
        <div className="panel-title">
          <Icon name="settings" size={18} /> Quản lý tác phẩm
        </div>
        <div className="action-list">
          <Button icon="tag" disabled={locked || !work.isActive} onClick={modal('editPrice')}>Cập nhật giá</Button>
          <Button icon="edit" disabled={locked || !work.tradable} onClick={modal('editInfo')}>Sửa thông tin</Button>
          <Button icon="gavel" disabled={locked || !work.tradable || Boolean(work.auction)} onClick={modal('createAuction')}>
            Mở đấu giá
          </Button>
          <Button icon="gift" disabled={locked || work.flagCount > 0} onClick={modal('transfer')}>Tặng / chuyển NFT</Button>
          <Button icon="users" onClick={modal('customers')}>Khách hàng</Button>
          {work.status === 'delisted' ? (
            <Button icon="eye" variant="success" disabled={locked || web3.isBanned} onClick={() => actions.relist(work)}>
              Mở bán lại
            </Button>
          ) : (
            <Button
              icon="eyeOff"
              variant="danger-soft"
              disabled={locked || !work.tradable || hasActiveLease}
              title={hasActiveLease ? 'Còn khách đang thuê nên chưa thể gỡ' : ''}
              onClick={() => actions.delist(work)}
            >
              Gỡ khỏi sàn
            </Button>
          )}
        </div>
        {hasActiveLease && work.tradable && (
          <span className="field-hint">Chỉ gỡ được khi không còn khách thuê trong hạn (bảo vệ quyền người thuê).</span>
        )}
      </div>
    </>
  )
}

// --------------------------------------------------------------- các tab
function ReviewsTab({ work, reviews }) {
  const web3 = useWeb3()
  const actions = useWorkActions()
  const [rating, setRating] = useState(5)
  const [comment, setComment] = useState('')

  const state = web3.userState(work.id)
  const everRented = web3.events.some(
    (e) => e.name === 'UsageRightsPurchased' && e.args.tokenId === work.id && sameAddress(e.args.renter, web3.account),
  )
  const isOriginalAuthor = sameAddress(work.originalAuthor, web3.account)
  const eligible = web3.account && !web3.isAdmin && !isOriginalAuthor && (everRented || sameAddress(work.owner, web3.account))
  const canReview = eligible && !state?.hasReviewed

  return (
    <div className="tab-panel">
      {canReview && (
        <div className="review-form">
          <div className="review-form-head">
            <strong>Đánh giá của bạn</strong>
            <Stars value={rating} size={20} onChange={setRating} />
          </div>
          <textarea
            className="input"
            rows={2}
            maxLength={500}
            placeholder="Chia sẻ trải nghiệm của bạn (không bắt buộc)…"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
          <Button
            variant="primary"
            icon="send"
            disabled={web3.busy || web3.paused || web3.isBanned}
            onClick={async () => {
              if (await actions.review(work, rating, comment.trim())) setComment('')
            }}
          >
            Gửi đánh giá
          </Button>
        </div>
      )}
      {web3.account && !web3.isAdmin && !eligible && !isOriginalAuthor && (
        <p className="muted small">Chỉ khách đã thuê hoặc mua tác phẩm mới được đánh giá, mỗi ví một lần.</p>
      )}
      {reviews.length === 0 ? (
        <p className="muted pad">Chưa có đánh giá nào.</p>
      ) : (
        <ul className="review-list">
          {reviews.map((review) => (
            <li key={`${review.reviewer}-${review.timestamp}`}>
              <Avatar address={review.reviewer} size={32} />
              <div>
                <div className="review-head">
                  <strong>{web3.displayName(review.reviewer)}</strong>
                  <Stars value={review.rating} size={13} />
                  <span className="muted">{timeAgo(review.timestamp)}</span>
                </div>
                {review.comment && <p>{review.comment}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function OffersTab({ work, isOwner }) {
  const web3 = useWeb3()
  const actions = useWorkActions()

  if (work.offers.length === 0) return <p className="muted pad">Chưa có lời trả giá nào đang ký quỹ.</p>

  return (
    <ul className="offer-list">
      {work.offers.map((offer) => {
        const mine = sameAddress(offer.bidder, web3.account)
        return (
          <li key={offer.bidder}>
            <div>
              <Address address={offer.bidder} />
              <span className="muted small">{timeAgo(offer.timestamp)}</span>
            </div>
            <Eth value={offer.amount} />
            {isOwner && (
              <div className="btn-row">
                <Button
                  size="sm"
                  variant="primary"
                  icon="check"
                  disabled={web3.busy || web3.paused || !work.tradable || Boolean(web3.bans[offer.bidder.toLowerCase()])}
                  onClick={() => actions.acceptOffer(work, offer)}
                >
                  Chấp nhận
                </Button>
                <Button size="sm" icon="x" disabled={web3.busy} onClick={() => actions.rejectOffer(work, offer)}>
                  Từ chối
                </Button>
              </div>
            )}
            {mine && (
              <Button size="sm" icon="download" disabled={web3.busy} onClick={() => actions.cancelOffer(work)}>
                Rút lại
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function FlagsTab({ work, flags }) {
  const web3 = useWeb3()
  const { openModal } = useUI()
  const state = web3.userState(work.id)
  const isOwner = sameAddress(work.owner, web3.account)

  return (
    <div className="tab-panel">
      {flags.length === 0 ? (
        <p className="muted pad">Tác phẩm chưa bị báo cáo trong vòng xét duyệt hiện tại.</p>
      ) : (
        <ul className="flag-list">
          {flags.map((flag) => (
            <li key={`${flag.reporter}-${flag.timestamp}`}>
              <Icon name="flag" size={15} />
              <div>
                <p>“{flag.reason}”</p>
                <span className="muted small">
                  {web3.displayName(flag.reporter)} · {formatDateTime(flag.timestamp)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {work.appealStatus === APPEAL.PENDING && (
        <Notice tone="info" icon="message" title={`Kháng nghị của chủ sở hữu (${formatDateTime(work.appealedAt)})`}>
          “{work.appealReason}”
        </Notice>
      )}
      {!isOwner && !web3.isAdmin && work.isActive && (
        <Button
          size="sm"
          variant="danger-soft"
          icon="flag"
          disabled={Boolean(state?.hasFlagged) || web3.paused || web3.isBanned}
          onClick={() => openModal('flag', { workId: work.id })}
        >
          {state?.hasFlagged ? 'Bạn đã báo cáo tác phẩm này' : 'Báo cáo vi phạm'}
        </Button>
      )}
    </div>
  )
}
