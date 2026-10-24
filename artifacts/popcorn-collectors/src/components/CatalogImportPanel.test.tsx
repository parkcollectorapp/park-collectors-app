import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CatalogImportPanel } from './CatalogImportPanel';

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(), refetch: vi.fn().mockResolvedValue({}), invalidate: vi.fn(),
  catalog: { data: [{ releases: [{ id: 'old', name: 'Fixture known design' }] }], isError: false, isFetching: false },
}));
vi.mock('@workspace/api-client-react', () => ({
  useImportCatalog: () => ({ mutate: mocks.mutate, isPending: false }),
  useGetAdminDesigns: () => ({ ...mocks.catalog, refetch: mocks.refetch }),
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
const newBucket = {
  id: 'fixture-new', name: 'Fixture new design', year: 2999, releaseDate: '2999-01-01',
  destination: 'Fixture destination', park: 'Fixture park',
};
async function upload(body: unknown) {
  const file = new File([], 'fixture.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: async () => JSON.stringify(body) });
  fireEvent.change(screen.getByLabelText('Choose catalog JSON file'), { target: { files: [file] } });
  await screen.findByRole('heading', { name: 'Review fixture.json' });
  await waitFor(() => expect(screen.queryByText('Reading file…')).toBeNull());
}
describe('catalog import email safety review', () => {
  beforeEach(() => {
    cleanup(); vi.clearAllMocks(); mocks.catalog.isError = false;
  });
  it('stages files without importing and ignores uploaded confirmation flags', async () => {
    render(<CatalogImportPanel />);
    await upload({ buckets: [newBucket], confirmedNewDesignReleaseIds: [newBucket.id] });
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Import without email alerts' }));
    expect(mocks.mutate.mock.calls[0][0].data).toEqual({
      buckets: [newBucket], confirmedNewDesignReleaseIds: [],
    });
  });
  it('only sends IDs the owner actually checked; known repeats have no confirmation box', async () => {
    render(<CatalogImportPanel />);
    const differentName = { ...newBucket, id: 'fixture-renamed', name: 'Fixture renamed re-release' };
    await upload([newBucket, differentName, { ...newBucket, id: 'old' },
      { ...newBucket, id: 'same-name', name: 'Fixture known design' }]);
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    fireEvent.click(screen.getByLabelText(/I confirm Fixture new design/));
    fireEvent.click(screen.getByRole('button', { name: 'Import and request confirmed new-design alerts' }));
    expect(mocks.mutate.mock.calls[0][0].data.confirmedNewDesignReleaseIds).toEqual(['fixture-new']);
  });
  it('canceling does not import; reopening starts with no confirmations', async () => {
    render(<CatalogImportPanel />);
    await upload([newBucket]);
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel import' }));
    expect(mocks.mutate).not.toHaveBeenCalled();
    await upload([newBucket]);
    expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });
  it('catalog check failures allow only a silent import', async () => {
    mocks.catalog.isError = true;
    render(<CatalogImportPanel />);
    await upload([newBucket]);
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Import without email alerts' }));
    expect(mocks.mutate.mock.calls[0][0].data.confirmedNewDesignReleaseIds).toEqual([]);
  });
});
