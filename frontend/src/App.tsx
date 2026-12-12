import { ChakraProvider } from '@chakra-ui/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { lazy, Suspense, useState } from 'react';
import {
  createBrowserRouter,
  createRoutesFromElements,
  Navigate,
  Outlet,
  Route,
  RouterProvider,
} from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { RouteError } from './components/layout/RouteError';
import { LoadingState } from './components/ui/LoadingState';
import { Toaster } from './components/ui/Toaster';
import { AuthProvider } from './context/AuthContext';
import { ColorModeProvider } from './context/ColorModeContext';
import { createQueryClient } from './lib/queryClient';
import { system } from './theme';

// Every page is its own chunk, so a customer opening /f/:publicId downloads no dashboard code.
const AppLayout = lazy(() =>
  import('./components/layout/AppLayout').then((module) => ({ default: module.AppLayout })),
);
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const GoogleCallbackPage = lazy(() => import('./pages/GoogleCallbackPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const FormsPage = lazy(() => import('./pages/FormsPage'));
const FormBuilderPage = lazy(() => import('./pages/FormBuilderPage'));
const FormDetailPage = lazy(() => import('./pages/FormDetailPage'));
const PublicFormPage = lazy(() => import('./pages/PublicFormPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

function Root() {
  return (
    <Suspense fallback={<LoadingState minH="100dvh" />}>
      <Outlet />
    </Suspense>
  );
}

function WithAuth() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  );
}

const routes = createRoutesFromElements(
  <Route element={<Root />} errorElement={<RouteError />}>
    <Route path="/" element={<Navigate to="/dashboard" replace />} />

    {/* Outside AuthProvider: customers have no account and must never reach /login. */}
    <Route path="/f/:publicId" element={<PublicFormPage />} />

    <Route element={<WithAuth />}>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/auth/callback" element={<GoogleCallbackPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/forms" element={<FormsPage />} />
          <Route path="/forms/new" element={<FormBuilderPage key="new" />} />
          <Route path="/forms/:id" element={<FormDetailPage />} />
          <Route path="/forms/:id/edit" element={<FormBuilderPage key="edit" />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
      </Route>
    </Route>

    <Route path="*" element={<NotFoundPage />} />
  </Route>,
);

export default function App() {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(() => createBrowserRouter(routes));

  return (
    <ChakraProvider value={system}>
      <ColorModeProvider>
        <MotionConfig reducedMotion="user">
          <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
            <Toaster />
          </QueryClientProvider>
        </MotionConfig>
      </ColorModeProvider>
    </ChakraProvider>
  );
}
