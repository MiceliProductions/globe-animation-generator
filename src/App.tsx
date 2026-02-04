import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import Papa from 'papaparse'
import countries from 'i18n-iso-countries'
import enLocale from 'i18n-iso-countries/langs/en.json'
import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile } from '@ffmpeg/util'
import { zipSync } from 'fflate'
import './App.css'

countries.registerLocale(enLocale)

type Mode = 'images' | 'flags'
type GlobeStyle = 'solid' | 'transparent' | 'transparent-front'
type ExportPreset = 'custom' | '720p' | '1080p' | '4k'
type TileAspectPreset = 'custom' | '16:9' | '4:3' | '3:2'
type TileOrientation = 'horizontal' | 'vertical'
type FlagRatioPreset = '3:2' | '2:1' | '5:3'
type ImageFitMode = 'fill' | 'fit' | 'stretch'
type ViewerScaleMode = 'fit' | '100' | 'custom'
type TransparentExportFormat = 'webm' | 'png'
type ExportType = 'video' | 'still'
type ProjectPreset = 'custom' | '720p' | '1080p' | '4k'
type PolePalette = 'bold' | 'pastel' | 'sunset'

type AppSnapshot = {
  mode: Mode
  countryText: string
  resolvedCountries: ResolvedCountry[]
  globeColor: string
  globeStyle: GlobeStyle
  globeOpacity: number
  globePosX: number
  globePosY: number
  spotlightIntensity: number
  spotlightAngle: number
  spotlightPenumbra: number
  spotlightPosX: number
  spotlightPosY: number
  ambientIntensity: number
  backgroundEnabled: boolean
  backgroundColor: string
  backgroundImageDataUrl: string | null
  greenScreenEnabled: boolean
  tilePadding: number
  tileAspectPreset: TileAspectPreset
  tileOrientation: TileOrientation
  tileAspectRatio: number
  lockFlagRatio: boolean
  flagRatioPreset: FlagRatioPreset
  imageFitMode: ImageFitMode
  poleRows: number
  randomizePoleRows: boolean
  tileRows: number
  fillTextureRandomly: boolean
  bufferTop: number
  bufferBottom: number
  tileMultiplier: number
  randomizeTiles: boolean
  randomSeed: string
  useListOrderPriority: boolean
  autoBucketMode: boolean
  showEquatorBand: boolean
  speedDeg: number
  tiltXDeg: number
  tiltYDeg: number
  tiltZDeg: number
  loopSeconds: number
  fps: number
  projectWidth: number
  projectHeight: number
  projectPreset: ProjectPreset
  exportWidth: number
  exportHeight: number
  exportPreset: ExportPreset
  exportType: ExportType
  useProjectForExport: boolean
  transparentExport: boolean
  transparentExportFormat: TransparentExportFormat
  pngChunkSize: number
  lockSeamless: boolean
  pauseOnDrag: boolean
  viewerScaleMode: ViewerScaleMode
  viewerScale: number
  zoomLevel: number
  userRotationX: number
  userRotationY: number
  useImportedTexture: boolean
  importedTextureUrl: string | null
  lowMemoryMode: boolean
}

type Preset = {
  id: string
  name: string
  createdAt: string
  settings: {
    mode: Mode
    countryText: string
    globeColor: string
    globeStyle: GlobeStyle
    globeOpacity: number
    backgroundEnabled: boolean
    backgroundColor: string
    backgroundImageDataUrl: string | null
    tilePadding: number
    tileAspectPreset: TileAspectPreset
    tileOrientation: TileOrientation
    tileAspectRatio: number
    lockFlagRatio: boolean
    flagRatioPreset: FlagRatioPreset
    imageFitMode: ImageFitMode
    fillTextureRandomly: boolean
    poleRows: number
    randomizePoleRows: boolean
    useListOrderPriority: boolean
    autoBucketMode: boolean
    showEquatorBand: boolean
    tileRows: number
    polePalette: PolePalette
    manualPriorityOverrides: Record<string, number>
    bufferTop: number
    bufferBottom: number
    tileMultiplier: number
    randomizeTiles: boolean
    randomSeed: string
    globePosX: number
    globePosY: number
    spotlightIntensity: number
    spotlightAngle: number
    spotlightPenumbra: number
    spotlightPosX: number
    spotlightPosY: number
    ambientIntensity: number
    speedDeg: number
    tiltXDeg: number
    tiltYDeg: number
    tiltZDeg: number
    loopSeconds: number
    fps: number
    viewerScaleMode: ViewerScaleMode
    viewerScale: number
    zoomLevel: number
    userRotationX: number
    userRotationY: number
    projectWidth: number
    projectHeight: number
    projectPreset: ProjectPreset
    exportWidth: number
    exportHeight: number
    exportPreset: ExportPreset
    exportType: ExportType
    useProjectForExport: boolean
    lockSeamless: boolean
    pauseOnDrag: boolean
  }
}

type ResolvedCountry = {
  input: string
  code: string
  url: string
  priority: number
}

type CsvRow = Record<string, string>

const FLAG_CDN_BASE = 'https://flagcdn.com/w320'

const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'US',
  'u.s.a.': 'US',
  'u.s.': 'US',
  us: 'US',
  uk: 'GB',
  'u.k.': 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  russia: 'RU',
  iran: 'IR',
  syria: 'SY',
  bolivia: 'BO',
  venezuela: 'VE',
  vietnam: 'VN',
  korea: 'KR',
  'south korea': 'KR',
  'north korea': 'KP',
  'czech republic': 'CZ',
  taiwan: 'TW',
  'laos': 'LA',
  'ivory coast': 'CI',
  'côte d’ivoire': 'CI',
  'cote d’ivoire': 'CI',
  'cote d\'ivoire': 'CI',
}

const DEFAULT_TEXTURE_SIZE = 2048
const PRESET_STORAGE_KEY = 'animated-globe-presets'

