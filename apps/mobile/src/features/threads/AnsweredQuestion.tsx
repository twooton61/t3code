import {
  getQuestionAnswerText,
  hasQuestionAnswer,
  userInputRequestQuestions,
} from "@t3tools/client-runtime/work-log/user-input";
import type { ThreadFeedActivity } from "@t3tools/client-runtime/work-log/thread-feed";
import type { EnvironmentId } from "@t3tools/contracts";
import { T } from "gt-react-native";
import { View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { cn } from "../../lib/cn";
import { OWN_MESSAGE_EDGE_CLASS_NAME, OwnerAvatar } from "./MessageAuthorAvatar";
import { AnswerFile } from "./QuestionAnswerHistory";

export function answeredQuestion(activity: ThreadFeedActivity | undefined) {
  const answer = activity?.workEntry.questionAnswer;
  return answer && hasQuestionAnswer(answer) ? answer : null;
}

/**
 * An answered question reads as a conversation turn: the agent's question on the left and the
 * user's answer in their own bubble on the right, so the answer is not lost among tool rows.
 */
export function AnsweredQuestion(props: {
  readonly environmentId: EnvironmentId;
  readonly activity: ThreadFeedActivity;
}) {
  const answer = answeredQuestion(props.activity);
  if (!answer) return null;
  const questions = userInputRequestQuestions(props.activity.projectedItem.item);
  const questionIds = [
    ...new Set([
      ...Object.keys(answer.questionTextById ?? {}),
      ...Object.keys(answer.answers),
      ...Object.keys(answer.attachmentsByQuestionId),
    ]),
  ];
  return (
    <View className="mb-2 gap-2 py-1">
      {questionIds.map((questionId) => {
        const questionText = answer.questionTextById?.[questionId]?.trim();
        const answerText = getQuestionAnswerText(
          answer.answers[questionId],
          questions?.find((question) => question.id === questionId),
        );
        const answerAttachments = answer.attachmentsByQuestionId[questionId] ?? [];
        return (
          <View key={questionId} className="gap-2">
            {questionText ? (
              <View className="max-w-[85%] self-start rounded-xl border border-border px-3 py-2">
                <Text className="font-t3-medium text-2xs uppercase tracking-wide text-foreground-muted">
                  <T>Question</T>
                </Text>
                <Text selectable className="text-sm text-foreground">
                  {questionText}
                </Text>
              </View>
            ) : null}
            {answerText || answerAttachments.length > 0 ? (
              <View className="flex-row-reverse items-start gap-2">
                {/* Level with the bubble, below the "You answered" label. */}
                <OwnerAvatar environmentId={props.environmentId} className="mt-5" />
                <View className="min-w-0 flex-1 items-end gap-1">
                  <Text className="pr-1 font-t3-medium text-2xs text-foreground-muted">
                    <T>You answered</T>
                  </Text>
                  <View
                    className={cn(
                      "max-w-[85%] gap-2 rounded-[20px] bg-user-bubble px-3.5 py-2.5",
                      OWN_MESSAGE_EDGE_CLASS_NAME,
                    )}
                  >
                    {answerText ? (
                      <Text selectable className="text-sm text-user-bubble-foreground">
                        {answerText}
                      </Text>
                    ) : null}
                    {answerAttachments.map((attachment) => (
                      <AnswerFile
                        key={attachment.id}
                        environmentId={props.environmentId}
                        attachment={attachment}
                      />
                    ))}
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
