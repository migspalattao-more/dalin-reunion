import type { FormatId, Rect } from './types'

export interface Format {
  id: FormatId
  label: string
  short: string
  w: number
  h: number
  /** Photo openings used by the built-in borders and blank templates, in reading order. */
  openings: Rect[]
}

const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h })

/** All sizes are pixels at 300 DPI. */
export const FORMATS: Record<FormatId, Format> = {
  'single-p': {
    id: 'single-p', label: 'Single Photo, portrait 4×6 in', short: 'Portrait 4×6',
    w: 1200, h: 1800, openings: [r(80, 80, 1040, 1440)],
  },
  'single-l': {
    id: 'single-l', label: 'Single Photo, landscape 6×4 in', short: 'Landscape 6×4',
    w: 1800, h: 1200, openings: [r(110, 70, 1580, 930)],
  },
  strip: {
    id: 'strip', label: '3-Photo strip, 2×6 in', short: 'Strip 2×6',
    w: 600, h: 1800, openings: [r(45, 45, 510, 440), r(45, 507, 510, 440), r(45, 969, 510, 440)],
  },
  'triple-p': {
    id: 'triple-p', label: '3-Photo print, portrait 4×6 in', short: '3-Photo portrait',
    w: 1200, h: 1800, openings: [r(70, 70, 1060, 790), r(70, 884, 518, 636), r(612, 884, 518, 636)],
  },
  'triple-l': {
    id: 'triple-l', label: '3-Photo print, landscape 6×4 in', short: '3-Photo landscape',
    w: 1800, h: 1200, openings: [r(70, 70, 1050, 930), r(1144, 70, 586, 453), r(1144, 547, 586, 453)],
  },
}

export const FORMAT_IDS = Object.keys(FORMATS) as FormatId[]

export const isSingle = (id: FormatId) => id === 'single-p' || id === 'single-l'
