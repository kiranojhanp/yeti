export const siteLinks = {
  github: "https://github.com/kiranojhanp/yeti",
  packages: "https://github.com/kiranojhanp/yeti/tree/main/packages",
  vscode:
    "https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti",
  buyMeCoffee: "https://buymeacoffee.com/kiranojhanp",
  email: "mailto:hello@yetiql.dev",
} as const;

export const navbarContent = {
  brand: "Yeti.",
  githubButton: {
    label: "View on GitHub",
    ariaLabel: "View on GitHub",
  },
  navLinks: [
    { label: "Features", href: "#features", id: "features" },
    { label: "Comparison", href: "#comparison", id: "comparison" },
    { label: "Why Yeti", href: "#why", id: "why" },
    { label: "Pricing", href: "#pricing", id: "pricing" },
    { label: "FAQ", href: "#faq", id: "faq" },
  ],
  playgroundLink: {
    label: "Playground",
    href: "/playground",
  },
} as const;

export const heroContent = {
  status: "Open source · MIT",
  title: {
    prefix: "One schema file.",
    emphasis: "Four databases.",
  },
  description:
    "Define tables, keys, and relationships in plain text. Yeti generates production SQL for PostgreSQL, MySQL, SQLite, and SQL Server — no ORM, no runtime, no rewrite.",
  fact: "Pre-1.0 · CLI, language server, and VS Code extension on the Marketplace",
  ctas: {
    primary: { label: "Try the playground", href: "/playground" },
    secondary: { label: "Get started on GitHub", href: siteLinks.github },
    vscode: { label: "Install the VS Code extension", href: siteLinks.vscode },
  },
} as const;

export const howItWorksContent = {
  label: "How it works",
  title: "From one file to production SQL.",
  steps: [
    {
      title: "Write the schema",
      description:
        "Entities, fields, keys, relations, indexes, and checks in one .yeti file.",
      command: "schema.yeti",
    },
    {
      title: "Generate the DDL",
      description:
        "Pick a database. Yeti emits the DDL for that target, including its quirks.",
      command: "yeti generate schema.yeti --dialect postgres",
    },
    {
      title: "Apply it",
      description:
        "Use psql, DbUp, Flyway, or your existing runner. Nothing ships to production.",
      command: "psql -f schema.sql",
    },
  ],
} as const;

export type FeatureIconKey = "parser" | "postgres" | "vscode" | "extensible";

export interface FeatureItem {
  title: string;
  description: string;
  iconKey: FeatureIconKey;
  href?: string;
  linkLabel?: string;
}

export const featuresSectionContent = {
  label: "The toolchain",
  titlePrefix: "A schema file,",
  titleEmphasis: "and the tools to use it",
  items: [
    {
      title: "Plain text, not ORM config",
      description:
        "Entities, fields, keys, relations, indexes, and checks in one .yeti file. Readable in review, reviewable in a diff, and independent of your application code.",
      iconKey: "parser",
    },
    {
      title: "One file, four dialects",
      description:
        "Generate PostgreSQL, MySQL, SQLite, or SQL Server DDL from the same schema. Enums, keys, indexes, foreign keys, and defaults are translated for each target.",
      iconKey: "postgres",
    },
    {
      title: "Editor support that knows the schema",
      description:
        "Available now on the VS Code Marketplace. Completion, hover, go-to-definition, rename, diagnostics, formatting, and an interactive schema preview — or use any LSP client.",
      iconKey: "vscode",
      href: siteLinks.vscode,
      linkLabel: "Install the extension",
    },
    {
      title: "The whole lifecycle in one CLI",
      description:
        "Generate, validate, format, parse, diff, pull, and generate TypeScript or Zod. No runtime to deploy and no migration framework to adopt.",
      iconKey: "extensible",
    },
  ] satisfies FeatureItem[],
} as const;

export type CellValue = "yes" | "no" | "partial" | "note";

