import * as THREE from 'three';
import type { EnemyKind, WeaponId } from './types';

export interface HumanoidJointRig {
  root: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headGroup: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  leftAnkle: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  rightAnkle: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  echoGauntlet: THREE.Group;
  echoGauntletCore: THREE.Mesh;
  weapons: Record<WeaponId, THREE.Group>;
  slashArcMesh: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
}

export interface EnemyAnimRig {
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  legPivots: THREE.Group[];
  armPivots: THREE.Group[];
  baseBodyY: number;
}

/**
 * Anatomically proportioned, articulated humanoid figure (Subject 07)
 * Built with smooth capsules, tapered limbs, knee/elbow/spine/neck joints,
 * sculpted facial features, expedition jacket, utility belt, and 4 detailed weapons.
 */
export function createExplorerModel(
  contactShadowMap: THREE.Texture,
  detailMaps?: { armorBump?: THREE.Texture; fabricBump?: THREE.Texture },
): HumanoidJointRig {
  const root = new THREE.Group();

  // Contact shadow disc grounded at y = 0.02
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 22),
    new THREE.MeshBasicMaterial({
      map: contactShadowMap,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Calibrated Physical PBR materials with woven fabric sheen, leather grain & brushed metal clearcoat
  const jacketMat = new THREE.MeshPhysicalMaterial({
    color: 0x2b3845,
    roughness: 0.78,
    metalness: 0.06,
    sheen: 0.45,
    sheenRoughness: 0.72,
    sheenColor: new THREE.Color(0x6b8299),
    bumpMap: detailMaps?.fabricBump ?? null,
    bumpScale: 0.018,
  });
  const vestMat = new THREE.MeshPhysicalMaterial({
    color: 0x1d252e,
    roughness: 0.56,
    metalness: 0.28,
    clearcoat: 0.18,
    bumpMap: detailMaps?.fabricBump ?? null,
    bumpScale: 0.015,
  });
  const trousersMat = new THREE.MeshPhysicalMaterial({
    color: 0x1f252e,
    roughness: 0.84,
    metalness: 0.04,
    sheen: 0.3,
    sheenRoughness: 0.8,
    bumpMap: detailMaps?.fabricBump ?? null,
    bumpScale: 0.014,
  });
  const leatherMat = new THREE.MeshPhysicalMaterial({
    color: 0x31231a,
    roughness: 0.48,
    metalness: 0.12,
    clearcoat: 0.22,
    clearcoatRoughness: 0.45,
  });
  const bootMat = new THREE.MeshPhysicalMaterial({
    color: 0x16191d,
    roughness: 0.42,
    metalness: 0.26,
    clearcoat: 0.28,
    clearcoatRoughness: 0.35,
  });
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0xcf9f7e,
    roughness: 0.58,
    metalness: 0.02,
    sheen: 0.18,
    sheenColor: new THREE.Color(0xf2c5a7),
  });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x211b17, roughness: 0.82, metalness: 0.06 });
  const packMat = new THREE.MeshPhysicalMaterial({
    color: 0x524638,
    roughness: 0.82,
    metalness: 0.08,
    sheen: 0.35,
    bumpMap: detailMaps?.fabricBump ?? null,
    bumpScale: 0.02,
  });
  const metalMat = new THREE.MeshPhysicalMaterial({
    color: 0xa6b3c2,
    roughness: 0.24,
    metalness: 0.9,
    clearcoat: 0.45,
    clearcoatRoughness: 0.22,
    bumpMap: detailMaps?.armorBump ?? null,
    bumpScale: 0.014,
  });
  const darkMetalMat = new THREE.MeshPhysicalMaterial({
    color: 0x262e38,
    roughness: 0.3,
    metalness: 0.86,
    clearcoat: 0.35,
    clearcoatRoughness: 0.28,
    bumpMap: detailMaps?.armorBump ?? null,
    bumpScale: 0.015,
  });

  // Pelvis root (height = 0.92m for realistic 1.78m adult human proportions)
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92;
  root.add(pelvis);

  const pelvisMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.12, 8, 12), trousersMat);
  pelvisMesh.rotation.z = Math.PI / 2;
  pelvisMesh.scale.set(0.85, 1.0, 0.78);
  pelvisMesh.castShadow = true;
  pelvis.add(pelvisMesh);

  // Tactical Utility Belt & Buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.19, 0.075, 16), leatherMat);
  belt.scale.set(1.06, 1, 0.78);
  belt.position.y = 0.07;
  pelvis.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.055, 0.04), metalMat);
  buckle.position.set(0, 0.07, -0.155);
  pelvis.add(buckle);

  // Articulated Legs (Hip -> Thigh -> Knee -> Shin -> Ankle -> Contoured Boot)
  const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group; ankle: THREE.Group } => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.12, -0.02, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.28, 8, 12), trousersMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    // Knee pad + articulated knee joint at y = -0.43
    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), darkMetalMat);
    kneePad.position.set(0, 0, -0.028);
    knee.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.26, 8, 12), trousersMat);
    shin.position.y = -0.19;
    shin.castShadow = true;
    knee.add(shin);

    // Articulated Ankle pivot so boot flexes realistically on heel-strike & toe push-off
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.37, 0);
    knee.add(ankle);

    const bootUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.082, 0.14, 12), bootMat);
    bootUpper.position.set(0, 0.0, 0);
    ankle.add(bootUpper);

    const bootFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.14, 8, 10), bootMat);
    bootFoot.rotation.x = Math.PI / 2;
    bootFoot.scale.set(1.0, 1.0, 0.76);
    bootFoot.position.set(0, -0.06, -0.065);
    bootFoot.castShadow = true;
    ankle.add(bootFoot);

    return { hip, knee, ankle };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  pelvis.add(leftLeg.hip, rightLeg.hip);

  // Articulated Upper Torso / Spine (pivots smoothly for breathing, sprint lean & combat twist)
  const torso = new THREE.Group();
  torso.position.y = 0.09;
  pelvis.add(torso);

  // Lower waist / abdomen
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.17, 0.24, 14), jacketMat);
  waist.scale.set(1.08, 1, 0.74);
  waist.position.y = 0.12;
  waist.castShadow = true;
  torso.add(waist);

  // Broad upper chest / ribcage + contoured tactical vest
  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.2, 10, 16), jacketMat);
  chest.rotation.z = Math.PI / 2;
  chest.scale.set(0.92, 1.05, 0.78);
  chest.position.y = 0.36;
  chest.castShadow = true;
  torso.add(chest);

  const chestRig = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.19, 0.28, 14), vestMat);
  chestRig.scale.set(1.06, 1, 0.78);
  chestRig.position.y = 0.34;
  torso.add(chestRig);

  // God of War-inspired forged steel chest plate & bronze-trimmed pauldrons + weathered mantle sash
  const forgedArmorMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b4652,
    roughness: 0.28,
    metalness: 0.86,
    clearcoat: 0.55,
    clearcoatRoughness: 0.24,
    bumpMap: detailMaps?.armorBump ?? null,
    bumpScale: 0.022,
  });
  const bronzeTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xc28a46,
    roughness: 0.26,
    metalness: 0.9,
    clearcoat: 0.45,
    clearcoatRoughness: 0.2,
    bumpMap: detailMaps?.armorBump ?? null,
    bumpScale: 0.012,
  });
  const mantleMat = new THREE.MeshPhysicalMaterial({
    color: 0x642d27,
    roughness: 0.84,
    metalness: 0.04,
    sheen: 0.65,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(0xa65044),
    bumpMap: detailMaps?.fabricBump ?? null,
    bumpScale: 0.02,
  });

  const breastplate = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.08), forgedArmorMat);
  breastplate.position.set(0, 0.35, -0.145);
  breastplate.castShadow = true;
  torso.add(breastplate);

  const chestCrest = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.025), bronzeTrimMat);
  chestCrest.position.set(0, 0.4, -0.185);
  torso.add(chestCrest);

  // Diagonal leather/crimson warrior sash across chest & back
  const warriorSash = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.34), mantleMat);
  warriorSash.position.set(-0.02, 0.32, 0.0);
  warriorSash.rotation.z = 0.56;
  torso.add(warriorSash);

  // Sculpted forged pauldrons capping both shoulders with bronze rivets
  for (const side of [-1, 1]) {
    const pauldron = new THREE.Mesh(
      new THREE.SphereGeometry(0.125, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      forgedArmorMat,
    );
    pauldron.position.set(side * 0.255, 0.455, 0.01);
    pauldron.rotation.z = -side * 0.48;
    pauldron.castShadow = true;
    torso.add(pauldron);

    const trim = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.014, 8, 18), bronzeTrimMat);
    trim.position.set(side * 0.255, 0.425, 0.01);
    trim.rotation.x = Math.PI / 2;
    trim.rotation.y = -side * 0.42;
    torso.add(trim);

    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), bronzeTrimMat);
    rivet.position.set(side * 0.305, 0.468, -0.02);
    torso.add(rivet);
  }

  // Sculpted armored gorget guard protecting collarbone & neck seam
  const gorget = new THREE.Mesh(
    new THREE.TorusGeometry(0.135, 0.022, 8, 18),
    forgedArmorMat,
  );
  gorget.rotation.x = Math.PI / 2;
  gorget.position.set(0, 0.47, -0.01);
  torso.add(gorget);

  // Subtle cyan Echo telemetry beacon mounted on left shoulder strap
  const shoulderBeacon = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, 0.068, 0.032),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x5eead4,
      emissiveIntensity: 1.4,
      roughness: 0.22,
      metalness: 0.4,
    }),
  );
  shoulderBeacon.position.set(-0.185, 0.495, 0.115);
  torso.add(shoulderBeacon);

  // Jacket collar & explorer scarf
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.115, 0.042, 8, 16),
    mantleMat,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.5, -0.01);
  torso.add(collar);

  // Sculpted Expedition Backpack with shoulder straps, bedroll, dorsal Echo cell, and metal clasp
  const packBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.24, 10, 14), packMat);
  packBody.scale.set(1.15, 1.0, 0.65);
  packBody.position.set(0, 0.31, 0.21);
  packBody.castShadow = true;
  torso.add(packBody);

  const packCellHousing = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.055), darkMetalMat);
  packCellHousing.position.set(0, 0.255, 0.29);
  torso.add(packCellHousing);

  const packCellGlow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.018, 0.018, 0.11, 10),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x5eead4,
      emissiveIntensity: 1.15,
      roughness: 0.25,
    }),
  );
  packCellGlow.rotation.z = Math.PI / 2;
  packCellGlow.position.set(0, 0.255, 0.322);
  torso.add(packCellGlow);

  const bedroll = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.062, 0.36, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b4d3e, roughness: 0.9 }),
  );
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.51, 0.22);
  torso.add(bedroll);

  const packLatch = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.04), bronzeTrimMat);
  packLatch.position.set(0, 0.36, 0.31);
  torso.add(packLatch);

  // Subtle amber beacon strip on backpack so Subject 07 reads clearly in dark corridors
  const packStrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.025, 0.02),
    new THREE.MeshStandardMaterial({
      color: 0xe09f3e,
      emissive: 0xe09f3e,
      emissiveIntensity: 0.95,
      roughness: 0.3,
    }),
  );
  packStrip.position.set(0, 0.165, 0.305);
  torso.add(packStrip);

  // Articulated Neck & Anatomically Sculpted Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.53, -0.01);
  torso.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.068, 0.11, 12), skinMat);
  neck.position.y = 0.04;
  headGroup.add(neck);

  // Cranium + tapered jaw
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.118, 16, 14), skinMat);
  cranium.scale.set(0.92, 1.06, 0.98);
  cranium.position.set(0, 0.185, -0.01);
  cranium.castShadow = true;
  headGroup.add(cranium);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), skinMat);
  jaw.scale.set(0.88, 0.92, 0.95);
  jaw.position.set(0, 0.115, -0.032);
  headGroup.add(jaw);

  // Subtle nose bridge, ears, eyes & sculpted layered hair
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.042, 6), skinMat);
  nose.rotation.x = -Math.PI / 2.2;
  nose.position.set(0, 0.172, -0.12);
  headGroup.add(nose);

  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a2430, roughness: 0.15, metalness: 0.1 });
  for (const sx of [-0.038, 0.038]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), eyeMat);
    eye.position.set(sx, 0.195, -0.108);
    headGroup.add(eye);
  }

  for (const sx of [-0.106, 0.106]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), skinMat);
    ear.scale.set(0.45, 1.0, 0.7);
    ear.position.set(sx, 0.175, -0.01);
    headGroup.add(ear);
  }

  const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.124, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
  hairCrown.scale.set(0.95, 1.04, 1.03);
  hairCrown.position.set(0, 0.198, 0.004);
  headGroup.add(hairCrown);

  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 10), hairMat);
  hairBack.scale.set(0.92, 0.95, 0.75);
  hairBack.position.set(0, 0.165, 0.055);
  headGroup.add(hairBack);

  // Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Sculpted Hand)
  const buildArm = (side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group; handAnchor: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.265, 0.43, 0);

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), jacketMat);
    deltoid.castShadow = true;
    shoulder.add(deltoid);

    const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.2, 8, 10), jacketMat);
    upperArm.position.y = -0.15;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.29, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.19, 8, 10), jacketMat);
    forearm.position.y = -0.13;
    forearm.castShadow = true;
    elbow.add(forearm);

    const handAnchor = new THREE.Group();
    handAnchor.position.set(0, -0.27, -0.01);
    elbow.add(handAnchor);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), skinMat);
    hand.scale.set(0.85, 1.1, 0.72);
    handAnchor.add(hand);

    return { shoulder, elbow, handAnchor };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  torso.add(leftArm.shoulder, rightArm.shoulder);

  // Left Wrist-Mounted Echo Gauntlet
  const echoGauntlet = new THREE.Group();
  echoGauntlet.position.set(0, -0.2, 0);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.056, 0.11, 12), darkMetalMat);
  echoGauntlet.add(cuff);
  const echoGauntletCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.036, 0),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.18,
    }),
  );
  echoGauntletCore.position.set(-0.055, 0, -0.02);
  echoGauntlet.add(echoGauntletCore);
  echoGauntlet.visible = false;
  leftArm.elbow.add(echoGauntlet);

  // =========================================================================
  // 4 DETAILED WEAPONS MOUNTED IN RIGHT HAND
  // =========================================================================
  // 1. Alloy Crowbar
  const crowbar = new THREE.Group();
  const cbShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.64, 8), metalMat);
  cbShaft.rotation.x = Math.PI / 2.1;
  cbShaft.position.set(0, -0.02, -0.24);
  crowbar.add(cbShaft);
  const cbGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 8), leatherMat);
  cbGrip.rotation.x = Math.PI / 2.1;
  cbGrip.position.set(0, 0.0, -0.02);
  crowbar.add(cbGrip);
  const cbHook = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.03, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xb94a30, roughness: 0.42, metalness: 0.65 }),
  );
  cbHook.position.set(0, -0.05, -0.56);
  crowbar.add(cbHook);
  rightArm.handAnchor.add(crowbar);

  // 2. Echo Plasma Blade
  const plasmaBlade = new THREE.Group();
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.22, 10), darkMetalMat);
  hilt.rotation.x = Math.PI / 2;
  hilt.position.z = -0.04;
  plasmaBlade.add(hilt);
  const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.05), metalMat);
  emitter.position.z = -0.17;
  plasmaBlade.add(emitter);
  const bladeCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.018, 0.048, 0.72),
    new THREE.MeshStandardMaterial({
      color: 0x99f6e4,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.2,
      roughness: 0.12,
      transparent: true,
      opacity: 0.92,
    }),
  );
  bladeCore.position.z = -0.55;
  plasmaBlade.add(bladeCore);
  plasmaBlade.visible = false;
  rightArm.handAnchor.add(plasmaBlade);

  // 3. Pulse Pistol
  const pistol = new THREE.Group();
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.11, 0.055), darkMetalMat);
  pGrip.position.set(0, -0.04, -0.02);
  pGrip.rotation.x = 0.22;
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.072, 0.27), darkMetalMat);
  pSlide.position.set(0, 0.02, -0.11);
  const pCoil = new THREE.Mesh(
    new THREE.BoxGeometry(0.054, 0.024, 0.15),
    new THREE.MeshStandardMaterial({ color: 0xe09f3e, emissive: 0xe09f3e, emissiveIntensity: 1.4, roughness: 0.2 }),
  );
  pCoil.position.set(0, 0.032, -0.13);
  pistol.add(pGrip, pSlide, pCoil);
  pistol.visible = false;
  rightArm.handAnchor.add(pistol);

  // 4. Sector Arc Rifle
  const arcRifle = new THREE.Group();
  const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.1, 0.58), darkMetalMat);
  rBody.position.set(0, 0.03, -0.2);
  const rStock = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.09, 0.22), vestMat);
  rStock.position.set(0, 0.01, 0.16);
  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.36, 10), metalMat);
  rBarrel.rotation.x = Math.PI / 2;
  rBarrel.position.set(0, 0.045, -0.62);
  const rCoil = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.03, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.8, roughness: 0.15 }),
  );
  rCoil.position.set(0, 0.055, -0.34);
  const rScope = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10), darkMetalMat);
  rScope.rotation.x = Math.PI / 2;
  rScope.position.set(0, 0.105, -0.14);
  arcRifle.add(rBody, rStock, rBarrel, rCoil, rScope);
  arcRifle.visible = false;
  rightArm.handAnchor.add(arcRifle);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.04, -0.78);
  rightArm.handAnchor.add(muzzlePoint);

  // Dynamic Melee Slash Energy Ribbon Arc (flashes during attacks)
  const slashArcMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.45, 22, 1, -Math.PI * 0.42, Math.PI * 0.84),
    new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  slashArcMesh.rotation.x = -Math.PI / 2;
  slashArcMesh.position.set(0, 1.18, -0.45);
  root.add(slashArcMesh);

  return {
    root,
    pelvis,
    torso,
    headGroup,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    leftAnkle: leftLeg.ankle,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    rightAnkle: rightLeg.ankle,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    echoGauntlet,
    echoGauntletCore,
    weapons: {
      crowbar,
      plasma_blade: plasmaBlade,
      pistol,
      arc_rifle: arcRifle,
    },
    slashArcMesh,
    muzzlePoint,
  };
}

