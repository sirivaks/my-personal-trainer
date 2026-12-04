import type { Day } from '../domain/models'
import { parseProgrammeImport, projectProgrammeImport, type ProgrammeImport } from '../domain/programmeImport'

export type ImportedProgrammeActivation = Readonly<{
  schemaVersion: 1
  environment: 'synthetic-local' | 'synthetic-sheets-rehearsal' | 'live-synthetic-plans'
  accountId: string
  startDate: string
  programme: ProgrammeImport
}>

export const localImportedProgrammeKey = (id: string) => 'eluniva:synthetic:imported-programme:v1:' + id

function makeActivation(accountId: string, source: string, startDate: string): ImportedProgrammeActivation {
  const programme = parseProgrammeImport(source)
  projectProgrammeImport(programme, startDate)
  return { schemaVersion: 1, environment: 'synthetic-local', accountId, startDate, programme }
}

export function readImportedProgramme(raw: string, accountId: string) {
  if (raw.length > 130 * 1024) throw Error('Stored programme could not be verified')
  const value: unknown = JSON.parse(raw)
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Stored programme could not be verified')
  const stored = value as Record<string, unknown>
  if (Object.keys(stored).length !== 5 || stored.schemaVersion !== 1 || stored.environment !== 'synthetic-local' ||
    stored.accountId !== accountId || typeof stored.startDate !== 'string' || !Object.hasOwn(stored, 'programme')) {
    throw Error('Stored programme could not be verified')
  }
  const canonical = makeActivation(accountId, JSON.stringify(stored.programme), stored.startDate)
  if (JSON.stringify(canonical) !== raw) throw Error('Stored programme could not be verified')
  return canonical
}

/** This synchronous transaction is called only while holding the account's mutation lock. */
export function confirmImportedProgramme(storage: Pick<Storage, 'getItem' | 'setItem'>, accountId: string,
  source: string, startDate: string, occupied: () => ReadonlySet<string>) {
  const next = makeActivation(accountId, source, startDate)
  const canonical = JSON.stringify(next)
  const key = localImportedProgrammeKey(accountId)
  const prior = storage.getItem(key)
  if (prior !== null) {
    if (JSON.stringify(readImportedProgramme(prior, accountId)) === canonical) return
    throw Error('A different fictional programme is already active. It was not replaced.')
  }
  const used = occupied()
  if (projectProgrammeImport(next.programme, startDate).some(row => used.has(row.date)))
    throw Error('Some selected dates already have plans or records. Choose a different start date.')
  storage.setItem(key, canonical)
  if (storage.getItem(key) !== canonical) throw Error('Programme activation could not be verified. Reload and check before retrying.')
}

export function withImportedProgrammeDays(base: Day[], activation: ImportedProgrammeActivation | undefined): Day[] {
  if (!activation) return base
  const existing = new Set(base.map(row => row.date))
  const added = projectProgrammeImport(activation.programme, activation.startDate).filter(row => !existing.has(row.date))
    .map(row => ({ date: row.date, workout: row.template?.name ?? null, meal: null }))
  return [...base, ...added].sort((a, b) => a.date.localeCompare(b.date))
}
