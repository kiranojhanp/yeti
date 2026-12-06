import { Command } from "commander";
import { runDiff } from "./commands/diff";
import { runGenerate } from "./commands/generate";
import { runParse } from "./commands/parse";
import { runValidate } from "./commands/validate";

const program = new Command();

program
  .name("yeti")
  .description("Generate SQL from Yeti schemas")
  .version("0.0.4");

program
  .command("generate <file>")
  .description("Generate SQL from a .yeti schema")
  .option("-d, --dialect <dialect>", "postgres or sqlite", "postgres")
  .option("-o, --out-file <path>", "write SQL to a file")
  .option("--header", "include a generated-by header")
  .option("--json", "emit JSON")
  .action(
    (
      file: string,
      options: {
        dialect?: string;
        outFile?: string;
        header?: boolean;
        json?: boolean;
      }
    ) => {
      process.exitCode = runGenerate(file, options);
    }
  );

program
  .command("validate <file>")
  .description("Validate a .yeti schema")
  .option("--json", "emit JSON")
  .action((file: string, options: { json?: boolean }) => {
    process.exitCode = runValidate(file, options);
  });

program
  .command("parse <file>")
  .description("Print the parsed AST as JSON")
  .option("--json", "emit JSON")
  .action((file: string, options: { json?: boolean }) => {
    process.exitCode = runParse(file, options);
  });

program
  .command("diff <old> <new>")
  .description("Generate SQL to migrate from one schema to another")
  .option("-d, --dialect <dialect>", "postgres", "postgres")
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

program.parse();
