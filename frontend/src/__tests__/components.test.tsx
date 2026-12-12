import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AnimatedInput } from '../components/ui/AnimatedInput';
import { AnimatedList } from '../components/ui/AnimatedList';
import { ColorModeButton } from '../components/ui/ColorModeButton';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { GradientButton } from '../components/ui/GradientButton';
import { toast } from '../lib/toast';
import { renderWithProviders } from './utils';

it('AnimatedInput connects label and error to the input', async () => {
  const onChange = vi.fn();
  renderWithProviders(
    <AnimatedInput id="email" label="Email" error="Enter your email" onChange={onChange} />,
  );
  const input = screen.getByLabelText('Email');
  expect(input).toBeInvalid();
  expect(input).toHaveAttribute('id', 'email');
  expect(input).toHaveAccessibleDescription('Enter your email');
  await userEvent.type(input, 'a');
  expect(onChange).toHaveBeenCalled();
});

it('GradientButton handles clicks, submit, loading and links', async () => {
  const onClick = vi.fn();
  const ref = { current: null as HTMLButtonElement | null };
  renderWithProviders(
    <>
      <GradientButton ref={ref} onClick={onClick}>
        Save
      </GradientButton>
      <GradientButton type="submit">Send</GradientButton>
      <GradientButton loading loadingText="Saving" onClick={onClick}>
        Busy
      </GradientButton>
      <GradientButton to="/forms/new">New form</GradientButton>
    </>,
  );
  const save = screen.getByRole('button', { name: 'Save' });
  await userEvent.click(save);
  expect(onClick).toHaveBeenCalledTimes(1);
  expect(ref.current).toBe(save);
  expect(save).toHaveAttribute('type', 'button');
  expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute('type', 'submit');
  expect(screen.getByRole('button', { name: 'Saving' })).toBeDisabled();
  const link = screen.getByRole('link', { name: 'New form' });
  expect(link).toHaveAttribute('href', '/forms/new');
  expect(link).not.toHaveAttribute('type');
});

it('AnimatedList renders list items', () => {
  renderWithProviders(
    <AnimatedList columns={2}>
      {['One', 'Two'].map((text) => (
        <span key={text}>{text}</span>
      ))}
    </AnimatedList>,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(2);
});

it('ConfirmDialog confirms and cancels', async () => {
  const onConfirm = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(
    <ConfirmDialog
      isOpen
      onClose={onClose}
      onConfirm={onConfirm}
      title="Delete form?"
      description="12 responses will be lost."
      confirmLabel="Delete"
    />,
  );
  expect(await screen.findByRole('alertdialog', { name: 'Delete form?' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
  await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('switches color mode and shows toasts', async () => {
  renderWithProviders(<ColorModeButton />);
  await userEvent.click(screen.getByRole('button', { name: 'Switch to dark mode' }));
  expect(document.documentElement).toHaveClass('dark');
  toast.success('Form published');
  expect(await screen.findByText('Form published')).toBeInTheDocument();
});

it('works when the browser blocks storage', async () => {
  const blocked = () => {
    throw new DOMException('Blocked', 'SecurityError');
  };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
  const { ColorModeProvider } = await import('../context/ColorModeContext');
  const { useColorMode } = await import('../hooks/useColorMode');
  function Toggle() {
    const { colorMode, toggleColorMode } = useColorMode();
    return <button onClick={toggleColorMode}>{colorMode}</button>;
  }
  render(
    <ColorModeProvider>
      <Toggle />
    </ColorModeProvider>,
  );
  await userEvent.click(screen.getByRole('button', { name: 'light' }));
  expect(screen.getByRole('button', { name: 'dark' })).toBeInTheDocument();
});
