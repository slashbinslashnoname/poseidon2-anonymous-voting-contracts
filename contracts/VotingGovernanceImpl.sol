// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./VotingGovernance.sol";

/**
 * @title VotingGovernanceImpl
 * @dev Pure voting governance - Voters approve results via voting
 * 
 * Features:
 * - Voters vote to approve or reject results
 * - Threshold-based approval (e.g., 50% of voters)
 * - No separate multi-sig needed
 * - Fully decentralized governance
 */

contract VotingGovernanceImpl is VotingGovernance {
    
    // ============================================================================
    // STATE VARIABLES
    // ============================================================================
    
    uint256 public approvalThreshold;  // In basis points (5000 = 50%)
    bool public requireAllVotesCounted;
    
    // Governance vote tracking
    struct Proposal {
        uint256 yesCount;
        uint256 noCount;
        bytes32 merkleRoot;
        bytes zkProof;
        uint256 approveVotes;
        uint256 rejectVotes;
        uint256 createdAt;
        bool executed;
        mapping(bytes32 => bool) hasVoted;  // voter commitment => has voted
    }
    
    Proposal public currentProposal;
    bool public proposalActive;
    
    event ProposalCreated(uint256 yesCount, uint256 noCount);
    event GovernanceVoteCast(bool approve);
    event GovernanceVoteFinalized(bool approved);
    
    // ============================================================================
    // CONSTRUCTOR
    // ============================================================================
    
    /**
     * @dev Initialize voting governance
     * @param _votingContract Address of AnonymousVoting contract
     * @param _approvalThreshold Approval threshold in basis points (5000 = 50%)
     * @param _requireAllVotesCounted Whether to require all poll votes before approval voting
     */
    constructor(
        address _votingContract,
        uint256 _approvalThreshold,
        bool _requireAllVotesCounted
    ) VotingGovernance(_votingContract) {
        require(_approvalThreshold > 0 && _approvalThreshold <= 10000, "Invalid threshold");
        
        approvalThreshold = _approvalThreshold;
        requireAllVotesCounted = _requireAllVotesCounted;
    }
    
    // ============================================================================
    // GOVERNANCE FUNCTIONS
    // ============================================================================
    
    /**
     * @dev Create proposal for results approval
     */
    function proposeResults(
        uint256 yesCount,
        uint256 noCount,
        bytes32 merkleRoot,
        bytes calldata zkProof
    ) external {
        require(!proposalActive, "Proposal already active");
        require(!resultsFinalized, "Results already finalized");
        
        currentProposal.yesCount = yesCount;
        currentProposal.noCount = noCount;
        currentProposal.merkleRoot = merkleRoot;
        currentProposal.zkProof = zkProof;
        currentProposal.approveVotes = 0;
        currentProposal.rejectVotes = 0;
        currentProposal.createdAt = block.timestamp;
        currentProposal.executed = false;
        
        proposalActive = true;
        
        emit ProposalCreated(yesCount, noCount);
    }
    
    /**
     * @dev Vote on governance proposal (voters approve/reject results)
     * @param voterCommitment The voter's Poseidon2 commitment
     * @param approve Whether voter approves results
     */
    function voteOnGovernance(bytes32 voterCommitment, bool approve) external {
        require(proposalActive, "No active proposal");
        require(!resultsFinalized, "Results already finalized");
        require(!currentProposal.hasVoted[voterCommitment], "Already voted");
        
        currentProposal.hasVoted[voterCommitment] = true;
        
        if (approve) {
            currentProposal.approveVotes++;
        } else {
            currentProposal.rejectVotes++;
        }
        
        emit GovernanceVoteCast(approve);
        
        // Check if threshold reached
        _checkThreshold();
    }
    
    /**
     * @dev Check if approval threshold reached and finalize if so
     */
    function _checkThreshold() internal {
        uint256 totalGovernanceVotes = currentProposal.approveVotes + currentProposal.rejectVotes;
        uint256 totalPollVotes = currentProposal.yesCount + currentProposal.noCount;
        
        // Require minimum number of governance votes
        uint256 requiredVotes = (totalPollVotes * approvalThreshold) / 10000;
        
        if (currentProposal.approveVotes >= requiredVotes) {
            // Approved
            _finalizeProposal(true);
        } else if (totalGovernanceVotes > 0 && totalGovernanceVotes - currentProposal.approveVotes >= requiredVotes) {
            // Rejected (more rejects than needed for approval)
            _finalizeProposal(false);
        }
    }
    
    /**
     * @dev Manually finalize proposal if threshold checking isn't automatic
     */
    function finalizeProposal() external {
        require(proposalActive, "No active proposal");
        require(!resultsFinalized, "Results already finalized");
        
        uint256 totalPollVotes = currentProposal.yesCount + currentProposal.noCount;
        uint256 requiredVotes = (totalPollVotes * approvalThreshold) / 10000;
        
        bool approved = currentProposal.approveVotes >= requiredVotes;
        _finalizeProposal(approved);
    }
    
    /**
     * @dev Internal function to finalize proposal
     */
    function _finalizeProposal(bool approved) internal {
        proposalActive = false;
        
        if (approved) {
            this.approveResults(
                currentProposal.yesCount,
                currentProposal.noCount,
                currentProposal.merkleRoot,
                currentProposal.zkProof
            );
        } else {
            _reject(currentProposal.yesCount, currentProposal.noCount);
        }
        
        emit GovernanceVoteFinalized(approved);
    }
    
    // ============================================================================
    // OVERRIDE ABSTRACT FUNCTIONS
    // ============================================================================
    
    function approveResults(
        uint256 yesCount,
        uint256 noCount,
        bytes32 merkleRoot,
        bytes calldata zkProof
    ) external override {
        require(msg.sender == address(this), "Only via finalization");
        _finalize(yesCount, noCount, merkleRoot, zkProof);
    }
    
    function governanceType() external pure override returns (string memory) {
        return "VOTING";
    }
    
    // ============================================================================
    // GETTERS
    // ============================================================================
    
    function getProposalStatus() external view returns (
        uint256 yesCount,
        uint256 noCount,
        uint256 approveVotes,
        uint256 rejectVotes,
        uint256 requiredVotes,
        bool active
    ) {
        uint256 totalPollVotes = currentProposal.yesCount + currentProposal.noCount;
        uint256 required = (totalPollVotes * approvalThreshold) / 10000;
        
        return (
            currentProposal.yesCount,
            currentProposal.noCount,
            currentProposal.approveVotes,
            currentProposal.rejectVotes,
            required,
            proposalActive
        );
    }
    
    function getApprovalThresholdPercent() external view returns (uint256) {
        return approvalThreshold / 100;  // Convert to percent
    }
    
    function hasVotedOnGovernance(bytes32 voterCommitment) external view returns (bool) {
        return currentProposal.hasVoted[voterCommitment];
    }
}
