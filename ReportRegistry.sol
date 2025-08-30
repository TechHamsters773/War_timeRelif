// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract ReportRegistry {
    struct Report {
        address author;
        string ipfsHashOrText; // in prod: store IPFS CID (string)
        uint256 timestamp;
    }

    Report[] private reports;
    event ReportSubmitted(uint256 indexed id, address indexed author);

    function submitReport(string calldata ipfsHash) external returns (uint256 id) {
        id = reports.length;
        reports.push(Report(msg.sender, ipfsHash, block.timestamp));
        emit ReportSubmitted(id, msg.sender);
    }

    function getReportsCount() external view returns (uint256) {
        return reports.length;
    }

    function getReport(uint256 id) external view returns (address, string memory, uint256) {
        Report storage r = reports[id];
        return (r.author, r.ipfsHashOrText, r.timestamp);
    }
}
