import { Alert, Box, Button, chakra, Fieldset, Heading, Stack, Text } from '@chakra-ui/react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { LuSend } from 'react-icons/lu';
import { useSubmitResponse } from '../../hooks/usePublicForm';
import type { PublicForm, SubmitResult } from '../../types';
import { QuestionField, type AnswerValue } from '../forms/QuestionField';
import { AnimatedInput } from '../ui/AnimatedInput';
import { GradientButton } from '../ui/GradientButton';
import {
  buildSubmission,
  CONTACT_MAX_LENGTH,
  EMPTY_MESSAGE,
  TEXT_COUNTER_FROM,
  TEXT_MAX_LENGTH,
  validate,
  type Answers,
  type ContactValues,
  type FormErrors,
} from './answers';
import { describeSubmitError, type SubmitProblem } from './submitErrors';

export interface FeedbackFormProps {
  form: PublicForm;
  /** The QR code token from the URL. */
  src: string | null;
  onSubmitted: (result: SubmitResult) => void;
}

type FocusTarget = number | 'name' | 'email' | 'alert';

const withoutKey = (errors: FormErrors, key: keyof FormErrors): FormErrors => {
  if (!(key in errors)) return errors;
  const next = { ...errors };
  delete next[key];
  return next;
};

const FOCUSABLE = 'input:not([disabled]), textarea:not([disabled]), button:not([disabled])';

export function FeedbackForm({ form, src, onSubmitted }: FeedbackFormProps) {
  const submit = useSubmitResponse(form.public_id);
  const [answers, setAnswers] = useState<Answers>({});
  const [contact, setContact] = useState<ContactValues>({ name: '', email: '' });
  const [errors, setErrors] = useState<FormErrors>({});
  const [problem, setProblem] = useState<SubmitProblem | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ target: FocusTarget } | null>(null);
  const isSending = useRef(false);
  const fieldRefs = useRef(new Map<FocusTarget, HTMLElement>());
  const hasRequired = form.questions.some((question) => question.is_required);
  const isPending = submit.isPending;

  // Runs after the errors are on the page, so the focused field already describes them.
  useEffect(() => {
    if (!focusRequest) return;
    const element = fieldRefs.current.get(focusRequest.target);
    if (!element) return;
    const control =
      element.matches(FOCUSABLE) ? element : element.querySelector<HTMLElement>(FOCUSABLE);
    (control ?? element).focus();
    element.scrollIntoView({ block: 'center' });
  }, [focusRequest]);

  const register = (target: FocusTarget) => (element: HTMLElement | null) => {
    if (element) fieldRefs.current.set(target, element);
    else fieldRefs.current.delete(target);
  };

  const changeAnswer = (questionId: number, value: AnswerValue) => {
    setAnswers((current) => ({ ...current, [questionId]: value }));
    setErrors((current) => withoutKey(current, questionId));
    setProblem(null);
  };

  const changeContact = (field: keyof ContactValues, value: string) => {
    setContact((current) => ({ ...current, [field]: value }));
    setErrors((current) => withoutKey(current, field));
    setProblem(null);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // A double tap or a second Enter must not send the feedback twice.
    if (isSending.current) return;

    const found = validate(form, answers, contact);
    const firstQuestion = form.questions.find((question) => found[question.id]);
    const first: FocusTarget | undefined =
      firstQuestion?.id ?? (found.name ? 'name' : found.email ? 'email' : undefined);
    setErrors(found);
    if (first !== undefined) {
      setProblem(null);
      setFocusRequest({ target: first });
      return;
    }

    const input = buildSubmission(form, answers, contact, src);
    if (input.answers.length === 0) {
      setProblem({ message: EMPTY_MESSAGE });
      setFocusRequest({ target: 'alert' });
      return;
    }

    isSending.current = true;
    setProblem(null);
    submit.mutate(input, {
      onSuccess: (result) => onSubmitted(result),
      onError: (error) => {
        isSending.current = false;
        const described = describeSubmitError(error);
        if (described.field) {
          setErrors({ [described.field]: described.message });
          setFocusRequest({ target: described.field });
        } else {
          setProblem(described);
          setFocusRequest({ target: 'alert' });
        }
      },
    });
  };

  return (
    <chakra.form noValidate onSubmit={handleSubmit} aria-busy={isPending}>
      <Stack gap="7">
        <Box>
          <Heading as="h1" size={{ base: '2xl', sm: '3xl' }} overflowWrap="anywhere">
            {form.title}
          </Heading>
          {form.description && (
            <Text mt="2" color="fg.muted" whiteSpace="pre-wrap" overflowWrap="anywhere">
              {form.description}
            </Text>
          )}
          {hasRequired && (
            <Text mt="3" textStyle="sm" color="fg.muted">
              Questions marked (required) need an answer.
            </Text>
          )}
        </Box>

        {form.questions.map((question) => {
          const value = answers[question.id] ?? {};
          const length = value.text_value?.length ?? 0;
          return (
            <Box key={question.id} ref={register(question.id)}>
              <QuestionField
                question={question}
                value={value}
                error={errors[question.id]}
                disabled={isPending}
                onChange={(next) => changeAnswer(question.id, next)}
              />
              {question.type === 'text' && length >= TEXT_COUNTER_FROM && (
                <Text
                  textStyle="sm"
                  mt="1"
                  textAlign="end"
                  color={length >= TEXT_MAX_LENGTH ? 'fg.error' : 'fg.muted'}
                  aria-live="polite"
                >
                  {length.toLocaleString()} of {TEXT_MAX_LENGTH.toLocaleString()} characters
                </Text>
              )}
            </Box>
          );
        })}

        {form.collect_contact && (
          <Fieldset.Root disabled={isPending}>
            <Fieldset.Legend fontWeight="medium" textStyle="md">
              Your contact details (optional)
            </Fieldset.Legend>
            <Fieldset.HelperText>
              Only the business sees them, in case they want to reply to you.
            </Fieldset.HelperText>
            <Fieldset.Content>
              <AnimatedInput
                ref={register('name')}
                label="Name"
                name="name"
                autoComplete="name"
                maxLength={CONTACT_MAX_LENGTH}
                value={contact.name}
                error={errors.name}
                onChange={(event) => changeContact('name', event.target.value)}
              />
              <AnimatedInput
                ref={register('email')}
                label="Email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={CONTACT_MAX_LENGTH}
                value={contact.email}
                error={errors.email}
                onChange={(event) => changeContact('email', event.target.value)}
              />
            </Fieldset.Content>
          </Fieldset.Root>
        )}

        <Box
          ref={register('alert')}
          tabIndex={-1}
          outline="none"
          aria-live="assertive"
          display={problem ? 'block' : 'contents'}
        >
          {problem && (
            <Alert.Root status="error" rounded="xl" flexWrap="wrap" alignItems="center">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Description>{problem.message}</Alert.Description>
              </Alert.Content>
              {problem.needsReload && (
                <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
                  Reload
                </Button>
              )}
            </Alert.Root>
          )}
        </Box>

        <GradientButton
          type="submit"
          size="xl"
          w="full"
          loading={isPending}
          loadingText="Sending..."
          disabled={problem?.needsReload}
        >
          <LuSend aria-hidden /> Send feedback
        </GradientButton>
      </Stack>
    </chakra.form>
  );
}
