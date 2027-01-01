/**
 * Trì hoãn gọi `fn` cho tới khi không còn lời gọi mới trong `wait` mili giây.
 * Dùng cho ô tìm kiếm: chỉ gửi yêu cầu khi người dùng ngừng gõ.
 */
export function debounce(fn, wait = 250) {
  let timer = null
  const debounced = (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      fn(...args)
    }, wait)
  }
  debounced.cancel = () => clearTimeout(timer)
  return debounced
}

/**
 * Gọi `fn` tối đa một lần mỗi `interval` mili giây; lời gọi cuối cùng không bị mất.
 * Dùng cho sự kiện cuộn trang và kéo thả.
 */
export function throttle(fn, interval = 100) {
  let last = 0
  let timer = null
  return (...args) => {
    const remaining = interval - (Date.now() - last)
    clearTimeout(timer)
    if (remaining <= 0) {
      last = Date.now()
      fn(...args)
    } else {
      timer = setTimeout(() => {
        last = Date.now()
        fn(...args)
      }, remaining)
    }
  }
}
