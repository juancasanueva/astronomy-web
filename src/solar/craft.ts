import { AmbientLight, Color, DirectionalLight, Group, HemisphereLight, Mesh, type MeshStandardMaterial, Quaternion, Vector3, Vector4 } from 'three';
import { model } from '../core/assets';
import { SLOT } from './glsl';

const UP = new Vector3(0, 1, 0);

/** Voyager 1 in kilometres, its antenna turned towards the Earth. */
export class Craft {
  readonly group = new Group();
  readonly lights = new Group();
  readonly slot = { value: new Vector4(0.001, 1, 0, 1) };
  private readonly sun = new DirectionalLight(new Color(1, 0.95, 0.88), 7);
  private ready?: Promise<void>;

  constructor() {
    // starlight, stretched so that the shaded side can be read
    this.lights.add(this.sun, this.sun.target, new HemisphereLight(new Color(0.5, 0.62, 0.95), new Color(0.75, 0.52, 0.36), 1.5), new AmbientLight(0xffffff, 0.22));
    this.group.visible = false;
  }

  load(): Promise<void> {
    this.ready ??= model('voyager.glb').then((gltf) => {
      gltf.scene.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        m.frustumCulled = false;
        const mat = (m.material = (m.material as MeshStandardMaterial).clone());
        // no room to reflect out here: polished metal would be black
        mat.metalness *= 0.35;
        mat.onBeforeCompile = (s) => {
          s.uniforms.uSlot = this.slot;
          s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SLOT}`).replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = slotted(mvPosition);');
        };
      });
      gltf.scene.scale.setScalar(0.001);
      this.group.add(gltf.scene);
    });
    return this.ready;
  }

  update(at: Vector3, eye: Vector3, earth: Vector3, slot: Vector4 | undefined, order: number) {
    this.group.visible = !!slot && this.group.children.length > 0;
    this.lights.visible = this.group.visible;
    if (!slot) return;
    this.slot.value.copy(slot);
    this.group.position.copy(at).sub(eye);
    this.group.quaternion.copy(new Quaternion().setFromUnitVectors(UP, earth.clone().sub(at).normalize()));
    this.sun.position.copy(at).normalize().negate();
    this.group.traverse((o) => (o.renderOrder = order));
  }
}
