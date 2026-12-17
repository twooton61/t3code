import {
  getQuestionAnswerText,
  userInputRequestQuestions,
} from "@t3tools/client-runtime/work-log/user-input";
import type { UserInputAttachmentAnswerPayload } from "@t3tools/contracts";
import { T } from "gt-react";
import { use } from "react";

import { useAssetUrls } from "../../assets/assetUrls";
import { cn } from "~/lib/utils";
import { OWN_MESSAGE_EDGE_CLASS_NAME, OwnerAvatar } from "./MessageAuthorAvatar";
import { TimelineRowTimestamp } from "./TimelineRowParts";
import { TimelineRowCtx, type TimelineWorkEntry } from "./timelineRowContext";

/**
 * An answered question reads as a conversation turn: the agent's question on the left and the
 * user's answer in their own bubble on the right, so the answer is not lost among tool rows.
 */
export function AnsweredQuestionRow({
  workEntry,
  answer,
}: {
  readonly workEntry: TimelineWorkEntry;
  readonly answer: UserInputAttachmentAnswerPayload;
}) {
  const ctx = use(TimelineRowCtx);
  const questions = userInputRequestQuestions(workEntry.structuredPayload);
  const attachments = Object.values(answer.attachmentsByQuestionId).flat();
  const urls = useAssetUrls(
    ctx.activeThreadEnvironmentId,
    attachments.map((attachment) => ({
      _tag: "attachment" as const,
      attachmentId: attachment.id,
    })),
  );
  const questionIds = [
    ...new Set([
      ...Object.keys(answer.questionTextById ?? {}),
      ...Object.keys(answer.answers),
      ...Object.keys(answer.attachmentsByQuestionId),
    ]),
  ];
  return (
    <div className="flex flex-col gap-2 py-1" data-work-entry-id={workEntry.id}>
      {questionIds.map((questionId) => {
        const questionText = answer.questionTextById?.[questionId]?.trim();
        const answerText = getQuestionAnswerText(
          answer.answers[questionId],
          questions?.find((question) => question.id === questionId),
        );
        const answerAttachments = answer.attachmentsByQuestionId[questionId] ?? [];
        return (
          <div key={questionId} className="flex flex-col gap-2">
            {questionText ? (
              <div className="max-w-[80%] self-start rounded-lg border border-border px-3 py-2 text-sm">
                <p className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
                  <T>Question</T>
                </p>
                <p className="whitespace-pre-wrap text-foreground/85 select-text">{questionText}</p>
              </div>
            ) : null}
            {answerText || answerAttachments.length > 0 ? (
              <div className="flex flex-row-reverse items-start gap-2">
                {/* Level with the bubble, below the "You answered" label. */}
                <OwnerAvatar environmentId={ctx.activeThreadEnvironmentId} className="mt-5" />
                <div className="group/timeline-row flex min-w-0 flex-1 flex-col items-end gap-1">
                  <div className="me-1 flex items-center gap-2 text-2xs text-muted-foreground">
                    <TimelineRowTimestamp
                      createdAt={workEntry.createdAt}
                      timestampFormat={ctx.timestampFormat}
                    />
                    <span>
                      <T>You answered</T>
                    </span>
                  </div>
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl bg-message p-3 text-sm text-message-foreground",
                      OWN_MESSAGE_EDGE_CLASS_NAME,
                    )}
                  >
                    {answerText ? (
                      <p className="whitespace-pre-wrap select-text">{answerText}</p>
                    ) : null}
                    {answerAttachments.length > 0 ? (
                      <div className={cn("flex flex-wrap gap-2", answerText && "mt-2")}>
                        {answerAttachments.map((attachment) => {
                          const url = urls[attachments.indexOf(attachment)];
                          return (
                            <a
                              key={attachment.id}
                              href={url ?? undefined}
                              target="_blank"
                              rel="noreferrer"
                              className="underline"
                            >
                              {attachment.type === "image" && url ? (
                                <img
                                  src={url}
                                  alt={attachment.name}
                                  className="h-20 max-w-32 rounded object-contain"
                                />
                              ) : (
                                attachment.name
                              )}
                            </a>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