/**
 * Cryo-Awakening Pod (Subject 07's chamber) — composite 7-part prop grounded at y=0.
 */
export function createCryoPodModel(): THREE.Group {
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x262e36, roughness: 0.55, metalness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x5c6a78, roughness: 0.3, metalness: 0.8 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7fd4e8,
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.35, 2.7), baseMat);
  plinth.position.y = 0.175;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  g.add(plinth);

  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.28, 2.2), trimMat);
  bed.position.y = 0.48;
  g.add(bed);

  const headPillar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.1, 0.45), baseMat);
  headPillar.position.set(0, 1.05, 1.18);
  headPillar.castShadow = true;
  g.add(headPillar);

  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 1.8, 16, 1, false, 0, Math.PI),
    glassMat,
  );
  canopy.rotation.z = Math.PI / 2;
  canopy.rotation.y = Math.PI / 2;
  canopy.position.set(0, 1.18, 0.18);
  canopy.rotation.x = -0.45;
  g.add(canopy);

  const indicator = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.08, 0.06),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );
  indicator.position.set(0, 1.85, 0.94);
  g.add(indicator);

  return g;
}

/**
 * Echo Device Containment Pedestal with spinning holo-ring & collectible wrist gauntlet.
 */
export function createEchoPedestalModel(): {
  group: THREE.Group;
  ring: THREE.Mesh;
  deviceMesh: THREE.Group;
} {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.48, metalness: 0.6 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xb68d4c, roughness: 0.28, metalness: 0.85 });

  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 0.24, 16), baseMat);
  foot.position.y = 0.12;
  foot.castShadow = true;
  foot.receiveShadow = true;
  group.add(foot);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.44, 0.92, 12), baseMat);
  column.position.y = 0.7;
  column.castShadow = true;
  group.add(column);

  const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.42, 0.14, 16), brassMat);
  collar.position.y = 1.18;
  group.add(collar);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.025, 10, 28),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.4,
      roughness: 0.2,
      metalness: 0.4,
    }),
  );
  ring.position.y = 1.56;
  group.add(ring);

  const deviceMesh = new THREE.Group();
  deviceMesh.position.y = 1.54;
  const cuff = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.2, 12, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x2e3b48, roughness: 0.28, metalness: 0.86, side: THREE.DoubleSide }),
  );
  cuff.rotation.z = Math.PI / 2;
  const coreGem = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.085, 0),
    new THREE.MeshStandardMaterial({
      color: 0x99f6e4,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.8,
      roughness: 0.12,
      metalness: 0.2,
    }),
  );
  coreGem.position.y = 0.12;
  deviceMesh.add(cuff, coreGem);
  group.add(deviceMesh);

  return { group, ring, deviceMesh };
}

