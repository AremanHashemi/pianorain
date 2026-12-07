import React from 'react';
import { ActiveLessonBanner } from './components/ActiveLessonBanner';
import { AuthModal } from './components/AuthModal';
import { MicCalibrationModal } from './components/MicCalibrationModal';
import { PianoKeyboard } from './components/PianoKeyboard';
import { TopBar } from './components/TopBar';
import { DailyGuideMode } from './modes/daily-guide/DailyGuideMode';
import { FallingNotesMode } from './modes/falling-notes/FallingNotesMode';
import { FreePlayMode } from './modes/free-play/FreePlayMode';
import { ProgressDashboardMode } from './modes/progress/ProgressDashboardMode';
import { ScalesChordsMode } from './modes/scales-chords/ScalesChordsMode';
import { SightReadingMode } from './modes/sight-reading/SightReadingMode';
import { SpotifyMatchMode } from './modes/spotify-match/SpotifyMatchMode';
import { AuthProvider } from './store/AuthContext';
import { PianoProvider, usePiano } from './store/PianoContext';

const StudioWorkspace: React.FC = () => {
  const { mode } = usePiano();

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0b0e14] text-slate-100">
      <TopBar />
      <ActiveLessonBanner />
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {mode === 'daily-guide' && <DailyGuideMode />}
        {mode === 'falling-notes' && <FallingNotesMode />}
        {mode === 'scales-chords' && <ScalesChordsMode />}
        {mode === 'sight-reading' && <SightReadingMode />}
        {mode === 'free-play' && <FreePlayMode />}
        {mode === 'spotify-match' && <SpotifyMatchMode />}
        {mode === 'progress' && <ProgressDashboardMode />}
      </main>
      <PianoKeyboard />
      <MicCalibrationModal />
      <AuthModal />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <PianoProvider>
        <StudioWorkspace />
      </PianoProvider>
    </AuthProvider>
  );
};

export default App;
