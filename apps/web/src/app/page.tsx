import Script from "next/script";
import type { Metadata } from "next";
import type { CSSProperties } from "react";
import "./landing.css";
import { AnimatedSpan, Terminal, TypingAnimation } from "@/components/ui/terminal";
import { CodeComparison } from "@/components/ui/code-comparison";
import { CopyCommand } from "@/components/ui/copy-command";
import { FaqAccordion, type FaqEntry } from "@/components/ui/faq-accordion";
import { highlightCode } from "@/lib/highlight";

const base = process.env.NODE_ENV === "production" ? "/yeti" : "";
const INSTALL = "npm install -g @yeti-org/cli";

const title = "Yeti: schema language for four SQL databases";
const description =
  "One .yeti schema, four SQL databases. Generate PostgreSQL, MySQL, SQLite or SQL Server DDL you can read and apply. No ORM, no runtime, MIT licensed.";

export const metadata: Metadata = {
  title,
  description,
  metadataBase: new URL("https://kiranojhanp.github.io"),
  alternates: { canonical: "/yeti/" },
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "Yeti",
    locale: "en_US",
    url: "https://kiranojhanp.github.io/yeti/",
    images: [
      {
        url: "https://kiranojhanp.github.io/yeti/share.jpg",
        width: 1200,
        height: 750,
        alt: "Yeti's schema file beside the SQL it generates",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
    images: ["https://kiranojhanp.github.io/yeti/share.jpg"],
  },
  other: {
    "site-kind": "software",
    "page-type": "software",
  },
};

const links = {
  github: "https://github.com/kiranojhanp/yeti",
  quickStart:
    "https://github.com/kiranojhanp/yeti/blob/main/docs/getting-started.md",
  cli: "https://github.com/kiranojhanp/yeti/blob/main/docs/cli.md",
  dialects: "https://github.com/kiranojhanp/yeti/blob/main/docs/dialects.md",
  introspection:
    "https://github.com/kiranojhanp/yeti/blob/main/docs/introspection.md",
  diffing: "https://github.com/kiranojhanp/yeti/blob/main/docs/diffing.md",
  comparison:
    "https://github.com/kiranojhanp/yeti/blob/main/docs/comparison.md",
  vscode:
    "https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti",
  npm: "https://www.npmjs.com/package/@yeti-org/cli",
  packages: "https://github.com/kiranojhanp/yeti/tree/main/packages",
  issues: "https://github.com/kiranojhanp/yeti/issues",
  coffee: "https://buymeacoffee.com/kiranojhanp",
} as const;

function Arrow() {
  return (
    <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
      <path className="m-arrow__stem" d="M1 6h8" />
      <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
  );
}

function Chev() {
  return (
    <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
      <path
        d="M3 4.5l3 3 3-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Logo({ lazy = false }: { lazy?: boolean }) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`${base}/icon.png`}
        alt=""
        width={27}
        height={27}
        loading={lazy ? "lazy" : undefined}
      />
      Yeti
    </>
  );
}

const SCHEMA = `namespace n:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
  entity posts:
    id: serial @pk
    author_id: integer! @fk(> users.id, onDelete: cascade)
    title: varchar(200)!`;

const SQL = `CREATE SCHEMA "n";
CREATE TABLE "n"."users" (
  "id" SERIAL PRIMARY KEY,
  "email" VARCHAR(255) UNIQUE NOT NULL
);
CREATE TABLE "n"."posts" (
  "id" SERIAL PRIMARY KEY,
  "author_id" INTEGER NOT NULL,
  "title" VARCHAR(200) NOT NULL
);
ALTER TABLE "n"."posts"
  ADD CONSTRAINT "author_id"
  FOREIGN KEY ("author_id")
  REFERENCES "n"."users" ("id")
  ON DELETE CASCADE;`;

const faqItems: (FaqEntry & { plain: string })[] = [
  {
    question: "Is Yeti an ORM?",
    plain:
      "No. It defines the schema and writes SQL. It does not touch queries, models or your application code.",
    answer: (
      <p>
        No. It defines the schema and writes SQL. It does not touch queries,
        models or your application code.
      </p>
    ),
  },
  {
    question: "Can I use it on an existing database?",
    plain:
      "Yes. yeti pull reads an existing database into a .yeti file, then you keep that file in version control.",
    answer: (
      <p>
        Yes. <code className="inline-code-chip">yeti pull</code> reads an
        existing database into a .yeti file, then you keep that file in version
        control.
      </p>
    ),
  },
  {
    question: "Does it run migrations?",
    plain:
      "No. yeti diff writes the SQL; psql, DbUp, Flyway or your own script applies it.",
    answer: (
      <p>
        No. <code className="inline-code-chip">yeti diff</code> writes the SQL;
        psql, DbUp, Flyway or your own script applies it.
      </p>
    ),
  },
  {
    question: "Is it stable?",
    plain:
      "It is pre-1.0, currently v0.0.4. The syntax is usable, but APIs may change before 1.0.",
    answer: (
      <p>
        It is pre-1.0, currently v0.0.4. The syntax is usable, but APIs may
        change before 1.0.
      </p>
    ),
  },
  {
    question: "Does it write TypeScript?",
    plain:
      "Yes. The same schema file writes TypeScript interfaces and Zod schemas, so the app and the database share one definition.",
    answer: (
      <p>
        Yes. The same schema file writes TypeScript interfaces and Zod
        schemas, so the app and the database share one definition.
      </p>
    ),
  },
  {
    question: "Does every command work on every database?",
    plain:
      "Generation and introspection cover all four. Diff currently covers PostgreSQL and SQLite.",
    answer: (
      <p>
        Generation and introspection cover all four. Diff currently covers
        PostgreSQL and SQLite.
      </p>
    ),
  },
];

const siteUrl = "https://kiranojhanp.github.io";
const pageUrl = `${siteUrl}/yeti/`;

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "Yeti",
      applicationCategory: "DeveloperApplication",
      operatingSystem: "macOS, Linux, Windows",
      description,
      url: pageUrl,
      image: `${siteUrl}/yeti/share.jpg`,
      softwareVersion: "0.0.4",
      license: "https://github.com/kiranojhanp/yeti/blob/main/LICENSE",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "USD",
      },
      sameAs: [
        "https://github.com/kiranojhanp/yeti",
        "https://www.npmjs.com/package/@yeti-org/cli",
        "https://marketplace.visualstudio.com/items?itemName=kiranojhanp.yeti",
      ],
    },
    {
      "@type": "FAQPage",
      mainEntity: faqItems.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: {
          "@type": "Answer",
          text: item.plain,
        },
      })),
    },
  ],
};

