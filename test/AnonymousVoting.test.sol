// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../contracts/AnonymousVoting.sol";

/**
 * @title AnonymousVotingTest
 * @dev Comprehensive test suite for Anonymous Voting contract
 * 
 * Run with:
 * forge test
 * forge test --match testName -vv
 * 
 * Coverage:
 * forge coverage
 */

// Mock Poseidon2 implementation
contract MockPoseidon2 {
    function hash(uint256[2] calldata input) external pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(input[0], input[1]))) % (2**64 - 59);
    }
}

// Mock ZK Verifier
contract MockZKVerifier {
    function verify(bytes calldata proof, uint256[5] calldata /* publicInputs */)
        external pure returns (bool)
    {
        // In production, verify actual ZK proof
        // For testing, just check proof is non-empty
        return proof.length > 0;
    }
}

contract AnonymousVotingTest is Test {
    
    AnonymousVoting public voting;
    MockPoseidon2 public poseidon;
    MockZKVerifier public zkVerifier;
    
    address public owner = address(0x1);
    address public voter1 = address(0x2);
    address public voter2 = address(0x3);
    address public voter3 = address(0x4);
    
    uint256 constant REG_DURATION = 1 days;
    uint256 constant VOTING_DURATION = 3 days;
    
    uint256 commitment1 = 12345;
    uint256 commitment2 = 67890;
    uint256 commitment3 = 11111;
    
    uint256 voteHash1 = 98765;
    uint256 voteHash2 = 54321;
    
    function setUp() public {
        poseidon = new MockPoseidon2();
        zkVerifier = new MockZKVerifier();
        
        vm.prank(owner);
        voting = new AnonymousVoting(
            address(poseidon),
            address(zkVerifier),
            "Test Poll",
            REG_DURATION,
            VOTING_DURATION
        );
    }
    
    // ============================================================================
    // REGISTRATION TESTS
    // ============================================================================
    
    function test_registerVoter_success() public {
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        
        assertTrue(voting.isVoterRegistered(commitment1));
        assertEq(voting.totalRegistered(), 1);
    }
    
    function test_registerVoter_multiple() public {
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        
        vm.prank(voter2);
        voting.registerVoter(commitment2);
        
        vm.prank(voter3);
        voting.registerVoter(commitment3);
        
        assertEq(voting.totalRegistered(), 3);
        assertTrue(voting.isVoterRegistered(commitment1));
        assertTrue(voting.isVoterRegistered(commitment2));
        assertTrue(voting.isVoterRegistered(commitment3));
    }
    
    function test_registerVoter_duplicate_fails() public {
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        
        vm.prank(voter1);
        vm.expectRevert("Already registered");
        voting.registerVoter(commitment1);
    }
    
    function test_registerVoter_after_deadline_fails() public {
        // Skip to after registration deadline
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        vm.prank(voter1);
        vm.expectRevert("Registration closed");
        voting.registerVoter(commitment1);
    }
    
    function test_registerVoter_zero_commitment_fails() public {
        vm.prank(voter1);
        vm.expectRevert("Invalid field element");
        voting.registerVoter(0);
    }
    
    function test_registerVoter_when_paused_fails() public {
        vm.prank(owner);
        voting.pause();
        
        vm.prank(voter1);
        vm.expectRevert("Contract paused");
        voting.registerVoter(commitment1);
    }
    
    function test_registerVoter_when_poll_closed_fails() public {
        vm.prank(owner);
        voting.closePoll();
        
        vm.prank(voter1);
        vm.expectRevert("Poll not active");
        voting.registerVoter(commitment1);
    }
    
    // ============================================================================
    // VOTING TESTS
    // ============================================================================
    
    function test_castVote_success() public {
        // Register
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        
        // Skip to voting phase
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        // Vote
        vm.prank(voter1);
        voting.castVote(voteHash1, commitment1);
        
        assertEq(voting.totalVotes(), 1);
    }
    
    function test_castVote_not_registered_fails() public {
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        vm.prank(voter1);
        vm.expectRevert("Voter not registered");
        voting.castVote(voteHash1, commitment1);
    }
    
    function test_castVote_double_vote_fails() public {
        // Register
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        
        // Skip to voting phase
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        // First vote succeeds
        vm.prank(voter1);
        voting.castVote(voteHash1, commitment1);
        assertEq(voting.totalVotes(), 1);
        
        // Second vote fails (CRITICAL TEST - this was missing in v1)
        vm.prank(voter1);
        vm.expectRevert("Already voted");
        voting.castVote(voteHash2, commitment1);
    }
    
    function test_castVote_before_voting_starts_fails() public {
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        
        // Don't skip time, still in registration phase
        vm.prank(voter1);
        vm.expectRevert("Voting not started");
        voting.castVote(voteHash1, commitment1);
    }
    
    function test_castVote_after_voting_ends_fails() public {
        // Register within the registration window
        vm.prank(voter1);
        voting.registerVoter(commitment1);

        // Skip past the voting deadline entirely
        vm.warp(block.timestamp + REG_DURATION + VOTING_DURATION + 1);

        // Casting a vote after voting has closed must revert
        vm.expectRevert("Voting closed");
        vm.prank(voter1);
        voting.castVote(voteHash1, commitment1);
    }
    
    function test_castVote_multiple_voters() public {
        // Register three voters
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        
        vm.prank(voter2);
        voting.registerVoter(commitment2);
        
        vm.prank(voter3);
        voting.registerVoter(commitment3);
        
        // Skip to voting
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        // Each votes once
        vm.prank(voter1);
        voting.castVote(voteHash1, commitment1);
        
        vm.prank(voter2);
        voting.castVote(voteHash2, commitment2);
        
        vm.prank(voter3);
        voting.castVote(voteHash1, commitment3);  // Can reuse voteHash with different commitment
        
        assertEq(voting.totalVotes(), 3);
    }
    
    // ============================================================================
    // RESULTS SUBMISSION TESTS
    // ============================================================================
    
    function test_submitResults_success() public {
        // Setup: Register and vote
        _registerAndVote(3);  // 3 yes, 0 no
        
        // Skip to after voting
        vm.warp(block.timestamp + REG_DURATION + VOTING_DURATION + 1);
        
        // Submit results
        vm.prank(owner);
        bytes32 merkleRoot = bytes32(uint256(0x12345678));
        bytes memory proof = abi.encodePacked("valid_proof");
        
        voting.submitResults(3, 0, merkleRoot, proof);
        
        (uint256 yes, uint256 no, bool finalized) = voting.getResults();
        assertEq(yes, 3);
        assertEq(no, 0);
        assertTrue(finalized);
    }
    
    function test_submitResults_vote_count_mismatch_fails() public {
        _registerAndVote(3);
        vm.warp(block.timestamp + REG_DURATION + VOTING_DURATION + 1);
        
        vm.prank(owner);
        vm.expectRevert("Vote count mismatch");
        voting.submitResults(2, 2, bytes32(0), abi.encodePacked("proof"));  // 2+2 != 3
    }
    
    function test_submitResults_before_voting_ends_fails() public {
        _registerAndVote(3);
        
        // Don't skip, still in voting phase
        vm.prank(owner);
        vm.expectRevert("Voting still open");
        voting.submitResults(3, 0, bytes32(0), abi.encodePacked("proof"));
    }
    
    function test_submitResults_only_owner() public {
        _registerAndVote(3);
        vm.warp(block.timestamp + REG_DURATION + VOTING_DURATION + 1);
        
        vm.prank(voter1);  // Not owner
        vm.expectRevert("Only owner");
        voting.submitResults(3, 0, bytes32(0), abi.encodePacked("proof"));
    }
    
    function test_submitResults_cannot_override() public {
        _registerAndVote(3);
        vm.warp(block.timestamp + REG_DURATION + VOTING_DURATION + 1);
        
        // First submission
        vm.prank(owner);
        voting.submitResults(3, 0, bytes32(0), abi.encodePacked("proof"));
        
        // Second submission should fail
        vm.prank(owner);
        vm.expectRevert("Results already finalized");
        voting.submitResults(3, 0, bytes32(0), abi.encodePacked("proof"));
    }
    
    // ============================================================================
    // ADMIN FUNCTION TESTS
    // ============================================================================
    
    function test_pause_unpause() public {
        assertFalse(voting.paused());
        
        vm.prank(owner);
        voting.pause();
        assertTrue(voting.paused());
        
        vm.prank(owner);
        voting.unpause();
        assertFalse(voting.paused());
    }
    
    function test_pause_only_owner() public {
        vm.prank(voter1);
        vm.expectRevert("Only owner");
        voting.pause();
    }
    
    function test_extendVoting_success() public {
        uint256 originalDeadline = voting.votingDeadline();
        uint256 extension = 1 days;
        
        vm.warp(block.timestamp + REG_DURATION + 1);  // In voting phase
        
        vm.prank(owner);
        voting.extendVoting(extension);
        
        assertEq(voting.votingDeadline(), originalDeadline + extension);
    }
    
    function test_extendVoting_too_long_fails() public {
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        vm.prank(owner);
        vm.expectRevert("Extension too long");
        voting.extendVoting(366 days);  // > MAX_DEADLINE_EXTENSION (365 days)
    }
    
    function test_extendVoting_zero_fails() public {
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        vm.prank(owner);
        vm.expectRevert("Extension must be > 0");
        voting.extendVoting(0);
    }
    
    function test_closePoll() public {
        assertTrue(voting.pollActive());
        
        vm.prank(owner);
        voting.closePoll();
        
        assertFalse(voting.pollActive());
    }
    
    // ============================================================================
    // GETTER TESTS
    // ============================================================================
    
    function test_getResults() public {
        _registerAndVote(2);
        vm.warp(block.timestamp + REG_DURATION + VOTING_DURATION + 1);
        
        vm.prank(owner);
        voting.submitResults(2, 0, bytes32(0), abi.encodePacked("proof"));
        
        (uint256 yes, uint256 no, bool finalized) = voting.getResults();
        assertEq(yes, 2);
        assertEq(no, 0);
        assertTrue(finalized);
    }
    
    function test_pollStatus() public {
        string memory status = voting.pollStatus();
        assertEq(status, "Registration Open");
        
        vm.warp(block.timestamp + REG_DURATION + 1);
        status = voting.pollStatus();
        assertEq(status, "Voting Open");
        
        vm.warp(block.timestamp + VOTING_DURATION + 1);
        status = voting.pollStatus();
        assertEq(status, "Awaiting Results");
    }
    
    function test_getParticipationRate() public {
        // Register 3 voters, but only 2 of them cast a vote
        vm.prank(voter1);
        voting.registerVoter(commitment1);
        vm.prank(voter2);
        voting.registerVoter(commitment2);
        vm.prank(voter3);
        voting.registerVoter(commitment3);

        vm.warp(block.timestamp + REG_DURATION + 1);

        vm.prank(voter1);
        voting.castVote(voteHash1, commitment1);
        vm.prank(voter2);
        voting.castVote(voteHash2, commitment2);

        // 2 / 3 * 10000 = 6666 basis points
        uint256 rate = voting.getParticipationRate();
        assertEq(rate, 6666);
    }
    
    function test_getMargin() public {
        _registerAndVote(3);
        vm.warp(block.timestamp + REG_DURATION + VOTING_DURATION + 1);
        
        vm.prank(owner);
        voting.submitResults(2, 1, bytes32(0), abi.encodePacked("proof"));
        
        int256 margin = voting.getMargin();
        assertEq(margin, 1);  // 2 yes - 1 no = 1
    }
    
    // ============================================================================
    // HELPER FUNCTIONS
    // ============================================================================
    
    function _registerAndVote(uint256 count) internal {
        // Register count voters
        for (uint256 i = 0; i < count; i++) {
            address voter = address(uint160(0x100 + i));
            uint256 commitment = 1000 + i;
            
            vm.prank(voter);
            voting.registerVoter(commitment);
        }
        
        // Skip to voting phase
        vm.warp(block.timestamp + REG_DURATION + 1);
        
        // Each voter votes
        for (uint256 i = 0; i < count; i++) {
            address voter = address(uint160(0x100 + i));
            uint256 commitment = 1000 + i;
            uint256 voteHash = 5000 + i;
            
            vm.prank(voter);
            voting.castVote(voteHash, commitment);
        }
    }
}

