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
  SafehouseModal,
  SaveSlotsModal,
  SettingsModal,
} from './components/GameModals';
import { PhotoModeOverlay } from './components/PhotoModeOverlay';
import { TitleOverlay } from './components/TitleOverlay';
import { TouchControls } from './components/TouchControls';
import { LastEchoEngine } from './game/engine';
import {
  BASE_BACKPACK_CAPACITY,
  KEYBINDS_STORAGE_KEY,
  createInitialInventory,
  createInitialSurvival,
  createInitialWeaponDurability,
  createInitialWeaponStatUpgrades,
  createInitialWeaponUpgrades,
  createInitialWorldFlags,
  loadKeyBindings,
} from './game/rules';
import {
  buildCompositeCssFilter,
  createDefaultPhotoSettings,
  type PhotoModeSettings,
} from './game/systems/PhotoMode';
import { getMostRecentSave, listSaveSlots } from './game/systems/SaveManager';
import type { GameSettings, HudSnapshot, SaveSlotId, SaveSlotSummary } from './game/types';

const SETTINGS_STORAGE_KEY = 'the_last_echo_settings_v2';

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
  weaponStatUpgrades: createInitialWeaponStatUpgrades(),
  weaponDurability: createInitialWeaponDurability(),
  combatPoints: 0,
  ammo: 8,
  crouching: false,
  stealthStatus: 'exposed',
  activeSafePointName: null,
  nearestThreat: null,
  blocking: false,
  parryFlash: 0,
  flashlightOn: false,
  dashReady: true,
  hasEchoDevice: false,
  echoMode: 'off',
  projectionTimer: 0,
  projectionMaxTimer: 12,
  inventory: createInitialInventory(),
  safehouseStash: {},
  backpackCapacity: BASE_BACKPACK_CAPACITY,
  worldFlags: createInitialWorldFlags(),
  bossStatus: null,
  companionStatus: null,
  worldEventBanner: null,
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
  | 'ending_choice'
  | 'safehouse'
  | 'save_slots';

