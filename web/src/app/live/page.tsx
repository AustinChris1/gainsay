import type { Metadata } from "next";
import { Console } from "@/components/Console";

export const metadata: Metadata = { title: "Live console" };

export default function LivePage() {
  return <Console />;
}
