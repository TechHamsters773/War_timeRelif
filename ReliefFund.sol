// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract ReliefFund {
    mapping(address => uint256) public donations;
    uint256 public totalDonations;
    event Donated(address indexed donor, uint256 amount);

    receive() external payable {
        donations[msg.sender] += msg.value;
        totalDonations += msg.value;
        emit Donated(msg.sender, msg.value);
    }

    function donate() external payable {
        donations[msg.sender] += msg.value;
        totalDonations += msg.value;
        emit Donated(msg.sender, msg.value);
    }
}
