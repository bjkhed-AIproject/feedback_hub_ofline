import { Box, Button, Heading, SimpleGrid, Table, Text } from '@chakra-ui/react';
import { useId, useState, type ReactElement } from 'react';
import { LuTable } from 'react-icons/lu';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type DotItemDotProps,
} from 'recharts';
import type { TrendPoint } from '../../types';
import { EMPTY_VALUE, formatNumber, formatRating, pluralize } from './analyticsDisplay';
import { formatDay, formatShortDay } from './dateRange';
import { describeRatings, describeResponses, isIsolatedRating } from './trendSummary';

// Theme tokens, so both charts follow light and dark mode.
const COLORS = {
  responses: 'var(--chakra-colors-chart-primary)',
  rating: 'var(--chakra-colors-chart-secondary)',
  grid: 'var(--chakra-colors-chart-grid)',
  text: 'var(--chakra-colors-fg-muted)',
  surface: 'var(--chakra-colors-bg-panel)',
};

/** Up to this many days, every rated day gets a dot. */
const MAX_DAYS_WITH_DOTS = 31;

const MARGIN = { top: 8, right: 12, bottom: 0, left: 0 };
const TICK = { fill: COLORS.text, fontSize: 12 };
const X_AXIS = {
  dataKey: 'date',
  tickFormatter: formatShortDay,
  tick: TICK,
  tickLine: false,
  axisLine: { stroke: COLORS.grid },
  minTickGap: 24,
} as const;
const Y_AXIS = { tick: TICK, tickLine: false, axisLine: false, width: 36 } as const;

interface ChartTooltipProps {
  active: boolean;
  day: string | number | undefined;
  points: TrendPoint[];
  describe: (point: TrendPoint) => string;
}

function ChartTooltip({ active, day, points, describe }: ChartTooltipProps) {
  const point = points.find(({ date }) => date === day);
  if (!active || !point) return null;
  return (
    <Box bg="bg.panel" borderWidth="1px" rounded="lg" boxShadow="md" px="3" py="2">
      <Text fontWeight="semibold">{describe(point)}</Text>
      <Text textStyle="xs" color="fg.muted">
        {formatDay(point.date)} (UTC)
      </Text>
    </Box>
  );
}

const describeDayResponses = (point: TrendPoint) =>
  pluralize(point.responses, 'response', 'responses');

const describeDayRating = ({ average_rating }: TrendPoint) =>
  average_rating === null ? 'No ratings' : `${formatRating(average_rating)} out of 5`;

interface ChartFigureProps {
  title: string;
  description: string;
  chart: ReactElement | null;
}

/** The drawing is hidden from screen readers, which get the caption and the table instead. */
function ChartFigure({ title, description, chart }: ChartFigureProps) {
  const titleId = useId();
  return (
    <Box as="figure" aria-labelledby={titleId} minW="0" m="0">
      <Heading as="h3" size="sm" id={titleId}>
        {title}
      </Heading>
      <Text as="figcaption" textStyle="sm" color="fg.muted" mb="3">
        {description}
      </Text>
      {chart && (
        <Box h="56" aria-hidden data-testid="chart">
          <ResponsiveContainer initialDimension={{ width: 480, height: 224 }}>
            {chart}
          </ResponsiveContainer>
        </Box>
      )}
    </Box>
  );
}

function TrendTable({ points }: TrendChartProps) {
  return (
    <Table.ScrollArea
      maxH="80"
      borderWidth="1px"
      rounded="lg"
      mt="3"
      tabIndex={0}
      role="region"
      aria-label="Numbers per day"
    >
      <Table.Root size="sm" stickyHeader fontVariantNumeric="tabular-nums">
        <Table.Header>
          <Table.Row bg="bg.panel">
            <Table.ColumnHeader>Day (UTC)</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">Responses</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">Average rating</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">Positive</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">Neutral</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">Negative</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {points.map((point) => (
            <Table.Row key={point.date} bg="transparent">
              <Table.Cell whiteSpace="nowrap">{formatDay(point.date)}</Table.Cell>
              <Table.Cell textAlign="end">{formatNumber(point.responses)}</Table.Cell>
              <Table.Cell textAlign="end">
                {point.average_rating === null ? EMPTY_VALUE : formatRating(point.average_rating)}
              </Table.Cell>
              <Table.Cell textAlign="end">{formatNumber(point.positive)}</Table.Cell>
              <Table.Cell textAlign="end">{formatNumber(point.neutral)}</Table.Cell>
              <Table.Cell textAlign="end">{formatNumber(point.negative)}</Table.Cell>
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Table.ScrollArea>
  );
}

