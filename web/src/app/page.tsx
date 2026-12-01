import { Nav } from "@/components/Nav";
import { Hero } from "@/components/Hero";
import { DivergeScene } from "@/components/DivergeScene";
import { Incidents } from "@/components/Incidents";
import { RuleLab } from "@/components/RuleLab";
import { LoopDiagram } from "@/components/LoopDiagram";
import { Proof } from "@/components/Proof";
import { Footer, Limits } from "@/components/Closing";

export default function Home() {
  return (
    <>
      <Nav active="home" />
      <main>
        <Hero />
        <DivergeScene />
        <Incidents />
        <RuleLab />
        <LoopDiagram />
        <Proof />
        <Limits />
      </main>
      <Footer />
    </>
  );
}