export default async function Page() {
  const [schemaHtml, sqlHtml] = await Promise.all([
    highlightCode(SCHEMA, "yeti", [7]),
    highlightCode(SQL, "sql", [11, 12, 13, 14, 15]),
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <link
        rel="stylesheet"
        href={`${base}/assets/motion/motion.css`}
      />
      <link rel="modulepreload" href={`${base}/assets/moments/moments.js`} />
      <link rel="modulepreload" href={`${base}/assets/moments/lib.js`} />
      <link
        rel="modulepreload"
        href={`${base}/assets/moments/counter-rolls/moment.js`}
      />
      <header className="nav">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <a className="nav__logo" href="#top">
            <Logo />
          </a>
          <nav className="nav__links" aria-label="Main">
            <div className="nav__item">
              <a className="nav__link" href="#generate">
                Schema <Chev />
              </a>
              <div className="nav__menu">
                <div className="wrap grid">
                  <div className="menu-col span-3">
                    <p className="t-label">Schema</p>
                    <a href="#generate">
                      One file, four dialects
                      <span>PostgreSQL, MySQL, SQLite, SQL Server</span>
                    </a>
                    <a href="#features">
                      Entities and relations
                      <span>Keys, indexes, enums, checks</span>
                    </a>
                  </div>
                  <div className="menu-col span-3">
                    <p className="t-label">CLI</p>
                    <a href="#generate">
                      Generate and validate
                      <span>One command for each target</span>
                    </a>
                    <a href="#features">
                      Pull and diff
                      <span>Existing databases, explicit renames</span>
                    </a>
                  </div>
                  <a className="menu-card span-3" style={{ gridColumnStart: 10 }} href="#generate">
                    <div className="panel">
                      <pre>{`schema.yeti
  users
  posts
  role`}</pre>
                    </div>
                    <span className="t-card">schema.yeti</span>
                    <span className="t-small muted">
                      A complete schema, ready to generate.
                    </span>
                  </a>
                </div>
              </div>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#features">
                CLI
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#free">
                License
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#faq">
                FAQ
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href={`${base}/playground/`}>
                Playground
              </a>
            </div>
            <div className="nav__item nav__cta-mobile">
              <a className="nav__link" href="#install">
                Install the CLI
              </a>
            </div>
          </nav>
          <button
            className="nav__toggle"
            type="button"
            aria-expanded="false"
            aria-label="Menu"
            style={{ marginLeft: "auto" }}
          >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path
                d="M2 5h14M2 13h14"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        <section
          className="hero hero--collage"
          data-enter="off"
          aria-labelledby="hero-h"
        >
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                <h1 id="hero-h">
                  One schema.
                  <br />
                  Four&nbsp;SQL databases.
                </h1>
                <p className="hero__lead">
                  Write tables, keys and relations in one .yeti file. Generate
                  PostgreSQL, MySQL, SQLite or SQL Server DDL you can read and
                  apply — no ORM, no runtime.
                </p>
                <div className="btn-row">
                  <a className="btn btn--primary" href="#install">
                    Install Yeti <Arrow />
                  </a>
                  <a className="btn btn--secondary" href={`${base}/playground/`}>
                    Try it in the browser
                  </a>
                </div>
                <div className="hero-links">
                  <a
                    className="hero-link"
                    href={links.vscode}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${base}/assets/icons/vscode.svg`}
                      alt=""
                      width={18}
                      height={18}
                    />
                    VS Code extension
                    <span className="hero-link__arrow" aria-hidden="true">
                      ↗
                    </span>
                  </a>
                  <a
                    className="hero-link"
                    href={links.npm}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`${base}/assets/icons/npm.svg`}
                      alt=""
                      width={18}
                      height={18}
                    />
                    npm package
                    <span className="hero-link__arrow" aria-hidden="true">
                      ↗
                    </span>
                  </a>
                </div>
              </div>

              <div
                className="hero__art span-6 split-right"
                role="img"
                aria-label="A complete Yeti schema with a posts-to-users relation, and the PostgreSQL DDL it generated"
              >
                <Terminal className="terminal-landing ui">
                  <TypingAnimation duration={12} className="terminal-command">
                    $ yeti generate schema.yeti --dialect postgres
                  </TypingAnimation>
                  <AnimatedSpan className="terminal-file terminal-file--schema">
                    <span>schema.yeti</span>
                    <span>valid</span>
                  </AnimatedSpan>
                  <AnimatedSpan className="terminal-code terminal-code--schema">
                    <span dangerouslySetInnerHTML={{ __html: schemaHtml }} />
                  </AnimatedSpan>
                  <AnimatedSpan className="terminal-file terminal-file--sql">
                    <span>schema.sql</span>
                    <span>generated</span>
                  </AnimatedSpan>
                  <AnimatedSpan className="terminal-code terminal-code--sql">
                    <span dangerouslySetInnerHTML={{ __html: sqlHtml }} />
                  </AnimatedSpan>
                </Terminal>
              </div>
            </div>
          </div>
        </section>

        <section
          className="section"
          id="generate"
          aria-labelledby="generate-h"
        >
          <div className="wrap">
            <div className="section-head">
              <h2 id="generate-h">
                Every key, constraint and cascade, intact.
              </h2>
              <p>
                The left pane is the .yeti file. The right is the DDL Yeti
                writes for your target. Inspect it, then apply it with psql,
                DbUp, Flyway or your own runner.
              </p>
              <a className="link" href={links.quickStart}>
                Read the quick start
              </a>
            </div>
            <CodeComparison
              className="ui"
              beforeHtml={schemaHtml}
              afterHtml={sqlHtml}
              beforeFilename="schema.yeti"
              afterFilename="schema.sql"
            />
            <p className="code-compare-rel">
              <span className="code-compare-rel__key">author_id</span>
              <span aria-hidden="true">→</span>
              <span className="code-compare-rel__key">users.id</span>
              <span className="code-compare-rel__note">ON DELETE CASCADE</span>
            </p>
          </div>
        </section>

        <section
          className="section"
          id="features"
          aria-labelledby="features-h"
          style={{ "--hm": 2 } as CSSProperties}
        >
          <div className="wrap">
            <div className="section-head">
              <h2 id="features-h">
                One file, four jobs.{" "}
                <span className="muted">
                  Generate, apply, pull and diff from the same schema.
                </span>
              </h2>
            </div>

            <div className="bento">
              <a
                className="bento__item bento__item--wide"
                href={links.dialects}
                target="_blank"
                rel="noreferrer"
              >
                <div className="bento__top">
                  <span className="bento__kicker">Generate</span>
                  <span className="bento__arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
                <h3>Dialect-correct DDL</h3>
                <p>
                  Types, indexes, keys and constraints written for each target.
                </p>
                <div
                  className="bento__art bento__art--diagram"
                  role="img"
                  aria-label="One schema node branching to PostgreSQL, MySQL, SQLite and SQL Server"
                >
                  <div className="hub" aria-hidden="true">
                    <div className="hub__in">
                      <i />
                      schema.yeti
                    </div>
                    <div className="hub__stem" />
                    <div className="hub__bus" />
                    <div className="hub__out">
                      <span>
                        <b>PostgreSQL</b>
                      </span>
                      <span>
                        <b>MySQL</b>
                      </span>
                      <span>
                        <b>SQLite</b>
                      </span>
                      <span>
                        <b>SQL Server</b>
                      </span>
                    </div>
                  </div>
                </div>
              </a>

              <a
                className="bento__item"
                href={links.quickStart}
                target="_blank"
                rel="noreferrer"
              >
                <div className="bento__top">
                  <span className="bento__kicker">Output</span>
                  <span className="bento__arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
                <h3>No migration framework</h3>
                <p>
                  A .sql file you keep in version control and apply when you
                  deploy.
                </p>
                <div
                  className="bento__art bento__art--term"
                  role="img"
                  aria-label="A terminal running yeti generate and psql"
                >
                  <div className="bterm" aria-hidden="true">
                    <span>
                      <i className="t-p">$</i> yeti generate schema.yeti --dialect postgres
                    </span>
                    <span className="t-o">→ schema.sql</span>
                    <span className="t-gap" />
                    <span className="t-ok">{'CREATE TABLE "n"."posts" ('}</span>
                    <span>{'  "id" SERIAL PRIMARY KEY,'}</span>
                    <span>{'  "author_id" INTEGER NOT NULL'}</span>
                    <span>{");"}</span>
                    <span className="t-gap" />
                    <span className="t-ok">{'ALTER TABLE "n"."posts" ADD CONSTRAINT'}</span>
                    <span>{'  "author_id" FOREIGN KEY ("author_id")'}</span>
                    <span>{'  REFERENCES "n"."users" ("id")'}</span>
                    <span>{'  ON DELETE CASCADE;'}</span>
                  </div>
                </div>
              </a>

              <a
                className="bento__item"
                href={links.introspection}
                target="_blank"
                rel="noreferrer"
              >
                <div className="bento__top">
                  <span className="bento__kicker">Pull</span>
                  <span className="bento__arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
                <h3>Start from a live database</h3>
                <div
                  className="bento__art bento__art--term"
                  role="img"
                  aria-label="A terminal pulling an existing PostgreSQL database into a schema file"
                >
                  <div className="bterm bterm--compact" aria-hidden="true">
                    <span>
                      <i className="t-p">$</i> yeti pull postgres://…/app
                    </span>
                    <span className="t-o">→ schema.yeti</span>
                    <span>
                      <i className="t-p">$</i> yeti validate schema.yeti
                    </span>
                    <span className="t-ok">✓ schema.yeti is valid</span>
                  </div>
                </div>
              </a>

              <a
                className="bento__item bento__item--wide"
                href={links.diffing}
                target="_blank"
                rel="noreferrer"
              >
                <div className="bento__top">
                  <span className="bento__kicker">Diff</span>
                  <span className="bento__arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
                <h3>Destructive changes stop here</h3>
                <div
                  className="bento__art bento__art--term"
                  role="img"
                  aria-label="A schema diff with an explicit rename and a blocked destructive change"
                >
                  <div className="bterm bterm--compact" aria-hidden="true">
                    <span>
                      <i className="t-c">entity users</i> @renamed_from(accounts):
                    </span>
                    <span className="t-del">- CREATE TABLE accounts</span>
                    <span className="t-add">+ CREATE TABLE users</span>
                    <span className="t-warn">! destructive change blocked</span>
                  </div>
                </div>
              </a>
            </div>
          </div>
        </section>

        <section className="section" id="why" aria-labelledby="why-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="why-h">Your schema should not live inside an ORM.</h2>
            </div>
            <div className="grid">
              <div className="span-5 why-copy">
                <p>
                  Yeti owns only the schema. Keep your query layer, your
                  migrations and your deploy process — the database still gets
                  plain SQL.
                </p>
                <a className="link" href={links.comparison}>
                  Read the comparison
                </a>
                <div className="stats why-stats" data-moment="counter-rolls">
                  <div>
                    <div className="t-stat">4</div>
                    <p>SQL dialects supported today</p>
                  </div>
                  <div>
                    <div className="t-stat">8</div>
                    <p>CLI commands in one install</p>
                  </div>
                  <div>
                    <div className="t-stat">0</div>
                    <p>runtime packages in your app</p>
                  </div>
                </div>
              </div>
              <div className="span-6 split-right">
                <div
                  className="trade"
                  role="img"
                  aria-label="A comparison of what an ORM owns against what Yeti owns"
                >
                  <div className="trade__head" aria-hidden="true">
                    <span>What moves</span>
                    <span>ORM</span>
                    <span>Yeti</span>
                  </div>
                  <div className="trade__row">
                    <span className="trade__dim">Schema</span>
                    <span className="trade__lose">classes and decorators</span>
                    <span className="trade__win">one .yeti file</span>
                  </div>
                  <div className="trade__row">
                    <span className="trade__dim">Migrations</span>
                    <span className="trade__lose">generated for you</span>
                    <span className="trade__win">SQL you read and apply</span>
                  </div>
                  <div className="trade__row">
                    <span className="trade__dim">Runtime</span>
                    <span className="trade__lose">a package in your app</span>
                    <span className="trade__win">nothing to deploy</span>
                  </div>
                  <div className="trade__row">
                    <span className="trade__dim">Deploy</span>
                    <span className="trade__lose">a server or build step</span>
                    <span className="trade__win">the SQL file alone</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          className="section"
          id="free"
          aria-labelledby="free-h"
        >
          <div className="wrap">
            <div className="license">
              <div className="license__copy">
                <div className="section-head">
                  <h2 id="free-h">Free, not freemium.</h2>
                  <p>
                    Every package, the CLI, the language server and the VS Code
                    extension. The whole toolchain, no asterisk.
                  </p>
                </div>
                <ul className="rows free-rows">
                  <li>
                    <span className="rows__name">Price</span>
                    <span className="rows__value">$0</span>
                  </li>
                  <li>
                    <span className="rows__name">License</span>
                    <span className="rows__value">MIT</span>
                  </li>
                  <li>
                    <span className="rows__name">Account required</span>
                    <span className="rows__value">None</span>
                  </li>
                  <li>
                    <span className="rows__name">Seats</span>
                    <span className="rows__value">Unlimited</span>
                  </li>
                  <li>
                    <span className="rows__name">Paid tier</span>
                    <span className="rows__value">None</span>
                  </li>
                  <li>
                    <span className="rows__name">Runtime packages</span>
                    <span className="rows__value">0</span>
                  </li>
                  <li>
                    <span className="rows__name">Source</span>
                    <span className="rows__value">GitHub</span>
                  </li>
                  <li>
                    <span className="rows__name">Current version</span>
                    <span className="rows__value">v0.0.4 (pre-1.0)</span>
                  </li>
                </ul>
                <div className="free-phone-extra">
                  <p>Install it, read the source, or fork it.</p>
                </div>
                <div className="btn-row">
                  <a className="btn btn--secondary" href={links.github}>
                    View source on GitHub
                  </a>
                </div>
              </div>
              <div
                className="license__term"
                id="install"
                style={{ scrollMarginTop: "80px" }}
                role="img"
                aria-label="A terminal installing the Yeti CLI and generating a schema"
              >
                <div className="license__bar" aria-hidden="true">
                  <span>terminal</span>
                  <span className="license__status">v0.0.4</span>
                </div>
                <div className="bterm" aria-hidden="true">
                  <span>
                    <i className="t-p">$</i> npm install -g @yeti-org/cli
                  </span>
                  <span>
                    <i className="t-p">$</i> yeti --version
                  </span>
                  <span className="t-ok">0.0.4</span>
                  <span className="t-gap" />
                  <span>
                    <i className="t-p">$</i> yeti generate schema.yeti
                  </span>
                  <span>{"    "}--dialect postgres</span>
                  <span className="t-o">→ schema.sql</span>
                  <span className="t-gap" />
                  <span>
                    <i className="t-p">$</i> psql -f schema.sql
                  </span>
                  <span className="t-ok">CREATE SCHEMA</span>
                  <span className="t-ok">{'CREATE TABLE "n"."users" ('}</span>
                  <span>{'  "id" SERIAL PRIMARY KEY,'}</span>
                  <span>{'  "email" VARCHAR(255) UNIQUE NOT NULL'}</span>
                  <span>{");"}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="section" id="faq" aria-labelledby="faq-h">
          <div className="wrap grid grid--top">
            <div className="span-5 faq-head">
              <h2 id="faq-h">Questions</h2>
              <p>What to know before you install.</p>
              <a className="link" href={links.issues}>
                Ask on GitHub
              </a>
              <div className="db-card">
                <span className="db-card__label">Supported databases</span>
                <ul className="db-card__list">
                  <li>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <span className="db-card__tile">
                      <img
                        src={`${base}/assets/icons/postgresql.svg`}
                        alt=""
                        width={18}
                        height={18}
                      />
                    </span>
                    PostgreSQL
                  </li>
                  <li>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <span className="db-card__tile">
                      <img
                        src={`${base}/assets/icons/mysql.svg`}
                        alt=""
                        width={18}
                        height={18}
                      />
                    </span>
                    MySQL
                  </li>
                  <li>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <span className="db-card__tile">
                      <img
                        src={`${base}/assets/icons/sqlite.svg`}
                        alt=""
                        width={18}
                        height={18}
                      />
                    </span>
                    SQLite
                  </li>
                  <li>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <span className="db-card__tile">
                      <img
                        src={`${base}/assets/icons/sql-server.svg`}
                        alt=""
                        width={24}
                        height={24}
                      />
                    </span>
                    SQL Server
                  </li>
                </ul>
              </div>
            </div>
            <div className="span-6 split-right">
              <FaqAccordion items={faqItems} />
            </div>
          </div>
        </section>
      </main>

      <footer
        className="footer closing footer--statement"
        id="contact"
        aria-labelledby="close-h"
      >
        <div className="wrap">
          <div className="closing__cta close--type">
            <div className="section-head">
              <h2 id="close-h">Start with one command.</h2>
              <p className="t-lead">
                No account. No runtime. MIT licensed.
              </p>
            </div>
            <CopyCommand command={INSTALL} />
            <a className="link closing__alt" href={links.quickStart}>
              Read the quick start
            </a>
          </div>
          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-4">
                <a className="nav__logo" href="#top">
                  <Logo lazy />
                </a>
                <p className="footer__lede">
                  Schema in. Plain SQL out.
                </p>
              </div>
              <div className="span-2 footer__col">
                <h3>Product</h3>
                <ul>
                  <li>
                    <a href="#generate">How it works</a>
                  </li>
                  <li>
                    <a href="#features">CLI</a>
                  </li>
                  <li>
                    <a href="#free">License</a>
                  </li>
                  <li>
                    <a href="#faq">FAQ</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Docs</h3>
                <ul>
                  <li>
                    <a href={links.quickStart}>Quick start</a>
                  </li>
                  <li>
                    <a href={links.cli}>CLI</a>
                  </li>
                  <li>
                    <a href={links.dialects}>Dialects</a>
                  </li>
                  <li>
                    <a href={links.github}>GitHub</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>More</h3>
                <ul>
                  <li>
                    <a href={`${base}/playground/`}>Playground</a>
                  </li>
                  <li>
                    <a href={links.vscode}>VS Code</a>
                  </li>
                  <li>
                    <a href={links.packages}>Packages</a>
                  </li>
                  <li>
                    <a href={links.coffee}>Buy a coffee</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h3>Contact</h3>
                <ul>
                  <li>
                    <a href={links.issues}>Issues</a>
                  </li>
                  <li>
                    <a href={links.github}>Source</a>
                  </li>
                </ul>
              </div>
            </div>
            <div className="footer__legal">
              <span>© 2026 Yeti. MIT licensed.</span>
              <span>Product names are trademarks of their owners.</span>
            </div>
          </div>
        </div>
      </footer>
      <Script
        src={`${base}/assets/backgrounds/backgrounds.js`}
        strategy="afterInteractive"
      />
      <Script
        src={`${base}/assets/system.js`}
        type="module"
        strategy="afterInteractive"
      />
      <Script
        src={`${base}/assets/motion/motion.js`}
        type="module"
        strategy="afterInteractive"
      />
      <Script
        src={`${base}/assets/layout/layout.js`}
        type="module"
        strategy="afterInteractive"
      />
    </>
  );
}
