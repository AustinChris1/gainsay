import { formatEther, parseEther } from "viem";
import { faucetAbi, systemAbi } from "./abi.js";
import { BASE, UNI, account, clients, lasna, lending, reactive } from "./config.js";
import { baseSepolia, unichainSepolia } from "viem/chains";
import { calm, cbEth, latency, prepare, rearm, resolv, wick, wrsEth } from "./scenarios.js";
import { report } from "./report.js";
import { depositToUnichain, reactFromSepolia, relayToSepolia, sepoliaBalance } from "./bridge.js";

const BASE_SEPOLIA_LREACT_FAUCET = "0x2afaFD298b23b62760711756088F75B7409f5967";
const SYSTEM = "0x8888888888888888888888888888888888888888";

async function balances() {
  const me = account().address;
  console.log(`deployer ${me}`);
  for (const chain of [baseSepolia, unichainSepolia, lasna]) {
    const { pub } = clients(chain);
    console.log(`  ${chain.name.padEnd(18)} ${formatEther(await pub.getBalance({ address: me }))} ${chain.nativeCurrency.symbol}`);
  }
}

/** Swaps Base Sepolia ETH for lREACT through Reactive's faucet (1 ETH = 100 lREACT, max 5 ETH per tx). */
async function fundReact(eth: string) {
  const { pub, wallet } = clients(baseSepolia);
  const hash = await wallet.writeContract({
    address: BASE_SEPOLIA_LREACT_FAUCET,
    abi: faucetAbi,
    functionName: "request",
    args: [account().address],
    value: parseEther(eth),
    chain: baseSepolia,
    account: wallet.account!,
  });
  await pub.waitForTransactionReceipt({ hash });
  console.log(`faucet request ${hash} (${eth} ETH -> ~${Number(eth) * 100} lREACT, arrives on Lasna shortly)`);
}

async function status() {
  const rc = reactive();
  const bal = await rc.pub.getBalance({ address: rc.address });
  const debt = await rc.pub.readContract({ address: SYSTEM, abi: systemAbi, functionName: "debt", args: [rc.address] });
  console.log(`reactive ${rc.address}  balance ${formatEther(bal)} lREACT  debt ${formatEther(debt)}`);
  for (const id of [BASE, UNI] as const) {
    const ctx = lending(id);
    const g = await ctx.pub.getBalance({ address: ctx.dep.guardian });
    const d = await ctx.pub.readContract({ address: ctx.dep.callbackProxy, abi: systemAbi, functionName: "debt", args: [ctx.dep.guardian] });
    console.log(`guardian ${ctx.chain.name.padEnd(17)} ${ctx.dep.guardian}  balance ${formatEther(g)} ETH  debt ${formatEther(d)}`);
  }
}

const [cmd, arg] = process.argv.slice(2);
const commands: Record<string, () => Promise<unknown>> = {
  balances,
  "fund-react": () => fundReact(arg ?? "0.05"),
  "relay-sepolia": () => relayToSepolia(arg ?? "0.005"),
  "deposit-unichain": () => depositToUnichain(arg ?? "0.003"),
  "react-from-sepolia": () => reactFromSepolia(arg ?? "0.5"),
  "fund-unichain": async () => {
    await relayToSepolia(arg ?? "0.005");
    const bal = Number(await sepoliaBalance());
    await depositToUnichain((bal - 0.0002).toFixed(6)); // keep a little for L1 gas
  },
  status,
  prepare,
  calm: () => calm({ touch: true }),
  wrseth: wrsEth,
  resolv,
  wick,
  cbeth: cbEth,
  rearm,
  latency: () => latency(Number(arg ?? 20)),
  all: async () => {
    await wrsEth();
    await resolv();
    await wick();
    await cbEth();
    await rearm();
    await latency(Number(arg ?? 20));
    await calm();
    report();
  },
  report: async () => report(),
};

const run = commands[cmd ?? ""];
if (!run) {
  console.log(`usage: npx tsx src/cli.ts <${Object.keys(commands).join("|")}> [arg]`);
  process.exit(1);
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
