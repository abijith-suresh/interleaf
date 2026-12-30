/** The same embedded font and single-line limit apply to fields and added text. */
export function unsupportedCharacterMessage(value: string): string | undefined {
  const character = /[^\x20-\x7e]/u.exec(value)?.[0];
  if (!character) return;
  const problem = /[\p{C}\p{Z}\p{M}]/u.test(character)
    ? "Remove invisible characters and line breaks."
    : `“${character}” can’t be saved.`;
  return `${problem} Use one line of basic Latin text (A–Z, a–z, numbers and US keyboard symbols).`;
}
