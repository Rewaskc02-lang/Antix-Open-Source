export interface CheckpointRecord {
  readonly id: string;
  readonly commandId: string;
  readonly workspacePath: string;
  readonly createdAt: string;
}

export interface CheckpointStore {
  create(
    commandId: string,
    workspacePath: string,
    now: Date,
  ): Promise<CheckpointRecord>;
}

export type AuditEvent =
  | "command_started"
  | "checkpoint_created"
  | "approval_resolved"
  | "command_completed"
  | "command_failed"
  | "command_cancelled"
  | "emergency_stop";

export interface AuditRecord {
  readonly commandId: string;
  readonly sessionId: string;
  readonly event: AuditEvent;
  readonly outcome: "allowed" | "denied" | "completed" | "failed" | "cancelled";
  readonly occurredAt: string;
}

export interface AuditStore {
  append(record: AuditRecord): Promise<void>;
}

export class MemoryCheckpointStore implements CheckpointStore {
  readonly #records: CheckpointRecord[] = [];

  public async create(
    commandId: string,
    workspacePath: string,
    now: Date,
  ): Promise<CheckpointRecord> {
    const record = {
      id: `${commandId}:${now.toISOString()}`,
      commandId,
      workspacePath,
      createdAt: now.toISOString(),
    };
    this.#records.push(record);
    return record;
  }

  public list(): readonly CheckpointRecord[] {
    return structuredClone(this.#records);
  }
}

export class MemoryAuditStore implements AuditStore {
  readonly #records: AuditRecord[] = [];

  public async append(record: AuditRecord): Promise<void> {
    this.#records.push(record);
  }

  public list(): readonly AuditRecord[] {
    return structuredClone(this.#records);
  }
}

export class FileAuditStore implements AuditStore {
  public constructor(private readonly filePath: string) {}

  public async append(record: AuditRecord): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true, mode: 0o700 });
    await appendFile(this.filePath, `${JSON.stringify(record)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  }
}

export class FileCheckpointStore implements CheckpointStore {
  public constructor(private readonly directory: string) {}

  public async create(commandId: string, workspacePath: string, now: Date) {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const record = {
      id: randomUUID(),
      commandId,
      workspacePath,
      createdAt: now.toISOString(),
    } satisfies CheckpointRecord;
    const storagePath = join(this.directory, `${record.id}.json`);
    const temporaryPath = `${storagePath}.tmp`;
    await writeFile(temporaryPath, `${JSON.stringify(record)}\n`, {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });
    await rename(temporaryPath, storagePath);
    return { ...record, storagePath };
  }
}
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
