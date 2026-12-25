/** What a release says and whether it is newer than this app. No network here. */

/** How this copy was installed, which decides how it can be replaced. "manual" only opens the download page. */
export type InstallKind = 'installed' | 'portable' | 'manual';

export interface Release { version: string; page: string; file: { url: string; bytes: number; sha256: string } }

const numbers = (version: string) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number);

/** Only plain x.y.z versions count, so a test release never reaches anybody. */
export function isNewer(candidate: string, current: string): boolean {
  const a = numbers(candidate), b = numbers(current);
  if (!a || !b) return false;
  const i = a.findIndex((n, at) => n !== b[at]);
  return i >= 0 && a[i]! > b[i]!;
}

export const assetFor = (kind: InstallKind) => (kind === 'portable' ? 'DevClips-Portable.exe' : 'DevClips-Setup.exe');

/** Reads the answer of GitHub. Throws when anything is not as expected: a file that cannot be checked is not installed. */
export function readRelease(answer: unknown, asset: string, site: string): Release {
  const { tag_name: tag, assets } = answer as { tag_name?: unknown; assets?: { name?: unknown; size?: unknown; digest?: unknown; browser_download_url?: unknown }[] };
  if (typeof tag !== 'string' || !numbers(tag)) throw new Error(`Unexpected version: ${String(tag)}`);
  const found = Array.isArray(assets) ? assets.find((a) => a.name === asset) : undefined;
  const sha256 = /^sha256:([0-9a-f]{64})$/.exec(String(found?.digest))?.[1];
  const url = String(found?.browser_download_url);
  if (!found || !sha256 || typeof found.size !== 'number' || !(found.size > 0)) throw new Error(`${tag} has no ${asset} that can be checked`);
  if (url !== `${site}/releases/download/${tag}/${asset}`) throw new Error(`Refused a file from ${url}`);
  return { version: tag.replace(/^v/, ''), page: `${site}/releases/tag/${tag}`, file: { url, bytes: found.size, sha256 } };
}
