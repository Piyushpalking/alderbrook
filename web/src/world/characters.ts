import * as THREE from 'three';

export interface CharacterLook {
  skin: string;
  hair: string;
  hairStyle: string;
  jacket: string;
  shirt: string;
  pants: string;
  height?: number;
  role?: string;
}

export type AnimMode = 'idle' | 'walk' | 'run' | 'punch' | 'talk' | 'flee' | 'swim' | 'work' | 'sit';

export class ArticulatedCharacter {
  readonly root = new THREE.Group();
  readonly body = new THREE.Group();
  readonly head = new THREE.Group();
  readonly leftArm = new THREE.Group();
  readonly rightArm = new THREE.Group();
  readonly leftLeg = new THREE.Group();
  readonly rightLeg = new THREE.Group();
  readonly browL: THREE.Mesh;
  readonly browR: THREE.Mesh;
  readonly mouth: THREE.Mesh;
  private animPhase = Math.random() * 10;
  private punchTimer = 0;
  private lookMats: {
    skin: THREE.MeshStandardMaterial;
    hair: THREE.MeshStandardMaterial;
    jacket: THREE.MeshStandardMaterial;
    shirt: THREE.MeshStandardMaterial;
    pants: THREE.MeshStandardMaterial;
  };
  nameTag?: THREE.Sprite;

