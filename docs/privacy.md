# Privacy and Data Handling

Antix is designed to minimize data. Plaintext prompts, agent output, terminal
text, diffs, and approval details exist only on paired end devices. The relay
stores encrypted payloads plus the identifiers, timestamps, sequence numbers,
device membership, and delivery state required to route them.

The private alpha uses no advertising or third-party analytics. Operational logs
must exclude request bodies, authorization headers, source code, prompts,
responses, terminal output, and credentials. Collect alpha metrics as aggregate
counts and durations only, with tester consent.

Device and session metadata exists to authenticate, route, recover, and audit
the service. Remove revoked-device memberships immediately. Delete a tester's
sessions, encrypted events, devices, tokens, and audit metadata when they leave
the alpha, subject to the documented short backup-retention window. Backups are
retained for 7 days during alpha and then deleted.

Clearing PWA storage destroys the browser identity and requires re-pairing. A
lost device must be revoked from a trusted device. Previously decrypted content
cannot be recalled, so testers should use disposable or backed-up workspaces.
