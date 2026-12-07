import type { Metadata } from "next";
import { Navbar } from "@/components/navbar";
import { Playground } from "@/components/playground/playground";

export const metadata: Metadata = {
  title: "Yeti Playground",
  description:
    "Edit a Yeti schema and generate PostgreSQL, MySQL, SQLite, or SQL Server DDL live.",
};

export default function PlaygroundPage() {
  return (
    <main className="h-dvh overflow-hidden bg-surface-1 pt-[57px] font-sans text-foreground">
      <Navbar />
      <Playground />
    </main>
  );
}
