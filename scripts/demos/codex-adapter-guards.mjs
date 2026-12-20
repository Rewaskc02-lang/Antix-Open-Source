import {
  assertSupportedCodexVersion,
  CodexEventMapper,
} from "../../adapters/codex/dist/index.js";

const evidence = { malformedOutput: false, unsupportedVersion: false };

try {
  assertSupportedCodexVersion("codex-cli 0.150.0");
} catch {
  evidence.unsupportedVersion = true;
}

try {
  new CodexEventMapper("guard-demo").map({
    method: "item/agentMessage/delta",
    params: { delta: 42 },
  });
} catch {
  evidence.malformedOutput = true;
}

console.log(
  JSON.stringify(
    {
      ...evidence,
      result:
        evidence.malformedOutput && evidence.unsupportedVersion
          ? "PASS"
          : "FAIL",
    },
    null,
    2,
  ),
);

if (!evidence.malformedOutput || !evidence.unsupportedVersion) {
  process.exitCode = 1;
}
