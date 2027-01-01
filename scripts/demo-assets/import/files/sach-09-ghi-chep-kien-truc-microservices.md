# Ghi chép kiến trúc microservices

> Khi nào nên tách dịch vụ, giao tiếp đồng bộ và bất đồng bộ, dữ liệu phân tán và quan sát hệ thống.

## 1. Khi nào nên tách

Bắt đầu bằng một khối thống nhất được chia mô-đun rõ ràng. Chỉ tách dịch vụ khi một phần cần mở rộng riêng, phát hành riêng hoặc do một nhóm riêng sở hữu.

## 2. Giao tiếp

Gọi đồng bộ đơn giản nhưng lan truyền sự cố. Hàng đợi tin nhắn tách rời các dịch vụ, đổi lại hệ thống chỉ **nhất quán sau cùng**.

## 3. Dữ liệu

Mỗi dịch vụ sở hữu cơ sở dữ liệu của mình. Hai dịch vụ dùng chung một bảng là một khối thống nhất được triển khai khó hơn.

## 4. Quan sát

Ba trụ cột: nhật ký, chỉ số và vết truy vấn. Gắn một mã yêu cầu xuyên suốt để lần theo một thao tác qua nhiều dịch vụ.

---

*Tài liệu thuộc bộ dữ liệu mẫu của Nexus Copyright.*
