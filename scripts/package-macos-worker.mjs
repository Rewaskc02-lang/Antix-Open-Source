import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = process.cwd();
const artifacts = resolve(root, "artifacts");
const stagingRoot = await mkdtemp(join(tmpdir(), "antix-macos-alpha-"));
const bundle = join(stagingRoot, "antix-worker");

try {
  const { stdout } = await exec("git", ["rev-parse", "--short=12", "HEAD"], {
    cwd: root,
  });
  const revision = stdout.trim();
  await mkdir(artifacts, { recursive: true });
  await exec(
    "pnpm",
    ["--filter", "@agentbridge/desktop-worker", "deploy", "--prod", bundle],
    { cwd: root },
  );
  await writeFile(
    join(bundle, "UNSIGNED-PRIVATE-ALPHA.txt"),
    [
      "Antix macOS worker developer bundle",
      `Revision: ${revision}`,
      "UNSIGNED: private-alpha evaluation only.",
      "Do not bypass macOS security controls or distribute publicly.",
      "This bundle exposes the worker runtime library; a signed app wrapper remains a release gate.",
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
  const archiveName = `antix-worker-macos-${revision}-unsigned.tgz`;
  const archivePath = join(artifacts, archiveName);
  await exec("tar", ["-czf", archivePath, "-C", stagingRoot, basename(bundle)]);
  const digest = createHash("sha256")
    .update(await readFile(archivePath))
    .digest("hex");
  await writeFile(`${archivePath}.sha256`, `${digest}  ${archiveName}\n`, {
    mode: 0o600,
  });
  console.log(`Created ${archivePath}`);
  console.log(`SHA-256 ${digest}`);
} finally {
  await rm(stagingRoot, { recursive: true, force: true });
}
