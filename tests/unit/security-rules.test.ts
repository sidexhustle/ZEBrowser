import { describe, expect, it } from 'vitest'
import { MEDIA_PERMISSIONS, rememberedMediaDecision, requestedMediaKinds } from '@core/domain/media-permissions'
import { clampPopupBounds, popupFeatureBounds } from '@core/domain/popup-bounds'

describe('camera and microphone permissions', () => {
  const remembered = (answers: Record<string, boolean>) => (name: string) => answers[name]

  it('allows only when every requested device was allowed', () => {
    const audio = requestedMediaKinds(['audio'])
    expect(rememberedMediaDecision(audio, remembered({ [MEDIA_PERMISSIONS.audio]: true }))).toBe(true)
    // Allowing the microphone never allows the camera.
    expect(rememberedMediaDecision(['video'], remembered({ [MEDIA_PERMISSIONS.audio]: true }))).toBeUndefined()
    expect(rememberedMediaDecision(['audio', 'video'], remembered({ [MEDIA_PERMISSIONS.audio]: true }))).toBeUndefined()
  })

  it('denies when any requested device was denied, and treats unknown requests as both devices', () => {
    expect(
      rememberedMediaDecision(['audio', 'video'], remembered({ [MEDIA_PERMISSIONS.audio]: true, [MEDIA_PERMISSIONS.video]: false })),
    ).toBe(false)
    expect(requestedMediaKinds([])).toEqual(['audio', 'video'])
    expect(requestedMediaKinds(['video', 'audio'])).toEqual(['audio', 'video'])
  })
})

describe('popup windows', () => {
  const workArea = { x: 0, y: 0, width: 1920, height: 1040 }
  const parent = { x: 100, y: 100, width: 1200, height: 800 }

  it('reads size and position from window.open() features', () => {
    expect(popupFeatureBounds('width=500, height=600,left=10,top=20,frame=false')).toEqual({ width: 500, height: 600, left: 10, top: 20 })
    expect(popupFeatureBounds('innerWidth=300;screenX=5')).toEqual({ width: 300, left: 5 })
    expect(popupFeatureBounds('kiosk=true,alwaysOnTop=true')).toEqual({})
  })

  it('keeps popups on the work area with a usable size, centred on the app by default', () => {
    expect(clampPopupBounds({ width: 50_000, height: 50_000, left: -900, top: 9000 }, workArea, parent)).toEqual(workArea)
    expect(clampPopupBounds({ width: 1, height: 1 }, workArea, parent)).toEqual({ x: 580, y: 410, width: 240, height: 180 })
    expect(clampPopupBounds({}, workArea, parent)).toEqual({ x: 420, y: 160, width: 560, height: 680 })
  })
})
