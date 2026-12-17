import * as THREE from 'three';
import type { QualityPreset, RegionId } from '../types';

export interface StreamChunk {
  id: string;
  region: RegionId;
  center: THREE.Vector3;
  radius: number;
  root?: THREE.Object3D;
  lights?: THREE.Light[];
  alwaysVisible?: boolean;
  visible: boolean;
}

export interface StreamUpdateResult {
  visibleChunks: number;
  totalChunks: number;
  visibleIds: string[];
}

export function getStreamViewDistance(quality: QualityPreset): number {
  if (quality === 'low') return 56;
  if (quality === 'medium') return 88;
  return 132;
}

export function areRegionsConnected(current: RegionId, target: RegionId): boolean {
  if (current === target) return true;
  if (current === 'facility') return target === 'forgotten_city';
  if (current === 'forgotten_city') {
    return (
      target === 'facility' ||
      target === 'safehouse' ||
      target === 'underground_tunnel' ||
      target === 'echo_vault'
    );
  }
  if (current === 'safehouse' || current === 'underground_tunnel' || current === 'echo_vault') {
    return target === 'forgotten_city';
  }
  return false;
}

export class WorldStreamer {
  private readonly chunks: StreamChunk[] = [];
  private readonly frustum = new THREE.Frustum();
  private readonly projScreenMatrix = new THREE.Matrix4();
  private readonly tempSphere = new THREE.Sphere();
  private readonly tempAhead = new THREE.Vector3();

  public registerChunk(chunk: Omit<StreamChunk, 'visible'>): StreamChunk {
    const entry: StreamChunk = { ...chunk, visible: true };
    this.chunks.push(entry);
    return entry;
  }

  public getChunkCount(): number {
    return this.chunks.length;
  }

  public update(params: {
    camera: THREE.PerspectiveCamera;
    playerPos: { x: number; y: number; z: number };
    playerVelocity: { x: number; z: number };
    currentRegion: RegionId;
    quality: QualityPreset;
  }): StreamUpdateResult {
    params.camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(
      params.camera.projectionMatrix,
      params.camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    const maxDist = getStreamViewDistance(params.quality);
    const speed = Math.hypot(params.playerVelocity.x, params.playerVelocity.z);
    const lookAheadDist = Math.min(14, speed * 1.9);
    const aheadX =
      speed > 0.25 ? params.playerPos.x + (params.playerVelocity.x / speed) * lookAheadDist : params.playerPos.x;
    const aheadZ =
      speed > 0.25 ? params.playerPos.z + (params.playerVelocity.z / speed) * lookAheadDist : params.playerPos.z;
    this.tempAhead.set(aheadX, params.playerPos.y + 1.4, aheadZ);

    let visibleChunks = 0;
    const visibleIds: string[] = [];

    for (let i = 0; i < this.chunks.length; i++) {
      const chunk = this.chunks[i];
      let shouldShow = Boolean(chunk.alwaysVisible);

      if (!shouldShow && areRegionsConnected(params.currentRegion, chunk.region)) {
        const distToPlayer = Math.hypot(
          chunk.center.x - params.playerPos.x,
          chunk.center.z - params.playerPos.z,
        );
        const distToAhead = Math.hypot(
          chunk.center.x - this.tempAhead.x,
          chunk.center.z - this.tempAhead.z,
        );

        // Immediate proximity bubble so nearby geometry/interiors never pop
        if (distToPlayer <= chunk.radius + 16) {
          shouldShow = true;
        } else if (distToPlayer <= maxDist + chunk.radius) {
          // Movement-driven look-ahead cone OR camera view frustum
          if (distToAhead <= chunk.radius + 15) {
            shouldShow = true;
          } else {
            this.tempSphere.center.copy(chunk.center);
            this.tempSphere.radius = chunk.radius;
            shouldShow = this.frustum.intersectsSphere(this.tempSphere);
          }
        }
      }

      if (chunk.visible !== shouldShow) {
        chunk.visible = shouldShow;
        if (chunk.root) {
          chunk.root.visible = shouldShow;
        }
        if (chunk.lights) {
          for (let l = 0; l < chunk.lights.length; l++) {
            chunk.lights[l].visible = shouldShow;
          }
        }
      }

      if (chunk.visible) {
        visibleChunks += 1;
        visibleIds.push(chunk.id);
      }
    }

    return {
      visibleChunks,
      totalChunks: this.chunks.length,
      visibleIds,
    };
  }
}
