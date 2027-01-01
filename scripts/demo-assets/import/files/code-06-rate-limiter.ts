/** Bộ giới hạn tần suất theo thuật toán thùng token. */
export class TokenBucket {
  private tokens: number
  private updatedAt: number

  /**
   * @param capacity   số yêu cầu tối đa được dồn lại
   * @param refillRate số token được nạp lại mỗi giây
   */
  constructor(
    private readonly capacity: number,
    private readonly refillRate: number,
    private readonly now: () => number = Date.now,
  ) {
    if (capacity <= 0 || refillRate <= 0) throw new RangeError('capacity và refillRate phải lớn hơn 0')
    this.tokens = capacity
    this.updatedAt = now()
  }

  private refill(): void {
    const current = this.now()
    const elapsedSeconds = (current - this.updatedAt) / 1000
    this.tokens = Math.min(this.capacity, this.tokens + elapsedSeconds * this.refillRate)
    this.updatedAt = current
  }

  /** Trả về true và trừ token nếu yêu cầu được phép đi qua. */
  tryConsume(cost = 1): boolean {
    this.refill()
    if (this.tokens < cost) return false
    this.tokens -= cost
    return true
  }

  /** Số mili giây phải chờ để có đủ `cost` token. */
  waitTime(cost = 1): number {
    this.refill()
    return this.tokens >= cost ? 0 : Math.ceil(((cost - this.tokens) / this.refillRate) * 1000)
  }
}
