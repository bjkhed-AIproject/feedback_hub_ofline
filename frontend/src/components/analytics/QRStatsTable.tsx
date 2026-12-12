import { Link as ChakraLink, Table, Text } from '@chakra-ui/react';
import { Link } from 'react-router-dom';
import type { QRStats } from '../../types';
import { EMPTY_VALUE, formatNumber, formatShare } from './analyticsDisplay';

/** The API returns at most this many. */
export const MAX_QR_ROWS = 100;

export interface QRStatsTableProps {
  stats: QRStats[];
  /** The selected form, or null for all forms. */
  formId: number | null;
}

export function QRStatsTable({ stats, formId }: QRStatsTableProps) {
  if (stats.length === 0) {
    return (
      <Text color="fg.muted">
        No QR codes yet.{' '}
        <ChakraLink asChild variant="underline" color="colorPalette.fg">
          <Link to={formId === null ? '/forms' : `/forms/${formId}?tab=qr-codes`}>
            {formId === null ? 'Open a form to create one' : 'Create one for this form'}
          </Link>
        </ChakraLink>
      </Text>
    );
  }
  return (
    <>
      <Table.ScrollArea maxH="96" tabIndex={0} role="region" aria-label="QR code numbers">
        <Table.Root size="sm" stickyHeader fontVariantNumeric="tabular-nums">
          <Table.Header>
            <Table.Row bg="bg.panel">
              <Table.ColumnHeader>QR code</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">Scans</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">Responses</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">Conversion rate</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {stats.map((row) => (
              <Table.Row key={row.qr_code_id} bg="transparent">
                <Table.Cell minW="32" overflowWrap="anywhere">
                  <Text fontWeight="medium">{row.label}</Text>
                  {formId === null && (
                    <Text textStyle="xs" color="fg.muted">
                      {row.form_title}
                    </Text>
                  )}
                </Table.Cell>
                <Table.Cell textAlign="end">{formatNumber(row.scans)}</Table.Cell>
                <Table.Cell textAlign="end">{formatNumber(row.responses)}</Table.Cell>
                <Table.Cell textAlign="end">
                  {row.conversion_rate === null ? EMPTY_VALUE : formatShare(row.conversion_rate)}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Table.ScrollArea>
      <Text mt="3" textStyle="xs" color="fg.muted">
        Conversion rate is responses per scan; a dash means no scans yet.
        {stats.length >= MAX_QR_ROWS &&
          ` Showing the ${MAX_QR_ROWS} QR codes with the most responses.`}
      </Text>
    </>
  );
}
