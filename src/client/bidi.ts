/**
 * Arabic UI is right-to-left, but mathematical expressions must read left-to-right.
 * Unisolated ASCII numbers and neutral operators (÷, ×, −, /, :, =) get reordered by
 * the bidi algorithm, e.g. `36 ÷ 6` visually becomes `6 ÷ 36` and `3/4` becomes `4/3`.
 *
 * `isolateMath` wraps each math run in Unicode LTR isolate characters (LRI…PDI) so it
 * always renders exactly as written, even inside an RTL paragraph.
 */
const MATH_RUN = /[0-9xX(−+\-][0-9xX+\-−×÷=<>≤≥○/:().,،%°²³\s]*[0-9xX)%°²³]/g;
const HAS_OPERATOR = /[+\-−×÷=<>≤≥○/:,،]/;
const HAS_DIGIT = /[0-9]/;
const COMPARISON_SYMBOL = /^[<>=≤≥]$/;

export function isolateMath(text: string): string {
  if (!text) return text;
  // A lone neutral comparison symbol can be mirrored in an RTL paragraph.
  if (COMPARISON_SYMBOL.test(text.trim())) return `\u2066${text.trim()}\u2069`;
  return text.replace(MATH_RUN, (match) => {
    const trimmed = match.trim();
    if (!HAS_OPERATOR.test(trimmed) || !HAS_DIGIT.test(trimmed)) return match;
    const start = match.indexOf(trimmed);
    const before = match.slice(0, start);
    const after = match.slice(start + trimmed.length);
    return `${before}\u2066${trimmed}\u2069${after}`;
  });
}
