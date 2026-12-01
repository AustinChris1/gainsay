import "server-only";
import { createPublicClient, createWalletClient, defineChain, http, type Chain, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia, unichainSepolia } from "viem/chains";
import { BASE, LASNA, UNI } from "../config";

export const lasnaChain = defineChain({
  id: LASNA,
  name: "Reactive Lasna",
  nativeCurrency: { name: "Lasna REACT", symbol: "lREACT", decimals: 18 },
  rpcUrls: { default: { http: ["https://lasna-rpc.rnk.dev/"] } },
});

const chains: Record<number, { chain: Chain; rpc: string }> = {
  [BASE]: { chain: baseSepolia, rpc: process.env.BASE_SEPOLIA_RPC ?? "https://sepolia.base.org" },
  [UNI]: { chain: unichainSepolia, rpc: process.env.UNICHAIN_SEPOLIA_RPC ?? "https://sepolia.unichain.org" },
  [LASNA]: { chain: lasnaChain, rpc: process.env.LASNA_RPC ?? "https://lasna-rpc.rnk.dev/" },
};

const pubCache = new Map<number, PublicClient>();

export function pub(chainId: number): PublicClient {
  let c = pubCache.get(chainId);
  if (!c) {
    const { chain, rpc } = chains[chainId];
    c = createPublicClient({ chain, transport: http(rpc, { retryCount: 4, retryDelay: 250, timeout: 25_000 }) }) as PublicClient;
    pubCache.set(chainId, c);
  }
  return c;
}

export function hasOperator() {
  return /^0x[0-9a-fA-F]{64}$/.test(process.env.OPERATOR_PRIVATE_KEY ?? "");
}

export function wallet(chainId: number) {
  const pk = process.env.OPERATOR_PRIVATE_KEY as `0x${string}` | undefined;
  if (!pk || !hasOperator()) throw new Error("OPERATOR_PRIVATE_KEY is not configured on the server");
  const { chain, rpc } = chains[chainId];
  return createWalletClient({ chain, transport: http(rpc, { retryCount: 4, retryDelay: 250, timeout: 25_000 }), account: privateKeyToAccount(pk) });
}

/** Public RPCs are load-balanced, so a fresh block may be missing on the node that answers. */
export async function blockTs(chainId: number, blockNumber: bigint): Promise<number> {
  for (let i = 0; ; i++) {
    try {
      return Number((await pub(chainId).getBlock({ blockNumber })).timestamp);
    } catch (e) {
      if (i >= 15) throw e;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}
