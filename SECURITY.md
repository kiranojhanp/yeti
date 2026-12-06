# Security

Yeti is a build-time schema tool. It parses files, generates SQL, and can connect
to a database when you run `yeti pull`. Treat schemas, plugins, and connection
strings as trusted inputs for the people who can change them.

## Supported versions

Yeti is pre-1.0. There are no long-term support branches yet. Security fixes are
applied to the latest `main`.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use GitHub's private
security advisory flow:

1. Open the repository's **Security** tab.
2. Choose **Report a vulnerability**.
3. Include the affected command or package, a minimal reproduction, and the
   impact you expect.

You will get an acknowledgement as soon as possible. Please give the project a
reasonable window to ship a fix before disclosing the issue publicly.

## Scope

Areas worth reporting:

- SQL injection caused by a generated identifier or literal that is not escaped
- Parser crashes or pathological memory use on untrusted input
- Path traversal in multi-file imports or plugin loading
- Command or connection-string handling in `yeti pull`
- Language server crashes or unsafe workspace edits

## Trust model

- **Schemas** are trusted input. Yeti does not sandbox a schema. A default value
  written as a function call is emitted as SQL because that is what the schema
  author asked for.
- **Plugins** run in the same process as the CLI. They can read files, open
  connections, and execute code. Only load plugins you trust.
- **Generated SQL** is plain DDL. Review it before running it, especially with
  `--allow-destructive`.
- **Introspection** opens a database connection with the credentials you pass.
  Use a read-only account when pulling a production database.
- **The playground** runs entirely in the browser. It does not send schemas to a
  server, but Monaco loads from a CDN.

## Dependencies

The workspace uses Bun for installation. The CLI bundles its database drivers.
If you find a vulnerable transitive dependency, report it with the same private
advisory flow.
