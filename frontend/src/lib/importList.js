import { CATEGORIES, MAX_ROYALTY } from './config.js'
import { parseEthInput } from './format.js'

// Nhập bản quyền hàng loạt: đọc danh sách (JSON hoặc CSV) và kiểm tra từng dòng trước khi gửi lên chuỗi.

export const IMPORT_COLUMNS = ['file', 'title', 'category', 'description', 'price', 'transferPrice', 'royalty']
export const DEMO_IMPORT_PATH = '/__demo-import'
export const MAX_TITLE_BYTES = 150
export const MAX_DESCRIPTION_BYTES = 2000

const encoder = new TextEncoder()
/** Hợp đồng giới hạn độ dài theo byte UTF-8, nên chữ có dấu chiếm nhiều hơn một đơn vị. */
export const byteLength = (text) => encoder.encode(text || '').length

/** Đọc CSV có dấu ngoặc kép, dấu phẩy và xuống dòng bên trong ô. */
export function parseCsv(text) {
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  const source = text.replace(/^\ufeff/, '')
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i++ }
      else if (char === '"') quoted = false
      else cell += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(cell); cell = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      if (row.some((value) => value.trim() !== '')) rows.push(row)
      row = []
    } else cell += char
  }
  row.push(cell)
  if (row.some((value) => value.trim() !== '')) rows.push(row)
  return rows
}

const text = (value) => (value === undefined || value === null ? '' : String(value).trim())

/**
 * Đọc danh sách nhập từ nội dung file.
 * @returns {{items: Array<{file,title,category,description,price,transferPrice,royalty}>}}
 * @throws {Error} nếu file không đúng cấu trúc
 */
export function parseImportList(content, fileName = '') {
  let records
  if (/\.csv$/i.test(fileName) || !/^\s*[[{]/.test(content)) {
    const [header, ...rows] = parseCsv(content)
    if (!header) throw new Error('File danh sách rỗng.')
    const columns = header.map((name) => name.trim())
    const missing = ['file', 'title', 'price'].filter((name) => !columns.includes(name))
    if (missing.length) throw new Error(`File CSV thiếu cột: ${missing.join(', ')}.`)
    records = rows.map((row) => Object.fromEntries(columns.map((name, index) => [name, row[index]])))
  } else {
    let data
    try {
      data = JSON.parse(content)
    } catch {
      throw new Error('File JSON không hợp lệ.')
    }
    records = Array.isArray(data) ? data : data?.items
    if (!Array.isArray(records)) throw new Error('File JSON phải là một mảng hoặc có trường "items" là mảng.')
  }
  if (records.length === 0) throw new Error('Danh sách không có tác phẩm nào.')
  if (records.length > 500) throw new Error('Mỗi lần nhập tối đa 500 tác phẩm.')

  return {
    items: records.map((record) => ({
      file: text(record?.file).split(/[\\/]/).pop(),
      title: text(record?.title),
      category: text(record?.category) || CATEGORIES[CATEGORIES.length - 1].name,
      description: text(record?.description),
      price: text(record?.price),
      transferPrice: text(record?.transferPrice),
      royalty: text(record?.royalty) === '' ? '10' : text(record?.royalty),
    })),
  }
}

/**
 * Kiểm tra một dòng theo đúng các ràng buộc của hợp đồng `registerWork`.
 * @returns {{errors: string[], priceWei: bigint|null, transferWei: bigint|null, royalty: number}}
 */
export function validateImportItem(item) {
  const errors = []
  const priceWei = parseEthInput(item.price)
  const transferWei = item.transferPrice === '' ? 0n : parseEthInput(item.transferPrice)
  const royalty = Number(item.royalty)

  if (!item.file) errors.push('Thiếu tên file')
  if (!item.title) errors.push('Thiếu tên tác phẩm')
  else if (byteLength(item.title) > MAX_TITLE_BYTES) errors.push(`Tên quá dài (tối đa ${MAX_TITLE_BYTES} byte)`)
  if (byteLength(item.description) > MAX_DESCRIPTION_BYTES) errors.push(`Mô tả quá dài (tối đa ${MAX_DESCRIPTION_BYTES} byte)`)
  if (!CATEGORIES.some((c) => c.name === item.category)) errors.push(`Lĩnh vực không hợp lệ: “${item.category}”`)
  if (priceWei === null || priceWei <= 0n) errors.push('Giá thuê phải lớn hơn 0')
  if (transferWei === null) errors.push('Giá bán đứt không hợp lệ')
  else if (transferWei > 0n && priceWei !== null && transferWei < priceWei) errors.push('Giá bán đứt phải ≥ giá thuê')
  if (!Number.isInteger(royalty) || royalty < 0 || royalty > MAX_ROYALTY) errors.push(`Hoa hồng phải là số nguyên 0–${MAX_ROYALTY}`)

  return { errors, priceWei, transferWei, royalty }
}

export const SAMPLE_ITEMS = [
  { file: 'bai-viet.md', title: 'Bài viết mẫu', category: 'Sách & Văn bản', description: 'Mô tả ngắn về tác phẩm.', price: '0.01', transferPrice: '0.5', royalty: 10 },
  { file: 'ban-nhac.mp3', title: 'Bản nhạc mẫu', category: 'Âm nhạc & Audio', description: 'Nhạc nền 30 giây.', price: '0.02', transferPrice: '', royalty: 15 },
]

export function sampleCsv() {
  const escape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
  return [IMPORT_COLUMNS.join(','), ...SAMPLE_ITEMS.map((item) => IMPORT_COLUMNS.map((name) => escape(item[name])).join(','))].join('\r\n')
}
