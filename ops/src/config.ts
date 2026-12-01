import { config as loadEnv } from "dotenv";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type WalletClient,
} from "viem";
import { privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { baseSepolia, unichainSepolia } from "viem/chains";

export const ROOT = resolve(import.meta.dirname, "..", "..");
loadEnv({ path: resolve(ROOT, ".env") });

export const lasna = defineChain({
  id: 5318007,
  name: "Reactive Lasna",
  nativeCurrency: { name: "Lasna REACT", symbol: "lREACT", decimals: 18 },
  rpcUrls: { default: { http: [process.env.LASNA_RPC ?? "https://lasna-rpc.rnk.dev/"] } },
  blockExplorers: { default: { name: "Reactscan", url: "https://lasna.reactscan.net" } },
});

export const BASE = 84532;
export const UNI = 1301;
export const LRT = 1;
export const YUSD = 2;

export type PoolInfo = {
  id: Hex;
  currency0: Address;
  currency1: Address;
  fee: number;
  tickSpacing: number;
  decimals0: number;
  decimals1: number;
  assetIsToken0: boolean;
};

export type ChainDeployment = {
  chainId: number;
  deployer: Address;
  reactive: Address;
  callbackProxy: Address;
  poolManager: Address;
  usdc: Address;
  lrt: Address;
  yusd: Address;
  feedUSDC: Address;
  feedLRT: Address;
  feedYUSD: Address;
  priceOracle: Address;
  comptroller: Address;
  cUSDC: Address;
  cLRT: Address;
  cYUSD: Address;
  guardian: Address;
  lpRouter: Address;
  swapRouter: Address;
  lrtPool: PoolInfo;
  yusdPool: PoolInfo;
};

export type Ctx = {
  chain: Chain;
  pub: PublicClient;
  wallet: WalletClient;
  dep: ChainDeployment;
};

function readJson<T>(file: string): T {
  const p = resolve(ROOT, "deployments", file);
  if (!existsSync(p)) throw new Error(`missing ${p}: deploy first`);
  return JSON.parse(readFileSync(p, "utf8")) as T;
}

export function account(): PrivateKeyAccount {
  const pk = process.env.PRIVATE_KEY as Hex | undefined;
  if (!pk) throw new Error("PRIVATE_KEY missing in .env");
  return privateKeyToAccount(pk);
}

function rpc(chain: Chain): string {
  if (chain.id === BASE) return process.env.BASE_SEPOLIA_RPC ?? chain.rpcUrls.default.http[0];
  if (chain.id === UNI) return process.env.UNICHAIN_SEPOLIA_RPC ?? chain.rpcUrls.default.http[0];
  if (chain.id === 5318007) return process.env.LASNA_RPC ?? chain.rpcUrls.default.http[0];
  return chain.rpcUrls.default.http[0];
}

export function clients(chain: Chain, acct = account()) {
  const transport = http(rpc(chain), { retryCount: 5, retryDelay: 300, timeout: 30_000 });
  const pub = createPublicClient({ chain, transport, pollingInterval: 250 }) as PublicClient;
  const wallet = createWalletClient({ chain, transport, account: acct });
  return { pub, wallet };
}

export function lending(chainId: typeof BASE | typeof UNI): Ctx {
  const chain = chainId === BASE ? baseSepolia : unichainSepolia;
  const { pub, wallet } = clients(chain);
  return { chain, pub, wallet, dep: readJson<ChainDeployment>(`${chainId}.json`) };
}

export function reactive() {
  const { pub, wallet } = clients(lasna);
  const { reactive } = readJson<{ reactive: Address }>("lasna.json");
  return { chain: lasna, pub, wallet, address: reactive };
}

export const explorer = {
  [BASE]: "https://sepolia.basescan.org/tx/",
  [UNI]: "https://sepolia.uniscan.xyz/tx/",
  [lasna.id]: "https://lasna.reactscan.net/tx/",
} as Record<number, string>;
