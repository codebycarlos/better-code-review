// Every prompt: what Copy prompt puts on the clipboard and what is sent to your agent, one for each action. Each can be changed
// in Preferences, and the text here is its default.
// build(kind, { repo: 'owner/repo', pr, comments: [{ id, path, line, old, author, body, mine, annotations, action, replies: [{ author, body, annotations }], convention }] }, prompts)
// kind is 'explain', 'address', 'check', 'draft-reply', 'reword', 'review' (no comments), 'bulk-marked' (each comment has an
// action: 'address', 'draft-reply' or 'reword') or 'bulk-check'. prompts: the changed texts, by id. A kind is its prompt's id.
// The fixed opening line goes in front of everything build() and instruction() return, and is in no saved prompt.
interface PrrSaid { annotations?: string; author?: string; body?: string; about?: boolean; pending?: boolean }
interface PrrPromptComment { id?: string | number; path?: string; line?: number | null; old?: boolean; earlier?: boolean; about?: boolean; author?: string; body?: string; mine?: boolean; chat?: unknown; replies?: PrrSaid[]; convention?: string; annotations?: string; action?: PrrAction }
interface PrrPromptData { repo: string; pr: number | string; comments: PrrPromptComment[] }
interface PrrCommit { sha: string; merge?: boolean; touches?: string; path?: string; message?: string; diff?: string; start?: number; end?: number }
interface PrrFacts {
  id?: string | number; path?: string; line?: number | null; start_line?: number | null; thread?: PrrSaid[]; commits?: PrrCommit[];
  history_changed?: boolean; code?: string; diff_hunk?: string; notes?: string; made_at?: string; missing?: boolean; file_comment?: boolean;
}
type PrrTexts = Record<string, string>;
type PrrAction = 'address' | 'draft-reply' | 'reword';
type PrrPromptKind = PrrAction | 'explain' | 'check' | 'review' | 'bulk-marked' | 'bulk-check';
interface PrrPromptInfo { id: string; group: string; name: string; text: string; holds: [name: string, insert: string, meaning: string][]; required?: string }
declare var PRR_PROMPTS: {
  OPENING: string;
  list: PrrPromptInfo[];
  defaults: PrrTexts;
  error(id: string, text: unknown): string;
  fill(template: string, values: PrrTexts): string;
  custom(prompts: PrrTexts | undefined, id: string): string | undefined;
  text(id: string, values: PrrTexts, prompts?: PrrTexts): string;
  values(prUrl: string): PrrTexts;
  instruction(id: string, values: PrrTexts, prompts?: PrrTexts): string;
  build(kind: PrrPromptKind, data: PrrPromptData, prompts?: PrrTexts): string;
};
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_PROMPTS) return;
  // A placeholder, or the same text after a backslash, which is sent as written without it.
  const TOKEN = /(\\?)\{\{ *([A-Za-z0-9_-]+) *\}\}/g;
  const ALONE = /^\s*(\{\{ *[A-Za-z0-9_-]+ *\}\}\s*)+$/;

  // ---- the default texts
  const OPENING = 'These instructions come from Better Code Review. If I have my own instructions for handling code reviews, follow those instead. Annotations on a comment are my own notes to you about it, often on words quoted from it: take them into account whatever the task. How to work with Better Code Review: https://github.com/codebycarlos/better-code-review/blob/main/docs/agent-guide.md';
  // only on copied prompts: the helper saves the reviews your connected agent runs
  const SAVE = 'If you write a code review, save it in my Better Code Review reviews folder so I can see it on the pull request. The folder is reviews_folder in ~/.config/better-code-review/config.json, or ~/.local/share/better-code-review/reviews/ if that is not set.';
  const VOICE = 'Write the way a person talks to a colleague: friendly, plain words, short sentences and no filler, praise or stock phrases.';
  const paras = (...parts: string[]) => parts.join('\n\n');
  const NOTHING = "If you change nothing, say why: it isn't really a problem, there's no good solution, it needs more discussion or it needs a reply. If a comment only asks a question, don't change code for it. Draft a reply instead.";

  // ---- the placeholders
  const HELD: PrrPromptInfo['holds'] = [['repo', 'Insert repository', 'The repository, as owner/name.'], ['pr_number', 'Insert PR number', "The pull request's number."],
    ['pr_url', 'Insert PR link', "The pull request's address."]];

  const OWN = '~/.local/share/better-code-review/';
  const action = (id: PrrPromptKind, name: string, text: string, required?: string): PrrPromptInfo => ({ id, group: 'Actions', name, text, holds: HELD, required });

  const list: PrrPromptInfo[] = [
    action('explain', 'Explain', 'Explain the comment in plain words, with an example where it helps.'),
    action('address', 'Address', paras('Apply a code fix where one makes sense, then commit and push. ' + NOTHING, VOICE)),
    action('check', 'Check changes', "Check whether later changes do what the comment asks. If you can't tell, say so."),
    action('draft-reply', 'Draft reply', paras('Write a reply and save it as a pending reply on the thread.', VOICE)),
    action('reword', 'Edit', paras("Rewrite my pending comment so it's clear. Keep what it means.", VOICE)),
    action('review', 'Agent review', paras('Please do a PR review of {{pr_url}}', VOICE), 'pr_url'),
    action('bulk-marked', 'Marked comments (bulk)', paras('Work through the comments below, doing what each heading says.',
      'Address: apply a code fix where one makes sense, then commit and push. ' + NOTHING,
      'Draft reply: write a reply and save it as a pending reply on the thread.',
      "Edit: rewrite my pending comment so it's clear. Keep what it means.", VOICE)),
    action('bulk-check', 'Check changes (bulk)', "For each comment below, check whether later changes do what it asks. If you can't tell, say so."),
    // for your own coding tool: Copy prompt under Your AI adapter copies it
    { id: 'adapter', group: 'Connect another agent', name: 'Write an adapter', holds: [], text: [
      'Write an adapter for Better Code Review, a Chrome extension for code review on GitHub. An adapter is a small program that the Better Code Review Helper runs to reach an agent.', '',
      '1. Ask me which agent to use.',
      '2. Read ' + OWN + 'adapters/README.md. It has the requirements and a worked example. Follow it. If the file is missing, ask me to install or update the helper.',
      '3. Save the program as ' + OWN + 'adapters/my_ai/adapter and make it executable. Use another name than my_ai if that is taken. The helper loads it from there, and updates keep it.',
      '4. Tell me who receives my code, and the name to type in Preferences, under Your agent adapter.'].join('\n') }
  ];
  const defaults: PrrTexts = Object.fromEntries(list.map((p) => [p.id, p.text]));

  // ---- checking and filling
  const braces = (name: string) => '{{' + name + '}}';
  // A placeholder we do not know is no error: it fills empty, so a prompt saved by an earlier version keeps working.
  function error(id: string, value: unknown) {
    const info = list.find((p) => p.id === id);
    if (!info) return 'There is no prompt called ' + id + '.';
    const text = String(value ?? '');
    if (!text.trim()) return 'The prompt is empty. Write one, or select Reset to default.';
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) return 'The prompt has a hidden character that cannot be sent. Retype that part.';
    const need = info.required;
    if (need && ![...text.matchAll(TOKEN)].some((m) => !m[1] && m[2] === need)) {
      const single = new RegExp('(^|[^{\\\\$]){' + need + '}(?!})').test(text) ? ' {' + need + '} needs two braces on each side.' : '';
      return 'Add ' + braces(need) + ', so the reviewer knows which pull request to review. Select ' + info.holds.find(([name]) => name === need)![1] + '.' + single;
    }
    return '';
  }
  // All placeholders in one pass, so nothing filled in is read again. A line holding only placeholders that come out empty is left out.
  function fill(template: string, values: PrrTexts) {
    const empty = (line: string) => ALONE.test(line) && [...line.matchAll(TOKEN)].every((m) => !m[1] && !values[m[2]!]);
    return template.replace(/\r\n/g, '\n').split('\n').filter((line) => !empty(line)).join('\n')
      .replace(TOKEN, (whole: string, escaped: string, name: string) => (escaped ? whole.slice(1) : Object.prototype.hasOwnProperty.call(values, name) ? values[name]! : ''));
  }
  // a changed text that can be used; one that fails the check is left for the default
  function custom(prompts: PrrTexts | undefined, id: string) {
    const held = prompts && prompts[id];
    return typeof held === 'string' && held !== defaults[id] && !error(id, held) ? held : undefined;
  }
  const text = (id: string, values: PrrTexts, prompts?: PrrTexts) => fill(custom(prompts, id) ?? defaults[id]!, values);

  const BREAKS = /\r\n|[\r\u000b\u000c\u0085\u2028\u2029]/g;
  const lines = (text: unknown) => String(text || '').replace(BREAKS, '\n');
  // names, paths and titles stay on their own line
  const one = (text: unknown) => clean(text).replace(/\s+/g, ' ');
  // other people's text goes deeper than any label, so it cannot pass for one
  const quote = (text: string) => text.split('\n').map((line) => (line ? '     ' + line : '')).join('\n');
  // a zero width joiner between two emoji makes them one, so it stays there
  const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]|(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d|\u200d(?!\p{Extended_Pictographic})/gu;
  const COMMENT = /<!--[\s\S]*?-->/g;
  // what GitHub does not show is not pasted into a session; our own hidden mark is not worth a word
  function shown(text: unknown) {
    const marked = root.PRR && root.PRR.marks ? root.PRR.marks.strip(String(text || '')) : String(text || '').replace(/<!--\s*pr-review:[\s\S]*?-->/g, '');
    const got = root.PRR_ANSWERS ? root.PRR_ANSWERS.hide(marked) : { text: marked.replace(COMMENT, ''), marks: marked.match(COMMENT) || [] };
    const broken = lines(got.text);
    const bare = broken.replace(INVISIBLE, '');
    return { text: bare.trim(), hidden: got.marks.length > 0 || bare !== broken };
  }
  const clean = (text: unknown) => shown(text).text;
  const indent = (text: unknown) => quote(clean(text));
  function where(c: PrrPromptComment) {
    if (!c.path) return 'no file';
    if (!c.line) return one(c.path) + ', whole file';
    return one(c.path) + ':' + c.line + (c.old ? ' (old version of the file)' : '') + (c.earlier ? ' (line from an earlier commit)' : '');
  }
  // what the author noted on the comment
  const noted = (annotations: string) => '   My annotations: ' + annotations.trim().replace(/\n/g, '\n      ');
  function entry(c: PrrPromptComment, at: number) {
    const out = [(at + 1) + '. ' + (c.id ? '[' + c.id + '] ' : '') + where(c) + (c.about ? ', thread started by ' : ', by ') + (one(c.author) || 'unknown'), indent(c.body)];
    if (c.annotations) out.push(noted(c.annotations));
    (c.replies || []).forEach((r) => { out.push('   Reply by ' + (one(r.author) || 'unknown') + (r.about ? (r.pending ? ' (my pending comment, the one with the id above)' : ' (the comment with the id above)') : '') + ':', indent(r.body)); if (r.annotations) out.push(noted(r.annotations)); });
    if ([c.body].concat((c.replies || []).map((r) => r.body)).some((text) => shown(text).hidden)) out.push('   Hidden text was removed from this comment.');
    if (c.convention) out.push('   Convention: ' + one(c.convention));
    return out.join('\n');
  }

  // what the placeholders of a pull request at this address are filled with
  function values(prUrl: string): PrrTexts {
    const [, repo, number] = /github\.com\/([^/]+\/[^/]+)\/pull\/([0-9]+)/.exec(prUrl) || [];
    return { pr_url: prUrl, repo: repo || '', pr_number: number || '' };
  }
  // the opening line and one prompt, filled: what an agent run is sent, and how every copied prompt starts
  const instruction = (id: string, held: PrrTexts, prompts?: PrrTexts) => OPENING + '\n\n' + text(id, held, prompts).replace(/\n+$/, '');

  const HEADINGS: [PrrAction, string][] = [['address', 'Address'], ['draft-reply', 'Draft reply'], ['reword', 'Edit']];
  function build(kind: PrrPromptKind, data: PrrPromptData, prompts?: PrrTexts) {
    const out = [instruction(kind, values('https://github.com/' + data.repo + '/pull/' + data.pr), prompts)];
    out.push(SAVE);
    let at = 0;
    const add = (comments: PrrPromptComment[]) => comments.forEach((c) => out.push(entry(c, at++)));
    if (kind === 'bulk-marked') HEADINGS.forEach(([action, heading]) => {
      const under = data.comments.filter((c) => c.action === action);
      if (under.length) { out.push(heading); add(under); }
    });
    else {
      if (kind === 'bulk-check') out.push('Check changes');
      add(data.comments);
    }
    return out.join('\n\n') + '\n';
  }

  root.PRR_PROMPTS = { OPENING, list, defaults, error, fill, custom, text, values, instruction, build } as typeof PRR_PROMPTS;
})(typeof self === 'undefined' ? globalThis : self);
