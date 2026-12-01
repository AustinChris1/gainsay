import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { Console } from "@/components/Console";

export const metadata: Metadata = { title: "Live console" };

export default function LivePage() {
  return (
    <>
      <Nav active="live" />
      <main>
        <Console />
      </main>
    </>
  );
}
