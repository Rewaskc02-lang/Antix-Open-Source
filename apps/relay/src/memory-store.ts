import { randomUUID } from "node:crypto";

import type {
  CommandLease,
  AppendEventResult,
  DeviceProvisioningInput,
  DeviceRecord,
  EncryptedEventInput,
  EncryptedEventRecord,
  Principal,
  RelayStore,
} from "./contracts.js";

export class AuthorizationError extends Error {
  public constructor() {
    super("The authenticated device is not authorized for this resource");
    this.name = "AuthorizationError";
  }
}

interface SessionRecord {
  readonly ownerId: string;
  readonly deviceIds: Set<string>;
}

export class MemoryRelayStore implements RelayStore {
  readonly #devices = new Map<string, DeviceRecord>();
  readonly #tokens = new Map<string, Principal>();
  readonly #sessions = new Map<string, SessionRecord>();
  readonly #events = new Map<string, Map<string, EncryptedEventRecord>>();
  readonly #leases = new Map<string, CommandLease>();
  readonly #identities = new Map<string, string>();

  public async isReady(): Promise<boolean> {
    return true;
  }

  public issueToken(tokenDigest: string, principal: Principal): void {
    this.#tokens.set(tokenDigest, principal);
  }

  public async provisionDevice(
    input: DeviceProvisioningInput,
  ): Promise<Principal> {
    const identityKey = `${input.provider}:${input.subject}`;
    const userId = this.#identities.get(identityKey) ?? randomUUID();
    this.#identities.set(identityKey, userId);
    const existing = this.#devices.get(input.deviceId);
    if (existing && userId !== existing.userId) throw new AuthorizationError();
    this.#devices.set(input.deviceId, {
      userId,
      deviceId: input.deviceId,
      label: input.label,
      publicKey: input.publicKey,
      revokedAt: null,
    });
    const principal = { userId, deviceId: input.deviceId };
    this.#tokens.set(input.tokenDigest, principal);
    return principal;
  }

  public async authenticateToken(
    tokenDigest: string,
  ): Promise<Principal | null> {
    const principal = this.#tokens.get(tokenDigest);
    if (!principal || !this.#isActiveDevice(principal)) return null;
    return principal;
  }

  public async registerDevice(device: DeviceRecord): Promise<void> {
    const existing = this.#devices.get(device.deviceId);
    if (existing && existing.userId !== device.userId)
      throw new AuthorizationError();
    this.#devices.set(device.deviceId, device);
  }

  public async revokeDevice(
    principal: Principal,
    deviceId: string,
    at: Date,
  ): Promise<boolean> {
    const device = this.#devices.get(deviceId);
    if (
      !device ||
      device.userId !== principal.userId ||
      !this.#isActiveDevice(principal)
    ) {
      throw new AuthorizationError();
    }
    this.#devices.set(deviceId, { ...device, revokedAt: at });
    for (const session of this.#sessions.values()) {
      session.deviceIds.delete(deviceId);
    }
    for (const [commandId, lease] of this.#leases) {
      if (lease.holderDeviceId === deviceId) this.#leases.delete(commandId);
    }
    return true;
  }

  public async createSession(
    principal: Principal,
    sessionId: string,
  ): Promise<void> {
    this.#assertActive(principal);
    if (this.#sessions.has(sessionId))
      throw new Error("Session already exists");
    this.#sessions.set(sessionId, {
      ownerId: principal.userId,
      deviceIds: new Set([principal.deviceId]),
    });
  }

  public async addSessionDevice(
    principal: Principal,
    sessionId: string,
    deviceId: string,
  ): Promise<boolean> {
    const session = this.#ownedSession(principal, sessionId);
    const device = this.#devices.get(deviceId);
    if (!device || device.userId !== principal.userId || device.revokedAt) {
      throw new AuthorizationError();
    }
    session.deviceIds.add(deviceId);
    return true;
  }

  public async isSessionMember(
    principal: Principal,
    sessionId: string,
  ): Promise<boolean> {
    return this.#hasSessionAccess(principal, sessionId);
  }

  public async appendEvent(
    principal: Principal,
    event: EncryptedEventInput,
  ): Promise<AppendEventResult> {
    this.#assertSessionAccess(principal, event.sessionId);
    const sessionEvents = this.#events.get(event.sessionId) ?? new Map();
    const dedupeKey = event.eventId;
    const existing = sessionEvents.get(dedupeKey);
    if (existing) return { event: existing, inserted: false };
    if (
      [...sessionEvents.values()].some(
        ({ sequence }) => sequence === event.sequence,
      )
    ) {
      throw new Error("Session sequence already exists");
    }

    const record = {
      ...event,
      senderDeviceId: principal.deviceId,
      storedAt: new Date(),
    };
    sessionEvents.set(dedupeKey, record);
    this.#events.set(event.sessionId, sessionEvents);
    return { event: record, inserted: true };
  }

  public async replayEvents(
    principal: Principal,
    sessionId: string,
    afterSequence: number,
  ): Promise<readonly EncryptedEventRecord[]> {
    this.#assertSessionAccess(principal, sessionId);
    return [...(this.#events.get(sessionId)?.values() ?? [])]
      .filter(({ sequence }) => sequence > afterSequence)
      .sort(
        (left, right) =>
          left.sequence - right.sequence ||
          left.eventId.localeCompare(right.eventId),
      );
  }

  public async acquireCommandLease(
    principal: Principal,
    sessionId: string,
    commandId: string,
    leaseMs: number,
    now: Date,
  ): Promise<CommandLease | null> {
    this.#assertSessionAccess(principal, sessionId);
    const current = this.#leases.get(commandId);
    if (
      current &&
      current.expiresAt > now &&
      current.holderDeviceId !== principal.deviceId
    )
      return null;

    const lease = {
      commandId,
      sessionId,
      holderDeviceId: principal.deviceId,
      leaseToken: randomUUID(),
      expiresAt: new Date(now.getTime() + leaseMs),
    };
    this.#leases.set(commandId, lease);
    return lease;
  }

  #isActiveDevice(principal: Principal): boolean {
    const device = this.#devices.get(principal.deviceId);
    return Boolean(
      device && device.userId === principal.userId && !device.revokedAt,
    );
  }

  #assertActive(principal: Principal): void {
    if (!this.#isActiveDevice(principal)) throw new AuthorizationError();
  }

  #hasSessionAccess(principal: Principal, sessionId: string): boolean {
    if (!this.#isActiveDevice(principal)) return false;
    const session = this.#sessions.get(sessionId);
    return Boolean(
      session &&
      session.ownerId === principal.userId &&
      session.deviceIds.has(principal.deviceId),
    );
  }

  #assertSessionAccess(principal: Principal, sessionId: string): void {
    if (!this.#hasSessionAccess(principal, sessionId))
      throw new AuthorizationError();
  }

  #ownedSession(principal: Principal, sessionId: string): SessionRecord {
    this.#assertActive(principal);
    const session = this.#sessions.get(sessionId);
    if (!session || session.ownerId !== principal.userId)
      throw new AuthorizationError();
    return session;
  }
}
