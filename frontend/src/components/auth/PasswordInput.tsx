import { Box, Button } from '@chakra-ui/react';
import { useState } from 'react';
import { AnimatedInput, type AnimatedInputProps } from '../ui/AnimatedInput';

/** Password field with a button to show what was typed. */
export function PasswordInput(props: Omit<AnimatedInputProps, 'type'>) {
  const [isVisible, setIsVisible] = useState(false);
  return (
    <Box position="relative">
      <AnimatedInput {...props} type={isVisible ? 'text' : 'password'} />
      <Button
        variant="plain"
        size="xs"
        position="absolute"
        top="-1"
        right="0"
        color="colorPalette.fg"
        aria-label={isVisible ? 'Hide password' : 'Show password'}
        onClick={() => setIsVisible(!isVisible)}
      >
        {isVisible ? 'Hide' : 'Show'}
      </Button>
    </Box>
  );
}
