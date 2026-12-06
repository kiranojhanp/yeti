export const siteLinks = {
  github: "https://github.com/kiranojhanp/yeti",
  packages: "https://github.com/kiranojhanp/yeti/tree/main/packages",
  vscode:
    "https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti-vscode-plugin",
  buyMeCoffee: "https://buymeacoffee.com",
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
    { label: "Testimonials", href: "#testimonials", id: "testimonials" },
    { label: "Pricing", href: "#pricing", id: "pricing" },
    { label: "FAQ", href: "#faq", id: "faq" },
  ],
  playgroundLink: {
    label: "Playground",
    href: "/playground",
  },
} as const;

export const heroContent = {
  status: "v0.0.4 is out now",
  title: {
    prefix: "Write your schema once.",
    emphasis: "plain text.",
  },
  description:
    "Yeti is a schema language for databases. Describe entities, relationships, and constraints once, then generate SQL for PostgreSQL, MySQL, SQLite, or SQL Server. No ORM lock-in, no boilerplate, just a",
  ctas: {
    primary: { label: "Get started", href: siteLinks.github },
    secondary: { label: "Install VS Code extension", href: siteLinks.vscode },
  },
} as const;

export type FeatureIconKey =
  | "parser"
  | "postgres"
  | "vscode"
  | "extensible";

export const featuresSectionContent = {
  label: "Features",
  titlePrefix: "Everything in the toolchain,",
  titleEmphasis: "nothing you don't need",
  items: [
    {
      title: "Error-recovering parser",
      description:
        "The @yeti/parse package reads .yeti files and produces a fully typed AST with line and column tracking on every node. Make a syntax mistake and it keeps going, so you see every error at once instead of fixing them one at a time.",
      iconKey: "parser",
    },
    {
      title: "Four SQL dialects",
      description:
        "Write the schema once and generate PostgreSQL, MySQL, SQLite, or SQL Server DDL. Enums, keys, indexes, foreign keys, defaults, and notes are translated for each target.",
      iconKey: "postgres",
    },
    {
      title: "VS Code extension",
      description:
        "Autocomplete, hover docs, go to definition, rename symbol, and a Generate SQL command, all schema-aware. It only loads when a .yeti file is open.",
      iconKey: "vscode",
    },
    {
      title: "Extensible generators",
      description:
        "Adding a new database target means implementing two interfaces: SQLDialect and TemplateProvider. The base generator handles the rest. MySQL, SQLite DDL, documentation generators all fit the same architecture.",
      iconKey: "extensible",
    },
  ],
} as const;

export type CellValue = "yes" | "no" | "partial" | "note";

