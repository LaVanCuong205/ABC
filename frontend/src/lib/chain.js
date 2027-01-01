import { ethers } from 'ethers'
import { ABIS, ADDRESSES, APPEAL, AUCTION_MIN_INCREMENT_BPS, AUCTION_STATUS, CHAIN_ID, FLAG_THRESHOLD, RPC_URL } from './config.js'
import { lower } from './format.js'

/** Kết nối chỉ-đọc tới nút blockchain: xem sàn không cần ví. */
export const readProvider = new ethers.JsonRpcProvider(RPC_URL, CHAIN_ID, { staticNetwork: true })

export const hasDeployment = Boolean(ADDRESSES.manager && ADDRESSES.auction && ADDRESSES.registry)

export function contractsFor(runner) {
  return {
    manager: new ethers.Contract(ADDRESSES.manager, ABIS.manager, runner),
    auction: new ethers.Contract(ADDRESSES.auction, ABIS.auction, runner),
    registry: new ethers.Contract(ADDRESSES.registry, ABIS.registry, runner),
  }
}

const reader = hasDeployment ? contractsFor(readProvider) : null

const NUMBER_ARGS = new Set([
  'tokenId', 'auctionId', 'timestamp', 'expiry', 'endTime', 'months', 'round', 'flagCount', 'rating',
])
// Sự kiện chuẩn ERC-721 trùng nội dung với sự kiện nghiệp vụ nên không đưa vào nhật ký
const IGNORED_EVENTS = new Set(['Transfer', 'Approval', 'ApprovalForAll', 'MetadataUpdate', 'BatchMetadataUpdate'])

function normalizeEvent(log, source) {
  if (!log.fragment || !log.args || IGNORED_EVENTS.has(log.fragment.name)) return null
  const args = {}
  log.fragment.inputs.forEach((input, index) => {
    const value = log.args[index]
    args[input.name] = NUMBER_ARGS.has(input.name) ? Number(value) : value
  })
  return {
    key: `${source}-${log.blockNumber}-${log.index}`,
    source,
    name: log.fragment.name,
    args,
    txHash: log.transactionHash,
    blockNumber: log.blockNumber,
    logIndex: log.index,
    timestamp: args.timestamp || 0,
  }
}

/**
 * Trạng thái hiển thị của tác phẩm:
 * active    - đang giao dịch bình thường
 * flagged   - có cờ vi phạm, tạm ngưng giao dịch nhưng vẫn hiển thị
 * locked    - đủ 3 cờ, bị ẩn chờ Admin xét
 * rejected  - Admin xác nhận vi phạm
 * delisted  - chủ sở hữu tự gỡ (có thể mở bán lại)
 * removed   - Admin cưỡng chế gỡ
 */
function workStatus(work) {
  if (work.isActive) return work.flagCount > 0 ? 'flagged' : 'active'
  if (work.appealStatus === APPEAL.REJECTED) return 'rejected'
  if (work.removedByOwner) return 'delisted'
  if (work.flagCount >= FLAG_THRESHOLD) return 'locked'
  return 'removed'
}

export function minNextBid(auction) {
  if (!auction.bidCount) return auction.startPrice
  const step = (auction.highestBid * AUCTION_MIN_INCREMENT_BPS) / 10000n
  return auction.highestBid + (step === 0n ? 1n : step)
}

function groupBy(list, keyOf, valueOf = (x) => x) {
  const map = {}
  for (const item of list) (map[keyOf(item)] ||= []).push(valueOf(item))
  return map
}

