import { create } from 'zustand';

const SIDEBAR_STORAGE_KEY = 'vv-sidebar-collapsed';

function readInitialSidebarCollapsed(): boolean {
  try {
    return typeof window !== 'undefined' && localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

interface SidebarStoreState {
  collapsed: boolean;
  setCollapsed: (next: boolean) => void;
  toggleCollapsed: () => void;
}

export const useSidebarStore = create<SidebarStoreState>((set, get) => ({
  collapsed: readInitialSidebarCollapsed(),
  setCollapsed: (next) => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
    } catch {
      /* ignore storage unavailable */
    }
    set({ collapsed: next });
  },
  toggleCollapsed: () => {
    get().setCollapsed(!get().collapsed);
  },
}));
