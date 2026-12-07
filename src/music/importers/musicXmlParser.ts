import type {
  ParsedPart,
  ParsedScore,
  RawScoreNote,
  ScorePartRole,
  ScoreSourceFormat,
} from './scoreTypes';

const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const BEAT_UNIT_QUARTERS: Record<string, number> = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  '16th': 0.25,
  '32nd': 0.125,
  '64th': 0.0625,
};

const DYNAMIC_VELOCITY: Record<string, number> = {
  ppp: 0.3,
  pp: 0.4,
  p: 0.52,
  mp: 0.64,
  mf: 0.75,
  f: 0.86,
  ff: 0.94,
  fff: 0.98,
  sfz: 0.94,
  fp: 0.82,
};

function directChildren(parent: Element, tagName?: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const el = parent.children[i];
    if (!tagName || el.localName === tagName || el.tagName === tagName) {
      out.push(el);
    }
  }
  return out;
}

function directChild(parent: Element, tagName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const el = parent.children[i];
    if (el.localName === tagName || el.tagName === tagName) {
      return el;
    }
  }
  return null;
}

function directChildText(parent: Element, tagName: string): string {
  return directChild(parent, tagName)?.textContent?.trim() ?? '';
}

export function classifyPartRole(params: {
  name: string;
  instrumentName?: string;
  midiProgram?: number;
  staves: number;
  isPercussion: boolean;
  medianMidi: number;
}): ScorePartRole {
  if (params.isPercussion) return 'other';
  const label = `${params.name} ${params.instrumentName ?? ''}`.toLowerCase();

  if (
    /\b(piano|pianoforte|klavier|grand|upright|harpsichord|epiano|electric piano|keys|keyboard)\b/.test(
      label
    )
  ) {
    return 'piano';
  }
  if (/\b(vocal|voice|vox|singer|lead\s*vocal|soprano|mezzo|alto|tenor|baritone|choir)\b/.test(label)) {
    return 'vocal';
  }
  if (/\b(melody|lead|flute|violin|oboe|clarinet|sax|trumpet)\b/.test(label)) {
    return 'melody';
  }
  if (/\b(bass|contrabass|cello)\b/.test(label)) {
    return 'bass';
  }

  if (params.staves >= 2) return 'piano';
  if (params.midiProgram !== undefined) {
    if (params.midiProgram >= 0 && params.midiProgram <= 7) return 'piano';
    if (params.midiProgram >= 32 && params.midiProgram <= 39) return 'bass';
    if (params.midiProgram >= 52 && params.midiProgram <= 54) return 'vocal';
  }
  if (params.medianMidi > 0 && params.medianMidi < 50) return 'bass';
  return 'other';
}

interface MeasureRepeatMeta {
  forwardRepeat: boolean;
  backwardRepeatTimes: number;
  endingNumbers: number[];
  endingStopOrDiscontinue: boolean;
}

function inspectMeasureRepeat(measureEl: Element): MeasureRepeatMeta {
  let forwardRepeat = false;
  let backwardRepeatTimes = 0;
  const endingNumbers: number[] = [];
  let endingStopOrDiscontinue = false;

  const barlines = directChildren(measureEl, 'barline');
  for (const bl of barlines) {
    const rep = directChild(bl, 'repeat');
    if (rep) {
      const dir = rep.getAttribute('direction');
      if (dir === 'forward') forwardRepeat = true;
      if (dir === 'backward') {
        const times = parseInt(rep.getAttribute('times') ?? '2', 10);
        backwardRepeatTimes = Number.isFinite(times) && times >= 2 ? Math.min(times, 6) : 2;
      }
    }
    const ending = directChild(bl, 'ending');
    if (ending) {
      const type = ending.getAttribute('type') ?? '';
      const nums = (ending.getAttribute('number') ?? '')
        .split(/[,\s]+/)
        .map((s) => parseInt(s, 10))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (type === 'start' && nums.length > 0) {
        endingNumbers.push(...nums);
      }
      if (type === 'stop' || type === 'discontinue') {
        endingStopOrDiscontinue = true;
      }
    }
  }

  return {
    forwardRepeat,
    backwardRepeatTimes,
    endingNumbers,
    endingStopOrDiscontinue,
  };
}

