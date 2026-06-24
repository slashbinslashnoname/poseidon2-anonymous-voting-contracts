// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title VotingGovernance
 * @dev Abstract contract for governance models
 * 
 * Extend this contract to implement different approval strategies:
 * - MultiSigGovernance: M-of-N signers must approve
 * - VotingGovernanceImpl: Voters vote to approve results
 * - DAOGovernance: DAO token holders vote
 * - TimeLockGovernance: Automatic approval after delay
 */

interface IVotingContract {
    function submitResults(
        uint256 yesCount,
        uint256 noCount,
        bytes32 merkleRoot,
        bytes calldata zkProof
    ) external;
    
    function getVoterCommitment(uint256 voterId) external view returns (bytes32);
    function totalVotes() external view returns (uint256);
}

abstract contract VotingGovernance {
    
    // ============================================================================
    // STATE VARIABLES
    // ============================================================================
    
    IVotingContract public votingContract;
    
    bool public resultsFinalized;
    uint256 public finalYesCount;
    uint256 public finalNoCount;
    bytes32 public finalMerkleRoot;
    
    event ResultsApproved(uint256 yesCount, uint256 noCount);
    event ResultsRejected(uint256 yesCount, uint256 noCount);
    
    // ============================================================================
    // MODIFIERS
    // ============================================================================
    
    modifier resultsNotFinalized() {
        require(!resultsFinalized, "Results already finalized");
        _;
    }
    
    // ============================================================================
    // CONSTRUCTOR
    // ============================================================================
    
    constructor(address _votingContract) {
        require(_votingContract != address(0), "Invalid voting contract");
        votingContract = IVotingContract(_votingContract);
    }
    
    // ============================================================================
    // ABSTRACT FUNCTIONS (Must be implemented by child contracts)
    // ============================================================================
    
    /**
     * @dev Approve result submission
     * 
     * Child contracts implement their own approval logic:
     * - MultiSigGovernance: check signatures
     * - VotingGovernanceImpl: check voter approval
     * - etc.
     */
    function approveResults(
        uint256 yesCount,
        uint256 noCount,
        bytes32 merkleRoot,
        bytes calldata zkProof
    ) external virtual;
    
    /**
     * @dev Get governance type (for UI/frontend to determine interface)
     */
    function governanceType() external pure virtual returns (string memory);
    
    // ============================================================================
    // INTERNAL HELPERS
    // ============================================================================
    
    /**
     * @dev Internal function to finalize results (called by child contracts)
     */
    function _finalize(
        uint256 yesCount,
        uint256 noCount,
        bytes32 merkleRoot,
        bytes calldata zkProof
    ) internal resultsNotFinalized {
        require(yesCount + noCount > 0, "No votes");
        
        finalYesCount = yesCount;
        finalNoCount = noCount;
        finalMerkleRoot = merkleRoot;
        resultsFinalized = true;
        
        // Submit to voting contract
        votingContract.submitResults(yesCount, noCount, merkleRoot, zkProof);
        
        emit ResultsApproved(yesCount, noCount);
    }
    
    /**
     * @dev Reject results
     */
    function _reject(uint256 yesCount, uint256 noCount) internal {
        emit ResultsRejected(yesCount, noCount);
    }
    
    // ============================================================================
    // GETTERS
    // ============================================================================
    
    function getResults() external view returns (uint256, uint256, bool) {
        return (finalYesCount, finalNoCount, resultsFinalized);
    }
}