function normalizeText(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

function resolveCountryCode(input: string) {
  const normalized = normalizeText(input)
  if (!normalized) return null
  const alias = COUNTRY_ALIASES[normalized]
  if (alias) return alias
  if (/^[a-z]{2}$/.test(normalized)) return normalized.toUpperCase()
  const code = countries.getAlpha2Code(input, 'en')
  return code ?? null
}

function createFlagUrl(code: string) {
  return `${FLAG_CDN_BASE}/${code.toLowerCase()}.png`
}

function parseCountryList(text: string) {
  return text
    .split(/[\n,;]+/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function parseCountryEntries(text: string) {
  return parseCountryList(text).map((entry) => {
    const match = entry.match(/^(.*?)[\s:]+([1-5])$/)
    if (match) {
      return {
        name: match[1].trim(),
        priority: Number(match[2]),
      }
    }
    return { name: entry, priority: 3 }
  })
}

function detectCsvColumn(headers: string[]) {
  const normalized = headers.map((header) => normalizeText(header))
  const candidates = [
    'country',
    'country name',
    'country_name',
    'name',
    'countryname',
  ]
  for (const candidate of candidates) {
    const index = normalized.indexOf(candidate)
    if (index !== -1) return headers[index]
  }
  return headers[0] ?? null
}

function detectPriorityColumn(headers: string[]) {
  const normalized = headers.map((header) => normalizeText(header))
  const candidates = ['priority', 'rank', 'rating', 'score']
  for (const candidate of candidates) {
    const index = normalized.indexOf(candidate)
    if (index !== -1) return headers[index]
  }
  return null
}

async function loadImage(source: File | string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const finalize = () => resolve(img)
    img.onerror = () => reject(new Error('Failed to load image'))
    if (typeof source === 'string') {
      img.onload = finalize
      img.src = source
      return
    }
    const url = URL.createObjectURL(source)
    img.onload = () => {
      URL.revokeObjectURL(url)
      finalize()
    }
    img.src = url
  })
}

function createMosaicTexture(
  images: HTMLImageElement[],
  options: {
    globeColor: string
    tilePadding: number
    textureSize: number
    tileAspectRatio: number
    imageFitMode: ImageFitMode
    bufferTop: number
    bufferBottom: number
    transparentGaps: boolean
    poleRows: number
    randomizePoleRows: boolean
    randomSeed: string
    polePalette: PolePalette
    rowsOverride?: number
    colsOverride?: number
  },
) {
  const count = images.length
  let rows = options.rowsOverride ?? 0
  let cols = options.colsOverride ?? 0
  if (!rows || !cols) {
    const rowsBase = Math.max(1, Math.ceil(Math.sqrt(count / 2)))
    rows = rowsBase
    cols = rows * 2
    while (rows * cols < count) {
      rows += 1
      cols = rows * 2
    }
  }

  const canvas = document.createElement('canvas')
  const canvasHeight = options.textureSize
  canvas.height = canvasHeight

  const bufferTopPx = Math.max(0, Math.floor(canvas.height * options.bufferTop))
  const bufferBottomPx = Math.max(0, Math.floor(canvas.height * options.bufferBottom))
  const usableHeight = Math.max(1, canvas.height - bufferTopPx - bufferBottomPx)
  const tileHeight = Math.floor(usableHeight / rows)
  const tileWidth = Math.floor(tileHeight * options.tileAspectRatio)
  canvas.width = Math.max(1, cols * tileWidth)
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas

  if (!options.transparentGaps) {
    ctx.fillStyle = options.globeColor
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  } else {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }

  const padding = Math.floor(Math.min(tileWidth, tileHeight) * options.tilePadding)

  images.forEach((image, index) => {
    const row = Math.floor(index / cols)
    const col = index % cols
    const isPoleRow = row < options.poleRows || row >= rows - options.poleRows
    if (options.randomizePoleRows && isPoleRow) {
      const rng = seededRandom(hashSeed(`${options.randomSeed}-${row}-${col}`))
      let color = '#ffffff'
      if (options.polePalette === 'bold') {
        const bold = ['#ff3b30', '#ffcc00', '#34c759', '#007aff', '#af52de']
        color = bold[Math.floor(rng() * bold.length)]
      } else if (options.polePalette === 'sunset') {
        const sunset = ['#ff9a3c', '#ff6b6b', '#f06595', '#845ef7', '#4dabf7']
        color = sunset[Math.floor(rng() * sunset.length)]
      } else {
        color = `hsl(${Math.floor(rng() * 360)}, ${30 + Math.floor(rng() * 20)}%, ${70 + Math.floor(rng() * 10)}%)`
      }
      ctx.fillStyle = color
      ctx.fillRect(col * tileWidth, row * tileHeight + bufferTopPx, tileWidth, tileHeight)
      return
    }
    const x = col * tileWidth + padding
    const y = bufferTopPx + row * tileHeight + padding
    const width = tileWidth - padding * 2
    const height = tileHeight - padding * 2
    let drawWidth = width
    let drawHeight = height
    let offsetX = x
    let offsetY = y

    if (options.imageFitMode === 'fit') {
      const scale = Math.min(width / image.width, height / image.height)
      drawWidth = image.width * scale
      drawHeight = image.height * scale
      offsetX = x + (width - drawWidth) / 2
      offsetY = y + (height - drawHeight) / 2
    } else if (options.imageFitMode === 'fill') {
      const scale = Math.max(width / image.width, height / image.height)
      drawWidth = image.width * scale
      drawHeight = image.height * scale
      offsetX = x + (width - drawWidth) / 2
      offsetY = y + (height - drawHeight) / 2
    }

    ctx.drawImage(image, offsetX, offsetY, drawWidth, drawHeight)
  })

  return canvas
}

function hashSeed(input: string) {
  let hash = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function seededRandom(seed: number) {
  let value = seed
  return () => {
    value = (value * 1664525 + 1013904223) % 4294967296
    return value / 4294967296
  }
}

function shuffleWithSeed<T>(items: T[], seed: string) {
  const rng = seededRandom(hashSeed(seed))
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

function computeGrid(count: number) {
  const rowsBase = Math.max(1, Math.ceil(Math.sqrt(count / 2)))
  let rows = rowsBase
  let cols = rows * 2
  while (rows * cols < count) {
    rows += 1
    cols = rows * 2
  }
  return { rows, cols }
}

// Removed unused fillSourcesRandomly (priority-based layout handles fill now).

function desiredPriorityForRow(row: number, rows: number, autoBucket: boolean) {
  if (rows <= 1) return 5
  const center = (rows - 1) / 2
  const distance = Math.abs(row - center) / (center || 1)
  if (autoBucket) {
    if (distance >= 0.9) return 1
    if (distance >= 0.65) return 2
    if (distance >= 0.4) return 3
    if (distance >= 0.2) return 4
    return 5
  }
  const priority = 5 - Math.round(distance * 4)
  return Math.min(5, Math.max(1, priority))
}

function pickByPriority<T>(
  pools: Record<number, T[]>,
  desired: number,
  rng: () => number,
) {
  for (let offset = 0; offset <= 4; offset += 1) {
    const high = desired + offset
    const low = desired - offset
    if (pools[high]?.length) {
      return pools[high][Math.floor(rng() * pools[high].length)]
    }
    if (pools[low]?.length) {
      return pools[low][Math.floor(rng() * pools[low].length)]
    }
  }
  return null
}

function getNeighborKeys<T>(
  grid: (T | null)[][],
  row: number,
  col: number,
  toKey: (item: T) => string,
) {
  const keys = new Set<string>()
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue
      const r = row + dr
      const c = col + dc
      if (r < 0 || c < 0 || r >= grid.length || c >= grid[0].length) continue
      const value = grid[r][c]
      if (value) keys.add(toKey(value))
    }
  }
  return keys
}

function App() {
  const [mode, setMode] = useState<Mode>('flags')
  const [imageFiles, setImageFiles] = useState<File[]>([])
  const [countryText, setCountryText] = useState(
    'United States\nCanada\nBrazil\nFrance\nJapan\nAustralia\nSouth Africa',
  )
  const [csvFile, setCsvFile] = useState<File | null>(null)
  const [resolvedCountries, setResolvedCountries] = useState<ResolvedCountry[]>([])
  const [manualPriorityOverrides, setManualPriorityOverrides] = useState<Record<string, number>>({})
  const [unresolvedCountries, setUnresolvedCountries] = useState<string[]>([])
  const [useListOrderPriority, setUseListOrderPriority] = useState(false)
  const [imageLoadErrors, setImageLoadErrors] = useState<string[]>([])
  const [autoBucketMode, setAutoBucketMode] = useState(false)
  const [showEquatorBand, setShowEquatorBand] = useState(true)
  const [globeColor, setGlobeColor] = useState('#0b3d91')
  const [globeStyle, setGlobeStyle] = useState<GlobeStyle>('solid')
  const [globeOpacity, setGlobeOpacity] = useState(0.6)
  const [globePosX, setGlobePosX] = useState(0)
  const [globePosY, setGlobePosY] = useState(0)
  const [spotlightIntensity, setSpotlightIntensity] = useState(1.2)
  const [spotlightAngle, setSpotlightAngle] = useState(35)
  const [spotlightPenumbra, setSpotlightPenumbra] = useState(0.4)
  const [spotlightPosX, setSpotlightPosX] = useState(3)
  const [spotlightPosY, setSpotlightPosY] = useState(3)
  const [ambientIntensity, setAmbientIntensity] = useState(0.4)
  const [backgroundEnabled, setBackgroundEnabled] = useState(true)
  const [backgroundColor, setBackgroundColor] = useState('#0b0e13')
  const [greenScreenEnabled, setGreenScreenEnabled] = useState(false)
  const [backgroundImageFile, setBackgroundImageFile] = useState<File | null>(null)
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(null)
  const [backgroundImageDataUrl, setBackgroundImageDataUrl] = useState<string | null>(null)
  const [importedTextureFile, setImportedTextureFile] = useState<File | null>(null)
  const [importedTextureUrl, setImportedTextureUrl] = useState<string | null>(null)
  const [useImportedTexture, setUseImportedTexture] = useState(false)
  const [tilePadding, setTilePadding] = useState(0.06)
  const [tileAspectPreset, setTileAspectPreset] = useState<TileAspectPreset>('3:2')
  const [tileOrientation, setTileOrientation] = useState<TileOrientation>('horizontal')
  const [tileAspectRatio, setTileAspectRatio] = useState(1.5)
  const [lockFlagRatio, setLockFlagRatio] = useState(false)
  const [flagRatioPreset, setFlagRatioPreset] = useState<FlagRatioPreset>('3:2')
  const [imageFitMode, setImageFitMode] = useState<ImageFitMode>('fill')
  const [poleRows, setPoleRows] = useState(1)
  const [randomizePoleRows, setRandomizePoleRows] = useState(false)
  const [polePalette, setPolePalette] = useState<PolePalette>('pastel')
  const [tileRows, setTileRows] = useState(0)
  const [fillTextureRandomly, setFillTextureRandomly] = useState(true)
  const [bufferTop, setBufferTop] = useState(0)
  const [bufferBottom, setBufferBottom] = useState(0)
  const [tileMultiplier, setTileMultiplier] = useState(1)
  const [randomizeTiles, setRandomizeTiles] = useState(true)
  const [randomSeed, setRandomSeed] = useState('globe')
  const [speedDeg, setSpeedDeg] = useState(18)
  const [tiltXDeg, setTiltXDeg] = useState(18)
  const [tiltYDeg, setTiltYDeg] = useState(0)
  const [tiltZDeg, setTiltZDeg] = useState(0)
  const [loopSeconds, setLoopSeconds] = useState(10)
  const [fps, setFps] = useState(30)
  const [projectWidth, setProjectWidth] = useState(1280)
  const [projectHeight, setProjectHeight] = useState(720)
  const [projectPreset, setProjectPreset] = useState<ProjectPreset>('720p')
  const [exportWidth, setExportWidth] = useState(1280)
  const [exportHeight, setExportHeight] = useState(720)
  const [exportPreset, setExportPreset] = useState<ExportPreset>('720p')
  const [exportType, setExportType] = useState<ExportType>('video')
  const [useProjectForExport, setUseProjectForExport] = useState(true)
  const [transparentExport, setTransparentExport] = useState(false)
  const [transparentExportFormat, setTransparentExportFormat] =
    useState<TransparentExportFormat>('png')
  const [lockSeamless, setLockSeamless] = useState(true)
  const [lowMemoryMode, setLowMemoryMode] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [isExporting, setIsExporting] = useState(false)
  const [exportProgress, setExportProgress] = useState(0)
  const [textureCanvas, setTextureCanvas] = useState<HTMLCanvasElement | null>(null)
  const [texturePreviewUrl, setTexturePreviewUrl] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [pauseOnDrag, setPauseOnDrag] = useState(true)
  const [presetName, setPresetName] = useState('My Preset')
  const [presets, setPresets] = useState<Preset[]>([])
  const [activePresetId, setActivePresetId] = useState<string | null>(null)
  const [shareStatusId, setShareStatusId] = useState<string | null>(null)
  const [presetStatusId, setPresetStatusId] = useState<string | null>(null)
  const [viewerScaleMode, setViewerScaleMode] = useState<ViewerScaleMode>('fit')
  const [viewerScale, setViewerScale] = useState(1)
  const [viewerSize, setViewerSize] = useState({ width: 0, height: 0 })
  const [lastExportError, setLastExportError] = useState<string | null>(null)
  const [pngChunkSize, setPngChunkSize] = useState(200)
  const [isPlaying, setIsPlaying] = useState(true)
  const [undoHistory, setUndoHistory] = useState<AppSnapshot[]>([])
  const [undoIndex, setUndoIndex] = useState(-1)

  const viewerRef = useRef<HTMLDivElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null)
  const sceneRef = useRef<THREE.Scene | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const globeRef = useRef<THREE.Mesh | null>(null)
  const tiltGroupRef = useRef<THREE.Group | null>(null)
  const spinGroupRef = useRef<THREE.Group | null>(null)
  const spotLightRef = useRef<THREE.SpotLight | null>(null)
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null)
  const animationRef = useRef<number | null>(null)
  const textureRef = useRef<THREE.Texture | null>(null)
  const ffmpegRef = useRef<FFmpeg | null>(null)
  const animationSettingsRef = useRef({
    speed: 0,
    tiltX: 0,
    tiltY: 0,
    tiltZ: 0,
    pauseOnDrag: true,
    isPlaying: true,
  })
  const pointerRef = useRef<{ x: number; y: number } | null>(null)
  const userRotationRef = useRef({ x: 0, y: 0 })
  const zoomRef = useRef(3.2)
  const autoRotationRef = useRef(0)
  const draggingRef = useRef(false)
  const isSpacePressedRef = useRef(false)
  const dragModeRef = useRef<'rotate' | 'pan' | null>(null)
  const raycasterRef = useRef(new THREE.Raycaster())
  const pointerNdcRef = useRef(new THREE.Vector2())
  const dragIndexRef = useRef<number | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const isApplyingUndoRef = useRef(false)

  const resolvedUrls = useMemo(() => resolvedCountries.map((item) => item.url), [resolvedCountries])

  const targetRevolutions = useMemo(() => {
    const revolutions = (speedDeg * loopSeconds) / 360
    return lockSeamless ? Math.max(1, Math.round(revolutions)) : Math.max(0.25, revolutions)
  }, [speedDeg, loopSeconds, lockSeamless])

  const flagRatioValue = useMemo(() => {
    if (flagRatioPreset === '2:1') return 2 / 1
    if (flagRatioPreset === '5:3') return 5 / 3
    return 3 / 2
  }, [flagRatioPreset])

  const effectiveTileAspect = useMemo(() => {
    const baseRatio = lockFlagRatio ? flagRatioValue : tileAspectRatio
    return tileOrientation === 'horizontal' ? baseRatio : 1 / baseRatio
  }, [tileOrientation, tileAspectRatio, lockFlagRatio, flagRatioValue])

  const effectiveSpeed = useMemo(() => {
    return (targetRevolutions * 360) / loopSeconds
  }, [targetRevolutions, loopSeconds])

  const exportEstimates = useMemo(() => {
    const rotationDuration = effectiveSpeed > 0 ? 360 / effectiveSpeed : loopSeconds
    const frames = Math.max(1, Math.round(rotationDuration * fps))
    return { rotationDuration, frames }
  }, [effectiveSpeed, loopSeconds, fps])

  const viewerFrame = useMemo(() => {
    if (viewerScaleMode === '100') {
      return { width: projectWidth, height: projectHeight, scale: 1 }
    }
    if (viewerScaleMode === 'custom') {
      const scale = Math.max(0.25, Math.min(1, viewerScale))
      return {
        width: Math.max(1, Math.floor(projectWidth * scale)),
        height: Math.max(1, Math.floor(projectHeight * scale)),
        scale,
      }
    }
    if (viewerSize.width === 0 || viewerSize.height === 0) {
      return { width: projectWidth, height: projectHeight, scale: 1 }
    }
    const scale = Math.min(
      viewerSize.width / projectWidth,
      viewerSize.height / projectHeight,
      1,
    )
    return {
      width: Math.max(1, Math.floor(projectWidth * scale)),
      height: Math.max(1, Math.floor(projectHeight * scale)),
      scale,
    }
  }, [viewerScaleMode, viewerScale, viewerSize, projectWidth, projectHeight])

  useEffect(() => {
    if (!containerRef.current) return

    const scene = new THREE.Scene()
    if (backgroundEnabled) {
      scene.background = new THREE.Color(backgroundColor)
    }
    const camera = new THREE.PerspectiveCamera(
      45,
      containerRef.current.clientWidth / containerRef.current.clientHeight,
      0.1,
      100,
    )
    camera.position.z = zoomRef.current

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.setSize(
      containerRef.current.clientWidth,
      containerRef.current.clientHeight,
      false,
    )

    containerRef.current.appendChild(renderer.domElement)

    const geometry = new THREE.SphereGeometry(1, 64, 64)
    const material = new THREE.MeshStandardMaterial({
      color: globeColor,
      roughness: 0.8,
      metalness: 0.1,
      transparent: globeStyle !== 'solid',
      opacity: globeStyle === 'solid' ? 1 : globeOpacity,
      side: globeStyle === 'transparent-front' ? THREE.FrontSide : THREE.DoubleSide,
    })
    const tiltGroup = new THREE.Group()
    const spinGroup = new THREE.Group()
    const globe = new THREE.Mesh(geometry, material)
    spinGroup.add(globe)
    tiltGroup.add(spinGroup)
    scene.add(tiltGroup)

    const ambient = new THREE.AmbientLight(0xffffff, ambientIntensity)
    const spot = new THREE.SpotLight(0xffffff, spotlightIntensity)
    spot.position.set(spotlightPosX, spotlightPosY, 5)
    spot.angle = THREE.MathUtils.degToRad(spotlightAngle)
    spot.penumbra = spotlightPenumbra
    spot.decay = 1
    spot.target = tiltGroup
    scene.add(ambient, spot, spot.target)

    sceneRef.current = scene
    cameraRef.current = camera
    rendererRef.current = renderer
    globeRef.current = globe
    tiltGroupRef.current = tiltGroup
    spinGroupRef.current = spinGroup
    spotLightRef.current = spot
    ambientLightRef.current = ambient

    const handleResize = () => {
      if (!containerRef.current || !rendererRef.current || !cameraRef.current) return
      const width = containerRef.current.clientWidth
      const height = containerRef.current.clientHeight
      rendererRef.current.setSize(width, height, false)
      cameraRef.current.aspect = width / height
      cameraRef.current.updateProjectionMatrix()
    }

    window.addEventListener('resize', handleResize)
    handleResize()

    let lastTime = performance.now()
    let autoRotationY = 0
    const animate = (time: number) => {
      const delta = (time - lastTime) / 1000
      lastTime = time
      if (spinGroupRef.current && tiltGroupRef.current) {
        const { speed, tiltX, tiltY, tiltZ, pauseOnDrag: pause, isPlaying: playing } =
          animationSettingsRef.current
        if (playing && !(pause && draggingRef.current)) {
          autoRotationY += THREE.MathUtils.degToRad(speed * delta)
        }
        tiltGroupRef.current.rotation.x =
          THREE.MathUtils.degToRad(tiltX) + userRotationRef.current.x
        tiltGroupRef.current.rotation.y =
          THREE.MathUtils.degToRad(tiltY) + userRotationRef.current.y
        tiltGroupRef.current.rotation.z = THREE.MathUtils.degToRad(tiltZ)
        spinGroupRef.current.rotation.y = autoRotationY
        autoRotationRef.current = autoRotationY
      }
      renderer.render(scene, camera)
      animationRef.current = requestAnimationFrame(animate)
    }
    animationRef.current = requestAnimationFrame(animate)

    return () => {
      window.removeEventListener('resize', handleResize)
      if (animationRef.current) cancelAnimationFrame(animationRef.current)
      renderer.dispose()
      geometry.dispose()
      if (material.map) material.map.dispose()
      material.dispose()
      renderer.domElement.remove()
    }
  }, [])

  useEffect(() => {
    if (!containerRef.current || !rendererRef.current || !cameraRef.current) return
    const width = containerRef.current.clientWidth
    const height = containerRef.current.clientHeight
    if (width === 0 || height === 0) return
    rendererRef.current.setSize(width, height, false)
    cameraRef.current.aspect = width / height
    cameraRef.current.updateProjectionMatrix()
  }, [viewerFrame.width, viewerFrame.height])

  useEffect(() => {
    if (!viewerRef.current) return
    const target = viewerRef.current
    const updateSize = () => {
      const rect = target.getBoundingClientRect()
      setViewerSize({ width: rect.width, height: rect.height })
    }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(target)
    window.addEventListener('resize', updateSize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', updateSize)
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        isSpacePressedRef.current = true
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        handleUndo()
      }
    }
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        isSpacePressedRef.current = false
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
    }
  }, [])

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  useEffect(() => {
    if (isApplyingUndoRef.current) return
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current)
    }
    undoTimerRef.current = window.setTimeout(() => {
      const snapshot = buildSnapshot()
      setUndoHistory((current) => {
        const trimmed = undoIndex >= 0 ? current.slice(0, undoIndex + 1) : current
        const next = [...trimmed, snapshot].slice(-20)
        const newIndex = next.length - 1
        setUndoIndex(newIndex)
        return next
      })
    }, 300)
  }, [
    mode,
    countryText,
    resolvedCountries,
    globeColor,
    globeStyle,
    globeOpacity,
    globePosX,
    globePosY,
    spotlightIntensity,
    spotlightAngle,
    spotlightPenumbra,
    spotlightPosX,
    spotlightPosY,
    ambientIntensity,
    backgroundEnabled,
    backgroundColor,
    backgroundImageDataUrl,
    greenScreenEnabled,
    tilePadding,
    tileAspectPreset,
    tileOrientation,
    tileAspectRatio,
    lockFlagRatio,
    flagRatioPreset,
    imageFitMode,
    poleRows,
    randomizePoleRows,
    tileRows,
    fillTextureRandomly,
    bufferTop,
    bufferBottom,
    tileMultiplier,
    randomizeTiles,
    randomSeed,
    useListOrderPriority,
    autoBucketMode,
    showEquatorBand,
    speedDeg,
    tiltXDeg,
    tiltYDeg,
    tiltZDeg,
    loopSeconds,
    fps,
    projectWidth,
    projectHeight,
    projectPreset,
    exportWidth,
    exportHeight,
    exportPreset,
    exportType,
    useProjectForExport,
    transparentExport,
    transparentExportFormat,
    pngChunkSize,
    lockSeamless,
    pauseOnDrag,
    viewerScaleMode,
    viewerScale,
    useImportedTexture,
    importedTextureUrl,
    lowMemoryMode,
  ])

  useEffect(() => {
    animationSettingsRef.current.speed = effectiveSpeed
  }, [effectiveSpeed])

  useEffect(() => {
    animationSettingsRef.current.tiltX = tiltXDeg
  }, [tiltXDeg])

  useEffect(() => {
    animationSettingsRef.current.tiltY = tiltYDeg
  }, [tiltYDeg])

  useEffect(() => {
    animationSettingsRef.current.tiltZ = tiltZDeg
  }, [tiltZDeg])

  useEffect(() => {
    animationSettingsRef.current.pauseOnDrag = pauseOnDrag
  }, [pauseOnDrag])

  useEffect(() => {
    animationSettingsRef.current.isPlaying = isPlaying
  }, [isPlaying])

  useEffect(() => {
    if (!globeRef.current) return
    const material = globeRef.current.material as THREE.MeshStandardMaterial
    if (textureCanvas) {
      material.color.set('#ffffff')
    } else {
      material.color.set(globeColor)
    }
    material.needsUpdate = true
  }, [globeColor, textureCanvas])

  useEffect(() => {
    if (!globeRef.current) return
    const material = globeRef.current.material as THREE.MeshStandardMaterial
    material.transparent = globeStyle !== 'solid'
    if (globeStyle === 'solid') {
      material.opacity = 1
    } else if (globeStyle === 'transparent-front') {
      material.opacity = 1
    } else {
      material.opacity = globeOpacity
    }
    material.side = globeStyle === 'transparent-front' ? THREE.FrontSide : THREE.DoubleSide
    material.needsUpdate = true
  }, [globeStyle, globeOpacity])

  useEffect(() => {
    if (!tiltGroupRef.current) return
    tiltGroupRef.current.position.x = globePosX
    tiltGroupRef.current.position.y = globePosY
  }, [globePosX, globePosY])

  useEffect(() => {
    if (spotLightRef.current) {
      spotLightRef.current.intensity = spotlightIntensity
      spotLightRef.current.angle = THREE.MathUtils.degToRad(spotlightAngle)
      spotLightRef.current.penumbra = spotlightPenumbra
    }
  }, [spotlightIntensity, spotlightAngle, spotlightPenumbra])

  useEffect(() => {
    if (spotLightRef.current) {
      spotLightRef.current.position.set(spotlightPosX, spotlightPosY, 5)
    }
  }, [spotlightPosX, spotlightPosY])

  useEffect(() => {
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = ambientIntensity
    }
  }, [ambientIntensity])

  useEffect(() => {
    if (!sceneRef.current) return
    if (rendererRef.current) {
      if (backgroundEnabled) {
        rendererRef.current.setClearAlpha(1)
      } else {
        rendererRef.current.setClearAlpha(0)
      }
    }
    if (backgroundEnabled) {
      if (backgroundImageUrl && !greenScreenEnabled) {
        new THREE.TextureLoader().load(backgroundImageUrl, (texture: THREE.Texture) => {
          texture.colorSpace = THREE.SRGBColorSpace
          sceneRef.current!.background = texture
        })
      } else {
        sceneRef.current.background = new THREE.Color(backgroundColor)
      }
    } else {
      sceneRef.current.background = null
    }
  }, [backgroundEnabled, backgroundColor, backgroundImageUrl, greenScreenEnabled])

  useEffect(() => {
    if (!backgroundImageFile) {
      setBackgroundImageUrl(backgroundImageDataUrl ?? null)
      return
    }
    const url = URL.createObjectURL(backgroundImageFile)
    setBackgroundImageUrl(url)
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null
      setBackgroundImageDataUrl(result)
    }
    reader.readAsDataURL(backgroundImageFile)
    return () => URL.revokeObjectURL(url)
  }, [backgroundImageFile, backgroundImageDataUrl])

  useEffect(() => {
    if (!importedTextureFile) {
      setImportedTextureUrl(null)
      return
    }
    const url = URL.createObjectURL(importedTextureFile)
    setImportedTextureUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [importedTextureFile])

  useEffect(() => {
    if (!greenScreenEnabled) return
    setBackgroundEnabled(true)
    setBackgroundColor('#00ff00')
  }, [greenScreenEnabled])

  useEffect(() => {
    if (!globeRef.current) return
    const material = globeRef.current.material as THREE.MeshStandardMaterial
    if (!textureCanvas) {
      material.map = null
      material.color.set(globeColor)
      material.needsUpdate = true
      return
    }
    const texture = new THREE.CanvasTexture(textureCanvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.ClampToEdgeWrapping
    texture.needsUpdate = true
    textureRef.current = texture
    material.map = texture
    material.transparent = false
    material.color.set('#ffffff')
    material.needsUpdate = true
  }, [textureCanvas, globeColor])

  useEffect(() => {
    if (!textureCanvas) {
      setTexturePreviewUrl(null)
      return
    }
    const url = textureCanvas.toDataURL('image/png')
    setTexturePreviewUrl(url)
  }, [textureCanvas])

  const rebuildTexture = useCallback(async () => {
    setStatus(null)
    try {
      setImageLoadErrors([])
      if (useImportedTexture && importedTextureUrl) {
        const image = await loadImage(importedTextureUrl)
        const canvas = document.createElement('canvas')
        canvas.width = image.width
        canvas.height = image.height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.drawImage(image, 0, 0)
        }
        setTextureCanvas(canvas)
        return
      }
      const sources = (mode === 'images' ? imageFiles : resolvedUrls) as (File | string)[]
      if (sources.length === 0) {
        setTextureCanvas(null)
        return
      }
      const multiplier = Math.max(1, Math.round(tileMultiplier))
      const baseItems: { source: File | string; priority: number }[] =
        mode === 'flags'
          ? resolvedCountries.map((item) => ({ source: item.url, priority: item.priority }))
          : imageFiles.map((file) => ({ source: file, priority: 3 }))
      const expandedItems = Array.from({ length: multiplier }).flatMap(() => baseItems)
      const { rows } = computeGrid(expandedItems.length)
      const effectiveRows = tileRows > 0 ? tileRows : rows
      const effectiveCols = effectiveRows * 2
      const pools: Record<number, { source: File | string; priority: number }[]> = {
        1: [],
        2: [],
        3: [],
        4: [],
        5: [],
      }
      expandedItems.forEach((item) => {
        pools[item.priority]?.push(item)
      })
      const rng = seededRandom(hashSeed(randomSeed || 'globe'))
      const orderedSources: (File | string)[] = []
      const equatorRow = Math.floor(effectiveRows / 2)
      const grid: ({ source: File | string; priority: number } | null)[][] = Array.from(
        { length: effectiveRows },
        () => Array.from({ length: effectiveCols }, () => null),
      )
      const toKey = (item: { source: File | string }) =>
        typeof item.source === 'string' ? item.source : item.source.name

      for (let row = 0; row < effectiveRows; row += 1) {
        const desired = desiredPriorityForRow(row, effectiveRows, autoBucketMode)
        for (let col = 0; col < effectiveCols; col += 1) {
          const neighborKeys = getNeighborKeys(grid, row, col, toKey)
          const attempts = Math.max(10, expandedItems.length)
          let picked: { source: File | string; priority: number } | null = null

          for (let attempt = 0; attempt < attempts; attempt += 1) {
            let candidate =
              row === equatorRow && col === 0 && pools[5]?.length
                ? pools[5][Math.floor(rng() * pools[5].length)]
                : pickByPriority(pools, desired, rng)
            if (!candidate) {
              candidate = expandedItems[Math.floor(rng() * expandedItems.length)]
            }
            if (!neighborKeys.has(toKey(candidate))) {
              picked = candidate
              break
            }
          }

          if (!picked) {
            picked = expandedItems[Math.floor(rng() * expandedItems.length)]
          }

          grid[row][col] = picked
          orderedSources.push(picked.source)
        }
      }
      const shuffledSources = randomizeTiles
        ? shuffleWithSeed(orderedSources, randomSeed || 'globe')
        : orderedSources
      const finalSources = fillTextureRandomly
        ? shuffledSources
        : shuffledSources.slice(0, expandedItems.length)
      const results = await Promise.all(
        finalSources.map(async (source) => {
          try {
            const image = await loadImage(source)
            return { ok: true, image, source }
          } catch {
            return { ok: false, source }
          }
        }),
      )
      const failedSources = results
        .filter((result) => !result.ok)
        .map((result) => (typeof result.source === 'string' ? result.source : result.source.name))
      if (failedSources.length > 0) {
        setImageLoadErrors(failedSources)
      }
      const images = results
        .filter((result): result is { ok: true; image: HTMLImageElement; source: File | string } =>
          result.ok)
        .map((result) => result.image)
      if (images.length === 0) {
        setStatus('Could not load any images. Check your uploads or URLs.')
        return
      }
      const canvas = createMosaicTexture(images, {
        globeColor,
        tilePadding,
        textureSize: DEFAULT_TEXTURE_SIZE,
        tileAspectRatio: effectiveTileAspect,
        imageFitMode,
        bufferTop,
        bufferBottom,
        transparentGaps: globeStyle === 'transparent-front',
        poleRows,
        randomizePoleRows,
        randomSeed,
        polePalette,
        rowsOverride: effectiveRows,
        colsOverride: effectiveCols,
      })
      setTextureCanvas(canvas)
    } catch (error) {
      setStatus('Could not build the globe texture. Check image URLs or uploads.')
    }
  }, [
    mode,
    imageFiles,
    resolvedUrls,
    resolvedCountries,
    globeColor,
    tilePadding,
    effectiveTileAspect,
    tileMultiplier,
    fillTextureRandomly,
    randomizeTiles,
    randomSeed,
    imageFitMode,
    bufferTop,
    bufferBottom,
    globeStyle,
    poleRows,
    randomizePoleRows,
    useImportedTexture,
    importedTextureUrl,
    autoBucketMode,
    tileRows,
    polePalette,
  ])

  useEffect(() => {
    void rebuildTexture()
  }, [rebuildTexture])

  useEffect(() => {
    if (!csvFile) return
    Papa.parse<CsvRow>(csvFile, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        if (!result.data.length) {
          setStatus('CSV file has no rows.')
          return
        }
        const headers = Object.keys(result.data[0] ?? {})
        const column = detectCsvColumn(headers)
        const priorityColumn = detectPriorityColumn(headers)
        if (!column) {
          setStatus('Could not detect a country column in the CSV.')
          return
        }
        const entries = result.data
          .map((row) => {
            const name = (row[column] ?? '').trim()
            if (!name) return null
            const priorityValue = priorityColumn ? Number(row[priorityColumn]) : NaN
            const priority =
              Number.isFinite(priorityValue) && priorityValue >= 1 && priorityValue <= 5
                ? Math.round(priorityValue)
                : 3
            return { name, priority }
          })
          .filter(Boolean) as { name: string; priority: number }[]
        resolveCountries(entries)
      },
      error: () => setStatus('Failed to parse the CSV file.'),
    })
  }, [csvFile])

  useEffect(() => {
    if (!useListOrderPriority) return
    setResolvedCountries((current) => applyOrderPriorities(current))
  }, [useListOrderPriority])

  const resolveCountries = useCallback((entries: { name: string; priority: number }[]) => {
    const resolved: ResolvedCountry[] = []
    const unresolved: string[] = []
    const orderedEntries = useListOrderPriority
      ? entries.map((entry, index) => {
          const ratio = entries.length > 1 ? index / (entries.length - 1) : 0
          const priority = 5 - Math.round(ratio * 4)
          return { ...entry, priority }
        })
      : entries
    orderedEntries.forEach((entry) => {
      const code = resolveCountryCode(entry.name)
      if (!code) {
        unresolved.push(entry.name)
        return
      }
      const overrideKey = entry.name.toLowerCase()
      const overridePriority = manualPriorityOverrides[overrideKey]
      resolved.push({
        input: entry.name,
        code,
        url: createFlagUrl(code),
        priority: overridePriority ?? entry.priority,
      })
    })
    setResolvedCountries(resolved)
    setUnresolvedCountries(unresolved)
  }, [useListOrderPriority, manualPriorityOverrides])

  const handleImageUpload = (files: FileList | null) => {
    if (!files) return
    setImageFiles(Array.from(files))
  }

  const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, value))

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current || !rendererRef.current || !cameraRef.current || !globeRef.current) {
      return
    }
    const rect = containerRef.current.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1
    const y = -((event.clientY - rect.top) / rect.height) * 2 + 1
    pointerNdcRef.current.set(x, y)
    raycasterRef.current.setFromCamera(pointerNdcRef.current, cameraRef.current)
    const intersects = raycasterRef.current.intersectObject(globeRef.current)
    if (intersects.length === 0) {
      return
    }
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    pointerRef.current = { x: event.clientX, y: event.clientY }
    setIsDragging(true)
    draggingRef.current = true
    dragModeRef.current = isSpacePressedRef.current ? 'pan' : 'rotate'
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerRef.current) return
    const deltaX = event.clientX - pointerRef.current.x
    const deltaY = event.clientY - pointerRef.current.y
    pointerRef.current = { x: event.clientX, y: event.clientY }
    if (dragModeRef.current === 'pan') {
      if (!cameraRef.current || !containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      const distance = cameraRef.current.position.z
      const worldPerPixel =
        (2 * Math.tan(THREE.MathUtils.degToRad(cameraRef.current.fov / 2)) * distance) /
        rect.height
      setGlobePosX((value) => value + deltaX * worldPerPixel)
      setGlobePosY((value) => value - deltaY * worldPerPixel)
      return
    }
    userRotationRef.current.y += deltaX * 0.005
    userRotationRef.current.x = clamp(
      userRotationRef.current.x + deltaY * 0.005,
      THREE.MathUtils.degToRad(-75),
      THREE.MathUtils.degToRad(75),
    )
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.currentTarget
    try {
      target.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore if pointer was not captured.
    }
    pointerRef.current = null
    setIsDragging(false)
    draggingRef.current = false
    dragModeRef.current = null
  }

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault()
    zoomRef.current = clamp(zoomRef.current + event.deltaY * 0.002, 2.2, 6)
    if (cameraRef.current) {
      cameraRef.current.position.z = zoomRef.current
    }
  }

  const handleResetView = () => {
    userRotationRef.current = { x: 0, y: 0 }
    zoomRef.current = 3.2
    if (cameraRef.current) {
      cameraRef.current.position.z = zoomRef.current
    }
    setGlobePosX(0)
    setGlobePosY(0)
  }

  const buildSnapshot = (): AppSnapshot => ({
    mode,
    countryText,
    resolvedCountries,
    globeColor,
    globeStyle,
    globeOpacity,
    globePosX,
    globePosY,
    spotlightIntensity,
    spotlightAngle,
    spotlightPenumbra,
    spotlightPosX,
    spotlightPosY,
    ambientIntensity,
    backgroundEnabled,
    backgroundColor,
    backgroundImageDataUrl,
    greenScreenEnabled,
    tilePadding,
    tileAspectPreset,
    tileOrientation,
    tileAspectRatio,
    lockFlagRatio,
    flagRatioPreset,
    imageFitMode,
    poleRows,
    randomizePoleRows,
    tileRows,
    fillTextureRandomly,
    bufferTop,
    bufferBottom,
    tileMultiplier,
    randomizeTiles,
    randomSeed,
    useListOrderPriority,
    autoBucketMode,
    showEquatorBand,
    speedDeg,
    tiltXDeg,
    tiltYDeg,
    tiltZDeg,
    loopSeconds,
    fps,
    projectWidth,
    projectHeight,
    projectPreset,
    exportWidth,
    exportHeight,
    exportPreset,
    exportType,
    useProjectForExport,
    transparentExport,
    transparentExportFormat,
    pngChunkSize,
    lockSeamless,
    pauseOnDrag,
    viewerScaleMode,
    viewerScale,
    zoomLevel: zoomRef.current,
    userRotationX: userRotationRef.current.x,
    userRotationY: userRotationRef.current.y,
    useImportedTexture,
    importedTextureUrl,
    lowMemoryMode,
  })

  const applySnapshot = (snapshot: AppSnapshot) => {
    isApplyingUndoRef.current = true
    setMode(snapshot.mode)
    setCountryText(snapshot.countryText)
    setResolvedCountries(snapshot.resolvedCountries)
    setGlobeColor(snapshot.globeColor)
    setGlobeStyle(snapshot.globeStyle)
    setGlobeOpacity(snapshot.globeOpacity)
    setGlobePosX(snapshot.globePosX)
    setGlobePosY(snapshot.globePosY)
    setSpotlightIntensity(snapshot.spotlightIntensity)
    setSpotlightAngle(snapshot.spotlightAngle)
    setSpotlightPenumbra(snapshot.spotlightPenumbra)
    setSpotlightPosX(snapshot.spotlightPosX)
    setSpotlightPosY(snapshot.spotlightPosY)
    setAmbientIntensity(snapshot.ambientIntensity)
    setBackgroundEnabled(snapshot.backgroundEnabled)
    setBackgroundColor(snapshot.backgroundColor)
    setBackgroundImageDataUrl(snapshot.backgroundImageDataUrl)
    setBackgroundImageFile(null)
    setBackgroundImageUrl(snapshot.backgroundImageDataUrl ?? null)
    setGreenScreenEnabled(snapshot.greenScreenEnabled)
    setTilePadding(snapshot.tilePadding)
    setTileAspectPreset(snapshot.tileAspectPreset)
    setTileOrientation(snapshot.tileOrientation)
    setTileAspectRatio(snapshot.tileAspectRatio)
    setLockFlagRatio(snapshot.lockFlagRatio)
    setFlagRatioPreset(snapshot.flagRatioPreset)
    setImageFitMode(snapshot.imageFitMode)
    setPoleRows(snapshot.poleRows)
    setRandomizePoleRows(snapshot.randomizePoleRows)
    setTileRows(snapshot.tileRows)
    setFillTextureRandomly(snapshot.fillTextureRandomly)
    setBufferTop(snapshot.bufferTop)
    setBufferBottom(snapshot.bufferBottom)
    setTileMultiplier(snapshot.tileMultiplier)
    setRandomizeTiles(snapshot.randomizeTiles)
    setRandomSeed(snapshot.randomSeed)
    setUseListOrderPriority(snapshot.useListOrderPriority)
    setAutoBucketMode(snapshot.autoBucketMode)
    setShowEquatorBand(snapshot.showEquatorBand)
    setSpeedDeg(snapshot.speedDeg)
    setTiltXDeg(snapshot.tiltXDeg)
    setTiltYDeg(snapshot.tiltYDeg)
    setTiltZDeg(snapshot.tiltZDeg)
    setLoopSeconds(snapshot.loopSeconds)
    setFps(snapshot.fps)
    setProjectWidth(snapshot.projectWidth)
    setProjectHeight(snapshot.projectHeight)
    setProjectPreset(snapshot.projectPreset)
    setExportWidth(snapshot.exportWidth)
    setExportHeight(snapshot.exportHeight)
    setExportPreset(snapshot.exportPreset)
    setExportType(snapshot.exportType)
    setUseProjectForExport(snapshot.useProjectForExport)
    setTransparentExport(snapshot.transparentExport)
    setTransparentExportFormat(snapshot.transparentExportFormat)
    setPngChunkSize(snapshot.pngChunkSize)
    setLockSeamless(snapshot.lockSeamless)
    setPauseOnDrag(snapshot.pauseOnDrag)
    setViewerScaleMode(snapshot.viewerScaleMode)
    setViewerScale(snapshot.viewerScale)
    zoomRef.current = snapshot.zoomLevel
    userRotationRef.current = { x: snapshot.userRotationX, y: snapshot.userRotationY }
    if (cameraRef.current) {
      cameraRef.current.position.z = zoomRef.current
    }
    setUseImportedTexture(snapshot.useImportedTexture)
    setImportedTextureUrl(snapshot.importedTextureUrl)
    setImportedTextureFile(null)
    setLowMemoryMode(snapshot.lowMemoryMode)
    setTimeout(() => {
      isApplyingUndoRef.current = false
    }, 0)
  }

  const handleUndo = () => {
    if (undoIndex <= 0) return
    const nextIndex = undoIndex - 1
    setUndoIndex(nextIndex)
    applySnapshot(undoHistory[nextIndex])
  }

  const applyOrderPriorities = (items: ResolvedCountry[]) => {
    if (!useListOrderPriority) return items
    return items.map((item, index) => {
      const ratio = items.length > 1 ? index / (items.length - 1) : 0
      const priority = 5 - Math.round(ratio * 4)
      return { ...item, priority }
    })
  }

  const handleDragStart = (index: number) => {
    dragIndexRef.current = index
  }

  const handleDrop = (index: number) => {
    const startIndex = dragIndexRef.current
    dragIndexRef.current = null
    if (startIndex === null || startIndex === index) return
    setResolvedCountries((current) => {
      const next = [...current]
      const [moved] = next.splice(startIndex, 1)
      next.splice(index, 0, moved)
      const reordered = applyOrderPriorities(next)
      if (useListOrderPriority) {
        setManualPriorityOverrides((currentOverrides) => {
          const nextOverrides = { ...currentOverrides }
          reordered.forEach((item) => {
            nextOverrides[item.input.toLowerCase()] = item.priority
          })
          return nextOverrides
        })
      }
      return reordered
    })
  }

  const handlePriorityChange = (index: number, value: number) => {
    setResolvedCountries((current) => {
      const next = [...current]
      next[index] = { ...next[index], priority: value }
      setManualPriorityOverrides((overrides) => ({
        ...overrides,
        [next[index].input.toLowerCase()]: value,
      }))
      return next
    })
  }

  const handleExportPriorityList = () => {
    if (resolvedCountries.length === 0) return
    const rows = resolvedCountries.map((item) => ({
      country: item.input,
      priority: item.priority,
    }))
    const csv = Papa.unparse(rows)
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'priority-list.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleImportPriorityList = async (file: File | null) => {
    if (!file) return
    const text = await file.text()
    try {
      const parsed = JSON.parse(text) as { country?: string; name?: string; priority?: number }[]
      if (Array.isArray(parsed)) {
        const map = new Map(
          parsed
            .filter((row) => row && (row.country || row.name))
            .map((row) => [
              (row.country ?? row.name ?? '').trim().toLowerCase(),
              Number(row.priority ?? 3),
            ]),
        )
        setResolvedCountries((current) =>
          current.map((item) => {
            const priority = map.get(item.input.toLowerCase())
            if (!priority) return item
            const normalized = Math.min(5, Math.max(1, Math.round(priority)))
            return { ...item, priority: normalized }
          }),
        )
        setManualPriorityOverrides((current) => {
          const next = { ...current }
          map.forEach((value, key) => {
            const normalized = Math.min(5, Math.max(1, Math.round(value)))
            next[key] = normalized
          })
          return next
        })
        return
      }
    } catch {
      // fall back to CSV
    }
    Papa.parse<{ country?: string; name?: string; priority?: string }>(text, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        const map = new Map(
          result.data
            .filter((row) => row && (row.country || row.name))
            .map((row) => [
              (row.country ?? row.name ?? '').trim().toLowerCase(),
              Number(row.priority ?? 3),
            ]),
        )
        setResolvedCountries((current) =>
          current.map((item) => {
            const priority = map.get(item.input.toLowerCase())
            if (!priority) return item
            const normalized = Math.min(5, Math.max(1, Math.round(priority)))
            return { ...item, priority: normalized }
          }),
        )
        setManualPriorityOverrides((current) => {
          const next = { ...current }
          map.forEach((value, key) => {
            const normalized = Math.min(5, Math.max(1, Math.round(value)))
            next[key] = normalized
          })
          return next
        })
      },
    })
  }

  const handleResolveUnresolved = async () => {
    if (unresolvedCountries.length === 0) return
    await navigator.clipboard.writeText(unresolvedCountries.join('\n'))
    setStatus('Unresolved countries copied to clipboard.')
    setTimeout(() => setStatus(null), 3000)
  }

  const handleRemoveBadImages = () => {
    if (imageLoadErrors.length === 0) return
    setImageFiles((current) =>
      current.filter((file) => !imageLoadErrors.includes(file.name)),
    )
    setImageLoadErrors([])
  }

  const handleExportTexture = () => {
    if (!textureCanvas) return
    const url = textureCanvas.toDataURL('image/png')
    const link = document.createElement('a')
    link.href = url
    link.download = 'globe-texture.png'
    link.click()
  }

  const handlePresetChange = (value: ExportPreset) => {
    setExportPreset(value)
    if (value === '720p') {
      setExportWidth(1280)
      setExportHeight(720)
    } else if (value === '1080p') {
      setExportWidth(1920)
      setExportHeight(1080)
    } else if (value === '4k') {
      setExportWidth(3840)
      setExportHeight(2160)
    }
  }

  const handleProjectPreset = (value: ProjectPreset) => {
    setProjectPreset(value)
    if (value === '720p') {
      setProjectWidth(1280)
      setProjectHeight(720)
    } else if (value === '1080p') {
      setProjectWidth(1920)
      setProjectHeight(1080)
    } else if (value === '4k') {
      setProjectWidth(3840)
      setProjectHeight(2160)
    }
  }

  const handleTileAspectPreset = (value: TileAspectPreset) => {
    setTileAspectPreset(value)
    if (value === '16:9') {
      setTileAspectRatio(16 / 9)
    } else if (value === '4:3') {
      setTileAspectRatio(4 / 3)
    } else if (value === '3:2') {
      setTileAspectRatio(3 / 2)
    }
  }


  const handleExport = async () => {
    if (!rendererRef.current || !sceneRef.current || !cameraRef.current) return
    if (!tiltGroupRef.current || !spinGroupRef.current) return

    setIsExporting(true)
    setExportProgress(0)
    setLastExportError(null)
    if (exportType === 'still') {
      setStatus('Preparing still export...')
    } else if (transparentExport && transparentExportFormat === 'png') {
      setStatus('Preparing PNG export...')
    } else if (transparentExport) {
      setStatus('Preparing WebM export...')
    } else {
      setStatus('Preparing MP4 export...')
    }

    let originalSize = new THREE.Vector2()
    let originalPixelRatio = 1
    let originalClearAlpha = 1
    let originalBackground: THREE.Color | THREE.Texture | null = null

    try {
      const renderer = rendererRef.current
      const camera = cameraRef.current
      const scene = sceneRef.current
      const tiltGroup = tiltGroupRef.current
      const spinGroup = spinGroupRef.current

      renderer.getSize(originalSize)
      originalPixelRatio = renderer.getPixelRatio()
      originalClearAlpha = renderer.getClearAlpha()
      originalBackground = scene.background

      renderer.setPixelRatio(1)
      renderer.setSize(exportWidth, exportHeight, false)
      camera.aspect = exportWidth / exportHeight
      camera.updateProjectionMatrix()

      if (exportType === 'still') {
        tiltGroup.rotation.x =
          THREE.MathUtils.degToRad(tiltXDeg) + userRotationRef.current.x
        tiltGroup.rotation.y =
          THREE.MathUtils.degToRad(tiltYDeg) + userRotationRef.current.y
        tiltGroup.rotation.z = THREE.MathUtils.degToRad(tiltZDeg)
        spinGroup.rotation.y = autoRotationRef.current
        renderer.render(scene, camera)
        const blob = await new Promise<Blob>((resolve) => {
          renderer.domElement.toBlob((value: Blob | null) => resolve(value ?? new Blob()), 'image/png')
        })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = 'animated-globe-still.png'
        link.click()
        URL.revokeObjectURL(url)
        setStatus('Still export complete.')
        return
      }

      if (!ffmpegRef.current) {
        ffmpegRef.current = new FFmpeg()
      }
      const ffmpeg = ffmpegRef.current
      if (!ffmpeg.loaded) {
        const coreBase = `${window.location.origin}/ffmpeg`
        const coreURL = `${coreBase}/ffmpeg-core.js`
        const wasmURL = `${coreBase}/ffmpeg-core.wasm`
        await ffmpeg.load({
          coreURL,
          wasmURL,
          workerURL: coreURL,
        })
      }

      if (transparentExport) {
        renderer.setClearAlpha(0)
        scene.background = null
      }

      const rotationDuration = effectiveSpeed > 0 ? 360 / effectiveSpeed : loopSeconds
      const totalFrames = Math.max(1, Math.round(rotationDuration * fps))
      for (let i = 0; i < totalFrames; i += 1) {
        const t = i / totalFrames
        const rotation = t * Math.PI * 2
        tiltGroup.rotation.x =
          THREE.MathUtils.degToRad(tiltXDeg) + userRotationRef.current.x
        tiltGroup.rotation.y =
          THREE.MathUtils.degToRad(tiltYDeg) + userRotationRef.current.y
        tiltGroup.rotation.z = THREE.MathUtils.degToRad(tiltZDeg)
        spinGroup.rotation.y = rotation
        renderer.render(scene, camera)

        const blob = await new Promise<Blob>((resolve) => {
          renderer.domElement.toBlob((value: Blob | null) => resolve(value ?? new Blob()), 'image/png')
        })
        const data = await fetchFile(blob)
        const filename = `frame_${String(i).padStart(5, '0')}.png`
        await ffmpeg.writeFile(filename, data)

        setExportProgress((i + 1) / totalFrames)
      }

      if (transparentExport && transparentExportFormat === 'png') {
        const safeChunk = Math.max(50, Math.min(1000, Math.round(pngChunkSize)))
        const totalChunks = Math.ceil(totalFrames / safeChunk)
        for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
          setStatus(`Exporting PNG zip ${chunkIndex + 1} of ${totalChunks}...`)
          const start = chunkIndex * safeChunk
          const end = Math.min(totalFrames, start + safeChunk)
          const zipEntries: Record<string, Uint8Array> = {}
          for (let i = start; i < end; i += 1) {
            const filename = `frame_${String(i).padStart(5, '0')}.png`
            const file = await ffmpeg.readFile(filename)
            zipEntries[filename] = file as Uint8Array
          }
          const zipped = zipSync(zipEntries, { level: 6 })
          const zippedData = new Uint8Array(zipped)
          const url = URL.createObjectURL(
            new Blob([zippedData], { type: 'application/zip' }),
          )
          const link = document.createElement('a')
          link.href = url
          link.download = `animated-globe-frames-${String(chunkIndex + 1).padStart(2, '0')}-of-${String(totalChunks).padStart(2, '0')}.zip`
          link.click()
          URL.revokeObjectURL(url)
        }
      } else {
        const outputName = transparentExport ? 'out.webm' : 'out.mp4'
        const execArgs = transparentExport
          ? [
              '-framerate',
              String(fps),
              '-i',
              'frame_%05d.png',
              '-c:v',
              'libvpx-vp9',
              '-pix_fmt',
              'yuva420p',
              outputName,
            ]
          : [
              '-framerate',
              String(fps),
              '-i',
              'frame_%05d.png',
              '-pix_fmt',
              'yuv420p',
              outputName,
            ]
        await ffmpeg.exec(execArgs)

        const output = await ffmpeg.readFile(outputName)
        const outputArray = output instanceof Uint8Array
          ? output
          : new Uint8Array(output as unknown as ArrayBuffer)
        const outputData = new Uint8Array(outputArray)
        const url = URL.createObjectURL(
          new Blob([outputData.buffer], {
            type: transparentExport ? 'video/webm' : 'video/mp4',
          }),
        )
        const link = document.createElement('a')
        link.href = url
        link.download = transparentExport ? 'animated-globe.webm' : 'animated-globe.mp4'
        link.click()
        URL.revokeObjectURL(url)
      }

      for (let i = 0; i < totalFrames; i += 1) {
        const filename = `frame_${String(i).padStart(5, '0')}.png`
        try {
          await ffmpeg.deleteFile(filename)
        } catch {
          // Ignore cleanup failures.
        }
      }
      const outputFiles = ['out.mp4', 'out.webm']
      for (const outputName of outputFiles) {
        try {
          await ffmpeg.deleteFile(outputName)
        } catch {
          // Ignore cleanup failures.
        }
      }

      if (transparentExport && transparentExportFormat === 'png') {
        setStatus('PNG export complete.')
      } else if (transparentExport) {
        setStatus('WebM export complete.')
      } else {
        setStatus('MP4 export complete.')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('Export failed:', error)
      setLastExportError(message)
      setStatus(
        exportType === 'still'
          ? 'Still export failed. Try lowering resolution.'
          : 'Export failed. Try lowering resolution or FPS.',
      )
    } finally {
      if (rendererRef.current && cameraRef.current && sceneRef.current) {
        const renderer = rendererRef.current
        const camera = cameraRef.current
        const scene = sceneRef.current
        renderer.setPixelRatio(originalPixelRatio)
        renderer.setSize(originalSize.x, originalSize.y, false)
        camera.aspect = originalSize.x / originalSize.y
        camera.updateProjectionMatrix()
        renderer.setClearAlpha(originalClearAlpha)
        scene.background = originalBackground
      }
      setIsExporting(false)
      setTimeout(() => setStatus(null), 4000)
    }
  }

  useEffect(() => {
    resolveCountries(parseCountryEntries(countryText))
  }, [resolveCountries, countryText])

  useEffect(() => {
    if (!useProjectForExport) return
    setExportWidth(projectWidth)
    setExportHeight(projectHeight)
    setExportPreset('custom')
  }, [useProjectForExport, projectWidth, projectHeight])

  useEffect(() => {
    if (!lowMemoryMode) return
    setUseProjectForExport(false)
    setExportPreset('720p')
    setExportWidth(1280)
    setExportHeight(720)
    setFps(15)
    setTransparentExport(true)
    setTransparentExportFormat('png')
    setPngChunkSize(100)
  }, [lowMemoryMode])

  useEffect(() => {
    const stored = localStorage.getItem(PRESET_STORAGE_KEY)
    if (!stored) return
    try {
      const parsed = JSON.parse(stored) as Preset[]
      setPresets(parsed)
    } catch {
      setPresets([])
    }
  }, [])

  const savePreset = () => {
    const preset: Preset = {
      id: crypto.randomUUID(),
      name: presetName.trim() || 'Untitled Preset',
      createdAt: new Date().toISOString(),
      settings: {
        mode,
        countryText,
        globeColor,
        globeStyle,
        globeOpacity,
        backgroundEnabled,
        backgroundColor,
        backgroundImageDataUrl,
        tilePadding,
        tileAspectPreset,
        tileOrientation,
        tileAspectRatio,
        lockFlagRatio,
        flagRatioPreset,
        imageFitMode,
        fillTextureRandomly,
        poleRows,
        randomizePoleRows,
        useListOrderPriority,
        autoBucketMode,
        showEquatorBand,
        tileRows,
        polePalette,
        manualPriorityOverrides,
        bufferTop,
        bufferBottom,
        tileMultiplier,
        randomizeTiles,
        randomSeed,
        globePosX,
        globePosY,
        spotlightIntensity,
        spotlightAngle,
        spotlightPenumbra,
        spotlightPosX,
        spotlightPosY,
        ambientIntensity,
        speedDeg,
        tiltXDeg,
        tiltYDeg,
        tiltZDeg,
        loopSeconds,
        fps,
        viewerScaleMode,
        viewerScale,
        zoomLevel: zoomRef.current,
        userRotationX: userRotationRef.current.x,
        userRotationY: userRotationRef.current.y,
        projectWidth,
        projectHeight,
        projectPreset,
        exportWidth,
        exportHeight,
        exportPreset,
        exportType,
        useProjectForExport,
        lockSeamless,
        pauseOnDrag,
      },
    }
    const nextPresets = [preset, ...presets]
    setPresets(nextPresets)
    setActivePresetId(preset.id)
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(nextPresets))
  }

  const handleExportPresets = () => {
    const blob = new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'animated-globe-presets.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleSavePresetFile = (preset: Preset) => {
    const payload = JSON.stringify(preset, null, 2)
    const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${preset.name || 'preset'}.json`
    link.click()
    URL.revokeObjectURL(url)
    setStatus('Preset saved.')
    setTimeout(() => setStatus(null), 3000)
  }

  const handleSharePreset = async (preset: Preset) => {
    const payload = JSON.stringify(preset, null, 2)
    const file = new File([payload], `${preset.name || 'preset'}.json`, {
      type: 'application/json',
    })

    if (navigator.share && (navigator as Navigator & { canShare?: (data: { files?: File[] }) => boolean }).canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          title: preset.name,
          text: 'Animated Globe preset',
          files: [file],
        })
        setShareStatusId(preset.id)
        setTimeout(() => setShareStatusId(null), 2000)
        return
      } catch {
        // Fall back to saving if share fails
      }
    }

    handleSavePresetFile(preset)
    setShareStatusId(preset.id)
    setTimeout(() => setShareStatusId(null), 2000)
    setStatus('Sharing not supported here. Preset saved instead.')
    setTimeout(() => setStatus(null), 3000)
  }

  const handleImportPresets = async (file: File | null) => {
    if (!file) return
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as Preset[] | Preset
      const list = Array.isArray(parsed) ? parsed : [parsed]
      if (list.length === 0) {
        setStatus('Preset import failed: empty file.')
        return
      }
      const sanitized = list
        .filter((preset) => preset?.id && preset?.settings)
        .map((preset) => ({
          ...preset,
          id: typeof preset.id === 'string' ? preset.id : crypto.randomUUID(),
          name: typeof preset.name === 'string' ? preset.name : 'Imported Preset',
          createdAt:
            typeof preset.createdAt === 'string' ? preset.createdAt : new Date().toISOString(),
        }))
      if (sanitized.length === 0) {
        setStatus('Preset import failed: invalid file format.')
        return
      }
      const nextPresets = [...sanitized, ...presets]
      setPresets(nextPresets)
      localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(nextPresets))
      setStatus('Presets imported.')
      setTimeout(() => setStatus(null), 3000)
    } catch {
      setStatus('Preset import failed: invalid JSON.')
    }
  }

  const loadPreset = (preset: Preset) => {
    const { settings } = preset
    setMode(settings.mode)
    setCountryText(settings.countryText)
    setImageFiles([])
    setCsvFile(null)
    setGlobeColor(settings.globeColor)
    setGlobeStyle(settings.globeStyle)
    setGlobeOpacity(settings.globeOpacity)
    setBackgroundEnabled(settings.backgroundEnabled)
    setBackgroundColor(settings.backgroundColor)
    setBackgroundImageDataUrl(settings.backgroundImageDataUrl ?? null)
    setBackgroundImageFile(null)
    setBackgroundImageUrl(settings.backgroundImageDataUrl ?? null)
    setTilePadding(settings.tilePadding)
    setTileAspectPreset(settings.tileAspectPreset)
    setTileOrientation(settings.tileOrientation)
    setTileAspectRatio(settings.tileAspectRatio)
    setLockFlagRatio(settings.lockFlagRatio)
    setFlagRatioPreset(settings.flagRatioPreset)
    setImageFitMode(settings.imageFitMode)
    setFillTextureRandomly(settings.fillTextureRandomly)
    setPoleRows(settings.poleRows ?? 1)
    setRandomizePoleRows(settings.randomizePoleRows ?? false)
    setPolePalette(settings.polePalette ?? 'pastel')
    setManualPriorityOverrides(settings.manualPriorityOverrides ?? {})
    setUseListOrderPriority(settings.useListOrderPriority ?? false)
    setAutoBucketMode(settings.autoBucketMode ?? false)
    setShowEquatorBand(settings.showEquatorBand ?? true)
    setTileRows(settings.tileRows ?? 0)
    setBufferTop(settings.bufferTop)
    setBufferBottom(settings.bufferBottom)
    setTileMultiplier(settings.tileMultiplier)
    setRandomizeTiles(settings.randomizeTiles)
    setRandomSeed(settings.randomSeed)
    setGlobePosX(settings.globePosX ?? 0)
    setGlobePosY(settings.globePosY ?? 0)
    setSpotlightIntensity(settings.spotlightIntensity ?? 1.2)
    setSpotlightAngle(settings.spotlightAngle ?? 35)
    setSpotlightPenumbra(settings.spotlightPenumbra ?? 0.4)
    setSpotlightPosX(settings.spotlightPosX ?? 3)
    setSpotlightPosY(settings.spotlightPosY ?? 3)
    setAmbientIntensity(settings.ambientIntensity ?? 0.4)
    setSpeedDeg(settings.speedDeg)
    setTiltXDeg(settings.tiltXDeg)
    setTiltYDeg(settings.tiltYDeg)
    setTiltZDeg(settings.tiltZDeg)
    setLoopSeconds(settings.loopSeconds)
    setFps(settings.fps)
    setViewerScaleMode(settings.viewerScaleMode ?? 'fit')
    setViewerScale(settings.viewerScale ?? 1)
    zoomRef.current = settings.zoomLevel ?? 3.2
    userRotationRef.current = {
      x: settings.userRotationX ?? 0,
      y: settings.userRotationY ?? 0,
    }
    if (cameraRef.current) {
      cameraRef.current.position.z = zoomRef.current
    }
    setProjectWidth(settings.projectWidth ?? 1280)
    setProjectHeight(settings.projectHeight ?? 720)
    setProjectPreset(settings.projectPreset ?? 'custom')
    setExportPreset(settings.exportPreset)
    setExportWidth(settings.exportWidth ?? 1280)
    setExportHeight(settings.exportHeight ?? 720)
    setExportType(settings.exportType ?? 'video')
    setUseProjectForExport(settings.useProjectForExport ?? true)
    setLockSeamless(settings.lockSeamless)
    setPauseOnDrag(settings.pauseOnDrag)
    setPresetName(preset.name)
    setActivePresetId(preset.id)
  }

  const updatePreset = (presetId: string) => {
    const nextPresets = presets.map((preset) => {
      if (preset.id !== presetId) return preset
      return {
        ...preset,
        name: presetName.trim() || preset.name,
        createdAt: preset.createdAt,
        settings: {
          mode,
          countryText,
          globeColor,
          globeStyle,
          globeOpacity,
          backgroundEnabled,
          backgroundColor,
          backgroundImageDataUrl,
          tilePadding,
          tileAspectPreset,
          tileOrientation,
          tileAspectRatio,
          lockFlagRatio,
          flagRatioPreset,
          imageFitMode,
          fillTextureRandomly,
          poleRows,
          randomizePoleRows,
          useListOrderPriority,
          autoBucketMode,
          showEquatorBand,
          tileRows,
          polePalette,
          manualPriorityOverrides,
          bufferTop,
          bufferBottom,
          tileMultiplier,
          randomizeTiles,
          randomSeed,
          globePosX,
          globePosY,
          spotlightIntensity,
          spotlightAngle,
          spotlightPenumbra,
          spotlightPosX,
          spotlightPosY,
          ambientIntensity,
          speedDeg,
          tiltXDeg,
          tiltYDeg,
          tiltZDeg,
          loopSeconds,
          fps,
          viewerScaleMode,
          viewerScale,
          zoomLevel: zoomRef.current,
          userRotationX: userRotationRef.current.x,
          userRotationY: userRotationRef.current.y,
          projectWidth,
          projectHeight,
          projectPreset,
          exportWidth,
          exportHeight,
          exportPreset,
          exportType,
          useProjectForExport,
          lockSeamless,
          pauseOnDrag,
        },
      }
    })
    setPresets(nextPresets)
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(nextPresets))
    setPresetStatusId(presetId)
    setTimeout(() => setPresetStatusId(null), 2000)
  }

  const deletePreset = (presetId: string) => {
    const nextPresets = presets.filter((preset) => preset.id !== presetId)
    setPresets(nextPresets)
    if (activePresetId === presetId) {
      setActivePresetId(null)
    }
    localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(nextPresets))
  }

  return (
    <div className="app">
      <aside className="panel">
        <header>
          <h1>Amphenol Animation Generator</h1>
          <p className="subtitle">by Miceli Productions</p>
        </header>

        <details className="accordion">
          <summary>Project Settings</summary>
          <div className="accordion-body">
            <div className="card">
              <button type="button" onClick={handleUndo} disabled={undoIndex <= 0}>
                Undo (⌘/Ctrl+Z)
              </button>
              <label>
                Project preset
                <select
                  value={projectPreset}
                  onChange={(event) =>
                    handleProjectPreset(event.target.value as ProjectPreset)
                  }
                >
                  <option value="custom">Custom</option>
                  <option value="720p">720p (1280x720)</option>
                  <option value="1080p">1080p (1920x1080)</option>
                  <option value="4k">4K (3840x2160)</option>
                </select>
              </label>
              <div className="row">
                <label>
                  Project width
                  <input
                    type="number"
                    min="480"
                    max="3840"
                    value={projectWidth}
                    onChange={(event) => {
                      setProjectPreset('custom')
                      setProjectWidth(Number(event.target.value))
                    }}
                  />
                </label>
                <label>
                  Project height
                  <input
                    type="number"
                    min="360"
                    max="2160"
                    value={projectHeight}
                    onChange={(event) => {
                      setProjectPreset('custom')
                      setProjectHeight(Number(event.target.value))
                    }}
                  />
                </label>
              </div>
            </div>
          </div>
        </details>

        <details className="accordion">
          <summary>Globe Controls</summary>
          <div className="accordion-body">
            <div className="card">
            <label>
              Globe color
              <input
                type="color"
                value={globeColor}
                onChange={(event) => setGlobeColor(event.target.value)}
              />
            </label>
            <div className="row">
              <label>
                Globe X
                <input
                  type="number"
                  min="-2"
                  max="2"
                  step="0.01"
                  value={Number(globePosX.toFixed(2))}
                  onChange={(event) => setGlobePosX(Number(event.target.value))}
                />
              </label>
              <label>
                Globe Y
                <input
                  type="number"
                  min="-2"
                  max="2"
                  step="0.01"
                  value={Number(globePosY.toFixed(2))}
                  onChange={(event) => setGlobePosY(Number(event.target.value))}
                />
              </label>
            </div>
            <p className="muted">
              Tip: hold Space and drag on the globe to reposition.
            </p>
            <label>
              Globe style
              <select value={globeStyle} onChange={(event) => setGlobeStyle(event.target.value as GlobeStyle)}>
                <option value="solid">Solid</option>
                <option value="transparent">Transparent (show back)</option>
                <option value="transparent-front">Transparent (hide back)</option>
              </select>
            </label>
            {globeStyle !== 'solid' && (
              <label>
                Globe opacity ({Math.round(globeOpacity * 100)}%)
                <input
                  type="range"
                  min="0.1"
                  max="1"
                  step="0.05"
                  value={globeOpacity}
                  onChange={(event) => setGlobeOpacity(Number(event.target.value))}
                />
              </label>
            )}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={backgroundEnabled}
                onChange={(event) => setBackgroundEnabled(event.target.checked)}
              />
              Background
            </label>
            <label className="file">
              Background image
              <input
                type="file"
                accept="image/*"
                onChange={(event) => setBackgroundImageFile(event.target.files?.[0] ?? null)}
                disabled={!backgroundEnabled || greenScreenEnabled}
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={greenScreenEnabled}
                onChange={(event) => setGreenScreenEnabled(event.target.checked)}
              />
              Green screen background
            </label>
            {backgroundEnabled && (
              <label>
                Background color
                <input
                  type="color"
                  value={backgroundColor}
                  onChange={(event) => setBackgroundColor(event.target.value)}
                  disabled={greenScreenEnabled}
                />
              </label>
            )}
            <label>
              Ambient brightness
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={ambientIntensity}
                onChange={(event) => setAmbientIntensity(Number(event.target.value))}
              />
            </label>
            <label>
              Spotlight intensity
              <input
                type="range"
                min="0"
                max="50"
                step="0.1"
                value={spotlightIntensity}
                onChange={(event) => setSpotlightIntensity(Number(event.target.value))}
              />
            </label>
            <label>
              Spotlight angle
              <input
                type="range"
                min="5"
                max="85"
                step="1"
                value={spotlightAngle}
                onChange={(event) => setSpotlightAngle(Number(event.target.value))}
              />
            </label>
            <label>
              Spotlight focus
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={spotlightPenumbra}
                onChange={(event) => setSpotlightPenumbra(Number(event.target.value))}
              />
            </label>
            <div className="row">
              <label>
                Spotlight X
                <input
                  type="number"
                  min="-10"
                  max="10"
                  step="0.1"
                  value={Number(spotlightPosX.toFixed(1))}
                  onChange={(event) => setSpotlightPosX(Number(event.target.value))}
                />
              </label>
              <label>
                Spotlight Y
                <input
                  type="number"
                  min="-10"
                  max="10"
                  step="0.1"
                  value={Number(spotlightPosY.toFixed(1))}
                  onChange={(event) => setSpotlightPosY(Number(event.target.value))}
                />
              </label>
            </div>
            <label>
              Gaps between images ({Math.round(tilePadding * 100)}%)
              <input
                type="range"
                min="0"
                max="0.35"
                step="0.01"
                value={tilePadding}
                onChange={(event) => setTilePadding(Number(event.target.value))}
              />
            </label>
            <label>
              Speed (deg/sec)
              <input
                type="number"
                min="1"
                max="120"
                value={speedDeg}
                onChange={(event) => setSpeedDeg(Number(event.target.value))}
              />
            </label>
            <label>
              Tilt X (deg)
              <input
                type="number"
                min="-45"
                max="45"
                value={tiltXDeg}
                onChange={(event) => setTiltXDeg(Number(event.target.value))}
              />
            </label>
            <label>
              Tilt Y (deg)
              <input
                type="number"
                min="-45"
                max="45"
                value={tiltYDeg}
                onChange={(event) => setTiltYDeg(Number(event.target.value))}
              />
            </label>
            <label>
              Tilt Z (deg)
              <input
                type="number"
                min="-45"
                max="45"
                value={tiltZDeg}
                onChange={(event) => setTiltZDeg(Number(event.target.value))}
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={lockSeamless}
                onChange={(event) => setLockSeamless(event.target.checked)}
              />
              Lock speed to seamless loop
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={pauseOnDrag}
                onChange={(event) => setPauseOnDrag(event.target.checked)}
              />
              Pause auto-rotate while dragging
            </label>
            <button type="button" onClick={handleResetView}>
              Reset view
            </button>
              <p className="muted">
                Effective speed: {effectiveSpeed.toFixed(2)} deg/sec for a perfect loop.
              </p>
            </div>
          </div>
        </details>

        <details className="accordion">
          <summary>Export</summary>
          <div className="accordion-body">
            <div className="card">
              <label>
                Export type
                <select
                  value={exportType}
                  onChange={(event) => setExportType(event.target.value as ExportType)}
                >
                  <option value="video">Video (loop)</option>
                  <option value="still">Still image (PNG)</option>
                </select>
              </label>
              {exportType === 'still' && (
                <p className="muted">
                  Still exports capture the current view. Pause the globe to lock a frame.
                </p>
              )}
              {exportType === 'video' && (
                <>
              <label>
                Loop duration (sec)
                <input
                type="number"
                min="1"
                max="60"
                value={loopSeconds}
                onChange={(event) => setLoopSeconds(Number(event.target.value))}
              />
            </label>
            <label>
              FPS
              <input
                type="number"
                min="12"
                max="60"
                value={fps}
                onChange={(event) => setFps(Number(event.target.value))}
              />
            </label>
            <p className="muted">
              Estimated export: {exportEstimates.frames} frames (~
              {exportEstimates.rotationDuration.toFixed(1)}s for one rotation)
            </p>
                </>
              )}
              <label>
                Preset
                <select
                  value={exportPreset}
                  onChange={(event) => handlePresetChange(event.target.value as ExportPreset)}
                  disabled={useProjectForExport}
              >
                <option value="custom">Custom</option>
                <option value="720p">720p (1280x720)</option>
                <option value="1080p">1080p (1920x1080)</option>
                <option value="4k">4K (3840x2160)</option>
              </select>
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={useProjectForExport}
                  onChange={(event) => setUseProjectForExport(event.target.checked)}
                />
              Use project settings
            </label>
              {exportType === 'video' && (
                <>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={transparentExport}
                      onChange={(event) => setTransparentExport(event.target.checked)}
                    />
                    Transparent export (WebM/PNG)
                  </label>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={lowMemoryMode}
                      onChange={(event) => setLowMemoryMode(event.target.checked)}
                    />
                    Low-memory preset (Chromebook-friendly)
                  </label>
                  {transparentExport && (
                    <label>
                      Transparent format
                      <select
                        value={transparentExportFormat}
                        onChange={(event) =>
                          setTransparentExportFormat(event.target.value as TransparentExportFormat)
                        }
                      >
                        <option value="webm">WebM (alpha)</option>
                        <option value="png">PNG sequence (zip)</option>
                      </select>
                    </label>
                  )}
                  {transparentExport && transparentExportFormat === 'webm' && (
                    <p className="warning">
                      WebM alpha is memory intensive and may fail on some systems. PNG
                      sequence is the most reliable option.
                    </p>
                  )}
                  {transparentExport && transparentExportFormat === 'png' && (
                    <label>
                      PNG chunk size (frames)
                      <input
                        type="number"
                        min="50"
                        max="1000"
                        value={pngChunkSize}
                        onChange={(event) => setPngChunkSize(Number(event.target.value))}
                      />
                    </label>
                  )}
                </>
              )}
            <div className="row">
              <label>
                Width
                <input
                  type="number"
                  min="480"
                  max="3840"
                  value={exportWidth}
                  onChange={(event) => {
                    setExportPreset('custom')
                    setUseProjectForExport(false)
                    setExportWidth(Number(event.target.value))
                  }}
                  disabled={useProjectForExport}
                />
              </label>
              <label>
                Height
                <input
                  type="number"
                  min="360"
                  max="2160"
                  value={exportHeight}
                  onChange={(event) => {
                    setExportPreset('custom')
                    setUseProjectForExport(false)
                    setExportHeight(Number(event.target.value))
                  }}
                  disabled={useProjectForExport}
                />
              </label>
            </div>
            <button type="button" disabled={isExporting} onClick={handleExport}>
              {isExporting ? 'Exporting…' : 'Export'}
            </button>
            {isExporting && (
              <div className="progress">
                <div style={{ width: `${Math.round(exportProgress * 100)}%` }} />
              </div>
            )}
            {status && <p className="muted">{status}</p>}
            {lastExportError && <p className="warning">Error: {lastExportError}</p>}
          </div>
          </div>
        </details>

        <details className="accordion">
          <summary>Presets</summary>
          <div className="accordion-body">
            <div className="card">
            <label>
              Preset name
              <input
                type="text"
                value={presetName}
                onChange={(event) => setPresetName(event.target.value)}
              />
            </label>
            <button type="button" onClick={savePreset}>
              Save preset
            </button>
            <div className="row">
              <button type="button" onClick={handleExportPresets} disabled={presets.length === 0}>
                Export presets
              </button>
              <label className="file">
                Import presets
                <input
                  type="file"
                  accept="application/json"
                  onChange={(event) => handleImportPresets(event.target.files?.[0] ?? null)}
                />
              </label>
            </div>
            <p className="muted">
              Presets save settings only. Uploaded images are not stored.
            </p>
          </div>
          {presets.length > 0 && (
            <div className="card">
              {presets.map((preset) => (
                <div key={preset.id} className="preset-item">
                  <div className="preset-meta">
                    <strong>{preset.name}</strong>
                    <p className="muted">
                      Saved {new Date(preset.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="preset-actions">
                    <button type="button" onClick={() => loadPreset(preset)}>
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => updatePreset(preset.id)}
                      disabled={activePresetId !== preset.id}
                      className={presetStatusId === preset.id ? 'pulse' : ''}
                    >
                      {presetStatusId === preset.id ? 'Updated' : 'Update'}
                    </button>
                    <button type="button" onClick={() => handleSavePresetFile(preset)}>
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSharePreset(preset)}
                      className={shareStatusId === preset.id ? 'pulse' : ''}
                    >
                      {shareStatusId === preset.id ? 'Saved' : 'Share'}
                    </button>
                    <button type="button" onClick={() => deletePreset(preset.id)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </details>
      </aside>

      <main className="viewer" ref={viewerRef}>
        <div
          className="viewer-frame"
          style={{
            width: `${viewerFrame.width}px`,
            height: `${viewerFrame.height}px`,
            aspectRatio: `${projectWidth} / ${projectHeight}`,
          }}
        >
          <div
            className={`canvas ${isDragging ? 'dragging' : ''}`}
            ref={containerRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onWheel={handleWheel}
          />
        </div>
        <div className="viewer-playback">
          <button type="button" onClick={() => setIsPlaying((prev) => !prev)}>
            {isPlaying ? 'Pause' : 'Play'}
          </button>
        </div>
        <div className="viewer-overlay">
          <div className="viewer-scale">
            Scale: {Math.round(viewerFrame.scale * 100)}%
          </div>
          <div className="viewer-controls">
            <button
              type="button"
              className={viewerScaleMode === 'fit' ? 'active' : ''}
              onClick={() => setViewerScaleMode('fit')}
            >
              Fit
            </button>
            <button
              type="button"
              className={viewerScaleMode === '100' ? 'active' : ''}
              onClick={() => setViewerScaleMode('100')}
            >
              100%
            </button>
          </div>
          <div className="viewer-slider">
            <label>
              Scale
              <input
                type="range"
                min="0.25"
                max="1"
                step="0.01"
                value={viewerScale}
                onChange={(event) => {
                  setViewerScaleMode('custom')
                  setViewerScale(Number(event.target.value))
                }}
              />
            </label>
          </div>
        </div>
      </main>

      <aside className="panel preview">
        <header>
          <h2>Texture Preview</h2>
          <p>Shows the flat texture wrapped onto the globe.</p>
        </header>
        <div className="card preview-card">
          {texturePreviewUrl ? (
            <div className="preview-image">
              <img src={texturePreviewUrl} alt="Texture preview" />
              {showEquatorBand && <div className="equator-band" />}
            </div>
          ) : (
            <p className="muted">Upload images or flags to build a texture.</p>
          )}
        </div>
        <details className="accordion">
          <summary>Texture Tools</summary>
          <div className="accordion-body">
            <div className="card">
            <p className="muted">
              Current texture size:{' '}
              {textureCanvas
                ? `${textureCanvas.width} x ${textureCanvas.height}px`
                : 'Not generated yet'}
            </p>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={showEquatorBand}
                onChange={(event) => setShowEquatorBand(event.target.checked)}
              />
              Show equator preview band
            </label>
            <button type="button" onClick={handleExportTexture} disabled={!textureCanvas}>
              Export texture PNG
            </button>
            <label className="file">
              Import texture (PNG/JPG)
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0] ?? null
                  setImportedTextureFile(file)
                  if (file) setUseImportedTexture(true)
                }}
              />
            </label>
            {importedTextureFile && (
              <p className="muted">Imported texture: {importedTextureFile.name}</p>
            )}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={useImportedTexture}
                onChange={(event) => setUseImportedTexture(event.target.checked)}
                disabled={!importedTextureUrl}
              />
              Use imported texture
            </label>
            <label>
              Pole rows
              <input
                type="number"
                min="0"
                max="3"
                value={poleRows}
                onChange={(event) => setPoleRows(Number(event.target.value))}
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={randomizePoleRows}
                onChange={(event) => setRandomizePoleRows(event.target.checked)}
              />
              Fill pole rows with random colors
            </label>
            {randomizePoleRows && (
              <label>
                Pole color palette
                <select
                  value={polePalette}
                  onChange={(event) => setPolePalette(event.target.value as PolePalette)}
                >
                  <option value="bold">Bold primaries</option>
                  <option value="pastel">Muted pastel</option>
                  <option value="sunset">Sunset tones</option>
                </select>
              </label>
            )}
            </div>
          </div>
        </details>

        <details className="accordion">
          <summary>Texture Source</summary>
          <div className="accordion-body">
            <div className="card">
            <div className="segmented">
              <button
                type="button"
                className={mode === 'images' ? 'active' : ''}
                onClick={() => setMode('images')}
              >
                Images
              </button>
              <button
                type="button"
                className={mode === 'flags' ? 'active' : ''}
                onClick={() => setMode('flags')}
              >
                Flags
              </button>
            </div>

            {mode === 'images' ? (
              <>
                <label className="file">
                  Upload images (max ~40)
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(event) => handleImageUpload(event.target.files)}
                  />
                </label>
                <p>{imageFiles.length} image(s) loaded.</p>
                {imageLoadErrors.length > 0 && (
                  <div className="warning">
                    <p className="muted">Unreadable images:</p>
                    <ul className="error-list">
                      {imageLoadErrors.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                    <button type="button" onClick={handleRemoveBadImages}>
                      Resolve issues
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <label>
                  Country names (comma or newline separated)
                  <textarea
                    rows={6}
                    value={countryText}
                    onChange={(event) => setCountryText(event.target.value)}
                  />
                </label>
                <p className="muted">
                  Add a priority by typing a number 1-5 after the name (e.g., "Japan 5").
                </p>
                <label className="file">
                  Upload CSV (must include a country column)
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(event) => setCsvFile(event.target.files?.[0] ?? null)}
                  />
                </label>
                <p>{resolvedCountries.length} flag(s) resolved.</p>
                {unresolvedCountries.length > 0 && (
                  <div className="warning">
                    <p className="muted">Could not resolve:</p>
                    <ul className="error-list">
                      {unresolvedCountries.map((name) => (
                        <li key={name}>{name}</li>
                      ))}
                    </ul>
                    <button type="button" onClick={handleResolveUnresolved}>
                      Resolve issues
                    </button>
                  </div>
                )}
              </>
            )}
            </div>
          </div>
        </details>

        <details className="accordion">
          <summary>Texture Layout</summary>
          <div className="accordion-body">
            <div className="card">
            <label>
              Tile multiplier (repeat images)
              <input
                type="number"
                min="1"
                max="10"
                value={tileMultiplier}
                onChange={(event) => setTileMultiplier(Number(event.target.value))}
              />
            </label>
            <label>
              Rows (0 = auto)
              <input
                type="number"
                min="0"
                max="60"
                value={tileRows}
                onChange={(event) => setTileRows(Number(event.target.value))}
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={fillTextureRandomly}
                onChange={(event) => setFillTextureRandomly(event.target.checked)}
              />
              Randomly fill empty tiles
            </label>
            <label>
              Tile aspect preset
              <select
                value={tileAspectPreset}
                onChange={(event) =>
                  handleTileAspectPreset(event.target.value as TileAspectPreset)
                }
              >
                <option value="custom">Custom</option>
                <option value="16:9">16:9</option>
                <option value="4:3">4:3</option>
                <option value="3:2">3:2</option>
              </select>
            </label>
            <label>
              Tile orientation
              <select
                value={tileOrientation}
                onChange={(event) => setTileOrientation(event.target.value as TileOrientation)}
              >
                <option value="horizontal">Horizontal</option>
                <option value="vertical">Vertical</option>
              </select>
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={lockFlagRatio}
                onChange={(event) => setLockFlagRatio(event.target.checked)}
              />
              Lock to common flag ratio
            </label>
            {lockFlagRatio && (
              <label>
                Flag ratio
                <select
                  value={flagRatioPreset}
                  onChange={(event) => setFlagRatioPreset(event.target.value as FlagRatioPreset)}
                >
                  <option value="3:2">3:2</option>
                  <option value="2:1">2:1</option>
                  <option value="5:3">5:3</option>
                </select>
              </label>
            )}
            <label>
              Top border (percent)
              <input
                type="number"
                min="0"
                max="30"
                value={Math.round(bufferTop * 100)}
                onChange={(event) => setBufferTop(Number(event.target.value) / 100)}
              />
            </label>
            <label>
              Bottom border (percent)
              <input
                type="number"
                min="0"
                max="30"
                value={Math.round(bufferBottom * 100)}
                onChange={(event) => setBufferBottom(Number(event.target.value) / 100)}
              />
            </label>
            <label>
              Image fit mode
              <select
                value={imageFitMode}
                onChange={(event) => setImageFitMode(event.target.value as ImageFitMode)}
              >
                <option value="fill">Fill (default)</option>
                <option value="fit">Fit (no crop)</option>
                <option value="stretch">Stretch</option>
              </select>
            </label>
            <label>
              Tile aspect ratio
              <input
                type="number"
                min="0.5"
                max="3"
                step="0.01"
                value={Number(tileAspectRatio.toFixed(2))}
                onChange={(event) => {
                  setTileAspectPreset('custom')
                  setTileAspectRatio(Number(event.target.value))
                }}
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={randomizeTiles}
                onChange={(event) => setRandomizeTiles(event.target.checked)}
              />
              Randomize tile order
            </label>
            {randomizeTiles && (
              <label>
                Random seed
                <input
                  type="text"
                  value={randomSeed}
                  onChange={(event) => setRandomSeed(event.target.value)}
                />
              </label>
            )}
            </div>
          </div>
        </details>

        {mode === 'flags' && resolvedCountries.length > 0 && (
          <details className="accordion">
            <summary>Texture Priority</summary>
            <div className="accordion-body">
              <div className="card">
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={autoBucketMode}
                  onChange={(event) => setAutoBucketMode(event.target.checked)}
                />
                Auto-bucket (equator = 5, poles = 1)
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={useListOrderPriority}
                  onChange={(event) => setUseListOrderPriority(event.target.checked)}
                />
                Use list order as priority (top = 5)
              </label>
              <div className="row">
                <button type="button" onClick={handleExportPriorityList}>
                  Export priority list
                </button>
                <label className="file">
                  Import priority list
                  <input
                    type="file"
                    accept=".csv,application/json"
                    onChange={(event) => handleImportPriorityList(event.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
              <p className="muted">
                Drag to reorder. Priority 5 appears on the equator at least once.
              </p>
              <div className="priority-list">
                {resolvedCountries.map((item, index) => (
                  <div
                    key={`${item.code}-${index}`}
                    className="priority-item"
                    draggable
                    onDragStart={() => handleDragStart(index)}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={() => handleDrop(index)}
                  >
                    <span>{item.input}</span>
                    <select
                      value={item.priority}
                      onChange={(event) => handlePriorityChange(index, Number(event.target.value))}
                      disabled={useListOrderPriority}
                    >
                      <option value={1}>1</option>
                      <option value={2}>2</option>
                      <option value={3}>3</option>
                      <option value={4}>4</option>
                      <option value={5}>5</option>
                    </select>
                  </div>
                ))}
              </div>
              </div>
            </div>
          </details>
        )}
      </aside>
    </div>
  )
}

export default App
