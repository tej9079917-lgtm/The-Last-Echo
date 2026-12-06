import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import {
  DialogueModal,
  EndingChoiceModal,
  GameOverModal,
  HelpJournalModal,
  InventoryModal,
  KeypadModal,
  MemoryAlterationModal,
  PauseModal,
  SettingsModal,
} from './components/GameModals';
import { TitleOverlay } from './components/TitleOverlay';
import { TouchControls } from './components/TouchControls';
import { LastEchoEngine } from './game/engine';
import {
  BASE_BACKPACK_CAPACITY,
  KEYBINDS_STORAGE_KEY,
  SAVE_STORAGE_KEY,
  createInitialInventory,
  createInitialSurvival,
  createInitialWeaponUpgrades,
  createInitialWorldFlags,
  loadKeyBindings,
  parseSaveFile,
} from './game/rules';
import type { GameSettings, HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  gameOverReason: null,
  endingChosen: null,
  region: 'facility',
  weather: 'clear_dusk',
  missionStage: 'get_echo',
  objectiveText: 'Recover the Echo wrist device in the central atrium',
  objectiveHint: 'Walk forward to the glowing pedestal and press Interact [E] · Press [H] for Help',
  survival: createInitialSurvival(),
  cameraMode: 'third',
  weaponId: 'crowbar',
  unlockedWeapons: ['crowbar', 'pistol'],
  weaponUpgrades: createInitialWeaponUpgrades(),
  ammo: 8,
  crouching: false,
  blocking: false,
  parryFlash: 0,
  flashlightOn: false,
  dashReady: true,
  hasEchoDevice: false,
  echoMode: 'off',
  inventory: createInitialInventory(),
  backpackCapacity: BASE_BACKPACK_CAPACITY,
  worldFlags: createInitialWorldFlags(),
  bossStatus: null,
  gamepadConnected: false,
  interactPrompt: null,
  subtitle: null,
  elapsedSeconds: 0,
  damageFlash: 0,
  echoPulseFlash: 0,
  pointerLocked: false,
  playerPos: { x: 0, z: 9.6, yaw: 0 },
  minimapEntities: [],
  activeEnemyWarning: null,
};

