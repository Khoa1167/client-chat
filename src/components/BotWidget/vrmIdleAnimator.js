import { clamp } from '../../utils/smoothing';

export class VrmIdleAnimator {
  constructor(vrm) {
    this.vrm = vrm;
    this.breathingSpeed = 2.5;
    this.blinkTimer = 0;
    this.nextBlinkTime = Math.random() * 3 + 3;
    this.isBlinking = false;
  }

  update(deltaTime, elapsedTime) {
    this.breathe(elapsedTime);
    this.blink(deltaTime);
  }

  breathe(elapsedTime) {
    if (!this.vrm.humanoid) return;
    const spineNode = this.vrm.humanoid.getNormalizedBoneNode('spine');
    const chestNode = this.vrm.humanoid.getNormalizedBoneNode('chest');
    if (!spineNode || !chestNode) return;

    const breathAmount = Math.sin(elapsedTime * this.breathingSpeed);
    spineNode.rotation.x = breathAmount * 0.008;
    chestNode.rotation.x = breathAmount * 0.005;
  }

  blink(deltaTime) {
    if (!this.vrm.expressionManager) return;
    this.blinkTimer += deltaTime;

    if (this.blinkTimer < this.nextBlinkTime) {
      this.vrm.expressionManager.setValue('blink', 0);
      return;
    }

    if (!this.isBlinking) {
      this.isBlinking = true;
      this.blinkTimer = 0;
      this.nextBlinkTime = Math.random() < 0.1 ? 0.3 : Math.random() * 3 + 3;
    }

    let blink;
    if (this.blinkTimer < 0.06) blink = this.blinkTimer / 0.06;
    else if (this.blinkTimer < 0.08) blink = 1;
    else if (this.blinkTimer < 0.16) blink = 1 - (this.blinkTimer - 0.08) / 0.08;
    else {
      this.isBlinking = false;
      this.blinkTimer = 0;
      blink = 0;
    }

    this.vrm.expressionManager.setValue('blink', clamp(blink, 0, 1));
  }
}
