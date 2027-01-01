// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/interfaces/IERC2981.sol";

/// @title CopyrightManager - Sàn đăng ký, cho thuê và chuyển nhượng bản quyền số
/// @notice Mỗi tác phẩm là một NFT (ERC-721). Hợp đồng quản lý thuê theo kỳ hạn, mua đứt,
///         trả giá ký quỹ, hoa hồng tác giả gốc (ERC-2981), phí nền tảng, đánh giá,
///         ủng hộ tác giả (tip), cắm cờ - kháng nghị và các quyền quản trị.
contract CopyrightManager is ERC721URIStorage, ReentrancyGuard, IERC2981 {
    uint256 private _nextTokenId;
    address public admin;
    address public pendingAdmin;
    bool public paused;

    // ---- Tham số kinh doanh ----
    uint256 private constant MAX_FEE_BPS = 1000;      // Phí nền tảng tối đa 10%
    uint256 private constant MAX_LEASE_MONTHS = 12;
    uint256 private constant LEASE_PERIOD = 30 days;
    uint256 private constant TRANSFER_COOLDOWN = 7 days;
    uint256 private constant FLAG_THRESHOLD = 3;
    uint256 public platformFeeBps = 250;             // 2.5%

    // ---- Số liệu toàn sàn ----
    uint256 private treasuryBalance;
    uint256 private totalFeesCollected;
    uint256 private totalVolume;
    uint256 private totalRentals;
    uint256 private totalSales;

    // Chống trùng lặp cả IPFS CID lẫn mã băm nội dung SHA-256
    mapping(string => bool) private uriExists;
    mapping(string => uint256) private _tokenIdByHash; // tokenId + 1

    mapping(address => bool) public banned;

    enum AppealStatus {
        None,
        Pending,
        Approved,
        Rejected
    }

    struct FlagRecord {
        address reporter;
        string reason;
        uint256 timestamp;
        uint256 round;
    }

    struct Work {
        address originalAuthor;    // Tác giả gốc (nhận hoa hồng vĩnh viễn)
        address author;            // Chủ sở hữu hiện tại
        string title;
        string category;
        string description;
        string contentHash;        // Mã băm SHA-256 của file gốc
        uint256 price;
        uint256 transferPrice;
        uint256 royaltyPercent;    // % hoa hồng (0 - 20%)
        bool isActive;
        uint256 flagCount;
        uint256 maxLeaseExpiry;
        uint256 createdAt;         // Dấu thời gian đăng ký (cho Giấy chứng nhận)
        uint256 lastTransferredAt; // Dấu thời gian chuyển nhượng gần nhất
        uint256 flagRound;         // Vòng cắm cờ hiện tại
        AppealStatus appealStatus; // Trạng thái kháng nghị
        string appealReason;       // Nội dung kháng nghị của chủ bản quyền
        uint256 appealedAt;        // Thời điểm gửi kháng nghị
    }

    struct WorkInfo {
        uint256 id;
        address originalAuthor;
        address author;
        string title;
        string category;
        string description;
        string uri;
        string contentHash;
        uint256 price;
        uint256 transferPrice;
        uint256 royaltyPercent;
        bool isActive;
        uint256 flagCount;
        uint256 maxLeaseExpiry;
        uint256 createdAt;
        uint256 lastTransferredAt;
        uint256 flagRound;
        AppealStatus appealStatus;
        string appealReason;
        uint256 appealedAt;
    }

    struct WorkStats {
        uint256 rentCount;
        uint256 saleCount;
        uint256 volume;         // Tổng giá trị giao dịch của tác phẩm
        uint256 ratingSum;
        uint256 ratingCount;
        uint256 offerCount;     // Số lời trả giá đang ký quỹ
        bool removedByOwner;    // Chủ sở hữu tự gỡ (có thể mở bán lại)
    }

    struct Review {
        address reviewer;
        uint8 rating;
        string comment;
        uint256 timestamp;
    }

    struct Offer {
        address bidder;
        uint256 amount;
        uint256 timestamp;
    }

    struct UserState {
        bool hasAccess;
        uint256 expiry;
        bool hasFlagged;
        uint256 cooldownUntil;
        bool hasReviewed;
        uint256 offerAmount;
    }

    mapping(uint256 => Work) public works;
    mapping(uint256 => WorkStats) private _stats;
    mapping(uint256 => mapping(address => uint256)) private accessExpiry;
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) private _hasFlaggedInRound;
    mapping(uint256 => FlagRecord[]) private _workFlags;
    mapping(uint256 => mapping(address => uint256)) private transferCooldown; // Thời điểm mở khóa 7 ngày theo từng ví
    mapping(uint256 => bool) private _contractSale;

    mapping(uint256 => Review[]) private _reviews;
    mapping(uint256 => mapping(address => bool)) private hasReviewed;

    mapping(uint256 => mapping(address => Offer)) private _offers;
    mapping(uint256 => address[]) private _offerBidders;
    mapping(uint256 => mapping(address => bool)) private _isBidder;

    // EVENTS: Dùng để vẽ Lịch sử chuyển nhượng (Provenance) & Xuất Giấy chứng nhận
    event WorkRegistered(
        uint256 indexed tokenId,
        address indexed originalAuthor,
        string title,
        string contentHash,
        uint256 timestamp
    );

    event OwnershipTransferred(
        uint256 indexed tokenId,
        address indexed from,
        address indexed to,
        uint256 price,
        uint256 royaltyPaid,
        uint256 timestamp,
        uint256 platformFee
    );

    event UsageRightsPurchased(
        uint256 indexed tokenId,
        address indexed renter,
        uint256 price,
        uint256 expiry,
        uint256 timestamp,
        uint256 months,
        uint256 platformFee
    );

    event WorkFlagged(
        uint256 indexed tokenId,
        address indexed reporter,
        string reason,
        uint256 flagCount,
        uint256 round,
        uint256 timestamp
    );

    event AppealSubmitted(
        uint256 indexed tokenId,
        address indexed author,
        string reason,
        uint256 timestamp
    );

    event DisputeResolved(
        uint256 indexed tokenId,
        bool isRestore,
        uint256 timestamp
    );

    event PriceUpdated(uint256 indexed tokenId, uint256 price, uint256 transferPrice, uint256 timestamp);
    event WorkInfoUpdated(uint256 indexed tokenId, string title, string category, uint256 timestamp);
    event WorkStatusChanged(uint256 indexed tokenId, bool isActive, address indexed by, uint256 timestamp);
    event ReviewSubmitted(uint256 indexed tokenId, address indexed reviewer, uint8 rating, string comment, uint256 timestamp);
    event OfferMade(uint256 indexed tokenId, address indexed bidder, uint256 amount, uint256 timestamp);
    event OfferCancelled(uint256 indexed tokenId, address indexed bidder, uint256 amount, uint256 timestamp);
    event OfferAccepted(uint256 indexed tokenId, address indexed seller, address indexed bidder, uint256 amount, uint256 timestamp);
    event AuthorTipped(uint256 indexed tokenId, address indexed from, address indexed to, uint256 amount, uint256 timestamp);
    event PausedStateChanged(bool paused, uint256 timestamp);
    event PlatformFeeUpdated(uint256 feeBps, uint256 timestamp);
    event TreasuryWithdrawn(address indexed to, uint256 amount, uint256 timestamp);
    event UserBanStatusChanged(address indexed user, bool isBanned, uint256 timestamp);
    event AdminTransferStarted(address indexed currentAdmin, address indexed pendingAdmin);
    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);

    modifier onlyAdmin() { require(msg.sender == admin, "Chi Admin"); _; }
    modifier whenNotPaused() { require(!paused, "He thong dang tam dung"); _; }
    modifier notBanned() { require(!banned[msg.sender], "Tai khoan da bi khoa"); _; }
    modifier exists(uint256 tokenId) { require(tokenId < _nextTokenId, "Tac pham khong ton tai"); _; }

    constructor() ERC721("DigitalCopyright", "DCR") {
        admin = msg.sender;
        paused = false;
    }

    // =====================================================================
    //                              QUẢN TRỊ
    // =====================================================================

    function togglePause(bool _state) public onlyAdmin {
        paused = _state;
        emit PausedStateChanged(_state, block.timestamp);
    }

    function setPlatformFee(uint256 feeBps) external onlyAdmin {
        require(feeBps <= MAX_FEE_BPS, "Phi nen tang toi da 10%");
        platformFeeBps = feeBps;
        emit PlatformFeeUpdated(feeBps, block.timestamp);
    }

    function withdrawTreasury(address payable to, uint256 amount) external onlyAdmin nonReentrant {
        require(to != address(0), "Dia chi khong hop le");
        require(amount > 0 && amount <= treasuryBalance, "So du quy khong du");
        treasuryBalance -= amount;
        (bool ok, ) = to.call{value: amount}("");
        require(ok, "Loi rut quy");
        emit TreasuryWithdrawn(to, amount, block.timestamp);
    }

    function setBanned(address user, bool isBanned) external onlyAdmin {
        require(user != admin, "Khong the khoa Admin");
        banned[user] = isBanned;
        emit UserBanStatusChanged(user, isBanned, block.timestamp);
    }

    /// @notice Chuyển quyền quản trị 2 bước: đề cử rồi ví mới phải tự nhận.
    function transferAdmin(address newAdmin) external onlyAdmin {
        require(newAdmin != address(0), "Dia chi khong hop le");
        pendingAdmin = newAdmin;
        emit AdminTransferStarted(admin, newAdmin);
    }

    function acceptAdmin() external {
        require(msg.sender == pendingAdmin, "Khong phai Admin duoc de cu");
        emit AdminTransferred(admin, msg.sender);
        admin = msg.sender;
        pendingAdmin = address(0);
    }

    // =====================================================================
    //                          ĐĂNG KÝ & QUẢN LÝ TÁC PHẨM
    // =====================================================================

    function registerWork(
        string memory _title,
        string memory _category,
        string memory _description,
        string memory uri,
        string memory _contentHash,
        uint256 _price,
        uint256 _transferPrice,
        uint256 _royaltyPercent
    ) public whenNotPaused notBanned returns (uint256) {
        require(bytes(_title).length > 0 && bytes(uri).length > 0, "Thieu thong tin bat buoc");
        require(bytes(_title).length <= 150 && bytes(_description).length <= 2000, "Noi dung qua dai");
        require(bytes(_contentHash).length == 64, "Ma bam SHA-256 phai gom 64 ky tu");
        require(_isLowerHex(_contentHash), "Ma bam SHA-256 phai la hex chu thuong");
        require(_transferPrice == 0 || _transferPrice >= _price, "Gia ban dut phai >= Gia thue");
        require(_royaltyPercent <= 20, "Hoa hong toi da 20%");

        // Kiểm tra trùng lặp IPFS CID và mã băm SHA-256
        require(!uriExists[uri], "Tai lieu (IPFS CID) nay da duoc dang ky tren he thong!");
        require(_tokenIdByHash[_contentHash] == 0, "Noi dung file (SHA-256) nay da ton tai tren he thong!");

        uint256 tokenId = _nextTokenId++;
        _mint(msg.sender, tokenId);
        _setTokenURI(tokenId, uri);

        uriExists[uri] = true;
        _tokenIdByHash[_contentHash] = tokenId + 1;

        works[tokenId] = Work(
            msg.sender,       // originalAuthor
            msg.sender,       // author (chủ sở hữu hiện tại)
            _title,
            _category,
            _description,
            _contentHash,
            _price,
            _transferPrice,
            _royaltyPercent,
            true,
            0,
            0,
            block.timestamp,
            0,                // lastTransferredAt = 0 (chưa từng chuyển nhượng)
            0,                // flagRound = 0
            AppealStatus.None,
            "",
            0
        );

        emit WorkRegistered(tokenId, msg.sender, _title, _contentHash, block.timestamp);
        emit PriceUpdated(tokenId, _price, _transferPrice, block.timestamp);
        return tokenId;
    }

    function updateWorkPrice(uint256 tokenId, uint256 newPrice, uint256 newTransferPrice) public whenNotPaused {
        require(msg.sender == works[tokenId].author, "Chi tac gia");
        require(works[tokenId].isActive, "Da bi an");
        require(newTransferPrice == 0 || newTransferPrice >= newPrice, "Gia ban dut phai >= Gia thue");

        works[tokenId].price = newPrice;
        works[tokenId].transferPrice = newTransferPrice;
        emit PriceUpdated(tokenId, newPrice, newTransferPrice, block.timestamp);
    }

    function updateWorkInfo(
        uint256 tokenId,
        string memory _title,
        string memory _category,
        string memory _description
    ) external whenNotPaused {
        require(msg.sender == works[tokenId].author, "Chi tac gia");
        require(works[tokenId].isActive, "Da bi an");
        require(works[tokenId].flagCount == 0, "Tac pham dang bi cam co");
        require(bytes(_title).length > 0, "Thieu thong tin bat buoc");
        require(bytes(_title).length <= 150 && bytes(_description).length <= 2000, "Noi dung qua dai");

        works[tokenId].title = _title;
        works[tokenId].category = _category;
        works[tokenId].description = _description;
        emit WorkInfoUpdated(tokenId, _title, _category, block.timestamp);
    }

    function deleteWork(uint256 tokenId) public whenNotPaused {
        require(msg.sender == works[tokenId].author, "Chi tac gia");
        require(works[tokenId].isActive, "Da bi an");
        require(works[tokenId].flagCount == 0, "Tac pham dang bi cam co, khong the xoa luc nay!");
        require(block.timestamp > works[tokenId].maxLeaseExpiry, "Tac pham dang co khach thue, khong the xoa luc nay!");

        works[tokenId].isActive = false;
        _stats[tokenId].removedByOwner = true;
        emit WorkStatusChanged(tokenId, false, msg.sender, block.timestamp);
    }

    /// @notice Mở bán lại tác phẩm do chính chủ sở hữu tự gỡ (không áp dụng khi bị Admin khóa).
    function relistWork(uint256 tokenId) external whenNotPaused notBanned {
        require(msg.sender == works[tokenId].author, "Chi tac gia");
        require(!works[tokenId].isActive && _stats[tokenId].removedByOwner, "Khong the mo ban lai");

        works[tokenId].isActive = true;
        _stats[tokenId].removedByOwner = false;
        emit WorkStatusChanged(tokenId, true, msg.sender, block.timestamp);
    }

    // =====================================================================
    //                            THUÊ QUYỀN SỬ DỤNG
    // =====================================================================

    /// @notice Chiết khấu thuê dài hạn: >=3 tháng 5%, >=6 tháng 10%, 12 tháng 15%.
    function leaseDiscountPercent(uint256 months) private pure returns (uint256) {
        if (months >= 12) return 15;
        if (months >= 6) return 10;
        if (months >= 3) return 5;
        return 0;
    }

    function quoteLease(uint256 tokenId, uint256 months) public view returns (uint256) {
        return (works[tokenId].price * months * (100 - leaseDiscountPercent(months))) / 100;
    }

    function buyUsageRights(uint256 tokenId) public payable whenNotPaused notBanned nonReentrant {
        _rent(tokenId, 1);
    }

    function rentWork(uint256 tokenId, uint256 months) external payable whenNotPaused notBanned nonReentrant {
        require(months >= 1 && months <= MAX_LEASE_MONTHS, "Ky han thue tu 1 den 12 thang");
        _rent(tokenId, months);
    }

    function _rent(uint256 tokenId, uint256 months) private {
        Work storage w = works[tokenId];
        require(w.isActive, "Bi an");
        require(msg.sender != w.author, "Tu mua");
        _requireTradable(tokenId, msg.sender);

        uint256 _price = quoteLease(tokenId, months);
        require(msg.value >= _price, "Thieu tien");

        uint256 currentExpiry = accessExpiry[tokenId][msg.sender];
        uint256 newExpiry = (currentExpiry > block.timestamp ? currentExpiry : block.timestamp) + months * LEASE_PERIOD;
        accessExpiry[tokenId][msg.sender] = newExpiry;

        if (newExpiry > w.maxLeaseExpiry) {
            w.maxLeaseExpiry = newExpiry;
        }

        uint256 fee = _collectFee(_price);
        _stats[tokenId].rentCount += 1;
        _stats[tokenId].volume += _price;
        totalRentals += 1;
        totalVolume += _price;

        if (msg.value > _price) {
            (bool refundSuccess, ) = payable(msg.sender).call{value: msg.value - _price}("");
            require(refundSuccess, "Loi hoan tien thua");
        }

        (bool success, ) = payable(w.author).call{value: _price - fee}("");
        require(success, "Loi chuyen tien cho tac gia");

        emit UsageRightsPurchased(tokenId, msg.sender, _price, newExpiry, block.timestamp, months, fee);
    }

    // =====================================================================
    //                        MUA ĐỨT & TRẢ GIÁ (KÝ QUỸ)
    // =====================================================================

    function buyFullOwnership(uint256 tokenId) public payable whenNotPaused notBanned nonReentrant {
        require(works[tokenId].isActive, "Tac pham dang bi an");
        require(msg.sender != works[tokenId].author, "Khong the tu mua cua minh");
        require(works[tokenId].transferPrice > 0, "Tac gia khong ban dut");

        uint256 tPrice = works[tokenId].transferPrice;
        require(msg.value >= tPrice, "So du khong du");

        _settleSale(tokenId, msg.sender, tPrice);

        // Hoàn tiền thừa nếu khách gửi dư
        if (msg.value > tPrice) {
            (bool refundSuccess, ) = payable(msg.sender).call{value: msg.value - tPrice}("");
            require(refundSuccess, "Loi hoan tien thua");
        }
    }

    /// @notice Gửi lời trả giá mua đứt, ETH được ký quỹ trong hợp đồng. Gọi lại để nâng giá.
    function makeOffer(uint256 tokenId) external payable whenNotPaused notBanned nonReentrant exists(tokenId) {
        require(works[tokenId].isActive, "Tac pham dang bi an");
        require(msg.sender != works[tokenId].author, "Khong the tu mua cua minh");
        _requireNotFlagged(tokenId);
        require(msg.value > 0, "Gia tra phai lon hon 0");

        Offer storage o = _offers[tokenId][msg.sender];
        if (o.amount == 0) {
            _stats[tokenId].offerCount += 1;
            if (!_isBidder[tokenId][msg.sender]) {
                _isBidder[tokenId][msg.sender] = true;
                _offerBidders[tokenId].push(msg.sender);
            }
        }
        o.bidder = msg.sender;
        o.amount += msg.value;
        o.timestamp = block.timestamp;

        emit OfferMade(tokenId, msg.sender, o.amount, block.timestamp);
    }

    /// @notice Rút lời trả giá và nhận lại tiền ký quỹ (luôn khả dụng, kể cả khi hệ thống tạm dừng).
    function cancelOffer(uint256 tokenId) external nonReentrant {
        _refundOffer(tokenId, msg.sender);
    }

    /// @notice Chủ sở hữu từ chối một lời trả giá, hoàn tiền ký quỹ cho người trả giá.
    function rejectOffer(uint256 tokenId, address bidder) external nonReentrant {
        require(msg.sender == works[tokenId].author, "Chi tac gia");
        _refundOffer(tokenId, bidder);
    }

    function _refundOffer(uint256 tokenId, address bidder) private {
        uint256 amount = _offers[tokenId][bidder].amount;
        require(amount > 0, "Khong co loi tra gia");

        delete _offers[tokenId][bidder];
        _stats[tokenId].offerCount -= 1;

        (bool ok, ) = payable(bidder).call{value: amount}("");
        require(ok, "Loi hoan tien ky quy");
        emit OfferCancelled(tokenId, bidder, amount, block.timestamp);
    }

    function acceptOffer(uint256 tokenId, address bidder) external whenNotPaused nonReentrant {
        require(msg.sender == works[tokenId].author, "Chi tac gia");
        require(works[tokenId].isActive, "Tac pham dang bi an");
        require(!banned[bidder], "Tai khoan da bi khoa");
        require(bidder != msg.sender, "Khong the tu mua cua minh");
        uint256 amount = _offers[tokenId][bidder].amount;
        require(amount > 0, "Khong co loi tra gia");

        delete _offers[tokenId][bidder];
        _stats[tokenId].offerCount -= 1;

        emit OfferAccepted(tokenId, msg.sender, bidder, amount, block.timestamp);
        _settleSale(tokenId, bidder, amount);
    }

    function _requireNotFlagged(uint256 tokenId) private view {
        require(works[tokenId].flagCount == 0, "Tac pham dang bi bao cao vi pham, tam ngung giao dich!");
    }

    /// @dev Điều kiện chung để thuê/mua: không bị cắm cờ và ví không trong thời gian khóa 7 ngày.
    function _requireTradable(uint256 tokenId, address user) private view {
        _requireNotFlagged(tokenId);
        require(
            block.timestamp >= transferCooldown[tokenId][user],
            "Tai khoan cua ban dang bi khoa 7 ngay sau khi chuyen nhuong tac pham nay!"
        );
    }

    function _collectFee(uint256 amount) private returns (uint256 fee) {
        fee = (amount * platformFeeBps) / 10000;
        if (fee > 0) {
            treasuryBalance += fee;
            totalFeesCollected += fee;
        }
    }

    /// @dev Thanh toán một giao dịch mua đứt: phí nền tảng + hoa hồng tác giả gốc + người bán.
    function _settleSale(uint256 tokenId, address buyer, uint256 salePrice) private {
        Work storage w = works[tokenId];
        _requireTradable(tokenId, buyer);

        address previousOwner = w.author;
        address originalAuthor = w.originalAuthor;

        // TÍNH TOÁN HOA HỒNG (ROYALTY) CHO TÁC GIẢ GỐC KHI BÁN LẠI
        uint256 royaltyAmount = 0;
        if (previousOwner != originalAuthor && w.royaltyPercent > 0) {
            royaltyAmount = (salePrice * w.royaltyPercent) / 100;
        }
        uint256 fee = _collectFee(salePrice);
        uint256 sellerAmount = salePrice - royaltyAmount - fee;

        // Cập nhật trạng thái trước khi chuyển tiền
        w.author = buyer;
        w.transferPrice = 0;
        w.lastTransferredAt = block.timestamp;
        transferCooldown[tokenId][previousOwner] = block.timestamp + TRANSFER_COOLDOWN;
        _stats[tokenId].saleCount += 1;
        _stats[tokenId].volume += salePrice;
        totalSales += 1;
        totalVolume += salePrice;

        _contractSale[tokenId] = true;
        _transfer(previousOwner, buyer, tokenId);
        _contractSale[tokenId] = false;

        // Chuyển hoa hồng cho tác giả gốc (nếu là giao dịch bán lại)
        if (royaltyAmount > 0) {
            (bool royaltySuccess, ) = payable(originalAuthor).call{value: royaltyAmount}("");
            require(royaltySuccess, "Loi chuyen tien hoa hong");
        }

        // Chuyển phần còn lại cho người bán hiện tại
        (bool success, ) = payable(previousOwner).call{value: sellerAmount}("");
        require(success, "Loi chuyen tien thanh toan");

        emit OwnershipTransferred(tokenId, previousOwner, buyer, salePrice, royaltyAmount, block.timestamp, fee);
    }

    // =====================================================================
    //                                ĐÁNH GIÁ
    // =====================================================================

    /// @notice Chỉ khách đã từng thuê hoặc đã mua tác phẩm mới được đánh giá (1-5 sao), mỗi ví một lần.
    function submitReview(uint256 tokenId, uint8 rating, string memory comment)
        external
        whenNotPaused
        notBanned
        exists(tokenId)
    {
        Work storage w = works[tokenId];
        require(msg.sender != w.originalAuthor, "Tac gia khong the tu danh gia");
        require(
            accessExpiry[tokenId][msg.sender] > 0 || msg.sender == w.author,
            "Chi khach da thue hoac mua moi duoc danh gia"
        );
        require(rating >= 1 && rating <= 5, "Diem danh gia tu 1 den 5");
        require(bytes(comment).length <= 500, "Noi dung qua dai");
        require(!hasReviewed[tokenId][msg.sender], "Ban da danh gia tac pham nay");

        hasReviewed[tokenId][msg.sender] = true;
        _reviews[tokenId].push(Review(msg.sender, rating, comment, block.timestamp));
        _stats[tokenId].ratingSum += rating;
        _stats[tokenId].ratingCount += 1;

        emit ReviewSubmitted(tokenId, msg.sender, rating, comment, block.timestamp);
    }

    // =====================================================================
    //                           ỦNG HỘ TÁC GIẢ (TIP)
    // =====================================================================

    /// @notice Gửi ETH ủng hộ trực tiếp cho tác giả gốc của tác phẩm (không thu phí nền tảng).
    function tipAuthor(uint256 tokenId) external payable whenNotPaused notBanned nonReentrant exists(tokenId) {
        address to = works[tokenId].originalAuthor;
        require(msg.sender != to, "Khong the tu ung ho chinh minh");
        require(msg.value > 0, "So tien ung ho phai lon hon 0");

        (bool ok, ) = payable(to).call{value: msg.value}("");
        require(ok, "Loi chuyen tien ung ho");
        emit AuthorTipped(tokenId, msg.sender, to, msg.value, block.timestamp);
    }

    // =====================================================================
    //                       CẮM CỜ - KHÁNG NGHỊ - XÉT DUYỆT
    // =====================================================================

    function flagWork(uint256 tokenId, string memory _reason) public whenNotPaused notBanned {
        require(tokenId < _nextTokenId, "Tac pham khong ton tai");
        require(works[tokenId].isActive, "Da bi an");
        uint256 round = works[tokenId].flagRound;
        require(!_hasFlaggedInRound[tokenId][round][msg.sender], "Da report");
        require(msg.sender != works[tokenId].author, "Khong the tu report chinh minh");
        require(bytes(_reason).length > 0, "Vui long nhap noi dung cam co");
        require(bytes(_reason).length <= 500, "Noi dung qua dai");

        if (works[tokenId].flagCount == 0) {
            works[tokenId].appealStatus = AppealStatus.None;
            works[tokenId].appealReason = "";
            works[tokenId].appealedAt = 0;
        }

        _hasFlaggedInRound[tokenId][round][msg.sender] = true;
        works[tokenId].flagCount += 1;
        _workFlags[tokenId].push(FlagRecord(msg.sender, _reason, block.timestamp, round));
        if (works[tokenId].flagCount >= FLAG_THRESHOLD) {
            works[tokenId].isActive = false;
            emit WorkStatusChanged(tokenId, false, address(this), block.timestamp);
        }

        emit WorkFlagged(tokenId, msg.sender, _reason, works[tokenId].flagCount, round, block.timestamp);
    }

    function submitAppeal(uint256 tokenId, string memory _appealReason) public whenNotPaused {
        require(tokenId < _nextTokenId, "Tac pham khong ton tai");
        require(msg.sender == works[tokenId].author, "Chi chu so huu moi co quyen khang nghi");
        require(works[tokenId].flagCount > 0, "Tac pham chua bi cam co");
        require(works[tokenId].appealStatus != AppealStatus.Pending, "Khang nghi dang cho Admin xet duyet");
        require(works[tokenId].appealStatus != AppealStatus.Rejected, "Khang nghi da bi Admin huy");
        require(bytes(_appealReason).length > 0, "Vui long nhap ly do khang nghi");
        require(bytes(_appealReason).length <= 1000, "Noi dung qua dai");

        works[tokenId].appealStatus = AppealStatus.Pending;
        works[tokenId].appealReason = _appealReason;
        works[tokenId].appealedAt = block.timestamp;

        emit AppealSubmitted(tokenId, msg.sender, _appealReason, block.timestamp);
    }

    function resolveDispute(uint256 tokenId, bool isRestore) public onlyAdmin {
        require(tokenId < _nextTokenId, "Tac pham khong ton tai");
        if (isRestore) {
            works[tokenId].isActive = true;
            works[tokenId].flagCount = 0;
            works[tokenId].flagRound += 1;
            _stats[tokenId].removedByOwner = false;
            // Kháng nghị đang chờ -> Chấp thuận; trạng thái "Bị hủy" cũ được xóa khi Admin khôi phục
            works[tokenId].appealStatus = works[tokenId].appealStatus == AppealStatus.Pending
                ? AppealStatus.Approved
                : AppealStatus.None;
        } else {
            works[tokenId].isActive = false;
            works[tokenId].appealStatus = AppealStatus.Rejected;
            _stats[tokenId].removedByOwner = false;
        }
        emit DisputeResolved(tokenId, isRestore, block.timestamp);
        emit WorkStatusChanged(tokenId, isRestore, msg.sender, block.timestamp);
    }

    function adminForceDelete(uint256 tokenId) public onlyAdmin exists(tokenId) {
        works[tokenId].isActive = false;
        _stats[tokenId].removedByOwner = false;
        emit WorkStatusChanged(tokenId, false, msg.sender, block.timestamp);
    }

    // =====================================================================
    //                              NỘI BỘ / ERC-721
    // =====================================================================

    function _update(address to, uint256 tokenId, address auth)
        internal
        override
        returns (address)
    {
        address previousOwner = super._update(to, tokenId, auth);

        if (previousOwner != address(0)) {
            require(!paused, "He thong dang tam dung");
        }

        if (previousOwner != address(0) && works[tokenId].createdAt != 0) {
            works[tokenId].author = to;

            if (!_contractSale[tokenId] && previousOwner != to) {
                require(works[tokenId].flagCount == 0, "Tac pham dang bi cam co");
                works[tokenId].lastTransferredAt = block.timestamp;
                works[tokenId].transferPrice = 0; // chủ mới phải tự niêm yết lại giá bán đứt
                transferCooldown[tokenId][previousOwner] = block.timestamp + TRANSFER_COOLDOWN;
                emit OwnershipTransferred(
                    tokenId,
                    previousOwner,
                    to,
                    0,
                    0,
                    block.timestamp,
                    0
                );
            }
        }

        return previousOwner;
    }

    function _isLowerHex(string memory s) private pure returns (bool) {
        bytes memory b = bytes(s);
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 c = b[i];
            if (!((c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x66))) return false;
        }
        return true;
    }

    // ---- ERC-2981: chuẩn hoa hồng để các sàn NFT khác đọc được ----
    function royaltyInfo(uint256 tokenId, uint256 salePrice) external view override returns (address, uint256) {
        return (works[tokenId].originalAuthor, (salePrice * works[tokenId].royaltyPercent) / 100);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721URIStorage, IERC165)
        returns (bool)
    {
        return interfaceId == type(IERC2981).interfaceId || super.supportsInterface(interfaceId);
    }

    // =====================================================================
    //                               TRUY VẤN
    // =====================================================================

    function hasFlagged(uint256 tokenId, address user) public view returns (bool) {
        return _hasFlaggedInRound[tokenId][works[tokenId].flagRound][user];
    }

    function getWorkFlags(uint256 tokenId) public view returns (FlagRecord[] memory) {
        return _workFlags[tokenId];
    }

    function getReviews(uint256 tokenId) external view returns (Review[] memory) {
        return _reviews[tokenId];
    }

    /// @notice Danh sách lời trả giá đang còn ký quỹ của một tác phẩm.
    function getOffers(uint256 tokenId) external view returns (Offer[] memory) {
        address[] storage bidders = _offerBidders[tokenId];
        Offer[] memory result = new Offer[](_stats[tokenId].offerCount);
        uint256 n = 0;
        for (uint256 i = 0; i < bidders.length; i++) {
            Offer storage o = _offers[tokenId][bidders[i]];
            if (o.amount > 0) {
                result[n++] = o;
            }
        }
        return result;
    }

    function checkAccess(uint256 tokenId, address user) public view returns (bool, uint256) {
        if (user == works[tokenId].author) return (true, 0);
        if (accessExpiry[tokenId][user] >= block.timestamp) return (true, accessExpiry[tokenId][user]);
        return (false, 0);
    }

    /// @notice Tra cứu công khai: một mã băm SHA-256 đã được đăng ký bản quyền hay chưa.
    function verifyByHash(string memory _contentHash) external view returns (bool found, uint256 tokenId) {
        uint256 stored = _tokenIdByHash[_contentHash];
        if (stored == 0) return (false, 0);
        return (true, stored - 1);
    }

    function getPlatformStats()
        external
        view
        returns (
            uint256 worksCount,
            uint256 rentals,
            uint256 sales,
            uint256 volume,
            uint256 feesCollected,
            uint256 treasury,
            uint256 feeBps
        )
    {
        return (_nextTokenId, totalRentals, totalSales, totalVolume, totalFeesCollected, treasuryBalance, platformFeeBps);
    }

    function getAllWorkStats() external view returns (WorkStats[] memory) {
        WorkStats[] memory all = new WorkStats[](_nextTokenId);
        for (uint256 i = 0; i < _nextTokenId; i++) {
            all[i] = _stats[i];
        }
        return all;
    }

    /// @notice Trạng thái của một ví đối với toàn bộ tác phẩm (gộp nhiều lệnh đọc thành một).
    function getUserStates(address user) external view returns (UserState[] memory) {
        UserState[] memory all = new UserState[](_nextTokenId);
        for (uint256 i = 0; i < _nextTokenId; i++) {
            (bool access, uint256 expiry) = checkAccess(i, user);
            all[i] = UserState(
                access,
                expiry,
                hasFlagged(i, user),
                transferCooldown[i][user],
                hasReviewed[i][user],
                _offers[i][user].amount
            );
        }
        return all;
    }

    function getAllWorks() public view returns (WorkInfo[] memory) {
        WorkInfo[] memory allWorks = new WorkInfo[](_nextTokenId);
        for (uint256 i = 0; i < _nextTokenId; i++) {
            allWorks[i] = WorkInfo(
                i,
                works[i].originalAuthor,
                works[i].author,
                works[i].title,
                works[i].category,
                works[i].description,
                tokenURI(i),
                works[i].contentHash,
                works[i].price,
                works[i].transferPrice,
                works[i].royaltyPercent,
                works[i].isActive,
                works[i].flagCount,
                works[i].maxLeaseExpiry,
                works[i].createdAt,
                works[i].lastTransferredAt,
                works[i].flagRound,
                works[i].appealStatus,
                works[i].appealReason,
                works[i].appealedAt
            );
        }
        return allWorks;
    }
}
