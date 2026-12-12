import { Box, type BoxProps } from '@chakra-ui/react';
import { motion } from 'framer-motion';

export interface GlassCardProps extends Omit<BoxProps, 'asChild'> {
  /** Lift on hover. Turn off for large cards that hold a form. Default true. */
  hoverable?: boolean;
}

export function GlassCard({ hoverable = true, children, ...props }: GlassCardProps) {
  return (
    <Box
      p={{ base: '5', md: '6' }}
      rounded="2xl"
      bg="glass.bg"
      borderWidth="1px"
      borderColor="glass.border"
      backdropFilter="blur(16px)"
      boxShadow="sm"
      transitionProperty="box-shadow, border-color"
      transitionDuration="moderate"
      _hover={hoverable ? { boxShadow: 'lg', borderColor: 'colorPalette.emphasized' } : undefined}
      {...props}
      asChild
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={hoverable ? { y: -4 } : undefined}
        transition={{ duration: 0.25 }}
      >
        {children}
      </motion.div>
    </Box>
  );
}
