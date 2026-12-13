import { describe, expect, it } from "vitest";

import {
  comparisonContent,
  faqSectionContent,
  featuresSectionContent,
  footerContent,
  heroContent,
  howItWorksContent,
  navbarContent,
  pricingSectionContent,
  siteLinks,
  testimonialsSectionContent,
  type CellValue,
  type FeatureIconKey,
} from "../site-content";

const isAbsoluteUrl = (value: string) =>
  value.startsWith("https://") || value.startsWith("mailto:");

const CELL_VALUES: readonly CellValue[] = ["yes", "no", "partial", "note"];
const FEATURE_ICONS: readonly FeatureIconKey[] = [
  "parser",
  "postgres",
  "vscode",
  "extensible",
];

describe("site links", () => {
  it("are all absolute destinations", () => {
    for (const [key, href] of Object.entries(siteLinks)) {
      expect(isAbsoluteUrl(href), key).toBe(true);
    }
  });
});

describe("navbar content", () => {
  it("anchors every nav link to the section it names", () => {
    expect(navbarContent.navLinks.length).toBeGreaterThan(0);

    for (const link of navbarContent.navLinks) {
      expect(link.href).toBe(`#${link.id}`);
      expect(link.label.length).toBeGreaterThan(0);
    }

    expect(new Set(navbarContent.navLinks.map((link) => link.id)).size).toBe(
      navbarContent.navLinks.length
    );
  });

  it("points its external CTA at the GitHub repository", () => {
    expect(navbarContent.githubButton.label).toContain("GitHub");
    expect(navbarContent.githubButton.ariaLabel).toBe(
      navbarContent.githubButton.label
    );
  });
});

describe("hero content", () => {
  it("has a complete headline, description and both calls to action", () => {
    expect(heroContent.status).toContain("Open source");
    expect(heroContent.title.prefix.endsWith(".")).toBe(true);
    expect(heroContent.title.emphasis.endsWith(".")).toBe(true);
    expect(heroContent.description.length).toBeGreaterThan(80);
    expect(heroContent.description).toContain("PostgreSQL");
    expect(heroContent.ctas.primary.href).toBe("/playground");
    expect(isAbsoluteUrl(heroContent.ctas.secondary.href)).toBe(true);
    expect(heroContent.fact.href).toBe(siteLinks.vscode);
    expect(heroContent.fact.linkLabel).toBe(heroContent.fact.linkLabel.trim());
  });
});

describe("how it works content", () => {
  it("describes a three-step workflow with a command per step", () => {
    expect(howItWorksContent.steps).toHaveLength(3);

    for (const step of howItWorksContent.steps) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.description.length).toBeGreaterThan(0);
      expect(step.command.length).toBeGreaterThan(0);
    }

    expect(howItWorksContent.steps.map((step) => step.command)).toEqual([
      "schema.yeti",
      "yeti generate schema.yeti --dialect postgres",
      "psql -f schema.sql",
    ]);
  });
});

describe("features content", () => {
  it("uses a known icon for every feature", () => {
    expect(featuresSectionContent.items.length).toBeGreaterThan(0);

    for (const item of featuresSectionContent.items) {
      expect(FEATURE_ICONS).toContain(item.iconKey);
      expect(item.title.length).toBeGreaterThan(0);
      expect(item.description.length).toBeGreaterThan(0);
    }
  });

  it("pairs every outbound link with a label", () => {
    const linked = featuresSectionContent.items.filter((item) => item.href);

    expect(linked.length).toBeGreaterThan(0);
    for (const item of linked) {
      expect(isAbsoluteUrl(item.href!)).toBe(true);
      expect(item.linkLabel?.length).toBeGreaterThan(0);
    }
    expect(linked[0]?.href).toBe(siteLinks.vscode);
  });
});

