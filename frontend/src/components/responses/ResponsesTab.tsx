import { Box, ButtonGroup, Heading, IconButton, Pagination, Stack } from '@chakra-ui/react';
import { useRef, useState } from 'react';
import { LuChevronLeft, LuChevronRight, LuMessageSquareText, LuSearchX } from 'react-icons/lu';
import { useResponses } from '../../hooks/useResponses';
import type { Form } from '../../types';
import { formatResponseCount } from '../forms/formDisplay';
import { AnimatedList } from '../ui/AnimatedList';
import { EmptyState } from '../ui/EmptyState';
import { ErrorState } from '../ui/ErrorState';
import { GradientButton } from '../ui/GradientButton';
import { LoadingState } from '../ui/LoadingState';
import {
  hasFilters,
  isRangeReversed,
  NO_FILTERS,
  toParams,
  type ResponseFilterValues,
} from './filters';
import { ResponseCard } from './ResponseCard';
import { ResponseFilters } from './ResponseFilters';

export const RESPONSES_PER_PAGE = 10;

export interface ResponsesTabProps {
  form: Form;
}

export function ResponsesTab({ form }: ResponsesTabProps) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const isFiltered = hasFilters(filters);
  const isReversed = isRangeReversed(filters);
  const { data, error, isPlaceholderData, refetch } = useResponses(
    form.id,
    { page, per_page: RESPONSES_PER_PAGE, ...toParams(filters) },
    { enabled: !isReversed },
  );

  const lastPage = data ? Math.max(1, Math.ceil(data.total / RESPONSES_PER_PAGE)) : 1;
  const isPastEnd = data !== undefined && !isPlaceholderData && page > lastPage;

  // For example after deleting the only response on the last page. Adjusted while
  // rendering, which React allows for a component's own state.
  if (isPastEnd) setPage(lastPage);

  const focusHeading = () => headingRef.current?.focus();

  const changeFilters = (next: ResponseFilterValues) => {
    setFilters(next);
    setPage(1);
  };

  const clearFilters = () => {
    changeFilters(NO_FILTERS);
    focusHeading();
  };

  const showPage = (next: number) => {
    setPage(next);
    focusHeading();
  };

  const isSettled = data !== undefined && !isPlaceholderData && !isReversed;
  const hasNoResponses = isSettled && data.total === 0 && !isFiltered;

  const renderContent = () => {
    // The date fields say what is wrong.
    if (isReversed) return null;
    if (error && !data) {
      return (
        <ErrorState
          title="Could not load the responses"
          error={error}
          onRetry={() => void refetch()}
        />
      );
    }
    if (!data || isPastEnd || (data.total === 0 && isPlaceholderData)) {
      return <LoadingState label="Loading responses" />;
    }
    if (hasNoResponses) {
      return (
        <EmptyState
          icon={<LuMessageSquareText />}
          title="No responses yet"
          description={
            form.status === 'published'
              ? 'Put up a QR code where your customers can scan it. Their feedback will appear here.'
              : 'Customers can answer once the form is published. Then share it with a QR code.'
          }
          action={<GradientButton to="?tab=qr-codes">Go to QR codes</GradientButton>}
        />
      );
    }
    if (data.total === 0) {
      return (
        <EmptyState
          icon={<LuSearchX />}
          title="No matching responses"
          description="No response matches all of these filters."
          action={<GradientButton onClick={clearFilters}>Clear all filters</GradientButton>}
        />
      );
    }
    return (
      <Box aria-busy={isPlaceholderData} opacity={isPlaceholderData ? 0.6 : 1}>
        <AnimatedList aria-label="Responses">
          {data.items.map((response) => (
            <ResponseCard key={response.id} response={response} onDeleted={focusHeading} />
          ))}
        </AnimatedList>
        {data.total > RESPONSES_PER_PAGE && (
          <Pagination.Root
            mt="8"
            count={data.total}
            pageSize={RESPONSES_PER_PAGE}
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

  let heading = 'Responses';
  if (isSettled) {
    heading = formatResponseCount(data.total);
    if (isFiltered) heading += data.total === 1 ? ' matches' : ' match';
  }

  return (
    <Stack gap="4">
      <Heading as="h2" size="md" ref={headingRef} tabIndex={-1} outline="none" aria-live="polite">
        {heading}
      </Heading>
      {(isFiltered || (data !== undefined && !hasNoResponses)) && (
        <ResponseFilters formId={form.id} value={filters} onChange={changeFilters} />
      )}
      {renderContent()}
    </Stack>
  );
}
