import { Center, HStack, Text } from '@chakra-ui/react';
import { LuMessageSquareHeart } from 'react-icons/lu';

export function Logo() {
  return (
    <HStack gap="2.5">
      <Center
        boxSize="8"
        rounded="lg"
        color="white"
        bgGradient="to-br"
        gradientFrom="gradient.from"
        gradientTo="gradient.to"
        aria-hidden
      >
        <LuMessageSquareHeart />
      </Center>
      <Text fontWeight="bold" textStyle="lg" letterSpacing="tight">
        FeedbackHub
      </Text>
    </HStack>
  );
}
