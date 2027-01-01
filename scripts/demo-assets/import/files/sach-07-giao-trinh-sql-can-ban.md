# Giáo trình SQL căn bản

> Từ SELECT đầu tiên đến JOIN, GROUP BY và chỉ mục, kèm ví dụ trên cơ sở dữ liệu bán hàng.

## 1. Truy vấn đầu tiên

`SELECT ten, gia FROM san_pham WHERE gia > 100000 ORDER BY gia DESC;` — đọc là: lấy tên và giá của các sản phẩm đắt hơn 100 nghìn, xếp từ đắt đến rẻ.

## 2. Kết bảng

`JOIN` ghép các dòng của hai bảng theo điều kiện. `INNER JOIN` chỉ giữ dòng khớp ở cả hai bên; `LEFT JOIN` giữ mọi dòng của bảng bên trái.

## 3. Gom nhóm

`GROUP BY` gom các dòng có cùng giá trị rồi tính tổng hợp bằng `COUNT`, `SUM`, `AVG`. Lọc sau khi gom thì dùng `HAVING`, không dùng `WHERE`.

## 4. Chỉ mục

Chỉ mục giúp tìm nhanh nhưng làm ghi chậm đi. Đánh chỉ mục cho cột hay xuất hiện trong `WHERE` và `JOIN`, đừng đánh cho mọi cột.

---

*Tài liệu thuộc bộ dữ liệu mẫu của Nexus Copyright.*
