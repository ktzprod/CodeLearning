import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Every model fits in a box of 1 x 1 x 1 and looks towards +z. The size of the
// learner's cube or ball stretches it, so what you see is what you can touch.

/** `main` gets the colour that the learner chose. The other parts keep their own. */
type Role = 'main' | 'dark' | 'light' | 'window' | 'lamp' | 'flame' | 'wood' | 'dirt' | 'corona' | 'air'
type Part = [Role, THREE.BufferGeometry]
type Vector = [number, number, number]

export type Motion = 'fly' | 'aim' | 'tumble' | 'spin' | 'turn' | 'hover' | null
type Look = { parts: () => Part[]; main?: () => THREE.Material; motion?: Motion }

const place = (shape: THREE.BufferGeometry, at: Vector, turn: Vector = [0, 0, 0], size: Vector = [1, 1, 1]) => shape.applyMatrix4(
  new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(...size)))
const box = (w: number, h: number, d: number, at: Vector, turn?: Vector) => place(new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.22), at, turn)
const pipe = (top: number, bottom: number, length: number, at: Vector, turn?: Vector, sides = 16) => place(new THREE.CylinderGeometry(top, bottom, length, sides), at, turn)
const ball = (r: number, at: Vector, size?: Vector) => place(new THREE.SphereGeometry(r, 24, 16), at, [0, 0, 0], size)
const FORWARD: Vector = [Math.PI / 2, 0, 0]
const SIDE: Vector = [0, 0, Math.PI / 2]
const both = (make: (side: 1 | -1) => Part[]) => [...make(1), ...make(-1)]

/** A flat plate from corners in x and z. */
function plate(corners: [number, number][], thickness: number, y: number) {
  const shape = new THREE.Shape(corners.map(([x, z]) => new THREE.Vector2(x, z)))
  const plate = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  return place(plate, [0, y + thickness / 2, 0], FORWARD)
}

/** A repeatable random number from 0 to 1. */
export const scatter = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

export function boulder(detail: number, rough: number, seed = 0) {
  const shape = new THREE.IcosahedronGeometry(0.5, detail)
  const spots = shape.getAttribute('position')
  const p = new THREE.Vector3()
  const bumps = Array.from({ length: 14 }, (_, i) => ({
    at: new THREE.Vector3(scatter(i + seed) - 0.5, scatter(i + seed + 40) - 0.5, scatter(i + seed + 80) - 0.5).normalize(),
    deep: scatter(i + seed + 120) * rough,
  }))
  let far = 0
  for (let i = 0; i < spots.count; i++) {
    p.fromBufferAttribute(spots, i)
    const way = p.clone().normalize()
    let size = 1
    for (const { at, deep } of bumps) size -= deep * Math.max(0, way.dot(at) - 0.72) * 3.2
    size += Math.sin(way.x * 9 + seed) * Math.sin(way.y * 8) * Math.sin(way.z * 10) * rough * 0.35
    p.multiplyScalar(size)
    far = Math.max(far, p.length())
    spots.setXYZ(i, p.x, p.y, p.z)
  }
  shape.scale(0.5 / far, 0.5 / far, 0.5 / far)
  shape.computeVertexNormals()
  return shape
}

function picture(size: number, paint: (c: CanvasRenderingContext2D, size: number) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  paint(canvas.getContext('2d')!, size)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  return texture
}
/** Grey patches. The colour of the thing shines through them. */
const patches = (cells: number, dark: number) => picture(cells, (c) => {
  for (let x = 0; x < cells; x++) for (let y = 0; y < cells; y++) {
    const light = 255 - Math.floor(scatter(x * 57 + y * 131) * dark)
    c.fillStyle = `rgb(${light},${light},${light})`
    c.fillRect(x, y, 1, 1)
  }
})
/** Neon tubes along the edges of a block. */
const tubes = () => picture(128, (c, size) => {
  c.fillStyle = '#1c1c1c'
  c.fillRect(0, 0, size, size)
  c.filter = 'blur(2px)'
  c.strokeStyle = '#fff'
  c.lineWidth = 20
  c.strokeRect(0, 0, size, size)
})
const land = () => picture(512, (c, size) => {
  c.fillStyle = '#fff'
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < 150; i++) {
    const [x, y, r] = [scatter(i) * size, (0.12 + scatter(i + 200) * 0.76) * size, 8 + scatter(i + 400) * 42]
    c.fillStyle = `rgba(${i % 3 ? '20,40,60' : '255,255,255'},${0.1 + scatter(i + 600) * 0.16})`
    for (const shift of [-size, 0, size]) {
      c.beginPath()
      c.ellipse(x + shift, y, r * 1.7, r * 0.55, scatter(i + 800) - 0.5, 0, 7)
      c.fill()
    }
  }
})