export const comparisonContent = {
  label: "Comparison",
  titlePrefix: "How Yeti stacks up against",
  titleEmphasis: "the alternatives",
  yetiColumnSubtitle: "you are here",
  tools: ["Yeti", "DBML", "Prisma", "Drizzle"],
  rows: [
    {
      label: "Pure schema DSL",
      values: {
        Yeti: "yes",
        DBML: "yes",
        Prisma: "partial",
        Drizzle: "no",
      },
      notes: { Prisma: "PSL is ORM-coupled" },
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
      label: "VS Code autocomplete",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "yes",
        Drizzle: "note",
      },
      notes: { Drizzle: "TS only, not schema-aware" },
    },
    {
      label: "Go to definition",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "no",
        Drizzle: "note",
      },
      notes: { Drizzle: "TS only, not schema-aware" },
    },
    {
      label: "Rename symbol",
      values: {
        Yeti: "yes",
        DBML: "no",
        Prisma: "no",
        Drizzle: "note",
      },
      notes: { Drizzle: "TS only, not schema-aware" },
    },
    {
      label: "No JVM or runtime required",
      values: {
        Yeti: "yes",
        DBML: "yes",
        Prisma: "yes",
        Drizzle: "yes",
      },
    },
    {
      label: "License",
      values: {
        Yeti: "yes",
        DBML: "yes",
        Prisma: "note",
        Drizzle: "note",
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
      body: "DBML is the closest thing to what Yeti is building: clean, ORM-free schema syntax. Its editor support is thinner, though: there is no schema-aware language server for completion, go-to-definition, and rename. Yeti ships one in the repo.",
    },
    Prisma: {
      headline: "Best ORM DX. Tied to Prisma.",
      body: "The schema format exists to serve Prisma Client, not you. Step outside what Prisma supports and you're writing raw SQL anyway, with two sources of truth. The schema is ORM config that happens to describe a database.",
    },
    Drizzle: {
      headline: "TypeScript, not a DSL.",
      body: "The schema is TypeScript code: pgTable, mysqlTable. Switching databases means rewriting the schema. The editor experience is IntelliSense, not schema-aware tooling. No go-to-definition for entities you defined in your own file.",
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
    footnote: "Snapshot from public docs. Verify current support with each project.",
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
  label: "What developers say",
  titlePrefix: "The conversations that happen",
  titleEmphasis: "every week",
  titleSuffix: "in every engineering team.",
  items: [
    {
      quote:
        "The ORM schema looked great until we had to do something the ORM didn't support. Then we were writing raw SQL anyway, but now we had two sources of truth for the database structure.",
      boldParts: ["two sources of truth"],
      name: "The moment",
      title: "people start questioning their ORM choice",
      avatarColors: "from-[#E1E5AC] to-[#C5CFD6]",
    },
    {
      quote:
        "I just want to write down what the database should look like, in a file, that I can read, that I can diff, that doesn't require me to remember which version of the ORM syntax I'm on.",
      boldParts: ["that I can read", "that I can diff"],
      name: "The reason",
      title: "schema languages exist",
      avatarColors: "from-[#DBE3E9] to-[#C5CFD6]",
    },
    {
      quote:
        "Switching databases required rewriting the schema to use different table constructors. It wasn't a schema. It was just ORM config that happened to describe a database.",
      boldParts: ["just ORM config"],
      name: "On ORM-coupled schemas",
      title: "a common realization",
      avatarColors: "from-[#C5CFD6] to-[#E1E5AC]",
    },
  ],
} as const;

export const pricingSectionContent = {
  label: "Pricing",
  plan: {
    badge: "Open Source",
    title: "Free. All of it.",
    description:
      'Every package. The VS Code extension. The playground. MIT licensed. No account, no usage limits, no "community tier."',
    ctaText: "Get Started",
    ctaHref: siteLinks.github,
    features: [
      "@yeti/parse and @yeti/validate",
      "PostgreSQL, MySQL, SQLite, and SQL Server generators",
      "CLI, introspection, and diffing",
      "VS Code extension and language server",
      "Playground and Monaco tokens",
      "MIT licensed",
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
  description: "Everything you need to know about Yeti.",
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
        "Yes. The editor extension is optional. The CLI, parser, generators, and language server work without it. The packages live in the GitHub repo and are not published to npm yet, so build from source.",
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
    "Yeti is open source, MIT licensed, and built by one person. No accounts, no tiers, no lock-in, just a",
  primaryCta: { label: "Get started", href: siteLinks.github },
  secondaryCta: { label: "Get in touch", href: siteLinks.email },
  stats: [
    { value: "4", label: "Dialects" },
    { value: "MIT", label: "Licensed" },
    { value: "100%", label: "Free" },
  ],
  copyright: "© 2026 Yeti. MIT licensed.",
  links: [
    { name: "GitHub", href: siteLinks.github },
    { name: "Packages", href: siteLinks.packages },
    { name: "VS Code", href: siteLinks.vscode },
    { name: "Playground", href: "/playground" },
    { name: "Features", href: "#features" },
    { name: "Pricing", href: "#pricing" },
    { name: "FAQ", href: "#faq" },
  ],
  arrowCardHref: siteLinks.github,
} as const;
