import type { RecordedNoteEvent } from '../music/midiParser';
import {
  refineRecordedPianoTake,
  type PostTakeRefineOptions,
} from './postTakeRefiner';

interface WorkerRequest {
  pcm: Float32Array;
  sampleRate: number;
  liveDraftNotes: RecordedNoteEvent[];
  options: PostTakeRefineOptions;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { pcm, sampleRate, liveDraftNotes, options } = event.data;
  const result = refineRecordedPianoTake(pcm, sampleRate, liveDraftNotes, options);
  self.postMessage(result);
};
