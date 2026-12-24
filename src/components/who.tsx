"use client";

import { createContext, useContext } from "react";

/**
 * The session hint the server read from the request ("c", "p", "a" letters, or "" when unknown), so the first paint
 * can already leave room for a signed-in person's menu instead of showing "Log in" for a moment. Only a hint: what is
 * shown after that comes from the real session.
 */
const WhoCtx = createContext("");

export function WhoProvider({ who, children }: { who: string; children: React.ReactNode }) {
  return <WhoCtx.Provider value={who}>{children}</WhoCtx.Provider>;
}

export const useWho = () => useContext(WhoCtx);
