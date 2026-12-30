// The comment jobs that answer at once: one call each, for one comment or many.
import { ask, Failure, NAME, VERSION } from './common.ts';

const ANSWERS = ['addressed', 'partly', 'not_addressed', 'unsure'];
type Obj = Record<string, any>;
const text = () => ({ type: 'string' });
export const shape = (properties: Obj) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const rows = (items: object, more: Obj = {}) => ({ type: 'array', items, ...more });

/** The instructions, then what they are about. */
export const prompt = (given: Obj): string => given.instructions + '\n\n'
  + JSON.stringify({ pr: given.pr.url, comments: given.comments, request: given.request ?? undefined, style: given.style ?? undefined });

function commentsSchema(job: string, keys: string[]) {
  const fields: Obj = { key: { enum: keys }, text: text(), ...(job === 'check' ? { answer: { enum: ANSWERS } } : {}) };
  return shape({ results: rows(shape(fields), { minItems: keys.length, maxItems: keys.length }) });
}

/** One result for each comment asked about, as the agent wrote it. A missing or unknown key fails the whole job. */
function commentResults(job: string, raw: Obj, comments: Obj[]): Obj[] {
  const name = `${NAME} ${VERSION}, ${job}`;
  const asked: string[] = comments.map((c) => c.key);
  if (!Array.isArray(raw.results)) throw new Failure(`${name}: results is missing.`);
  const seen = new Map<string, Obj>();
  raw.results.forEach((result: Obj, n: number) => {
    const key = result?.key;
    if (!asked.includes(key) || seen.has(key)) throw new Failure(`${name}: results[${n}].key is missing, unknown or repeated.`);
    seen.set(key, result);
  });
  if (seen.size !== asked.length) throw new Failure(`${name}: results is missing a key that was asked for.`);
  return asked.map((key) => {
    const given = seen.get(key)!;
    const said = String(given.text ?? '').trim();
    return { key, text: said || null, ...(job === 'check' ? { answer: said ? given.answer : null } : {}), error: said ? null : `${NAME} gave no answer.` };
  });
}

export async function comments(job: string, given: Obj): Promise<Obj> {
  const result = await ask(prompt(given), { schema: commentsSchema(job, given.comments.map((c: Obj) => c.key)) });
  return { results: commentResults(job, result.structured_output, given.comments) };
}
