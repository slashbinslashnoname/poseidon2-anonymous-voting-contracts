// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import {DAORegistry} from "../contracts/DAORegistry.sol";
import {MultisigWallet} from "../contracts/MultisigWallet.sol";

contract DAORegistryTest is Test {
    DAORegistry registry;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        registry = new DAORegistry();
    }

    function test_register_and_browse_daos() public {
        vm.prank(alice);
        uint256 id0 = registry.registerDAO(
            "Alice DAO",
            DAORegistry.GovType.MULTISIG,
            address(0x1),
            address(0x1),
            address(0)
        );
        vm.prank(bob);
        uint256 id1 = registry.registerDAO(
            "Bob DAO",
            DAORegistry.GovType.TOKEN,
            address(0x2),
            address(0x3),
            address(0x4)
        );

        assertEq(id0, 0);
        assertEq(id1, 1);
        assertEq(registry.daoCount(), 2);

        // Handles are reserved case-insensitively.
        assertEq(registry.idByName("alice dao"), 0);
        assertFalse(registry.nameAvailable("ALICE DAO"));
        vm.prank(alice);
        vm.expectRevert("name taken");
        registry.registerDAO("Alice DAO", DAORegistry.GovType.MULTISIG, address(0x9), address(0x9), address(0));

        DAORegistry.DAO[] memory all = registry.getAllDAOs();
        assertEq(all.length, 2);
        assertEq(all[0].name, "Alice DAO");
        assertEq(all[1].creator, bob);
        assertEq(uint8(all[1].govType), uint8(DAORegistry.GovType.TOKEN));
    }

    function test_register_poll_only_creator() public {
        vm.prank(alice);
        uint256 id = registry.registerDAO(
            "Alice DAO",
            DAORegistry.GovType.MULTISIG,
            address(0x1),
            address(0x1),
            address(0)
        );

        vm.prank(bob);
        vm.expectRevert("only creator");
        registry.registerPoll(id, address(0xDEAD), "QmProposal");

        vm.prank(alice);
        registry.registerPoll(id, address(0xDEAD), "QmProposal");
        address[] memory polls = registry.getPolls(id);
        assertEq(polls.length, 1);
        assertEq(polls[0], address(0xDEAD));
        assertEq(registry.pollProposalCid(address(0xDEAD)), "QmProposal");
    }
}

contract MultisigWalletTest is Test {
    MultisigWallet wallet;
    address a = address(0xA1);
    address b = address(0xB2);
    address c = address(0xC3);
    address payee = address(0xCAFE);

    function setUp() public {
        address[] memory owners = new address[](3);
        owners[0] = a;
        owners[1] = b;
        owners[2] = c;
        wallet = new MultisigWallet(owners, 2); // 2-of-3
        vm.deal(address(wallet), 10 ether);
    }

    function test_2of3_execute_transfer() public {
        // a submits (auto-confirms = 1 confirmation)
        vm.prank(a);
        uint256 txId = wallet.submit(payee, 1 ether, "");

        // not enough confirmations yet
        vm.prank(a);
        vm.expectRevert("not enough confirmations");
        wallet.execute(txId);

        // b confirms -> 2 confirmations
        vm.prank(b);
        wallet.confirm(txId);

        uint256 before = payee.balance;
        vm.prank(c);
        wallet.execute(txId);
        assertEq(payee.balance, before + 1 ether);
        assertEq(address(wallet).balance, 9 ether);
    }

    function test_non_owner_cannot_submit() public {
        vm.prank(payee);
        vm.expectRevert("not an owner");
        wallet.submit(payee, 1 ether, "");
    }

    function test_revoke_drops_confirmation() public {
        vm.prank(a);
        uint256 txId = wallet.submit(payee, 1 ether, "");
        vm.prank(a);
        wallet.revoke(txId);
        vm.prank(b);
        wallet.confirm(txId);
        // only b confirmed now (1) -> below threshold
        vm.prank(b);
        vm.expectRevert("not enough confirmations");
        wallet.execute(txId);
    }
}
