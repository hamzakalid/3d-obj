// The photo studio around the character: softboxes as an environment map, and the
// soft dark patch where feet touch the floor.
import * as THREE from 'three/webgpu';
import {float, positionWorld, texture, uniform, uv, vec2, vec4} from 'three/tsl';

/** A dark room with softboxes, rendered once into an environment map. */
export function studioEnvironment(renderer) {
  const room = new THREE.Scene();
  const box = (color, power, w, h, position, look = [0, 1.2, 0]) => {
    const material = new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide});
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    panel.position.set(...position);
    panel.lookAt(...look);
    room.add(panel);
  };
  room.background = new THREE.Color('#8b9092').multiplyScalar(.34);
  box('#fff6ec', 9, 2.4, 3.2, [3.2, 3.0, 4.2]); // key softbox, front left of the person
  box('#eaf1ff', 1.7, 3.0, 4.0, [-5.0, 1.8, 2.6]); // wide fill
  box('#ffffff', 5, .7, 4.2, [-4.2, 2.2, -3.6]); // strip behind, for a clean edge
  box('#ffffff', 5, .7, 4.2, [4.4, 2.2, -3.4]);
  box('#ffffff', 2.4, 5, 5, [0, 6.5, 0], [0, 0, .01]); // overhead
  box('#f3ece4', .5, 12, 12, [0, -1.4, 0], [0, 5, .01]); // light coming back off the floor
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(room, .035, .1, 40, {position: new THREE.Vector3(0, 1.2, 0)});
  room.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  generator.dispose();
  return target.texture;
}

const SIZE = 256, WIDTH = 3.2, REACH = .5;

/** How close things are to the floor, seen from below, blurred and drawn as a shadow. */
export class ContactShadow {
  constructor() {
    const make = () => new THREE.RenderTarget(SIZE, SIZE, {depthBuffer: true});
    this.raw = make();
    this.half = make();
    this.soft = make();
    this.camera = new THREE.OrthographicCamera(-WIDTH / 2, WIDTH / 2, WIDTH / 2, -WIDTH / 2, 0, REACH);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(0, -.01, 0);
    this.camera.lookAt(0, 1, 0);

    this.depth = new THREE.NodeMaterial();
    this.depth.side = THREE.DoubleSide;
    this.depth.fragmentNode = vec4(positionWorld.y.div(REACH).oneMinus().clamp(0, 1).pow(3), 0, 0, 1);

    this.wide = this.pass(this.raw, [1, 0]);
    this.tall = this.pass(this.half, [0, 1]);

    const material = new THREE.MeshBasicNodeMaterial({transparent: true, depthWrite: false, toneMapped: false});
    this.strength = uniform(.62);
    material.colorNode = vec4(0, 0, 0, 1);
    material.opacityNode = texture(this.soft.texture, uv()).r.mul(this.strength);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, WIDTH), material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = .0015;
    this.mesh.renderOrder = -1;
    this.clear = new THREE.Color(0, 0, 0);
  }

  pass(source, [x, y]) {
    const material = new THREE.NodeMaterial(), taps = 8, sigma = 4.2;
    let sum = float(0), total = 0;
    for (let i = -taps; i <= taps; i++) {
      const w = Math.exp(-.5 * (i / sigma) ** 2);
      sum = sum.add(texture(source.texture, uv().add(vec2(x * i / SIZE, y * i / SIZE))).r.mul(w));
      total += w;
    }
    material.fragmentNode = vec4(sum.div(total), 0, 0, 1);
    return new THREE.QuadMesh(material);
  }

  update(renderer, scene, hide) {
    const seen = hide.filter(o => o.visible), {background, environment} = scene, old = renderer.getRenderTarget();
    seen.forEach(o => { o.visible = false; });
    scene.background = this.clear;
    scene.environment = null;
    scene.overrideMaterial = this.depth;
    renderer.setRenderTarget(this.raw);
    renderer.render(scene, this.camera);
    scene.overrideMaterial = null;
    Object.assign(scene, {background, environment});
    seen.forEach(o => { o.visible = true; });
    renderer.setRenderTarget(this.half);
    this.wide.render(renderer);
    renderer.setRenderTarget(this.soft);
    this.tall.render(renderer);
    renderer.setRenderTarget(old);
  }
}
