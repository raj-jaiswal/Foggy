export function demoMode() {
  if (typeof window === 'undefined' || !window.location) return false;
  const mode = new URLSearchParams(window.location.search).get('mode');
  try {
    if (mode === 'live') localStorage.removeItem('foggy-demo');
    if (mode === 'fixtures') localStorage.setItem('foggy-demo', '1');
    return mode === 'fixtures' || (mode !== 'live' && localStorage.getItem('foggy-demo') === '1');
  } catch {
    return mode === 'fixtures';
  }
}

export function demoPath(path: string) {
  return demoMode() ? `${path}?demo=1` : path;
}
