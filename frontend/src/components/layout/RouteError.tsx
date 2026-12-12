import { Button, Center } from '@chakra-ui/react';
import { LuTriangleAlert } from 'react-icons/lu';
import { EmptyState } from '../ui/EmptyState';

/** Shown when a page crashes or its code cannot be loaded, for example after a new release. */
export function RouteError() {
  return (
    <Center as="main" minH="100dvh" px="4" role="alert">
      <EmptyState
        icon={<LuTriangleAlert />}
        title="This page could not be loaded"
        description="Check your connection, then reload the page."
        action={<Button onClick={() => window.location.reload()}>Reload</Button>}
      />
    </Center>
  );
}
