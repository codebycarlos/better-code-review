// Every prompt: the texts Copy prompt puts on the clipboard, and the instructions sent to the AI. Each can be changed in Preferences,
// and the text here is its default.
// build(kind, { repo: 'owner/repo', pr, own, comments: [{ id, path, line, old, author, body, mine, chat, replies: [{ author, body }], convention }] })
// kind is 'address', 'reply', 'ask' (one comment), 'improve', or 'mine' (all your pending comments not marked Ready) and 'mine-words' (those marked Needs rewording). own: you wrote the pull request (null when unknown). prompts: the changed texts, by id.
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

  const MENU = 'Copy prompt menus', SENT = 'Sent to your AI';
  const OWN = '~/.local/share/better-code-review/';
  const BLOCKS = 'The comments and the code are always added. You cannot change those.';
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
    copy('ask-one', 'Ask about a comment or point', after(lay('I have questions about this review comment on {{repo}} #{{pr_number}}.', READ,
      'Tell me briefly what it means and whether it is right, with the file and line that shows it.',
      'Then wait for my questions and carry on the conversation here.',
      'Do not change any code unless I ask. Post nothing on GitHub.')), []),
    copy('improve', 'Reword a comment', after(lay('Suggest better wording for my review comment on {{repo}} #{{pr_number}}.', READ, TRUE + '.',
      'Give me only the new comment. Post nothing on GitHub.')), []),
    copy('mine-one', 'Address your pending comment', after(lay(PENDING, BRANCH, DECIDE, CHANGE, NOT_AN_ISSUE, NOT_SURE, '{{commit_step}}', DONE + ' ' + NO_SUBMIT)), [COMMIT]),
    copy('mine-many', 'Address your pending comments', after(lay(PENDING_MANY, BRANCH, DECIDE_MANY, CHANGE, NOT_AN_ISSUE_MANY, NOT_SURE_MANY, '{{commit_step}}', LIST, DONE + ' ' + NO_SUBMIT)), [COUNT, COMMIT]),
    copy('mine-words-one', 'Reword your pending comment', after(lay(PENDING, 'Suggest better wording for it.', TRUE + ', and tell me if it is not, with the file and line that shows it.',
      'Do not change any code.', 'Give me only the new comment. ' + NO_SUBMIT)), []),
    copy('mine-words-many', 'Reword your pending comments', after(lay(PENDING_MANY, 'Suggest better wording for each one.', TRUE + ', and tell me if it is not, with the file and line that shows it.',
      'Do not change any code.', 'Give me each new comment under its number, with its id, file and line. ' + NO_SUBMIT)), [COUNT]),
    { id: 'review', group: SENT, name: 'AI review request', text: lay('Please do a PR review of {{pr_url}}', '',
      'Return each finding with its file and line, and a short summary. Do not post or submit anything on GitHub: your findings are added to my pending review for me.'),
      holds: [URL_HELD], required: 'pr_url' },
    { id: 'review-since', group: SENT, name: 'AI review of new commits', text: lay('{{review_request}}', '', 'Review only the commits after {{since}}.'),
      holds: [['review_request', 'Insert review request', 'Your AI review request, filled in.'], URL_HELD, ['since', 'Insert commit', 'The last commit already reviewed.']], required: 'since' },
    // ---- sent to the AI
    { id: 'ai-voice', group: SENT, name: 'Make it sound human', holds: [], fixed: 'Added to Improve with AI and Draft reply.',
      text: 'Write the way a person talks to a colleague: plain words, short sentences and no filler, praise or stock phrases.' },
    sent('ai-improve', 'Improve a comment', lay('Rewrite the last message of each code review comment so it is short, clear and friendly.', '',
      '- Keep the meaning, how strongly it is said and any opening "Nitpick".',
      '- Copy code, names and links exactly. Add no links, mentions, images or HTML.',
      '- Plain English, short sentences, no em dashes.',
      '- Follow `request` and `style` when they are given.')),
    sent('ai-reply', 'Draft a reply', lay('Draft a reply to the last message in this code review thread, written as me.', ...thread())),
    sent('ai-replies', 'Draft several replies', lay('Draft a reply to the last message in each of these {{count}} code review threads, written as me. Treat each thread on its own.', ...thread()), [['count', 'Insert count', 'How many threads there are.']]),
    sent('ai-addressed', 'Check whether a comment was addressed', lay('Check whether the change since {{since}} does what this comment asks.', '',
      'Judge by the code, not by what a reply says. Give the reason in one short sentence, without links. If you cannot tell, or the change may be in a commit you were not shown, answer unsure.'),
      [['since', 'Insert commit', "The commit the comment was made at, or 'the comment' when unknown."]]),
    // for your own AI coding tool: Copy prompt under Your AI adapter copies it
    { id: 'adapter', group: 'Connect another AI', name: 'Write an adapter', holds: [], text: lay(
      'Write an adapter for Better Code Review, a Chrome extension for code review on GitHub. An adapter is a small program that the Better Code Review Helper runs to reach an AI.', '',
      '1. Ask me which AI to use.',
      '2. Read ' + OWN + 'adapters/README.md. It has the requirements and a worked example. Follow it. If the file is missing, ask me to install or update the helper.',
      '3. Save the program as ' + OWN + 'adapters/my_ai/adapter and make it executable. Use another name than my_ai if that is taken. The helper loads it from there, and updates keep it.',
      '4. Check it with: python3 ' + OWN + 'adapter-kit/check_adapter.py ' + OWN + 'adapters/my_ai/adapter',
      '   This makes real AI calls, so ask me first. Correct what it reports, and tell me what it could not check.',
      '5. Tell me who receives my code, and the name to type in Preferences, under Your AI adapter.') }
  ];
  // the lines of the two reply prompts after their first
  function thread() {
    return ['', '- Usually one to three short sentences. Plain English, no em dashes, no opening thanks for the feedback.',
      '- `request` is my notes on what to say, and `style` is how I write. Follow them when they are given.',
      '- Leave out which commit addressed it: that is added for me. Add no links, mentions, images or HTML.',
      '- If only I can answer, leave `text` empty and say in `note` what I must decide.'];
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
      const why = need === 'pr_url' ? 'so the reviewer knows which pull request to review' : need === 'since' ? 'so the reviewer knows which commits are new' : 'so the prompt includes the comments';
      return 'Add ' + braces(need) + ', ' + why + '. Select ' + info.holds.find(([name]) => name === need)![1] + '.' + single;
    }
    if (id.startsWith('review') && text.trimStart().startsWith('/')) return 'The prompt cannot start with /. Start with a word.';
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
    const entries = comments.map((c, at) => entry(c, at, pending || kind === 'improve' || kind === 'ask' ? null : drafts)).join('\n\n');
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