/** Đọc toàn bộ trạng thái cần hiển thị trong một lượt (các lệnh gọi chạy song song). */
export async function loadSnapshot(account) {
  if (!hasDeployment) return { status: 'not-deployed' }

  const code = await readProvider.getCode(ADDRESSES.manager)
  if (code === '0x') return { status: 'not-deployed' }

  const { manager, auction, registry } = reader
  const [
    rawWorks, rawStats, platform, admin, pendingAdmin, paused, managerLogs,
    rawAuctions, auctionLogs, auctionFeeBalance, auctionVolume, auctionSettled,
    registryLogs, blockNumber,
  ] = await Promise.all([
    manager.getAllWorks(),
    manager.getAllWorkStats(),
    manager.getPlatformStats(),
    manager.admin(),
    manager.pendingAdmin(),
    manager.paused(),
    manager.queryFilter('*', 0, 'latest'),
    auction.getAuctions(),
    auction.queryFilter('*', 0, 'latest'),
    auction.feeBalance(),
    auction.totalVolume(),
    auction.totalSettled(),
    registry.queryFilter('*', 0, 'latest'),
    readProvider.getBlockNumber(),
  ])

  const auctions = rawAuctions.map((a) => {
    const item = {
      id: Number(a.id),
      tokenId: Number(a.tokenId),
      seller: a.seller,
      startPrice: a.startPrice,
      highestBid: a.highestBid,
      highestBidder: a.bidCount > 0n ? a.highestBidder : '',
      startTime: Number(a.startTime),
      endTime: Number(a.endTime),
      bidCount: Number(a.bidCount),
      status: Number(a.status),
    }
    item.minNextBid = minNextBid(item)
    return item
  })
  const activeAuctionByToken = {}
  for (const a of auctions) if (a.status === AUCTION_STATUS.ACTIVE) activeAuctionByToken[a.tokenId] = a

  const works = rawWorks.map((w, index) => {
    const stats = rawStats[index]
    const work = {
      id: Number(w.id),
      originalAuthor: w.originalAuthor,
      owner: w.author,
      title: w.title,
      category: w.category,
      description: w.description,
      uri: w.uri,
      contentHash: w.contentHash,
      price: w.price,
      transferPrice: w.transferPrice,
      royaltyPercent: Number(w.royaltyPercent),
      isActive: w.isActive,
      flagCount: Number(w.flagCount),
      maxLeaseExpiry: Number(w.maxLeaseExpiry),
      createdAt: Number(w.createdAt),
      lastTransferredAt: Number(w.lastTransferredAt),
      flagRound: Number(w.flagRound),
      appealStatus: Number(w.appealStatus),
      appealReason: w.appealReason,
      appealedAt: Number(w.appealedAt),
      rentCount: Number(stats.rentCount),
      saleCount: Number(stats.saleCount),
      volume: stats.volume,
      ratingCount: Number(stats.ratingCount),
      rating: stats.ratingCount > 0n ? Number(stats.ratingSum) / Number(stats.ratingCount) : 0,
      offerCount: Number(stats.offerCount),
      removedByOwner: stats.removedByOwner,
      offers: [],
    }
    work.status = workStatus(work)
    work.tradable = work.status === 'active'
    work.auction = activeAuctionByToken[work.id] || null
    return work
  })

  // Lời trả giá đang ký quỹ: chỉ hỏi những tác phẩm thực sự có
  await Promise.all(works.filter((w) => w.offerCount > 0).map(async (w) => {
    const offers = await manager.getOffers(w.id)
    w.offers = offers
      .map((o) => ({ bidder: o.bidder, amount: o.amount, timestamp: Number(o.timestamp) }))
      .sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0))
  }))

  const allEvents = [
    ...managerLogs.map((log) => normalizeEvent(log, 'manager')),
    ...auctionLogs.map((log) => normalizeEvent(log, 'auction')),
    ...registryLogs.map((log) => normalizeEvent(log, 'registry')),
  ].filter(Boolean)

  // Một giao dịch có thể phát nhiều sự kiện mô tả cùng một việc; giữ lại sự kiện giàu thông tin nhất
  const namesByTx = {}
  for (const e of allEvents) (namesByTx[e.txHash] ||= new Set()).add(e.name)
  const events = allEvents.filter((e) => {
    const names = namesByTx[e.txHash]
    if (e.name === 'PriceUpdated' && names.has('WorkRegistered')) return false
    if (e.name === 'WorkStatusChanged' && (names.has('DisputeResolved') || names.has('WorkFlagged'))) return false
    if (e.name === 'OwnershipTransferred' && e.args.price === 0n && names.has('AuctionSettled')) return false
    return true
  }).sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex)

  const named = (name) => events.filter((e) => e.name === name)

  const profiles = {}
  const bans = {}
  // `events` xếp mới → cũ nên duyệt ngược để bản ghi mới nhất thắng
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i]
    if (e.name === 'ProfileUpdated') profiles[lower(e.args.user)] = { name: e.args.name, bio: e.args.bio, link: e.args.link }
    if (e.name === 'UserBanStatusChanged') bans[lower(e.args.user)] = e.args.isBanned
  }

  const snapshot = {
    status: 'ready',
    blockNumber,
    admin,
    pendingAdmin: pendingAdmin === ethers.ZeroAddress ? '' : pendingAdmin,
    paused,
    platform: {
      worksCount: Number(platform.worksCount),
      rentals: Number(platform.rentals),
      sales: Number(platform.sales),
      volume: platform.volume,
      feesCollected: platform.feesCollected,
      treasury: platform.treasury,
      feeBps: Number(platform.feeBps),
    },
    auctionPlatform: { feeBalance: auctionFeeBalance, volume: auctionVolume, settled: Number(auctionSettled) },
    works,
    auctions,
    events,
    profiles,
    bans,
    flagsByWork: groupBy(named('WorkFlagged'), (e) => e.args.tokenId, (e) => ({
      reporter: e.args.reporter, reason: e.args.reason, timestamp: e.timestamp, round: e.args.round,
    })),
    reviewsByWork: groupBy(named('ReviewSubmitted'), (e) => e.args.tokenId, (e) => ({
      reviewer: e.args.reviewer, rating: e.args.rating, comment: e.args.comment, timestamp: e.timestamp,
    })),
    registrationTx: Object.fromEntries(named('WorkRegistered').map((e) => [e.args.tokenId, e.txHash])),
    user: null,
  }

  if (account) {
    const [states, banned, balance, pendingReturns, auctionApproved] = await Promise.all([
      manager.getUserStates(account),
      manager.banned(account),
      readProvider.getBalance(account),
      auction.pendingReturns(account),
      manager.isApprovedForAll(account, ADDRESSES.auction),
    ])
    snapshot.user = {
      account,
      banned,
      balance,
      pendingReturns,
      auctionApproved,
      states: states.map((s) => ({
        hasAccess: s.hasAccess,
        expiry: Number(s.expiry),
        hasFlagged: s.hasFlagged,
        cooldownUntil: Number(s.cooldownUntil),
        hasReviewed: s.hasReviewed,
        offerAmount: s.offerAmount,
      })),
    }
  }

  return snapshot
}

export const EMPTY_SNAPSHOT = {
  status: 'loading',
  blockNumber: 0,
  admin: '',
  pendingAdmin: '',
  paused: false,
  platform: { worksCount: 0, rentals: 0, sales: 0, volume: 0n, feesCollected: 0n, treasury: 0n, feeBps: 0 },
  auctionPlatform: { feeBalance: 0n, volume: 0n, settled: 0 },
  works: [],
  auctions: [],
  events: [],
  profiles: {},
  bans: {},
  flagsByWork: {},
  reviewsByWork: {},
  registrationTx: {},
  user: null,
}
