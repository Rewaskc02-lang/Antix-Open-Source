import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function readJson(path) {
  return JSON.parse(await readFile(new URL(path, root), "utf8"));
}

test("root manifest exposes every required quality gate", async () => {
  const manifest = await readJson("package.json");

  for (const script of [
    "audit",
    "build",
    "check",
    "format:check",
    "lint",
    "test",
    "test:coverage",
    "typecheck",
  ]) {
    assert.equal(typeof manifest.scripts?.[script], "string", script);
  }

  assert.equal(manifest.private, true);
  assert.match(manifest.packageManager, /^pnpm@\d+\.\d+\.\d+$/);
});

test("workspace definition includes applications, services, and packages", async () => {
  const workspace = await readFile(
    new URL("pnpm-workspace.yaml", root),
    "utf8",
  );

  assert.match(workspace, /apps\/\*/);
  assert.match(workspace, /services\/\*/);
  assert.match(workspace, /packages\/\*/);
  assert.match(workspace, /disallowWorkspaceCycles:\s*true/);
});

test("initial workspaces declare build, lint, test, and typecheck scripts", async () => {
  const expected = new Map([
    ["apps/relay/package.json", "@agentbridge/relay"],
    ["apps/web/package.json", "@agentbridge/web"],
    ["services/desktop-worker/package.json", "@agentbridge/desktop-worker"],
    ["packages/foundation/package.json", "@agentbridge/foundation"],
  ]);

  for (const [path, name] of expected) {
    const manifest = await readJson(path);
    assert.equal(manifest.name, name);
    assert.equal(manifest.private, true);
    for (const script of ["build", "lint", "test", "typecheck"]) {
      assert.equal(
        typeof manifest.scripts?.[script],
        "string",
        `${path}:${script}`,
      );
    }
  }
});

test("repository protects secrets and generated files", async () => {
  const ignore = await readFile(new URL(".gitignore", root), "utf8");
  const entries = new Set(ignore.split(/\r?\n/u));

  for (const entry of [
    "node_modules/",
    "dist/",
    ".env",
    "*.pem",
    "coverage/",
  ]) {
    assert.equal(entries.has(entry), true, entry);
  }
});
