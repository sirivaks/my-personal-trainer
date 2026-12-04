import type { ImportedProgrammeStep, ProjectedProgrammeDay } from '../../domain/programmeImport';

export function importedGuidance(day: ProjectedProgrammeDay | undefined) {
  if (!day?.template || !['session', 'recovery'].includes(day.kind)) return null;
  const { steps } = day.template;
  const main = steps.filter(step => step.phase === 'training' || step.phase === 'cardio');
  if (!main.length) return null;
  return {
    occurrenceId: day.occurrenceId,
    warmup: steps.filter(step => step.phase === 'warmup' || step.phase === 'activation'),
    main,
    cooldown: steps.filter(step => step.phase === 'cooldown' || step.phase === 'stretching'),
    movements: main.map(step => ({ id: step.id, name: step.name, target: '', cue: '' })),
  };
}

export function describePrescription(step: ImportedProgrammeStep) {
  return [
    step.durationMinutes + ' min planned',
    step.sets === undefined ? null : step.sets + ' sets',
    step.reps === undefined ? null : step.reps + ' reps',
    step.loadKg == null ? null : step.loadKg + ' kg planned',
    step.restSeconds === undefined ? null : step.restSeconds + ' s rest',
  ].filter(Boolean).join(' · ');
}
