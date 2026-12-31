<script setup lang="ts">
  import {
    BufferAttribute,
    BufferGeometry,
    Group,
    InstancedMesh,
    MathUtils,
    Mesh,
    Object3D,
    PerspectiveCamera,
    PlaneGeometry,
    Points,
    Scene,
    ShaderMaterial,
    SphereGeometry,
    Vector2,
    Vector3,
    WebGLRenderer
  } from 'three'
  import { onMounted, onUnmounted, ref, watch } from 'vue'
  import { $isLightTheme } from '@/stores/theme'
  import { ThemeType } from '@/types/portfolio.d'
  import { useInputRotation } from '@/composables/useInputRotation'
  import { useStore } from '@nanostores/vue'

  // Configuration
  const MOON_COUNT = 12
  const ORBIT_X = 14
  const ORBIT_Z = 10
  const ORBIT_Z_BACK = 14 // The far half reaches further, to pass above the headings
  const CAMERA_DISTANCE = 30
  const CAMERA_ELEVATION = 34 // Degrees above the orbit
  const FRAMED_ASPECT = 1.6 // Narrower viewports zoom out to keep the orbit in view...
  const MIN_FRAMED_ASPECT = 1.2 // ...until here, then crop its sides to clear the text
  const ORBIT_TILT = 12 // Degrees, lowering the left side and raising the right
  const ORBIT_SECONDS = 150
  const PLANET_SPEED = 0.02 // Share of half the viewport travelled per second
  const INTRO_SECONDS = 3.4
  const THEME_FADE_SECONDS = 0.5
  const GLOW_DROP = 2.2
  const GALAXY_BAR_LENGTH = 2.9 // Half the length of the central bar
  const GALAXY_WINDING = 2.6 // Higher values wrap the arms more tightly
  const GALAXY_SPIN = 0.015 // Radians per second
  const GALAXY_OPACITY = 0.56
  const GALAXY_STAR_COUNT = 350
  const DUST_COUNT = 320
  const DUST_SPREAD = 44

  const canvasRef = ref<HTMLCanvasElement | null>(null)
  const isLightTheme = useStore($isLightTheme)

  let camera: PerspectiveCamera
  let renderer: WebGLRenderer | undefined
  let scene: Scene
  let system: Group
  let moons: InstancedMesh
  let planet: Mesh
  let glow: Mesh
  let dust: Points
  let galaxy: Group
  let galaxyStars: Points
  let animationId = 0
  let lastFrame = 0
  let elapsed = 0
  let themeTarget = 0
  let reducedMotion = false

  const moonVariations = Array.from({ length: MOON_COUNT }, (_, i) => ({
    angle: (i / MOON_COUNT) * Math.PI * 2 + Math.sin(i * 12.9) * 0.05,
    height: Math.sin(i * 7.3) * 0.35,
    size: 1.15 + Math.sin(i * 4.1) * 0.1
  }))
  const placeholder = new Object3D()

  // Shared by reference across every material, so each value is set once per frame
  const uniforms = {
    uTime: { value: 0 },
    uTurn: { value: 0 },
    uTheme: { value: 0 },
    uDust: { value: 0 },
    uCore: { value: 0 },
    uReveal: { value: 0 },
    uPlanetLight: { value: new Vector2(0, 1) },
    uPixelRatio: { value: 1 }
  }

  const input = useInputRotation({
    mouseSensitivity: 0.00015,
    touchSensitivity: 0.0008,
    gyroSensitivity: 0.004,
    lerpFactor: 0.04
  })

  const sphereVertexShader = `
    varying vec3 vNormal;
    varying vec3 vToCore;
    varying vec3 vToCamera;

    void main() {
      mat4 toWorld = modelMatrix;
      #ifdef USE_INSTANCING
        toWorld = modelMatrix * instanceMatrix;
      #endif

      vec4 worldPosition = toWorld * vec4(position, 1.0);
      vNormal = mat3(toWorld) * normal;
      vToCore = -worldPosition.xyz;
      vToCamera = cameraPosition - worldPosition.xyz;
      gl_Position = projectionMatrix * viewMatrix * worldPosition;
    }
  `

  // Moons are lit from the core at the centre of the system, so the phases come
  // from where each one sits on the orbit.
  const moonFragmentShader = `
    uniform float uTheme;
    uniform float uReveal;
    varying vec3 vNormal;
    varying vec3 vToCore;
    varying vec3 vToCamera;

    void main() {
      vec3 normal = normalize(vNormal);
      float facing = max(dot(normal, normalize(vToCamera)), 0.0);
      float toCore = dot(normal, normalize(vToCore));

      // The lit side brightens towards the core, so full moons don't look flat
      float light = smoothstep(-0.05, 0.42, toCore);
      float shade = mix(0.78, 1.0, smoothstep(0.2, 1.0, toCore));

      // A fine edge that wraps past the crescent and fades around the far side
      float edge = pow(1.0 - facing, 5.0) * smoothstep(-0.95, 0.05, toCore);
      float lit = clamp(light * shade + edge * 0.85, 0.0, 1.0) * uReveal;

      // Unlit sides sit close to the page background in both themes
      vec3 dark = mix(vec3(0.035, 0.034, 0.04), vec3(0.95, 0.93, 0.99), lit);
      vec3 pale = mix(vec3(0.975, 0.982, 0.992), vec3(0.6, 0.68, 0.79), lit);

      float alpha = smoothstep(0.0, 0.6, uReveal);
      gl_FragColor = vec4(mix(dark, pale, uTheme) * alpha, alpha);
    }
  `

  // The planet matches the page background, leaving only a faint backlit edge
  const planetFragmentShader = `
    uniform float uTheme;
    uniform float uReveal;
    uniform vec2 uPlanetLight;
    varying vec3 vNormal;
    varying vec3 vToCamera;

    void main() {
      vec3 normal = normalize(vNormal);
      float facing = max(dot(normal, normalize(vToCamera)), 0.0);
      vec3 viewNormal = mat3(viewMatrix) * normal;

      float rim = pow(1.0 - facing, 9.0) + pow(1.0 - facing, 3.0) * 0.05;
      rim *= smoothstep(0.6, 1.0, dot(viewNormal.xy, uPlanetLight));

      vec3 dark = mix(vec3(0.05), vec3(0.88, 0.86, 0.93), rim * 0.42);
      vec3 pale = mix(vec3(1.0), vec3(0.5, 0.58, 0.7), rim * 0.6);

      float alpha = smoothstep(0.0, 0.6, uReveal);
      gl_FragColor = vec4(mix(dark, pale, uTheme) * alpha, alpha);
    }
  `

  const glowVertexShader = `
    varying vec2 vPosition;

    void main() {
      vPosition = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `

  const glowFragmentShader = `
    uniform float uTurn;
    uniform float uTheme;
    uniform float uOpacity;
    uniform float uCore;
    uniform float uDust;
    varying vec2 vPosition;

    const float BAR_LENGTH = ${GALAXY_BAR_LENGTH.toFixed(2)};
    const float WINDING = ${GALAXY_WINDING.toFixed(2)};

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float fbm(vec2 p) {
      // Turn each octave so the noise grid never lines up into blocks
      mat2 turnOctave = mat2(1.6, 1.2, -1.2, 1.6);
      float total = noise(p) * 0.5;
      p = turnOctave * p + 7.3;
      total += noise(p) * 0.27;
      p = turnOctave * p + 3.1;
      total += noise(p) * 0.15;
      p = turnOctave * p + 5.7;
      return total + noise(p) * 0.08;
    }

    // Brightness of a pair of opposite arms, where phase is the angle across them
    float arms(float phase, float sharpness) {
      return pow(0.5 + 0.5 * cos(phase * 2.0), sharpness);
    }

    void main() {
      // Work in the plane of the orbit, turning the same way as the moons
      vec2 p = vec2(vPosition.x, -vPosition.y);
      p = mat2(cos(uTurn), -sin(uTurn), sin(uTurn), cos(uTurn)) * p;

      float radius = length(p);
      float angle = atan(p.y, p.x);

      // Unwinding the angle by a logarithmic spiral straightens the arms
      float wind = log(max(radius, 0.05) / BAR_LENGTH) * WINDING;
      float unwound = angle + wind;

      // Clouds: wisps stretched along the arms, broken up by finer billows
      vec2 along = vec2(cos(unwound), sin(unwound)) * 2.6 + wind * 0.35;
      float wisps = fbm(along + 5.0);
      float billows = fbm(p * 0.9 + 20.0);
      float clouds = smoothstep(0.2, 0.85, wisps * 0.55 + billows * 0.55);

      // Two main arms leave the ends of the bar, with two fainter ones between
      float phase = unwound + (billows - 0.5) * 0.7;
      float spiral = arms(phase, 3.0) + arms(phase + 1.57, 4.0) * 0.4;
      float lanes = arms(phase + 0.42, 14.0) * smoothstep(0.3, 0.6, wisps);
      spiral = spiral * mix(0.35, 1.25, clouds) * (1.0 - lanes * 0.7);
      spiral *= smoothstep(BAR_LENGTH * 0.5, BAR_LENGTH * 1.2, radius);
      spiral *= exp(-radius * 0.17) * (1.0 - smoothstep(7.5, 12.5, radius));

      // The bar and bulge, where the arms begin
      float bar = exp(-pow(length(p * vec2(1.0 / BAR_LENGTH, 1.6)), 2.0) * 1.3);
      float bulge = exp(-radius * mix(3.5, 0.95, uCore));
      float halo = exp(-radius * 0.3);

      // The core opens as a dim point, then brightens as the arms unfurl from it
      float brightness = mix(0.25, 1.0, uCore);
      float unfurl = 1.0 - smoothstep(uCore * 15.0 - 3.0, uCore * 15.0, radius);
      float strength = bulge * brightness;
      strength += (bar * 0.5 + halo * 0.3) * uCore + spiral * 0.95 * uCore * unfurl;

      // Dither to hide banding in the long, dark falloff
      strength += (hash(gl_FragCoord.xy * 0.017) - 0.5) / 255.0 * step(0.002, strength);

      vec3 bright = mix(vec3(0.86, 0.83, 0.95), vec3(1.0), bulge * uCore);
      vec3 color = mix(bright, vec3(0.55, 0.65, 0.78), uTheme);
      // Roll off smoothly towards the peak, so the core never clips to a flat patch
      float alpha = 1.0 - exp(-max(strength, 0.0) * mix(1.15, 0.65, uTheme));
      alpha *= min(uDust * 4.0, 1.0) * uOpacity;
      gl_FragColor = vec4(color * alpha, alpha);
    }
  `

  const dustVertexShader = `
    attribute float size;
    attribute float seed;
    attribute float drift;
    uniform float uTime;
    uniform float uPixelRatio;
    varying float vBrightness;

    void main() {
      vec3 drifted = position;
      drifted.x += sin(uTime * 0.05 + seed * 6.28) * drift;
      drifted.y += cos(uTime * 0.04 + seed * 12.56) * drift;

      vec4 viewPosition = modelViewMatrix * vec4(drifted, 1.0);
      gl_PointSize = size * uPixelRatio * 24.0 / max(-viewPosition.z, 1.0);
      gl_Position = projectionMatrix * viewPosition;

      // Larger specks are out of focus, so they are also fainter
      vBrightness = mix(0.8, 0.12, smoothstep(2.0, 14.0, size));
      vBrightness *= 0.75 + 0.25 * sin(uTime * 0.6 + seed * 40.0);
      vBrightness *= smoothstep(2.0, 8.0, -viewPosition.z);
    }
  `

  const dustFragmentShader = `
    uniform float uTheme;
    uniform float uOpacity;
    uniform float uDust;
    varying float vBrightness;

    void main() {
      float falloff = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5));
      vec3 color = mix(vec3(0.92, 0.9, 1.0), vec3(0.45, 0.55, 0.68), uTheme);
      float alpha = falloff * vBrightness * uDust * uOpacity;
      gl_FragColor = vec4(color * alpha, alpha);
    }
  `

  function createMaterial(
    vertexShader: string,
    fragmentShader: string,
    { hasDepth = false, opacity = 1 } = {}
  ): ShaderMaterial {
    return new ShaderMaterial({
      uniforms: { ...uniforms, uOpacity: { value: opacity } },
      vertexShader,
      fragmentShader,
      transparent: true,
      premultipliedAlpha: true,
      depthTest: hasDepth,
      depthWrite: hasDepth
    })
  }

  interface Speck {
    position: [number, number, number]
    size: number
    drift: number
  }

  function createSpecks(count: number, createSpeck: () => Speck, opacity = 1): Points {
    const specks = Array.from({ length: count }, createSpeck)
    const attribute = (values: number[], itemSize: number) =>
      new BufferAttribute(new Float32Array(values), itemSize)

    const geometry = new BufferGeometry()
    geometry.setAttribute(
      'position',
      attribute(
        specks.flatMap(({ position }) => position),
        3
      )
    )
    geometry.setAttribute(
      'size',
      attribute(
        specks.map(({ size }) => size),
        1
      )
    )
    geometry.setAttribute(
      'drift',
      attribute(
        specks.map(({ drift }) => drift),
        1
      )
    )
    geometry.setAttribute(
      'seed',
      attribute(
        specks.map(() => Math.random()),
        1
      )
    )

    return new Points(geometry, createMaterial(dustVertexShader, dustFragmentShader, { opacity }))
  }

  function createDustSpeck(): Speck {
    return {
      position: [
        MathUtils.randFloatSpread(DUST_SPREAD),
        MathUtils.randFloatSpread(DUST_SPREAD),
        MathUtils.randFloatSpread(DUST_SPREAD * 0.7)
      ],
      size: Math.random() < 0.08 ? MathUtils.randFloat(8, 16) : MathUtils.randFloat(1.5, 3.5),
      drift: 1.2
    }
  }

  /** A star on one of the two main arms, following the same spiral as the clouds. */
  function createGalaxyStar(): Speck {
    const scatter = MathUtils.randFloatSpread(1) + MathUtils.randFloatSpread(1)
    const radius = MathUtils.lerp(GALAXY_BAR_LENGTH * 0.4, 11, Math.random() ** 1.4)
    const arm = Math.random() < 0.5 ? 0 : Math.PI
    const angle = arm + scatter * 0.6 - Math.log(radius / GALAXY_BAR_LENGTH) * GALAXY_WINDING

    return {
      position: [
        Math.cos(angle) * radius,
        MathUtils.randFloatSpread(0.4),
        Math.sin(angle) * radius
      ],
      size: MathUtils.randFloat(1.2, 2.6),
      drift: 0
    }
  }

  function createScene(): void {
    scene = new Scene()
    system = new Group()
    system.rotation.z = MathUtils.degToRad(ORBIT_TILT)
    scene.add(system)

    dust = createSpecks(DUST_COUNT, createDustSpeck)
    galaxyStars = createSpecks(GALAXY_STAR_COUNT, createGalaxyStar, GALAXY_OPACITY)
    glow = new Mesh(
      new PlaneGeometry(36, 36),
      createMaterial(glowVertexShader, glowFragmentShader, { opacity: GALAXY_OPACITY })
    )

    moons = new InstancedMesh(
      new SphereGeometry(1, 48, 32),
      createMaterial(sphereVertexShader, moonFragmentShader, { hasDepth: true }),
      MOON_COUNT
    )
    moons.frustumCulled = false
    planet = new Mesh(
      new SphereGeometry(1, 192, 96),
      createMaterial(sphereVertexShader, planetFragmentShader, { hasDepth: true })
    )

    // Everything is transparent, so draw back to front explicitly
    glow.renderOrder = 0
    dust.renderOrder = 1
    galaxyStars.renderOrder = 1
    moons.renderOrder = 2
    planet.renderOrder = 3

    // Lie flat, in the same plane as the orbiting moons
    glow.rotation.x = -Math.PI / 2

    galaxy = new Group()
    galaxy.add(glow, galaxyStars)

    system.add(galaxy, dust, moons)
    scene.add(planet)
  }

  /** The camera never moves, so the moons keep the same angle on every viewport. */
  function createCamera(): void {
    const elevation = MathUtils.degToRad(CAMERA_ELEVATION)

    camera = new PerspectiveCamera(40, 1, 0.1, 300)
    camera.position.set(0, Math.sin(elevation), Math.cos(elevation))
    camera.position.multiplyScalar(CAMERA_DISTANCE)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
  }

  /**
   * Drift the planet along the front of its own, much wider orbit, in the same
   * direction as the moons. It settles in the bottom right corner as the intro
   * ends, dips as it crosses the foreground, then leaves on the left. The rest of
   * that orbit is out of view, so it goes straight back to the right-hand side.
   */
  function placePlanet(time: number, settle: number): void {
    const depth = CAMERA_DISTANCE * 0.9
    const halfHeight = (Math.tan(MathUtils.degToRad(camera.fov / 2)) * depth) / camera.zoom
    const halfWidth = halfHeight * camera.aspect
    const span = Math.max(halfWidth, halfHeight)
    const radius = span * 0.8

    const settledX = halfWidth * 0.85
    const offscreenX = halfWidth + radius * 1.5
    const travelled = (time - INTRO_SECONDS) * PLANET_SPEED - settle * 0.12
    const x =
      MathUtils.euclideanModulo(settledX - travelled * span + offscreenX, offscreenX * 2) -
      offscreenX

    // Height along the orbit, relative to where it settles
    const curve = (position: number) => 1 - Math.sqrt(1 - (position / (span * 3)) ** 2)
    const y = -halfHeight * 0.72 - radius + (curve(x) - curve(settledX)) * span * 1.5

    planet.scale.setScalar(radius)
    planet.position.set(x, y, -depth)
    camera.localToWorld(planet.position)

    // Light the edge that faces the core
    uniforms.uPlanetLight.value.set(-x * 0.45, -y).normalize()
  }

  function onResize(): void {
    if (!renderer) return
    const { innerWidth: width, innerHeight: height } = window

    camera.aspect = width / height
    const framed = MathUtils.clamp(camera.aspect, MIN_FRAMED_ASPECT, FRAMED_ASPECT) / FRAMED_ASPECT

    // The headings scale with the width up to about 900px, so on short screens
    // the orbit has to grow with them to stay clear.
    const clearsText = Math.min((Math.min(width, 900) * 0.95) / height, 1.2)
    camera.zoom = Math.max(framed, clearsText)
    camera.updateProjectionMatrix()
    renderer.setSize(width, height)

    // Drop the galaxy below the headings so its bright core never sits behind them
    galaxy.position
      .set(0, -GLOW_DROP / camera.zoom, 0)
      .applyQuaternion(camera.quaternion)
      .applyAxisAngle(new Vector3(0, 0, 1), -system.rotation.z)

    if (reducedMotion) render()
  }

  function render(): void {
    // Reduced motion skips straight to the settled scene
    const time = reducedMotion ? INTRO_SECONDS : elapsed

    uniforms.uTime.value = time
    uniforms.uTurn.value = time * GALAXY_SPIN + 0.5
    galaxyStars.rotation.y = -uniforms.uTurn.value
    uniforms.uDust.value = MathUtils.smoothstep(time, 0, 1)
    uniforms.uCore.value = MathUtils.smoothstep(time, 0.2, INTRO_SECONDS)
    uniforms.uReveal.value = MathUtils.smoothstep(time, 1.3, INTRO_SECONDS)

    // Everything sweeps into place during the intro, then keep drifting
    const settle = Math.pow(1 - Math.min(time / INTRO_SECONDS, 1), 3)
    const rotation = (time / ORBIT_SECONDS) * Math.PI * 2 - settle * 0.9

    moonVariations.forEach(({ angle, height, size }, i) => {
      const x = Math.cos(angle + rotation)
      const z = Math.sin(angle + rotation)
      placeholder.position.set(x * ORBIT_X, height, z * (z < 0 ? ORBIT_Z_BACK : ORBIT_Z))
      placeholder.scale.setScalar(size)
      placeholder.updateMatrix()
      moons.setMatrixAt(i, placeholder.matrix)
    })
    moons.instanceMatrix.needsUpdate = true
    placePlanet(time, settle)

    renderer?.render(scene, camera)
  }

  function animate(now: number): void {
    animationId = requestAnimationFrame(animate)

    // Cap the step so returning to a background tab doesn't skip ahead
    const delta = Math.min((now - lastFrame) / 1000, 0.1)
    lastFrame = now
    elapsed += delta

    const themeStep = delta / THEME_FADE_SECONDS
    uniforms.uTheme.value += MathUtils.clamp(
      themeTarget - uniforms.uTheme.value,
      -themeStep,
      themeStep
    )

    input.update()
    system.rotation.y = input.mouse.x + input.gyro.x
    system.rotation.x = input.mouse.y + input.gyro.y

    render()
  }

  function init(): void {
    if (!canvasRef.value) return

    reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // The store defaults to dark until the header hydrates, so read the
    // attribute that the inline script in Layout.astro has already set.
    themeTarget = document.documentElement.dataset.theme === ThemeType.Light ? 1 : 0
    uniforms.uTheme.value = themeTarget

    renderer = new WebGLRenderer({ canvas: canvasRef.value, antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)
    uniforms.uPixelRatio.value = renderer.getPixelRatio()

    createScene()
    createCamera()
    onResize()
    window.addEventListener('resize', onResize)

    if (reducedMotion) return

    input.init()
    lastFrame = performance.now()
    animationId = requestAnimationFrame(animate)
  }

  function cleanup(): void {
    if (!renderer) return
    cancelAnimationFrame(animationId)

    input.cleanup()
    window.removeEventListener('resize', onResize)

    for (const object of [glow, galaxyStars, dust, moons, planet]) {
      object.geometry.dispose()
      ;(object.material as ShaderMaterial).dispose()
    }
    moons.dispose()
    renderer.dispose()
    renderer = undefined
  }

  watch(isLightTheme, (isLight) => {
    themeTarget = isLight ? 1 : 0

    if (reducedMotion) {
      uniforms.uTheme.value = themeTarget
      render()
    }
  })

  onMounted(() => {
    init()
  })

  onUnmounted(() => {
    cleanup()
  })

  defineOptions({
    name: 'Moons'
  })
</script>

<template>
  <canvas
    ref="canvasRef"
    class="home__background"
    aria-hidden="true"
  ></canvas>
</template>
