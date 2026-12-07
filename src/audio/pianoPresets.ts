export type PianoPresetId = 'concert-grand' | 'warm-upright' | 'electric-piano' | 'studio-synth';

export interface PianoPresetSpec {
  id: PianoPresetId;
  label: string;
  shortLabel: string;
  description: string;
  usesSamples: boolean;
  /** Lowpass base cutoff (Hz) when playing sampled voices at minimum velocity */
  sampleFilterBaseHz: number;
  /** Additional lowpass cutoff (Hz) opened by note velocity */
  sampleFilterVelRangeHz: number;
  /** Multiplier applied to user reverb mix */
  reverbSendMultiplier: number;
  /** Master soundboard / cabinet EQ shaping */
  bodyEq: {
    lowGainDb: number;
    midGainDb: number;
    highShelfDb: number;
  };
  /** Procedural synthesis profile (used for synth presets & zero-latency fallback) */
  synth: {
    inharmonicity: number;
    unisonDetuneCents: number;
    hammerNoiseGain: number;
    hammerFilterHz: number;
    brightnessMult: number;
    decayScale: number;
    electricTine?: boolean;
  };
}

export const PIANO_PRESETS: Record<PianoPresetId, PianoPresetSpec> = {
  'concert-grand': {
    id: 'concert-grand',
    label: 'Concert Grand',
    shortLabel: 'Grand',
    description: 'Real Yamaha C5 grand piano samples with studio hall acoustics',
    usesSamples: true,
    sampleFilterBaseHz: 2400,
    sampleFilterVelRangeHz: 11500,
    reverbSendMultiplier: 1.0,
    bodyEq: {
      lowGainDb: 1.8,
      midGainDb: 0.9,
      highShelfDb: -1.0,
    },
    synth: {
      inharmonicity: 0.00018,
      unisonDetuneCents: 1.6,
      hammerNoiseGain: 0.16,
      hammerFilterHz: 2600,
      brightnessMult: 1.0,
      decayScale: 1.0,
    },
  },
  'warm-upright': {
    id: 'warm-upright',
    label: 'Warm Upright',
    shortLabel: 'Upright',
    description: 'Intimate felt-warmed upright piano with cozy room presence',
    usesSamples: true,
    sampleFilterBaseHz: 1450,
    sampleFilterVelRangeHz: 6800,
    reverbSendMultiplier: 0.68,
    bodyEq: {
      lowGainDb: 2.8,
      midGainDb: 2.0,
      highShelfDb: -3.2,
    },
    synth: {
      inharmonicity: 0.00032,
      unisonDetuneCents: 2.6,
      hammerNoiseGain: 0.19,
      hammerFilterHz: 1900,
      brightnessMult: 0.82,
      decayScale: 0.86,
    },
  },
  'electric-piano': {
    id: 'electric-piano',
    label: 'Electric Piano',
    shortLabel: 'E-Piano',
    description: 'Classic warm tine electric piano with bell attack and lush sustain',
    usesSamples: false,
    sampleFilterBaseHz: 2200,
    sampleFilterVelRangeHz: 7500,
    reverbSendMultiplier: 0.9,
    bodyEq: {
      lowGainDb: 2.2,
      midGainDb: 1.4,
      highShelfDb: -1.5,
    },
    synth: {
      inharmonicity: 0.00004,
      unisonDetuneCents: 3.4,
      hammerNoiseGain: 0.08,
      hammerFilterHz: 3200,
      brightnessMult: 0.72,
      decayScale: 1.15,
      electricTine: true,
    },
  },
  'studio-synth': {
    id: 'studio-synth',
    label: 'Acoustic Synth',
    shortLabel: 'Synth',
    description: 'Pure Web Audio physical-inspired piano synthesis (zero downloads)',
    usesSamples: false,
    sampleFilterBaseHz: 2400,
    sampleFilterVelRangeHz: 10000,
    reverbSendMultiplier: 0.82,
    bodyEq: {
      lowGainDb: 1.5,
      midGainDb: 1.0,
      highShelfDb: -1.2,
    },
    synth: {
      inharmonicity: 0.0002,
      unisonDetuneCents: 1.9,
      hammerNoiseGain: 0.17,
      hammerFilterHz: 2500,
      brightnessMult: 1.04,
      decayScale: 1.0,
    },
  },
};

export const PIANO_PRESET_LIST: PianoPresetSpec[] = [
  PIANO_PRESETS['concert-grand'],
  PIANO_PRESETS['warm-upright'],
  PIANO_PRESETS['electric-piano'],
  PIANO_PRESETS['studio-synth'],
];

export const VALID_PIANO_PRESETS = new Set<PianoPresetId>(
  Object.keys(PIANO_PRESETS) as PianoPresetId[]
);

export function isValidPianoPreset(value: unknown): value is PianoPresetId {
  return typeof value === 'string' && VALID_PIANO_PRESETS.has(value as PianoPresetId);
}
