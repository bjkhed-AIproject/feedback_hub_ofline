import {
  Alert,
  Box,
  Button,
  Flex,
  Grid,
  Heading,
  Stack,
  Switch,
  Text,
  VisuallyHidden,
} from '@chakra-ui/react';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { LuPlus } from 'react-icons/lu';
import { Link } from 'react-router-dom';
import { getErrorCode, getErrorMessage, getFieldErrors } from '../../services/api';
import type { FormInput, QuestionType } from '../../types';
import { AnimatedInput, AnimatedTextarea } from '../ui/AnimatedInput';
import { AnimatedList } from '../ui/AnimatedList';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { GlassCard } from '../ui/GlassCard';
import { GradientButton } from '../ui/GradientButton';
import { formatResponseCount, QUESTION_TYPE_LABELS } from './formDisplay';
import {
  createQuestion,
  currentServerErrors,
  draftToInput,
  LIMITS,
  mapServerErrors,
  validateDraft,
  type DraftErrors,
  type FormDraft,
  type QuestionDraft,
} from './formDraft';
import { FormPreview } from './FormPreview';
import { QuestionEditor } from './QuestionEditor';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';

interface SaveCallbacks {
  onSuccess: () => void;
  onError: (error: unknown) => void;
}

export interface FormEditorProps {
  /** Read once. Later changes are ignored, so a refetch cannot overwrite edits. */
  initialDraft: FormDraft;
  responseCount?: number;
  submitLabel: string;
  cancelTo: string;
  isSaving: boolean;
  /** Call `onSuccess` before leaving the page, or the unsaved changes warning appears. */
  onSave: (input: FormInput, callbacks: SaveCallbacks) => void;
}

interface ServerErrors {
  submitted: FormDraft;
  errors: DraftErrors;
}

const FIX_FIELDS = 'Some fields need your attention. They are marked above.';
const TYPE_HINT =
  'If customers have already answered this question, its type cannot change. Add a new question instead.';

const CHANGED_ELSEWHERE =
  'This form was changed in another tab or window after you opened it. Copy any text you want to keep, then reload the page.';
const NO_ERRORS: DraftErrors = {};

const serialize = (draft: FormDraft): string => JSON.stringify(draftToInput(draft));