export interface TrendChartProps {
  /** One point per UTC day, in order. */
  points: TrendPoint[];
}

/**
 * Two small charts with one scale each instead of a dual axis: counts and ratings have
 * nothing in common. Days without ratings are gaps in the line, never zero.
 */
export function TrendChart({ points }: TrendChartProps) {
  const [isTableOpen, setIsTableOpen] = useState(false);
  const syncId = useId();
  const showDots = points.length <= MAX_DAYS_WITH_DOTS;
  const hasRatings = points.some(({ average_rating }) => average_rating !== null);

  const renderRatingDot = ({ key, cx, cy, index }: DotItemDotProps) => {
    const isRated = points[index]?.average_rating != null;
    if (!isRated || !(showDots || isIsolatedRating(points, index))) return <g key={key} />;
    return (
      <circle
        key={key}
        cx={cx}
        cy={cy}
        r={4}
        fill={COLORS.rating}
        stroke={COLORS.surface}
        strokeWidth={2}
      />
    );
  };

  return (
    <>
      <SimpleGrid columns={{ base: 1, lg: 2 }} gap="8">
        <ChartFigure
          title="Responses per day"
          description={describeResponses(points)}
          chart={
            <AreaChart data={points} margin={MARGIN} syncId={syncId} accessibilityLayer={false}>
              <CartesianGrid vertical={false} stroke={COLORS.grid} />
              <XAxis {...X_AXIS} />
              <YAxis {...Y_AXIS} allowDecimals={false} />
              <Tooltip
                cursor={{ stroke: COLORS.text }}
                isAnimationActive={false}
                content={({ active, label }) => (
                  <ChartTooltip
                    active={active}
                    day={label}
                    points={points}
                    describe={describeDayResponses}
                  />
                )}
              />
              <Area
                dataKey="responses"
                type="linear"
                stroke={COLORS.responses}
                strokeWidth={2}
                fill={COLORS.responses}
                fillOpacity={0.1}
                // A single day has no line to draw.
                dot={points.length === 1 ? { r: 4, fillOpacity: 1 } : false}
                isAnimationActive={false}
              />
            </AreaChart>
          }
        />
        <ChartFigure
          title="Average rating per day"
          description={describeRatings(points)}
          chart={
            hasRatings ? (
              <LineChart data={points} margin={MARGIN} syncId={syncId} accessibilityLayer={false}>
                <CartesianGrid vertical={false} stroke={COLORS.grid} />
                <XAxis {...X_AXIS} />
                <YAxis {...Y_AXIS} domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} />
                <Tooltip
                  cursor={{ stroke: COLORS.text }}
                  isAnimationActive={false}
                  content={({ active, label }) => (
                    <ChartTooltip
                      active={active}
                      day={label}
                      points={points}
                      describe={describeDayRating}
                    />
                  )}
                />
                <Line
                  dataKey="average_rating"
                  type="linear"
                  stroke={COLORS.rating}
                  strokeWidth={2}
                  connectNulls={false}
                  dot={renderRatingDot}
                  isAnimationActive={false}
                />
              </LineChart>
            ) : null
          }
        />
      </SimpleGrid>
      <Button
        mt="4"
        size="sm"
        variant="ghost"
        aria-expanded={isTableOpen}
        onClick={() => setIsTableOpen((isOpen) => !isOpen)}
      >
        <LuTable aria-hidden /> {isTableOpen ? 'Hide table' : 'Show as table'}
      </Button>
      {isTableOpen && <TrendTable points={points} />}
    </>
  );
}
