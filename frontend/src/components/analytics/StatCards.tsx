import { Text } from '@chakra-ui/react';
import { LuMessageSquareText, LuSmile, LuStar } from 'react-icons/lu';
import type { Summary } from '../../types';
import { AnimatedList } from '../ui/AnimatedList';
import {
  countAnalyzed,
  EMPTY_VALUE,
  formatNumber,
  formatRating,
  formatShare,
  pluralize,
} from './analyticsDisplay';
import { StatCard } from './StatCard';

export interface StatCardsProps {
  summary: Summary;
}

export function StatCards({ summary }: StatCardsProps) {
  const { total_responses, average_rating, sentiment, pending_sentiment } = summary;
  // Shares are of analyzed reviews, not of all responses: reviews without text are never analyzed.
  const analyzed = countAnalyzed(sentiment);

  return (
    <AnimatedList columns={{ base: 1, sm: 3 }} aria-label="Key figures">
      <StatCard
        key="responses"
        icon={LuMessageSquareText}
        label="Total responses"
        value={formatNumber(total_responses)}
      />
      <StatCard
        key="rating"
        icon={LuStar}
        label="Average rating"
        value={average_rating === null ? EMPTY_VALUE : formatRating(average_rating)}
        unit={average_rating === null ? undefined : 'out of 5'}
        helper={average_rating === null ? 'No ratings in this period' : undefined}
      />
      <StatCard
        key="positive"
        icon={LuSmile}
        label="Positive reviews"
        value={analyzed === 0 ? EMPTY_VALUE : formatShare(sentiment.positive / analyzed)}
        helper={
          <>
            <Text>
              {analyzed === 0
                ? 'No analyzed reviews yet'
                : `${formatNumber(sentiment.positive)} of ${pluralize(analyzed, 'analyzed review', 'analyzed reviews')}`}
            </Text>
            {pending_sentiment > 0 && (
              <Text>
                {pluralize(
                  pending_sentiment,
                  'review is still being analyzed',
                  'reviews are still being analyzed',
                )}
              </Text>
            )}
          </>
        }
      />
    </AnimatedList>
  );
}
