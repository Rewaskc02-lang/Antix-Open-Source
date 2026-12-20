export interface RpcMessage {
  readonly id?: number | string;
  readonly method?: string;
  readonly params?: unknown;
}

export interface CodexConnection {
  readonly versionOutput: string;
  readonly incoming: AsyncIterable<RpcMessage>;
  request(method: string, params: unknown): Promise<unknown>;
  notify(method: string, params: unknown): Promise<void>;
  respond(id: number | string, result: unknown): Promise<void>;
  close(): Promise<void>;
}

export interface CodexConnectionFactory {
  open(workspacePath: string): Promise<CodexConnection>;
}
