import React from 'react';
import { ActiveLessonBanner } from './components/ActiveLessonBanner';
import { AuthModal } from './components/AuthModal';
import { MicCalibrationModal } from './components/MicCalibrationModal';
import { MobileBottomTabBar } from './components/MobileBottomTabBar';
import { PianoKeyboard } from './components/PianoKeyboard';
import { StudioNavRail } from './components/StudioNavRail';
import { StudioSettingsDrawer } from './components/StudioSettingsDrawer';
import { TopBar } from './components/TopBar';
import { DailyGuideMode } from './modes/daily-guide/DailyGuideMode';
import { EarTrainingMode } from './modes/ear-training/EarTrainingMode';
import { FallingNotesMode } from './modes/falling-notes/FallingNotesMode';
import { FreePlayMode } from './modes/free-play/FreePlayMode';
import { ProgressDashboardMode } from './modes/progress/ProgressDashboardMode';
import { ScalesChordsMode } from './modes/scales-chords/ScalesChordsMode';
import { SightReadingMode } from './modes/sight-reading/SightReadingMode';
import { AuthProvider } from './store/AuthContext';
import { PianoProvider, usePiano } from './store/PianoContext';

const StudioWorkspace: React.FC = () => {
  const { mode, rotatedStage, isCompactLandscape, isMobile, zenMode } = usePiano();
  const inRotatedPlay = rotatedStage && mode === 'falling-notes';
  const hideTopChrome =
    inRotatedPlay || (zenMode && isCompactLandscape && mode === 'falling-notes');
  // On mobile portrait Daily Guide / Progress, keep focus on cards + thumb-zone tab bar
  // (keyboard stays available via PianoKeyboard dock or Play modes)
  const hideKeyboardForBrowse =
    isMobile && !isCompactLandscape && !rotatedStage && (mode === 'daily-guide' || mode === 'progress');

  return (
    <div
      data-rotated-stage={inRotatedPlay ? 'true' : undefined}
      data-mobile-zen={zenMode && (isCompactLandscape || rotatedStage) && mode === 'falling-notes' ? 'true' : undefined}
      className={
        inRotatedPlay
          ? 'rotated-play-stage flex overflow-hidden text-slate-100'
          : `flex h-[100dvh] w-full overflow-hidden bg-[#080a0f] text-slate-100 ${isCompactLandscape ? 'safe-x' : ''
          }`
      }
    >
      {!hideTopChrome && <StudioNavRail />}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!hideTopChrome && <TopBar />}
        {!hideTopChrome && <ActiveLessonBanner />}
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {mode === 'daily-guide' && <DailyGuideMode />}
          {mode === 'falling-notes' && <FallingNotesMode />}
          {mode === 'scales-chords' && <ScalesChordsMode />}
          {mode === 'sight-reading' && <SightReadingMode />}
          {mode === 'ear-training' && <EarTrainingMode />}
          {mode === 'free-play' && <FreePlayMode />}
          {mode === 'progress' && <ProgressDashboardMode />}
        </main>
        {!hideKeyboardForBrowse && <PianoKeyboard />}
        <MobileBottomTabBar />
      </div>
      <StudioSettingsDrawer />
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
