import { AudioDNA, ColorPalette, WeatherType } from '../types';

export const PALETTES: Record<string, ColorPalette> = {
  goldenCoast: {
    name: 'Golden Coast',
    sky: '#dce9f2',
    fog: '#c9dceb',
    deepWater: '#1c4d6e',
    shallowWater: '#3f8eb0',
    sand: '#e8d4a2',
    meadow: '#86b56e',
    forest: '#3d7448',
    highland: '#7f8c66',
    rock: '#78726d',
    snow: '#f2f5f7',
    volcanic: '#4f3a36',
    accent: '#f59e0b',
    sunColor: '#fff1d0',
    ambientColor: '#7ea6c4',
  },
  twilightAtoll: {
    name: 'Twilight Atoll',
    sky: '#182436',
    fog: '#1e2c42',
    deepWater: '#0f2338',
    shallowWater: '#1f536e',
    sand: '#8c8370',
    meadow: '#3b665c',
    forest: '#224242',
    highland: '#44555e',
    rock: '#4b5563',
    snow: '#cfdce6',
    volcanic: '#382a33',
    accent: '#60a5fa',
    sunColor: '#c7dcff',
    ambientColor: '#36506e',
  },
  neonDusk: {
    name: 'Neon Dusk',
    sky: '#1a1130',
    fog: '#281745',
    deepWater: '#171038',
    shallowWater: '#3b2470',
    sand: '#7d5b8c',
    meadow: '#3e5e7d',
    forest: '#263a66',
    highland: '#5c427a',
    rock: '#4c3e5e',
    snow: '#e6d8ff',
    volcanic: '#6e225c',
    accent: '#f43f5e',
    sunColor: '#ff94c2',
    ambientColor: '#6b4ba8',
  },
  volcanicStorm: {
    name: 'Volcanic Tempest',
    sky: '#1d161b',
    fog: '#291d22',
    deepWater: '#171c26',
    shallowWater: '#2b3340',
    sand: '#574a44',
    meadow: '#4d4f3d',
    forest: '#33362c',
    highland: '#4f403b',
    rock: '#3a3233',
    snow: '#d6c9c5',
    volcanic: '#b53a24',
    accent: '#fb923c',
    sunColor: '#ffbe8f',
    ambientColor: '#5c464a',
  },
  sunbreakAlpine: {
    name: 'Sunbreak Alpine',
    sky: '#d9ecf7',
    fog: '#cde3f2',
    deepWater: '#1d5678',
    shallowWater: '#4aa1bd',
    sand: '#e5d5b5',
    meadow: '#78b878',
    forest: '#2f6d52',
    highland: '#6f9174',
    rock: '#78808a',
    snow: '#f7fbff',
    volcanic: '#5a5054',
    accent: '#38bdf8',
    sunColor: '#fff6e0',
    ambientColor: '#8cb8db',
  },
};

export function selectPalette(dna: AudioDNA): ColorPalette {
  const joinedTags = dna.tags.join(' ').toLowerCase();
  if (joinedTags.includes('cyber') || joinedTags.includes('neon')) {
    return PALETTES.neonDusk;
  }
  if (joinedTags.includes('volcanic') || (dna.arousal >= 0.62 && dna.valence < 0.45 && dna.grit > 0.38)) {
    return PALETTES.volcanicStorm;
  }
  if (dna.arousal >= 0.56 && dna.valence < 0.52) {
    return PALETTES.neonDusk;
  }
  if (dna.arousal >= 0.54 && dna.valence >= 0.52) {
    return PALETTES.sunbreakAlpine;
  }
  if (dna.valence < 0.52) {
    return PALETTES.twilightAtoll;
  }
  return PALETTES.goldenCoast;
}

export function selectWeather(dna: AudioDNA): WeatherType {
  if (dna.arousal >= 0.66 && dna.grit >= 0.48) return 'storm';
  if (dna.tags.some((t) => t.toLowerCase().includes('volcanic'))) return 'embers';
  if (dna.brightness >= 0.62 && dna.valence >= 0.58) return 'snow';
  if (dna.arousal >= 0.52 && dna.valence < 0.48) return 'rain';
  if (dna.valence < 0.48) return 'mist';
  return 'clear';
}
