import { SyncedLyricLine } from '../types';

export interface LRCLIBResult {
  plainLyrics: string;
  syncedLyrics: SyncedLyricLine[];
  matchedTitle: string;
  matchedArtist: string;
}

/** Parses common filenames like "01. Artist - Song Title.mp3" into { artist, title }. */
export function parseArtistTitle(rawName: string): { artist: string; title: string } {
  const cleaned = rawName
    .replace(/\.[^.]+$/, '')
    .replace(/^\d{1,3}[\s._-]+/, '')
    .replace(/\s*\((official|audio|video|lyrics|lyric video|hd|4k)[^)]*\)/gi, '')
    .replace(/\s*\[(official|audio|video|lyrics|lyric video|hd|4k)[^\]]*\]/gi, '')
    .replace(/_/g, ' ')
    .trim();

  const sepIdx = cleaned.indexOf(' - ');
  if (sepIdx > 0) {
    return {
      artist: cleaned.slice(0, sepIdx).trim(),
      title: cleaned.slice(sepIdx + 3).trim(),
    };
  }
  return {
    artist: '',
    title: cleaned,
  };
}

/** Parses LRC formatted strings like "[01:23.45] Line text" into sorted timestamps. */
export function parseLRC(lrc: string): SyncedLyricLine[] {
  const lines: SyncedLyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;

  for (const raw of lrc.split(/\r?\n/)) {
    const match = raw.match(regex);
    if (!match) continue;
    const min = Number(match[1]);
    const sec = Number(match[2]);
    const msStr = match[3] ?? '0';
    const ms = Number(msStr.padEnd(3, '0').slice(0, 3));
    const text = match[4].trim();
    if (!text) continue;
    lines.push({ time: min * 60 + sec + ms / 1000, text });
  }
  lines.sort((a, b) => a.time - b.time);
  return lines;
}

function normalizeCandidate(item: Record<string, unknown>): LRCLIBResult | null {
  const plainRaw = typeof item.plainLyrics === 'string' ? item.plainLyrics.trim() : '';
  const syncedRaw = typeof item.syncedLyrics === 'string' ? item.syncedLyrics.trim() : '';
  const syncedLyrics = syncedRaw ? parseLRC(syncedRaw) : [];
  const plainLyrics =
    plainRaw || syncedLyrics.map((l) => l.text).join('\n');

  if (!plainLyrics) return null;

  return {
    plainLyrics,
    syncedLyrics,
    matchedTitle: typeof item.trackName === 'string' ? item.trackName : '',
    matchedArtist: typeof item.artistName === 'string' ? item.artistName : '',
  };
}

export async function fetchLyricsFromLRCLIB(
  title: string,
  artist: string,
  durationSec?: number
): Promise<LRCLIBResult | null> {
  const cleanTitle = title.trim();
  const cleanArtist = artist.trim();
  if (!cleanTitle) return null;

  // 1. Exact lookup when artist + title are both present
  if (cleanArtist) {
    try {
      const params = new URLSearchParams({
        track_name: cleanTitle,
        artist_name: cleanArtist,
      });
      if (durationSec && durationSec > 0) {
        params.set('duration', String(Math.round(durationSec)));
      }
      const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as Record<string, unknown>;
        const normalized = normalizeCandidate(data);
        if (normalized) return normalized;
      }
    } catch {
      // fall through to search
    }
  }

  // 2. Fuzzy search fallback
  try {
    const query = [cleanArtist, cleanTitle].filter(Boolean).join(' ');
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
    if (!res.ok) return null;
    const list = (await res.json()) as Array<Record<string, unknown>>;
    if (!Array.isArray(list) || list.length === 0) return null;

    // Prefer entries with synced lyrics & closest duration
    const scored = list
      .map((item) => {
        const parsed = normalizeCandidate(item);
        if (!parsed) return null;
        const dur = typeof item.duration === 'number' ? item.duration : 0;
        const durPenalty = durationSec && dur > 0 ? Math.abs(dur - durationSec) : 0;
        const syncBonus = parsed.syncedLyrics.length > 0 ? -40 : 0;
        return { parsed, score: durPenalty + syncBonus };
      })
      .filter((x): x is { parsed: LRCLIBResult; score: number } => x !== null)
      .sort((a, b) => a.score - b.score);

    return scored[0]?.parsed ?? null;
  } catch {
    return null;
  }
}
