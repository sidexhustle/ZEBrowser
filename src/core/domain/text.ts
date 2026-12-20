/** At most `max` UTF-16 units of `text` (the unit names are measured in), never half a character. */
export function shortenText(text: string, max: number): string {
  let result = ''
  for (const char of text) {
    if (result.length + char.length > max) break
    result += char
  }
  return result
}
