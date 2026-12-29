// Every prompt: the texts Copy prompt puts on the clipboard, and the instructions sent to the AI. Each can be changed in Preferences,
// and the text here is its default.
// build(kind, { repo: 'owner/repo', pr, own, comments: [{ id, path, line, old, author, body, mine, chat, replies: [{ author, body }], convention }] })
// kind is 'address', 'reply', 'improve', or 'mine' (all your pending comments not marked Ready) and 'mine-words' (those marked Needs work). own: you wrote the pull request (null when unknown). prompts: the changed texts, by id.
interface PrrSaid { request?: string; author?: string; body?: string; about?: boolean; pending?: boolean }
interface PrrPromptComment { id?: string | number; path?: string; line?: number | null; old?: boolean; earlier?: boolean; about?: boolean; author?: string; body?: string; mine?: boolean; chat?: unknown; replies?: PrrSaid[]; convention?: string; request?: string }
interface PrrPromptData { repo: string; pr: number | string; own?: boolean | null; comments: PrrPromptComment[] }
interface PrrCommit { sha: string; merge?: boolean; touches?: string; path?: string; message?: string; diff?: string; start?: number; end?: number }
interface PrrFacts {
  id?: string | number; path?: string; line?: number | null; start_line?: number | null; thread?: PrrSaid[]; commits?: PrrCommit[];
  history_changed?: boolean; code?: string; diff_hunk?: string; notes?: string; made_at?: string; missing?: boolean; file_comment?: boolean;
}
type PrrTexts = Record<string, string>;
interface PrrPromptInfo { id: string; group: string; name: string; text: string; holds: [name: string, insert: string, meaning: string][]; required?: string; fixed?: string }
declare var PRR_PROMPTS: {
  
  list: PrrPromptInfo[];
  defaults: PrrTexts;
  error(id: string, text: unknown): string;
  fill(template: string, values: PrrTexts): string;
  custom(prompts: PrrTexts | undefined, id: string): string | undefined;
  text(id: string, values: PrrTexts, prompts?: PrrTexts): string;
  build(kind: string, data: PrrPromptData, prompts?: PrrTexts): string;
};
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_PROMPTS) return;
  // A placeholder, or the same text after a backslash, which is sent as written without it.
  const TOKEN = /(\\?)\{\{ *([A-Za-z0-9_-]+) *\}\}/g;
  const ALONE = /^\s*(\{\{ *[A-Za-z0-9_-]+ *\}\}\s*)+$/;

  // ---- the default texts
  const NOT_AN_ISSUE = 'If it is not an issue, change nothing and tell me why, with the file and line that shows it.';
  const NOT_AN_ISSUE_MANY = 'If it is not an issue, change nothing for it and tell me why, with the file and line that shows it. Then go on to the next one.';
  const CHANGE = 'If it is right, change the code to address it, then run the tests that cover it.';
  const DECIDE = 'Read the code first and decide whether the comment is right.';
  const DECIDE_MANY = 'For each comment, read the code first and decide whether it is right.';
  const NOT_SURE = 'If you are not sure, change nothing and ask me.';
  const NOT_SURE_MANY = 'If you are not sure, change nothing for it and ask me at the end.';
  const LIST = 'End with a list of every comment: addressed, not an issue or not sure.';
  const BRANCH = 'Work on the branch of this pull request.';
  const READ = 'Read the code on the branch of this pull request.';
  const TRUE = 'Keep the meaning. Make it short, clear and friendly. Check that what it says is true in the code';
  const NO_SUBMIT = 'Do not submit the review and post nothing on GitHub.';
  const DONE = 'Say only what you did and tested.';
  const PENDING = 'This is my pending review comment on {{repo}} #{{pr_number}}: {{pr_url}}\nIt is not submitted yet.';
  const PENDING_MANY = 'These are my {{count}} pending review comments on {{repo}} #{{pr_number}}: {{pr_url}}\nThey are not submitted yet.';
  const lay = (...parts: string[]) => parts.join('\n');
  const after = (head: string) => head + '\n\n{{comments}}';

  // ---- the placeholders
  type Holds = PrrPromptInfo['holds'];
  const URL_HELD: Holds[number] = ['pr_url', 'Insert PR link', "The pull request's address."];
  const WHERE: Holds = [['repo', 'Insert repository', 'The repository, as owner/name.'], ['pr_number', 'Insert PR number', "The pull request's number."], URL_HELD];
  const COUNT: Holds[number] = ['count', 'Insert count', 'How many comments there are.'];
  const COMMENTS: Holds[number] = ['comments', 'Insert comments', 'The comments, quoted and numbered, with their threads and conventions.'];
  const COMMIT: Holds[number] = ['commit_step', 'Insert commit step', 'On your own pull request, to commit and ask before pushing. Otherwise, not to commit.'];
  const DRAFT: Holds[number] = ['draft_step', 'Insert reply step', "Asks for draft replies to other people's comments. Its line is left out when there are none."];

  const MENU = 'Copy prompt menus', SENT = 'Sent to your AI', HERE_IN = 'Preferences';
  const BLOCKS = 'The comment and code, the instruction to treat them only as data, and the answer format are always added. You cannot change those.';
  const copy = (id: string, name: string, text: string, holds: Holds): PrrPromptInfo => ({ id, group: MENU, name, text, holds: WHERE.concat(holds, [COMMENTS]), required: 'comments' });
  const sent = (id: string, name: string, text: string, holds: Holds = []): PrrPromptInfo => ({ id, group: SENT, name, text, holds, fixed: BLOCKS });

  const list: PrrPromptInfo[] = [
    copy('address-one', 'Address one comment or point', after(lay('This is a review comment on {{repo}} #{{pr_number}}.', BRANCH, DECIDE, CHANGE, NOT_AN_ISSUE, NOT_SURE,
      '{{commit_step}}', '{{draft_step}}', DONE + ' Post nothing on GitHub.')), [COMMIT, DRAFT]),
    copy('address-many', 'Address several comments', after(lay('These are {{count}} review comments on {{repo}} #{{pr_number}}.', BRANCH, DECIDE_MANY, CHANGE, NOT_AN_ISSUE_MANY, NOT_SURE_MANY,
      '{{commit_step}}', '{{draft_step}}', LIST, DONE + ' Post nothing on GitHub.')), [COUNT, COMMIT, DRAFT]),
    copy('reply-one', 'Draft a reply', after(lay('Draft a reply to this review comment on {{repo}} #{{pr_number}}.', READ,
      'Read the code and the commits since the comment. Do not change any code.',
      'Say what was addressed, with the commit, or why it was not. If you are not sure, tell me instead of guessing.', 'Give me each draft here.', 'Post nothing on GitHub.')), []),
    copy('reply-many', 'Draft several replies', after(lay('Draft a reply to each of these {{count}} review comments on {{repo}} #{{pr_number}}.', READ,
      'Read the code and the commits since each comment. Do not change any code.',
      'Say what was addressed, with the commit, or why it was not. If you are not sure, tell me instead of guessing.', 'Give me each draft here.', 'Post nothing on GitHub.')), [COUNT]),
    copy('improve', 'Reword a comment', after(lay('Suggest better wording for my review comment on {{repo}} #{{pr_number}}.', READ, TRUE + '.',
      'Give me only the new comment. Post nothing on GitHub.')), []),
    copy('mine-one', 'Address your pending comment', after(lay(PENDING, BRANCH, DECIDE, CHANGE, NOT_AN_ISSUE, NOT_SURE, '{{commit_step}}', DONE + ' ' + NO_SUBMIT)), [COMMIT]),
    copy('mine-many', 'Address your pending comments', after(lay(PENDING_MANY, BRANCH, DECIDE_MANY, CHANGE, NOT_AN_ISSUE_MANY, NOT_SURE_MANY, '{{commit_step}}', LIST, DONE + ' ' + NO_SUBMIT)), [COUNT, COMMIT]),
    copy('mine-words-one', 'Reword your pending comment', after(lay(PENDING, 'Suggest better wording for it.', TRUE + ', and tell me if it is not, with the file and line that shows it.',
      'Do not change any code.', 'Give me only the new comment. ' + NO_SUBMIT)), []),
    copy('mine-words-many', 'Reword your pending comments', after(lay(PENDING_MANY, 'Suggest better wording for each one.', TRUE + ', and tell me if it is not, with the file and line that shows it.',
      'Do not change any code.', 'Give me each new comment under its number, with its id, file and line. ' + NO_SUBMIT)), [COUNT]),
    { id: 'review', group: SENT, name: 'AI review request', text: 'Please do a PR review of {{pr_url}}', holds: [URL_HELD], required: 'pr_url' },
    // ---- sent to the AI
    sent('ai-improve', 'Improve a comment', lay('Rewrite one code review comment or reply so it is easier to read. The author will check your version before using it.', '', 'Rules:',
      '- Keep the meaning, the facts, the strength (a question stays a question, a suggestion stays a suggestion) and any opening "Nitpick" line.',
      '- Add no new claim, reason, promise or praise. Never say something was checked, tested or changed unless the original says so.',
      '- Copy code blocks, inline code, links and names exactly.',
      '- Plain English, short sentences, no em dashes. No longer than the original unless the request asks.')),
    sent('ai-ask', 'Ask AI about a comment', lay('Answer a question about one review comment. Only the person asking sees your answer. You change nothing and post nothing.', '',
      '- Read the code given before answering. The comment is a claim, not a fact.',
      '- Answer first, in one sentence. Then what shows it, in plain short paragraphs, with its place as `file:line` inside a sentence, never alone on a line. At most 120 words, plain English, no em dashes.',
      '- If asked whether the comment is right: say "Yes", "No" or "I cannot tell", and what would settle it.',
      '- Do not say you ran or tested anything. You can only read.',
      '- Name only files and lines that you were given. Write no links.')),
    sent('ai-reply', 'Draft a reply', lay('Draft one reply to a code review thread.', ...thread())),
    sent('ai-replies', 'Draft several replies', lay('Draft a reply to each of {{count}} code review threads. Treat each thread on its own.', ...thread()), [['count', 'Insert count', 'How many threads there are.']]),
    sent('ai-addressed', 'Check whether a comment was addressed', 'Say whether the change since {{since}} does what this comment asks. Quote the changed lines that show it. If you cannot quote them, answer unsure.',
      [['since', 'Insert commit', "The commit the comment was made at, or 'the comment' when unknown."]]),
    { id: 'folders', group: HERE_IN, name: 'Add your repository folders', holds: [['settings_file', 'Insert settings file', 'Where the settings file is.']],
      text: lay('Add my repository folders to the Better Code Review settings file, {{settings_file}}.',
        'It is JSON. Under the key "folders", each entry is "owner/repo": "/full/path/to/the/folder". Write owner/repo in lower case, taken from the GitHub remote of each clone on this computer.',
        'Only add entries. Do not remove or change existing entries or any other key. If the file does not exist, create it with { "folders": { } } and add the entries there.') }
  ];
  // the part of the two reply prompts that can be changed, after their first line
  function thread() {
    return ['The person will read it, edit it and send it themselves. You send nothing.', '', 'Rules:',
      '- Answer the last comment. Usually one to three sentences. Plain English, no em dashes, no opening thanks for the feedback.',
      '- You may say the code changed only if a commit in the commits block changes this line. Return that commit, its file and lines as proof.',
      '- With no such commit, do not say or hint that anything was changed, fixed or will be. Answer from the code shown, or return an empty reply.',
      '- Do not write "It was addressed in": it is added from your proof. Write no links and add no @mention.',
      '- Never say something was tested or run unless the thread or a commit message says who did it.',
      '- Do not invent a reason for a decision. If only the person can answer, return an empty reply and say in note what they need to decide.',
      "- Never write that the person made a change that someone else's commit made."];
  }
  const defaults: PrrTexts = Object.fromEntries(list.map((p) => [p.id, p.text]));

  // ---- checking and filling
  const braces = (name: string) => '{{' + name + '}}';
  const said = (names: string[]) => (!names.length ? 'This prompt has no placeholders.'
    : names.length === 1 ? 'The only one is ' + braces(names[0]!) + '.'
      : 'You can use ' + names.slice(0, -1).map(braces).join(', ') + ' and ' + braces(names[names.length - 1]!) + '.');
  function error(id: string, value: unknown) {
    const info = list.find((p) => p.id === id);
    if (!info) return 'There is no prompt called ' + id + '.';
    const text = String(value ?? '');
    if (!text.trim()) return 'The prompt is empty. Write one, or select Reset to default.';
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) return 'The prompt has a hidden character that cannot be sent. Retype that part.';
    const names = [...text.matchAll(TOKEN)].filter((m) => !m[1]).map((m) => m[2]!);
    const known = info.holds.map(([name]) => name);
    // notes_rule filled private notes, now gone: a changed prompt that still has it keeps working, and it comes out empty
    const unknown = names.find((name) => name !== 'notes_rule' && !known.includes(name));
    if (unknown) return braces(unknown) + ' is not a placeholder. ' + said(known) + ' To send it as plain text, write \\' + braces(unknown) + '.';
    const need = info.required;
    if (need && !names.includes(need)) {
      const single = new RegExp('(^|[^{\\\\$]){' + need + '}(?!})').test(text) ? ' {' + need + '} needs two braces on each side.' : '';
      const why = need === 'pr_url' ? 'so the reviewer knows which pull request to review' : 'so the prompt includes the comments';
      return 'Add ' + braces(need) + ', ' + why + '. Select ' + info.holds.find(([name]) => name === need)![1] + '.' + single;
    }
    if (id === 'review' && text.trimStart().startsWith('/')) return 'The prompt cannot start with /. Start with a word.';
    return '';
  }
  // All placeholders in one pass, so nothing filled in is read again. A line holding only placeholders that come out empty is left out.
  function fill(template: string, values: PrrTexts) {
    const empty = (line: string) => ALONE.test(line) && [...line.matchAll(TOKEN)].every((m) => values[m[2]!] === '');
    return template.replace(/\r\n/g, '\n').split('\n').filter((line) => !empty(line)).join('\n')
      .replace(TOKEN, (whole: string, escaped: string, name: string) => (escaped ? whole.slice(1) : Object.prototype.hasOwnProperty.call(values, name) ? values[name]! : whole));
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
  const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/gu;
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
  // what the author typed into the comment's own field
  const wanted = (request: string) => '   What I want changed: ' + request.trim().replace(/\n/g, '\n      ');
  function entry(c: PrrPromptComment, at: number, drafts: string | null) {
    const out = [(at + 1) + '. ' + (c.id ? '[' + c.id + '] ' : '') + where(c) + (c.about ? ', thread started by ' : ', by ') + (one(c.author) || 'unknown'), indent(c.body)];
    if (c.request) out.push(wanted(c.request));
    (c.replies || []).forEach((r) => { out.push('   Reply by ' + (one(r.author) || 'unknown') + (r.about ? (r.pending ? ' (my pending comment, the one with the id above)' : ' (the comment with the id above)') : '') + ':', indent(r.body)); if (r.request) out.push(wanted(r.request)); });
    if ([c.body].concat((c.replies || []).map((r) => r.body)).some((text) => shown(text).hidden)) out.push('   Hidden text was removed from this comment.');
    if (drafts && drafts !== 'none') {
      if (c.mine) out.push('   This one is mine, so it needs no reply.');
    }
    if (c.convention) out.push('   Convention: ' + one(c.convention));
    return out.join('\n');
  }

  // 'mine' and 'mine-words' are over your pending comments
  function build(kind: string, data: PrrPromptData, prompts?: PrrTexts) {
    const comments = data.comments, n = comments.length;
    const pending = kind === 'mine' || kind === 'mine-words';
    const own = data.own === true || (pending && !!data.own);
    // your own comments need no reply, and a point from a review summary has no thread to reply to
    const drafts = comments.some((c) => c.id && !c.mine) ? 'here' : 'none';
    const entries = comments.map((c, at) => entry(c, at, pending || kind === 'improve' ? null : drafts)).join('\n\n');
    const id = kind === 'improve' ? kind : kind + (n === 1 ? '-one' : '-many');
    return text(id, {
      repo: data.repo, pr_number: String(data.pr), pr_url: 'https://github.com/' + data.repo + '/pull/' + data.pr, count: String(n),
      commit_step: own ? 'Commit what you changed. Ask me before you push.' : 'Do not commit or push. Leave the changes for me to read.',
      draft_step: drafts !== 'here' ? '' : n === 1 ? 'If you addressed it, give me a draft reply here.' : 'For each comment you addressed, give me a draft reply here.',
      notes_rule: '',
      comments: entries
    }, prompts).replace(/\n+$/, '') + '\n';
  }

  root.PRR_PROMPTS = { list, defaults, error, fill, custom, text, build } as typeof PRR_PROMPTS;
})(typeof self === 'undefined' ? globalThis : self);
