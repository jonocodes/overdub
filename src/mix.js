// How far back in the mix each take sits: the take you're playing is dry, older ghosts go through more tape echo.

/** Echo send for a voice `age` takes older than the live one (0 = live). */
export function echoSend(age) {
  if (age <= 0) return { wet: 0, time: 0.15, feedback: 0, lp: 6000 };
  return {
    wet: Math.min(0.36, 0.12 * age),
    time: Math.min(0.5, 0.12 + 0.09 * age),
    feedback: Math.min(0.45, 0.22 + 0.08 * age),
    lp: Math.max(900, 3400 / age),
  };
}
