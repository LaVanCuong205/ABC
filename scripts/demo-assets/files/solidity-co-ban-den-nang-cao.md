# Lập trình Solidity từ cơ bản đến nâng cao

*Giáo trình thực hành dành cho sinh viên công nghệ thông tin — bản 2026*

> Mục tiêu của tài liệu: sau 6 chương, bạn tự viết, kiểm thử và triển khai được một hợp đồng thông minh có kiểm soát truy cập, phát sự kiện đầy đủ và chống được các lỗi bảo mật phổ biến.

---

## Chương 1. Tổng quan về EVM

Máy ảo Ethereum (EVM) là một máy trạng thái chạy trên mọi nút của mạng. Mỗi giao dịch là một lần chuyển trạng thái: nút nhận giao dịch, thực thi bytecode của hợp đồng và ghi kết quả vào sổ cái. Vì mọi nút đều phải ra cùng một kết quả, EVM được thiết kế **tất định** — không có số ngẫu nhiên thật, không đọc được đồng hồ hệ thống, không gọi được ra Internet.

Ba vùng nhớ bạn sẽ gặp hằng ngày:

- **storage** — lưu vĩnh viễn trên chuỗi, đắt nhất. Ghi một ô mới tốn khoảng 20.000 gas.
- **memory** — vùng nhớ tạm trong một lần gọi hàm, rẻ, bị xóa khi hàm kết thúc.
- **calldata** — dữ liệu đầu vào chỉ đọc của giao dịch, rẻ nhất.

Mọi phép tính đều phải trả **gas**. Gas không phải là tiền, mà là đơn vị đo công việc; phí giao dịch bằng lượng gas đã dùng nhân với giá gas tại thời điểm đó. Nếu hết gas giữa chừng, toàn bộ thay đổi trạng thái bị hoàn tác nhưng phí vẫn mất.

### Bài tập

1. Giải thích vì sao hợp đồng thông minh không thể tự gọi một API thời tiết.
2. Một hàm ghi 3 biến `uint256` mới vào storage tốn tối thiểu bao nhiêu gas?

## Chương 2. Kiểu dữ liệu và biến trạng thái

Solidity là ngôn ngữ kiểu tĩnh. Các kiểu giá trị hay dùng nhất:

- `uint256` — số nguyên không dấu 256 bit, kiểu mặc định cho số dư và bộ đếm.
- `address` — địa chỉ ví hoặc hợp đồng, dài 20 byte. Dùng `address payable` khi cần gửi ETH.
- `bool` — đúng hoặc sai.
- `bytes32` — chuỗi 32 byte cố định, phù hợp để lưu mã băm.

Hai kiểu tham chiếu quan trọng là `mapping` và `struct`:

```solidity
struct Work {
    string title;
    address author;
    uint256 price;
    bool isActive;
}

mapping(uint256 => Work) public works;
mapping(address => uint256[]) private worksOf;
```

`mapping` không lưu danh sách khóa nên **không duyệt được**. Nếu cần liệt kê, hãy giữ thêm một mảng khóa hoặc phát sự kiện để phía ngoài chuỗi tự lập chỉ mục.

Từ phiên bản 0.8, mọi phép cộng trừ nhân đều tự kiểm tra tràn số. Chỉ dùng khối `unchecked { ... }` khi bạn chứng minh được phép tính không thể tràn, ví dụ tăng biến đếm trong vòng lặp có chặn trên.

### Sắp xếp biến để tiết kiệm gas

EVM gom các biến nhỏ nằm cạnh nhau vào chung một ô 32 byte. Khai báo `uint128 a; uint128 b; uint256 c;` chỉ dùng 2 ô, còn `uint128 a; uint256 c; uint128 b;` dùng tới 3 ô.

## Chương 3. Hàm, modifier và kiểm soát truy cập

Mỗi hàm có một mức hiển thị (`public`, `external`, `internal`, `private`) và một mức thay đổi trạng thái (`view`, `pure`, `payable` hoặc để trống). Nguyên tắc: **khai báo mức hẹp nhất có thể**.

`modifier` là đoạn kiểm tra dùng lại được, chạy trước (hoặc sau) thân hàm:

```solidity
address public owner;

error NotOwner(address caller);

modifier onlyOwner() {
    if (msg.sender != owner) revert NotOwner(msg.sender);
    _;
}

function setFee(uint256 newFeeBps) external onlyOwner {
    require(newFeeBps <= 1000, "Fee qua 10%");
    feeBps = newFeeBps;
}
```

