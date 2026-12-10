import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import localFont from "next/font/local";
import { Host_Grotesk, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const spaceGrotesk = localFont({
  src: "./fonts/space-grotesk-latin.woff2",
  weight: "300 700",
  display: "swap",
  variable: "--font-space-grotesk",
});

// the landing's faces: self-hosted, with a metric-adjusted fallback so the
// swap from the fallback to the real face cannot reflow the hero
const hostGrotesk = Host_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-host-grotesk",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--font-jetbrains-mono",
});

const base = process.env.NODE_ENV === "production" ? "/yeti" : "";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "dark",
  themeColor: "#0a0d14",
  interactiveWidget: "resizes-content",
};

export const metadata: Metadata = {
  title: {
    default: "Yeti",
    template: "%s — Yeti",
  },
  description: "Schema language for PostgreSQL, MySQL, SQLite and SQL Server.",
  metadataBase: new URL("https://kiranojhanp.github.io"),
  icons: {
    icon: [{ url: `${base}/icon.png`, type: "image/png" }],
    apple: [
      {
        url: `${base}/apple-icon.png`,
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${spaceGrotesk.variable} ${hostGrotesk.variable} ${jetbrainsMono.variable} m-enter`}
      data-type="software"
      data-radius="sharp"
      data-ground="sky"
      data-buttons="solid"
      data-motion
    >
      <body>
        <Script id="taste-enter" strategy="beforeInteractive">
          {`document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700);document.documentElement.classList.add('mo-js');setTimeout(()=>document.documentElement.classList.add('mo-safe'),2500)`}
        </Script>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          forcedTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <TooltipProvider>{children}</TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
