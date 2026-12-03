// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { AuthProvider, useAuth } from "./AuthContext.jsx";

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;
const jsonResponse = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("VITE_BACKEND_URL", "");
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("AuthContext same-origin API contract", () => {
  it("posts login JSON to the relative API route and stores only the access token", async () => {
    const user = { id: "user-1", email: "local@example.test" };
    fetch.mockResolvedValueOnce(jsonResponse({ accessToken: "access-token", user }));
    const { result } = renderHook(() => useAuth(), { wrapper });

    await act(async () => {
      await result.current.login({ email: user.email, password: "Local-Password-1" });
    });

    expect(fetch).toHaveBeenCalledWith("/api/auth/login", expect.objectContaining({
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password: "Local-Password-1" }),
    }));
    expect(localStorage.getItem("accessToken")).toBe("access-token");
    expect(localStorage.getItem("refreshToken")).toBeNull();
  });

  it("refreshes after 401 and retries the protected request with the new access token", async () => {
    fetch
      .mockResolvedValueOnce(jsonResponse({ message: "expired" }, 401))
      .mockResolvedValueOnce(jsonResponse({ accessToken: "refreshed-token" }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    localStorage.setItem("accessToken", "expired-token");

    let response;
    await act(async () => {
      response = await result.current.authFetch("/api/orders");
    });

    expect(response.status).toBe(200);
    expect(fetch.mock.calls[0][0]).toBe("/api/orders");
    expect(fetch.mock.calls[1][0]).toBe("/api/auth/refresh");
    expect(fetch.mock.calls[1][1]).toEqual({ method: "POST", credentials: "include" });
    expect(fetch.mock.calls[2][0]).toBe("/api/orders");
    expect(fetch.mock.calls[2][1].headers.Authorization).toBe("Bearer refreshed-token");
    expect(localStorage.getItem("accessToken")).toBe("refreshed-token");
    expect(localStorage.getItem("refreshToken")).toBeNull();
  });
});
