import type { Metadata } from "next";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { Playground } from "@/components/playground/playground";

export const metadata: Metadata = {
  title: "Yeti Playground",
  description:
    "Edit a Yeti schema and generate PostgreSQL, MySQL, SQLite, or SQL Server DDL live.",
};

export default function PlaygroundPage() {
  return (
    <main className="min-h-screen bg-surface-1 font-sans text-foreground">
      <Navbar />
      <Playground />
      <Footer />
    </main>
  );
}
