import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const HOUR = 3600;

describe("CopyrightAuction - Đấu giá bản quyền", function () {
  const price = ethers.parseEther("0.1");
  const startPrice = ethers.parseEther("1");

  async function deployFixture() {
    const [admin, author, bidder1, bidder2, stranger] = await ethers.getSigners();
    const manager = await ethers.deployContract("CopyrightManager");
    const auction = await ethers.deployContract("CopyrightAuction", [await manager.getAddress()]);
    await manager
      .connect(author)
      .registerWork("Tac pham", "Sach", "Mo ta", "ipfs://cid", HASH, price, 0, 10);
    return { manager, auction, admin, author, bidder1, bidder2, stranger };
  }

  /** Tác giả đã approve và mở phiên 1 giờ cho token 0. */
  async function openAuctionFixture() {
    const ctx = await deployFixture();
    await ctx.manager.connect(ctx.author).approve(await ctx.auction.getAddress(), 0);
    await ctx.auction.connect(ctx.author).createAuction(0, startPrice, HOUR);
    return ctx;
  }

  describe("Mở phiên", function () {
    it("Yêu cầu là chủ sở hữu, đã approve, giá và thời lượng hợp lệ", async function () {
      const { manager, auction, author, stranger } = await networkHelpers.loadFixture(deployFixture);
      await expect(auction.connect(stranger).createAuction(0, startPrice, HOUR)).to.be.revertedWith("Chi chu so huu");
      await expect(auction.connect(author).createAuction(0, startPrice, HOUR)).to.be.revertedWith(
        "Chua cap quyen (approve) cho san dau gia",
      );
      await manager.connect(author).approve(await auction.getAddress(), 0);
      await expect(auction.connect(author).createAuction(0, 0, HOUR)).to.be.revertedWith(
        "Gia khoi diem phai lon hon 0",
      );
      await expect(auction.connect(author).createAuction(0, startPrice, 30)).to.be.revertedWith(
        "Thoi luong tu 1 phut den 30 ngay",
      );
      await expect(auction.connect(author).createAuction(0, startPrice, HOUR)).to.emit(auction, "AuctionCreated");
      await expect(auction.connect(author).createAuction(0, startPrice, HOUR)).to.be.revertedWith(
        "Tac pham dang duoc dau gia",
      );

      const [a] = await auction.getAuctions();
      expect(a.seller).to.equal(author.address);
      expect(a.startPrice).to.equal(startPrice);
      expect(a.status).to.equal(0n);
      expect(await auction.activeAuctionOf(0)).to.equal(1n);
    });

    it("Không mở được phiên cho tác phẩm đang bị cắm cờ, khi tạm dừng hoặc khi ví bị khóa", async function () {
      const { manager, auction, admin, author, bidder1 } = await networkHelpers.loadFixture(deployFixture);
      await manager.connect(author).approve(await auction.getAddress(), 0);

      await manager.connect(bidder1).flagWork(0, "Nghi van");
      await expect(auction.connect(author).createAuction(0, startPrice, HOUR)).to.be.revertedWith(
        "Tac pham dang bi an hoac bi cam co",
      );
      await manager.connect(admin).resolveDispute(0, true);

      await manager.connect(admin).togglePause(true);
      await expect(auction.connect(author).createAuction(0, startPrice, HOUR)).to.be.revertedWith(
        "He thong dang tam dung",
      );
      await manager.connect(admin).togglePause(false);

      await manager.connect(admin).setBanned(author.address, true);
      await expect(auction.connect(author).createAuction(0, startPrice, HOUR)).to.be.revertedWith(
        "Tai khoan da bi khoa",
      );
    });
  });

  describe("Đặt giá", function () {
    it("Giá đầu >= giá khởi điểm, các lượt sau phải cao hơn ít nhất 5%", async function () {
      const { auction, author, bidder1, bidder2 } = await networkHelpers.loadFixture(openAuctionFixture);
      await expect(auction.connect(author).placeBid(0, { value: startPrice })).to.be.revertedWith(
        "Nguoi ban khong the tu dat gia",
      );
      await expect(auction.connect(bidder1).placeBid(0, { value: startPrice - 1n })).to.be.revertedWith(
        "Gia dat thap hon muc toi thieu",
      );
      await expect(auction.connect(bidder1).placeBid(0, { value: startPrice })).to.emit(auction, "BidPlaced");

      const minNext = (startPrice * 105n) / 100n;
      expect(await auction.minNextBid(0)).to.equal(minNext);
      await expect(auction.connect(bidder2).placeBid(0, { value: minNext - 1n })).to.be.revertedWith(
        "Gia dat thap hon muc toi thieu",
      );
      await auction.connect(bidder2).placeBid(0, { value: minNext });

      const a = await auction.getAuction(0);
      expect(a.highestBidder).to.equal(bidder2.address);
      expect(a.highestBid).to.equal(minNext);
      expect(a.bidCount).to.equal(2n);
      expect(await auction.getBids(0)).to.have.length(2);
    });

    it("Người bị vượt giá tự rút tiền về (pull payment)", async function () {
      const { auction, bidder1, bidder2 } = await networkHelpers.loadFixture(openAuctionFixture);
      await auction.connect(bidder1).placeBid(0, { value: startPrice });
      await expect(auction.connect(bidder1).withdraw()).to.be.revertedWith("Khong co tien de rut");

      await auction.connect(bidder2).placeBid(0, { value: startPrice * 2n });
      expect(await auction.pendingReturns(bidder1.address)).to.equal(startPrice);
      await expect(auction.connect(bidder1).withdraw()).to.changeEtherBalances(
        ethers,
        [auction, bidder1],
        [-startPrice, startPrice],
      );
      expect(await auction.pendingReturns(bidder1.address)).to.equal(0n);
    });

    it("Đặt giá sát giờ sẽ gia hạn phiên, hết giờ thì không đặt được", async function () {
      const { auction, bidder1, bidder2 } = await networkHelpers.loadFixture(openAuctionFixture);
      const before = await auction.getAuction(0);
      await networkHelpers.time.increaseTo(before.endTime - 30n);
      await auction.connect(bidder1).placeBid(0, { value: startPrice });
      const after = await auction.getAuction(0);
      expect(after.endTime).to.equal(BigInt(await networkHelpers.time.latest()) + 120n);

      await networkHelpers.time.increaseTo(after.endTime);
      await expect(auction.connect(bidder2).placeBid(0, { value: startPrice * 2n })).to.be.revertedWith(
        "Phien da het gio",
      );
    });
  });

  describe("Chốt phiên", function () {
    it("Tác giả gốc bán: chuyển NFT, thu phí 2.5%, không tự trả hoa hồng", async function () {
      const { manager, auction, author, bidder1, stranger } = await networkHelpers.loadFixture(openAuctionFixture);
      const bid = ethers.parseEther("2");
      await auction.connect(bidder1).placeBid(0, { value: bid });
      await expect(auction.connect(stranger).settle(0)).to.be.revertedWith("Phien chua ket thuc");

      await networkHelpers.time.increase(HOUR + 1);
      const fee = (bid * 250n) / 10000n;
      await expect(auction.connect(stranger).settle(0)).to.changeEtherBalances(
        ethers,
        [auction, author],
        [-(bid - fee), bid - fee],
      );

      expect(await manager.ownerOf(0)).to.equal(bidder1.address);
      expect((await manager.works(0)).author).to.equal(bidder1.address);
      expect((await auction.getAuction(0)).status).to.equal(1n);
      expect(await auction.feeBalance()).to.equal(fee);
      expect(await auction.totalVolume()).to.equal(bid);
      expect(await auction.activeAuctionOf(0)).to.equal(0n);
      await expect(auction.connect(stranger).settle(0)).to.be.revertedWith("Phien khong con mo");
    });

    it("Bán lại: chia phí nền tảng, hoa hồng ERC-2981 cho tác giả gốc và tiền người bán", async function () {
      const { manager, auction, author, bidder1, bidder2 } = await networkHelpers.loadFixture(deployFixture);
      // bidder1 nhận NFT từ tác giả rồi mở đấu giá bán lại
      await manager.connect(author).transferFrom(author.address, bidder1.address, 0);
      await manager.connect(bidder1).setApprovalForAll(await auction.getAddress(), true);
      await auction.connect(bidder1).createAuction(0, startPrice, HOUR);

      const bid = ethers.parseEther("4");
      await auction.connect(bidder2).placeBid(0, { value: bid });
      await networkHelpers.time.increase(HOUR + 1);

      const fee = (bid * 250n) / 10000n;
      const royalty = (bid * 10n) / 100n;
      await expect(auction.settle(0)).to.changeEtherBalances(
        ethers,
        [bidder1, author, auction],
        [bid - fee - royalty, royalty, -(bid - fee)],
      );
      expect(await manager.ownerOf(0)).to.equal(bidder2.address);
    });

    it("Hết giờ không có ai đặt giá thì phiên tự hủy, NFT ở lại", async function () {
      const { manager, auction, author, stranger } = await networkHelpers.loadFixture(openAuctionFixture);
      await networkHelpers.time.increase(HOUR + 1);
      await expect(auction.connect(stranger).settle(0)).to.emit(auction, "AuctionCancelled");
      expect((await auction.getAuction(0)).status).to.equal(2n);
      expect(await manager.ownerOf(0)).to.equal(author.address);
    });

    it("Tác phẩm bị cắm cờ lúc chốt: phiên thất bại và người thắng được hoàn đủ tiền", async function () {
      const { manager, auction, author, bidder1, bidder2 } = await networkHelpers.loadFixture(openAuctionFixture);
      const bid = ethers.parseEther("2");
      await auction.connect(bidder1).placeBid(0, { value: bid });
      await manager.connect(bidder2).flagWork(0, "Dao nhai");
      await networkHelpers.time.increase(HOUR + 1);

      await expect(auction.settle(0)).to.emit(auction, "AuctionFailed");
      expect((await auction.getAuction(0)).status).to.equal(3n);
      expect(await manager.ownerOf(0)).to.equal(author.address);
      await expect(auction.connect(bidder1).withdraw()).to.changeEtherBalance(ethers, bidder1, bid);
      expect(await ethers.provider.getBalance(await auction.getAddress())).to.equal(0n);
    });

    it("Người bán thu hồi approve: phiên thất bại, tiền được hoàn", async function () {
      const { manager, auction, author, bidder1 } = await networkHelpers.loadFixture(openAuctionFixture);
      await auction.connect(bidder1).placeBid(0, { value: startPrice });
      await manager.connect(author).approve(ethers.ZeroAddress, 0);
      await networkHelpers.time.increase(HOUR + 1);
      await expect(auction.settle(0)).to.emit(auction, "AuctionFailed");
      expect(await auction.pendingReturns(bidder1.address)).to.equal(startPrice);
    });
  });

  describe("Hủy phiên và phí", function () {
    it("Người bán chỉ hủy được khi chưa có lượt đặt giá", async function () {
      const { auction, author, bidder1, stranger } = await networkHelpers.loadFixture(openAuctionFixture);
      await expect(auction.connect(stranger).cancelAuction(0)).to.be.revertedWith("Khong co quyen huy phien");
      await auction.connect(bidder1).placeBid(0, { value: startPrice });
      await expect(auction.connect(author).cancelAuction(0)).to.be.revertedWith(
        "Da co nguoi dat gia, khong the huy",
      );
    });

    it("Người bán hủy phiên chưa có ai đặt giá rồi mở lại được", async function () {
      const { auction, author } = await networkHelpers.loadFixture(openAuctionFixture);
      await expect(auction.connect(author).cancelAuction(0)).to.emit(auction, "AuctionCancelled");
      await auction.connect(author).createAuction(0, startPrice, HOUR);
      expect(await auction.auctionCount()).to.equal(2n);
    });

    it("Admin hủy phiên bất kỳ lúc nào và người dẫn đầu được hoàn tiền", async function () {
      const { auction, admin, bidder1 } = await networkHelpers.loadFixture(openAuctionFixture);
      await auction.connect(bidder1).placeBid(0, { value: startPrice });
      await auction.connect(admin).cancelAuction(0);
      expect(await auction.pendingReturns(bidder1.address)).to.equal(startPrice);
    });

    it("Ai cũng hủy được phiên khi người bán không còn sở hữu NFT", async function () {
      const { manager, auction, author, bidder1, stranger } = await networkHelpers.loadFixture(openAuctionFixture);
      await auction.connect(bidder1).placeBid(0, { value: startPrice });
      await manager.connect(author).transferFrom(author.address, stranger.address, 0);
      await auction.connect(stranger).cancelAuction(0);
      expect(await auction.pendingReturns(bidder1.address)).to.equal(startPrice);
    });

    it("Chỉ Admin của hợp đồng chính rút được phí đấu giá", async function () {
      const { auction, admin, bidder1, stranger } = await networkHelpers.loadFixture(openAuctionFixture);
      const bid = ethers.parseEther("2");
      await auction.connect(bidder1).placeBid(0, { value: bid });
      await networkHelpers.time.increase(HOUR + 1);
      await auction.settle(0);
      const fee = (bid * 250n) / 10000n;

      await expect(auction.connect(stranger).withdrawFees(stranger.address, fee)).to.be.revertedWith("Chi Admin");
      await expect(auction.connect(admin).withdrawFees(admin.address, fee + 1n)).to.be.revertedWith(
        "So du phi khong du",
      );
      await expect(auction.connect(admin).withdrawFees(stranger.address, fee)).to.changeEtherBalances(
        ethers,
        [auction, stranger],
        [-fee, fee],
      );
      expect(await auction.feeBalance()).to.equal(0n);
    });

    it("Tạm dừng chặn đặt giá và chốt phiên nhưng vẫn rút được tiền", async function () {
      const { manager, auction, admin, bidder1, bidder2 } = await networkHelpers.loadFixture(openAuctionFixture);
      await auction.connect(bidder1).placeBid(0, { value: startPrice });
      await auction.connect(bidder2).placeBid(0, { value: startPrice * 2n });
      await manager.connect(admin).togglePause(true);

      await expect(auction.connect(bidder1).placeBid(0, { value: startPrice * 3n })).to.be.revertedWith(
        "He thong dang tam dung",
      );
      await networkHelpers.time.increase(HOUR + 1);
      await expect(auction.settle(0)).to.be.revertedWith("He thong dang tam dung");
      await expect(auction.connect(bidder1).withdraw()).to.changeEtherBalance(ethers, bidder1, startPrice);
    });
  });
});

