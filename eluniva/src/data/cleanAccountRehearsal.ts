import { decodeSheets, SHEETS_HEADER, SHEETS_TAB, SHEETS_VERSION } from './sheetsCodec';

const ENVIRONMENT = 'synthetic-clean-account' as const;
const fixtureSubject = /^fixture_[a-z0-9_]{1,42}$/;
const denied = () => new Error('The fictional workspace could not be verified.');

type FixtureSession = Readonly<{ environment: typeof ENVIRONMENT }>;
type CleanWorkspace = Readonly<{
  profile: Readonly<{ environment: typeof ENVIRONMENT; state: 'empty' }>;
  workbook: Readonly<{
    environment: typeof ENVIRONMENT;
    schemaVersion: typeof SHEETS_VERSION;
    tab: typeof SHEETS_TAB;
    rows: readonly [typeof SHEETS_HEADER];
  }>;
}>;

/**
 * Detached ELU-27 fixture only. No identity provider, token, storage interface,
 * imported rows, or network code. A freshly created empty workbook deliberately
 * reuses the sheet codec rather than the sample data used by the local demo.
 */
export function createCleanAccountRehearsal() {
  const sessions = new WeakMap<FixtureSession, string>();
  const workspaces = new Map<string, CleanWorkspace>();

  function subject(session: FixtureSession): string {
    const owner = sessions.get(session);
    if (!owner || session.environment !== ENVIRONMENT) throw denied();
    return owner;
  }

  function connectFictionalOwner(owner: string): FixtureSession {
    if (typeof owner !== 'string' || !fixtureSubject.test(owner)) throw denied();
    const session = Object.freeze({ environment: ENVIRONMENT });
    sessions.set(session, owner);
    return session;
  }

  function createEmptyOnce(session: FixtureSession): CleanWorkspace {
    const owner = subject(session);
    const existing = workspaces.get(owner);
    if (existing) return existing;
    const header = Object.freeze([...SHEETS_HEADER] as const);
    const rows = Object.freeze([header] as const);
    const checked = decodeSheets(rows, owner);
    if (Object.values(checked.snapshot).some(value => !Array.isArray(value) || value.length !== 0)) throw denied();
    const workspace: CleanWorkspace = Object.freeze({
      profile: Object.freeze({ environment: ENVIRONMENT, state: 'empty' }),
      workbook: Object.freeze({ environment: ENVIRONMENT, schemaVersion: SHEETS_VERSION, tab: SHEETS_TAB, rows }),
    });
    workspaces.set(owner, workspace);
    return workspace;
  }

  function readEmpty(session: FixtureSession, workspace: CleanWorkspace) {
    const owner = subject(session);
    if (workspaces.get(owner) !== workspace || workspace.workbook.environment !== ENVIRONMENT ||
      workspace.profile.environment !== ENVIRONMENT || workspace.workbook.schemaVersion !== SHEETS_VERSION) throw denied();
    return decodeSheets(workspace.workbook.rows, owner).snapshot;
  }

  return { connectFictionalOwner, createEmptyOnce, readEmpty, disconnect: (session: FixtureSession) => sessions.delete(session) };
}