const standard = (options: THREE.MeshStandardMaterialParameters) => () => new THREE.MeshStandardMaterial(options)
const painted = standard({ roughness: 0.32, metalness: 0.25 })

/** Shared materials for the parts that the learner does not colour. */
const PARTS: Record<Exclude<Role, 'main'>, () => THREE.Material> = {
  dark: standard({ color: '#262c40', roughness: 0.45, metalness: 0.6 }),
  light: standard({ color: '#e6ebf5', roughness: 0.35, metalness: 0.3 }),
  window: standard({ color: '#0b2036', roughness: 0.06, metalness: 0.85, emissive: '#2a9bd6', emissiveIntensity: 0.35 }),
  lamp: standard({ color: '#fff3c9', emissive: '#ffe2a0', emissiveIntensity: 3 }),
  flame: () => new THREE.MeshBasicMaterial({ color: new THREE.Color('#59b8ff').multiplyScalar(2.6), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  wood: standard({ color: '#7b4d2b', roughness: 0.9 }),
  dirt: standard({ color: '#7d5637', roughness: 0.95 }),
  corona: () => new THREE.MeshBasicMaterial({ transparent: true }),
  air: () => new THREE.MeshBasicMaterial({ transparent: true }),
}

/** A soft rim of light around a round thing. */
export function rim(color: THREE.ColorRepresentation, strength: number, power: number) {
  return new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(color) }, strength: { value: strength }, power: { value: power } },
    vertexShader: 'varying vec3 n; varying vec3 v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 tint; uniform float strength; uniform float power; varying vec3 n; varying vec3 v; void main() { float edge = max(0., -dot(normalize(n), normalize(v))); gl_FragColor = vec4(tint * strength * pow(edge, power), 1.); }',
    side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  })
}

