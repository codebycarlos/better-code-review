// The hidden marks of a comment, taken out before the text is sent anywhere.
declare var PRR_ANSWERS: {
  hide(body: unknown): { text: string; marks: string[] };
};
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_ANSWERS) return;
  // a backtick after an odd number of backslashes is plain text
  const CODE = /(?<!(?<!\\)\\(?:\\\\)*)(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]+`)/;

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

  root.PRR_ANSWERS = { hide };
})(typeof self === 'undefined' ? globalThis : self);
