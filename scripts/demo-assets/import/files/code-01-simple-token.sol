// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title SimpleToken - token ERC-20 có giới hạn tổng cung
contract SimpleToken is ERC20, Ownable {
    uint256 public immutable cap;

    error CapExceeded(uint256 requested, uint256 available);

    constructor(string memory name_, string memory symbol_, uint256 cap_) ERC20(name_, symbol_) Ownable(msg.sender) {
        cap = cap_;
    }

    /// @notice Chủ sở hữu đúc thêm token, không vượt quá `cap`.
    function mint(address to, uint256 amount) external onlyOwner {
        uint256 available = cap - totalSupply();
        if (amount > available) revert CapExceeded(amount, available);
        _mint(to, amount);
    }

    /// @notice Người giữ token tự đốt token của mình.
    function burn(uint256 amount) external {
        _burn(msg.sender, amount);
    }
}
