import { bpsToPercent, formatEth } from './format.js'

/**
 * Diễn giải một sự kiện on-chain thành nội dung hiển thị.
 * @param event  sự kiện đã chuẩn hóa (xem lib/chain.js)
 * @param name   hàm đổi địa chỉ ví thành tên hiển thị
 */
export function describeEvent(event, name) {
  const a = event.args
  const eth = (wei) => `${formatEth(wei)} ETH`

  switch (event.name) {
    case 'WorkRegistered':
      return { group: 'register', icon: 'fileCheck', tone: 'primary', label: 'Đăng ký bản quyền', actor: a.originalAuthor, text: `${name(a.originalAuthor)} đăng ký “${a.title}”` }
    case 'UsageRightsPurchased':
      return { group: 'trade', icon: 'key', tone: 'success', label: 'Thuê quyền sử dụng', actor: a.renter, amount: a.price, text: `${name(a.renter)} thuê ${a.months} tháng với giá ${eth(a.price)}` }
    case 'OwnershipTransferred':
      return a.price > 0n
        ? { group: 'trade', icon: 'tag', tone: 'warning', label: 'Mua đứt', actor: a.to, amount: a.price, text: `${name(a.to)} mua từ ${name(a.from)} với giá ${eth(a.price)}${a.royaltyPaid > 0n ? ` · hoa hồng tác giả ${eth(a.royaltyPaid)}` : ''}` }
        : { group: 'trade', icon: 'gift', tone: 'info', label: 'Chuyển nhượng trực tiếp', actor: a.from, text: `${name(a.from)} chuyển quyền sở hữu cho ${name(a.to)}` }
    case 'PriceUpdated':
      return { group: 'manage', icon: 'edit', tone: 'neutral', label: 'Cập nhật giá', text: `Giá thuê ${eth(a.price)}${a.transferPrice > 0n ? ` · giá bán đứt ${eth(a.transferPrice)}` : ' · không bán đứt'}` }
    case 'WorkInfoUpdated':
      return { group: 'manage', icon: 'edit', tone: 'neutral', label: 'Sửa thông tin', text: `Đổi tên thành “${a.title}” (${a.category})` }
    case 'WorkStatusChanged':
      return { group: 'manage', icon: a.isActive ? 'eye' : 'eyeOff', tone: a.isActive ? 'success' : 'neutral', label: a.isActive ? 'Mở lại trên sàn' : 'Gỡ khỏi sàn', actor: a.by, text: a.isActive ? `${name(a.by)} mở bán lại tác phẩm` : `Tác phẩm bị gỡ khỏi sàn bởi ${name(a.by)}` }
    case 'ReviewSubmitted':
      return { group: 'social', icon: 'star', tone: 'warning', label: 'Đánh giá', actor: a.reviewer, text: `${name(a.reviewer)} đánh giá ${a.rating}/5 sao${a.comment ? `: “${a.comment}”` : ''}` }
    case 'AuthorTipped':
      return { group: 'social', icon: 'coins', tone: 'success', label: 'Ủng hộ tác giả', actor: a.from, amount: a.amount, text: `${name(a.from)} ủng hộ ${name(a.to)} ${eth(a.amount)}` }
    case 'OfferMade':
      return { group: 'trade', icon: 'scale', tone: 'info', label: 'Trả giá', actor: a.bidder, amount: a.amount, text: `${name(a.bidder)} ký quỹ trả giá ${eth(a.amount)}` }
    case 'OfferCancelled':
      return { group: 'trade', icon: 'x', tone: 'neutral', label: 'Hoàn trả giá', actor: a.bidder, amount: a.amount, text: `Hoàn ${eth(a.amount)} ký quỹ cho ${name(a.bidder)}` }
    case 'OfferAccepted':
      return { group: 'trade', icon: 'check', tone: 'success', label: 'Chấp nhận trả giá', actor: a.seller, amount: a.amount, text: `${name(a.seller)} chấp nhận lời trả giá ${eth(a.amount)} của ${name(a.bidder)}` }
    case 'WorkFlagged':
      return { group: 'dispute', icon: 'flag', tone: 'danger', label: 'Báo cáo vi phạm', actor: a.reporter, text: `${name(a.reporter)} báo cáo (${a.flagCount}/3): “${a.reason}”` }
    case 'AppealSubmitted':
      return { group: 'dispute', icon: 'message', tone: 'warning', label: 'Kháng nghị', actor: a.author, text: `${name(a.author)} kháng nghị: “${a.reason}”` }
    case 'DisputeResolved':
      return a.isRestore
        ? { group: 'dispute', icon: 'checkCircle', tone: 'success', label: 'Admin gỡ cờ', text: 'Admin bác báo cáo và khôi phục tác phẩm' }
        : { group: 'dispute', icon: 'ban', tone: 'danger', label: 'Admin xác nhận vi phạm', text: 'Admin xác nhận vi phạm và khóa tác phẩm' }
    case 'PausedStateChanged':
      return { group: 'admin', icon: a.paused ? 'pause' : 'play', tone: a.paused ? 'danger' : 'success', label: a.paused ? 'Tạm dừng hệ thống' : 'Mở lại hệ thống', text: a.paused ? 'Admin kích hoạt tạm dừng khẩn cấp' : 'Admin mở lại giao dịch' }
    case 'PlatformFeeUpdated':
      return { group: 'admin', icon: 'settings', tone: 'neutral', label: 'Đổi phí nền tảng', text: `Phí nền tảng mới: ${bpsToPercent(a.feeBps)}%` }
    case 'TreasuryWithdrawn':
      return { group: 'admin', icon: 'coins', tone: 'neutral', label: 'Rút quỹ', amount: a.amount, text: `Admin rút ${eth(a.amount)} về ${name(a.to)}` }
    case 'UserBanStatusChanged':
      return { group: 'admin', icon: a.isBanned ? 'ban' : 'unlock', tone: a.isBanned ? 'danger' : 'success', label: a.isBanned ? 'Khóa tài khoản' : 'Mở khóa tài khoản', actor: a.user, text: `${a.isBanned ? 'Khóa' : 'Mở khóa'} ví ${name(a.user)}` }
    case 'AdminTransferStarted':
      return { group: 'admin', icon: 'shield', tone: 'warning', label: 'Đề cử Admin', text: `${name(a.currentAdmin)} đề cử ${name(a.pendingAdmin)} làm Admin` }
    case 'AdminTransferred':
      return { group: 'admin', icon: 'shield', tone: 'warning', label: 'Chuyển quyền Admin', text: `${name(a.newAdmin)} nhận quyền Admin từ ${name(a.previousAdmin)}` }
    case 'AuctionCreated':
      return { group: 'auction', icon: 'gavel', tone: 'info', label: 'Mở đấu giá', actor: a.seller, amount: a.startPrice, text: `${name(a.seller)} mở phiên #${a.auctionId}, giá khởi điểm ${eth(a.startPrice)}` }
    case 'BidPlaced':
      return { group: 'auction', icon: 'trending', tone: 'info', label: 'Đặt giá', actor: a.bidder, amount: a.amount, text: `${name(a.bidder)} đặt ${eth(a.amount)} ở phiên #${a.auctionId}` }
    case 'AuctionSettled':
      return { group: 'auction', icon: 'award', tone: 'success', label: 'Chốt đấu giá', actor: a.winner, amount: a.amount, text: `${name(a.winner)} thắng phiên #${a.auctionId} với ${eth(a.amount)}${a.royaltyPaid > 0n ? ` · hoa hồng tác giả ${eth(a.royaltyPaid)}` : ''}` }
    case 'AuctionCancelled':
      return { group: 'auction', icon: 'x', tone: 'neutral', label: 'Hủy đấu giá', actor: a.by, text: `Phiên #${a.auctionId} đã đóng mà không có người thắng` }
    case 'AuctionFailed':
      return { group: 'auction', icon: 'alert', tone: 'danger', label: 'Đấu giá thất bại', actor: a.bidder, amount: a.refunded, text: `Phiên #${a.auctionId} không chuyển được NFT, hoàn ${eth(a.refunded)} cho ${name(a.bidder)}` }
    case 'Withdrawn':
      return { group: 'auction', icon: 'download', tone: 'neutral', label: 'Rút tiền đấu giá', actor: a.user, amount: a.amount, text: `${name(a.user)} rút ${eth(a.amount)} về ví` }
    case 'FeesWithdrawn':
      return { group: 'admin', icon: 'coins', tone: 'neutral', label: 'Rút phí đấu giá', amount: a.amount, text: `Admin rút ${eth(a.amount)} phí đấu giá` }
    case 'ProfileUpdated':
      return { group: 'social', icon: 'user', tone: 'neutral', label: 'Cập nhật hồ sơ', actor: a.user, text: `${name(a.user)} cập nhật hồ sơ tác giả` }
    default:
      return { group: 'other', icon: 'activity', tone: 'neutral', label: event.name, text: '' }
  }
}

export const EVENT_GROUPS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'register', label: 'Đăng ký' },
  { value: 'trade', label: 'Thuê & mua bán' },
  { value: 'auction', label: 'Đấu giá' },
  { value: 'dispute', label: 'Tranh chấp' },
  { value: 'social', label: 'Đánh giá & ủng hộ' },
  { value: 'manage', label: 'Quản lý tác phẩm' },
  { value: 'admin', label: 'Quản trị' },
]
