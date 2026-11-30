import { act, render, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { DataProgress } from './progress-bar';

const progress = vi.hoisted(() => ({
  start: vi.fn<(position?: number, delay?: number, keepOpen?: boolean) => void>(),
  stop: vi.fn<() => void>(),
}));
vi.mock('@bprogress/next', () => ({ useProgress: () => progress }));
vi.mock('@bprogress/next/app', () => ({ ProgressProvider: () => null }));

function Loads({ release }: { release: Promise<void> }) {
  useQuery({ queryKey: ['slow'], queryFn: () => release.then(() => 'done') });
  return null;
}

describe('DataProgress', () => {
  beforeEach(() => {
    progress.start.mockClear();
    progress.stop.mockClear();
  });

  it('starts the bar while a query loads and stops it when the data arrives', async () => {
    let finish!: () => void;
    const release = new Promise<void>((resolve) => {
      finish = resolve;
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DataProgress />
        <Loads release={release} />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(progress.start).toHaveBeenCalledWith(0, 150, true));
    expect(progress.stop).not.toHaveBeenCalled();

    await act(async () => {
      finish();
      await release;
    });
    await waitFor(() => expect(progress.stop).toHaveBeenCalled());
  });

  it('stays hidden when nothing is loading', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <DataProgress />
      </QueryClientProvider>,
    );
    expect(progress.start).not.toHaveBeenCalled();
  });
});
