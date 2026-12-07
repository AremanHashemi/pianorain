import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../App';

class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('localStorage', createMemoryStorage());
  vi.stubGlobal('ResizeObserver', MockResizeObserver);
  HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    arc: vi.fn(),
    fillText: vi.fn(),
    createLinearGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
    createRadialGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
  });
});

describe('Auth Profiles & Progress Dashboard Integration', () => {
  it('migrates guest progress into a newly created local profile and isolates profiles cleanly', () => {
    render(<App />);

    // Earn XP as Guest by completing Day 1 Step 1
    const markDoneButtons = screen.getAllByRole('button', { name: 'Mark Done' });
    fireEvent.click(markDoneButtons[0]);

    // Open Progress tab and verify session & XP appear for Guest
    fireEvent.click(screen.getByRole('button', { name: 'Progress' }));
    expect(screen.getByText(/Guest Pianist's Progress/i)).toBeTruthy();
    expect(screen.getByText(/30-Day Practice Heatmap/i)).toBeTruthy();
    expect(screen.getByText(/Recent Practice Sessions/i)).toBeTruthy();

    // Open Sign In / Profiles modal and switch to Local Profiles tab
    fireEvent.click(screen.getByRole('button', { name: /Sign In \/ Profiles/i }));
    expect(screen.getByRole('dialog', { name: /Account and Progress Sync/i })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Local Profiles/i }));

    // Create a local profile "Maya" (with guest migration checked by default)
    const nameInput = screen.getByPlaceholderText(/Pianist name/i);
    fireEvent.change(nameInput, { target: { value: 'Maya' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));

    // Maya should now be active and have inherited the guest's completed session
    expect(screen.getByText(/Maya's Progress/i)).toBeTruthy();
    expect(screen.getByText(/Day 1:/i)).toBeTruthy();

    // Switch back to Guest Pianist -> Guest should now be cleanly reset after migration
    fireEvent.click(screen.getByRole('button', { name: /Account & Backup/i }));
    fireEvent.click(screen.getByRole('button', { name: /Local Profiles/i }));
    fireEvent.click(screen.getByRole('button', { name: /Guest Pianist/i }));

    expect(screen.getByText(/Guest Pianist's Progress/i)).toBeTruthy();
    expect(screen.getByText(/Your completed songs, drills, sight-reading measures/i)).toBeTruthy();
  });

  it('tracks Scales & Chords drill mastery and displays it on the Progress Dashboard', () => {
    render(<App />);

    // Go to Scales & Chords, switch to 1-octave ascending C Major scale drill
    fireEvent.click(screen.getByRole('button', { name: /Scales & Chords/i }));
    const descendingToggle = screen.getByLabelText(/Include Descending Return/i);
    fireEvent.click(descendingToggle); // turn off descending -> 8 notes C4..C5

    fireEvent.click(screen.getByRole('button', { name: /Play-Through Drill/i }));

    // Play C4, D4, E4, F4, G4, A4, B4, C5 via computer keyboard keys q, w, e, r, t, y, u, i
    for (const key of ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i']) {
      fireEvent.keyDown(window, { key });
      fireEvent.keyUp(window, { key });
    }

    // Mastery badge appears right in Scales & Chords
    expect(screen.getByText(/1 run · Best 100%/i)).toBeTruthy();

    // Open Progress Dashboard -> verify C Major Scale mastery & session logged
    fireEvent.click(screen.getByRole('button', { name: 'Progress' }));
    expect(screen.getByText(/Scales Practiced \(1\)/i)).toBeTruthy();
    expect(screen.getByText(/1 completion · 1 clean run/i)).toBeTruthy();
  });
});
