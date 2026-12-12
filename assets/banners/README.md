# Banners

The repo and package banners are generated with
[banner-maker](https://github.com/obarlik/banner-maker). The Python tool is not
vendored here. Run it with `uv` and keep the output in this directory.

## Regenerate

Run banner-maker from a temporary checkout so it can find its bundled fonts:

```bash
git clone https://github.com/obarlik/banner-maker /tmp/banner-maker
cd /tmp/banner-maker

uvx --from /tmp/banner-maker banner-maker \
  --title "@yeti-org/parse" \
  --subtitle "Schema text to a typed AST." \
  --icon /path/to/yeti/apps/web/public/icon.png \
  --bg "#0f172a:#312e81:diagonal" \
  --text "#f8fafc" \
  --accent "#a5b4fc" \
  --pattern "dots:white:14" \
  --rounded "24" \
  --output /path/to/yeti/assets/banners/parse.png
```

If you run `uvx` from a different directory, banner-maker may fall back to its
default font. Clone the repo first and run from the clone.

## Palette

| Group      | Files                                                                                         | Gradient              | Accent    |
| ---------- | --------------------------------------------------------------------------------------------- | --------------------- | --------- |
| Main       | `yeti.png`, `yeti-jojo.png`                                                                   | `#101826` → `#3b2f5e` | `#22d3ee` |
| Core       | `parse.png`, `validate.png`, `generator.png`                                                  | `#0f172a` → `#312e81` | `#a5b4fc` |
| Generators | `pg-generator.png`, `mysql-generator.png`, `sqlite-generator.png`, `mssql-generator.png`      | `#0b1f1a` → `#115e59` | `#5eead4` |
| Tooling    | `cli.png`, `diff.png`, `introspect.png`, `ts.png`, `project.png`, `format.png`, `plugins.png` | `#1a1024` → `#5b2168` | `#f0abfc` |
| Editors    | `lsp.png`, `monaco.png`, `vscode-plugin.png`                                                  | `#0b172a` → `#0e7490` | `#67e8f9` |
| Web        | `web.png`                                                                                     | `#13111c` → `#4338ca` | `#a5b4fc` |

All banners use:

- 1024×256 output
- The Yeti icon from `apps/web/public/icon.png`
- `dots:white:14` pattern
- `#f8fafc` text
- 24px rounded corners

The repo header uses `yeti-jojo.png`: the main palette and text with
`yeti-jojo-pose.png` placed on the right in place of the circular icon.

## README links

Package READMEs use absolute raw GitHub URLs:

```md
<img
  src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/parse.png"
  alt="@yeti-org/parse"
  width="100%"
/>
```

Absolute URLs keep the images working on npm, where the repo's `assets/` folder
is not part of the package tarball.
