import type { EnvironmentIssueEntry } from "@t3tools/client-runtime/issue-list";
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { part, plural, T, useGT } from "gt-react";

import { useLiveRefresh } from "~/hooks/useLiveRefresh";
import { useRightPanelStore } from "~/rightPanelStore";
import { useThreadShell } from "~/state/entities";
import { issueEnvironment } from "~/state/issues";
import { useEnvironmentQuery } from "~/state/query";

import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { RefreshIcon } from "../ui/refresh-icon";
import { PullRequestListGhost } from "../pullRequest/PullRequestGhosts";
import { PullRequestsUnavailableState } from "../pullRequest/PullRequestsUnavailableState";
import { IssueRow, type IssueRowTarget } from "./IssueRow";
import { readIssueListPreferences } from "./issueListPreferences";
import { IssueGlyph } from "./issuePresentation";

const PAGE_SIZE = 200;

export function ThreadIssuesPanel({ threadRef }: { threadRef: ScopedThreadRef }) {
  const navigate = useNavigate();
  const gt = useGT();
  const thread = useThreadShell(threadRef);
  const projectId = thread?.projectId ?? null;
  const query = useEnvironmentQuery(
    projectId === null
      ? null
      : issueEnvironment.list({
          environmentId: threadRef.environmentId,
          input: { state: "open", involvement: "all", projectId, limit: PAGE_SIZE },
        }),
  );
  useLiveRefresh(projectId === null ? null : query.refresh, {
    key: `thread-issues:${threadRef.environmentId}:${projectId ?? ""}`,
  });

  if (query.data === null && query.isPending) {
    return <PullRequestListGhost caption={gt`Loading issues`} />;
  }
  if (query.data === null && query.error !== null) {
    return (
      <PullRequestsUnavailableState
        title={gt`Could not load issues`}
        error={query.error}
        onRetry={query.refresh}
        refreshing={query.isPending}
      />
    );
  }

  const result = query.data;
  if (result === null || result.trackers.length === 0) {
    return (
      <Empty className="h-full">
        <EmptyMedia variant="icon">
          <IssueGlyph.issue />
        </EmptyMedia>
        <EmptyHeader>
          <EmptyTitle>
            <T>No issue tracker</T>
          </EmptyTitle>
          <EmptyDescription>
            <T>Add a GitHub, GitLab, Azure DevOps, Forgejo, or Linear tracker for this project.</T>
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const entries: ReadonlyArray<EnvironmentIssueEntry> = result.entries.map((entry) => ({
    ...entry,
    environmentId: threadRef.environmentId,
  }));
  const resultError = result.errors
    .map((error) => error.message)
    .filter(Boolean)
    .join(" ");
  const listingError = query.error ?? (resultError || null);
  if (entries.length === 0 && listingError !== null) {
    return (
      <PullRequestsUnavailableState
        title={gt`Could not load issues`}
        error={listingError}
        onRetry={query.refresh}
        refreshing={query.isPending}
      />
    );
  }
  const trackerCount = new Set(
    result.trackers.map((tracker) => `${tracker.tracker}:${tracker.host.toLowerCase()}`),
  ).size;
  const showScope = new Set(entries.map((entry) => entry.scope.toLowerCase())).size > 1;
  const hasMore = Object.keys(result.nextCursors).length > 0;
  const openIssue = (entry: IssueRowTarget) =>
    useRightPanelStore.getState().openIssue(threadRef, entry);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
        {listingError === null ? null : (
          <div className="mb-1.5 flex items-center justify-between gap-3 rounded-lg border border-warning/30 bg-warning-surface px-3 py-2 text-xs">
            <span>{gt`${{ error: listingError }} Showing the issues that loaded.`}</span>
            <Button size="xs" variant="outline" onClick={query.refresh}>
              <T>Retry</T>
            </Button>
          </div>
        )}
        {entries.length === 0 ? (
          <Empty className="h-full">
            <EmptyMedia variant="icon">
              <IssueGlyph.issue />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>
                {result.trackers.some((tracker) => tracker.configured)
                  ? gt`No open issues`
                  : gt`Issues unavailable`}
              </EmptyTitle>
              <EmptyDescription>
                {result.trackers.some((tracker) => tracker.configured)
                  ? gt`This project has no open issues on its trackers.`
                  : (result.trackers.find((tracker) => tracker.detail)?.detail ??
                    gt`Set up credentials for this project's issue tracker.`)}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          entries.map((entry) => (
            <IssueRow
              key={`${entry.tracker}:${entry.host}:${entry.scope}:${entry.key}`}
              entry={entry}
              selected={false}
              showScope={showScope}
              showTracker={trackerCount > 1}
              onSelect={openIssue}
            />
          ))
        )}
      </div>
      <footer className="flex items-center justify-between border-t border-border/60 px-2 py-1.5 text-2xs text-muted-foreground">
        <span>
          {hasMore
            ? gt`${{ count: entries.length }}+ open issues`
            : gt`${plural(
                { count: entries.length },
                {
                  one: part`${{ count: entries.length }} open issue`,
                  other: part`${{ count: entries.length }} open issues`,
                },
              )}`}
        </span>
        <span className="flex items-center gap-1">
          {hasMore ? (
            <Button
              size="xs"
              variant="ghost"
              onClick={() => void navigate({ to: "/issues", search: readIssueListPreferences() })}
            >
              <T>View all</T>
            </Button>
          ) : null}
          <Button
            size="icon-micro"
            variant="ghost"
            aria-label={gt`Refresh issues`}
            onClick={query.refresh}
            disabled={query.isPending}
          >
            <RefreshIcon size="sm" refreshing={query.isPending} />
          </Button>
        </span>
      </footer>
    </div>
  );
}