export function unrollMeasureIndices(
  metas: MeasureRepeatMeta[],
  expandRepeats: boolean
): number[] {
  const count = metas.length;
  if (count === 0) return [];
  if (!expandRepeats) {
    return Array.from({ length: count }, (_, i) => i);
  }

  const order: number[] = [];
  const maxExpanded = Math.max(count * 4, 64);
  let sectionStart = 0;
  let pass = 1;
  const backwardTakenCount = new Map<number, number>();
  let activeEndingAllowed: Set<number> | null = null;

  let idx = 0;
  while (idx < count && order.length < maxExpanded) {
    const meta = metas[idx];
    if (meta.forwardRepeat && idx > sectionStart && backwardTakenCount.size === 0) {
      sectionStart = idx;
      pass = 1;
    } else if (meta.forwardRepeat && idx !== sectionStart && !backwardTakenCount.has(idx)) {
      // Starting a new forward-repeat section after finishing prior repeats
      const anyUnfinishedBetween = Array.from(backwardTakenCount.keys()).some((k) => k > idx);
      if (!anyUnfinishedBetween) {
        sectionStart = idx;
        pass = 1;
      }
    }

    if (meta.endingNumbers.length > 0) {
      activeEndingAllowed = new Set(meta.endingNumbers);
    }

    if (activeEndingAllowed && !activeEndingAllowed.has(pass)) {
      // Skip measures inside an ending bracket not matching the current repeat pass
      if (meta.endingStopOrDiscontinue) {
        activeEndingAllowed = null;
      }
      idx++;
      continue;
    }

    order.push(idx);

    const isEndingDone = meta.endingStopOrDiscontinue;
    if (meta.backwardRepeatTimes >= 2) {
      const taken = backwardTakenCount.get(idx) ?? 0;
      const neededBackJumps = meta.backwardRepeatTimes - 1;
      if (taken < neededBackJumps) {
        backwardTakenCount.set(idx, taken + 1);
        pass = taken + 2;
        activeEndingAllowed = null;
        idx = sectionStart;
        continue;
      } else {
        // Finished this repeat block; advance sectionStart past it
        pass = 1;
        sectionStart = idx + 1;
        activeEndingAllowed = null;
        idx++;
        continue;
      }
    }

    if (isEndingDone) {
      activeEndingAllowed = null;
    }
    idx++;
  }

  return order;
}

export interface TempoEvent {
  qBeat: number;
  bpm: number;
}

export class QuarterBeatTempoMap {
  private readonly events: Array<{ qBeat: number; bpm: number; timeSec: number }>;

  constructor(rawEvents: TempoEvent[]) {
    const sorted = [...rawEvents]
      .filter((e) => Number.isFinite(e.qBeat) && Number.isFinite(e.bpm) && e.bpm >= 15 && e.bpm <= 360)
      .sort((a, b) => a.qBeat - b.qBeat);

    const deduped: TempoEvent[] = [];
    for (const ev of sorted) {
      const q = Math.max(0, ev.qBeat);
      if (deduped.length > 0 && Math.abs(deduped[deduped.length - 1].qBeat - q) < 1e-4) {
        deduped[deduped.length - 1] = { qBeat: q, bpm: ev.bpm };
      } else {
        deduped.push({ qBeat: q, bpm: ev.bpm });
      }
    }

    if (deduped.length === 0 || deduped[0].qBeat > 0) {
      deduped.unshift({ qBeat: 0, bpm: deduped[0]?.bpm ?? 120 });
    }

    this.events = [];
    let curSec = 0;
    let prevQ = 0;
    let prevBpm = deduped[0].bpm;

    for (const ev of deduped) {
      curSec += ((ev.qBeat - prevQ) * 60) / prevBpm;
      this.events.push({ qBeat: ev.qBeat, bpm: ev.bpm, timeSec: curSec });
      prevQ = ev.qBeat;
      prevBpm = ev.bpm;
    }
  }

  get initialBpm(): number {
    return Math.round(this.events[0]?.bpm ?? 120);
  }

  get hasChanges(): boolean {
    if (this.events.length <= 1) return false;
    const first = this.events[0].bpm;
    return this.events.some((e) => Math.abs(e.bpm - first) >= 1.5);
  }

