/**
 * Camera and microphone are separate permissions: allowing the microphone must never allow the
 * camera. Remembered answers are stored per device kind.
 */
export type MediaKind = 'audio' | 'video'

export const MEDIA_PERMISSIONS: Record<MediaKind, string> = { audio: 'media:audio', video: 'media:video' }

/** Device kinds a request asks for; an unknown request counts as asking for both. */
export function requestedMediaKinds(mediaTypes: readonly string[]): MediaKind[] {
  const kinds = (['audio', 'video'] as const).filter((kind) => mediaTypes.includes(kind))
  return kinds.length > 0 ? kinds : ['audio', 'video']
}

/**
 * Answer from remembered decisions: allowed only if every requested kind was allowed, denied if
 * any was denied, otherwise undefined (ask the user).
 */
export function rememberedMediaDecision(
  kinds: readonly MediaKind[],
  remembered: (permission: string) => boolean | undefined,
): boolean | undefined {
  const answers = kinds.map((kind) => remembered(MEDIA_PERMISSIONS[kind]))
  if (answers.includes(false)) return false
  return answers.every((answer) => answer === true) ? true : undefined
}

/** Earlier versions remembered camera and microphone together; such answers are asked again. */
export const LEGACY_MEDIA_PERMISSION = 'media'
