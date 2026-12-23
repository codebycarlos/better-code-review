// Checks on what the AI answered. Pure functions: an answer is text to show, never HTML, and a failed check gives a reason and no part of the answer.
(function (root) {
  'use strict';
  if (root.PRR_ANSWERS) return;
  const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;
  const CODE = /(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]+`)/;
  const NITPICK = /^\s*(?:\*\*|__|\*|_)?nit(?:pick)?\b(?:\*\*|__|\*|_)?:?/i;
  const no = (reason) => ({ ok: false, reason });

  // Takes the hidden marks (HTML comments outside code) out of a comment: {text, marks}.
  function hide(body) {
    const marks = [];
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
  const restore = (text, marks) => (marks.length ? text + '\n\n' + marks.join('\n') : text);

  function json(raw) {
    const text = String(raw || '').trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1');
    try {
      const value = JSON.parse(text);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch (e) { return null; }
  }

  const codes = (text) => text.split(CODE).filter((_, i) => i % 2);
  const prose = (text) => text.split(CODE).filter((_, i) => !(i % 2)).join(' ');
  function links(text) {
    const found = prose(text).match(/(?:https?:\/\/|www\.)[^\s<>()\]]+|\]\([^)\n]*\)|^\s*\[[^\]\n]+\]:\s*\S+|<\/?[a-z][^>\n]*>/gim) || [];
    return found.map((s) => s.trim().replace(/[.,;:!?]+$/, ''));
  }
  const mentions = (text) => (prose(text).match(/(?<![\w.])@[a-z0-9][a-z0-9-]*(?:\/[a-z0-9_-]+)?/gi) || []).map((s) => s.toLowerCase());
  const added = (now, before) => now.some((s) => !before.includes(s));

  // The answer to Improve, against the comment it improves: {ok, comment} with the hidden marks put back.
  function improve(raw, body) {
    const value = json(raw);
    if (!value || typeof value.comment !== 'string') return no('The AI did not answer in the expected form. Try again.');
    const before = hide(body);
    const next = value.comment.replace(/\r\n/g, '\n').trim();
    if (!next) return no('The AI returned an empty comment. Your text is unchanged.');
    if (next.length > before.text.length * 3 + 600 || next.length > 60000) return no('The AI returned something far longer than your comment. Your text is unchanged.');
    if (INVISIBLE.test(next) || hide(next).marks.length) return no('The suggestion holds hidden text. Your text is unchanged.');
    const kept = codes(next);
    if (codes(before.text).some((c) => !kept.includes(c))) return no('The suggestion changed or dropped code from your comment. Your text is unchanged.');
    const opening = before.text.match(NITPICK);
    if (opening && !next.toLowerCase().startsWith(opening[0].trim().toLowerCase())) return no('The suggestion dropped the Nitpick opening. Your text is unchanged.');
    if (added(links(next), links(before.text))) return no('The suggestion added a link that your comment does not have. Your text is unchanged.');
    if (added(mentions(next), mentions(before.text))) return no('The suggestion added a mention that your comment does not have. Your text is unchanged.');
    return { ok: true, comment: restore(next, before.marks) };
  }

  // The answer to Ask AI, against the ranges of code that were supplied: {ok, answer, links: [{text, path, line, end}]}.
  function ask(raw, supplied) {
    const value = json(raw);
    if (!value || typeof value.answer !== 'string') return no('The AI did not answer in the expected form. Ask again.');
    const answer = value.answer.trim();
    if (!answer) return no('The AI returned an empty answer. Ask again.');
    if (answer.length > 6000) return no('The AI returned a far longer answer than asked for. Ask again.');
    if (INVISIBLE.test(answer)) return no('The answer holds hidden text. Ask again.');
    if (/(?:https?:\/\/|www\.)\S|\]\(|<a\s|<img\s/i.test(answer)) return no('The answer holds a link of its own. Ask again.');
    const ranges = Array.isArray(supplied) ? supplied : [];
    const bad = no('The answer points to a file or line the AI was not given. Ask again.');
    const found = [];
    const refs = /([^\s`'"(<,;:]+):(\d+)(?:\s?[-\u2013]\s?(\d+))?/g;
    for (const hit of answer.matchAll(refs)) {
      const name = hit[1].replace(/^[*_]+/, '');
      let range = ranges.filter((r) => r.path === name);
      if (!range.length) range = ranges.filter((r) => r.path.endsWith('/' + name));
      if (!range.length && !/\.[a-z]\w*$|\//i.test(name)) continue;
      const line = Number(hit[2]), end = Number(hit[3] || hit[2]);
      if (range.length !== 1 || line < range[0].from || end > range[0].to || end < line) return bad;
      found.push({ text: hit[0].slice(hit[0].indexOf(name)), path: range[0].path, line, end });
    }
    return { ok: true, answer, links: found };
  }

  root.PRR_ANSWERS = { hide, restore, improve, ask };
})(typeof self === 'undefined' ? globalThis : self);
