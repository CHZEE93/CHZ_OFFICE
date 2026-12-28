export const projectId =
  typeof location === "undefined"
    ? ""
    : (new URLSearchParams(location.search).get("project") ?? "");
export const scoped = (key: string) =>
  projectId ? key + "-" + projectId : key;
export function api(url: string, init: RequestInit) {
  const headers = new Headers(init.headers);
  if (projectId) headers.set("X-CHZ-Project", projectId);
  return fetch(url, { ...init, headers });
}