/**
 * Auxiliary Power Relay Console (Resonance puzzle target inside Observation Bay).
 */
export function createRelayConsoleModel(): {
  group: THREE.Group;
  statusLamp: THREE.Mesh;
  lever: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2a313a, roughness: 0.62, metalness: 0.45 });
  const panelMat = new THREE.MeshStandardMaterial({ color: 0x181e24, roughness: 0.35, metalness: 0.7 });

  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.85, 0.72), bodyMat);
  cabinet.position.y = 0.925;
  cabinet.castShadow = true;
  cabinet.receiveShadow = true;
  group.add(cabinet);

  const screen = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.56, 0.06), panelMat);
  screen.position.set(0, 1.38, 0.36);
  group.add(screen);

  const statusLamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.09, 0.18, 12),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    }),
  );
  statusLamp.position.set(0, 1.94, 0);
  group.add(statusLamp);

  const lever = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.42, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xe09f3e, roughness: 0.35, metalness: 0.75 }),
  );
  lever.position.set(0.45, 0.92, 0.42);
  lever.rotation.x = 0.55;
  group.add(lever);

  return { group, statusLamp, lever };
}

/**
 * Sector 07 Armory Weapons Case / Tactical Supply Cache (Unlocks Plasma Blade / Arc Rifle).
 */
export function createWeaponCacheModel(accentHex: number): THREE.Group {
  const g = new THREE.Group();
  const caseMat = new THREE.MeshStandardMaterial({ color: 0x232b34, roughness: 0.45, metalness: 0.72 });
  const lidMat = new THREE.MeshStandardMaterial({ color: 0x35404d, roughness: 0.38, metalness: 0.78 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: accentHex,
    emissiveIntensity: 1.5,
    roughness: 0.2,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.62, 0.78), caseMat);
  base.position.y = 0.31;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.82), lidMat);
  lid.position.y = 0.68;
  g.add(lid);

  const strip = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.06), glowMat);
  strip.position.set(0, 0.54, 0.4);
  g.add(strip);

  return g;
}

/**
 * Discoverable Audio/Story Log Data Terminal Pedestal.
 */
export function createStoryLogProp(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.24, 0.95, 10),
    new THREE.MeshStandardMaterial({ color: 0x242c35, roughness: 0.5, metalness: 0.65 }),
  );
  body.position.y = 0.475;
  body.castShadow = true;
  g.add(body);

  const tablet = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.3, 0.05),
    new THREE.MeshStandardMaterial({
      color: 0x1e2c38,
      emissive: 0xe09f3e,
      emissiveIntensity: 1.15,
      roughness: 0.22,
    }),
  );
  tablet.position.set(0, 1.06, 0);
  tablet.rotation.x = -0.45;
  g.add(tablet);

  return g;
}

