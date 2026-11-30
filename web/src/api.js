const KEY = 'enn_token';
let token = null;
try { token = localStorage.getItem(KEY) || sessionStorage.getItem(KEY); } catch {}

export const auth = {
  get token() { return token; },
  set(t, remember = true) {
    token = t;
    try { (remember ? localStorage : sessionStorage).setItem(KEY, t); } catch {}
  },
  clear() { token = null; try { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); } catch {} },
};

let onExpire = () => {};
export const setOnExpire = (fn) => { onExpire = fn; };

export async function api(path, { method = 'GET', body, raw } = {}) {
  const r = await fetch(`/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const fresh = r.headers.get('x-token');
  if (fresh) { token = fresh; try { if (localStorage.getItem(KEY)) localStorage.setItem(KEY, fresh); else sessionStorage.setItem(KEY, fresh); } catch {} }
  if (r.status === 401 && token) { auth.clear(); onExpire(); }
  if (raw) return r;
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error(data?.error || data || `Error ${r.status}`);
  return data;
}
export const get = (p) => api(p);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const put = (p, body) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });

// open a PDF / CSV / ZIP served by the API (token in query since it's a plain link)
export const fileUrl = (p) => `/api${p}${p.includes('?') ? '&' : '?'}token=${encodeURIComponent(token || '')}`;
export const openFile = (p) => window.open(fileUrl(p), '_blank');
