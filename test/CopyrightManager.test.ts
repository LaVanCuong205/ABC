import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

describe("CopyrightManager - Tự động kiểm thử hợp đồng", function () {
  let copyright: any;
  let admin: any, author: any, customer1: any, customer2: any, attacker: any;
  let price: bigint;
  let transferPrice: bigint;

  const uri = "ipfs://QmTestHash123";
  const hash1 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
  const hash2 = "64d8f0e5a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef012345678";

  beforeEach(async function () {
    price = ethers.parseEther("0.1");
    transferPrice = ethers.parseEther("1.0");
    [admin, author, customer1, customer2, attacker] = await ethers.getSigners();
    copyright = await ethers.deployContract("CopyrightManager");
  });

  async function register(
    signer = author,
    ipfsUri = uri,
    contentHash = hash1,
    royaltyPercent = 10,
  ) {
    return copyright.connect(signer).registerWork(
      "Test Work",
      "Book",
      "Description",
      ipfsUri,
      contentHash,
      price,
      transferPrice,
      royaltyPercent,
    );
  }

  describe("1. Đăng ký và chống trùng lặp", function () {
    it("Đăng ký thành công và lưu đúng dữ liệu", async function () {
      await register();
      const work = await copyright.works(0);
      expect(work.originalAuthor).to.equal(author.address);
      expect(work.author).to.equal(author.address);
      expect(work.contentHash).to.equal(hash1);
      expect(work.royaltyPercent).to.equal(10n);
      expect(work.price).to.equal(price);
    });

    it("Bắn WorkRegistered với timestamp", async function () {
      await expect(register())
        .to.emit(copyright, "WorkRegistered")
        .withArgs(0n, author.address, "Test Work", hash1, (await ethers.provider.getBlock("latest"))!.timestamp + 1);
    });

    it("Chặn trùng IPFS CID", async function () {
      await register(author, uri, hash1);
      await expect(register(attacker, uri, hash2)).to.be.revertedWith(
        "Tai lieu (IPFS CID) nay da duoc dang ky tren he thong!",
      );
    });

    it("Chặn trùng nội dung SHA-256 dù CID khác", async function () {
      await register(author, "ipfs://cid1", hash1);
      await expect(register(attacker, "ipfs://cid2", hash1)).to.be.revertedWith(
        "Noi dung file (SHA-256) nay da ton tai tren he thong!",
      );
    });

    it("Từ chối SHA-256 không hợp lệ", async function () {
      await expect(
        copyright.connect(author).registerWork("Test", "Book", "Desc", uri, "abc", price, transferPrice, 10),
      ).to.be.revertedWith("Ma bam SHA-256 phai gom 64 ky tu");
    });

    it("Từ chối royalty trên 20%", async function () {
      await expect(
        copyright.connect(author).registerWork("Test", "Book", "Desc", uri, hash1, price, transferPrice, 21),
      ).to.be.revertedWith("Hoa hong toi da 20%");
    });

    it("Từ chối giá bán đứt nhỏ hơn giá thuê", async function () {
      await expect(
        copyright.connect(author).registerWork(
          "Test",
          "Book",
          "Desc",
          "ipfs://new",
          hash1,
          price,
          ethers.parseEther("0.05"),
          10,
        ),
      ).to.be.revertedWith("Gia ban dut phai >= Gia thue");
    });

    it("Từ chối tiêu đề hoặc URI rỗng", async function () {
      await expect(
        copyright.connect(author).registerWork("", "Book", "Desc", uri, hash1, price, transferPrice, 10),
      ).to.be.revertedWith("Thieu thong tin bat buoc");
      await expect(
        copyright.connect(author).registerWork("Work", "Book", "Desc", "", hash1, price, transferPrice, 10),
      ).to.be.revertedWith("Thieu thong tin bat buoc");
    });
  });

  describe("2. Thuê và quyền truy cập", function () {
    beforeEach(async function () {
      await register();
    });

    it("Thuê thành công và cấp quyền truy cập", async function () {
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
      const [hasAccess] = await copyright.checkAccess(0, customer1.address);
      expect(hasAccess).to.equal(true);
    });

    it("Bắn UsageRightsPurchased với expiry và timestamp", async function () {
      const tx = await copyright.connect(customer1).buyUsageRights(0, { value: price });
      const receipt = await tx.wait();
      const event = receipt!.logs
        .map((log: any) => { try { return copyright.interface.parseLog(log); } catch { return null; } })
        .find((parsed: any) => parsed?.name === "UsageRightsPurchased");
      expect(event.args.tokenId).to.equal(0n);
      expect(event.args.renter).to.equal(customer1.address);
      expect(event.args.price).to.equal(price);
      expect(event.args.expiry).to.be.greaterThan(0n);
      expect(event.args.timestamp).to.be.greaterThan(0n);
    });

    it("Hoàn lại tiền thừa", async function () {
      const overpay = ethers.parseEther("0.5");
      const before = await ethers.provider.getBalance(customer1.address);
      const tx = await copyright.connect(customer1).buyUsageRights(0, { value: overpay });
      const receipt = await tx.wait();
      const after = await ethers.provider.getBalance(customer1.address);
      const gas = BigInt(receipt!.gasUsed) * BigInt(receipt!.gasPrice);
      expect(before - after).to.equal(price + gas);
    });

    it("Từ chối tiền thuê không đủ", async function () {
      await expect(
        copyright.connect(customer1).buyUsageRights(0, { value: price - 1n }),
      ).to.be.revertedWith("Thieu tien");
    });

    it("Từ chối tác giả tự mua quyền thuê", async function () {
      await expect(
        copyright.connect(author).buyUsageRights(0, { value: price }),
      ).to.be.revertedWith("Tu mua");
    });

    it("Cho phép xóa sau khi hết hạn thuê", async function () {
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
      await networkHelpers.time.increase(30 * 24 * 60 * 60 + 1);
      expect((await copyright.checkAccess(0, customer1.address))[0]).to.equal(false);
      await copyright.connect(author).deleteWork(0);
      expect((await copyright.works(0)).isActive).to.equal(false);
    });

    it("Chặn tác giả xóa khi khách còn thuê hợp lệ", async function () {
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
      await expect(copyright.connect(author).deleteWork(0)).to.be.revertedWith(
        "Tac pham dang co khach thue, khong the xoa luc nay!",
      );
    });
  });

  describe("3. Bản quyền gốc và royalty", function () {
    beforeEach(async function () {
      await register();
    });

    it("Mua đứt lần đầu, đổi chủ và reset giá", async function () {
      await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      const work = await copyright.works(0);
      expect(work.author).to.equal(customer1.address);
      expect(work.originalAuthor).to.equal(author.address);
      expect(work.transferPrice).to.equal(0n);
    });

    it("Tác giả gốc không nhận royalty khi bán trực tiếp lần đầu", async function () {
      const before = await ethers.provider.getBalance(author.address);
      await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      const after = await ethers.provider.getBalance(author.address);
      // Người bán nhận giá bán trừ 2.5% phí nền tảng, không bị trừ royalty
      expect(after - before).to.equal(transferPrice - (transferPrice * 250n) / 10000n);
    });

    it("Chia 10% royalty khi tác phẩm được bán lại", async function () {
      await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      const resalePrice = ethers.parseEther("2.0");
      await copyright.connect(customer1).updateWorkPrice(0, price, resalePrice);

      const before = await ethers.provider.getBalance(author.address);
      await copyright.connect(customer2).buyFullOwnership(0, { value: resalePrice });
      const after = await ethers.provider.getBalance(author.address);
      expect(after - before).to.equal(ethers.parseEther("0.2"));
    });

    it("Bắn OwnershipTransferred khi mua đứt hoặc bán lại", async function () {
      const tx = await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      const receipt = await tx.wait();
      const event = receipt!.logs
        .map((log: any) => { try { return copyright.interface.parseLog(log); } catch { return null; } })
        .find((parsed: any) => parsed?.name === "OwnershipTransferred");
      expect(event.args.tokenId).to.equal(0n);
      expect(event.args.from).to.equal(author.address);
      expect(event.args.to).to.equal(customer1.address);
      expect(event.args.price).to.equal(transferPrice);
      expect(event.args.royaltyPaid).to.equal(0n);
      expect(event.args.timestamp).to.be.greaterThan(0n);
    });

    it("Từ chối mua đứt thiếu tiền", async function () {
      await expect(
        copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice - 1n }),
      ).to.be.revertedWith("So du khong du");
    });

    it("Từ chối tác giả tự mua bản quyền của mình", async function () {
      await expect(
        copyright.connect(author).buyFullOwnership(0, { value: transferPrice }),
      ).to.be.revertedWith("Khong the tu mua cua minh");
    });
  });

  describe("4. Chuyển nhượng, cập nhật và tạm dừng", function () {
    beforeEach(async function () {
      await register();
    });

    it("Đồng bộ tác giả khi NFT được transferFrom", async function () {
      const tx = await copyright.connect(author).transferFrom(author.address, customer2.address, 0);
      const receipt = await tx.wait();
      const event = receipt!.logs
        .map((log: any) => { try { return copyright.interface.parseLog(log); } catch { return null; } })
        .find((parsed: any) => parsed?.name === "OwnershipTransferred");
      expect(event.args.tokenId).to.equal(0n);
      expect(event.args.from).to.equal(author.address);
      expect(event.args.to).to.equal(customer2.address);

      const work = await copyright.works(0);
      expect(work.author).to.equal(customer2.address);
    });

    it("Chỉ chủ sở hữu hiện tại được cập nhật giá", async function () {
      await expect(
        copyright.connect(attacker).updateWorkPrice(0, price * 2n, transferPrice * 2n),
      ).to.be.revertedWith("Chi tac gia");
      await copyright.connect(author).updateWorkPrice(0, price * 2n, transferPrice * 2n);
      expect((await copyright.works(0)).price).to.equal(price * 2n);
    });

    it("Từ chối giá bán đứt nhỏ hơn giá thuê khi cập nhật", async function () {
      await expect(
        copyright.connect(author).updateWorkPrice(0, price, price - 1n),
      ).to.be.revertedWith("Gia ban dut phai >= Gia thue");
    });

    it("Pause chặn đăng ký, giao dịch, cắm cờ, kháng nghị và chuyển nhượng NFT", async function () {
      await copyright.connect(customer1).flagWork(0, "Nghi van sao chep");
      await copyright.connect(admin).togglePause(true);
      await expect(register()).to.be.revertedWith("He thong dang tam dung");
      await expect(
        copyright.connect(customer1).buyUsageRights(0, { value: price }),
      ).to.be.revertedWith("He thong dang tam dung");
      await expect(
        copyright.connect(customer2).flagWork(0, "Bao cao khac"),
      ).to.be.revertedWith("He thong dang tam dung");
      await expect(
        copyright.connect(author).submitAppeal(0, "Toi la tac gia goc"),
      ).to.be.revertedWith("He thong dang tam dung");
      await expect(
        copyright.connect(author).transferFrom(author.address, customer2.address, 0),
      ).to.be.revertedWith("He thong dang tam dung");
      await copyright.connect(admin).togglePause(false);
      await copyright.connect(admin).resolveDispute(0, true);
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
    });

    it("Chỉ admin được dùng quyền quản trị", async function () {
      await expect(copyright.connect(attacker).togglePause(true)).to.be.revertedWith("Chi Admin");
      await expect(copyright.connect(attacker).adminForceDelete(0)).to.be.revertedWith("Chi Admin");
      await expect(copyright.connect(attacker).resolveDispute(0, true)).to.be.revertedWith("Chi Admin");
    });
  });

  describe("5. Tố cáo, kháng nghị và admin", function () {
    beforeEach(async function () {
      await register();
    });

    it("Yêu cầu nhập nội dung khi cắm cờ và lưu danh sách lý do", async function () {
      await expect(copyright.connect(customer1).flagWork(0, "")).to.be.revertedWith(
        "Vui long nhap noi dung cam co",
      );
      await expect(copyright.connect(customer1).flagWork(0, "Vi pham ban quyen hinh anh"))
        .to.emit(copyright, "WorkFlagged");
      const flags = await copyright.getWorkFlags(0);
      expect(flags).to.have.length(1);
      expect(flags[0].reporter).to.equal(customer1.address);
      expect(flags[0].reason).to.equal("Vi pham ban quyen hinh anh");
      expect(flags[0].round).to.equal(0n);
    });

    it("Khóa tác phẩm sau 3 cờ", async function () {
      await copyright.connect(customer1).flagWork(0, "Ly do 1");
      await copyright.connect(customer2).flagWork(0, "Ly do 2");
      await copyright.connect(attacker).flagWork(0, "Ly do 3");
      expect((await copyright.works(0)).isActive).to.equal(false);
    });

    it("Chặn tác giả tự tố cáo", async function () {
      await expect(copyright.connect(author).flagWork(0, "Tu report")).to.be.revertedWith(
        "Khong the tu report chinh minh",
      );
    });

    it("Chặn cùng một địa chỉ flag hai lần", async function () {
      await copyright.connect(customer1).flagWork(0, "Ly do 1");
      await expect(copyright.connect(customer1).flagWork(0, "Ly do 2")).to.be.revertedWith("Da report");
    });

    it("Chủ bản quyền có thể kháng nghị và Admin đồng ý bỏ cắm cờ", async function () {
      await copyright.connect(customer1).flagWork(0, "Nghi dao nhai");
      await copyright.connect(customer2).flagWork(0, "Trung lap");
      await copyright.connect(attacker).flagWork(0, "Sao chep");
      expect((await copyright.works(0)).isActive).to.equal(false);

      await expect(
        copyright.connect(customer1).submitAppeal(0, "Khong phai chu"),
      ).to.be.revertedWith("Chi chu so huu moi co quyen khang nghi");
      await expect(copyright.connect(author).submitAppeal(0, "")).to.be.revertedWith(
        "Vui long nhap ly do khang nghi",
      );

      await expect(copyright.connect(author).submitAppeal(0, "Day la tac pham goc cua toi, co file raw"))
        .to.emit(copyright, "AppealSubmitted");

      let work = await copyright.works(0);
      expect(work.appealStatus).to.equal(1n); // Pending
      expect(work.appealReason).to.equal("Day la tac pham goc cua toi, co file raw");

      await expect(copyright.connect(admin).resolveDispute(0, true))
        .to.emit(copyright, "DisputeResolved");

      work = await copyright.works(0);
      expect(work.isActive).to.equal(true);
      expect(work.flagCount).to.equal(0n);
      expect(work.flagRound).to.equal(1n);
      expect(work.appealStatus).to.equal(2n); // Approved

      // Sau khi gỡ cờ ở vòng mới, người dùng có thể flag lại nếu có vi phạm mới
      await copyright.connect(customer1).flagWork(0, "Vi pham moi o vong 2");
      expect((await copyright.works(0)).flagCount).to.equal(1n);
      expect((await copyright.works(0)).appealStatus).to.equal(0n); // Reset về None cho vòng mới
    });

    it("Admin xác nhận hủy kháng nghị sẽ khóa tác phẩm và chặn kháng nghị lại", async function () {
      await copyright.connect(customer1).flagWork(0, "Sao chep tac pham");
      await copyright.connect(author).submitAppeal(0, "Khang nghi thu");

      await expect(copyright.connect(admin).resolveDispute(0, false))
        .to.emit(copyright, "DisputeResolved");

      const work = await copyright.works(0);
      expect(work.isActive).to.equal(false);
      expect(work.appealStatus).to.equal(3n); // Rejected

      await expect(
        copyright.connect(author).submitAppeal(0, "Xin khang nghi lai"),
      ).to.be.revertedWith("Khang nghi da bi Admin huy");
    });

    it("Admin khôi phục tác phẩm từng bị hủy kháng nghị thì trạng thái kháng nghị được xóa", async function () {
      await copyright.connect(customer1).flagWork(0, "Sao chep");
      await copyright.connect(author).submitAppeal(0, "Khang nghi");
      await copyright.connect(admin).resolveDispute(0, false);
      expect((await copyright.works(0)).appealStatus).to.equal(3n); // Rejected

      await copyright.connect(admin).resolveDispute(0, true);
      const work = await copyright.works(0);
      expect(work.isActive).to.equal(true);
      expect(work.flagCount).to.equal(0n);
      expect(work.appealStatus).to.equal(0n); // Không còn kẹt ở "Bị hủy"
    });

    it("Admin có thể force delete và resolve dispute", async function () {
      await copyright.connect(admin).adminForceDelete(0);
      expect((await copyright.works(0)).isActive).to.equal(false);
      await copyright.connect(admin).resolveDispute(0, true);
      expect((await copyright.works(0)).isActive).to.equal(true);
    });
  });

  describe("7. Phí nền tảng và quỹ", function () {
    beforeEach(async function () {
      await register();
    });

    it("Thu 2.5% phí khi thuê, tác giả nhận phần còn lại", async function () {
      const fee = (price * 250n) / 10000n;
      await expect(
        copyright.connect(customer1).buyUsageRights(0, { value: price }),
      ).to.changeEtherBalances(ethers, [customer1, author, copyright], [-price, price - fee, fee]);
      const stats = await copyright.getPlatformStats();
      expect(stats.treasury).to.equal(fee);
      expect(stats.rentals).to.equal(1n);
      expect(stats.volume).to.equal(price);
    });

    it("Bán lại: chia đúng phí nền tảng, royalty và tiền người bán", async function () {
      await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      const resale = ethers.parseEther("2.0");
      await copyright.connect(customer1).updateWorkPrice(0, price, resale);
      const fee = (resale * 250n) / 10000n;
      const royalty = (resale * 10n) / 100n;
      await expect(
        copyright.connect(customer2).buyFullOwnership(0, { value: resale }),
      ).to.changeEtherBalances(
        ethers,
        [customer2, customer1, author, copyright],
        [-resale, resale - fee - royalty, royalty, fee],
      );
    });

    it("Admin đổi phí (tối đa 10%) và rút quỹ", async function () {
      await expect(copyright.connect(attacker).setPlatformFee(100)).to.be.revertedWith("Chi Admin");
      await expect(copyright.connect(admin).setPlatformFee(1001)).to.be.revertedWith("Phi nen tang toi da 10%");
      await copyright.connect(admin).setPlatformFee(500);
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
      const fee = (price * 500n) / 10000n;

      await expect(
        copyright.connect(attacker).withdrawTreasury(attacker.address, fee),
      ).to.be.revertedWith("Chi Admin");
      await expect(
        copyright.connect(admin).withdrawTreasury(admin.address, fee + 1n),
      ).to.be.revertedWith("So du quy khong du");
      await expect(
        copyright.connect(admin).withdrawTreasury(customer2.address, fee),
      ).to.changeEtherBalances(ethers, [copyright, customer2], [-fee, fee]);
      expect((await copyright.getPlatformStats()).treasury).to.equal(0n);
    });

    it("Phí 0% thì tác giả nhận đủ", async function () {
      await copyright.connect(admin).setPlatformFee(0);
      await expect(
        copyright.connect(customer1).buyUsageRights(0, { value: price }),
      ).to.changeEtherBalance(ethers, author, price);
    });
  });

  describe("8. Thuê nhiều kỳ và chiết khấu", function () {
    beforeEach(async function () {
      await register();
    });

    it("Báo giá đúng chiết khấu 0/5/10/15%", async function () {
      expect(await copyright.quoteLease(0, 1)).to.equal(price);
      expect(await copyright.quoteLease(0, 3)).to.equal((price * 3n * 95n) / 100n);
      expect(await copyright.quoteLease(0, 6)).to.equal((price * 6n * 90n) / 100n);
      expect(await copyright.quoteLease(0, 12)).to.equal((price * 12n * 85n) / 100n);
    });

    it("Thuê 6 tháng cấp quyền 180 ngày và cộng dồn khi gia hạn", async function () {
      const quote = await copyright.quoteLease(0, 6);
      await copyright.connect(customer1).rentWork(0, 6, { value: quote });
      const now = BigInt(await networkHelpers.time.latest());
      let [, expiry] = await copyright.checkAccess(0, customer1.address);
      expect(expiry).to.equal(now + 180n * 86400n);

      await copyright.connect(customer1).rentWork(0, 1, { value: price });
      [, expiry] = await copyright.checkAccess(0, customer1.address);
      expect(expiry).to.equal(now + 210n * 86400n);
    });

    it("Từ chối kỳ hạn ngoài 1-12 tháng hoặc thiếu tiền", async function () {
      await expect(copyright.connect(customer1).rentWork(0, 0, { value: price })).to.be.revertedWith(
        "Ky han thue tu 1 den 12 thang",
      );
      await expect(copyright.connect(customer1).rentWork(0, 13, { value: price * 13n })).to.be.revertedWith(
        "Ky han thue tu 1 den 12 thang",
      );
      await expect(copyright.connect(customer1).rentWork(0, 3, { value: price })).to.be.revertedWith("Thieu tien");
    });
  });

  describe("9. Trả giá ký quỹ", function () {
    const bid = 500000000000000000n; // 0.5 ETH

    beforeEach(async function () {
      await register();
    });

    it("Ký quỹ lời trả giá, nâng giá và liệt kê", async function () {
      await expect(copyright.connect(customer1).makeOffer(0, { value: bid }))
        .to.changeEtherBalances(ethers, [customer1, copyright], [-bid, bid]);
      await copyright.connect(customer1).makeOffer(0, { value: bid });
      await copyright.connect(customer2).makeOffer(0, { value: bid });

      const offers = await copyright.getOffers(0);
      expect(offers).to.have.length(2);
      expect(offers[0].bidder).to.equal(customer1.address);
      expect(offers[0].amount).to.equal(bid * 2n);
      expect((await copyright.getAllWorkStats())[0].offerCount).to.equal(2n);
    });

    it("Chặn chủ sở hữu tự trả giá và giá bằng 0", async function () {
      await expect(copyright.connect(author).makeOffer(0, { value: bid })).to.be.revertedWith(
        "Khong the tu mua cua minh",
      );
      await expect(copyright.connect(customer1).makeOffer(0, { value: 0 })).to.be.revertedWith(
        "Gia tra phai lon hon 0",
      );
    });

    it("Rút lời trả giá nhận lại đủ tiền, kể cả khi hệ thống tạm dừng", async function () {
      await copyright.connect(customer1).makeOffer(0, { value: bid });
      await copyright.connect(admin).togglePause(true);
      await expect(copyright.connect(customer1).cancelOffer(0))
        .to.changeEtherBalances(ethers, [copyright, customer1], [-bid, bid]);
      await expect(copyright.connect(customer1).cancelOffer(0)).to.be.revertedWith("Khong co loi tra gia");
    });

    it("Chủ sở hữu từ chối sẽ hoàn tiền cho người trả giá", async function () {
      await copyright.connect(customer1).makeOffer(0, { value: bid });
      await expect(copyright.connect(attacker).rejectOffer(0, customer1.address)).to.be.revertedWith("Chi tac gia");
      await expect(copyright.connect(author).rejectOffer(0, customer1.address))
        .to.changeEtherBalance(ethers, customer1, bid);
      expect(await copyright.getOffers(0)).to.have.length(0);
    });

    it("Chấp nhận lời trả giá: đổi chủ, chia tiền, giữ nguyên ký quỹ của người khác", async function () {
      await copyright.connect(customer1).makeOffer(0, { value: bid });
      await copyright.connect(customer2).makeOffer(0, { value: bid / 2n });
      await expect(copyright.connect(attacker).acceptOffer(0, customer1.address)).to.be.revertedWith("Chi tac gia");

      const fee = (bid * 250n) / 10000n;
      await expect(copyright.connect(author).acceptOffer(0, customer1.address))
        .to.changeEtherBalances(ethers, [author, copyright], [bid - fee, -(bid - fee)]);

      expect(await copyright.ownerOf(0)).to.equal(customer1.address);
      expect((await copyright.works(0)).author).to.equal(customer1.address);

      const offers = await copyright.getOffers(0);
      expect(offers).to.have.length(1);
      expect(offers[0].bidder).to.equal(customer2.address);
      await expect(copyright.connect(customer2).cancelOffer(0))
        .to.changeEtherBalance(ethers, customer2, bid / 2n);
      expect(await ethers.provider.getBalance(await copyright.getAddress())).to.equal(fee);
    });

    it("Chủ sở hữu mới không thể tự chấp nhận lời trả giá cũ của chính mình", async function () {
      await copyright.connect(customer1).makeOffer(0, { value: bid });
      await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      await expect(copyright.connect(customer1).acceptOffer(0, customer1.address)).to.be.revertedWith(
        "Khong the tu mua cua minh",
      );
      // Tiền ký quỹ cũ vẫn rút lại được đầy đủ
      await expect(copyright.connect(customer1).cancelOffer(0)).to.changeEtherBalance(ethers, customer1, bid);
    });

    it("Không thể chấp nhận trả giá khi tác phẩm đang bị cắm cờ", async function () {
      await copyright.connect(customer1).makeOffer(0, { value: bid });
      await copyright.connect(customer2).flagWork(0, "Nghi van");
      await expect(copyright.connect(author).acceptOffer(0, customer1.address)).to.be.revertedWith(
        "Tac pham dang bi bao cao vi pham, tam ngung giao dich!",
      );
    });
  });

  describe("10. Đánh giá", function () {
    beforeEach(async function () {
      await register();
    });

    it("Chỉ khách đã thuê hoặc mua mới được đánh giá, mỗi ví một lần", async function () {
      await expect(copyright.connect(customer1).submitReview(0, 5, "Hay")).to.be.revertedWith(
        "Chi khach da thue hoac mua moi duoc danh gia",
      );
      await expect(copyright.connect(author).submitReview(0, 5, "Tu khen")).to.be.revertedWith(
        "Tac gia khong the tu danh gia",
      );
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
      await expect(copyright.connect(customer1).submitReview(0, 6, "")).to.be.revertedWith(
        "Diem danh gia tu 1 den 5",
      );
      await expect(copyright.connect(customer1).submitReview(0, 4, "Noi dung tot"))
        .to.emit(copyright, "ReviewSubmitted");
      await expect(copyright.connect(customer1).submitReview(0, 5, "Lan 2")).to.be.revertedWith(
        "Ban da danh gia tac pham nay",
      );

      await copyright.connect(customer2).buyFullOwnership(0, { value: transferPrice });
      await copyright.connect(customer2).submitReview(0, 2, "");

      const reviews = await copyright.getReviews(0);
      expect(reviews).to.have.length(2);
      expect(reviews[0].rating).to.equal(4n);
      const stats = (await copyright.getAllWorkStats())[0];
      expect(stats.ratingSum).to.equal(6n);
      expect(stats.ratingCount).to.equal(2n);
    });
  });

  describe("11. Quản lý tác phẩm nâng cao", function () {
    beforeEach(async function () {
      await register();
    });

    it("Chủ sở hữu sửa thông tin tác phẩm", async function () {
      await expect(
        copyright.connect(attacker).updateWorkInfo(0, "Hack", "Book", "x"),
      ).to.be.revertedWith("Chi tac gia");
      await expect(copyright.connect(author).updateWorkInfo(0, "", "Book", "x")).to.be.revertedWith(
        "Thieu thong tin bat buoc",
      );
      await expect(copyright.connect(author).updateWorkInfo(0, "Ten moi", "Music", "Mo ta moi"))
        .to.emit(copyright, "WorkInfoUpdated");
      const work = await copyright.works(0);
      expect(work.title).to.equal("Ten moi");
      expect(work.category).to.equal("Music");
      expect(work.description).to.equal("Mo ta moi");
    });

    it("Tự gỡ rồi mở bán lại; không mở lại được khi bị Admin khóa", async function () {
      await copyright.connect(author).deleteWork(0);
      expect((await copyright.getAllWorkStats())[0].removedByOwner).to.equal(true);
      await expect(copyright.connect(attacker).relistWork(0)).to.be.revertedWith("Chi tac gia");
      await copyright.connect(author).relistWork(0);
      expect((await copyright.works(0)).isActive).to.equal(true);

      await copyright.connect(admin).adminForceDelete(0);
      await expect(copyright.connect(author).relistWork(0)).to.be.revertedWith("Khong the mo ban lai");
    });

    it("Cập nhật giá phát sự kiện PriceUpdated", async function () {
      await expect(copyright.connect(author).updateWorkPrice(0, price * 2n, 0)).to.emit(copyright, "PriceUpdated");
    });

    it("Từ chối mã băm chữ hoa hoặc ký tự ngoài hex", async function () {
      await expect(
        copyright.connect(author).registerWork("T", "Book", "D", "ipfs://upper", hash2.toUpperCase(), price, 0, 10),
      ).to.be.revertedWith("Ma bam SHA-256 phai la hex chu thuong");
      await expect(
        copyright.connect(author).registerWork("T", "Book", "D", "ipfs://bad", "z".repeat(64), price, 0, 10),
      ).to.be.revertedWith("Ma bam SHA-256 phai la hex chu thuong");
    });

    it("Tra cứu bản quyền theo mã băm", async function () {
      const [found, tokenId] = await copyright.verifyByHash(hash1);
      expect(found).to.equal(true);
      expect(tokenId).to.equal(0n);
      expect((await copyright.verifyByHash(hash2))[0]).to.equal(false);
    });

    it("Hỗ trợ chuẩn hoa hồng ERC-2981", async function () {
      expect(await copyright.supportsInterface("0x2a55205a")).to.equal(true);
      expect(await copyright.supportsInterface("0x80ac58cd")).to.equal(true);
      const [receiver, amount] = await copyright.royaltyInfo(0, ethers.parseEther("1"));
      expect(receiver).to.equal(author.address);
      expect(amount).to.equal(ethers.parseEther("0.1"));
    });

    it("Không cho chuyển NFT trực tiếp khi đang bị cắm cờ", async function () {
      await copyright.connect(customer1).flagWork(0, "Nghi van");
      await expect(
        copyright.connect(author).transferFrom(author.address, customer2.address, 0),
      ).to.be.revertedWith("Tac pham dang bi cam co");
    });

    it("getUserStates gộp trạng thái của một ví", async function () {
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
      await copyright.connect(customer1).flagWork(0, "Thu");
      await copyright.connect(admin).resolveDispute(0, true);
      await copyright.connect(customer1).makeOffer(0, { value: 7n });
      await copyright.connect(customer1).submitReview(0, 5, "");
      const [state] = await copyright.getUserStates(customer1.address);
      expect(state.hasAccess).to.equal(true);
      expect(state.expiry).to.be.greaterThan(0n);
      expect(state.hasFlagged).to.equal(false); // vòng cờ mới
      expect(state.hasReviewed).to.equal(true);
      expect(state.offerAmount).to.equal(7n);
    });
  });

  describe("12. Khóa tài khoản và chuyển quyền Admin", function () {
    beforeEach(async function () {
      await register();
    });

    it("Ví bị khóa không thể đăng ký, thuê, mua, trả giá, cắm cờ", async function () {
      await expect(copyright.connect(attacker).setBanned(customer1.address, true)).to.be.revertedWith("Chi Admin");
      await expect(copyright.connect(admin).setBanned(admin.address, true)).to.be.revertedWith(
        "Khong the khoa Admin",
      );
      await copyright.connect(admin).setBanned(customer1.address, true);

      await expect(register(customer1, "ipfs://x", hash2)).to.be.revertedWith("Tai khoan da bi khoa");
      await expect(
        copyright.connect(customer1).buyUsageRights(0, { value: price }),
      ).to.be.revertedWith("Tai khoan da bi khoa");
      await expect(
        copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice }),
      ).to.be.revertedWith("Tai khoan da bi khoa");
      await expect(copyright.connect(customer1).makeOffer(0, { value: 1n })).to.be.revertedWith(
        "Tai khoan da bi khoa",
      );
      await expect(copyright.connect(customer1).flagWork(0, "x")).to.be.revertedWith("Tai khoan da bi khoa");

      await copyright.connect(admin).setBanned(customer1.address, false);
      await copyright.connect(customer1).buyUsageRights(0, { value: price });
    });

    it("Không thể chấp nhận lời trả giá của ví đã bị khóa, nhưng ví đó vẫn rút được ký quỹ", async function () {
      await copyright.connect(customer1).makeOffer(0, { value: 100n });
      await copyright.connect(admin).setBanned(customer1.address, true);
      await expect(copyright.connect(author).acceptOffer(0, customer1.address)).to.be.revertedWith(
        "Tai khoan da bi khoa",
      );
      await expect(copyright.connect(customer1).cancelOffer(0)).to.changeEtherBalance(ethers, customer1, 100n);
    });

    it("Chuyển quyền Admin theo 2 bước", async function () {
      await expect(copyright.connect(attacker).transferAdmin(attacker.address)).to.be.revertedWith("Chi Admin");
      await copyright.connect(admin).transferAdmin(customer1.address);
      expect(await copyright.admin()).to.equal(admin.address);
      await expect(copyright.connect(attacker).acceptAdmin()).to.be.revertedWith("Khong phai Admin duoc de cu");
      await copyright.connect(customer1).acceptAdmin();
      expect(await copyright.admin()).to.equal(customer1.address);
      await expect(copyright.connect(admin).togglePause(true)).to.be.revertedWith("Chi Admin");
      await copyright.connect(customer1).togglePause(true);
    });

    it("Admin không thể khóa tác phẩm không tồn tại", async function () {
      await expect(copyright.connect(admin).adminForceDelete(99)).to.be.revertedWith("Tac pham khong ton tai");
    });
  });

  describe("13. Ủng hộ tác giả và chuyển NFT trực tiếp", function () {
    beforeEach(async function () {
      await register();
    });

    it("Tip chuyển đủ 100% cho tác giả gốc, không thu phí", async function () {
      const tip = ethers.parseEther("0.05");
      await expect(copyright.connect(customer1).tipAuthor(0, { value: tip }))
        .to.changeEtherBalances(ethers, [customer1, author, copyright], [-tip, tip, 0n]);
      await expect(copyright.connect(customer1).tipAuthor(0, { value: tip }))
        .to.emit(copyright, "AuthorTipped");
    });

    it("Tip vẫn về tác giả gốc sau khi tác phẩm đã đổi chủ", async function () {
      await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      await expect(copyright.connect(customer2).tipAuthor(0, { value: 10n }))
        .to.changeEtherBalances(ethers, [author, customer1], [10n, 0n]);
    });

    it("Từ chối tip bằng 0, tự tip, tác phẩm không tồn tại hoặc khi tạm dừng", async function () {
      await expect(copyright.connect(customer1).tipAuthor(0, { value: 0 })).to.be.revertedWith(
        "So tien ung ho phai lon hon 0",
      );
      await expect(copyright.connect(author).tipAuthor(0, { value: 1n })).to.be.revertedWith(
        "Khong the tu ung ho chinh minh",
      );
      await expect(copyright.connect(customer1).tipAuthor(9, { value: 1n })).to.be.revertedWith(
        "Tac pham khong ton tai",
      );
      await copyright.connect(admin).togglePause(true);
      await expect(copyright.connect(customer1).tipAuthor(0, { value: 1n })).to.be.revertedWith(
        "He thong dang tam dung",
      );
    });

    it("Chuyển NFT trực tiếp sẽ hủy giá bán đứt cũ để chủ mới không bị mua mất ngoài ý muốn", async function () {
      await copyright.connect(author).transferFrom(author.address, customer1.address, 0);
      expect((await copyright.works(0)).transferPrice).to.equal(0n);
      await expect(
        copyright.connect(customer2).buyFullOwnership(0, { value: transferPrice }),
      ).to.be.revertedWith("Tac gia khong ban dut");
    });

    it("Người bán bị khóa 7 ngày không thể thuê/mua lại chính tác phẩm đó", async function () {
      await copyright.connect(customer1).buyFullOwnership(0, { value: transferPrice });
      await copyright.connect(customer1).updateWorkPrice(0, price, transferPrice);
      const locked = "Tai khoan cua ban dang bi khoa 7 ngay sau khi chuyen nhuong tac pham nay!";
      await expect(copyright.connect(author).buyUsageRights(0, { value: price })).to.be.revertedWith(locked);
      await expect(
        copyright.connect(author).buyFullOwnership(0, { value: transferPrice }),
      ).to.be.revertedWith(locked);
      await networkHelpers.time.increase(7 * 24 * 60 * 60 + 1);
      await copyright.connect(author).buyUsageRights(0, { value: price });
    });
  });

  describe("6. Dữ liệu tổng hợp", function () {
    it("getAllWorks trả đủ metadata mới", async function () {
      await register();
      await copyright.connect(customer1).flagWork(0, "Bao cao thu");
      await copyright.connect(author).submitAppeal(0, "Ly do khang nghi");
      const works = await copyright.getAllWorks();
      expect(works).to.have.length(1);
      expect(works[0].originalAuthor).to.equal(author.address);
      expect(works[0].author).to.equal(author.address);
      expect(works[0].contentHash).to.equal(hash1);
      expect(works[0].royaltyPercent).to.equal(10n);
      expect(works[0].createdAt).to.be.greaterThan(0n);
      expect(works[0].flagRound).to.equal(0n);
      expect(works[0].appealStatus).to.equal(1n);
      expect(works[0].appealReason).to.equal("Ly do khang nghi");
      expect(works[0].appealedAt).to.be.greaterThan(0n);
    });
  });
});
