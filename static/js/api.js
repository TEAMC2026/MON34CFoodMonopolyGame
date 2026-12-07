// 與 Flask JSON API 溝通
export class ApiError extends Error {
  constructor(message, status, state) {
    super(message);
    this.status = status;
    this.state = state || null;
  }
}

async function request(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch (err) {
    throw new ApiError("無法連線到遊戲伺服器，請確認伺服器是否啟動", 0);
  }
  let data = null;
  try { data = await res.json(); } catch (err) { /* ignore */ }
  if (!res.ok || !data || data.ok === false) {
    throw new ApiError((data && data.error) || `伺服器錯誤（${res.status}）`, res.status, data && data.state);
  }
  return data;
}

export const api = {
  meta: () => request("GET", "/api/meta"),
  create: (players, timeLimitMinutes) =>
    request("POST", "/api/games", { players, time_limit_minutes: timeLimitMinutes }),
  get: (id) => request("GET", `/api/games/${encodeURIComponent(id)}`),
  action: (id, payload) => request("POST", `/api/games/${encodeURIComponent(id)}/action`, payload),
  restart: (id) => request("POST", `/api/games/${encodeURIComponent(id)}/restart`, {}),
};
