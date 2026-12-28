// Display-only full joint names. Scoring and stored keys are unchanged.
export const FULL_JOINT_NAMES: Record<string, string> = {
  hip_er: 'Hip External Rotation',
  hip_ir: 'Hip Internal Rotation',
  hip_abd: 'Hip Abduction',
  hip_flex: 'Hip Flexion (Straight-Leg Raise)',
  shoulder_er: 'Shoulder External Rotation',
  shoulder_flex: 'Shoulder Flexion',
  ankle_df: 'Ankle Dorsiflexion',
  cervical_rot: 'Neck Rotation',
  cervical_lat: 'Neck Side Bend',
  cervical_flex: 'Neck Flexion',
  cervical_ext: 'Neck Extension',
  lumbar_flex: 'Lower Back Flexion',
  lumbar_ext: 'Lower Back Extension',
}

export function fullJointName(key: string, fallback: string): string {
  const side = key.match(/_(l|r)$/)
  const base = key.replace(/_(l|r)$/, '')
  const name = FULL_JOINT_NAMES[base]
  if (!name) return fallback
  return side ? name + (side[1] === 'l' ? ' (left)' : ' (right)') : name
}
