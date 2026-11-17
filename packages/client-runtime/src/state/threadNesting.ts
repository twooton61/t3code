import {
  type EnvironmentId,
  isListedThreadLineage,
  type OrchestrationV2AppThreadLineage,
  type ThreadId,
} from "@t3tools/contracts";

export interface NestableThread {
  readonly id: ThreadId;
  readonly environmentId: EnvironmentId;
  readonly nestedUnderThreadId?: ThreadId | null;
}

const keyOf = (environmentId: EnvironmentId, threadId: ThreadId) =>
  `${environmentId}\u0000${threadId}`;

/**
 * Moves each nested thread directly below the top-level thread it belongs to,
 * one level deep. A group takes the place of its first member, so a busy child
 * lifts its parent. Threads whose parent is not in `threads`, and cycles, stay
 * where they are.
 */
export function groupNestedThreads<T extends NestableThread>(threads: readonly T[]): readonly T[] {
  if (!threads.some((thread) => thread.nestedUnderThreadId != null)) return threads;
  const byKey = new Map(threads.map((thread) => [keyOf(thread.environmentId, thread.id), thread]));
  const rootKeyOf = (thread: T): string => {
    const ownKey = keyOf(thread.environmentId, thread.id);
    const seen = new Set([ownKey]);
    let current = thread;
    let currentKey = ownKey;
    while (current.nestedUnderThreadId != null) {
      const parentKey = keyOf(current.environmentId, current.nestedUnderThreadId);
      const parent = byKey.get(parentKey);
      if (parent === undefined) return currentKey;
      if (seen.has(parentKey)) return ownKey;
      seen.add(parentKey);
      current = parent;
      currentKey = parentKey;
    }
    return currentKey;
  };
  const groups = new Map<string, T[]>();
  for (const thread of threads) {
    const rootKey = rootKeyOf(thread);
    const group = groups.get(rootKey) ?? [];
    groups.set(rootKey, group);
    const isRoot = keyOf(thread.environmentId, thread.id) === rootKey;
    if (isRoot) group.unshift(thread);
    else group.push(thread);
  }
  return [...groups.values()].flat();
}

/**
 * Splits `rest` into the rows nested, at any depth, under a row of `pinned` and the others, so a
 * pinned parent keeps its group. Both keep their order. A pinned child stays pinned on its own.
 */
export function splitPinnedFollowers<T extends NestableThread>(
  pinned: readonly T[],
  rest: readonly T[],
): { readonly followers: readonly T[]; readonly rest: readonly T[] } {
  if (pinned.length === 0 || !rest.some((thread) => thread.nestedUnderThreadId != null)) {
    return { followers: [], rest };
  }
  const pinnedKeys = new Set(pinned.map((thread) => keyOf(thread.environmentId, thread.id)));
  const restByKey = new Map(rest.map((thread) => [keyOf(thread.environmentId, thread.id), thread]));
  const followsPinned = (thread: T) => {
    const seen = new Set<string>();
    let current: T | undefined = thread;
    while (current?.nestedUnderThreadId != null) {
      const parentKey = keyOf(current.environmentId, current.nestedUnderThreadId);
      if (pinnedKeys.has(parentKey)) return true;
      if (seen.has(parentKey)) return false;
      seen.add(parentKey);
      current = restByKey.get(parentKey);
    }
    return false;
  };
  const followers: T[] = [];
  const others: T[] = [];
  for (const thread of rest) (followsPinned(thread) ? followers : others).push(thread);
  return followers.length === 0 ? { followers, rest } : { followers, rest: others };
}

/**
 * Rows to indent in a rendered sequence: a row whose parent is an earlier row of
 * the current group. `null` marks a section boundary, which ends a group.
 */
export function nestedRowKeys<T extends NestableThread>(
  rows: Iterable<T | null>,
): ReadonlySet<string> {
  const nested = new Set<string>();
  let group = new Set<string>();
  for (const row of rows) {
    if (row === null) {
      group = new Set();
      continue;
    }
    const key = keyOf(row.environmentId, row.id);
    if (
      row.nestedUnderThreadId != null &&
      group.has(keyOf(row.environmentId, row.nestedUnderThreadId))
    ) {
      nested.add(key);
      group.add(key);
    } else {
      group = new Set([key]);
    }
  }
  return nested;
}

export const nestedRowKey = (thread: Pick<NestableThread, "environmentId" | "id">) =>
  keyOf(thread.environmentId, thread.id);

export interface NestedGroup<T> {
  readonly childCount: number;
  readonly hidden: readonly T[];
}

/**
 * Hides the nested rows of each collapsed group in one grouped section, keyed by the group's top
 * row. Rows `keep` accepts stay, so the open thread never vanishes. Each group counts its nested
 * rows before hiding.
 */
export function collapseNestedGroups<T extends NestableThread>(
  rows: readonly T[],
  collapsedKeys: ReadonlySet<string>,
  keep: (row: T) => boolean,
): { readonly rows: readonly T[]; readonly groups: ReadonlyMap<string, NestedGroup<T>> } {
  const groups = new Map<string, { childCount: number; hidden: T[] }>();
  const visible: T[] = [];
  let members = new Set<string>();
  let topKey = "";
  for (const row of rows) {
    const key = keyOf(row.environmentId, row.id);
    if (
      row.nestedUnderThreadId == null ||
      !members.has(keyOf(row.environmentId, row.nestedUnderThreadId))
    ) {
      members = new Set([key]);
      topKey = key;
      visible.push(row);
      continue;
    }
    members.add(key);
    const group = groups.get(topKey) ?? { childCount: 0, hidden: [] };
    groups.set(topKey, group);
    group.childCount += 1;
    if (collapsedKeys.has(topKey) && !keep(row)) group.hidden.push(row);
    else visible.push(row);
  }
  return { rows: visible.length === rows.length ? rows : visible, groups };
}