  weightedBpm(totalQBeats: number): number {
    if (this.events.length <= 1 || totalQBeats <= 0) return this.initialBpm;
    const totalSec = this.beatToSec(totalQBeats);
    if (totalSec <= 0.01) return this.initialBpm;
    return Math.max(20, Math.min(300, Math.round((totalQBeats * 60) / totalSec)));
  }

  beatToSec(qBeat: number): number {
    if (qBeat <= 0) return 0;
    let chosen = this.events[0];
    for (let i = 1; i < this.events.length; i++) {
      if (this.events[i].qBeat <= qBeat) {
        chosen = this.events[i];
      } else {
        break;
      }
    }
    return chosen.timeSec + ((qBeat - chosen.qBeat) * 60) / chosen.bpm;
  }
}

export function computeMedianMidi(notes: RawScoreNote[]): {
  medianMidi: number;
  minMidi: number;
  maxMidi: number;
} {
  if (notes.length === 0) {
    return { medianMidi: 60, minMidi: 60, maxMidi: 60 };
  }
  const midis = notes.map((n) => n.midi).sort((a, b) => a - b);
  const mid = midis[Math.floor(midis.length / 2)];
  return {
    medianMidi: mid,
    minMidi: midis[0],
    maxMidi: midis[midis.length - 1],
  };
}

export function applySustainPedalRegions(
  notes: RawScoreNote[],
  pedalIntervals: Array<[number, number]>,
  maxExtendSec = 2.2
): RawScoreNote[] {
  if (pedalIntervals.length === 0 || notes.length === 0) return notes;

  const sorted = [...notes].sort((a, b) => a.startSec - b.startSec || a.midi - b.midi);
  const nextSamePitchStart = new Map<number, number>();
  const nextStartByIndex = new Float64Array(sorted.length);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const key = sorted[i].staff * 1000 + sorted[i].midi;
    nextStartByIndex[i] = nextSamePitchStart.get(key) ?? Infinity;
    nextSamePitchStart.set(key, sorted[i].startSec);
  }

  return sorted.map((n, idx) => {
    const noteEnd = n.startSec + n.durationSec;
    for (const [pStart, pEnd] of pedalIntervals) {
      if (pEnd <= noteEnd) continue;
      if (n.startSec <= pEnd && noteEnd >= pStart - 0.04) {
        const cappedTarget = Math.min(
          pEnd,
          n.startSec + Math.max(n.durationSec, maxExtendSec),
          nextStartByIndex[idx] - 0.015
        );
        if (cappedTarget > noteEnd + 0.02) {
          return {
            ...n,
            durationSec: cappedTarget - n.startSec,
          };
        }
      }
    }
    return n;
  });
}

function parseXmlDocument(xmlText: string): Document {
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser is required to parse MusicXML.');
  }
  const cleanXml = xmlText.replace(/^\uFEFF/, '').trim();
  const doc = new DOMParser().parseFromString(cleanXml, 'application/xml');
  const errNode = doc.querySelector('parsererror');
  if (errNode) {
    throw new Error(`Invalid MusicXML document: ${errNode.textContent?.slice(0, 140) ?? 'parse error'}`);
  }
  return doc;
}

function extractTempoFromDirection(dirEl: Element): number | null {
  const soundEl = directChild(dirEl, 'sound');
  if (soundEl?.hasAttribute('tempo')) {
    const val = parseFloat(soundEl.getAttribute('tempo') ?? '');
    if (Number.isFinite(val) && val >= 15 && val <= 360) return val;
  }

  const dirTypes = directChildren(dirEl, 'direction-type');
  for (const dt of dirTypes) {
    const met = directChild(dt, 'metronome');
    if (!met) continue;
    const beatUnit = directChildText(met, 'beat-unit') || 'quarter';
    const hasDot = directChild(met, 'beat-unit-dot') !== null;
    const perMinStr = directChildText(met, 'per-minute').replace(/[^\d.]/g, '');
    const perMin = parseFloat(perMinStr);
    if (Number.isFinite(perMin) && perMin >= 15 && perMin <= 360) {
      const unitQ = (BEAT_UNIT_QUARTERS[beatUnit] ?? 1) * (hasDot ? 1.5 : 1);
      return perMin * unitQ;
    }
  }

  return null;
}

