import deployments from "@/data/deployments.json";

export const BASE = 84532;
export const UNI = 1301;
export const LASNA = 5318007;
export const LRT = 1;
export const YUSD = 2;

export type ChainKey = "base" | "unichain";
export const dep = deployments;
export const chainDep = { [BASE]: deployments.base, [UNI]: deployments.unichain } as const;

export const chainMeta = {
  [BASE]: { name: "Base Sepolia", short: "Base", logo: "/logos/base.svg", color: "#6E8BFF", tx: "https://sepolia.basescan.org/tx/", addr: "https://sepolia.basescan.org/address/" },
  [UNI]: { name: "Unichain Sepolia", short: "Unichain", logo: "/logos/unichain.svg", color: "#E04DB8", tx: "https://sepolia.uniscan.xyz/tx/", addr: "https://sepolia.uniscan.xyz/address/" },
  [LASNA]: { name: "Reactive Lasna", short: "Lasna", logo: "/logos/reactive-mark.svg", color: "#F4F1EA", tx: "https://lasna.reactscan.net/tx/", addr: "https://lasna.reactscan.net/address/" },
} as const;

export function txUrl(chainId: number, hash: string) {
  return `${chainMeta[chainId as keyof typeof chainMeta]?.tx ?? ""}${hash}`;
}
export function addrUrl(chainId: number, a: string) {
  return `${chainMeta[chainId as keyof typeof chainMeta]?.addr ?? ""}${a}`;
}

// Honest prices every replay starts from; the same values the ops CLI uses.
export const HONEST = { lrt: 3000, yusd: 1.13 } as const;

export type ScenarioId = "wrseth" | "resolv" | "cbeth" | "wick" | "rearm";

export const VERDICT = ["None", "Oracle above market", "Oracle below market"] as const;
export const RULE = ["None", "Gross", "Peg"] as const;

export const REPO = "https://github.com/AustinChris1/gainsay";
export const VIDEO = "https://youtu.be/QukWYo89Ji8";

// Rule parameters as deployed (GainsayReactive defaults).
export const PARAMS = { grossRatio: 10, pegBps: 300, minPegVenues: 2 } as const;