const LOOKS: Record<string, Look> = {
  spaceship: { main: painted, motion: 'fly', parts: () => [
    ['main', pipe(0.05, 0.17, 0.62, [0, 0, 0.16], FORWARD, 10)],
    ['main', pipe(0.17, 0.13, 0.4, [0, 0, -0.29], FORWARD, 10)],
    ['window', ball(0.1, [0, 0.13, 0.06], [0.85, 1.4, 1.9])],
    ['light', plate([[-0.12, 0.05], [0.12, 0.05], [0.36, -0.36], [-0.36, -0.36]], 0.1, 0)],
    ...both((s) => [
      ['main', plate([[0.12 * s, 0.12], [0.5 * s, -0.26], [0.5 * s, -0.42], [0.12 * s, -0.34]], 0.09, 0.02)],
      ['dark', pipe(0.075, 0.09, 0.34, [0.23 * s, 0, -0.3], FORWARD)],
      ['flame', pipe(0.06, 0.004, 0.26, [0.23 * s, 0, -0.58], FORWARD)],
      ['main', box(0.03, 0.5, 0.16, [0.4 * s, 0.22, -0.34], [0.2, 0, -0.25 * s])],
      ['lamp', ball(0.022, [0.49 * s, 0.03, -0.25], [1, 2, 1])],
    ]),
  ] },
  rocket: { main: painted, motion: 'aim', parts: () => [
    ['light', pipe(0.17, 0.17, 0.5, [0, -0.02, 0])],
    ['main', place(new THREE.SphereGeometry(0.17, 24, 12, 0, 7, 0, Math.PI / 2), [0, 0.23, 0], [0, 0, 0], [1, 1.6, 1])],
    ['main', pipe(0.175, 0.175, 0.07, [0, -0.14, 0])],
    ['window', ball(0.07, [0, 0.1, 0.13], [1, 1, 0.8])],
    ['dark', pipe(0.1, 0.14, 0.1, [0, -0.31, 0])],
    ['flame', pipe(0.1, 0.004, 0.3, [0, -0.5, 0])],
    ...[0, 1, 2, 3].map((i): Part => ['main', place(box(0.04, 0.26, 0.2, [0, -0.26, 0.22], [0.35, 0, 0]), [0, 0, 0], [0, (i * Math.PI) / 2 + 0.78, 0])]),
  ] },
  drone: { main: painted, motion: 'hover', parts: () => [
    ['main', ball(0.2, [0, 0, 0], [1, 0.8, 1.25])],
    ['window', ball(0.1, [0, 0.02, 0.19], [1.1, 0.7, 0.8])],
    ...both((x) => both((z): Part[] => [
      ['dark', box(0.05, 0.05, 0.4, [0.17 * x, 0.02, 0.17 * z], [0, (x * z * Math.PI) / 4, 0])],
      ['dark', pipe(0.035, 0.035, 0.12, [0.32 * x, 0.06, 0.32 * z])],
      ['lamp', place(new THREE.TorusGeometry(0.155, 0.012, 8, 32), [0.32 * x, 0.12, 0.32 * z], FORWARD)],
      ['light', box(0.29, 0.012, 0.03, [0.32 * x, 0.13, 0.32 * z], [0, x + z, 0])],
    ])),
  ] },
  robot: { main: painted, motion: 'hover', parts: () => [
    ['main', box(0.5, 0.36, 0.34, [0, -0.08, 0])],
    ['light', box(0.56, 0.32, 0.4, [0, 0.27, 0])],
    ['window', box(0.46, 0.2, 0.06, [0, 0.27, 0.19])],
    ['lamp', ball(0.035, [0, 0.47, 0])],
    ...both((s): Part[] => [
      ['lamp', ball(0.04, [0.11 * s, 0.28, 0.225], [1, 1.3, 0.5])],
      ['dark', box(0.1, 0.32, 0.14, [0.33 * s, -0.08, 0.02], [0, 0, 0.12 * s])],
      ['dark', box(0.15, 0.2, 0.24, [0.13 * s, -0.38, 0.02])],
    ]),
  ] },
  car: { main: standard({ roughness: 0.18, metalness: 0.45 }), motion: 'turn', parts: () => [
    ['main', box(0.86, 0.36, 0.98, [0, -0.1, 0])],
    ['window', box(0.68, 0.36, 0.46, [0, 0.18, -0.08])],
    ['main', box(0.6, 0.06, 0.36, [0, 0.38, -0.08])],
    ['dark', box(0.8, 0.12, 0.05, [0, -0.2, 0.48])],
    ['main', box(0.84, 0.06, 0.12, [0, 0.24, -0.42])],
    ...both((s): Part[] => [
      ['lamp', box(0.18, 0.1, 0.04, [0.29 * s, -0.04, 0.48])],
      ['dark', pipe(0.13, 0.13, 0.14, [0.42 * s, -0.27, 0.3], SIDE).scale(1, 1.4, 0.72).translate(0, 0.1, 0.085)],
      ['dark', pipe(0.13, 0.13, 0.14, [0.42 * s, -0.27, -0.3], SIDE).scale(1, 1.4, 0.72).translate(0, 0.1, -0.085)],
    ]),
  ] },
  tank: { main: standard({ roughness: 0.6, metalness: 0.3 }), motion: 'turn', parts: () => [
    ['main', box(0.7, 0.34, 0.86, [0, -0.12, 0])],
    ['main', pipe(0.24, 0.31, 0.26, [0, 0.18, -0.08], [0, 0, 0], 12).scale(1, 1, 0.8)],
    ['dark', pipe(0.045, 0.055, 0.5, [0, 0.2, 0.32], FORWARD).scale(1, 1, 0.88)],
    ['dark', pipe(0.09, 0.09, 0.05, [0.1, 0.34, -0.12])],
    ['lamp', ball(0.035, [0.24, 0, 0.43])], ['lamp', ball(0.035, [-0.24, 0, 0.43])],
    ...both((s): Part[] => [
      ['dark', box(0.2, 0.38, 0.98, [0.39 * s, -0.3, 0])],
      ...[-0.32, -0.11, 0.11, 0.32].map((z): Part => ['light', pipe(0.09, 0.09, 0.03, [0.495 * s, -0.3, z], SIDE).scale(1, 1, 1)]),
    ]),
  ] },
  tree: { main: standard({ roughness: 0.85, flatShading: true }), parts: () => [
    ['wood', pipe(0.06, 0.1, 0.34, [0, -0.33, 0], [0, 0, 0], 7)],
    ['main', pipe(0.02, 0.44, 0.42, [0, -0.05, 0], [0, 0.4, 0], 8)],
    ['main', pipe(0.02, 0.35, 0.36, [0, 0.14, 0], [0, 1, 0], 8)],
    ['main', pipe(0, 0.24, 0.3, [0, 0.35, 0], [0, 1.7, 0], 8)],
  ] },
  crystal: { motion: 'spin', main: () => new THREE.MeshPhysicalMaterial({ roughness: 0.08, metalness: 0.1, flatShading: true, clearcoat: 1, emissiveIntensity: 0.45, userData: { glows: true } }), parts: () => [
    ['main', place(new THREE.OctahedronGeometry(0.5), [0, 0, 0], [0, 0, 0], [0.48, 1, 0.48])],
    ['main', place(new THREE.OctahedronGeometry(0.28), [0.22, -0.2, 0.06], [0, 0.4, -0.45], [0.5, 1, 0.5])],
    ['main', place(new THREE.OctahedronGeometry(0.24), [-0.2, -0.24, -0.08], [0.2, 0.9, 0.5], [0.5, 1, 0.5])],
  ] },
  asteroid: { motion: 'tumble', main: standard({ roughness: 0.92, metalness: 0.08, flatShading: true }), parts: () => [['main', boulder(5, 0.5)]] },
  planet: { motion: 'spin', main: () => new THREE.MeshStandardMaterial({ map: land(), roughness: 0.75 }), parts: () => [
    ['main', new THREE.SphereGeometry(0.485, 48, 32)],
    ['air', new THREE.SphereGeometry(0.56, 48, 32)],
  ] },
  star: { motion: 'spin', main: () => new THREE.MeshStandardMaterial({ map: land(), roughness: 1, emissiveIntensity: 1.7, userData: { glows: true } }), parts: () => [
    ['main', new THREE.SphereGeometry(0.5, 48, 32)],
    ['corona', new THREE.SphereGeometry(0.78, 48, 32)],
  ] },
  coin: { motion: 'spin', main: standard({ roughness: 0.28, metalness: 0.55 }), parts: () => [
    ['main', pipe(0.44, 0.44, 0.09, [0, 0, 0], FORWARD, 40)],
    ['main', place(new THREE.TorusGeometry(0.44, 0.06, 12, 48), [0, 0, 0])],
    ['main', place(new THREE.OctahedronGeometry(0.2), [0, 0, 0], [0, 0, 0], [1, 1, 0.45])],
  ] },
  // Materials: the thing stays a cube or a ball.
  grass: { main: () => new THREE.MeshStandardMaterial({ map: pixels(patches(16, 70)), roughness: 0.95 }), parts: () => [] },
  rock: { main: () => new THREE.MeshStandardMaterial({ map: pixels(patches(12, 110)), roughness: 0.95 }), parts: () => [] },
  neon: { main: standard({ roughness: 0.4, userData: { glows: 'neon' } }), parts: () => [] },
  metal: { main: standard({ roughness: 0.2, metalness: 0.85 }), parts: () => [] },
  glass: { main: () => new THREE.MeshPhysicalMaterial({ roughness: 0.04, metalness: 0, transparent: true, opacity: 0.38, clearcoat: 1, envMapIntensity: 2 }), parts: () => [] },
}

