import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const requiredFiles = [
  "compose.yaml",
  "deploy/Dockerfile.relay",
  "deploy/Dockerfile.web",
  "deploy/Caddyfile",
  "deploy/backup.sh",
  "deploy/restore.sh",
  "scripts/package-macos-worker.mjs",
  "docs/operations/self-hosting.md",
  "docs/operations/backup-and-restore.md",
  "docs/operations/rollback.md",
  "docs/operations/vercel.md",
  "docs/releases/private-alpha.md",
  "docs/security/phase-10-review.md",
  "docs/privacy.md",
  ".github/workflows/ci.yml",
  ".github/workflows/private-alpha-smoke.yml",
  ".github/dependabot.yml",
  "CHANGELOG.md",
];

test("private-alpha release bundle contains every required operator artifact", async () => {
  for (const path of requiredFiles) {
    const contents = await readFile(path, "utf8");
    assert.ok(contents.trim().length > 20, `${path} must not be empty`);
  }
});

test("Vercel services preserve the public relay contract and web fallback", async () => {
  const configuration = JSON.parse(await readFile("vercel.json", "utf8"));
  const relayTypeScript = JSON.parse(
    await readFile("apps/relay/tsconfig.json", "utf8"),
  );
  const relayPackage = JSON.parse(
    await readFile("apps/relay/package.json", "utf8"),
  );
  const relayEntrypoint = await readFile("apps/relay/src/app.mts", "utf8");
  const relayVercelBuild = await readFile(
    "apps/relay/scripts/build-vercel.mjs",
    "utf8",
  );

  assert.deepEqual(Object.keys(configuration.services), ["relay", "web"]);
  assert.deepEqual(configuration.services.relay, {
    root: "apps/relay",
    framework: "fastify",
    entrypoint: "src/app.mts",
    buildCommand: "pnpm build:vercel",
    devCommand: "pnpm dev",
  });
  assert.deepEqual(configuration.services.web, {
    root: "apps/web",
    framework: "vite",
  });
  assert.deepEqual(configuration.rewrites, [
    { source: "/v1/(.*)", destination: { service: "relay" } },
    { source: "/health", destination: { service: "relay" } },
    { source: "/ready", destination: { service: "relay" } },
    { source: "/(.*)", destination: { service: "web" } },
  ]);

  for (const service of Object.values(configuration.services)) {
    assert.equal(
      "bindings" in service,
      false,
      "a binding must not be declared until a runtime service caller exists",
    );
  }
  assert.ok(
    relayTypeScript.include.includes("src/**/*.mts"),
    "the ESM Vercel entrypoint must be included in relay builds",
  );
  assert.equal(
    relayPackage.scripts["build:vercel"],
    "node scripts/build-vercel.mjs",
  );
  assert.match(relayVercelBuild, /rm\(.+dist.+recursive: true/u);
  assert.match(relayVercelBuild, /bundle: true/u);
  assert.match(relayVercelBuild, /dist\/app\.mjs/u);
  assert.match(relayEntrypoint, /process\.env\.HOST \?\? "0\.0\.0\.0"/u);
  assert.match(relayEntrypoint, /process\.env\.PORT \?\? 3000/u);
  assert.match(relayEntrypoint, /relay_host_listening/u);
  assert.match(relayEntrypoint, /void app/u);
  assert.doesNotMatch(relayEntrypoint, /await app\.listen/u);
  assert.match(relayEntrypoint, /export default app\.server;/u);
  assert.match(
    relayEntrypoint,
    /clerkIdentityVerifierFromEnvironment\(process\.env\)/u,
  );
  assert.match(relayEntrypoint, /identityVerifier \? \{ identityVerifier \}/u);
});

test("compose deployment has health checks, durable storage, and no embedded secret", async () => {
  const compose = await readFile("compose.yaml", "utf8");
  const backup = await readFile("deploy/backup.sh", "utf8");
  const restore = await readFile("deploy/restore.sh", "utf8");
  assert.match(compose, /healthcheck:/u);
  assert.match(compose, /postgres_data:/u);
  assert.match(compose, /\$\{DATABASE_PASSWORD:\?/u);
  assert.doesNotMatch(compose, /password:\s*["']?[A-Za-z0-9]{12,}/iu);
  assert.match(backup, /DATABASE_HOST/u);
  assert.match(backup, /pg_restore --list/u);
  assert.match(restore, /RESTORE_CONFIRM_DATABASE/u);
  assert.match(restore, /--exit-on-error/u);
});

test("release documentation labels unsigned artifacts and defines rollback", async () => {
  const alpha = await readFile("docs/releases/private-alpha.md", "utf8");
  const rollback = await readFile("docs/operations/rollback.md", "utf8");
  assert.match(alpha, /unsigned/iu);
  assert.match(alpha, /private alpha/iu);
  assert.match(rollback, /trigger/iu);
  assert.match(rollback, /restore/iu);
});

test("macOS developer bundle is reproducible and excluded from source control", async () => {
  const manifest = JSON.parse(await readFile("package.json", "utf8"));
  const ignore = await readFile(".gitignore", "utf8");
  assert.match(
    manifest.scripts["package:macos-alpha"],
    /package-macos-worker/u,
  );
  assert.match(ignore, /^artifacts\/$/mu);
});

test("GitHub automation enforces private-alpha quality and smoke gates", async () => {
  const ci = await readFile(".github/workflows/ci.yml", "utf8");
  const smoke = await readFile(
    ".github/workflows/private-alpha-smoke.yml",
    "utf8",
  );
  const dependabot = await readFile(".github/dependabot.yml", "utf8");

  assert.match(ci, /pull_request:/u);
  assert.match(ci, /pnpm install --frozen-lockfile/u);
  assert.match(ci, /pnpm check/u);
  assert.match(ci, /pnpm audit --audit-level=high/u);
  assert.match(ci, /postgres:/u);
  assert.match(ci, /@agentbridge\/relay migrate/u);
  assert.match(ci, /pnpm --filter @agentbridge\/relay test/u);
  assert.match(smoke, /workflow_dispatch:/u);
  assert.match(smoke, /TARGET_URL/u);
  assert.match(smoke, /\/health/u);
  assert.match(smoke, /\/ready/u);
  assert.match(dependabot, /package-ecosystem: "npm"/u);
  assert.match(dependabot, /interval: "weekly"/u);
});
