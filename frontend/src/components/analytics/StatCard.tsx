import { Flex, Icon, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import type { IconType } from 'react-icons';
import { GlassCard } from '../ui/GlassCard';

export interface StatCardProps {
  label: string;
  value: string;
  /** Shown smaller, right after the value. */
  unit?: string;
  helper?: ReactNode;
  icon: IconType;
}

export function StatCard({ label, value, unit, helper, icon: StatIcon }: StatCardProps) {
  return (
    <GlassCard h="full">
      <Flex justify="space-between" align="center" gap="3">
        <Text color="fg.muted" fontWeight="medium">
          {label}
        </Text>
        <Icon boxSize="5" color="colorPalette.fg" aria-hidden>
          <StatIcon />
        </Icon>
      </Flex>
      <Text textStyle="3xl" fontWeight="semibold" mt="1">
        {value}
        {unit && (
          <Text as="span" textStyle="sm" fontWeight="normal" color="fg.muted">
            {` ${unit}`}
          </Text>
        )}
      </Text>
      {helper && (
        <Text as="div" textStyle="sm" color="fg.muted">
          {helper}
        </Text>
      )}
    </GlassCard>
  );
}
