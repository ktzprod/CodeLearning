import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { boulder, rim, scatter } from './looks'

type Mood = {
  /** Sky colours: straight up, at the horizon, and below it. */
  top: string; horizon: string; bottom: string
  sun: string; sunPower: number; sunAt: [number, number, number]
  /** Light from the sky, which fills the shadows. */
  fill: number
  clouds: number; stars: number; nebula: number
  /** Things fade into the horizon between these distances. */
  fog: [number, number]
  /** How strong bright things glow, and how bright they must be. */
  glow: [number, number]
}

const MOODS: Record<string, Mood> = {
  day: { top: '#0f5fd0', horizon: '#8fc8f7', bottom: '#a9d3f5', sun: '#fff0d2', sunPower: 3, sunAt: [9, 13, 8], fill: 0.7, clouds: 0.85, stars: 0, nebula: 0, fog: [55, 230], glow: [0.35, 1.9] },
  night: { top: '#070b24', horizon: '#2c3566', bottom: '#151a38', sun: '#cddaff', sunPower: 2.8, sunAt: [-9, 12, 6], fill: 1.3, clouds: 0.2, stars: 1, nebula: 0.25, fog: [45, 200], glow: [0.55, 1.15] },
  space: { top: '#05040f', horizon: '#0c0a24', bottom: '#070616', sun: '#fff1dc', sunPower: 3.8, sunAt: [9, 9, 9], fill: 1.5, clouds: 0, stars: 1, nebula: 0.8, fog: [55, 230], glow: [0.55, 1.15] },
  jungle: { top: '#3f9d8a', horizon: '#d6efb4', bottom: '#3c7a4f', sun: '#ffedb0', sunPower: 3.2, sunAt: [7, 14, 6], fill: 0.7, clouds: 0.4, stars: 0, nebula: 0, fog: [22, 105], glow: [0.4, 1.4] },
  sea: { top: '#1a62bd', horizon: '#f7b98a', bottom: '#2c7fae', sun: '#ffdcae', sunPower: 3, sunAt: [-10, 11, 5], fill: 0.8, clouds: 0.7, stars: 0, nebula: 0, fog: [60, 230], glow: [0.3, 2.2] },
  cave: { top: '#0b0712', horizon: '#35214a', bottom: '#120b1c', sun: '#ffc58a', sunPower: 3.8, sunAt: [6, 13, 9], fill: 1.7, clouds: 0, stars: 0, nebula: 0.25, fog: [24, 95], glow: [0.6, 1.1] },
}

const SKY = `
  uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sun; uniform vec3 sunAt;
  uniform float clouds; uniform float stars; uniform float nebula; varying vec3 way;
  float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0., a = .5; for (int i = 0; i < 6; i++) { v += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return v; }
  void main() {
    vec3 d = normalize(way);
    vec3 color = d.y > 0. ? mix(horizon, top, pow(d.y, .55)) : mix(horizon, bottom, pow(-d.y, .4));
    if (nebula > 0.) {
      float a = fbm(d * 2.4 + 3.), b = fbm(d * 3.1 - 8.), dust = fbm(d * 7. + a * 2.);
      float band = exp(-pow(dot(d, normalize(vec3(.35, .8, -.45))) * 2.3, 2.));
      color += nebula * band * (vec3(.42, .1, .62) * smoothstep(.42, .8, a) + vec3(.05, .32, .6) * smoothstep(.45, .8, b)) * (.35 + dust * 1.5);
      color += nebula * vec3(.75, .28, .35) * pow(smoothstep(.55, .85, a * .6 + dust * .5), 2.) * band;
    }
    if (stars > 0.) for (float size = 60.; size < 200.; size += 65.) {
      vec3 cell = floor(d * size); float luck = hash(cell);
      vec3 spot = cell + .5 + (vec3(hash(cell + 3.), hash(cell + 9.), hash(cell + 21.)) - .5) * .6;
      float near = length(d * size - spot);
      if (luck > .982) color += stars * mix(vec3(.65, .8, 1.), vec3(1., .85, .65), hash(cell + 40.)) * smoothstep(.34, 0., near) * (luck - .982) * 170.;
    }
    if (clouds > 0. && d.y > .015) {
      vec2 p = d.xz / (d.y + .16);
      float c = smoothstep(.5, .82, fbm(vec3(p * 1.15, 2.)) + (fbm(vec3(p * 4., 5.)) - .5) * .25) * clouds * smoothstep(.015, .2, d.y);
      color = mix(color, mix(horizon, vec3(1.), .75) * (.85 + .4 * fbm(vec3(p * 2., 9.))), c);
    }
    float glow = max(0., dot(d, normalize(sunAt)));
    color += sun * (pow(glow, 1800.) * 14. + pow(glow, 90.) * .3 + pow(glow, 9.) * .1);
    gl_FragColor = vec4(color, 1.);
  }`

