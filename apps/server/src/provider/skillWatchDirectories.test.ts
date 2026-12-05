import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

import { isSkillWatchEvent, skillWatchDirectories } from "./skillWatchDirectories.ts";

const provider = (instanceId: string, overrides: Partial<ServerProvider> = {}): ServerProvider => ({
  instanceId: ProviderInstanceId.make(instanceId),
  driver: ProviderDriverKind.make("claudeCode"),
  status: "ready",
  enabled: true,
  installed: true,
  auth: { status: "authenticated" },
  checkedAt: "2026-12-04T00:00:00.000Z",
  version: "1.0.0",
  models: [],
  slashCommands: [],
  skills: [],
  ...overrides,
});

const skill = (skillPath: string) => ({
  name: skillPath.split("/").at(-1) ?? skillPath,
  path: skillPath,
  enabled: true,
});

it.effect("watches skills roots, skill folders outside them, and scanned projects' roots", () =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const directories = skillWatchDirectories(
      [
        provider("claude", {
          skills: [skill("/home/.claude/skills/spin-off/SKILL.md")],
          workspaceSnapshots: [
            {
              cwd: "/repo",
              checkedAt: "2026-12-04T00:00:00.000Z",
              slashCommands: [],
              // Some providers report the skill folder rather than its SKILL.md.
              skills: [skill("/repo/.claude/skills/finalize"), skill("/plugins/tool/SKILL.md")],
            },
          ],
        }),
        provider("codex", { skills: [skill("/home/.agents/skills/spin-off/SKILL.md")] }),
        provider("off", { enabled: false, skills: [skill("/off/skills/x/SKILL.md")] }),
      ],
      path,
    );
    const claude = ProviderInstanceId.make("claude");
    assert.deepEqual(
      Object.fromEntries(
        [...directories].map(([directory, entry]) => [
          directory,
          [entry.recursive, [...entry.instanceIds]],
        ]),
      ),
      {
        "/home/.claude/skills": [true, [claude]],
        "/home/.agents/skills": [true, [ProviderInstanceId.make("codex")]],
        "/repo/.claude/skills": [true, [claude]],
        "/plugins/tool": [false, [claude]],
        "/repo/.agents/skills": [true, [claude]],
        "/repo/.codex/skills": [true, [claude]],
      },
    );
  }).pipe(Effect.provide(NodeServices.layer)),
);

it.effect("reacts to SKILL.md changes and to skill folders added or removed under a root", () =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    assert.isTrue(isSkillWatchEvent("spin-off/SKILL.md", true, path));
    assert.isTrue(isSkillWatchEvent("SKILL.md", false, path));
    assert.isTrue(isSkillWatchEvent("subspin", true, path));
    assert.isFalse(isSkillWatchEvent("spin-off/references/notes.md", true, path));
    assert.isFalse(isSkillWatchEvent("notes.md", false, path));
    assert.isFalse(isSkillWatchEvent(".system/imagegen/SKILL.md", true, path));
    assert.isFalse(isSkillWatchEvent(".codex-system-skills.marker", true, path));
  }).pipe(Effect.provide(NodeServices.layer)),
);
