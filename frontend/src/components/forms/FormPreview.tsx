import { Box, Heading, Stack, Text } from '@chakra-ui/react';
import { memo, useState } from 'react';
import { AnimatedInput } from '../ui/AnimatedInput';
import { GlassCard } from '../ui/GlassCard';
import { isChoiceType, type FormDraft } from './formDraft';
import { QuestionField, type AnswerValue } from './QuestionField';

export interface FormPreviewProps {
  draft: FormDraft;
}

/** The form as customers will see it. Answers can be tried out and are never sent. */
export const FormPreview = memo(function FormPreview({ draft }: FormPreviewProps) {
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});

  return (
    <Box as="section" aria-label="Preview">
      <Heading as="h2" size="md" mb="1">
        Preview
      </Heading>
      <Text color="fg.muted" textStyle="sm" mb="3">
        What customers will see. Nothing you enter here is saved.
      </Text>
      <GlassCard hoverable={false}>
        <Stack gap="6">
          <Box>
            <Heading as="h3" size="xl" overflowWrap="anywhere">
              {draft.title.trim() || 'Untitled form'}
            </Heading>
            {draft.description.trim() && (
              <Text mt="1" color="fg.muted" whiteSpace="pre-wrap" overflowWrap="anywhere">
                {draft.description.trim()}
              </Text>
            )}
          </Box>
          {draft.questions.length === 0 && <Text color="fg.muted">No questions yet.</Text>}
          {draft.questions.map(({ key, type, label, options, is_required }) => {
            const values = options.map((option) => option.value.trim()).filter(Boolean);
            return (
              <QuestionField
                key={`${key}-${type}`}
                question={{
                  type,
                  label: label.trim() || 'Untitled question',
                  options: isChoiceType(type) ? [...new Set(values)] : null,
                  is_required,
                }}
                value={answers[key] ?? {}}
                onChange={(value) => setAnswers((current) => ({ ...current, [key]: value }))}
              />
            );
          })}
          {draft.collect_contact && (
            <Stack gap="4">
              <AnimatedInput label="Your name (optional)" disabled />
              <AnimatedInput label="Your email (optional)" disabled />
            </Stack>
          )}
          {draft.thank_you_message.trim() && (
            <Box borderTopWidth="1px" pt="4">
              <Text textStyle="sm" color="fg.muted">
                After sending
              </Text>
              <Text whiteSpace="pre-wrap" overflowWrap="anywhere">
                {draft.thank_you_message.trim()}
              </Text>
            </Box>
          )}
        </Stack>
      </GlassCard>
    </Box>
  );
});
