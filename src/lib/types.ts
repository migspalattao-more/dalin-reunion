export type FormatId = 'single-p' | 'single-l' | 'strip' | 'triple-p' | 'triple-l'
export type TripleFormatId = 'strip' | 'triple-p' | 'triple-l'
export type LayoutId = 'single' | 'triple'
export type Rotation = 0 | 90 | 180 | 270
export type PhotoKind = 'jpg' | 'png' | 'heif'
export type FileChoice = 'jpg' | 'same'
export type OutputType = 'jpg' | 'png'
export type Look = 'original' | 'bright' | 'warm' | 'bw'
export type Leftover = 'repeat' | 'single' | 'skip'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** zoom 1 = the photo just fills its opening. panX / panY run from -1 to 1 across the spare area. */
export interface Crop {
  zoom: number
  panX: number
  panY: number
}

export interface Photo {
  id: string
  file: File
  name: string
  kind: PhotoKind
  takenAt: number
  /** Camera time from the photo itself. Null when only the file date was available. */
  exifTime: number | null
  fingerprint: string
  status: 'loading' | 'ready' | 'error'
  error?: string
  /** Upright size, before any rotation the operator adds. */
  width: number
  height: number
  rotation: Rotation
  thumbUrl?: string
}

export type BorderRef = { type: 'builtin'; design: string } | { type: 'custom'; id: string }

export interface DriveRecord {
  fileId: string
  name: string
  uploadedRev: number | null
}

export interface Design {
  id: string
  /** Position in the batch, from 1. Used for the file number. */
  number: number
  /** Identifies the same photos in the same format across "Generate Again". */
  planKey: string
  formatId: FormatId
  photoIds: string[]
  rotations: Rotation[]
  crops: Crop[]
  borderKey: string
  look: Look
  status: 'pending' | 'working' | 'done' | 'failed'
  error?: string
  excluded: boolean
  /** Goes up on every change, so late results and stale uploads can be recognised. */
  rev: number
  savedRev: number | null
  blob?: Blob
  blobType?: OutputType
  previewUrl?: string
  drive?: DriveRecord
}

export interface RenderJob {
  w: number
  h: number
  look: Look
  slots: { opening: Rect; rotation: Rotation; crop: Crop }[]
}
