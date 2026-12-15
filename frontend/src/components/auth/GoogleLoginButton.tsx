import { Button, HStack, Separator, Stack, Text } from '@chakra-ui/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { FcGoogle } from 'react-icons/fc';
import { useLocation } from 'react-router-dom';
import { queryKeys } from '../../lib/queryKeys';
import { authService } from '../../services/authService';
import { ErrorState } from '../ui/ErrorState';
import { describeGoogleError, saveOAuthRequest, type GoogleProblem } from './googleOAuth';
import { getReturnPath } from './returnPath';

/**
 * The "or" divider and the button that sends the user to Google. Renders nothing
 * unless the server offers Google sign-in, which it cannot on a plain-HTTP
 * network address.
 */
export function GoogleLoginButton() {
  const providers = useQuery({
    queryKey: queryKeys.authProviders,
    queryFn: authService.getProviders,
    staleTime: Infinity,
    retry: false,
  });
  if (!providers.data?.google) return null;
  return <GoogleButton />;
}

function GoogleButton() {
  const location = useLocation();
  const [isLoading, setIsLoading] = useState(false);
  const [problem, setProblem] = useState<GoogleProblem | null>(null);

  // The browser's back button can restore this page exactly as it was left.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setIsLoading(false);
    };
    window.addEventListener('pageshow', onPageShow);
    return () => window.removeEventListener('pageshow', onPageShow);
  }, []);

  const handleClick = async () => {
    setIsLoading(true);
    setProblem(null);
    try {
      const { authorization_url, state } = await authService.getGoogleUrl();
      saveOAuthRequest(state, getReturnPath(location.state));
      // Keeps loading until the browser has left the page.
      authService.goTo(authorization_url);
    } catch (error) {
      setProblem(describeGoogleError(error));
      setIsLoading(false);
    }
  };

  return (
    <Stack gap="4">
      <HStack>
        <Separator flex="1" />
        <Text color="fg.muted" textStyle="sm">
          or
        </Text>
        <Separator flex="1" />
      </HStack>
      {problem && <ErrorState {...problem} />}
      <Button
        variant="outline"
        size="lg"
        rounded="full"
        bg="bg.panel"
        transition="common"
        _hover={{ bg: 'bg.muted', transform: 'translateY(-1px)' }}
        _active={{ transform: 'scale(0.98)' }}
        loading={isLoading}
        loadingText="Opening Google"
        onClick={() => void handleClick()}
      >
        <FcGoogle aria-hidden /> Continue with Google
      </Button>
    </Stack>
  );
}