type ActiveModal =
  | null
  | 'keypad'
  | 'inventory'
  | 'dialogue'
  | 'settings'
  | 'journal'
  | 'memory_choice'
  | 'ending_choice';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LastEchoEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [settingsTab, setSettingsTab] = useState<'general' | 'controls'>('general');
  const [hasSave, setHasSave] = useState<boolean>(() => {
    try {
      return Boolean(parseSaveFile(localStorage.getItem(SAVE_STORAGE_KEY)));
    } catch {
      return false;
    }
  });
  const [settings, setSettings] = useState<GameSettings>(() => {
    let loadedKeys = loadKeyBindings(null);
    try {
      loadedKeys = loadKeyBindings(localStorage.getItem(KEYBINDS_STORAGE_KEY));
    } catch {
      // Ignore storage errors
    }
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    return {
      quality: 'high',
      mouseSensitivity: 1.0,
      subtitles: true,
      voicedLogs: true,
      invertY: false,
      muted: false,
      touchControls: isMobile,
      showWindowsActionBar: !isMobile,
      keyBindings: loadedKeys,
    };
  });

  const activeModalRef = useRef<ActiveModal>(null);
  activeModalRef.current = activeModal;

  const openModal = useCallback((modal: ActiveModal) => {
    setActiveModal(modal);
    engineRef.current?.setModalOpen(modal !== null);
  }, []);

  const openSettingsModal = useCallback(
    (tab: 'general' | 'controls' = 'general') => {
      setSettingsTab(tab);
      openModal('settings');
    },
    [openModal],
  );

  // Mount WebGLRenderer & Three.js scene ONCE in isolated container ref
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new LastEchoEngine(
      mount,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onOpenKeypad: () => setActiveModal('keypad'),
        onOpenDialogue: () => setActiveModal('dialogue'),
        onOpenMemoryChoice: () => setActiveModal('memory_choice'),
        onOpenEndingChoice: () => setActiveModal('ending_choice'),
        onToggleInventory: () => {
          const next = activeModalRef.current === 'inventory' ? null : 'inventory';
          setActiveModal(next);
          engine.setModalOpen(next !== null);
        },
        onToggleJournal: () => {
          const next = activeModalRef.current === 'journal' ? null : 'journal';
          setActiveModal(next);
          engine.setModalOpen(next !== null);
        },
      },
      settings,
    );
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startNewGame();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    engineRef.current?.updateSettings(next);
    try {
      localStorage.setItem(KEYBINDS_STORAGE_KEY, JSON.stringify(next.keyBindings));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleSave = useCallback(() => {
    const ok = engineRef.current?.saveGame();
    if (ok) setHasSave(true);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b0e12]">
      {/* Isolated WebGL Canvas Mount — never unmounted by HUD re-renders */}
      <div
        ref={canvasMountRef}
        data-testid="webgl-viewport"
        className="fixed inset-0 w-full h-full"
      />

      {/* TITLE SCREEN */}
      {hud.phase === 'title' && (
        <TitleOverlay
          hasSave={hasSave}
          onNewGame={() => {
            openModal(null);
            engineRef.current?.startNewGame();
          }}
          onContinue={() => {
            openModal(null);
            const ok = engineRef.current?.continueSavedGame();
            if (!ok) engineRef.current?.startNewGame();
          }}
          onOpenSettings={() => openSettingsModal('general')}
        />
      )}

      {/* ACTIVE GAMEPLAY HUD */}
      {hud.phase === 'playing' && (
        <>
          <GameHud
            hud={hud}
            muted={settings.muted}
            keyBindings={settings.keyBindings}
            showWindowsActionBar={settings.showWindowsActionBar}
            onToggleCamera={() => engineRef.current?.toggleCameraMode()}
            onToggleEcho={() => engineRef.current?.toggleEchoVision()}
            onSelectEchoMode={(mode) => engineRef.current?.setEchoMode(mode)}
            onSelectWeapon={(wid) => engineRef.current?.selectWeapon(wid)}
            onCycleWeapon={() => engineRef.current?.cycleWeapon()}
            onTriggerAttack={() => engineRef.current?.triggerAttack()}
            onTriggerHeavyAttack={() => engineRef.current?.triggerHeavyAttack()}
            onTriggerBlockParry={() => engineRef.current?.triggerBlockParryPulse()}
            onTriggerJump={() => engineRef.current?.triggerJump()}
            onTriggerDash={() => engineRef.current?.triggerDash()}
            onToggleFlashlight={() => engineRef.current?.toggleFlashlight()}
            onQuickHeal={() => engineRef.current?.triggerQuickHeal()}
            onThrowDecoy={() => engineRef.current?.throwNoiseDistraction()}
            onOpenInventory={() => openModal('inventory')}
            onOpenJournal={() => openModal('journal')}
            onOpenKeybinds={() => openSettingsModal('controls')}
            onToggleMute={() =>
              handleSettingsChange({ ...settings, muted: !settings.muted })
            }
            onPause={() => {
              openModal(null);
              engineRef.current?.pauseGame();
            }}
            onTriggerInteract={() => engineRef.current?.triggerInteract()}
          />

          {settings.touchControls && activeModal === null && (
            <TouchControls
              hasEchoDevice={hud.hasEchoDevice}
              onMove={(dx, dy) => engineRef.current?.setTouchMove(dx, dy)}
              onAttack={() => engineRef.current?.triggerAttack()}
              onInteract={() => engineRef.current?.triggerInteract()}
              onToggleEcho={() => engineRef.current?.toggleEchoVision()}
              onToggleCrouch={() => engineRef.current?.toggleCrouch()}
            />
          )}
        </>
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && activeModal !== 'settings' && activeModal !== 'journal' && (
        <PauseModal
          hud={hud}
          onResume={() => engineRef.current?.resumeGame()}
          onSave={handleSave}
          onOpenJournal={() => openModal('journal')}
          onOpenSettings={() => openSettingsModal('general')}
          onRestart={() => {
            openModal(null);
            engineRef.current?.startNewGame();
          }}
          onTitle={() => {
            openModal(null);
            setHasSave(Boolean(parseSaveFile(localStorage.getItem(SAVE_STORAGE_KEY))));
            engineRef.current?.returnToTitle();
          }}
        />
      )}

      {/* ACT 2 FINALE / DEFEAT MODAL */}
      {hud.phase === 'gameover' && (
        <GameOverModal
          hud={hud}
          onPlayAgain={() => {
            openModal(null);
            engineRef.current?.startNewGame();
          }}
          onTitle={() => {
            openModal(null);
            engineRef.current?.returnToTitle();
          }}
        />
      )}

      {/* CONTEXTUAL GAMEPLAY MODALS */}
      {activeModal === 'keypad' && (
        <KeypadModal
          powerRestored={hud.worldFlags.labPowerRestored}
          discoveredCode={hud.worldFlags.discoveredCode}
          onSubmit={(code) => engineRef.current!.submitKeypadCode(code)}
          onClose={() => openModal(null)}
        />
      )}

      {activeModal === 'inventory' && (
        <InventoryModal
          hud={hud}
          onUseItem={(itemId) => engineRef.current?.useItem(itemId)}
          onCraft={(recipeId) => engineRef.current?.craftItem(recipeId)}
          onUpgradeWeapon={(weaponId) => engineRef.current?.upgradeWeapon(weaponId)}
          onClose={() => openModal(null)}
        />
      )}

      {activeModal === 'journal' && (
        <HelpJournalModal
          hud={hud}
          settings={settings}
          onSpeakLog={(logId) => engineRef.current?.speakStoryLogById(logId)}
          onOpenKeybinds={() => openSettingsModal('controls')}
          onClose={() => openModal(null)}
        />
      )}

      {activeModal === 'dialogue' && (
        <DialogueModal
          hud={hud}
          onSelectChoice={(choiceId) => engineRef.current?.selectMarcusDialogue(choiceId) ?? null}
          onClose={() => openModal(null)}
        />
      )}

      {activeModal === 'memory_choice' && (
        <MemoryAlterationModal
          currentChoice={hud.worldFlags.memoryChoice}
          onChoose={(choice) => engineRef.current?.applyMemoryAlteration(choice)}
          onClose={() => openModal(null)}
        />
      )}

      {activeModal === 'ending_choice' && (
        <EndingChoiceModal
          hud={hud}
          onChooseEnding={(endingId) => engineRef.current?.chooseEnding(endingId)}
          onClose={() => openModal(null)}
        />
      )}

      {activeModal === 'settings' && (
        <SettingsModal
          settings={settings}
          weather={hud.weather}
          gamepadConnected={hud.gamepadConnected}
          initialTab={settingsTab}
          onChange={handleSettingsChange}
          onCycleWeather={() => engineRef.current?.cycleWeather()}
          onClose={() => openModal(null)}
        />
      )}
    </main>
  );
}