describe("comparison content", () => {
  it("uses unique tool names", () => {
    expect(comparisonContent.tools).toEqual([
      "Yeti",
      "DBML",
      "Prisma",
      "Drizzle",
    ]);
    expect(new Set(comparisonContent.tools).size).toBe(
      comparisonContent.tools.length
    );
  });

  it("rates every row for every tool with a valid cell value", () => {
    expect(comparisonContent.rows.length).toBeGreaterThan(0);

    for (const row of comparisonContent.rows) {
      expect(Object.keys(row.values).sort()).toEqual(
        [...comparisonContent.tools].sort()
      );
      for (const value of Object.values(row.values)) {
        expect(CELL_VALUES).toContain(value);
      }
    }
  });

  it("only annotates tools that exist in the table", () => {
    const rows: readonly {
      label: string;
      values: Record<string, CellValue>;
      notes?: Record<string, string>;
    }[] = comparisonContent.rows;
    const blurbs: Record<string, { headline: string; body: string }> =
      comparisonContent.blurbs;

    for (const row of rows) {
      for (const tool of Object.keys(row.notes ?? {})) {
        expect(comparisonContent.tools).toContain(tool);
        expect(row.notes?.[tool]?.length).toBeGreaterThan(0);
      }
    }
    for (const tool of Object.keys(blurbs)) {
      expect(comparisonContent.tools).toContain(tool);
      expect(blurbs[tool]?.headline.length).toBeGreaterThan(0);
      expect(blurbs[tool]?.body.length).toBeGreaterThan(0);
    }
  });

  it("documents the legend labels the table relies on", () => {
    expect(comparisonContent.help.nativeSupport).toBe("Native support");
    expect(comparisonContent.help.partialSupport).toBe("Partial support");
    expect(comparisonContent.help.notAvailable).toBe("Not available");
    expect(comparisonContent.help.bodyPrefix).toContain("notes");
    expect(comparisonContent.help.bodySuffix).toContain("partial");
    expect(comparisonContent.help.footnote).toContain("Snapshot");
  });
});

describe("testimonials content", () => {
  it("highlights phrases that actually appear in each quote", () => {
    expect(testimonialsSectionContent.items.length).toBe(3);

    for (const item of testimonialsSectionContent.items) {
      expect(item.boldParts.length).toBeGreaterThan(0);
      for (const part of item.boldParts) {
        expect(item.quote).toContain(part);
      }
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.title.length).toBeGreaterThan(0);
    }
  });
});

describe("pricing content", () => {
  it("describes the free plan and its features", () => {
    const { plan } = pricingSectionContent;

    expect(plan.title.toLowerCase()).toContain("free");
    expect(isAbsoluteUrl(plan.ctaHref)).toBe(true);
    expect(plan.features.length).toBeGreaterThanOrEqual(4);

    for (const feature of plan.features) {
      expect(feature.length).toBeGreaterThan(0);
    }

    expect(isAbsoluteUrl(pricingSectionContent.support.ctaHref)).toBe(true);
    expect(pricingSectionContent.support.ctaLabel.length).toBeGreaterThan(0);
  });
});

describe("FAQ content", () => {
  it("has unique, non-empty question and answer pairs", () => {
    const questions = faqSectionContent.items.map((item) => item.question);

    expect(questions.length).toBeGreaterThanOrEqual(5);
    expect(new Set(questions).size).toBe(questions.length);

    for (const item of faqSectionContent.items) {
      expect(item.question.trim()).toBe(item.question);
      expect(item.answer.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("footer content", () => {
  it("lists real destinations and consistent stats", () => {
    expect(footerContent.stats.map((stat) => stat.value)).toEqual([
      "4",
      "MIT",
      "0",
    ]);
    expect(footerContent.stats.map((stat) => stat.label)).toEqual([
      "Dialects",
      "Licensed",
      "Runtime",
    ]);

    for (const link of footerContent.links) {
      expect(link.name.length).toBeGreaterThan(0);
      expect(
        isAbsoluteUrl(link.href) ||
          link.href.startsWith("#") ||
          link.href.startsWith("/")
      ).toBe(true);
    }

    expect(footerContent.primaryCta.href).toBe(siteLinks.github);
    expect(footerContent.secondaryCta.href).toBe(siteLinks.email);
    expect(footerContent.description).toContain("open source");
    expect(footerContent.copyright).toContain("MIT");
  });
});
