"use client";
import { create } from "zustand";
import type { UserPublic } from "@routeshare/shared";

interface AppState {
  user: UserPublic | null;
  token: string | null;
  darkMode: boolean;
  authOpen: boolean;
  toast: string | null;
  setAuth: (user: UserPublic | null, token: string | null) => void;
  setDarkMode: (dark: boolean) => void;
  setAuthOpen: (open: boolean) => void;
  showToast: (msg: string | null) => void;
  logout: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  user: null,
  token: null,
  darkMode: false,
  authOpen: false,
  toast: null,
  setAuth: (user, token) => {
    if (typeof window !== "undefined") {
      if (token) localStorage.setItem("rs_jwt", token);
      else localStorage.removeItem("rs_jwt");
    }
    set({ user, token });
  },
  setDarkMode: (darkMode) => {
    if (typeof window !== "undefined") {
      document.documentElement.classList.toggle("dark", darkMode);
      localStorage.setItem("rs_night_mode", darkMode ? "1" : "0");
    }
    set({ darkMode });
  },
  setAuthOpen: (authOpen) => set({ authOpen }),
  showToast: (toast) => {
    set({ toast });
    if (toast) {
      setTimeout(() => set({ toast: null }), 4500);
    }
  },
  logout: () => {
    if (typeof window !== "undefined") localStorage.removeItem("rs_jwt");
    set({ user: null, token: null });
  },
}));
