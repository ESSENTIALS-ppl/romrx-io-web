import config from '../data/readiness-sport-copy.json'

interface BasePrepBlock {
  title: string
  minutes: number
  steps: string[]
}

// Assemble only the blocks that apply. Approved copy lives in readiness-sport-copy.json.
export function buildBasePrep(
  a: { body_score: number; energy_score: number; focus_score: number },
  protocolExercises: readonly string[] = [],
): { blocks: BasePrepBlock[]; totalMinutes: number; title: string } {
  const c = config.prep
  const long = a.body_score <= 2
  const blocks: BasePrepBlock[] = []
  if (a.focus_score <= 2) blocks.push({ title: 'Breathing pause', minutes: 1, steps: [c.breathing] })
  const steps = [...(long ? c.long : c.standard)]
  steps[0] = long ? 'Walk or march in place at an easy, slow pace for 2 min.' : 'Walk or march in place at an easy pace for 30 sec.'
  if (protocolExercises.length > 0) {
    steps[1] = 'For ' + (long ? '3' : '2') + ' min, do moving exercises from My Protocol: ' + protocolExercises.slice(0, 2).join(', ') + '.' + (long ? ' Move slowly and gently.' : '')
  } else {
    steps[1] = 'Keep walking or marching in place at an easy pace for ' + (long ? '3' : '2') + ' min.'
  }
  steps[2] = 'Try the first movement in My Protocol slowly for ' + (long ? '1 min' : '30 sec') + ' before you continue.'
  const title = long ? 'Long gentle warm-up' : 'Standard warm-up'
  blocks.push({ title, minutes: long ? 6 : 3, steps })
  if (a.energy_score <= 2) blocks.push({ title: 'Easy Build', minutes: 2, steps: [c.energy] })
  return { blocks, totalMinutes: blocks.reduce((n, b) => n + b.minutes, 0), title }
}
