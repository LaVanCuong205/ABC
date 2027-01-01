import { ADDRESSES, LEASE_TERMS } from '../lib/config.js'
import { formatEth, sameAddress } from '../lib/format.js'
import { useUI, useWeb3 } from './contexts.js'

/** Báo giá thuê theo kỳ hạn, cùng công thức với `quoteLease` trong hợp đồng. */
export function quoteLease(price, months) {
  const discount = BigInt(LEASE_TERMS.findLast((t) => months >= t.months)?.discount ?? 0)
  return (price * BigInt(months) * (100n - discount)) / 100n
}

/** Phân tích một giao dịch mua đứt: phí nền tảng, hoa hồng tác giả gốc, người bán thực nhận. */
export function saleBreakdown(work, amount, feeBps) {
  const fee = (amount * BigInt(feeBps)) / 10000n
  const royalty = sameAddress(work.owner, work.originalAuthor) ? 0n : (amount * BigInt(work.royaltyPercent)) / 100n
  return { fee, royalty, seller: amount - fee - royalty }
}

/** Các thao tác giao dịch dùng chung giữa nhiều màn hình. */
export function useWorkActions() {
  const web3 = useWeb3()
  const { confirm, openModal } = useUI()

  /** Trả về true nếu ví sẵn sàng giao dịch; nếu chưa kết nối thì mở hộp chọn ví. */
  const ready = () => {
    if (web3.account) return true
    openModal('wallet')
    return false
  }

  return {
    ready,

    rent: (work, months) => {
      if (!ready()) return false
      const total = quoteLease(work.price, months)
      return web3.send(
        `Thuê “${work.title}”`,
        (c) => c.manager.rentWork(work.id, months, { value: total }),
        `Đã thuê ${months} tháng với ${formatEth(total)} ETH`,
      )
    },

    buy: async (work) => {
      if (!ready()) return false
      const { fee, royalty } = saleBreakdown(work, work.transferPrice, web3.platform.feeBps)
      const ok = await confirm({
        title: 'Mua đứt bản quyền',
        message: `Bạn sẽ trở thành chủ sở hữu mới của “${work.title}”. Giao dịch không thể hoàn tác.`,
        details: [
          ['Giá mua', `${formatEth(work.transferPrice)} ETH`],
          ['Trong đó phí nền tảng', `${formatEth(fee)} ETH`],
          ['Hoa hồng tác giả gốc', `${formatEth(royalty)} ETH`],
        ],
        confirmLabel: 'Mua ngay',
      })
      if (!ok) return false
      return web3.send(
        `Mua đứt “${work.title}”`,
        (c) => c.manager.buyFullOwnership(work.id, { value: work.transferPrice }),
        'Bạn đã là chủ sở hữu mới của tác phẩm',
      )
    },

    makeOffer: (work, amount) => {
      if (!ready()) return false
      return web3.send(
        'Gửi lời trả giá',
        (c) => c.manager.makeOffer(work.id, { value: amount }),
        `Đã ký quỹ ${formatEth(amount)} ETH cho lời trả giá`,
      )
    },

    cancelOffer: (work) =>
      web3.send('Rút lời trả giá', (c) => c.manager.cancelOffer(work.id), 'Đã nhận lại tiền ký quỹ'),

    acceptOffer: async (work, offer) => {
      const { fee, royalty, seller } = saleBreakdown(work, offer.amount, web3.platform.feeBps)
      const ok = await confirm({
        title: 'Chấp nhận lời trả giá',
        message: `Quyền sở hữu “${work.title}” sẽ chuyển cho ${web3.displayName(offer.bidder)}. Giao dịch không thể hoàn tác.`,
        details: [
          ['Giá trả', `${formatEth(offer.amount)} ETH`],
          ['Phí nền tảng', `− ${formatEth(fee)} ETH`],
          ['Hoa hồng tác giả gốc', `− ${formatEth(royalty)} ETH`],
          ['Bạn thực nhận', `${formatEth(seller)} ETH`],
        ],
        confirmLabel: 'Chấp nhận và chuyển nhượng',
      })
      if (!ok) return false
      return web3.send('Chấp nhận lời trả giá', (c) => c.manager.acceptOffer(work.id, offer.bidder), 'Đã chuyển nhượng tác phẩm')
    },

    rejectOffer: (work, offer) =>
      web3.send('Từ chối lời trả giá', (c) => c.manager.rejectOffer(work.id, offer.bidder), 'Đã hoàn tiền cho người trả giá'),

    delist: async (work) => {
      const ok = await confirm({
        title: 'Gỡ tác phẩm khỏi sàn',
        message: `“${work.title}” sẽ không còn hiển thị để thuê hoặc mua. Bạn có thể mở bán lại bất cứ lúc nào.`,
        confirmLabel: 'Gỡ khỏi sàn',
        danger: true,
      })
      if (!ok) return false
      return web3.send('Gỡ tác phẩm khỏi sàn', (c) => c.manager.deleteWork(work.id), 'Đã gỡ tác phẩm khỏi sàn')
    },

    relist: (work) =>
      web3.send('Mở bán lại tác phẩm', (c) => c.manager.relistWork(work.id), 'Tác phẩm đã hiển thị lại trên sàn'),

    review: (work, rating, comment) =>
      web3.send('Gửi đánh giá', (c) => c.manager.submitReview(work.id, rating, comment), 'Cảm ơn bạn đã đánh giá'),

    // ---- đấu giá ----
    approveAuctionHouse: () =>
      web3.send(
        'Cấp quyền cho sàn đấu giá',
        (c) => c.manager.setApprovalForAll(ADDRESSES.auction, true),
        'Sàn đấu giá đã được phép chuyển NFT khi chốt phiên',
      ),

    placeBid: (auction, amount) => {
      if (!ready()) return false
      return web3.send(
        `Đặt giá phiên #${auction.id}`,
        (c) => c.auction.placeBid(auction.id, { value: amount }),
        `Bạn đang dẫn đầu với ${formatEth(amount)} ETH`,
      )
    },

    settleAuction: (auction) => {
      if (!ready()) return false
      return web3.send(`Chốt phiên #${auction.id}`, (c) => c.auction.settle(auction.id), 'Phiên đấu giá đã được chốt')
    },

    cancelAuction: async (auction) => {
      const ok = await confirm({
        title: `Hủy phiên đấu giá #${auction.id}`,
        message: 'Phiên sẽ đóng lại. Nếu đã có người đặt giá, họ sẽ được hoàn tiền để tự rút về.',
        confirmLabel: 'Hủy phiên',
        danger: true,
      })
      if (!ok) return false
      return web3.send(`Hủy phiên #${auction.id}`, (c) => c.auction.cancelAuction(auction.id), 'Đã hủy phiên đấu giá')
    },
  }
}
