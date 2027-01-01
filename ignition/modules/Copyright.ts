import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const CopyrightModule = buildModule("CopyrightModule", (m) => {
  // Hợp đồng chính: đăng ký, cho thuê, mua bán, tranh chấp, quản trị
  const copyrightManager = m.contract("CopyrightManager");
  // Sàn đấu giá, đọc phí / hoa hồng / quyền Admin từ hợp đồng chính
  const copyrightAuction = m.contract("CopyrightAuction", [copyrightManager]);
  // Hồ sơ công khai của tác giả
  const authorRegistry = m.contract("AuthorRegistry");

  return { copyrightManager, copyrightAuction, authorRegistry };
});

export default CopyrightModule;
