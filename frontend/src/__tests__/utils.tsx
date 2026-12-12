import { ChakraProvider } from '@chakra-ui/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster } from '../components/ui/Toaster';
import { AuthProvider } from '../context/AuthContext';
import { ColorModeProvider } from '../context/ColorModeContext';
import { system } from '../theme';

interface Options {
  /** Current URL. Default "/". */
  route?: string;
  /** Route pattern, needed for `useParams`, such as "/forms/:id". Default "*". */
  path?: string;
}

/** Render a page or component with every provider the app has. */
export const renderWithProviders = (
  ui: ReactNode,
  { route = '/', path = '*' }: Options = {},
): RenderResult => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter([{ path, element: <AuthProvider>{ui}</AuthProvider> }], {
    initialEntries: [route],
  });
  return render(
    <ChakraProvider value={system}>
      <ColorModeProvider>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
          <Toaster />
        </QueryClientProvider>
      </ColorModeProvider>
    </ChakraProvider>,
  );
};
