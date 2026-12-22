// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @dev 6-decimal USDC stand-in with a blacklist (like real USDC) to model an account that cannot receive USDC.
contract PwTestUSDC is ERC20 {
    mapping(address => bool) public blacklisted;

    constructor() ERC20("Test USDC", "tUSDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function setBlacklisted(address account, bool value) external {
        blacklisted[account] = value;
    }

    function _update(address from, address to, uint256 value) internal override {
        require(!blacklisted[from] && !blacklisted[to], "blacklisted");
        super._update(from, to, value);
    }
}

/// @dev CCTP TokenMessengerV2 stand-in. Records every argument and pulls (burns) the tokens via allowance.
contract PwRecordingMessengerV2 {
    uint256 public callCount;
    uint256 public lastAmount;
    uint32 public lastDestinationDomain;
    bytes32 public lastMintRecipient;
    address public lastBurnToken;
    bytes32 public lastDestinationCaller;
    uint256 public lastMaxFee;
    uint32 public lastMinFinalityThreshold;
    address public lastCaller;
    uint256 public allowanceSeen;

    function depositForBurn(
        uint256 amount,
        uint32 destinationDomain,
        bytes32 mintRecipient,
        address burnToken,
        bytes32 destinationCaller,
        uint256 maxFee,
        uint32 minFinalityThreshold
    ) external {
        callCount++;
        lastAmount = amount;
        lastDestinationDomain = destinationDomain;
        lastMintRecipient = mintRecipient;
        lastBurnToken = burnToken;
        lastDestinationCaller = destinationCaller;
        lastMaxFee = maxFee;
        lastMinFinalityThreshold = minFinalityThreshold;
        lastCaller = msg.sender;
        allowanceSeen = IERC20(burnToken).allowance(msg.sender, address(this));
        // "burn": pull tokens out of the caller; reverts if allowance/balance is insufficient.
        require(IERC20(burnToken).transferFrom(msg.sender, address(0xdead), amount), "pull failed");
    }
}
