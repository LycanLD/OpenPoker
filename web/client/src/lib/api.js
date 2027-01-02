export class ApiError extends Error {
  constructor(message, { status = 0, code = 'UNKNOWN' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    throw new ApiError(data?.error?.message || `Request failed (${response.status})`, {
      status: response.status,
      code: data?.error?.code || 'HTTP_ERROR',
    });
  }
  return data;
}

export function apiMe() {
  return request('/api/auth/session');
}

export function apiLogin(username, password) {
  return request('/api/auth/login', { method: 'POST', body: { username, password } });
}

export function apiRegister({ username, password, displayName, inviteCode }) {
  return request('/api/auth/register', {
    method: 'POST',
    body: { username, password, displayName, inviteCode },
  });
}

export function apiLogout() {
  return request('/api/auth/logout', { method: 'POST' });
}

export function apiUpdateProfile({ username, displayName, avatarUrl }) {
  return request('/api/auth/profile', { method: 'PATCH', body: { username, displayName, avatarUrl } });
}

export function apiFriends() {
  return request('/api/friends');
}

export function apiSearchUsers(query) {
  return request(`/api/users/search?q=${encodeURIComponent(query)}`);
}

export function apiSendFriendRequest(userId) {
  return request('/api/friends/request', { method: 'POST', body: { userId } });
}

export function apiRespondFriendRequest(requestId, accept) {
  return request('/api/friends/respond', { method: 'POST', body: { requestId, accept } });
}

export function apiRemoveFriend(friendId) {
  return request(`/api/friends/${encodeURIComponent(friendId)}`, { method: 'DELETE' });
}

export function apiWebGameStats() {
  return request('/api/web-game/stats');
}
