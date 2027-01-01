import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const DAY = 24 * 3600;
const eth = (value: string) => ethers.parseEther(value);
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

/**
 * Kịch bản xuyên suốt: các bước chạy NỐI TIẾP trên cùng một trạng thái chuỗi,
 * giống một buổi vận hành thật của hệ thống từ lúc triển khai đến lúc bàn giao quyền quản trị.
 * Sau mỗi bước đều kiểm tra bất biến: tiền hợp đồng đang giữ = quỹ nền tảng + tiền ký quỹ trả giá.
 */
describe("Luồng hoạt động đầy đủ của hệ thống", function () {
  let manager: any, auction: any, registry: any;
  let admin: any, an: any, binh: any, chi: any, dung: any, em: any;
  let managerAddress: string, auctionAddress: string;
  let feeBps: bigint;

  const fee = (amount: bigint) => (amount * feeBps) / 10000n;

  /** Tiền trong CopyrightManager phải đúng bằng quỹ + tổng ký quỹ; sàn đấu giá bằng phí + tiền chờ rút + giá đang dẫn đầu. */
  async function checkMoneyInvariant() {
    const stats = await manager.getPlatformStats();
    let escrow = 0n;
    for (let id = 0n; id < stats.worksCount; id++) {
      for (const offer of await manager.getOffers(id)) escrow += offer.amount;
    }
    expect(await ethers.provider.getBalance(managerAddress), "số dư CopyrightManager").to.equal(stats.treasury + escrow);

    let held = await auction.feeBalance();
    for (const signer of [admin, an, binh, chi, dung, em]) held += await auction.pendingReturns(signer.address);
    for (const item of await auction.getAuctions()) if (item.status === 0n) held += item.highestBid;
    expect(await ethers.provider.getBalance(auctionAddress), "số dư CopyrightAuction").to.equal(held);
  }

  before(async function () {
    [admin, an, binh, chi, dung, em] = await ethers.getSigners();
    manager = await ethers.deployContract("CopyrightManager");
    managerAddress = await manager.getAddress();
    auction = await ethers.deployContract("CopyrightAuction", [managerAddress]);
    auctionAddress = await auction.getAddress();
    registry = await ethers.deployContract("AuthorRegistry");
    feeBps = await manager.platformFeeBps();
  });

  afterEach(checkMoneyInvariant);

  it("01. Triển khai: ví triển khai là Admin, phí 2,5%, chưa có tác phẩm", async function () {
    expect(await manager.admin()).to.equal(admin.address);
    expect(await manager.paused()).to.equal(false);
    expect(feeBps).to.equal(250n);
    expect(await manager.getAllWorks()).to.have.length(0);
  });

  it("02. Tác giả tạo hồ sơ công khai", async function () {
    await registry.connect(an).setProfile("Nguyễn Hoài An", "Giảng viên blockchain", "https://example.com/an");
    expect((await registry.getProfile(an.address)).name).to.equal("Nguyễn Hoài An");
    await expect(registry.connect(binh).setProfile("", "", "")).to.be.revertedWith("Vui long nhap ten hien thi");
    const profiles = await registry.getProfiles([an.address, binh.address]);
    expect(profiles[0].name).to.equal("Nguyễn Hoài An");
    expect(profiles[1].name).to.equal("");
  });

  it("03. Đăng ký hai tác phẩm; chặn trùng nội dung và dữ liệu sai", async function () {
    await expect(
      manager.connect(an).registerWork("Giáo trình Solidity", "Sách & Văn bản", "Mô tả", "ipfs://w0", sha("w0"), eth("0.1"), eth("1"), 10),
    ).to.emit(manager, "WorkRegistered");
    await manager.connect(binh).registerWork("Bản nhạc Lo-fi", "Âm nhạc & Audio", "", "ipfs://w1", sha("w1"), eth("0.05"), 0, 20);

    await expect(
      manager.connect(chi).registerWork("Đạo nhái", "Sách & Văn bản", "", "ipfs://khac", sha("w0"), eth("0.1"), 0, 0),
    ).to.be.revertedWith("Noi dung file (SHA-256) nay da ton tai tren he thong!");
    await expect(
      manager.connect(chi).registerWork("Giá sai", "Sách & Văn bản", "", "ipfs://x", sha("x"), eth("1"), eth("0.5"), 0),
    ).to.be.revertedWith("Gia ban dut phai >= Gia thue");
    await expect(
      manager.connect(chi).registerWork("Hoa hồng sai", "Sách & Văn bản", "", "ipfs://x", sha("x"), eth("1"), 0, 21),
    ).to.be.revertedWith("Hoa hong toi da 20%");
    await expect(
      manager.connect(chi).registerWork("Băm sai", "Sách & Văn bản", "", "ipfs://x", sha("x").toUpperCase(), eth("1"), 0, 0),
    ).to.be.revertedWith("Ma bam SHA-256 phai la hex chu thuong");

    // Giới hạn tính theo BYTE: 60 chữ "ệ" là 180 byte nên bị từ chối dù chỉ có 60 ký tự
    await expect(
      manager.connect(chi).registerWork("ệ".repeat(60), "Sách & Văn bản", "", "ipfs://x", sha("x"), eth("1"), 0, 0),
    ).to.be.revertedWith("Noi dung qua dai");

    const [found, tokenId] = await manager.verifyByHash(sha("w1"));
    expect(found).to.equal(true);
    expect(tokenId).to.equal(1n);
    expect((await manager.verifyByHash(sha("chua-dang-ky")))[0]).to.equal(false);
    expect(await manager.ownerOf(0)).to.equal(an.address);
  });

  it("04. Khách thuê 3 tháng: giảm 5%, tác giả nhận tiền trừ phí, có quyền truy cập 90 ngày", async function () {
    const quote = await manager.quoteLease(0, 3);
    expect(quote).to.equal(eth("0.285"));
    expect((await manager.checkAccess(0, chi.address))[0]).to.equal(false);

    // Gửi dư 1 ETH: phần thừa phải được hoàn lại
    await expect(manager.connect(chi).rentWork(0, 3, { value: quote + eth("1") })).to.changeEtherBalances(
      ethers,
      [chi, an, manager],
      [-quote, quote - fee(quote), fee(quote)],
    );

    const [allowed, expiry] = await manager.checkAccess(0, chi.address);
    expect(allowed).to.equal(true);
    expect(expiry).to.equal(BigInt(await networkHelpers.time.latest()) + BigInt(90 * DAY));

    await expect(manager.connect(an).buyUsageRights(0, { value: eth("0.1") })).to.be.revertedWith("Tu mua");
    await expect(manager.connect(dung).rentWork(0, 13, { value: eth("2") })).to.be.revertedWith("Ky han thue tu 1 den 12 thang");
    await expect(manager.connect(dung).buyUsageRights(0, { value: eth("0.01") })).to.be.revertedWith("Thieu tien");
    // Đang có khách thuê thì tác giả chưa gỡ được tác phẩm
    await expect(manager.connect(an).deleteWork(0)).to.be.revertedWith("Tac pham dang co khach thue, khong the xoa luc nay!");
  });

  it("05. Gia hạn thuê cộng dồn thời hạn; hết hạn thì mất quyền truy cập", async function () {
    await manager.connect(em).buyUsageRights(1, { value: eth("0.05") });
    const first = (await manager.checkAccess(1, em.address))[1];
    await manager.connect(em).buyUsageRights(1, { value: eth("0.05") });
    expect((await manager.checkAccess(1, em.address))[1]).to.equal(first + BigInt(30 * DAY));

    const snapshot = await networkHelpers.takeSnapshot();
    await networkHelpers.time.increase(61 * DAY);
    expect((await manager.checkAccess(1, em.address))[0]).to.equal(false);
    await snapshot.restore();
    expect((await manager.checkAccess(1, em.address))[0]).to.equal(true);
  });

  it("06. Đánh giá: chỉ khách đã thuê, mỗi ví một lần, 1–5 sao", async function () {
    await expect(manager.connect(dung).submitReview(0, 5, "Chưa thuê")).to.be.revertedWith(
      "Chi khach da thue hoac mua moi duoc danh gia",
    );
    await expect(manager.connect(an).submitReview(0, 5, "Tự khen")).to.be.revertedWith("Tac gia khong the tu danh gia");
    await expect(manager.connect(chi).submitReview(0, 6, "Quá điểm")).to.be.revertedWith("Diem danh gia tu 1 den 5");
    await expect(manager.connect(chi).submitReview(0, 5, "Rất dễ hiểu")).to.emit(manager, "ReviewSubmitted");
    await expect(manager.connect(chi).submitReview(0, 4, "Lần hai")).to.be.revertedWith("Ban da danh gia tac pham nay");

    const reviews = await manager.getReviews(0);
    expect(reviews).to.have.length(1);
    expect(reviews[0].rating).to.equal(5n);
    const stats = (await manager.getAllWorkStats())[0];
    expect(stats.ratingSum).to.equal(5n);
    expect(stats.ratingCount).to.equal(1n);
  });

  it("07. Ủng hộ tác giả: chuyển thẳng 100%, không thu phí", async function () {
    await expect(manager.connect(dung).tipAuthor(0, { value: eth("0.01") })).to.changeEtherBalances(
      ethers,
      [dung, an, manager],
      [-eth("0.01"), eth("0.01"), 0n],
    );
    await expect(manager.connect(an).tipAuthor(0, { value: eth("0.01") })).to.be.revertedWith("Khong the tu ung ho chinh minh");
    await expect(manager.connect(dung).tipAuthor(0)).to.be.revertedWith("So tien ung ho phai lon hon 0");
  });

  it("08. Trả giá có ký quỹ: nâng giá, rút lại, từ chối, chấp nhận → chuyển quyền sở hữu", async function () {
    await manager.connect(dung).makeOffer(0, { value: eth("0.5") });
    await manager.connect(dung).makeOffer(0, { value: eth("0.3") }); // nâng lên 0,8
    await manager.connect(em).makeOffer(0, { value: eth("0.9") });
    await manager.connect(chi).makeOffer(0, { value: eth("0.2") });
    expect(await manager.getOffers(0)).to.have.length(3);
    await expect(manager.connect(an).makeOffer(0, { value: eth("1") })).to.be.revertedWith("Khong the tu mua cua minh");

    await expect(manager.connect(em).cancelOffer(0)).to.changeEtherBalances(ethers, [em, manager], [eth("0.9"), -eth("0.9")]);
    await expect(manager.connect(em).cancelOffer(0)).to.be.revertedWith("Khong co loi tra gia");
    await expect(manager.connect(binh).rejectOffer(0, chi.address)).to.be.revertedWith("Chi tac gia");
    await expect(manager.connect(an).rejectOffer(0, chi.address)).to.changeEtherBalance(ethers, chi, eth("0.2"));

    const amount = eth("0.8");
    await expect(manager.connect(binh).acceptOffer(0, dung.address)).to.be.revertedWith("Chi tac gia");
    // Tác giả gốc bán lần đầu: không có hoa hồng, chỉ trừ phí nền tảng
    await expect(manager.connect(an).acceptOffer(0, dung.address)).to.changeEtherBalances(
      ethers,
      [an, manager],
      [amount - fee(amount), fee(amount) - amount],
    );

    const work = await manager.works(0);
    expect(await manager.ownerOf(0)).to.equal(dung.address);
    expect(work.author).to.equal(dung.address);
    expect(work.originalAuthor).to.equal(an.address);
    expect(work.transferPrice).to.equal(0n); // chủ mới phải tự niêm yết lại
    expect(await manager.getOffers(0)).to.have.length(0);
    // Khách đang thuê vẫn giữ quyền truy cập sau khi tác phẩm đổi chủ
    expect((await manager.checkAccess(0, chi.address))[0]).to.equal(true);
  });

  it("09. Người bán bị khóa giao dịch 7 ngày với chính tác phẩm vừa bán", async function () {
    const message = "Tai khoan cua ban dang bi khoa 7 ngay sau khi chuyen nhuong tac pham nay!";
    await expect(manager.connect(an).buyUsageRights(0, { value: eth("0.1") })).to.be.revertedWith(message);
    await networkHelpers.time.increase(7 * DAY + 1);
    await expect(manager.connect(an).buyUsageRights(0, { value: eth("0.1") })).to.emit(manager, "UsageRightsPurchased");
  });

  it("10. Bán lại: tác giả gốc nhận hoa hồng 10%, người bán nhận phần còn lại", async function () {
    await expect(manager.connect(em).buyFullOwnership(0, { value: eth("2") })).to.be.revertedWith("Tac gia khong ban dut");
    await expect(manager.connect(an).updateWorkPrice(0, eth("0.1"), eth("2"))).to.be.revertedWith("Chi tac gia");
    await manager.connect(dung).updateWorkPrice(0, eth("0.1"), eth("2"));

    const sale = eth("2");
    const royalty = sale / 10n;
    await expect(manager.connect(em).buyFullOwnership(0, { value: eth("0.5") })).to.be.revertedWith("So du khong du");
    await expect(manager.connect(em).buyFullOwnership(0, { value: sale + eth("1") })).to.changeEtherBalances(
      ethers,
      [em, an, dung, manager],
      [-sale, royalty, sale - royalty - fee(sale), fee(sale)],
    );
    expect(await manager.ownerOf(0)).to.equal(em.address);
    expect((await manager.works(0)).originalAuthor).to.equal(an.address);
    const [receiver, amount] = await manager.royaltyInfo(0, eth("1"));
    expect(receiver).to.equal(an.address);
    expect(amount).to.equal(eth("0.1"));
  });

  it("11. Chủ sở hữu sửa thông tin, tự gỡ rồi mở bán lại", async function () {
    await manager.connect(em).updateWorkInfo(0, "Giáo trình Solidity (tái bản)", "Sách & Văn bản", "Bản cập nhật");
    expect((await manager.works(0)).title).to.equal("Giáo trình Solidity (tái bản)");
    await expect(manager.connect(an).updateWorkInfo(0, "Chiếm quyền", "", "")).to.be.revertedWith("Chi tac gia");

    await networkHelpers.time.increase(120 * DAY); // chờ mọi hợp đồng thuê hết hạn
    await manager.connect(em).deleteWork(0);
    expect((await manager.works(0)).isActive).to.equal(false);
    await expect(manager.connect(chi).buyUsageRights(0, { value: eth("0.1") })).to.be.revertedWith("Bi an");
    await manager.connect(em).relistWork(0);
    expect((await manager.works(0)).isActive).to.equal(true);
  });

  it("12. Báo cáo vi phạm: 1 cờ là ngừng giao dịch, đủ 3 cờ tự ẩn", async function () {
    await expect(manager.connect(binh).flagWork(1, "Tự báo cáo")).to.be.revertedWith("Khong the tu report chinh minh");
    await expect(manager.connect(chi).flagWork(1, "")).to.be.revertedWith("Vui long nhap noi dung cam co");
    await manager.connect(chi).flagWork(1, "Giống bản nhạc của tôi");
    await expect(manager.connect(chi).flagWork(1, "Lần hai")).to.be.revertedWith("Da report");

    await expect(manager.connect(an).buyUsageRights(1, { value: eth("0.05") })).to.be.revertedWith(
      "Tac pham dang bi bao cao vi pham, tam ngung giao dich!",
    );
    await expect(manager.connect(binh).updateWorkInfo(1, "Đổi tên", "", "")).to.be.revertedWith("Tac pham dang bi cam co");
    expect((await manager.works(1)).isActive).to.equal(true);

    await manager.connect(dung).flagWork(1, "Nghi sao chép");
    await manager.connect(em).flagWork(1, "Trùng giai điệu");
    const work = await manager.works(1);
    expect(work.flagCount).to.equal(3n);
    expect(work.isActive).to.equal(false);
    expect(await manager.getWorkFlags(1)).to.have.length(3);
    expect(await manager.hasFlagged(1, chi.address)).to.equal(true);
  });

  it("13. Kháng nghị và Admin xét duyệt khôi phục", async function () {
    await expect(manager.connect(chi).submitAppeal(1, "Không phải chủ")).to.be.revertedWith(
      "Chi chu so huu moi co quyen khang nghi",
    );
    await manager.connect(binh).submitAppeal(1, "Tôi có file dự án gốc");
    expect((await manager.works(1)).appealStatus).to.equal(1n); // Pending
    await expect(manager.connect(binh).submitAppeal(1, "Gửi lại")).to.be.revertedWith("Khang nghi dang cho Admin xet duyet");
    await expect(manager.connect(binh).resolveDispute(1, true)).to.be.revertedWith("Chi Admin");

    await expect(manager.connect(admin).resolveDispute(1, true)).to.emit(manager, "DisputeResolved").withArgs(1n, true, (v: bigint) => v > 0n);
    const work = await manager.works(1);
    expect(work.isActive).to.equal(true);
    expect(work.flagCount).to.equal(0n);
    expect(work.appealStatus).to.equal(2n); // Approved
    // Vòng cờ mới: người từng báo cáo có thể báo cáo lại nếu có vi phạm mới
    expect(await manager.hasFlagged(1, chi.address)).to.equal(false);
    await expect(manager.connect(an).buyUsageRights(1, { value: eth("0.05") })).to.emit(manager, "UsageRightsPurchased");
  });

  it("14. Admin bác kháng nghị: tác phẩm bị gỡ, chủ không tự mở lại được, Admin khôi phục được", async function () {
    await manager.connect(chi).registerWork("Bài viết bị tố", "Lĩnh vực Khác", "", "ipfs://w2", sha("w2"), eth("0.01"), 0, 0);
    await manager.connect(an).flagWork(2, "Sao chép bài của tôi");
    await manager.connect(chi).submitAppeal(2, "Tôi tự viết");
    await manager.connect(admin).resolveDispute(2, false);

    let work = await manager.works(2);
    expect(work.isActive).to.equal(false);
    expect(work.appealStatus).to.equal(3n); // Rejected
    await expect(manager.connect(chi).relistWork(2)).to.be.revertedWith("Khong the mo ban lai");
    await expect(manager.connect(chi).submitAppeal(2, "Xin xét lại")).to.be.revertedWith("Khang nghi da bi Admin huy");

    await manager.connect(admin).resolveDispute(2, true);
    work = await manager.works(2);
    expect(work.isActive).to.equal(true);
    expect(work.appealStatus).to.equal(0n);

    // Cưỡng chế gỡ trực tiếp, không cần cờ
    await manager.connect(admin).adminForceDelete(2);
    expect((await manager.works(2)).isActive).to.equal(false);
    await expect(manager.connect(chi).relistWork(2)).to.be.revertedWith("Khong the mo ban lai");
    await expect(manager.connect(chi).adminForceDelete(1)).to.be.revertedWith("Chi Admin");
  });

  it("15. Đấu giá: đặt giá, bị vượt thì rút tiền, chốt phiên chuyển NFT và chia tiền", async function () {
    const HOUR = 3600;
    await expect(auction.connect(binh).createAuction(1, eth("1"), HOUR)).to.be.revertedWith(
      "Chua cap quyen (approve) cho san dau gia",
    );
    await manager.connect(binh).approve(auctionAddress, 1);
    await expect(auction.connect(binh).createAuction(1, eth("1"), HOUR)).to.emit(auction, "AuctionCreated");

    await expect(auction.connect(binh).placeBid(0, { value: eth("1") })).to.be.revertedWith("Nguoi ban khong the tu dat gia");
    await expect(auction.connect(chi).placeBid(0, { value: eth("0.9") })).to.be.revertedWith("Gia dat thap hon muc toi thieu");
    await auction.connect(chi).placeBid(0, { value: eth("1") });
    expect(await auction.minNextBid(0)).to.equal(eth("1.05"));
    await expect(auction.connect(dung).placeBid(0, { value: eth("1.04") })).to.be.revertedWith("Gia dat thap hon muc toi thieu");
    await auction.connect(dung).placeBid(0, { value: eth("1.5") });

    expect(await auction.pendingReturns(chi.address)).to.equal(eth("1"));
    await expect(auction.connect(chi).withdraw()).to.changeEtherBalance(ethers, chi, eth("1"));
    await expect(auction.connect(chi).withdraw()).to.be.revertedWith("Khong co tien de rut");
    await expect(auction.connect(binh).cancelAuction(0)).to.be.revertedWith("Da co nguoi dat gia, khong the huy");
    await expect(auction.connect(em).settle(0)).to.be.revertedWith("Phien chua ket thuc");

    await networkHelpers.time.increase(HOUR + 1);
    await expect(auction.connect(chi).placeBid(0, { value: eth("3") })).to.be.revertedWith("Phien da het gio");

    const amount = eth("1.5");
    // Bình là tác giả gốc tự bán nên không có hoa hồng; ai cũng chốt phiên được
    await expect(auction.connect(em).settle(0)).to.changeEtherBalances(
      ethers,
      [binh, auction],
      [amount - fee(amount), fee(amount) - amount],
    );
    expect(await manager.ownerOf(1)).to.equal(dung.address);
    expect((await manager.works(1)).author).to.equal(dung.address);
    expect(await auction.feeBalance()).to.equal(fee(amount));
    expect(await auction.activeAuctionOf(1)).to.equal(0n);
    await expect(auction.connect(em).settle(0)).to.be.revertedWith("Phien khong con mo");
  });

  it("16. Đấu giá bán lại trả hoa hồng 20% cho tác giả gốc; Admin hủy phiên thì hoàn tiền", async function () {
    await manager.connect(dung).approve(auctionAddress, 1);
    await auction.connect(dung).createAuction(1, eth("1"), 3600);
    await auction.connect(chi).placeBid(1, { value: eth("2") });
    await networkHelpers.time.increase(3601);
    const amount = eth("2");
    const royalty = (amount * 20n) / 100n;
    await expect(auction.settle(1)).to.changeEtherBalances(
      ethers,
      [binh, dung],
      [royalty, amount - royalty - fee(amount)],
    );
    expect(await manager.ownerOf(1)).to.equal(chi.address);

    // Phiên thứ ba bị Admin hủy khi đã có người đặt giá
    await manager.connect(chi).approve(auctionAddress, 1);
    await auction.connect(chi).createAuction(1, eth("1"), 3600);
    await auction.connect(em).placeBid(2, { value: eth("1") });
    await expect(auction.connect(an).cancelAuction(2)).to.be.revertedWith("Khong co quyen huy phien");
    await auction.connect(admin).cancelAuction(2);
    await expect(auction.connect(em).withdraw()).to.changeEtherBalance(ethers, em, eth("1"));
    expect(await manager.ownerOf(1)).to.equal(chi.address);
  });

  it("17. Phiên đấu giá của tác phẩm bị cắm cờ: chốt thất bại, người thắng được hoàn tiền", async function () {
    await auction.connect(chi).createAuction(1, eth("1"), 3600); // quyền approve vẫn còn
    await auction.connect(em).placeBid(3, { value: eth("1") });
    await manager.connect(an).flagWork(1, "Tranh chấp trong lúc đấu giá");
    await networkHelpers.time.increase(3601);

    await expect(auction.settle(3)).to.emit(auction, "AuctionFailed");
    expect(await manager.ownerOf(1)).to.equal(chi.address);
    expect(await auction.pendingReturns(em.address)).to.equal(eth("1"));
    await auction.connect(em).withdraw();
    await manager.connect(admin).resolveDispute(1, true);
  });

  it("18. Admin đổi phí nền tảng (tối đa 10%) và phí mới được áp dụng ngay", async function () {
    await expect(manager.connect(an).setPlatformFee(100)).to.be.revertedWith("Chi Admin");
    await expect(manager.connect(admin).setPlatformFee(1001)).to.be.revertedWith("Phi nen tang toi da 10%");
    await expect(manager.connect(admin).setPlatformFee(500)).to.emit(manager, "PlatformFeeUpdated");
    feeBps = 500n;

    await expect(manager.connect(binh).buyUsageRights(0, { value: eth("0.1") })).to.changeEtherBalances(
      ethers,
      [em, manager],
      [eth("0.095"), eth("0.005")],
    );
  });

  it("19. Khóa tài khoản: ví bị khóa không giao dịch được nhưng vẫn rút được tiền ký quỹ", async function () {
    await manager.connect(chi).makeOffer(0, { value: eth("0.3") });
    await expect(manager.connect(an).setBanned(chi.address, true)).to.be.revertedWith("Chi Admin");
    await expect(manager.connect(admin).setBanned(admin.address, true)).to.be.revertedWith("Khong the khoa Admin");
    await manager.connect(admin).setBanned(chi.address, true);

    const message = "Tai khoan da bi khoa";
    await expect(manager.connect(chi).buyUsageRights(0, { value: eth("0.1") })).to.be.revertedWith(message);
    await expect(
      manager.connect(chi).registerWork("Mới", "Lĩnh vực Khác", "", "ipfs://w3", sha("w3"), eth("0.01"), 0, 0),
    ).to.be.revertedWith(message);
    await expect(manager.connect(chi).flagWork(0, "Trả đũa")).to.be.revertedWith(message);
    await expect(auction.connect(chi).createAuction(1, eth("1"), 3600)).to.be.revertedWith(message);
    // Chủ sở hữu không thể bán cho ví đang bị khóa
    await expect(manager.connect(em).acceptOffer(0, chi.address)).to.be.revertedWith(message);
    // Tiền của người bị khóa không bị giam
    await expect(manager.connect(chi).cancelOffer(0)).to.changeEtherBalance(ethers, chi, eth("0.3"));

    await manager.connect(admin).setBanned(chi.address, false);
    await expect(manager.connect(chi).buyUsageRights(0, { value: eth("0.1") })).to.emit(manager, "UsageRightsPurchased");
  });

  it("20. Tạm dừng khẩn cấp: mọi giao dịch dừng, riêng rút tiền ký quỹ vẫn hoạt động", async function () {
    await manager.connect(an).makeOffer(1, { value: eth("0.4") });
    await manager.connect(chi).approve(auctionAddress, 1);
    await auction.connect(chi).createAuction(1, eth("1"), 3600);
    await auction.connect(an).placeBid(4, { value: eth("1") });
    await auction.connect(dung).placeBid(4, { value: eth("1.1") });

    await expect(manager.connect(an).togglePause(true)).to.be.revertedWith("Chi Admin");
    await manager.connect(admin).togglePause(true);
    const message = "He thong dang tam dung";
    await expect(
      manager.connect(an).registerWork("Mới", "Lĩnh vực Khác", "", "ipfs://w4", sha("w4"), eth("0.01"), 0, 0),
    ).to.be.revertedWith(message);
    await expect(manager.connect(an).buyUsageRights(0, { value: eth("0.1") })).to.be.revertedWith(message);
    await expect(manager.connect(an).makeOffer(0, { value: eth("0.1") })).to.be.revertedWith(message);
    await expect(manager.connect(chi).transferFrom(chi.address, an.address, 1)).to.be.revertedWith(message);
    await expect(auction.connect(an).placeBid(4, { value: eth("2") })).to.be.revertedWith(message);

    await expect(manager.connect(an).cancelOffer(1)).to.changeEtherBalance(ethers, an, eth("0.4"));
    await expect(auction.connect(an).withdraw()).to.changeEtherBalance(ethers, an, eth("1"));

    await manager.connect(admin).togglePause(false);
    await auction.connect(admin).cancelAuction(4);
    await auction.connect(dung).withdraw();
    await expect(manager.connect(an).buyUsageRights(0, { value: eth("0.1") })).to.emit(manager, "UsageRightsPurchased");
  });

  it("21. Chuyển NFT trực tiếp (ngoài sàn) vẫn đồng bộ chủ sở hữu và xóa giá bán đứt", async function () {
    await manager.connect(em).updateWorkPrice(0, eth("0.1"), eth("3"));
    await manager.connect(em).transferFrom(em.address, binh.address, 0);
    const work = await manager.works(0);
    expect(work.author).to.equal(binh.address);
    expect(work.transferPrice).to.equal(0n);
    expect((await manager.checkAccess(0, binh.address))[0]).to.equal(true);
    await expect(manager.connect(em).updateWorkPrice(0, 1, 0)).to.be.revertedWith("Chi tac gia");
  });

  it("22. Số liệu toàn sàn khớp với các giao dịch đã diễn ra", async function () {
    const stats = await manager.getPlatformStats();
    expect(stats.worksCount).to.equal(3n);
    expect(stats.sales).to.equal(2n); // chấp nhận trả giá + mua đứt (đấu giá tính riêng)
    expect(stats.rentals).to.equal(8n); // bước 04, 05 (2 lượt), 09, 13, 18, 19, 20
    expect(stats.treasury).to.equal(stats.feesCollected); // chưa rút lần nào
    expect(await auction.totalSettled()).to.equal(2n);
    expect(await auction.totalVolume()).to.equal(eth("3.5"));

    const works = await manager.getAllWorks();
    expect(works).to.have.length(3);
    const perWork = await manager.getAllWorkStats();
    expect(perWork.reduce((sum: bigint, s: any) => sum + s.volume, 0n)).to.equal(stats.volume);
    expect(perWork.reduce((sum: bigint, s: any) => sum + s.rentCount, 0n)).to.equal(stats.rentals);
  });

  it("23. Admin rút quỹ nền tảng và phí đấu giá", async function () {
    const { treasury } = await manager.getPlatformStats();
    expect(treasury > 0n).to.equal(true);
    await expect(manager.connect(an).withdrawTreasury(an.address, 1)).to.be.revertedWith("Chi Admin");
    await expect(manager.connect(admin).withdrawTreasury(admin.address, treasury + 1n)).to.be.revertedWith("So du quy khong du");
    await expect(manager.connect(admin).withdrawTreasury(em.address, treasury)).to.changeEtherBalances(
      ethers,
      [em, manager],
      [treasury, -treasury],
    );
    expect((await manager.getPlatformStats()).treasury).to.equal(0n);
    expect(await ethers.provider.getBalance(managerAddress)).to.equal(0n);

    const auctionFees = await auction.feeBalance();
    await expect(auction.connect(an).withdrawFees(an.address, auctionFees)).to.be.revertedWith("Chi Admin");
    await expect(auction.connect(admin).withdrawFees(em.address, auctionFees)).to.changeEtherBalance(ethers, em, auctionFees);
    expect(await ethers.provider.getBalance(auctionAddress)).to.equal(0n);
  });

  it("24. Bàn giao quyền quản trị 2 bước; Admin cũ mất quyền ở cả hai hợp đồng", async function () {
    await expect(manager.connect(an).transferAdmin(an.address)).to.be.revertedWith("Chi Admin");
    await manager.connect(admin).transferAdmin(em.address);
    expect(await manager.admin()).to.equal(admin.address); // chưa đổi cho tới khi ví mới nhận
    await expect(manager.connect(an).acceptAdmin()).to.be.revertedWith("Khong phai Admin duoc de cu");
    await expect(manager.connect(em).acceptAdmin()).to.emit(manager, "AdminTransferred").withArgs(admin.address, em.address);

    expect(await manager.admin()).to.equal(em.address);
    await expect(manager.connect(admin).setPlatformFee(100)).to.be.revertedWith("Chi Admin");
    await expect(manager.connect(em).setPlatformFee(250)).to.emit(manager, "PlatformFeeUpdated");
    await expect(manager.connect(em).setBanned(em.address, true)).to.be.revertedWith("Khong the khoa Admin");
  });
});

