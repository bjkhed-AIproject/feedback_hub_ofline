import { Button, chakra, Flex, Icon, Text, VisuallyHidden } from '@chakra-ui/react';
import { useId } from 'react';
import { LuStar } from 'react-icons/lu';

const RATINGS = [1, 2, 3, 4, 5];

export interface RatingInputProps {
  value: number | null;
  onChange: (value: number | null) => void;
  /** Id of the element that holds the question. */
  labelId: string;
  describedBy?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
}

/** Five stars on native radio buttons, so arrow keys and screen readers work. */
export function RatingInput({
  value,
  onChange,
  labelId,
  describedBy,
  required = false,
  invalid = false,
  disabled = false,
}: RatingInputProps) {
  const name = useId();
  return (
    <Flex align="center" gap="2" wrap="wrap">
      <Flex
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-required={required}
        aria-invalid={invalid}
        gap="1"
      >
        {RATINGS.map((rating) => {
          const isFilled = value !== null && rating <= value;
          return (
            <chakra.label
              key={rating}
              position="relative"
              display="flex"
              flexDirection="column"
              alignItems="center"
              p="1.5"
              minW="11"
              rounded="lg"
              cursor={disabled ? 'not-allowed' : 'pointer'}
              _hover={disabled ? undefined : { bg: 'bg.muted' }}
              _focusWithin={{ outline: '2px solid', outlineColor: 'colorPalette.focusRing' }}
            >
              <VisuallyHidden asChild>
                <input
                  type="radio"
                  name={name}
                  value={rating}
                  checked={value === rating}
                  disabled={disabled}
                  onChange={() => onChange(rating)}
                  aria-label={`${rating} out of 5`}
                />
              </VisuallyHidden>
              <Icon
                boxSize="8"
                color={isFilled ? 'orange.400' : 'fg.subtle'}
                fill={isFilled ? 'currentColor' : 'none'}
                aria-hidden
              >
                <LuStar />
              </Icon>
              <Text as="span" textStyle="xs" color="fg.muted" aria-hidden>
                {rating}
              </Text>
            </chakra.label>
          );
        })}
      </Flex>
      {!required && value !== null && (
        <Button size="xs" variant="ghost" disabled={disabled} onClick={() => onChange(null)}>
          Clear rating
        </Button>
      )}
    </Flex>
  );
}
