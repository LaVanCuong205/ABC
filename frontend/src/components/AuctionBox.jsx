import { useState } from 'react'
import Icon from './Icon.jsx'
import { Address, Badge, Button, Eth, EthInput } from './ui.jsx'
import { AUCTION_STATUS, AUCTION_STATUS_META } from '../lib/config.js'
import { ethPlain, formatDateTime, formatEth, formatRemaining, parseEthInput, sameAddress } from '../lib/format.js'
import { useNow, useWeb3 } from '../state/contexts.js'
import { useWorkActions } from '../state/useWorkActions.js'

/** Khối thông tin + thao tác của một phiên đấu giá (đặt giá, chốt, hủy). */
export default function AuctionBox({ auction, compact = false }) {
  const web3 = useWeb3()
  const actions = useWorkActions()
  const now = useNow(1000)
  // Ô nhập trống nghĩa là đặt đúng mức tối thiểu hiện tại
  const [bidText, setBidText] = useState('')

  const remaining = auction.endTime - Math.floor(now / 1000)
  const isActive = auction.status === AUCTION_STATUS.ACTIVE
  const ended = isActive && remaining <= 0
  const isSeller = sameAddress(auction.seller, web3.account)
  const isLeader = sameAddress(auction.highestBidder, web3.account)
  const bid = bidText ? parseEthInput(bidText) : auction.minNextBid
  const bidTooLow = bid === null || bid < auction.minNextBid
  const locked = web3.busy || web3.paused || web3.isBanned || web3.wrongNetwork

  return (
    <div className={`auction-box ${compact ? 'is-compact' : ''}`}>
      <div className="auction-figures">
        <div>
          <span className="label">{auction.bidCount ? 'Giá cao nhất' : 'Giá khởi điểm'}</span>
          <Eth value={auction.bidCount ? auction.highestBid : auction.startPrice} className="eth-lg" />
          <span className="muted small">{auction.bidCount} lượt đặt giá</span>
        </div>
        <div className="align-right">
          <span className="label">{isActive ? (ended ? 'Đã hết giờ' : 'Còn lại') : 'Kết thúc lúc'}</span>
          {isActive && !ended ? (
            <span className={`countdown ${remaining < 300 ? 'is-urgent' : ''}`}>
              <Icon name="clock" size={16} /> {formatRemaining(remaining)}
            </span>
          ) : (
            <span className="countdown is-ended">{formatDateTime(auction.endTime)}</span>
          )}
          {!isActive && <Badge tone={AUCTION_STATUS_META[auction.status].tone}>{AUCTION_STATUS_META[auction.status].label}</Badge>}
        </div>
      </div>

      {auction.highestBidder && (
        <div className="auction-leader">
          <span className="muted">{auction.status === AUCTION_STATUS.SETTLED ? 'Người thắng' : 'Đang dẫn đầu'}</span>
          <Address address={auction.highestBidder} />
        </div>
      )}

      {isActive && !ended && !isSeller && (
        <div className="auction-bid">
          <EthInput value={bidText} onChange={setBidText} placeholder={ethPlain(auction.minNextBid)} aria-label="Giá đặt" />
          <Button
            variant="primary"
            icon="gavel"
            disabled={locked || bidTooLow}
            onClick={async () => {
              if (await actions.placeBid(auction, bid)) setBidText('')
            }}
          >
            {isLeader ? 'Nâng giá' : 'Đặt giá'}
          </Button>
        </div>
      )}
      {isActive && !ended && !isSeller && (
        <span className={`field-hint ${bidText && bidTooLow ? 'field-error' : ''}`}>
          Tối thiểu {formatEth(auction.minNextBid, 6)} ETH{auction.bidCount ? ' (cao hơn giá dẫn đầu 5%)' : ''}.
          {isLeader ? ' Bạn đang dẫn đầu.' : ' Tiền bị vượt giá sẽ được hoàn để bạn rút về.'}
        </span>
      )}

      {ended && (
        <Button variant="primary" block icon="check" disabled={locked} onClick={() => actions.settleAuction(auction)}>
          {auction.bidCount ? 'Chốt phiên và chuyển nhượng' : 'Đóng phiên (không có lượt đặt)'}
        </Button>
      )}

      {isActive && !ended && (isSeller || web3.isAdmin) && (
        <Button
          size="sm"
          variant="ghost"
          icon="x"
          disabled={web3.busy || (isSeller && !web3.isAdmin && auction.bidCount > 0)}
          title={isSeller && auction.bidCount > 0 ? 'Đã có người đặt giá nên người bán không thể hủy' : ''}
          onClick={() => actions.cancelAuction(auction)}
        >
          Hủy phiên
        </Button>
      )}
    </div>
  )
}
