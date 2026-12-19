import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectsView } from '@/components/projects/projects-view';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, ...props }: { children: ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

const mutateAsync = jest.fn().mockResolvedValue(undefined);
const notify = jest.fn();
const can = jest.fn().mockReturnValue(true);

jest.mock('@/hooks/use-auth', () => ({
  useAuth: () => ({ can, user: { id: 'user-1' } }),
}));

jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ notify }),
}));

jest.mock('@/hooks/use-search', () => ({
  useGlobalSearch: () => ({ data: undefined, isError: false, isPending: false }),
}));

jest.mock('@/hooks/use-projects', () => ({
  useProjects: () => ({
    data: {
      items: [
        {
          id: '4bc92b78-d39c-48a9-858f-d89aae422722',
          name: 'Apollo',
          description: 'Phase 2 work',
          status: 'active',
          ownerId: 'user-1',
          viewerRole: 'owner',
          createdAt: '2026-11-27T00:00:00.000Z',
          updatedAt: '2026-11-27T00:00:00.000Z',
        },
      ],
      meta: { total: 1, page: 1, pageSize: 20 },
    },
    isPending: false,
    isError: false,
    error: null,
    refetch: jest.fn(),
    isFetching: false,
  }),
  useCreateProject: () => ({ mutateAsync, isPending: false }),
  useUpdateProject: () => ({ mutateAsync, isPending: false }),
  useDeleteProject: () => ({ mutateAsync, isPending: false }),
}));

describe('ProjectsView', () => {
  it('renders the member project list and opens a prefilled edit dialog', async () => {
    const user = userEvent.setup();
    render(<ProjectsView />);

    expect(screen.getByRole('heading', { name: 'Projects' })).toBeVisible();
    expect(screen.getByRole('table', { name: 'Projects' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Apollo');
    expect(within(dialog).getByLabelText('Description')).toHaveValue('Phase 2 work');
  });

  it('blocks an empty project name before calling the API', async () => {
    const user = userEvent.setup();
    mutateAsync.mockClear();
    render(<ProjectsView />);

    await user.click(screen.getByRole('button', { name: 'Create project' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Create project' }));

    expect(screen.getByText('Project name is required')).toBeVisible();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('submits project edits through the update mutation', async () => {
    const user = userEvent.setup();
    mutateAsync.mockClear().mockResolvedValue(undefined);
    render(<ProjectsView />);

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    const name = within(dialog).getByLabelText(/^Name/);
    fireEvent.change(name, { target: { value: 'Apollo Next' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(mutateAsync).toHaveBeenCalledWith({
      name: 'Apollo Next',
      description: 'Phase 2 work',
    });
    expect(notify).toHaveBeenCalledWith({ title: 'Project updated', variant: 'success' });
  });
});
