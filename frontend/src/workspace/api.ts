import { resolveApiBase } from "../lib/apiBase";
export async function workspaceRequest<T>(path: string, token: string, signal?: AbortSignal, body?: object): Promise<T> {
  if (!token) throw new Error("Please sign in to continue.");
  const response = await fetch(`${resolveApiBase(import.meta.env.VITE_API_BASE_URL)}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json",
    ...(body ? { "Content-Type": "application/json" } : {}) }, signal,
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
  if (!response.ok) throw new Error(response.status === 401 ? "Your session could not be verified. Please sign out and sign in again." : response.status === 403 ? "Your account does not have access to this information." : "We couldn’t load this information. Please try again.");
  return response.json() as Promise<T>;
}