// =============================================================================
// Bộ dữ liệu nhập hàng loạt (scripts/demo-assets/import): 6 lĩnh vực x 10 tác phẩm
// =============================================================================
describe("Nhập bản quyền theo danh sách (60 tác phẩm mẫu)", function () {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "demo-assets", "import");
  const { items } = JSON.parse(readFileSync(path.join(root, "import-list.json"), "utf8")) as {
    items: { file: string; title: string; category: string; description: string; price: string; transferPrice: string; royalty: number }[];
  };
  const CATEGORIES = ["Sách & Văn bản", "Âm nhạc & Audio", "Hình ảnh & Đồ họa", "Phần mềm & Source Code", "Khóa học & Video", "Lĩnh vực Khác"];
  const hashOf = (file: string) => createHash("sha256").update(readFileSync(path.join(root, "files", file))).digest("hex");

  it("Danh sách đủ 6 lĩnh vực, mỗi lĩnh vực 10 tác phẩm, file gốc tồn tại và không trùng nội dung", function () {
    expect(items).to.have.length(60);
    for (const category of CATEGORIES) {
      expect(items.filter((item) => item.category === category), category).to.have.length(10);
    }
    expect(new Set(items.map((item) => item.file)).size).to.equal(60);
    expect(new Set(items.map((item) => item.title)).size).to.equal(60);
    expect(new Set(items.map((item) => hashOf(item.file))).size).to.equal(60);
  });

  it("File CSV chứa đúng các dòng của file JSON", function () {
    const lines = readFileSync(path.join(root, "import-list.csv"), "utf8").replace(/^\ufeff/, "").trim().split(/\r?\n/);
    expect(lines[0]).to.equal("file,title,category,description,price,transferPrice,royalty");
    expect(lines).to.have.length(61);
    items.forEach((item, index) => expect(lines[index + 1].startsWith(`${item.file},`), item.file).to.equal(true));
  });

  it("Cả 60 dòng đăng ký thành công lên hợp đồng và tra cứu được theo mã băm", async function () {
    const [, author, other] = await ethers.getSigners();
    const manager = await ethers.deployContract("CopyrightManager");

    for (const [index, item] of items.entries()) {
      const hash = hashOf(item.file);
      const price = ethers.parseEther(item.price);
      const transferPrice = item.transferPrice ? ethers.parseEther(item.transferPrice) : 0n;
      await expect(
        manager.connect(author).registerWork(item.title, item.category, item.description, `ipfs://${hash}`, hash, price, transferPrice, item.royalty),
        item.file,
      ).to.emit(manager, "WorkRegistered");
      const [found, tokenId] = await manager.verifyByHash(hash);
      expect(found, item.file).to.equal(true);
      expect(tokenId).to.equal(BigInt(index));
    }

    const works = await manager.getAllWorks();
    expect(works).to.have.length(60);
    expect(await manager.balanceOf(author.address)).to.equal(60n);

    // Nhập lại cùng danh sách: mọi dòng đều bị chặn trùng, không sinh bản ghi thừa
    const first = items[0];
    await expect(
      manager.connect(other).registerWork(first.title, first.category, first.description, "ipfs://khac", hashOf(first.file), 1, 0, 0),
    ).to.be.revertedWith("Noi dung file (SHA-256) nay da ton tai tren he thong!");
    expect((await manager.getPlatformStats()).worksCount).to.equal(60n);
  });
});
