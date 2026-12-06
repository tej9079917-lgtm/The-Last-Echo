import * as THREE from 'three';
import {
  createBroadcastSpireModel,
  createCryoPodModel,
  createEchoGhostModel,
  createEchoPedestalModel,
  createEchoSkybridgeModel,
  createEnemyModel,
  createLadderModel,
  createMarcusCampModel,
  createRelayConsoleModel,
  createRuinedVehicleModel,
  createStoryLogProp,
  createWeaponCacheModel,
  createZeroPointCoreModel,
} from './models';
import { STORY_LOGS, groundHeightAt } from './rules';
import type { ProceduralTexturePack } from './textures';
import type { Aabb2D, EchoMode, EnemyAiState, EnemyKind, ItemId, WeaponId } from './types';

export interface WorldInteractable {
  id: string;
  kind:
    | 'echo_pedestal'
    | 'relay_console'
    | 'anya_memory'
    | 'eve_memory'
    | 'fracture_rift'
    | 'blast_keypad'
    | 'marcus_npc'
    | 'radio_console'
    | 'pickup'
    | 'weapon_cache'
    | 'story_log'
    | 'memory_bridge_anchor'
    | 'climb_ladder'
    | 'vault_core_console';
  x: number;
  y: number;
  z: number;
  radius: number;
  label: string;
  sublabel?: string;
  requiresEcho?: EchoMode;
  itemId?: ItemId;
  qty?: number;
  weaponId?: WeaponId;
  bonusAmmo?: number;
  logId?: string;
  climbTopPos?: { x: number; y: number; z: number };
  climbBottomPos?: { x: number; y: number; z: number };
  mesh?: THREE.Object3D;
  collected?: boolean;
}

export interface WorldEnemy {
  id: string;
  kind: EnemyKind;
  root: THREE.Group;
  hitFlashMeshes: THREE.Mesh[];
  telegraphMat: THREE.MeshStandardMaterial;
  extraAnimPart: THREE.Object3D;
  bossShieldMesh?: THREE.Mesh;
  shielded: boolean;
  shieldTimer: number;
  stunTimer: number;
  x: number;
  y: number;
  z: number;
  homeX: number;
  homeZ: number;
  patrolAngle: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: EnemyAiState;
  stateTimer: number;
  hitFlashTimer: number;
  koProgress: number;
  flankSign: number;
}

export interface BuiltWorld {
  root: THREE.Group;
  colliders: Aabb2D[];
  cameraWallMeshes: THREE.Object3D[];
  interactables: WorldInteractable[];
  enemies: WorldEnemy[];
  echoPedestalRing: THREE.Mesh;
  echoPedestalDevice: THREE.Group;
  relayStatusLamp: THREE.Mesh;
  relayLever: THREE.Mesh;
  blastDoorLeft: THREE.Mesh;
  blastDoorRight: THREE.Mesh;
  blastDoorCollider: Aabb2D;
  vaultGateLeft: THREE.Mesh;
  vaultGateRight: THREE.Mesh;
  vaultGateCollider: Aabb2D;
  echoSkybridge: THREE.Group;
  memoryAnchorRing: THREE.Mesh;
  zeroPointOuterRing: THREE.Mesh;
  zeroPointInnerRing: THREE.Mesh;
  zeroPointCrystal: THREE.Mesh;
  traceFootprints: THREE.Group;
  anyaGhost: THREE.Group;
  eveGhost: THREE.Group;
  architectGhost: THREE.Group;
  fractureMeshes: THREE.Mesh[];
  marcusFlame: THREE.Mesh;
  marcusLight: THREE.PointLight;
  marcusTorso: THREE.Group;
  spireBeacon: THREE.Mesh;
  architectWorldPos: THREE.Vector3;
  labCeilingLight: THREE.PointLight;
  cityKeyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  vaultLight: THREE.PointLight;
  skyDome: THREE.Mesh;
  volumetricCones: THREE.Mesh[];
  dustPoints: THREE.Points;
  rainInst: THREE.InstancedMesh;
  rainOffsets: Float32Array;
  dispose: () => void;
}

