import type { ReactElement } from 'react';
import { render } from '@testing-library/react';
import { AppProviders } from '@/providers/app-providers';

export function renderWithProviders(ui: ReactElement) {
  return render(<AppProviders>{ui}</AppProviders>);
}