/** Green on top, with earth below, like in block games. */
function growGrass(material: THREE.MeshStandardMaterial) {
  material.vertexColors = true
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
      'float green = max(step(0.5, vColor.r), step(0.74, vColor.g + (sampledDiffuseColor.r - 0.85) * 0.5)); diffuseColor.rgb = mix(vec3(0.2, 0.095, 0.04) * sampledDiffuseColor.rgb, diffuseColor.rgb, green);')
  }
}

function pixels(texture: THREE.Texture) {
  texture.magFilter = THREE.NearestFilter
  return texture
}

const SMOOTH: Look = { main: standard({ roughness: 0.38, metalness: 0.05 }), parts: () => [] }

export type Model = { group: THREE.Group; main: THREE.MeshStandardMaterial; motion: Motion; flames: THREE.Object3D[]; halo: THREE.ShaderMaterial | null; dispose(): void }

/** Builds things, and shares every shape between things that look the same. */
export class ModelShop {
  private shapes = new Map<string, [Role, THREE.BufferGeometry][]>()
  private materials = new Map<Role, THREE.Material>()
  private maps = new Map<string, THREE.Texture | null>()
  private blocks = new Map<string, THREE.BufferGeometry>()
  private sphere = new THREE.SphereGeometry(0.5, 48, 32)

  /** Is this drawn as a block of its real size, so that corners and patterns keep their shape? */
  static isBlock(kind: string, look: string) {
    return kind === 'cube' && (!LOOKS[look] || (MATERIALS.has(look)))
  }

