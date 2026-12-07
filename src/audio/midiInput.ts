export interface MidiNoteCallbackEvent {
  type: 'noteon' | 'noteoff';
  midi: number;
  velocity: number;
}

export class MidiInputEngine {
  private access: MIDIAccess | null = null;
  private callback?: (ev: MidiNoteCallbackEvent) => void;
  private onDevicesChange?: (names: string[]) => void;

  public async connect(
    callback: (ev: MidiNoteCallbackEvent) => void,
    onDevicesChange?: (names: string[]) => void
  ): Promise<string[]> {
    this.callback = callback;
    this.onDevicesChange = onDevicesChange;

    if (typeof navigator === 'undefined' || !('requestMIDIAccess' in navigator)) {
      return [];
    }

    try {
      this.access = await navigator.requestMIDIAccess();
      this.bindInputs();
      this.access.onstatechange = () => this.bindInputs();
      return this.getConnectedNames();
    } catch {
      return [];
    }
  }

  public getConnectedNames(): string[] {
    if (!this.access) return [];
    const names: string[] = [];
    this.access.inputs.forEach((input) => {
      if (input.state === 'connected') {
        names.push(input.name || 'MIDI Keyboard');
      }
    });
    return names;
  }

  private bindInputs(): void {
    if (!this.access) return;
    this.access.inputs.forEach((input) => {
      input.onmidimessage = (msg: MIDIMessageEvent) => {
        const data = msg.data;
        if (!data || data.length < 3) return;
        const status = data[0] & 0xf0;
        const midi = data[1];
        const rawVel = data[2];

        if (status === 0x90 && rawVel > 0) {
          this.callback?.({ type: 'noteon', midi, velocity: rawVel / 127 });
        } else if (status === 0x80 || (status === 0x90 && rawVel === 0)) {
          this.callback?.({ type: 'noteoff', midi, velocity: 0 });
        }
      };
    });
    this.onDevicesChange?.(this.getConnectedNames());
  }
}

export const midiInputEngine = new MidiInputEngine();
