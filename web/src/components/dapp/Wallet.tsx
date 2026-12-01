"use client";

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { createPublicClient, createWalletClient, custom, type Address, type EIP1193Provider, type PublicClient, type WalletClient } from "viem";
import { baseSepolia, unichainSepolia } from "viem/chains";
import { Wallet as WalletIcon } from "lucide-react";
import { BASE, UNI } from "@/lib/config";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

export const CHAINS = { [BASE]: baseSepolia, [UNI]: unichainSepolia } as const;
type W = {
  address: Address | null;
  chainId: number | null;
  available: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  ensureChain: (id: typeof BASE | typeof UNI) => Promise<void>;
  clients: (id: typeof BASE | typeof UNI) => { wallet: WalletClient; pub: PublicClient };
};

const Ctx = createContext<W | null>(null);
export function useWallet() {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWallet outside WalletProvider");
  return w;
}

/** Any injected wallet (MetaMask, Rabby, Coinbase...) through viem; no keys ever leave it. */
export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const available = useSyncExternalStore(
    () => () => {},
    () => !!window.ethereum,
    () => false,
  );

  useEffect(() => {
    const eth = window.ethereum;
    if (!eth) return;
    const onAccounts = (a: unknown) => setAddress(((a as Address[])[0] as Address) ?? null);
    const onChain = (c: unknown) => setChainId(Number(c));
    eth.request({ method: "eth_accounts" }).then(onAccounts).catch(() => {});
    eth.request({ method: "eth_chainId" }).then(onChain).catch(() => {});
    eth.on?.("accountsChanged", onAccounts);
    eth.on?.("chainChanged", onChain);
    return () => {
      eth.removeListener?.("accountsChanged", onAccounts);
      eth.removeListener?.("chainChanged", onChain);
    };
  }, []);

  const connect = useCallback(async () => {
    if (!window.ethereum) return;
    const a = (await window.ethereum.request({ method: "eth_requestAccounts" })) as Address[];
    setAddress(a[0] ?? null);
    setChainId(Number(await window.ethereum.request({ method: "eth_chainId" })));
  }, []);

  const ensureChain = useCallback(async (id: typeof BASE | typeof UNI) => {
    const eth = window.ethereum!;
    const hex = `0x${id.toString(16)}` as const;
    try {
      await eth.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
    } catch (e) {
      if ((e as { code?: number }).code !== 4902) throw e;
      const c = CHAINS[id];
      await eth.request({
        method: "wallet_addEthereumChain",
        params: [{ chainId: hex, chainName: c.name, nativeCurrency: c.nativeCurrency, rpcUrls: [...c.rpcUrls.default.http], blockExplorerUrls: [c.blockExplorers!.default.url] }],
      });
    }
    setChainId(id);
  }, []);

  const clients = useCallback(
    (id: typeof BASE | typeof UNI) => ({
      wallet: createWalletClient({ chain: CHAINS[id], transport: custom(window.ethereum!), account: address ?? undefined }) as WalletClient,
      pub: createPublicClient({ chain: CHAINS[id], transport: custom(window.ethereum!) }) as PublicClient,
    }),
    [address],
  );

  return (
    <Ctx.Provider value={{ address, chainId, available, connect, disconnect: () => setAddress(null), ensureChain, clients }}>{children}</Ctx.Provider>
  );
}

export function WalletButton() {
  const { address, available, connect, disconnect } = useWallet();
  if (address)
    return (
      <button
        type="button"
        onClick={disconnect}
        title="Disconnect"
        className="inline-flex h-10 items-center gap-2 rounded-full border border-line-strong bg-ink-2 px-3.5 font-mono text-sm text-paper transition-colors hover:border-paper"
      >
        <span className="h-2 w-2 rounded-full bg-ok" aria-hidden />
        {address.slice(0, 6)}...{address.slice(-4)}
      </button>
    );
  return (
    <button
      type="button"
      onClick={available ? connect : () => window.open("https://metamask.io/download/", "_blank")}
      className="inline-flex h-10 items-center gap-2 rounded-full bg-paper px-4 text-sm font-medium text-ink transition-transform duration-300 ease-out-expo hover:-translate-y-px"
    >
      <WalletIcon size={15} aria-hidden /> {available ? "Connect wallet" : "Get a wallet"}
    </button>
  );
}
