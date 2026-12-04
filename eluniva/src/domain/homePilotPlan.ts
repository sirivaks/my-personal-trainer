import { MEAL_SLOTS, type MealSlot } from './models';
import { resolveMealRotationDay, type MealRotationPlan } from './mealRotation';
import { projectProgrammeImport, type ProgrammeImport } from './programmeImport';

type BoundProgramme = Readonly<{
  accountId: string;
  environment: string;
  startDate: string;
  programme: ProgrammeImport;
}>;

const slotLabels: Record<MealSlot, string> = { breakfast:'Breakfast', lunch:'Lunch', dinner:'Dinner', snack:'Snack' };

/** The rehearsal shows only data already verified for the connected account; no sample-plan fallback. */
export function describePilotDay(date: string, accountId: string, imported?: BoundProgramme, nutrition?: MealRotationPlan) {
  const training = (imported?.environment === 'synthetic-sheets-rehearsal' || imported?.environment === 'live-synthetic-plans') && imported.accountId === accountId
    ? projectProgrammeImport(imported.programme, imported.startDate).find(row => row.date === date)
    : undefined;
  const planned = nutrition ? resolveMealRotationDay(nutrition.rotation, date, nutrition.swaps) : undefined;
  const meals = planned ? MEAL_SLOTS.flatMap(slot => {
    const recipe = planned.meals[slot];
    return recipe ? [{slot,label:slotLabels[slot],name:recipe.name,portion:recipe.portion}] : [];
  }) : [];
  return {
    workoutName: training?.template?.name,
    trainingLabel: training?.template?.name ?? (training?.kind === 'rest' || training?.kind === 'recovery'
      ? 'Rest and recovery' : training?.kind === 'recreation' ? 'Recreation' : undefined),
    menuLabel: planned?.menu?.name ?? (planned?.day.kind === 'flexible' ? 'Flexible meal day' : undefined),
    meals,
    targets: nutrition?.targets,
  };
}
