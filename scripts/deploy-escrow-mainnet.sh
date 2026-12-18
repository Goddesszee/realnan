#!/usr/bin/env bash
# Deploys the PaywellEscrow contract ("Sell safely") to Arc MAINNET from YOUR wallet, then checks it.
#
# Run it on your own computer, not in Arc Studio:   bash scripts/deploy-escrow-mainnet.sh
# It uses real money (gas is paid in USDC) and cannot be undone. Read what it prints before you type "deploy".
set -euo pipefail

RPC="https://rpc.mainnet.arc.io"
USDC="0x3600000000000000000000000000000000000000"
# Circle TokenMessengerV2 on Arc. Source: https://developers.circle.com/cctp/references/contract-addresses
# Check this value against that page yourself before you deploy.
TOKEN_MESSENGER="0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d"

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing '$1'. Install Foundry first: curl -L https://foundry.paradigm.xyz | bash   then run: foundryup"; exit 1; }; }
need forge
need cast

cd "$(dirname "$0")/.."

# The contract needs OpenZeppelin (v5.1.0, the version this project uses) and forge-std to compile.
if [ ! -d node_modules/@openzeppelin/contracts ]; then
  echo "Installing OpenZeppelin contracts..."
  if command -v npm >/dev/null 2>&1; then
    npm install --no-save --no-package-lock --ignore-scripts @openzeppelin/contracts@5.1.0
  else
    echo "Missing 'npm'. On Ubuntu run: sudo apt install -y nodejs npm"; exit 1
  fi
fi
if [ ! -d lib/forge-std/src ]; then
  echo "Downloading forge-std..."
  mkdir -p lib && rm -rf lib/forge-std
  git clone --depth 1 https://github.com/foundry-rs/forge-std lib/forge-std
fi

echo
echo "Wallet that receives the 1% fees (an address you control)."
read -r -p "Fee wallet address (0x...): " FEE_WALLET
if ! [[ "$FEE_WALLET" =~ ^0x[0-9a-fA-F]{40}$ ]]; then echo "That is not a valid address."; exit 1; fi

if [ -z "${PRIVATE_KEY:-}" ]; then
  echo
  echo "Deployer wallet key. It becomes the contract owner and needs a few USDC for gas."
  echo "Typing is hidden. The key is not saved anywhere."
  read -r -s -p "Private key: " PRIVATE_KEY
  echo
fi
export PRIVATE_KEY

DEPLOYER="$(cast wallet address --private-key "$PRIVATE_KEY")"
BALANCE="$(cast balance "$DEPLOYER" --rpc-url "$RPC" --ether 2>/dev/null || echo "unknown")"

echo
echo "About to deploy to Arc MAINNET (real funds, irreversible):"
echo "  Deployer / owner : $DEPLOYER   (balance: $BALANCE USDC)"
echo "  Fee wallet       : $FEE_WALLET"
echo "  USDC             : $USDC"
echo "  TokenMessengerV2 : $TOKEN_MESSENGER"
echo
read -r -p 'Type "deploy" to continue: ' CONFIRM
[ "$CONFIRM" = "deploy" ] || { echo "Cancelled. Nothing was deployed."; exit 0; }

OUT="$(forge create contracts/PaywellEscrow.sol:PaywellEscrow \
  --rpc-url "$RPC" \
  --private-key "$PRIVATE_KEY" \
  --broadcast \
  --constructor-args "$USDC" "$TOKEN_MESSENGER" "$FEE_WALLET")"
echo "$OUT"

ADDR="$(echo "$OUT" | sed -n 's/^Deployed to: *//p' | head -n1)"
if ! [[ "$ADDR" =~ ^0x[0-9a-fA-F]{40}$ ]]; then echo "Could not read the deployed address from the output above."; exit 1; fi

echo
echo "Checking the deployed contract..."
FEE_BPS="$(cast call "$ADDR" "FEE_BPS()(uint256)" --rpc-url "$RPC")"
ONCHAIN_USDC="$(cast call "$ADDR" "usdc()(address)" --rpc-url "$RPC")"
echo "  Fee (basis points): $FEE_BPS   (expected 100)"
echo "  USDC address      : $ONCHAIN_USDC"

echo
echo "Done. Next:"
echo "  1. In Vercel > your project > Settings > Environment Variables, add:"
echo "       VITE_ESCROW_ADDRESS = $ADDR"
echo "  2. Redeploy the project."
echo "  3. Test with small amounts, using two different accounts."
echo "  Explorer: https://explorer.arc.io/address/$ADDR"
