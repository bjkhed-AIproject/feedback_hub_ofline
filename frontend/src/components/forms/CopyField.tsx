import { Button, Flex } from '@chakra-ui/react';
import { useRef } from 'react';
import { LuCopy } from 'react-icons/lu';
import { toast } from '../../lib/toast';
import { AnimatedInput } from '../ui/AnimatedInput';

export interface CopyFieldProps {
  label: string;
  value: string;
  helperText?: string;
}

/** Read-only link with a copy button. */
export function CopyField({ label, value, helperText }: CopyFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      // Missing on plain http pages other than localhost.
      await navigator.clipboard.writeText(value);
      toast.success('Link copied');
    } catch {
      inputRef.current?.select();
      toast.info('Copy the selected link', 'Your browser did not allow copying it for you.');
    }
  };

  return (
    <Flex gap="3" align="flex-start">
      <AnimatedInput
        ref={inputRef}
        label={label}
        helperText={helperText}
        value={value}
        readOnly
        onFocus={(event) => event.target.select()}
      />
      <Button mt="6" size="lg" variant="outline" rounded="xl" onClick={() => void copy()}>
        <LuCopy aria-hidden /> Copy
      </Button>
    </Flex>
  );
}
