import { Box, Button, Flex, SegmentGroup, Text } from '@chakra-ui/react';
import { useState, type FormEvent } from 'react';
import { AnimatedInput } from '../ui/AnimatedInput';
import {
  EARLIEST_DAY,
  formatDay,
  validateRange,
  type DateRange,
  type RangeErrors,
} from './dateRange';
import { CUSTOM, isPreset, PRESETS, type DashboardFilters } from './filters';

const ITEMS = [
  ...Object.entries(PRESETS)
    .sort(([, a], [, b]) => a - b)
    .map(([value, days]) => ({ value, label: `${days} days` })),
  { value: CUSTOM, label: 'Custom' },
];

interface CustomRangeProps {
  dates: DateRange;
  today: string;
  onApply: (dates: DateRange) => void;
}

function CustomRange({ dates, today, onApply }: CustomRangeProps) {
  const [shown, setShown] = useState(dates);
  const [draft, setDraft] = useState(dates);
  const [errors, setErrors] = useState<RangeErrors>({});

  // The URL changed, for example with the back button.
  if (shown.from !== dates.from || shown.to !== dates.to) {
    setShown(dates);
    setDraft(dates);
    setErrors({});
  }

  const change = (values: Partial<DateRange>) => {
    setDraft({ ...draft, ...values });
    setErrors({});
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problems = validateRange(draft, today);
    setErrors(problems ?? {});
    if (!problems) onApply(draft);
  };

  return (
    <Flex asChild gap="3" align="flex-end" wrap="wrap" mt="4">
      <form noValidate onSubmit={submit}>
        <Box flex={{ base: '1 1 9rem', sm: '0 1 12rem' }}>
          <AnimatedInput
            type="date"
            size="md"
            label="From (UTC)"
            min={EARLIEST_DAY}
            max={today}
            value={draft.from}
            error={errors.from}
            onChange={(event) => change({ from: event.target.value })}
          />
        </Box>
        <Box flex={{ base: '1 1 9rem', sm: '0 1 12rem' }}>
          <AnimatedInput
            type="date"
            size="md"
            label="To (UTC)"
            min={EARLIEST_DAY}
            max={today}
            value={draft.to}
            error={errors.to}
            onChange={(event) => change({ to: event.target.value })}
          />
        </Box>
        <Button
          type="submit"
          variant="outline"
          rounded="full"
          // Lines up with the inputs while none of them shows an error.
          mb={errors.from || errors.to ? '7' : '0'}
        >
          Apply
        </Button>
      </form>
    </Flex>
  );
}

export type RangeFilters = Pick<DashboardFilters, 'range' | 'dates'>;

export interface DateRangeFilterProps extends RangeFilters {
  today: string;
  onChange: (filters: RangeFilters) => void;
}

/** Presets and a custom range. All days are UTC days. */
export function DateRangeFilter({ range, dates, today, onChange }: DateRangeFilterProps) {
  const select = (value: string | null) => {
    // "Custom" starts with the days that are already shown.
    if (value === CUSTOM || isPreset(value)) onChange({ range: value, dates });
  };

  return (
    <Box minW="0" maxW="full">
      <Text textStyle="sm" fontWeight="medium" mb="1.5" aria-hidden>
        Period
      </Text>
      <Box overflowX="auto" maxW="full">
        <SegmentGroup.Root
          size="md"
          aria-label="Date range"
          value={range}
          onValueChange={(details) => select(details.value)}
        >
          <SegmentGroup.Indicator />
          <SegmentGroup.Items items={ITEMS} />
        </SegmentGroup.Root>
      </Box>
      <Text textStyle="xs" color="fg.muted" mt="1.5" data-testid="date-range">
        {dates.from === dates.to
          ? formatDay(dates.from)
          : `${formatDay(dates.from)} – ${formatDay(dates.to)}`}{' '}
        (UTC days)
      </Text>
      {range === CUSTOM && (
        <CustomRange
          dates={dates}
          today={today}
          onApply={(next) => onChange({ range: CUSTOM, dates: next })}
        />
      )}
    </Box>
  );
}
