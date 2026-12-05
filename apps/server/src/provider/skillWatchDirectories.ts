import type { ProviderInstanceId, ServerProvider } from "@t3tools/contracts";

export interface SkillWatchDirectory {
  /** A skills root is watched with its subfolders, so new and removed skills show up. */
  readonly recursive: boolean;
  readonly instanceIds: ReadonlySet<ProviderInstanceId>;
}

interface PathOps {
  readonly basename: (path: string) => string;
  readonly dirname: (path: string) => string;
  readonly join: (...paths: ReadonlyArray<string>) => string;
}

const PROJECT_SKILL_ROOTS = [".claude/skills", ".agents/skills", ".codex/skills"];

const isSkillFile = (name: string) => name.toLowerCase() === "skill.md";

/**
 * Folders whose changes can change an instance's skills: the root holding each listed skill, or
 * the skill's own folder when its parent is not a `skills` folder, plus each scanned project's
 * usual skill roots. Paths are as reported; the caller resolves symlinks and drops missing ones.
 */
export function skillWatchDirectories(
  providers: ReadonlyArray<ServerProvider>,
  path: PathOps,
): ReadonlyMap<string, SkillWatchDirectory> {
  const directories = new Map<
    string,
    { recursive: boolean; instanceIds: Set<ProviderInstanceId> }
  >();
  const add = (directory: string, recursive: boolean, instanceId: ProviderInstanceId) => {
    const entry = directories.get(directory) ?? { recursive, instanceIds: new Set() };
    entry.recursive ||= recursive;
    entry.instanceIds.add(instanceId);
    directories.set(directory, entry);
  };
  for (const provider of providers) {
    if (!provider.enabled) continue;
    const snapshots = provider.workspaceSnapshots ?? [];
    for (const skill of [provider.skills, ...snapshots.map((snapshot) => snapshot.skills)].flat()) {
      const skillDirectory = isSkillFile(path.basename(skill.path))
        ? path.dirname(skill.path)
        : skill.path;
      const root = path.dirname(skillDirectory);
      if (path.basename(root).toLowerCase() === "skills") add(root, true, provider.instanceId);
      else add(skillDirectory, false, provider.instanceId);
    }
    for (const snapshot of snapshots) {
      for (const root of PROJECT_SKILL_ROOTS) {
        add(path.join(snapshot.cwd, root), true, provider.instanceId);
      }
    }
  }
  return directories;
}

/** `eventPath` is relative to the watched folder. */
export function isSkillWatchEvent(
  eventPath: string,
  recursive: boolean,
  path: Pick<PathOps, "basename">,
): boolean {
  // Codex rewrites its bundled skills under `.system` whenever it starts, and a rescan starts it.
  if (eventPath.split(/[\\/]/).some((segment) => segment.startsWith("."))) return false;
  if (isSkillFile(path.basename(eventPath))) return true;
  // A skill folder added, removed, or renamed directly under a skills root.
  return recursive && path.basename(eventPath) === eventPath;
}
