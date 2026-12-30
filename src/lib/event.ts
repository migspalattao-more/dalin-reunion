import { eventConfig } from '../../event.config'
import { slug } from './naming'

const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(eventConfig.date)
if (eventConfig.date && !m) console.warn('event.config.ts: date should look like 2027-06-12')

export const event = {
  ...eventConfig,
  isoDate: m ? eventConfig.date : '',
  dateText: m
    ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : eventConfig.date,
  prefix: slug(eventConfig.title),
}

export const eventLine = [event.dateText, event.place].filter(Boolean).join('  ·  ')

/** Separates one event's Drive folder and numbering from another's. */
export const eventKey = slug([eventConfig.title, eventConfig.date].filter(Boolean).join(' '))
