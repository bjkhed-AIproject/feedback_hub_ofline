import {
  Box,
  Button,
  CloseButton,
  Drawer,
  Flex,
  HStack,
  Icon,
  IconButton,
  Link as ChakraLink,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Suspense, useState } from 'react';
import type { IconType } from 'react-icons';
import {
  LuClipboardList,
  LuLayoutDashboard,
  LuLogOut,
  LuMenu,
  LuSettings,
  LuUser,
} from 'react-icons/lu';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ColorModeButton } from '../ui/ColorModeButton';
import { LoadingState } from '../ui/LoadingState';
import { Logo } from './Logo';

interface NavItem {
  to: string;
  label: string;
  icon: IconType;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LuLayoutDashboard },
  { to: '/forms', label: 'Forms', icon: LuClipboardList },
  { to: '/settings', label: 'Settings', icon: LuSettings },
  { to: '/profile', label: 'Profile', icon: LuUser },
];

const SIDEBAR_WIDTH = '60';

interface NavigationProps {
  onNavigate?: () => void;
}

/** Links, the current user and log out. Used by the sidebar and the mobile drawer. */
function Navigation({ onNavigate }: NavigationProps) {
  const { user, logout } = useAuth();
  return (
    <Flex direction="column" flex="1" gap="6" minW="0">
      <Stack as="nav" aria-label="Main" gap="1" flex="1">
        {NAV_ITEMS.map(({ to, label, icon: ItemIcon }) => (
          <ChakraLink
            key={to}
            asChild
            px="3"
            py="2.5"
            gap="3"
            rounded="lg"
            fontWeight="medium"
            color="fg.muted"
            textDecoration="none"
            transition="common"
            _hover={{ bg: 'bg.muted', color: 'fg', transform: 'translateX(2px)' }}
            _active={{ transform: 'scale(0.98)' }}
            _currentPage={{ bg: 'colorPalette.muted', color: 'colorPalette.fg' }}
          >
            <NavLink to={to} onClick={onNavigate}>
              <Icon boxSize="5" aria-hidden>
                <ItemIcon />
              </Icon>
              {label}
            </NavLink>
          </ChakraLink>
        ))}
      </Stack>
      <Stack gap="2" borderTopWidth="1px" pt="4">
        {user && (
          <Box px="3" minW="0">
            {user.full_name && (
              <Text fontWeight="medium" truncate>
                {user.full_name}
              </Text>
            )}
            <Text textStyle="sm" color="fg.muted" truncate>
              {user.email}
            </Text>
          </Box>
        )}
        <Button
          variant="ghost"
          justifyContent="flex-start"
          px="3"
          color="fg.muted"
          onClick={() => void logout()}
        >
          <LuLogOut aria-hidden /> Log out
        </Button>
      </Stack>
    </Flex>
  );
}

/** Frame around all logged-in pages: sidebar on desktop, top bar with a drawer on mobile. */
export function AppLayout() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <Box minH="100dvh">
      <ChakraLink
        href="#main"
        position="fixed"
        top="2"
        left="2"
        zIndex="skipNav"
        px="4"
        py="2"
        bg="bg.panel"
        rounded="md"
        transform="translateY(-200%)"
        _focus={{ transform: 'none' }}
      >
        Skip to content
      </ChakraLink>

      <Flex
        as="aside"
        hideBelow="md"
        direction="column"
        position="fixed"
        insetY="0"
        left="0"
        w={SIDEBAR_WIDTH}
        p="4"
        gap="8"
        bg="bg.panel"
        borderRightWidth="1px"
        overflowY="auto"
      >
        <HStack justify="space-between" pt="1">
          <Link to="/dashboard" aria-label="FeedbackHub home">
            <Logo />
          </Link>
          <ColorModeButton />
        </HStack>
        <Navigation />
      </Flex>

      <Flex
        as="header"
        hideFrom="md"
        position="sticky"
        top="0"
        zIndex="sticky"
        align="center"
        justify="space-between"
        px="4"
        py="3"
        bg="bg.panel"
        borderBottomWidth="1px"
      >
        <Link to="/dashboard" aria-label="FeedbackHub home">
          <Logo />
        </Link>
        <HStack gap="1">
          <ColorModeButton />
          <Drawer.Root
            placement="end"
            size="xs"
            open={isMenuOpen}
            onOpenChange={({ open }) => setIsMenuOpen(open)}
          >
            <Drawer.Trigger asChild>
              <IconButton variant="ghost" size="sm" aria-label="Open menu">
                <LuMenu />
              </IconButton>
            </Drawer.Trigger>
            <Portal>
              <Drawer.Backdrop />
              <Drawer.Positioner>
                <Drawer.Content>
                  <Drawer.Header>
                    <Drawer.Title>Menu</Drawer.Title>
                  </Drawer.Header>
                  <Drawer.Body display="flex" pb="6">
                    <Navigation onNavigate={() => setIsMenuOpen(false)} />
                  </Drawer.Body>
                  <Drawer.CloseTrigger asChild>
                    <CloseButton size="sm" aria-label="Close menu" />
                  </Drawer.CloseTrigger>
                </Drawer.Content>
              </Drawer.Positioner>
            </Portal>
          </Drawer.Root>
        </HStack>
      </Flex>

      <Box
        as="main"
        id="main"
        tabIndex={-1}
        outline="none"
        ml={{ md: SIDEBAR_WIDTH }}
        px={{ base: '4', md: '8' }}
        py={{ base: '6', md: '8' }}
      >
        <Box maxW="6xl" mx="auto">
          <Suspense fallback={<LoadingState />}>
            <Outlet />
          </Suspense>
        </Box>
      </Box>
    </Box>
  );
}
