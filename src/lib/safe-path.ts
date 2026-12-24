/**
 * A page of this site to open after a step (signing in, choosing a location). The address comes from the link the
 * visitor followed, so anything that a browser could read as another site falls back: "//host", "/\host", and
 * control characters, which browsers drop before reading the address ("/<tab>/host" becomes "//host").
 */
export function safePath(next: string | null | undefined, fallback: string): string {
  if (!next || next[0] !== "/" || next[1] === "/" || /[\\\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}
