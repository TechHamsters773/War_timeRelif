const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with:", deployer.address);
  console.log("Network:", hre.network.name);

  const ReliefFund = await hre.ethers.getContractFactory("ReliefFund");
  const relief = await ReliefFund.deploy();
  await relief.deployed();

  const ReportRegistry = await hre.ethers.getContractFactory("ReportRegistry");
  const registry = await ReportRegistry.deploy();
  await registry.deployed();

  const DAO = await hre.ethers.getContractFactory("DAO");
  const dao = await DAO.deploy();
  await dao.deployed();

  console.log("\nDeployed addresses:");
  console.log("ReliefFund:        ", relief.address);
  console.log("ReportRegistry:    ", registry.address);
  console.log("DAO:               ", dao.address);

  console.log("\nFRONTEND_CONFIG (paste into frontend/page.js):");
  console.log(`RELIEF_FUND_ADDRESS=${relief.address}`);
  console.log(`REPORT_REGISTRY_ADDRESS=${registry.address}`);
  console.log(`DAO_ADDRESS=${dao.address}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
