import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

export type LocalCommandState =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled"
  | "needs_review";

export interface LocalCommandRecord {
  readonly commandId: string;
  readonly sessionId: string;
  readonly state: LocalCommandState;
  readonly updatedAt: string;
}

export interface CommandJournal {
  record(record: LocalCommandRecord): Promise<void>;
  canExecute(commandId: string): Promise<boolean>;
}

const allowedStates = new Set<LocalCommandState>([
  "queued",
  "running",
  "awaiting_approval",
  "completed",
  "failed",
  "cancelled",
  "needs_review",
]);

export class FileCommandJournal implements CommandJournal {
  #writeQueue: Promise<void> = Promise.resolve();

  public constructor(private readonly filePath: string) {}

  public async record(record: LocalCommandRecord): Promise<void> {
    validateRecord(record);
    await this.exclusive(async () => {
      const records = await this.load();
      records.set(record.commandId, record);
      await this.persist(records);
    });
  }

  public async recoverInterrupted(
    now: Date,
  ): Promise<readonly LocalCommandRecord[]> {
    const recovered: LocalCommandRecord[] = [];
    await this.exclusive(async () => {
      const records = await this.load();
      for (const [commandId, record] of records) {
        if (record.state !== "running" && record.state !== "awaiting_approval")
          continue;
        const replacement = {
          ...record,
          state: "needs_review" as const,
          updatedAt: now.toISOString(),
        };
        records.set(commandId, replacement);
        recovered.push(replacement);
      }
      if (recovered.length > 0) await this.persist(records);
    });
    return recovered;
  }

  public async canExecute(commandId: string): Promise<boolean> {
    const record = (await this.load()).get(commandId);
    return record === undefined || record.state === "queued";
  }

  private async load(): Promise<Map<string, LocalCommandRecord>> {
    let contents: string;
    try {
      contents = await readFile(this.filePath, "utf8");
    } catch (error) {
      if (isMissing(error)) return new Map();
      throw error;
    }
    const parsed: unknown = JSON.parse(contents);
    if (!Array.isArray(parsed)) throw new Error("Invalid command journal");
    const records = new Map<string, LocalCommandRecord>();
    for (const value of parsed) {
      validateRecord(value);
      records.set(value.commandId, value);
    }
    return records;
  }

  private async persist(
    records: ReadonlyMap<string, LocalCommandRecord>,
  ): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const temporaryPath = `${this.filePath}.${randomUUID()}.tmp`;
    await writeFile(
      temporaryPath,
      `${JSON.stringify([...records.values()])}\n`,
      {
        encoding: "utf8",
        flag: "wx",
        mode: 0o600,
      },
    );
    await rename(temporaryPath, this.filePath);
  }

  private async exclusive(operation: () => Promise<void>): Promise<void> {
    const current = this.#writeQueue.then(operation, operation);
    this.#writeQueue = current.catch(() => {});
    await current;
  }
}

function validateRecord(value: unknown): asserts value is LocalCommandRecord {
  if (
    typeof value !== "object" ||
    value === null ||
    !("commandId" in value) ||
    typeof value.commandId !== "string" ||
    !("sessionId" in value) ||
    typeof value.sessionId !== "string" ||
    !("state" in value) ||
    typeof value.state !== "string" ||
    !allowedStates.has(value.state as LocalCommandState) ||
    !("updatedAt" in value) ||
    typeof value.updatedAt !== "string" ||
    Number.isNaN(Date.parse(value.updatedAt))
  ) {
    throw new Error("Invalid command journal record");
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
