// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract DAO {
    struct Proposal {
        address proposer;
        string description;
        uint256 endTime;
        uint256 yesVotes;
        uint256 noVotes;
        bool executed;
        mapping(address => bool) voted;
    }

    Proposal[] private proposals;
    event ProposalCreated(uint256 indexed id, address indexed proposer, string description, uint256 endTime);
    event Voted(uint256 indexed id, address indexed voter, bool support);
    event Executed(uint256 indexed id, bool passed);

    modifier active(uint256 id) { require(block.timestamp < proposals[id].endTime, "Ended"); _; }
    modifier ended(uint256 id) { require(block.timestamp >= proposals[id].endTime, "Not ended"); _; }

    function createProposal(string calldata description, uint256 votingPeriodSeconds) external returns (uint256 id) {
        id = proposals.length;
        proposals.push();
        Proposal storage p = proposals[id];
        p.proposer = msg.sender;
        p.description = description;
        p.endTime = block.timestamp + votingPeriodSeconds;
        emit ProposalCreated(id, msg.sender, description, p.endTime);
    }

    function vote(uint256 id, bool support) external active(id) {
        Proposal storage p = proposals[id];
        require(!p.voted[msg.sender], "Already voted");
        p.voted[msg.sender] = true;
        if (support) p.yesVotes++; else p.noVotes++;
        emit Voted(id, msg.sender, support);
    }

    function executeProposal(uint256 id) external ended(id) {
        Proposal storage p = proposals[id];
        require(!p.executed, "Executed");
        p.executed = true;
        bool passed = p.yesVotes > p.noVotes;
        emit Executed(id, passed);
    }

    // helpers (view)
    function getProposal(uint256 id) external view returns (
        address proposer, string memory description, uint256 endTime, uint256 yesVotes, uint256 noVotes, bool executed
    ) {
        Proposal storage p = proposals[id];
        return (p.proposer, p.description, p.endTime, p.yesVotes, p.noVotes, p.executed);
    }

    function proposalsCount() external view returns (uint256) {
        return proposals.length;
    }
}
