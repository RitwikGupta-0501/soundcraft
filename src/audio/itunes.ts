export interface SongSearchResult {
  id: number;
  title: string;
  artist: string;
  album: string;
  genre: string;
  artworkUrl: string;
  previewUrl: string;
  fullDurationSec: number;
}

interface ITunesRawItem {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  primaryGenreName?: string;
  artworkUrl60?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

const searchCache = new Map<string, SongSearchResult[]>();
const MAX_CACHE_ENTRIES = 40;

export async function searchSongsITunes(
  query: string,
  limit = 6,
  signal?: AbortSignal
): Promise<SongSearchResult[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];

  const cacheKey = `${clean.toLowerCase()}:${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached) return cached;

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&entity=song&limit=${limit}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`iTunes search failed (${res.status})`);
  }

  const data = (await res.json()) as { results?: ITunesRawItem[] };
  if (!Array.isArray(data.results)) return [];

  const results = data.results
    .filter((item) => Boolean(item.previewUrl && item.trackName))
    .map((item) => ({
      id: item.trackId ?? Math.random(),
      title: item.trackName ?? 'Unknown',
      artist: item.artistName ?? '',
      album: item.collectionName ?? '',
      genre: item.primaryGenreName ?? '',
      artworkUrl: item.artworkUrl60 ?? '',
      previewUrl: item.previewUrl!,
      fullDurationSec: item.trackTimeMillis ? item.trackTimeMillis / 1000 : 30,
    }));

  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = searchCache.keys().next().value;
    if (oldest !== undefined) searchCache.delete(oldest);
  }
  searchCache.set(cacheKey, results);
  return results;
}

export async function fetchPreviewAudioBuffer(
  previewUrl: string,
  decodeArrayBuffer: (data: ArrayBuffer) => Promise<AudioBuffer>
): Promise<AudioBuffer> {
  const res = await fetch(previewUrl);
  if (!res.ok) {
    throw new Error(`Failed to fetch preview audio (${res.status})`);
  }
  const arrayBuffer = await res.arrayBuffer();
  return await decodeArrayBuffer(arrayBuffer);
}