const paint = (color: string, options: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...options })

/** Many copies of one shape, drawn at once. */
function many(shape: THREE.BufferGeometry, material: THREE.Material, count: number, put: (spot: THREE.Object3D, i: number) => void) {
  const mesh = new THREE.InstancedMesh(shape, material, count)
  const spot = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    spot.position.set(0, 0, 0)
    spot.rotation.set(0, 0, 0)
    spot.scale.set(1, 1, 1)
    put(spot, i)
    spot.updateMatrix()
    mesh.setMatrixAt(i, spot.matrix)
  }
  mesh.frustumCulled = false
  return mesh
}
/** A place around the stage, never close to it. */
const around = (spot: THREE.Object3D, i: number, count: number, from: number, to: number, y: number) => {
  const angle = ((i + scatter(i + 3) * 0.8) / count) * Math.PI * 2
  const far = from + scatter(i + 50) * (to - from)
  spot.position.set(Math.cos(angle) * far, y, Math.sin(angle) * far)
}

function skyIslands(dark: boolean) {
  const land = new THREE.Group()
  const count = 9
  const size = (i: number) => 5 + scatter(i + 70) * 8
  const put = (spot: THREE.Object3D, i: number) => {
    around(spot, i, count, 38, 78, -16 + scatter(i + 20) * 26)
    spot.rotation.y = i * 2
    spot.scale.setScalar(size(i))
  }
  const rock = new THREE.ConeGeometry(1, 1.5, 9, 4).rotateX(Math.PI).translate(0, -0.75, 0)
  const spots = rock.getAttribute('position')
  for (let i = 0; i < spots.count; i++) {
    const y = spots.getY(i)
    if (y > -0.01) continue
    const bump = 0.8 + 0.4 * scatter(Math.round(Math.atan2(spots.getZ(i), spots.getX(i)) * 9) + Math.round(y * 7) * 13)
    spots.setX(i, spots.getX(i) * bump)
    spots.setZ(i, spots.getZ(i) * bump)
  }
  rock.computeVertexNormals()
  land.add(many(rock, paint('#7d6a63'), count, put))
  land.add(many(new THREE.CylinderGeometry(1.03, 0.97, 0.16, 9).translate(0, 0.06, 0), paint('#5fae45'), count, put))
  const trees = 54
  const tree = mergeGeometries([new THREE.ConeGeometry(0.1, 0.24, 6).translate(0, 0.27, 0), new THREE.ConeGeometry(0.075, 0.2, 6).translate(0, 0.38, 0)])
  land.add(many(tree, paint('#2f7d46'), trees, (spot, i) => {
    const island = i % count
    put(spot, island)
    const [angle, far] = [scatter(i + 9) * 7, scatter(i + 99) * 0.75 * size(island)]
    spot.position.x += Math.cos(angle) * far
    spot.position.z += Math.sin(angle) * far
    spot.scale.multiplyScalar(0.8 + scatter(i) * 0.7)
  }))
  const puffs = 130
  land.add(many(new THREE.IcosahedronGeometry(1, 3), paint(dark ? '#59628f' : '#dfe9f5', { flatShading: false, roughness: 1, emissive: dark ? '#1b2458' : '#8fb4dc', emissiveIntensity: 0.2 }), puffs, (spot, i) => {
    around(spot, i, puffs, 18, 130, -24 + scatter(i + 7) * 4)
    const wide = 7 + scatter(i + 31) * 11
    spot.scale.set(wide, wide * 0.34, wide * 0.8)
  }))
  if (dark) land.add(new THREE.Mesh(new THREE.SphereGeometry(6, 32, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8eeff').multiplyScalar(1.6), fog: false })).translateX(-60).translateY(46).translateZ(-95))
  return land
}

function deepSpace() {
  const group = new THREE.Group()
  const planet = new THREE.Group()
  planet.position.set(-52, 14, -120)
  planet.rotation.set(0.35, 0, 0.32)
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const c = canvas.getContext('2d')!
  const colors = ['#e9a06a', '#d97b5c', '#f3c891', '#b9567a', '#f0b27c', '#8b4a86']
  for (let y = 0; y < 256; y++) {
    c.fillStyle = colors[Math.floor((Math.sin(y / 11) + Math.sin(y / 5.3) * 0.6 + 1.6) * 1.8) % colors.length]
    c.globalAlpha = 0.6
    c.fillRect(0, y, 4, 2)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(20, 64, 48), new THREE.MeshStandardMaterial({ map, roughness: 1, fog: false })))
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(21.6, 64, 48), rim('#ff9d7a', 2.2, 3)))
  for (const [from, to, opacity] of [[26, 32, 0.5], [32.6, 38, 0.32], [38.6, 41, 0.18]]) {
    planet.add(new THREE.Mesh(new THREE.RingGeometry(from, to, 128).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f1cba4', transparent: true, opacity, side: THREE.DoubleSide, fog: false, depthWrite: false })))
  }
  group.add(planet)
  const count = 160
  group.add(many(boulder(2, 0.5, 4), paint('#6f6880'), count, (spot, i) => {
    around(spot, i, count, 45, 95, -18 + scatter(i + 11) * 14)
    spot.rotation.set(i, i * 2, i * 3)
    spot.scale.setScalar(0.5 + scatter(i + 5) ** 3 * 5)
  }))
  return group
}

function deepJungle() {
  const group = new THREE.Group()
  const trunks = 46
  const put = (y: number, wide: number, high: number) => (spot: THREE.Object3D, i: number) => {
    around(spot, i, trunks, 20, 62, y)
    const size = 0.8 + scatter(i + 8) * 0.8
    spot.scale.set(size * wide, high, size * wide)
    spot.rotation.y = i
  }
  group.add(many(new THREE.CylinderGeometry(0.7, 1.3, 1, 7), paint('#5b4632'), trunks, put(-4, 1, 34)))
  group.add(many(new THREE.IcosahedronGeometry(1, 1), paint('#3d9149'), trunks, (spot, i) => {
    put(12 + scatter(i) * 6, 6, 3.4)(spot, i)
  }))
  const bushes = 260
  group.add(many(new THREE.IcosahedronGeometry(1, 1), paint('#347f42'), bushes, (spot, i) => {
    around(spot, i, bushes, i % 5 ? 14 : 0, i % 5 ? 85 : 16, -13 - scatter(i + 2) * 3)
    spot.scale.set(5, 3 + scatter(i) * 2, 5)
    spot.rotation.y = i
  }))
  return group
}

function openSea(time: { value: number }) {
  const group = new THREE.Group()
  const water = new THREE.MeshStandardMaterial({ color: '#0b6f9f', roughness: 0.3, metalness: 0.1, flatShading: true })
  water.onBeforeCompile = (shader) => {
    shader.uniforms.time = time
    shader.vertexShader = `uniform float time;\n${shader.vertexShader}`.replace('#include <begin_vertex>',
      'vec3 transformed = position; transformed.y += sin(position.x * .35 + time) * .35 + sin(position.z * .5 + time * 1.3) * .25 + sin((position.x + position.z) * .9 - time * 1.7) * .12;')
  }
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(360, 360, 150, 150).rotateX(-Math.PI / 2), water)
  surface.position.y = -5
  group.add(surface)
  const count = 16
  group.add(many(boulder(2, 0.6, 9), paint('#8b7a70'), count, (spot, i) => {
    around(spot, i, count, 34, 100, -5)
    const size = 5 + scatter(i + 6) * 14
    spot.scale.set(size, size * (0.7 + scatter(i) * 0.9), size)
    spot.rotation.y = i * 2
  }))
  return group
}

function deepCave() {
  const group = new THREE.Group()
  const count = 90
  const spike = new THREE.ConeGeometry(1, 1, 6, 1)
  const put = (up: boolean) => (spot: THREE.Object3D, i: number) => {
    const high = 9 + scatter(i + 14) * 14
    around(spot, i, count, 15, 52, up ? -14 + high / 2 : 24 - high / 2)
    spot.scale.set(1.2 + scatter(i) * 2.4, high, 1.2 + scatter(i) * 2.4)
    if (!up) spot.rotation.x = Math.PI
  }
  group.add(many(spike, paint('#5b4668'), count, put(true)), many(spike, paint('#4a3858'), count, put(false)))
  for (const [k, color] of ['#4de3ff', '#c86bff', '#6dffb0'].entries()) {
    const crystals = 16
    group.add(many(new THREE.OctahedronGeometry(1), paint(color, { emissive: color, emissiveIntensity: 2.4, roughness: 0.2 }), crystals, (spot, i) => {
      around(spot, i + k / 3, crystals, 15, 40, -12 + scatter(i + k * 9) * 6)
      spot.scale.set(0.5, 1.5 + scatter(i + k) * 1.6, 0.5)
      spot.rotation.set(scatter(i) - 0.5, i, scatter(i + 4) - 0.5)
    }))
  }
  return group
}

/** The sky, the light it gives and the landscape far away. Nothing of it can touch the learner's things. */
export class Scenery {
  readonly sun = new THREE.DirectionalLight()
  private name = ''
  private land: THREE.Object3D | null = null
  private sky: THREE.WebGLCubeRenderTarget | null = null
  private light: THREE.WebGLRenderTarget | null = null
  private daylight = new THREE.HemisphereLight()
  private time = { value: 0 }
  private sunAt = new THREE.Vector3()

  constructor(private renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private simple: boolean) {
    this.sun.castShadow = true
    this.sun.shadow.normalBias = 0.03
    this.sun.shadow.bias = -0.0004
    const area = this.sun.shadow.camera
    area.left = area.bottom = -15
    area.right = area.top = 15
    area.near = 1
    area.far = 70
    scene.add(this.sun, this.sun.target)
  }

  /** Returns how things glow in this light, when the scenery is new. */
  show(name: string) {
    if (name === this.name) return null
    this.name = name
    this.clear()
    const mood = MOODS[name] ?? MOODS.day
    const color = (text: string) => ({ value: new THREE.Color(text) })
    this.sunAt.set(...mood.sunAt)

    // The sky is painted once, into a box around the world. After that it costs nothing.
    const painter = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fragmentShader: SKY,
      vertexShader: 'varying vec3 way; void main() { way = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      uniforms: { top: color(mood.top), horizon: color(mood.horizon), bottom: color(mood.bottom), sun: color(mood.sun),
        sunAt: { value: this.sunAt }, clouds: { value: mood.clouds }, stars: { value: mood.stars }, nebula: { value: mood.nebula } },
    })
    const globe = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), painter)
    this.sky = new THREE.WebGLCubeRenderTarget(this.simple ? 192 : 1024, { type: THREE.HalfFloatType, generateMipmaps: !this.simple, minFilter: this.simple ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter })
    new THREE.CubeCamera(1, 20, this.sky).update(this.renderer, new THREE.Scene().add(globe))
    globe.geometry.dispose()
    painter.dispose()
    this.scene.background = this.sky.texture
    this.scene.fog = new THREE.Fog(mood.horizon, ...mood.fog)
    this.sun.color.set(mood.sun)
    this.sun.intensity = mood.sunPower

    // Without a graphics card, reflections and landscapes take far too long.
    if (this.simple) {
      this.daylight.color.set(mood.top).lerp(new THREE.Color('white'), 0.6)
      this.daylight.groundColor.set(mood.bottom).lerp(new THREE.Color('white'), 0.3)
      this.daylight.intensity = 1.6
      this.scene.add(this.daylight)
      return mood.glow
    }
    const maker = new THREE.PMREMGenerator(this.renderer)
    this.light = maker.fromCubemap(this.sky.texture)
    maker.dispose()
    this.scene.environment = this.light.texture
    this.scene.environmentIntensity = mood.fill
    this.land = name === 'space' ? deepSpace() : name === 'jungle' ? deepJungle() : name === 'sea' ? openSea(this.time)
      : name === 'cave' ? deepCave() : skyIslands(name === 'night')
    this.scene.add(this.land)
    return mood.glow
  }

  /** Keep the sun and its shadows around what the camera looks at. */
  follow(target: THREE.Vector3, seconds: number) {
    this.time.value = seconds
    // Whole steps, or the edges of shadows would shimmer.
    this.sun.target.position.copy(target).round()
    this.sun.position.copy(this.sunAt).setLength(32).add(this.sun.target.position)
  }

  private clear() {
    this.land?.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return
      part.geometry.dispose()
      ;(part.material as THREE.MeshStandardMaterial).map?.dispose()
      ;(part.material as THREE.Material).dispose()
      if (part instanceof THREE.InstancedMesh) part.dispose()
    })
    this.land?.removeFromParent()
    this.sky?.dispose()
    this.light?.dispose()
  }

  dispose() {
    this.clear()
    this.sun.dispose()
  }
}