/**
 * @title DeploymentGuide
 * 
 * HOW TO DEPLOY:
 * 
 * 1. DEPENDENCIES
 * forge install
 * 
 * 2. COMPILE
 * forge build
 * 
 * 3. TEST
 * forge test -vv
 * 
 * 4. DEPLOY TO TESTNET (Sepolia)
 * 
 * # Step 1: Get Sepolia RPC and private key
 * export SEPOLIA_RPC="https://sepolia.infura.io/v3/YOUR_KEY"
 * export PRIVATE_KEY="0x..."
 * 
 * # Step 2: Deploy dependencies
 * forge create contracts/Poseidon2.sol:Poseidon2 \
 *   --rpc-url $SEPOLIA_RPC \
 *   --private-key $PRIVATE_KEY
 * # Output: "Deployed to: 0xPOSEIDON_ADDRESS"
 * 
 * forge create contracts/ZKVerifier.sol:ZKVerifier \
 *   --rpc-url $SEPOLIA_RPC \
 *   --private-key $PRIVATE_KEY
 * # Output: "Deployed to: 0xZK_VERIFIER_ADDRESS"
 * 
 * # Step 3: Deploy AnonymousVoting
 * forge create contracts/AnonymousVoting.sol:AnonymousVoting \
 *   --rpc-url $SEPOLIA_RPC \
 *   --private-key $PRIVATE_KEY \
 *   --constructor-args \
 *     0xPOSEIDON_ADDRESS \
 *     0xZK_VERIFIER_ADDRESS \
 *     "Ethereum Governance Poll" \
 *     86400 \
 *     259200
 * 
 * # Output: "Deployed to: 0xVOTING_CONTRACT"
 * 
 * 5. VERIFY ON BLOCK EXPLORER
 * forge verify-contract \
 *   0xVOTING_CONTRACT \
 *   contracts/AnonymousVoting.sol:AnonymousVoting \
 *   --etherscan-api-key YOUR_ETHERSCAN_KEY \
 *   --constructor-args $(cast abi-encode "constructor(address,address,string,uint256,uint256)" \
 *     0xPOSEIDON_ADDRESS 0xZK_VERIFIER_ADDRESS "Ethereum Governance Poll" 86400 259200)
 * 
 * 6. INTERACT WITH CONTRACT
 * 
 * # Register as voter
 * cast send 0xVOTING_CONTRACT "registerVoter(uint256)" \
 *   12345 \
 *   --rpc-url $SEPOLIA_RPC \
 *   --private-key $PRIVATE_KEY
 * 
 * # Cast vote
 * cast send 0xVOTING_CONTRACT "castVote(uint256,uint256)" \
 *   98765 \
 *   12345 \
 *   --rpc-url $SEPOLIA_RPC \
 *   --private-key $PRIVATE_KEY
 * 
 * # Check if registered
 * cast call 0xVOTING_CONTRACT "isVoterRegistered(uint256)" \
 *   12345 \
 *   --rpc-url $SEPOLIA_RPC
 * 
 * # Get poll status
 * cast call 0xVOTING_CONTRACT "pollStatus()" \
 *   --rpc-url $SEPOLIA_RPC
 * 
 * # Get results
 * cast call 0xVOTING_CONTRACT "getResults()" \
 *   --rpc-url $SEPOLIA_RPC
 */
