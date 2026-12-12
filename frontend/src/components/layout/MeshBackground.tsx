import { Box } from '@chakra-ui/react';

const blob = {
  position: 'absolute',
  rounded: 'full',
  filter: 'blur(80px)',
  opacity: { _light: 0.45, _dark: 0.35 },
} as const;

/** Soft colored backdrop for login, registration and the public form. Render it once per page. */
export function MeshBackground() {
  return (
    <Box
      position="fixed"
      inset="0"
      zIndex="-1"
      overflow="hidden"
      pointerEvents="none"
      aria-hidden
      data-testid="mesh-background"
    >
      {/* The wrapper pulses, so the animation does not override the blobs' own opacity. */}
      <Box position="absolute" inset="0" animation="pulse" animationDuration="8s">
        <Box {...blob} bg="mesh.one" top="-10%" left="-5%" boxSize={{ base: '72', md: '30rem' }} />
        <Box {...blob} bg="mesh.two" bottom="-15%" right="-5%" boxSize={{ base: '72', md: '28rem' }} />
      </Box>
      <Box {...blob} bg="mesh.three" top="35%" right="20%" boxSize={{ base: '56', md: '24rem' }} />
    </Box>
  );
}
