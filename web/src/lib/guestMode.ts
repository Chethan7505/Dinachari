import type { AuthUser } from "./api";

const GUEST_STORAGE_KEY = "dinachari_guest_mode";

export const GUEST_AUTH_USER: AuthUser = {
  id: "guest-preview",
  email: "Sign in with Google to save logs",
  name: "Guest",
  avatarUrl: null,
};

export function isGuestMode(): boolean {
  try {
    return window.sessionStorage.getItem(GUEST_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function enterGuestMode(): void {
  try {
    window.sessionStorage.setItem(GUEST_STORAGE_KEY, "1");
  } catch {
    // Ignore storage restriction
  }
}

export function exitGuestMode(): void {
  try {
    window.sessionStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore storage restriction
  }
}