  constructor(look: CharacterLook, nameLabel?: string) {
    const skin = new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.62, metalness: 0.02 });
    const hair = new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.78, metalness: 0.05 });
    const jacket = new THREE.MeshStandardMaterial({ color: look.jacket, roughness: 0.78, metalness: 0.04 });
    const shirt = new THREE.MeshStandardMaterial({ color: look.shirt, roughness: 0.85 });
    const pants = new THREE.MeshStandardMaterial({ color: look.pants, roughness: 0.88 });
    const shoe = new THREE.MeshStandardMaterial({ color: '#1e1f22', roughness: 0.55 });
    this.lookMats = { skin, hair, jacket, shirt, pants };

    this.root.add(this.body);

    // Legs with articulated hip pivot & shoes
    const makeLeg = (x: number, pivot: THREE.Group) => {
      pivot.position.set(x, 0.88, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.088, 0.44, 10), pants);
      thigh.position.y = -0.22;
      thigh.castShadow = true;
      pivot.add(thigh);
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.4, 10), pants);
      shin.position.y = -0.62;
      shin.castShadow = true;
      pivot.add(shin);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.09, 0.24), shoe);
      foot.position.set(0, -0.84, 0.05);
      foot.castShadow = true;
      pivot.add(foot);
      this.body.add(pivot);
    };
    makeLeg(-0.115, this.leftLeg);
    makeLeg(0.115, this.rightLeg);

    // Pelvis & Tailored Torso
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.22), pants);
    pelvis.position.set(0, 0.92, 0);
    pelvis.castShadow = true;
    this.body.add(pelvis);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.185, 0.54, 12), jacket);
    torso.scale.set(1.06, 1, 0.68);
    torso.position.set(0, 1.24, 0);
    torso.castShadow = true;
    this.body.add(torso);

    // Shirt collar V-panel on chest
    const chestShirt = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.26, 0.05), shirt);
    chestShirt.position.set(0, 1.34, 0.135);
    this.body.add(chestShirt);

    // Role accessories (police badge / diner apron / medical stethoscope hint)
    if (look.role === 'police') {
      const badge = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), new THREE.MeshStandardMaterial({ color: '#e6c24f', metalness: 0.85, roughness: 0.2 }));
      badge.position.set(0.12, 1.36, 0.15);
      this.body.add(badge);
    } else if (look.role === 'diner' || look.role === 'merchant') {
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.03), new THREE.MeshStandardMaterial({ color: '#f3eee4', roughness: 0.9 }));
      apron.position.set(0, 0.96, 0.125);
      this.body.add(apron);
    }

    // Arms with shoulder pivot & hands
    const makeArm = (x: number, pivot: THREE.Group) => {
      pivot.position.set(x, 1.44, 0);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 0.32, 10), jacket);
      upper.position.y = -0.16;
      upper.castShadow = true;
      pivot.add(upper);
      const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.28, 10), skin);
      fore.position.y = -0.44;
      fore.castShadow = true;
      pivot.add(fore);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), skin);
      hand.position.y = -0.60;
      pivot.add(hand);
      this.body.add(pivot);
    };
    makeArm(-0.265, this.leftArm);
    makeArm(0.265, this.rightArm);

    // Neck & Sculpted Head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.072, 0.12, 10), skin);
    neck.position.set(0, 1.54, 0);
    this.body.add(neck);

    this.head.position.set(0, 1.71, 0);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 14), skin);
    cranium.scale.set(0.92, 1.08, 0.98);
    cranium.castShadow = true;
    this.head.add(cranium);

    // Nose & Ears
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.06, 6), skin);
    nose.rotation.x = Math.PI * 0.42;
    nose.position.set(0, -0.012, 0.148);
    this.head.add(nose);
    const earGeo = new THREE.SphereGeometry(0.028, 6, 6);
    const earL = new THREE.Mesh(earGeo, skin);
    earL.position.set(-0.132, 0.0, 0);
    const earR = earL.clone();
    earR.position.x = 0.132;
    this.head.add(earL, earR);

    // Expressive eyes
    const scleraMat = new THREE.MeshBasicMaterial({ color: '#f8f9fa' });
    const pupilMat = new THREE.MeshBasicMaterial({ color: '#1b1d21' });
    [-0.048, 0.048].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 8), scleraMat);
      eye.position.set(ex, 0.026, 0.123);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), pupilMat);
      pupil.position.set(ex, 0.026, 0.139);
      this.head.add(eye, pupil);
    });

    // Animated eyebrows & mouth for emotional expressions
    const browMat = new THREE.MeshBasicMaterial({ color: look.hair });
    this.browL = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.011, 0.012), browMat);
    this.browL.position.set(-0.048, 0.062, 0.132);
    this.browR = this.browL.clone();
    this.browR.position.x = 0.048;
    this.head.add(this.browL, this.browR);

    this.mouth = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.012, 0.012), new THREE.MeshBasicMaterial({ color: '#6b3a36' }));
    this.mouth.position.set(0, -0.062, 0.132);
    this.head.add(this.mouth);

    // Hair style geometry
    this.buildHair(look.hairStyle, hair);
    this.body.add(this.head);

    const hScale = look.height ?? 1.0;
    this.root.scale.setScalar(hScale);

    if (nameLabel) {
      this.nameTag = this.createNameTag(nameLabel);
      this.nameTag.position.set(0, 2.15, 0);
      this.nameTag.visible = false;
      this.root.add(this.nameTag);
    }
  }

  private buildHair(style: string, mat: THREE.MeshStandardMaterial): void {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), mat);
    cap.scale.set(0.95, 1.06, 1.02);
    cap.position.set(0, 0.02, -0.01);
    this.head.add(cap);

    if (style === 'long' || style === 'bob') {
      const len = style === 'long' ? 0.28 : 0.15;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.24, len, 0.14), mat);
      back.position.set(0, -len * 0.35 + 0.03, -0.09);
      this.head.add(back);
    } else if (style === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 10), mat);
      bun.position.set(0, 0.08, -0.145);
      this.head.add(bun);
    } else if (style === 'cap') {
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.022, 0.14), mat);
      brim.position.set(0, 0.082, 0.13);
      this.head.add(brim);
    }
  }

  private createNameTag(label: string): THREE.Sprite {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'rgba(14,20,28,0.72)';
    ctx.beginPath();
    ctx.roundRect(12, 10, 232, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#f8f3e8';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 33);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    sprite.scale.set(1.65, 0.42, 1);
    return sprite;
  }

  applyLook(look: Partial<CharacterLook>): void {
    if (look.skin) this.lookMats.skin.color.set(look.skin);
    if (look.hair) this.lookMats.hair.color.set(look.hair);
    if (look.jacket) this.lookMats.jacket.color.set(look.jacket);
    if (look.shirt) this.lookMats.shirt.color.set(look.shirt);
    if (look.pants) this.lookMats.pants.color.set(look.pants);
  }

  setMood(mood: string): void {
    if (mood === 'Angry') {
      this.browL.rotation.z = -0.35;
      this.browR.rotation.z = 0.35;
      this.mouth.scale.set(1.0, 0.9, 1);
      this.mouth.position.y = -0.068;
    } else if (mood === 'Afraid' || mood === 'Stressed' || mood === 'Sad') {
      this.browL.rotation.z = 0.32;
      this.browR.rotation.z = -0.32;
      this.mouth.scale.set(0.75, 1.35, 1);
      this.mouth.position.y = -0.066;
    } else if (mood === 'Happy') {
      this.browL.rotation.z = 0.08;
      this.browR.rotation.z = -0.08;
      this.mouth.scale.set(1.25, 1.0, 1);
      this.mouth.position.y = -0.058;
    } else {
      this.browL.rotation.z = 0;
      this.browR.rotation.z = 0;
      this.mouth.scale.set(1.0, 1.0, 1);
      this.mouth.position.y = -0.062;
    }
  }

  triggerPunch(): void {
    this.punchTimer = 0.36;
  }

  update(dt: number, mode: AnimMode): void {
    const speed = mode === 'run' || mode === 'flee' ? 11.5 : mode === 'walk' ? 6.8 : mode === 'swim' ? 5.2 : 2.1;
    this.animPhase += dt * speed;

    if (this.punchTimer > 0) {
      this.punchTimer = Math.max(0, this.punchTimer - dt);
      const t = Math.sin((this.punchTimer / 0.36) * Math.PI);
      this.rightArm.rotation.x = -t * 1.55;
      this.body.rotation.y = -t * 0.25;
      return;
    }

    this.body.rotation.set(0, 0, 0);
    if (mode === 'walk' || mode === 'run' || mode === 'flee') {
      const amp = mode === 'run' || mode === 'flee' ? 0.72 : 0.44;
      this.leftLeg.rotation.x = Math.sin(this.animPhase) * amp;
      this.rightLeg.rotation.x = -Math.sin(this.animPhase) * amp;
      this.leftArm.rotation.x = -Math.sin(this.animPhase) * amp * 0.85;
      this.rightArm.rotation.x = Math.sin(this.animPhase) * amp * 0.85;
      this.body.position.y = Math.abs(Math.cos(this.animPhase)) * 0.04;
      this.head.rotation.x = mode === 'flee' ? 0.08 : 0;
    } else if (mode === 'swim') {
      this.body.rotation.x = 1.15;
      this.leftArm.rotation.x = Math.sin(this.animPhase) * 1.1 - 0.6;
      this.rightArm.rotation.x = -Math.sin(this.animPhase) * 1.1 - 0.6;
      this.leftLeg.rotation.x = Math.sin(this.animPhase * 1.5) * 0.35;
      this.rightLeg.rotation.x = -Math.sin(this.animPhase * 1.5) * 0.35;
      this.body.position.y = -0.35;
    } else if (mode === 'talk' || mode === 'work') {
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
      this.leftArm.rotation.x = -0.35 + Math.sin(this.animPhase) * 0.14;
      this.rightArm.rotation.x = -0.45 + Math.cos(this.animPhase * 1.3) * 0.2;
      this.head.rotation.y = Math.sin(this.animPhase * 0.7) * 0.14;
      this.body.position.y = 0;
    } else if (mode === 'sit') {
      this.leftLeg.rotation.x = -1.35;
      this.rightLeg.rotation.x = -1.35;
      this.leftArm.rotation.x = -0.3;
      this.rightArm.rotation.x = -0.3;
      this.body.position.y = -0.42;
    } else {
      this.leftLeg.rotation.x *= 0.85;
      this.rightLeg.rotation.x *= 0.85;
      this.leftArm.rotation.x = Math.sin(this.animPhase) * 0.04;
      this.rightArm.rotation.x = -Math.sin(this.animPhase) * 0.04;
      this.head.rotation.y = Math.sin(this.animPhase * 0.4) * 0.06;
      this.body.position.y = Math.sin(this.animPhase) * 0.012;
    }
  }
}
