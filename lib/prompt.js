const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export const ANY_SUBJECT = "Any history";

export const yearLabel = (y) => (y < 0 ? `${Math.abs(y)} BCE` : `${y}`);

/**
 * Builds the instruction sent to Claude for one date.
 * Lives on the server so the prompt (and the key that pays for it) stay private.
 *
 * `teacher` may carry `wide: true`, meaning a first attempt found nothing
 * inside the class's region and era, so those limits are dropped for a
 * second pass rather than showing the visitor a dead end.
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
    `Return ONLY a JSON object. Begin your reply with { and end it with }. ` +
    `No markdown, no code fences, no preamble, no explanation:\n` +
    `{"exact": <event or null>, "history": [<event>, ...]}\n\n` +
    `"exact" — a well-documented event that happened on ${full} itself, that exact day of that exact year. ` +
    `Return null if nothing well-documented happened, or if you are not confident. Never invent one.\n` +
    `"history" — up to 6 other well-documented events that happened on ${dayLabel} in years strictly before ${yearLabel(year)}. ` +
    `Most widely known first, spread across different centuries where you can. ` +
    `Never include an event dated after ${yearLabel(year)}, and do not repeat the exact event.\n` +
    `If "exact" is null, still fill "history" — that list is what the reader sees instead.\n\n` +
    item;

  if (!on) return `The date is ${full}.\n\n${shape}`;

  const anySubject = teacher.subject === ANY_SUBJECT;
  const course = anySubject ? "history" : teacher.subject;
  const place = teacher.region === "Anywhere" ? "any part of the world" : teacher.region;

  const limits = teacher.wide
    ? `\nWrite detail at a ${teacher.grade.toLowerCase()} reading level, and keep every event suitable for a ` +
      `${course} classroom. Draw from anywhere in the world and any period — a narrower search already came back empty.`
    : `\nEvery event you return — including "exact" — must also be dated between ${yearLabel(teacher.from)} and ` +
      `${yearLabel(teacher.to)}` +
      (teacher.region === "Anywhere" ? "" : `, set in ${place}`) +
      (anySubject ? "" : `, and genuinely relevant to a ${teacher.subject} course`) +
      `. Write detail at a ${teacher.grade.toLowerCase()} reading level. ` +
      `If fewer events fit than the limits above allow, return only the ones that truly do — ` +
      `an empty history array is better than a stretched one.`;

  return (
    `You are helping a ${teacher.grade.toLowerCase()} teacher find events for a ${course} class.\n` +
    `The date is ${full}.\n\n` +
    shape +
    limits
  );
}
