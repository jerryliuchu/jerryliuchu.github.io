import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import type { Camera, Object3D, Scene, WebGLRenderer } from 'three'

/** Smooth frames to let through after the warm-up draw before the visitor is invited in. */
const SETTLE_FRAMES = 6

type Stage = 'waiting' | 'compiling' | 'drawing' | 'settling' | 'done' | 'redrawing'

/**
 * Gets the GPU ready for every part of the lab while the start screen is up, so the first steps into each wing don't
 * stutter. Compiling shaders (`compileAsync`, which doesn't block the page where the browser supports it) isn't
 * enough on its own: some drivers, and the software renderer used in CI, only finish building a pipeline the first
 * time something is actually drawn with it. So once the shaders are compiled, everything is drawn once.
 *
 * A new `generation` (the theme) rebuilds the world's geometry; everything is drawn once more then, so walking into a
 * wing doesn't hitch on uploading it. The shaders are the same, since only colors change.
 */
export function Warmup({ ready, onReady, generation }: { ready: boolean; onReady: () => void; generation: string }) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)
  const stage = useRef<Stage>('waiting')
  const settledFrames = useRef(0)
  const startedAt = useRef(0)
  const warmedGeneration = useRef(generation)

  useEffect(() => {
    if (generation === warmedGeneration.current) {
      return
    }
    warmedGeneration.current = generation
    if (stage.current === 'done') {
      stage.current = 'redrawing'
    }
  }, [generation])

  useEffect(() => {
    if (!ready || stage.current !== 'waiting') {
      return
    }
    stage.current = 'compiling'
    startedAt.current = performance.now()
    gl.compileAsync(scene, camera)
      .catch((error: unknown) => console.warn('lab.warmup.compileFailed', { error }))
      .finally(() => {
        console.info('lab.warmup.compiled', { ms: elapsedSince(startedAt.current) })
        stage.current = 'drawing'
      })
  }, [ready, gl, scene, camera])

  useFrame(() => {
    if (stage.current === 'redrawing') {
      const redrawStartedAt = performance.now()
      drawEverythingOnce(gl, scene, camera)
      stage.current = 'done'
      console.info('lab.warmup.redrawn', { generation, ms: elapsedSince(redrawStartedAt) })
      return
    }
    if (stage.current === 'drawing') {
      // Runs before this frame's real render, which draws over the result, so the warm-up draw is never seen.
      drawEverythingOnce(gl, scene, camera)
      console.info('lab.warmup.drawn', { ms: elapsedSince(startedAt.current), drawCalls: gl.info.render.calls })
      stage.current = 'settling'
      return
    }
    if (stage.current === 'settling') {
      settledFrames.current += 1
      if (settledFrames.current >= SETTLE_FRAMES) {
        stage.current = 'done'
        console.info('lab.warmup.done', { ms: elapsedSince(startedAt.current) })
        onReady()
      }
    }
  })

  return null
}

/** Draws every object in the scene, including hidden zones and objects outside the camera's view. */
function drawEverythingOnce(gl: WebGLRenderer, scene: Scene, camera: Camera): void {
  const hidden: Object3D[] = []
  const culled: Object3D[] = []
  scene.traverse((object) => {
    if (!object.visible) {
      hidden.push(object)
      object.visible = true
    }
    if (object.frustumCulled) {
      culled.push(object)
      object.frustumCulled = false
    }
  })
  try {
    gl.render(scene, camera)
  } catch (error) {
    console.warn('lab.warmup.drawFailed', { error })
  } finally {
    for (const object of hidden) {
      object.visible = false
    }
    for (const object of culled) {
      object.frustumCulled = true
    }
  }
}

function elapsedSince(start: number): number {
  return Math.round(performance.now() - start)
}
