import { Box, Flex, Icon, Stack, Text } from '@chakra-ui/react';
import type { IconType } from 'react-icons';
import { LuFrown, LuMeh, LuSmile } from 'react-icons/lu';
import type { SentimentCounts, SentimentLabel } from '../../types';
import { countAnalyzed, formatNumber, formatShare } from './analyticsDisplay';

const ROWS: { key: SentimentLabel; label: string; icon: IconType }[] = [
  { key: 'positive', label: 'Positive', icon: LuSmile },
  { key: 'neutral', label: 'Neutral', icon: LuMeh },
  { key: 'negative', label: 'Negative', icon: LuFrown },
];

export interface SentimentChartProps {
  sentiment: SentimentCounts;
}

/**
 * One labelled bar per sentiment, on a shared baseline, instead of a pie: the parts are named
 * and numbered in text, so color is never needed to tell them apart, and screen readers read
 * the same list.
 */
export function SentimentChart({ sentiment }: SentimentChartProps) {
  const total = countAnalyzed(sentiment);
  if (total === 0) {
    return (
      <Text color="fg.muted">
        No analyzed reviews in this period. Only reviews with written text are analyzed.
      </Text>
    );
  }
  return (
    <Stack as="ul" role="list" listStyleType="none" gap="5" aria-label="Sentiment split">
      {ROWS.map(({ key, label, icon: RowIcon }) => {
        const share = sentiment[key] / total;
        return (
          <li key={key}>
            <Flex justify="space-between" align="center" gap="3" mb="1.5">
              <Flex align="center" gap="2">
                <Icon boxSize="5" color={`chart.${key}`} aria-hidden>
                  <RowIcon />
                </Icon>
                <Text>{label}</Text>
              </Flex>
              <Text>
                <Text as="span" fontWeight="semibold">
                  {formatShare(share)}
                </Text>
                <Text as="span" color="fg.muted" textStyle="sm">
                  {` (${formatNumber(sentiment[key])})`}
                </Text>
              </Text>
            </Flex>
            <Box h="2.5" rounded="full" bg="chart.grid" overflow="hidden" aria-hidden>
              <Box h="full" rounded="full" bg={`chart.${key}`} w={`${share * 100}%`} />
            </Box>
          </li>
        );
      })}
    </Stack>
  );
}
