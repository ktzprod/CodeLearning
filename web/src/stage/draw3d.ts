import * as THREE from 'three'
import type { Frame, Thing } from '../python/types'
import { HEIGHT, paintFlatThings, paintSpeech, prepare, skyColors, WIDTH, type Renderer } from './draw2d'

const isSolid = (thing: Thing) => thing.kind === 'cube' || thing.kind === 'ball'

/** Draws cubes and balls with Three.js, and flat things such as labels on top. */
export class Renderer3D implements Renderer {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 400)
  private meshes = new Map<number, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>()
  private cube = new THREE.BoxGeometry(1, 1, 1)
  private ball = new THREE.SphereGeometry(0.5, 32, 20)
  private grid = new THREE.GridHelper(20, 20, '#ffffff', '#ffffff')
  private axes = new THREE.AxesHelper(2.5)
  private stars: THREE.Points
  private background = ''
  private stopListening = new AbortController()
  // How far the learner has dragged the view away from the program's camera.
  private yaw = 0
  private pitch = 0

  constructor(canvas: HTMLCanvasElement, private overlay: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true

    const sun = new THREE.DirectionalLight('#ffffff', 2.4)
    sun.position.set(8, 16, 10)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    const area = sun.shadow.camera
    area.left = area.bottom = -14
    area.right = area.top = 14
    area.far = 60
    sun.shadow.normalBias = 0.04
    this.scene.add(sun, new THREE.HemisphereLight('#dfe9ff', '#6d5f7a', 1.5))

    const material = this.grid.material as THREE.Material
    material.transparent = true
    material.opacity = 0.13
    this.axes.setColors('#ff5a43', '#7ddc4f', '#4d9bff')
    this.scene.add(this.grid, this.axes)

    const places = new Float32Array(900)
    for (let i = 0; i < places.length; i += 3) {
      const direction = new THREE.Vector3().randomDirection().multiplyScalar(120)
      direction.toArray(places, i)
    }
    const starShape = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(places, 3))
    this.stars = new THREE.Points(starShape, new THREE.PointsMaterial({ color: '#ffffff', size: 1.8, sizeAttenuation: false }))
    this.scene.add(this.stars)
    this.listenForDragging()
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

  draw(frame: Frame, showGrid: boolean) {
    this.paintBackground(frame.background)
    this.grid.visible = this.axes.visible = showGrid
    this.aimCamera(frame.camera)
    this.updateMeshes(frame.things.filter(isSolid))

    const { clientWidth, clientHeight } = this.overlay
    if (clientWidth > 0 && clientHeight > 0) this.renderer.setSize(clientWidth, clientHeight, false)
    this.renderer.render(this.scene, this.camera)

    const c = prepare(this.overlay)
    paintFlatThings(c, frame.things.filter((thing) => !isSolid(thing)))
    for (const thing of frame.things) {
      if (!isSolid(thing) || !thing.speech) continue
      const point = new THREE.Vector3(thing.x, thing.y + thing.h / 2, thing.z).project(this.camera)
      if (point.z < 1) paintSpeech(c, thing.speech, ((point.x + 1) / 2) * WIDTH, ((1 - point.y) / 2) * HEIGHT)
    }
  }

  private paintBackground(name: string) {
    if (name === this.background) return
    this.background = name
    const canvas = document.createElement('canvas')
    canvas.width = 2
    canvas.height = 256
    const c = canvas.getContext('2d')!
    const gradient = c.createLinearGradient(0, 0, 0, 256)
    skyColors(name).forEach((color, i) => gradient.addColorStop(i, color))
    c.fillStyle = gradient
    c.fillRect(0, 0, 2, 256)
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose()
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    this.scene.background = texture
    this.stars.visible = name === 'space' || name === 'night'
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

  private updateMeshes(things: Thing[]) {
    const seen = new Set<number>()
    for (const thing of things) {
      seen.add(thing.id)
      let mesh = this.meshes.get(thing.id)
      if (!mesh) {
        mesh = new THREE.Mesh(thing.kind === 'ball' ? this.ball : this.cube, new THREE.MeshStandardMaterial({ roughness: 0.55 }))
        mesh.castShadow = mesh.receiveShadow = true
        this.meshes.set(thing.id, mesh)
        this.scene.add(mesh)
      }
      mesh.position.set(thing.x, thing.y, thing.z)
      mesh.scale.set(thing.w || 0.001, thing.h || 0.001, thing.d || 0.001)
      mesh.rotation.y = (thing.angle * Math.PI) / 180
      if (mesh.userData.color !== thing.color) {
        mesh.userData.color = thing.color
        mesh.material.color.set(CSS.supports('color', thing.color) ? thing.color : '#888888')
      }
    }
    for (const [id, mesh] of this.meshes) {
      if (seen.has(id)) continue
      this.scene.remove(mesh)
      mesh.material.dispose()
      this.meshes.delete(id)
    }
  }

  dispose() {
    this.stopListening.abort()
    this.updateMeshes([])
    this.cube.dispose()
    this.ball.dispose()
    this.renderer.dispose()
  }
}
