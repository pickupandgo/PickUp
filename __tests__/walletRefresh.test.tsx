import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { useWallet } from '../src/hooks/useWallet';

const mockPage = jest.fn();
jest.mock('../src/services/wallet/WalletService', () => ({
  WalletService: {
    getMode: () => 'backend',
    getInstance: () => ({
      getBalance: async () => ({ balance: 480 }),
      getTransactions: mockPage,
    }),
  },
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (fn: () => void) => require('react').useEffect(fn, [fn]),
}));

test('a refresh excludes the old cursor and repeated ledger entries are shown once', async () => {
  let finish!: (value: unknown) => void;
  mockPage.mockResolvedValueOnce({ items: [{ id: 'credit' }], nextCursor: 'old' })
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ items: [{ id: 'fee' }, { id: 'credit' }, { id: 'credit' }], nextCursor: null });
  let state!: ReturnType<typeof useWallet>;
  function Screen() { state = useWallet(); return null; }
  let tree!: Renderer.ReactTestRenderer;
  await act(async () => { tree = Renderer.create(<Screen />); });
  try {
    await act(async () => { void state.refresh(); await state.loadMore(); });
    expect(mockPage).toHaveBeenCalledTimes(2);
    await act(async () => { finish({ items: [{ id: 'fee' }], nextCursor: 'fresh' }); });
    await act(async () => { await state.loadMore(); });
    expect(mockPage).toHaveBeenLastCalledWith('fresh');
    expect(state.transactions.map(item => item.id)).toEqual(['fee', 'credit']);
    expect(state.hasMore).toBe(false);
  } finally {
    await act(async () => tree.unmount());
  }
});