/**
 * Anatomically Sculpted Holographic Echo Human (Dr. Anya, Eve, or The Architect).
 */
export function createEchoGhostModel(variant: 'anya' | 'eve' | 'architect'): THREE.Group {
  const g = new THREE.Group();
  const isFracture = variant === 'architect';
  const mainColor = isFracture ? 0xf59e0b : variant === 'eve' ? 0x93c5fd : 0x5eead4;
  const holoMat = new THREE.MeshStandardMaterial({
    color: mainColor,
    emissive: mainColor,
    emissiveIntensity: 1.25,
    transparent: true,
    opacity: isFracture ? 0.82 : 0.5,
    roughness: 0.2,
    depthWrite: false,
  });

  const scale = variant === 'eve' ? 0.68 : variant === 'architect' ? 1.12 : 0.97;

  // Sculpted human silhouette (legs, torso, arms, neck, head)
  for (const sx of [-0.1, 0.1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.065 * scale, 0.64 * scale, 6, 10), holoMat);
    leg.position.set(sx * scale, 0.42 * scale, 0);
    g.add(leg);
  }
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.16 * scale, 0.42 * scale, 8, 12), holoMat);
  torso.scale.set(1.15, 1, 0.72);
  torso.position.y = 1.08 * scale;
  g.add(torso);

  for (const sx of [-0.24, 0.24]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048 * scale, 0.44 * scale, 6, 8), holoMat);
    arm.position.set(sx * scale, 1.06 * scale, 0);
    arm.rotation.z = sx > 0 ? -0.1 : 0.1;
    g.add(arm);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125 * scale, 14, 12), holoMat);
  head.scale.set(0.92, 1.08, 0.98);
  head.position.y = 1.55 * scale;
  g.add(head);

  if (variant === 'architect') {
    const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.42 * scale, 1.45 * scale, 14, 1, true), holoMat);
    cloak.position.y = 0.88 * scale;
    g.add(cloak);
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.24 * scale, 0.4 * scale, 12), holoMat);
    hood.position.y = 1.66 * scale;
    g.add(hood);
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.46 * scale, 0.58 * scale, 24),
    new THREE.MeshBasicMaterial({
      color: mainColor,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);

  return g;
}

/**
 * Anatomically Sculpted Friendly Survivor NPC (Marcus) + Flickering Camp Brazier.
 */
export function createMarcusCampModel(contactShadowMap: THREE.Texture): {
  group: THREE.Group;
  emberLight: THREE.PointLight;
  flameMesh: THREE.Mesh;
  marcusTorso: THREE.Group;
} {
  const group = new THREE.Group();

  // Brazier barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.32, 0.88, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b2c25, roughness: 0.85, metalness: 0.45 }),
  );
  barrel.position.set(1.15, 0.44, 0.45);
  barrel.castShadow = true;
  group.add(barrel);

  const flameMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.24, 0.5, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xff7b1c,
      emissiveIntensity: 2.2,
      roughness: 0.4,
    }),
  );
  flameMesh.position.set(1.15, 1.05, 0.45);
  group.add(flameMesh);

  const emberLight = new THREE.PointLight(0xff9238, 4.8, 14, 1.75);
  emberLight.position.set(1.15, 1.45, 0.45);
  group.add(emberLight);

  // Marcus sculpted human body
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.56, 16),
    new THREE.MeshBasicMaterial({ map: contactShadowMap, transparent: true, opacity: 0.44, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(shadow);

  const coatMat = new THREE.MeshStandardMaterial({ color: 0x4b3f35, roughness: 0.84, metalness: 0.06 });
  const trouserMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.86, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb68666, roughness: 0.65 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x191a1c, roughness: 0.55 });

  for (const sx of [-0.12, 0.12]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.62, 8, 10), trouserMat);
    leg.position.set(sx, 0.46, 0);
    leg.castShadow = true;
    group.add(leg);
    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.14, 6, 8), bootMat);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(sx, 0.07, -0.05);
    group.add(boot);
  }

  const marcusTorso = new THREE.Group();
  marcusTorso.position.y = 0.94;
  group.add(marcusTorso);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 8, 14), coatMat);
  chest.scale.set(1.15, 1, 0.78);
  chest.position.y = 0.28;
  chest.castShadow = true;
  marcusTorso.add(chest);

  for (const sx of [-0.26, 0.26]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.42, 6, 10), coatMat);
    arm.position.set(sx, 0.24, -0.04);
    arm.rotation.z = sx > 0 ? -0.14 : 0.14;
    arm.rotation.x = 0.25;
    marcusTorso.add(arm);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.122, 14, 12), skinMat);
  head.scale.set(0.94, 1.08, 0.98);
  head.position.y = 0.72;
  marcusTorso.add(head);

  const beanie = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
    new THREE.MeshStandardMaterial({ color: 0x2d3a36, roughness: 0.92 }),
  );
  beanie.position.y = 0.74;
  marcusTorso.add(beanie);

  const rifleSlung = new THREE.Mesh(
    new THREE.BoxGeometry(0.07, 0.92, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x2a2f35, roughness: 0.35, metalness: 0.8 }),
  );
  rifleSlung.position.set(0.2, 0.28, 0.2);
  rifleSlung.rotation.z = 0.3;
  marcusTorso.add(rifleSlung);

  return { group, emberLight, flameMesh, marcusTorso };
}

/**
 * 3 Distinct Multi-Part Enemy Archetypes with Telegraphed Emissive Core Meshes.
 */
