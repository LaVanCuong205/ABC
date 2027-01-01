# Cẩm nang Git cho nhóm phát triển

> Quy ước nhánh, cách viết commit, quy trình review và xử lý xung đột cho nhóm 3–10 người.

## 1. Mô hình nhánh

Giữ `main` luôn chạy được. Mỗi tính năng làm trên một nhánh ngắn hạn tách từ `main` và gộp lại qua pull request trong vòng vài ngày.

## 2. Viết commit

Dòng đầu tối đa 60 ký tự, bắt đầu bằng động từ: *Thêm*, *Sửa*, *Gỡ*. Phần thân giải thích **vì sao** thay đổi, không lặp lại điều mà diff đã cho thấy.

## 3. Review

Người review đọc để hiểu chứ không để bắt lỗi chính tả. Mỗi pull request nên dưới 400 dòng thay đổi; lớn hơn thì tách nhỏ.

## 4. Xung đột

Kéo `main` về nhánh của mình thường xuyên. Khi xung đột, hãy trao đổi với người viết đoạn mã kia trước khi chọn giữ bên nào.

---

*Tài liệu thuộc bộ dữ liệu mẫu của Nexus Copyright.*
