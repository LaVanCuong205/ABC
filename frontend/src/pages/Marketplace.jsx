import { useMemo, useState } from 'react'
import Icon from '../components/Icon.jsx'
import WorkCard from '../components/WorkCard.jsx'
import { Button, Empty, EthInput, Skeleton, Stat } from '../components/ui.jsx'
import { CATEGORIES } from '../lib/config.js'
import { bpsToPercent, formatEth, lower, parseEthInput } from '../lib/format.js'
import { useUI, useWeb3 } from '../state/contexts.js'

const SORTS = [
  { value: 'newest', label: 'Mới đăng ký' },
  { value: 'popular', label: 'Được thuê nhiều' },
  { value: 'rating', label: 'Đánh giá cao' },
  { value: 'price_asc', label: 'Giá thuê tăng dần' },
  { value: 'price_desc', label: 'Giá thuê giảm dần' },
]

const compareBig = (a, b) => (a > b ? 1 : a < b ? -1 : 0)

export default function Marketplace() {
  const web3 = useWeb3()
  const { favorites, navigate } = useUI()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState('newest')
  const [onlyForSale, setOnlyForSale] = useState(false)
  const [onlyAuction, setOnlyAuction] = useState(false)
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [minPrice, setMinPrice] = useState('')
  const [maxPrice, setMaxPrice] = useState('')

  // Sàn chỉ hiện tác phẩm còn hoạt động (kể cả đang bị báo cáo, kèm cảnh báo)
  const listed = useMemo(() => web3.works.filter((w) => w.isActive), [web3.works])

  const results = useMemo(() => {
    const text = query.trim().toLowerCase()
    const min = parseEthInput(minPrice)
    const max = parseEthInput(maxPrice)

    const filtered = listed.filter((w) => {
      if (category !== 'all' && w.category !== category) return false
      if (onlyForSale && w.transferPrice === 0n) return false
      if (onlyAuction && !w.auction) return false
      if (onlyFavorites && !favorites.includes(w.id)) return false
      if (min !== null && w.price < min) return false
      if (max !== null && w.price > max) return false
      if (!text) return true
      const authorName = lower(web3.profiles[lower(w.originalAuthor)]?.name)
      return (
        w.title.toLowerCase().includes(text) ||
        w.description.toLowerCase().includes(text) ||
        `#${w.id}` === text ||
        String(w.id) === text ||
        lower(w.owner).includes(text) ||
        lower(w.originalAuthor).includes(text) ||
        authorName.includes(text) ||
        w.contentHash.includes(text) ||
        w.uri.toLowerCase().includes(text)
      )
    })

    const sorters = {
      newest: (a, b) => b.createdAt - a.createdAt || b.id - a.id,
      popular: (a, b) => b.rentCount + b.saleCount - (a.rentCount + a.saleCount) || b.id - a.id,
      rating: (a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount,
      price_asc: (a, b) => compareBig(a.price, b.price),
      price_desc: (a, b) => compareBig(b.price, a.price),
    }
    return filtered.sort(sorters[sort])
  }, [listed, query, category, sort, onlyForSale, onlyAuction, onlyFavorites, minPrice, maxPrice, favorites, web3.profiles])

  const hasFilters = query || category !== 'all' || onlyForSale || onlyAuction || onlyFavorites || minPrice || maxPrice
  const resetFilters = () => {
    setQuery('')
    setCategory('all')
    setOnlyForSale(false)
    setOnlyAuction(false)
    setOnlyFavorites(false)
    setMinPrice('')
    setMaxPrice('')
  }

  const loading = web3.status === 'loading'
  const totalVolume = web3.platform.volume + web3.auctionPlatform.volume

  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <span className="eyebrow">Bản quyền số phi tập trung</span>
          <h1>Đăng ký, cấp phép và giao dịch bản quyền minh bạch trên blockchain</h1>
          <p>
            Mỗi tác phẩm là một NFT gắn với mã băm SHA-256 của nội dung gốc. Thuê theo kỳ hạn, mua đứt, trả giá ký quỹ
            hoặc đấu giá — hoa hồng tự động về tác giả gốc.
          </p>
          <div className="hero-actions">
            <Button variant="primary" size="lg" icon="upload" onClick={() => navigate('register')}>
              Đăng ký tác phẩm
            </Button>
            <Button size="lg" icon="shieldCheck" onClick={() => navigate('verify')}>
              Xác thực một file
            </Button>
          </div>
        </div>
        <div className="hero-stats">
          <Stat icon="layers" label="Tác phẩm đã đăng ký" value={web3.platform.worksCount} />
          <Stat icon="key" tone="success" label="Lượt thuê" value={web3.platform.rentals} />
          <Stat icon="tag" tone="warning" label="Lượt chuyển nhượng" value={web3.platform.sales + web3.auctionPlatform.settled} />
          <Stat icon="trending" tone="info" label="Tổng giá trị giao dịch" value={formatEth(totalVolume, 3)} unit="ETH" />
        </div>
      </section>

      <section className="toolbar">
        <div className="search">
          <Icon name="search" size={18} />
          <input
            placeholder="Tìm theo tên, mô tả, tác giả, mã số, địa chỉ ví, SHA-256…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Xóa từ khóa">
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <select className="input select" value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sắp xếp">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
      </section>

      <section className="filters">
        <div className="chips">
          <button type="button" className={`chip ${category === 'all' ? 'is-active' : ''}`} onClick={() => setCategory('all')}>
            Tất cả <span>{listed.length}</span>
          </button>
          {CATEGORIES.map((c) => {
            const count = listed.filter((w) => w.category === c.name).length
            return (
              <button
                key={c.name}
                type="button"
                className={`chip ${category === c.name ? 'is-active' : ''}`}
                onClick={() => setCategory(c.name)}
              >
                <Icon name={c.icon} size={14} />
                {c.name} <span>{count}</span>
              </button>
            )
          })}
        </div>
        <div className="filter-row">
          <button type="button" className={`chip chip-toggle ${onlyForSale ? 'is-active' : ''}`} onClick={() => setOnlyForSale((v) => !v)}>
            <Icon name="tag" size={14} /> Có bán đứt
          </button>
          <button type="button" className={`chip chip-toggle ${onlyAuction ? 'is-active' : ''}`} onClick={() => setOnlyAuction((v) => !v)}>
            <Icon name="gavel" size={14} /> Đang đấu giá
          </button>
          <button type="button" className={`chip chip-toggle ${onlyFavorites ? 'is-active' : ''}`} onClick={() => setOnlyFavorites((v) => !v)}>
            <Icon name="heart" size={14} /> Yêu thích
          </button>
          <div className="price-range">
            <span className="muted">Giá thuê</span>
            <EthInput value={minPrice} onChange={setMinPrice} placeholder="Từ" aria-label="Giá thuê từ" />
            <span className="muted">–</span>
            <EthInput value={maxPrice} onChange={setMaxPrice} placeholder="Đến" aria-label="Giá thuê đến" />
          </div>
          {hasFilters && (
            <Button size="sm" variant="ghost" icon="x" onClick={resetFilters}>
              Xóa bộ lọc
            </Button>
          )}
        </div>
      </section>

      <div className="result-meta">
        <span>
          <strong>{results.length}</strong> tác phẩm
        </span>
        <span className="muted">Phí nền tảng {bpsToPercent(web3.platform.feeBps)}% · Giảm đến 15% khi thuê dài hạn</span>
      </div>

      {loading ? (
        <div className="work-grid">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="work-card is-skeleton">
              <Skeleton height={150} radius={0} />
              <div className="work-card-body">
                <Skeleton width="40%" height={12} />
                <Skeleton width="85%" height={18} />
                <Skeleton width="55%" height={12} />
              </div>
            </div>
          ))}
        </div>
      ) : results.length > 0 ? (
        <div className="work-grid">
          {results.map((work) => (
            <WorkCard key={work.id} work={work} />
          ))}
        </div>
      ) : (
        <Empty
          icon="search"
          title={listed.length === 0 ? 'Chưa có tác phẩm nào trên sàn' : 'Không có tác phẩm khớp bộ lọc'}
          action={
            listed.length === 0 ? (
              <Button variant="primary" icon="upload" onClick={() => navigate('register')}>Đăng ký tác phẩm đầu tiên</Button>
            ) : (
              <Button onClick={resetFilters}>Xóa bộ lọc</Button>
            )
          }
        >
          {listed.length === 0
            ? 'Hãy là người đầu tiên đăng ký bản quyền, hoặc chạy "npm run seed" để tạo dữ liệu demo.'
            : 'Thử đổi từ khóa hoặc bỏ bớt điều kiện lọc.'}
        </Empty>
      )}
    </>
  )
}