  build(kind: string, look: string): Model {
    const recipe = LOOKS[look] ?? SMOOTH
    const main = recipe.main!() as THREE.MeshStandardMaterial
    // Pictures are drawn once for each look, not for each thing.
    if (!this.maps.has(look)) this.maps.set(look, main.map)
    else if (main.map !== this.maps.get(look)) {
      main.map?.dispose()
      main.map = this.maps.get(look)!
    }
    const group = new THREE.Group()
    const flames: THREE.Object3D[] = []
    let halo: THREE.ShaderMaterial | null = null
    const add = (shape: THREE.BufferGeometry, material: THREE.Material, shadow = true) => {
      const mesh = new THREE.Mesh(shape, material)
      mesh.castShadow = mesh.receiveShadow = shadow
      group.add(mesh)
      return mesh
    }
    const parts = this.partsOf(look, recipe)
    if (ModelShop.isBlock(kind, look)) {
      if (look === 'grass') growGrass(main)
      if (look === 'neon') {
        if (!this.maps.has('tubes')) this.maps.set('tubes', tubes())
        main.emissiveMap = this.maps.get('tubes')!
      }
      add(new THREE.BufferGeometry(), main) // the caller gives it a block of the right size
    } else if (parts.length === 0) add(this.sphere, main)
    for (const [role, shape] of parts) {
      if (role === 'main') add(shape, main)
      else if (role === 'air' || role === 'corona') {
        halo = role === 'air' ? rim('#7fc4ff', 3.4, 3.2) : rim('#ffffff', 1.5, 2.2)
        add(shape, halo, false)
      } else if (role === 'flame') flames.push(add(shape, this.material(role), false))
      else add(shape, this.material(role))
    }
    return { group, main, motion: recipe.motion ?? null, flames, halo, dispose: () => { main.dispose(); halo?.dispose() } }
  }

  /** A block with slightly round edges, and patterns that keep their scale. */
  block(w: number, h: number, d: number, look: string) {
    const sizes = [w, h, d].map((n) => Math.max(0.001, Math.abs(n)))
    const key = [...sizes.map((n) => n.toFixed(3)), look === 'grass' || look === 'neon' ? look : ''].join()
    let shape = this.blocks.get(key)
    if (!shape) {
      // A thing that grows on every tick would fill the memory with shapes.
      if (this.blocks.size > 80) {
        for (const old of this.blocks.values()) old.dispose()
        this.blocks.clear()
      }
      const [a, b, c] = sizes
      shape = new RoundedBoxGeometry(a, b, c, 2, Math.min(a, b, c) * 0.07)
      const [spots, normals, uv] = [shape.getAttribute('position'), shape.getAttribute('normal'), shape.getAttribute('uv')]
      const colors = new Float32Array(spots.count * 3).fill(1)
      // Neon tubes follow the edges, so their picture covers each side once.
      if (look === 'neon') return this.keep(key, shape)
      for (let i = 0; i < spots.count; i++) {
        const [nx, ny, nz] = [normals.getX(i), normals.getY(i), normals.getZ(i)].map(Math.abs)
        if (ny >= nx && ny >= nz) uv.setXY(i, spots.getX(i), spots.getZ(i))
        else if (nx >= nz) uv.setXY(i, spots.getZ(i), spots.getY(i))
        else uv.setXY(i, spots.getX(i), spots.getY(i))
        // For grass: is this the top, and how high is it?
        colors.set([normals.getY(i) > 0.5 ? 1 : 0, spots.getY(i) / b + 0.5, 0], i * 3)
      }
      shape.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      this.keep(key, shape)
    }
    return shape
  }

  private keep(key: string, shape: THREE.BufferGeometry) {
    this.blocks.set(key, shape)
    return shape
  }

  private partsOf(look: string, recipe: Look) {
    let ready = this.shapes.get(look)
    if (!ready) {
      const byRole = new Map<Role, THREE.BufferGeometry[]>()
      for (const [role, shape] of recipe.parts()) {
        const flat = shape.index ? shape.toNonIndexed() : shape
        flat.clearGroups()
        byRole.set(role, [...(byRole.get(role) ?? []), flat])
      }
      ready = [...byRole].map(([role, shapes]): [Role, THREE.BufferGeometry] => [role, shapes.length > 1 ? mergeGeometries(shapes) : shapes[0]])
      this.shapes.set(look, ready)
    }
    return ready
  }

  private material(role: Exclude<Role, 'main'>) {
    let material = this.materials.get(role)
    if (!material) this.materials.set(role, material = PARTS[role]())
    return material
  }

  dispose() {
    for (const parts of this.shapes.values()) for (const [, shape] of parts) shape.dispose()
    for (const shape of this.blocks.values()) shape.dispose()
    for (const material of this.materials.values()) material.dispose()
    for (const map of this.maps.values()) map?.dispose()
    this.sphere.dispose()
  }
}

const MATERIALS = new Set(['grass', 'rock', 'neon', 'metal', 'glass'])
