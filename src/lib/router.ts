import { useState, useEffect, useCallback } from 'react';

export type AppRoute =
  | { view: 'home' }
  | { view: 'registro' }
  | { view: 'admin' }
  | { view: 'panel'; prefillSlug?: string }
  | { view: 'booking'; slug: string };

export function parseHashRoute(hash: string): AppRoute {
  const cleaned = hash.replace(/^#/, '').trim();
  const path = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  const [pathname, queryString] = path.split('?');
  const normalized = pathname.replace(/\/+$/, '') || '/';

  if (normalized === '/' || normalized === '') {
    return { view: 'home' };
  }
  if (normalized === '/registro') {
    return { view: 'registro' };
  }
  if (normalized === '/admin') {
    return { view: 'admin' };
  }
  if (normalized === '/panel') {
    const params = new URLSearchParams(queryString || '');
    const slug = params.get('slug') || undefined;
    return { view: 'panel', prefillSlug: slug };
  }
  if (normalized.startsWith('/b/')) {
    const slug = decodeURIComponent(normalized.slice(3)).trim();
    if (slug) {
      return { view: 'booking', slug };
    }
  }
  return { view: 'home' };
}

export function navigateTo(path: string): void {
  const target = path.startsWith('/') ? `#${path}` : `#/${path}`;
  if (window.location.hash !== target) {
    window.location.hash = target;
  } else {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

export function useHashRoute(): AppRoute {
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute(window.location.hash));

  const handleHashChange = useCallback(() => {
    setRoute(parseHashRoute(window.location.hash));
  }, []);

  useEffect(() => {
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [handleHashChange]);

  return route;
}
