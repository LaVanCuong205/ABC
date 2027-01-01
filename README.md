# Nexus Copyright Registry

Bài tập lớn môn **Lập trình Blockchain** – hệ thống đăng ký, cho thuê, chuyển nhượng và đấu giá bản quyền số trên Ethereum.

- **Smart contract**: Solidity 0.8.34, Hardhat 3, OpenZeppelin 5 (ERC-721, ERC-2981, ReentrancyGuard)
- **Frontend**: React 19 + Vite 8 + ethers v6 (không dùng thư viện UI ngoài)
- **Kiểm thử**: 119 test (7 Solidity + 112 TypeScript), gồm kịch bản xuyên suốt 24 bước trong `test/FullFlow.test.ts`

## Chạy nhanh bằng một file

Bấm đúp **`start.bat`** (hoặc chạy `npm start`). Script tự bật blockchain cục bộ, triển khai hợp đồng, nạp dữ liệu demo,
mở giao diện tại `http://localhost:5173`. Nhấn `Ctrl+C` để dừng tất cả.

- **Visual Studio** (Open Folder): ô *Select Startup Item...* → chọn **Nexus Copyright (chạy tất cả)** (hoặc chuột phải `start.py` → *Set as Startup Item*) → bấm ▶ / `Ctrl+F5`.
- **VS Code**: `F5` → *Nexus Copyright (chạy tất cả)*.

## Chạy thủ công (4 bước)

Cần Node.js 22 trở lên. Lần đầu chạy `npm install` ở thư mục gốc **và** trong `frontend/`.

| Bước | Lệnh (chạy ở thư mục gốc) | Ý nghĩa |
|---|---|---|
| 1 | `npm run node` | Bật blockchain cục bộ (Anvil) tại `http://127.0.0.1:8545` (giữ nguyên cửa sổ này) |
| 2 | `npm run deploy:local` | Triển khai 3 hợp đồng và xuất ABI + địa chỉ sang `frontend/src/contracts` |
| 3 | `npm run seed` | (Tùy chọn) Nạp dữ liệu demo: 8 tác phẩm có file thật (nhạc nghe được, video xem được, văn bản đọc được) kèm bản xem trước, lượt thuê, đánh giá, trả giá, đấu giá, báo cáo |
| 4 | `npm run frontend` | Mở giao diện tại `http://localhost:5173` |

Bước 2 và 3 chỉ cần chạy ở lần đầu (hoặc sau khi xóa dữ liệu).

## Lưu dữ liệu

