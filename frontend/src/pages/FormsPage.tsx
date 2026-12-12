import { Box, ButtonGroup, IconButton, Pagination, SegmentGroup } from '@chakra-ui/react';
import { useEffect } from 'react';
import { LuChevronLeft, LuChevronRight, LuClipboardList, LuPlus } from 'react-icons/lu';
import { useSearchParams } from 'react-router-dom';
import { FormCard } from '../components/forms/FormCard';
import { STATUS_LABELS } from '../components/forms/formDisplay';
import { PageWrapper } from '../components/layout/PageWrapper';
import { AnimatedList } from '../components/ui/AnimatedList';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorState } from '../components/ui/ErrorState';
import { GradientButton } from '../components/ui/GradientButton';
import { LoadingState } from '../components/ui/LoadingState';
import { useFormList } from '../hooks/useForms';
import type { FormStatus } from '../types';

const PER_PAGE = 12;
const ALL = 'all';

const FILTERS = [
  { value: ALL, label: 'All' },
  ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label })),
];

const isStatus = (value: string | null): value is FormStatus =>
  value !== null && Object.hasOwn(STATUS_LABELS, value);

const parsePage = (value: string | null): number =>
  value !== null && /^[1-9]\d{0,5}$/.test(value) ? Number(value) : 1;

export default function FormsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const statusParam = searchParams.get('status');
  const status = isStatus(statusParam) ? statusParam : undefined;
  const page = parsePage(searchParams.get('page'));
  const { data, error, isPending, isPlaceholderData, refetch } = useFormList({
    page,
    per_page: PER_PAGE,
    ...(status && { status }),
  });

  const lastPage = data ? Math.max(1, Math.ceil(data.total / PER_PAGE)) : undefined;
  const isPastEnd = !isPlaceholderData && lastPage !== undefined && page > lastPage;

  // For example after deleting the only form on the last page.
  useEffect(() => {
    if (!isPastEnd) return;
    setSearchParams(
      (previous) => {
        previous.set('page', String(lastPage));
        return previous;
      },
      { replace: true },
    );
  }, [isPastEnd, lastPage, setSearchParams]);

  const showStatus = (value: string | null) =>
    setSearchParams(isStatus(value) ? { status: value } : {});

  const showPage = (next: number) => {
    setSearchParams({ ...(status && { status }), ...(next > 1 && { page: String(next) }) });
    window.scrollTo({ top: 0 });
  };

  const renderContent = () => {
    if (isPending || isPastEnd) return <LoadingState label="Loading your forms" />;
    if (error && !data) {
      return (
        <ErrorState
          title="Could not load your forms"
          error={error}
          onRetry={() => void refetch()}
        />
      );
    }
    if (data.items.length === 0) {
      return status ? (
        <EmptyState
          icon={<LuClipboardList />}
          title={`No ${STATUS_LABELS[status].toLowerCase()} forms`}
          action={<GradientButton onClick={() => showStatus(ALL)}>Show all forms</GradientButton>}
        />
      ) : (
        <EmptyState
          icon={<LuClipboardList />}
          title="No forms yet"
          description="Create a form, publish it, and share it with a QR code to collect feedback."
          action={<GradientButton to="/forms/new">Create your first form</GradientButton>}
        />
      );
    }
    return (
      <Box aria-busy={isPlaceholderData} opacity={isPlaceholderData ? 0.6 : 1}>
        <AnimatedList columns={{ base: 1, md: 2, xl: 3 }} aria-label="Forms">
          {data.items.map((form) => (
            <FormCard key={form.id} form={form} />
          ))}
        </AnimatedList>
        {data.total > PER_PAGE && (
          <Pagination.Root
            mt="8"
            count={data.total}
            pageSize={PER_PAGE}
            page={page}
            onPageChange={(details) => showPage(details.page)}
          >
            <ButtonGroup variant="ghost" size="sm" w="full" justifyContent="center" wrap="wrap">
              <Pagination.PrevTrigger asChild>
                <IconButton aria-label="Previous page">
                  <LuChevronLeft />
                </IconButton>
              </Pagination.PrevTrigger>
              <Pagination.Items
                render={(item) => (
                  <IconButton
                    aria-label={`Page ${item.value}`}
                    variant={{ base: 'ghost', _selected: 'outline' }}
                  >
                    {item.value}
                  </IconButton>
                )}
              />
              <Pagination.NextTrigger asChild>
                <IconButton aria-label="Next page">
                  <LuChevronRight />
                </IconButton>
              </Pagination.NextTrigger>
            </ButtonGroup>
          </Pagination.Root>
        )}
      </Box>
    );
  };

  return (
    <PageWrapper
      title="Forms"
      description="Create feedback forms and share them with your customers."
      actions={
        <GradientButton to="/forms/new">
          <LuPlus aria-hidden /> New form
        </GradientButton>
      }
    >
      <SegmentGroup.Root
        mb="6"
        size="sm"
        aria-label="Filter by status"
        value={status ?? ALL}
        onValueChange={(details) => showStatus(details.value)}
      >
        <SegmentGroup.Indicator />
        <SegmentGroup.Items items={FILTERS} />
      </SegmentGroup.Root>
      {renderContent()}
    </PageWrapper>
  );
}