export function FormEditor({
  initialDraft,
  responseCount = 0,
  submitLabel,
  cancelTo,
  isSaving,
  onSave,
}: FormEditorProps) {
  const [draft, setDraft] = useState(initialDraft);
  const [saved] = useState(() => ({
    content: serialize(initialDraft),
    types: new Map(initialDraft.questions.map(({ key, type }) => [key, type])),
  }));
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<ServerErrors | null>(null);
  const [alert, setAlert] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [errorFocusRequest, setErrorFocusRequest] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const focusId = useRef<string | null>(null);
  const handledFocusRequest = useRef(0);
  const guard = useUnsavedChangesGuard(serialize(draft) !== saved.content);

  const previewDraft = useDeferredValue(draft);

  // The same object while there are no errors, so that memoized editors can skip rendering.
  const errors = useMemo(() => {
    const all: DraftErrors = {
      ...(serverErrors && currentServerErrors(serverErrors.errors, serverErrors.submitted, draft)),
      ...(showErrors && validateDraft(draft)),
    };
    return Object.keys(all).length > 0 ? all : NO_ERRORS;
  }, [draft, serverErrors, showErrors]);
  const isFull = draft.questions.length >= LIMITS.questions;

  // Adding, moving and removing change the page, so put the focus back where it makes sense.
  useEffect(() => {
    if (focusId.current === null) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  }, [draft]);

  // Waits until saving has ended: before that the form is inert and cannot take the focus.
  useEffect(() => {
    if (isSaving || errorFocusRequest === handledFocusRequest.current) return;
    handledFocusRequest.current = errorFocusRequest;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-error]')
      ?.focus();
  }, [errorFocusRequest, isSaving]);

  // Lets the callbacks below stay the same between renders.
  const latestQuestions = useRef(draft.questions);
  useLayoutEffect(() => {
    latestQuestions.current = draft.questions;
  }, [draft.questions]);

  const requestFocus = useCallback((elementId: string) => {
    focusId.current = elementId;
  }, []);

  const update = (changes: Partial<FormDraft>) =>
    setDraft((current) => ({ ...current, ...changes }));

  const changeQuestion = useCallback(
    (question: QuestionDraft) =>
      setDraft((current) => ({
        ...current,
        questions: current.questions.map((item) => (item.key === question.key ? question : item)),
      })),
    [],
  );

  const addQuestion = (type: QuestionType) => {
    const question = createQuestion(type);
    requestFocus(`${question.key}-label`);
    setAnnouncement(`Question ${draft.questions.length + 1} added`);
    update({ questions: [...draft.questions, question] });
  };

  const moveQuestion = useCallback(
    (index: number, offset: -1 | 1) => {
      const current = latestQuestions.current;
      const question = current[index];
      const target = index + offset;
      const last = current.length - 1;
      if (!question || target < 0 || target > last) return;
      // At either end the pressed button gets disabled, so use the other one.
      const focusUp = target === last || (target > 0 && offset === -1);
      requestFocus(`${question.key}-${focusUp ? 'up' : 'down'}`);
      setAnnouncement(`Question moved to position ${target + 1} of ${last + 1}`);
      const questions = current.toSpliced(index, 1).toSpliced(target, 0, question);
      setDraft((form) => ({ ...form, questions }));
    },
    [requestFocus],
  );

  const removeQuestion = useCallback(
    (index: number) => {
      const questions = latestQuestions.current.toSpliced(index, 1);
      const neighbour = questions[Math.min(index, questions.length - 1)];
      requestFocus(neighbour ? `${neighbour.key}-label` : 'add-rating');
      setAnnouncement(`Question ${index + 1} removed`);
      setDraft((form) => ({ ...form, questions }));
    },
    [requestFocus],
  );

  const save = () => {
    if (isSaving) return;
    setShowErrors(true);
    setServerErrors(null);
    if (Object.keys(validateDraft(draft)).length > 0) {
      setAlert(FIX_FIELDS);
      setErrorFocusRequest((count) => count + 1);
      return;
    }
    setAlert(null);
    onSave(draftToInput(draft), {
      onSuccess: guard.allowLeaving,
      onError: (error) => {
        const mapped = mapServerErrors(getFieldErrors(error), draft);
        setServerErrors({ submitted: draft, errors: mapped.errors });
        if (mapped.complete) setAlert(FIX_FIELDS);
        else if (getErrorCode(error) === 'INVALID_QUESTION_ID') setAlert(CHANGED_ELSEWHERE);
        else setAlert(getErrorMessage(error));
        setErrorFocusRequest((count) => count + 1);
      },
    });
  };

  return (
    <Grid
      templateColumns={{ base: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' }}
      gap="8"
    >
      {/* Only the button saves. Enter in a text field would save a half-finished form and leave. */}
      <form ref={formRef} noValidate onSubmit={(event) => event.preventDefault()}>
        {/* Locked while saving, because the page closes after a save and later edits would be lost. */}
        <Stack gap="6" inert={isSaving}>
          {responseCount > 0 && (
            <Alert.Root status="info" rounded="xl">
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>This form has {formatResponseCount(responseCount)}</Alert.Title>
                <Alert.Description>
                  If you remove a question that customers have answered, it is hidden from the form
                  but not erased. Its old answers are kept with their responses.
                </Alert.Description>
              </Alert.Content>
            </Alert.Root>
          )}

          <GlassCard hoverable={false}>
            <Stack gap="5">
              <AnimatedInput
                id="form-title"
                label="Title"
                required
                value={draft.title}
                error={errors.title}
                onChange={(event) => update({ title: event.target.value })}
              />
              <AnimatedTextarea
                id="form-description"
                label="Description"
                helperText="Shown to customers above the questions."
                value={draft.description}
                error={errors.description}
                onChange={(event) => update({ description: event.target.value })}
              />
              <AnimatedTextarea
                id="form-thank-you"
                label="Thank-you message"
                helperText="Shown after a customer sends their feedback."
                value={draft.thank_you_message}
                error={errors.thank_you_message}
                onChange={(event) => update({ thank_you_message: event.target.value })}
              />
              <Box>
                <Switch.Root
                  checked={draft.collect_contact}
                  onCheckedChange={({ checked }) => update({ collect_contact: checked })}
                >
                  <Switch.HiddenInput />
                  <Switch.Control />
                  <Switch.Label>Ask for contact details</Switch.Label>
                </Switch.Root>
                <Text color="fg.muted" textStyle="sm" mt="1">
                  Customers can add their name and email, but do not have to.
                </Text>
              </Box>
            </Stack>
          </GlassCard>

          <Box as="section" aria-labelledby="questions-heading">
            <Flex justify="space-between" align="baseline" mb="3">
              <Heading as="h2" size="md" id="questions-heading">
                Questions
              </Heading>
              <Text color="fg.muted" textStyle="sm">
                {draft.questions.length} of {LIMITS.questions}
              </Text>
            </Flex>
            {errors.questions && (
              <Text color="fg.error" textStyle="sm" mb="3" data-form-error tabIndex={-1}>
                {errors.questions}
              </Text>
            )}
            <AnimatedList>
              {draft.questions.map((question, index) => {
                const isTypeAtRisk =
                  responseCount > 0 &&
                  question.id !== undefined &&
                  saved.types.get(question.key) !== question.type;
                return (
                  <QuestionEditor
                    key={question.key}
                    question={question}
                    index={index}
                    total={draft.questions.length}
                    errors={errors}
                    typeHint={isTypeAtRisk ? TYPE_HINT : undefined}
                    onChange={changeQuestion}
                    onMove={moveQuestion}
                    onRemove={removeQuestion}
                    requestFocus={requestFocus}
                  />
                );
              })}
            </AnimatedList>
            <Box role="group" aria-labelledby="add-question-label" mt="5">
              <Text id="add-question-label" fontWeight="medium" textStyle="sm" mb="2">
                Add a question
              </Text>
              <Flex gap="2" wrap="wrap">
                {Object.entries(QUESTION_TYPE_LABELS).map(([type, label]) => (
                  <Button
                    key={type}
                    id={`add-${type}`}
                    size="sm"
                    variant="outline"
                    disabled={isFull}
                    onClick={() => addQuestion(type as QuestionType)}
                  >
                    <LuPlus aria-hidden /> {label}
                  </Button>
                ))}
              </Flex>
              {isFull && (
                <Text color="fg.muted" textStyle="sm" mt="2">
                  A form can have at most {LIMITS.questions} questions.
                </Text>
              )}
            </Box>
          </Box>

          {alert && (
            <Alert.Root status="error" role="alert" rounded="xl" data-form-error tabIndex={-1}>
              <Alert.Indicator />
              <Alert.Content>
                <Alert.Title>The form was not saved</Alert.Title>
                <Alert.Description>{alert}</Alert.Description>
              </Alert.Content>
            </Alert.Root>
          )}
          <Flex gap="3" wrap="wrap">
            <GradientButton onClick={save} loading={isSaving} loadingText="Saving">
              {submitLabel}
            </GradientButton>
            <Button asChild variant="ghost" rounded="full">
              <Link to={cancelTo}>Cancel</Link>
            </Button>
          </Flex>
        </Stack>
        <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
      </form>

      <Box
        position={{ lg: 'sticky' }}
        top="8"
        alignSelf="start"
        maxH={{ lg: 'calc(100dvh - 4rem)' }}
        overflowY={{ lg: 'auto' }}
      >
        <FormPreview draft={previewDraft} />
      </Box>

      <ConfirmDialog
        isOpen={guard.isBlocked}
        onClose={guard.stay}
        onConfirm={guard.leave}
        title="Leave without saving?"
        description="Your changes to this form have not been saved and will be lost."
        confirmLabel="Leave without saving"
        cancelLabel="Keep editing"
      />
    </Grid>
  );
}
