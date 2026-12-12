import { Badge, VisuallyHidden, type BadgeProps } from '@chakra-ui/react';
import type { IconType } from 'react-icons';
import {
  LuFrown,
  LuHourglass,
  LuMeh,
  LuMessageSquareOff,
  LuSmile,
  LuTriangleAlert,
} from 'react-icons/lu';
import type { Sentiment, SentimentLabel } from '../../types';
import { formatScore, SENTIMENT_LABELS } from './responseDisplay';

export interface SentimentBadgeProps extends Omit<BadgeProps, 'children'> {
  sentiment: Pick<Sentiment, 'status' | 'label' | 'score'>;
}

interface Display {
  text: string;
  icon: IconType;
  colorPalette: string;
}

const LABEL_STYLES: Record<SentimentLabel, Omit<Display, 'text'>> = {
  positive: { icon: LuSmile, colorPalette: 'green' },
  neutral: { icon: LuMeh, colorPalette: 'gray' },
  negative: { icon: LuFrown, colorPalette: 'red' },
};

const FAILED: Display = {
  text: 'Analysis failed',
  icon: LuTriangleAlert,
  colorPalette: 'orange',
};

const getDisplay = ({ status, label }: SentimentBadgeProps['sentiment']): Display => {
  switch (status) {
    case 'pending':
      return { text: 'Analyzing', icon: LuHourglass, colorPalette: 'blue' };
    case 'skipped':
      return { text: 'No text to analyze', icon: LuMessageSquareOff, colorPalette: 'gray' };
    case 'completed':
      return label ? { text: SENTIMENT_LABELS[label], ...LABEL_STYLES[label] } : FAILED;
    default:
      return FAILED;
  }
};

/** The sentiment of one response in words, with its score from -1 to 1. */
export function SentimentBadge({ sentiment, ...props }: SentimentBadgeProps) {
  const { text, icon: SentimentIcon, colorPalette } = getDisplay(sentiment);
  const score = sentiment.status === 'completed' ? sentiment.score : null;
  return (
    <Badge colorPalette={colorPalette} rounded="full" px="2.5" {...props}>
      <SentimentIcon aria-hidden />
      <span>{text}</span>
      {score !== null && (
        <>
          <span aria-hidden title="Score from -1 (negative) to +1 (positive)">
            {formatScore(score)}
          </span>
          <VisuallyHidden>score {formatScore(score)} on a scale from -1 to 1</VisuallyHidden>
        </>
      )}
    </Badge>
  );
}
