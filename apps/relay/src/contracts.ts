export const MAX_ENCRYPTED_FRAME_BYTES = 256 * 1024;

export interface Principal {
  readonly userId: string;
  readonly deviceId: string;
}

export interface DeviceRecord extends Principal {
  readonly label: string;
  readonly publicKey: string;
  readonly revokedAt: Date | null;
}

export interface ExternalIdentityRecord {
  readonly provider: "clerk";
  readonly subject: string;
}

export interface DeviceProvisioningInput extends ExternalIdentityRecord {
  readonly deviceId: string;
  readonly label: string;
  readonly publicKey: string;
  readonly tokenDigest: string;
  readonly tokenExpiresAt: Date;
}

export interface EncryptedEventInput {
  readonly sessionId: string;
  readonly eventId: string;
  readonly sequence: number;
  readonly keyId: string;
  readonly nonce: string;
  readonly ciphertext: string;
}

export interface EncryptedEventRecord extends EncryptedEventInput {
  readonly senderDeviceId: string;
  readonly storedAt: Date;
}

export interface AppendEventResult {
  readonly event: EncryptedEventRecord;
  readonly inserted: boolean;
}

export interface CommandLease {
  readonly commandId: string;
  readonly sessionId: string;
  readonly holderDeviceId: string;
  readonly leaseToken: string;
  readonly expiresAt: Date;
}

export interface RelayStore {
  isReady(): Promise<boolean>;
  provisionDevice(input: DeviceProvisioningInput): Promise<Principal>;
  authenticateToken(tokenDigest: string): Promise<Principal | null>;
  registerDevice(device: DeviceRecord): Promise<void>;
  revokeDevice(
    principal: Principal,
    deviceId: string,
    at: Date,
  ): Promise<boolean>;
  createSession(principal: Principal, sessionId: string): Promise<void>;
  addSessionDevice(
    principal: Principal,
    sessionId: string,
    deviceId: string,
  ): Promise<boolean>;
  isSessionMember(principal: Principal, sessionId: string): Promise<boolean>;
  appendEvent(
    principal: Principal,
    event: EncryptedEventInput,
  ): Promise<AppendEventResult>;
  replayEvents(
    principal: Principal,
    sessionId: string,
    afterSequence: number,
  ): Promise<readonly EncryptedEventRecord[]>;
  acquireCommandLease(
    principal: Principal,
    sessionId: string,
    commandId: string,
    leaseMs: number,
    now: Date,
  ): Promise<CommandLease | null>;
}
