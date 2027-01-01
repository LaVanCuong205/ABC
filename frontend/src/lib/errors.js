// Hợp đồng trả lỗi bằng tiếng Việt không dấu (tiết kiệm bytecode); ở đây đổi sang câu có dấu, dễ hiểu.
const REVERT_MESSAGES = {
  'Chi Admin': 'Chỉ Admin mới thực hiện được thao tác này.',
  'He thong dang tam dung': 'Hệ thống đang tạm dừng, giao dịch bị khóa.',
  'Tai khoan da bi khoa': 'Tài khoản này đã bị Admin khóa.',
  'Tac pham khong ton tai': 'Tác phẩm không tồn tại.',
  'Thieu thong tin bat buoc': 'Thiếu thông tin bắt buộc.',
  'Noi dung qua dai': 'Nội dung quá dài.',
  'Ma bam SHA-256 phai gom 64 ky tu': 'Mã băm SHA-256 phải gồm 64 ký tự.',
  'Ma bam SHA-256 phai la hex chu thuong': 'Mã băm SHA-256 phải là hex chữ thường.',
  'Gia ban dut phai >= Gia thue': 'Giá bán đứt phải lớn hơn hoặc bằng giá thuê.',
  'Hoa hong toi da 20%': 'Hoa hồng tối đa là 20%.',
  'Tai lieu (IPFS CID) nay da duoc dang ky tren he thong!': 'IPFS CID này đã được đăng ký trên hệ thống.',
  'Noi dung file (SHA-256) nay da ton tai tren he thong!': 'Nội dung file này (SHA-256) đã được đăng ký bản quyền.',
  'Chi tac gia': 'Chỉ chủ sở hữu tác phẩm mới thực hiện được thao tác này.',
  'Da bi an': 'Tác phẩm đang bị ẩn.',
  'Bi an': 'Tác phẩm đang bị ẩn.',
  'Tac pham dang bi an': 'Tác phẩm đang bị ẩn.',
  'Tac pham dang bi cam co': 'Tác phẩm đang bị cắm cờ nên chưa thể thực hiện.',
  'Tac pham dang bi cam co, khong the xoa luc nay!': 'Tác phẩm đang bị cắm cờ, chưa thể gỡ.',
  'Tac pham dang co khach thue, khong the xoa luc nay!': 'Tác phẩm còn khách đang thuê, chưa thể gỡ.',
  'Khong the mo ban lai': 'Tác phẩm bị Admin khóa nên không thể tự mở bán lại.',
  'Ky han thue tu 1 den 12 thang': 'Kỳ hạn thuê từ 1 đến 12 tháng.',
  'Tu mua': 'Bạn không thể thuê tác phẩm của chính mình.',
  'Thieu tien': 'Số ETH gửi kèm không đủ.',
  'So du khong du': 'Số ETH gửi kèm không đủ.',
  'Khong the tu mua cua minh': 'Bạn không thể mua tác phẩm của chính mình.',
  'Tac gia khong ban dut': 'Chủ sở hữu hiện không bán đứt tác phẩm này.',
  'Gia tra phai lon hon 0': 'Giá trả phải lớn hơn 0.',
  'Khong co loi tra gia': 'Không có lời trả giá nào để xử lý.',
  'Tac pham dang bi bao cao vi pham, tam ngung giao dich!': 'Tác phẩm đang bị báo cáo vi phạm, tạm ngưng giao dịch.',
  'Tai khoan cua ban dang bi khoa 7 ngay sau khi chuyen nhuong tac pham nay!':
    'Ví vừa chuyển nhượng tác phẩm này nên bị khóa giao dịch với nó trong 7 ngày.',
  'Tac gia khong the tu danh gia': 'Tác giả gốc không thể tự đánh giá tác phẩm của mình.',
  'Chi khach da thue hoac mua moi duoc danh gia': 'Chỉ khách đã thuê hoặc mua mới được đánh giá.',
  'Diem danh gia tu 1 den 5': 'Điểm đánh giá từ 1 đến 5 sao.',
  'Ban da danh gia tac pham nay': 'Bạn đã đánh giá tác phẩm này rồi.',
  'Khong the tu ung ho chinh minh': 'Bạn không thể tự ủng hộ chính mình.',
  'So tien ung ho phai lon hon 0': 'Số tiền ủng hộ phải lớn hơn 0.',
  'Da report': 'Bạn đã báo cáo tác phẩm này trong vòng xét duyệt hiện tại.',
  'Khong the tu report chinh minh': 'Bạn không thể báo cáo tác phẩm của chính mình.',
  'Vui long nhap noi dung cam co': 'Vui lòng nhập lý do báo cáo.',
  'Chi chu so huu moi co quyen khang nghi': 'Chỉ chủ sở hữu mới được kháng nghị.',
  'Tac pham chua bi cam co': 'Tác phẩm chưa bị cắm cờ.',
  'Khang nghi dang cho Admin xet duyet': 'Kháng nghị đang chờ Admin xét duyệt.',
  'Khang nghi da bi Admin huy': 'Kháng nghị đã bị Admin bác bỏ.',
  'Vui long nhap ly do khang nghi': 'Vui lòng nhập lý do kháng nghị.',
  'Phi nen tang toi da 10%': 'Phí nền tảng tối đa là 10%.',
  'Dia chi khong hop le': 'Địa chỉ ví không hợp lệ.',
  'So du quy khong du': 'Số dư quỹ không đủ.',
  'Khong the khoa Admin': 'Không thể khóa tài khoản Admin.',
  'Khong phai Admin duoc de cu': 'Ví này không phải Admin được đề cử.',
  // Sàn đấu giá
  'Chi chu so huu': 'Chỉ chủ sở hữu mới mở được phiên đấu giá.',
  'Gia khoi diem phai lon hon 0': 'Giá khởi điểm phải lớn hơn 0.',
  'Thoi luong tu 1 phut den 30 ngay': 'Thời lượng phiên từ 1 phút đến 30 ngày.',
  'Tac pham dang duoc dau gia': 'Tác phẩm đang có phiên đấu giá mở.',
  'Chua cap quyen (approve) cho san dau gia': 'Chưa cấp quyền (approve) NFT cho sàn đấu giá.',
  'Tac pham dang bi an hoac bi cam co': 'Tác phẩm đang bị ẩn hoặc bị cắm cờ.',
  'Phien khong con mo': 'Phiên đấu giá không còn mở.',
  'Phien da het gio': 'Phiên đấu giá đã hết giờ.',
  'Phien chua ket thuc': 'Phiên đấu giá chưa kết thúc.',
  'Phien khong ton tai': 'Phiên đấu giá không tồn tại.',
  'Nguoi ban khong the tu dat gia': 'Người bán không thể tự đặt giá.',
  'Gia dat thap hon muc toi thieu': 'Giá đặt thấp hơn mức tối thiểu (phải cao hơn giá dẫn đầu ít nhất 5%).',
  'Da co nguoi dat gia, khong the huy': 'Đã có người đặt giá nên không thể hủy phiên.',
  'Khong co quyen huy phien': 'Bạn không có quyền hủy phiên này.',
  'Khong co tien de rut': 'Không có khoản tiền nào để rút.',
  'So du phi khong du': 'Số dư phí không đủ.',
  // Hồ sơ
  'Vui long nhap ten hien thi': 'Vui lòng nhập tên hiển thị.',
  'Ten hien thi qua dai': 'Tên hiển thị quá dài (tối đa 60 ký tự).',
  'Gioi thieu qua dai': 'Phần giới thiệu quá dài.',
  'Lien ket qua dai': 'Liên kết quá dài.',
}

