import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EchoAudioEngine } from './audio';
import {
  createExplorerModel,
  createFirstPersonViewmodel,
  type FirstPersonViewmodelRig,
  type HumanoidJointRig,
} from './models';
import {
  BASE_BACKPACK_CAPACITY,
  CRAFTING_RECIPES,
  DEFAULT_KEY_BINDINGS,
  ENEMY_ARCHETYPES,
  MARCUS_DIALOGUE_CHOICES,
  SAVE_STORAGE_KEY,
  STORY_LOGS,
  WEAPON_DEFS,
  WEAPON_ORDER,
  WEATHER_LABELS,
  WEATHER_ORDER,
  addInventoryItem,
  applyCraftRecipe,
  applyWeaponUpgrade,
  computeMissionStage,
  computeWeaponCooldown,
  computeWeaponDamage,
  createInitialInventory,
  createInitialPlayer,
  createInitialSurvival,
  createInitialWorldFlags,
  evaluateBlockOrParry,
  evaluateEnemyPerception,
  formatKeyCode,
  getMissionObjective,
  groundHeightAt,
  parseSaveFile,
  resolveCircleAabbCollisions,
  serializeSaveFile,
  tickSurvival,
  togglePlayerCameraMode,
  useConsumableItem,
  validateDoorKeypad,
} from './rules';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import type {
  BossHudStatus,
  EchoMode,
  EndingId,
  GameOverReason,
  GamePhase,
  GameSettings,
  HudSnapshot,
  InteractPrompt,
  ItemId,
  MemoryAlterationChoice,
  MinimapEntity,
  PlayerSnapshot,
  RegionId,
  SaveFileV1,
  SubtitleCue,
  SurvivalStats,
  WeaponId,
  WeatherKind,
  WorldFlags,
} from './types';
import { buildPrototypeWorld, type BuiltWorld, type WorldEnemy, type WorldInteractable } from './worldBuilder';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onOpenKeypad: () => void;
  onOpenDialogue: () => void;
  onOpenMemoryChoice: () => void;
  onOpenEndingChoice: () => void;
  onToggleInventory: () => void;
  onToggleJournal: () => void;
}

const MAX_PARTICLES = 64;

interface PooledParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
}

