// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title DAORegistry
 * @notice On-chain, permissionless registry of DAOs and the polls created under
 *         them. Lets any user browse every DAO that has ever been created,
 *         regardless of which client created it.
 *
 * The heavy contracts (governance, executor, token, polls) are deployed by the
 * client; this registry only records pointers + metadata so DAOs are globally
 * discoverable and enumerable.
 */
contract DAORegistry {
    enum GovType {
        MULTISIG,
        TOKEN
    }

    struct DAO {
        string name;
        GovType govType;
        address governance; // multisig wallet OR token Governor
        address executor; // owns polls & runs actions: multisig wallet OR timelock
        address token; // address(0) for multisig DAOs
        address creator;
        uint64 createdAt;
    }

    DAO[] private daos;
    mapping(uint256 => address[]) private daoPolls;
    /// @notice IPFS CID of each poll's proposal markdown (poll address => cid).
    mapping(address => string) public pollProposalCid;

    // Reserved, unique name handles (case-insensitive).
    mapping(bytes32 => bool) private handleTaken;
    mapping(bytes32 => uint256) private handleToId;

    event DAOCreated(
        uint256 indexed id,
        string name,
        uint8 govType,
        address indexed creator,
        address governance,
        address executor
    );
    event PollCreated(uint256 indexed daoId, address indexed poll);

    /// @notice Lowercase a-z handle hash so names are reserved case-insensitively.
    function handleHash(string memory name) public pure returns (bytes32) {
        bytes memory b = bytes(name);
        for (uint256 i = 0; i < b.length; i++) {
            if (b[i] >= 0x41 && b[i] <= 0x5A) {
                b[i] = bytes1(uint8(b[i]) + 32); // A-Z -> a-z
            }
        }
        return keccak256(b);
    }

    /// @notice True if a DAO name/handle has not been reserved yet.
    function nameAvailable(string calldata name) external view returns (bool) {
        return !handleTaken[handleHash(name)];
    }

    /// @notice Resolve a reserved handle to its DAO id (reverts if not taken).
    function idByName(string calldata name) external view returns (uint256) {
        bytes32 h = handleHash(name);
        require(handleTaken[h], "no such handle");
        return handleToId[h];
    }

    /// @notice Register a freshly-deployed DAO with a unique name handle.
    function registerDAO(
        string calldata name,
        GovType govType,
        address governance,
        address executor,
        address token
    ) external returns (uint256 id) {
        require(governance != address(0) && executor != address(0), "zero address");
        require(bytes(name).length > 0, "empty name");
        bytes32 h = handleHash(name);
        require(!handleTaken[h], "name taken");
        id = daos.length;
        handleTaken[h] = true;
        handleToId[h] = id;
        daos.push(
            DAO({
                name: name,
                govType: govType,
                governance: governance,
                executor: executor,
                token: token,
                creator: msg.sender,
                createdAt: uint64(block.timestamp)
            })
        );
        emit DAOCreated(id, name, uint8(govType), msg.sender, governance, executor);
    }

    /// @notice Register a poll under a DAO with its proposal markdown CID (creator only).
    function registerPoll(uint256 daoId, address poll, string calldata proposalCid) external {
        require(daoId < daos.length, "no dao");
        require(msg.sender == daos[daoId].creator, "only creator");
        require(poll != address(0), "zero poll");
        daoPolls[daoId].push(poll);
        pollProposalCid[poll] = proposalCid;
        emit PollCreated(daoId, poll);
    }

    function daoCount() external view returns (uint256) {
        return daos.length;
    }

    function getDAO(uint256 id) external view returns (DAO memory) {
        require(id < daos.length, "no dao");
        return daos[id];
    }

    /// @notice All DAOs (small registries — fine to return in one call).
    function getAllDAOs() external view returns (DAO[] memory) {
        return daos;
    }

    function getPolls(uint256 daoId) external view returns (address[] memory) {
        return daoPolls[daoId];
    }

    function pollCount(uint256 daoId) external view returns (uint256) {
        return daoPolls[daoId].length;
    }
}
