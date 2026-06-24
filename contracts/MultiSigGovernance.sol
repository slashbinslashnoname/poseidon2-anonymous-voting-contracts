// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./VotingGovernance.sol";

/**
 * @title MultiSigGovernance
 * @dev M-of-N multi-signature governance for voting results
 * 
 * Features:
 * - M signers out of N total required to approve
 * - Timelock before execution
 * - Transparent proposal lifecycle
 */

contract MultiSigGovernance is VotingGovernance {
    
    // ============================================================================
    // STATE VARIABLES
    // ============================================================================
    
    address[] public signers;
    mapping(address => bool) public isSigner;
    
    uint256 public requiredSignatures;
    uint256 public timelockDuration;
    
    // Proposal tracking
    struct Proposal {
        uint256 yesCount;
        uint256 noCount;
        bytes32 merkleRoot;
        bytes zkProof;
        uint256 approvalsCount;
        uint256 createdAt;
        bool executed;
        bool rejected;
        mapping(address => bool) approvals;
    }
    
    Proposal public currentProposal;
    bool public proposalActive;
    
    event ProposalCreated(uint256 yesCount, uint256 noCount);
    event ProposalApproved(address indexed signer);
    event ProposalExecuted();
    event ProposalRejected();
    
    // ============================================================================
    // CONSTRUCTOR
    // ============================================================================
    
    /**
     * @dev Initialize multi-sig governance
     * @param _votingContract Address of AnonymousVoting contract
     * @param _signers Array of signer addresses
     * @param _requiredSignatures Number of signatures required
     * @param _timelockDuration Time to wait before execution
     */
    constructor(
        address _votingContract,
        address[] memory _signers,
        uint256 _requiredSignatures,
        uint256 _timelockDuration
    ) VotingGovernance(_votingContract) {
        require(_signers.length > 0, "Need at least 1 signer");
        require(
            _requiredSignatures > 0 && _requiredSignatures <= _signers.length,
            "Invalid required signatures"
        );

        for (uint256 i = 0; i < _signers.length; i++) {
            require(_signers[i] != address(0), "Invalid signer");
            require(!isSigner[_signers[i]], "Duplicate signer");
            signers.push(_signers[i]);
            isSigner[_signers[i]] = true;
        }

        requiredSignatures = _requiredSignatures;
        timelockDuration = _timelockDuration;
    }
    
    // ============================================================================
    // GOVERNANCE FUNCTIONS
    // ============================================================================
    
    /**
     * @dev Create proposal to approve results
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
        currentProposal.approvalsCount = 0;
        currentProposal.createdAt = block.timestamp;
        currentProposal.executed = false;
        currentProposal.rejected = false;
        
        proposalActive = true;
        
        emit ProposalCreated(yesCount, noCount);
    }
    
    /**
     * @dev Signer approves current proposal
     */
    function approveProposal() external {
        require(isSigner[msg.sender], "Only signers");
        require(proposalActive, "No active proposal");
        require(!currentProposal.rejected, "Proposal rejected");
        require(!currentProposal.approvals[msg.sender], "Already approved");
        
        currentProposal.approvals[msg.sender] = true;
        currentProposal.approvalsCount++;
        
        emit ProposalApproved(msg.sender);
    }
    
    /**
     * @dev Execute proposal (after timelock + enough approvals)
     */
    function executeProposal() external {
        require(proposalActive, "No active proposal");
        require(!resultsFinalized, "Results already finalized");
        require(!currentProposal.rejected, "Proposal rejected");
        require(
            currentProposal.approvalsCount >= requiredSignatures,
            "Not enough approvals"
        );
        require(
            block.timestamp >= currentProposal.createdAt + timelockDuration,
            "Timelock not passed"
        );
        
        // Execute via abstract function (external self-call satisfies the
        // address(this) guard in approveResults)
        this.approveResults(
            currentProposal.yesCount,
            currentProposal.noCount,
            currentProposal.merkleRoot,
            currentProposal.zkProof
        );
        
        currentProposal.executed = true;
        proposalActive = false;
        
        emit ProposalExecuted();
    }
    
    /**
     * @dev Reject proposal
     */
    function rejectProposal() external {
        require(isSigner[msg.sender], "Only signers");
        require(proposalActive, "No active proposal");
        
        currentProposal.rejected = true;
        proposalActive = false;
        
        emit ProposalRejected();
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
        // Only callable from executeProposal
        require(msg.sender == address(this), "Only via executeProposal");
        _finalize(yesCount, noCount, merkleRoot, zkProof);
    }
    
    function governanceType() external pure override returns (string memory) {
        return "MULTISIG";
    }
    
    // ============================================================================
    // GETTERS
    // ============================================================================
    
    function getSigners() external view returns (address[] memory) {
        return signers;
    }
    
    function getSignerCount() external view returns (uint256) {
        return signers.length;
    }
    
    function getProposalStatus() external view returns (
        uint256 yesCount,
        uint256 noCount,
        uint256 approvals,
        uint256 required,
        uint256 timelockRemaining,
        bool active,
        bool executed,
        bool rejected
    ) {
        return (
            currentProposal.yesCount,
            currentProposal.noCount,
            currentProposal.approvalsCount,
            requiredSignatures,
            block.timestamp >= currentProposal.createdAt + timelockDuration
                ? 0
                : currentProposal.createdAt + timelockDuration - block.timestamp,
            proposalActive,
            currentProposal.executed,
            currentProposal.rejected
        );
    }
    
    function hasApproved(address signer) external view returns (bool) {
        return currentProposal.approvals[signer];
    }
}