function loadInitialSettings(): GameSettings {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  let loadedKeys = loadKeyBindings(null);
  let storedPartial: Partial<GameSettings> = {};
  try {
    loadedKeys = loadKeyBindings(localStorage.getItem(KEYBINDS_STORAGE_KEY));
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GameSettings>;
      if (parsed && typeof parsed === 'object') storedPartial = parsed;
    }
  } catch {
    // Ignore storage access errors
  }

  return {
    quality: storedPartial.quality ?? 'high',
    mouseSensitivity: typeof storedPartial.mouseSensitivity === 'number' ? storedPartial.mouseSensitivity : 1.0,
    touchAimSensitivity:
      typeof storedPartial.touchAimSensitivity === 'number' ? storedPartial.touchAimSensitivity : 1.0,
    touchButtonScale: typeof storedPartial.touchButtonScale === 'number' ? storedPartial.touchButtonScale : 1.0,
    touchLayout: storedPartial.touchLayout ?? 'standard',
    autoAim: typeof storedPartial.autoAim === 'boolean' ? storedPartial.autoAim : true,
    haptics: typeof storedPartial.haptics === 'boolean' ? storedPartial.haptics : true,
    minimalHud: typeof storedPartial.minimalHud === 'boolean' ? storedPartial.minimalHud : false,
    subtitles: typeof storedPartial.subtitles === 'boolean' ? storedPartial.subtitles : true,
    voicedLogs: typeof storedPartial.voicedLogs === 'boolean' ? storedPartial.voicedLogs : true,
    invertY: typeof storedPartial.invertY === 'boolean' ? storedPartial.invertY : false,
    muted: typeof storedPartial.muted === 'boolean' ? storedPartial.muted : false,
    touchControls: typeof storedPartial.touchControls === 'boolean' ? storedPartial.touchControls : isMobile,
    showWindowsActionBar:
      typeof storedPartial.showWindowsActionBar === 'boolean' ? storedPartial.showWindowsActionBar : !isMobile,
    keyBindings: loadedKeys,
  };
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LastEchoEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [settingsTab, setSettingsTab] = useState<'general' | 'controls'>('general');
  const [saveSlots, setSaveSlots] = useState<SaveSlotSummary[]>(() => listSaveSlots());
  const [hasSave, setHasSave] = useState<boolean>(() => Boolean(getMostRecentSave()));
  const [settings, setSettings] = useState<GameSettings>(() => loadInitialSettings());
  const [photoSettings, setPhotoSettings] = useState<PhotoModeSettings>(() => createDefaultPhotoSettings());

  const activeModalRef = useRef<ActiveModal>(null);
  activeModalRef.current = activeModal;

  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;

  const refreshSaveSlots = useCallback(() => {
    const nextSlots = engineRef.current?.getSaveSlots() ?? listSaveSlots();
    setSaveSlots(nextSlots);
    setHasSave(Boolean(getMostRecentSave()));
  }, []);

  const openModal = useCallback(
    (modal: ActiveModal) => {
      if (modal === 'save_slots') {
        refreshSaveSlots();
      }
      setActiveModal(modal);
      engineRef.current?.setModalOpen(modal !== null);
    },
    [refreshSaveSlots],
  );

  const openSettingsModal = useCallback(
    (tab: 'general' | 'controls' = 'general') => {
      setSettingsTab(tab);
      openModal('settings');
    },
    [openModal],
  );

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    settingsRef.current = next;
    engineRef.current?.updateSettings(next);
    try {
      localStorage.setItem(KEYBINDS_STORAGE_KEY, JSON.stringify(next.keyBindings));
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleToggleMinimalHud = useCallback(() => {
    const cur = settingsRef.current;
    handleSettingsChange({ ...cur, minimalHud: !cur.minimalHud });
  }, [handleSettingsChange]);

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
        onOpenSafehouse: () => setActiveModal('safehouse'),
        onToggleMinimalHud: () => handleToggleMinimalHud(),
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
        onPhotoSettingsSync: (nextPhoto) => {
          setPhotoSettings(nextPhoto);
        },
      },
      settingsRef.current,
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

  const handleSave = useCallback(
    (slotId: SaveSlotId = 'autosave') => {
      const ok = engineRef.current?.saveGame(slotId);
      if (ok) refreshSaveSlots();
    },
    [refreshSaveSlots],
  );

  const photoRegionLabel =
    hud.region === 'facility'
      ? 'Sector 07 · Research Facility'
      : hud.region === 'safehouse'
        ? 'Old Relay Safehouse'
        : hud.region === 'underground_tunnel'
          ? 'East Maintenance Tunnel'
          : hud.region === 'echo_vault'
            ? 'Echo Core Vault'
            : 'The Forgotten City';

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0b0e12]">
      {/* Isolated WebGL Canvas Mount — never unmounted by HUD re-renders */}
      <div
        ref={canvasMountRef}
        data-testid="webgl-viewport"
        className="fixed inset-0 w-full h-full"
        style={
          hud.phase === 'photo'
            ? { filter: buildCompositeCssFilter(photoSettings) }
            : undefined
        }
      />

      {/* TITLE SCREEN */}
      {hud.phase === 'title' && activeModal === null && (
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
          onOpenSaveSlots={() => openModal('save_slots')}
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
            minimalHud={settings.minimalHud}
            touchControlsActive={settings.touchControls}
            onToggleMinimalHud={handleToggleMinimalHud}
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
            onEnterPhotoMode={() => {
              openModal(null);
              engineRef.current?.enterPhotoMode();
            }}
            onToggleMute={() =>
              handleSettingsChange({ ...settings, muted: !settings.muted })
            }
            onPause={() => {
              openModal(null);
              engineRef.current?.pauseGame();
            }}
            onTriggerInteract={() => engineRef.current?.triggerInteract()}
            onToggleLockOn={() => engineRef.current?.toggleLockOn()}
            onCycleQuality={() => {
              const order: Array<typeof settings.quality> = ['low', 'medium', 'high'];
              const nextQ = order[(order.indexOf(settings.quality) + 1) % order.length];
              handleSettingsChange({ ...settings, quality: nextQ });
            }}
          />

          {settings.touchControls && activeModal === null && (
            <TouchControls
              hasEchoDevice={hud.hasEchoDevice}
              buttonScale={settings.touchButtonScale}
              layout={settings.touchLayout}
              haptics={settings.haptics}
              onMove={(dx, dy) => engineRef.current?.setTouchMove(dx, dy)}
              onLookDelta={(dyaw, dpitch) => engineRef.current?.applyTouchLook(dyaw, dpitch)}
              onAttack={() => engineRef.current?.triggerAttack()}
              onParry={() => engineRef.current?.triggerBlockParryPulse()}
              onJump={() => engineRef.current?.triggerJump()}
              onInteract={() => engineRef.current?.triggerInteract()}
              onToggleEcho={() => engineRef.current?.toggleEchoVision()}
              onToggleCrouch={() => engineRef.current?.toggleCrouch()}
            />
          )}
        </>
      )}

      {/* CINEMATIC PHOTO MODE OVERLAY */}
      {hud.phase === 'photo' && (
        <PhotoModeOverlay
          settings={photoSettings}
          regionLabel={photoRegionLabel}
          onUpdateSettings={(patch) => {
            const next = engineRef.current?.updatePhotoSettings(patch);
            if (next) setPhotoSettings(next);
          }}
          onResetCamera={() => {
            const next = engineRef.current?.resetPhotoCamera();
            if (next) setPhotoSettings(next);
          }}
          onNudgeCamera={(dyaw, dpitch, dzoom) => {
            engineRef.current?.nudgePhotoCamera(dyaw, dpitch, dzoom);
          }}
          onCapturePhoto={() => engineRef.current?.capturePhotoPng() ?? null}
          onExit={() => engineRef.current?.exitPhotoMode()}
        />
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' &&
        activeModal !== 'settings' &&
        activeModal !== 'journal' &&
        activeModal !== 'save_slots' && (
          <PauseModal
            hud={hud}
            onResume={() => engineRef.current?.resumeGame()}
            onOpenPhotoMode={() => {
              openModal(null);
              engineRef.current?.enterPhotoMode();
            }}
            onSave={() => handleSave('autosave')}
            onOpenSaveSlots={() => openModal('save_slots')}
            onOpenJournal={() => openModal('journal')}
            onOpenSettings={() => openSettingsModal('general')}
            onRestart={() => {
              openModal(null);
              engineRef.current?.startNewGame();
            }}
            onTitle={() => {
              openModal(null);
              refreshSaveSlots();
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
            refreshSaveSlots();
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
          onUpgradeWeaponStat={(weaponId, stat) => engineRef.current?.upgradeWeaponStat(weaponId, stat)}
          onRepairWeapon={(weaponId) => engineRef.current?.repairWeapon(weaponId)}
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

      {activeModal === 'safehouse' && (
        <SafehouseModal
          hud={hud}
          onRepairSafehouse={() => {
            engineRef.current?.repairSafehouse();
            refreshSaveSlots();
          }}
          onRestAndSave={() => {
            engineRef.current?.restAtSafehouse();
            refreshSaveSlots();
          }}
          onUpgradeEcho={() => {
            engineRef.current?.upgradeEchoDevice();
            refreshSaveSlots();
          }}
          onStashItem={(itemId) => engineRef.current?.stashItemToSafehouse(itemId)}
          onWithdrawItem={(itemId) => engineRef.current?.withdrawItemFromSafehouse(itemId)}
          onClose={() => openModal(null)}
        />
      )}

      {activeModal === 'save_slots' && (
        <SaveSlotsModal
          slots={saveSlots}
          canSaveCurrent={hud.phase === 'playing' || hud.phase === 'paused'}
          onSaveToSlot={(slotId) => handleSave(slotId)}
          onLoadSlot={(slotId) => {
            engineRef.current?.loadGameFromSlot(slotId);
            refreshSaveSlots();
          }}
          onDeleteSlot={(slotId) => {
            engineRef.current?.deleteSlot(slotId);
            refreshSaveSlots();
          }}
          onExportSlot={(slotId) => engineRef.current?.exportSlotJson(slotId) ?? ''}
          onImportJson={(raw, targetSlot) => {
            const res = engineRef.current?.importSaveFromJson(raw, targetSlot) ?? {
              ok: false,
              error: 'Engine unavailable.',
            };
            if (res.ok) refreshSaveSlots();
            return res;
          }}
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
