import {
  applySustainPedalRegions,
  classifyPartRole,
  computeMedianMidi,
  QuarterBeatTempoMap,
  unrollMeasureIndices,
  type TempoEvent,
} from './musicXmlParser';
import type { ParsedPart, ParsedScore, RawScoreNote, ScoreSourceFormat } from './scoreTypes';

const DURATION_TYPE_QUARTERS: Record<string, number> = {
  long: 16,
  breve: 8,
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  '16th': 0.25,
  '32nd': 0.125,
  '64th': 0.0625,
  '128th': 0.03125,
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

function parseFractionToQuarters(fractionText: string): number | null {
  const m = fractionText.trim().match(/^(-?\d+)\s*\/\s*(\d+)$/);
  if (!m) return null;
  const num = parseInt(m[1], 10);
  const den = parseInt(m[2], 10);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den === 0) return null;
  // MuseScore fractions are fractions of a whole note (1/4 = 1 quarter beat)
  return (num * 4) / den;
}

function computeElementDurationQ(
  el: Element,
  measureNominalQ: number,
  tupletFactor: number
): number {
  const durFractionTxt = directChildText(el, 'duration');
  if (durFractionTxt) {
    const fracQ = parseFractionToQuarters(durFractionTxt);
    if (fracQ !== null && fracQ > 0) {
      return fracQ * tupletFactor;
    }
  }

  const durType = directChildText(el, 'durationType');
  if (durType === 'measure') {
    return measureNominalQ * tupletFactor;
  }
  let baseQ = DURATION_TYPE_QUARTERS[durType] ?? 1;
  const dots = parseInt(directChildText(el, 'dots') || '0', 10) || 0;
  let dotMult = 1;
  let add = 0.5;
  for (let d = 0; d < dots; d++) {
    dotMult += add;
    add *= 0.5;
  }
  baseQ *= dotMult;
  return baseQ * tupletFactor;
}

function isGraceChord(chordEl: Element): boolean {
  for (let i = 0; i < chordEl.children.length; i++) {
    const tag = chordEl.children[i].localName || chordEl.children[i].tagName;
    if (
      tag === 'appoggiatura' ||
      tag === 'acciaccatura' ||
      tag.startsWith('grace')
    ) {
      return true;
    }
  }
  return false;
}

function hasTieStart(noteEl: Element): boolean {
  if (directChild(noteEl, 'Tie') !== null) return true;
  for (const sp of directChildren(noteEl, 'Spanner')) {
    if (sp.getAttribute('type') === 'Tie' && directChild(sp, 'next') !== null) {
      return true;
    }
  }
  return false;
}

function hasTieStop(noteEl: Element): boolean {
  for (const sp of directChildren(noteEl, 'Spanner')) {
    if (sp.getAttribute('type') === 'Tie' && directChild(sp, 'prev') !== null) {
      return true;
    }
  }
  return false;
}

