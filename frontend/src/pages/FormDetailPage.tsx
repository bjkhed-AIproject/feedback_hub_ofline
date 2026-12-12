import { Tabs } from '@chakra-ui/react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FormActions } from '../components/forms/FormActions';
import { formatResponseCount } from '../components/forms/formDisplay';
import { FormLoadError } from '../components/forms/FormLoadError';
import { OverviewTab } from '../components/forms/OverviewTab';
import { StatusBadge } from '../components/forms/StatusBadge';
import { PageWrapper } from '../components/layout/PageWrapper';
import { QRCodesTab } from '../components/qr/QRCodesTab';
import { ResponsesTab } from '../components/responses/ResponsesTab';
import { LoadingState } from '../components/ui/LoadingState';
import { useForm, useFormIdParam } from '../hooks/useForms';
import { getErrorStatus } from '../services/api';
import type { Form } from '../types';

const TABS = [
  { value: 'overview', label: 'Overview', Content: OverviewTab },
  { value: 'responses', label: 'Responses', Content: ResponsesTab },
  { value: 'qr-codes', label: 'QR Codes', Content: QRCodesTab },
];
const DEFAULT_TAB = 'overview';

function FormDetail({ form }: { form: Form }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const tab = TABS.some(({ value }) => value === requested) ? requested : DEFAULT_TAB;

  const showTab = (value: string) =>
    setSearchParams(
      (previous) => {
        if (value === DEFAULT_TAB) previous.delete('tab');
        else previous.set('tab', value);
        return previous;
      },
      { replace: true },
    );

  return (
    <PageWrapper
      title={form.title}
      description={
        <>
          <StatusBadge status={form.status} me="2" />
          {formatResponseCount(form.response_count)}
        </>
      }
      actions={
        <FormActions form={form} onDeleted={() => void navigate('/forms', { replace: true })} />
      }
    >
      <Tabs.Root lazyMount value={tab} onValueChange={({ value }) => showTab(value)}>
        <Tabs.List mb="2">
          {TABS.map(({ value, label }) => (
            <Tabs.Trigger key={value} value={value}>
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {TABS.map(({ value, Content }) => (
          <Tabs.Content key={value} value={value}>
            <Content form={form} />
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </PageWrapper>
  );
}

export default function FormDetailPage() {
  const formId = useFormIdParam();
  const { data: form, error, refetch } = useForm(formId);

  if (formId === null) return <FormLoadError />;
  // A cached copy stays visible if a refresh fails, unless the form is really gone.
  if (error && (!form || getErrorStatus(error) === 404)) {
    return <FormLoadError error={error} onRetry={() => void refetch()} />;
  }
  if (!form) {
    return (
      <PageWrapper title="Form" hideHeading>
        <LoadingState label="Loading the form" />
      </PageWrapper>
    );
  }
  return <FormDetail key={form.id} form={form} />;
}
