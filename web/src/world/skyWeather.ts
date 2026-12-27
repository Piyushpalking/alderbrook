import * as THREE from 'three';
import type { WeatherKind } from '../sim/types';

export class SkyWeatherSystem {
  readonly skyMesh: THREE.Mesh;
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly moonLight: THREE.DirectionalLight;
  readonly rainPoints: THREE.Points;
  readonly cloudsGroup: THREE.Group;
  private skyMat: THREE.ShaderMaterial;
  private rainGeo: THREE.BufferGeometry;
  private rainMat: THREE.PointsMaterial;
  private rainVelocities: Float32Array;
  private lightningTimer = 0;
  private flashAlpha = 0;
  nightFactor = 0;
  wetness = 0;

  constructor(scene: THREE.Scene) {
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color('#2d6da8') },
        uMid: { value: new THREE.Color('#7db4db') },
        uBot: { value: new THREE.Color('#dceaf2') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
        uSunColor: { value: new THREE.Color('#fff2cc') },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uBot;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uBot, uMid, smoothstep(0.0, 0.28, h));
          col = mix(col, uTop, smoothstep(0.28, 0.92, h));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 220.0) * 1.4;
          col += uSunColor * pow(sunDot, 12.0) * 0.24;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(520, 24, 16), this.skyMat);
    scene.add(this.skyMesh);

    this.hemiLight = new THREE.HemisphereLight('#c8dff5', '#526342', 0.95);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d6', 2.2);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 120;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.moonLight = new THREE.DirectionalLight('#8ea8d8', 0.25);
    this.moonLight.position.set(-80, 110, -70);
    scene.add(this.moonLight);

    // Subtle fluffy high-altitude clouds
    this.cloudsGroup = new THREE.Group();
    const cloudMat = new THREE.MeshStandardMaterial({ color: '#f5f8fb', roughness: 1.0, transparent: true, opacity: 0.72 });
    for (let i = 0; i < 20; i += 1) {
      const cluster = new THREE.Group();
      const ang = (i / 20) * Math.PI * 2;
      const rad = 110 + (i % 4) * 55;
      cluster.position.set(Math.cos(ang) * rad, 95 + (i % 3) * 14, Math.sin(ang) * rad);
      for (let p = 0; p < 3; p += 1) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(12 + p * 3, 10, 8), cloudMat);
        puff.scale.set(1.8, 0.48, 1.2);
        puff.position.set((p - 1) * 14, (p % 2) * 2.5, (p - 1) * 4);
        cluster.add(puff);
      }
      this.cloudsGroup.add(cluster);
    }
    scene.add(this.cloudsGroup);

    // Rain particle volume following player camera
    const rainCount = 1600;
    const pos = new Float32Array(rainCount * 3);
    this.rainVelocities = new Float32Array(rainCount);
    for (let i = 0; i < rainCount; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 44;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
      this.rainVelocities[i] = 26 + Math.random() * 14;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rainMat = new THREE.PointsMaterial({
      color: '#bdd4e8',
      size: 0.24,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, this.rainMat);
    scene.add(this.rainPoints);
  }

  update(
    scene: THREE.Scene,
    hourFloat: number,
    weatherKind: WeatherKind,
    weatherIntensity: number,
    playerPos: THREE.Vector3,
    dt: number,
    indoors: boolean
  ): { thunderTriggered: boolean } {
    let thunderTriggered = false;
    // Sun arc from 5:30 to 19:30
    const sunAngle = ((hourFloat - 6) / 12) * Math.PI;
    const elev = Math.sin(sunAngle);
    const cosA = Math.cos(sunAngle);
    const sunDir = new THREE.Vector3(cosA * 0.9, elev, 0.36).normalize();

    this.nightFactor = THREE.MathUtils.clamp(1 - (elev + 0.14) / 0.36, 0, 1);
    const dawnDusk = THREE.MathUtils.clamp(1 - Math.abs(elev - 0.08) / 0.26, 0, 1);
    const rainAmt = weatherKind === 'rain' ? weatherIntensity : weatherKind === 'storm' ? weatherIntensity : 0;
    const cloudAmt = weatherKind === 'cloudy' ? 0.5 : weatherKind === 'fog' ? 0.72 : rainAmt;

    this.wetness = THREE.MathUtils.lerp(this.wetness, rainAmt > 0.15 ? 0.9 : 0.0, Math.min(1, dt * 0.25));

    // Sky palette blending
    const dayTop = new THREE.Color('#2868a6');
    const dayMid = new THREE.Color('#7eb3de');
    const dayBot = new THREE.Color('#dce9f2');

    const duskTop = new THREE.Color('#2c3c6b');
    const duskMid = new THREE.Color('#cc7a5c');
    const duskBot = new THREE.Color('#f4bd86');

    const nightTop = new THREE.Color('#091124');
    const nightMid = new THREE.Color('#13223b');
    const nightBot = new THREE.Color('#1e304a');

    const stormTint = new THREE.Color('#394452');

    const top = dayTop.clone().lerp(duskTop, dawnDusk).lerp(nightTop, this.nightFactor).lerp(stormTint, cloudAmt * 0.65);
    const mid = dayMid.clone().lerp(duskMid, dawnDusk).lerp(nightMid, this.nightFactor).lerp(stormTint, cloudAmt * 0.55);
    const bot = dayBot.clone().lerp(duskBot, dawnDusk).lerp(nightBot, this.nightFactor).lerp(stormTint, cloudAmt * 0.45);

    this.skyMat.uniforms.uTop.value.copy(top);
    this.skyMat.uniforms.uMid.value.copy(mid);
    this.skyMat.uniforms.uBot.value.copy(bot);
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);

    this.sunLight.position.set(
      playerPos.x + sunDir.x * 130,
      Math.max(12, Math.abs(sunDir.y) * 140),
      playerPos.z + sunDir.z * 130
    );
    this.sunLight.target.position.copy(playerPos);

    if (weatherKind === 'storm' && !indoors) {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.flashAlpha = 1.0;
        thunderTriggered = true;
        this.lightningTimer = 7 + Math.random() * 11;
      }
    }
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 3.5);

    const sunStr = THREE.MathUtils.clamp((elev + 0.1) * 2.3, 0, 2.3) * (1 - cloudAmt * 0.62);
    this.sunLight.intensity = indoors ? 0.35 : sunStr + this.flashAlpha * 4.0;
    this.sunLight.color.set('#fff2d4').lerp(new THREE.Color('#ffaa66'), dawnDusk * 0.75);
    this.hemiLight.intensity = indoors
      ? 0.9
      : THREE.MathUtils.lerp(0.95, 0.28, this.nightFactor) * (1 - cloudAmt * 0.35) + this.flashAlpha * 1.4;
    this.moonLight.intensity = this.nightFactor * (indoors ? 0.1 : 0.48);

    // Distance fog matches horizon smoothly
    const fogDensity = indoors ? 0.004 : weatherKind === 'fog' ? 0.013 : weatherKind === 'storm' ? 0.0075 : weatherKind === 'rain' ? 0.0055 : 0.0022;
    scene.fog = new THREE.FogExp2(bot.getHex(), fogDensity);

    // Drifting clouds
    this.cloudsGroup.rotation.y += dt * 0.004;
    this.cloudsGroup.visible = !indoors;
    this.skyMesh.visible = !indoors;

    // Rain update
    this.rainPoints.visible = rainAmt > 0.08 && !indoors;
    this.rainMat.opacity = rainAmt * 0.62;
    if (this.rainPoints.visible) {
      this.rainPoints.position.set(playerPos.x, 0, playerPos.z);
      const attr = this.rainGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < this.rainVelocities.length; i += 1) {
        arr[i * 3 + 1] -= this.rainVelocities[i] * dt;
        arr[i * 3] += dt * (weatherKind === 'storm' ? 5.5 : 1.5);
        if (arr[i * 3 + 1] < 0) {
          arr[i * 3 + 1] = 36 + Math.random() * 10;
          arr[i * 3] = (Math.random() - 0.5) * 90;
          arr[i * 3 + 2] = (Math.random() - 0.5) * 90;
        }
      }
      attr.needsUpdate = true;
    }

    return { thunderTriggered };
  }
}
