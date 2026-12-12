import { SimpleGrid, type SimpleGridProps } from '@chakra-ui/react';
import { motion } from 'framer-motion';
import { Children, isValidElement, type ReactNode } from 'react';

const STAGGER_SECONDS = 0.06;
const MAX_DELAY_SECONDS = 0.4;

export interface AnimatedListProps extends Omit<SimpleGridProps, 'children' | 'asChild'> {
  /** Give each child a stable `key`. */
  children: ReactNode;
}

/** A `<ul>` whose items appear one after another. Set `columns` to get a grid. */
export function AnimatedList({ children, ...props }: AnimatedListProps) {
  return (
    <SimpleGrid as="ul" role="list" listStyleType="none" gap="4" {...props}>
      {Children.toArray(children).map((child, index) => (
        <motion.li
          key={isValidElement(child) ? child.key : index}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.25,
            delay: Math.min(index * STAGGER_SECONDS, MAX_DELAY_SECONDS),
          }}
        >
          {child}
        </motion.li>
      ))}
    </SimpleGrid>
  );
}
