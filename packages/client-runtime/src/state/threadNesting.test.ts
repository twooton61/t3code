import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  collapseNestedGroups,
  groupNestedThreads,
  nestedRowKey,
  nestedRowKeys,
  nestingMenuState,
  shownNestedDescendants,
  splitPinnedFollowers,
} from "./threadNesting.ts";

const local = EnvironmentId.make("local");
const remote = EnvironmentId.make("remote");

const thread = (id: string, parent: string | null = null, environmentId = local) => ({
  id: ThreadId.make(id),
  environmentId,
  nestedUnderThreadId: parent === null ? null : ThreadId.make(parent),
});

const ids = (threads: ReadonlyArray<{ readonly id: string }>) => threads.map((t) => t.id);

describe("groupNestedThreads", () => {
  it.each([
    {
      name: "moves children below their parent in list order",
      threads: [thread("a"), thread("w2", "c"), thread("c"), thread("b"), thread("w1", "c")],
      expected: ["a", "c", "w2", "w1", "b"],
    },
    {
      name: "flattens grandchildren under the top-level thread",
      threads: [thread("gc", "child"), thread("root"), thread("child", "root")],
      expected: ["root", "gc", "child"],
    },
    {
      name: "keeps a thread in place when its parent is not listed",
      threads: [thread("a"), thread("orphan", "gone"), thread("b")],
      expected: ["a", "orphan", "b"],
    },
    {
      name: "keeps cycles in place",
      threads: [thread("x", "y"), thread("a"), thread("y", "x")],
      expected: ["x", "a", "y"],
    },
    {
      name: "does not nest under a same-id thread from another environment",
      threads: [thread("p", null, remote), thread("a"), thread("w", "p")],
      expected: ["p", "a", "w"],
    },
  ])("$name", ({ threads, expected }) => {
    expect(ids(groupNestedThreads(threads))).toEqual(expected);
  });
});

describe("splitPinnedFollowers", () => {
  it("moves rows nested under a pinned thread, at any depth, and keeps the rest", () => {
    const pinned = [thread("coordinator"), thread("pinned-child", "top")];
    const rest = [
      thread("top"),
      thread("worker", "coordinator"),
      thread("other"),
      thread("grandchild", "worker"),
      thread("remote-worker", "coordinator", remote),
      thread("loop", "loop-parent"),
      thread("loop-parent", "loop"),
    ];
    const result = splitPinnedFollowers(pinned, rest);
    expect(ids(result.followers)).toEqual(["worker", "grandchild"]);
    expect(ids(result.rest)).toEqual(["top", "other", "remote-worker", "loop", "loop-parent"]);
  });
});

describe("nestingMenuState", () => {
  const candidate = (
    id: string,
    parent: string | null = null,
    environmentId = local,
    projectId = "project",
  ) => ({
    ...thread(id, parent, environmentId),
    projectId,
    title: id,
    archivedAt: null as string | null,
    pinnedAt: null as string | null,
    settledOverride: null as "settled" | "active" | null,
    lineage: {
      rootThreadId: ThreadId.make(id),
      parentThreadId: null,
      relationshipToParent: null,
    },
  });

  it("offers threads drawn at the top level of the same project, in the given order", () => {
    const self = candidate("self", "parent");
    const threads = [
      self,
      candidate("parent"),
      candidate("sibling"),
      candidate("nested-elsewhere", "sibling"),
      candidate("cousin"),
      { ...candidate("pinned-under-active", "cousin"), pinnedAt: "2026-01-01" },
      candidate("under-settled", "settled"),
      { ...candidate("settled"), settledOverride: "settled" as const },
      candidate("under-archived", "archived"),
      candidate("other-project", null, local, "other"),
      candidate("child", "self"),
      candidate("grandchild", "child"),
      candidate("remote", null, remote),
      { ...candidate("archived"), archivedAt: "2026-01-01" },
      candidate("sibling"),
    ];
    expect(ids(nestingMenuState(self, threads).parents)).toEqual([
      "sibling",
      "cousin",
      "pinned-under-active",
      "under-settled",
      "settled",
      "under-archived",
    ]);
  });

  it("names the parent only when the list draws the thread at the top level", () => {
    const pinnedParent = { ...candidate("pinned-parent"), pinnedAt: "2026-01-01" };
    const settledParent = { ...candidate("settled-parent"), settledOverride: "settled" as const };
    const threads = [pinnedParent, settledParent, candidate("parent")];
    const state = (self: ReturnType<typeof candidate>) => nestingMenuState(self, threads);
    expect(state(candidate("top")).isNested).toBe(false);
    expect(state(candidate("shown", "parent")).hiddenParentTitle).toBeUndefined();
    expect(state(candidate("follows-pin", "pinned-parent")).hiddenParentTitle).toBeUndefined();
    expect(state(candidate("under-settled", "settled-parent"))).toMatchObject({
      isNested: true,
      hiddenParentTitle: "settled-parent",
    });
    expect(
      state({ ...candidate("pinned-child", "parent"), pinnedAt: "2026-01-01" }).hiddenParentTitle,
    ).toBe("parent");
  });
});

