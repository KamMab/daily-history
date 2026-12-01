const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const yearLabel = (y) => (y < 0 ? `${Math.abs(y)} BCE` : `${y}`);

/**
 * Builds the instruction sent to Claude for one date.
 * Lives on the server so the prompt (and the key that pays for it) stay private.
 */
export function buildPrompt(month, day, year, teacher) {
  const full = `${MONTHS[month]} ${day}, ${yearLabel(year)}`;
  const dayLabel = `${MONTHS[month]} ${day}`;
  const on = Boolean(teacher);

  const item =
    `Every event object: {"year": number, "headline": string, "detail": string, "tag": string` +
    (on ? `, "prompt": string` : "") +
    `}\n` +
    `- year: negative for BCE\n` +
    `- headline: under 80 characters, plain and factual\n` +
    `- detail: one or two sentences, under 240 characters\n` +
    `- tag: one of world, science, culture, sport, crime, space\n` +
    (on ? `- prompt: one discussion question for ${teacher.grade.toLowerCase()} students, under 120 characters\n` : "");

  const shape =
    `Return ONLY a JSON object. No markdown, no code fences, no preamble:\n` +
    `{"exact": <event or null>, "history": [<event>, ...]}\n\n` +
    `"exact" — a well-documented event that happened on ${full} itself, that exact day of that exact year. ` +
    `Return null if nothing well-documented happened, or if you are not confident. Never invent one.\n` +
    `"history" — up to 6 other well-documented events that happened on ${dayLabel} in years strictly before ${yearLabel(year)}. ` +
    `Most widely known first, spread across different centuries where you can. ` +
    `Never include an event dated after ${yearLabel(year)}, and do not repeat the exact event.\n\n` +
    item;

  if (!on) return `The date is ${full}.\n\n${shape}`;

  const place = teacher.region === "Anywhere" ? "any part of the world" : teacher.region;
  return (
    `You are helping a ${teacher.grade.toLowerCase()} teacher find events for a ${teacher.subject} class.\n` +
    `The date is ${full}.\n\n` +
    shape +
    `\nEvery event you return — including "exact" — must also be dated between ${yearLabel(teacher.from)} and ` +
    `${yearLabel(teacher.to)}, set in ${place}, and genuinely relevant to a ${teacher.subject} course. ` +
    `Write detail at a ${teacher.grade.toLowerCase()} reading level. ` +
    `If fewer events fit than the limits above allow, return only the ones that truly do — ` +
    `an empty history array is better than a stretched one.`
  );
}
