// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title MultisigWallet
 * @notice A minimal Safe-style M-of-N multisig that acts as a DAO's executor:
 *         it owns the DAO's polls and executes arbitrary transactions once
 *         enough owners confirm.
 *
 * Typical use: to finalize a poll, an owner submits a transaction calling the
 * poll's submitResults(...), other owners confirm, and any owner executes once
 * the confirmation threshold is met.
 */
contract MultisigWallet {
    address[] private owners;
    mapping(address => bool) public isOwner;
    uint256 public threshold;

    struct Transaction {
        address to;
        uint256 value;
        bytes data;
        bool executed;
        uint256 confirmations;
    }

    Transaction[] private transactions;
    mapping(uint256 => mapping(address => bool)) public confirmedBy;

    event Deposit(address indexed sender, uint256 amount);
    event Submit(uint256 indexed txId, address indexed to, uint256 value, bytes data);
    event Confirm(uint256 indexed txId, address indexed owner);
    event Revoke(uint256 indexed txId, address indexed owner);
    event Execute(uint256 indexed txId);

    modifier onlyOwner() {
        require(isOwner[msg.sender], "not an owner");
        _;
    }

    constructor(address[] memory _owners, uint256 _threshold) {
        require(_owners.length > 0, "no owners");
        require(_threshold > 0 && _threshold <= _owners.length, "bad threshold");
        for (uint256 i = 0; i < _owners.length; i++) {
            address o = _owners[i];
            require(o != address(0), "zero owner");
            require(!isOwner[o], "duplicate owner");
            isOwner[o] = true;
            owners.push(o);
        }
        threshold = _threshold;
    }

    receive() external payable {
        emit Deposit(msg.sender, msg.value);
    }

    /// @notice Submit a transaction (auto-confirmed by the submitter).
    function submit(address to, uint256 value, bytes calldata data)
        external
        onlyOwner
        returns (uint256 txId)
    {
        txId = transactions.length;
        transactions.push(
            Transaction({to: to, value: value, data: data, executed: false, confirmations: 0})
        );
        emit Submit(txId, to, value, data);
        _confirm(txId);
    }

    function confirm(uint256 txId) external onlyOwner {
        _confirm(txId);
    }

    function _confirm(uint256 txId) internal {
        require(txId < transactions.length, "no tx");
        require(!transactions[txId].executed, "executed");
        require(!confirmedBy[txId][msg.sender], "already confirmed");
        confirmedBy[txId][msg.sender] = true;
        transactions[txId].confirmations += 1;
        emit Confirm(txId, msg.sender);
    }

    function revoke(uint256 txId) external onlyOwner {
        require(txId < transactions.length, "no tx");
        require(!transactions[txId].executed, "executed");
        require(confirmedBy[txId][msg.sender], "not confirmed");
        confirmedBy[txId][msg.sender] = false;
        transactions[txId].confirmations -= 1;
        emit Revoke(txId, msg.sender);
    }

    function execute(uint256 txId) external onlyOwner {
        require(txId < transactions.length, "no tx");
        Transaction storage t = transactions[txId];
        require(!t.executed, "executed");
        require(t.confirmations >= threshold, "not enough confirmations");
        t.executed = true;
        (bool ok, ) = t.to.call{value: t.value}(t.data);
        require(ok, "tx reverted");
        emit Execute(txId);
    }

    // ── Views ────────────────────────────────────────────────────────────────
    function getOwners() external view returns (address[] memory) {
        return owners;
    }

    function ownerCount() external view returns (uint256) {
        return owners.length;
    }

    function transactionCount() external view returns (uint256) {
        return transactions.length;
    }

    function getTransaction(uint256 txId)
        external
        view
        returns (
            address to,
            uint256 value,
            bytes memory data,
            bool executed,
            uint256 confirmations
        )
    {
        Transaction storage t = transactions[txId];
        return (t.to, t.value, t.data, t.executed, t.confirmations);
    }
}
