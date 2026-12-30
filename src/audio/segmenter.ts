import { SyncedLyricLine } from '../types';
import { SectionType, SpecTimelineSegment } from '../types/worldSpec';

export interface BeatFrameVector {
  start: number;
  end: number;
  /** 12-bin chroma + 3 spectral band summaries + log centroid + loudness */
  vec: Float32Array;
  loudnessDb: number;
  onsetRate: number;
  logCentroid: number;
  flatness: number;
  percussive: number;
  loShare: number;
  hiShare: number;
}

const SECTION_LABELS: SectionType[] = ['A', 'B', 'C', 'D', 'E', 'F'];

function cosineSim(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const den = Math.sqrt(na * nb);
  return den < 1e-8 ? 0 : dot / den;
}

function meanVector(frames: BeatFrameVector[], from: number, to: number): Float32Array {
  const dim = frames[0].vec.length;
  const out = new Float32Array(dim);
  const count = Math.max(1, to - from);
  for (let i = from; i < to; i++) {
    const v = frames[i].vec;
    for (let d = 0; d < dim; d++) out[d] += v[d];
  }
  for (let d = 0; d < dim; d++) out[d] /= count;
  return out;
}

interface RawSegment {
  start: number;
  end: number;
  meanVec: Float32Array;
  type: SectionType;
}

/**
 * Structure segmentation (Section 3.3):
 * 1. Beat-sync frame novelty -> target ~1 segment per 20-30s
 * 2. Merge segments shorter than 8s into most similar neighbor
 * 3. Cluster segment mean vectors by cosine similarity into 3-6 types (A, B, C...)
 */
export function segmentSongStructure(
  frames: BeatFrameVector[],
  beats: number[],
  duration: number
): SpecTimelineSegment[] {
  if (frames.length < 4 || duration < 16) {
    return [{ type: 'A', start: 0, end: duration }];
  }

  const targetCount = Math.max(3, Math.min(8, Math.round(duration / 25)));
  const boundaries: number[] = [0];

  // Pick local novelty peaks between adjacent beat windows
  const novelty: Array<{ idx: number; score: number }> = [];
  for (let i = 2; i < frames.length - 2; i++) {
    const left = meanVector(frames, Math.max(0, i - 3), i);
    const right = meanVector(frames, i, Math.min(frames.length, i + 3));
    const score = 1 - cosineSim(left, right);
    novelty.push({ idx: i, score });
  }
  novelty.sort((a, b) => b.score - a.score);

  const snapToBeat = (t: number): number => {
    if (beats.length === 0) return t;
    let best = beats[0];
    let bestDiff = Math.abs(t - best);
    for (let i = 1; i < beats.length; i++) {
      const diff = Math.abs(t - beats[i]);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = beats[i];
      }
    }
    return best;
  };

  for (const cand of novelty) {
    if (boundaries.length >= targetCount) break;
    const t = snapToBeat(frames[cand.idx].start);
    if (t <= 4 || t >= duration - 4) continue;
    if (boundaries.every((b) => Math.abs(b - t) >= 10)) {
      boundaries.push(t);
    }
  }
  boundaries.push(duration);
  boundaries.sort((a, b) => a - b);

  // Build raw segments with mean vectors
  let segments: RawSegment[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i];
    const end = boundaries[i + 1];
    const fromIdx = frames.findIndex((f) => f.start >= start);
    let toIdx = frames.findIndex((f) => f.start >= end);
    const f0 = fromIdx < 0 ? 0 : fromIdx;
    const f1 = toIdx < 0 ? frames.length : Math.max(f0 + 1, toIdx);
    segments.push({
      start,
      end,
      meanVec: meanVector(frames, f0, Math.min(frames.length, f1)),
      type: 'A',
    });
  }

  // Merge segments shorter than 8 seconds into their most similar neighbor
  while (segments.length > 2) {
    const shortIdx = segments.findIndex((s) => s.end - s.start < 8);
    if (shortIdx < 0) break;
    const prev = shortIdx > 0 ? segments[shortIdx - 1] : null;
    const next = shortIdx < segments.length - 1 ? segments[shortIdx + 1] : null;
    const pickPrev =
      prev && next
        ? cosineSim(segments[shortIdx].meanVec, prev.meanVec) >=
          cosineSim(segments[shortIdx].meanVec, next.meanVec)
        : Boolean(prev);

    if (pickPrev && prev) {
      prev.end = segments[shortIdx].end;
      segments.splice(shortIdx, 1);
    } else if (next) {
      next.start = segments[shortIdx].start;
      segments.splice(shortIdx, 1);
    } else {
      break;
    }
  }

  // Cluster segment mean vectors by cosine similarity into 3-6 section types (A, B, C...)
  const prototypes: Float32Array[] = [];
  const simThreshold = 0.86;
  for (const seg of segments) {
    let bestCluster = -1;
    let bestSim = -1;
    for (let c = 0; c < prototypes.length; c++) {
      const sim = cosineSim(seg.meanVec, prototypes[c]);
      if (sim > bestSim) {
        bestSim = sim;
        bestCluster = c;
      }
    }
    if (bestSim >= simThreshold || prototypes.length >= SECTION_LABELS.length) {
      seg.type = SECTION_LABELS[Math.max(0, bestCluster)];
    } else {
      seg.type = SECTION_LABELS[prototypes.length];
      prototypes.push(seg.meanVec);
    }
  }

  return segments.map((s) => ({
    type: s.type,
    start: Number(s.start.toFixed(2)),
    end: Number(s.end.toFixed(2)),
  }));
}

