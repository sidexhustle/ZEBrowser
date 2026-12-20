import { Download } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { bridge } from '@/platform/bridge'

/** Downloads an image the user pasted the link of; nothing is stored until the form is saved. */
export async function downloadImage(link: string): Promise<string> {
  if (!bridge) throw new Error('Images from links are available in the desktop app.')
  return (await bridge.invoke('image:download', { url: link })).dataUrl
}

/**
 * A field for the link of an image: "Use" downloads it and hands it to `onImage`, which fits it
 * (an account picture, a bookmark icon). Problems are shown below the field.
 */
export function ImageLinkField({ onImage, onClose }: { onImage: (dataUrl: string) => Promise<void>; onClose: () => void }) {
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const use = async () => {
    if (!link.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await onImage(await downloadImage(link))
      onClose()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The image could not be used.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid w-full gap-1.5" data-testid="image-link-field">
      <div className="flex gap-2">
        <Input
          aria-label="Image link"
          placeholder="https://… (link of an image)"
          value={link}
          maxLength={4096}
          autoFocus
          aria-invalid={error !== null}
          onChange={(event) => setLink(event.target.value)}
          onKeyDown={(event) => {
            // Inside a form: Enter uses the image instead of saving the form.
            if (event.key === 'Enter') {
              event.preventDefault()
              void use()
            }
            if (event.key === 'Escape') {
              event.stopPropagation()
              onClose()
            }
          }}
        />
        <Button type="button" variant="outline" size="sm" disabled={busy || !link.trim()} onClick={() => void use()}>
          <Download /> {busy ? 'Downloading…' : 'Use'}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
      </div>
      {error && (
        <p className="text-label text-unread" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
