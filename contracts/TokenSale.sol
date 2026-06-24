// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/**
 * @title TokenSale
 * @notice Timed public sale for a GovernanceToken.
 *
 * - Timing:        sale is only open between [startTime, endTime].
 * - Dynamic supply: the token owner can mint more tokens to this contract at any
 *                   time to increase what's available; `available()` reflects it.
 * - Price:         fixed wei-per-whole-token, adjustable by the owner.
 * - End/distribute: after endTime the owner finalizes — proceeds go to the
 *                   treasury and any unsold tokens are swept to a chosen address.
 *
 * Tokens are pre-funded to this contract (owner mints to it); buyers receive
 * tokens immediately on purchase.
 */
contract TokenSale is Ownable, ReentrancyGuard {
    IERC20 public immutable token;
    address public treasury;
    uint256 public pricePerToken; // wei required to buy 1e18 (one whole) token
    uint64 public startTime;
    uint64 public endTime;
    uint256 public totalSold;
    uint256 public totalRaised;
    bool public finalized;

    event Purchased(address indexed buyer, uint256 tokenAmount, uint256 paid);
    event PriceUpdated(uint256 price);
    event WindowUpdated(uint64 startTime, uint64 endTime);
    event Finalized(uint256 proceeds, uint256 unsoldReturned);

    constructor(
        address token_,
        uint256 pricePerToken_,
        uint64 startTime_,
        uint64 endTime_,
        address treasury_,
        address owner_
    ) Ownable(owner_) {
        require(token_ != address(0) && treasury_ != address(0), "zero address");
        require(endTime_ > startTime_, "bad window");
        require(pricePerToken_ > 0, "price = 0");
        token = IERC20(token_);
        pricePerToken = pricePerToken_;
        startTime = startTime_;
        endTime = endTime_;
        treasury = treasury_;
    }

    /// @notice Tokens currently held by the sale and available to buy.
    function available() public view returns (uint256) {
        return token.balanceOf(address(this));
    }

    /// @notice True while the sale window is open.
    function isOpen() public view returns (bool) {
        return block.timestamp >= startTime && block.timestamp <= endTime && !finalized;
    }

    /// @notice Buy tokens with ETH at the current price.
    function buy() external payable nonReentrant {
        require(block.timestamp >= startTime, "not started");
        require(block.timestamp <= endTime, "ended");
        require(!finalized, "finalized");
        require(msg.value > 0, "no ETH sent");

        uint256 amount = (msg.value * 1e18) / pricePerToken;
        require(amount > 0, "amount too small");
        require(available() >= amount, "sold out");

        totalSold += amount;
        totalRaised += msg.value;
        require(token.transfer(msg.sender, amount), "token transfer failed");
        emit Purchased(msg.sender, amount, msg.value);
    }

    function setPrice(uint256 newPrice) external onlyOwner {
        require(newPrice > 0, "price = 0");
        pricePerToken = newPrice;
        emit PriceUpdated(newPrice);
    }

    function setWindow(uint64 newStart, uint64 newEnd) external onlyOwner {
        require(newEnd > newStart, "bad window");
        require(!finalized, "finalized");
        startTime = newStart;
        endTime = newEnd;
        emit WindowUpdated(newStart, newEnd);
    }

    /// @notice End the sale: forward proceeds to the treasury and sweep unsold tokens.
    function finalize(address unsoldTo) external onlyOwner nonReentrant {
        require(block.timestamp > endTime, "not ended");
        require(!finalized, "already finalized");
        finalized = true;

        uint256 proceeds = address(this).balance;
        if (proceeds > 0) {
            (bool ok, ) = treasury.call{value: proceeds}("");
            require(ok, "withdraw failed");
        }

        uint256 unsold = available();
        if (unsold > 0 && unsoldTo != address(0)) {
            require(token.transfer(unsoldTo, unsold), "sweep failed");
        }
        emit Finalized(proceeds, unsold);
    }
}