describe("shownNestedDescendants", () => {
  const shelved = (
    id: string,
    parent: string | null = null,
    extra: Partial<{
      archivedAt: string | null;
      pinnedAt: string | null;
      settledOverride: "settled" | "active" | null;
      environmentId: EnvironmentId;
    }> = {},
  ) => ({
    ...thread(id, parent, extra.environmentId ?? local),
    projectId: "project",
    title: id,
    archivedAt: extra.archivedAt ?? null,
    pinnedAt: extra.pinnedAt ?? null,
    settledOverride: extra.settledOverride ?? null,
    lineage: {
      rootThreadId: ThreadId.make(id),
      parentThreadId: null,
      relationshipToParent: null,
    },
  });

  it("returns threads drawn under the parent at any depth, skipping other shelves", () => {
    const parent = shelved("parent");
    const threads = [
      parent,
      shelved("child", "parent"),
      shelved("grandchild", "child"),
      shelved("settled-child", "parent", { settledOverride: "settled" }),
      shelved("under-settled", "settled-child", { settledOverride: "settled" }),
      shelved("archived-child", "parent", { archivedAt: "2026-01-01T00:00:00.000Z" }),
      shelved("remote-child", "parent", { environmentId: remote }),
      shelved("other"),
      shelved("other-child", "other"),
    ];
    expect(ids(shownNestedDescendants(parent, threads))).toEqual(["child", "grandchild"]);
  });

  it("includes active children that follow a pinned parent", () => {
    const parent = shelved("parent", null, { pinnedAt: "2026-01-01T00:00:00.000Z" });
    const threads = [parent, shelved("child", "parent")];
    expect(ids(shownNestedDescendants(parent, threads))).toEqual(["child"]);
  });

  it("stops at cycles", () => {
    const parent = shelved("parent");
    const threads = [parent, shelved("x", "y"), shelved("y", "x")];
    expect(shownNestedDescendants(parent, threads)).toEqual([]);
  });
});

describe("nestedRowKeys", () => {
  it("indents only rows that sit under their group, and resets at boundaries", () => {
    const rows = [
      thread("c"),
      thread("w1", "c"),
      thread("gc", "w1"),
      thread("b"),
      thread("w2", "c"),
      null,
      thread("c2"),
      null,
      thread("w3", "c2"),
    ];
    const nested = nestedRowKeys(rows);
    expect(
      rows.flatMap((row) => (row !== null && nested.has(nestedRowKey(row)) ? [row.id] : [])),
    ).toEqual(["w1", "gc"]);
  });
});

describe("collapseNestedGroups", () => {
  const rows = [thread("c"), thread("w1", "c"), thread("gc", "w1"), thread("b"), thread("w2", "b")];

  it("counts each group's nested rows and hides only collapsed groups", () => {
    const result = collapseNestedGroups(rows, new Set([nestedRowKey(thread("c"))]), () => false);
    expect(ids(result.rows)).toEqual(["c", "b", "w2"]);
    expect(
      [...result.groups].map(([key, group]) => [key, group.childCount, ids(group.hidden)]),
    ).toEqual([
      [nestedRowKey(thread("c")), 2, ["w1", "gc"]],
      [nestedRowKey(thread("b")), 1, []],
    ]);
  });

  it("keeps a hidden row the caller asks for", () => {
    const result = collapseNestedGroups(
      rows,
      new Set([nestedRowKey(thread("c"))]),
      (row) => row.id === "gc",
    );
    expect(ids(result.rows)).toEqual(["c", "gc", "b", "w2"]);
  });
});
