// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/interfaces/IERC2981.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev Phần giao diện của CopyrightManager mà sàn đấu giá cần dùng.
interface ICopyrightManager is IERC721, IERC2981 {
    function admin() external view returns (address);
    function paused() external view returns (bool);
    function banned(address user) external view returns (bool);
    function platformFeeBps() external view returns (uint256);

    /// @dev Getter tự sinh của `mapping(uint256 => Work) public works`.
    function works(uint256 tokenId)
        external
        view
        returns (
            address originalAuthor,
            address author,
            string memory title,
            string memory category,
            string memory description,
            string memory contentHash,
            uint256 price,
            uint256 transferPrice,
            uint256 royaltyPercent,
            bool isActive,
            uint256 flagCount,
            uint256 maxLeaseExpiry,
            uint256 createdAt,
            uint256 lastTransferredAt,
            uint256 flagRound,
            uint8 appealStatus,
            string memory appealReason,
            uint256 appealedAt
        );
}

/// @title CopyrightAuction - Sàn đấu giá kiểu Anh cho bản quyền số (NFT của CopyrightManager)
/// @notice Hợp đồng mở rộng, tách riêng khỏi CopyrightManager (đã chạm giới hạn 24KB của EIP-170).
///         - Không giữ NFT (non-custodial): người bán chỉ cấp quyền `approve`, NFT vẫn ở ví người bán
///           nên tác phẩm vẫn cho thuê bình thường trong lúc đấu giá.
///         - Tiền đặt giá bị vượt được trả theo mô hình "rút về" (pull payment) để một ví
///           không thể chặn người khác đặt giá.
///         - Chống bắn tỉa phút chót: đặt giá sát giờ sẽ tự gia hạn phiên.
///         - Khi chốt phiên: thu phí nền tảng theo CopyrightManager, trả hoa hồng tác giả gốc
///           theo chuẩn ERC-2981, phần còn lại về người bán.
contract CopyrightAuction is ReentrancyGuard {
    enum Status {
        Active,
        Settled,   // Có người thắng, NFT đã chuyển
        Cancelled, // Hủy hoặc kết thúc mà không có lượt đặt giá
        Failed     // Không chuyển được NFT khi chốt (bị cắm cờ, người bán đã chuyển đi...) -> hoàn tiền
    }

    struct Auction {
        uint256 id;
        uint256 tokenId;
        address seller;
        uint256 startPrice;
        uint256 highestBid;
        address highestBidder;
        uint256 startTime;
        uint256 endTime;
        uint256 bidCount;
        Status status;
    }

    struct Bid {
        address bidder;
        uint256 amount;
        uint256 timestamp;
    }

    uint256 public constant MIN_DURATION = 1 minutes;
    uint256 public constant MAX_DURATION = 30 days;
    uint256 public constant EXTENSION = 2 minutes;      // Gia hạn chống bắn tỉa
    uint256 public constant MIN_INCREMENT_BPS = 500;    // Bước giá tối thiểu 5%

    ICopyrightManager public immutable registry;

    Auction[] private _auctions;
    mapping(uint256 => Bid[]) private _bids;
    /// @notice tokenId => (auctionId + 1) của phiên đang mở, 0 nếu không có.
    mapping(uint256 => uint256) public activeAuctionOf;
    /// @notice Số ETH mỗi ví có thể rút về (tiền đặt giá bị vượt, tiền hoàn, khoản trả bị lỗi).
    mapping(address => uint256) public pendingReturns;

    uint256 public feeBalance;
    uint256 public totalFeesCollected;
    uint256 public totalVolume;
    uint256 public totalSettled;

    event AuctionCreated(
        uint256 indexed auctionId,
        uint256 indexed tokenId,
        address indexed seller,
        uint256 startPrice,
        uint256 endTime,
        uint256 timestamp
    );
    event BidPlaced(
        uint256 indexed auctionId,
        uint256 indexed tokenId,
        address indexed bidder,
        uint256 amount,
        uint256 endTime,
        uint256 timestamp
    );
    event AuctionSettled(
        uint256 indexed auctionId,
        uint256 indexed tokenId,
        address indexed winner,
        address seller,
        uint256 amount,
        uint256 royaltyPaid,
        uint256 platformFee,
        uint256 timestamp
    );
    event AuctionCancelled(uint256 indexed auctionId, uint256 indexed tokenId, address indexed by, uint256 timestamp);
    event AuctionFailed(uint256 indexed auctionId, uint256 indexed tokenId, address indexed bidder, uint256 refunded, uint256 timestamp);
    event Withdrawn(address indexed user, uint256 amount, uint256 timestamp);
    event FeesWithdrawn(address indexed to, uint256 amount, uint256 timestamp);

    modifier whenNotPaused() {
        require(!registry.paused(), "He thong dang tam dung");
        _;
    }

    modifier notBanned() {
        require(!registry.banned(msg.sender), "Tai khoan da bi khoa");
        _;
    }

    constructor(address registryAddress) {
        require(registryAddress != address(0), "Dia chi khong hop le");
        registry = ICopyrightManager(registryAddress);
    }

    // =====================================================================
    //                             MỞ PHIÊN
    // =====================================================================

    /// @notice Mở phiên đấu giá quyền sở hữu. Cần `approve` NFT cho hợp đồng này trước.
    function createAuction(uint256 tokenId, uint256 startPrice, uint256 duration)
        external
        whenNotPaused
        notBanned
        returns (uint256 auctionId)
    {
        require(registry.ownerOf(tokenId) == msg.sender, "Chi chu so huu");
        require(startPrice > 0, "Gia khoi diem phai lon hon 0");
        require(duration >= MIN_DURATION && duration <= MAX_DURATION, "Thoi luong tu 1 phut den 30 ngay");
        require(activeAuctionOf[tokenId] == 0, "Tac pham dang duoc dau gia");
        require(_isApproved(tokenId, msg.sender), "Chua cap quyen (approve) cho san dau gia");
        (, , , , , , , , , bool isActive, uint256 flagCount, , , , , , , ) = registry.works(tokenId);
        require(isActive && flagCount == 0, "Tac pham dang bi an hoac bi cam co");

        auctionId = _auctions.length;
        uint256 endTime = block.timestamp + duration;
        _auctions.push(
            Auction(auctionId, tokenId, msg.sender, startPrice, 0, address(0), block.timestamp, endTime, 0, Status.Active)
        );
        activeAuctionOf[tokenId] = auctionId + 1;

        emit AuctionCreated(auctionId, tokenId, msg.sender, startPrice, endTime, block.timestamp);
    }

    // =====================================================================
    //                              ĐẶT GIÁ
    // =====================================================================

    function placeBid(uint256 auctionId) external payable whenNotPaused notBanned nonReentrant {
        Auction storage a = _get(auctionId);
        require(a.status == Status.Active, "Phien khong con mo");
        require(block.timestamp < a.endTime, "Phien da het gio");
        require(msg.sender != a.seller, "Nguoi ban khong the tu dat gia");
        require(msg.value >= _minNextBid(a), "Gia dat thap hon muc toi thieu");

        // Người dẫn đầu cũ không bị đẩy tiền trực tiếp (tránh bị chặn), mà tự rút về sau.
        if (a.highestBidder != address(0)) {
            pendingReturns[a.highestBidder] += a.highestBid;
        }
        a.highestBid = msg.value;
        a.highestBidder = msg.sender;
        a.bidCount += 1;
        _bids[auctionId].push(Bid(msg.sender, msg.value, block.timestamp));

        // Chống bắn tỉa: đặt giá trong 2 phút cuối sẽ kéo dài phiên thêm 2 phút.
        if (a.endTime - block.timestamp < EXTENSION) {
            a.endTime = block.timestamp + EXTENSION;
        }

        emit BidPlaced(auctionId, a.tokenId, msg.sender, msg.value, a.endTime, block.timestamp);
    }

    // =====================================================================
    //                          CHỐT / HỦY PHIÊN
    // =====================================================================

    /// @notice Ai cũng có thể chốt phiên sau khi hết giờ.
    function settle(uint256 auctionId) external whenNotPaused nonReentrant {
        Auction storage a = _get(auctionId);
        require(a.status == Status.Active, "Phien khong con mo");
        require(block.timestamp >= a.endTime, "Phien chua ket thuc");

        delete activeAuctionOf[a.tokenId];

        if (a.highestBidder == address(0)) {
            a.status = Status.Cancelled;
            emit AuctionCancelled(auctionId, a.tokenId, msg.sender, block.timestamp);
            return;
        }

        uint256 amount = a.highestBid;
        address winner = a.highestBidder;
        address seller = a.seller;
        a.status = Status.Settled;

        // CopyrightManager sẽ từ chối chuyển NFT nếu tác phẩm đang bị cắm cờ, người bán
        // đã chuyển NFT đi nơi khác hoặc đã thu hồi quyền approve -> hoàn tiền người thắng.
        try registry.transferFrom(seller, winner, a.tokenId) {
            uint256 fee = (amount * registry.platformFeeBps()) / 10000;
            (address royaltyReceiver, uint256 royalty) = registry.royaltyInfo(a.tokenId, amount);
            if (royaltyReceiver == seller || royaltyReceiver == address(0)) {
                royalty = 0; // Tác giả gốc tự bán thì không tự trả hoa hồng cho mình
            }

            feeBalance += fee;
            totalFeesCollected += fee;
            totalVolume += amount;
            totalSettled += 1;

            _pay(royaltyReceiver, royalty);
            _pay(seller, amount - fee - royalty);

            emit AuctionSettled(auctionId, a.tokenId, winner, seller, amount, royalty, fee, block.timestamp);
        } catch {
            a.status = Status.Failed;
            pendingReturns[winner] += amount;
            emit AuctionFailed(auctionId, a.tokenId, winner, amount, block.timestamp);
        }
    }

    /// @notice Hủy phiên: người bán (khi chưa có ai đặt giá), Admin (bất kỳ lúc nào),
    ///         hoặc bất kỳ ai nếu người bán không còn sở hữu NFT. Người dẫn đầu được hoàn tiền.
    function cancelAuction(uint256 auctionId) external nonReentrant {
        Auction storage a = _get(auctionId);
        require(a.status == Status.Active, "Phien khong con mo");

        bool sellerStillOwner = registry.ownerOf(a.tokenId) == a.seller;
        if (msg.sender == a.seller) {
            require(a.highestBidder == address(0), "Da co nguoi dat gia, khong the huy");
        } else {
            require(msg.sender == registry.admin() || !sellerStillOwner, "Khong co quyen huy phien");
        }

        a.status = Status.Cancelled;
        delete activeAuctionOf[a.tokenId];
        if (a.highestBidder != address(0)) {
            pendingReturns[a.highestBidder] += a.highestBid;
        }
        emit AuctionCancelled(auctionId, a.tokenId, msg.sender, block.timestamp);
    }

    // =====================================================================
    //                              RÚT TIỀN
    // =====================================================================

    /// @notice Rút tiền đặt giá đã bị vượt / được hoàn (luôn khả dụng, kể cả khi hệ thống tạm dừng).
    function withdraw() external nonReentrant {
        uint256 amount = pendingReturns[msg.sender];
        require(amount > 0, "Khong co tien de rut");
        pendingReturns[msg.sender] = 0;
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "Loi rut tien");
        emit Withdrawn(msg.sender, amount, block.timestamp);
    }

    /// @notice Admin của CopyrightManager rút phí nền tảng thu từ đấu giá.
    function withdrawFees(address payable to, uint256 amount) external nonReentrant {
        require(msg.sender == registry.admin(), "Chi Admin");
        require(to != address(0), "Dia chi khong hop le");
        require(amount > 0 && amount <= feeBalance, "So du phi khong du");
        feeBalance -= amount;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "Loi rut phi");
        emit FeesWithdrawn(to, amount, block.timestamp);
    }

    // =====================================================================
    //                              TRUY VẤN
    // =====================================================================

    function auctionCount() external view returns (uint256) {
        return _auctions.length;
    }

    function getAuction(uint256 auctionId) external view returns (Auction memory) {
        return _get(auctionId);
    }

    function getAuctions() external view returns (Auction[] memory) {
        return _auctions;
    }

    function getBids(uint256 auctionId) external view returns (Bid[] memory) {
        return _bids[auctionId];
    }

    /// @notice Mức giá tối thiểu cho lượt đặt kế tiếp.
    function minNextBid(uint256 auctionId) external view returns (uint256) {
        return _minNextBid(_get(auctionId));
    }

    // =====================================================================
    //                               NỘI BỘ
    // =====================================================================

    function _get(uint256 auctionId) private view returns (Auction storage) {
        require(auctionId < _auctions.length, "Phien khong ton tai");
        return _auctions[auctionId];
    }

    function _minNextBid(Auction storage a) private view returns (uint256) {
        if (a.highestBidder == address(0)) return a.startPrice;
        uint256 step = (a.highestBid * MIN_INCREMENT_BPS) / 10000;
        return a.highestBid + (step == 0 ? 1 : step);
    }

    function _isApproved(uint256 tokenId, address owner) private view returns (bool) {
        return registry.getApproved(tokenId) == address(this) || registry.isApprovedForAll(owner, address(this));
    }

    /// @dev Trả tiền; nếu ví nhận từ chối thì ghi nợ để ví đó tự rút, không làm hỏng cả phiên.
    function _pay(address to, uint256 amount) private {
        if (amount == 0) return;
        (bool ok, ) = payable(to).call{value: amount}("");
        if (!ok) {
            pendingReturns[to] += amount;
        }
    }
}
