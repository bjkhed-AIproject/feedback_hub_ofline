import { Box, Flex, Heading, Text, type BoxProps } from '@chakra-ui/react';
import { motion } from 'framer-motion';
import { useEffect, type ReactNode } from 'react';

export interface PageWrapperProps extends Omit<BoxProps, 'title' | 'asChild'> {
  /** Sets the browser tab title, and shows the page heading unless `hideHeading` is set. */
  title: string;
  description?: ReactNode;
  /** Buttons next to the heading. */
  actions?: ReactNode;
  /** For pages that render their own `h1`. */
  hideHeading?: boolean;
}

export function PageWrapper({
  title,
  description,
  actions,
  hideHeading = false,
  children,
  ...props
}: PageWrapperProps) {
  useEffect(() => {
    document.title = `${title} | FeedbackHub`;
  }, [title]);

  return (
    <Box {...props} asChild>
      <motion.div
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.3 }}
      >
        {!hideHeading && (
          <Flex justify="space-between" align="flex-start" wrap="wrap" gap="4" mb="6">
            <Box minW="0">
              <Heading as="h1" size={{ base: '2xl', md: '3xl' }} overflowWrap="anywhere">
                {title}
              </Heading>
              {description && (
                <Text color="fg.muted" mt="1">
                  {description}
                </Text>
              )}
            </Box>
            {actions && (
              <Flex gap="3" wrap="wrap">
                {actions}
              </Flex>
            )}
          </Flex>
        )}
        {children}
      </motion.div>
    </Box>
  );
}
