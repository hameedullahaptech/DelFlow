import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppProviders } from '@/providers/app-providers';
import { useToast } from '@/hooks/use-toast';

function ProviderProbe() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { data } = useQuery({ queryKey: ['probe'], queryFn: async () => 'query-ready' });

  return (
    <div>
      <span>{queryClient ? 'query-client-ready' : 'missing-client'}</span>
      <span>{data}</span>
      <button type="button" onClick={() => notify({ title: 'Provider works', variant: 'info' })}>
        Notify
      </button>
    </div>
  );
}

describe('AppProviders', () => {
  it('provides TanStack Query and global toast context to children', async () => {
    const user = userEvent.setup();
    render(
      <AppProviders>
        <ProviderProbe />
      </AppProviders>,
    );

    expect(screen.getByText('query-client-ready')).toBeInTheDocument();
    expect(await screen.findByText('query-ready')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Notify' }));
    expect(await screen.findByText('Provider works')).toBeInTheDocument();
  });
});