export class LastEchoEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  private world: BuiltWorld;
  private playerRig: HumanoidJointRig;
  private fpRig: FirstPersonViewmodelRig;
  private audio: EchoAudioEngine;

  // Game state
  private phase: GamePhase = 'title';
  private gameOverReason: GameOverReason = null;
  private region: RegionId = 'facility';
  private weather: WeatherKind = 'clear_dusk';
  private weatherTimer = 0;
  private lightningFlash = 0;
  private lightningCooldown = 9;
  private player: PlayerSnapshot = createInitialPlayer();
  private survival: SurvivalStats = createInitialSurvival();
  private inventory: Partial<Record<ItemId, number>> = createInitialInventory();
  private backpackCapacity = BASE_BACKPACK_CAPACITY;
  private worldFlags: WorldFlags = createInitialWorldFlags();
  private settings: GameSettings = {
    quality: 'high',
    mouseSensitivity: 1.0,
    subtitles: true,
    voicedLogs: true,
    invertY: false,
    muted: false,
    touchControls: false,
    showWindowsActionBar: true,
    keyBindings: { ...DEFAULT_KEY_BINDINGS },
  };
  private subtitle: SubtitleCue | null = null;
  private interactPrompt: InteractPrompt | null = null;
  private activeInteractable: WorldInteractable | null = null;
  private activeEnemyWarning: string | null = null;

  // Physics, kinematics, combat parry/block, dash & visual FX
  private playerVy = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private landingDip = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = -1;
  private blocking = false;
  private blockTapTimer = 0;
  private parryWindow = 0;
  private parryFlash = 0;
  private walkDist = 0;
  private footstepAccum = 0;
  private elapsedSeconds = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private damageFlash = 0;
  private echoPulseFlash = 0;
  private attackCooldown = 0;
  private attackSwingTimer = 0;
  private attackSwingMax = 0.28;
  private heavyAttackActive = false;
  private doorOpenProgress = 0;
  private vaultGateOpenProgress = 0;
  private endingCinematicTimer = -1;
  private modalOpen = false;
  private gamepadConnected = false;
  private prevGamepadButtons: boolean[] = [];

  // Dynamic Flashlight, Muzzle Flash & 3D Echo Shockwave Ring
  private flashlight: THREE.SpotLight;
  private flashlightTarget: THREE.Object3D;
  private muzzleLight: THREE.PointLight;
  private muzzleFlashTimer = 0;
  private echoShockwaveRing: THREE.Mesh;
  private echoShockwaveTimer = 0;

  // Noise distraction lure
  private activeDecoy: { x: number; y: number; z: number; timer: number; mesh: THREE.Mesh } | null = null;

  // Ranged tracer beam
  private tracerLine: THREE.Line;
  private tracerTimer = 0;

  // Zero-GC pooled particles
  private particleMesh: THREE.InstancedMesh;
  private particles: PooledParticle[] = [];
  private particleCursor = 0;

  // Input state
  private keysHeld = new Set<string>();
  private pointerLocked = false;
  private draggingLook = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private touchMoveX = 0;
  private touchMoveY = 0;

  // Loop & throttled HUD sync
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private hudThrottleAccum = 0;
  private camCurrentPos = new THREE.Vector3(4.5, 2.8, 12.2);
  private camCurrentLook = new THREE.Vector3(0, 1.3, 3.5);
  private resizeObserver: ResizeObserver;

  // Scratch math objects (zero allocations per frame)
  private readonly _v1 = new THREE.Vector3();
  private readonly _v2 = new THREE.Vector3();
  private readonly _v3 = new THREE.Vector3();
  private readonly _ray = new THREE.Raycaster();
  private readonly _mat4 = new THREE.Matrix4();
  private readonly _quat = new THREE.Quaternion();
  private readonly _scale = new THREE.Vector3();
  private readonly _fogNormalLab = new THREE.Color(0x0d131a);
  private readonly _fogNormalCity = new THREE.Color(0x2a363f);
  private readonly _fogRainCity = new THREE.Color(0x1b2631);
  private readonly _fogVault = new THREE.Color(0x0b1c26);
  private readonly _fogEcho = new THREE.Color(0x0a2230);
  private readonly _colorWork = new THREE.Color();

  constructor(container: HTMLElement, callbacks: EngineCallbacks, initialSettings: GameSettings) {
    this.container = container;
    this.callbacks = callbacks;
    this.settings = { ...initialSettings };
    this.audio = new EchoAudioEngine();
    this.audio.setMuted(initialSettings.muted);

    // Mandatory software WebGL probe (SwiftShader / llvmpipe / software renderers)
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(1, container.clientWidth || window.innerWidth);
    const height = Math.max(1, container.clientHeight || window.innerHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = this._fogNormalLab.clone();
    this.scene.fog = new THREE.FogExp2(0x0d131a, 0.028);

    // Mandatory procedural PBR environment reflections (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.12, 220);

    // Procedural textures & seamless 3D world
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildPrototypeWorld(this.scene, this.textures, this.isSoftwareGl);

    // Explorer protagonist rig (3rd person) + First-Person Viewmodel Arms (attached to camera)
    this.playerRig = createExplorerModel(this.textures.contactShadowMap);
    this.playerRig.root.position.set(this.player.x, this.player.y, this.player.z);
    this.scene.add(this.playerRig.root);

    this.fpRig = createFirstPersonViewmodel();
    this.camera.add(this.fpRig.root);
    this.scene.add(this.camera);

    // Pooled particle ring buffer (InstancedMesh)
    const pGeo = new THREE.OctahedronGeometry(0.09, 0);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffe0a3 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({ active: false, x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, scale: 0 });
      this._mat4.makeTranslation(0, -100, 0);
      this.particleMesh.setMatrixAt(i, this._mat4);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;

    // Ranged tracer beam
    const tracerGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    this.tracerLine = new THREE.Line(
      tracerGeo,
      new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.92 }),
    );
    this.tracerLine.visible = false;
    this.scene.add(this.tracerLine);

    // Tactical Flashlight (toggleable [L])
    this.flashlight = new THREE.SpotLight(0xfff1dc, 0, 26, Math.PI / 5.2, 0.45, 1.4);
    this.flashlight.castShadow = false;
    this.flashlightTarget = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Brief Muzzle Flash Light
    this.muzzleLight = new THREE.PointLight(0xffcf77, 0, 9, 1.8);
    this.scene.add(this.muzzleLight);

    // 3D Echo Vision Expanding Shockwave Ring
    this.echoShockwaveRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.055, 8, 36),
      new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    this.echoShockwaveRing.rotation.x = Math.PI / 2;
    this.echoShockwaveRing.visible = false;
    this.scene.add(this.echoShockwaveRing);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.bindEvents();
    this.applyQualityPreset(this.settings.quality);

    // Initial HUD emit & loop start
    this.syncBodyState();
    this.emitHud();
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private syncBodyState(): void {
    document.body.dataset.state = this.phase;
    document.body.dataset.region = this.region;
    document.body.dataset.camera = this.player.cameraMode;
    document.body.dataset.echo = this.player.echoMode;
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.keysHeld.clear();
      this.draggingLook = false;
      this.exitPointerLock();
    }
  }

  public updateSettings(next: GameSettings): void {
    this.settings = { ...next, keyBindings: { ...next.keyBindings } };
    this.audio.setMuted(next.muted);
    this.applyQualityPreset(next.quality);
  }

  private applyQualityPreset(preset: GameSettings['quality']): void {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    if (preset === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
    } else if (preset === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.35));
      this.renderer.shadowMap.enabled = true;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
    }
  }

  public startNewGame(): void {
    this.audio.unlock();
    this.resetWorldState();
    this.phase = 'playing';
    this.gameOverReason = null;
    this.modalOpen = false;
    this.keysHeld.clear();
    this.syncBodyState();
    // Snap camera immediately to gameplay framing so there's zero disorienting lag
    this.snapGameplayCamera();
    this.showSubtitle(
      'Facility System',
      'Subject 07 has awakened. Memory restoration unsuccessful.',
      'system',
      5.5,
    );
    this.emitHud();
  }

  public continueSavedGame(): boolean {
    const save = parseSaveFile(localStorage.getItem(SAVE_STORAGE_KEY));
    if (!save) return false;
    this.audio.unlock();
    this.resetWorldState();
    this.elapsedSeconds = save.elapsedSeconds;
    this.region = save.region;
    this.player = { ...save.player };
    this.survival = { ...save.survival };
    this.inventory = { ...save.inventory };
    this.backpackCapacity = save.backpackCapacity || BASE_BACKPACK_CAPACITY;
    this.worldFlags = {
      ...save.worldFlags,
      collectedPickupIds: [...save.worldFlags.collectedPickupIds],
      discoveredLogIds: [...(save.worldFlags.discoveredLogIds ?? [])],
    };
    this.applyWorldFlagsToScene();
    this.phase = 'playing';
    this.gameOverReason = null;
    this.modalOpen = false;
    this.keysHeld.clear();
    this.syncBodyState();
    this.snapGameplayCamera();
    this.showSubtitle('Archive Restored', 'Checkpoint loaded from local memory.', 'system', 3.5);
    this.emitHud();
    return true;
  }

  public saveGame(): boolean {
    try {
      const stage = computeMissionStage(this.player.hasEchoDevice, this.region, this.worldFlags);
      const save: SaveFileV1 = {
        version: 1,
        savedAt: Date.now(),
        elapsedSeconds: Math.round(this.elapsedSeconds),
        missionStage: stage,
        region: this.region,
        player: { ...this.player, unlockedWeapons: [...this.player.unlockedWeapons] },
        survival: { ...this.survival },
        inventory: { ...this.inventory },
        backpackCapacity: this.backpackCapacity,
        worldFlags: {
          ...this.worldFlags,
          collectedPickupIds: [...this.worldFlags.collectedPickupIds],
          discoveredLogIds: [...this.worldFlags.discoveredLogIds],
        },
      };
      localStorage.setItem(SAVE_STORAGE_KEY, serializeSaveFile(save));
      this.showSubtitle('Archive Saved', 'Progress saved locally.', 'system', 2.8);
      this.emitHud();
      return true;
    } catch {
      return false;
    }
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.keysHeld.clear();
    this.draggingLook = false;
    this.exitPointerLock();
    this.audio.setPaused(true);
    this.syncBodyState();
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.modalOpen = false;
    this.keysHeld.clear();
    this.audio.setPaused(false);
    this.syncBodyState();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.phase = 'title';
    this.gameOverReason = null;
    this.modalOpen = false;
    this.keysHeld.clear();
    this.exitPointerLock();
    this.audio.setPaused(false);
    this.syncBodyState();
    this.emitHud();
  }

  private resetWorldState(): void {
    this.player = createInitialPlayer();
    this.survival = createInitialSurvival();
    this.inventory = createInitialInventory();
    this.backpackCapacity = BASE_BACKPACK_CAPACITY;
    this.worldFlags = createInitialWorldFlags();
    this.region = 'facility';
    this.elapsedSeconds = 0;
    this.playerVy = 0;
    this.grounded = true;
    this.landingDip = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.doorOpenProgress = 0;
    this.vaultGateOpenProgress = 0;
    this.blocking = false;
    this.blockTapTimer = 0;
    this.parryWindow = 0;
    this.parryFlash = 0;
    this.weather = 'clear_dusk';
    this.weatherTimer = 0;
    this.lightningFlash = 0;
    this.endingCinematicTimer = -1;
    this.trauma = 0;
    this.damageFlash = 0;
    this.echoPulseFlash = 0;
    this.echoShockwaveTimer = 0;
    this.echoShockwaveRing.visible = false;
    this.activeEnemyWarning = null;

    if (this.activeDecoy) {
      this.scene.remove(this.activeDecoy.mesh);
      this.activeDecoy = null;
    }

    // Reset enemies (including Spire Guardian mini-boss)
    for (const enemy of this.world.enemies) {
      enemy.x = enemy.homeX;
      enemy.z = enemy.homeZ;
      enemy.y = groundHeightAt(enemy.x, enemy.z);
      enemy.hp = enemy.maxHp;
      enemy.shielded = enemy.kind === 'guardian';
      enemy.shieldTimer = 0;
      enemy.stunTimer = 0;
      if (enemy.bossShieldMesh) enemy.bossShieldMesh.visible = enemy.shielded;
      enemy.state = 'patrol';
      enemy.stateTimer = 0;
      enemy.koProgress = 0;
      enemy.root.visible = true;
      enemy.root.rotation.set(0, 0, 0);
      enemy.root.scale.set(1, 1, 1);
      enemy.root.position.set(enemy.x, enemy.y, enemy.z);
    }

    this.applyWorldFlagsToScene();
  }

  private syncEquippedWeaponMesh(): void {
    for (const wid of WEAPON_ORDER) {
      this.playerRig.weapons[wid].visible = this.player.weaponId === wid;
      this.fpRig.weapons[wid].visible = this.player.weaponId === wid;
    }
  }

  private triggerEchoShockwave(colorHex: number): void {
    this.echoShockwaveTimer = 0.72;
    this.echoShockwaveRing.visible = true;
    this.echoShockwaveRing.position.set(this.player.x, this.player.y + 0.14, this.player.z);
    this.echoShockwaveRing.scale.set(0.5, 0.5, 0.5);
    const mat = this.echoShockwaveRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 0.85;
  }

  private applyWorldFlagsToScene(): void {
    this.world.echoPedestalDevice.visible = !this.player.hasEchoDevice;
    this.playerRig.echoGauntlet.visible = this.player.hasEchoDevice;
    this.fpRig.echoGauntletGroup.visible = this.player.hasEchoDevice;
    this.syncEquippedWeaponMesh();
    this.flashlight.intensity = this.player.flashlightOn ? 18 : 0;

    // Relay visual state
    const lampMat = this.world.relayStatusLamp.material as THREE.MeshStandardMaterial;
    if (this.worldFlags.labPowerRestored) {
      lampMat.color.setHex(0x5eead4);
      lampMat.emissive.setHex(0x22d3ee);
      this.world.relayLever.rotation.x = -0.55;
    } else {
      lampMat.color.setHex(0xef4444);
      lampMat.emissive.setHex(0xef4444);
      this.world.relayLever.rotation.x = 0.55;
    }

    // Blast door visual & collider state
    this.doorOpenProgress = this.worldFlags.blastDoorUnlocked ? 1 : 0;
    this.world.blastDoorCollider.active = !this.worldFlags.blastDoorUnlocked;
    this.world.blastDoorLeft.position.x = -1.22 - this.doorOpenProgress * 2.15;
    this.world.blastDoorRight.position.x = 1.22 + this.doorOpenProgress * 2.15;

    // Act 2 Vault Gate visual & collider state
    this.vaultGateOpenProgress = this.worldFlags.vaultUnlocked ? 1 : 0;
    this.world.vaultGateCollider.active = !this.worldFlags.vaultUnlocked;
    this.world.vaultGateLeft.position.x = -1.05 - this.vaultGateOpenProgress * 1.95;
    this.world.vaultGateRight.position.x = 1.05 + this.vaultGateOpenProgress * 1.95;

    // Cause & Effect Reconstructed Echo Skybridge visibility
    this.world.echoSkybridge.visible = this.worldFlags.memoryChoice === 'bridge_restored';

    // Sync defeated boss from saved state
    if (this.worldFlags.bossDefeated) {
      const boss = this.world.enemies.find((e) => e.kind === 'guardian');
      if (boss) {
        boss.hp = 0;
        boss.state = 'ko';
        boss.koProgress = 1;
        boss.root.visible = false;
      }
    }

    // Pickups, Weapon Caches & Story Logs collected state
    for (const item of this.world.interactables) {
      if (item.kind === 'pickup') {
        const isCollected = this.worldFlags.collectedPickupIds.includes(item.id);
        item.collected = isCollected;
        if (item.mesh) item.mesh.visible = !isCollected;
      } else if (item.kind === 'weapon_cache' && item.weaponId) {
        const unlocked = this.player.unlockedWeapons.includes(item.weaponId);
        item.collected = unlocked;
      } else if (item.kind === 'story_log' && item.logId) {
        item.collected = this.worldFlags.discoveredLogIds.includes(item.logId);
      }
    }

    this.world.architectGhost.visible = this.worldFlags.radioActivated;
    this.updateEchoVisualLayer();
  }

  public toggleCameraMode(): void {
    if (this.phase !== 'playing' || this.endingCinematicTimer >= 0) return;
    this.player = togglePlayerCameraMode(this.player);
    this.audio.playKeypadBeep();
    this.syncBodyState();
    this.emitHud();
  }

  public toggleEchoVision(): void {
    if (this.phase !== 'playing' || !this.player.hasEchoDevice) return;
    if (this.player.echoMode === 'off') {
      if (this.survival.echoEnergy < 8) {
        this.showSubtitle('Echo Device', 'Echo Energy depleted. Wait for recharge or use an Echo Battery.', 'echo', 3.0);
        return;
      }
      this.player.echoMode = 'trace';
      this.echoPulseFlash = 1.0;
      this.triggerEchoShockwave(0x5eead4);
      this.audio.playEchoToggle(true);
    } else {
      this.player.echoMode = 'off';
      this.audio.playEchoToggle(false);
    }
    this.updateEchoVisualLayer();
    this.syncBodyState();
    this.emitHud();
  }

  public setEchoMode(mode: EchoMode): void {
    if (this.phase !== 'playing' || !this.player.hasEchoDevice) return;
    if (mode !== 'off' && this.survival.echoEnergy < 5) {
      this.showSubtitle('Echo Device', 'Insufficient Echo Energy.', 'echo', 2.5);
      return;
    }
    const wasOff = this.player.echoMode === 'off';
    this.player.echoMode = mode;
    if (mode !== 'off') {
      this.echoPulseFlash = wasOff ? 1.0 : 0.45;
      const ringColor =
        mode === 'trace' ? 0x5eead4 : mode === 'memory' ? 0x38bdf8 : mode === 'resonance' ? 0x34d399 : 0xf59e0b;
      this.triggerEchoShockwave(ringColor);
      this.audio.playEchoToggle(true);

      // Echo Resonance [3] shatters the Spire Guardian's golden shield within 16m!
      if (mode === 'resonance') {
        const boss = this.world.enemies.find((e) => e.kind === 'guardian' && e.state !== 'ko' && e.shielded);
        if (boss && Math.hypot(boss.x - this.player.x, boss.z - this.player.z) <= 16.5) {
          this.shatterBossShield(boss, 'Echo Resonance shattered the Spire Guardian’s shield! Strike now!');
        }
      }
    } else {
      this.audio.playEchoToggle(false);
    }
    this.updateEchoVisualLayer();
    this.syncBodyState();
    this.emitHud();
  }

  private shatterBossShield(boss: WorldEnemy, message: string): void {
    boss.shielded = false;
    boss.shieldTimer = this.worldFlags.memoryChoice === 'anomalies_suppressed' ? 14.0 : 9.0;
    boss.state = 'stunned';
    boss.stunTimer = 2.0;
    if (boss.bossShieldMesh) boss.bossShieldMesh.visible = false;
    this.audio.playShieldShatter();
    this.trauma = Math.min(1, this.trauma + 0.48);
    this.spawnBurst(boss.x, boss.y + 1.8, boss.z, 22);
    this.showSubtitle('Shield Shattered', message, 'echo', 3.8);
    this.emitHud();
  }

  public selectWeapon(weaponId: WeaponId): void {
    if (this.phase !== 'playing') return;
    if (!this.player.unlockedWeapons.includes(weaponId)) return;
    this.player.weaponId = weaponId;
    this.syncEquippedWeaponMesh();
    this.audio.playKeypadBeep();
    this.emitHud();
  }

  public cycleWeapon(): void {
    if (this.phase !== 'playing') return;
    const available = WEAPON_ORDER.filter((w) => this.player.unlockedWeapons.includes(w));
    if (available.length <= 1) return;
    const idx = available.indexOf(this.player.weaponId);
    const next = available[(idx + 1) % available.length];
    this.selectWeapon(next);
  }

  public toggleFlashlight(): void {
    if (this.phase !== 'playing') return;
    this.player.flashlightOn = !this.player.flashlightOn;
    this.flashlight.intensity = this.player.flashlightOn ? 18 : 0;
    this.audio.playFlashlightClick();
    this.emitHud();
  }

  public triggerJump(): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    this.jumpBufferTimer = 0.14;
  }

  public triggerDash(): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    if (this.dashCooldown > 0 || this.survival.stamina < 18) return;

    this.survival.stamina = Math.max(0, this.survival.stamina - 20);
    this.dashTimer = 0.24;
    this.dashCooldown = 1.45;

    // Dash along current movement input or facing forward
    const kb = this.settings.keyBindings;
    const fwd =
      (this.keysHeld.has(kb.moveForward) || this.keysHeld.has('ArrowUp') ? 1 : 0) -
      (this.keysHeld.has(kb.moveBack) || this.keysHeld.has('ArrowDown') ? 1 : 0);
    const str = (this.keysHeld.has(kb.moveRight) ? 1 : 0) - (this.keysHeld.has(kb.moveLeft) ? 1 : 0);
    const sinY = Math.sin(this.player.yaw);
    const cosY = Math.cos(this.player.yaw);
    if (Math.abs(fwd) > 0.1 || Math.abs(str) > 0.1) {
      const len = Math.hypot(fwd, str);
      const nf = fwd / len;
      const ns = str / len;
      this.dashDirX = -sinY * nf + cosY * ns;
      this.dashDirZ = -cosY * nf - sinY * ns;
    } else {
      this.dashDirX = -sinY;
      this.dashDirZ = -cosY;
    }
    this.audio.playDashWhoosh();
    this.spawnBurst(this.player.x, this.player.y + 0.65, this.player.z, 8);
    this.emitHud();
  }

  public triggerQuickHeal(): boolean {
    if (this.phase !== 'playing') return false;
    return this.useItem('medkit');
  }

  public toggleCrouch(): void {
    if (this.phase !== 'playing') return;
    this.player.crouching = !this.player.crouching;
    this.emitHud();
  }

  public setTouchMove(dx: number, dy: number): void {
    this.touchMoveX = THREE.MathUtils.clamp(dx, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(dy, -1, 1);
  }

  public rotateLook(deltaYaw: number, deltaPitch: number): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    const inv = this.settings.invertY ? -1 : 1;
    this.player.yaw -= deltaYaw * this.settings.mouseSensitivity;
    this.player.pitch = THREE.MathUtils.clamp(
      this.player.pitch - deltaPitch * this.settings.mouseSensitivity * inv,
      -0.85,
      0.85,
    );
  }

  public submitKeypadCode(code: string): { unlocked: boolean; reason: string } {
    const result = validateDoorKeypad(code, this.worldFlags.labPowerRestored);
    this.audio.playKeypadBeep(result.unlocked);
    if (result.unlocked) {
      this.worldFlags.blastDoorUnlocked = true;
      this.worldFlags.discoveredCode = true;
      this.world.blastDoorCollider.active = false;
      this.audio.playBlastDoorOpen();
      this.trauma = Math.min(1, this.trauma + 0.45);
      this.showSubtitle('Sector 07 Seal', 'Clearance 0742 accepted. Surface breach unsealed.', 'system', 4.5);
      this.saveGame();
    } else {
      this.showSubtitle('Keypad Terminal', result.reason, 'system', 4.0);
    }
    this.emitHud();
    return result;
  }

  public craftItem(recipeId: string): boolean {
    const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
    if (!recipe) return false;
    const res = applyCraftRecipe(
      this.inventory,
      recipe,
      this.backpackCapacity,
      this.player.unlockedWeapons,
    );
    if (!res.success) return false;
    this.inventory = res.inventory;
    this.backpackCapacity = res.backpackCapacity;
    this.player.unlockedWeapons = res.unlockedWeapons;
    if (recipe.unlockWeapon) {
      this.player.weaponId = recipe.unlockWeapon;
      this.syncEquippedWeaponMesh();
    }
    this.audio.playPickup();
    this.showSubtitle('Workbench', `Crafted ${recipe.name}.`, 'system', 2.8);
    this.emitHud();
    return true;
  }

  public upgradeWeapon(weaponId: WeaponId): boolean {
    const res = applyWeaponUpgrade(
      this.inventory,
      weaponId,
      this.player.unlockedWeapons,
      this.player.weaponUpgrades,
      this.player.ammo,
    );
    if (!res.success) return false;
    this.inventory = res.inventory;
    this.player.weaponUpgrades = res.weaponUpgrades;
    this.player.ammo = res.ammo;
    this.audio.playPickup();
    const lvl = res.weaponUpgrades[weaponId];
    this.showSubtitle(
      'Weapon Workbench',
      `Upgraded ${WEAPON_DEFS[weaponId].name} to Lv.${lvl} (+22% Damage, Faster Handling).`,
      'echo',
      3.5,
    );
    this.saveGame();
    this.emitHud();
    return true;
  }

  public startBlock(): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    if (!this.blocking) {
      this.blocking = true;
      this.parryWindow = 0.36;
      this.emitHud();
    }
  }

  public stopBlock(): void {
    if (this.blocking) {
      this.blocking = false;
      this.blockTapTimer = 0;
      this.emitHud();
    }
  }

  public triggerBlockParryPulse(): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    this.blocking = true;
    this.parryWindow = 0.38;
    this.blockTapTimer = 0.58;
    this.emitHud();
  }

  public applyMemoryAlteration(choice: MemoryAlterationChoice): void {
    this.worldFlags.memoryChoice = choice;
    this.applyWorldFlagsToScene();
    this.echoPulseFlash = 1.0;
    this.triggerEchoShockwave(choice === 'bridge_restored' ? 0x38bdf8 : 0x34d399);
    this.audio.playEchoToggle(true);
    this.trauma = Math.min(1, this.trauma + 0.35);

    if (choice === 'bridge_restored') {
      this.showSubtitle(
        'Memory Altered · Cause & Effect',
        'Overpass Skybridge reconstructed at 5.4m! Climb either ladder to cross—warning: Spire anomalies stirred!',
        'echo',
        6.0,
      );
    } else if (choice === 'anomalies_suppressed') {
      const hollow = this.world.enemies.find((e) => e.kind === 'hollow' && e.state !== 'ko');
      if (hollow) hollow.hp = Math.min(hollow.hp, 30);
      this.showSubtitle(
        'Memory Altered · Cause & Effect',
        'Power diverted! Plaza Memory Hollow weakened and Spire Guardian shield recharge slowed.',
        'echo',
        6.0,
      );
    }
    this.saveGame();
    this.emitHud();
  }

  public cycleWeather(): void {
    const idx = WEATHER_ORDER.indexOf(this.weather);
    this.weather = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
    this.weatherTimer = 0;
    if (this.weather === 'thunderstorm') {
      this.lightningFlash = 0.9;
      this.audio.playThunderRumble();
    }
    this.showSubtitle('Atmospheric Cycle', `Weather shifted to ${WEATHER_LABELS[this.weather]}.`, 'system', 3.0);
    this.emitHud();
  }

  public speakStoryLogById(logId: string): void {
    const logDef = STORY_LOGS.find((l) => l.id === logId);
    if (!logDef) return;
    this.audio.unlock();
    this.audio.speakStoryLog(`${logDef.title}. ${logDef.author}. ${logDef.body}`, true);
  }

  public chooseEnding(endingId: EndingId): void {
    this.worldFlags.endingChosen = endingId;
    this.setModalOpen(false);
    this.endingCinematicTimer = 0;
    this.echoPulseFlash = 1.0;
    this.triggerEchoShockwave(
      endingId === 'restore_humanity' ? 0x5eead4 : endingId === 'merge_lattice' ? 0x38bdf8 : 0xe09f3e,
    );
    this.audio.playEndingChord();
    this.showSubtitle(
      'Zero-Point Core',
      endingId === 'restore_humanity'
        ? 'Override accepted. Streaming humanity’s consciousness back to the living skyline...'
        : endingId === 'merge_lattice'
          ? 'Neural synchronization complete. Subject 07 merges with the Zero-Point Lattice...'
          : 'Core destabilization initiated. Shattering the Architect’s archive forever...',
      'architect',
      4.5,
    );
    this.saveGame();
    this.emitHud();
  }

  public useItem(itemId: ItemId): boolean {
    if (itemId === 'noise_distraction') {
      return this.throwNoiseDistraction();
    }
    const res = useConsumableItem(this.inventory, this.survival, this.player.ammo, itemId);
    if (!res.used) {
      this.showSubtitle('Inventory', res.message, 'system', 2.4);
      this.emitHud();
      return false;
    }
    this.inventory = res.inventory;
    this.survival = res.survival;
    this.player.ammo = res.ammo;
    this.audio.playPickup();
    this.showSubtitle('Inventory', res.message, 'system', 2.6);
    this.emitHud();
    return true;
  }

  public throwNoiseDistraction(): boolean {
    const qty = this.inventory.noise_distraction ?? 0;
    if (qty <= 0) {
      this.showSubtitle('Tactical', 'No Acoustic Decoys in bag. Craft one in Inventory [Tab].', 'system', 2.8);
      this.emitHud();
      return false;
    }
    if (qty - 1 <= 0) delete this.inventory.noise_distraction;
    else this.inventory.noise_distraction = qty - 1;

    const fx = -Math.sin(this.player.yaw);
    const fz = -Math.cos(this.player.yaw);
    const tx = this.player.x + fx * 7.5;
    const tz = this.player.z + fz * 7.5;
    const ty = groundHeightAt(tx, tz) + 0.25;

    if (this.activeDecoy) {
      this.scene.remove(this.activeDecoy.mesh);
    }
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.24, 10),
      new THREE.MeshStandardMaterial({
        color: 0xe09f3e,
        emissive: 0xe09f3e,
        emissiveIntensity: 1.6,
        roughness: 0.3,
      }),
    );
    mesh.position.set(tx, ty, tz);
    this.scene.add(mesh);
    this.activeDecoy = { x: tx, y: ty, z: tz, timer: 11.0, mesh };
    this.audio.playDecoyChime();
    this.spawnBurst(tx, ty, tz, 10);
    this.showSubtitle('Acoustic Decoy', 'Metallic lure deployed — Echo Stalkers will investigate the chime.', 'system', 3.5);
    this.emitHud();
    return true;
  }

  public selectMarcusDialogue(choiceId: string): { speaker: string; text: string } | null {
    const choice = MARCUS_DIALOGUE_CHOICES.find((c) => c.id === choiceId);
    if (!choice) return null;
    if (choice.requiresItem && (this.inventory[choice.requiresItem] ?? 0) <= 0) {
      return null;
    }
    if (choice.consumeItem) {
      const rem = (this.inventory[choice.consumeItem] ?? 0) - 1;
      if (rem <= 0) delete this.inventory[choice.consumeItem];
      else this.inventory[choice.consumeItem] = rem;
    }
    this.worldFlags.marcusSpoken = true;
    this.worldFlags.marcusTrust = THREE.MathUtils.clamp(this.worldFlags.marcusTrust + choice.trustDelta, -2, 3);
    if (choice.marksHelped) this.worldFlags.marcusHelped = true;
    if (choice.grantAmmo) this.player.ammo += choice.grantAmmo;
    this.audio.playPickup();
    this.showSubtitle(choice.responseSpeaker, choice.responseText, 'npc', 6.5);
    this.saveGame();
    this.emitHud();
    return { speaker: choice.responseSpeaker, text: choice.responseText };
  }

  public triggerInteract(): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    const target = this.activeInteractable;
    if (!target) return;

    if (target.kind === 'echo_pedestal' && !this.player.hasEchoDevice) {
      this.player.hasEchoDevice = true;
      this.player.echoMode = 'trace';
      this.world.echoPedestalDevice.visible = false;
      this.playerRig.echoGauntlet.visible = true;
      this.echoPulseFlash = 1.0;
      this.audio.playEchoToggle(true);
      this.spawnBurst(target.x, target.y, target.z, 18);
      this.updateEchoVisualLayer();
      this.showSubtitle(
        'Echo Device Online',
        'Trace [1] active. Follow the footprints from the Blast Door to recover the clearance memory.',
        'echo',
        5.5,
      );
      this.saveGame();
      this.syncBodyState();
      this.emitHud();
      return;
    }

    if (target.kind === 'anya_memory') {
      if (this.player.echoMode !== 'memory') {
        this.setEchoMode('memory');
      }
      this.worldFlags.watchedAnyaMemory = true;
      this.worldFlags.discoveredCode = true;
      this.echoPulseFlash = 0.85;
      this.audio.playEchoToggle(true);
      this.showSubtitle(
        'Dr. Anya (Memory Echo)',
        '"Sector 07 seal code is 0-7-4-2. If auxiliary power drops, resonate the bay relay beside me—don’t let him keep you asleep."',
        'echo',
        7.0,
      );
      this.emitHud();
      return;
    }

    if (target.kind === 'relay_console') {
      if (this.player.echoMode !== 'resonance') {
        this.showSubtitle(
          'Auxiliary Power Relay',
          'Circuit fused in the present. Switch to Echo Resonance [3] to synchronize its memory state.',
          'echo',
          4.2,
        );
        this.emitHud();
        return;
      }
      if (!this.worldFlags.labPowerRestored) {
        this.worldFlags.labPowerRestored = true;
        this.applyWorldFlagsToScene();
        this.echoPulseFlash = 0.9;
        this.trauma = Math.min(1, this.trauma + 0.3);
        this.audio.playKeypadBeep(true);
        this.spawnBurst(target.x, target.y + 0.4, target.z, 16);
        this.showSubtitle(
          'Power Restored',
          'Resonance bridge held! Blast door terminal is now online.',
          'echo',
          4.8,
        );
        this.saveGame();
        this.emitHud();
      }
      return;
    }

    if (target.kind === 'blast_keypad') {
      if (this.worldFlags.blastDoorUnlocked) {
        this.showSubtitle('Sector 07 Seal', 'Blast door is already open.', 'system', 2.4);
      } else {
        this.setModalOpen(true);
        this.callbacks.onOpenKeypad();
      }
      return;
    }

    if (target.kind === 'eve_memory') {
      if (this.player.echoMode !== 'memory') {
        this.setEchoMode('memory');
      }
      this.worldFlags.watchedEveMemory = true;
      this.echoPulseFlash = 0.85;
      this.audio.playEchoToggle(true);
      this.showSubtitle('Eve (Memory Echo)', '"You promised you would come back."', 'echo', 5.5);
      this.emitHud();
      return;
    }

    if (target.kind === 'fracture_rift') {
      if (this.player.echoMode !== 'fracture') {
        this.showSubtitle('Reality Fracture', 'Engage Echo Fracture [4] to inspect this anomaly.', 'echo', 3.4);
        this.emitHud();
        return;
      }
      if (!target.collected) {
        target.collected = true;
        if (target.mesh) target.mesh.visible = false;
        this.worldFlags.fracturesFound += 1;
        this.echoPulseFlash = 0.9;
        this.audio.playPickup();
        this.spawnBurst(target.x, target.y, target.z, 16);
        this.showSubtitle(
          'Reality Fracture Analyzed',
          this.worldFlags.fracturesFound === 1
            ? 'Hidden log: "Subject 07 co-authored the Echo consciousness archive."'
            : 'Hidden log: "The skyline never decayed naturally—this entire city is a reconstructed layer."',
          'echo',
          6.5,
        );
        this.emitHud();
      }
      return;
    }

    if (target.kind === 'marcus_npc') {
      this.setModalOpen(true);
      this.callbacks.onOpenDialogue();
      return;
    }

    if (target.kind === 'memory_bridge_anchor') {
      this.setModalOpen(true);
      this.callbacks.onOpenMemoryChoice();
      return;
    }

    if (target.kind === 'climb_ladder' && target.climbTopPos && target.climbBottomPos) {
      const goingUp = this.player.y < 3.6;
      const dest = goingUp ? target.climbTopPos : target.climbBottomPos;
      this.player.x = dest.x;
      this.player.y = dest.y;
      this.player.z = dest.z;
      this.playerVy = 0;
      this.grounded = true;
      this.audio.playLadderClimb();
      this.showSubtitle(
        'High Ground',
        goingUp
          ? 'Climbed onto elevated balcony (5.4m). Scout enemies or cross the Echo Skybridge!'
          : 'Descended back to street level.',
        'system',
        3.2,
      );
      this.emitHud();
      return;
    }

    if (target.kind === 'radio_console') {
      if (!this.worldFlags.bossDefeated) {
        this.showSubtitle(
          'Broadcast Spire Jammed',
          'Defeat the Spire Guardian first! Pulse Echo Resonance [3] or Parry [B] to shatter its shield.',
          'architect',
          4.8,
        );
        this.emitHud();
        return;
      }
      if (!this.worldFlags.radioActivated) {
        this.worldFlags.radioActivated = true;
        this.worldFlags.vaultUnlocked = true;
        this.world.vaultGateCollider.active = false;
        this.world.architectGhost.visible = true;
        this.audio.playBlastDoorOpen();
        this.audio.playEndingChord();
        this.trauma = Math.min(1, this.trauma + 0.45);
        this.showSubtitle(
          'Act 2 Unlocked · Echo Core Vault',
          '“You were never supposed to wake up.” The Spire Vault Gate behind the tower is now open — descend north!',
          'architect',
          6.8,
        );
        this.saveGame();
        this.emitHud();
      }
      return;
    }

    if (target.kind === 'vault_core_console') {
      this.setModalOpen(true);
      this.callbacks.onOpenEndingChoice();
      return;
    }

    if (target.kind === 'weapon_cache' && target.weaponId && !target.collected) {
      target.collected = true;
      if (!this.player.unlockedWeapons.includes(target.weaponId)) {
        this.player.unlockedWeapons = [...this.player.unlockedWeapons, target.weaponId];
      }
      this.player.weaponId = target.weaponId;
      if (target.weaponId === 'plasma_blade') {
        this.worldFlags.armoryUnlocked = true;
      }
      if (target.bonusAmmo) {
        this.player.ammo += target.bonusAmmo;
      }
      this.syncEquippedWeaponMesh();
      this.audio.playPickup();
      this.spawnBurst(target.x, target.y + 0.3, target.z, 18);
      const wDef = WEAPON_DEFS[target.weaponId];
      this.showSubtitle(
        'Weapon Acquired',
        `${wDef.name} equipped (+${target.bonusAmmo ?? 0} Pulse Cells). ${wDef.role}.`,
        'echo',
        5.0,
      );
      this.saveGame();
      this.emitHud();
      return;
    }

    if (target.kind === 'story_log' && target.logId) {
      const logDef = STORY_LOGS.find((l) => l.id === target.logId);
      if (logDef) {
        if (!this.worldFlags.discoveredLogIds.includes(logDef.id)) {
          this.worldFlags.discoveredLogIds = [...this.worldFlags.discoveredLogIds, logDef.id];
        }
        target.collected = true;
        this.audio.playPickup();
        this.audio.speakStoryLog(`${logDef.title}. ${logDef.body}`, this.settings.voicedLogs);
        this.spawnBurst(target.x, target.y, target.z, 10);
        this.showSubtitle(
          `Archive Log · ${logDef.title}`,
          `${logDef.body} (Saved in Help & Story Journal [${formatKeyCode(this.settings.keyBindings.journal)}])`,
          'echo',
          7.5,
        );
        this.emitHud();
      }
      return;
    }

    if (target.kind === 'pickup' && !target.collected && target.itemId) {
      const { next, added } = addInventoryItem(
        this.inventory,
        target.itemId,
        target.qty ?? 1,
        this.backpackCapacity,
      );
      if (added === 0) {
        this.showSubtitle('Backpack Full', 'Use items or craft Improved Backpack in Inventory [Tab].', 'system', 3.2);
        this.emitHud();
        return;
      }
      this.inventory = next;
      target.collected = true;
      this.worldFlags.collectedPickupIds.push(target.id);
      if (target.mesh) target.mesh.visible = false;
      this.audio.playPickup();
      this.spawnBurst(target.x, target.y, target.z, 8);
      this.showSubtitle('Collected', `${target.label.replace('Collect ', '')} stored in backpack.`, 'system', 2.4);
      this.emitHud();
    }
  }

  public triggerAttack(): void {
    this.executeAttack(false);
  }

  public triggerHeavyAttack(): void {
    this.executeAttack(true);
  }

  private executeAttack(isHeavy: boolean): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    if (this.attackCooldown > 0) return;

    if (isHeavy) {
      if (this.survival.stamina < 16) {
        this.showSubtitle('Combat', 'Low Stamina for Heavy Power Attack.', 'system', 2.0);
        return;
      }
      this.survival.stamina = Math.max(0, this.survival.stamina - 18);
    }

    const wDef = WEAPON_DEFS[this.player.weaponId];
    const upgradeLvl = this.player.weaponUpgrades[this.player.weaponId] ?? 0;
    const baseCd = computeWeaponCooldown(wDef.id, upgradeLvl);
    this.heavyAttackActive = isHeavy;

    if (wDef.kind === 'ranged') {
      const ammoNeed = isHeavy ? wDef.ammoCost + 1 : wDef.ammoCost;
      if (this.player.ammo < ammoNeed) {
        this.showSubtitle(
          wDef.name,
          `Requires ${ammoNeed} Pulse Cell${ammoNeed > 1 ? 's' : ''}. Switch weapons [${formatKeyCode(this.settings.keyBindings.weaponNext)}] or craft ammo.`,
          'system',
          2.8,
        );
        this.emitHud();
        return;
      }
      this.player.ammo -= ammoNeed;
      this.attackCooldown = isHeavy ? baseCd * 1.3 : baseCd;
      this.attackSwingMax = isHeavy ? 0.24 : 0.18;
      this.attackSwingTimer = this.attackSwingMax;
      this.trauma = Math.min(1, this.trauma + (isHeavy ? 0.42 : wDef.id === 'arc_rifle' ? 0.34 : 0.2));

      if (isHeavy) this.audio.playHeavySwing();
      if (wDef.id === 'arc_rifle') this.audio.playArcRifleShot();
      else this.audio.playPulseShot();

      const origin = this._v1.set(this.player.x, this.player.y + (this.player.crouching ? 1.1 : 1.48), this.player.z);
      const dir = this._v2
        .set(
          -Math.sin(this.player.yaw) * Math.cos(this.player.pitch),
          Math.sin(this.player.pitch),
          -Math.cos(this.player.yaw) * Math.cos(this.player.pitch),
        )
        .normalize();

      // Trigger brief muzzle flash light ahead of player
      this.muzzleLight.position.copy(origin).addScaledVector(dir, 0.75);
      this.muzzleLight.color.setHex(isHeavy ? 0x5eead4 : wDef.id === 'arc_rifle' ? 0x38bdf8 : 0xffcf77);
      this.muzzleLight.intensity = isHeavy ? 18 : wDef.id === 'arc_rifle' ? 14 : 9;
      this.muzzleFlashTimer = 0.075;

      let hitEnemy = null as WorldEnemy | null;
      let bestDist = wDef.range;
      for (const enemy of this.world.enemies) {
        if (enemy.state === 'ko') continue;
        const ex = enemy.x - origin.x;
        const ey = enemy.y + (enemy.kind === 'watcher' ? 2.6 : enemy.kind === 'guardian' ? 1.7 : 1.15) - origin.y;
        const ez = enemy.z - origin.z;
        const proj = ex * dir.x + ey * dir.y + ez * dir.z;
        if (proj < 0.5 || proj > bestDist) continue;
        const perpSq = ex * ex + ey * ey + ez * ez - proj * proj;
        const hitRadiusSq = enemy.kind === 'guardian' ? 2.8 : wDef.id === 'arc_rifle' || isHeavy ? 1.85 : 1.25;
        if (perpSq < hitRadiusSq) {
          bestDist = proj;
          hitEnemy = enemy;
        }
      }

      const endPoint = this._v3.copy(origin).addScaledVector(dir, bestDist);
      const posAttr = this.tracerLine.geometry.attributes.position as THREE.BufferAttribute;
      posAttr.setXYZ(0, origin.x, origin.y - 0.12, origin.z);
      posAttr.setXYZ(1, endPoint.x, endPoint.y, endPoint.z);
      posAttr.needsUpdate = true;
      (this.tracerLine.material as THREE.LineBasicMaterial).color.setHex(
        isHeavy ? 0x5eead4 : wDef.id === 'arc_rifle' ? 0x38bdf8 : 0xe09f3e,
      );
      this.tracerLine.visible = true;
      this.tracerTimer = isHeavy || wDef.id === 'arc_rifle' ? 0.13 : 0.085;

      if (hitEnemy) {
        const dmg = computeWeaponDamage(wDef.id, hitEnemy.kind, upgradeLvl, isHeavy);
        this.damageEnemy(hitEnemy, dmg, dir.x, dir.z, isHeavy);
      } else {
        this.spawnBurst(endPoint.x, endPoint.y, endPoint.z, isHeavy || wDef.id === 'arc_rifle' ? 12 : 6);
      }
      this.emitHud();
    } else {
      // Melee Attack (Alloy Crowbar or Echo Plasma Blade — Heavy Cleave or Quick Slash)
      this.attackCooldown = isHeavy ? baseCd * 1.45 : baseCd;
      this.attackSwingMax = isHeavy ? 0.36 : wDef.id === 'plasma_blade' ? 0.24 : 0.3;
      this.attackSwingTimer = this.attackSwingMax;
      const fx = -Math.sin(this.player.yaw);
      const fz = -Math.cos(this.player.yaw);
      let hitAny = false;

      const arcMat = this.playerRig.slashArcMesh.material as THREE.MeshBasicMaterial;
      arcMat.color.setHex(isHeavy ? 0xe09f3e : wDef.id === 'plasma_blade' ? 0x5eead4 : 0xe2e8f0);

      const strikeReach = isHeavy ? wDef.range + 0.85 : wDef.range;
      const dotThreshold = isHeavy ? -0.15 : 0.2;

      for (const enemy of this.world.enemies) {
        if (enemy.state === 'ko') continue;
        const dx = enemy.x - this.player.x;
        const dz = enemy.z - this.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= strikeReach) {
          const dot = (dx * fx + dz * fz) / Math.max(0.001, dist);
          if (dot > dotThreshold) {
            const dmg = computeWeaponDamage(wDef.id, enemy.kind, upgradeLvl, isHeavy);
            this.damageEnemy(enemy, dmg, fx, fz, isHeavy);
            hitAny = true;
          }
        }
      }
      if (isHeavy) this.audio.playHeavySwing();
      else if (wDef.id === 'plasma_blade') this.audio.playPlasmaSlash(hitAny);
      else this.audio.playMeleeSwing(hitAny);
      if (hitAny) {
        this.trauma = Math.min(1, this.trauma + (isHeavy ? 0.48 : 0.34));
      }
    }
  }

  private damageEnemy(
    enemy: WorldEnemy,
    dmg: number,
    dirX: number,
    dirZ: number,
    isHeavy = false,
  ): void {
    // Spire Guardian golden shield absorbs standard attacks until shattered by Resonance [3], Heavy [T], or Parry [B]
    let effectiveDmg = dmg;
    if (enemy.kind === 'guardian' && enemy.shielded) {
      if (isHeavy) {
        this.shatterBossShield(enemy, 'Heavy Power Attack shattered the Spire Guardian’s shield!');
        effectiveDmg = Math.round(dmg * 0.8);
      } else {
        effectiveDmg = Math.max(4, Math.round(dmg * 0.2));
        this.showSubtitle(
          'Guardian Shield Active',
          'Shield deflected impact! Pulse Echo Resonance [3], Heavy Attack [T], or Parry [B] to shatter it.',
          'architect',
          3.0,
        );
      }
    }

    enemy.hp = Math.max(0, enemy.hp - effectiveDmg);
    enemy.hitFlashTimer = 0.08;
    this.hitstopTimer = enemy.hp <= 0 ? 0.065 : isHeavy ? 0.055 : 0.04;

    if (isHeavy && enemy.hp > 0 && enemy.kind !== 'guardian') {
      enemy.state = 'stunned';
      enemy.stunTimer = 1.25;
    }

    // Knockback impulse (reduced for heavy Spire Guardian boss)
    const kbScale = enemy.kind === 'guardian' ? 0.3 : isHeavy ? 1.35 : 0.85;
    const pushed = resolveCircleAabbCollisions(
      enemy.x + dirX * kbScale,
      enemy.z + dirZ * kbScale,
      0.55,
      this.world.colliders,
    );
    enemy.x = pushed.x;
    enemy.z = pushed.z;
    enemy.y = groundHeightAt(enemy.x, enemy.z);

    this.spawnBurst(enemy.x, enemy.y + 1.2, enemy.z, enemy.hp <= 0 ? 22 : 12);

    if (enemy.hp <= 0) {
      enemy.state = 'ko';
      enemy.koProgress = 0;
      if (enemy.bossShieldMesh) enemy.bossShieldMesh.visible = false;
      this.worldFlags.enemiesDefeated += 1;
      if (enemy.kind === 'guardian') {
        this.worldFlags.bossDefeated = true;
        this.audio.playShieldShatter();
        this.showSubtitle(
          'Spire Guardian Defeated',
          'Signal jammer down! Activate the Broadcast Spire Radio Transmitter [E] to unlock Act 2.',
          'echo',
          5.5,
        );
        this.saveGame();
      } else {
        this.showSubtitle(
          'Threat Neutralized',
          `${ENEMY_ARCHETYPES[enemy.kind].name} dispersed.`,
          'system',
          2.6,
        );
      }
      this.emitHud();
    } else if (enemy.state === 'patrol' || enemy.state === 'investigate') {
      enemy.state = 'chase';
    }
  }

  private spawnBurst(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * 3.8;
      p.vx = Math.cos(ang) * spd;
      p.vy = 1.6 + Math.random() * 3.2;
      p.vz = Math.sin(ang) * spd;
      p.maxLife = 0.28 + Math.random() * 0.34;
      p.life = p.maxLife;
      p.scale = 0.6 + Math.random() * 0.8;
    }
  }

  private updateEchoVisualLayer(): void {
    const mode = this.player.echoMode;
    this.world.traceFootprints.visible = mode === 'trace';
    this.world.anyaGhost.visible = mode === 'memory' || mode === 'resonance';
    this.world.eveGhost.visible = mode === 'memory';
    for (const fm of this.world.fractureMeshes) {
      const matchingInteract = this.world.interactables.find((it) => it.mesh === fm);
      fm.visible = mode === 'fracture' && !(matchingInteract?.collected ?? false);
    }

    const gMat = this.playerRig.echoGauntletCore.material as THREE.MeshStandardMaterial;
    const fpMat = this.fpRig.echoGauntletCore.material as THREE.MeshStandardMaterial;
    const hex =
      mode === 'off'
        ? 0x38bdf8
        : mode === 'trace'
          ? 0x5eead4
          : mode === 'memory'
            ? 0x38bdf8
            : mode === 'resonance'
              ? 0x34d399
              : 0xf59e0b;
    const intensity = mode === 'off' ? 0.55 : 1.9;
    gMat.emissive.setHex(hex);
    gMat.emissiveIntensity = intensity;
    fpMat.emissive.setHex(hex);
    fpMat.emissiveIntensity = intensity;
  }

  private showSubtitle(
    speaker: string,
    text: string,
    accent: SubtitleCue['accent'],
    durationSec: number,
  ): void {
    this.subtitle = {
      id: `${Date.now()}_${Math.random()}`,
      speaker,
      text,
      accent,
      expiresAt: this.elapsedSeconds + durationSec,
    };
  }

  private exitPointerLock(): void {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
  }

  private snapGameplayCamera(): void {
    const eyeY = this.player.y + (this.player.crouching ? 1.15 : 1.62);
    if (this.player.cameraMode === 'first') {
      this.camCurrentPos.set(this.player.x, eyeY, this.player.z);
    } else {
      const sinY = Math.sin(this.player.yaw);
      const cosY = Math.cos(this.player.yaw);
      this.camCurrentPos.set(this.player.x + sinY * 3.4 + cosY * 0.55, eyeY + 0.55, this.player.z + cosY * 3.4 - sinY * 0.55);
    }
    this.camCurrentLook.set(
      this.player.x - Math.sin(this.player.yaw) * 8,
      eyeY + Math.sin(this.player.pitch) * 6,
      this.player.z - Math.cos(this.player.yaw) * 8,
    );
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
  }

  // =========================================================================
  // EVENT BINDINGS (Windows Custom Keybindings, Mouse, Wheel, PointerLock)
  // =========================================================================
  private onKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const kb = this.settings.keyBindings;

    // Title screen Start shortcut
    if (this.phase === 'title') {
      if ((code === 'Enter' || code === 'Space') && !this.modalOpen) {
        e.preventDefault();
        this.startNewGame();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.modalOpen) return;
      if (this.phase === 'playing') {
        e.preventDefault();
        this.pauseGame();
      } else if (this.phase === 'paused') {
        e.preventDefault();
        this.resumeGame();
      }
      return;
    }

    if (code === kb.inventory && this.phase === 'playing') {
      e.preventDefault();
      this.callbacks.onToggleInventory();
      return;
    }

    if (code === kb.journal && this.phase === 'playing') {
      e.preventDefault();
      this.callbacks.onToggleJournal();
      return;
    }

    if (code === 'KeyM' && !this.modalOpen) {
      this.settings.muted = !this.settings.muted;
      this.audio.setMuted(this.settings.muted);
      return;
    }

    if (this.phase !== 'playing' || this.modalOpen) return;

    const alreadyHeld = this.keysHeld.has(code);
    this.keysHeld.add(code);

    if (code === kb.jump && !alreadyHeld) {
      e.preventDefault();
      this.triggerJump();
    } else if (code === kb.dash && !alreadyHeld) {
      e.preventDefault();
      this.triggerDash();
    } else if (code === kb.cameraSwitch && !alreadyHeld) {
      this.toggleCameraMode();
    } else if (code === kb.echoToggle && !alreadyHeld) {
      this.toggleEchoVision();
    } else if (code === 'Digit1' && !alreadyHeld) {
      this.setEchoMode('trace');
    } else if (code === 'Digit2' && !alreadyHeld) {
      this.setEchoMode('memory');
    } else if (code === 'Digit3' && !alreadyHeld) {
      this.setEchoMode('resonance');
    } else if (code === 'Digit4' && !alreadyHeld) {
      this.setEchoMode('fracture');
    } else if (code === kb.interact && !alreadyHeld) {
      this.triggerInteract();
    } else if ((code === kb.crouch || code === 'ControlLeft') && !alreadyHeld) {
      this.toggleCrouch();
    } else if (code === kb.weaponNext && !alreadyHeld) {
      this.cycleWeapon();
    } else if (code === kb.attack && !alreadyHeld) {
      this.triggerAttack();
    } else if (code === kb.heavyAttack && !alreadyHeld) {
      this.triggerHeavyAttack();
    } else if (code === kb.blockParry && !alreadyHeld) {
      this.startBlock();
    } else if (code === kb.throwDecoy && !alreadyHeld) {
      this.throwNoiseDistraction();
    } else if (code === kb.flashlight && !alreadyHeld) {
      this.toggleFlashlight();
    } else if (code === kb.quickHeal && !alreadyHeld) {
      this.triggerQuickHeal();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
    if (e.code === this.settings.keyBindings.blockParry) {
      this.stopBlock();
    }
    // Variable jump height cut when jump key released early while ascending
    if (e.code === this.settings.keyBindings.jump && this.playerVy > 1.8) {
      this.playerVy *= 0.5;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' || this.modalOpen) return;
    if (Math.abs(e.deltaY) > 10) {
      this.cycleWeapon();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || this.modalOpen) return;
    this.audio.unlock();

    if (e.button === 0) {
      if (!this.pointerLocked && !this.settings.touchControls) {
        this.renderer.domElement.requestPointerLock?.();
      }
      if (this.pointerLocked) {
        if (e.shiftKey) this.triggerHeavyAttack();
        else this.triggerAttack();
      } else {
        this.draggingLook = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
    } else if (e.button === 2) {
      this.startBlock();
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || this.modalOpen) return;
    if (this.pointerLocked) {
      this.rotateLook(e.movementX * 0.0024, e.movementY * 0.0022);
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.rotateLook(dx * 0.0042, dy * 0.0036);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.draggingLook = false;
    if (e.button === 2) this.stopBlock();
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private onWindowBlur = (): void => {
    this.keysHeld.clear();
    this.draggingLook = false;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      this.draggingLook = false;
    }
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('contextmenu', this.onContextMenu);
  }

  // =========================================================================
  // MAIN LOOP (Software-WebGL safe `afterDraw` vs GPU `requestAnimationFrame`)
  // =========================================================================
  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(this.tick, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 6);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.min(Math.max((now - this.lastTimeMs) / 1000, 0.001), 0.16);
    this.lastTimeMs = now;

    // Sub-step physics at <= 0.05s increments so software WebGL keeps real-time movement speed without tunneling
    const steps = Math.max(1, Math.ceil(rawDt / 0.05));
    const stepDt = rawDt / steps;
    for (let s = 0; s < steps; s++) {
      this.updateFrame(stepDt);
    }
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private updateFrame(dt: number): void {
    // Always animate subtle world ambience (even on title screen)
    const timeSec = performance.now() * 0.001;
    this.world.echoPedestalRing.rotation.y += dt * 1.1;
    this.world.echoPedestalRing.rotation.x = Math.sin(timeSec * 0.9) * 0.28;
    if (this.world.echoPedestalDevice.visible) {
      this.world.echoPedestalDevice.position.y = 1.54 + Math.sin(timeSec * 2.2) * 0.06;
      this.world.echoPedestalDevice.rotation.y += dt * 0.7;
    }

    // Flickering Marcus camp brazier & subtle human breathing
    this.world.marcusFlame.scale.y = 0.88 + Math.sin(timeSec * 14) * 0.16;
    this.world.marcusLight.intensity = 4.2 + Math.sin(timeSec * 11) * 0.65;
    this.world.marcusTorso.position.y = 0.94 + Math.sin(timeSec * 1.9) * 0.015;
    this.world.marcusTorso.rotation.y = Math.sin(timeSec * 0.65) * 0.06;

    // Broadcast spire aviation beacon, Memory Anchor ring & Act 2 Zero-Point Core animations
    const beaconMat = this.world.spireBeacon.material as THREE.MeshStandardMaterial;
    beaconMat.emissiveIntensity = 1.3 + Math.sin(timeSec * 3.2) * 0.9;
    this.world.memoryAnchorRing.rotation.y += dt * 1.4;
    this.world.memoryAnchorRing.rotation.x = Math.sin(timeSec * 1.1) * 0.35;
    this.world.zeroPointOuterRing.rotation.y += dt * 0.7;
    this.world.zeroPointOuterRing.rotation.x += dt * 0.32;
    this.world.zeroPointInnerRing.rotation.y -= dt * 1.25;
    this.world.zeroPointInnerRing.rotation.z += dt * 0.55;
    this.world.zeroPointCrystal.rotation.y += dt * 0.9;
    this.world.zeroPointCrystal.position.y = 3.55 + Math.sin(timeSec * 2.1) * 0.16;

    // Animate fracture rifts
    for (const fm of this.world.fractureMeshes) {
      if (fm.visible) {
        fm.rotation.y += dt * 1.4;
        fm.rotation.x += dt * 0.8;
      }
    }

    // Animate collectibles gently bobbing
    for (const it of this.world.interactables) {
      if (it.kind === 'pickup' && !it.collected && it.mesh) {
        it.mesh.children[0].rotation.y += dt * 1.5;
        it.mesh.children[0].position.y = 0.48 + Math.sin(timeSec * 2.5 + it.x) * 0.07;
      }
    }

    // Title Screen: Live 3D World Camera Tour framed cleanly down the central Sector 07 atrium
    if (this.phase === 'title') {
      const sway = Math.sin(timeSec * 0.28) * 0.35;
      this.camera.position.set(0.35 + sway, 2.15 + Math.sin(timeSec * 0.4) * 0.08, 10.8);
      this.camera.lookAt(-2.55, 1.35, 3.6);
      this.playerRig.root.visible = true;
      this.fpRig.root.visible = false;
      this.playerRig.root.position.set(0.55, 0, 7.4);
      this.playerRig.root.rotation.y = 0.15;
      this.updateHumanAnimation(dt, false, false, timeSec);
      return;
    }

    if (this.phase !== 'playing') {
      return;
    }

    // Decay hit flashes, parry timers, lightning flash, screen trauma, muzzle flash & Echo shockwave
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    this.parryFlash = Math.max(0, this.parryFlash - dt * 2.6);
    this.echoPulseFlash = Math.max(0, this.echoPulseFlash - dt * 2.2);
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);
    if (this.parryWindow > 0) this.parryWindow = Math.max(0, this.parryWindow - dt);
    if (this.blockTapTimer > 0) {
      this.blockTapTimer -= dt;
      if (this.blockTapTimer <= 0) this.blocking = false;
    }
    if (this.tracerTimer > 0) {
      this.tracerTimer -= dt;
      if (this.tracerTimer <= 0) this.tracerLine.visible = false;
    }
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) this.muzzleLight.intensity = 0;
    }
    if (this.echoShockwaveTimer > 0) {
      this.echoShockwaveTimer = Math.max(0, this.echoShockwaveTimer - dt);
      const t = 1 - this.echoShockwaveTimer / 0.72;
      const rad = 0.5 + t * 14.5;
      this.echoShockwaveRing.scale.set(rad, rad, rad);
      const mat = this.echoShockwaveRing.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * 0.72;
      if (this.echoShockwaveTimer <= 0) this.echoShockwaveRing.visible = false;
    }
    this.updateParticles(dt);

    // Hitstop freezes gameplay simulation briefly on heavy hits/kills
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.updateCamera(dt);
      return;
    }

    this.elapsedSeconds += dt;
    if (this.subtitle && this.elapsedSeconds > this.subtitle.expiresAt) {
      this.subtitle = null;
    }

    // Smoothly slide Sector 07 blast doors & Act 2 Spire Vault Gate open once unlocked
    if (this.worldFlags.blastDoorUnlocked && this.doorOpenProgress < 1) {
      this.doorOpenProgress = Math.min(1, this.doorOpenProgress + dt * 0.72);
      this.world.blastDoorLeft.position.x = -1.22 - this.doorOpenProgress * 2.15;
      this.world.blastDoorRight.position.x = 1.22 + this.doorOpenProgress * 2.15;
    }
    if (this.worldFlags.vaultUnlocked && this.vaultGateOpenProgress < 1) {
      this.vaultGateOpenProgress = Math.min(1, this.vaultGateOpenProgress + dt * 0.65);
      this.world.vaultGateLeft.position.x = -1.05 - this.vaultGateOpenProgress * 1.95;
      this.world.vaultGateRight.position.x = 1.05 + this.vaultGateOpenProgress * 1.95;
    }

    // Ending cinematic camera sweep around the Zero-Point Consciousness Core
    if (this.endingCinematicTimer >= 0) {
      this.endingCinematicTimer += dt;
      this.fpRig.root.visible = false;
      const ang = this.endingCinematicTimer * 0.42;
      const targetCam = this._v1.set(Math.sin(ang) * 7.5, 3.6, -106.5 + Math.cos(ang) * 7.5);
      const coreLook = this._v2.set(0, 3.4, -106.5);
      const damp = 1 - Math.exp(-2.4 * dt);
      this.camCurrentPos.lerp(targetCam, damp);
      this.camCurrentLook.lerp(coreLook, damp);
      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camCurrentLook);

      if (this.endingCinematicTimer >= 3.6) {
        this.phase = 'gameover';
        this.gameOverReason = 'victory';
        this.syncBodyState();
        this.emitHud();
      }
      return;
    }

    // Update active Acoustic Decoy timer
    if (this.activeDecoy) {
      this.activeDecoy.timer -= dt;
      this.activeDecoy.mesh.rotation.y += dt * 4;
      if (this.activeDecoy.timer <= 0) {
        this.scene.remove(this.activeDecoy.mesh);
        this.activeDecoy = null;
      }
    }

    const gpInput = this.pollGamepad(dt);
    if (!this.modalOpen) {
      this.updatePlayerMovement(dt, gpInput.moveX, gpInput.moveY);
    }
    this.updateEnemies(dt);
    this.updateWeatherAndRain(dt);
    this.updateAtmosphereAndAudio(dt);
    this.updateNearestInteractable();
    this.updateCamera(dt);

    // Throttled HUD snapshot push (~10Hz)
    this.hudThrottleAccum += dt;
    if (this.hudThrottleAccum >= 0.1) {
      this.hudThrottleAccum = 0;
      this.emitHud();
    }
  }

  private pollGamepad(dt: number): { moveX: number; moveY: number } {
    let moveX = 0;
    let moveY = 0;
    const pads = navigator.getGamepads?.();
    if (!pads) return { moveX, moveY };
    let activePad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      if (pads[i] && pads[i]!.connected) {
        activePad = pads[i];
        break;
      }
    }
    this.gamepadConnected = Boolean(activePad);
    if (!activePad || this.modalOpen) return { moveX, moveY };

    const deadzone = 0.18;
    const lx = Math.abs(activePad.axes[0] ?? 0) > deadzone ? activePad.axes[0] : 0;
    const ly = Math.abs(activePad.axes[1] ?? 0) > deadzone ? activePad.axes[1] : 0;
    const rx = Math.abs(activePad.axes[2] ?? 0) > deadzone ? activePad.axes[2] : 0;
    const ry = Math.abs(activePad.axes[3] ?? 0) > deadzone ? activePad.axes[3] : 0;

    moveX = lx;
    moveY = ly;
    if (rx !== 0 || ry !== 0) {
      this.rotateLook(rx * dt * 2.4, ry * dt * 1.9);
    }

    const pressed = activePad.buttons.map((b) => b.pressed);
    const justPressed = (idx: number) => Boolean(pressed[idx] && !this.prevGamepadButtons[idx]);

    if (justPressed(0)) this.triggerJump(); // A / Cross
    if (justPressed(1)) this.triggerDash(); // B / Circle
    if (justPressed(2)) this.triggerInteract(); // X / Square
    if (justPressed(3)) this.toggleCameraMode(); // Y / Triangle
    if (justPressed(5)) this.triggerAttack(); // RB / R1
    if (justPressed(7)) this.triggerHeavyAttack(); // RT / R2
    if (justPressed(12)) this.toggleEchoVision(); // D-Pad Up
    if (justPressed(13)) this.cycleWeapon(); // D-Pad Down

    if (pressed[4] && !this.prevGamepadButtons[4]) this.startBlock(); // LB / L1
    if (!pressed[4] && this.prevGamepadButtons[4]) this.stopBlock();

    this.prevGamepadButtons = pressed;
    return { moveX, moveY };
  }

  private updatePlayerMovement(dt: number, gpMoveX = 0, gpMoveY = 0): void {
    const kb = this.settings.keyBindings;
    const timeSec = performance.now() * 0.001;

    // Keyboard yaw turn fallback (ArrowLeft / ArrowRight)
    if (this.keysHeld.has('ArrowLeft')) this.player.yaw += 1.9 * dt;
    if (this.keysHeld.has('ArrowRight')) this.player.yaw -= 1.9 * dt;

    let forwardIn =
      (this.keysHeld.has(kb.moveForward) || this.keysHeld.has('ArrowUp') ? 1 : 0) -
      (this.keysHeld.has(kb.moveBack) || this.keysHeld.has('ArrowDown') ? 1 : 0);
    let strafeIn =
      (this.keysHeld.has(kb.moveRight) ? 1 : 0) - (this.keysHeld.has(kb.moveLeft) ? 1 : 0);

    forwardIn = THREE.MathUtils.clamp(forwardIn - this.touchMoveY - gpMoveY, -1, 1);
    strafeIn = THREE.MathUtils.clamp(strafeIn + this.touchMoveX + gpMoveX, -1, 1);

    const moving = Math.abs(forwardIn) > 0.05 || Math.abs(strafeIn) > 0.05;
    const wantsSprint =
      (this.keysHeld.has(kb.sprint) || this.keysHeld.has('ShiftRight')) &&
      moving &&
      !this.player.crouching &&
      !this.blocking &&
      this.survival.stamina > 6;

    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);

    let moveX = 0;
    let moveZ = 0;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      moveX = this.dashDirX * 14.5 * dt;
      moveZ = this.dashDirZ * 14.5 * dt;
    } else if (moving) {
      const baseSpeed = this.blocking ? 2.6 : this.player.crouching ? 3.1 : wantsSprint ? 7.9 : 5.4;
      const len = Math.hypot(forwardIn, strafeIn);
      const nf = forwardIn / len;
      const ns = strafeIn / len;
      const sinY = Math.sin(this.player.yaw);
      const cosY = Math.cos(this.player.yaw);
      moveX = (-sinY * nf + cosY * ns) * baseSpeed * dt;
      moveZ = (-cosY * nf - sinY * ns) * baseSpeed * dt;
    }

    if (Math.abs(moveX) > 1e-5 || Math.abs(moveZ) > 1e-5) {
      let nextX = THREE.MathUtils.clamp(this.player.x + moveX, -36, 36);
      let nextZ = THREE.MathUtils.clamp(this.player.z + moveZ, -114.2, 15.2);

      const resolved = resolveCircleAabbCollisions(nextX, nextZ, 0.45, this.world.colliders, this.player.y);
      nextX = resolved.x;
      nextZ = resolved.z;

      const stepDist = Math.hypot(nextX - this.player.x, nextZ - this.player.z);
      this.walkDist += stepDist;
      this.footstepAccum += stepDist;
      if (this.grounded && this.dashTimer <= 0 && this.footstepAccum >= (wantsSprint ? 1.75 : 1.45)) {
        this.footstepAccum = 0;
        this.audio.playFootstep(this.region === 'forgotten_city', this.player.crouching);
      }

      this.player.x = nextX;
      this.player.z = nextZ;
    }

    // Jump with coyote time & input buffer + elevated balconies/skybridge/vault support
    const floorY = groundHeightAt(this.player.x, this.player.z, {
      currentY: this.player.y,
      bridgeRestored: this.worldFlags.memoryChoice === 'bridge_restored',
    });
    if (this.grounded) {
      this.coyoteTimer = 0.1;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      if (this.coyoteTimer > 0) {
        this.playerVy = 6.3;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.audio.playFootstep(this.region === 'forgotten_city', false);
      }
    }

    this.playerVy -= 18.5 * dt;
    this.player.y += this.playerVy * dt;
    if (this.player.y <= floorY) {
      if (!this.grounded && this.playerVy < -3.0) {
        this.landingDip = Math.min(0.16, Math.abs(this.playerVy) * 0.02);
        this.audio.playFootstep(this.region === 'forgotten_city', false);
      }
      this.player.y = floorY;
      this.playerVy = 0;
      this.grounded = true;
    } else if (this.player.y > floorY + 0.12) {
      this.grounded = false;
    }
    this.landingDip = Math.max(0, this.landingDip - dt * 0.9);

    // Region detection (Sector 07 Lab -> Forgotten City -> Act 2 Echo Core Vault)
    const nextRegion: RegionId =
      this.player.z < -85.0 ? 'echo_vault' : this.player.z < -25.5 ? 'forgotten_city' : 'facility';
    if (nextRegion !== this.region) {
      this.region = nextRegion;
      this.syncBodyState();
      if (nextRegion === 'forgotten_city') {
        this.showSubtitle(
          'The Forgotten City · 2189',
          'Overgrown ruins stretch toward the Broadcast Spire. Watch for the Spire Guardian and climb ladders for high ground.',
          'system',
          5.5,
        );
        this.saveGame();
      } else if (nextRegion === 'echo_vault') {
        this.showSubtitle(
          'Act 2 · The Echo Core Vault',
          'You have entered the Zero-Point Consciousness Chamber. Eve and The Architect await at the Core Console.',
          'architect',
          6.0,
        );
        this.saveGame();
      }
      this.emitHud();
    }

    // Survival tick (includes dynamic rain temperature cooling)
    const survRes = tickSurvival(this.survival, dt, {
      sprinting: wantsSprint,
      moving,
      echoMode: this.player.echoMode,
      region: this.region,
      weather: this.weather,
    });
    this.survival = survRes.stats;
    if (survRes.echoDepleted && this.player.echoMode !== 'off') {
      this.player.echoMode = 'off';
      this.audio.playEchoToggle(false);
      this.updateEchoVisualLayer();
      this.syncBodyState();
      this.showSubtitle('Echo Device', 'Echo Energy exhausted. Returning to normal perception.', 'echo', 3.0);
    }

    // Cooldowns & attack swing timer
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.attackSwingTimer > 0) this.attackSwingTimer = Math.max(0, this.attackSwingTimer - dt);

    // Sync Explorer 3D rig transform + 1st-Person Viewmodel Arms
    this.playerRig.root.position.set(this.player.x, this.player.y, this.player.z);
    this.playerRig.root.rotation.y = this.player.yaw;
    this.playerRig.root.visible = this.player.cameraMode === 'third';
    this.fpRig.root.visible = this.player.cameraMode === 'first' && this.endingCinematicTimer < 0;

    this.updateHumanAnimation(dt, moving || this.dashTimer > 0, wantsSprint, timeSec);
    if (this.fpRig.root.visible) {
      this.updateFirstPersonViewmodel(dt, moving || this.dashTimer > 0, wantsSprint, timeSec);
    }

    // Update dynamic flashlight position & aim direction
    if (this.player.flashlightOn) {
      const flY = this.player.y + (this.player.crouching ? 1.05 : 1.48);
      const lookX = -Math.sin(this.player.yaw) * Math.cos(this.player.pitch);
      const lookY = Math.sin(this.player.pitch);
      const lookZ = -Math.cos(this.player.yaw) * Math.cos(this.player.pitch);
      this.flashlight.position.set(this.player.x, flY, this.player.z);
      this.flashlightTarget.position.set(
        this.player.x + lookX * 14,
        flY + lookY * 14,
        this.player.z + lookZ * 14,
      );
      this.flashlightTarget.updateMatrixWorld();
    }
  }

  private updateFirstPersonViewmodel(dt: number, moving: boolean, sprinting: boolean, timeSec: number): void {
    const damp = Math.min(1, dt * 16);
    const bobAmp = moving && this.grounded ? (sprinting ? 0.022 : 0.013) : 0.004;
    const bobPhase = moving ? this.walkDist * 3.3 : timeSec * 1.8;
    const bobX = Math.cos(bobPhase * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(bobPhase)) * bobAmp;

    // Left arm & glowing Echo wrist gauntlet raises slightly when Echo Vision is active
    const echoRaise = this.player.echoMode !== 'off' ? 0.08 : 0;
    const lTargetX = -0.26 + bobX * 0.6;
    const lTargetY = -0.25 + echoRaise - bobY;
    this.fpRig.leftArmGroup.position.x += (lTargetX - this.fpRig.leftArmGroup.position.x) * damp;
    this.fpRig.leftArmGroup.position.y += (lTargetY - this.fpRig.leftArmGroup.position.y) * damp;
    this.fpRig.echoGauntletCore.rotation.y += dt * 1.8;

    // Right arm & equipped weapon: idle sway, melee/heavy slash, ranged recoil, or defensive block guard
    const swingRatio = this.attackSwingTimer > 0 ? this.attackSwingTimer / Math.max(0.01, this.attackSwingMax) : 0;
    const wDef = WEAPON_DEFS[this.player.weaponId];
    let rTargetX = 0.24 - bobX;
    let rTargetY = -0.24 - bobY;
    let rTargetZ = -0.46;
    let rRotX = 0.1;
    let rRotY = -0.15;
    let rRotZ = 0.06;

    if (this.blocking) {
      rTargetX = 0.12;
      rTargetY = -0.18;
      rTargetZ = -0.4;
      rRotX = 0.25;
      rRotY = 0.55;
      rRotZ = 0.72;
    } else if (swingRatio > 0) {
      const s = Math.sin(swingRatio * Math.PI);
      if (wDef.kind === 'ranged') {
        rTargetZ = -0.46 + s * (this.heavyAttackActive ? 0.12 : 0.075);
        rRotX = 0.1 + s * 0.24;
      } else {
        const mult = this.heavyAttackActive ? 1.45 : 1.0;
        rTargetX = 0.24 - s * 0.34 * mult;
        rTargetY = -0.24 + s * 0.08;
        rRotX = 0.1 - s * 0.68 * mult;
        rRotY = -0.15 + s * 0.65;
        rRotZ = 0.06 + s * 0.55;
      }
    }

    this.fpRig.rightArmGroup.position.x += (rTargetX - this.fpRig.rightArmGroup.position.x) * damp;
    this.fpRig.rightArmGroup.position.y += (rTargetY - this.fpRig.rightArmGroup.position.y) * damp;
    this.fpRig.rightArmGroup.position.z += (rTargetZ - this.fpRig.rightArmGroup.position.z) * damp;
    this.fpRig.rightArmGroup.rotation.x += (rRotX - this.fpRig.rightArmGroup.rotation.x) * damp;
    this.fpRig.rightArmGroup.rotation.y += (rRotY - this.fpRig.rightArmGroup.rotation.y) * damp;
    this.fpRig.rightArmGroup.rotation.z += (rRotZ - this.fpRig.rightArmGroup.rotation.z) * damp;
  }

  /**
   * Articulated realistic human animation controller:
   * breathing, stride hip/knee/elbow flexion, torso counter-twist, sprint lean,
   * crouch compression, airborne jump tuck, and weapon-specific combat stances.
   */
  private updateHumanAnimation(dt: number, moving: boolean, sprinting: boolean, timeSec: number): void {
    const rig = this.playerRig;
    const damp = Math.min(1, dt * 14);
    const crouch = this.player.crouching;
    const dashing = this.dashTimer > 0;
    const stridePhase = this.walkDist * (sprinting ? 3.55 : 3.25);

    // 1. Pelvis vertical motion (crouch, landing dip, natural double-frequency walk bounce)
    const walkBob = moving && this.grounded ? Math.abs(Math.sin(stridePhase)) * (sprinting ? 0.065 : 0.038) : 0;
    const targetPelvisY = (crouch ? 0.72 : 0.92) + walkBob - this.landingDip;
    rig.pelvis.position.y += (targetPelvisY - rig.pelvis.position.y) * damp;

    // 2. Spine / Torso breathing, sprint forward lean & natural shoulder counter-twist
    const breath = Math.sin(timeSec * 2.2) * 0.014;
    rig.torso.position.y = 0.09 + breath;
    const targetTorsoLean = dashing ? -0.34 : crouch ? -0.26 : sprinting ? -0.18 : moving ? -0.06 : 0;
    const targetTorsoTwist = moving && this.grounded ? Math.sin(stridePhase) * (sprinting ? 0.14 : 0.08) : 0;
    rig.torso.rotation.x += (targetTorsoLean - rig.torso.rotation.x) * damp;
    rig.torso.rotation.y += (targetTorsoTwist - rig.torso.rotation.y) * damp;

    // Subtle natural head micro-scan while idle, stabilized while moving
    const targetHeadYaw = moving ? -targetTorsoTwist * 0.65 : Math.sin(timeSec * 0.75) * 0.1;
    const targetHeadPitch = THREE.MathUtils.clamp(this.player.pitch * 0.45, -0.32, 0.32);
    rig.headGroup.rotation.y += (targetHeadYaw - rig.headGroup.rotation.y) * damp;
    rig.headGroup.rotation.x += (targetHeadPitch - rig.headGroup.rotation.x) * damp;

    // 3. Articulated Legs (Hip swing + natural knee bend during stride/crouch/jump)
    let lHipX = 0;
    let rHipX = 0;
    let lKneeX = 0;
    let rKneeX = 0;

    if (!this.grounded) {
      // Athletic mid-air jump tuck
      lHipX = 0.48;
      lKneeX = -0.85;
      rHipX = -0.22;
      rKneeX = -0.55;
    } else if (moving) {
      const amp = sprinting ? 0.74 : crouch ? 0.42 : 0.54;
      const sL = Math.sin(stridePhase);
      const sR = -sL;
      const baseCrouchHip = crouch ? 0.34 : 0;
      const baseCrouchKnee = crouch ? -0.64 : 0;

      lHipX = baseCrouchHip + sL * amp;
      rHipX = baseCrouchHip + sR * amp;
      // Knees flex naturally backward as the trailing foot lifts & swings forward
      lKneeX = baseCrouchKnee - Math.max(0, -Math.cos(stridePhase)) * (sprinting ? 0.95 : 0.62) - 0.08;
      rKneeX = baseCrouchKnee - Math.max(0, Math.cos(stridePhase)) * (sprinting ? 0.95 : 0.62) - 0.08;
    } else if (crouch) {
      lHipX = 0.42;
      rHipX = 0.35;
      lKneeX = -0.78;
      rKneeX = -0.72;
    } else {
      // Relaxed grounded stance
      lHipX = 0.04;
      rHipX = -0.04;
      lKneeX = -0.08;
      rKneeX = -0.06;
    }

    rig.leftHip.rotation.x += (lHipX - rig.leftHip.rotation.x) * damp;
    rig.rightHip.rotation.x += (rHipX - rig.rightHip.rotation.x) * damp;
    rig.leftKnee.rotation.x += (lKneeX - rig.leftKnee.rotation.x) * damp;
    rig.rightKnee.rotation.x += (rKneeX - rig.rightKnee.rotation.x) * damp;

    // 4. Articulated Arms (Natural counter-swing + weapon stances + melee slash arc)
    const armSwing = moving && this.grounded ? Math.sin(stridePhase) * (sprinting ? 0.65 : 0.42) : 0;
    const wDef = WEAPON_DEFS[this.player.weaponId];
    const swingRatio = this.attackSwingTimer > 0 ? this.attackSwingTimer / Math.max(0.01, this.attackSwingMax) : 0;

    let lShoulderX = -armSwing;
    let lShoulderZ = 0.06;
    let lElbowX = sprinting ? 0.92 : moving ? 0.48 : 0.22;

    let rShoulderX = armSwing;
    let rShoulderZ = -0.06;
    let rElbowX = sprinting ? 0.85 : moving ? 0.45 : 0.28;

    if (wDef.kind === 'ranged') {
      // Aiming stance with recoil kick
      const recoil = swingRatio > 0 ? Math.sin(swingRatio * Math.PI) * (wDef.id === 'arc_rifle' ? 0.38 : 0.24) : 0;
      rShoulderX = 1.28 + recoil;
      rElbowX = 0.22;
      if (wDef.id === 'arc_rifle') {
        // Two-handed rifle grip support
        lShoulderX = 1.15 + recoil * 0.7;
        lShoulderZ = -0.34;
        lElbowX = 0.72;
      }
    } else {
      // Melee ready stance + sweeping diagonal slash
      if (swingRatio > 0) {
        const sweep = Math.sin(swingRatio * Math.PI);
        rShoulderX = 1.45 * sweep - 0.35;
        rShoulderZ = -0.32 * (1 - swingRatio);
        rElbowX = 0.55 + sweep * 0.45;
      } else if (wDef.id === 'plasma_blade') {
        rShoulderX = 0.32 + armSwing * 0.5;
        rElbowX = 0.58;
      }
    }

    rig.leftShoulder.rotation.x += (lShoulderX - rig.leftShoulder.rotation.x) * damp;
    rig.leftShoulder.rotation.z += (lShoulderZ - rig.leftShoulder.rotation.z) * damp;
    rig.leftElbow.rotation.x += (lElbowX - rig.leftElbow.rotation.x) * damp;

    rig.rightShoulder.rotation.x += (rShoulderX - rig.rightShoulder.rotation.x) * damp;
    rig.rightShoulder.rotation.z += (rShoulderZ - rig.rightShoulder.rotation.z) * damp;
    rig.rightElbow.rotation.x += (rElbowX - rig.rightElbow.rotation.x) * damp;

    // 5. Dynamic Melee Slash Energy Ribbon Arc
    const arcMat = rig.slashArcMesh.material as THREE.MeshBasicMaterial;
    if (wDef.kind === 'melee' && swingRatio > 0) {
      arcMat.opacity = Math.sin(swingRatio * Math.PI) * (wDef.id === 'plasma_blade' ? 0.85 : 0.42);
      rig.slashArcMesh.rotation.z = (1 - swingRatio) * 1.6 - 0.8;
    } else {
      arcMat.opacity = 0;
    }
  }

  private updateEnemies(dt: number): void {
    const wantsSprint = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight');
    let warning: string | null = null;

    for (const enemy of this.world.enemies) {
      // KO topple / dissolve transition
      if (enemy.state === 'ko') {
        enemy.koProgress = Math.min(1, enemy.koProgress + dt * 2.2);
        enemy.root.rotation.z = enemy.koProgress * (Math.PI / 2);
        const s = Math.max(0.01, 1 - enemy.koProgress * 0.9);
        enemy.root.scale.set(s, s, s);
        if (enemy.koProgress >= 1) enemy.root.visible = false;
        continue;
      }

      // Hit flash recovery
      if (enemy.hitFlashTimer > 0) {
        enemy.hitFlashTimer -= dt;
        for (const m of enemy.hitFlashMeshes) {
          const mat = m.material as THREE.MeshStandardMaterial;
          mat.emissive.setHex(enemy.hitFlashTimer > 0 ? 0xffffff : 0x000000);
          mat.emissiveIntensity = enemy.hitFlashTimer > 0 ? 1.4 : 0;
        }
      }

      // Idle animations per archetype + Spire Guardian gyro & shield recharge
      if (enemy.kind === 'watcher') {
        enemy.extraAnimPart.rotation.z += dt * 1.8;
      } else if (enemy.kind === 'hollow') {
        enemy.extraAnimPart.rotation.y += dt * 2.2;
      } else if (enemy.kind === 'guardian') {
        const phase2 = enemy.hp <= enemy.maxHp * 0.5;
        enemy.extraAnimPart.rotation.y += dt * (phase2 ? 3.4 : 1.6);
        enemy.extraAnimPart.rotation.z += dt * (phase2 ? 2.0 : 0.8);
        if (!enemy.shielded) {
          enemy.shieldTimer -= dt;
          if (enemy.shieldTimer <= 0) {
            enemy.shielded = true;
            if (enemy.bossShieldMesh) enemy.bossShieldMesh.visible = true;
            this.showSubtitle('Spire Guardian', 'Golden Resonance Shield restored! Pulse Resonance [3] or Heavy [T].', 'architect', 2.8);
          }
        } else if (enemy.bossShieldMesh) {
          enemy.bossShieldMesh.rotation.y += dt * 0.7;
        }
      }

      const cfg = ENEMY_ARCHETYPES[enemy.kind];
      const distToPlayer = Math.hypot(this.player.x - enemy.x, this.player.z - enemy.z);

      // Only actively engage once player is in the Forgotten City
      if (this.region !== 'forgotten_city') {
        enemy.patrolAngle += dt * 0.45;
        const px = enemy.homeX + Math.cos(enemy.patrolAngle) * (enemy.kind === 'guardian' ? 2.2 : 3.5);
        const pz = enemy.homeZ + Math.sin(enemy.patrolAngle) * (enemy.kind === 'guardian' ? 2.2 : 3.5);
        enemy.x = px;
        enemy.z = pz;
        enemy.y = groundHeightAt(px, pz);
        enemy.root.position.set(enemy.x, enemy.y, enemy.z);
        continue;
      }

      const distToNoise = this.activeDecoy
        ? Math.hypot(this.activeDecoy.x - enemy.x, this.activeDecoy.z - enemy.z)
        : 999;

      // Handle stunned -> telegraph -> attack -> recover finite state machine
      if (enemy.state === 'stunned') {
        enemy.stunTimer -= dt;
        enemy.telegraphMat.emissiveIntensity = 0.25;
        if (enemy.stunTimer <= 0) {
          enemy.state = 'chase';
          enemy.telegraphMat.emissiveIntensity = 1.0;
        }
      } else if (enemy.state === 'telegraph') {
        enemy.stateTimer -= dt;
        enemy.telegraphMat.emissiveIntensity = 3.2;
        warning = `${cfg.name} incoming — Parry [${formatKeyCode(this.settings.keyBindings.blockParry)}] or Dash!`;
        if (enemy.stateTimer <= 0) {
          enemy.state = 'recover';
          enemy.stateTimer = enemy.kind === 'guardian' && enemy.hp <= enemy.maxHp * 0.5 ? 0.78 : 1.05;
          enemy.telegraphMat.emissiveIntensity = 1.0;

          // Deal damage if player is still in strike radius (unless on high 5.4m balcony above melee reach)
          const strikeRange = enemy.kind === 'watcher' ? cfg.attackRange + 1.2 : cfg.attackRange + 0.9;
          const heightClear = enemy.kind !== 'watcher' && this.player.y - enemy.y > 2.4;
          if (distToPlayer <= strikeRange && !heightClear) {
            this.applyPlayerDamage(cfg.damage, cfg.name, enemy);
          }
        }
      } else if (enemy.state === 'recover') {
        enemy.stateTimer -= dt;
        if (enemy.stateTimer <= 0) {
          enemy.state = 'chase';
        }
      } else {
        const nextPerception = evaluateEnemyPerception({
          kind: enemy.kind,
          distToPlayer,
          playerCrouching: this.player.crouching,
          playerSprinting: wantsSprint,
          hasNoiseDistraction: Boolean(this.activeDecoy),
          distToNoise,
          currentState: enemy.state,
          weather: this.weather,
        });

        if (nextPerception === 'telegraph') {
          enemy.state = 'telegraph';
          enemy.stateTimer = cfg.telegraphDuration;
          this.audio.playEnemyTelegraph(enemy.kind);
        } else {
          enemy.state = nextPerception;
        }

        // Execute distinct movement policy per archetype
        let targetX = enemy.homeX;
        let targetZ = enemy.homeZ;
        const speedBoost =
          enemy.kind === 'guardian'
            ? (enemy.hp <= enemy.maxHp * 0.5 ? 1.22 : 1.0) *
              (this.worldFlags.memoryChoice === 'bridge_restored' ? 1.12 : 1.0)
            : 1.0;
        let moveSpd = cfg.speed * 0.55 * speedBoost;

        if (enemy.state === 'investigate' && this.activeDecoy) {
          targetX = this.activeDecoy.x;
          targetZ = this.activeDecoy.z;
          moveSpd = cfg.speed * 0.85;
        } else if (enemy.state === 'chase') {
          warning = warning ?? `${cfg.name} tracking your position`;
          moveSpd = cfg.speed * speedBoost;
          if (enemy.kind === 'watcher') {
            enemy.patrolAngle += dt * 1.1;
            targetX = this.player.x + Math.cos(enemy.patrolAngle) * 7.5;
            targetZ = this.player.z + Math.sin(enemy.patrolAngle) * 7.5;
          } else if (enemy.kind === 'hollow') {
            const ang = Math.atan2(this.player.z - enemy.z, this.player.x - enemy.x) + enemy.flankSign * 0.55;
            targetX = enemy.x + Math.cos(ang) * 4;
            targetZ = enemy.z + Math.sin(ang) * 4;
          } else {
            targetX = this.player.x;
            targetZ = this.player.z;
          }
        } else {
          enemy.patrolAngle += dt * 0.55;
          const r = enemy.kind === 'guardian' ? 3.2 : 4.5;
          targetX = enemy.homeX + Math.cos(enemy.patrolAngle) * r;
          targetZ = enemy.homeZ + Math.sin(enemy.patrolAngle) * r;
        }

        const dx = targetX - enemy.x;
        const dz = targetZ - enemy.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.35) {
          const nx = enemy.x + (dx / d) * moveSpd * dt;
          const nz = enemy.z + (dz / d) * moveSpd * dt;
          const res = resolveCircleAabbCollisions(nx, nz, 0.55, this.world.colliders);
          enemy.x = res.x;
          enemy.z = res.z;
          enemy.yaw = Math.atan2(-dx, -dz);
        }
      }

      enemy.y = groundHeightAt(enemy.x, enemy.z);
      enemy.root.position.set(enemy.x, enemy.y, enemy.z);
      enemy.root.rotation.y = enemy.yaw;
    }

    this.activeEnemyWarning = warning;
  }

  private applyPlayerDamage(amount: number, sourceName: string, attacker?: WorldEnemy): void {
    // Brief invulnerability frames during Evade Dash
    if (this.dashTimer > 0) {
      this.showSubtitle('Evaded', `Dodged ${sourceName} strike!`, 'echo', 1.8);
      return;
    }

    // Evaluate Block & Timed Parry
    const defense = evaluateBlockOrParry({
      incomingDamage: amount,
      blocking: this.blocking,
      parryWindowRemaining: this.parryWindow,
      stamina: this.survival.stamina,
      attackerKind: attacker?.kind ?? 'stalker',
    });

    if (defense.outcome === 'parry') {
      this.survival.stamina = Math.max(0, this.survival.stamina - defense.staminaCost);
      this.parryFlash = 1.0;
      this.hitstopTimer = 0.06;
      this.trauma = Math.min(1, this.trauma + 0.32);
      this.audio.playParryClang();
      if (attacker && attacker.state !== 'ko') {
        if (attacker.kind === 'guardian' && attacker.shielded) {
          this.shatterBossShield(attacker, `PERFECT PARRY! Reflected strike & shattered Spire Guardian’s shield!`);
        } else {
          attacker.state = 'stunned';
          attacker.stunTimer = 2.0;
          this.showSubtitle('Perfect Parry', `Reflected ${sourceName} strike (-${defense.reflectDamage} HP & Staggered)!`, 'echo', 2.8);
        }
        const dx = attacker.x - this.player.x;
        const dz = attacker.z - this.player.z;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        this.damageEnemy(attacker, defense.reflectDamage, dx / len, dz / len, false);
      } else {
        this.showSubtitle('Perfect Parry', `Deflected ${sourceName} strike!`, 'echo', 2.2);
      }
      this.emitHud();
      return;
    }

    if (defense.outcome === 'block') {
      this.survival.stamina = Math.max(0, this.survival.stamina - defense.staminaCost);
      this.survival.health = Math.max(0, this.survival.health - defense.damageTaken);
      this.trauma = Math.min(1, this.trauma + 0.28);
      this.audio.playBlockThud();
      this.showSubtitle('Blocked', `Guarded ${sourceName} (-${defense.damageTaken} Health).`, 'system', 2.0);
    } else {
      this.survival.health = Math.max(0, this.survival.health - defense.damageTaken);
      this.damageFlash = 1.0;
      this.trauma = Math.min(1, this.trauma + 0.65);
      this.audio.playPlayerHurt();
      this.showSubtitle('Warning', `Hit by ${sourceName} (-${defense.damageTaken} Health).`, 'system', 2.4);
    }

    if (this.survival.health <= 0) {
      this.phase = 'gameover';
      this.gameOverReason = 'defeat';
      this.exitPointerLock();
      this.keysHeld.clear();
      this.syncBodyState();
    }
    this.emitHud();
  }

  private updateWeatherAndRain(dt: number): void {
    // Auto-cycle atmospheric weather gently while exploring the Forgotten City
    if (this.region === 'forgotten_city') {
      this.weatherTimer += dt;
      if (this.weatherTimer >= 75) {
        this.weatherTimer = 0;
        const idx = WEATHER_ORDER.indexOf(this.weather);
        this.weather = WEATHER_ORDER[(idx + 1) % WEATHER_ORDER.length];
      }
    }

    const isRaining =
      this.region === 'forgotten_city' &&
      (this.weather === 'echo_rain' || this.weather === 'thunderstorm');
    this.world.rainInst.visible = isRaining;

    if (isRaining) {
      const offsets = this.world.rainOffsets;
      const count = this.world.rainInst.count;
      const fallSpeed = this.weather === 'thunderstorm' ? 25 : 18;
      this._scale.set(1, 1, 1);
      for (let i = 0; i < count; i++) {
        offsets[i * 3 + 1] -= fallSpeed * dt;
        if (offsets[i * 3 + 1] < 0) offsets[i * 3 + 1] += 18;
        this._v1.set(
          this.player.x + offsets[i * 3],
          this.player.y + offsets[i * 3 + 1],
          this.player.z + offsets[i * 3 + 2],
        );
        this._mat4.compose(this._v1, this._quat, this._scale);
        this.world.rainInst.setMatrixAt(i, this._mat4);
      }
      this.world.rainInst.instanceMatrix.needsUpdate = true;

      if (this.weather === 'thunderstorm') {
        this.lightningCooldown -= dt;
        if (this.lightningCooldown <= 0) {
          this.lightningCooldown = 8 + Math.random() * 10;
          this.lightningFlash = 1.0;
          this.audio.playThunderRumble();
        }
      }
    }
  }

  private updateAtmosphereAndAudio(dt: number): void {
    const isEcho = this.player.echoMode !== 'off';
    const isStorm = this.weather === 'echo_rain' || this.weather === 'thunderstorm';
    const targetBg = isEcho
      ? this._fogEcho
      : this.region === 'facility'
        ? this._fogNormalLab
        : this.region === 'echo_vault'
          ? this._fogVault
          : isStorm
            ? this._fogRainCity
            : this._fogNormalCity;

    this._colorWork.copy(this.scene.background as THREE.Color).lerp(targetBg, Math.min(1, dt * 4.5));
    (this.scene.background as THREE.Color).copy(this._colorWork);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this._colorWork);
      const targetDensity = isEcho
        ? 0.032
        : this.region === 'facility'
          ? 0.024
          : this.region === 'echo_vault'
            ? 0.022
            : this.weather === 'overcast_mist' || isStorm
              ? 0.021
              : 0.0155;
      this.scene.fog.density += (targetDensity - this.scene.fog.density) * Math.min(1, dt * 3.5);
    }

    // Lightning flash boosts sky key light momentarily during Thunderstorm
    const baseKey = isStorm ? 1.15 : 1.55;
    this.world.cityKeyLight.intensity = baseKey + this.lightningFlash * 2.8;

    // Adaptive tension soundtrack intensity based on active threats & Spire Guardian boss
    let combatIntensity = 0;
    for (const enemy of this.world.enemies) {
      if (enemy.state === 'ko') continue;
      if (enemy.state === 'chase' || enemy.state === 'telegraph') {
        combatIntensity = Math.max(combatIntensity, enemy.kind === 'guardian' ? 1.0 : 0.62);
      }
    }
    this.audio.updateAmbience(dt, this.player.echoMode, this.region, combatIntensity);
  }

  private updateNearestInteractable(): void {
    let best: WorldInteractable | null = null;
    let bestDist = Infinity;

    for (const it of this.world.interactables) {
      if (it.collected) continue;
      if (it.kind === 'echo_pedestal' && this.player.hasEchoDevice) continue;
      if (it.kind === 'relay_console' && this.worldFlags.labPowerRestored) continue;
      if (it.kind === 'blast_keypad' && this.worldFlags.blastDoorUnlocked) continue;
      if (it.kind === 'anya_memory' && !this.player.hasEchoDevice) continue;
      if (it.kind === 'eve_memory' && !this.player.hasEchoDevice) continue;
      if (it.kind === 'fracture_rift' && !this.player.hasEchoDevice) continue;

      const dist = Math.hypot(it.x - this.player.x, it.z - this.player.z);
      if (dist <= it.radius && dist < bestDist) {
        bestDist = dist;
        best = it;
      }
    }

    this.activeInteractable = best;
    this.interactPrompt = best
      ? {
          id: best.id,
          label: best.label,
          sublabel: best.sublabel,
          requiresEcho: best.requiresEcho,
        }
      : null;
  }

  private updateCamera(dt: number): void {
    const eyeHeight = this.player.crouching ? 1.15 : 1.62;
    const anchorX = this.player.x;
    const anchorY = this.player.y + eyeHeight;
    const anchorZ = this.player.z;

    const sinY = Math.sin(this.player.yaw);
    const cosY = Math.cos(this.player.yaw);
    const cosP = Math.cos(this.player.pitch);
    const sinP = Math.sin(this.player.pitch);

    const lookDirX = -sinY * cosP;
    const lookDirY = sinP;
    const lookDirZ = -cosY * cosP;

    const desiredPos = this._v1;
    const desiredLook = this._v2;

    if (this.player.cameraMode === 'first') {
      desiredPos.set(anchorX, anchorY, anchorZ);
      desiredLook.set(anchorX + lookDirX * 10, anchorY + lookDirY * 10, anchorZ + lookDirZ * 10);
    } else {
      // Third-person over-the-shoulder offset with raycast wall pull-in
      const shoulderOffsetX = cosY * 0.55;
      const shoulderOffsetZ = -sinY * 0.55;
      const distBack = 3.5;

      const targetCamX = anchorX - lookDirX * distBack + shoulderOffsetX;
      const targetCamY = Math.max(this.player.y + 0.65, anchorY - lookDirY * distBack + 0.45);
      const targetCamZ = anchorZ - lookDirZ * distBack + shoulderOffsetZ;

      const origin = this._v3.set(anchorX, anchorY, anchorZ);
      desiredPos.set(targetCamX, targetCamY, targetCamZ);
      const rayDir = desiredPos.clone().sub(origin);
      const maxLen = rayDir.length();
      if (maxLen > 0.05) {
        rayDir.divideScalar(maxLen);
        this._ray.set(origin, rayDir);
        this._ray.near = 0.2;
        this._ray.far = maxLen;
        const hits = this._ray.intersectObjects(this.world.cameraWallMeshes, true);
        if (hits.length > 0 && hits[0].distance < maxLen) {
          desiredPos.copy(origin).addScaledVector(rayDir, Math.max(0.55, hits[0].distance - 0.3));
        }
      }
      desiredLook.set(anchorX + lookDirX * 12, anchorY + lookDirY * 12, anchorZ + lookDirZ * 12);
    }

    const damp = 1 - Math.exp(-16 * dt);
    this.camCurrentPos.lerp(desiredPos, damp);
    this.camCurrentLook.lerp(desiredLook, damp);

    // Subtle trauma camera shake on heavy hits & blast door unlock
    const shakeAmt = this.trauma * this.trauma * 0.18;
    const sx = shakeAmt > 0.001 ? (Math.random() - 0.5) * shakeAmt : 0;
    const sy = shakeAmt > 0.001 ? (Math.random() - 0.5) * shakeAmt : 0;

    this.camera.position.set(this.camCurrentPos.x + sx, this.camCurrentPos.y + sy, this.camCurrentPos.z);
    this.camera.lookAt(this.camCurrentLook);

    // Subtle FOV widening while sprinting, dashing, or in Echo Vision
    const kb = this.settings.keyBindings;
    const sprinting =
      (this.keysHeld.has(kb.sprint) || this.keysHeld.has('ShiftRight')) &&
      (this.keysHeld.has(kb.moveForward) || this.keysHeld.has('ArrowUp'));
    const targetFov = this.dashTimer > 0 ? 73 : this.player.echoMode !== 'off' ? 68 : sprinting ? 69 : 63;
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }
  }

  private updateParticles(dt: number): void {
    let anyActive = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyActive = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._mat4.makeTranslation(0, -100, 0);
        this.particleMesh.setMatrixAt(i, this._mat4);
        continue;
      }
      p.vy -= 9.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.scale * (p.life / p.maxLife);
      this._scale.set(s, s, s);
      this._v1.set(p.x, p.y, p.z);
      this._mat4.compose(this._v1, this._quat, this._scale);
      this.particleMesh.setMatrixAt(i, this._mat4);
    }
    if (anyActive) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private buildMinimapEntities(): MinimapEntity[] {
    const list: MinimapEntity[] = [];
    const stage = computeMissionStage(this.player.hasEchoDevice, this.region, this.worldFlags);

    // Primary mission waypoint
    if (stage === 'get_echo') list.push({ x: 0, z: 4.8, kind: 'objective' });
    else if (stage === 'restore_relay') list.push({ x: 11.4, z: -4.5, kind: 'objective' });
    else if (stage === 'unlock_door') list.push({ x: 2.4, z: -18.5, kind: 'objective' });
    else if (stage === 'escape_city') list.push({ x: 0, z: -28, kind: 'objective' });
    else if (stage === 'meet_marcus') list.push({ x: -9.8, z: -49.5, kind: 'objective' });
    else if (stage === 'defeat_guardian') list.push({ x: 0, z: -68.8, kind: 'objective' });
    else if (stage === 'activate_radio') list.push({ x: 3.2, z: -74.6, kind: 'objective' });
    else if (stage === 'enter_vault') list.push({ x: 0, z: -86.0, kind: 'objective' });
    else if (stage === 'confront_architect') list.push({ x: 0, z: -101.2, kind: 'objective' });

    list.push({ x: -9.8, z: -49.5, kind: 'npc' });

    for (const enemy of this.world.enemies) {
      if (enemy.state === 'ko') continue;
      list.push({
        x: enemy.x,
        z: enemy.z,
        kind: enemy.kind === 'guardian' ? 'boss' : 'enemy',
        alerted: enemy.state === 'chase' || enemy.state === 'telegraph',
      });
    }
    return list;
  }

  private getBossHudStatus(): BossHudStatus | null {
    if (this.region !== 'forgotten_city') return null;
    const boss = this.world.enemies.find((e) => e.kind === 'guardian');
    if (!boss || boss.state === 'ko') return null;
    const dist = Math.hypot(boss.x - this.player.x, boss.z - this.player.z);
    if (dist > 28 && boss.hp === boss.maxHp) return null;
    return {
      active: true,
      name: ENEMY_ARCHETYPES.guardian.name,
      hp: Math.round(boss.hp),
      maxHp: boss.maxHp,
      shielded: boss.shielded,
      shieldTimer: Math.max(0, boss.shieldTimer),
      phase: boss.hp <= boss.maxHp * 0.5 ? 2 : 1,
    };
  }

  private emitHud(): void {
    const stage = computeMissionStage(this.player.hasEchoDevice, this.region, this.worldFlags);
    const obj = getMissionObjective(stage, this.worldFlags);

    this.callbacks.onHudUpdate({
      phase: this.phase,
      gameOverReason: this.gameOverReason,
      endingChosen: this.worldFlags.endingChosen,
      region: this.region,
      weather: this.weather,
      missionStage: stage,
      objectiveText: obj.text,
      objectiveHint: obj.hint,
      survival: { ...this.survival },
      cameraMode: this.player.cameraMode,
      weaponId: this.player.weaponId,
      unlockedWeapons: [...this.player.unlockedWeapons],
      weaponUpgrades: { ...this.player.weaponUpgrades },
      ammo: this.player.ammo,
      crouching: this.player.crouching,
      blocking: this.blocking,
      parryFlash: this.parryFlash,
      flashlightOn: this.player.flashlightOn,
      dashReady: this.dashCooldown <= 0 && this.survival.stamina >= 18,
      hasEchoDevice: this.player.hasEchoDevice,
      echoMode: this.player.echoMode,
      inventory: { ...this.inventory },
      backpackCapacity: this.backpackCapacity,
      worldFlags: {
        ...this.worldFlags,
        collectedPickupIds: [...this.worldFlags.collectedPickupIds],
        discoveredLogIds: [...this.worldFlags.discoveredLogIds],
      },
      interactPrompt: this.interactPrompt,
      subtitle: this.settings.subtitles ? this.subtitle : null,
      elapsedSeconds: this.elapsedSeconds,
      damageFlash: this.damageFlash,
      echoPulseFlash: this.echoPulseFlash,
      pointerLocked: this.pointerLocked,
      gamepadConnected: this.gamepadConnected,
      playerPos: { x: this.player.x, z: this.player.z, yaw: this.player.yaw },
      minimapEntities: this.buildMinimapEntities(),
      activeEnemyWarning: this.activeEnemyWarning,
      bossStatus: this.getBossHudStatus(),
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('contextmenu', this.onContextMenu);

    this.scene.remove(this.flashlight, this.flashlightTarget, this.muzzleLight, this.echoShockwaveRing);
    this.echoShockwaveRing.geometry.dispose();
    (this.echoShockwaveRing.material as THREE.Material).dispose();

    this.audio.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.tracerLine.geometry.dispose();
    (this.tracerLine.material as THREE.Material).dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