export function buildPrototypeWorld(
  scene: THREE.Scene,
  textures: ProceduralTexturePack,
  isSoftwareGl: boolean,
): BuiltWorld {
  const root = new THREE.Group();
  scene.add(root);

  const colliders: Aabb2D[] = [];
  const cameraWallMeshes: THREE.Object3D[] = [];
  const interactables: WorldInteractable[] = [];
  const fractureMeshes: THREE.Mesh[] = [];

  const addSolidBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    yBottom: number,
    z: number,
    mat: THREE.Material,
    id?: string,
    castShadow = true,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, yBottom + h / 2, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    cameraWallMeshes.push(mesh);
    colliders.push({
      id,
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      active: true,
    });
    return mesh;
  };

  // Shared calibrated PBR materials (wet concrete puddle sheen & mossy ruin masonry)
  const labFloorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.labFloorMap,
    bumpMap: textures.labFloorBump,
    bumpScale: 0.04,
    roughnessMap: textures.labFloorRough,
    roughness: 0.88,
    metalness: 0.16,
  });

  const labWallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.labWallMap,
    roughness: 0.76,
    metalness: 0.18,
  });

  const concreteRuinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.ruinMasonryMap,
    roughness: 0.9,
    metalness: 0.08,
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x262e36,
    roughness: 0.42,
    metalness: 0.72,
  });

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0x1a2027,
    roughness: 0.85,
    metalness: 0.2,
  });

  const crateMat = new THREE.MeshStandardMaterial({
    color: 0x5c4c3a,
    roughness: 0.82,
    metalness: 0.12,
  });

  // =========================================================================
  // LIGHTING RIG (Warm/Cool temperature contrast, single shadow-casting Sun)
  // =========================================================================
  const hemiLight = new THREE.HemisphereLight(0x88adc8, 0x2c3430, 0.85);
  scene.add(hemiLight);

  const cityKeyLight = new THREE.DirectionalLight(0xffdfb8, 1.55);
  cityKeyLight.position.set(34, 52, -26);
  cityKeyLight.target.position.set(0, 2, -56);
  scene.add(cityKeyLight.target);
  if (!isSoftwareGl) {
    cityKeyLight.castShadow = true;
    cityKeyLight.shadow.mapSize.set(1024, 1024);
    cityKeyLight.shadow.camera.near = 6;
    cityKeyLight.shadow.camera.far = 145;
    cityKeyLight.shadow.camera.left = -52;
    cityKeyLight.shadow.camera.right = 52;
    cityKeyLight.shadow.camera.top = 52;
    cityKeyLight.shadow.camera.bottom = -52;
    cityKeyLight.shadow.bias = -0.0005;
    cityKeyLight.shadow.normalBias = 0.025;
  }
  scene.add(cityKeyLight);

  // Subtle unshadowed facility point lights (within 4-6 PointLight budget)
  const labCeilingLight = new THREE.PointLight(0x9ec5e8, 8.5, 24, 1.65);
  labCeilingLight.position.set(0, 4.9, 6.2);
  scene.add(labCeilingLight);

  const labEchoLight = new THREE.PointLight(0x5eead4, 11.5, 16, 1.55);
  labEchoLight.position.set(0, 2.5, 4.8);
  scene.add(labEchoLight);

  const labObsLight = new THREE.PointLight(0xffb562, 10.0, 18, 1.55);
  labObsLight.position.set(9.5, 4.5, -5.0);
  scene.add(labObsLight);

  const labDoorLight = new THREE.PointLight(0xe09f3e, 9.0, 18, 1.55);
  labDoorLight.position.set(0, 4.3, -15.5);
  scene.add(labDoorLight);

  // =========================================================================
  // ZONE 1: UNDERGROUND RESEARCH FACILITY (SECTOR 07) — z from 16 to -20
  // =========================================================================
  const labFloor = new THREE.Mesh(new THREE.PlaneGeometry(30, 38), labFloorMat);
  labFloor.rotation.x = -Math.PI / 2;
  labFloor.position.set(0, 0, -2);
  labFloor.receiveShadow = true;
  root.add(labFloor);

  // Facility ceiling (stops at z = -20 so breach ramp opens cleanly to sky)
  const labCeiling = new THREE.Mesh(new THREE.PlaneGeometry(30, 36), ceilingMat);
  labCeiling.rotation.x = Math.PI / 2;
  labCeiling.position.set(0, 5.6, -2);
  root.add(labCeiling);

  // Overhead structural ceiling beams + glowing tungsten strip tubes
  for (let z = 12; z >= -16; z -= 7) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(28, 0.45, 0.55), darkSteelMat);
    beam.position.set(0, 5.38, z);
    root.add(beam);

    const lightTube = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.08, 0.16),
      new THREE.MeshStandardMaterial({
        color: 0xe6f1ff,
        emissive: z === -16 ? 0xe09f3e : 0xbad9f7,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      }),
    );
    lightTube.position.set(0, 5.12, z);
    root.add(lightTube);
  }

  // Procedural Twilight Sky Dome (Visible once stepping out into the Forgotten City)
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(155, 24, 16),
    new THREE.MeshBasicMaterial({
      map: textures.skyDomeMap,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  skyDome.position.set(0, 10, -55);
  root.add(skyDome);

  // Subtle Volumetric Light Shafts (Sector 07 ceiling beams + Forgotten City dusk sunbeams)
  const volumetricCones: THREE.Mesh[] = [];
  const addLightShaft = (
    x: number,
    y: number,
    z: number,
    topR: number,
    botR: number,
    h: number,
    colorHex: number,
    opacity: number,
    rotZ = 0,
    rotX = 0,
  ): void => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(botR, h, 18, 1, true),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    // Subtle taper adjustment
    cone.scale.x = Math.max(0.4, botR / Math.max(0.5, topR + botR * 0.5));
    cone.position.set(x, y, z);
    cone.rotation.set(rotX, 0, rotZ);
    root.add(cone);
    volumetricCones.push(cone);
  };

  addLightShaft(0, 2.7, 4.8, 0.9, 2.6, 5.1, 0x5eead4, 0.055);
  addLightShaft(0, 2.7, -4.5, 0.8, 2.3, 5.1, 0x9ec5e8, 0.04);
  addLightShaft(0, 2.7, -15.5, 0.9, 2.5, 5.1, 0xe09f3e, 0.05);
  addLightShaft(-4, 12.5, -45, 2.0, 6.2, 22, 0xffdfb8, 0.032, 0.24, 0.14);
  addLightShaft(5, 13.5, -65, 2.2, 6.8, 24, 0xffdfb8, 0.03, 0.22, 0.12);

  // Outer perimeter lab walls
  addSolidBox(30, 5.8, 0.8, 0, 0, 16.2, labWallMat, 'lab_south_wall', false);
  addSolidBox(0.8, 5.8, 36.6, -14.4, 0, -2, labWallMat, 'lab_west_wall', false);
  addSolidBox(0.8, 5.8, 36.6, 14.4, 0, -2, labWallMat, 'lab_east_wall', false);

  // North Lab Wall framing the Blast Door (4.8m wide opening centered at x = 0)
  addSolidBox(12.2, 5.8, 1.0, -8.5, 0, -19.8, labWallMat, 'lab_north_left');
  addSolidBox(12.2, 5.8, 1.0, 8.5, 0, -19.8, labWallMat, 'lab_north_right');
  // Solid lintel above the blast door
  const doorLintel = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.0, 1.15), darkSteelMat);
  doorLintel.position.set(0, 4.8, -19.8);
  root.add(doorLintel);

  // Interior architectural partitions (wide 4m+ openings to East Observation Bay & West Alcove)
  addSolidBox(0.6, 5.6, 8.5, 5.5, 0, 10.5, labWallMat, 'obs_div_s');
  addSolidBox(0.6, 5.6, 7.5, 5.5, 0, -15.5, labWallMat, 'obs_div_n');
  addSolidBox(0.6, 5.6, 8.5, -5.5, 0, 10.5, labWallMat, 'west_div_s');
  addSolidBox(0.6, 5.6, 7.5, -5.5, 0, -15.5, labWallMat, 'west_div_n');

  // Structural Atrium Pillars framing central sightline
  for (const [px, pz] of [
    [-4.2, 5.5],
    [4.2, 5.5],
    [-4.2, -7.5],
    [4.2, -7.5],
  ]) {
    addSolidBox(0.85, 5.6, 0.85, px, 0, pz, darkSteelMat);
  }

  // Subject 07's Cryo-Awakening Pod (cleanly recessed against south wall at z = 14.5)
  const cryoPod = createCryoPodModel();
  cryoPod.position.set(0, 0, 14.5);
  root.add(cryoPod);
  colliders.push({ minX: -0.95, maxX: 0.95, minZ: 13.1, maxZ: 15.9, active: true });

  // Secondary Cryo-Pods along the back wall (Subject 05, 06, 08 — dormant)
  for (const cx of [-3.4, 3.4]) {
    const pod = createCryoPodModel();
    pod.position.set(cx, 0, 14.5);
    root.add(pod);
    colliders.push({ minX: cx - 0.95, maxX: cx + 0.95, minZ: 13.1, maxZ: 15.9, active: true });
  }

  // Central Echo Device Pedestal (Directly in front of player spawn!)
  const pedestal = createEchoPedestalModel();
  pedestal.group.position.set(0, 0, 4.8);
  root.add(pedestal.group);
  // Subtle illuminated resonance floor ring anchoring the pedestal visually
  const pedFloorGlow = new THREE.Mesh(
    new THREE.RingGeometry(1.05, 1.24, 32),
    new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  pedFloorGlow.rotation.x = -Math.PI / 2;
  pedFloorGlow.position.set(0, 0.025, 4.8);
  root.add(pedFloorGlow);
  colliders.push({ minX: -0.95, maxX: 0.95, minZ: 3.85, maxZ: 5.75, active: true });
  interactables.push({
    id: 'echo_pedestal',
    kind: 'echo_pedestal',
    x: 0,
    y: 1.4,
    z: 4.8,
    radius: 3.1,
    label: 'Take Wrist Echo Device',
    sublabel: 'Unlock Trace, Memory, Resonance & Fracture perception',
    mesh: pedestal.deviceMesh,
  });

  // Observation Bay (East): Auxiliary Power Relay + Dr. Anya Memory Echo
  const relay = createRelayConsoleModel();
  relay.group.position.set(12.2, 0, -4.5);
  relay.group.rotation.y = -Math.PI / 2;
  root.add(relay.group);
  colliders.push({ minX: 11.6, maxX: 13.0, minZ: -5.4, maxZ: -3.6, active: true });
  interactables.push({
    id: 'relay_console',
    kind: 'relay_console',
    x: 11.4,
    y: 1.2,
    z: -4.5,
    radius: 3.2,
    label: 'Synchronize Auxiliary Power Relay',
    sublabel: 'Requires Echo Resonance [3]',
    requiresEcho: 'resonance',
  });

  // Dr. Anya's Memory Echo in the Observation Bay
  const anyaGhost = createEchoGhostModel('anya');
  anyaGhost.position.set(9.2, 0, -7.2);
  anyaGhost.rotation.y = -Math.PI / 4;
  anyaGhost.visible = false;
  root.add(anyaGhost);
  interactables.push({
    id: 'anya_memory',
    kind: 'anya_memory',
    x: 9.2,
    y: 1.1,
    z: -7.2,
    radius: 3.4,
    label: 'Replay Dr. Anya’s Memory',
    sublabel: 'Echo Memory [2] · Recover Sector 07 code',
    requiresEcho: 'memory',
  });

  // Lab supply crates clustered cleanly against walls in West Medical Alcove
  addSolidBox(1.3, 0.95, 1.3, -12.6, 0, -4.8, crateMat);
  addSolidBox(1.1, 0.85, 1.1, -12.6, 0, -3.4, crateMat);
  addSolidBox(1.4, 1.1, 0.8, -12.8, 0, 1.8, darkSteelMat);

  // Hidden Fracture Rift #1 in West Lab Alcove (visible in Fracture mode [4])
  const fracGeo = new THREE.OctahedronGeometry(0.42, 0);
  const fracMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.8,
    wireframe: true,
  });
  const labFracture = new THREE.Mesh(fracGeo, fracMat);
  labFracture.position.set(-10.5, 1.4, -7.4);
  labFracture.visible = false;
  root.add(labFracture);
  fractureMeshes.push(labFracture);
  interactables.push({
    id: 'fracture_lab',
    kind: 'fracture_rift',
    x: -10.5,
    y: 1.4,
    z: -7.4,
    radius: 3.2,
    label: 'Inspect Reality Fracture',
    sublabel: 'Echo Fracture [4] · Hidden Archive Shard',
    requiresEcho: 'fracture',
    mesh: labFracture,
  });

  // Glowing Echo Trace Footprints leading from Blast Door -> Observation Bay -> Relay
  const traceFootprints = new THREE.Group();
  const fpMat = new THREE.MeshBasicMaterial({
    map: textures.footprintMap,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const fpGeo = new THREE.PlaneGeometry(0.45, 0.72);
  const footprintWaypoints: Array<[number, number]> = [
    [0.0, -16.8],
    [0.6, -15.0],
    [1.5, -13.2],
    [2.7, -11.5],
    [4.1, -9.8],
    [5.6, -8.5],
    [7.2, -7.8],
    [8.7, -7.3],
    [9.8, -6.3],
    [10.8, -5.2],
  ];
  footprintWaypoints.forEach(([fx, fz], idx) => {
    const next = footprintWaypoints[Math.min(idx + 1, footprintWaypoints.length - 1)];
    const ang = Math.atan2(next[0] - fx, next[1] - fz);
    const sideOffset = idx % 2 === 0 ? -0.18 : 0.18;
    const fp = new THREE.Mesh(fpGeo, fpMat);
    fp.rotation.x = -Math.PI / 2;
    fp.rotation.z = -ang;
    fp.position.set(fx + Math.cos(ang) * sideOffset, 0.03, fz - Math.sin(ang) * sideOffset);
    traceFootprints.add(fp);
  });
  traceFootprints.visible = false;
  root.add(traceFootprints);

  // Heavy Split Armored Blast Door (z = -19.8, slides apart horizontally when unlocked)
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.steelDoorMap,
    roughness: 0.42,
    metalness: 0.72,
  });
  const blastDoorLeft = new THREE.Mesh(new THREE.BoxGeometry(2.45, 3.85, 0.55), doorMat);
  blastDoorLeft.position.set(-1.22, 1.925, -19.8);
  blastDoorLeft.castShadow = true;
  blastDoorLeft.receiveShadow = true;
  root.add(blastDoorLeft);

  const blastDoorRight = new THREE.Mesh(new THREE.BoxGeometry(2.45, 3.85, 0.55), doorMat);
  blastDoorRight.position.set(1.22, 1.925, -19.8);
  blastDoorRight.castShadow = true;
  blastDoorRight.receiveShadow = true;
  root.add(blastDoorRight);

  const blastDoorCollider: Aabb2D = {
    id: 'blast_door',
    minX: -2.6,
    maxX: 2.6,
    minZ: -20.3,
    maxZ: -19.3,
    active: true,
  };
  colliders.push(blastDoorCollider);
  cameraWallMeshes.push(blastDoorLeft, blastDoorRight);

  // Keypad Terminal mounted flush on right jamb
  const keypadBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.7, 0.25),
    new THREE.MeshStandardMaterial({
      color: 0x1c242c,
      emissive: 0xe09f3e,
      emissiveIntensity: 0.45,
      roughness: 0.35,
      metalness: 0.75,
    }),
  );
  keypadBox.position.set(2.95, 1.45, -19.22);
  root.add(keypadBox);
  interactables.push({
    id: 'blast_keypad',
    kind: 'blast_keypad',
    x: 2.4,
    y: 1.4,
    z: -18.5,
    radius: 3.3,
    label: 'Access Blast Door Keypad',
    sublabel: 'Requires Auxiliary Power & 4-digit clearance code',
  });

  // =========================================================================
  // BREACH RAMP CORRIDOR (z = -20 to -28, rises 0 -> 1.8m smoothly)
  // =========================================================================
  const rampGeo = new THREE.PlaneGeometry(5.6, 8.6);
  const rampMesh = new THREE.Mesh(rampGeo, labFloorMat);
  rampMesh.rotation.x = -Math.PI / 2 + Math.atan2(1.8, 8);
  rampMesh.position.set(0, 0.9, -24);
  rampMesh.receiveShadow = true;
  root.add(rampMesh);

  // Concrete tunnel retaining walls along breach ramp
  addSolidBox(0.9, 5.4, 8.4, -3.15, 0, -24, concreteRuinMat);
  addSolidBox(0.9, 5.4, 8.4, 3.15, 0, -24, concreteRuinMat);

  // =========================================================================
  // ZONE 2: THE FORGOTTEN CITY (Extended Open-Air Terrain + Natural Perimeter)
  // Positioned strictly at z <= -27 so outdoor terrain never clips inside the lab.
  // =========================================================================
  const terrainWidth = 220;
  const terrainDepth = 180;
  const terrainGeo = new THREE.PlaneGeometry(terrainWidth, terrainDepth, 64, 60);
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    // Plane local Z in [-90, +90] shifted by -117 => world Z in [-207, -27]
    const vz = posAttr.getZ(i) - 117;
    posAttr.setZ(i, vz);
    posAttr.setY(i, groundHeightAt(vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const cityTerrainMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.cityGroundMap,
    bumpMap: textures.cityGroundBump,
    bumpScale: 0.08,
    roughness: 0.92,
    metalness: 0.04,
  });
  const cityTerrain = new THREE.Mesh(terrainGeo, cityTerrainMat);
  cityTerrain.receiveShadow = true;
  root.add(cityTerrain);

  // Cracked Roadway Leading from Facility Breach Straight Toward Broadcast Spire
  const roadStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(7.6, 46),
    new THREE.MeshStandardMaterial({
      color: 0x2c3034,
      roughness: 0.9,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  roadStrip.rotation.x = -Math.PI / 2;
  roadStrip.position.set(0, 1.9, -51);
  roadStrip.receiveShadow = true;
  root.add(roadStrip);

  // Ruined Concrete Facility Entrance Bunker Cap (frames the underground exit naturally)
  addSolidBox(6.8, 3.2, 6.0, -7.2, 1.5, -26.5, concreteRuinMat);
  addSolidBox(6.8, 3.2, 6.0, 7.2, 1.5, -26.5, concreteRuinMat);
  const entranceOverhang = new THREE.Mesh(new THREE.BoxGeometry(11, 1.1, 4.4), concreteRuinMat);
  entranceOverhang.position.set(0, 5.3, -25.2);
  entranceOverhang.castShadow = true;
  root.add(entranceOverhang);

  // Iconic 28m Tall Broadcast Spire & Overgrown Monolith Tower (x = 0, z = -80)
  const spire = createBroadcastSpireModel();
  const spireY = groundHeightAt(0, -80);
  spire.group.position.set(0, spireY, -80);
  root.add(spire.group);
  // Split Spire podium colliders leaving the central Act 2 Vault Archway passable once unlocked
  colliders.push({ minX: -4.9, maxX: -2.05, minZ: -84.2, maxZ: -75.6, active: true });
  colliders.push({ minX: 2.05, maxX: 4.9, minZ: -84.2, maxZ: -75.6, active: true });
  cameraWallMeshes.push(spire.group);

  // Act 2 Sliding Vault Gate Doors sealing the Broadcast Spire archway until Radio is activated
  const vaultGateLeft = new THREE.Mesh(new THREE.BoxGeometry(2.15, 4.6, 0.55), doorMat);
  vaultGateLeft.position.set(-1.05, spireY + 2.3, -80.4);
  vaultGateLeft.castShadow = true;
  root.add(vaultGateLeft);

  const vaultGateRight = new THREE.Mesh(new THREE.BoxGeometry(2.15, 4.6, 0.55), doorMat);
  vaultGateRight.position.set(1.05, spireY + 2.3, -80.4);
  vaultGateRight.castShadow = true;
  root.add(vaultGateRight);

  const vaultGateCollider: Aabb2D = {
    id: 'vault_gate',
    minX: -2.2,
    maxX: 2.2,
    minZ: -81.1,
    maxZ: -79.7,
    active: true,
  };
  colliders.push(vaultGateCollider);

  // Radio Transmitter Console interactable beside right Spire pier
  interactables.push({
    id: 'radio_console',
    kind: 'radio_console',
    x: 3.2,
    y: spireY + 1.2,
    z: -74.6,
    radius: 3.6,
    label: 'Activate Broadcast Radio Transmitter',
    sublabel: 'Unlock the Act 2 Echo Core Vault behind the Spire',
  });

  // The Architect standing atop the Broadcast Spire ledge (revealed at Prototype 001 climax!)
  const architectGhost = createEchoGhostModel('architect');
  const architectWorldPos = new THREE.Vector3(
    spire.architectAnchor.x,
    spireY + spire.architectAnchor.y,
    -80 + spire.architectAnchor.z,
  );
  architectGhost.position.copy(architectWorldPos);
  architectGhost.visible = false;
  root.add(architectGhost);

  // Ruined Apartment Block (West side, where Eve appears in Memory mode!)
  const aptY = groundHeightAt(-17, -45);
  addSolidBox(9.0, 9.5, 11.0, -17.5, aptY, -45, concreteRuinMat);
  // Dark window bays on east facade facing plaza
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x131920, roughness: 0.25, metalness: 0.4 });
  for (let wy = 3.2; wy <= 7.2; wy += 3.2) {
    for (const wz of [-48.2, -45, -41.8]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.8, 1.6), windowMat);
      win.position.set(-12.95, aptY + wy, wz);
      root.add(win);
    }
  }
  // Eve's Memory Echo on the apartment stoop / window bay
  const eveGhost = createEchoGhostModel('eve');
  eveGhost.position.set(-11.8, groundHeightAt(-11.8, -42.2), -42.2);
  eveGhost.rotation.y = Math.PI / 2.2;
  eveGhost.visible = false;
  root.add(eveGhost);
  interactables.push({
    id: 'eve_memory',
    kind: 'eve_memory',
    x: -11.8,
    y: groundHeightAt(-11.8, -42.2) + 1.0,
    z: -42.2,
    radius: 3.8,
    label: 'Focus on the Child’s Echo (Eve)',
    sublabel: 'Echo Memory [2] · "You promised you would come back."',
    requiresEcho: 'memory',
  });

  // Ruined East Transit Arcade & Crumbling Overpass Columns
  const eastY = groundHeightAt(17.5, -49);
  addSolidBox(8.5, 6.8, 13.0, 18.0, eastY, -49, concreteRuinMat);
  addSolidBox(7.2, 5.2, 7.6, 17.5, groundHeightAt(17.5, -67), -67, concreteRuinMat);
  addSolidBox(7.5, 4.6, 7.2, -18.5, groundHeightAt(-18.5, -66), -66, concreteRuinMat);

  // Broken Overpass Arch Beams framing the city plaza
  for (const [cx, cz] of [
    [-8.5, -59],
    [8.8, -59],
    [-9.5, -72],
    [9.5, -72],
  ]) {
    addSolidBox(1.5, 5.4, 1.5, cx, groundHeightAt(cx, cz), cz, concreteRuinMat);
  }

  // =========================================================================
  // ELEVATED HIGH-GROUND BALCONIES, CLIMBABLE LADDERS & CAUSE-EFFECT SKYBRIDGE
  // =========================================================================
  const balconyMat = new THREE.MeshStandardMaterial({ color: 0x323b44, roughness: 0.72, metalness: 0.45 });
  // West Apartment Balcony Deck (walkable at y = 5.4m, x in [-14.2, -10.0], z in [-50.8, -39.2])
  const westBalcony = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.32, 11.6), balconyMat);
  westBalcony.position.set(-12.1, 5.24, -45.0);
  westBalcony.castShadow = true;
  westBalcony.receiveShadow = true;
  root.add(westBalcony);

  // East Overpass High-Ground Platform (walkable at y = 5.4m, x in [10.0, 14.4], z in [-57.8, -46.0])
  const eastBalcony = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 11.8), balconyMat);
  eastBalcony.position.set(12.2, 5.24, -51.9);
  eastBalcony.castShadow = true;
  eastBalcony.receiveShadow = true;
  root.add(eastBalcony);

  // Climbable Steel Ladder #1 (West Apartment Balcony)
  const westLadderBaseY = groundHeightAt(-10.0, -46.8);
  const westLadder = createLadderModel(5.4 - westLadderBaseY + 0.15);
  westLadder.position.set(-10.0, westLadderBaseY, -46.8);
  westLadder.rotation.y = Math.PI / 2;
  root.add(westLadder);
  interactables.push({
    id: 'ladder_west_balcony',
    kind: 'climb_ladder',
    x: -9.8,
    y: westLadderBaseY + 1.4,
    z: -46.8,
    radius: 3.0,
    label: 'Climb West Balcony Ladder',
    sublabel: 'Ascend / Descend high ground (5.4m)',
    climbTopPos: { x: -11.6, y: 5.4, z: -46.8 },
    climbBottomPos: { x: -8.6, y: westLadderBaseY, z: -46.8 },
  });

  // Climbable Steel Ladder #2 (East Overpass Platform)
  const eastLadderBaseY = groundHeightAt(10.0, -54.8);
  const eastLadder = createLadderModel(5.4 - eastLadderBaseY + 0.15);
  eastLadder.position.set(10.0, eastLadderBaseY, -54.8);
  eastLadder.rotation.y = -Math.PI / 2;
  root.add(eastLadder);
  interactables.push({
    id: 'ladder_east_overpass',
    kind: 'climb_ladder',
    x: 9.8,
    y: eastLadderBaseY + 1.4,
    z: -54.8,
    radius: 3.0,
    label: 'Climb East Overpass Ladder',
    sublabel: 'Ascend / Descend high ground (5.4m)',
    climbTopPos: { x: 11.6, y: 5.4, z: -54.8 },
    climbBottomPos: { x: 8.6, y: eastLadderBaseY, z: -54.8 },
  });

  // Reconstructed Echo Skybridge (spans West Balcony <-> East Overpass when Memory Choice = bridge_restored)
  const echoSkybridge = createEchoSkybridgeModel();
  echoSkybridge.position.set(0, 5.4, -48.5);
  echoSkybridge.visible = false;
  root.add(echoSkybridge);

  // Cause & Effect Playable Memory Alteration Anchor in Forgotten City Plaza
  const anchorY = groundHeightAt(-4.6, -54.2);
  const anchorGroup = new THREE.Group();
  anchorGroup.position.set(-4.6, anchorY, -54.2);
  const anchorPlinth = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 1.05, 14), darkSteelMat);
  anchorPlinth.position.y = 0.525;
  anchorGroup.add(anchorPlinth);
  const memoryAnchorRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.04, 10, 28),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.7,
      roughness: 0.18,
    }),
  );
  memoryAnchorRing.position.y = 1.65;
  anchorGroup.add(memoryAnchorRing);
  root.add(anchorGroup);
  interactables.push({
    id: 'memory_bridge_anchor',
    kind: 'memory_bridge_anchor',
    x: -4.6,
    y: anchorY + 1.4,
    z: -54.2,
    radius: 3.4,
    label: 'Alter Plaza Memory Anchor',
    sublabel: 'Cause & Effect · Rebuild Skybridge OR Suppress Anomalies',
  });

  // =========================================================================
  // ACT 2: THE ECHO CORE VAULT (z = -84 to -115, beneath & north of the Spire)
  // =========================================================================
  // Descending Vault Ramp Floor (z = -84 to -92, y = 1.8 -> 0)
  const vaultRamp = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 8.6), labFloorMat);
  vaultRamp.rotation.x = -Math.PI / 2 - Math.atan2(1.8, 8);
  vaultRamp.position.set(0, 0.9, -88);
  vaultRamp.receiveShadow = true;
  root.add(vaultRamp);

  // Tunnel walls & ceiling along Vault descent
  addSolidBox(0.9, 6.2, 8.6, -3.15, 0, -88, darkSteelMat);
  addSolidBox(0.9, 6.2, 8.6, 3.15, 0, -88, darkSteelMat);
  const vaultTunnelCeil = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 9.0), ceilingMat);
  vaultTunnelCeil.position.set(0, 6.1, -88);
  root.add(vaultTunnelCeil);

  // Grand Echo Core Vault Chamber (x in [-11, 11], z in [-115, -92], y = 0)
  const vaultFloor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), labFloorMat);
  vaultFloor.rotation.x = -Math.PI / 2;
  vaultFloor.position.set(0, 0, -104);
  vaultFloor.receiveShadow = true;
  root.add(vaultFloor);

  const vaultCeil = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), ceilingMat);
  vaultCeil.rotation.x = Math.PI / 2;
  vaultCeil.position.set(0, 7.6, -104);
  root.add(vaultCeil);

  addSolidBox(24, 7.8, 0.8, 0, 0, -115.6, darkSteelMat, 'vault_north_wall', false);
  addSolidBox(0.8, 7.8, 24, -11.4, 0, -104, darkSteelMat, 'vault_west_wall', false);
  addSolidBox(0.8, 7.8, 24, 11.4, 0, -104, darkSteelMat, 'vault_east_wall', false);
  addSolidBox(8.6, 7.8, 0.8, -7.2, 0, -92.2, darkSteelMat, 'vault_south_left', false);
  addSolidBox(8.6, 7.8, 0.8, 7.2, 0, -92.2, darkSteelMat, 'vault_south_right', false);

  const vaultLight = new THREE.PointLight(0x5eead4, 14.0, 30, 1.5);
  vaultLight.position.set(0, 5.2, -105.5);
  scene.add(vaultLight);

  // Zero-Point Consciousness Lattice Core Centerpiece
  const zeroCore = createZeroPointCoreModel();
  zeroCore.group.position.set(0, 0, -106.5);
  root.add(zeroCore.group);
  colliders.push({ minX: -3.2, maxX: 3.2, minZ: -109.7, maxZ: -103.3, active: true });

  // Eve & The Architect flanking the Zero-Point Core inside Act 2 Vault
  const vaultEve = createEchoGhostModel('eve');
  vaultEve.position.set(-4.4, 0, -103.2);
  vaultEve.rotation.y = Math.PI / 5;
  root.add(vaultEve);

  const vaultArchitect = createEchoGhostModel('architect');
  vaultArchitect.position.set(4.4, 0, -103.2);
  vaultArchitect.rotation.y = -Math.PI / 5;
  root.add(vaultArchitect);

  // Core Finale Console Pedestal in front of Zero-Point Core
  const coreConsole = createRelayConsoleModel();
  coreConsole.group.position.set(0, 0, -101.6);
  coreConsole.group.rotation.y = Math.PI;
  (coreConsole.statusLamp.material as THREE.MeshStandardMaterial).color.setHex(0x5eead4);
  (coreConsole.statusLamp.material as THREE.MeshStandardMaterial).emissive.setHex(0x22d3ee);
  root.add(coreConsole.group);
  interactables.push({
    id: 'vault_core_console',
    kind: 'vault_core_console',
    x: 0,
    y: 1.3,
    z: -101.2,
    radius: 3.6,
    label: 'Interface with Zero-Point Core',
    sublabel: 'Act 2 Finale · Choose the Fate of Humanity (3 Endings)',
  });

  // Abandoned 2189 Utility Rover parked askew near the breach entrance
  const rover = createRuinedVehicleModel();
  const roverY = groundHeightAt(-6.2, -35.5);
  rover.position.set(-6.2, roverY, -35.5);
  rover.rotation.y = 0.42;
  root.add(rover);
  colliders.push({ minX: -7.8, maxX: -4.6, minZ: -37.8, maxZ: -33.2, active: true });

  // Marcus's Survivor Camp (West Courtyard beside the ruined apartments)
  const marcusPos = { x: -9.8, z: -49.5 };
  const marcusY = groundHeightAt(marcusPos.x, marcusPos.z);
  const marcusCamp = createMarcusCampModel(textures.contactShadowMap);
  marcusCamp.group.position.set(marcusPos.x, marcusY, marcusPos.z);
  marcusCamp.group.rotation.y = Math.PI / 3;
  root.add(marcusCamp.group);
  colliders.push({
    minX: marcusPos.x - 0.7,
    maxX: marcusPos.x + 1.6,
    minZ: marcusPos.z - 0.8,
    maxZ: marcusPos.z + 1.1,
    active: true,
  });
  interactables.push({
    id: 'marcus_npc',
    kind: 'marcus_npc',
    x: marcusPos.x,
    y: marcusY + 1.2,
    z: marcusPos.z,
    radius: 3.5,
    label: 'Speak with Marcus',
    sublabel: 'Survivor Camp · Branching Dialogue & Intel',
  });

  // City Fracture Rift #2 near West Overpass
  const cityFracture = new THREE.Mesh(fracGeo, fracMat);
  const cfY = groundHeightAt(-12.5, -63.5);
  cityFracture.position.set(-12.5, cfY + 1.4, -63.5);
  cityFracture.visible = false;
  root.add(cityFracture);
  fractureMeshes.push(cityFracture);
  interactables.push({
    id: 'fracture_city',
    kind: 'fracture_rift',
    x: -12.5,
    y: cfY + 1.4,
    z: -63.5,
    radius: 3.4,
    label: 'Inspect City Reality Fracture',
    sublabel: 'Echo Fracture [4] · Unstable Archive Seam',
    requiresEcho: 'fracture',
    mesh: cityFracture,
  });

  // =========================================================================
  // NATURAL OUTDOOR PERIMETER: INSTANCED TREE GROVES & ROCK OUTCROPS
  // =========================================================================
  const treeCount = 108;
  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 3.8, 7);
  trunkGeo.translate(0, 1.9, 0);
  const crownGeo = new THREE.ConeGeometry(2.1, 6.4, 7);
  crownGeo.translate(0, 5.8, 0);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3f3329, roughness: 0.92, metalness: 0.02 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0x354d38, roughness: 0.88, metalness: 0.02 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crownInst = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  trunkInst.castShadow = false;
  crownInst.castShadow = !isSoftwareGl;
  crownInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tintColor = new THREE.Color();
  let tIdx = 0;
  // Deterministic ring of dense woodland & reclaimed city trees
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * Math.PI * 2 + (i % 3) * 0.13;
    const isInner = i < 20;
    const dist = isInner ? 21 + ((i * 7) % 13) : 34 + ((i * 11) % 34);
    const tx = Math.cos(angle) * dist;
    const tz = -58 + Math.sin(angle) * dist;
    // Keep facility breach, central street, and Act 2 Vault chamber completely clear
    if (tz > -31 && Math.abs(tx) < 16) continue;
    if (Math.abs(tx) < 7 && tz > -84 && tz < -26) continue;
    if (Math.abs(tx) < 14 && tz <= -82 && tz >= -118) continue;

    const ty = groundHeightAt(tx, tz);
    const scale = 0.82 + ((i * 37) % 35) / 100;
    dummy.position.set(tx, ty - 0.1, tz);
    dummy.rotation.set(0, (i * 1.7) % (Math.PI * 2), 0);
    dummy.scale.set(scale, scale * (0.9 + ((i * 19) % 25) / 100), scale);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx, dummy.matrix);
    crownInst.setMatrixAt(tIdx, dummy.matrix);

    const gShift = ((i * 29) % 20) / 255;
    tintColor.setRGB(0.2 + gShift * 0.6, 0.31 + gShift, 0.21 + gShift * 0.4);
    crownInst.setColorAt(tIdx, tintColor);
    tIdx++;
  }
  trunkInst.count = tIdx;
  crownInst.count = tIdx;
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  crownInst.computeBoundingSphere();
  root.add(trunkInst, crownInst);

  // Instanced rocky cliff boulders framing the natural outdoor valley rim (strictly z <= -30)
  const rockCount = 48;
  const rockGeo = new THREE.DodecahedronGeometry(2.2, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x4b4f52, roughness: 0.92, metalness: 0.06 });
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rockInst.receiveShadow = true;
  let rIdx = 0;
  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2;
    const r = 38 + ((i * 13) % 16);
    const rx = Math.cos(a) * r;
    const rz = -62 + Math.sin(a) * r;
    if (rz > -31) continue;
    if (Math.abs(rx) < 15 && rz <= -82 && rz >= -118) continue;
    const ry = groundHeightAt(rx, rz);
    const s = 0.75 + ((i * 23) % 70) / 100;
    dummy.position.set(rx, ry + 0.5 * s, rz);
    dummy.rotation.set(i * 0.4, i * 1.1, i * 0.3);
    dummy.scale.set(s * 1.4, s * 0.9, s * 1.2);
    dummy.updateMatrix();
    rockInst.setMatrixAt(rIdx++, dummy.matrix);
  }
  rockInst.count = rIdx;
  rockInst.instanceMatrix.needsUpdate = true;
  rockInst.computeBoundingSphere();
  root.add(rockInst);

  // =========================================================================
  // SURVIVAL & CRAFTING PICKUPS (Matched hue & silhouette to HUD/Bag icons)
  // =========================================================================
  const pickupSpecs: Array<{
    id: string;
    itemId: ItemId;
    qty: number;
    x: number;
    y?: number;
    z: number;
    color: number;
    label: string;
  }> = [
    { id: 'pk_lab_cloth', itemId: 'cloth', qty: 1, x: -9.8, z: -2.5, color: 0xdbe5ef, label: 'Sterile Cloth' },
    { id: 'pk_lab_scrap', itemId: 'metal_scrap', qty: 2, x: -11.0, z: -5.2, color: 0x9aa6b2, label: 'Alloy Scrap (x2)' },
    { id: 'pk_lab_crystal', itemId: 'energy_crystal', qty: 1, x: 10.6, z: -1.4, color: 0x5eead4, label: 'Resonance Crystal' },
    { id: 'pk_lab_herb', itemId: 'medicinal_plant', qty: 1, x: -8.6, z: 3.4, color: 0x65a30d, label: 'Wild Yarrow' },
    { id: 'pk_city_herb', itemId: 'medicinal_plant', qty: 1, x: 5.5, z: -34.5, color: 0x65a30d, label: 'Wild Yarrow' },
    { id: 'pk_city_scrap', itemId: 'metal_scrap', qty: 2, x: -4.2, z: -38.8, color: 0x9aa6b2, label: 'Alloy Scrap (x2)' },
    { id: 'pk_city_cloth', itemId: 'cloth', qty: 1, x: -7.5, z: -46.2, color: 0xdbe5ef, label: 'Sterile Cloth' },
    { id: 'pk_city_crystal', itemId: 'energy_crystal', qty: 1, x: 11.4, z: -45.5, color: 0x5eead4, label: 'Resonance Crystal' },
    { id: 'pk_city_ammo', itemId: 'pistol_ammo', qty: 1, x: 8.2, z: -64.0, color: 0xe09f3e, label: 'Pulse Cells (+6)' },
    { id: 'pk_city_ration', itemId: 'ration', qty: 1, x: -6.4, z: -68.5, color: 0xd97706, label: 'Field Ration' },
    // High-ground hidden rooftop cache on West Apartment Balcony (y = 5.4m)
    { id: 'pk_rooftop_crystal', itemId: 'energy_crystal', qty: 2, x: -12.2, y: 5.4, z: -41.5, color: 0x5eead4, label: 'Rooftop Resonance Crystal (x2)' },
    { id: 'pk_rooftop_scrap', itemId: 'metal_scrap', qty: 2, x: -12.2, y: 5.4, z: -43.6, color: 0x9aa6b2, label: 'Rooftop Alloy Scrap (x2)' },
  ];

  const pickupGeo = new THREE.OctahedronGeometry(0.24, 0);
  const pedestalRingGeo = new THREE.RingGeometry(0.26, 0.36, 16);
  for (const spec of pickupSpecs) {
    const py = spec.y ?? groundHeightAt(spec.x, spec.z);
    const holder = new THREE.Group();
    holder.position.set(spec.x, py, spec.z);

    const gem = new THREE.Mesh(
      pickupGeo,
      new THREE.MeshStandardMaterial({
        color: spec.color,
        emissive: spec.color,
        emissiveIntensity: 0.75,
        roughness: 0.28,
        metalness: 0.45,
      }),
    );
    gem.position.y = 0.48;
    holder.add(gem);

    const baseRing = new THREE.Mesh(
      pedestalRingGeo,
      new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.04;
    holder.add(baseRing);

    root.add(holder);
    interactables.push({
      id: spec.id,
      kind: 'pickup',
      x: spec.x,
      y: py + 0.5,
      z: spec.z,
      radius: 2.5,
      label: `Collect ${spec.label}`,
      itemId: spec.itemId,
      qty: spec.qty,
      mesh: holder,
      collected: false,
    });
  }

  // =========================================================================
  // ARMORY & TACTICAL WEAPON CACHES (Plasma Blade + Sector Arc Rifle)
  // =========================================================================
  const weaponCacheSpecs: Array<{
    id: string;
    weaponId: WeaponId;
    bonusAmmo: number;
    x: number;
    z: number;
    rotY: number;
    accentHex: number;
    label: string;
    sublabel: string;
  }> = [
    {
      id: 'cache_plasma_blade',
      weaponId: 'plasma_blade',
      bonusAmmo: 4,
      x: -11.4,
      z: -11.4,
      rotY: Math.PI / 2,
      accentHex: 0x5eead4,
      label: 'Open Sector 07 Armory Locker',
      sublabel: 'Unlock Echo Plasma Blade + 4 Pulse Cells',
    },
    {
      id: 'cache_arc_rifle',
      weaponId: 'arc_rifle',
      bonusAmmo: 6,
      x: 11.4,
      z: -51.5,
      rotY: -Math.PI / 2,
      accentHex: 0x38bdf8,
      label: 'Open Military Tactical Crate',
      sublabel: 'Unlock Sector Arc Rifle + 6 Pulse Cells',
    },
  ];

  for (const cache of weaponCacheSpecs) {
    const cy = groundHeightAt(cache.x, cache.z);
    const cacheMesh = createWeaponCacheModel(cache.accentHex);
    cacheMesh.position.set(cache.x, cy, cache.z);
    cacheMesh.rotation.y = cache.rotY;
    root.add(cacheMesh);
    colliders.push({
      minX: cache.x - 0.65,
      maxX: cache.x + 0.65,
      minZ: cache.z - 0.65,
      maxZ: cache.z + 0.65,
      active: true,
    });
    interactables.push({
      id: cache.id,
      kind: 'weapon_cache',
      x: cache.x,
      y: cy + 0.7,
      z: cache.z,
      radius: 3.1,
      label: cache.label,
      sublabel: cache.sublabel,
      weaponId: cache.weaponId,
      bonusAmmo: cache.bonusAmmo,
      mesh: cacheMesh,
      collected: false,
    });
  }

  // =========================================================================
  // 5 DISCOVERABLE STORY / AUDIO LOG TERMINALS (Lab, City & Act 2 Vault)
  // =========================================================================
  const storyLogCoords: Array<{ logId: string; x: number; z: number; rotY: number }> = [
    { logId: 'log_01_awakening', x: -8.8, z: 6.2, rotY: Math.PI / 4 },
    { logId: 'log_02_silence', x: 11.2, z: 2.2, rotY: -Math.PI / 3 },
    { logId: 'log_03_marcus', x: -6.8, z: -48.2, rotY: Math.PI / 5 },
    { logId: 'log_04_architect', x: 5.8, z: -72.0, rotY: -Math.PI / 4 },
    { logId: 'log_05_vault', x: -5.8, z: -97.0, rotY: Math.PI / 3 },
  ];

  for (const spec of storyLogCoords) {
    const logDef = STORY_LOGS.find((l) => l.id === spec.logId);
    if (!logDef) continue;
    const ly = groundHeightAt(spec.x, spec.z);
    const prop = createStoryLogProp();
    prop.position.set(spec.x, ly, spec.z);
    prop.rotation.y = spec.rotY;
    root.add(prop);
    interactables.push({
      id: `term_${spec.logId}`,
      kind: 'story_log',
      x: spec.x,
      y: ly + 1.0,
      z: spec.z,
      radius: 2.9,
      label: `Read Story Log: ${logDef.title}`,
      sublabel: `${logDef.author} · Saved to Journal [H]`,
      logId: spec.logId,
      mesh: prop,
      collected: false,
    });
  }

  // =========================================================================
  // 3 HOSTILE CREATURES + SPIRE GUARDIAN MINI-BOSS IN THE FORGOTTEN CITY
  // =========================================================================
  const enemySpawns: Array<{ id: string; kind: EnemyKind; x: number; z: number; hp: number }> = [
    { id: 'enemy_stalker_1', kind: 'stalker', x: 10.5, z: -57.0, hp: 70 },
    { id: 'enemy_watcher_1', kind: 'watcher', x: -6.5, z: -62.0, hp: 55 },
    { id: 'enemy_hollow_1', kind: 'hollow', x: -12.5, z: -69.5, hp: 60 },
    { id: 'enemy_guardian_1', kind: 'guardian', x: 0, z: -68.8, hp: 220 },
  ];

  const enemies: WorldEnemy[] = enemySpawns.map((es, idx) => {
    const built = createEnemyModel(es.kind, textures.contactShadowMap);
    const ey = groundHeightAt(es.x, es.z);
    built.root.position.set(es.x, ey, es.z);
    root.add(built.root);
    return {
      id: es.id,
      kind: es.kind,
      root: built.root,
      hitFlashMeshes: built.hitFlashMeshes,
      telegraphMat: built.telegraphMat,
      extraAnimPart: built.extraAnimPart,
      bossShieldMesh: built.bossShieldMesh,
      shielded: es.kind === 'guardian',
      shieldTimer: 0,
      stunTimer: 0,
      x: es.x,
      y: ey,
      z: es.z,
      homeX: es.x,
      homeZ: es.z,
      patrolAngle: idx * 2.1,
      yaw: 0,
      hp: es.hp,
      maxHp: es.hp,
      state: 'patrol',
      stateTimer: 0,
      hitFlashTimer: 0,
      koProgress: 0,
      flankSign: idx % 2 === 0 ? 1 : -1,
    };
  });

  // =========================================================================
  // AMBIENT FLOATING DUST / ECHO SPORES (Single Points Draw Call)
  // =========================================================================
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const inLab = i < 110;
    dustPos[i * 3] = inLab ? (Math.random() - 0.5) * 26 : (Math.random() - 0.5) * 68;
    dustPos[i * 3 + 1] = inLab ? 0.5 + Math.random() * 4.5 : 2.2 + Math.random() * 14;
    dustPos[i * 3 + 2] = inLab ? -18 + Math.random() * 32 : -108 + Math.random() * 80;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xaad4e6,
    size: 0.09,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  root.add(dustPoints);

  // =========================================================================
  // DYNAMIC WEATHER INSTANCED RAIN STREAKS (180 Pooled Drops, 1 Draw Call)
  // =========================================================================
  const rainCount = 180;
  const rainGeo = new THREE.BoxGeometry(0.022, 1.35, 0.022);
  const rainMat = new THREE.MeshBasicMaterial({
    color: 0xa5d8f3,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const rainInst = new THREE.InstancedMesh(rainGeo, rainMat, rainCount);
  const rainOffsets = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainOffsets[i * 3] = (Math.random() - 0.5) * 34;
    rainOffsets[i * 3 + 1] = Math.random() * 18;
    rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 34;
  }
  rainInst.visible = false;
  rainInst.frustumCulled = false;
  root.add(rainInst);

  return {
    root,
    colliders,
    cameraWallMeshes,
    interactables,
    enemies,
    echoPedestalRing: pedestal.ring,
    echoPedestalDevice: pedestal.deviceMesh,
    relayStatusLamp: relay.statusLamp,
    relayLever: relay.lever,
    blastDoorLeft,
    blastDoorRight,
    blastDoorCollider,
    vaultGateLeft,
    vaultGateRight,
    vaultGateCollider,
    echoSkybridge,
    memoryAnchorRing,
    zeroPointOuterRing: zeroCore.outerRing,
    zeroPointInnerRing: zeroCore.innerRing,
    zeroPointCrystal: zeroCore.crystal,
    traceFootprints,
    anyaGhost,
    eveGhost,
    architectGhost,
    fractureMeshes,
    marcusFlame: marcusCamp.flameMesh,
    marcusLight: marcusCamp.emberLight,
    marcusTorso: marcusCamp.marcusTorso,
    spireBeacon: spire.beaconMesh,
    architectWorldPos,
    labCeilingLight,
    cityKeyLight,
    hemiLight,
    vaultLight,
    skyDome,
    volumetricCones,
    dustPoints,
    rainInst,
    rainOffsets,
    dispose: () => {
      scene.remove(root);
      scene.remove(
        hemiLight,
        cityKeyLight,
        cityKeyLight.target,
        labCeilingLight,
        labEchoLight,
        labObsLight,
        labDoorLight,
        vaultLight,
      );
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material.dispose();
        }
      });
      dustGeo.dispose();
      dustMat.dispose();
    },
  };
}
