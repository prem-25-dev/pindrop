/** eye and mouth styles a player can pick (free, like skribbl.io). Shared by the avatar and the server. */
export const EYE_STYLES = [
  { id: 'classic', label: 'Classic' },
  { id: 'sparkle', label: 'Sparkly' },
  { id: 'happy', label: 'Happy' },
  { id: 'wink', label: 'Wink' },
  { id: 'sleepy', label: 'Sleepy' },
  { id: 'dots', label: 'Dots' },
  { id: 'angry', label: 'Fierce' },
  { id: 'stars', label: 'Stars' },
  { id: 'hearts', label: 'Hearts' },
  { id: 'dizzy', label: 'Dizzy' },
] as const;
export const MOUTH_STYLES = [
  { id: 'smile', label: 'Smile' },
  { id: 'grin', label: 'Grin' },
  { id: 'tongue', label: 'Tongue' },
  { id: 'teeth', label: 'Teeth' },
  { id: 'o', label: 'Surprised' },
  { id: 'cat', label: 'Cat' },
  { id: 'smirk', label: 'Smirk' },
  { id: 'flat', label: 'Calm' },
  { id: 'fangs', label: 'Fangs' },
  { id: 'frown', label: 'Grumpy' },
] as const;
export type EyeStyle = (typeof EYE_STYLES)[number]['id'];
export type MouthStyle = (typeof MOUTH_STYLES)[number]['id'];
export const isEye = (v: unknown): v is EyeStyle => EYE_STYLES.some((e) => e.id === v);
export const isMouth = (v: unknown): v is MouthStyle => MOUTH_STYLES.some((m) => m.id === v);