Blockchain cục bộ chạy bằng [Anvil](https://getfoundry.sh) và ghi trạng thái vào `.chain/state.json` mỗi 2 giây, nên tắt máy rồi mở lại
vẫn còn tác phẩm, lượt thuê, đấu giá... (thao tác trong khoảng 2 giây ngay trước khi tắt ngang có thể không kịp ghi).

- Xóa hết, làm lại từ đầu: `npm start -- --reset-data`. **Sau khi sửa hợp đồng cũng phải chạy lệnh này** để triển khai bản mới.
- Sao lưu dữ liệu: chép thư mục `.chain/` và `frontend/.sha_storage/` (file gốc).
- Windows: Anvil được cài sẵn khi `npm install`. macOS / Linux: cần cài Foundry để có lệnh `anvil`.

## Đăng nhập ví

- **Ví thử nghiệm (nhanh nhất để demo)**: bấm *Kết nối ví* → chọn một tài khoản Hardhat có sẵn. Không cần cài gì, đổi vai rất nhanh.
  Tài khoản #0 là **Admin**; sau khi seed: #1 An, #2 Bình, #3 Chi, #4 Dũng, #5 Em.
- **MetaMask**: thêm mạng `Hardhat Local` (RPC `http://127.0.0.1:8545`, Chain ID `31337`) rồi import private key mà `npm run node` in ra.
  Sau khi xóa dữ liệu bằng `--reset-data`, vào *MetaMask → Cài đặt → Nâng cao → Xóa dữ liệu hoạt động* để đặt lại nonce.

## Vai trò Admin

Tài khoản #0 (ví triển khai hợp đồng) **chỉ quản trị hệ thống**: giao diện không có mục “Khám phá” và “Của tôi”, mọi đường dẫn đều đưa về khu quản trị.

| Mục | Chức năng |
|---|---|
| Tổng quan | Chỉ số toàn sàn, việc cần làm, thao tác quản trị gần đây |
| Tranh chấp | Xem cờ báo cáo, kháng nghị; khôi phục hoặc khóa tác phẩm |
| Tác phẩm | Lọc theo trạng thái / lĩnh vực, xem file gốc để thẩm định, gỡ / khôi phục, xuất CSV |
| Người dùng | Tìm kiếm, khóa / mở khóa ví, số tác phẩm – chi tiêu – lần bị báo cáo, xuất CSV |
| Đấu giá | Giám sát các phiên, chốt phiên đã hết giờ, hủy phiên |
| Tài chính | Doanh số theo nghiệp vụ và lĩnh vực, top tác phẩm / tác giả, lịch sử rút quỹ, xuất CSV |
| Nhật ký quản trị | Mọi thao tác của Admin đọc từ sự kiện on-chain, có bộ lọc và xuất CSV |
| Kho file | Dung lượng kho, file gốc và bản xem trước của từng tác phẩm, gỡ bản xem trước vi phạm |
| Cấu hình & quỹ | Phí nền tảng, tạm dừng khẩn cấp, rút quỹ, chuyển quyền Admin, địa chỉ hợp đồng |

Giới hạn này nằm ở tầng giao diện; hợp đồng không cấm ví Admin giao dịch nếu gọi trực tiếp.

## Bản xem trước

Khi đăng ký, trình duyệt của tác giả tự tạo một bản rút gọn ai cũng xem được: ảnh thu nhỏ có watermark, 5–20 giây đầu của bản nhạc, vài giây đầu của video ở độ phân giải thấp, hoặc khoảng 22% đầu văn bản. File gốc vẫn chỉ ví đang thuê / sở hữu (và Admin khi thẩm định) mới tải được. Chủ sở hữu có thể tạo lại bản xem trước ở trang chi tiết tác phẩm.

## Nhập bản quyền theo danh sách

Trang **Đăng ký tác phẩm → Nhập theo danh sách** đăng ký nhiều tác phẩm một lượt từ file JSON hoặc CSV (cột `file, title, category, description, price, transferPrice, royalty`) cùng các file gốc tương ứng. Từng dòng được kiểm tra trước (thiếu file, dữ liệu sai, trùng nội dung, đã có trên chuỗi), mỗi tác phẩm là một giao dịch riêng nên dòng lỗi không ảnh hưởng dòng khác.

Bộ dữ liệu mẫu có sẵn ở `scripts/demo-assets/import`: `import-list.json`, `import-list.csv` và 60 file thật trong `files/` — 6 lĩnh vực × 10 tác phẩm. Bấm **Nạp bộ dữ liệu mẫu** để nạp ngay, hoặc tự chọn file danh sách rồi chọn toàn bộ file trong `files/`.

## Lệnh khác

| Lệnh | Ý nghĩa |
|---|---|
| `npm test` | Chạy toàn bộ test hợp đồng |
| `npm run build` | Biên dịch hợp đồng |
| `npm run export` | Xuất lại ABI/địa chỉ cho frontend |
| `cd frontend && npm run build` | Đóng gói frontend |
| `cd frontend && npm run lint` | Kiểm tra mã nguồn frontend |

## Cấu trúc

```
contracts/
  CopyrightManager.sol   Hợp đồng lõi: NFT bản quyền, thuê, mua bán, trả giá, báo cáo, quản trị
  CopyrightAuction.sol   Sàn đấu giá kiểu Anh (tách riêng do giới hạn 24 KB của EIP-170)
  AuthorRegistry.sol     Hồ sơ tác giả on-chain
test/                    Test TypeScript + Solidity
ignition/modules/        Module triển khai
scripts/                 export-frontend.mjs (xuất ABI), seed.ts (dữ liệu demo)
scripts/demo-assets/     file demo thật + build.py / build_import.py (chỉ cần chạy lại khi muốn đổi nội dung)
frontend/src/
  lib/                   Cấu hình, đọc dữ liệu chuỗi, định dạng, mô tả sự kiện, kho file
  state/                 Web3Provider (ví, giao dịch), UIProvider (điều hướng, thông báo)
  components/            Khung giao diện, thẻ tác phẩm, chi tiết, các cửa sổ chức năng
  pages/                 Sàn, Đấu giá, Xác thực, Nhật ký, Đăng ký, Tài sản, Thống kê, Quản trị
```

## Ghi chú kỹ thuật

- File gốc **không** lên blockchain. Chuỗi chỉ lưu mã băm SHA-256 và định danh IPFS; file nằm trong `frontend/.sha_storage`
  và chỉ được trả về khi ví ký thông điệp và hợp đồng xác nhận ví đó đang thuê/sở hữu (`checkAccess`).
  Kho này chạy trong dev server của Vite, phù hợp demo; triển khai thật nên thay bằng IPFS + mã hóa.
- Triển khai mạng khác: đặt `VITE_CHAIN_ID`, `VITE_RPC_URL`, `VITE_CHAIN_NAME`, `VITE_EXPLORER_URL` trong `frontend/.env`
  và chạy `node scripts/export-frontend.mjs <chainId>`.