export function createEnemyModel(
  kind: EnemyKind,
  contactShadowMap: THREE.Texture,
  armorBump?: THREE.Texture,
): {
  root: THREE.Group;
  hitFlashMeshes: THREE.Mesh[];
  telegraphMat: THREE.MeshStandardMaterial;
  extraAnimPart: THREE.Object3D;
  animRig: EnemyAnimRig;
  bossShieldMesh?: THREE.Mesh;
} {
  const root = new THREE.Group();
  const hitFlashMeshes: THREE.Mesh[] = [];
  const legPivots: THREE.Group[] = [];
  const armPivots: THREE.Group[] = [];

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(kind === 'guardian' ? 1.38 : kind === 'stalker' ? 0.86 : 0.68, 20),
    new THREE.MeshBasicMaterial({ map: contactShadowMap, transparent: true, opacity: 0.48, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  const telegraphMat = new THREE.MeshStandardMaterial({
    color: kind === 'stalker' ? 0xf59e0b : kind === 'watcher' ? 0xef4444 : 0x38bdf8,
    emissive: kind === 'stalker' ? 0xe09f3e : kind === 'watcher' ? 0xef4444 : 0x38bdf8,
    emissiveIntensity: 1.0,
    roughness: 0.18,
  });

  let extraAnimPart: THREE.Object3D = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  let baseBodyY = 0;
  let bossShieldMesh: THREE.Mesh | undefined;

  if (kind === 'stalker') {
    baseBodyY = 0.92;
    bodyGroup.position.y = baseBodyY;
    root.add(bodyGroup);

    const carapaceMat = new THREE.MeshPhysicalMaterial({
      color: 0x262023,
      roughness: 0.46,
      metalness: 0.45,
      clearcoat: 0.55,
      clearcoatRoughness: 0.28,
      bumpMap: armorBump ?? null,
      bumpScale: 0.024,
    });
    const boneMat = new THREE.MeshPhysicalMaterial({
      color: 0x7a6c61,
      roughness: 0.48,
      metalness: 0.18,
      clearcoat: 0.22,
    });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.92, 10, 14), carapaceMat);
    body.rotation.x = Math.PI / 2;
    body.castShadow = true;
    bodyGroup.add(body);
    hitFlashMeshes.push(body);

    // Armored dorsal spine plates
    for (let s = -0.35; s <= 0.35; s += 0.23) {
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.16), boneMat);
      ridge.position.set(0, 0.28, s);
      ridge.rotation.x = -0.2;
      bodyGroup.add(ridge);
    }

    // Articulated predator neck & head
    headGroup.position.set(0, 0.12, -0.66);
    bodyGroup.add(headGroup);

    const snout = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.68, 10), carapaceMat);
    snout.rotation.x = -Math.PI / 2;
    snout.position.set(0, 0, -0.24);
    snout.castShadow = true;
    headGroup.add(snout);
    hitFlashMeshes.push(snout);

    for (const sx of [-0.14, 0.14]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), telegraphMat);
      eye.position.set(sx, 0.06, -0.32);
      headGroup.add(eye);
    }

    const crestL = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.44, 6, 8), boneMat);
    crestL.position.set(-0.22, 0.24, -0.02);
    crestL.rotation.z = 0.38;
    const crestR = crestL.clone();
    crestR.position.x = 0.22;
    crestR.rotation.z = -0.38;
    headGroup.add(crestL, crestR);

    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), telegraphMat);
    core.position.set(0, 0.26, -0.36);
    bodyGroup.add(core);
    extraAnimPart = core;

    // 4 Articulated Quadruped Legs pivoted at hips/shoulders so they actually gallop & stalk!
    const legSpecs: Array<[number, number]> = [
      [-0.36, -0.44], // Front-Left
      [0.36, -0.44],  // Front-Right
      [-0.38, 0.46],  // Rear-Left
      [0.38, 0.46],   // Rear-Right
    ];
    for (const [lx, lz] of legSpecs) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, -0.08, lz);
      const upperLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.36, 6, 10), carapaceMat);
      upperLeg.position.y = -0.22;
      upperLeg.rotation.x = lz < 0 ? 0.18 : -0.22;
      upperLeg.castShadow = true;
      pivot.add(upperLeg);

      const lowerLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.38, 6, 8), boneMat);
      lowerLeg.position.set(0, -0.58, lz < 0 ? -0.05 : 0.05);
      lowerLeg.rotation.x = lz < 0 ? -0.14 : 0.16;
      lowerLeg.castShadow = true;
      pivot.add(lowerLeg);

      bodyGroup.add(pivot);
      legPivots.push(pivot);
    }
  } else if (kind === 'watcher') {
    baseBodyY = 2.65;
    bodyGroup.position.y = baseBodyY;
    root.add(bodyGroup);

    const obsidianMat = new THREE.MeshPhysicalMaterial({
      color: 0x1a212b,
      roughness: 0.18,
      metalness: 0.88,
      clearcoat: 0.78,
      clearcoatRoughness: 0.15,
      bumpMap: armorBump ?? null,
      bumpScale: 0.015,
    });
    const brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xb58c4c,
      roughness: 0.24,
      metalness: 0.9,
      clearcoat: 0.4,
    });

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.43, 18, 16), obsidianMat);
    core.castShadow = true;
    bodyGroup.add(core);
    hitFlashMeshes.push(core);

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.055, 10, 28), brassMat);
    outerRing.rotation.x = Math.PI / 2.4;
    bodyGroup.add(outerRing);

    // Stabilizer fins
    for (const sx of [-0.55, 0.55]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.52), obsidianMat);
      fin.position.set(sx, 0.06, 0.14);
      fin.rotation.z = sx > 0 ? -0.25 : 0.25;
      bodyGroup.add(fin);
    }

    // Articulated Eye Turret & Scanner Cone
    headGroup.position.set(0, -0.04, -0.36);
    bodyGroup.add(headGroup);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 12), telegraphMat);
    headGroup.add(eye);

    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(1.4, 3.6, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    cone.rotation.x = Math.PI / 3.2;
    cone.position.set(0, -1.2, -1.2);
    headGroup.add(cone);

    extraAnimPart = outerRing;
  } else if (kind === 'hollow') {
    baseBodyY = 1.18;
    bodyGroup.position.y = baseBodyY;
    root.add(bodyGroup);

    const voidMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a405a,
      roughness: 0.28,
      metalness: 0.42,
      clearcoat: 0.5,
      transparent: true,
      opacity: 0.84,
    });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.92, 10, 14), voidMat);
    torso.castShadow = true;
    bodyGroup.add(torso);
    hitFlashMeshes.push(torso);

    headGroup.position.set(0, 0.82, 0);
    bodyGroup.add(headGroup);
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.23, 1), voidMat);
    headGroup.add(head);
    hitFlashMeshes.push(head);

    // Articulated spectral arms that reach and lunge toward the player
    for (const sx of [-0.34, 0.34]) {
      const armPivot = new THREE.Group();
      armPivot.position.set(sx, 0.34, 0);
      const armMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.58, 6, 10), voidMat);
      armMesh.position.y = -0.3;
      armPivot.add(armMesh);
      const claw = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.24, 6), telegraphMat);
      claw.rotation.x = Math.PI;
      claw.position.y = -0.68;
      armPivot.add(claw);
      bodyGroup.add(armPivot);
      armPivots.push(armPivot);
    }

    const shards = new THREE.Group();
    shards.position.y = 0.2;
    for (let i = 0; i < 4; i++) {
      const shard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.12), telegraphMat);
      const ang = (i * Math.PI) / 2;
      shard.position.set(Math.cos(ang) * 0.52, (i % 2) * 0.18, Math.sin(ang) * 0.52);
      shards.add(shard);
    }
    bodyGroup.add(shards);
    extraAnimPart = shards;
  } else {
    // Towering Armored Spire Guardian Boss with articulated bipedal legs & hammer arms
    baseBodyY = 1.24;
    bodyGroup.position.y = baseBodyY;
    root.add(bodyGroup);

    const armorMat = new THREE.MeshPhysicalMaterial({
      color: 0x19202a,
      roughness: 0.26,
      metalness: 0.88,
      clearcoat: 0.62,
      clearcoatRoughness: 0.2,
      bumpMap: armorBump ?? null,
      bumpScale: 0.025,
    });
    const brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xc99c4e,
      roughness: 0.22,
      metalness: 0.92,
      clearcoat: 0.52,
    });
    telegraphMat.color.setHex(0xf59e0b);
    telegraphMat.emissive.setHex(0xe09f3e);

    // 2 Articulated Bipedal Heavy Legs pivoted at pelvis
    for (const sx of [-0.36, 0.36]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(sx, 0, 0);
      const legMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.92, 8, 12), armorMat);
      legMesh.position.y = -0.56;
      legMesh.castShadow = true;
      legPivot.add(legMesh);
      const greave = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.32), brassMat);
      greave.position.set(0, -0.96, -0.05);
      legPivot.add(greave);
      bodyGroup.add(legPivot);
      legPivots.push(legPivot);
      hitFlashMeshes.push(legMesh);
    }

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.48, 1.25, 12), armorMat);
    torso.position.y = 0.54;
    torso.castShadow = true;
    bodyGroup.add(torso);
    hitFlashMeshes.push(torso);

    // Articulated Heavy War Arms with brass pauldrons
    for (const sx of [-0.84, 0.84]) {
      const armPivot = new THREE.Group();
      armPivot.position.set(sx, 1.04, 0);
      const pauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), brassMat);
      pauldron.castShadow = true;
      armPivot.add(pauldron);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.84, 8, 10), armorMat);
      arm.position.set(sx > 0 ? 0.14 : -0.14, -0.58, -0.14);
      arm.rotation.x = 0.24;
      arm.castShadow = true;
      armPivot.add(arm);
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), brassMat);
      fist.position.set(sx > 0 ? 0.16 : -0.16, -1.04, -0.26);
      armPivot.add(fist);
      bodyGroup.add(armPivot);
      armPivots.push(armPivot);
      hitFlashMeshes.push(arm);
    }

    headGroup.position.set(0, 1.44, 0);
    bodyGroup.add(headGroup);
    const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), armorMat);
    headGroup.add(head);

    const coreEye = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), telegraphMat);
    coreEye.position.set(0, 0.64, -0.56);
    bodyGroup.add(coreEye);

    const gyro = new THREE.Group();
    gyro.position.set(0, 0.72, 0.15);
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.08, 0.055, 10, 28), brassMat);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.04, 10, 24), telegraphMat);
    ringB.rotation.x = Math.PI / 2.2;
    gyro.add(ringA, ringB);
    bodyGroup.add(gyro);
    extraAnimPart = gyro;

    bossShieldMesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.68, 1),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xe09f3e,
        emissiveIntensity: 0.75,
        transparent: true,
        opacity: 0.28,
        roughness: 0.12,
        metalness: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    bossShieldMesh.position.y = 1.68;
    root.add(bossShieldMesh);
  }

  return {
    root,
    hitFlashMeshes,
    telegraphMat,
    extraAnimPart,
    animRig: {
      bodyGroup,
      headGroup,
      legPivots,
      armPivots,
      baseBodyY,
    },
    bossShieldMesh,
  };
}

