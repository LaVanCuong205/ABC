// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title AuthorRegistry - Hồ sơ công khai của tác giả / người dùng
/// @notice Mỗi ví tự khai báo tên hiển thị, giới thiệu và liên kết. Chỉ chủ ví sửa được hồ sơ của mình.
contract AuthorRegistry {
    struct Profile {
        string name;
        string bio;
        string link;
        uint256 updatedAt;
    }

    mapping(address => Profile) private _profiles;

    event ProfileUpdated(address indexed user, string name, string bio, string link, uint256 timestamp);

    function setProfile(string calldata name, string calldata bio, string calldata link) external {
        require(bytes(name).length > 0, "Vui long nhap ten hien thi");
        require(bytes(name).length <= 60, "Ten hien thi qua dai");
        require(bytes(bio).length <= 400, "Gioi thieu qua dai");
        require(bytes(link).length <= 200, "Lien ket qua dai");

        _profiles[msg.sender] = Profile(name, bio, link, block.timestamp);
        emit ProfileUpdated(msg.sender, name, bio, link, block.timestamp);
    }

    function getProfile(address user) external view returns (Profile memory) {
        return _profiles[user];
    }

    /// @notice Đọc nhiều hồ sơ trong một lần gọi.
    function getProfiles(address[] calldata users) external view returns (Profile[] memory result) {
        result = new Profile[](users.length);
        for (uint256 i = 0; i < users.length; i++) {
            result[i] = _profiles[users[i]];
        }
    }
}
