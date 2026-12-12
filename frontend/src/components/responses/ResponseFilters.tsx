import { Button, Field, Flex, Input, NativeSelect, SimpleGrid, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { LuFilterX } from 'react-icons/lu';
import { useQRCodeOptions } from '../../hooks/useResponses';
import type { SentimentLabel } from '../../types';
import { hasFilters, isRangeReversed, NO_FILTERS, type ResponseFilterValues } from './filters';
import { SENTIMENT_LABELS } from './responseDisplay';

export interface ResponseFiltersProps {
  formId: number;
  value: ResponseFilterValues;
  onChange: (value: ResponseFilterValues) => void;
}

interface FilterSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}

function FilterSelect({ label, value, onChange, disabled, children }: FilterSelectProps) {
  return (
    <Field.Root disabled={disabled}>
      <Field.Label>{label}</Field.Label>
      <NativeSelect.Root size="sm" disabled={disabled}>
        <NativeSelect.Field
          bg="bg.panel"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          {children}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Field.Root>
  );
}

const SENTIMENTS = Object.entries(SENTIMENT_LABELS) as [SentimentLabel, string][];
const RATINGS = ['5', '4', '3', '2', '1'];

export function ResponseFilters({ formId, value, onChange }: ResponseFiltersProps) {
  const { data: qrCodes, isError } = useQRCodeOptions(formId);
  const isReversed = isRangeReversed(value);
  const set = (change: Partial<ResponseFilterValues>) => onChange({ ...value, ...change });
  const hasSelectedQRCode = qrCodes?.some(({ id }) => String(id) === value.qrCodeId) ?? false;

  return (
    <Flex direction="column" gap="2" role="group" aria-label="Filter responses">
      <SimpleGrid columns={{ base: 1, sm: 2, lg: 5 }} gap="3">
        <FilterSelect
          label="Sentiment"
          value={value.sentiment}
          onChange={(next) =>
            set({ sentiment: SENTIMENTS.find(([label]) => label === next)?.[0] ?? '' })
          }
        >
          <option value="">All</option>
          {SENTIMENTS.map(([label, text]) => (
            <option key={label} value={label}>
              {text}
            </option>
          ))}
        </FilterSelect>
        <FilterSelect label="Rating" value={value.rating} onChange={(rating) => set({ rating })}>
          <option value="">All</option>
          {RATINGS.map((rating) => (
            <option key={rating} value={rating}>
              {rating} out of 5
            </option>
          ))}
        </FilterSelect>
        <Field.Root invalid={isReversed}>
          <Field.Label>From</Field.Label>
          <Input
            type="date"
            size="sm"
            bg="bg.panel"
            value={value.dateFrom}
            onChange={(event) => set({ dateFrom: event.target.value })}
          />
          <Field.ErrorText>The start must not be after the end.</Field.ErrorText>
        </Field.Root>
        <Field.Root invalid={isReversed}>
          <Field.Label>To</Field.Label>
          <Input
            type="date"
            size="sm"
            bg="bg.panel"
            value={value.dateTo}
            onChange={(event) => set({ dateTo: event.target.value })}
          />
        </Field.Root>
        <FilterSelect
          label="QR code"
          value={value.qrCodeId}
          disabled={!value.qrCodeId && !qrCodes?.length}
          onChange={(qrCodeId) => set({ qrCodeId })}
        >
          <option value="">{isError && !qrCodes ? 'All (list not loaded)' : 'All'}</option>
          {qrCodes?.map((qrCode) => (
            <option key={qrCode.id} value={qrCode.id}>
              {qrCode.label}
            </option>
          ))}
          {value.qrCodeId && !hasSelectedQRCode && (
            <option value={value.qrCodeId}>Deleted QR code</option>
          )}
        </FilterSelect>
      </SimpleGrid>
      <Flex justify="space-between" align="center" gap="3" minH="8" wrap="wrap">
        <Text textStyle="xs" color="fg.muted">
          Dates are in UTC.
        </Text>
        {hasFilters(value) && (
          <Button size="xs" variant="ghost" onClick={() => onChange(NO_FILTERS)}>
            <LuFilterX aria-hidden /> Clear all filters
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
