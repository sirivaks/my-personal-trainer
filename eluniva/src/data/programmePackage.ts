import { MAX_PROGRAMME_IMPORT_BYTES, parseProgrammeImport, type ProgrammeImport } from '../domain/programmeImport';
import { SHEETS_PAYLOAD_MAX } from './sheetsPlanRehearsal';

type ProgrammePackageFile = Pick<File, 'name' | 'size' | 'arrayBuffer'>;
export type ProgrammePackage = Readonly<{ programme: ProgrammeImport; canonicalSource: string }>;
// The rehearsal writes one bounded journal event. Leave room for the event's
// versioned scope and metadata, independently of raw local parser capacity.
export const MAX_REHEARSAL_PACKAGE_BYTES = SHEETS_PAYLOAD_MAX - 1024;

/** Decode only the explicitly chosen file's inert JSON; no request or save occurs here. */
export async function readProgrammePackage(file: ProgrammePackageFile, maxBytes = MAX_PROGRAMME_IMPORT_BYTES): Promise<ProgrammePackage> {
  if (!/\.json$/i.test(file.name)) throw new Error('Choose a .json training programme.');
  const limit = Math.min(MAX_PROGRAMME_IMPORT_BYTES, maxBytes);
  if (!Number.isSafeInteger(limit) || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > limit) {
    throw new Error('This training programme file is empty or exceeds the size limit.');
  }
  let bytes: ArrayBuffer;
  try { bytes = await file.arrayBuffer(); }
  catch { throw new Error('This training programme file could not be read.'); }
  if (bytes.byteLength !== file.size) throw new Error('This training programme file changed while it was read.');
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { throw new Error('This training programme must be a UTF-8 JSON file.'); }
  const programme = parseProgrammeImport(text);
  const canonicalSource = JSON.stringify(programme);
  if (new TextEncoder().encode(canonicalSource).byteLength > limit) {
    throw new Error('This training programme is too large after validation.');
  }
  return { programme, canonicalSource };
}

export async function readSyntheticProgrammePackage(file: ProgrammePackageFile): Promise<ProgrammePackage> {
  const candidate = await readProgrammePackage(file, MAX_REHEARSAL_PACKAGE_BYTES);
  if (!candidate.programme.id.startsWith('fixture-')) throw new Error('Only fictional QA programmes with a fixture- identifier are accepted here.');
  return candidate;
}