export function parseMusicXmlString(
  xmlText: string,
  fileName: string,
  options?: { expandRepeats?: boolean; sourceFormat?: ScoreSourceFormat }
): ParsedScore {
  const expandRepeats = options?.expandRepeats ?? true;
  const sourceFormat = options?.sourceFormat ?? 'musicxml';
  const doc = parseXmlDocument(xmlText);
  const warnings: string[] = [];

  const root = doc.documentElement;
  if (root.localName === 'score-timewise' || root.tagName === 'score-timewise') {
    warnings.push('Converted timewise MusicXML layout automatically.');
  }

  // Extract score title & composer (checking <work>, <movement-title>, <identification>, and MuseScore <credit> blocks)
  const workEl = directChild(root, 'work');
  let title =
    (workEl ? directChildText(workEl, 'work-title') : '') ||
    directChildText(root, 'movement-title');

  let composer = '';
  const identEl = directChild(root, 'identification');
  if (identEl) {
    for (const cr of directChildren(identEl, 'creator')) {
      const cType = (cr.getAttribute('type') ?? '').toLowerCase();
      if (cType === 'composer' || cType === 'lyricist' || cType === 'arranger' || !composer) {
        const txt = cr.textContent?.trim() ?? '';
        if (txt && (cType === 'composer' || !composer)) {
          composer = txt;
        }
      }
    }
  }

  for (const creditEl of directChildren(root, 'credit')) {
    const cType = directChildText(creditEl, 'credit-type').toLowerCase();
    const words = directChildren(creditEl, 'credit-words')
      .map((w) => w.textContent?.trim() ?? '')
      .filter(Boolean)
      .join(' ')
      .trim();
    if (!words) continue;
    if (!title && cType === 'title') title = words;
    if (!composer && cType === 'composer') composer = words;
  }

  // Catalog parts from <part-list>
  const partMetaMap = new Map<
    string,
    { name: string; instrumentName?: string; midiProgram?: number; isPercussion: boolean }
  >();
  const partListEl = directChild(root, 'part-list');
  if (partListEl) {
    for (const sp of directChildren(partListEl, 'score-part')) {
      const id = sp.getAttribute('id') ?? '';
      if (!id) continue;
      const partName =
        directChildText(sp, 'part-name') ||
        directChildText(sp, 'part-abbreviation') ||
        id;
      const scoreInst = directChild(sp, 'score-instrument');
      const instrumentName = scoreInst ? directChildText(scoreInst, 'instrument-name') : undefined;
      const midiInst = directChild(sp, 'midi-instrument');
      const unpitchedChannel = midiInst ? parseInt(directChildText(midiInst, 'midi-channel'), 10) : NaN;
      const rawProg = midiInst ? parseInt(directChildText(midiInst, 'midi-program'), 10) : NaN;
      const midiProgram = Number.isFinite(rawProg) ? Math.max(0, rawProg - 1) : undefined;
      const isPercussion =
        unpitchedChannel === 10 ||
        /\b(drum|percussion|cymbal|timpani|snare)\b/i.test(`${partName} ${instrumentName ?? ''}`);

      partMetaMap.set(id, {
        name: partName,
        ...(instrumentName ? { instrumentName } : {}),
        ...(midiProgram !== undefined ? { midiProgram } : {}),
        isPercussion,
      });
    }
  }

  const partEls = directChildren(root, 'part');
  if (partEls.length === 0) {
    throw new Error('No <part> elements found in MusicXML score.');
  }

  // Unroll repeats consistently using the first part's measure repeat structure
  const firstPartMeasures = directChildren(partEls[0], 'measure');
  const repeatMetas = firstPartMeasures.map(inspectMeasureRepeat);
  const measureOrder = unrollMeasureIndices(repeatMetas, expandRepeats);

  // First pass across all parts: collect global time signature, key signature, and tempo map in quarter-beats
  let globalTimeSig: [number, number] | null = null;
  let globalKeyFifths: number | null = null;
  const tempoEvents: TempoEvent[] = [];

  for (const partEl of partEls) {
    const measures = directChildren(partEl, 'measure');
    // Pre-scan divisions & time signature sequentially per measure index so repeats jump with valid state
    const measureDivisions = new Array<number>(measures.length);
    const measureNominalQ = new Array<number>(measures.length);
    let curDiv = 1;
    let curBeats = 4;
    let curBeatType = 4;

    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const mEl = measures[mIdx];
      for (const attr of directChildren(mEl, 'attributes')) {
        const divTxt = directChildText(attr, 'divisions');
        if (divTxt) {
          const parsedDiv = parseFloat(divTxt);
          if (Number.isFinite(parsedDiv) && parsedDiv > 0) curDiv = parsedDiv;
        }
        const timeEl = directChild(attr, 'time');
        if (timeEl) {
          const b = parseInt(directChildText(timeEl, 'beats'), 10);
          const bt = parseInt(directChildText(timeEl, 'beat-type'), 10);
          if (Number.isFinite(b) && b > 0 && Number.isFinite(bt) && bt > 0) {
            curBeats = b;
            curBeatType = bt;
            if (!globalTimeSig) globalTimeSig = [b, bt];
          }
        }
        const keyEl = directChild(attr, 'key');
        if (keyEl && globalKeyFifths === null) {
          const fifths = parseInt(directChildText(keyEl, 'fifths'), 10);
          if (Number.isFinite(fifths)) globalKeyFifths = fifths;
        }
      }
      measureDivisions[mIdx] = curDiv;
      measureNominalQ[mIdx] = (curBeats * 4) / curBeatType;
    }

    let timelineQ = 0;
    for (const mIdx of measureOrder) {
      const mEl = measures[mIdx];
      if (!mEl) continue;
      const div = measureDivisions[mIdx] || 1;
      let cursorQ = 0;
      let maxCursorQ = 0;

      for (let c = 0; c < mEl.children.length; c++) {
        const child = mEl.children[c];
        const tag = child.localName || child.tagName;
        if (tag === 'direction') {
          const offsetTicks = parseFloat(directChildText(child, 'offset') || '0') || 0;
          const bpm = extractTempoFromDirection(child);
          if (bpm !== null) {
            tempoEvents.push({
              qBeat: Math.max(0, timelineQ + cursorQ + offsetTicks / div),
              bpm,
            });
          }
        } else if (tag === 'sound' && child.hasAttribute('tempo')) {
          const bpm = parseFloat(child.getAttribute('tempo') ?? '');
          if (Number.isFinite(bpm) && bpm >= 15 && bpm <= 360) {
            tempoEvents.push({ qBeat: Math.max(0, timelineQ + cursorQ), bpm });
          }
        } else if (tag === 'note') {
          const isGrace = directChild(child, 'grace') !== null;
          const isChord = directChild(child, 'chord') !== null;
          const durTicks = parseFloat(directChildText(child, 'duration') || '0') || 0;
          if (!isGrace && !isChord) {
            cursorQ += durTicks / div;
            if (cursorQ > maxCursorQ) maxCursorQ = cursorQ;
          }
        } else if (tag === 'backup') {
          const durTicks = parseFloat(directChildText(child, 'duration') || '0') || 0;
          cursorQ = Math.max(0, cursorQ - durTicks / div);
        } else if (tag === 'forward') {
          const durTicks = parseFloat(directChildText(child, 'duration') || '0') || 0;
          cursorQ += durTicks / div;
          if (cursorQ > maxCursorQ) maxCursorQ = cursorQ;
        }
      }

      timelineQ += maxCursorQ > 0 ? maxCursorQ : measureNominalQ[mIdx];
    }
  }

  const tempoMap = new QuarterBeatTempoMap(tempoEvents);
  let maxScoreQBeat = 0;

  // Second pass: parse notes, ties, articulations, fingerings, and pedal per part
  interface QBeatNote {
    midi: number;
    startQ: number;
    durQ: number;
    articulationScale: number;
    isGrace: boolean;
    velocity: number;
    staff: number;
    voice: number;
    finger?: 1 | 2 | 3 | 4 | 5;
  }

  const parsedParts: ParsedPart[] = [];

  for (let pIdx = 0; pIdx < partEls.length; pIdx++) {
    const partEl = partEls[pIdx];
    const partId = partEl.getAttribute('id') ?? `P${pIdx + 1}`;
    const meta = partMetaMap.get(partId) ?? {
      name: `Part ${pIdx + 1}`,
      isPercussion: false,
    };

    const measures = directChildren(partEl, 'measure');
    const measureDivisions = new Array<number>(measures.length);
    const measureNominalQ = new Array<number>(measures.length);
    const measureChromaticShift = new Array<number>(measures.length);
    let curDiv = 1;
    let curBeats = 4;
    let curBeatType = 4;
    let curTranspose = 0;
    let maxStavesDeclared = 1;

    for (let mIdx = 0; mIdx < measures.length; mIdx++) {
      const mEl = measures[mIdx];
      for (const attr of directChildren(mEl, 'attributes')) {
        const divTxt = directChildText(attr, 'divisions');
        if (divTxt) {
          const d = parseFloat(divTxt);
          if (Number.isFinite(d) && d > 0) curDiv = d;
        }
        const stavesTxt = directChildText(attr, 'staves');
        if (stavesTxt) {
          const st = parseInt(stavesTxt, 10);
          if (Number.isFinite(st) && st > maxStavesDeclared) maxStavesDeclared = st;
        }
        const timeEl = directChild(attr, 'time');
        if (timeEl) {
          const b = parseInt(directChildText(timeEl, 'beats'), 10);
          const bt = parseInt(directChildText(timeEl, 'beat-type'), 10);
          if (Number.isFinite(b) && b > 0 && Number.isFinite(bt) && bt > 0) {
            curBeats = b;
            curBeatType = bt;
          }
        }
        const trEl = directChild(attr, 'transpose');
        if (trEl) {
          const chrom = parseInt(directChildText(trEl, 'chromatic') || '0', 10) || 0;
          const oct = parseInt(directChildText(trEl, 'octave-change') || '0', 10) || 0;
          curTranspose = chrom + oct * 12;
        }
      }
      measureDivisions[mIdx] = curDiv;
      measureNominalQ[mIdx] = (curBeats * 4) / curBeatType;
      measureChromaticShift[mIdx] = curTranspose;
    }

    const qNotes: QBeatNote[] = [];
    const openTies = new Map<string, number>(); // key `${staff}:${midi}` -> index in qNotes
    const pedalRegionsQ: Array<[number, number]> = [];
    let openPedalStartQ: number | null = null;
    let currentVelocity = 0.76;
    let timelineQ = 0;
    let maxObservedStaff = maxStavesDeclared;

    for (const mIdx of measureOrder) {
      const mEl = measures[mIdx];
      if (!mEl) continue;
      const div = measureDivisions[mIdx] || 1;
      const transposeShift = measureChromaticShift[mIdx] || 0;
      let cursorQ = 0;
      let maxCursorQ = 0;
      let lastNonChordStartQ = 0;

      for (let c = 0; c < mEl.children.length; c++) {
        const child = mEl.children[c];
        const tag = child.localName || child.tagName;

        if (tag === 'backup') {
          const durTicks = parseFloat(directChildText(child, 'duration') || '0') || 0;
          cursorQ = Math.max(0, cursorQ - durTicks / div);
          lastNonChordStartQ = cursorQ;
        } else if (tag === 'forward') {
          const durTicks = parseFloat(directChildText(child, 'duration') || '0') || 0;
          cursorQ += durTicks / div;
          lastNonChordStartQ = cursorQ;
          if (cursorQ > maxCursorQ) maxCursorQ = cursorQ;
        } else if (tag === 'direction') {
          const offsetTicks = parseFloat(directChildText(child, 'offset') || '0') || 0;
          const eventQ = Math.max(0, timelineQ + cursorQ + offsetTicks / div);
          const soundEl = directChild(child, 'sound');
          if (soundEl?.hasAttribute('dynamics')) {
            const dynVal = parseFloat(soundEl.getAttribute('dynamics') ?? '');
            if (Number.isFinite(dynVal) && dynVal > 0) {
              currentVelocity = Math.max(0.2, Math.min(0.98, dynVal / 115));
            }
          }
          for (const dt of directChildren(child, 'direction-type')) {
            const dynEl = directChild(dt, 'dynamics');
            if (dynEl && dynEl.children.length > 0) {
              const dynName = (dynEl.children[0].localName || dynEl.children[0].tagName).toLowerCase();
              if (DYNAMIC_VELOCITY[dynName] !== undefined) {
                currentVelocity = DYNAMIC_VELOCITY[dynName];
              }
            }
            const pedEl = directChild(dt, 'pedal');
            if (pedEl) {
              const pType = pedEl.getAttribute('type') ?? '';
              if (pType === 'start') {
                if (openPedalStartQ === null) openPedalStartQ = eventQ;
              } else if (pType === 'change') {
                if (openPedalStartQ !== null && eventQ > openPedalStartQ) {
                  pedalRegionsQ.push([openPedalStartQ, eventQ]);
                }
                openPedalStartQ = eventQ;
              } else if (pType === 'stop') {
                if (openPedalStartQ !== null && eventQ > openPedalStartQ) {
                  pedalRegionsQ.push([openPedalStartQ, eventQ]);
                }
                openPedalStartQ = null;
              }
            }
          }
        } else if (tag === 'note') {
          const isRest = directChild(child, 'rest') !== null;
          const isUnpitched = directChild(child, 'unpitched') !== null;
          const isGrace = directChild(child, 'grace') !== null;
          const isChord = directChild(child, 'chord') !== null;
          const durTicks = parseFloat(directChildText(child, 'duration') || '0') || 0;
          const durQ = isGrace ? 0 : durTicks / div;

          const noteStartQ = timelineQ + (isChord ? lastNonChordStartQ : cursorQ);
          if (!isChord && !isGrace) {
            lastNonChordStartQ = cursorQ;
            cursorQ += durQ;
            if (cursorQ > maxCursorQ) maxCursorQ = cursorQ;
          }

          if (isRest || isUnpitched || meta.isPercussion) continue;

          const pitchEl = directChild(child, 'pitch');
          if (!pitchEl) continue;
          const step = directChildText(pitchEl, 'step').toUpperCase();
          const baseSemi = STEP_TO_SEMITONE[step];
          if (baseSemi === undefined) continue;
          const alter = Math.round(parseFloat(directChildText(pitchEl, 'alter') || '0') || 0);
          const octave = parseInt(directChildText(pitchEl, 'octave') || '4', 10);
          const midi = (octave + 1) * 12 + baseSemi + alter + transposeShift;
          if (!Number.isInteger(midi) || midi < 21 || midi > 108) continue;

          const staffNum = Math.max(1, parseInt(directChildText(child, 'staff') || '1', 10) || 1);
          if (staffNum > maxObservedStaff) maxObservedStaff = staffNum;
          const voiceNum = Math.max(1, parseInt(directChildText(child, 'voice') || '1', 10) || 1);

          // Check ties (<tie type="start|stop"/> and <notations><tied type="start|stop"/>)
          let tieStart = false;
          let tieStop = false;
          for (const tieEl of directChildren(child, 'tie')) {
            const t = tieEl.getAttribute('type');
            if (t === 'start') tieStart = true;
            if (t === 'stop') tieStop = true;
          }

          let articulationScale = 0.95;
          let finger: 1 | 2 | 3 | 4 | 5 | undefined;
          let velocity = currentVelocity;

          const notationsEl = directChild(child, 'notations');
          if (notationsEl) {
            for (const tiedEl of directChildren(notationsEl, 'tied')) {
              const t = tiedEl.getAttribute('type');
              if (t === 'start') tieStart = true;
              if (t === 'stop') tieStop = true;
            }
            const artEl = directChild(notationsEl, 'articulations');
            if (artEl) {
              if (directChild(artEl, 'staccatissimo')) articulationScale = 0.38;
              else if (directChild(artEl, 'staccato')) articulationScale = 0.55;
              else if (directChild(artEl, 'tenuto')) articulationScale = 0.99;
              if (directChild(artEl, 'accent') || directChild(artEl, 'strong-accent')) {
                velocity = Math.min(0.98, velocity + 0.1);
              }
            }
            const techEl = directChild(notationsEl, 'technical');
            if (techEl) {
              const fVal = parseInt(directChildText(techEl, 'fingering'), 10);
              if (fVal >= 1 && fVal <= 5) {
                finger = fVal as 1 | 2 | 3 | 4 | 5;
              }
            }
          }

          const tieKey = `${staffNum}:${midi}`;
          if (tieStop && openTies.has(tieKey)) {
            const prevIdx = openTies.get(tieKey)!;
            const prevNote = qNotes[prevIdx];
            const prevEndQ = prevNote.startQ + prevNote.durQ;
            if (Math.abs(noteStartQ - prevEndQ) <= 0.15) {
              prevNote.durQ = noteStartQ + durQ - prevNote.startQ;
              prevNote.articulationScale = articulationScale;
              if (!tieStart) {
                openTies.delete(tieKey);
              }
              continue;
            }
            openTies.delete(tieKey);
          }

          const newIdx = qNotes.length;
          qNotes.push({
            midi,
            startQ: noteStartQ,
            durQ,
            articulationScale,
            isGrace,
            velocity,
            staff: staffNum,
            voice: voiceNum,
            ...(finger !== undefined ? { finger } : {}),
          });

          if (tieStart && !isGrace) {
            openTies.set(tieKey, newIdx);
          }
        }
      }

      timelineQ += maxCursorQ > 0 ? maxCursorQ : measureNominalQ[mIdx];
    }

    if (openPedalStartQ !== null && timelineQ > openPedalStartQ) {
      pedalRegionsQ.push([openPedalStartQ, timelineQ]);
    }
    if (timelineQ > maxScoreQBeat) maxScoreQBeat = timelineQ;

    // Convert quarter-beat timestamps to exact real-time seconds via QuarterBeatTempoMap
    const rawSecNotes: RawScoreNote[] = qNotes.map((qn) => {
      if (qn.isGrace) {
        const anchorSec = tempoMap.beatToSec(qn.startQ);
        const startSec = Math.max(0, anchorSec - 0.055);
        return {
          midi: qn.midi,
          startSec,
          durationSec: 0.052,
          velocity: Math.max(0.25, qn.velocity - 0.06),
          staff: qn.staff,
          voice: qn.voice,
          ...(qn.finger !== undefined ? { finger: qn.finger } : {}),
        };
      }
      const startSec = tempoMap.beatToSec(qn.startQ);
      const endSec = tempoMap.beatToSec(qn.startQ + Math.max(0.03, qn.durQ));
      const shapedDur = Math.max(0.04, (endSec - startSec) * qn.articulationScale);
      return {
        midi: qn.midi,
        startSec,
        durationSec: shapedDur,
        velocity: qn.velocity,
        staff: qn.staff,
        voice: qn.voice,
        ...(qn.finger !== undefined ? { finger: qn.finger } : {}),
      };
    });

    const pedalIntervalsSec: Array<[number, number]> = pedalRegionsQ.map(([a, b]) => [
      tempoMap.beatToSec(a),
      tempoMap.beatToSec(b),
    ]);

    const pedaledNotes = applySustainPedalRegions(rawSecNotes, pedalIntervalsSec);
    const { medianMidi, minMidi, maxMidi } = computeMedianMidi(pedaledNotes);
    const role = classifyPartRole({
      name: meta.name,
      instrumentName: meta.instrumentName,
      midiProgram: meta.midiProgram,
      staves: maxObservedStaff,
      isPercussion: meta.isPercussion,
      medianMidi,
    });

    parsedParts.push({
      id: partId,
      name: meta.name,
      ...(meta.instrumentName ? { instrumentName: meta.instrumentName } : {}),
      ...(meta.midiProgram !== undefined ? { midiProgram: meta.midiProgram } : {}),
      role,
      staves: maxObservedStaff,
      isPercussion: meta.isPercussion,
      medianMidi,
      minMidi,
      maxMidi,
      notes: pedaledNotes,
    });
  }

  return {
    sourceFormat,
    fileName,
    title,
    composer,
    initialBpm: tempoMap.initialBpm,
    weightedBpm: tempoMap.weightedBpm(maxScoreQBeat),
    hasTempoChanges: tempoMap.hasChanges,
    timeSignature: globalTimeSig ?? [4, 4],
    keyFifths: globalKeyFifths ?? 0,
    parts: parsedParts,
    warnings,
  };
}
