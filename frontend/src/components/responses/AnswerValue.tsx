import { Badge, Flex, Icon, Text } from '@chakra-ui/react';
import { LuStar } from 'react-icons/lu';
import type { Answer } from '../../types';

const STARS = [1, 2, 3, 4, 5];

/** What the customer answered. It is always rendered as plain text. */
export function AnswerValue({ answer }: { answer: Answer }) {
  const { rating_value: rating, text_value: text, selected_options: options } = answer;

  if (rating !== null) {
    return (
      <Flex align="center" gap="2">
        <Flex aria-hidden>
          {STARS.map((star) => (
            <Icon
              key={star}
              boxSize="4"
              color={star <= rating ? 'orange.400' : 'fg.subtle'}
              fill={star <= rating ? 'currentColor' : 'none'}
            >
              <LuStar />
            </Icon>
          ))}
        </Flex>
        <Text as="span">{rating} out of 5</Text>
      </Flex>
    );
  }
  if (options !== null && options.length > 0) {
    return (
      <Flex as="ul" role="list" listStyleType="none" gap="2" wrap="wrap">
        {options.map((option) => (
          <li key={option}>
            <Badge size="md" whiteSpace="normal" overflowWrap="anywhere" dir="auto">
              {option}
            </Badge>
          </li>
        ))}
      </Flex>
    );
  }
  return (
    <Text whiteSpace="pre-wrap" overflowWrap="anywhere" dir="auto">
      {text ?? 'No answer'}
    </Text>
  );
}
