// Đồng bộ ABI + địa chỉ hợp đồng sang frontend sau khi build / deploy.
// Chạy: node scripts/export-frontend.mjs [chainId]   (mặc định 31337)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chainId = process.argv[2] || "31337";
const outDir = path.join(root, "frontend", "src", "contracts");

const CONTRACTS = {
  manager: "CopyrightManager",
  auction: "CopyrightAuction",
  registry: "AuthorRegistry",
};

fs.mkdirSync(outDir, { recursive: true });

// 1. ABI lấy thẳng từ artifacts để frontend không bao giờ lệch với hợp đồng
for (const name of Object.values(CONTRACTS)) {
  const artifactPath = path.join(root, "artifacts", "contracts", `${name}.sol`, `${name}.json`);
  if (!fs.existsSync(artifactPath)) {
    console.error(`Thiếu artifact ${name}. Hãy chạy "npx hardhat build" trước.`);
    process.exit(1);
  }
  const { abi } = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  fs.writeFileSync(path.join(outDir, `${name}.json`), JSON.stringify({ contractName: name, abi }, null, 2) + "\n");
}

// 2. Địa chỉ lấy từ kết quả Hardhat Ignition
const deploymentsFile = path.join(outDir, "deployments.json");
const deployments = fs.existsSync(deploymentsFile) ? JSON.parse(fs.readFileSync(deploymentsFile, "utf8")) : {};
const ignitionFile = path.join(root, "ignition", "deployments", `chain-${chainId}`, "deployed_addresses.json");

if (fs.existsSync(ignitionFile)) {
  const deployed = JSON.parse(fs.readFileSync(ignitionFile, "utf8"));
  const entry = {};
  for (const [key, name] of Object.entries(CONTRACTS)) {
    const address = deployed[`CopyrightModule#${name}`];
    if (address) entry[key] = address;
  }
  deployments[chainId] = entry;
  console.log(`Chain ${chainId}:`, entry);
} else {
  console.warn(`Chưa có kết quả deploy cho chain ${chainId} (${path.relative(root, ignitionFile)}).`);
}

fs.writeFileSync(deploymentsFile, JSON.stringify(deployments, null, 2) + "\n");
console.log(`Đã đồng bộ ABI và địa chỉ vào ${path.relative(root, outDir)}`);
