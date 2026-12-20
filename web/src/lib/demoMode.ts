export function demoMode(defaultDemo = true) {
  if (typeof window === 'undefined' || !window.location) return false;
  const mode = new URLSearchParams(window.location.search).get('mode');
  try {
    if (mode === 'live' || mode === 'fixtures') {
      localStorage.setItem('foggy-demo', mode === 'live' ? '0' : '1');
      return mode === 'fixtures';
    }
    const saved = localStorage.getItem('foggy-demo');
    return saved === null ? defaultDemo : saved === '1';
  } catch {
    return mode === 'fixtures' || (mode !== 'live' && defaultDemo);
  }
}

export function demoPath(path: string, defaultDemo = true) {
  return demoMode(defaultDemo) ? `${path}?demo=1` : path;
}
