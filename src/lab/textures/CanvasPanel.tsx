import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { DoubleSide, MeshBasicMaterial, MeshLambertMaterial } from 'three'
import { useGameStore } from '../../state/gameStore'
import type { Vec3Tuple } from '../layout'
import { createTextureCanvas, loadImages } from './canvas'

export interface CanvasPanelProps {
  /** Texture size in pixels; keep the aspect ratio of `size`. */
  pixels: [number, number]
  /** Panel size in meters. */
  size: [number, number]
  position?: Vec3Tuple
  rotation?: Vec3Tuple
  /** Redraws whenever `version` changes. Images listed in `images` are loaded first and passed in by source. */
  draw: (context: CanvasRenderingContext2D, width: number, height: number, images: ReadonlyMap<string, HTMLImageElement>) => void
  version: string | number
  images?: readonly string[]
  /** Screens glow (unlit); paper and plaques take the room's light. */
  lit?: boolean
  doubleSided?: boolean
  children?: ReactNode
}

/** A flat panel textured from a 2D canvas drawing: screens, signs, plaques, labels. */
export function CanvasPanel({
  pixels,
  size,
  position,
  rotation,
  draw,
  version,
  images = [],
  lit = false,
  doubleSided = false,
  children,
}: CanvasPanelProps) {
  const [width, height] = pixels
  const surface = useMemo(() => createTextureCanvas(width, height), [width, height])
  const material = useMemo(() => {
    const created = lit ? new MeshLambertMaterial({ map: surface.texture }) : new MeshBasicMaterial({ map: surface.texture, toneMapped: false })
    if (doubleSided) {
      created.side = DoubleSide
    }
    return created
  }, [surface, lit, doubleSided])
  const loadedImages = useLoadedImages(images)
  const gl = useThree((state) => state.gl)
  const theme = useGameStore((state) => state.theme)

  useEffect(() => {
    draw(surface.context, width, height, loadedImages)
    surface.texture.needsUpdate = true
    // Upload now rather than on the frame the panel first comes into view, which would hitch.
    gl.initTexture(surface.texture)
    // `draw` is expected to change identity every render; `version` and the images say when the picture changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surface, version, loadedImages, width, height, gl, theme])

  useEffect(
    () => () => {
      surface.texture.dispose()
      material.dispose()
    },
    [surface, material],
  )

  return (
    <group position={position} rotation={rotation}>
      <mesh material={material}>
        <planeGeometry args={size} />
      </mesh>
      {children}
    </group>
  )
}

const EMPTY_IMAGES: ReadonlyMap<string, HTMLImageElement> = new Map()

/** Loads images by source; returns an empty map until all of them have loaded (or failed). */
export function useLoadedImages(sources: readonly string[]): ReadonlyMap<string, HTMLImageElement> {
  // Callers build a new array every render, so the sources are kept until their contents change.
  const [requested, setRequested] = useState(sources)
  if (!sameSources(requested, sources)) {
    setRequested(sources)
  }
  const [loaded, setLoaded] = useState<ReadonlyMap<string, HTMLImageElement>>(EMPTY_IMAGES)
  useEffect(() => {
    if (requested.length === 0) {
      return
    }
    let cancelled = false
    loadImages(requested).then((images) => {
      if (!cancelled) {
        setLoaded(images)
      }
    })
    return () => {
      cancelled = true
    }
  }, [requested])
  return loaded
}

function sameSources(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((source, index) => second[index] === source)
}
