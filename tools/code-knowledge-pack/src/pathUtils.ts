import { isAbsolute, relative, resolve } from "node:path";

export function toPosixPath(path: string): string {
  return path.replace(/\\/g, "/");
}

export function normalizeRelativePath(path: string): string {
  return toPosixPath(path).replace(/^\.\//, "");
}

export function toRepoRelative(repoRoot: string, path: string): string {
  const normalized = toPosixPath(path);
  if (!isAbsolute(path) && !/^[A-Za-z]:\//.test(normalized)) return normalizeRelativePath(normalized);
  return normalizeRelativePath(relative(resolve(repoRoot), resolve(path)));
}

export function fromRepoRelative(repoRoot: string, path: string): string {
  return resolve(repoRoot, path);
}

export function slugifySymbol(symbol: string): string {
  return symbol.replace(/[^A-Za-z0-9_.~-]+/g, "_");
}
