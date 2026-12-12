import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { createStarterDraft, draftFromForm } from '../components/forms/formDraft';
import { FormEditor } from '../components/forms/FormEditor';
import { FormLoadError } from '../components/forms/FormLoadError';
import { PageWrapper } from '../components/layout/PageWrapper';
import { LoadingState } from '../components/ui/LoadingState';
import { useCreateForm, useForm, useFormIdParam, useUpdateForm } from '../hooks/useForms';
import { toast } from '../lib/toast';
import type { Form } from '../types';

function NewForm() {
  const navigate = useNavigate();
  const createForm = useCreateForm();
  const [initialDraft] = useState(createStarterDraft);

  return (
    <PageWrapper title="New form" description="It is saved as a draft until you publish it.">
      <FormEditor
        initialDraft={initialDraft}
        submitLabel="Save draft"
        cancelTo="/forms"
        isSaving={createForm.isPending}
        onSave={(input, { onSuccess, onError }) =>
          createForm.mutate(input, {
            onSuccess: (form) => {
              onSuccess();
              toast.success('Form created', 'Publish it when you are ready.');
              void navigate(`/forms/${form.id}`, { replace: true });
            },
            onError,
          })
        }
      />
    </PageWrapper>
  );
}

function EditForm({ form }: { form: Form }) {
  const navigate = useNavigate();
  const updateForm = useUpdateForm(form.id);
  const [initialDraft] = useState(() => draftFromForm(form));
  const detailPath = `/forms/${form.id}`;

  return (
    <PageWrapper
      title="Edit form"
      description={
        form.status === 'published'
          ? 'This form is published, so customers see your changes as soon as you save.'
          : undefined
      }
    >
      <FormEditor
        initialDraft={initialDraft}
        responseCount={form.response_count}
        submitLabel="Save changes"
        cancelTo={detailPath}
        isSaving={updateForm.isPending}
        onSave={(input, { onSuccess, onError }) =>
          updateForm.mutate(input, {
            onSuccess: () => {
              onSuccess();
              toast.success('Form saved');
              void navigate(detailPath, { replace: true });
            },
            onError,
          })
        }
      />
    </PageWrapper>
  );
}

function EditFormLoader({ formId }: { formId: number }) {
  const { data, error, isFetchedAfterMount, refetch } = useForm(formId, { alwaysRefetch: true });
  const [loaded, setLoaded] = useState<Form | null>(null);

  // Start from the latest version, then keep it: refetches must not touch the editor.
  if (!loaded && data && !error && isFetchedAfterMount) setLoaded(data);

  if (loaded) return <EditForm form={loaded} />;
  if (error) return <FormLoadError error={error} onRetry={() => void refetch()} />;
  return (
    <PageWrapper title="Edit form">
      <LoadingState label="Loading the form" />
    </PageWrapper>
  );
}

/** Serves /forms/new and /forms/:id/edit. */
export default function FormBuilderPage() {
  const { pathname } = useLocation();
  const formId = useFormIdParam();

  if (pathname.replace(/\/+$/, '').endsWith('/new')) return <NewForm />;
  if (formId === null) return <FormLoadError />;
  return <EditFormLoader key={formId} formId={formId} />;
}