/**
 * Abandoned 2189 Utility Rover (multi-part vehicle prop in the Forgotten City).
 */
export function createRuinedVehicleModel(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x4b5552, roughness: 0.78, metalness: 0.38 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x5c3c2a, roughness: 0.9, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1c2832, roughness: 0.18, metalness: 0.4 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.92, metalness: 0.05 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.78, 4.4), hullMat);
  chassis.position.y = 0.85;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  g.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.72, 2.2), hullMat);
  cabin.position.set(0, 1.56, 0.18);
  cabin.castShadow = true;
  g.add(cabin);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.56, 0.12), glassMat);
  windshield.position.set(0, 1.54, -0.94);
  windshield.rotation.x = 0.24;
  g.add(windshield);

  const hoodPlate = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.08, 1.25), rustMat);
  hoodPlate.position.set(0, 1.26, -1.48);
  g.add(hoodPlate);

  const wheelGeo = new THREE.CylinderGeometry(0.45, 0.45, 0.34, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [
    [-1.08, -1.38],
    [1.08, -1.38],
    [-1.08, 1.42],
    [1.08, 1.42],
  ]) {
    const w = new THREE.Mesh(wheelGeo, tireMat);
    w.position.set(wx, 0.45, wz);
    w.castShadow = true;
    g.add(w);
  }

  return g;
}

/**
 * Iconic 28m tall Broadcast Spire & Overgrown Monolith Tower (Visible upon exiting Lab).
 */
export function createBroadcastSpireModel(): {
  group: THREE.Group;
  beaconMesh: THREE.Mesh;
  architectAnchor: THREE.Vector3;
} {
  const group = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.88, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2c333b, roughness: 0.45, metalness: 0.72 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x334c35, roughness: 0.92, metalness: 0.02 });

  // Monumental Spire Podium with a Central Archway for the Act 2 Echo Core Vault Gate
  const leftPier = new THREE.Mesh(new THREE.BoxGeometry(2.55, 4.7, 7.6), concreteMat);
  leftPier.position.set(-3.32, 2.35, 0);
  leftPier.castShadow = true;
  leftPier.receiveShadow = true;
  group.add(leftPier);

  const rightPier = new THREE.Mesh(new THREE.BoxGeometry(2.55, 4.7, 7.6), concreteMat);
  rightPier.position.set(3.32, 2.35, 0);
  rightPier.castShadow = true;
  rightPier.receiveShadow = true;
  group.add(rightPier);

  const upperPodium = new THREE.Mesh(new THREE.BoxGeometry(9.2, 8.8, 7.6), concreteMat);
  upperPodium.position.y = 9.1;
  upperPodium.castShadow = true;
  upperPodium.receiveShadow = true;
  group.add(upperPodium);

  const cornice = new THREE.Mesh(new THREE.BoxGeometry(9.8, 0.75, 8.2), concreteMat);
  cornice.position.y = 13.5;
  group.add(cornice);

  const mossPatch = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6.2, 0.35), mossMat);
  mossPatch.position.set(-2.1, 9.2, 3.85);
  group.add(mossPatch);

  for (const [sx, sz] of [
    [-1.4, -1.4],
    [1.4, -1.4],
    [-1.4, 1.4],
    [1.4, 1.4],
  ]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 13.5, 8), steelMat);
    strut.position.set(sx * 0.72, 20.2, sz * 0.72);
    strut.rotation.z = sx > 0 ? 0.06 : -0.06;
    strut.rotation.x = sz > 0 ? -0.06 : 0.06;
    group.add(strut);
  }

  const dish = new THREE.Mesh(
    new THREE.CylinderGeometry(1.9, 0.4, 0.75, 16),
    new THREE.MeshStandardMaterial({ color: 0x64707d, roughness: 0.35, metalness: 0.75 }),
  );
  dish.rotation.x = Math.PI / 3;
  dish.position.set(0, 22.8, 1.4);
  group.add(dish);

  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 12, 10),
    new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xe09f3e,
      emissiveIntensity: 2.2,
      roughness: 0.2,
    }),
  );
  beaconMesh.position.y = 27.2;
  group.add(beaconMesh);

  // Radio Transmitter Console positioned cleanly beside the right Spire pier (leaving central Vault Arch clear)
  const consoleBase = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.35, 0.9), steelMat);
  consoleBase.position.set(3.2, 0.675, 4.28);
  consoleBase.castShadow = true;
  group.add(consoleBase);

  const consoleScreen = new THREE.Mesh(
    new THREE.BoxGeometry(1.22, 0.52, 0.08),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.3,
      roughness: 0.2,
    }),
  );
  consoleScreen.position.set(3.2, 1.12, 4.74);
  group.add(consoleScreen);

  return {
    group,
    beaconMesh,
    architectAnchor: new THREE.Vector3(0, 13.88, 3.15),
  };
}

export interface FirstPersonViewmodelRig {
  root: THREE.Group;
  leftArmGroup: THREE.Group;
  echoGauntletGroup: THREE.Group;
  echoGauntletCore: THREE.Mesh;
  rightArmGroup: THREE.Group;
  weapons: Record<WeaponId, THREE.Group>;
  muzzlePoint: THREE.Object3D;
}

/**
 * First-Person Viewmodel Arms, Sculpted Hands, Glowing Echo Wrist Gauntlet, and 4 Weapons.
 * Mounted directly to the camera when in First-Person mode [V].
 */
