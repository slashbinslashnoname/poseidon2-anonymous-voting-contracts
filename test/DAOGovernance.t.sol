// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import {GovernanceToken} from "../contracts/GovernanceToken.sol";
import {TokenSale} from "../contracts/TokenSale.sol";
import {DAOGovernor} from "../contracts/DAOGovernor.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IGovernor} from "@openzeppelin/contracts/governance/IGovernor.sol";

contract DAOGovernanceTest is Test {
    GovernanceToken token;
    TimelockController timelock;
    DAOGovernor governor;

    address admin = address(0xA11CE);
    address voter = address(0xB0B);
    address payee = address(0xCAFE);

    uint48 constant VOTING_DELAY = 1; // blocks
    uint32 constant VOTING_PERIOD = 50; // blocks
    uint256 constant MIN_DELAY = 2; // seconds

    function setUp() public {
        vm.startPrank(admin);
        token = new GovernanceToken("DAO Token", "DAO", admin);

        address[] memory empty = new address[](0);
        timelock = new TimelockController(MIN_DELAY, empty, empty, admin);

        governor = new DAOGovernor(token, timelock, VOTING_DELAY, VOTING_PERIOD, 0, 4);

        // Wire roles: governor can propose; anyone can execute.
        timelock.grantRole(timelock.PROPOSER_ROLE(), address(governor));
        timelock.grantRole(timelock.CANCELLER_ROLE(), address(governor));
        timelock.grantRole(timelock.EXECUTOR_ROLE(), address(0));

        // Give the voter weight and fund the treasury (timelock).
        token.mint(voter, 1000e18);
        vm.stopPrank();

        vm.prank(voter);
        token.delegate(voter); // activate voting power

        vm.roll(block.number + 1); // checkpoint delegation
        vm.deal(address(timelock), 10 ether); // treasury balance
    }

    function test_full_proposal_executes_treasury_transfer() public {
        // Proposal: send 1 ETH from the treasury (timelock) to payee.
        address[] memory targets = new address[](1);
        uint256[] memory values = new uint256[](1);
        bytes[] memory calldatas = new bytes[](1);
        targets[0] = payee;
        values[0] = 1 ether;
        calldatas[0] = "";
        string memory description = "Pay 1 ETH to contributor";

        vm.prank(voter);
        uint256 proposalId = governor.propose(targets, values, calldatas, description);

        // Pending -> Active
        vm.roll(block.number + VOTING_DELAY + 1);
        assertEq(uint256(governor.state(proposalId)), uint256(IGovernor.ProposalState.Active));

        // Vote For (support = 1)
        vm.prank(voter);
        governor.castVote(proposalId, 1);

        // Finish voting period -> Succeeded
        vm.roll(block.number + VOTING_PERIOD + 1);
        assertEq(uint256(governor.state(proposalId)), uint256(IGovernor.ProposalState.Succeeded));

        // Queue in timelock
        bytes32 descHash = keccak256(bytes(description));
        governor.queue(targets, values, calldatas, descHash);
        assertEq(uint256(governor.state(proposalId)), uint256(IGovernor.ProposalState.Queued));

        // Wait out the timelock, then execute
        vm.warp(block.timestamp + MIN_DELAY + 1);
        uint256 before = payee.balance;
        governor.execute(targets, values, calldatas, descHash);

        assertEq(uint256(governor.state(proposalId)), uint256(IGovernor.ProposalState.Executed));
        assertEq(payee.balance, before + 1 ether);
        assertEq(address(timelock).balance, 9 ether);
    }

    function test_quorum_not_met_defeats_proposal() public {
        // Mint a whale who never votes, so the single voter can't reach 4% quorum.
        vm.prank(admin);
        token.mint(address(0xDEAD), 1_000_000e18);

        address[] memory targets = new address[](1);
        uint256[] memory values = new uint256[](1);
        bytes[] memory calldatas = new bytes[](1);
        targets[0] = payee;
        values[0] = 1 ether;
        calldatas[0] = "";

        vm.prank(voter);
        uint256 proposalId = governor.propose(targets, values, calldatas, "no quorum");

        vm.roll(block.number + VOTING_DELAY + 1);
        vm.prank(voter);
        governor.castVote(proposalId, 1);
        vm.roll(block.number + VOTING_PERIOD + 1);

        assertEq(uint256(governor.state(proposalId)), uint256(IGovernor.ProposalState.Defeated));
    }
}

contract TokenSaleTest is Test {
    GovernanceToken token;
    TokenSale sale;

    address admin = address(0xA11CE);
    address treasury = address(0x7);
    address buyer = address(0xB0B);

    uint64 start;
    uint64 end;

    function setUp() public {
        start = uint64(block.timestamp + 100);
        end = uint64(block.timestamp + 1000);

        vm.startPrank(admin);
        token = new GovernanceToken("DAO Token", "DAO", admin);
        // price: 0.001 ETH per token
        sale = new TokenSale(address(token), 0.001 ether, start, end, treasury, admin);
        token.mint(address(sale), 1000e18); // fund the sale (dynamic supply)
        vm.stopPrank();

        vm.deal(buyer, 100 ether);
    }

    function test_buy_within_window() public {
        vm.warp(start + 1);
        assertTrue(sale.isOpen());

        vm.prank(buyer);
        sale.buy{value: 1 ether}();

        // 1 ETH / 0.001 = 1000 tokens, but only 1000 available -> exactly buys all
        assertEq(token.balanceOf(buyer), 1000e18);
        assertEq(sale.totalRaised(), 1 ether);
        assertEq(sale.available(), 0);
    }

    function test_buy_before_start_reverts() public {
        vm.prank(buyer);
        vm.expectRevert("not started");
        sale.buy{value: 1 ether}();
    }

    function test_finalize_sends_proceeds_and_sweeps() public {
        vm.warp(start + 1);
        vm.prank(buyer);
        sale.buy{value: 0.5 ether}(); // 500 tokens

        vm.warp(end + 1);
        vm.prank(admin);
        sale.finalize(admin); // unsold back to admin

        assertEq(treasury.balance, 0.5 ether);
        assertEq(token.balanceOf(admin), 500e18); // 500 unsold swept back
        assertTrue(sale.finalized());
    }
}
