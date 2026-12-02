import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState } from 'react'
import { Color, Fog } from 'three'
import { useGameStore } from '../state/gameStore'
import { sound } from './audio/sound'
import { AboutExhibits } from './exhibits/AboutExhibits'
import { EducationExhibits } from './exhibits/EducationExhibits'
import { HubExhibits } from './exhibits/HubExhibits'
import { ProjectExhibits, WorkExhibits } from './exhibits/WorkExhibits'
import { HobbyExhibits } from './hobbies/HobbyExhibits'
import { requestLook } from './input/pointerLock'
import { SPAWN } from './layout'
import { ColliderWorld } from './physics/colliders'
import { PlayerController } from './physics/playerController'
import { initialPixelRatio } from './quality'
import { placePlayer, runtime } from './runtime'
import { AdaptiveQuality } from './systems/AdaptiveQuality'
import { CourseSystem, DataCores, LapRings } from './systems/Challenges'
import { GameLoop } from './systems/GameLoop'
import { TargetHighlight } from './systems/TargetHighlight'
import { Warmup } from './systems/Warmup'
import { installTestHooks } from './testHooks'
import { loadLabFonts } from './textures/canvas'
import { ActivityHud } from './ui/ActivityHud'
import { DesktopControls } from './ui/DesktopControls'
import { FpsMeter } from './ui/FpsMeter'
import { Hud } from './ui/Hud'
import { Overlays } from './ui/Overlays'
import { TouchControls } from './ui/TouchControls'
import { buildLab } from './world/architecture'
import { doorColliders, Doors } from './world/Doors'
import { PALETTES, SCENE_LIGHTING } from './world/palette'
import { StaticWorld } from './world/StaticWorld'

if (import.meta.env.VITE_TEST_HOOKS === '1') {
  installTestHooks()
}

/**
 * The 3D lab: the canvas with the world in it, and the HTML overlays on top. Loaded lazily by the boot code, which
 * shows the start screen over it until the visitor enters.
 */
export function LabRoot({ onReady }: { onReady: () => void }) {
  const theme = useGameStore((state) => state.theme)
  // Colliders and the player don't depend on colors, so they come from the first build only; a theme change rebuilds
  // just the geometry you see, and the player stays where they are.
  const world = useMemo(() => {
    const built = buildLab(PALETTES[theme])
    if (runtime.player === null) {
      runtime.colliders = new ColliderWorld([...built.colliders, ...doorColliders()])
      runtime.player = new PlayerController(runtime.colliders)
      placePlayer(SPAWN)
    }
    return built
  }, [theme])
  const isTouch = useGameStore((state) => state.isTouch)
  const soundOn = useGameStore((state) => state.settings.sound)
  const quality = useGameStore((state) => state.settings.quality)
  const [fontsReady, setFontsReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    void loadLabFonts().then(() => {
      if (!cancelled) {
        setFontsReady(true)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    sound.setMuted(!soundOn)
  }, [soundOn])

  useEffect(() => {
    const onVisibility = () => sound.setPaused(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  return (
    <div className="fixed inset-0 touch-none overflow-hidden bg-lab-bg select-none">
      <Canvas
        flat
        dpr={initialPixelRatio(isTouch, quality)}
        gl={{ antialias: !isTouch, powerPreference: 'high-performance', stencil: false }}
        camera={{ fov: 70, near: 0.05, far: 140, position: [0, 2, 8] }}
        onCreated={({ gl }) => {
          runtime.canvas = gl.domElement
          gl.domElement.setAttribute('aria-label', 'The 3D lab')
          gl.domElement.addEventListener('webglcontextlost', (event) => {
            event.preventDefault()
            console.warn('lab.webgl.contextLost')
          })
        }}
      >
        <SceneSetup />
        <StaticWorld world={world} />
        <Doors />
        {fontsReady ? (
          <>
            <HubExhibits />
            <WorkExhibits />
            <ProjectExhibits />
            <EducationExhibits />
            <AboutExhibits />
            <HobbyExhibits />
          </>
        ) : null}
        <DataCores />
        <LapRings />
        <CourseSystem />
        <TargetHighlight />
        <GameLoop />
        <AdaptiveQuality />
        <Warmup ready={fontsReady} onReady={onReady} generation={theme} />
      </Canvas>
      <Hud />
      <ActivityHud />
      <Overlays />
      {isTouch ? <TouchControls /> : <DesktopControls />}
      <FpsMeter />
    </div>
  )
}

function SceneSetup() {
  const scene = useThree((state) => state.scene)
  const theme = useGameStore((state) => state.theme)
  const sky = PALETTES[theme].sky
  const lighting = SCENE_LIGHTING[theme]
  useEffect(() => {
    scene.background = new Color(sky)
    scene.fog = new Fog(sky, lighting.fogNear, lighting.fogFar)
  }, [scene, sky, lighting])
  return (
    <>
      <hemisphereLight args={[lighting.hemisphereSky, lighting.hemisphereGround, lighting.hemisphereIntensity]} />
      <directionalLight position={[12, 30, 8]} intensity={lighting.directionalIntensity} />
    </>
  )
}

/**
 * Called from the start screen's "Enter the lab" click, so audio and mouse look (which both need a user gesture)
 * can start right away.
 */
export function enterLab(): void {
  sound.unlock()
  placePlayer(SPAWN)
  useGameStore.getState().enter()
  requestLook()
  useGameStore.getState().toast('Welcome! The welcome desk on your left has a quick tour.')
  console.info('lab.entered', { touch: useGameStore.getState().isTouch })
}
