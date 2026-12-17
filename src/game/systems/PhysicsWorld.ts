import * as CANNON from 'cannon-es';
import type * as THREE from 'three';

export interface PhysicsSoundEvent {
  x: number;
  y: number;
  z: number;
  intensity: number;
  sourceId: string;
}

export interface DynamicPhysicsProp {
  id: string;
  body: CANNON.Body;
  mesh?: THREE.Object3D;
  halfHeight: number;
  lastSpeed: number;
  lastImpactAt: number;
}

export class PhysicsWorld {
  public readonly world: CANNON.World;
  private readonly defaultMat: CANNON.Material;
  private readonly dynamicProps = new Map<string, DynamicPhysicsProp>();
  private readonly pendingSounds: PhysicsSoundEvent[] = [];
  private elapsed = 0;

  constructor(gravityY = -18) {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, gravityY, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;

    this.defaultMat = new CANNON.Material('worldDefault');
    const contact = new CANNON.ContactMaterial(this.defaultMat, this.defaultMat, {
      friction: 0.52,
      restitution: 0.24,
    });
    this.world.addContactMaterial(contact);
    this.world.defaultContactMaterial = contact;

    // Infinite baseline ground plane at y = 0 for Sector 07 & Vault
    const groundBody = new CANNON.Body({
      mass: 0,
      material: this.defaultMat,
      shape: new CANNON.Plane(),
    });
    groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(groundBody);
  }

  public addStaticBox(
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    height = 4,
    baseY = 0,
  ): CANNON.Body {
    const hx = Math.max(0.05, (maxX - minX) * 0.5);
    const hz = Math.max(0.05, (maxZ - minZ) * 0.5);
    const hy = Math.max(0.05, height * 0.5);
    const body = new CANNON.Body({
      mass: 0,
      material: this.defaultMat,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
      position: new CANNON.Vec3((minX + maxX) * 0.5, baseY + hy, (minZ + maxZ) * 0.5),
    });
    this.world.addBody(body);
    return body;
  }

  public addDynamicBox(
    id: string,
    mass: number,
    pos: { x: number; y: number; z: number },
    halfExtents: { x: number; y: number; z: number },
    mesh?: THREE.Object3D,
  ): DynamicPhysicsProp {
    const body = new CANNON.Body({
      mass,
      material: this.defaultMat,
      shape: new CANNON.Box(new CANNON.Vec3(halfExtents.x, halfExtents.y, halfExtents.z)),
      position: new CANNON.Vec3(pos.x, pos.y, pos.z),
      linearDamping: 0.28,
      angularDamping: 0.38,
    });
    body.sleepSpeedLimit = 0.14;
    body.sleepTimeLimit = 0.9;
    return this.registerDynamicProp(id, body, halfExtents.y, mesh);
  }

  public addDynamicCylinder(
    id: string,
    mass: number,
    pos: { x: number; y: number; z: number },
    radius: number,
    height: number,
    mesh?: THREE.Object3D,
  ): DynamicPhysicsProp {
    const body = new CANNON.Body({
      mass,
      material: this.defaultMat,
      shape: new CANNON.Cylinder(radius, radius, height, 10),
      position: new CANNON.Vec3(pos.x, pos.y, pos.z),
      linearDamping: 0.24,
      angularDamping: 0.34,
    });
    body.sleepSpeedLimit = 0.14;
    body.sleepTimeLimit = 0.9;
    return this.registerDynamicProp(id, body, height * 0.5, mesh);
  }

  private registerDynamicProp(
    id: string,
    body: CANNON.Body,
    halfHeight: number,
    mesh?: THREE.Object3D,
  ): DynamicPhysicsProp {
    const prop: DynamicPhysicsProp = {
      id,
      body,
      mesh,
      halfHeight,
      lastSpeed: 0,
      lastImpactAt: -10,
    };
    body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
      const impact = Math.abs(ev.contact.getImpactVelocityAlongNormal());
      if (impact >= 2.2 && this.elapsed - prop.lastImpactAt >= 0.35) {
        prop.lastImpactAt = this.elapsed;
        this.pendingSounds.push({
          x: body.position.x,
          y: body.position.y,
          z: body.position.z,
          intensity: Math.min(1, impact / 9),
          sourceId: id,
        });
      }
    });
    this.world.addBody(body);
    this.dynamicProps.set(id, prop);
    return prop;
  }

  public getProp(id: string): DynamicPhysicsProp | undefined {
    return this.dynamicProps.get(id);
  }

  public getAllProps(): DynamicPhysicsProp[] {
    return Array.from(this.dynamicProps.values());
  }

  public applyImpulse(id: string, ix: number, iy: number, iz: number): boolean {
    const prop = this.dynamicProps.get(id);
    if (!prop) return false;
    prop.body.wakeUp();
    prop.body.applyImpulse(
      new CANNON.Vec3(ix, iy, iz),
      new CANNON.Vec3(0, prop.halfHeight * 0.35, 0),
    );
    return true;
  }

  public pushNearbyProps(
    originX: number,
    originY: number,
    originZ: number,
    radius: number,
    force: number,
    dirX?: number,
    dirZ?: number,
  ): number {
    let pushed = 0;
    const rSq = radius * radius;
    for (const prop of this.dynamicProps.values()) {
      const dx = prop.body.position.x - originX;
      const dy = prop.body.position.y - originY;
      const dz = prop.body.position.z - originZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > rSq) continue;
      const dist = Math.max(0.25, Math.sqrt(distSq));
      const falloff = 1 - dist / radius;
      const nx = dirX !== undefined ? dirX : dx / dist;
      const nz = dirZ !== undefined ? dirZ : dz / dist;
      prop.body.wakeUp();
      prop.body.applyImpulse(
        new CANNON.Vec3(nx * force * (0.55 + falloff * 0.65), force * 0.28, nz * force * (0.55 + falloff * 0.65)),
        new CANNON.Vec3(0, prop.halfHeight * 0.25, 0),
      );
      pushed += 1;
    }
    return pushed;
  }

  public step(
    dt: number,
    groundHeightFn?: (x: number, z: number) => number,
  ): PhysicsSoundEvent[] {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    if (clampedDt <= 0) return [];
    this.elapsed += clampedDt;
    this.world.step(1 / 60, clampedDt, 2);

    for (const prop of this.dynamicProps.values()) {
      const b = prop.body;
      if (groundHeightFn) {
        const floorY = groundHeightFn(b.position.x, b.position.z) + prop.halfHeight;
        if (b.position.y < floorY) {
          const downwardSpeed = -b.velocity.y;
          b.position.y = floorY;
          if (b.velocity.y < 0) {
            b.velocity.y = Math.abs(b.velocity.y) > 2.2 ? -b.velocity.y * 0.22 : 0;
          }
          // Apply ground friction on elevated city slabs where the y=0 plane doesn't touch
          b.velocity.x *= 0.88;
          b.velocity.z *= 0.88;
          if (downwardSpeed >= 2.3 && this.elapsed - prop.lastImpactAt >= 0.35) {
            prop.lastImpactAt = this.elapsed;
            this.pendingSounds.push({
              x: b.position.x,
              y: b.position.y,
              z: b.position.z,
              intensity: Math.min(1, downwardSpeed / 9),
              sourceId: prop.id,
            });
          }
        }
      }
      prop.lastSpeed = b.velocity.length();
      if (prop.mesh) {
        prop.mesh.position.set(b.position.x, b.position.y, b.position.z);
        prop.mesh.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      }
    }

    if (this.pendingSounds.length === 0) return [];
    const emitted = this.pendingSounds.splice(0, this.pendingSounds.length);
    return emitted;
  }
}