/**
 * Search-preview fallback (Section 2): derive section boundaries from timed
 * lyrics when full audio isn't available; otherwise return a single section.
 */
export function segmentFromLyrics(
  syncedLyrics: SyncedLyricLine[],
  duration: number
): SpecTimelineSegment[] {
  if (syncedLyrics.length < 6 || duration < 25) {
    return [{ type: 'A', start: 0, end: duration }];
  }

  const target = Math.max(3, Math.min(5, Math.round(duration / 45)));
  const chunkSize = Math.max(2, Math.floor(syncedLyrics.length / target));
  const out: SpecTimelineSegment[] = [];
  const textBuckets: string[] = [];

  for (let i = 0; i < target; i++) {
    const startIdx = i * chunkSize;
    const endIdx = i === target - 1 ? syncedLyrics.length : (i + 1) * chunkSize;
    const start = i === 0 ? 0 : syncedLyrics[startIdx]?.time ?? (i / target) * duration;
    const end = i === target - 1 ? duration : syncedLyrics[endIdx]?.time ?? ((i + 1) / target) * duration;
    if (end <= start + 1) continue;

    const text = syncedLyrics
      .slice(startIdx, endIdx)
      .map((l) => l.text.toLowerCase())
      .join(' ');
    // Reuse section label if lyrics repeat strongly (chorus!)
    let matchedIdx = -1;
    for (let b = 0; b < textBuckets.length; b++) {
      const wordsA = new Set(text.split(/\s+/).filter((w) => w.length > 3));
      const wordsB = new Set(textBuckets[b].split(/\s+/).filter((w) => w.length > 3));
      let shared = 0;
      wordsA.forEach((w) => {
        if (wordsB.has(w)) shared++;
      });
      const union = new Set([...wordsA, ...wordsB]).size || 1;
      if (shared / union >= 0.45) {
        matchedIdx = b;
        break;
      }
    }

    if (matchedIdx >= 0) {
      out.push({ type: SECTION_LABELS[matchedIdx], start, end });
    } else {
      const label = SECTION_LABELS[Math.min(SECTION_LABELS.length - 1, textBuckets.length)];
      textBuckets.push(text);
      out.push({ type: label, start, end });
    }
  }

  return out.length > 0 ? out : [{ type: 'A', start: 0, end: duration }];
}
