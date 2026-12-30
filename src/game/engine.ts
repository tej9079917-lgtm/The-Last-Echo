import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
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
  EVE_INVESTIGATION_CLUES,
  MARCUS_DIALOGUE_CHOICES,
  STORY_LOGS,
  WEAPON_DEFS,
  WEAPON_ORDER,
  WEATHER_LABELS,
  WEATHER_ORDER,
  addInventoryItem,
  applyCraftRecipe,
  applyMitigatedPlayerDamage,
  applyWeaponStatUpgrade,
  applyWeaponUpgrade,
  computeDurabilityWear,
  computeEnemyKillReward,
  computeMissionStage,
  computeWeaponCooldown,
  computeWeaponDamage,
  computeWeaponMaxDurability,
  computeWeaponRange,
  createInitialInventory,
  createInitialPlayer,
  createInitialSurvival,
  createInitialWorldFlags,
  evaluateBlockOrParry,
  formatKeyCode,
  getMissionObjective,
  groundHeightAt,
  repairWeaponDurability,
  resolveCircleAabbCollisions,
  tickSurvival,
  togglePlayerCameraMode,
  useConsumableItem,
  validateDoorKeypad,
} from './rules';
import {
  applyEchoDeviceUpgrade,
  applySafehouseRepair,
  getMaxEchoEnergy,
  getProjectionDuration,
  transferStashItem,
} from './systems/EchoManager';
import {
  evaluateCompanionDecision,
  evaluateReactivePerception,
  mapAiStateToBehavior,
} from './systems/EnemyAI';
import {
  applyPastMemoryAlteration,
  evaluateStealthStatus,
  isLineOfSightBlocked,
} from './systems/MemoryAlterationSystem';
import { PhysicsWorld } from './systems/PhysicsWorld';
import { solveBotLocomotion, solveHumanLocomotion } from './systems/LocomotionSolver';
import {
  computeGraphicsProfile,
  computeLockOnYaw,
  computeStealthNoiseLevel,
  findLockOnTarget,
  nextQualityPreset,
} from './systems/CombatFeel';
import {
  PHOTO_FILTER_PRESETS,
  buildCompositeCssFilter,
  clampPhotoSettings,
  computeBokehUniforms,
  createDefaultPhotoSettings,
  createInitialPhotoCamera,
  stepPhotoCamera,
  type PhotoCameraState,
  type PhotoModeSettings,
} from './systems/PhotoMode';
import {
  deleteSaveSlot,
  exportSaveJson,
  getMostRecentSave,
  importSaveJson,
  listSaveSlots,
  loadFromSlot,
  saveToSlot,
} from './systems/SaveManager';
import { WorldStreamer } from './systems/WorldStreamer';
import { createProceduralTextures, type ProceduralTexturePack } from './textures';
import type {
  BossHudStatus,
  CompanionHudStatus,
  EchoMode,
  EndingId,
  EnvironmentalSoundEvent,
  EnvironmentalSoundKind,
  GameOverReason,
  GamePhase,
  GameSettings,
  HudSnapshot,
  InteractPrompt,
  ItemId,
  MemoryAlterationChoice,
  MinimapEntity,
  NearestThreatHud,
  PlayerSnapshot,
  RegionId,
  SaveFileV1,
  SaveSlotId,
  SaveSlotSummary,
  StealthStatus,
  SubtitleCue,
  SurvivalStats,
  WeaponId,
  WeaponStatKey,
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
  onOpenSafehouse: () => void;
  onToggleInventory: () => void;
  onToggleJournal: () => void;
  onToggleMinimalHud: () => void;
  onPhotoSettingsSync?: (settings: PhotoModeSettings) => void;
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
  private physics: PhysicsWorld;
  private streamer: WorldStreamer;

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
  private safehouseStash: Partial<Record<ItemId, number>> = {};
  private backpackCapacity = BASE_BACKPACK_CAPACITY;
  private worldFlags: WorldFlags = createInitialWorldFlags();
  private settings: GameSettings = {
    quality: 'high',
    mouseSensitivity: 1.0,
    touchAimSensitivity: 1.0,
    touchButtonScale: 1.0,
    touchLayout: 'standard',
    autoAim: true,
    haptics: true,
    minimalHud: false,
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
  private stealthStatus: StealthStatus = 'exposed';
  private activeSafePointName: string | null = null;
  private nearestThreat: NearestThreatHud | null = null;
  private lockedEnemyId: string | null = null;
  private lockOnReticle: THREE.Mesh;
  private recentNoiseBurst = 0;
  private currentNoiseLevel = 0;
  private currentNoiseLabel: 'Silent' | 'Low' | 'Moderate' | 'Loud' = 'Silent';
  private fogDensityScale = 1.0;

  // Physics, kinematics, combat parry/block, dash, Echo Projection & visual FX
  private playerVy = 0;
  private playerVelocity = { x: 0, z: 0 };
  private moveVelX = 0;
  private moveVelZ = 0;
  private prevPlayerYaw = 0;
  private playerTurnRate = 0;
  private lastStrafeNorm = 0;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private landingDip = 0;
  private damageIframes = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private dashDirX = 0;
  private dashDirZ = -1;
  private blocking = false;
  private blockTapTimer = 0;
  private parryWindow = 0;
  private parryFlash = 0;
  private projectionTimer = 0;
  private projectionMaxTimer = 12;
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
  private armoryBulkheadProgress = 0;
  private vaultGateOpenProgress = 0;
  private tunnelGateOpenProgress = 0;
  private endingCinematicTimer = -1;
  private modalOpen = false;
  private gamepadConnected = false;
  private prevGamepadButtons: boolean[] = [];

  // Reactive AI environmental sounds (gunshot, decoy, physics impacts, footsteps, echoes), World Events & Companion
  private soundEvents: EnvironmentalSoundEvent[] = [];
  private soundEventSeq = 0;
  private weaponNoisePos = { x: 0, z: 0 };
  private weaponNoiseTimer = 0;
  private physicsNoisePos = { x: 0, z: 0 };
  private physicsNoiseTimer = 0;
  private footstepNoisePos = { x: 0, z: 0 };
  private footstepNoiseTimer = 0;
  private worldEventTimer = 28;
  private worldEventBanner: string | null = null;
  private worldEventBannerTimer = 0;
  private companionStateLabel = 'Camp Watch';
  private frameTimeAccum = 0;
  private frameCountAccum = 0;
  private adaptiveDprFactor = 1.0;

  // Dynamic Flashlight, Muzzle Flash, Hero Rim Light & 3D Echo Shockwave Ring
  private flashlight: THREE.SpotLight;
  private flashlightTarget: THREE.Object3D;
  private muzzleLight: THREE.PointLight;
  private heroRimLight: THREE.PointLight;
  private muzzleFlashTimer = 0;
  private echoShockwaveRing: THREE.Mesh;

  // Cinematic Photo Mode (Free-Cam, Orbit, Optical BokehPass Depth-of-Field, PNG Capture)
  private photoSettings: PhotoModeSettings = createDefaultPhotoSettings();
  private photoCam: PhotoCameraState | null = null;
  private photoComposer: EffectComposer | null = null;
  private photoBokehPass: BokehPass | null = null;
  private photoDragging = false;
  private photoLastX = 0;
  private photoLastY = 0;
  private photoPendingYaw = 0;
  private photoPendingPitch = 0;
  private photoPendingZoom = 0;
  private prePhotoFov = 64;
  private prePhotoExposure = 1.12;
  private prePhotoPlayerVisible = true;
  private prePhotoFpVisible = false;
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

    // Real-time cannon-es rigid-body physics world for interactive crates & barrels
    this.physics = new PhysicsWorld(-18);
    for (const box of this.world.colliders) {
      if (box.active === false) continue;
      if (box.id === 'armory_bulkhead_door' || box.id === 'blast_door' || box.id === 'tunnel_gate') continue;
      const baseY = groundHeightAt((box.minX + box.maxX) * 0.5, (box.minZ + box.maxZ) * 0.5);
      this.physics.addStaticBox(box.minX, box.maxX, box.minZ, box.maxZ, box.maxY ?? 4.2, baseY);
    }
    for (const prop of this.world.physicsPropSpecs) {
      if (prop.shape === 'box') {
        this.physics.addDynamicBox(
          prop.id,
          prop.mass,
          { x: prop.x, y: prop.y, z: prop.z },
          { x: prop.hx, y: prop.hy, z: prop.hz },
          prop.mesh,
        );
      } else {
        this.physics.addDynamicCylinder(
          prop.id,
          prop.mass,
          { x: prop.x, y: prop.y, z: prop.z },
          prop.hx,
          prop.hy * 2,
          prop.mesh,
        );
      }
    }

    // Movement & view-frustum spatial streamer for PC & mobile load optimization
    this.streamer = new WorldStreamer();
    for (const chunk of this.world.streamChunks) {
      this.streamer.registerChunk(chunk);
    }

    // Explorer protagonist rig (3rd person) + First-Person Viewmodel Arms (attached to camera)
    this.playerRig = createExplorerModel(this.textures.contactShadowMap, {
      armorBump: this.textures.armorBump,
      fabricBump: this.textures.fabricBump,
    });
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

    // Brief Muzzle Flash Light + Cinematic Hero Rim Light for PBR armor & fabric specular highlights
    this.muzzleLight = new THREE.PointLight(0xffcf77, 0, 9, 1.8);
    this.scene.add(this.muzzleLight);
    this.heroRimLight = new THREE.PointLight(0x7cc4e8, 2.1, 8.5, 1.6);
    this.heroRimLight.position.set(this.player.x, this.player.y + 2.3, this.player.z + 1.5);
    this.scene.add(this.heroRimLight);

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

    // Diegetic 3D Target Lock-On Reticle Ring ([Z])
    this.lockOnReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.52, 4),
      new THREE.MeshBasicMaterial({
        color: 0x5eead4,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
      }),
    );
    this.lockOnReticle.visible = false;
    this.lockOnReticle.renderOrder = 20;
    this.scene.add(this.lockOnReticle);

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
    if (this.photoComposer) {
      this.photoComposer.setSize(w, h);
    }
    if (this.photoBokehPass) {
      const uniforms = this.photoBokehPass.uniforms as Record<string, THREE.IUniform>;
      if (uniforms.aspect) uniforms.aspect.value = w / h;
    }
    this.renderActiveFrame();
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
    const profile = computeGraphicsProfile(preset, this.isSoftwareGl);
    this.fogDensityScale = profile.fogDensityScale;
    this.heroRimLight.intensity = profile.rimLightIntensity;
    if (this.phase !== 'photo') {
      this.renderer.toneMappingExposure = profile.exposureBase;
    }
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const baseDpr = Math.min(window.devicePixelRatio, profile.pixelRatioMax);
    this.renderer.setPixelRatio(Math.max(0.85, baseDpr * this.adaptiveDprFactor));
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;
  }

  public cycleQualityPreset(): void {
    const nextPreset = nextQualityPreset(this.settings.quality);
    this.settings = { ...this.settings, quality: nextPreset };
    this.applyQualityPreset(nextPreset);
    const profile = computeGraphicsProfile(nextPreset, this.isSoftwareGl);
    this.showSubtitle('Graphics', `Visual preset switched to ${profile.label}.`, 'system', 2.2);
    this.emitHud();
  }

  public toggleLockOn(): void {
    if (this.phase !== 'playing' || this.modalOpen) return;
    const candidates = this.world.enemies.map((e) => ({
      id: e.id,
      x: e.x,
      z: e.z,
      hp: e.hp,
      maxHp: e.maxHp,
      name: ENEMY_ARCHETYPES[e.kind].name,
    }));
    if (this.lockedEnemyId) {
      const alternate = findLockOnTarget(
        this.player.x,
        this.player.z,
        this.player.yaw,
        candidates,
        24,
        this.lockedEnemyId,
      );
      if (alternate && alternate.id !== this.lockedEnemyId) {
        this.lockedEnemyId = alternate.id;
      } else {
        this.lockedEnemyId = null;
      }
    } else {
      const found = findLockOnTarget(
        this.player.x,
        this.player.z,
        this.player.yaw,
        candidates,
        24,
      );
      this.lockedEnemyId = found ? found.id : null;
    }
    this.emitHud();
  }

  private getLockedEnemyHud(): HudSnapshot['lockedTarget'] {
    if (!this.lockedEnemyId) return null;
    const enemy = this.world.enemies.find((e) => e.id === this.lockedEnemyId);
    if (!enemy || enemy.state === 'ko' || enemy.hp <= 0) {
      this.lockedEnemyId = null;
      return null;
    }
    const distance = Math.hypot(enemy.x - this.player.x, enemy.z - this.player.z);
    if (distance > 26) {
      this.lockedEnemyId = null;
      return null;
    }
    return {
      name: ENEMY_ARCHETYPES[enemy.kind].name,
      hp: Math.max(0, Math.round(enemy.hp)),
      maxHp: enemy.maxHp,
      distance,
    };
  }

  private triggerHaptic(ms: number): void {
    if (!this.settings.haptics) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // Ignore environments without vibration API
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

  private hydrateFromSave(save: SaveFileV1, label: string): void {
    this.audio.unlock();
    this.resetWorldState();
    this.elapsedSeconds = save.elapsedSeconds;
    this.region = save.region;
    this.player = { ...save.player, unlockedWeapons: [...save.player.unlockedWeapons] };
    this.survival = { ...save.survival };
    this.inventory = { ...save.inventory };
    this.safehouseStash = { ...(save.safehouseStash ?? {}) };
    this.backpackCapacity = save.backpackCapacity || BASE_BACKPACK_CAPACITY;
    this.worldFlags = {
      ...save.worldFlags,
      collectedPickupIds: [...save.worldFlags.collectedPickupIds],
      discoveredLogIds: [...(save.worldFlags.discoveredLogIds ?? [])],
      investigationClues: [...(save.worldFlags.investigationClues ?? [])],
    };
    this.survival.maxEchoEnergy = getMaxEchoEnergy(this.worldFlags.echoUpgradeLevel);
    this.projectionMaxTimer = getProjectionDuration(this.worldFlags.echoUpgradeLevel);
    this.applyWorldFlagsToScene();
    this.phase = 'playing';
    this.gameOverReason = null;
    this.modalOpen = false;
    this.keysHeld.clear();
    this.syncBodyState();
    this.snapGameplayCamera();
    this.showSubtitle('Archive Restored', `Loaded checkpoint (${label}).`, 'system', 3.5);
    this.emitHud();
  }

  public continueSavedGame(): boolean {
    const save = getMostRecentSave();
    if (!save) return false;
    this.hydrateFromSave(save, save.slotLabel || 'Latest');
    return true;
  }

  public loadGameFromSlot(slotId: SaveSlotId): boolean {
    const { save, corrupted } = loadFromSlot(slotId);
    if (corrupted) {
      this.showSubtitle('Archive Corrupted', 'Selected save slot is damaged. You can clear or import a backup.', 'system', 4.0);
      this.emitHud();
      return false;
    }
    if (!save) return false;
    this.hydrateFromSave(save, save.slotLabel || slotId);
    return true;
  }

  public buildSaveFile(slotId: SaveSlotId = 'autosave'): SaveFileV1 {
    const stage = computeMissionStage(this.player.hasEchoDevice, this.region, this.worldFlags);
    return {
      version: 1,
      savedAt: Date.now(),
      slotId,
      elapsedSeconds: Math.round(this.elapsedSeconds),
      missionStage: stage,
      region: this.region,
      player: { ...this.player, unlockedWeapons: [...this.player.unlockedWeapons] },
      survival: { ...this.survival },
      inventory: { ...this.inventory },
      safehouseStash: { ...this.safehouseStash },
      backpackCapacity: this.backpackCapacity,
      worldFlags: {
        ...this.worldFlags,
        collectedPickupIds: [...this.worldFlags.collectedPickupIds],
        discoveredLogIds: [...this.worldFlags.discoveredLogIds],
        investigationClues: [...this.worldFlags.investigationClues],
      },
    };
  }

  public saveGame(slotId: SaveSlotId = 'autosave', silent = false): boolean {
    const save = this.buildSaveFile(slotId);
    const res = saveToSlot(slotId, save);
    if (!res.ok) return false;
    if (!silent) {
      this.showSubtitle(
        'Archive Saved',
        slotId === 'autosave' ? 'Autosave updated locally.' : `Saved progress to ${slotId.replace('_', ' ').toUpperCase()}.`,
        'system',
        2.6,
      );
    }
    this.emitHud();
    return true;
  }

  public deleteSlot(slotId: SaveSlotId): boolean {
    return deleteSaveSlot(slotId);
  }

  public getSaveSlots(): SaveSlotSummary[] {
    return listSaveSlots();
  }

  public exportSlotJson(slotId?: SaveSlotId): string {
    if (slotId) {
      const { save } = loadFromSlot(slotId);
      if (save) return exportSaveJson(save);
    }
    return exportSaveJson(this.buildSaveFile(slotId ?? 'slot_1'));
  }

  public importSaveFromJson(raw: string, targetSlot: SaveSlotId = 'slot_1'): { ok: boolean; error?: string } {
    const res = importSaveJson(raw);
    if (!res.ok) return res;
    const saved = saveToSlot(targetSlot, res.save);
    if (!saved.ok) return saved;
    this.hydrateFromSave(res.save, `Imported ${targetSlot.replace('_', ' ')}`);
    return { ok: true };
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
    if (this.phase === 'photo') {
      this.restorePrePhotoRenderState();
    }
    this.phase = 'title';
    this.gameOverReason = null;
    this.modalOpen = false;
    this.keysHeld.clear();
    this.exitPointerLock();
    this.audio.setPaused(false);
    this.syncBodyState();
    this.emitHud();
  }

  // =========================================================================
  // CINEMATIC PHOTO MODE (Free-Cam, Orbit, BokehPass DoF, Filters, PNG Export)
  // =========================================================================
  private ensurePhotoComposer(): void {
    if (this.isSoftwareGl || this.photoComposer) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const composer = new EffectComposer(this.renderer);
    composer.setSize(w, h);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bokeh = computeBokehUniforms(this.photoSettings);
    const bokehPass = new BokehPass(this.scene, this.camera, {
      focus: bokeh.focus,
      aperture: bokeh.aperture,
      maxblur: bokeh.maxblur,
    });
    composer.addPass(bokehPass);
    composer.addPass(new OutputPass());
    this.photoComposer = composer;
    this.photoBokehPass = bokehPass;
  }

  private syncPhotoBokehUniforms(): void {
    if (!this.photoBokehPass) return;
    const bokeh = computeBokehUniforms(this.photoSettings);
    const uniforms = this.photoBokehPass.uniforms as Record<string, THREE.IUniform>;
    if (uniforms.focus) uniforms.focus.value = bokeh.focus;
    if (uniforms.aperture) uniforms.aperture.value = bokeh.aperture;
    if (uniforms.maxblur) uniforms.maxblur.value = bokeh.maxblur;
  }

  private restorePrePhotoRenderState(): void {
    this.camera.fov = this.prePhotoFov;
    this.camera.rotation.z = 0;
    this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = this.prePhotoExposure;
    this.playerRig.root.visible = this.prePhotoPlayerVisible;
    this.fpRig.root.visible = this.prePhotoFpVisible;
    this.photoDragging = false;
    this.photoPendingYaw = 0;
    this.photoPendingPitch = 0;
    this.photoPendingZoom = 0;
  }

  public enterPhotoMode(): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.prePhotoFov = this.camera.fov;
    this.prePhotoExposure = this.renderer.toneMappingExposure;
    this.prePhotoPlayerVisible = this.playerRig.root.visible;
    this.prePhotoFpVisible = this.fpRig.root.visible;

    this.phase = 'photo';
    this.modalOpen = false;
    this.keysHeld.clear();
    this.draggingLook = false;
    this.photoDragging = false;
    this.exitPointerLock();
    this.audio.setPaused(true);

    // Ensure Subject 07's 3rd-person character model is visible for cinematic framing
    this.playerRig.root.visible = true;
    this.fpRig.root.visible = false;

    const anchorY = this.player.y + (this.player.crouching ? 1.05 : 1.48);
    this.photoCam = createInitialPhotoCamera(
      { x: this.player.x, y: anchorY, z: this.player.z },
      this.player.yaw,
      this.player.pitch,
    );
    this.photoSettings = clampPhotoSettings(this.photoSettings, {
      focusDistance: Number(this.photoCam.orbitDistance.toFixed(1)),
    });
    this.ensurePhotoComposer();
    this.applyPhotoSettingsToRenderer();
    this.applyPhotoCameraTransform();
    this.callbacks.onPhotoSettingsSync?.({ ...this.photoSettings });
    this.syncBodyState();
    this.emitHud();
  }

  public exitPhotoMode(): void {
    if (this.phase !== 'photo') return;
    this.restorePrePhotoRenderState();
    this.phase = 'playing';
    this.modalOpen = false;
    this.keysHeld.clear();
    this.audio.setPaused(false);
    this.snapGameplayCamera();
    this.syncBodyState();
    this.emitHud();
  }

  public getPhotoSettings(): PhotoModeSettings {
    return { ...this.photoSettings };
  }

  public updatePhotoSettings(patch: Partial<PhotoModeSettings>): PhotoModeSettings {
    this.photoSettings = clampPhotoSettings(this.photoSettings, patch);
    if (this.phase === 'photo') {
      this.applyPhotoSettingsToRenderer();
      this.applyPhotoCameraTransform();
    }
    this.callbacks.onPhotoSettingsSync?.({ ...this.photoSettings });
    return { ...this.photoSettings };
  }

  public resetPhotoCamera(): PhotoModeSettings {
    const anchorY = this.player.y + (this.player.crouching ? 1.05 : 1.48);
    this.photoCam = createInitialPhotoCamera(
      { x: this.player.x, y: anchorY, z: this.player.z },
      this.player.yaw,
      this.player.pitch,
    );
    this.photoSettings = clampPhotoSettings(this.photoSettings, {
      focusDistance: Number(this.photoCam.orbitDistance.toFixed(1)),
      fov: 54,
      rollDeg: 0,
    });
    if (this.phase === 'photo') {
      this.applyPhotoSettingsToRenderer();
      this.applyPhotoCameraTransform();
    }
    this.callbacks.onPhotoSettingsSync?.({ ...this.photoSettings });
    return { ...this.photoSettings };
  }

  public nudgePhotoCamera(yawDelta: number, pitchDelta: number, zoomDelta = 0): void {
    if (this.phase !== 'photo') return;
    this.photoPendingYaw += yawDelta;
    this.photoPendingPitch += pitchDelta;
    this.photoPendingZoom += zoomDelta;
    this.updatePhotoCamera(0);
  }

  private applyPhotoSettingsToRenderer(): void {
    this.camera.fov = this.photoSettings.fov;
    this.camera.updateProjectionMatrix();
    this.renderer.toneMappingExposure = this.photoSettings.exposure;
    this.syncPhotoBokehUniforms();
  }

  private applyPhotoCameraTransform(): void {
    if (!this.photoCam) return;
    const cam = this.photoCam;
    this.camera.position.set(cam.x, cam.y, cam.z);

    if (this.photoSettings.cameraMode === 'orbit') {
      this._v2.set(cam.anchorX, cam.anchorY, cam.anchorZ);
    } else {
      const cosP = Math.cos(cam.pitch);
      this._v2.set(
        cam.x - Math.sin(cam.yaw) * cosP * 10,
        cam.y + Math.sin(cam.pitch) * 10,
        cam.z - Math.cos(cam.yaw) * cosP * 10,
      );
    }
    this.camera.lookAt(this._v2);
    if (Math.abs(this.photoSettings.rollDeg) > 0.01) {
      this.camera.rotateZ(THREE.MathUtils.degToRad(this.photoSettings.rollDeg));
    }
  }

  private updatePhotoCamera(dt: number): void {
    if (!this.photoCam) return;
    const forward =
      (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp') ? 1 : 0) -
      (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown') ? 1 : 0);
    const right = (this.keysHeld.has('KeyD') ? 1 : 0) - (this.keysHeld.has('KeyA') ? 1 : 0);
    const up =
      (this.keysHeld.has('KeyE') || this.keysHeld.has('Space') ? 1 : 0) -
      (this.keysHeld.has('KeyQ') || this.keysHeld.has('KeyC') ? 1 : 0);
    const keyYaw =
      (this.keysHeld.has('ArrowLeft') ? 1.65 * dt : 0) -
      (this.keysHeld.has('ArrowRight') ? 1.65 * dt : 0);
    const fast = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight');

    const yawDelta = this.photoPendingYaw + keyYaw;
    const pitchDelta = this.photoPendingPitch;
    const zoomDelta = this.photoPendingZoom;
    this.photoPendingYaw = 0;
    this.photoPendingPitch = 0;
    this.photoPendingZoom = 0;

    this.photoCam = stepPhotoCamera(
      this.photoCam,
      this.photoSettings.cameraMode,
      { forward, right, up, yawDelta, pitchDelta, zoomDelta, fast },
      dt,
    );
    this.applyPhotoCameraTransform();
  }

  private renderActiveFrame(): void {
    const useBokeh =
      this.phase === 'photo' &&
      !this.isSoftwareGl &&
      this.photoComposer !== null &&
      this.photoBokehPass !== null &&
      computeBokehUniforms(this.photoSettings).enabled;

    if (useBokeh && this.photoComposer) {
      this.syncPhotoBokehUniforms();
      this.photoComposer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public capturePhotoPng(): string | null {
    // Ensure latest camera rotation, zoom, FOV, roll & filter settings are applied before reading pixels
    if (this.phase === 'photo') {
      this.updatePhotoCamera(0);
      this.applyPhotoSettingsToRenderer();
    }
    this.renderActiveFrame();
    const src = this.renderer.domElement;
    if (!src.width || !src.height) return null;

    const out = document.createElement('canvas');
    out.width = src.width;
    out.height = src.height;
    const ctx = out.getContext('2d');
    if (!ctx) return null;

    const preset = PHOTO_FILTER_PRESETS[this.photoSettings.filter] ?? PHOTO_FILTER_PRESETS.original;
    const cssFilter = buildCompositeCssFilter(this.photoSettings);
    ctx.save();
    ctx.filter = cssFilter;
    ctx.drawImage(src, 0, 0, out.width, out.height);
    ctx.restore();

    // Subtle color-grade atmospheric tint wash
    if (preset.tintOverlay !== 'rgba(0, 0, 0, 0)') {
      ctx.fillStyle = preset.tintOverlay;
      ctx.fillRect(0, 0, out.width, out.height);
    }

    // Optical radial vignette
    if (this.photoSettings.vignette > 0.01) {
      const cx = out.width * 0.5;
      const cy = out.height * 0.5;
      const rOuter = Math.hypot(cx, cy);
      const grad = ctx.createRadialGradient(cx, cy, rOuter * 0.34, cx, cy, rOuter);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, preset.vignetteColor.replace(/1\)$/, `${(this.photoSettings.vignette * 0.85).toFixed(2)})`));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, out.width, out.height);
    }

    // Subtle procedural film grain on exported still
    if (this.photoSettings.filmGrain > 0.01) {
      const grainAlpha = this.photoSettings.filmGrain * 0.22;
      ctx.fillStyle = `rgba(235, 244, 255, ${grainAlpha.toFixed(3)})`;
      const step = Math.max(3, Math.round(out.width / 320));
      for (let y = 0; y < out.height; y += step * 2) {
        for (let x = 0; x < out.width; x += step * 2) {
          if (((x * 37 + y * 17) & 7) === 0) {
            ctx.fillRect(x, y, step, step);
          }
        }
      }
    }

    // Optional 2.39:1 cinematic scope letterbox bars
    if (this.photoSettings.letterbox) {
      const targetH = out.width / 2.39;
      if (targetH < out.height) {
        const barH = Math.round((out.height - targetH) * 0.5);
        ctx.fillStyle = '#05070a';
        ctx.fillRect(0, 0, out.width, barH);
        ctx.fillRect(0, out.height - barH, out.width, barH);
      }
    }

    return out.toDataURL('image/png');
  }

  private resetWorldState(): void {
    this.player = createInitialPlayer();
    this.survival = createInitialSurvival();
    this.inventory = createInitialInventory();
    this.safehouseStash = {};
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
    this.tunnelGateOpenProgress = 0;
    this.projectionTimer = 0;
    this.projectionMaxTimer = getProjectionDuration(0);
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
    this.soundEvents = [];
    this.weaponNoiseTimer = 0;
    this.physicsNoiseTimer = 0;
    this.footstepNoiseTimer = 0;
    this.worldEventTimer = 28;
    this.worldEventBanner = null;
    this.worldEventBannerTimer = 0;
    this.companionStateLabel = 'Camp Watch';

    if (this.activeDecoy) {
      this.scene.remove(this.activeDecoy.mesh);
      this.activeDecoy = null;
    }

    // Reset Companion Marcus
    const cm = this.world.companionMarcus;
    cm.x = -9.8;
    cm.z = -49.5;
    cm.hp = cm.maxHp;
    cm.fireCooldown = 0;
    cm.root.visible = false;
    this.world.marcusTorso.visible = true;

    // Reset enemies (including Spire Guardian mini-boss)
    for (const enemy of this.world.enemies) {
      enemy.x = enemy.homeX;
      enemy.z = enemy.homeZ;
      enemy.y = groundHeightAt(enemy.x, enemy.z);
      enemy.lastKnownX = enemy.homeX;
      enemy.lastKnownZ = enemy.homeZ;
      enemy.hasLastKnownPos = false;
      enemy.searchTimer = 0;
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

  private emitEnvironmentalSound(
    kind: EnvironmentalSoundKind,
    x: number,
    z: number,
    radius: number,
    loudness: number,
    duration: number,
  ): void {
    if (kind === 'footstep' || kind === 'decoy') {
      const idx = this.soundEvents.findIndex((ev) => ev.kind === kind);
      if (idx >= 0) this.soundEvents.splice(idx, 1);
    }
    this.recentNoiseBurst = Math.max(this.recentNoiseBurst, Math.min(100, Math.round(loudness * 72)));
    this.soundEvents.push({
      id: `snd_${++this.soundEventSeq}`,
      kind,
      x,
      z,
      radius,
      loudness,
      remaining: duration,
      maxDuration: duration,
    });
    if (this.soundEvents.length > 10) {
      this.soundEvents.shift();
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
    this.emitEnvironmentalSound('echo_pulse', this.player.x, this.player.z, 15.5, 0.9, 3.0);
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

    // Old Relay Safehouse warm light & terminal status
    const shLampMat = this.world.safehouseStatusLamp.material as THREE.MeshStandardMaterial;
    const shBulbMat = this.world.safehouseWarmBulb.material as THREE.MeshStandardMaterial;
    if (this.worldFlags.safehouseRepaired) {
      shLampMat.color.setHex(0x5eead4);
      shLampMat.emissive.setHex(0x22d3ee);
      shBulbMat.emissiveIntensity = 2.0;
      this.world.safehouseLight.intensity = 13.5;
    } else {
      shLampMat.color.setHex(0xe09f3e);
      shLampMat.emissive.setHex(0xe09f3e);
      shBulbMat.emissiveIntensity = 0.55;
      this.world.safehouseLight.intensity = 4.5;
    }

    // East Plaza Underground Maintenance Tunnel bulkhead state
    this.tunnelGateOpenProgress = this.worldFlags.tunnelGateOpened ? 1 : 0;
    this.world.tunnelGateCollider.active = !this.worldFlags.tunnelGateOpened;
    this.world.tunnelGateDoor.position.y = 3.55 + this.tunnelGateOpenProgress * 3.8;

    // Past-State Memory Alteration 1: Sector 07 Armory Bulkhead Door
    this.armoryBulkheadProgress = this.worldFlags.pastArmoryOpened ? 1 : 0;
    this.world.armoryBulkheadCollider.active = !this.worldFlags.pastArmoryOpened;
    this.world.armoryBulkheadDoor.position.y = 1.8 + this.armoryBulkheadProgress * 3.45;
    const armoryMat = this.world.armoryBulkheadDoor.material as THREE.MeshStandardMaterial;
    armoryMat.emissive.setHex(this.worldFlags.pastArmoryOpened ? 0x14b8a6 : 0x7c2d12);

    // Past-State Memory Alteration 2: Forgotten City Power Grid Streetlamps
    const gridOn = this.worldFlags.pastPowerRerouted;
    this.world.cityGridLight.intensity = gridOn ? 18 : 0;
    for (const lamp of this.world.cityGridLamps) {
      const mat = lamp.material as THREE.MeshStandardMaterial;
      mat.color.setHex(gridOn ? 0xffe4b5 : 0x475569);
      mat.emissive.setHex(gridOn ? 0xf59e0b : 0x1e293b);
      mat.emissiveIntensity = gridOn ? 2.4 : 0.25;
    }

    // Companion Marcus visibility sync
    this.world.marcusTorso.visible = !this.worldFlags.marcusFollowing;
    this.world.companionMarcus.root.visible = this.worldFlags.marcusFollowing;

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

    // Pickups, Weapon Caches, Story Logs & Eve Investigation Clues collected state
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
      } else if (item.kind === 'investigation_clue' && item.clueId) {
        const found = this.worldFlags.investigationClues.includes(item.clueId);
        item.collected = found;
        if (item.mesh) item.mesh.visible = !found;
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
        mode === 'trace'
          ? 0x5eead4
          : mode === 'memory'
            ? 0x38bdf8
            : mode === 'resonance'
              ? 0xe09f3e
              : mode === 'projection'
                ? 0x2dd4bf
                : 0xa78bfa;
      this.triggerEchoShockwave(ringColor);
      this.audio.playEchoToggle(true);
      this.triggerHaptic(18);

      // 5th Echo Ability — Echo Projection [5]: Materializes hard-light ramp to West Balcony & opens conduits
      if (mode === 'projection') {
        this.projectionMaxTimer = getProjectionDuration(this.worldFlags.echoUpgradeLevel);
        this.projectionTimer = this.projectionMaxTimer;
        this.world.echoProjectionRamp.visible = true;
        this.showSubtitle(
          'Echo Projection Active',
          `Hard-light ramp materialized beside the West Safehouse (${Math.round(this.projectionMaxTimer)}s) — also unseals the East Maintenance Tunnel!`,
          'echo',
          4.5,
        );
      }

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

  public applyTouchLook(deltaYaw: number, deltaPitch: number): void {
    if (this.phase !== 'playing' || this.modalOpen || this.endingCinematicTimer >= 0) return;
    const inv = this.settings.invertY ? -1 : 1;
    this.player.yaw -= deltaYaw * this.settings.touchAimSensitivity;
    this.player.pitch = THREE.MathUtils.clamp(
      this.player.pitch - deltaPitch * this.settings.touchAimSensitivity * inv,
      -0.85,
      0.85,
    );
  }

  public repairSafehouse(): boolean {
    if (this.worldFlags.safehouseRepaired) return false;
    const res = applySafehouseRepair(this.inventory);
    if (!res.success) return false;
    this.inventory = res.inventory;
    this.worldFlags.safehouseRepaired = true;
    this.applyWorldFlagsToScene();
    this.audio.playKeypadBeep(true);
    this.triggerHaptic(35);
    this.showSubtitle(
      'Old Relay Safehouse Online',
      'Warm tungsten lighting restored! Safe sanctuary, fast Echo recharge, and Autosave active.',
      'echo',
      5.0,
    );
    this.saveGame('autosave', true);
    this.emitHud();
    return true;
  }

  public restAtSafehouse(): void {
    this.survival.health = this.survival.maxHealth;
    this.survival.stamina = this.survival.maxStamina;
    this.survival.echoEnergy = this.survival.maxEchoEnergy;
    this.survival.hunger = Math.max(this.survival.hunger, 85);
    this.survival.temperature = 36.8;
    this.audio.playPickup();
    this.triggerHaptic(24);
    this.saveGame('autosave', true);
    this.showSubtitle(
      'Safehouse Rest',
      'Recovered full Health, Stamina & Echo Energy. Checkpoint autosaved.',
      'system',
      3.5,
    );
    this.emitHud();
  }

  public upgradeEchoDevice(): boolean {
    const res = applyEchoDeviceUpgrade(this.inventory, this.worldFlags.echoUpgradeLevel);
    if (!res.success) return false;
    this.inventory = res.inventory;
    this.worldFlags.echoUpgradeLevel = res.echoUpgradeLevel;
    this.survival.maxEchoEnergy = res.maxEchoEnergy;
    this.survival.echoEnergy = res.maxEchoEnergy;
    this.projectionMaxTimer = getProjectionDuration(res.echoUpgradeLevel);
    this.audio.playEchoToggle(true);
    this.triggerHaptic(30);
    this.showSubtitle(
      'Echo Gauntlet Calibrated',
      `Calibration Lv.${res.echoUpgradeLevel}: Max Echo Energy ${res.maxEchoEnergy} · Projection ${this.projectionMaxTimer}s.`,
      'echo',
      4.2,
    );
    this.saveGame('autosave', true);
    this.emitHud();
    return true;
  }

  public stashItemToSafehouse(itemId: ItemId): boolean {
    const res = transferStashItem(this.inventory, this.safehouseStash, itemId, 24);
    if (!res.ok) return false;
    this.inventory = res.source;
    this.safehouseStash = res.target;
    this.audio.playKeypadBeep();
    this.emitHud();
    return true;
  }

  public withdrawItemFromSafehouse(itemId: ItemId): boolean {
    const res = transferStashItem(this.safehouseStash, this.inventory, itemId, this.backpackCapacity);
    if (!res.ok) return false;
    this.safehouseStash = res.source;
    this.inventory = res.target;
    this.audio.playPickup();
    this.emitHud();
    return true;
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

  public upgradeWeaponStat(weaponId: WeaponId, stat: WeaponStatKey): boolean {
    const res = applyWeaponStatUpgrade({
      combatPoints: this.player.combatPoints,
      weaponId,
      stat,
      unlockedWeapons: this.player.unlockedWeapons,
      weaponStatUpgrades: this.player.weaponStatUpgrades,
      weaponDurability: this.player.weaponDurability,
    });
    if (!res.success) return false;
    this.player.combatPoints = res.combatPoints;
    this.player.weaponStatUpgrades = res.weaponStatUpgrades;
    this.player.weaponDurability = res.weaponDurability;
    this.audio.playPickup();
    const lvl = res.weaponStatUpgrades[weaponId][stat];
    const statName = stat === 'damage' ? 'Damage' : stat === 'range' ? 'Range' : 'Durability';
    this.showSubtitle(
      'Combat Upgrade',
      `${WEAPON_DEFS[weaponId].name} ${statName} upgraded to Lv.${lvl} (-${res.cost} CP).`,
      'echo',
      3.5,
    );
    this.saveGame('autosave', true);
    this.emitHud();
    return true;
  }

  public repairWeapon(weaponId: WeaponId): boolean {
    const res = repairWeaponDurability({
      combatPoints: this.player.combatPoints,
      weaponId,
      weaponStatUpgrades: this.player.weaponStatUpgrades,
      weaponDurability: this.player.weaponDurability,
    });
    if (!res.success) return false;
    this.player.combatPoints = res.combatPoints;
    this.player.weaponDurability = res.weaponDurability;
    this.audio.playPickup();
    this.showSubtitle(
      'Weapon Repaired',
      `${WEAPON_DEFS[weaponId].name} restored to 100% durability (-${res.cost} CP).`,
      'system',
      3.0,
    );
    this.saveGame('autosave', true);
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
    if (choice === 'bridge_restored' || choice === 'anomalies_suppressed') {
      const outcome = applyPastMemoryAlteration(this.worldFlags, choice);
      this.worldFlags = outcome.nextFlags;
      this.applyWorldFlagsToScene();
      this.updateEchoVisualLayer();
      this.echoPulseFlash = 1.0;
      this.triggerEchoShockwave(choice === 'bridge_restored' ? 0x38bdf8 : 0x34d399);
      this.audio.playEchoToggle(true);
      this.trauma = Math.min(1, this.trauma + 0.35);

      if (choice === 'bridge_restored') {
        this.showSubtitle(
          outcome.headline,
          'Overpass Skybridge permanently reconstructed at 5.4m! Climb either ladder to cross—warning: Spire anomalies stirred!',
          'echo',
          6.0,
        );
      } else {
        const hollow = this.world.enemies.find((e) => e.kind === 'hollow' && e.state !== 'ko');
        if (hollow) hollow.hp = Math.min(hollow.hp, 30);
        this.showSubtitle(outcome.headline, outcome.detail, 'echo', 6.0);
      }
      this.saveGame('autosave', true);
      this.emitHud();
      return;
    }
    this.worldFlags.memoryChoice = choice;
    this.applyWorldFlagsToScene();
    this.saveGame('autosave', true);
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
    this.audio.unlock(true);
    this.audio.speakStoryLog(`${logDef.title}. ${logDef.author}. ${logDef.body}`, true);
  }

  public chooseEnding(endingId: EndingId): void {
    this.worldFlags.endingChosen = endingId;
    this.setModalOpen(false);
    this.endingCinematicTimer = 0;
    this.echoPulseFlash = 1.0;
    this.triggerEchoShockwave(
      endingId === 'restore_humanity'
        ? 0x5eead4
        : endingId === 'merge_lattice'
          ? 0x38bdf8
          : endingId === 'rewrite_timeline'
            ? 0xa78bfa
            : 0xe09f3e,
    );
    this.audio.playEndingChord();
    this.showSubtitle(
      'Zero-Point Core',
      endingId === 'restore_humanity'
        ? 'Override accepted. Streaming humanity’s consciousness back to the living skyline...'
        : endingId === 'merge_lattice'
          ? 'Neural synchronization complete. Subject 07 merges with the Zero-Point Lattice...'
          : endingId === 'rewrite_timeline'
            ? 'Composite Paradox verified. Projecting an unwritten future with Eve...'
            : 'Core destabilization initiated. Shattering the Architect’s archive forever...',
      'architect',
      4.8,
    );
    this.saveGame('autosave', true);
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
    this.emitEnvironmentalSound('decoy', tx, tz, 19.5, 1.38, 11.0);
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
    if (choice.recruitCompanion) {
      this.worldFlags.marcusFollowing = true;
      this.world.marcusTorso.visible = false;
      this.world.companionMarcus.root.visible = true;
      this.world.companionMarcus.x = this.player.x - 1.8;
      this.world.companionMarcus.z = this.player.z + 1.4;
      this.companionStateLabel = 'Covering Flank';
    }
    this.audio.playPickup();
    this.showSubtitle(choice.responseSpeaker, choice.responseText, 'npc', 6.5);
    this.saveGame('autosave', true);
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

    if (target.kind === 'safehouse_terminal') {
      this.setModalOpen(true);
      this.callbacks.onOpenSafehouse();
      return;
    }

    if (target.kind === 'past_armory_console') {
      if (this.worldFlags.pastArmoryOpened) {
        this.showSubtitle('Armory Bulkhead', 'Already unsealed in the present timeline.', 'system', 2.4);
        return;
      }
      if (this.player.echoMode !== 'memory') {
        this.showSubtitle(
          'Past-State Security Lock',
          'Engage Echo Memory [2] to enter the 2189 security state and override the blocked Armory Bulkhead.',
          'echo',
          4.5,
        );
        this.emitHud();
        return;
      }
      const outcome = applyPastMemoryAlteration(this.worldFlags, 'armory_door_opened');
      this.worldFlags = outcome.nextFlags;
      this.applyWorldFlagsToScene();
      this.echoPulseFlash = 1.0;
      this.triggerEchoShockwave(0x5eead4);
      this.emitEnvironmentalSound('door_slam', -9.9, -8.6, 18, 1.0, 4.2);
      this.audio.playBlastDoorOpen();
      this.trauma = Math.min(1, this.trauma + 0.35);
      this.spawnBurst(-9.9, 1.8, -8.6, 18);
      this.showSubtitle(outcome.headline, outcome.detail, 'echo', 5.8);
      this.saveGame('autosave', true);
      this.emitHud();
      return;
    }

    if (target.kind === 'past_bridge_anchor') {
      if (this.worldFlags.memoryChoice === 'bridge_restored') {
        this.showSubtitle('Overpass Skybridge', 'The gap is already permanently bridged in the present world.', 'system', 2.6);
        return;
      }
      if (this.player.echoMode !== 'memory') {
        this.showSubtitle(
          'Collapsed Overpass Gap',
          'Engage Echo Memory [2] to view the 2189 bridge blueprint and permanently reconstruct the skybridge.',
          'echo',
          4.8,
        );
        this.emitHud();
        return;
      }
      this.applyMemoryAlteration('bridge_restored');
      this.spawnBurst(0, 5.5, -48.5, 26);
      return;
    }

    if (target.kind === 'past_power_conduit') {
      if (this.worldFlags.pastPowerRerouted) {
        this.showSubtitle('City Power Grid', 'Emergency streetlamps & Safe Points are already powered.', 'system', 2.5);
        return;
      }
      if (this.player.echoMode !== 'memory') {
        this.showSubtitle(
          'Dead Power Grid Conduit',
          'Engage Echo Memory [2] to reroute power in the past and restore present-day plaza streetlamps.',
          'echo',
          4.5,
        );
        this.emitHud();
        return;
      }
      const outcome = applyPastMemoryAlteration(this.worldFlags, 'power_grid_rerouted');
      this.worldFlags = outcome.nextFlags;
      this.applyWorldFlagsToScene();
      this.echoPulseFlash = 1.0;
      this.triggerEchoShockwave(0xf59e0b);
      this.audio.playEchoToggle(true);
      this.trauma = Math.min(1, this.trauma + 0.3);
      this.spawnBurst(target.x, target.y, target.z, 20);
      this.showSubtitle(outcome.headline, outcome.detail, 'echo', 6.0);
      this.saveGame('autosave', true);
      this.emitHud();
      return;
    }

    if (target.kind === 'tunnel_gate_panel') {
      if (this.worldFlags.tunnelGateOpened) {
        this.showSubtitle('Maintenance Tunnel', 'East Plaza bulkhead is already unsealed.', 'system', 2.4);
        return;
      }
      if (
        this.player.echoMode !== 'projection' &&
        this.player.echoMode !== 'resonance' &&
        this.player.echoMode !== 'memory'
      ) {
        this.showSubtitle(
          'Sealed Maintenance Bulkhead',
          'Past-memory lock active. Engage Echo Memory [2], Resonance [3], or Projection [5] to unseal the underground tunnel.',
          'echo',
          4.5,
        );
        this.emitHud();
        return;
      }
      const outcome = applyPastMemoryAlteration(this.worldFlags, 'tunnel_seal_released');
      this.worldFlags = outcome.nextFlags;
      this.world.tunnelGateCollider.active = false;
      this.echoPulseFlash = 0.9;
      this.audio.playBlastDoorOpen();
      this.triggerHaptic(35);
      this.trauma = Math.min(1, this.trauma + 0.35);
      this.showSubtitle(outcome.headline, outcome.detail, 'echo', 5.5);
      this.saveGame('autosave', true);
      this.emitHud();
      return;
    }

    if (target.kind === 'investigation_clue' && target.clueId && !target.collected) {
      const clueDef = EVE_INVESTIGATION_CLUES.find((c) => c.id === target.clueId);
      if (clueDef) {
        target.collected = true;
        if (target.mesh) target.mesh.visible = false;
        if (!this.worldFlags.investigationClues.includes(clueDef.id)) {
          this.worldFlags.investigationClues = [...this.worldFlags.investigationClues, clueDef.id];
        }
        const totalFound = this.worldFlags.investigationClues.length;
        this.echoPulseFlash = 0.9;
        this.audio.playEchoToggle(true);
        this.triggerHaptic(28);
        this.spawnBurst(target.x, target.y, target.z, 18);
        this.showSubtitle(
          `Eve Investigation (${totalFound}/3) · ${clueDef.title}`,
          totalFound >= 3
            ? `${clueDef.summary} All 3 clues found — Ending IV (The Unwritten Future) is now unlocked at the Zero-Point Core!`
            : `${clueDef.summary} Review details on the Safehouse Pinboard or Story Journal [H].`,
          'echo',
          7.0,
        );
        this.saveGame('autosave', true);
        this.emitHud();
      }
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
    const statUpgrades = this.player.weaponStatUpgrades[wDef.id] ?? { damage: 0, range: 0, durability: 0 };
    const upgradeLvl = (this.player.weaponUpgrades[wDef.id] ?? 0) + statUpgrades.damage;
    const effectiveRange = computeWeaponRange(wDef.id, statUpgrades.range);
    const maxDurability = computeWeaponMaxDurability(wDef.id, statUpgrades.durability);
    const curDurability = this.player.weaponDurability[wDef.id] ?? maxDurability;
    const durabilityRatio = Math.max(0, Math.min(1, curDurability / Math.max(1, maxDurability)));
    const baseCd = computeWeaponCooldown(wDef.id, this.player.weaponUpgrades[wDef.id] ?? 0);
    this.heavyAttackActive = isHeavy;

    // Deduct minor realistic durability wear on each swing/shot
    const wear = computeDurabilityWear(wDef.id, statUpgrades.durability, isHeavy);
    this.player.weaponDurability = {
      ...this.player.weaponDurability,
      [wDef.id]: Math.max(5, Math.round((curDurability - wear) * 10) / 10),
    };

    if (wDef.kind === 'ranged') {
      const ammoNeed = isHeavy ? wDef.ammoCost + 1 : wDef.ammoCost;
      if (this.player.ammo < ammoNeed) {
        this.showSubtitle(
          wDef.name,
          `Requires ${ammoNeed} Pulse Cell${ammoNeed > 1 ? 's' : ''}. Defeat enemies for ammo drops or switch weapons [${formatKeyCode(this.settings.keyBindings.weaponNext)}].`,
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
      this.triggerHaptic(isHeavy ? 32 : 18);

      // Emit acoustic gunshot signature so nearby enemies switch to Investigate
      this.weaponNoisePos.x = this.player.x;
      this.weaponNoisePos.z = this.player.z;
      this.weaponNoiseTimer = 5.2;
      this.emitEnvironmentalSound('gunshot', this.player.x, this.player.z, 23.5, 1.25, 5.2);

      const origin = this._v1.set(this.player.x, this.player.y + (this.player.crouching ? 1.1 : 1.48), this.player.z);
      const dir = this._v2
        .set(
          -Math.sin(this.player.yaw) * Math.cos(this.player.pitch),
          Math.sin(this.player.pitch),
          -Math.cos(this.player.yaw) * Math.cos(this.player.pitch),
        )
        .normalize();

      // Optional Auto-Aim Assist: gently magnetize shot direction onto target within ~11 deg cone
      if (this.settings.autoAim) {
        let bestDot = 0.978;
        let aimTarget: THREE.Vector3 | null = null;
        for (const enemy of this.world.enemies) {
          if (enemy.state === 'ko') continue;
          const ex = enemy.x - origin.x;
          const ey = enemy.y + (enemy.kind === 'watcher' ? 2.6 : enemy.kind === 'guardian' ? 1.7 : 1.15) - origin.y;
          const ez = enemy.z - origin.z;
          const d = Math.hypot(ex, ey, ez);
          if (d < 0.8 || d > effectiveRange) continue;
          const dot = (ex * dir.x + ey * dir.y + ez * dir.z) / d;
          if (dot > bestDot) {
            bestDot = dot;
            aimTarget = new THREE.Vector3(ex / d, ey / d, ez / d);
          }
        }
        if (aimTarget) {
          dir.lerp(aimTarget, 0.72).normalize();
        }
      }

      // Trigger brief muzzle flash light ahead of player
      this.muzzleLight.position.copy(origin).addScaledVector(dir, 0.75);
      this.muzzleLight.color.setHex(isHeavy ? 0x5eead4 : wDef.id === 'arc_rifle' ? 0x38bdf8 : 0xffcf77);
      this.muzzleLight.intensity = isHeavy ? 18 : wDef.id === 'arc_rifle' ? 14 : 9;
      this.muzzleFlashTimer = 0.075;

      let hitEnemy = null as WorldEnemy | null;
      let bestDist = effectiveRange;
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

      // Apply real physics impulse to any dynamic crate/barrel along the shot ray
      for (const prop of this.physics.getAllProps()) {
        const px = prop.body.position.x - origin.x;
        const py = prop.body.position.y - origin.y;
        const pz = prop.body.position.z - origin.z;
        const proj = px * dir.x + py * dir.y + pz * dir.z;
        if (proj > 0.4 && proj < Math.min(bestDist, 24)) {
          const perpSq = px * px + py * py + pz * pz - proj * proj;
          if (perpSq < 0.85) {
            this.physics.applyImpulse(prop.id, dir.x * 58, 16, dir.z * 58);
            this.spawnBurst(prop.body.position.x, prop.body.position.y, prop.body.position.z, 8);
            break;
          }
        }
      }

      if (hitEnemy) {
        const dmg = computeWeaponDamage(wDef.id, hitEnemy.kind, upgradeLvl, isHeavy, durabilityRatio);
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

      const strikeReach = isHeavy ? effectiveRange + 0.85 : effectiveRange;
      const dotThreshold = isHeavy ? -0.15 : 0.2;

      // Launch nearby physics crates/barrels ahead of melee swing!
      this.physics.pushNearbyProps(
        this.player.x + fx * 1.5,
        this.player.y + 0.8,
        this.player.z + fz * 1.5,
        strikeReach + 0.6,
        isHeavy ? 88 : 54,
        fx,
        fz,
      );

      for (const enemy of this.world.enemies) {
        if (enemy.state === 'ko') continue;
        const dx = enemy.x - this.player.x;
        const dz = enemy.z - this.player.z;
        const dist = Math.hypot(dx, dz);
        if (dist <= strikeReach) {
          const dot = (dx * fx + dz * fz) / Math.max(0.001, dist);
          if (dot > dotThreshold) {
            const dmg = computeWeaponDamage(wDef.id, enemy.kind, upgradeLvl, isHeavy, durabilityRatio);
            this.damageEnemy(enemy, dmg, fx, fz, isHeavy);
            hitAny = true;
          }
        }
      }
      if (isHeavy) {
        this.audio.playHeavySwing();
        this.weaponNoisePos.x = this.player.x;
        this.weaponNoisePos.z = this.player.z;
        this.weaponNoiseTimer = 3.5;
        this.emitEnvironmentalSound('gunshot', this.player.x, this.player.z, 15.0, 0.85, 3.5);
      } else if (wDef.id === 'plasma_blade') {
        this.audio.playPlasmaSlash(hitAny);
      } else {
        this.audio.playMeleeSwing(hitAny);
      }
      if (hitAny) {
        this.triggerHaptic(isHeavy ? 40 : 22);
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
    this.hitstopTimer = enemy.hp <= 0 ? 0.068 : isHeavy ? 0.055 : 0.042;

    if (isHeavy && enemy.hp > 0 && enemy.kind !== 'guardian') {
      enemy.state = 'stunned';
      enemy.stunTimer = 1.45;
    }

    // Knockback impulse (reduced for heavy Spire Guardian boss)
    const kbScale = enemy.kind === 'guardian' ? 0.3 : isHeavy ? 1.45 : 0.9;
    const pushed = resolveCircleAabbCollisions(
      enemy.x + dirX * kbScale,
      enemy.z + dirZ * kbScale,
      0.55,
      this.world.colliders,
    );
    enemy.x = pushed.x;
    enemy.z = pushed.z;
    enemy.y = groundHeightAt(enemy.x, enemy.z);

    this.spawnBurst(enemy.x, enemy.y + 1.2, enemy.z, enemy.hp <= 0 ? 24 : 12);

    if (enemy.hp <= 0) {
      enemy.state = 'ko';
      enemy.koProgress = 0;
      if (enemy.bossShieldMesh) enemy.bossShieldMesh.visible = false;
      this.worldFlags.enemiesDefeated += 1;

      // Award Combat Points, Pulse Cells Ammo & Weapon/Material Drops on kill!
      const reward = computeEnemyKillReward(enemy.kind, this.player.unlockedWeapons);
      this.player.combatPoints += reward.points;
      this.player.ammo += reward.ammo;
      let extraText = '';
      if (reward.unlockWeapon && !this.player.unlockedWeapons.includes(reward.unlockWeapon)) {
        this.player.unlockedWeapons = [...this.player.unlockedWeapons, reward.unlockWeapon];
        extraText = ` · Unlocked ${WEAPON_DEFS[reward.unlockWeapon].name}!`;
      } else if (reward.bonusItem) {
        const added = addInventoryItem(this.inventory, reward.bonusItem, 1, this.backpackCapacity);
        if (added.added > 0) {
          this.inventory = added.next;
        }
      }
      this.audio.playPickup();

      if (enemy.kind === 'guardian') {
        this.worldFlags.bossDefeated = true;
        this.audio.playShieldShatter();
        this.showSubtitle(
          'Spire Guardian Defeated',
          `+${reward.points} CP & +${reward.ammo} Pulse Cells${extraText} · Activate the Broadcast Spire Radio [E]!`,
          'echo',
          6.0,
        );
        this.saveGame('autosave', true);
      } else {
        this.showSubtitle(
          `${ENEMY_ARCHETYPES[enemy.kind].name} Defeated`,
          `+${reward.points} Combat Points · +${reward.ammo} Pulse Cells${extraText} · Upgrade weapons in Bag [Tab]`,
          'echo',
          3.8,
        );
      }
      this.emitHud();
    } else if (enemy.state === 'patrol' || enemy.state === 'investigate') {
      enemy.state = 'chase';
      enemy.lastKnownX = this.player.x;
      enemy.lastKnownZ = this.player.z;
      enemy.hasLastKnownPos = true;
      enemy.searchTimer = 7.0;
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
    this.world.pastBridgeGhost.visible =
      mode === 'memory' && this.worldFlags.memoryChoice !== 'bridge_restored';
    for (const fm of this.world.fractureMeshes) {
      const matchingInteract = this.world.interactables.find((it) => it.mesh === fm);
      fm.visible = mode === 'fracture' && !(matchingInteract?.collected ?? false);
    }

    this.world.echoProjectionRamp.visible = this.projectionTimer > 0;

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
              ? 0xe09f3e
              : mode === 'projection'
                ? 0x2dd4bf
                : 0xa78bfa;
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

    // Photo Mode keyboard controls (Esc / O exits, WASD/Arrows/Q/E move free-cam)
    if (this.phase === 'photo') {
      if (code === 'Escape' || code === 'KeyO') {
        e.preventDefault();
        this.exitPhotoMode();
        return;
      }
      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'KeyQ' ||
        code === 'KeyE' ||
        code === 'KeyC' ||
        code === 'Space' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
          e.preventDefault();
        }
        this.keysHeld.add(code);
      }
      return;
    }

    if (code === 'KeyO' && this.phase === 'playing' && !this.modalOpen) {
      e.preventDefault();
      this.enterPhotoMode();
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

    if (code === 'KeyU' && this.phase === 'playing' && !this.modalOpen) {
      this.callbacks.onToggleMinimalHud();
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
    } else if (code === 'Digit5' && !alreadyHeld) {
      this.setEchoMode('projection');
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
    } else if (code === 'KeyZ' && !alreadyHeld) {
      this.toggleLockOn();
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
    if (this.phase === 'photo') {
      this.photoPendingZoom += Math.sign(e.deltaY) * 0.55;
      return;
    }
    if (this.phase !== 'playing' || this.modalOpen) return;
    if (Math.abs(e.deltaY) > 10) {
      this.cycleWeapon();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.phase === 'photo') {
      if (e.button === 0 || e.button === 2) {
        this.photoDragging = true;
        this.photoLastX = e.clientX;
        this.photoLastY = e.clientY;
      }
      return;
    }
    if (this.phase !== 'playing' || this.modalOpen) return;
    this.audio.unlock(true);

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
    if (this.phase === 'photo') {
      if (!this.photoDragging) return;
      const dx = e.clientX - this.photoLastX;
      const dy = e.clientY - this.photoLastY;
      this.photoLastX = e.clientX;
      this.photoLastY = e.clientY;
      this.photoPendingYaw -= dx * 0.0065;
      this.photoPendingPitch -= dy * 0.0052;
      return;
    }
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
    this.photoDragging = false;
    if (e.button === 2) this.stopBlock();
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing' || this.phase === 'photo') e.preventDefault();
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
      this.audio.setPaused(true);
    } else if (this.phase === 'playing') {
      this.lastTimeMs = performance.now();
      this.audio.setPaused(false);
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

    const onFirstUserGesture = () => {
      this.audio.unlock(true);
    };
    window.addEventListener('pointerdown', onFirstUserGesture, { once: true, passive: true });
    window.addEventListener('keydown', onFirstUserGesture, { once: true, passive: true });
    window.addEventListener('touchstart', onFirstUserGesture, { once: true, passive: true });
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
    const frameMs = now - this.lastTimeMs;
    const rawDt = Math.min(Math.max(frameMs / 1000, 0.001), 0.16);
    this.lastTimeMs = now;

    // Gentle Adaptive Resolution Scaling on real GPUs to keep framerate smooth on mobile/laptops
    if (!this.isSoftwareGl && this.phase === 'playing' && frameMs > 4 && frameMs < 200) {
      this.frameTimeAccum += frameMs;
      this.frameCountAccum += 1;
      if (this.frameCountAccum >= 45) {
        const avgMs = this.frameTimeAccum / this.frameCountAccum;
        this.frameTimeAccum = 0;
        this.frameCountAccum = 0;
        if (avgMs > 34 && this.adaptiveDprFactor > 0.72) {
          this.adaptiveDprFactor = Math.max(0.72, this.adaptiveDprFactor - 0.12);
          this.applyQualityPreset(this.settings.quality);
        } else if (avgMs < 20 && this.adaptiveDprFactor < 1.0) {
          this.adaptiveDprFactor = Math.min(1.0, this.adaptiveDprFactor + 0.08);
          this.applyQualityPreset(this.settings.quality);
        }
      }
    }

    // Sub-step physics at <= 0.05s increments so software WebGL keeps real-time movement speed without tunneling
    const steps = Math.max(1, Math.ceil(rawDt / 0.05));
    const stepDt = rawDt / steps;
    for (let s = 0; s < steps; s++) {
      this.updateFrame(stepDt);
    }
    this.renderActiveFrame();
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

    // Cinematic Photo Mode: freeze gameplay actors & timers while allowing free-cam/orbit rotation
    if (this.phase === 'photo') {
      this.updatePhotoCamera(dt);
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

    // Smoothly slide Sector 07 blast doors, Act 2 Vault Gate & Maintenance Tunnel bulkhead open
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
    if (this.worldFlags.tunnelGateOpened && this.tunnelGateOpenProgress < 1) {
      this.tunnelGateOpenProgress = Math.min(1, this.tunnelGateOpenProgress + dt * 0.7);
      this.world.tunnelGateDoor.position.y = 3.55 + this.tunnelGateOpenProgress * 3.8;
    }

    // Echo Projection [5] hard-light ramp decay timer
    if (this.projectionTimer > 0) {
      this.projectionTimer = Math.max(0, this.projectionTimer - dt);
      if (this.projectionTimer <= 0) {
        this.world.echoProjectionRamp.visible = false;
        if (this.player.echoMode === 'projection') {
          this.player.echoMode = 'off';
          this.updateEchoVisualLayer();
        }
      }
    }

    // Weapon noise & world event banner timers
    if (this.weaponNoiseTimer > 0) {
      this.weaponNoiseTimer = Math.max(0, this.weaponNoiseTimer - dt);
    }
    if (this.worldEventBannerTimer > 0) {
      this.worldEventBannerTimer = Math.max(0, this.worldEventBannerTimer - dt);
      if (this.worldEventBannerTimer <= 0) this.worldEventBanner = null;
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

    if (this.damageIframes > 0) this.damageIframes = Math.max(0, this.damageIframes - dt);
    if (this.physicsNoiseTimer > 0) this.physicsNoiseTimer = Math.max(0, this.physicsNoiseTimer - dt);
    if (this.footstepNoiseTimer > 0) this.footstepNoiseTimer = Math.max(0, this.footstepNoiseTimer - dt);
    if (this.soundEvents.length > 0) {
      for (let i = this.soundEvents.length - 1; i >= 0; i--) {
        this.soundEvents[i].remaining -= dt;
        if (this.soundEvents[i].remaining <= 0) {
          this.soundEvents.splice(i, 1);
        }
      }
    }

    // Step real-time cannon-es rigid-body physics & capture acoustic impact sounds for Enemy AI
    const physSounds = this.physics.step(dt, (px, pz) => groundHeightAt(px, pz));
    if (physSounds.length > 0) {
      const loudest = physSounds[0];
      this.physicsNoisePos.x = loudest.x;
      this.physicsNoisePos.z = loudest.z;
      this.physicsNoiseTimer = 4.6;
      this.emitEnvironmentalSound(
        'physics_impact',
        loudest.x,
        loudest.z,
        15.5 + Math.min(6, loudest.intensity * 0.7),
        0.95,
        4.6,
      );
      this.audio.playBlockThud();
    }

    // Animate Safe Point sanctuary rings gently
    for (let i = 0; i < this.world.safePointRings.length; i++) {
      const ring = this.world.safePointRings[i];
      ring.rotation.z += dt * 0.45;
    }

    const gpInput = this.pollGamepad(dt);
    if (!this.modalOpen) {
      this.updatePlayerMovement(dt, gpInput.moveX, gpInput.moveY);
    } else {
      this.playerVelocity.x = 0;
      this.playerVelocity.z = 0;
    }

    // Evaluate Stealth Cover Hiding & Safe Point Sanctuary healing
    const stealthEval = evaluateStealthStatus({
      x: this.player.x,
      z: this.player.z,
      crouching: this.player.crouching,
      coverBoxes: this.world.coverBoxes,
    });
    this.stealthStatus = stealthEval.status;
    this.activeSafePointName = stealthEval.safePoint ? stealthEval.safePoint.name : null;
    if (stealthEval.safePoint && this.survival.health < this.survival.maxHealth) {
      const gridBoost = this.worldFlags.pastPowerRerouted ? 1.35 : 1.0;
      this.survival.health = Math.min(
        this.survival.maxHealth,
        this.survival.health + stealthEval.safePoint.healPerSec * gridBoost * dt,
      );
    }

    this.updateEnemies(dt);
    this.updateCompanionMarcus(dt);
    this.updateDynamicWorldEvents(dt);
    this.updateWeatherAndRain(dt);
    this.updateAtmosphereAndAudio(dt);
    this.updateNearestInteractable();
    this.updateCamera(dt);

    // Movement & camera view-frustum spatial streaming / culling for PC & mobile load reduction
    this.streamer.update({
      camera: this.camera,
      playerPos: { x: this.player.x, y: this.player.y, z: this.player.z },
      playerVelocity: this.playerVelocity,
      currentRegion: this.region,
      quality: this.settings.quality,
    });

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

    // Compute smooth yaw angular velocity for natural turning lean & head anticipation
    const rawYawDelta = Math.atan2(
      Math.sin(this.player.yaw - this.prevPlayerYaw),
      Math.cos(this.player.yaw - this.prevPlayerYaw),
    );
    const instantTurnRate = THREE.MathUtils.clamp(rawYawDelta / Math.max(0.008, dt), -4.5, 4.5);
    this.playerTurnRate += (instantTurnRate - this.playerTurnRate) * (1 - Math.exp(-12 * dt));
    this.prevPlayerYaw = this.player.yaw;
    this.lastStrafeNorm += (strafeIn - this.lastStrafeNorm) * (1 - Math.exp(-12 * dt));

    // Weighted horizontal momentum (physically grounded acceleration & athletic braking)
    let desiredVx = 0;
    let desiredVz = 0;
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      desiredVx = this.dashDirX * 14.5;
      desiredVz = this.dashDirZ * 14.5;
      this.moveVelX = desiredVx;
      this.moveVelZ = desiredVz;
    } else if (moving) {
      const baseSpeed = this.blocking ? 2.6 : this.player.crouching ? 3.1 : wantsSprint ? 7.9 : 5.4;
      const len = Math.hypot(forwardIn, strafeIn);
      const nf = forwardIn / len;
      const ns = strafeIn / len;
      const sinY = Math.sin(this.player.yaw);
      const cosY = Math.cos(this.player.yaw);
      desiredVx = (-sinY * nf + cosY * ns) * baseSpeed;
      desiredVz = (-cosY * nf - sinY * ns) * baseSpeed;
      const accelRate = this.grounded ? 15.5 : 6.0;
      const accelAlpha = 1 - Math.exp(-accelRate * dt);
      this.moveVelX += (desiredVx - this.moveVelX) * accelAlpha;
      this.moveVelZ += (desiredVz - this.moveVelZ) * accelAlpha;
    } else {
      const brakeRate = this.grounded ? 13.5 : 3.5;
      const brakeAlpha = 1 - Math.exp(-brakeRate * dt);
      this.moveVelX += (0 - this.moveVelX) * brakeAlpha;
      this.moveVelZ += (0 - this.moveVelZ) * brakeAlpha;
      if (Math.hypot(this.moveVelX, this.moveVelZ) < 0.04) {
        this.moveVelX = 0;
        this.moveVelZ = 0;
      }
    }

    const moveX = this.moveVelX * dt;
    const moveZ = this.moveVelZ * dt;

    if (Math.abs(moveX) > 1e-5 || Math.abs(moveZ) > 1e-5) {
      let nextX = THREE.MathUtils.clamp(this.player.x + moveX, -36, 36);
      let nextZ = THREE.MathUtils.clamp(this.player.z + moveZ, -114.2, 15.2);

      const resolved = resolveCircleAabbCollisions(nextX, nextZ, 0.45, this.world.colliders, this.player.y);
      nextX = resolved.x;
      nextZ = resolved.z;

      const stepDist = Math.hypot(nextX - this.player.x, nextZ - this.player.z);
      this.playerVelocity.x = (nextX - this.player.x) / Math.max(0.004, dt);
      this.playerVelocity.z = (nextZ - this.player.z) / Math.max(0.004, dt);
      this.walkDist += stepDist;
      this.footstepAccum += stepDist;
      if (this.grounded && this.dashTimer <= 0 && this.footstepAccum >= (wantsSprint ? 1.75 : 1.45)) {
        this.footstepAccum = 0;
        this.audio.playFootstep(this.region === 'forgotten_city', this.player.crouching);
        if (wantsSprint && !this.player.crouching) {
          this.footstepNoisePos.x = nextX;
          this.footstepNoisePos.z = nextZ;
          this.footstepNoiseTimer = 2.4;
          this.emitEnvironmentalSound('footstep', nextX, nextZ, 12.5, 0.65, 2.2);
        }
      }

      // Gently push dynamic physics crates/barrels when walking into them
      if (stepDist > 0.004) {
        const vxNorm = (nextX - this.player.x) / stepDist;
        const vzNorm = (nextZ - this.player.z) / stepDist;
        this.physics.pushNearbyProps(nextX, this.player.y + 0.55, nextZ, 0.95, wantsSprint ? 15 : 8, vxNorm, vzNorm);
      }

      this.player.x = nextX;
      this.player.z = nextZ;
    } else {
      this.playerVelocity.x = 0;
      this.playerVelocity.z = 0;
    }

    // Jump with coyote time & input buffer + elevated balconies/skybridge/Echo Projection ramp/vault support
    const floorY = groundHeightAt(this.player.x, this.player.z, {
      currentY: this.player.y,
      bridgeRestored: this.worldFlags.memoryChoice === 'bridge_restored',
      projectionActive: this.projectionTimer > 0,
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

    // Region detection (Sector 07 Lab -> Forgotten City / Safehouse / Tunnel -> Act 2 Echo Core Vault)
    const inSafehouse =
      this.player.x >= -19.5 &&
      this.player.x <= -11.5 &&
      this.player.z >= -68.5 &&
      this.player.z <= -58.5 &&
      this.player.y < 4.5;
    const inTunnel =
      this.player.x >= 13.5 &&
      this.player.x <= 24.5 &&
      this.player.z >= -73.0 &&
      this.player.z <= -54.0 &&
      this.player.y < 3.6;

    const nextRegion: RegionId =
      this.player.z < -85.0
        ? 'echo_vault'
        : inSafehouse
          ? 'safehouse'
          : inTunnel
            ? 'underground_tunnel'
            : this.player.z < -25.5
              ? 'forgotten_city'
              : 'facility';

    if (nextRegion !== this.region) {
      const prevRegion = this.region;
      this.region = nextRegion;
      this.syncBodyState();
      if (nextRegion === 'forgotten_city' && prevRegion === 'facility') {
        this.showSubtitle(
          'The Forgotten City · 2189',
          'Overgrown ruins stretch toward the Broadcast Spire. Explore the West Safehouse, East Tunnel, or meet Marcus.',
          'system',
          5.5,
        );
        this.saveGame('autosave', true);
      } else if (nextRegion === 'safehouse') {
        this.showSubtitle(
          'Old Relay Safehouse',
          this.worldFlags.safehouseRepaired
            ? 'Sanctuary online — fast Echo recharge, Equipment Stash, and Echo Calibration available.'
            : 'Sheltered interior. Access the Safehouse Terminal [E] to repair power or stash gear.',
          'echo',
          4.2,
        );
      } else if (nextRegion === 'underground_tunnel') {
        this.showSubtitle(
          'East Maintenance Tunnel',
          'Sub-level Echo conduits hum with backward temporal leaks. Search for Dr. Anya’s log and Eve evidence.',
          'echo',
          4.5,
        );
      } else if (nextRegion === 'echo_vault') {
        this.showSubtitle(
          'Act 2 · The Echo Core Vault',
          'You have entered the Zero-Point Consciousness Chamber. Eve and The Architect await at the Core Console.',
          'architect',
          6.0,
        );
        this.saveGame('autosave', true);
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

    // Update dynamic hero rim/accent light behind & above Subject 07 for realistic armor/fabric highlights
    const rimSin = Math.sin(this.player.yaw);
    const rimCos = Math.cos(this.player.yaw);
    this.heroRimLight.position.set(
      this.player.x + rimSin * 1.45 + rimCos * 0.75,
      this.player.y + (this.player.crouching ? 1.75 : 2.3),
      this.player.z + rimCos * 1.45 - rimSin * 0.75,
    );
    this.heroRimLight.color.setHex(
      this.player.echoMode !== 'off' ? 0x5eead4 : this.region === 'forgotten_city' ? 0xf2a979 : 0x7cc4e8,
    );
    this.heroRimLight.intensity = this.player.cameraMode === 'third' ? 2.2 : 0.7;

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
   * Physically grounded articulated human animation controller driven by LocomotionSolver
   * (matching `/rust_core/src/locomotion.rs`): weighted stride bounce, hip roll/yaw,
   * turn/strafe banking, hip/knee/ankle flexion, raised block guard, and melee/ranged stances.
   */
  private updateHumanAnimation(dt: number, _moving: boolean, sprinting: boolean, timeSec: number): void {
    const rig = this.playerRig;
    const damp = 1 - Math.exp(-15 * dt);
    const wDef = WEAPON_DEFS[this.player.weaponId];
    const swingRatio = this.attackSwingTimer > 0 ? this.attackSwingTimer / Math.max(0.01, this.attackSwingMax) : 0;
    const speedMag = Math.hypot(this.playerVelocity.x, this.playerVelocity.z);

    const pose = solveHumanLocomotion({
      speedNorm: speedMag / 5.4,
      strafeNorm: this.lastStrafeNorm,
      turnRate: this.playerTurnRate,
      stridePhase: this.walkDist * (sprinting ? 3.55 : 3.25),
      timeSec,
      grounded: this.grounded,
      crouching: this.player.crouching,
      sprinting,
      dashing: this.dashTimer > 0,
      blocking: this.blocking,
      landingDip: this.landingDip,
      pitch: this.player.pitch,
      weaponId: this.player.weaponId,
      weaponKind: wDef.kind,
      swingRatio,
      heavyAttack: this.heavyAttackActive,
    });

    // Pelvis center-of-mass bounce, hip sway & banking lean
    rig.pelvis.position.y += (pose.pelvisY - rig.pelvis.position.y) * damp;
    rig.pelvis.rotation.z += (pose.pelvisRoll - rig.pelvis.rotation.z) * damp;
    rig.pelvis.rotation.y += (pose.pelvisYaw - rig.pelvis.rotation.y) * damp;

    // Spine breathing, athletic lean, banking & strike torque
    rig.torso.position.y += (pose.torsoY - rig.torso.position.y) * damp;
    rig.torso.rotation.x += (pose.torsoPitch - rig.torso.rotation.x) * damp;
    rig.torso.rotation.y += (pose.torsoYaw - rig.torso.rotation.y) * damp;
    rig.torso.rotation.z += (pose.torsoRoll - rig.torso.rotation.z) * damp;

    // Stabilized head tracking
    rig.headGroup.rotation.y += (pose.headYaw - rig.headGroup.rotation.y) * damp;
    rig.headGroup.rotation.x += (pose.headPitch - rig.headGroup.rotation.x) * damp;

    // Articulated hips, knees & ankles
    rig.leftHip.rotation.x += (pose.leftHipX - rig.leftHip.rotation.x) * damp;
    rig.rightHip.rotation.x += (pose.rightHipX - rig.rightHip.rotation.x) * damp;
    rig.leftKnee.rotation.x += (pose.leftKneeX - rig.leftKnee.rotation.x) * damp;
    rig.rightKnee.rotation.x += (pose.rightKneeX - rig.rightKnee.rotation.x) * damp;
    rig.leftAnkle.rotation.x += (pose.leftAnkleX - rig.leftAnkle.rotation.x) * damp;
    rig.rightAnkle.rotation.x += (pose.rightAnkleX - rig.rightAnkle.rotation.x) * damp;

    // Articulated shoulders & elbows
    rig.leftShoulder.rotation.x += (pose.leftShoulderX - rig.leftShoulder.rotation.x) * damp;
    rig.leftShoulder.rotation.z += (pose.leftShoulderZ - rig.leftShoulder.rotation.z) * damp;
    rig.leftElbow.rotation.x += (pose.leftElbowX - rig.leftElbow.rotation.x) * damp;

    rig.rightShoulder.rotation.x += (pose.rightShoulderX - rig.rightShoulder.rotation.x) * damp;
    rig.rightShoulder.rotation.z += (pose.rightShoulderZ - rig.rightShoulder.rotation.z) * damp;
    rig.rightElbow.rotation.x += (pose.rightElbowX - rig.rightElbow.rotation.x) * damp;

    // Dynamic Melee Slash Energy Ribbon Arc
    const arcMat = rig.slashArcMesh.material as THREE.MeshBasicMaterial;
    if (wDef.kind === 'melee' && swingRatio > 0) {
      arcMat.opacity = Math.sin(swingRatio * Math.PI) * (wDef.id === 'plasma_blade' ? 0.88 : 0.46);
      rig.slashArcMesh.rotation.z = (1 - swingRatio) * 1.6 - 0.8;
    } else {
      arcMat.opacity = 0;
    }
  }

  /**
   * Drives realistic articulated bot locomotion (Stalker gallop & pounce crouch,
   * Watcher hover banking & eye sweep, Guardian heavy bipedal stride & overhead slam,
   * Hollow spectral float & lunge) using LocomotionSolver.
   */
  private applyEnemyLocomotion(enemy: WorldEnemy, dt: number, actualSpeed: number, timeSec: number): void {
    enemy.moveSpeed += (actualSpeed - enemy.moveSpeed) * (1 - Math.exp(-10 * dt));
    enemy.stridePhase += dt * (1.1 + enemy.moveSpeed * (enemy.kind === 'stalker' ? 2.15 : 1.45));

    const yawDelta = Math.atan2(
      Math.sin(enemy.yaw - enemy.prevYaw),
      Math.cos(enemy.yaw - enemy.prevYaw),
    );
    const turnRate = THREE.MathUtils.clamp(yawDelta / Math.max(0.01, dt), -4.5, 4.5);
    enemy.prevYaw = enemy.yaw;

    const cfg = ENEMY_ARCHETYPES[enemy.kind];
    const telegraphProgress =
      enemy.state === 'telegraph' ? 1 - THREE.MathUtils.clamp(enemy.stateTimer / Math.max(0.1, cfg.telegraphDuration), 0, 1) : 0;

    const pose = solveBotLocomotion({
      kind: enemy.kind,
      state: enemy.state,
      moveSpeed: enemy.moveSpeed,
      stridePhase: enemy.stridePhase,
      timeSec,
      turnRate,
      telegraphProgress,
    });

    const rig = enemy.animRig;
    const damp = 1 - Math.exp(-13 * dt);
    const targetY = rig.baseBodyY + pose.bodyOffsetY;
    rig.bodyGroup.position.y += (targetY - rig.bodyGroup.position.y) * damp;
    rig.bodyGroup.rotation.x += (pose.bodyPitch - rig.bodyGroup.rotation.x) * damp;
    rig.bodyGroup.rotation.y += (pose.torsoYaw - rig.bodyGroup.rotation.y) * damp;
    rig.bodyGroup.rotation.z += (pose.bodyRoll - rig.bodyGroup.rotation.z) * damp;

    if (rig.headGroup) {
      rig.headGroup.rotation.y += (pose.headYaw - rig.headGroup.rotation.y) * damp;
      rig.headGroup.rotation.x += (pose.headPitch - rig.headGroup.rotation.x) * damp;
    }

    for (let i = 0; i < rig.legPivots.length; i++) {
      const targetLeg = pose.legAngles[i] ?? 0;
      rig.legPivots[i].rotation.x += (targetLeg - rig.legPivots[i].rotation.x) * damp;
    }
    for (let i = 0; i < rig.armPivots.length; i++) {
      const targetArm = pose.armAngles[i] ?? 0;
      rig.armPivots[i].rotation.x += (targetArm - rig.armPivots[i].rotation.x) * damp;
    }
  }

  private updateEnemies(dt: number): void {
    const wantsSprint = this.keysHeld.has('ShiftLeft') || this.keysHeld.has('ShiftRight');
    let warning: string | null = null;
    let nearestThreat: NearestThreatHud | null = null;
    let nearestThreatDist = Infinity;

    // Single-attacker coordination token: only 1 non-boss enemy telegraphs at a time so combat is fair
    const activeNonBossTelegraph = this.world.enemies.some(
      (e) => e.state === 'telegraph' && e.kind !== 'guardian',
    );
    let tokenTakenThisTick = activeNonBossTelegraph;

    const playerInSafePoint = this.stealthStatus === 'safe_zone';
    const playerHiddenInCover = this.stealthStatus === 'hidden_cover';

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

      // Only actively engage once player is in the Forgotten City or Safehouse/Tunnel perimeter
      const inCityZone =
        this.region === 'forgotten_city' ||
        this.region === 'safehouse' ||
        this.region === 'underground_tunnel';
      if (!inCityZone) {
        const prevX = enemy.x;
        const prevZ = enemy.z;
        enemy.patrolAngle += dt * 0.45;
        const patrolRadius = enemy.kind === 'guardian' ? 2.2 : 3.5;
        const px = enemy.homeX + Math.cos(enemy.patrolAngle) * patrolRadius;
        const pz = enemy.homeZ + Math.sin(enemy.patrolAngle) * patrolRadius;
        const dxP = px - prevX;
        const dzP = pz - prevZ;
        if (Math.hypot(dxP, dzP) > 1e-4) {
          const desiredYaw = Math.atan2(-dxP, -dzP);
          const diff = Math.atan2(Math.sin(desiredYaw - enemy.yaw), Math.cos(desiredYaw - enemy.yaw));
          enemy.yaw += diff * (1 - Math.exp(-8 * dt));
        }
        enemy.x = px;
        enemy.z = pz;
        enemy.y = groundHeightAt(px, pz);
        enemy.root.position.set(enemy.x, enemy.y, enemy.z);
        enemy.root.rotation.y = enemy.yaw;
        const patrolSpd = Math.hypot(dxP, dzP) / Math.max(0.008, dt);
        this.applyEnemyLocomotion(enemy, dt, patrolSpd, this.elapsedSeconds);
        continue;
      }

      const distToNoise = this.activeDecoy
        ? Math.hypot(this.activeDecoy.x - enemy.x, this.activeDecoy.z - enemy.z)
        : 999;
      const distToWeaponNoise =
        this.weaponNoiseTimer > 0
          ? Math.hypot(this.weaponNoisePos.x - enemy.x, this.weaponNoisePos.z - enemy.z)
          : 999;
      const distToPhysicsNoise =
        this.physicsNoiseTimer > 0
          ? Math.hypot(this.physicsNoisePos.x - enemy.x, this.physicsNoisePos.z - enemy.z)
          : 999;
      const distToFootstepNoise =
        this.footstepNoiseTimer > 0
          ? Math.hypot(this.footstepNoisePos.x - enemy.x, this.footstepNoisePos.z - enemy.z)
          : 999;

      // Combine tactical cover boxes + solid structural walls for true line-of-sight occlusion
      const losOccluders = this.world.coverBoxes.length > 0
        ? [...this.world.coverBoxes, ...this.world.colliders]
        : this.world.colliders;
      const losBlocked = isLineOfSightBlocked(
        enemy.x,
        enemy.z,
        this.player.x,
        this.player.z,
        losOccluders,
      );

      if (enemy.searchTimer > 0) {
        enemy.searchTimer = Math.max(0, enemy.searchTimer - dt);
        if (enemy.searchTimer <= 0) {
          enemy.hasLastKnownPos = false;
          enemy.hasInvestigateTarget = false;
        }
      }

      // Handle stunned -> telegraph -> attack -> recover finite state machine
      if (enemy.state === 'stunned') {
        enemy.stunTimer -= dt;
        enemy.telegraphMat.emissive.setHex(0x38bdf8);
        enemy.telegraphMat.emissiveIntensity = 0.35;
        if (enemy.stunTimer <= 0) {
          enemy.state = 'chase';
        }
      } else if (enemy.state === 'telegraph') {
        // Cancel telegraph cleanly if player ducked into a Safe Point
        if (playerInSafePoint) {
          enemy.state = 'investigate';
          enemy.stateTimer = 0;
        } else {
          enemy.stateTimer -= dt;
          enemy.telegraphMat.emissive.setHex(0xef4444);
          enemy.telegraphMat.emissiveIntensity = 3.2;
          warning = `${cfg.name} winding up — Parry [${formatKeyCode(this.settings.keyBindings.blockParry)}] or Dash!`;
          if (enemy.stateTimer <= 0) {
            enemy.state = 'recover';
            enemy.stateTimer =
              enemy.kind === 'guardian' && enemy.hp <= enemy.maxHp * 0.5
                ? cfg.recoveryDuration * 0.8
                : cfg.recoveryDuration;
            enemy.telegraphMat.emissiveIntensity = 1.0;

            // Deal damage only if player is still in range, not behind solid cover (for ranged), and not in Safe Point
            const strikeRange = enemy.kind === 'watcher' ? cfg.attackRange + 0.8 : cfg.attackRange + 0.7;
            const heightClear = enemy.kind !== 'watcher' && this.player.y - enemy.y > 2.4;
            const rangedBlocked = enemy.kind === 'watcher' && losBlocked;
            if (distToPlayer <= strikeRange && !heightClear && !rangedBlocked && !playerInSafePoint) {
              this.applyPlayerDamage(cfg.damage, cfg.name, enemy);
            }
          }
        }
      } else if (enemy.state === 'recover') {
        enemy.stateTimer -= dt;
        enemy.telegraphMat.emissive.setHex(0xf59e0b);
        enemy.telegraphMat.emissiveIntensity = 0.75;
        if (enemy.stateTimer <= 0) {
          enemy.state = playerInSafePoint ? 'patrol' : 'chase';
        }
      } else {
        const canTakeToken = enemy.kind === 'guardian' || !tokenTakenThisTick;
        const perception = evaluateReactivePerception({
          kind: enemy.kind,
          distToPlayer,
          playerCrouching: this.player.crouching,
          playerSprinting: wantsSprint,
          playerFlashlightOn: this.player.flashlightOn,
          playerEchoMode: this.player.echoMode,
          hasNoiseDistraction: Boolean(this.activeDecoy),
          distToNoise,
          weaponNoiseActive: this.weaponNoiseTimer > 0,
          distToWeaponNoise,
          physicsNoiseActive: this.physicsNoiseTimer > 0,
          distToPhysicsNoise,
          footstepNoiseActive: this.footstepNoiseTimer > 0,
          distToFootstepNoise,
          soundEvents: this.soundEvents,
          enemyX: enemy.x,
          enemyZ: enemy.z,
          enemyYaw: enemy.yaw,
          playerX: this.player.x,
          playerZ: this.player.z,
          occluders: losOccluders,
          currentState: enemy.state,
          hasLastKnownPos: enemy.hasLastKnownPos,
          searchTimer: enemy.searchTimer,
          suspicion: enemy.suspicion,
          dt,
          weather: this.weather,
          playerInSafehouse: this.region === 'safehouse',
          playerInSafePoint,
          playerHiddenInCover,
          lineOfSightBlocked: losBlocked,
          canAcquireAttackToken: canTakeToken,
        });

        enemy.suspicion = perception.suspicion;
        if (perception.triggerLabel) {
          enemy.triggerReason = perception.triggerLabel;
        }
        if (perception.investigateTarget) {
          enemy.investigateTargetX = perception.investigateTarget.x;
          enemy.investigateTargetZ = perception.investigateTarget.z;
          enemy.hasInvestigateTarget = true;
          enemy.lastKnownX = perception.investigateTarget.x;
          enemy.lastKnownZ = perception.investigateTarget.z;
          enemy.hasLastKnownPos = true;
          enemy.searchTimer = Math.max(enemy.searchTimer, 5.5);
        }

        if (perception.nextState === 'telegraph') {
          if (enemy.kind !== 'guardian') tokenTakenThisTick = true;
          enemy.state = 'telegraph';
          enemy.stateTimer = cfg.telegraphDuration;
          enemy.lastKnownX = this.player.x;
          enemy.lastKnownZ = this.player.z;
          enemy.hasLastKnownPos = true;
          enemy.searchTimer = 7.0;
          this.audio.playEnemyTelegraph(enemy.kind);
        } else {
          enemy.state = perception.nextState;
          if (perception.nextState === 'chase') {
            enemy.lastKnownX = this.player.x;
            enemy.lastKnownZ = this.player.z;
            enemy.hasLastKnownPos = true;
            enemy.searchTimer = 7.0;
          }
        }

        // Visual color-coding by distinct AI state: Patrol (Teal) · Investigate (Amber) · Aggressive (Red)
        const behaviorTier = mapAiStateToBehavior(enemy.state);
        if (behaviorTier === 'patrol') {
          enemy.telegraphMat.emissive.setHex(0x5eead4);
          enemy.telegraphMat.emissiveIntensity = 0.7;
        } else if (behaviorTier === 'investigate') {
          enemy.telegraphMat.emissive.setHex(0xf59e0b);
          enemy.telegraphMat.emissiveIntensity = 1.45;
        } else {
          enemy.telegraphMat.emissive.setHex(0xef4444);
          enemy.telegraphMat.emissiveIntensity = 1.9;
        }

        // Execute distinct movement policy per AI behavior tier
        let targetX = enemy.homeX;
        let targetZ = enemy.homeZ;
        const speedBoost =
          enemy.kind === 'guardian'
            ? (enemy.hp <= enemy.maxHp * 0.5 ? 1.18 : 1.0) *
              (this.worldFlags.memoryChoice === 'bridge_restored' ? 1.1 : 1.0)
            : 1.0;
        let moveSpd = cfg.speed * 0.55 * speedBoost;

        if (enemy.state === 'investigate') {
          if (perception.investigateTarget) {
            targetX = perception.investigateTarget.x;
            targetZ = perception.investigateTarget.z;
            warning = warning ?? `${cfg.name} [INVESTIGATE] — ${perception.triggerLabel ?? 'checking sound'}`;
          } else if (perception.alertSource === 'decoy' && this.activeDecoy) {
            targetX = this.activeDecoy.x;
            targetZ = this.activeDecoy.z;
          } else if (enemy.hasInvestigateTarget) {
            targetX = enemy.investigateTargetX;
            targetZ = enemy.investigateTargetZ;
          } else if (enemy.hasLastKnownPos) {
            targetX = enemy.lastKnownX;
            targetZ = enemy.lastKnownZ;
          }
          moveSpd = cfg.speed * 0.78;
        } else if (enemy.state === 'search' && enemy.hasLastKnownPos) {
          targetX = enemy.lastKnownX;
          targetZ = enemy.lastKnownZ;
          moveSpd = cfg.speed * 0.68;
          warning = warning ?? `${cfg.name} [INVESTIGATE] — scanning last known area`;
        } else if (enemy.state === 'chase') {
          const reasonTag =
            perception.alertSource === 'flashlight'
              ? ' (spotted flashlight)'
              : perception.alertSource === 'echo'
                ? ' (sensed Echo pulse)'
                : '';
          warning = warning ?? `${cfg.name} [AGGRESSIVE]${reasonTag}`;
          moveSpd = cfg.speed * speedBoost;
          if (enemy.kind === 'watcher') {
            enemy.patrolAngle += dt * 1.0;
            targetX = this.player.x + Math.cos(enemy.patrolAngle) * 7.8;
            targetZ = this.player.z + Math.sin(enemy.patrolAngle) * 7.8;
          } else if (enemy.kind === 'hollow' || !canTakeToken) {
            const ang = Math.atan2(this.player.z - enemy.z, this.player.x - enemy.x) + enemy.flankSign * 0.75;
            targetX = enemy.x + Math.cos(ang) * 4.2;
            targetZ = enemy.z + Math.sin(ang) * 4.2;
          } else {
            targetX = this.player.x;
            targetZ = this.player.z;
          }
        } else {
          enemy.patrolAngle += dt * 0.52;
          const r = enemy.kind === 'guardian' ? 3.2 : 4.6;
          targetX = enemy.homeX + Math.cos(enemy.patrolAngle) * r;
          targetZ = enemy.homeZ + Math.sin(enemy.patrolAngle) * r;
        }

        const dx = targetX - enemy.x;
        const dz = targetZ - enemy.z;
        const d = Math.hypot(dx, dz);
        const prevEx = enemy.x;
        const prevEz = enemy.z;
        if (d > 0.45) {
          const nx = enemy.x + (dx / d) * moveSpd * dt;
          const nz = enemy.z + (dz / d) * moveSpd * dt;
          const res = resolveCircleAabbCollisions(nx, nz, 0.55, this.world.colliders);
          enemy.x = res.x;
          enemy.z = res.z;
          const desiredYaw = Math.atan2(-dx, -dz);
          const yawDiff = Math.atan2(Math.sin(desiredYaw - enemy.yaw), Math.cos(desiredYaw - enemy.yaw));
          enemy.yaw += yawDiff * (1 - Math.exp(-9.5 * dt));
        } else if (enemy.state === 'investigate' || enemy.state === 'search') {
          // Sweep head/vision cone left and right at the sound origin to search for the player
          enemy.scanPhase += dt * 2.2;
          enemy.yaw += Math.sin(enemy.scanPhase) * 1.15 * dt;
        }
        const actualSpeed = Math.hypot(enemy.x - prevEx, enemy.z - prevEz) / Math.max(0.008, dt);
        this.applyEnemyLocomotion(enemy, dt, actualSpeed, this.elapsedSeconds);
      }

      if (enemy.state === 'telegraph' || enemy.state === 'recover' || enemy.state === 'stunned') {
        // Face player smoothly during telegraph windup so strikes read clearly
        if (enemy.state === 'telegraph') {
          const desiredYaw = Math.atan2(-(this.player.x - enemy.x), -(this.player.z - enemy.z));
          const yawDiff = Math.atan2(Math.sin(desiredYaw - enemy.yaw), Math.cos(desiredYaw - enemy.yaw));
          enemy.yaw += yawDiff * (1 - Math.exp(-8 * dt));
        }
        this.applyEnemyLocomotion(enemy, dt, 0, this.elapsedSeconds);
      }

      if (distToPlayer < 26 && distToPlayer < nearestThreatDist) {
        nearestThreatDist = distToPlayer;
        nearestThreat = {
          name: cfg.name,
          behavior: mapAiStateToBehavior(enemy.state),
          distance: Math.round(distToPlayer),
          suspicion: Math.round(enemy.suspicion),
          triggerReason: enemy.triggerReason,
        };
      }

      enemy.y = groundHeightAt(enemy.x, enemy.z);
      enemy.root.position.set(enemy.x, enemy.y, enemy.z);
      enemy.root.rotation.y = enemy.yaw;
    }

    this.activeEnemyWarning = warning;
    this.nearestThreat = nearestThreat;
  }

  private updateCompanionMarcus(dt: number): void {
    const cm = this.world.companionMarcus;
    const inCombatRegion =
      this.region === 'forgotten_city' ||
      this.region === 'safehouse' ||
      this.region === 'underground_tunnel';

    if (!this.worldFlags.marcusFollowing) {
      cm.root.visible = false;
      this.world.marcusTorso.visible = true;
      this.companionStateLabel = 'Camp Watch';
      return;
    }

    this.world.marcusTorso.visible = false;
    cm.root.visible = inCombatRegion;
    if (!inCombatRegion) {
      this.companionStateLabel = 'Holding Perimeter';
      return;
    }

    if (cm.fireCooldown > 0) cm.fireCooldown = Math.max(0, cm.fireCooldown - dt);

    // Find nearest living threat within 18m
    let nearestThreat: WorldEnemy | null = null;
    let nearestDist = Infinity;
    for (const enemy of this.world.enemies) {
      if (enemy.state === 'ko') continue;
      const d = Math.hypot(enemy.x - cm.x, enemy.z - cm.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestThreat = enemy;
      }
    }

    const distToPlayer = Math.hypot(this.player.x - cm.x, this.player.z - cm.z);
    const decision = evaluateCompanionDecision({
      following: true,
      distToPlayer,
      nearestThreatDist: nearestThreat ? nearestDist : null,
      fireCooldown: cm.fireCooldown,
      inCombatRegion,
    });
    this.companionStateLabel = decision.stateLabel;

    // Smoothly follow behind player's left shoulder
    const desiredX = this.player.x + Math.sin(this.player.yaw + 0.7) * 2.8;
    const desiredZ = this.player.z + Math.cos(this.player.yaw + 0.7) * 2.8;
    const dxP = desiredX - cm.x;
    const dzP = desiredZ - cm.z;
    const dP = Math.hypot(dxP, dzP);
    let moving = false;
    if (dP > 1.2) {
      moving = true;
      const spd = dP > 7 ? 6.4 : 4.5;
      const nx = cm.x + (dxP / dP) * spd * dt;
      const nz = cm.z + (dzP / dP) * spd * dt;
      const res = resolveCircleAabbCollisions(nx, nz, 0.45, this.world.colliders);
      cm.x = res.x;
      cm.z = res.z;
      cm.yaw = Math.atan2(-dxP, -dzP);
    }

    if (decision.mode === 'engage' && nearestThreat) {
      const tx = nearestThreat.x - cm.x;
      const tz = nearestThreat.z - cm.z;
      cm.yaw = Math.atan2(-tx, -tz);
      if (decision.shouldFire) {
        cm.fireCooldown = 2.25;
        this.audio.playPulseShot();
        this.spawnBurst(cm.x, groundHeightAt(cm.x, cm.z) + 1.25, cm.z, 5);
        const len = Math.max(0.01, Math.hypot(tx, tz));
        this.damageEnemy(nearestThreat, 18, tx / len, tz / len, false);
      }
    }

    const cy = groundHeightAt(cm.x, cm.z);
    cm.root.position.set(cm.x, cy + (moving ? Math.abs(Math.sin(this.elapsedSeconds * 9.5)) * 0.045 : 0), cm.z);
    const marcusYawDiff = Math.atan2(
      Math.sin(cm.yaw - cm.root.rotation.y),
      Math.cos(cm.yaw - cm.root.rotation.y),
    );
    cm.root.rotation.y += marcusYawDiff * (1 - Math.exp(-10 * dt));
    const marcusDamp = 1 - Math.exp(-13 * dt);
    const targetStride = moving ? Math.sin(this.elapsedSeconds * 9.5) * 0.58 : 0;
    cm.leftLeg.rotation.x += (targetStride - cm.leftLeg.rotation.x) * marcusDamp;
    cm.rightLeg.rotation.x += (-targetStride - cm.rightLeg.rotation.x) * marcusDamp;
  }

  private updateDynamicWorldEvents(dt: number): void {
    if (this.region !== 'forgotten_city') return;
    this.worldEventTimer -= dt;
    if (this.worldEventTimer > 0) return;
    this.worldEventTimer = 42 + Math.random() * 14;
    this.worldFlags.worldEventsTriggered += 1;

    const eventIdx = this.worldFlags.worldEventsTriggered % 3;
    if (eventIdx === 1) {
      // Event 1: Anomalous Echo Surge (replenishes Echo Energy + subtle ambient chime)
      this.survival.echoEnergy = Math.min(this.survival.maxEchoEnergy, this.survival.echoEnergy + 30);
      this.echoPulseFlash = 0.6;
      this.audio.playEchoToggle(true);
      this.worldEventBanner = 'ECHO SURGE · Atmospheric resonance recharged +30 Echo Energy';
      this.worldEventBannerTimer = 6.0;
    } else if (eventIdx === 2) {
      // Event 2: Emergency 2189 Broadcast Fragment from the Spire
      this.audio.playKeypadBeep();
      this.worldEventBanner = 'EMERGENCY BROADCAST · "...Sector 07 temporal seal failing—seek the Relay Safehouse..."';
      this.worldEventBannerTimer = 6.5;
    } else {
      // Event 3: Distant Watcher Perimeter Sweep
      this.audio.playThunderRumble();
      this.worldEventBanner = 'WATCHER SWEEP · Aerial sensors scanning the Forgotten City — crouch or extinguish flashlight';
      this.worldEventBannerTimer = 6.5;
    }
    this.emitHud();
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
      const mitigated = applyMitigatedPlayerDamage({
        currentHealth: this.survival.health,
        rawDamage: defense.damageTaken,
        damageIframes: this.damageIframes,
      });
      if (mitigated.appliedDamage <= 0) return;
      this.survival.stamina = Math.max(0, this.survival.stamina - defense.staminaCost);
      this.survival.health = mitigated.nextHealth;
      this.damageIframes = mitigated.nextIframes * 0.7;
      this.trauma = Math.min(1, this.trauma + 0.24);
      this.audio.playBlockThud();
      this.showSubtitle('Blocked', `Guarded ${sourceName} (-${mitigated.appliedDamage} Health).`, 'system', 2.0);
    } else {
      const mitigated = applyMitigatedPlayerDamage({
        currentHealth: this.survival.health,
        rawDamage: defense.damageTaken,
        damageIframes: this.damageIframes,
      });
      if (mitigated.appliedDamage <= 0) return;
      this.survival.health = mitigated.nextHealth;
      this.damageIframes = mitigated.nextIframes;
      this.damageFlash = 0.9;
      this.trauma = Math.min(1, this.trauma + 0.52);
      this.audio.playPlayerHurt();
      this.showSubtitle('Warning', `Hit by ${sourceName} (-${mitigated.appliedDamage} Health).`, 'system', 2.4);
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
      this.scene.fog.density +=
        (targetDensity * this.fogDensityScale - this.scene.fog.density) * Math.min(1, dt * 3.5);
    }

    // Decay burst sound signature and compute live stealth noise level
    this.recentNoiseBurst = Math.max(0, this.recentNoiseBurst - dt * 32);
    const speedHoriz = Math.hypot(this.moveVelX, this.moveVelZ);
    const noise = computeStealthNoiseLevel({
      moving: speedHoriz > 0.35,
      sprinting: speedHoriz > 6.3,
      crouching: this.player.crouching,
      flashlightOn: this.player.flashlightOn,
      echoMode: this.player.echoMode,
      weather: this.weather,
      recentActionNoise: this.recentNoiseBurst,
    });
    this.currentNoiseLevel = noise.level;
    this.currentNoiseLabel = noise.label;

    // Smooth Target Lock-On camera assist & diegetic 3D reticle animation
    if (this.lockedEnemyId && this.phase === 'playing') {
      const target = this.world.enemies.find((e) => e.id === this.lockedEnemyId);
      if (!target || target.state === 'ko' || target.hp <= 0 || Math.hypot(target.x - this.player.x, target.z - this.player.z) > 26) {
        this.lockedEnemyId = null;
        this.lockOnReticle.visible = false;
      } else {
        const desiredYaw = computeLockOnYaw(this.player.x, this.player.z, target.x, target.z);
        const yawDiff = Math.atan2(
          Math.sin(desiredYaw - this.player.yaw),
          Math.cos(desiredYaw - this.player.yaw),
        );
        this.player.yaw += yawDiff * Math.min(1, dt * 8.5);
        this.lockOnReticle.visible = true;
        this.lockOnReticle.position.set(target.x, target.y + 1.35, target.z);
        this.lockOnReticle.lookAt(this.camera.position);
        this.lockOnReticle.rotateZ(this.elapsedSeconds * 2.2);
      }
    } else {
      this.lockOnReticle.visible = false;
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
      if (it.kind === 'past_armory_console' && (this.worldFlags.pastArmoryOpened || !this.player.hasEchoDevice)) continue;
      if (it.kind === 'past_power_conduit' && (this.worldFlags.pastPowerRerouted || !this.player.hasEchoDevice)) continue;
      if (
        it.kind === 'past_bridge_anchor' &&
        (this.worldFlags.memoryChoice === 'bridge_restored' || !this.player.hasEchoDevice)
      ) {
        continue;
      }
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
      // Heroic God of War-inspired over-the-shoulder framing with smooth raycast wall pull-in
      const shoulderOffsetX = cosY * 0.72;
      const shoulderOffsetZ = -sinY * 0.72;
      const distBack = 3.35;

      const targetCamX = anchorX - lookDirX * distBack + shoulderOffsetX;
      const targetCamY = Math.max(this.player.y + 0.65, anchorY - lookDirY * distBack + 0.38);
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
      const behavior = mapAiStateToBehavior(enemy.state);
      list.push({
        x: enemy.x,
        z: enemy.z,
        kind: enemy.kind === 'guardian' ? 'boss' : 'enemy',
        alerted: behavior === 'aggressive',
        behavior,
      });
    }

    for (const ev of this.soundEvents) {
      if (ev.remaining <= 0) continue;
      list.push({
        x: ev.x,
        z: ev.z,
        kind: 'sound',
        soundRadius: ev.radius,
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

  private getCompanionHudStatus(): CompanionHudStatus | null {
    if (!this.worldFlags.marcusFollowing) return null;
    const cm = this.world.companionMarcus;
    return {
      active: cm.root.visible,
      name: 'Marcus',
      hp: Math.round(cm.hp),
      maxHp: cm.maxHp,
      stateLabel: this.companionStateLabel,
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
      weaponStatUpgrades: {
        crowbar: { ...this.player.weaponStatUpgrades.crowbar },
        plasma_blade: { ...this.player.weaponStatUpgrades.plasma_blade },
        pistol: { ...this.player.weaponStatUpgrades.pistol },
        arc_rifle: { ...this.player.weaponStatUpgrades.arc_rifle },
      },
      weaponDurability: { ...this.player.weaponDurability },
      combatPoints: this.player.combatPoints,
      ammo: this.player.ammo,
      crouching: this.player.crouching,
      stealthStatus: this.stealthStatus,
      activeSafePointName: this.activeSafePointName,
      nearestThreat: this.nearestThreat,
      blocking: this.blocking,
      parryFlash: this.parryFlash,
      flashlightOn: this.player.flashlightOn,
      dashReady: this.dashCooldown <= 0 && this.survival.stamina >= 18,
      hasEchoDevice: this.player.hasEchoDevice,
      echoMode: this.player.echoMode,
      projectionTimer: this.projectionTimer,
      projectionMaxTimer: this.projectionMaxTimer,
      inventory: { ...this.inventory },
      safehouseStash: { ...this.safehouseStash },
      backpackCapacity: this.backpackCapacity,
      worldFlags: {
        ...this.worldFlags,
        collectedPickupIds: [...this.worldFlags.collectedPickupIds],
        discoveredLogIds: [...this.worldFlags.discoveredLogIds],
        investigationClues: [...this.worldFlags.investigationClues],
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
      companionStatus: this.getCompanionHudStatus(),
      worldEventBanner: this.worldEventBanner,
      lockedTarget: this.getLockedEnemyHud(),
      noiseLevel: this.currentNoiseLevel,
      noiseLabel: this.currentNoiseLabel,
      qualityPreset: this.settings.quality,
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

    this.scene.remove(this.flashlight, this.flashlightTarget, this.muzzleLight, this.echoShockwaveRing, this.lockOnReticle);
    this.echoShockwaveRing.geometry.dispose();
    (this.echoShockwaveRing.material as THREE.Material).dispose();
    this.lockOnReticle.geometry.dispose();
    (this.lockOnReticle.material as THREE.Material).dispose();

    this.audio.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.particleMesh.geometry.dispose();
    (this.particleMesh.material as THREE.Material).dispose();
    this.tracerLine.geometry.dispose();
    (this.tracerLine.material as THREE.Material).dispose();
    this.photoComposer?.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
