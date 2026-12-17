import { CrmError } from './errors';

/** A timeline mixes two kinds of row; rows made in the same millisecond sort changes before comments. */
export type Kind = 'change' | 'comment';
export const RANK: Record<Kind, number> = { change: 0, comment: 1 };

export interface Cursor {
  at: Date;
  kind: Kind;
  id: bigint;
}

export const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify([c.at.toISOString(), c.kind, String(c.id)])).toString('base64url');

/** A page's `before`, or undefined for the first page. Anything else (tampered or stale) is a 400. */
export function decodeCursor(raw: string | undefined): Cursor | undefined {
  if (raw === undefined) {
    return undefined;
  }
  try {
    const [at, kind, id] = JSON.parse(Buffer.from(raw, 'base64url').toString()) as [string, string, string];
    const date = new Date(at);
    if ((kind === 'change' || kind === 'comment') && /^[1-9]\d{0,18}$/.test(id) && !Number.isNaN(date.getTime())) {
      return { at: date, kind, id: BigInt(id) };
    }
  } catch {
    // fall through
  }
  throw new CrmError(400, 'INVALID_CURSOR', "'before' must be a next_before value from an earlier response");
}

/** Newest first: by time, then changes before comments made in the same millisecond, then by id. */
export const newestFirst = <T extends { at: Date; kind: Kind; id: bigint }>(a: T, b: T) =>
  b.at.getTime() - a.at.getTime() || RANK[b.kind] - RANK[a.kind] || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
