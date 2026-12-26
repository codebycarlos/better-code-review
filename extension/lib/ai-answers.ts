// Checks on what the AI answered. Pure functions: an answer is text to show, never HTML, and a failed check gives a reason and no part of the answer.
declare var PRR_ANSWERS: {
  hide(body: unknown): { text: string; marks: string[] };
  restore(text: string, marks: string[]): string;
  improve(raw: unknown, body: unknown): { ok: false; reason: string } | { ok: true; comment: string };
};
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_ANSWERS) return;
  // tag characters can carry a hidden message; the England, Scotland and Wales flags are the ones that use them
  const FLAGS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu;
  const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
  // a backtick after an odd number of backslashes is plain text
  const CODE = /(?<!(?<!\\)\\(?:\\\\)*)(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]+`)/;
  const NITPICK = /^\s*(?:\*\*|__|\*|_)?nit(?:pick)?\b(?:\*\*|__|\*|_)?:?/i;
  const no = (reason: string) => ({ ok: false as const, reason });

  // Takes the hidden marks (HTML comments outside code) out of a comment: {text, marks}.
  function hide(body: unknown) {
    const marks: string[] = [];
    const parts = String(body || '').replace(/\r\n/g, '\n').split(CODE).map((part, i) => {
      if (i % 2) return part;
      let out = '', at = 0;
      for (;;) {
        const open = part.indexOf('<!--', at);
        const close = open < 0 ? -1 : part.indexOf('-->', open + 4);
        if (close < 0) return out + part.slice(at);
        out += part.slice(at, open);
        marks.push(part.slice(open, close + 3));
        at = close + 3;
      }
    });
    return { text: parts.join('').trim(), marks };
  }
  const restore = (text: string, marks: string[]) => (marks.length ? text + '\n\n' + marks.join('\n') : text);

  function json(raw: unknown) {
    const value = root.PRR_JSON.read(raw);
    return Array.isArray(value) ? null : value as Record<string, unknown> | null;
  }
  const hiddenIn = (text: string): string[] => text.replace(FLAGS, '').match(new RegExp(INVISIBLE, 'gu')) || [];
  // hidden characters the person's own text holds, such as the joiner in an emoji, may stay
  function newHidden(next: string, before: string) {
    const own = hiddenIn(before);
    return hiddenIn(next).some((c) => { const at = own.indexOf(c); if (at < 0) return true; own.splice(at, 1); return false; });
  }

  const codes = (text: string) => text.split(CODE).filter((_, i) => i % 2);
  const prose = (text: string) => text.split(CODE).filter((_, i) => !(i % 2)).join(' ');
  function links(text: string) {
    const found: string[] = prose(text).match(/(?:https?:\/\/|www\.)[^\s<>()\]]+|\]\([^)\n]*\)|^\s*\[[^\]\n]+\]:\s*\S+|<\/?[a-z][^>\n]*>/gim) || [];
    return found.map((s) => s.trim().replace(/[.,;:!?]+$/, ''));
  }
  const mentions = (text: string) => (prose(text).match(/(?<![\w.])@[a-z0-9][a-z0-9-]*(?:\/[a-z0-9_-]+)?/gi) || []).map((s) => s.toLowerCase());
  const added = (now: string[], before: string[]) => now.some((s) => !before.includes(s));

  // The answer to Improve, against the comment it improves: {ok, comment} with the hidden marks put back.
  function improve(raw: unknown, body: unknown) {
    const value = json(raw);
    if (!value || typeof value.comment !== 'string') return no('The AI did not answer in the expected form. Try again.');
    const before = hide(body);
    const next = value.comment.replace(/\r\n/g, '\n').trim();
    if (!next) return no('The AI returned an empty comment. Your text is unchanged.');
    if (next.length > before.text.length * 3 + 600 || next.length > 60000) return no('The AI returned something far longer than your comment. Your text is unchanged.');
    if (newHidden(next, before.text) || hide(next).marks.length) return no('The suggestion holds hidden text. Your text is unchanged.');
    const kept = codes(next);
    if (codes(before.text).some((c) => !kept.includes(c))) return no('The suggestion changed or dropped code from your comment. Your text is unchanged.');
    const opening = before.text.match(NITPICK);
    if (opening && !next.toLowerCase().startsWith(opening[0].trim().toLowerCase())) return no('The suggestion dropped the Nitpick opening. Your text is unchanged.');
    if (added(links(next), links(before.text))) return no('The suggestion added a link that your comment does not have. Your text is unchanged.');
    if (added(mentions(next), mentions(before.text))) return no('The suggestion added a mention that your comment does not have. Your text is unchanged.');
    return { ok: true as const, comment: restore(next, before.marks) };
  }

  root.PRR_ANSWERS = { hide, restore, improve };
})(typeof self === 'undefined' ? globalThis : self);
