import * as THREE from 'three';

export interface ProceduralTexturePack {
  labFloorMap: THREE.CanvasTexture;
  labFloorBump: THREE.CanvasTexture;
  labFloorRough: THREE.CanvasTexture;
  labWallMap: THREE.CanvasTexture;
  labWallBump: THREE.CanvasTexture;
  cityGroundMap: THREE.CanvasTexture;
  cityGroundBump: THREE.CanvasTexture;
  ruinMasonryMap: THREE.CanvasTexture;
  ruinMasonryBump: THREE.CanvasTexture;
  armorBump: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  skyDomeMap: THREE.CanvasTexture;
  steelDoorMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  footprintMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 8));

  // 1. Concrete Laboratory Floor (Color + Bump + Roughness puddle sheen)
  const [labFloorC, lfCtx] = makeCanvas(512);
  lfCtx.fillStyle = '#313a43';
  lfCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 38 + Math.floor(Math.random() * 34);
    lfCtx.fillStyle = `rgb(${v},${v + 5},${v + 10})`;
    lfCtx.fillRect(x, y, 2, 2);
  }
  // Subtle damp concrete stain patches
  for (let p = 0; p < 5; p++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    const g = lfCtx.createRadialGradient(px, py, 8, px, py, 68);
    g.addColorStop(0, 'rgba(18, 25, 32, 0.35)');
    g.addColorStop(1, 'rgba(18, 25, 32, 0)');
    lfCtx.fillStyle = g;
    lfCtx.fillRect(0, 0, 512, 512);
  }
  lfCtx.strokeStyle = '#181e24';
  lfCtx.lineWidth = 4;
  for (let g = 0; g <= 512; g += 128) {
    lfCtx.beginPath();
    lfCtx.moveTo(g, 0);
    lfCtx.lineTo(g, 512);
    lfCtx.stroke();
    lfCtx.beginPath();
    lfCtx.moveTo(0, g);
    lfCtx.lineTo(512, g);
    lfCtx.stroke();
  }
  // Panel corner bolts & subtle safety micro-markers
  lfCtx.fillStyle = '#52606e';
  for (let gx = 12; gx < 512; gx += 128) {
    for (let gy = 12; gy < 512; gy += 128) {
      lfCtx.fillRect(gx, gy, 4, 4);
      lfCtx.fillRect(gx + 100, gy + 100, 4, 4);
    }
  }
  lfCtx.fillStyle = 'rgba(224, 159, 62, 0.25)';
  lfCtx.fillRect(10, 10, 24, 5);
  lfCtx.fillRect(266, 266, 24, 5);

  const [labFloorBumpC, lfbCtx] = makeCanvas(256);
  lfbCtx.fillStyle = '#888888';
  lfbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2400; i++) {
    const v = 105 + Math.floor(Math.random() * 50);
    lfbCtx.fillStyle = `rgb(${v},${v},${v})`;
    lfbCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  lfbCtx.strokeStyle = '#1d1d1d';
  lfbCtx.lineWidth = 3;
  for (let g = 0; g <= 256; g += 64) {
    lfbCtx.beginPath();
    lfbCtx.moveTo(g, 0);
    lfbCtx.lineTo(g, 256);
    lfbCtx.stroke();
    lfbCtx.beginPath();
    lfbCtx.moveTo(0, g);
    lfbCtx.lineTo(256, g);
    lfbCtx.stroke();
  }

  const [labFloorRoughC, lfrCtx] = makeCanvas(256);
  lfrCtx.fillStyle = '#c4c4c4';
  lfrCtx.fillRect(0, 0, 256, 256);
  // Glossy damp reflection puddles (darker = smoother roughness)
  for (let p = 0; p < 6; p++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rg = lfrCtx.createRadialGradient(rx, ry, 4, rx, ry, 42);
    rg.addColorStop(0, '#383838');
    rg.addColorStop(1, 'rgba(196,196,196,0)');
    lfrCtx.fillStyle = rg;
    lfrCtx.fillRect(0, 0, 256, 256);
  }

  // 2. Lab Ribbed Architectural Wall
  const [labWallC, lwCtx] = makeCanvas(512);
  lwCtx.fillStyle = '#283039';
  lwCtx.fillRect(0, 0, 512, 512);
  lwCtx.fillStyle = '#1f262e';
  lwCtx.fillRect(0, 320, 512, 192);
  lwCtx.fillStyle = '#997138';
  lwCtx.fillRect(0, 312, 512, 9);
  lwCtx.strokeStyle = '#151a20';
  lwCtx.lineWidth = 5;
  for (let x = 0; x <= 512; x += 128) {
    lwCtx.beginPath();
    lwCtx.moveTo(x, 0);
    lwCtx.lineTo(x, 512);
    lwCtx.stroke();
  }
  for (let i = 0; i < 1800; i++) {
    const v = 32 + Math.floor(Math.random() * 28);
    lwCtx.fillStyle = `rgba(${v},${v + 4},${v + 9},0.36)`;
    lwCtx.fillRect(Math.random() * 512, Math.random() * 512, 3, 6);
  }

  // 2b. Lab Wall Bump Map (recessed panel seams, horizontal ribs & rivets)
  const [labWallBumpC, lwbCtx] = makeCanvas(256);
  lwbCtx.fillStyle = '#8a8a8a';
  lwbCtx.fillRect(0, 0, 256, 256);
  lwbCtx.fillStyle = '#525252';
  lwbCtx.fillRect(0, 156, 256, 6);
  lwbCtx.strokeStyle = '#1c1c1c';
  lwbCtx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 64) {
    lwbCtx.beginPath();
    lwbCtx.moveTo(x, 0);
    lwbCtx.lineTo(x, 256);
    lwbCtx.stroke();
  }
  lwbCtx.fillStyle = '#d0d0d0';
  for (let x = 8; x < 256; x += 64) {
    lwbCtx.fillRect(x, 12, 3, 3);
    lwbCtx.fillRect(x + 44, 12, 3, 3);
    lwbCtx.fillRect(x, 174, 3, 3);
    lwbCtx.fillRect(x + 44, 174, 3, 3);
  }
  for (let i = 0; i < 1600; i++) {
    const v = 112 + Math.floor(Math.random() * 44);
    lwbCtx.fillStyle = `rgb(${v},${v},${v})`;
    lwbCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // 3. Reclaimed Forgotten City Asphalt & Moss Terrain
  const [cityC, cCtx] = makeCanvas(512);
  cCtx.fillStyle = '#3c433e';
  cCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 7000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const isMoss = Math.random() < 0.3;
    if (isMoss) {
      cCtx.fillStyle = `rgb(${44 + Math.floor(Math.random() * 26)},${68 + Math.floor(Math.random() * 36)},${42 + Math.floor(Math.random() * 18)})`;
    } else {
      const g = 50 + Math.floor(Math.random() * 38);
      cCtx.fillStyle = `rgb(${g},${g + 2},${g})`;
    }
    cCtx.fillRect(x, y, 3, 3);
  }
  cCtx.strokeStyle = '#1f2320';
  cCtx.lineWidth = 2;
  for (let k = 0; k < 14; k++) {
    cCtx.beginPath();
    let cx = Math.random() * 512;
    let cy = Math.random() * 512;
    cCtx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (Math.random() - 0.5) * 48;
      cy += (Math.random() - 0.5) * 48;
      cCtx.lineTo(cx, cy);
    }
    cCtx.stroke();
  }

  const [cityBumpC, cbCtx] = makeCanvas(256);
  cbCtx.fillStyle = '#808080';
  cbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3400; i++) {
    const v = 86 + Math.floor(Math.random() * 88);
    cbCtx.fillStyle = `rgb(${v},${v},${v})`;
    cbCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // 4. Weathered Ruined Concrete Building Masonry with Overgrown Moss
  const [masonryC, mCtx] = makeCanvas(512);
  mCtx.fillStyle = '#474e53';
  mCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 64) {
    mCtx.fillStyle = '#2d3338';
    mCtx.fillRect(0, y, 512, 4);
    for (let x = (y % 128 === 0 ? 0 : 64); x < 512; x += 128) {
      mCtx.fillRect(x, y, 4, 64);
    }
  }
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const moss = y > 280 && Math.random() < 0.35;
    mCtx.fillStyle = moss ? 'rgba(56, 86, 52, 0.55)' : 'rgba(36, 41, 46, 0.35)';
    mCtx.fillRect(x, y, 4, 5);
  }

  // 4b. Ruined Masonry Deep Mortar & Cracked Concrete Bump Map
  const [masonryBumpC, mbCtx] = makeCanvas(256);
  mbCtx.fillStyle = '#929292';
  mbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    mbCtx.fillStyle = '#242424';
    mbCtx.fillRect(0, y, 256, 3);
    for (let x = (y % 64 === 0 ? 0 : 32); x < 256; x += 64) {
      mbCtx.fillRect(x, y, 3, 32);
    }
  }
  for (let i = 0; i < 2200; i++) {
    const v = 90 + Math.floor(Math.random() * 80);
    mbCtx.fillStyle = `rgb(${v},${v},${v})`;
    mbCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // 4c. Brushed Forged Armor Micro-Scratch Bump Map
  const [armorBumpC, abCtx] = makeCanvas(256);
  abCtx.fillStyle = '#808080';
  abCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const v = 110 + Math.floor(Math.random() * 38);
    abCtx.fillStyle = `rgb(${v},${v},${v})`;
    abCtx.fillRect(0, y, 256, 1);
  }
  abCtx.strokeStyle = '#3c3c3c';
  abCtx.lineWidth = 1;
  for (let s = 0; s < 24; s++) {
    const sx = Math.random() * 256;
    const sy = Math.random() * 256;
    abCtx.beginPath();
    abCtx.moveTo(sx, sy);
    abCtx.lineTo(sx + (Math.random() - 0.5) * 46, sy + (Math.random() - 0.5) * 18);
    abCtx.stroke();
  }

  // 4d. Woven Tactical Fabric & Leather Grain Bump Map
  const [fabricBumpC, fbCtx] = makeCanvas(128);
  fbCtx.fillStyle = '#7e7e7e';
  fbCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const bright = ((x + y) / 4) % 2 === 0;
      fbCtx.fillStyle = bright ? '#989898' : '#646464';
      fbCtx.fillRect(x, y, 2, 2);
    }
  }

  // 5. Procedural Atmospheric Twilight Sky Dome (Forgotten City Horizon)
  const [skyC, skCtx] = makeCanvas(512, 256);
  const skyGrad = skCtx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0.0, '#0d1824');
  skyGrad.addColorStop(0.38, '#1e3242');
  skyGrad.addColorStop(0.62, '#3d5360');
  skyGrad.addColorStop(0.78, '#8d6c56');
  skyGrad.addColorStop(0.92, '#3c4850');
  skyGrad.addColorStop(1.0, '#2a363f');
  skCtx.fillStyle = skyGrad;
  skCtx.fillRect(0, 0, 512, 256);
  // Subtle drifted twilight cloud bands
  for (let c = 0; c < 18; c++) {
    const cx = Math.random() * 512;
    const cy = 48 + Math.random() * 115;
    const cw = 70 + Math.random() * 130;
    const ch = 8 + Math.random() * 16;
    skCtx.fillStyle = cy > 130 ? 'rgba(232, 174, 122, 0.14)' : 'rgba(170, 198, 220, 0.1)';
    skCtx.beginPath();
    skCtx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    skCtx.fill();
  }

  // 6. Armored Blast Door Brushed Steel with Hazard Chevron
  const [doorC, dCtx] = makeCanvas(512);
  dCtx.fillStyle = '#3d4650';
  dCtx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) {
    const v = 54 + Math.floor(Math.random() * 22);
    dCtx.fillStyle = `rgba(${v},${v + 6},${v + 12},0.45)`;
    dCtx.fillRect(0, y, 512, 1);
  }
  dCtx.fillStyle = '#262d35';
  dCtx.fillRect(28, 36, 456, 44);
  dCtx.fillRect(28, 424, 456, 44);
  dCtx.save();
  dCtx.beginPath();
  dCtx.rect(0, 472, 512, 40);
  dCtx.clip();
  dCtx.fillStyle = '#b9832f';
  dCtx.fillRect(0, 472, 512, 40);
  dCtx.fillStyle = '#1b1f24';
  for (let x = -40; x < 560; x += 48) {
    dCtx.beginPath();
    dCtx.moveTo(x, 512);
    dCtx.lineTo(x + 24, 512);
    dCtx.lineTo(x + 48, 472);
    dCtx.lineTo(x + 24, 472);
    dCtx.closePath();
    dCtx.fill();
  }
  dCtx.restore();
  dCtx.fillStyle = '#d4dde6';
  dCtx.font = 'bold 42px monospace';
  dCtx.textAlign = 'center';
  dCtx.fillText('SECTOR 07', 256, 240);
  dCtx.fillStyle = '#e09f3e';
  dCtx.font = 'bold 24px monospace';
  dCtx.fillText('SURFACE BREACH LOCK', 256, 282);

  // 7. Soft Radial Contact Shadow Disc
  const [shadowC, sCtx] = makeCanvas(128);
  const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 128, 128);

  // 8. Glowing Echo Boot Footprint Decal
  const [footC, fCtx] = makeCanvas(128);
  fCtx.clearRect(0, 0, 128, 128);
  const fGrad = fCtx.createRadialGradient(64, 56, 6, 64, 64, 56);
  fGrad.addColorStop(0, 'rgba(94, 234, 212, 0.95)');
  fGrad.addColorStop(0.65, 'rgba(56, 189, 248, 0.55)');
  fGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  fCtx.fillStyle = fGrad;
  fCtx.beginPath();
  fCtx.ellipse(64, 42, 22, 30, 0, 0, Math.PI * 2);
  fCtx.fill();
  fCtx.beginPath();
  fCtx.ellipse(64, 94, 17, 20, 0, 0, Math.PI * 2);
  fCtx.fill();

  const labFloorMap = configureTexture(labFloorC, true, aniso, 8, 10);
  const labFloorBump = configureTexture(labFloorBumpC, false, aniso, 8, 10);
  const labFloorRough = configureTexture(labFloorRoughC, false, aniso, 8, 10);
  const labWallMap = configureTexture(labWallC, true, aniso, 4, 1);
  const labWallBump = configureTexture(labWallBumpC, false, aniso, 4, 1);
  const cityGroundMap = configureTexture(cityC, true, aniso, 22, 22);
  const cityGroundBump = configureTexture(cityBumpC, false, aniso, 22, 22);
  const ruinMasonryMap = configureTexture(masonryC, true, aniso, 2, 2);
  const ruinMasonryBump = configureTexture(masonryBumpC, false, aniso, 2, 2);
  const armorBump = configureTexture(armorBumpC, false, aniso, 2, 2);
  const fabricBump = configureTexture(fabricBumpC, false, aniso, 4, 4);
  const skyDomeMap = configureTexture(skyC, true, aniso, 1, 1);
  skyDomeMap.wrapS = THREE.ClampToEdgeWrapping;
  skyDomeMap.wrapT = THREE.ClampToEdgeWrapping;
  const steelDoorMap = configureTexture(doorC, true, aniso, 1, 1);

  const contactShadowMap = new THREE.CanvasTexture(shadowC);
  contactShadowMap.colorSpace = THREE.SRGBColorSpace;
  contactShadowMap.needsUpdate = true;

  const footprintMap = new THREE.CanvasTexture(footC);
  footprintMap.colorSpace = THREE.SRGBColorSpace;
  footprintMap.needsUpdate = true;

  return {
    labFloorMap,
    labFloorBump,
    labFloorRough,
    labWallMap,
    labWallBump,
    cityGroundMap,
    cityGroundBump,
    ruinMasonryMap,
    ruinMasonryBump,
    armorBump,
    fabricBump,
    skyDomeMap,
    steelDoorMap,
    contactShadowMap,
    footprintMap,
    dispose: () => {
      labFloorMap.dispose();
      labFloorBump.dispose();
      labFloorRough.dispose();
      labWallMap.dispose();
      labWallBump.dispose();
      cityGroundMap.dispose();
      cityGroundBump.dispose();
      ruinMasonryMap.dispose();
      ruinMasonryBump.dispose();
      armorBump.dispose();
      fabricBump.dispose();
      skyDomeMap.dispose();
      steelDoorMap.dispose();
      contactShadowMap.dispose();
      footprintMap.dispose();
    },
  };
}
