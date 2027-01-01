// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title LinearVesting - mở khóa token tuyến tính sau giai đoạn chờ
contract LinearVesting {
    IERC20 public immutable token;
    address public immutable beneficiary;
    uint64 public immutable start;
    uint64 public immutable cliff;
    uint64 public immutable duration;
    uint256 public released;

    event Released(uint256 amount);

    constructor(IERC20 token_, address beneficiary_, uint64 cliffSeconds, uint64 durationSeconds) {
        require(beneficiary_ != address(0) && durationSeconds >= cliffSeconds && durationSeconds > 0, "Tham so sai");
        token = token_;
        beneficiary = beneficiary_;
        start = uint64(block.timestamp);
        cliff = start + cliffSeconds;
        duration = durationSeconds;
    }

    /// @notice Tổng số token đã được mở khóa tính tới hiện tại.
    function vested() public view returns (uint256) {
        uint256 total = token.balanceOf(address(this)) + released;
        if (block.timestamp < cliff) return 0;
        if (block.timestamp >= start + duration) return total;
        return (total * (block.timestamp - start)) / duration;
    }

    function release() external {
        uint256 amount = vested() - released;
        require(amount > 0, "Chua co token de nhan");
        released += amount;
        require(token.transfer(beneficiary, amount), "Chuyen token that bai");
        emit Released(amount);
    }
}
