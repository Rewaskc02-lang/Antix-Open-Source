export interface CodexVersion {
  major: number;
  minor: number;
  patch: number;
}

export const SUPPORTED_CODEX_RANGE = ">=0.149.0 and <0.150.0";

export function parseCodexVersion(output: string): CodexVersion {
  const match = /^codex-cli\s+(\d+)\.(\d+)\.(\d+)\s*$/u.exec(output);
  if (!match) throw new Error("Could not detect the installed Codex version");
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

export function assertSupportedCodexVersion(output: string): CodexVersion {
  const version = parseCodexVersion(output);
  if (version.major !== 0 || version.minor !== 149) {
    throw new Error(
      `Unsupported Codex version ${version.major}.${version.minor}.${version.patch}. Supported Codex versions are ${SUPPORTED_CODEX_RANGE}.`,
    );
  }
  return version;
}
