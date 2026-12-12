import { Badge, Box, Button, DataList, Flex, Heading, List, Stack, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { LuCirclePlay, LuQrCode } from 'react-icons/lu';
import { Link } from 'react-router-dom';
import { usePublishForm } from '../../hooks/useForms';
import type { Form } from '../../types';
import { GlassCard } from '../ui/GlassCard';
import { GradientButton } from '../ui/GradientButton';
import { CopyField } from './CopyField';
import { formatDate, QUESTION_TYPE_LABELS, STATUS_LABELS } from './formDisplay';

export interface OverviewTabProps {
  form: Form;
}

interface NextStepProps {
  title: string;
  text: string;
  action: ReactNode;
}

function NextStep({ title, text, action }: NextStepProps) {
  return (
    <GlassCard hoverable={false} borderColor="colorPalette.emphasized" bg="colorPalette.subtle">
      <Flex justify="space-between" align="center" gap="4" wrap="wrap">
        <Box flex="1" minW="60">
          <Heading as="h2" size="md">
            {title}
          </Heading>
          <Text color="fg.muted">{text}</Text>
        </Box>
        {action}
      </Flex>
    </GlassCard>
  );
}

function FormNextStep({ form }: OverviewTabProps) {
  const publish = usePublishForm();

  if (form.status === 'published') {
    return (
      <NextStep
        title="Share your form"
        text="Print a QR code so customers can give feedback on their phone."
        action={
          <Button asChild variant="outline" rounded="full">
            <Link to={`/forms/${form.id}?tab=qr-codes`}>
              <LuQrCode aria-hidden /> Go to QR codes
            </Link>
          </Button>
        }
      />
    );
  }
  if (form.questions.length === 0) {
    return (
      <NextStep
        title="Next step: add a question"
        text="A form needs at least one question before you can publish it."
        action={<GradientButton to={`/forms/${form.id}/edit`}>Add questions</GradientButton>}
      />
    );
  }
  const isDraft = form.status === 'draft';
  return (
    <NextStep
      title={isDraft ? 'Next step: publish your form' : 'This form is closed'}
      text={
        isDraft
          ? 'Only you can see this draft. Publish it to start collecting feedback.'
          : 'Customers cannot send feedback. Publish it again to continue.'
      }
      action={
        <GradientButton loading={publish.isPending} onClick={() => publish.mutate(form)}>
          <LuCirclePlay aria-hidden /> {isDraft ? 'Publish form' : 'Publish again'}
        </GradientButton>
      }
    />
  );
}

export function OverviewTab({ form }: OverviewTabProps) {
  const details: [string, string | null][] = [
    ['Status', STATUS_LABELS[form.status]],
    ['Responses', form.response_count.toLocaleString()],
    ['Contact details', form.collect_contact ? 'Asked, optional' : 'Not asked'],
    ['Created', formatDate(form.created_at)],
    ['Last changed', formatDate(form.updated_at)],
    ['Description', form.description],
    ['Thank-you message', form.thank_you_message],
  ];
  const questions = [...form.questions].sort((a, b) => a.position - b.position);

  return (
    <Stack gap="6">
      <FormNextStep form={form} />

      <GlassCard hoverable={false}>
        <CopyField
          label="Public link"
          value={`${window.location.origin}/f/${form.public_id}`}
          helperText={
            form.status === 'published'
              ? 'Anyone with this link can give feedback.'
              : 'This link works only while the form is published.'
          }
        />
      </GlassCard>

      <GlassCard hoverable={false}>
        <Heading as="h2" size="md" mb="4">
          Details
        </Heading>
        <DataList.Root orientation="horizontal">
          {details.map(
            ([label, value]) =>
              value && (
                <DataList.Item key={label} alignItems="flex-start">
                  <DataList.ItemLabel minW="36">{label}</DataList.ItemLabel>
                  <DataList.ItemValue whiteSpace="pre-wrap" overflowWrap="anywhere">
                    {value}
                  </DataList.ItemValue>
                </DataList.Item>
              ),
          )}
        </DataList.Root>
      </GlassCard>

      <GlassCard hoverable={false}>
        <Heading as="h2" size="md" mb="4">
          Questions ({questions.length})
        </Heading>
        {questions.length === 0 ? (
          <Text color="fg.muted">This form has no questions yet.</Text>
        ) : (
          <List.Root as="ol" gap="4" ps="5">
            {questions.map((question) => (
              <List.Item key={question.id}>
                <Text fontWeight="medium" overflowWrap="anywhere">
                  {question.label}
                </Text>
                <Flex gap="2" mt="1" wrap="wrap">
                  <Badge>{QUESTION_TYPE_LABELS[question.type]}</Badge>
                  {question.is_required && <Badge colorPalette="orange">Required</Badge>}
                </Flex>
                {question.options && question.options.length > 0 && (
                  <Text color="fg.muted" textStyle="sm" mt="1" overflowWrap="anywhere">
                    {question.options.join(', ')}
                  </Text>
                )}
              </List.Item>
            ))}
          </List.Root>
        )}
      </GlassCard>
    </Stack>
  );
}
