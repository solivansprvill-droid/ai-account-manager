import { create } from 'zustand';
import type { TopRightAdState } from '../types/topRightAd';
import { forceRefreshTopRightAdState, getTopRightAdState } from '../services/topRightAdService';

const EMPTY_STATE: TopRightAdState = {
  ad: null,
  ads: [],
};

interface TopRightAdStoreState {
  state: TopRightAdState;
  loading: boolean;
  initialized: boolean;
  fetchState: () => Promise<TopRightAdState>;
  forceRefreshState: () => Promise<TopRightAdState>;
}

function normalizeTopRightAdState(state: TopRightAdState): TopRightAdState {
  return {
    ad: state.ad ?? state.ads?.[0] ?? null,
    ads: Array.isArray(state.ads) ? state.ads : [],
  };
}

export const useTopRightAdStore = create<TopRightAdStoreState>((set, get) => {
  let latestRead = 0;
  const refresh = async (force: boolean) => {
    const request = ++latestRead;
    set({ loading: true });
    try {
      const result = await (force ? forceRefreshTopRightAdState() : getTopRightAdState());
      if (request !== latestRead) return get().state;
      const state = normalizeTopRightAdState(result);
      set({ state, loading: false, initialized: true });
      return state;
    } catch (error) {
      if (request !== latestRead) return get().state;
      console.error('加载右上角广告位失败:', error);
      set({ loading: false, initialized: true });
      return get().state;
    }
  };

  return {
    state: EMPTY_STATE,
    loading: false,
    initialized: false,
    fetchState: () => refresh(false),
    forceRefreshState: () => refresh(true),
  };
});
