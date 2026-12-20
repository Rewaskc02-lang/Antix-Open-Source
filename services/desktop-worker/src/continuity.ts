import { randomUUID } from "node:crypto";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

export interface HandoffStore {
  save(commandId: string, markdown: string): Promise<string>;
  remove(commandId: string): Promise<void>;
}

export class MemoryHandoffStore implements HandoffStore {
  readonly #handoffs = new Map<string, string>();

  public async save(commandId: string, markdown: string): Promise<string> {
    this.#handoffs.set(commandId, markdown);
    return `memory://${commandId}`;
  }

  public get(commandId: string): string | undefined {
    return this.#handoffs.get(commandId);
  }

  public async remove(commandId: string): Promise<void> {
    this.#handoffs.delete(commandId);
  }
}

export class FileHandoffStore implements HandoffStore {
  public constructor(private readonly directory: string) {}

  public async save(commandId: string, markdown: string): Promise<string> {
    const safeId = commandId.replaceAll(/[^a-zA-Z0-9_-]/gu, "_");
    if (safeId.length === 0) throw new Error("Invalid command id");
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const destination = join(this.directory, `${safeId}.md`);
    const temporary = `${destination}.${randomUUID()}.tmp`;
    await writeFile(temporary, markdown, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporary, destination);
    return destination;
  }

  public async remove(commandId: string): Promise<void> {
    try {
      await unlink(this.pathFor(commandId));
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      )) {
        throw error;
      }
    }
  }

  private pathFor(commandId: string): string {
    const safeId = commandId.replaceAll(/[^a-zA-Z0-9_-]/gu, "_");
    if (safeId.length === 0) throw new Error("Invalid command id");
    return join(this.directory, `${safeId}.md`);
  }
}
