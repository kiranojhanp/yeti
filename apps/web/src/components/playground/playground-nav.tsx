import Image from "next/image";
import { siteLinks, navbarContent } from "@/content/site-content";


const base = process.env.NODE_ENV === "production" ? "/yeti" : "";
export function PlaygroundNav() {
  return (
    <nav className="flex h-14 shrink-0 items-center justify-between border-b border-line-soft bg-surface-1 px-5 sm:px-6 md:px-10 lg:px-12">
      <a
        href={`${base}/`}
        className="inline-flex items-center gap-2 font-sans text-xl tracking-tight"
      >
        <Image
          src={`${base}/icon.png`}
          alt="Yeti"
          width={24}
          height={24}
          className="h-6 w-6"
        />
        <span>{navbarContent.brand}</span>
      </a>

      <a
        href={siteLinks.github}
        target="_blank"
        rel="noopener noreferrer"
        className="btn-pill-compact-primary"
      >
        View on GitHub
      </a>
    </nav>
  );
}