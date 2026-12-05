import type { IconComponent } from './create-icon'
import { SOLID_ICONS } from './icons.generated'

const BY_NAME: Record<string, IconComponent> = SOLID_ICONS

/**
 * The solid version of an icon, for the selected item in the sidebar, the
 * drawer and the phone tab bar. Icons without one come back unchanged.
 */
export function solidOf<T>(icon: T): T | IconComponent {
  const name = (icon as { displayName?: string } | null)?.displayName
  return (name && BY_NAME[name]) || icon
}