export function parseMscxString(
  xmlText: string,
  fileName: string,
  options?: { expandRepeats?: boolean; sourceFormat?: ScoreSourceFormat }
): ParsedScore {
  const expandRepeats = options?.expandRepeats ?? true;
  const sourceFormat = options?.sourceFormat ?? 'mscx';
  if (typeof DOMParser === 'undefined') {
    throw new Error('DOMParser is required to parse MuseScore .mscx XML.');
  }

  const doc = new DOMParser().parseFromString(xmlText.replace(/^\uFEFF/, '').trim(), 'application/xml');
  const errNode = doc.querySelector('parsererror');
  if (errNode) {
    throw new Error(`Invalid MuseScore XML: ${errNode.textContent?.slice(0, 140) ?? 'parse error'}`);
  }

  const root = doc.documentElement;
  const scoreEl =
    root.localName === 'Score' || root.tagName === 'Score'
      ? root
      : directChild(root, 'Score') ?? root;

  const warnings: string[] = [];
  const division = parseInt(directChildText(scoreEl, 'Division') || '480', 10) || 480;

  let title = '';
  let composer = '';
  for (const meta of directChildren(scoreEl, 'metaTag')) {
    const name = (meta.getAttribute('name') ?? '').toLowerCase();
    const val = meta.textContent?.trim() ?? '';
    if (!val) continue;
    if (name === 'worktitle' && !title) title = val;
    if ((name === 'composer' || name === 'arranger') && !composer) composer = val;
  }

  // Also check top VBox text frames inside Staff 1 (where MuseScore users often edit visible title/composer)
  const allStaffContentEls = directChildren(scoreEl, 'Staff').filter(
    (s) => directChildren(s, 'Measure').length > 0
  );
  if (allStaffContentEls.length === 0) {
    throw new Error('No <Staff> measure blocks found in MuseScore file.');
  }

  for (const vbox of directChildren(allStaffContentEls[0], 'VBox')) {
    for (const txtEl of directChildren(vbox, 'Text')) {
      const style = directChildText(txtEl, 'style').toLowerCase();
      const textVal = directChildText(txtEl, 'text');
      if (!textVal) continue;
      if (!title && style.includes('title') && !style.includes('subtitle')) {
        title = textVal;
      } else if (!composer && (style.includes('composer') || style.includes('lyricist'))) {
        composer = textVal;
      }
    }
  }

  const staffContentById = new Map<string, Element>();
  allStaffContentEls.forEach((stEl, idx) => {
    const id = stEl.getAttribute('id') ?? String(idx + 1);
    staffContentById.set(id, stEl);
  });

  // Map <Part> declarations to their constituent <Staff id="..."/> streams
  interface PartDef {
    id: string;
    name: string;
    instrumentName?: string;
    midiProgram?: number;
    isPercussion: boolean;
    staffIds: string[];
  }

  const partDefs: PartDef[] = [];
  const partDeclEls = directChildren(scoreEl, 'Part');
  let nextAutoStaffIdx = 1;

  for (let pIdx = 0; pIdx < partDeclEls.length; pIdx++) {
    const pEl = partDeclEls[pIdx];
    const staffDeclEls = directChildren(pEl, 'Staff');
    const staffIds = staffDeclEls.map((s) => {
      const explicit = s.getAttribute('id');
      const resolved = explicit ?? String(nextAutoStaffIdx);
      nextAutoStaffIdx++;
      return resolved;
    });
    if (staffIds.length === 0) continue;

    const instEl = directChild(pEl, 'Instrument');
    const trackName =
      directChildText(pEl, 'trackName') ||
      (instEl ? directChildText(instEl, 'longName') || directChildText(instEl, 'trackName') : '') ||
      `Part ${pIdx + 1}`;
    const instrumentName = instEl ? directChildText(instEl, 'longName') : undefined;
    const chanEl = instEl ? directChild(instEl, 'Channel') : null;
    const progVal = chanEl ? parseInt(chanEl.getAttribute('program') ?? directChildText(chanEl, 'program'), 10) : NaN;
    const midiProgram = Number.isFinite(progVal) ? progVal : undefined;
    const isPercussion =
      (instEl ? directChild(instEl, 'Drum') !== null || directChildText(instEl, 'useDrumset') === '1' : false) ||
      /\b(drum|percussion|timpani|cymbal)\b/i.test(`${trackName} ${instrumentName ?? ''}`);

    partDefs.push({
      id: `P${pIdx + 1}`,
      name: trackName.replace(/\n+/g, ' ').trim(),
      ...(instrumentName ? { instrumentName: instrumentName.replace(/\n+/g, ' ').trim() } : {}),
      ...(midiProgram !== undefined ? { midiProgram } : {}),
      isPercussion,
      staffIds,
    });
  }

  if (partDefs.length === 0) {
    partDefs.push({
      id: 'P1',
      name: 'Piano',
      isPercussion: false,
      staffIds: Array.from(staffContentById.keys()),
    });
  }

  // Inspect primary staff measures for global time signature, key signature, repeat structure, and tempo map
  const primaryMeasures = directChildren(allStaffContentEls[0], 'Measure');
  const measureNominalQ = new Array<number>(primaryMeasures.length);
  let curSigN = 4;
  let curSigD = 4;
  let globalTimeSig: [number, number] | null = null;
  let globalKeyFifths: number | null = null;

  const repeatMetas = primaryMeasures.map((mEl, mIdx) => {
    // Check measure len override (pickup / anacrusis measures in MuseScore use `len="1/4"`)
    const lenAttr = mEl.getAttribute('len');
    for (const vEl of directChildren(mEl, 'voice')) {
      const tsEl = directChild(vEl, 'TimeSig');
      if (tsEl) {
        const n = parseInt(directChildText(tsEl, 'sigN'), 10);
        const d = parseInt(directChildText(tsEl, 'sigD'), 10);
        if (Number.isFinite(n) && n > 0 && Number.isFinite(d) && d > 0) {
          curSigN = n;
          curSigD = d;
          if (!globalTimeSig) globalTimeSig = [n, d];
        }
      }
      const ksEl = directChild(vEl, 'KeySig');
      if (ksEl && globalKeyFifths === null) {
        const acc = parseInt(
          directChildText(ksEl, 'concertKey') || directChildText(ksEl, 'accidental'),
          10
        );
        if (Number.isFinite(acc)) globalKeyFifths = acc;
      }
    }

    const customLenQ = lenAttr ? parseFractionToQuarters(lenAttr) : null;
    measureNominalQ[mIdx] = customLenQ && customLenQ > 0 ? customLenQ : (curSigN * 4) / curSigD;

    const forwardRepeat = directChild(mEl, 'startRepeat') !== null;
    const endRepTxt = directChildText(mEl, 'endRepeat');
    const endRepVal = endRepTxt ? parseInt(endRepTxt, 10) : directChild(mEl, 'endRepeat') ? 2 : 0;
    const backwardRepeatTimes = Number.isFinite(endRepVal) && endRepVal >= 2 ? Math.min(endRepVal, 6) : 0;

    const endingNumbers: number[] = [];
    let endingStopOrDiscontinue = false;

    for (const vEl of directChildren(mEl, 'voice')) {
      for (const sp of directChildren(vEl, 'Spanner')) {
        if (sp.getAttribute('type') === 'Volta') {
          const voltaEl = directChild(sp, 'Volta');
          if (voltaEl && directChild(sp, 'next') !== null) {
            const endingsEl = directChild(voltaEl, 'endings');
            const nums = (endingsEl?.textContent ?? '')
              .split(/[,\s]+/)
              .map((s) => parseInt(s, 10))
              .filter((n) => Number.isFinite(n) && n > 0);
            endingNumbers.push(...nums);
          }
          if (directChild(sp, 'prev') !== null) {
            endingStopOrDiscontinue = true;
          }
        }
      }
    }

    return {
      forwardRepeat,
      backwardRepeatTimes,
      endingNumbers,
      endingStopOrDiscontinue,
    };
  });

  const measureOrder = unrollMeasureIndices(repeatMetas, expandRepeats);

  // Collect tempo events across all staves in unrolled measure order
  const tempoEvents: TempoEvent[] = [];
  for (const stEl of allStaffContentEls) {
    const measures = directChildren(stEl, 'Measure');
    let timelineQ = 0;
    for (const mIdx of measureOrder) {
      const mEl = measures[mIdx];
      const mLenQ = measureNominalQ[mIdx] ?? 4;
      if (!mEl) {
        timelineQ += mLenQ;
        continue;
      }
      for (const vEl of directChildren(mEl, 'voice')) {
        let cursorQ = 0;
        const tupletRatios = new Map<string, number>();
        let activeInlineTuplet = 1;

        for (let i = 0; i < vEl.children.length; i++) {
          const item = vEl.children[i];
          const tag = item.localName || item.tagName;
          if (tag === 'Tempo') {
            const tempoPerSec = parseFloat(directChildText(item, 'tempo'));
            if (Number.isFinite(tempoPerSec) && tempoPerSec > 0.2) {
              tempoEvents.push({ qBeat: Math.max(0, timelineQ + cursorQ), bpm: tempoPerSec * 60 });
            }
          } else if (tag === 'Tuplet') {
            const normal = parseFloat(directChildText(item, 'normalNotes') || '2') || 2;
            const actual = parseFloat(directChildText(item, 'actualNotes') || '3') || 3;
            const ratio = normal / actual;
            const tid = item.getAttribute('id');
            if (tid) tupletRatios.set(tid, ratio);
            else activeInlineTuplet = ratio;
          } else if (tag === 'endTuplet') {
            activeInlineTuplet = 1;
          } else if (tag === 'location') {
            const frac = parseFractionToQuarters(directChildText(item, 'fractions'));
            if (frac !== null) cursorQ = Math.max(0, cursorQ + frac);
          } else if (tag === 'Chord' || tag === 'Rest') {
            if (tag === 'Chord' && isGraceChord(item)) continue;
            const tupRef = directChildText(item, 'Tuplet');
            const factor = (tupRef ? tupletRatios.get(tupRef) : undefined) ?? activeInlineTuplet;
            cursorQ += computeElementDurationQ(item, mLenQ, factor);
          }
        }
      }
      timelineQ += mLenQ;
    }
  }

  const tempoMap = new QuarterBeatTempoMap(tempoEvents);
  let maxScoreQBeat = 0;

  interface QNote {
    midi: number;
    startQ: number;
    durQ: number;
    articulationScale: number;
    isGrace: boolean;
    velocity: number;
    staff: number;
    voice: number;
    finger?: 1 | 2 | 3 | 4 | 5;
    openTie: boolean;
  }

  const parsedParts: ParsedPart[] = [];

  for (const partDef of partDefs) {
    const qNotes: QNote[] = [];
    const pedalRegionsQ: Array<[number, number]> = [];

    for (let sLocalIdx = 0; sLocalIdx < partDef.staffIds.length; sLocalIdx++) {
      const staffId = partDef.staffIds[sLocalIdx];
      const staffEl = staffContentById.get(staffId);
      if (!staffEl) continue;

      const staffNum = sLocalIdx + 1;
      const measures = directChildren(staffEl, 'Measure');
      const openTies = new Map<number, number>(); // midi -> index in qNotes
      let openPedalStartQ: number | null = null;
      let currentVelocity = 0.76;
      let timelineQ = 0;

      for (const mIdx of measureOrder) {
        const mEl = measures[mIdx];
        const mLenQ = measureNominalQ[mIdx] ?? 4;
        if (!mEl) {
          timelineQ += mLenQ;
          continue;
        }

        // MuseScore 3 puts elements inside <voice> children; MuseScore 2 sometimes placed <Chord>/<Rest> directly under <Measure>
        const voiceBlocks = directChildren(mEl, 'voice');
        const effectiveVoices = voiceBlocks.length > 0 ? voiceBlocks : [mEl];

        for (let vIdx = 0; vIdx < effectiveVoices.length; vIdx++) {
          const vEl = effectiveVoices[vIdx];
          let cursorQ = 0;
          const tupletRatios = new Map<string, number>();
          let activeInlineTuplet = 1;

          for (let i = 0; i < vEl.children.length; i++) {
            const item = vEl.children[i];
            const tag = item.localName || item.tagName;

            if (tag === 'Tuplet') {
              const normal = parseFloat(directChildText(item, 'normalNotes') || '2') || 2;
              const actual = parseFloat(directChildText(item, 'actualNotes') || '3') || 3;
              const ratio = normal / actual;
              const tid = item.getAttribute('id');
              if (tid) tupletRatios.set(tid, ratio);
              else activeInlineTuplet = ratio;
            } else if (tag === 'endTuplet') {
              activeInlineTuplet = 1;
            } else if (tag === 'location') {
              const frac = parseFractionToQuarters(directChildText(item, 'fractions'));
              if (frac !== null) cursorQ = Math.max(0, cursorQ + frac);
            } else if (tag === 'tick') {
              const absTick = parseInt(item.textContent?.trim() ?? '', 10);
              if (Number.isFinite(absTick)) {
                // Legacy MuseScore 2 voice reset tick
                const relQ = absTick / division - timelineQ;
                if (relQ >= 0 && relQ <= mLenQ + 0.01) cursorQ = relQ;
              }
            } else if (tag === 'Dynamic') {
              const velVal = parseInt(directChildText(item, 'velocity'), 10);
              if (Number.isFinite(velVal) && velVal > 0) {
                currentVelocity = Math.max(0.2, Math.min(0.98, velVal / 120));
              }
            } else if (tag === 'Spanner' && item.getAttribute('type') === 'Pedal') {
              const evQ = timelineQ + cursorQ;
              if (directChild(item, 'next') !== null) {
                openPedalStartQ = evQ;
              } else if (directChild(item, 'prev') !== null) {
                if (openPedalStartQ !== null && evQ > openPedalStartQ) {
                  pedalRegionsQ.push([openPedalStartQ, evQ]);
                }
                openPedalStartQ = null;
              }
            } else if (tag === 'Rest') {
              const tupRef = directChildText(item, 'Tuplet');
              const factor = (tupRef ? tupletRatios.get(tupRef) : undefined) ?? activeInlineTuplet;
              cursorQ += computeElementDurationQ(item, mLenQ, factor);
            } else if (tag === 'Chord') {
              const grace = isGraceChord(item);
              const tupRef = directChildText(item, 'Tuplet');
              const factor = (tupRef ? tupletRatios.get(tupRef) : undefined) ?? activeInlineTuplet;
              const durQ = grace ? 0 : computeElementDurationQ(item, mLenQ, factor);
              const startQ = timelineQ + cursorQ;
              if (!grace) cursorQ += durQ;

              if (partDef.isPercussion) continue;

              let articulationScale = 0.95;
              for (const art of directChildren(item, 'Articulation')) {
                const sub = directChildText(art, 'subtype').toLowerCase();
                if (sub.includes('staccatissimo')) articulationScale = 0.38;
                else if (sub.includes('staccato')) articulationScale = 0.55;
                else if (sub.includes('tenuto')) articulationScale = 0.99;
              }

              for (const noteEl of directChildren(item, 'Note')) {
                const midi = parseInt(directChildText(noteEl, 'pitch'), 10);
                if (!Number.isInteger(midi) || midi < 21 || midi > 108) continue;

                const veloVal = parseInt(directChildText(noteEl, 'velo'), 10);
                const vel =
                  Number.isFinite(veloVal) && veloVal > 0
                    ? Math.max(0.15, Math.min(0.98, veloVal / 127))
                    : currentVelocity;

                let finger: 1 | 2 | 3 | 4 | 5 | undefined;
                const fingEl = directChild(noteEl, 'Fingering');
                if (fingEl) {
                  const fNum = parseInt(directChildText(fingEl, 'text').trim(), 10);
                  if (fNum >= 1 && fNum <= 5) {
                    finger = fNum as 1 | 2 | 3 | 4 | 5;
                  }
                }

                const tieStart = hasTieStart(noteEl);
                const tieStop = hasTieStop(noteEl);

                // Merge tied continuations even when MuseScore 3 omits explicit <prev> Spanner back-ref
                if (openTies.has(midi)) {
                  const prevIdx = openTies.get(midi)!;
                  const prevNote = qNotes[prevIdx];
                  const prevEndQ = prevNote.startQ + prevNote.durQ;
                  if ((tieStop || prevNote.openTie) && Math.abs(startQ - prevEndQ) <= 0.08) {
                    prevNote.durQ = startQ + durQ - prevNote.startQ;
                    prevNote.articulationScale = articulationScale;
                    prevNote.openTie = tieStart;
                    if (!tieStart) openTies.delete(midi);
                    continue;
                  }
                  openTies.delete(midi);
                }

                const nextIdx = qNotes.length;
                qNotes.push({
                  midi,
                  startQ,
                  durQ,
                  articulationScale,
                  isGrace: grace,
                  velocity: vel,
                  staff: staffNum,
                  voice: vIdx + 1,
                  ...(finger !== undefined ? { finger } : {}),
                  openTie: tieStart && !grace,
                });

                if (tieStart && !grace) {
                  openTies.set(midi, nextIdx);
                }
              }
            }
          }
        }

        timelineQ += mLenQ;
      }

      if (openPedalStartQ !== null && timelineQ > openPedalStartQ) {
        pedalRegionsQ.push([openPedalStartQ, timelineQ]);
      }
      if (timelineQ > maxScoreQBeat) maxScoreQBeat = timelineQ;
    }

    const rawSecNotes: RawScoreNote[] = qNotes.map((qn) => {
      if (qn.isGrace) {
        const anchorSec = tempoMap.beatToSec(qn.startQ);
        return {
          midi: qn.midi,
          startSec: Math.max(0, anchorSec - 0.055),
          durationSec: 0.052,
          velocity: Math.max(0.25, qn.velocity - 0.06),
          staff: qn.staff,
          voice: qn.voice,
          ...(qn.finger !== undefined ? { finger: qn.finger } : {}),
        };
      }
      const startSec = tempoMap.beatToSec(qn.startQ);
      const endSec = tempoMap.beatToSec(qn.startQ + Math.max(0.03, qn.durQ));
      return {
        midi: qn.midi,
        startSec,
        durationSec: Math.max(0.04, (endSec - startSec) * qn.articulationScale),
        velocity: qn.velocity,
        staff: qn.staff,
        voice: qn.voice,
        ...(qn.finger !== undefined ? { finger: qn.finger } : {}),
      };
    });

    const pedalSec: Array<[number, number]> = pedalRegionsQ.map(([a, b]) => [
      tempoMap.beatToSec(a),
      tempoMap.beatToSec(b),
    ]);
    const pedaledNotes = applySustainPedalRegions(rawSecNotes, pedalSec);
    const { medianMidi, minMidi, maxMidi } = computeMedianMidi(pedaledNotes);
    const staves = Math.max(1, partDef.staffIds.length);
    const role = classifyPartRole({
      name: partDef.name,
      instrumentName: partDef.instrumentName,
      midiProgram: partDef.midiProgram,
      staves,
      isPercussion: partDef.isPercussion,
      medianMidi,
    });

    parsedParts.push({
      id: partDef.id,
      name: partDef.name,
      ...(partDef.instrumentName ? { instrumentName: partDef.instrumentName } : {}),
      ...(partDef.midiProgram !== undefined ? { midiProgram: partDef.midiProgram } : {}),
      role,
      staves,
      isPercussion: partDef.isPercussion,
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
