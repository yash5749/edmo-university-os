export type ClassNameInput = string | number | false | null | undefined;

/**
 * Compose optional class names for the local UI primitives.
 * Component styles are authored as semantic CSS classes, so no runtime
 * Tailwind class-merging dependency is required.
 */
export function cn(...values: ClassNameInput[]): string {
  return values
    .filter((value): value is string | number => value !== null && value !== undefined && value !== false && value !== '')
    .map(String)
    .join(' ');
}
