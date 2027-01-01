import managerArtifact from '../contracts/CopyrightManager.json'
import auctionArtifact from '../contracts/CopyrightAuction.json'
import registryArtifact from '../contracts/AuthorRegistry.json'
import deployments from '../contracts/deployments.json'

export const CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || 31337)
export const RPC_URL = import.meta.env.VITE_RPC_URL || 'http://127.0.0.1:8545'
export const CHAIN_NAME = import.meta.env.VITE_CHAIN_NAME || (CHAIN_ID === 31337 ? 'Hardhat Local' : `Chain ${CHAIN_ID}`)
export const EXPLORER_URL = import.meta.env.VITE_EXPLORER_URL || ''
export const IS_LOCAL_CHAIN = CHAIN_ID === 31337

export const ADDRESSES = deployments[String(CHAIN_ID)] || {}
export const ABIS = {
  manager: managerArtifact.abi,
  auction: auctionArtifact.abi,
  registry: registryArtifact.abi,
}

export const APP_NAME = 'Nexus Copyright'

export const CATEGORIES = [
  { name: 'Sách & Văn bản', icon: 'book', hue: 28 },
  { name: 'Âm nhạc & Audio', icon: 'music', hue: 330 },
  { name: 'Hình ảnh & Đồ họa', icon: 'image', hue: 265 },
  { name: 'Phần mềm & Source Code', icon: 'code', hue: 160 },
  { name: 'Khóa học & Video', icon: 'video', hue: 205 },
  { name: 'Lĩnh vực Khác', icon: 'layers', hue: 230 },
]
export const categoryMeta = (name) => CATEGORIES.find((c) => c.name === name) || CATEGORIES[CATEGORIES.length - 1]

// Tham số kinh doanh, khớp với hằng số trong hợp đồng
export const LEASE_TERMS = [
  { months: 1, discount: 0 },
  { months: 3, discount: 5 },
  { months: 6, discount: 10 },
  { months: 12, discount: 15 },
]
export const FLAG_THRESHOLD = 3
export const MAX_ROYALTY = 20
export const TRANSFER_COOLDOWN_DAYS = 7
export const AUCTION_MIN_INCREMENT_BPS = 500n

export const AUCTION_DURATIONS = [
  { label: '2 phút (demo)', seconds: 120 },
  { label: '1 giờ', seconds: 3600 },
  { label: '1 ngày', seconds: 86400 },
  { label: '3 ngày', seconds: 3 * 86400 },
  { label: '7 ngày', seconds: 7 * 86400 },
]

export const FLAG_REASONS = [
  'Sao chép hoặc đạo nhái tác phẩm đã có bản quyền',
  'Nội dung trùng lặp hoặc giả mạo nguồn gốc',
  'Đăng tải khi chưa được tác giả gốc cho phép',
  'Thông tin mô tả hoặc đường dẫn IPFS sai lệch',
]

export const APPEAL = { NONE: 0, PENDING: 1, APPROVED: 2, REJECTED: 3 }
export const AUCTION_STATUS = { ACTIVE: 0, SETTLED: 1, CANCELLED: 2, FAILED: 3 }

export const AUCTION_STATUS_META = {
  [AUCTION_STATUS.ACTIVE]: { tone: 'info', label: 'Đang diễn ra' },
  [AUCTION_STATUS.SETTLED]: { tone: 'success', label: 'Đã chốt' },
  [AUCTION_STATUS.CANCELLED]: { tone: 'neutral', label: 'Đã hủy' },
  [AUCTION_STATUS.FAILED]: { tone: 'danger', label: 'Thất bại - đã hoàn tiền' },
}
