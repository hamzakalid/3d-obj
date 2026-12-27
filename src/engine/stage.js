// Renderer, lights, floor and camera.
import * as THREE from 'three/webgpu';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

export class Stage {
  constructor(canvas, {forceWebGL = false} = {}) {
    this.renderer = new THREE.WebGPURenderer({canvas, antialias: true, forceWebGL, alpha: false});
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, .05, 50);
    this.camera.position.set(0, 1.2, 4.6);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, .92, 0);
    this.controls.enableDamping = true;
  }

  async init() {
    await this.renderer.init();
    this.webgpu = this.renderer.backend.isWebGPUBackend === true;
    const {scene} = this;
    scene.background = new THREE.Color('#dfe3e6');
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
    scene.environmentIntensity = .55;
    const key = this.key = new THREE.DirectionalLight('#fff3e4', 2.4);
    key.position.set(1.6, 3.4, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, {left: -1.3, right: 1.3, top: 2.3, bottom: -.6, near: .5, far: 8});
    key.shadow.bias = -.0004;
    key.shadow.normalBias = .012;
    key.shadow.radius = 4;
    const rim = new THREE.DirectionalLight('#cfe0ff', 1.3);
    rim.position.set(-2.2, 2.6, -2.4);
    scene.add(key, key.target, rim);
    key.target.position.set(0, .9, 0);
    const floor = this.floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64),
      new THREE.MeshStandardMaterial({color: '#d3d8db', roughness: .95}));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    this.resize();
    return this;
  }

  resize() {
    const {clientWidth: w, clientHeight: h} = this.renderer.domElement;
    this.renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  render() {
    this.controls.update();
    return this.renderer.render(this.scene, this.camera);
  }
}
