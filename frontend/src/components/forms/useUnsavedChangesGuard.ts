import { useCallback, useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';

/**
 * Stops links and the Back button while there are unsaved changes, and lets the browser warn
 * before the tab is closed or reloaded. Needs a data router, such as createBrowserRouter.
 */
export const useUnsavedChangesGuard = (hasChanges: boolean) => {
  const isAllowed = useRef(false);

  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }) =>
        hasChanges && !isAllowed.current && currentLocation.pathname !== nextLocation.pathname,
      [hasChanges],
    ),
  );

  useEffect(() => {
    if (!hasChanges) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!isAllowed.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasChanges]);

  /** Call after saving, right before going to another page. */
  const allowLeaving = useCallback(() => {
    isAllowed.current = true;
  }, []);

  return {
    allowLeaving,
    isBlocked: blocker.state === 'blocked',
    leave: () => blocker.proceed?.(),
    stay: () => blocker.reset?.(),
  };
};
