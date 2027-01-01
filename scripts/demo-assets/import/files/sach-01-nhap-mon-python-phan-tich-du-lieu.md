# Nhập môn Python cho phân tích dữ liệu

> Tài liệu 4 phần cho người mới: cài môi trường, đọc dữ liệu bằng pandas, làm sạch và trực quan hóa.

## 1. Chuẩn bị môi trường

Cài Python 3.12 trở lên và tạo môi trường ảo riêng cho từng dự án bằng `python -m venv .venv`. Môi trường ảo giúp phiên bản thư viện của dự án này không làm hỏng dự án khác.

## 2. Đọc dữ liệu

Hàm `pandas.read_csv` đọc file CSV thành một DataFrame. Hãy luôn xem `df.head()`, `df.info()` và `df.describe()` trước khi phân tích để biết kiểu dữ liệu và số ô trống.

## 3. Làm sạch

Ba việc gần như lúc nào cũng phải làm: chuẩn hóa tên cột, xử lý giá trị thiếu bằng `fillna` hoặc `dropna`, và ép kiểu ngày tháng bằng `to_datetime`.

## 4. Trực quan hóa

Biểu đồ đường cho xu hướng theo thời gian, biểu đồ cột để so sánh nhóm, biểu đồ phân tán để tìm tương quan. Một biểu đồ chỉ nên trả lời một câu hỏi.

---

*Tài liệu thuộc bộ dữ liệu mẫu của Nexus Copyright.*
