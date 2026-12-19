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

export const useTopRightAdStore = create<TopRightAdStoreState>((set, get) => ({
  state: EMPTY_STATE,
  loading: false,
  initialized: false,

  fetchState: async () => {
    set({ loading: true });
    try {
      const nextState = normalizeTopRightAdState(await getTopRightAdState());
      set({ state: nextState, loading: false, initialized: true });
      return nextState;
    } catch (error) {
      console.error('加载右上角广告位失败:', error);
      const currentState = get().state;
      set({ state: currentState, loading: false, initialized: true });
      return currentState;
    }
  },

  forceRefreshState: async () => {
    set({ loading: true });
    try {
      const nextState = normalizeTopRightAdState(await forceRefreshTopRightAdState());
      set({ state: nextState, loading: false, initialized: true });
      return nextState;
    } catch (error) {
      console.error('强制刷新右上角广告位失败:', error);
      const currentState = get().state;
      set({ state: currentState, loading: false, initialized: true });
      return currentState;
    }
  },
}));
