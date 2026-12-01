import { defineChain, formatEther, parseEther, type Address, type Hex } from "viem";
import { baseSepolia, unichainSepolia } from "viem/chains";
import { account, clients } from "./config.js";
import { sleep } from "./lib.js";

// Faucet-free testnet funding: Base Sepolia ETH -> Ethereum Sepolia (Relay) -> Unichain Sepolia (OP Stack native bridge).

const sepolia = defineChain({
  id: 11155111,
  name: "Ethereum Sepolia",
  nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com"] } },
});

// superchain-registry/superchain/configs/sepolia/unichain.toml
const UNICHAIN_SEPOLIA_L1_STANDARD_BRIDGE: Address = "0xea58fcA6849d79EAd1f26608855c2D6407d54Ce2";
const RELAY_TESTNETS = "https://api.testnets.relay.link";

type RelayItem = { data: { to: Address; data: Hex; value: string; chainId: number } };
type RelayQuote = {
  message?: string;
  details?: { currencyOut: { amountFormatted: string }; timeEstimate?: number };
  steps?: { id: string; items: RelayItem[] }[];
};

async function waitForBalance(chain: typeof sepolia | typeof unichainSepolia, before: bigint, label: string) {
  const { pub } = clients(chain);
  const me = account().address;
  for (let i = 0; i < 120; i++) {
    const bal = await pub.getBalance({ address: me });
    if (bal > before) {
      console.log(`  arrived on ${label}: ${formatEther(bal)} ETH`);
      return bal;
    }
    await sleep(5_000);
  }
  throw new Error(`nothing arrived on ${label} after 10 minutes`);
}

/** Base Sepolia -> Ethereum Sepolia through Relay's testnet solver. Relay caps size and takes a cut on testnets. */
export async function relayToSepolia(eth: string) {
  const me = account().address;
  const res = await fetch(`${RELAY_TESTNETS}/quote`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      user: me,
      recipient: me,
      originChainId: baseSepolia.id,
      destinationChainId: sepolia.id,
      originCurrency: "0x0000000000000000000000000000000000000000",
      destinationCurrency: "0x0000000000000000000000000000000000000000",
      amount: parseEther(eth).toString(),
      tradeType: "EXACT_INPUT",
    }),
  });
  const q = (await res.json()) as RelayQuote;
  if (q.message || !q.steps) throw new Error(`relay quote failed: ${q.message}`);
  console.log(`relay quote: ${eth} Base Sepolia ETH -> ${q.details?.currencyOut.amountFormatted} Sepolia ETH`);

  const before = await clients(sepolia).pub.getBalance({ address: me });
  const { pub, wallet } = clients(baseSepolia);
  for (const step of q.steps) {
    for (const item of step.items) {
      if (item.data.chainId !== baseSepolia.id) throw new Error(`unexpected step chain ${item.data.chainId}`);
      const hash = await wallet.sendTransaction({
        to: item.data.to,
        data: item.data.data,
        value: BigInt(item.data.value),
        chain: baseSepolia,
        account: wallet.account!,
      });
      await pub.waitForTransactionReceipt({ hash });
      console.log(`  ${step.id}: https://sepolia.basescan.org/tx/${hash}`);
    }
  }
  await waitForBalance(sepolia, before, "Ethereum Sepolia");
}

/** Ethereum Sepolia -> Unichain Sepolia via the OP Stack L1StandardBridge (an EOA can send ETH to it directly). */
export async function depositToUnichain(eth: string) {
  const me = account().address;
  const before = await clients(unichainSepolia).pub.getBalance({ address: me });
  const { pub, wallet } = clients(sepolia);
  const hash = await wallet.sendTransaction({
    to: UNICHAIN_SEPOLIA_L1_STANDARD_BRIDGE,
    value: parseEther(eth),
    chain: sepolia,
    account: wallet.account!,
  });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`deposit reverted: ${hash}`);
  console.log(`deposit ${eth} ETH: https://sepolia.etherscan.io/tx/${hash} (L2 credit usually lands in 1-3 min)`);
  await waitForBalance(unichainSepolia, before, "Unichain Sepolia");
}

/** Ethereum Sepolia ETH -> lREACT through Reactive's faucet (1 ETH = 100 lREACT, max 5 ETH per tx). */
export async function reactFromSepolia(eth: string) {
  const { pub, wallet } = clients(sepolia);
  const hash = await wallet.writeContract({
    address: "0x9b9BB25f1A81078C544C829c5EB7822d747Cf434",
    abi: [{ type: "function", name: "request", stateMutability: "payable", inputs: [{ name: "receiver", type: "address" }], outputs: [] }],
    functionName: "request",
    args: [account().address],
    value: parseEther(eth),
    chain: sepolia,
    account: wallet.account!,
  });
  await pub.waitForTransactionReceipt({ hash });
  console.log(`faucet request https://sepolia.etherscan.io/tx/${hash} (${eth} ETH -> ~${Number(eth) * 100} lREACT)`);
}

export async function sepoliaBalance() {
  const { pub } = clients(sepolia);
  return formatEther(await pub.getBalance({ address: account().address }));
}
