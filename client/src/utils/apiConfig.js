const DEFAULT_PROD_API_URL = 'https://mitra-1-w435.onrender.com';

/**
 * Centralized API URL resolver:
 * 1. Uses VITE_API_BASE_URL when explicitly configured at build time.
 * 2. Falls back to the deployed Render backend on hosted Vercel domains so
 *    production API calls never accidentally hit Vercel-relative /api paths or localhost.
 * 3. Returns '' in local dev (Vite proxy) and unit tests.
 */
export function getApiBaseUrl() {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_API_BASE_URL || ''
      : '';
  const cleaned = String(envUrl).trim().replace(/\/+$/, '');
  if (cleaned) return cleaned;

  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname.toLowerCase();
    if (host.endsWith('.vercel.app')) {
      return DEFAULT_PROD_API_URL;
    }
  }
  return '';
}

export function apiUrl(path) {
  const cleanPath = String(path || '').startsWith('/') ? path : `/${path}`;
  const base = getApiBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}
