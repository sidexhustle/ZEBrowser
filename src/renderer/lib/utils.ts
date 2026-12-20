import { createCn } from 'cn/config'

/**
 * Class-name merger that knows the project's typography tokens (text-caption … text-heading)
 * are font sizes, not colours — otherwise `cn('text-label text-fg')` would drop text-label.
 * Note: `shadcn add` generates `import { cn } from '@/lib/utils'`; switch new components to this module.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [{ text: ['caption', 'label', 'ui', 'title', 'heading'] }],
    },
  },
})
