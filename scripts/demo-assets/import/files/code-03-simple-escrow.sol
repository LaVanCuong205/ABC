// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title SimpleEscrow - ký quỹ cho một giao dịch giữa người mua và người bán
contract SimpleEscrow {
    address public immutable buyer;
    address payable public immutable seller;
    uint256 public immutable deadline;
    bool public settled;

    event Confirmed(uint256 amount);
    event Refunded(uint256 amount);

    constructor(address payable seller_, uint256 holdSeconds) payable {
        require(msg.value > 0 && seller_ != address(0), "Tham so sai");
        buyer = msg.sender;
        seller = seller_;
        deadline = block.timestamp + holdSeconds;
    }

    /// @notice Người mua xác nhận đã nhận hàng, tiền về người bán.
    function confirm() external {
        require(msg.sender == buyer && !settled, "Khong hop le");
        settled = true;
        uint256 amount = address(this).balance;
        (bool ok, ) = seller.call{value: amount}("");
        require(ok, "Chuyen tien that bai");
        emit Confirmed(amount);
    }

    /// @notice Quá hạn mà người mua chưa xác nhận thì người mua lấy lại tiền.
    function refund() external {
        require(msg.sender == buyer && !settled && block.timestamp > deadline, "Chua the hoan tien");
        settled = true;
        uint256 amount = address(this).balance;
        (bool ok, ) = payable(buyer).call{value: amount}("");
        require(ok, "Hoan tien that bai");
        emit Refunded(amount);
    }
}
