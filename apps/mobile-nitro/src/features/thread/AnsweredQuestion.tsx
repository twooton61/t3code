import type { ThreadFeedActivity } from "@t3tools/client-runtime/work-log/thread-feed";
import {
  getQuestionAnswerText,
  hasQuestionAnswer,
  userInputRequestQuestions,
} from "@t3tools/client-runtime/work-log/user-input";
import type { EnvironmentId } from "@t3tools/contracts";
import { themeColorWithAlpha } from "@t3tools/shared/mobileTheme";
import { msg } from "gt-i18n";
import { Text, View } from "nitro-ui-renderer";

import { useMessages } from "../../i18n/messages.ts";
import { useTheme } from "../../ui/theme.ts";
import {
  MESSAGE_BUBBLE_RADIUS,
  MessageEdge,
  OwnerAvatar,
  ownerBubbleColors,
} from "./MessageAuthorAvatar.tsx";

const OUTER_LAYOUT = {
  paddingLeft: 16,
  paddingRight: 16,
  paddingTop: 8,
  paddingBottom: 8,
  gap: 8,
} as const;
const QUESTION_GROUP_LAYOUT = { gap: 8 } as const;
const QUESTION_LAYOUT = {
  maxWidth: "85%",
  alignSelf: "flex-start",
  borderWidth: 1,
  gap: 2,
  paddingLeft: 12,
  paddingRight: 12,
  paddingTop: 8,
  paddingBottom: 8,
} as const;
const ANSWER_ROW_LAYOUT = {
  flexDirection: "row-reverse",
  alignItems: "flex-start",
  gap: 8,
} as const;
// Level with the bubble, below the "You answered" label.
const AVATAR_OFFSET = 20;
const ANSWER_COLUMN_LAYOUT = { flex: 1, alignItems: "flex-end", gap: 4 } as const;
const ANSWER_LABEL_LAYOUT = { marginRight: 4 } as const;
const ANSWER_BUBBLE_LAYOUT = {
  maxWidth: "85%",
  overflow: "hidden",
  gap: 4,
  paddingLeft: 14,
  paddingRight: 14,
  paddingTop: 10,
  paddingBottom: 10,
} as const;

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
  const theme = useTheme();
  const m = useMessages();
  const answer = answeredQuestion(props.activity);
  if (!answer) return null;
  const answerColors = ownerBubbleColors(theme);
  const questionColor = theme.appearance === "dark" ? "#50fa7b" : "#15803d";
  const questions = userInputRequestQuestions(props.activity.projectedItem.item);
  const questionIds = [
    ...new Set([
      ...Object.keys(answer.questionTextById ?? {}),
      ...Object.keys(answer.answers),
      ...Object.keys(answer.attachmentsByQuestionId),
    ]),
  ];
  return (
    <View layout={OUTER_LAYOUT}>
      {questionIds.map((questionId) => {
        const questionText = answer.questionTextById?.[questionId]?.trim();
        const answerText = getQuestionAnswerText(
          answer.answers[questionId],
          questions?.find((question) => question.id === questionId),
        );
        const fileNames = (answer.attachmentsByQuestionId[questionId] ?? []).map(
          (attachment) => attachment.name,
        );
        return (
          <View key={questionId} layout={QUESTION_GROUP_LAYOUT}>
            {questionText ? (
              <View
                layout={QUESTION_LAYOUT}
                style={{
                  borderColor: themeColorWithAlpha(questionColor, 0.3),
                  background: themeColorWithAlpha(questionColor, 0.05),
                  cornerRadius: MESSAGE_BUBBLE_RADIUS,
                }}
              >
                <Text fontSize={11} fontWeight="medium" color={theme.muted}>
                  {m(msg("Question"))}
                </Text>
                <Text fontSize={15} lineHeight={21} color={theme.foreground}>
                  {questionText}
                </Text>
              </View>
            ) : null}
            {answerText || fileNames.length > 0 ? (
              <View layout={ANSWER_ROW_LAYOUT}>
                <OwnerAvatar environmentId={props.environmentId} marginTop={AVATAR_OFFSET} />
                <View layout={ANSWER_COLUMN_LAYOUT}>
                  <Text
                    fontSize={11}
                    fontWeight="medium"
                    color={theme.muted}
                    layout={ANSWER_LABEL_LAYOUT}
                  >
                    {m(msg("You answered"))}
                  </Text>
                  <View
                    layout={ANSWER_BUBBLE_LAYOUT}
                    style={{
                      background: answerColors.background,
                      cornerRadius: MESSAGE_BUBBLE_RADIUS,
                    }}
                  >
                    <MessageEdge side="right" color={answerColors.rail} />
                    {answerText ? (
                      <Text fontSize={16} lineHeight={22} color={theme.foreground}>
                        {answerText}
                      </Text>
                    ) : null}
                    {fileNames.map((name) => (
                      <Text key={name} fontSize={14} color={theme.foreground}>
                        {name}
                      </Text>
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
