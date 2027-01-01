// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title MarketplaceStarter
 * @notice Sàn mua bán NFT tối giản: niêm yết giá cố định, mua ngay, thu phí nền tảng.
 *         NFT vẫn nằm trong ví người bán cho tới khi có người mua (không ký gửi),
 *         tiền bán được ghi nợ và người bán tự rút (pull payment).
 */
contract MarketplaceStarter is ReentrancyGuard {
    struct Listing {
        address seller;
        uint256 price;
    }

    uint256 public constant MAX_FEE_BPS = 1000; // 10%

    address public owner;
    uint256 public feeBps;

    /// @dev nft => tokenId => thông tin niêm yết
    mapping(address => mapping(uint256 => Listing)) public listings;
    /// @dev số ETH mỗi địa chỉ được rút
    mapping(address => uint256) public pendingWithdrawals;

    event Listed(address indexed nft, uint256 indexed tokenId, address indexed seller, uint256 price);
    event Cancelled(address indexed nft, uint256 indexed tokenId);
    event Sold(address indexed nft, uint256 indexed tokenId, address indexed buyer, uint256 price, uint256 fee);
    event Withdrawn(address indexed account, uint256 amount);
    event FeeUpdated(uint256 feeBps);

    error NotOwner();
    error NotTokenOwner();
    error NotApproved();
    error NotListed();
    error InvalidPrice();
    error WrongPayment(uint256 expected, uint256 received);
    error NothingToWithdraw();
    error TransferFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor(uint256 initialFeeBps) {
        if (initialFeeBps > MAX_FEE_BPS) revert InvalidPrice();
        owner = msg.sender;
        feeBps = initialFeeBps;
    }

    // ------------------------------------------------------------------ niêm yết

    /// @notice Niêm yết một NFT với giá cố định. Người bán phải cấp quyền cho sàn trước.
    function list(address nft, uint256 tokenId, uint256 price) external {
        if (price == 0) revert InvalidPrice();
        IERC721 token = IERC721(nft);
        if (token.ownerOf(tokenId) != msg.sender) revert NotTokenOwner();
        if (token.getApproved(tokenId) != address(this) && !token.isApprovedForAll(msg.sender, address(this))) {
            revert NotApproved();
        }

        listings[nft][tokenId] = Listing({seller: msg.sender, price: price});
        emit Listed(nft, tokenId, msg.sender, price);
    }

    /// @notice Gỡ niêm yết. Chỉ người đã niêm yết mới gỡ được.
    function cancel(address nft, uint256 tokenId) external {
        Listing memory item = listings[nft][tokenId];
        if (item.seller == address(0)) revert NotListed();
        if (item.seller != msg.sender) revert NotTokenOwner();

        delete listings[nft][tokenId];
        emit Cancelled(nft, tokenId);
    }

    // -------------------------------------------------------------------- mua

    /// @notice Mua ngay một NFT đang niêm yết, phải gửi đúng số ETH bằng giá.
    function buy(address nft, uint256 tokenId) external payable nonReentrant {
        Listing memory item = listings[nft][tokenId];
        if (item.seller == address(0)) revert NotListed();
        if (msg.value != item.price) revert WrongPayment(item.price, msg.value);

        // Người bán có thể đã chuyển NFT đi nơi khác sau khi niêm yết
        IERC721 token = IERC721(nft);
        if (token.ownerOf(tokenId) != item.seller) {
            delete listings[nft][tokenId];
            revert NotListed();
        }

        // Effects
        delete listings[nft][tokenId];
        uint256 fee = (item.price * feeBps) / 10_000;
        pendingWithdrawals[owner] += fee;
        pendingWithdrawals[item.seller] += item.price - fee;

        // Interactions
        token.safeTransferFrom(item.seller, msg.sender, tokenId);
        emit Sold(nft, tokenId, msg.sender, item.price, fee);
    }

    // ------------------------------------------------------------------- rút tiền

    /// @notice Rút toàn bộ số ETH đang được ghi nợ cho người gọi.
    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawals[msg.sender];
        if (amount == 0) revert NothingToWithdraw();

        pendingWithdrawals[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit Withdrawn(msg.sender, amount);
    }

    // ------------------------------------------------------------------ quản trị

    function setFee(uint256 newFeeBps) external onlyOwner {
        if (newFeeBps > MAX_FEE_BPS) revert InvalidPrice();
        feeBps = newFeeBps;
        emit FeeUpdated(newFeeBps);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert NotOwner();
        owner = newOwner;
    }

    // --------------------------------------------------------------------- đọc

    function isListed(address nft, uint256 tokenId) external view returns (bool) {
        return listings[nft][tokenId].seller != address(0);
    }

    /// @notice Tính trước số tiền người bán thực nhận và phí nền tảng cho một mức giá.
    function quote(uint256 price) external view returns (uint256 sellerReceives, uint256 fee) {
        fee = (price * feeBps) / 10_000;
        sellerReceives = price - fee;
    }
}
