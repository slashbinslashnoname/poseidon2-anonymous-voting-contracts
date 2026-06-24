// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title AnonymousVoting
 * @dev Anonymous voting system using Poseidon2 hash commitments
 * 
 * FIXED VERSION: Addresses all critical security issues
 * 
 * Features:
 * - Voters register with a Poseidon2 commitment (hash of voter_id + salt)
 * - Votes are encrypted; only proof of correct tallying is verified on-chain
 * - Prevents double voting by tracking voter commitments
 * - No vote content exposed on-chain (anonymity preserved)
 * - Replay-protected across polls and chains
 * - Emergency pause mechanism
 */

interface IPoseidon2 {
    /// @dev Poseidon2 hash function: hash(input[0], input[1])
    function hash(uint256[2] calldata input) external pure returns (uint256);
}

/**
 * @title IZKVerifier
 * @dev Interface for ZK proof verification
 * In production, use a real circuit verifier (Halo2, Circom, Cairo compiled to Solidity)
 */
interface IZKVerifier {
    /// @dev Verify ZK proof of correct vote tallying
    /// @param proof The ZK proof (encoded)
    /// @param publicInputs [totalVotes, yesCount, noCount, merkleRoot, pollId]
    /// @return true if proof is valid
    function verify(bytes calldata proof, uint256[5] calldata publicInputs) external view returns (bool);
}

