import { Button, Flex, SimpleGrid, Stack } from '@chakra-ui/react';
import { LuCalendarRange, LuChartLine, LuFileQuestion, LuQrCode } from 'react-icons/lu';
import { useSearchParams } from 'react-router-dom';
import { AnalyticsSection, QueryContent } from '../components/analytics/AnalyticsSection';
import { DateRangeFilter, type RangeFilters } from '../components/analytics/DateRangeFilter';
import { readFilters, writeFilters, type DashboardFilters } from '../components/analytics/filters';
import { FormSelector } from '../components/analytics/FormSelector';
import { QRStatsTable } from '../components/analytics/QRStatsTable';
import { RecentReviews } from '../components/analytics/RecentReviews';
import { SentimentChart } from '../components/analytics/SentimentChart';
import { StatCards } from '../components/analytics/StatCards';
import { TrendChart } from '../components/analytics/TrendChart';
import { PageWrapper } from '../components/layout/PageWrapper';
import { EmptyState } from '../components/ui/EmptyState';
import { GlassCard } from '../components/ui/GlassCard';
import { GradientButton } from '../components/ui/GradientButton';
import { LoadingState } from '../components/ui/LoadingState';
import {
  useFormOptions,
  useQRStats,
  useRecentReviews,
  useSummary,
  useTrends,
  useUtcToday,
} from '../hooks/useAnalytics';
import { getErrorStatus } from '../services/api';
import type { AnalyticsParams } from '../types';

const TITLE = 'Dashboard';
const DESCRIPTION = 'How your customers feel, and where their feedback comes from.';

interface NoDataProps {
  filters: DashboardFilters;
  onShowLonger: () => void;
}

/** Forms exist, but nobody answered in this period. */
function NoData({ filters, onShowLonger }: NoDataProps) {
  const isLongest = filters.range === '90' || filters.range === 'custom';
  return (
    <GlassCard hoverable={false}>
      <EmptyState
        icon={<LuCalendarRange />}
        title="No responses in this period"
        description={
          filters.formId === null
            ? 'Share a QR code of a published form, or choose a longer period.'
            : 'Share a QR code of this form, or choose a longer period or another form.'
        }
        action={
          <Flex gap="3" wrap="wrap" justify="center">
            {!isLongest && (
              <Button variant="outline" rounded="full" onClick={onShowLonger}>
                Show the last 90 days
              </Button>
            )}
            <GradientButton
              to={filters.formId === null ? '/forms' : `/forms/${filters.formId}?tab=qr-codes`}
            >
              <LuQrCode aria-hidden /> {filters.formId === null ? 'Go to forms' : 'Get a QR code'}
            </GradientButton>
          </Flex>
        }
      />
    </GlassCard>
  );
}

interface ChartsProps {
  filters: DashboardFilters;
  params: AnalyticsParams;
  summaryQuery: ReturnType<typeof useSummary>;
}

function Charts({ filters, params, summaryQuery }: ChartsProps) {
  const trends = useTrends(params);
  const recent = useRecentReviews(filters.formId, filters.dates);
  const formId = filters.formId;

  return (
    <>
      <AnalyticsSection
        title="Trends"
        description="Per UTC day"
        query={trends}
        subject="the trends"
      >
        {(points) => <TrendChart points={points} />}
      </AnalyticsSection>
      <SimpleGrid columns={{ base: 1, lg: formId === null ? 1 : 2 }} gap="6">
        <AnalyticsSection
          title="Sentiment"
          description="Share of reviews analyzed by AI"
          query={summaryQuery}
          subject="the sentiment"
        >
          {(summary) => <SentimentChart sentiment={summary.sentiment} />}
        </AnalyticsSection>
        {formId !== null && (
          <AnalyticsSection
            title="Recent reviews"
            description="The latest five in this period"
            query={recent}
            subject="recent reviews"
          >
            {(page) => <RecentReviews formId={formId} page={page} />}
          </AnalyticsSection>
        )}
      </SimpleGrid>
    </>
  );
}

export default function DashboardPage() {
  const today = useUtcToday();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams, today);
  const { formId, dates } = filters;

  const params: AnalyticsParams = {
    ...(formId !== null && { form_id: formId }),
    date_from: dates.from,
    date_to: dates.to,
  };
  const forms = useFormOptions();
  const summary = useSummary(params);
  const qrStats = useQRStats(formId);

  const update = (changes: Partial<DashboardFilters>) =>
    setSearchParams(writeFilters({ ...filters, ...changes }));

  if (forms.data?.total === 0) {
    return (
      <PageWrapper title={TITLE} description={DESCRIPTION}>
        <EmptyState
          icon={<LuChartLine />}
          title="Your dashboard is waiting for feedback"
          description="Create a form, publish it and share its QR code. Responses, ratings and sentiment appear here."
          action={<GradientButton to="/forms/new">Create your first form</GradientButton>}
        />
      </PageWrapper>
    );
  }

  const isUnknownForm = formId !== null && getErrorStatus(summary.error) === 404;
  const hasNoData = summary.data?.total_responses === 0 && !summary.isPlaceholderData;

  const renderBody = () => {
    if (isUnknownForm) {
      return (
        <EmptyState
          icon={<LuFileQuestion />}
          title="This form does not exist"
          description="It may have been deleted. Choose another form, or look at all of them."
          action={
            <GradientButton onClick={() => update({ formId: null })}>Show all forms</GradientButton>
          }
        />
      );
    }
    return (
      <Stack gap="6">
        <QueryContent query={summary} subject="the totals">
          {(data) => <StatCards summary={data} />}
        </QueryContent>
        {hasNoData ? (
          <NoData
            filters={filters}
            onShowLonger={() => update({ range: '90', dates: filters.dates })}
          />
        ) : (
          <Charts filters={filters} params={params} summaryQuery={summary} />
        )}
        <AnalyticsSection
          title="QR codes"
          badge="All time"
          description="Scans are counted in total, so this table ignores the period."
          query={qrStats}
          subject="the QR codes"
        >
          {(stats) => <QRStatsTable stats={stats} formId={formId} />}
        </AnalyticsSection>
      </Stack>
    );
  };

  return (
    <PageWrapper title={TITLE} description={DESCRIPTION}>
      <Flex
        role="group"
        aria-label="Filters"
        gap={{ base: '4', md: '6' }}
        wrap="wrap"
        align="flex-start"
        mb="6"
      >
        <FormSelector
          options={forms.data}
          isError={forms.isError}
          value={formId}
          onChange={(next) => update({ formId: next })}
          onRetry={() => void forms.refetch()}
        />
        <DateRangeFilter
          range={filters.range}
          dates={dates}
          today={today}
          onChange={(next: RangeFilters) => update(next)}
        />
      </Flex>
      {forms.isPending && summary.isPending ? (
        <LoadingState label="Loading your dashboard" />
      ) : (
        renderBody()
      )}
    </PageWrapper>
  );
}
