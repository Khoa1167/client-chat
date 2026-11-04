import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as ThreeVRM from '@pixiv/three-vrm';
import { createVRMAnimationClip, VRMAnimationLoaderPlugin } from '@pixiv/three-vrm-animation';
import { VrmIdleAnimator } from './vrmIdleAnimator';

// Bong bóng 72px chỉ cần ~30 FPS, hạ còn ~10 FPS khi không tương tác; dừng vẽ khi tab ẩn để tiết kiệm pin.
const MIN_FRAME_MS = 1000 / 30 - 2;
const IDLE_FRAME_MS = 1000 / 10 - 2;
const IDLE_AFTER_MS = 5000;
const MAX_DELTA = 0.1;

export class BotAvatarScene {
  constructor(containerElement) {
    this.container = containerElement;
    this.lastRenderAt = 0;
    this.lastActiveAt = performance.now();
    this.vrm = null;
    this.mixer = null;
    this.idleAnimator = null;
    this.clock = new THREE.Clock();
    this.frameId = null;
    this.destroyed = false;

    this.scene = new THREE.Scene();
    this.scene.background = null;

    const { clientWidth: width, clientHeight: height } = this.container;
    this.camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 20);
    this.camera.position.set(0, 1.2, 1.5);
    this.camera.lookAt(0, 1.2, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.container.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
    directionalLight.position.set(0.5, 2, 1);
    this.scene.add(directionalLight);

    this.resizeObserver = new ResizeObserver(() => this.onResize());
    this.resizeObserver.observe(this.container);

    this.container.addEventListener('pointermove', this.markActive);
    this.container.addEventListener('pointerdown', this.markActive);

    this.animate();
  }

  markActive = () => { this.lastActiveAt = performance.now(); };

  async loadModel(modelUrl) {
    const gltfLoader = new GLTFLoader();
    gltfLoader.register((parser) => new ThreeVRM.VRMLoaderPlugin(parser));

    const gltf = await gltfLoader.loadAsync(modelUrl);
    const vrm = gltf.userData.vrm;
    if (!vrm) throw new Error('File model không phải VRM hợp lệ');
    if (this.destroyed) {
      ThreeVRM.VRMUtils.deepDispose(vrm.scene);
      throw new DOMException('Avatar đã đóng', 'AbortError');
    }

    this.vrm = vrm;
    this.scene.add(this.vrm.scene);
    ThreeVRM.VRMUtils.rotateVRM0(this.vrm);
    this.idleAnimator = new VrmIdleAnimator(this.vrm);
    this.fitCameraToBust();

    return this.vrm;
  }

  async loadAnimation(animationUrl) {
    if (!this.vrm) throw new Error('Phải tải model VRM trước animation');

    const animationLoader = new GLTFLoader();
    animationLoader.register((parser) => new VRMAnimationLoaderPlugin(parser));

    const gltf = await animationLoader.loadAsync(animationUrl);
    if (this.destroyed) throw new DOMException('Avatar đã đóng', 'AbortError');
    const vrmAnimation = gltf.userData.vrmAnimations?.[0];
    if (!vrmAnimation) throw new Error('File không chứa VRM animation hợp lệ');

    const clip = createVRMAnimationClip(vrmAnimation, this.vrm);
    this.mixer = new THREE.AnimationMixer(this.vrm.scene);
    this.mixer.clipAction(clip).setLoop(THREE.LoopRepeat, Infinity).play();
  }

  fitCameraToBust() {
    const box = new THREE.Box3().setFromObject(this.vrm.scene);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const bustY = box.min.y + size.y * 0.75;
    const distance = Math.max(size.x, size.y * 0.4, size.z) * 2.2;

    this.camera.position.set(center.x, bustY, center.z + distance);
    this.camera.lookAt(center.x, bustY, center.z);
    this.camera.near = 0.01;
    this.camera.far = distance * 10;
    this.camera.updateProjectionMatrix();
  }

  animate = () => {
    if (this.destroyed) return;
    this.frameId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const frameMs = now - this.lastActiveAt > IDLE_AFTER_MS ? IDLE_FRAME_MS : MIN_FRAME_MS;
    if (document.hidden || now - this.lastRenderAt < frameMs) return;
    this.lastRenderAt = now;
    const delta = Math.min(this.clock.getDelta(), MAX_DELTA);
    const elapsed = this.clock.getElapsedTime();

    this.mixer?.update(delta);
    if (this.mixer) this.idleAnimator?.blink(delta);
    else this.idleAnimator?.update(delta, elapsed);
    this.vrm?.update(delta);
    this.renderer.render(this.scene, this.camera);
  };

  onResize() {
    const { clientWidth: width, clientHeight: height } = this.container;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    this.container.removeEventListener('pointermove', this.markActive);
    this.container.removeEventListener('pointerdown', this.markActive);
    this.mixer?.stopAllAction();
    if (this.mixer && this.vrm) this.mixer.uncacheRoot(this.vrm.scene);
    // VRM 3.x không có dispose(); deepDispose giải phóng geometry/material/texture của model.
    if (this.vrm) {
      this.scene.remove(this.vrm.scene);
      ThreeVRM.VRMUtils.deepDispose(this.vrm.scene);
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