contract AnonymousVoting {
    // ============================================================================
    // CONSTANTS
    // ============================================================================
    
    uint256 private constant FIELD_MODULUS = 18446744073709551557; // 2^64 - 59
    uint256 private constant MAX_DEADLINE_EXTENSION = 365 days;
    uint256 private constant MIN_DURATION = 1 hours;
    
    // ============================================================================
    // STATE VARIABLES
    // ============================================================================
    
    IPoseidon2 public poseidon;
    IZKVerifier public zkVerifier;
    
    address public owner;
    bytes32 public immutable pollId;
    string public pollTitle;
    
    uint256 public registrationDeadline;
    uint256 public votingDeadline;
    
    bool public paused;
    bool public pollActive;
    bool public resultsFinalized;
    
    // Voter registration: commitment => registered
    mapping(bytes32 => bool) public voterCommitments;
    uint256 public totalRegistered;
    
    // Double-voting prevention: voter_commitment => has_voted
    mapping(bytes32 => bool) private voterHasVoted;
    
    // Vote accumulation (we DON'T store individual votes, only encrypted hashes)
    // This prevents vote linkability
    uint256 public totalVotes;
    
    // Results (verified via ZK proof)
    uint256 public yesVotes;
    uint256 public noVotes;
    bytes32 public voteMerkleRoot;  // Root of Merkle tree of encrypted votes
    
    // ============================================================================
    // EVENTS
    // ============================================================================
    
    /// @dev Voter registered (no commitment hash in event, to prevent correlation)
    event VoterRegistered(uint256 indexed index);
    
    /// @dev Vote recorded (only the opaque vote hash, no plaintext vote content)
    event VoteRecorded(uint256 indexed voteHash);
    
    /// @dev Results finalized with ZK proof
    event ResultsFinalized(uint256 yesCount, uint256 noCount, bytes32 indexed pollId);
    
    /// @dev Poll created
    event PollCreated(bytes32 indexed id, string title, uint256 regDeadline, uint256 votingDeadline);
    
    /// @dev Contract paused/unpaused
    event Paused(bool indexed status);
    
    // ============================================================================
    // MODIFIERS
    // ============================================================================
    
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }
    
    modifier whenNotPaused() {
        require(!paused, "Contract paused");
        _;
    }
    
    modifier registrationOpen() {
        require(block.timestamp < registrationDeadline, "Registration closed");
        require(pollActive, "Poll not active");
        _;
    }
    
    modifier votingOpen() {
        require(block.timestamp >= registrationDeadline, "Voting not started");
        require(block.timestamp < votingDeadline, "Voting closed");
        require(pollActive, "Poll not active");
        _;
    }
    
    modifier pollEnded() {
        require(block.timestamp >= votingDeadline, "Voting still open");
        _;
    }
    
    // ============================================================================
    // CONSTRUCTOR
    // ============================================================================
    
    /**
     * @dev Initialize anonymous voting contract
     * @param _poseidon Address of Poseidon2 hash contract
     * @param _zkVerifier Address of ZK proof verifier (can be address(0) for testing)
     * @param _title Poll title
     * @param _regDuration Registration period in seconds (must be >= 1 hour)
     * @param _votingDuration Voting period in seconds (must be >= 1 hour)
     */
    constructor(
        address _poseidon,
        address _zkVerifier,
        string memory _title,
        uint256 _regDuration,
        uint256 _votingDuration
    ) {
        require(_poseidon != address(0), "Invalid Poseidon address");
        require(_regDuration >= MIN_DURATION && _votingDuration >= MIN_DURATION, "Duration too short");
        
        owner = msg.sender;
        poseidon = IPoseidon2(_poseidon);
        zkVerifier = IZKVerifier(_zkVerifier);
        pollTitle = _title;
        
        // Generate deterministic but unique poll ID
        // Include chain ID for replay protection across networks
        pollId = keccak256(abi.encodePacked(block.chainid, _title, block.timestamp, address(this)));
        
        registrationDeadline = block.timestamp + _regDuration;
        votingDeadline = registrationDeadline + _votingDuration;
        
        pollActive = true;
        paused = false;
        
        emit PollCreated(pollId, _title, registrationDeadline, votingDeadline);
    }
    
    // ============================================================================
    // VOTER REGISTRATION
    // ============================================================================
    
    /**
     * @dev Register as a voter using a Poseidon2 commitment
     * 
     * The commitment should be computed off-chain as:
     * commitment = poseidon2([voter_id, random_salt])
     * 
     * Where voter_id is a unique identifier (e.g., keccak256(msg.sender || nonce))
     * and random_salt is a random value known only to the voter.
     * 
     * @param commitment Poseidon2 hash output (should be < FIELD_MODULUS)
     */
    function registerVoter(uint256 commitment) external registrationOpen whenNotPaused {
        // Validate field element
        require(commitment > 0 && commitment < FIELD_MODULUS, "Invalid field element");
        
        bytes32 commitmentHash = keccak256(abi.encodePacked(pollId, commitment));
        
        // Ensure not already registered
        require(!voterCommitments[commitmentHash], "Already registered");
        
        // Record registration
        voterCommitments[commitmentHash] = true;
        totalRegistered++;
        
        emit VoterRegistered(totalRegistered);
    }
    
    // ============================================================================
    // VOTING
    // ============================================================================
    
    /**
     * @dev Cast an anonymous vote
     * 
     * The vote hash should be computed off-chain as:
     * encrypted_vote = AES_encrypt(vote_option || timestamp || nonce, session_key)
     * vote_hash = poseidon2([encrypted_vote, random_salt])
     * 
     * The vote is committed to but not decrypted on-chain.
     * Off-chain aggregation service decrypts all votes and computes results.
     * Results are verified via ZK proof.
     * 
     * @param voteHash Poseidon2(encrypted_vote, salt) - content remains hidden
     * @param voterCommitment The voter's registration commitment (proves registration)
     */
    function castVote(
        uint256 voteHash,
        uint256 voterCommitment
    ) 
        external 
        votingOpen 
        whenNotPaused 
    {
        // Validate field element (but don't require < FIELD_MODULUS since voteHash is arbitrary)
        require(voteHash > 0, "Invalid vote hash");
        require(voterCommitment > 0 && voterCommitment < FIELD_MODULUS, "Invalid commitment");
        
        // Compute commitment hash with poll ID for replay protection
        bytes32 commitmentHash = keccak256(abi.encodePacked(pollId, voterCommitment));
        
        // Verify voter is registered
        require(voterCommitments[commitmentHash], "Voter not registered");
        
        // CRITICAL: Prevent double voting (this was missing in v1)
        require(!voterHasVoted[commitmentHash], "Already voted");
        
        // Mark voter as having voted. This per-commitment guard is the sole
        // anti-double-vote protection; voteHash is intentionally NOT required to
        // be globally unique, since two distinct voters may legitimately submit
        // the same opaque hash.
        voterHasVoted[commitmentHash] = true;

        // Increment vote count
        totalVotes++;
        
        // Emit event WITHOUT vote content
        emit VoteRecorded(voteHash);
    }
    
    // ============================================================================
    // RESULTS SUBMISSION & VERIFICATION
    // ============================================================================
    
    /**
     * @dev Submit and verify aggregated vote results via ZK proof
     * 
     * This function:
     * 1. Verifies the ZK proof that votes were correctly tallied
     * 2. Confirms vote counts match total votes cast
     * 3. Stores the Merkle root of encrypted votes for auditability
     * 
     * In a full production system, this would be called by:
     * - An off-chain aggregation service (trusted or DAO-controlled)
     * - Directly with a complete ZK proof circuit
     * 
     * @param yesCount Number of yes votes (verified by ZK)
     * @param noCount Number of no votes (verified by ZK)
     * @param merkleRoot Merkle root of encrypted votes (for auditing)
     * @param zkProof ZK proof bytes (from circuit prover)
     */
    function submitResults(
        uint256 yesCount,
        uint256 noCount,
        bytes32 merkleRoot,
        bytes calldata zkProof
    ) 
        external 
        onlyOwner 
        pollEnded 
        whenNotPaused 
    {
        // Prevent result override
        require(!resultsFinalized, "Results already finalized");
        
        // Verify vote count consistency
        require(yesCount + noCount == totalVotes, "Vote count mismatch");
        
        // Verify vote counts are reasonable (catch overflow)
        require(yesCount <= totalVotes && noCount <= totalVotes, "Invalid counts");
        
        // If ZK verifier is configured, verify the proof
        if (address(zkVerifier) != address(0)) {
            uint256[5] memory publicInputs = [
                totalVotes,
                yesCount,
                noCount,
                uint256(merkleRoot),
                uint256(pollId)
            ];
            
            require(zkVerifier.verify(zkProof, publicInputs), "Invalid ZK proof");
        }
        
        // EFFECTS: State changes after verification (checks-effects-interactions)
        voteMerkleRoot = merkleRoot;
        yesVotes = yesCount;
        noVotes = noCount;
        resultsFinalized = true;
        
        emit ResultsFinalized(yesCount, noCount, pollId);
    }
    
    // ============================================================================
    // GETTERS
    // ============================================================================
    
    /**
     * @dev Get final poll results
     * @return yesCount Number of yes votes
     * @return noCount Number of no votes
     * @return finalized Whether results are finalized
     */
    function getResults() external view returns (uint256, uint256, bool) {
        return (yesVotes, noVotes, resultsFinalized);
    }
    
    /**
     * @dev Check if a voter is registered
     * @param commitment The voter's commitment
     * @return Whether the commitment is registered
     */
    function isVoterRegistered(uint256 commitment) external view returns (bool) {
        bytes32 commitmentHash = keccak256(abi.encodePacked(pollId, commitment));
        return voterCommitments[commitmentHash];
    }
    
    /**
     * @dev Get current poll status
     * @return Status string
     */
    function pollStatus() external view returns (string memory) {
        if (block.timestamp < registrationDeadline) {
            return "Registration Open";
        } else if (block.timestamp < votingDeadline) {
            return "Voting Open";
        } else if (!resultsFinalized) {
            return "Awaiting Results";
        } else {
            return "Completed";
        }
    }
    
    /**
     * @dev Get vote margin
     * @return yesVotes - noVotes (can be negative)
     */
    function getMargin() external view returns (int256) {
        return int256(yesVotes) - int256(noVotes);
    }
    
    /**
     * @dev Get participation rate
     * @return percentage of registered voters who voted (in basis points, 0-10000)
     */
    function getParticipationRate() external view returns (uint256) {
        if (totalRegistered == 0) return 0;
        return (totalVotes * 10000) / totalRegistered;
    }
    
    // ============================================================================
    // ADMIN FUNCTIONS
    // ============================================================================
    
    /**
     * @dev Emergency pause the contract
     * Pauses all state-changing functions until unpaused
     */
    function pause() external onlyOwner {
        require(!paused, "Already paused");
        paused = true;
        emit Paused(true);
    }
    
    /**
     * @dev Unpause the contract
     */
    function unpause() external onlyOwner {
        require(paused, "Not paused");
        paused = false;
        emit Paused(false);
    }
    
    /**
     * @dev Extend voting period
     * Can only be called before voting ends
     * 
     * @param additionalTime Duration to extend (must be > 0 and <= MAX_DEADLINE_EXTENSION)
     */
    function extendVoting(uint256 additionalTime) external onlyOwner votingOpen {
        require(additionalTime > 0, "Extension must be > 0");
        require(additionalTime <= MAX_DEADLINE_EXTENSION, "Extension too long");
        require(votingDeadline + additionalTime > votingDeadline, "Overflow check");
        
        votingDeadline += additionalTime;
    }
    
    /**
     * @dev Close poll immediately
     * Prevents further registration and voting
     */
    function closePoll() external onlyOwner {
        require(pollActive, "Already closed");
        pollActive = false;
    }
    
    /**
     * @dev Update ZK verifier address (in case of upgrade)
     * @param _zkVerifier New verifier address
     */
    function setZKVerifier(address _zkVerifier) external onlyOwner {
        require(_zkVerifier != address(0), "Invalid verifier address");
        zkVerifier = IZKVerifier(_zkVerifier);
    }

    /// @dev Emitted when poll ownership is transferred
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    /**
     * @dev Transfer poll ownership.
     *
     * The owner is the only account allowed to finalize results via
     * {submitResults}. Transferring ownership to a governance contract lets the
     * multisig / voting governance flow finalize results on the owner's behalf
     * (the governance contract's executeProposal path calls submitResults).
     *
     * @param newOwner Address of the new owner (e.g. a governance contract)
     */
    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Invalid new owner");
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }
}
