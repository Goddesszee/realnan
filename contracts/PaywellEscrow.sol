// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface ITokenMessengerV2 {
    /// @notice Burns tokens through CCTP V2; this call returns no nonce.
    /// @param amount Amount of tokens to burn.
    /// @param destinationDomain CCTP domain receiving the message.
    /// @param mintRecipient Recipient of minted tokens on the destination domain.
    /// @param burnToken Token to burn on the source domain.
    /// @param destinationCaller Authorized destination caller, or zero for any caller.
    /// @param maxFee Maximum destination fee in burn-token units.
    /// @param minFinalityThreshold Minimum finality required for attestation.
    function depositForBurn(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold
    ) external;
}

contract PaywellEscrow is Ownable, ReentrancyGuard {
    enum OrderStatus {
        None,
        Created,
        Confirmed,
        Disputed,
        Refunded
    }

    struct Order {
        address buyer;
        address merchant;
        uint256 amount;
        uint256 fee;
        uint256 createdAt;
        OrderStatus status;
        /// @notice Timestamp when the order entered Disputed; zero before a dispute.
        uint256 disputedAt;
    }

    uint256 public constant FEE_BPS = 100; // 1%
    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant DISPUTE_TIMEOUT = 3 days;
    uint256 public constant CANCEL_WINDOW = 1 hours;
    uint256 public constant DISPUTE_RESOLUTION_TIMEOUT = 14 days;

    IERC20 public immutable usdc;
    ITokenMessengerV2 public tokenMessenger;
    address public feeRecipient;

    uint256 public nextOrderId;
    uint256 public lockedBalance;
    mapping(uint256 => Order) public orders;
    /// @notice Unclaimed USDC settlement credits for each beneficiary.
    mapping(address => uint256) public claimable;
    /// @notice Total USDC reserved for all unclaimed settlement credits.
    uint256 public totalClaimable;

    event OrderCreated(
        uint256 indexed orderId,
        address indexed buyer,
        address indexed merchant,
        uint256 amount,
        uint256 fee,
        uint256 createdAt
    );
    event OrderConfirmed(
        uint256 indexed orderId,
        address indexed merchant,
        uint256 merchantAmount,
        uint256 feeAmount,
        bool byTimeout
    );
    event OrderDisputed(uint256 indexed orderId, address indexed buyer);
    event OrderRefunded(uint256 indexed orderId, address indexed buyer, uint256 amount);
    event DisputeTimeoutRefund(uint256 indexed orderId, address indexed buyer, uint256 amount);
    event FeeCollected(uint256 indexed orderId, address indexed feeRecipient, uint256 feeAmount);
    event FeeRecipientUpdated(address indexed oldRecipient, address indexed newRecipient);
    event TokenMessengerUpdated(address indexed oldMessenger, address indexed newMessenger);
    event LockedBalanceUpdated(uint256 newLockedBalance);
    /// @notice Emitted when settlement credits USDC to a beneficiary without transferring it.
    /// @param orderId Order being settled.
    /// @param beneficiary Account entitled to claim the credit.
    /// @param amount Amount of USDC credited.
    event PaymentCredited(uint256 indexed orderId, address indexed beneficiary, uint256 amount);
    /// @notice Emitted when a beneficiary withdraws its entire USDC credit.
    /// @param beneficiary Account whose credit was consumed.
    /// @param to Address receiving the USDC.
    /// @param amount Amount of USDC transferred.
    event PaymentClaimed(address indexed beneficiary, address indexed to, uint256 amount);

    constructor(address _usdc, address _tokenMessenger, address _feeRecipient) Ownable(msg.sender) {
        require(_usdc != address(0), "invalid usdc");
        require(_tokenMessenger != address(0), "invalid messenger");
        require(_feeRecipient != address(0), "invalid fee recipient");

        usdc = IERC20(_usdc);
        tokenMessenger = ITokenMessengerV2(_tokenMessenger);
        feeRecipient = _feeRecipient;
    }

    function createOrder(address merchant, uint256 amount) external nonReentrant returns (uint256 orderId) {
        require(merchant != address(0), "invalid merchant");
        require(amount > 0, "amount is zero");

        orderId = nextOrderId++;
        uint256 fee = _calculateFee(amount);

        orders[orderId] = Order({
            buyer: msg.sender,
            merchant: merchant,
            amount: amount,
            fee: fee,
            createdAt: block.timestamp,
            status: OrderStatus.Created,
            disputedAt: 0
        });

        require(usdc.transferFrom(msg.sender, address(this), amount), "transferFrom failed");

        lockedBalance += amount;
        emit LockedBalanceUpdated(lockedBalance);

        emit OrderCreated(orderId, msg.sender, merchant, amount, fee, block.timestamp);
    }

    function confirmOrder(uint256 orderId) external nonReentrant {
        Order storage order = orders[orderId];
        require(order.status == OrderStatus.Created, "order not active");
        require(msg.sender == order.buyer, "only buyer");

        _releaseToMerchant(orderId, order, false);
    }

    function disputeOrder(uint256 orderId) external {
        Order storage order = orders[orderId];
        require(order.status == OrderStatus.Created, "order not active");
        require(msg.sender == order.buyer, "only buyer");
        require(block.timestamp < order.createdAt + DISPUTE_TIMEOUT, "dispute window has passed");

        order.status = OrderStatus.Disputed;
        order.disputedAt = block.timestamp;
        emit OrderDisputed(orderId, msg.sender);
    }

    function releaseAfterTimeout(uint256 orderId) external nonReentrant {
        Order storage order = orders[orderId];
        require(order.status == OrderStatus.Created, "order not releasable");
        require(block.timestamp >= order.createdAt + DISPUTE_TIMEOUT, "timeout not reached");

        _releaseToMerchant(orderId, order, true);
    }

    function cancelOrder(uint256 orderId) external nonReentrant {
        Order storage order = orders[orderId];
        require(order.status == OrderStatus.Created, "order not cancellable");
        require(msg.sender == order.buyer, "only buyer");
        require(block.timestamp < order.createdAt + CANCEL_WINDOW, "cancellation window has passed");

        lockedBalance -= order.amount;
        emit LockedBalanceUpdated(lockedBalance);

        order.status = OrderStatus.Refunded;
        require(usdc.transfer(order.buyer, order.amount), "refund transfer failed");

        emit OrderRefunded(orderId, order.buyer, order.amount);
    }

    function ownerRefundOrder(uint256 orderId) external onlyOwner nonReentrant {
        Order storage order = orders[orderId];
        require(
            order.status == OrderStatus.Created || order.status == OrderStatus.Disputed,
            "order not refundable"
        );

        lockedBalance -= order.amount;
        emit LockedBalanceUpdated(lockedBalance);

        order.status = OrderStatus.Refunded;
        require(usdc.transfer(order.buyer, order.amount), "refund transfer failed");

        emit OrderRefunded(orderId, order.buyer, order.amount);
    }

    function resolveDisputeToMerchant(uint256 orderId) external onlyOwner nonReentrant {
        Order storage order = orders[orderId];
        require(order.status == OrderStatus.Disputed, "order not disputed");

        uint256 fee = order.fee;
        uint256 merchantAmount = order.amount - fee;

        lockedBalance -= order.amount;
        emit LockedBalanceUpdated(lockedBalance);

        order.status = OrderStatus.Confirmed;

        claimable[order.merchant] += merchantAmount;
        claimable[feeRecipient] += fee;
        totalClaimable += order.amount;
        emit PaymentCredited(orderId, order.merchant, merchantAmount);
        emit PaymentCredited(orderId, feeRecipient, fee);

        emit FeeCollected(orderId, feeRecipient, fee);
        emit OrderConfirmed(orderId, order.merchant, merchantAmount, fee, false);
    }

    function resolveDisputeToBuyer(uint256 orderId) external onlyOwner nonReentrant {
        Order storage order = orders[orderId];
        require(order.status == OrderStatus.Disputed, "order not disputed");

        lockedBalance -= order.amount;
        emit LockedBalanceUpdated(lockedBalance);

        order.status = OrderStatus.Refunded;
        require(usdc.transfer(order.buyer, order.amount), "refund transfer failed");

        emit OrderRefunded(orderId, order.buyer, order.amount);
    }

    function claimRefundAfterDisputeTimeout(uint256 orderId) external nonReentrant {
        Order storage order = orders[orderId];
        require(order.status == OrderStatus.Disputed, "order not disputed");
        require(msg.sender == order.buyer, "only buyer");
        require(
            block.timestamp >= order.disputedAt + DISPUTE_RESOLUTION_TIMEOUT,
            "dispute timeout not reached"
        );

        lockedBalance -= order.amount;
        emit LockedBalanceUpdated(lockedBalance);

        order.status = OrderStatus.Refunded;
        require(usdc.transfer(order.buyer, order.amount), "refund transfer failed");

        emit OrderRefunded(orderId, order.buyer, order.amount);
        emit DisputeTimeoutRefund(orderId, order.buyer, order.amount);
    }

    /// @notice Withdraws the caller's entire settlement credit to the caller.
    function claim() external nonReentrant {
        _claim(msg.sender);
    }

    /// @notice Withdraws the caller's entire settlement credit to another address.
    /// @param to Non-zero address receiving the USDC, including when the caller cannot receive it.
    function claimTo(address to) external nonReentrant {
        require(to != address(0), "invalid recipient");
        _claim(to);
    }

    /// @notice Burns only unreserved USDC surplus through CCTP V2.
    /// @param amount Amount of USDC to burn.
    /// @param destinationDomain CCTP destination domain.
    /// @param mintRecipient Recipient of minted tokens on the destination domain.
    /// @param destinationCaller Authorized destination caller, or zero for any caller.
    /// @param maxFee Owner-selected maximum destination fee; must be less than amount.
    /// @param minFinalityThreshold Owner-selected minimum attestation finality threshold.
    function cctpBurnAndTransfer(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold
    ) external onlyOwner nonReentrant {
        require(amount > 0, "amount is zero");
        require(maxFee < amount, "max fee must be less than amount");

        uint256 available = usdc.balanceOf(address(this));
        uint256 reserved = lockedBalance + totalClaimable;
        require(available > reserved, "no surplus to bridge");
        require(amount <= available - reserved, "amount exceeds surplus");

        require(usdc.approve(address(tokenMessenger), 0), "approve reset failed");
        require(usdc.approve(address(tokenMessenger), amount), "approve failed");

        tokenMessenger.depositForBurn(
            amount,
            destinationDomain,
            mintRecipient,
            address(usdc),
            destinationCaller,
            maxFee,
            minFinalityThreshold
        );

        require(usdc.approve(address(tokenMessenger), 0), "approve cleanup failed");
    }

    function setFeeRecipient(address newFeeRecipient) external onlyOwner {
        require(newFeeRecipient != address(0), "invalid fee recipient");

        address oldFeeRecipient = feeRecipient;
        feeRecipient = newFeeRecipient;

        emit FeeRecipientUpdated(oldFeeRecipient, newFeeRecipient);
    }

    function setTokenMessenger(address newTokenMessenger) external onlyOwner {
        require(newTokenMessenger != address(0), "invalid messenger");

        address oldTokenMessenger = address(tokenMessenger);
        tokenMessenger = ITokenMessengerV2(newTokenMessenger);

        emit TokenMessengerUpdated(oldTokenMessenger, newTokenMessenger);
    }

    function emergencyWithdraw(address token, address to, uint256 amount) external onlyOwner nonReentrant {
        require(token != address(0), "invalid token");
        require(to != address(0), "invalid recipient");
        require(amount > 0, "amount is zero");

        if (token == address(usdc)) {
            uint256 available = usdc.balanceOf(address(this));
            uint256 reserved = lockedBalance + totalClaimable;
            require(available > reserved, "no surplus to withdraw");
            uint256 surplus = available - reserved;
            require(amount <= surplus, "amount exceeds surplus");
        }

        require(IERC20(token).transfer(to, amount), "withdraw failed");
    }

    /// @dev Consumes only msg.sender's credit before transferring USDC; failure restores the credit.
    /// @param to Address receiving the caller's entire credit.
    function _claim(address to) internal {
        uint256 amount = claimable[msg.sender];
        require(amount > 0, "nothing to claim");

        claimable[msg.sender] = 0;
        totalClaimable -= amount;
        require(usdc.transfer(to, amount), "claim transfer failed");

        emit PaymentClaimed(msg.sender, to, amount);
    }

    function _releaseToMerchant(uint256 orderId, Order storage order, bool byTimeout) internal {
        uint256 fee = order.fee;
        uint256 merchantAmount = order.amount - fee;

        lockedBalance -= order.amount;
        emit LockedBalanceUpdated(lockedBalance);

        order.status = OrderStatus.Confirmed;

        claimable[order.merchant] += merchantAmount;
        claimable[feeRecipient] += fee;
        totalClaimable += order.amount;
        emit PaymentCredited(orderId, order.merchant, merchantAmount);
        emit PaymentCredited(orderId, feeRecipient, fee);

        emit FeeCollected(orderId, feeRecipient, fee);
        emit OrderConfirmed(orderId, order.merchant, merchantAmount, fee, byTimeout);
    }

    function _calculateFee(uint256 amount) internal pure returns (uint256) {
        return (amount * FEE_BPS) / BPS_DENOMINATOR;
    }
}