Dùng `error` tùy biến thay cho chuỗi trong `require` giúp giảm kích thước bytecode và cho phía giao diện đọc được tham số lỗi.

Với hệ thống nhiều vai trò, đừng tự viết lại từ đầu: `Ownable` và `AccessControl` của OpenZeppelin đã được kiểm toán nhiều lần.

## Chương 4. Sự kiện và nhật ký on-chain

Sự kiện (`event`) là cách rẻ nhất để hợp đồng “nói” với thế giới bên ngoài. Dữ liệu sự kiện nằm trong nhật ký giao dịch: hợp đồng không đọc lại được, nhưng giao diện và các dịch vụ lập chỉ mục thì đọc được rất nhanh.

```solidity
event WorkRegistered(uint256 indexed tokenId, address indexed author, string title);

function register(string calldata title) external returns (uint256 tokenId) {
    tokenId = nextId++;
    works[tokenId] = Work(title, msg.sender, 0, true);
    emit WorkRegistered(tokenId, msg.sender, title);
}
```

Tối đa 3 tham số được đánh dấu `indexed` để lọc. Quy tắc thực hành: **mọi thay đổi trạng thái quan trọng đều phải phát sự kiện**, nếu không giao diện sẽ phải đọc lại toàn bộ storage để biết điều gì vừa xảy ra.

## Chương 5. Nhận và gửi ETH an toàn

Hàm muốn nhận ETH phải có từ khóa `payable`. Khi gửi ETH ra ngoài, cách được khuyến nghị hiện nay là `call`:

```solidity
(bool ok, ) = payable(to).call{value: amount}("");
require(ok, "Chuyen ETH that bai");
```

Đây cũng là nơi phát sinh lỗi nổi tiếng nhất của Solidity: **re-entrancy**. Khi hợp đồng của bạn gửi ETH cho một hợp đồng khác, bên nhận được quyền chạy mã — và có thể gọi ngược lại hàm rút tiền của bạn trước khi số dư kịp cập nhật.

Ba lớp phòng thủ nên dùng cùng lúc:

1. **Checks – Effects – Interactions**: kiểm tra điều kiện, cập nhật trạng thái, rồi mới tương tác ra ngoài.
2. **ReentrancyGuard**: gắn `nonReentrant` cho mọi hàm có chuyển tiền.
3. **Pull over push**: ghi nợ vào một `mapping` và để người nhận tự rút, thay vì đẩy tiền trong lúc xử lý nghiệp vụ.

```solidity
mapping(address => uint256) public pending;

function withdraw() external nonReentrant {
    uint256 amount = pending[msg.sender];
    require(amount > 0, "Khong co tien de rut");
    pending[msg.sender] = 0;                      // Effects
    (bool ok, ) = msg.sender.call{value: amount}(""); // Interactions
    require(ok, "Rut tien that bai");
}
```

## Chương 6. Chuẩn token và tối ưu gas

- **ERC-20** — token có thể thay thế cho nhau: điểm thưởng, stablecoin, token quản trị.
- **ERC-721** — token độc nhất (NFT): mỗi `tokenId` đại diện cho một tài sản riêng, chẳng hạn một giấy chứng nhận bản quyền.
- **ERC-2981** — chuẩn khai báo hoa hồng cho tác giả mỗi lần NFT được bán lại.
- **ERC-1155** — một hợp đồng quản lý nhiều loại token cùng lúc.

Một số mẹo tối ưu gas đã được kiểm chứng:

1. Đọc biến storage vào biến cục bộ nếu dùng nhiều lần trong hàm.
2. Dùng `calldata` thay cho `memory` với tham số chỉ đọc của hàm `external`.
3. Tránh vòng lặp không có chặn trên — một mảng lớn dần có thể khiến hàm vượt giới hạn gas của khối và không bao giờ chạy được nữa.
4. Hợp đồng triển khai không được vượt 24 KB (EIP-170). Khi chạm giới hạn, hãy tách nghiệp vụ sang hợp đồng thứ hai thay vì cố nén mã.

### Đồ án cuối khóa

Xây dựng hợp đồng đăng ký bản quyền số: mỗi tác phẩm là một NFT ERC-721 gắn với mã băm SHA-256 của file gốc; cho phép thuê quyền sử dụng theo tháng, mua đứt, và chia hoa hồng ERC-2981 cho tác giả gốc. Viết tối thiểu 20 ca kiểm thử, trong đó có ca tấn công re-entrancy.

---

*— Hết —*
