import assert from 'node:assert/strict';
import test from 'node:test';
import { deferred, loadHookModule } from '../../tests/helpers/reactHookHarness';
import { accountMatchesTagFilters } from '../utils/accountFilters';
import type { Account } from '../types/account';
import type { useAccountStore } from './useAccountStore';

// Only the service boundary and cross-window notifications are replaced.
// No provider, filesystem, native login or existing account is involved.
function fixture() {
  const make = (id: string): Account => ({
    id, email: id + '@example.invalid', created_at: 0, last_used: 0,
    token: { access_token: '', refresh_token: '', token_type: 'Bearer', expires_in: 0, expiry_timestamp: 0 },
  });
  const first = make('first');
  const second = make('second');
  let rows = [first];
  let selected: Account | null = first;
  const remove = (ids: string[]) => {
    rows = rows.filter(row => !ids.includes(row.id));
    if (selected && ids.includes(selected.id)) selected = null;
  };
  const service = {
    listAccounts: async () => rows,
    getCurrentAccount: async (target: string) => target === 'antigravity' ? selected : null,
    addAccount: async () => { rows = [...rows, second]; return second; },
    updateAccountTags: async (id: string, tags: string[]) => {
      rows = rows.map(row => row.id === id ? { ...row, tags } : row);
      return rows.find(row => row.id === id)!;
    },
    reorderAccounts: async (ids: string[]) => { rows = ids.map(id => rows.find(row => row.id === id)!); },
    setCurrentAccount: async (id: string) => { selected = rows.find(row => row.id === id)!; },
    deleteAccount: async (id: string) => remove([id]),
    deleteAccounts: async (ids: string[]) => remove(ids),
  };
  const storage = new Map<string, string>();
  const { exports } = loadHookModule(new URL('./useAccountStore.ts', import.meta.url), {
    '../services/accountService': service,
    '../utils/accountSyncEvents': { emitAccountsChanged: async () => {}, emitCurrentAccountChanged: async () => {} },
  }, {
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) },
    // Make reads deterministically fall in the same debounce window.
    Date: { now: () => 1000 }, setTimeout: () => 0,
  });
  const store: typeof useAccountStore = exports.useAccountStore;
  return { store, first, second, service, storage };
}

test('rapid add, tag, filter, reorder, select and delete reflect committed accounts', async () => {
  const { store, first, second, storage } = fixture();
  const read = store.getState;
  await read().fetchAccounts();
  await read().fetchCurrentAccount('antigravity');
  await read().addAccount(second.email, '');
  assert.equal(read().accounts.length, 2);
  await read().updateAccountTags(second.id, [' Demo ']);
  assert.deepEqual(read().accounts.filter(a => accountMatchesTagFilters(a, new Set(['demo']))).map(a => a.id), [second.id]);
  await read().reorderAccounts([second.id, first.id]);
  assert.equal(read().accounts[0].id, second.id);
  await read().setCurrentAccount(second.id, 'antigravity');
  assert.equal(read().currentAccountsByTarget.antigravity?.id, second.id);
  await read().deleteAccount(second.id);
  assert.equal(read().accounts.length, 1);
  assert.equal(read().currentAccountsByTarget.antigravity, null);
  await read().deleteAccounts([first.id]);
  assert.equal(read().accounts.length, 0);
  const cached = JSON.parse(storage.get('agtools.accounts.store.v1')!);
  assert.deepEqual(cached.state.accounts, []);
  assert.equal(cached.state.currentAccountsByTarget.antigravity, null);
});

test('a pre-delete read that finishes late cannot restore deleted accounts', async () => {
  const { store, service, first } = fixture();
  const pending = deferred<Account[]>();
  const list = service.listAccounts;
  service.listAccounts = () => pending.promise;
  const reading = store.getState().fetchAccounts();
  service.listAccounts = list;
  const deleting = store.getState().deleteAccount(first.id);
  pending.resolve([first]);
  await Promise.all([deleting, reading]);
  assert.equal(store.getState().accounts.length, 0);
  assert.equal(store.getState().loading, false);
});