const CUSTOM_ERRORS = {
  ERC721InsufficientApproval: 'Ví chưa được cấp quyền chuyển NFT này.',
  ERC721IncorrectOwner: 'Ví gửi không phải chủ sở hữu NFT.',
  ERC721NonexistentToken: 'Tác phẩm không tồn tại.',
  ERC721InvalidReceiver: 'Địa chỉ nhận không hợp lệ.',
  ReentrancyGuardReentrantCall: 'Giao dịch bị chặn do gọi lồng nhau.',
}

/** Đổi lỗi của ethers / ví thành một câu tiếng Việt cho người dùng. */
export function describeError(error) {
  if (!error) return 'Có lỗi không xác định.'
  const code = error.code || error.info?.error?.code
  if (code === 'ACTION_REJECTED' || code === 4001) return 'Bạn đã từ chối ký giao dịch trong ví.'
  if (code === 'INSUFFICIENT_FUNDS') return 'Số dư ví không đủ để trả giá trị giao dịch và phí gas.'
  if (code === 'NETWORK_ERROR' || code === 'ECONNREFUSED') return 'Không kết nối được tới nút blockchain.'

  const reason = error.reason || error.revert?.args?.[0] || error.info?.error?.data?.message || ''
  if (typeof reason === 'string' && REVERT_MESSAGES[reason]) return REVERT_MESSAGES[reason]
  const customName = error.revert?.name
  if (customName && CUSTOM_ERRORS[customName]) return CUSTOM_ERRORS[customName]

  const raw = String(error.shortMessage || error.message || reason || '')
  for (const [key, message] of Object.entries(REVERT_MESSAGES)) {
    if (raw.includes(`'${key}'`) || raw.includes(`"${key}"`) || raw.includes(`: ${key}`)) return message
  }
  for (const [key, message] of Object.entries(CUSTOM_ERRORS)) {
    if (raw.includes(key)) return message
  }
  if (/nonce/i.test(raw)) {
    return 'Sai nonce: hãy xóa dữ liệu hoạt động của tài khoản trong MetaMask (Cài đặt → Nâng cao) sau khi khởi động lại nút local.'
  }
  if (typeof reason === 'string' && reason) return reason
  return raw.length > 180 ? `${raw.slice(0, 180)}…` : raw || 'Giao dịch thất bại.'
}
