import { Badge, type BadgeProps } from '@chakra-ui/react';
import type { IconType } from 'react-icons';
import { LuCircleCheck, LuCircleSlash, LuPencilLine } from 'react-icons/lu';
import type { FormStatus } from '../../types';
import { STATUS_LABELS } from './formDisplay';

export interface StatusBadgeProps extends Omit<BadgeProps, 'children'> {
  status: FormStatus;
}

const STYLES: Record<FormStatus, { colorPalette: string; icon: IconType }> = {
  draft: { colorPalette: 'gray', icon: LuPencilLine },
  published: { colorPalette: 'green', icon: LuCircleCheck },
  closed: { colorPalette: 'orange', icon: LuCircleSlash },
};

export function StatusBadge({ status, ...props }: StatusBadgeProps) {
  const { colorPalette, icon: StatusIcon } = STYLES[status];
  return (
    <Badge colorPalette={colorPalette} rounded="full" px="2.5" {...props}>
      <StatusIcon aria-hidden />
      {STATUS_LABELS[status]}
    </Badge>
  );
}
