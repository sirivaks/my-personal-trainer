/** General adult synthetic fixture guidance, not cleared for a real-data pilot.
 * Durations/provenance describe the fixture, never prescribe actuals or count completion.
 */
export const COOLDOWN_SOURCES = {
  aha: 'https://www.heart.org/en/healthy-living/exercise-and-physical-activity/fitness-basics/warm-up-cool-down',
  nhs: 'https://www.nhs.uk/live-well/exercise/how-to-stretch-after-exercising/',
} as const
export type CooldownStep = {
  id: string; name: string; cue: string; optional: boolean; source: keyof typeof COOLDOWN_SOURCES
}
const calf:CooldownStep={
  id:'calf-supported-v1',name:'Supported calf stretch',optional:true,source:'nhs',
  cue:'Rest your hands on a wall. Step one foot back, leaving that leg straight and the heel down. Bend the front knee slightly until you feel a gentle stretch. Hold 15–20 seconds if comfortable, then switch sides.',
}
const hamstring:CooldownStep={
  id:'hamstring-lying-v1',name:'Lying hamstring stretch',optional:true,source:'nhs',
  cue:'Lie on your back with one foot planted and its knee bent. Raise the other leg and support it with both hands below the knee. Keep it straight as you ease it toward you, only as far as comfortable. Hold 15–20 seconds, then switch sides.',
}
export const lowerBodyCooldown:readonly CooldownStep[]=[
  {id:'strength-easy-walk-v1',name:'Walk at an easy pace',cue:'Gradually slow to an easy walk for about 5 minutes, if comfortable.',optional:false,source:'aha'},
  calf,hamstring,
]
export const walkCooldown:readonly CooldownStep[]=[
  {id:'walk-gradual-pace-v1',name:'Gradually ease your walking pace',cue:'Let the last 5 minutes of your walk be easy, if comfortable.',optional:false,source:'aha'},
  calf,
]
export const mobilityCooldown:readonly CooldownStep[]=[
  {id:'mobility-easy-walk-v1',name:'Ease out of movement',cue:'If you have been walking, gradually slow to a comfortable stroll.',optional:true,source:'aha'},
  calf,
]
