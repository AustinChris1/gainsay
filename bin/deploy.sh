#!/usr/bin/env bash
# Deploys Gainsay end to end:
#   1. GainsayReactive on Reactive Lasna
#   2. Market + guardian + pools on Base Sepolia and Unichain Sepolia (guardians bound to step 1)
#   3. Subscribes the reactive contract to both chains and registers both guardians
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; source .env; set +a
export PATH="$HOME/.foundry/bin:$PATH"

# Verified on-chain (cast code) on 2026-12-01. Sources: dev.reactive.network/origins-and-destinations,
# docs.uniswap.org v4 deployments.
BASE_PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585
UNI_PROXY=0x775c9B990ADe401060B78D0e98684eEf8d2466C1
BASE_PM=0x05E73354cFDd6745C338b50BcFDfA3Aa6fA03408
UNI_PM=0x00B036B58a818B1BC34d502D3fE730Db729e62AC

json() { python -c "import json,sys;print(json.load(open(sys.argv[1]))[sys.argv[2]])" "$1" "$2"; }

if [ ! -f deployments/lasna.json ]; then
  echo "== 1/4 GainsayReactive on Lasna"
  forge script script/DeployReactive.s.sol --rpc-url "$LASNA_RPC" --broadcast --slow
fi
REACTIVE_ADDR=$(json deployments/lasna.json reactive)
echo "reactive: $REACTIVE_ADDR"

if [ ! -f deployments/84532.json ]; then
  echo "== 2/4 Base Sepolia"
  REACTIVE_ADDR=$REACTIVE_ADDR CALLBACK_PROXY=$BASE_PROXY POOL_MANAGER=$BASE_PM GUARDIAN_FUNDING=10000000000000000 \
    forge script script/DeployChain.s.sol --rpc-url "$BASE_SEPOLIA_RPC" --broadcast --slow
fi

if [ ! -f deployments/1301.json ]; then
  echo "== 3/4 Unichain Sepolia"
  REACTIVE_ADDR=$REACTIVE_ADDR CALLBACK_PROXY=$UNI_PROXY POOL_MANAGER=$UNI_PM GUARDIAN_FUNDING=1000000000000000 \
    forge script script/DeployChain.s.sol --rpc-url "$UNICHAIN_SEPOLIA_RPC" --broadcast --slow
fi

echo "== 4/4 Subscribe reactive contract to both chains"
forge script script/ConfigureReactive.s.sol --rpc-url "$LASNA_RPC" --broadcast --slow
echo "done. addresses in deployments/*.json"