describe("AuthorRegistry - Hồ sơ tác giả", function () {
  async function deployRegistry() {
    const [user, other] = await ethers.getSigners();
    const registry = await ethers.deployContract("AuthorRegistry");
    return { registry, user, other };
  }

  it("Mỗi ví tự cập nhật hồ sơ của mình và đọc theo lô", async function () {
    const { registry, user, other } = await networkHelpers.loadFixture(deployRegistry);
    await expect(registry.connect(user).setProfile("Nguyen Van A", "Nhac si", "https://example.com"))
      .to.emit(registry, "ProfileUpdated");
    await registry.connect(other).setProfile("Tran B", "", "");

    const profile = await registry.getProfile(user.address);
    expect(profile.name).to.equal("Nguyen Van A");
    expect(profile.bio).to.equal("Nhac si");
    expect(profile.updatedAt).to.be.greaterThan(0n);

    const batch = await registry.getProfiles([other.address, user.address, ethers.ZeroAddress]);
    expect(batch[0].name).to.equal("Tran B");
    expect(batch[1].name).to.equal("Nguyen Van A");
    expect(batch[2].name).to.equal("");
  });

  it("Từ chối tên rỗng hoặc nội dung quá dài", async function () {
    const { registry, user } = await networkHelpers.loadFixture(deployRegistry);
    await expect(registry.connect(user).setProfile("", "", "")).to.be.revertedWith("Vui long nhap ten hien thi");
    await expect(registry.connect(user).setProfile("a".repeat(61), "", "")).to.be.revertedWith("Ten hien thi qua dai");
    await expect(registry.connect(user).setProfile("A", "b".repeat(401), "")).to.be.revertedWith("Gioi thieu qua dai");
    await expect(registry.connect(user).setProfile("A", "", "c".repeat(201))).to.be.revertedWith("Lien ket qua dai");
  });
});
