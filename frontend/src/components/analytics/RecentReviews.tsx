import { Box, Button, Flex, Stack, Text } from '@chakra-ui/react';
import { LuArrowRight } from 'react-icons/lu';
import { Link } from 'react-router-dom';
import type { Answer, Page, Response } from '../../types';
import { SentimentBadge } from '../responses/SentimentBadge';
import { AnimatedList } from '../ui/AnimatedList';
import { formatRating } from './analyticsDisplay';
import { formatDay } from './dateRange';

const EXCERPT_LENGTH = 160;

const firstRating = (answers: Answer[]) =>
  answers.find(({ rating_value }) => rating_value !== null)?.rating_value ?? null;

const excerpt = (answers: Answer[]): string | null => {
  const text = answers.find(({ text_value }) => text_value?.trim())?.text_value?.trim();
  if (!text) return null;
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH).trimEnd()}…` : text;
};

function ReviewItem({ response }: { response: Response }) {
  const rating = firstRating(response.answers);
  const text = excerpt(response.answers);
  return (
    <Box borderBottomWidth="1px" pb="3">
      <Flex justify="space-between" align="center" gap="2" wrap="wrap">
        <Text textStyle="sm" color="fg.muted">
          {formatDay(response.submitted_at)}
          {response.customer_name && ` · ${response.customer_name}`}
          {response.qr_code_label && ` · ${response.qr_code_label}`}
        </Text>
        <Flex gap="2" align="center">
          {rating !== null && (
            <Text textStyle="sm" fontWeight="semibold">
              {formatRating(rating)}/5
            </Text>
          )}
          <SentimentBadge sentiment={response.sentiment} size="sm" />
        </Flex>
      </Flex>
      <Text mt="1" overflowWrap="anywhere" color={text ? 'fg' : 'fg.muted'}>
        {text ?? 'No written feedback'}
      </Text>
    </Box>
  );
}

export interface RecentReviewsProps {
  formId: number;
  page: Page<Response>;
}

export function RecentReviews({ formId, page }: RecentReviewsProps) {
  return (
    <Stack gap="4">
      {page.items.length === 0 ? (
        <Text color="fg.muted">No reviews for this form in this period.</Text>
      ) : (
        <AnimatedList aria-label="Recent reviews" gap="3">
          {page.items.map((response) => (
            <ReviewItem key={response.id} response={response} />
          ))}
        </AnimatedList>
      )}
      <Button asChild variant="outline" rounded="full" size="sm" alignSelf="flex-start">
        <Link to={`/forms/${formId}?tab=responses`}>
          {page.total > page.items.length
            ? `See all ${page.total.toLocaleString()} reviews`
            : 'Go to responses'}
          <LuArrowRight aria-hidden />
        </Link>
      </Button>
    </Stack>
  );
}
