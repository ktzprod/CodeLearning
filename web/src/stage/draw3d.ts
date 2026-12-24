import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { Burst, Frame, Thing } from '../python/types'
import { HEIGHT, paintFlatThings, paintSpeech, prepare, WIDTH, type Renderer } from './draw2d'
import { ModelShop, scatter, type Model } from './looks'
import { Scenery } from './scenery'

const isSolid = (thing: Thing) => thing.kind === 'cube' || thing.kind === 'ball'
const UP = new THREE.Vector3(0, 1, 0)
const SPARKS = 36
const SPARK_SECONDS = 1.1

type Actor = { model: Model; key: string; color: string; before: THREE.Vector3; lean: number; seed: number }
type Sparks = { mesh: THREE.InstancedMesh; born: number; at: THREE.Vector3; ways: THREE.Vector3[]; size: number }

/** How much the computer can do. It only goes down, so the picture never flickers between two. */
const enum Quality { Simple, Good, Best }

/** Draws cubes and balls with Three.js, and flat things such as labels on top. */
export class Renderer3D implements Renderer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 400)
  private composer: EffectComposer
  private glow = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 1.2)
  private scenery: Scenery
  private shop = new ModelShop()
  private actors = new Map<number, Actor>()
  private sparks: Sparks[] = []
  private burst = 0
  private grid = new THREE.GridHelper(20, 20, '#ffffff', '#ffffff')
  private axes = new THREE.AxesHelper(2.5)
  private quality = Quality.Best
  private simple = false
  private width = 0
  private height = 0
  private drawnAt = 0
  private slowFrames = 0
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  private stopListening = new AbortController()
  // How far the learner has dragged the view away from the program's camera.
  private yaw = 0
  private pitch = 0

  constructor(canvas: HTMLCanvasElement, private overlay: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.shadowMap.enabled = true
    // Keeps the colours that the learner chose, also in bright light.
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }))
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    // Only what is brighter than white glows: lamps, engines, stars and sparks.
    this.composer.addPass(this.glow)
    this.composer.addPass(new OutputPass())
    this.simple = this.drawsWithoutGraphicsCard()
    this.scenery = new Scenery(this.renderer, this.scene, this.simple)

    const material = this.grid.material as THREE.Material
    material.transparent = true
    material.opacity = 0.16
    material.depthWrite = false
    this.axes.setColors('#ff5a43', '#7ddc4f', '#4d9bff')
    this.scene.add(this.grid, this.axes)
    this.setQuality(this.simple ? Quality.Simple : Quality.Best)
    this.listenForDragging()
  }

  private drawsWithoutGraphicsCard() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    if (/swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)))) return true
    // Some browsers hide the name, so measure too: a graphics card needs about 1 ms for this.
    const target = new THREE.WebGLRenderTarget(512, 512)
    const work = new THREE.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4(position.xy * 2., 0., 1.); }',
      fragmentShader: 'void main() { vec4 v = gl_FragCoord * .01; for (int i = 0; i < 64; i++) v = sin(v.yzwx * 1.3 + float(i)); gl_FragColor = v; }',
    })
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), work)
    sheet.frustumCulled = false
    let best = Infinity
    this.renderer.setRenderTarget(target)
    for (let i = 0; i < 4; i++) {
      const start = performance.now()
      this.renderer.render(sheet, this.camera)
      this.renderer.readRenderTargetPixels(target, 0, 0, 1, 1, new Uint8Array(4)) // waits until it is drawn
      if (i > 0) best = Math.min(best, performance.now() - start) // the first one also prepares the program
    }
    this.renderer.setRenderTarget(null)
    target.dispose()
    work.dispose()
    sheet.geometry.dispose()
    return best > 10
  }

  private setQuality(quality: Quality) {
    this.quality = quality
    this.slowFrames = 0
    this.renderer.domElement.dataset.quality = ['simple', 'good', 'best'][quality]
    const { shadow } = this.scenery.sun
    shadow.mapSize.setScalar([512, 1024, 2048][quality])
    shadow.map?.dispose()
    shadow.map = null
    this.width = 0 // the next picture sets the size again
  }

  /** Draw with less detail when this computer cannot keep up. */
  private watchSpeed(now: number) {
    const took = now - this.drawnAt
    this.drawnAt = now
    if (took > 450) return // a picture that stands still, or a page that was asleep
    // The slower it is, the sooner it changes: after 25 pictures of 30 ms, or 3 of 270 ms.
    this.slowFrames = Math.max(0, this.slowFrames + (took > 30 ? Math.min(took / 30, 9) : -0.5))
    if (this.slowFrames > 25 && this.quality > Quality.Simple) this.setQuality(this.quality - 1)
  }

  private listenForDragging() {
    const { signal } = this.stopListening
    this.overlay.addEventListener('pointerdown', (event) => this.overlay.setPointerCapture(event.pointerId), { signal })
    this.overlay.addEventListener('pointermove', (event) => {
      if (!this.overlay.hasPointerCapture(event.pointerId)) return
      this.yaw -= event.movementX * 0.01
      this.pitch -= event.movementY * 0.01
    }, { signal })
  }

  restart() {
    this.burst = 0
    for (const { mesh } of this.sparks) this.forget(mesh)
    this.sparks = []
  }

  draw(frame: Frame, showGrid: boolean) {
    const now = performance.now()
    const passed = Math.min(0.1, (now - this.drawnAt) / 1000)
    this.watchSpeed(now)
    const glow = this.scenery.show(frame.background)
    if (glow) [this.glow.strength, this.glow.threshold] = glow
    this.grid.visible = this.axes.visible = showGrid
    this.aimCamera(frame.camera)
    this.scenery.follow(new THREE.Vector3(...frame.camera.target), this.calm ? 0 : now / 1000)
    this.updateActors(frame.things.filter(isSolid), now / 1000, passed)
    for (const burst of frame.bursts) if (burst.id > this.burst) this.throwSparks(burst, now)
    this.moveSparks(now)
    this.resize()
    if (this.quality === Quality.Simple) this.renderer.render(this.scene, this.camera)
    else this.composer.render(passed)

    const c = prepare(this.overlay)
    paintFlatThings(c, frame.things.filter((thing) => !isSolid(thing)))
    for (const thing of frame.things) {
      if (!isSolid(thing) || !thing.speech) continue
      const point = new THREE.Vector3(thing.x, thing.y + thing.h / 2, thing.z).project(this.camera)
      if (point.z < 1) paintSpeech(c, thing.speech, ((point.x + 1) / 2) * WIDTH, ((1 - point.y) / 2) * HEIGHT)
    }
  }

  private resize() {
    const { clientWidth, clientHeight } = this.overlay
    if (clientWidth === 0 || clientHeight === 0 || (clientWidth === this.width && clientHeight === this.height)) return
    this.width = clientWidth
    this.height = clientHeight
    const sharpness = Math.min(window.devicePixelRatio || 1, [this.simple ? 0.75 : 1, 1.25, 2][this.quality])
    this.renderer.setPixelRatio(sharpness)
    this.renderer.setSize(clientWidth, clientHeight, false)
    this.composer.setPixelRatio(sharpness)
    this.composer.setSize(clientWidth, clientHeight)
  }

  private aimCamera({ x, y, z, target }: Frame['camera']) {
    const middle = new THREE.Vector3(...target)
    const place = new THREE.Spherical().setFromVector3(new THREE.Vector3(x, y, z).sub(middle))
    place.radius = Math.max(place.radius, 0.01)
    place.theta += this.yaw
    place.phi = Math.min(Math.max(place.phi + this.pitch, 0.02), Math.PI - 0.02)
    this.camera.position.setFromSpherical(place).add(middle)
    this.camera.lookAt(middle)
    this.camera.updateMatrixWorld()
  }

  private updateActors(things: Thing[], seconds: number, passed: number) {
    const seen = new Set<number>()
    for (const thing of things) {
      seen.add(thing.id)
      const key = `${thing.kind} ${thing.look}`
      let actor = this.actors.get(thing.id)
      if (actor && actor.key !== key) {
        this.remove(thing.id, actor)
        actor = undefined
      }
      if (!actor) {
        const model = this.shop.build(thing.kind, thing.look)
        actor = { model, key, color: '', before: new THREE.Vector3(thing.x, thing.y, thing.z), lean: 0, seed: scatter(thing.id) * 6 }
        this.actors.set(thing.id, actor)
        if (this.simple) this.withoutReflections(model.group)
        this.scene.add(model.group)
      }
      const { group } = actor.model
      group.position.set(thing.x, thing.y, thing.z)
      if (ModelShop.isBlock(thing.kind, thing.look)) (group.children[0] as THREE.Mesh).geometry = this.shop.block(thing.w, thing.h, thing.d, thing.look)
      else group.scale.set(thing.w || 0.001, thing.h || 0.001, thing.d || 0.001)
      this.animate(actor, thing, seconds, passed)
      if (actor.color !== thing.color) this.paint(actor, thing.color)
    }
    for (const [id, actor] of this.actors) if (!seen.has(id)) this.remove(id, actor)
  }

  /** Metal shows its surroundings. When there are none to show, it would be black. */
  private withoutReflections(model: THREE.Object3D) {
    model.traverse((part) => {
      if (part instanceof THREE.Mesh && part.material instanceof THREE.MeshStandardMaterial) part.material.metalness = Math.min(part.material.metalness, 0.2)
    })
  }

  private paint(actor: Actor, color: string) {
    actor.color = color
    const { main, halo } = actor.model
    main.color.set(CSS.supports('color', color) ? color : '#888888')
    if (main.userData.glows) {
      // Deeper than the colour itself, or it would look white. Dark colours get more power, so that all glow alike.
      const { r, g, b } = main.emissive.setRGB(main.color.r ** 1.5, main.color.g ** 1.5, main.color.b ** 1.5)
      if (main.userData.glows === 'neon') main.emissiveIntensity = THREE.MathUtils.clamp(1.7 / (r * 0.21 + g * 0.72 + b * 0.07 + 0.001), 1.5, 6)
    }
    if (main.userData.glows && main.map) main.emissiveMap = main.map
    if (halo && main.userData.glows) (halo.uniforms.tint.value as THREE.Color).copy(main.color)
  }

  /** Small movements that make a model feel alive. The learner's numbers stay in charge of where it is. */
  private animate(actor: Actor, thing: Thing, seconds: number, passed: number) {
    const { group, motion, flames } = actor.model
    const turn = (thing.angle * Math.PI) / 180
    const moved = group.position.clone().sub(actor.before)
    actor.before.copy(group.position)
    group.rotation.set(0, turn, 0)
    if (this.calm || !motion) return
    const time = seconds + actor.seed
    if (motion === 'spin') group.rotation.y += time * 0.5
    else if (motion === 'tumble') group.rotation.set(time * 0.35, turn + time * 0.5, actor.seed)
    else if (motion === 'aim') {
      // Point the nose where it flies to. A rocket that stands still points up.
      const goal = new THREE.Quaternion()
      if (moved.length() > 0.004) goal.setFromUnitVectors(UP, moved.normalize())
      else if (passed > 0 && actor.lean > 0) goal.copy(group.userData.nose as THREE.Quaternion)
      actor.lean = moved.lengthSq() > 0 ? 30 : Math.max(0, actor.lean - 1)
      const nose = (group.userData.nose ??= new THREE.Quaternion()) as THREE.Quaternion
      nose.slerp(goal, Math.min(1, passed * 7))
      group.quaternion.copy(nose)
    } else {
      const speed = passed > 0 ? moved.divideScalar(passed) : moved.set(0, 0, 0)
      const sideways = speed.x * Math.cos(turn) - speed.z * Math.sin(turn)
      const most = motion === 'turn' ? 0.06 : 0.5
      actor.lean += (THREE.MathUtils.clamp(-sideways * 0.13, -most, most) - actor.lean) * Math.min(1, passed * 6)
      group.rotation.z = actor.lean
      if (motion === 'hover' && thing.look === 'drone') group.rotation.x = Math.sin(time * 2) * 0.04
    }
    for (const flame of flames) flame.scale.setScalar(0.94 + Math.sin(time * 41) * 0.035 + Math.sin(time * 67) * 0.03)
  }

  private throwSparks({ id, x, y, z, size, color }: Burst, now: number) {
    this.burst = id
    if (this.calm) return
    const light = new THREE.Color(CSS.supports('color', color) ? color : 'gold').lerp(new THREE.Color('#ffd27a'), 0.35).multiplyScalar(3)
    const mesh = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshBasicMaterial({ color: light, fog: false }), SPARKS)
    mesh.frustumCulled = false
    const ways = Array.from({ length: SPARKS }, () => new THREE.Vector3().randomDirection().multiplyScalar(3 + Math.random() * 6))
    this.scene.add(mesh)
    this.sparks.push({ mesh, born: now, at: new THREE.Vector3(x, y, z), ways, size: THREE.MathUtils.clamp(size, 0.3, 3) })
  }

  private moveSparks(now: number) {
    const spot = new THREE.Object3D()
    this.sparks = this.sparks.filter(({ mesh, born, at, ways, size }) => {
      const age = (now - born) / 1000
      if (age > SPARK_SECONDS) {
        this.forget(mesh)
        return false
      }
      const far = (1 - Math.exp(-age * 3.2)) / 3.2
      ways.forEach((way, i) => {
        spot.position.copy(way).multiplyScalar(far * Math.sqrt(size)).add(at)
        spot.position.y -= age * age * 1.4
        spot.rotation.set(age * 9 + i, age * 7, i)
        spot.scale.setScalar(0.15 * Math.sqrt(size) * (1 - age / SPARK_SECONDS))
        spot.updateMatrix()
        mesh.setMatrixAt(i, spot.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
      return true
    })
  }

  private forget(mesh: THREE.InstancedMesh) {
    this.scene.remove(mesh)
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
    mesh.dispose()
  }

  private remove(id: number, { model }: Actor) {
    this.scene.remove(model.group)
    model.dispose()
    this.actors.delete(id)
  }

  dispose() {
    this.stopListening.abort()
    this.restart()
    for (const [id, actor] of this.actors) this.remove(id, actor)
    this.shop.dispose()
    this.scenery.dispose()
    this.composer.dispose()
    this.renderer.dispose()
  }
}
