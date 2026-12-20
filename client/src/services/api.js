const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== ''));
async function request(path, opts) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const details = Array.isArray(body?.error?.details) ? body.error.details.map(d => d.message).filter(Boolean).join('; ') : '';
    throw new Error([body?.error?.message || `Request failed (${res.status})`, details].filter(Boolean).join(': '));
  }
  return body;
}
export const get = (path, params, opts = {}) => request(`/api${path}${params && Object.keys(clean(params)).length ? `?${new URLSearchParams(clean(params))}` : ''}`, opts);
export const post = (path, body, opts = {}) => request(`/api${path}`, { ...opts, method: 'POST', body: JSON.stringify(body) });
