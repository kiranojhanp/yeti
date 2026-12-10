import type { Metadata } from "next";
import { Playground } from "@/components/playground/playground";
import { PlaygroundNav } from "@/components/playground/playground-nav";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "Yeti Playground",
  description:
    "Edit a Yeti schema and generate PostgreSQL, MySQL, SQLite, or SQL Server DDL live.",
};

export default function PlaygroundPage() {
  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-surface-1 font-sans text-foreground">
      <PlaygroundNav />
      <Playground />
      <Toaster />
    </main>
  );
}
