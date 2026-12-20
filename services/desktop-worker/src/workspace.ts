import { constants } from "node:fs";
import { access, realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";

export type PathIntent = "read" | "write";

export class WorkspaceAccessError extends Error {
  public constructor(message = "Path is outside an authorized workspace") {
    super(message);
    this.name = "WorkspaceAccessError";
  }
}

export class WorkspaceGuard {
  private constructor(private readonly allowedRoots: ReadonlySet<string>) {}

  public static async create(
    roots: readonly string[],
  ): Promise<WorkspaceGuard> {
    if (roots.length === 0)
      throw new WorkspaceAccessError(
        "At least one workspace must be allowlisted",
      );
    const canonicalRoots = await Promise.all(
      roots.map(async (root) => realpath(root)),
    );
    return new WorkspaceGuard(new Set(canonicalRoots));
  }

  public async authorize(
    workspace: string,
    requestedPath: string,
    intent: PathIntent,
  ): Promise<string> {
    const canonicalWorkspace = await realpath(workspace);
    if (!this.allowedRoots.has(canonicalWorkspace))
      throw new WorkspaceAccessError();

    const candidate = isAbsolute(requestedPath)
      ? resolve(requestedPath)
      : resolve(canonicalWorkspace, requestedPath);
    const canonicalCandidate = await canonicalizeCandidate(candidate, intent);
    if (!isContained(canonicalWorkspace, canonicalCandidate))
      throw new WorkspaceAccessError();
    return canonicalCandidate;
  }
}

async function canonicalizeCandidate(
  candidate: string,
  intent: PathIntent,
): Promise<string> {
  try {
    await access(candidate, constants.F_OK);
    return await realpath(candidate);
  } catch (error) {
    if (intent !== "write" || !isMissing(error))
      throw new WorkspaceAccessError("Path does not exist");
    const parent = resolve(candidate, "..");
    const canonicalParent = await realpath(parent).catch(() => {
      throw new WorkspaceAccessError("The parent directory must already exist");
    });
    return resolve(canonicalParent, candidate.slice(parent.length + 1));
  }
}

function isContained(root: string, candidate: string): boolean {
  const pathFromRoot = relative(root, candidate);
  return (
    pathFromRoot === "" ||
    (!pathFromRoot.startsWith("..") && !isAbsolute(pathFromRoot))
  );
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
