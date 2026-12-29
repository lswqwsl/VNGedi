/** Splits a Windows or POSIX path into its non-empty segments. */
export function pathSegments(filePath: string): string[] {
  return filePath.split(/[/\\]/).filter(Boolean);
}

export function fileNameFromPath(filePath: string): string {
  return pathSegments(filePath).pop() || '';
}

export function hasExtension(filePath: string, extensions: readonly string[]): boolean {
  const lower = filePath.toLowerCase();
  return extensions.some((ext) => lower.endsWith(`.${ext.toLowerCase()}`));
}

/** Strips Windows `\\?\` / `\\?\UNC\` verbatim prefixes so path comparisons and parent walks behave normally. */
export function stripVerbatimPrefix(filePath: string): string {
  if (/^\\\\\?\\UNC\\/i.test(filePath)) return `\\\\${filePath.slice(8)}`;
  if (/^\\\\\?\\[a-zA-Z]:[\\/]/.test(filePath)) return filePath.slice(4);
  return filePath;
}

/**
 * The folder holding `filePath`, then each one above it, up to `maxLevels`
 * (closest first): used to look for the game a save belongs to without
 * asking, by checking each level for signs of it.
 */
export function ancestorDirs(filePath: string, maxLevels = 6): string[] {
  const clean = stripVerbatimPrefix(filePath);
  const parts = pathSegments(clean);
  parts.pop(); // the file itself

  const isDrive = /^[a-zA-Z]:/.test(clean);
  const isUnc = !isDrive && /^(\\\\|\/\/)/.test(clean);
  const prefix = isDrive ? '' : isUnc ? '//' : '/';
  const minParts = isUnc ? 2 : 1;

  const dirs: string[] = [];
  for (let i = parts.length; i >= minParts && dirs.length < maxLevels; i--) {
    const joined = prefix + parts.slice(0, i).join('/');
    // Avoid returning bare `C:` (which is cwd-relative on Windows).
    dirs.push(isDrive && i === 1 ? `${joined}/` : joined);
  }
  if (!isDrive && !isUnc && dirs.length < maxLevels && !dirs.includes('/')) {
    dirs.push('/');
  }
  return dirs;
}