export function createFirstPersonViewmodel(): FirstPersonViewmodelRig {
  const root = new THREE.Group();
  root.visible = false;

  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x2a3642, roughness: 0.76, metalness: 0.1 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xcf9f7e, roughness: 0.62, metalness: 0.02 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x2b211a, roughness: 0.55, metalness: 0.14 });
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.25, metalness: 0.88 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.34, metalness: 0.84 });

  // Left Forearm + Sculpted Hand + Wrist-Mounted Echo Gauntlet
  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.34, -0.34, -0.46);
  leftArmGroup.rotation.set(0.24, 0.34, -0.18);
  root.add(leftArmGroup);

  const leftSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.32, 8, 10), sleeveMat);
  leftSleeve.rotation.x = Math.PI / 2;
  leftSleeve.position.set(0, 0, 0.16);
  leftArmGroup.add(leftSleeve);

  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), skinMat);
  leftHand.scale.set(0.9, 0.72, 1.25);
  leftHand.position.set(0.01, 0.01, -0.08);
  leftArmGroup.add(leftHand);

  const echoGauntletGroup = new THREE.Group();
  echoGauntletGroup.position.set(0, 0.01, 0.02);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.064, 0.13, 14), darkMetalMat);
  cuff.rotation.x = Math.PI / 2;
  echoGauntletGroup.add(cuff);
  const holoRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.072, 0.008, 8, 20),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.4,
      roughness: 0.18,
    }),
  );
  holoRing.position.z = -0.02;
  echoGauntletGroup.add(holoRing);
  const echoGauntletCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.036, 0),
    new THREE.MeshStandardMaterial({
      color: 0x99f6e4,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.9,
      roughness: 0.15,
    }),
  );
  echoGauntletCore.position.set(0.045, 0.048, -0.01);
  echoGauntletGroup.add(echoGauntletCore);
  echoGauntletGroup.visible = false;
  leftArmGroup.add(echoGauntletGroup);

  // Right Forearm + Sculpted Hand + Active Weapon Mount
  const rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(0.32, -0.32, -0.48);
  rightArmGroup.rotation.set(0.12, -0.18, 0.08);
  root.add(rightArmGroup);

  const rightSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.34, 8, 10), sleeveMat);
  rightSleeve.rotation.x = Math.PI / 2;
  rightSleeve.position.set(0.04, -0.04, 0.22);
  rightArmGroup.add(rightSleeve);

  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), skinMat);
  rightHand.scale.set(0.9, 0.85, 1.15);
  rightHand.position.set(0, -0.01, 0);
  rightArmGroup.add(rightHand);

  // 1. Crowbar FP — unified axis along -Z so pry-hook bolts flush to shaft tip
  const crowbar = new THREE.Group();
  crowbar.rotation.set(0.18, 0.08, 0);
  const cbGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.16, 10), leatherMat);
  cbGrip.rotation.x = Math.PI / 2;
  cbGrip.position.set(0, 0, -0.02);
  const cbShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.019, 0.56, 10), metalMat);
  cbShaft.rotation.x = Math.PI / 2;
  cbShaft.position.set(0, 0, -0.28);
  const cbNeck = new THREE.Mesh(
    new THREE.BoxGeometry(0.036, 0.036, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xb94a30, roughness: 0.4, metalness: 0.68 }),
  );
  cbNeck.position.set(0, 0.008, -0.56);
  const cbHook = new THREE.Mesh(
    new THREE.BoxGeometry(0.044, 0.024, 0.12),
    new THREE.MeshStandardMaterial({ color: 0xb94a30, roughness: 0.4, metalness: 0.68 }),
  );
  cbHook.rotation.x = -0.52;
  cbHook.position.set(0, 0.038, -0.61);
  crowbar.add(cbGrip, cbShaft, cbNeck, cbHook);
  rightArmGroup.add(crowbar);

  // 2. Plasma Blade FP — unified axis along -Z
  const plasmaBlade = new THREE.Group();
  plasmaBlade.rotation.set(0.16, 0.06, 0);
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.22, 10), darkMetalMat);
  hilt.rotation.x = Math.PI / 2;
  hilt.position.set(0, 0, -0.04);
  const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.064, 0.055), metalMat);
  emitter.position.set(0, 0, -0.16);
  const bladeCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.02, 0.052, 0.62),
    new THREE.MeshStandardMaterial({
      color: 0x99f6e4,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.3,
      roughness: 0.1,
      transparent: true,
      opacity: 0.94,
    }),
  );
  bladeCore.position.set(0, 0, -0.48);
  plasmaBlade.add(hilt, emitter, bladeCore);
  plasmaBlade.visible = false;
  rightArmGroup.add(plasmaBlade);

  // 3. Pulse Pistol FP
  const pistol = new THREE.Group();
  const pGrip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.12, 0.06), darkMetalMat);
  pGrip.position.set(0, -0.04, 0.01);
  pGrip.rotation.x = 0.2;
  const pSlide = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.08, 0.3), darkMetalMat);
  pSlide.position.set(0, 0.03, -0.11);
  const pCoil = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.024, 0.17),
    new THREE.MeshStandardMaterial({ color: 0xe09f3e, emissive: 0xe09f3e, emissiveIntensity: 1.5, roughness: 0.2 }),
  );
  pCoil.position.set(0, 0.044, -0.13);
  pistol.add(pGrip, pSlide, pCoil);
  pistol.visible = false;
  rightArmGroup.add(pistol);

  // 4. Sector Arc Rifle FP
  const arcRifle = new THREE.Group();
  const rBody = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.11, 0.54), darkMetalMat);
  rBody.position.set(-0.02, 0.03, -0.18);
  const rBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.34, 10), metalMat);
  rBarrel.rotation.x = Math.PI / 2;
  rBarrel.position.set(-0.02, 0.048, -0.56);
  const rCoil = new THREE.Mesh(
    new THREE.BoxGeometry(0.078, 0.03, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.9, roughness: 0.15 }),
  );
  rCoil.position.set(-0.02, 0.056, -0.32);
  arcRifle.add(rBody, rBarrel, rCoil);
  arcRifle.visible = false;
  rightArmGroup.add(arcRifle);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(-0.02, 0.05, -0.74);
  rightArmGroup.add(muzzlePoint);

  return {
    root,
    leftArmGroup,
    echoGauntletGroup,
    echoGauntletCore,
    rightArmGroup,
    weapons: {
      crowbar,
      plasma_blade: plasmaBlade,
      pistol,
      arc_rifle: arcRifle,
    },
    muzzlePoint,
  };
}

/**
 * Climbable Industrial Steel Ladder (for ascending to Forgotten City rooftops & high ground).
 */
export function createLadderModel(height: number): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c6874, roughness: 0.45, metalness: 0.78 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xe09f3e,
    emissive: 0xe09f3e,
    emissiveIntensity: 1.2,
    roughness: 0.25,
  });

  for (const sx of [-0.28, 0.28]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, height, 8), steelMat);
    rail.position.set(sx, height / 2, 0);
    rail.castShadow = true;
    g.add(rail);
  }
  const rungCount = Math.floor(height / 0.42);
  for (let i = 1; i <= rungCount; i++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.56, 8), steelMat);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, i * 0.42, 0);
    g.add(rung);
  }
  const topMarker = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.08, 0.08), beaconMat);
  topMarker.position.set(0, height - 0.14, 0.05);
  g.add(topMarker);
  const bottomMarker = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 0.08), beaconMat);
  bottomMarker.position.set(0, 0.35, 0.05);
  g.add(bottomMarker);
  return g;
}

/**
 * Reconstructed Hard-Light & Steel Echo Skybridge (spans West Balcony <-> East Overpass at y = 5.4m).
 */
export function createEchoSkybridgeModel(): THREE.Group {
  const g = new THREE.Group();
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x263544,
    emissive: 0x164e63,
    emissiveIntensity: 0.45,
    roughness: 0.38,
    metalness: 0.65,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x5eead4,
    emissive: 0x22d3ee,
    emissiveIntensity: 1.6,
    transparent: true,
    opacity: 0.82,
    roughness: 0.15,
  });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(20.6, 0.28, 4.1), deckMat);
  deck.position.y = -0.14;
  deck.receiveShadow = true;
  g.add(deck);

  for (const rz of [-1.95, 1.95]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.08, 0.08), railMat);
    rail.position.set(0, 0.92, rz);
    g.add(rail);
    for (let x = -9; x <= 9; x += 3) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 0.08), railMat);
      post.position.set(x, 0.46, rz);
      g.add(post);
    }
  }
  return g;
}

/**
 * Act 2 Echo Core Vault Centerpiece — Zero-Point Consciousness Lattice Core.
 */
