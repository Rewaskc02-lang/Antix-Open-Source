import { mkdtemp, mkdir, realpath, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { WorkspaceAccessError, WorkspaceGuard } from "./workspace.js";

const temporaryRoots: string[] = [];

async function fixture() {
  const base = await mkdtemp(join(tmpdir(), "antix-worker-"));
  temporaryRoots.push(base);
  const workspace = join(base, "workspace");
  const outside = join(base, "outside");
  await mkdir(join(workspace, "src"), { recursive: true });
  await mkdir(outside);
  await writeFile(join(workspace, "src", "safe.ts"), "safe");
  await writeFile(join(outside, "secret.txt"), "secret");
  return { base, workspace, outside };
}

afterEach(async () => {
  const { rm } = await import("node:fs/promises");
  await Promise.all(
    temporaryRoots
      .splice(0)
      .map(async (path) => rm(path, { recursive: true, force: true })),
  );
});

describe("WorkspaceGuard", () => {
  it("allows canonical paths inside an explicitly allowlisted workspace", async () => {
    const { workspace } = await fixture();
    const guard = await WorkspaceGuard.create([workspace]);

    const canonicalWorkspace = await realpath(workspace);
    await expect(
      guard.authorize(workspace, "src/safe.ts", "read"),
    ).resolves.toBe(join(canonicalWorkspace, "src", "safe.ts"));
    await expect(
      guard.authorize(workspace, "src/new.ts", "write"),
    ).resolves.toBe(join(canonicalWorkspace, "src", "new.ts"));
  });

  it("blocks traversal, absolute outside paths, and non-allowlisted workspaces", async () => {
    const { workspace, outside } = await fixture();
    const guard = await WorkspaceGuard.create([workspace]);

    await expect(
      guard.authorize(workspace, "../outside/secret.txt", "read"),
    ).rejects.toBeInstanceOf(WorkspaceAccessError);
    await expect(
      guard.authorize(workspace, join(outside, "secret.txt"), "read"),
    ).rejects.toBeInstanceOf(WorkspaceAccessError);
    await expect(
      guard.authorize(outside, "secret.txt", "read"),
    ).rejects.toBeInstanceOf(WorkspaceAccessError);
  });

  it("blocks symlinks that resolve outside the allowlisted workspace", async () => {
    const { workspace, outside } = await fixture();
    await symlink(outside, join(workspace, "src", "escape"));
    const guard = await WorkspaceGuard.create([workspace]);

    await expect(
      guard.authorize(workspace, "src/escape/secret.txt", "read"),
    ).rejects.toBeInstanceOf(WorkspaceAccessError);
  });
});
