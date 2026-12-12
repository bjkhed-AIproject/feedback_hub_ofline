import { Button, Spinner, type ButtonProps } from '@chakra-ui/react';
import { motion } from 'framer-motion';
import type { Ref } from 'react';
import { Link } from 'react-router-dom';

const MotionLink = motion.create(Link);

export interface GradientButtonProps
  extends Omit<ButtonProps, 'asChild' | 'spinner' | 'spinnerPlacement'> {
  /** Render a link to this route that looks like the button. */
  to?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** Primary button. `type` defaults to "button", so pass `type="submit"` in forms. */
export function GradientButton({
  to,
  loading = false,
  loadingText,
  disabled,
  children,
  ...props
}: GradientButtonProps) {
  const inactive = loading || disabled;
  const hover = inactive ? undefined : { scale: 1.02, y: -1 };
  const tap = inactive ? undefined : { scale: 0.98 };
  const content = loading ? (
    <>
      <Spinner size="sm" aria-hidden />
      {loadingText ?? children}
    </>
  ) : (
    children
  );

  return (
    <Button
      rounded="full"
      px="6"
      fontWeight="semibold"
      color="white"
      bgGradient="to-r"
      gradientFrom="gradient.from"
      gradientTo="gradient.to"
      // Framer Motion animates transform, so CSS must not.
      transitionProperty="box-shadow, filter"
      _hover={inactive ? undefined : { boxShadow: 'md', filter: 'brightness(1.08)' }}
      {...props}
      {...(to === undefined
        ? { disabled: inactive, 'aria-busy': loading || undefined }
        : { type: undefined })}
      asChild
    >
      {to === undefined ? (
        <motion.button whileHover={hover} whileTap={tap}>
          {content}
        </motion.button>
      ) : (
        <MotionLink to={to} whileHover={hover} whileTap={tap}>
          {content}
        </MotionLink>
      )}
    </Button>
  );
}