export const comparisonContent = {
  label: "Comparison",
  titlePrefix: "Schema tooling,",
  titleEmphasis: "not another ORM",
  yetiColumnSubtitle: "the schema layer",
  tools: ["Yeti", "DBML", "Prisma", "Drizzle"],
  rows: [
    {
      label: "Plain-text schema DSL",
      values: {
        Yeti: "yes",
        DBML: "yes",
        Prisma: "yes",
        Drizzle: "no",
      },
      notes: { Drizzle: "Schema is TypeScript code" },
    },
    {
      label: "ORM-free",
      values: {
        Yeti: "yes",
        DBML: "yes",
        Prisma: "no",
        Drizzle: "no",
      },
    },
    {
      label: "Views",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "partial",
        Drizzle: "yes",
      },
      notes: { Prisma: "Preview support" },
    },
    {
      label: "Composite types",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "partial",
        Drizzle: "no",
      },
      notes: { Prisma: "MongoDB composite types" },
    },
    {
      label: "Multi-file schemas",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "yes",
        Drizzle: "yes",
      },
      notes: { Drizzle: "Composed in TypeScript" },
    },
    {
      label: "Schema formatter",
      values: {
        Yeti: "yes",
        DBML: "note",
        Prisma: "yes",
        Drizzle: "note",
      },
      notes: {
        DBML: "Editor-only formatting",
        Drizzle: "Prettier formats the code",
      },
    },
    {
      label: "Schema-aware editor",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "partial",
        Drizzle: "note",
      },
      notes: {
        Prisma: "Completion and formatting; limited rename",
        Drizzle: "TypeScript IntelliSense, not schema-aware",
      },
    },
    {
      label: "TypeScript + Zod output",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "partial",
        Drizzle: "partial",
      },
      notes: {
        Prisma: "Client types; Zod via third party",
        Drizzle: "Inferred types; drizzle-zod separate",
      },
    },
    {
      label: "Introspection (pull)",
      values: {
        Yeti: "yes",
        DBML: "note",
        Prisma: "yes",
        Drizzle: "yes",
      },
      notes: { DBML: "SQL import in dbdiagram" },
    },
    {
      label: "Schema diff",
      values: {
        Yeti: "partial",
        DBML: "no",
        Prisma: "yes",
        Drizzle: "yes",
      },
      notes: { Yeti: "PostgreSQL and SQLite" },
    },
    {
      label: "No runtime in your app",
      values: {
        Yeti: "yes",
        DBML: "yes",
        Prisma: "no",
        Drizzle: "no",
      },
      notes: {
        Prisma: "Requires Prisma Client",
        Drizzle: "Requires drizzle-orm",
      },
    },
    {
      label: "License",
      values: {
        Yeti: "yes",
        DBML: "yes",
        Prisma: "yes",
        Drizzle: "yes",
      },
      notes: {
        Yeti: "MIT",
        DBML: "MIT",
        Prisma: "Apache 2.0",
        Drizzle: "Apache 2.0",
      },
    },
  ],
  blurbs: {
    DBML: {
      headline: "Great DSL. Documentation-first.",
      body: "DBML is the closest thing to what Yeti is building: clean, ORM-free schema syntax. It stops short of views, composite types, multi-file imports, a CLI diff, and schema-aware editor tooling. Yeti ships those in the repo.",
    },
    Prisma: {
      headline: "Best ORM DX. Tied to Prisma.",
      body: "The schema format exists to serve Prisma Client, not you. Step outside what Prisma supports and you're writing raw SQL anyway, with two sources of truth. The schema is ORM config that happens to describe a database, and it ships a runtime.",
    },
    Drizzle: {
      headline: "TypeScript, not a DSL.",
      body: "The schema is TypeScript code: pgTable, mysqlTable. Switching databases means rewriting the schema. The editor experience is TypeScript IntelliSense, not schema-aware tooling, and the ORM ships in your application.",
    },
  },
  help: {
    ariaLabel: "Comparison legend and caveat help",
    capabilityLabel: "Capability",
    heading: "Quick guide",
    bodyPrefix: "Open any tool header for notes. In cells,",
    bodySuffix: "means partial support or caveats.",
    nativeSupport: "Native support",
    partialSupport: "Partial support",
    notAvailable: "Not available",
    footnote:
      "Snapshot from public docs. Partial means the capability is tied to an ORM, a preview, or a separate tool. Verify current support with each project.",
  },
} as const satisfies {
  label: string;
  titlePrefix: string;
  titleEmphasis: string;
  yetiColumnSubtitle: string;
  tools: readonly string[];
  rows: readonly {
    label: string;
    values: Record<string, CellValue>;
    notes?: Record<string, string>;
  }[];
  blurbs: Record<string, { headline: string; body: string }>;
  help: {
    ariaLabel: string;
    capabilityLabel: string;
    heading: string;
    bodyPrefix: string;
    bodySuffix: string;
    nativeSupport: string;
    partialSupport: string;
    notAvailable: string;
    footnote: string;
  };
};

