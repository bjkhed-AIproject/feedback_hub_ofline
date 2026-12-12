import { Box, Flex, Heading, HStack, Link as ChakraLink, Text } from '@chakra-ui/react';
import { LuCalendar, LuMessageSquare } from 'react-icons/lu';
import { Link } from 'react-router-dom';
import type { FormListItem } from '../../types';
import { GlassCard } from '../ui/GlassCard';
import { FormActions } from './FormActions';
import { formatDate, formatResponseCount } from './formDisplay';
import { StatusBadge } from './StatusBadge';

export interface FormCardProps {
  form: FormListItem;
}

export function FormCard({ form }: FormCardProps) {
  return (
    <GlassCard h="full">
      <Flex direction="column" gap="4" h="full">
        <Box flex="1">
          <StatusBadge status={form.status} mb="3" />
          <Heading as="h2" size="lg" overflowWrap="anywhere" lineClamp="3">
            <ChakraLink asChild>
              <Link to={`/forms/${form.id}`}>{form.title}</Link>
            </ChakraLink>
          </Heading>
        </Box>
        <Flex gap="4" wrap="wrap" color="fg.muted" textStyle="sm">
          <HStack gap="1.5">
            <LuMessageSquare aria-hidden />
            <Text>{formatResponseCount(form.response_count)}</Text>
          </HStack>
          <HStack gap="1.5">
            <LuCalendar aria-hidden />
            <Text>Created {formatDate(form.created_at)}</Text>
          </HStack>
        </Flex>
        <FormActions form={form} />
      </Flex>
    </GlassCard>
  );
}
