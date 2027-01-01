// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import { Test } from "forge-std/Test.sol";
import { CopyrightManager } from "./CopyrightManager.sol";

/// @notice Kiểm thử đơn vị + fuzz bằng Solidity cho các phép tính tiền của CopyrightManager.
contract CopyrightManagerTest is Test {
    CopyrightManager cm;
    address author = address(0xA11CE);
    address renter = address(0xB0B);
    address buyer = address(0xCAFE);

    string constant HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    function setUp() public {
        cm = new CopyrightManager();
        vm.deal(renter, 1_000_000 ether);
        vm.deal(buyer, 1_000_000 ether);
    }

    function _register(uint256 price, uint256 transferPrice, uint256 royalty) internal returns (uint256) {
        vm.prank(author);
        return cm.registerWork("Tac pham", "Sach", "Mo ta", "ipfs://cid", HASH, price, transferPrice, royalty);
    }

    function test_AdminLaNguoiTrienKhai() public view {
        assertEq(cm.admin(), address(this));
        assertEq(cm.platformFeeBps(), 250);
    }

    function test_ChietKhauTheoKyHan() public {
        uint256 id = _register(1 ether, 0, 10);
        assertEq(cm.quoteLease(id, 1), 1 ether);
        assertEq(cm.quoteLease(id, 3), 2.85 ether);
        assertEq(cm.quoteLease(id, 6), 5.4 ether);
        assertEq(cm.quoteLease(id, 12), 10.2 ether);
    }

    /// Thuê: tiền người thuê trả = tiền tác giả nhận + phí vào quỹ, không thất thoát wei nào.
    function testFuzz_ThueBaoToanTien(uint96 price, uint8 monthsSeed, uint16 feeSeed) public {
        uint256 months = bound(monthsSeed, 1, 12);
        uint256 feeBps = bound(feeSeed, 0, 1000);
        price = uint96(bound(price, 1, 1000 ether));
        cm.setPlatformFee(feeBps);
        uint256 id = _register(price, 0, 10);

        uint256 quote = cm.quoteLease(id, months);
        uint256 authorBefore = author.balance;
        uint256 renterBefore = renter.balance;

        vm.prank(renter);
        cm.rentWork{ value: quote + 1 ether }(id, months); // gửi dư để kiểm tra hoàn tiền

        uint256 fee = (quote * feeBps) / 10000;
        assertEq(renterBefore - renter.balance, quote, "nguoi thue chi tra dung bao gia");
        assertEq(author.balance - authorBefore, quote - fee, "tac gia nhan phan con lai");
        assertEq(address(cm).balance, fee, "hop dong chi giu phi");

        (bool hasAccess, uint256 expiry) = cm.checkAccess(id, renter);
        assertTrue(hasAccess);
        assertEq(expiry, block.timestamp + months * 30 days);
    }

    /// Bán lại: giá bán = phí + hoa hồng tác giả gốc + tiền người bán.
    function testFuzz_BanLaiChiaTienDung(uint96 resale, uint8 royaltySeed, uint16 feeSeed) public {
        uint256 royalty = bound(royaltySeed, 0, 20);
        uint256 feeBps = bound(feeSeed, 0, 1000);
        resale = uint96(bound(resale, 1 ether, 1000 ether));
        cm.setPlatformFee(feeBps);
        uint256 id = _register(0.1 ether, 1 ether, royalty);

        vm.prank(buyer);
        cm.buyFullOwnership{ value: 1 ether }(id);
        vm.prank(buyer);
        cm.updateWorkPrice(id, 0.1 ether, resale);

        uint256 treasuryBefore = address(cm).balance;
        uint256 authorBefore = author.balance;
        uint256 sellerBefore = buyer.balance;

        vm.prank(renter);
        cm.buyFullOwnership{ value: resale }(id);

        uint256 fee = (uint256(resale) * feeBps) / 10000;
        uint256 royaltyPaid = (uint256(resale) * royalty) / 100;
        assertEq(address(cm).balance - treasuryBefore, fee);
        assertEq(author.balance - authorBefore, royaltyPaid);
        assertEq(buyer.balance - sellerBefore, resale - fee - royaltyPaid);
        assertEq(cm.ownerOf(id), renter);
    }

    /// Ký quỹ trả giá luôn rút lại được đúng số tiền đã gửi.
    function testFuzz_KyQuyHoanDu(uint96 amount) public {
        amount = uint96(bound(amount, 1, 1000 ether));
        uint256 id = _register(0.1 ether, 0, 10);
        uint256 before = buyer.balance;

        vm.startPrank(buyer);
        cm.makeOffer{ value: amount }(id);
        assertEq(address(cm).balance, amount);
        cm.cancelOffer(id);
        vm.stopPrank();

        assertEq(buyer.balance, before);
        assertEq(address(cm).balance, 0);
    }

    function test_HetHanThiMatQuyenTruyCap() public {
        uint256 id = _register(1 ether, 0, 10);
        vm.prank(renter);
        cm.rentWork{ value: 1 ether }(id, 1);
        vm.warp(block.timestamp + 30 days + 1);
        (bool hasAccess, ) = cm.checkAccess(id, renter);
        assertFalse(hasAccess);
    }

    function test_KhongPhaiAdminKhongRutDuocQuy() public {
        vm.prank(renter);
        vm.expectRevert(bytes("Chi Admin"));
        cm.withdrawTreasury(payable(renter), 1);
    }
}
