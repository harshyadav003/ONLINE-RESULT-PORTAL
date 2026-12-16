export const version = row => ({ 'If-Match': '"' + row.__v + '"' });

export async function api(path, { method = 'GET', headers = {}, body, pdf = false } = {}) {
  const json = body !== undefined && !(body instanceof FormData);
  let response;
  try {
    response = await fetch('/api' + path, {
      method, credentials: 'same-origin',
      headers: { 'X-Portal-Request': '1', ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: json ? JSON.stringify(body) : body
    });
  } catch {
    throw new Error('Cannot reach the portal. Check your connection and try again.');
  }
  if (pdf && response.ok && response.headers.get('content-type') === 'application/pdf') {
    return response.blob();
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || pdf) {
    if (response.status === 401 && path !== '/auth/login' && path !== '/auth/me') {
      window.dispatchEvent(new Event('session-ended'));
    }
    const error = new Error(data?.message || 'Portal unavailable. Check that the server is running.');
    error.status = response.status;
    throw error;
  }
  return data;
}