/**
 * Whether `thread` can nest under `parent`: another thread in the same environment that is not
 * nested, at any depth, under `thread`, since that would make a loop. `threadById` looks up
 * threads of that environment.
 */
export function canNestUnder<T extends NestableThread>(
  thread: T,
  parent: T,
  threadById: (id: ThreadId) => T | undefined,
): boolean {
  if (parent.environmentId !== thread.environmentId || parent.id === thread.id) return false;
  const seen = new Set<ThreadId>();
  let parentId = parent.nestedUnderThreadId ?? null;
  while (parentId !== null && !seen.has(parentId)) {
    if (parentId === thread.id) return false;
    seen.add(parentId);
    parentId = threadById(parentId)?.nestedUnderThreadId ?? null;
  }
  return true;
}

export interface ShelvedThread extends NestableThread {
  readonly projectId: string;
  readonly title: string;
  readonly archivedAt: string | null;
  readonly pinnedAt: string | null;
  readonly settledOverride: "settled" | "active" | null;
  readonly lineage: OrchestrationV2AppThreadLineage;
}

const shelfOf = (thread: ShelvedThread) =>
  thread.settledOverride === "settled" ? "settled" : thread.pinnedAt != null ? "pinned" : "active";

/**
 * The parent `thread` is drawn under in the thread list, or null when it is drawn at the top
 * level because its parent is missing, archived, or on another shelf. An active thread follows a
 * pinned parent into Pinned. Snoozing is temporary, so it does not count.
 */
function shownNestingParent<T extends ShelvedThread>(
  thread: T,
  threadById: (id: ThreadId) => T | undefined,
): T | null {
  if (thread.nestedUnderThreadId == null) return null;
  const parent = threadById(thread.nestedUnderThreadId);
  if (
    parent === undefined ||
    parent.environmentId !== thread.environmentId ||
    parent.archivedAt !== null ||
    !isListedThreadLineage(parent.lineage)
  ) {
    return null;
  }
  const shelf = shelfOf(thread);
  const parentShelf = shelfOf(parent);
  return shelf === parentShelf || (shelf === "active" && parentShelf === "pinned") ? parent : null;
}

/**
 * The threads drawn under `parent` in the thread list, at any depth, in the order of `threads`.
 * Snoozing a parent snoozes these with it, so the group keeps its shape in Snoozed.
 */
export function shownNestedDescendants<T extends ShelvedThread>(
  parent: T,
  threads: readonly T[],
): T[] {
  if (!threads.some((thread) => thread.nestedUnderThreadId != null)) return [];
  const byId = new Map<ThreadId, T>();
  for (const candidate of threads) {
    if (candidate.environmentId === parent.environmentId && !byId.has(candidate.id)) {
      byId.set(candidate.id, candidate);
    }
  }
  const threadById = (id: ThreadId) => byId.get(id);
  const descendants: T[] = [];
  for (const candidate of byId.values()) {
    if (candidate.id === parent.id || candidate.archivedAt !== null) continue;
    const seen = new Set<ThreadId>([candidate.id]);
    let shownParent = shownNestingParent(candidate, threadById);
    while (shownParent !== null && !seen.has(shownParent.id)) {
      if (shownParent.id === parent.id) {
        descendants.push(candidate);
        break;
      }
      seen.add(shownParent.id);
      shownParent = shownNestingParent(shownParent, threadById);
    }
  }
  return descendants;
}

const NESTING_PARENT_CANDIDATE_LIMIT = 12;

/**
 * The thread menu's nesting choices for `thread`. `parents` are threads of the same project that
 * are drawn at the top level, in the order of `threads`, skipping its current parent and any
 * that would make a loop. `hiddenParentTitle` names a parent the list is not drawing it under.
 */
export function nestingMenuState<T extends ShelvedThread>(
  thread: T,
  threads: readonly T[],
): {
  readonly parents: T[];
  readonly isNested: boolean;
  readonly hiddenParentTitle?: string;
} {
  const byId = new Map<ThreadId, T>();
  for (const candidate of threads) {
    if (candidate.environmentId === thread.environmentId && !byId.has(candidate.id)) {
      byId.set(candidate.id, candidate);
    }
  }
  const threadById = (id: ThreadId) => byId.get(id);
  const parents: T[] = [];
  for (const candidate of byId.values()) {
    if (parents.length === NESTING_PARENT_CANDIDATE_LIMIT) break;
    if (
      candidate.projectId === thread.projectId &&
      candidate.id !== thread.nestedUnderThreadId &&
      candidate.archivedAt === null &&
      isListedThreadLineage(candidate.lineage) &&
      shownNestingParent(candidate, threadById) === null &&
      canNestUnder(thread, candidate, threadById)
    ) {
      parents.push(candidate);
    }
  }
  const storedParent =
    thread.nestedUnderThreadId == null ? undefined : threadById(thread.nestedUnderThreadId);
  return {
    parents,
    isNested: thread.nestedUnderThreadId != null,
    ...(storedParent !== undefined && shownNestingParent(thread, threadById) === null
      ? { hiddenParentTitle: storedParent.title }
      : {}),
  };
}
