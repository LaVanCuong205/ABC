// Tạo dữ liệu demo trên mạng local: tác phẩm, lượt thuê, mua bán, trả giá, đánh giá,
// ủng hộ, cắm cờ - kháng nghị, đấu giá và hồ sơ tác giả.
// Chạy: npm run seed   (sau khi đã `npm run node` và `npm run deploy:local`)
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { network } from "hardhat";

const { ethers } = await network.create();

const root = process.cwd();
const deployments = JSON.parse(
  fs.readFileSync(path.join(root, "frontend", "src", "contracts", "deployments.json"), "utf8"),
);
const chainId = (await ethers.provider.getNetwork()).chainId.toString();
const addresses = deployments[chainId];
if (!addresses?.manager) {
  throw new Error(`Chưa có địa chỉ hợp đồng cho chain ${chainId}. Hãy chạy "npm run deploy:local" trước.`);
}

const manager = await ethers.getContractAt("CopyrightManager", addresses.manager);
const auction = await ethers.getContractAt("CopyrightAuction", addresses.auction);
const registry = await ethers.getContractAt("AuthorRegistry", addresses.registry);

const [, an, binh, chi, dung, em] = await ethers.getSigners();
const eth = ethers.parseEther;

if ((await manager.getPlatformStats()).worksCount > 0n) {
  console.log("Hệ thống đã có dữ liệu, bỏ qua bước tạo dữ liệu demo.");
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Kho file gốc của frontend: người thuê mở nội dung đầy đủ, khách xem bản xem trước
// ---------------------------------------------------------------------------
const vaultDir = path.join(root, "frontend", ".sha_storage");
fs.mkdirSync(vaultDir, { recursive: true });

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";
/** CIDv1 (raw, sha2-256) - trùng với cách frontend tính từ nội dung file. */
function cidFromDigest(digest: Buffer): string {
  const bytes = Buffer.concat([Buffer.from([0x01, 0x55, 0x12, 0x20]), digest]);
  let bits = 0;
  let value = 0;
  let out = "b";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

// File demo là nội dung thật (nhạc, video, tranh, văn bản) nằm sẵn trong scripts/demo-assets/files,
// do scripts/demo-assets/build.py tổng hợp. Mỗi file có kèm bản xem trước công khai.
const assetDir = path.join(root, "scripts", "demo-assets", "files");
type Asset = {
  file: string;
  type: string;
  preview: { file: string; type: string; kind: string; note: string; format?: string } | null;
  poster: string | null;
};
const manifest: Record<string, Asset> = JSON.parse(fs.readFileSync(path.join(assetDir, "manifest.json"), "utf8"));

/** Chép file gốc + bản xem trước vào kho của frontend, trả về mã băm và định danh IPFS để đăng ký. */
function storeAsset(key: string) {
  const asset = manifest[key];
  if (!asset) throw new Error(`Thiếu file demo "${key}" trong manifest.json`);
  const buffer = fs.readFileSync(path.join(assetDir, asset.file));
  const digest = createHash("sha256").update(buffer).digest();
  const hash = digest.toString("hex");
  fs.writeFileSync(path.join(vaultDir, hash), buffer);

  const meta: Record<string, unknown> = { name: asset.file, type: asset.type, size: buffer.length };
  if (asset.preview) {
    const preview = fs.readFileSync(path.join(assetDir, asset.preview.file));
    fs.writeFileSync(path.join(vaultDir, `${hash}.preview`), preview);
    if (asset.poster) fs.copyFileSync(path.join(assetDir, asset.poster), path.join(vaultDir, `${hash}.poster`));
    meta.preview = {
      kind: asset.preview.kind,
      type: asset.preview.type,
      size: preview.length,
      note: asset.preview.note,
      format: asset.preview.format ?? "text",
      poster: Boolean(asset.poster),
    };
  }
  fs.writeFileSync(path.join(vaultDir, `${hash}.meta.json`), JSON.stringify(meta));
  return { hash, uri: `ipfs://${cidFromDigest(digest)}` };
}

const works = [
  {
    signer: an,
    title: "Lập trình Solidity từ cơ bản đến nâng cao",
    category: "Sách & Văn bản",
    description:
      "Giáo trình 6 chương về Solidity: EVM và gas, kiểu dữ liệu, modifier và kiểm soát truy cập, sự kiện, gửi nhận ETH an toàn (chống re-entrancy), chuẩn ERC-20/721/2981 và tối ưu gas. Có bài tập và đồ án cuối khóa. File Markdown.",
    file: storeAsset("solidity"),
    price: "0.05",
    transferPrice: "2",
    royalty: 10,
  },
  {
    signer: binh,
    title: "Giai điệu Lo-fi “Hà Nội đêm”",
    category: "Âm nhạc & Audio",
    description:
      "Bản nhạc nền lo-fi 78 BPM dài 52 giây: piano điện, bass, trống swing và tiếng đĩa than. Dùng cho video, podcast và livestream. File MP3 192 kbps stereo. Giấy phép thuê theo tháng, không độc quyền.",
    file: storeAsset("lofi"),
    price: "0.03",
    transferPrice: "0",
    royalty: 15,
  },
  {
    signer: an,
    title: "Tranh số “Bình minh trên núi”",
    category: "Hình ảnh & Đồ họa",
    description:
      "Tranh phong cảnh kỹ thuật số: mặt trời mọc sau nhiều lớp núi chìm trong sương. Dùng làm ảnh bìa website, slide và hình nền. File PNG 1600×1000, không watermark.",
    file: storeAsset("sunrise"),
    price: "0.02",
    transferPrice: "1.5",
    royalty: 10,
  },
  {
    signer: binh,
    title: "NFT Marketplace Starter Kit",
    category: "Phần mềm & Source Code",
    description:
      "Hợp đồng Solidity hoàn chỉnh cho sàn NFT giá cố định: niêm yết không ký gửi, mua ngay, phí nền tảng, rút tiền kiểu pull-payment, chống re-entrancy, lỗi tùy biến và sự kiện đầy đủ. Dùng với OpenZeppelin 5.",
    file: storeAsset("marketplace"),
    price: "0.08",
    transferPrice: "5",
    royalty: 5,
  },
  {
    signer: an,
    title: "Khóa học Blockchain cho người mới — Bài 1: Sổ cái phân tán",
    category: "Khóa học & Video",
    description:
      "Video bài giảng hoạt họa dài 44 giây: sổ cái truyền thống và điểm lỗi duy nhất, sổ cái phân tán với 6 nút đồng thuận, và vì sao các khối móc nối bằng mã băm thì không thể âm thầm sửa. File MP4 1280×720 có nhạc nền.",
    file: storeAsset("lesson"),
    price: "0.04",
    transferPrice: "0",
    royalty: 20,
  },
  {
    signer: em,
    title: "Tranh số “Phố cổ lên đèn”",
    category: "Hình ảnh & Đồ họa",
    description:
      "Tác phẩm nghệ thuật số độc bản: dãy nhà phố cổ sáng đèn dưới trăng khuyết, đèn lồng giăng ngang phố và mặt đường ướt phản chiếu. File PNG 1600×1000. Đang mở đấu giá quyền sở hữu.",
    file: storeAsset("oldquarter"),
    price: "0.015",
    transferPrice: "0",
    royalty: 10,
  },
  {
    signer: binh,
    title: "Tiểu luận Kinh tế số Việt Nam 2026",
    category: "Sách & Văn bản",
    description:
      "Tiểu luận phân tích ba mảng của kinh tế số: thanh toán số, thương mại điện tử, tài sản số và bản quyền — mỗi mảng gồm động lực, điểm nghẽn và gợi ý chính sách. File văn bản thuần.",
    file: storeAsset("essay"),
    price: "0.01",
    transferPrice: "0.4",
    royalty: 10,
  },
  {
    signer: em,
    title: "Bộ âm thanh thông báo “Pixel Chime”",
    category: "Âm nhạc & Audio",
    description:
      "Bốn âm báo kiểu chuông điện tử cho ứng dụng di động và game: thành công, tin nhắn, mở khóa, nhắc nhở. File WAV 44,1 kHz 16-bit stereo. Phiên đấu giá ngắn để demo bước chốt phiên.",
    file: storeAsset("chime"),
    price: "0.012",
    transferPrice: "0",
    royalty: 10,
  },
];

console.log("1/7 Hồ sơ tác giả...");
await (await registry.connect(an).setProfile("Nguyễn Hoài An", "Giảng viên blockchain, tác giả sách kỹ thuật.", "https://example.com/an")).wait();
await (await registry.connect(binh).setProfile("Trần Quốc Bình", "Nhạc sĩ kiêm lập trình viên smart contract.", "")).wait();
await (await registry.connect(chi).setProfile("Lê Minh Chi", "Nhà sản xuất nội dung số.", "")).wait();
await (await registry.connect(em).setProfile("Phạm Gia Em", "Họa sĩ minh họa và thiết kế âm thanh.", "")).wait();

console.log("2/7 Đăng ký tác phẩm...");
for (const w of works) {
  await (
    await manager
      .connect(w.signer)
      .registerWork(w.title, w.category, w.description, w.file.uri, w.file.hash, eth(w.price), eth(w.transferPrice), w.royalty)
  ).wait();
}

const rent = async (signer: typeof an, tokenId: number, months: number) =>
  (await manager.connect(signer).rentWork(tokenId, months, { value: await manager.quoteLease(tokenId, months) })).wait();

console.log("3/7 Thuê quyền sử dụng...");
await rent(chi, 0, 3);
await rent(dung, 0, 1);
await rent(chi, 1, 1);
await rent(dung, 2, 6);
await rent(em, 3, 1);
await rent(chi, 4, 12);
await rent(an, 1, 1);

console.log("4/7 Đánh giá và ủng hộ tác giả...");
await (await manager.connect(chi).submitReview(0, 5, "Nội dung rõ ràng, ví dụ sát thực tế. Rất đáng thuê.")).wait();
await (await manager.connect(dung).submitReview(0, 4, "Phần bảo mật viết kỹ, mong có thêm chương về proxy.")).wait();
await (await manager.connect(chi).submitReview(1, 5, "Giai điệu dễ chịu, hợp làm nhạc nền vlog.")).wait();
await (await manager.connect(dung).submitReview(2, 4, "Màu rất đẹp, độ phân giải đủ làm ảnh bìa slide.")).wait();
await (await manager.connect(em).submitReview(3, 5, "Chạy được ngay, tiết kiệm nhiều thời gian.")).wait();
await (await manager.connect(chi).tipAuthor(1, { value: eth("0.01") })).wait();
await (await manager.connect(dung).tipAuthor(4, { value: eth("0.02") })).wait();

console.log("5/7 Mua đứt, bán lại và trả giá...");
await (await manager.connect(dung).buyFullOwnership(2, { value: eth("1.5") })).wait();
await (await manager.connect(dung).updateWorkPrice(2, eth("0.025"), eth("2.2"))).wait();
await (await manager.connect(chi).makeOffer(0, { value: eth("1.2") })).wait();
await (await manager.connect(em).makeOffer(0, { value: eth("1") })).wait();
await (await manager.connect(dung).makeOffer(3, { value: eth("3") })).wait();

console.log("6/7 Cắm cờ và kháng nghị...");
await (await manager.connect(chi).flagWork(6, "Nghi sao chép từ một bài nghiên cứu đã công bố")).wait();
await (await manager.connect(dung).flagWork(6, "Nội dung trùng lặp, thiếu trích dẫn nguồn")).wait();
await (await manager.connect(binh).submitAppeal(6, "Tôi là tác giả gốc, có bản thảo và lịch sử chỉnh sửa từ tháng 3/2026.")).wait();

console.log("7/7 Đấu giá...");
await (await manager.connect(em).setApprovalForAll(addresses.auction, true)).wait();
await (await auction.connect(em).createAuction(5, eth("0.5"), 2 * 24 * 3600)).wait();
await (await auction.connect(chi).placeBid(0, { value: eth("0.5") })).wait();
await (await auction.connect(dung).placeBid(0, { value: eth("0.6") })).wait();
await (await auction.connect(em).createAuction(7, eth("0.2"), 90)).wait();
await (await auction.connect(binh).placeBid(1, { value: eth("0.25") })).wait();

const stats = await manager.getPlatformStats();
console.log(
  `Xong: ${stats.worksCount} tác phẩm, ${stats.rentals} lượt thuê, ${stats.sales} lượt bán, tổng giao dịch ${ethers.formatEther(stats.volume)} ETH.`,
);
console.log("Ví demo: #0 Admin · #1 An · #2 Bình (tác giả) · #3 Chi · #4 Dũng (khách) · #5 Em (đang đấu giá).");