export const testimonialsSectionContent = {
  label: "The problem",
  titlePrefix: "Your schema shouldn't live",
  titleEmphasis: "inside your ORM",
  titleSuffix: ".",
  items: [
    {
      quote:
        "A table definition in TypeScript or PSL is application code. The database becomes the dependency. When the ORM changes, the schema changes with it.",
      boldParts: ["application code"],
      name: "The schema is code",
      title: "and code changes when the ORM does",
      avatarColors: "",
    },
    {
      quote:
        "Different table builders, different types, different defaults. Moving from one database to another means rewriting the definition instead of regenerating SQL.",
      boldParts: ["rewriting the definition"],
      name: "Switching is a rewrite",
      title: "the schema was never portable",
      avatarColors: "",
    },
    {
      quote:
        "Completion, go-to-definition, rename, and diagnostics are table stakes in code. For database schemas, they are usually an afterthought or a separate tool.",
      boldParts: ["an afterthought"],
      name: "The editor stops at syntax",
      title: "schema-aware tooling is rare",
      avatarColors: "",
    },
  ],
} as const;

export const pricingSectionContent = {
  label: "Pricing",
  plan: {
    badge: "Open Source",
    title: "Free. Open source. Yours.",
    description:
      "Every package, the CLI, the language server, and the VS Code extension. MIT licensed. No account, no seats, no paid tier.",
    ctaText: "Get the code",
    ctaHref: siteLinks.github,
    features: [
      "Parser, validator, formatter, and four SQL generators",
      "CLI for generate, validate, format, diff, and pull",
      "Language server and VS Code extension on the Marketplace",
      "TypeScript interfaces and Zod schemas",
      "MIT licensed, with no runtime to deploy",
    ],
  },
  support: {
    text: "Yeti is built by one person, in the open, for free. If it saves you time, a coffee goes a long way.",
    ctaLabel: "☕ Buy me a coffee",
    ctaHref: siteLinks.buyMeCoffee,
  },
} as const;

export const faqSectionContent = {
  label: "FAQ",
  title: "Frequently Asked Questions",
  description: "Short answers to the questions that come up before you try it.",
  items: [
    {
      question: "What databases does Yeti support?",
      answer:
        "PostgreSQL, MySQL, SQLite, and SQL Server. PostgreSQL has the most complete support: generation, introspection, and diffing. MySQL and SQL Server support generation and introspection; diffing is available for PostgreSQL and SQLite.",
    },
    {
      question: "Is this an ORM?",
      answer:
        "No. Yeti handles schema definition only. It doesn't touch queries, models, or your application code. Use it with any ORM, with raw SQL, or on its own.",
    },
    {
      question: "Why not just use Prisma or Drizzle?",
      answer:
        "Those are ORMs: they own the schema and the query layer. Yeti owns only the schema. Keep your ORM if you like it, or use raw SQL; Yeti generates the DDL and the types from one portable file.",
    },
    {
      question: "Does Yeti generate TypeScript types?",
      answer:
        "Yes. `yeti types` generates TypeScript interfaces, and `yeti types --zod` generates Zod schemas with inferred types. Fields are nullable unless they are required or part of a primary key.",
    },
    {
      question: "What version is this?",
      answer:
        "v0.0.4. The project is early. The syntax is usable, but the APIs may change before 1.0. Check the release notes or commit history before upgrading in production.",
    },
    {
      question: "Can I use Yeti without VS Code?",
      answer:
        "Yes. The editor extension is optional. The CLI, parser, generators, and language server work without it. They are published on npm under the `@yeti-org` scope, and the source lives on GitHub.",
    },
    {
      question: "Who maintains this?",
      answer:
        "kiranojhanp, one person, open source, MIT licensed. If Yeti saves you time, buying a coffee is the best way to support continued development.",
    },
    {
      question: "Can I contribute?",
      answer:
        "Yes. The project is on GitHub and issues and pull requests are open. If you're building a new database adapter, reach out first so the work doesn't duplicate what's already in progress.",
    },
    {
      question: "What's the license?",
      answer: "MIT. Use it however you want.",
    },
  ],
} as const;

export const footerContent = {
  titlePrefix: "Write it",
  titleEmphasis: "once.",
  description:
    "Yeti is open source, MIT licensed, and built by one person. No accounts, no tiers, no lock-in — just a",
  primaryCta: { label: "Get started", href: siteLinks.github },
  secondaryCta: { label: "Get in touch", href: siteLinks.email },
  stats: [
    { value: "4", label: "Dialects" },
    { value: "MIT", label: "Licensed" },
    { value: "0", label: "Runtime" },
  ],
  copyright: "© 2026 Yeti. MIT licensed.",
  links: [
    { name: "GitHub", href: siteLinks.github },
    { name: "Packages", href: siteLinks.packages },
    { name: "VS Code", href: siteLinks.vscode },
    { name: "Playground", href: "/playground" },
    { name: "Features", href: "#features" },
    { name: "Why Yeti", href: "#why" },
    { name: "Pricing", href: "#pricing" },
    { name: "FAQ", href: "#faq" },
  ],
  arrowCardHref: siteLinks.github,
} as const;
