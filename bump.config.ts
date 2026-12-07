import { defineConfig } from "bumpp";

export default defineConfig({
  // Bump the root and every workspace package to the same version.
  recursive: true,
  // Keep bun.lock in sync with the new workspace versions before committing.
  install: true,
  // Stage every file changed by the bump, including the regenerated bun.lock.
  all: true,
  commit: "chore: release {tag}",
  push: true,
  // CI creates the tag after the release PR is merged.
  tag: false,
  // Release through a pull request so main stays protected; merging it lets CI
  // tag and publish.
  pr: {
    branch: "release/v{version}",
    base: "main",
    title: "chore: release {tag}",
    body: "{oldVersion} → {version}",
  },
});