export function createZeroPointCoreModel(): {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  crystal: THREE.Mesh;
} {
  const group = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x18212c, roughness: 0.4, metalness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc2984e, roughness: 0.24, metalness: 0.88 });

  const dais = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.55, 24), darkMat);
  dais.position.y = 0.275;
  dais.receiveShadow = true;
  group.add(dais);

  const floorHalo = new THREE.Mesh(
    new THREE.RingGeometry(2.6, 3.25, 32),
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.5,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  floorHalo.rotation.x = -Math.PI / 2;
  floorHalo.position.y = 0.57;
  group.add(floorHalo);

  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.11, 14, 40), brassMat);
  outerRing.position.y = 3.55;
  group.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.75, 0.08, 12, 32),
    new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );
  innerRing.position.y = 3.55;
  group.add(innerRing);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.95, 1),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 2.2,
      roughness: 0.1,
      metalness: 0.2,
    }),
  );
  crystal.position.y = 3.55;
  group.add(crystal);

  return { group, outerRing, innerRing, crystal };
}

/**
 * Old Relay Safehouse interior furniture: Fuse/Calibration Terminal, Stash Locker, Evidence Pinboard & Warm Lamp.
 */
export function createSafehouseInteriorModel(): {
  group: THREE.Group;
  statusLamp: THREE.Mesh;
  warmLampBulb: THREE.Mesh;
} {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2a333d, roughness: 0.48, metalness: 0.7 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4b3b2d, roughness: 0.85, metalness: 0.08 });
  const clothMat = new THREE.MeshStandardMaterial({ color: 0x3b4d5c, roughness: 0.9, metalness: 0.02 });

  // Calibration Workbench & Fuse Terminal (against West interior wall)
  const desk = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.92, 2.4), woodMat);
  desk.position.set(-2.9, 0.46, 0.2);
  desk.castShadow = true;
  desk.receiveShadow = true;
  group.add(desk);

  const terminalBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.72, 0.88), steelMat);
  terminalBody.position.set(-3.15, 1.28, 0.2);
  group.add(terminalBody);

  const statusLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.22, 0.62),
    new THREE.MeshStandardMaterial({
      color: 0xe09f3e,
      emissive: 0xe09f3e,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );
  statusLamp.position.set(-2.92, 1.32, 0.2);
  group.add(statusLamp);

  // Storage Stash Locker (North-West corner)
  const locker = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.1, 1.15), steelMat);
  locker.position.set(-2.95, 1.05, -3.4);
  locker.castShadow = true;
  group.add(locker);

  // Eve's Investigation Pinboard mounted on North wall
  const boardFrame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.35, 0.09), woodMat);
  boardFrame.position.set(0.1, 1.75, -4.45);
  group.add(boardFrame);
  const pinMat = new THREE.MeshStandardMaterial({
    color: 0xa78bfa,
    emissive: 0x8b5cf6,
    emissiveIntensity: 1.1,
    roughness: 0.3,
  });
  for (const [px, py] of [
    [-0.72, 1.92],
    [0.08, 1.62],
    [0.78, 1.88],
  ]) {
    const note = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.04), pinMat);
    note.position.set(px, py, -4.39);
    group.add(note);
  }

  // Field Cot against South interior wall
  const cotFrame = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.38, 0.92), steelMat);
  cotFrame.position.set(-1.3, 0.19, 3.6);
  group.add(cotFrame);
  const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.16, 0.82), clothMat);
  mattress.position.set(-1.3, 0.44, 3.6);
  group.add(mattress);

  // Overhead Warm Tungsten Hanging Lamp
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 6), steelMat);
  cord.position.set(0, 3.35, 0);
  group.add(cord);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.24, 12, 1, true), steelMat);
  shade.position.set(0, 2.95, 0);
  group.add(shade);
  const warmLampBulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffd599,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.6,
      roughness: 0.2,
    }),
  );
  warmLampBulb.position.set(0, 2.86, 0);
  group.add(warmLampBulb);

  return { group, statusLamp, warmLampBulb };
}

/**
 * Echo Projection [5]: Hard-light ramp bridging Safehouse plaza up to the West Apartment Balcony (y = 1.8 -> 5.4).
 */
export function createEchoProjectionRampModel(): THREE.Group {
  const g = new THREE.Group();
  const rampLen = Math.hypot(6.7, 3.6);
  const slopeAngle = Math.atan2(3.6, 6.7);

  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x2dd4bf,
    emissive: 0x14b8a6,
    emissiveIntensity: 1.15,
    transparent: true,
    opacity: 0.56,
    roughness: 0.15,
    metalness: 0.25,
    side: THREE.DoubleSide,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x99f6e4,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 0.88,
    roughness: 0.1,
  });

  const slopeGroup = new THREE.Group();
  slopeGroup.rotation.x = slopeAngle;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, rampLen), deckMat);
  slopeGroup.add(deck);

  for (const sx of [-1.72, 1.72]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, rampLen), railMat);
    rail.position.set(sx, 0.45, 0);
    slopeGroup.add(rail);
  }

  for (let i = -3; i <= 3; i++) {
    const tread = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.04, 0.14), railMat);
    tread.position.set(0, 0.1, i * 1.0);
    slopeGroup.add(tread);
  }

  g.add(slopeGroup);
  return g;
}

/**
 * Glowing Investigation Clue / Eve Composite Memory Evidence Artifact.
 */
export function createInvestigationClueProp(accentHex = 0xa78bfa): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.34, 0.12, 14),
    new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.4, metalness: 0.75 }),
  );
  base.position.y = 0.06;
  g.add(base);

  const holo = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 1),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 1.85,
      roughness: 0.15,
      transparent: true,
      opacity: 0.9,
    }),
  );
  holo.position.y = 0.68;
  g.add(holo);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.36, 0.025, 8, 22),
    new THREE.MeshStandardMaterial({
      color: 0xe9d5ff,
      emissive: accentHex,
      emissiveIntensity: 1.5,
      roughness: 0.2,
    }),
  );
  ring.rotation.x = Math.PI / 2.2;
  ring.position.y = 0.68;
  g.add(ring);

  return g;
}

/**
 * Movable Companion Marcus Rig (activated when player recruits Marcus to explore the Forgotten City).
 */
export function createCompanionMarcusRig(contactShadowMap: THREE.Texture): {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  muzzlePoint: THREE.Object3D;
} {
  const root = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0x62503e, roughness: 0.86, metalness: 0.06 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x262c32, roughness: 0.88, metalness: 0.08 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb88664, roughness: 0.64, metalness: 0.02 });
  const rifleMat = new THREE.MeshStandardMaterial({ color: 0x262d36, roughness: 0.32, metalness: 0.84 });

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.54, 16),
    new THREE.MeshBasicMaterial({ map: contactShadowMap, transparent: true, opacity: 0.42, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  root.add(shadow);

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.56, 6, 10), pantsMat);
  leftLeg.position.set(-0.12, 0.44, 0);
  leftLeg.castShadow = true;
  bodyPivot.add(leftLeg);

  const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.56, 6, 10), pantsMat);
  rightLeg.position.set(0.12, 0.44, 0);
  rightLeg.castShadow = true;
  bodyPivot.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42, 8, 12), coatMat);
  torso.scale.set(1.12, 1, 0.78);
  torso.position.y = 1.12;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat);
  head.scale.set(0.94, 1.06, 0.98);
  head.position.y = 1.58;
  bodyPivot.add(head);

  const beanie = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    new THREE.MeshStandardMaterial({ color: 0x2d3a36, roughness: 0.92 }),
  );
  beanie.position.y = 1.61;
  bodyPivot.add(beanie);

  // Ready Pulse Carbine pointing forward (-Z)
  const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.72), rifleMat);
  rifle.position.set(0.24, 1.18, -0.34);
  bodyPivot.add(rifle);
  const coil = new THREE.Mesh(
    new THREE.BoxGeometry(0.084, 0.035, 0.24),
    new THREE.MeshStandardMaterial({ color: 0xe09f3e, emissive: 0xe09f3e, emissiveIntensity: 1.5 }),
  );
  coil.position.set(0.24, 1.21, -0.45);
  bodyPivot.add(coil);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0.24, 1.2, -0.74);
  bodyPivot.add(muzzlePoint);

  root.visible = false;
  return { root, bodyPivot, leftLeg, rightLeg, muzzlePoint };
}

