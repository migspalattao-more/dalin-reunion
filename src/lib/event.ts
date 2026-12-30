import { eventConfig } from '../../event.config'
import { isoDay, slug } from './naming'

/** Accepts 2027-06-12 or a written date such as June 12, 2027. */
function readDate(text: string): Date | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text)
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(text)
  return text && !Number.isNaN(d.getTime()) ? d : null
}
const day = readDate(eventConfig.date)

export const event = {
  ...eventConfig,
  isoDate: day ? isoDay(day) : '',
  dateText: day ? day.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : eventConfig.date,
  prefix: slug(eventConfig.title),
}

export const borderText = eventConfig.borderText

export const eventLine = [event.dateText, event.place].filter(Boolean).join('  ·  ')

/** Separates one event's Drive folder and numbering from another's. */
export const eventKey = slug([eventConfig.title, eventConfig.date].filter(Boolean).join(' '))
