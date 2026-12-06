import { Command } from "commander";
import { runDiff } from "./commands/diff";
import { runFormat } from "./commands/format";
import { runGenerate } from "./commands/generate";
import { runLsp } from "./commands/lsp";
import { runParse } from "./commands/parse";
import { runPull } from "./commands/pull";
import type { PullOptions } from "./commands/pull";
import { runTypes } from "./commands/types";
import { runValidate } from "./commands/validate";

function collect(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

const program = new Command();

program
  .name("yeti")
  .description("Generate SQL from Yeti schemas")
  .version("0.0.4");

program
  .command("generate <file>")
  .description("Generate SQL from a .yeti schema")
  .option(
    "-d, --dialect <dialect>",
    "postgres, sqlite, mysql, or mssql",
    "postgres"
  )
  .option("-o, --out-file <path>", "write SQL to a file")
  .option("--header", "include a generated-by header")
  .option("--plugin <module>", "load a plugin (repeatable)", collect)
  .option("--json", "emit JSON")
  .action(
    async (
      file: string,
      options: {
        dialect?: string;
        outFile?: string;
        header?: boolean;
        json?: boolean;
        plugin?: string[];
      }
    ) => {
      process.exitCode = await runGenerate(file, {
        ...options,
        plugins: options.plugin,
      });
    }
  );

program
  .command("validate <file>")
  .description("Validate a .yeti schema")
  .option("--plugin <module>", "load a plugin (repeatable)", collect)
  .option("--json", "emit JSON")
  .action(
    async (
      file: string,
      options: { json?: boolean; plugin?: string[] }
    ) => {
      process.exitCode = await runValidate(file, {
        ...options,
        plugins: options.plugin,
      });
    }
  );

program
  .command("parse <file>")
  .description("Print the parsed AST as JSON")
  .option("--json", "emit JSON")
  .action((file: string, options: { json?: boolean }) => {
    process.exitCode = runParse(file, options);
  });

program
  .command("types <file>")
  .description("Generate TypeScript types or Zod schemas")
  .option("--zod", "generate Zod schemas instead of TypeScript types")
  .option("-o, --out-file <path>", "write output to a file")
  .option("--no-header", "omit the generated-by header")
  .option("--namespace-prefix", "prefix type names with the namespace")
  .option("--plugin <module>", "load a plugin (repeatable)", collect)
  .option("--json", "emit JSON")
  .action(
    async (
      file: string,
      options: {
        zod?: boolean;
        outFile?: string;
        header?: boolean;
        namespacePrefix?: boolean;
        json?: boolean;
        plugin?: string[];
      }
    ) => {
      process.exitCode = await runTypes(file, {
        ...options,
        plugins: options.plugin,
      });
    }
  );

program
  .command("lsp")
  .description("Start the Yeti language server on stdio")
  .action(() => {
    runLsp();
  });

program
  .command("format <file>")
  .description("Format a .yeti file")
  .option("--write", "write the formatted file in place")
  .option("--check", "exit 3 if the file is not formatted")
  .option("-o, --out-file <path>", "write the formatted output to a file")
  .option("--json", "emit JSON")
  .action(
    (
      file: string,
      options: {
        write?: boolean;
        check?: boolean;
        outFile?: string;
        json?: boolean;
      }
    ) => {
      process.exitCode = runFormat(file, options);
    }
  );

program
  .command("pull")
  .description("Introspect a database into a .yeti schema")
  .option(
    "-d, --dialect <dialect>",
    "postgres, sqlite, mysql, or mssql",
    "postgres"
  )
  .option(
    "--url <connection-string>",
    "PostgreSQL, MySQL, or SQL Server connection string"
  )
  .option("--path <file>", "SQLite database file")
  .option(
    "--schema <name>",
    "PostgreSQL, MySQL, or SQL Server schema to include"
  )
  .option("--namespace <name>", "namespace for SQLite tables", "main")
  .option("-o, --out-file <path>", "write the schema to a file")
  .option("--no-header", "omit the generated-by header")
  .option("--json", "emit the AST as JSON")
  .action(async (options: PullOptions) => {
    process.exitCode = await runPull(options);
  });

program
  .command("diff <old> <new>")
  .description("Generate SQL to migrate from one schema to another")
  .option("-d, --dialect <dialect>", "postgres or sqlite", "postgres")
  .option("-o, --out-file <path>", "write SQL to a file")
  .option("--allow-destructive", "include destructive changes")
  .option("--transaction", "wrap statements in a transaction")
  .option("--json", "emit JSON")
  .action(
    (
      oldFile: string,
      newFile: string,
      options: {
        dialect?: string;
        outFile?: string;
        allowDestructive?: boolean;
        transaction?: boolean;
        json?: boolean;
      }
    ) => {
      process.exitCode = runDiff(oldFile, newFile, options);
    }
  );

await program.parseAsync();
