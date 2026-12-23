// The states of the AI review row, worked out from what the helper answered. No DOM: the row module draws the result.
// Contract: PRRUI.reviewerState = { compute(input), confirmLines(input, view), mount() }, and mount does nothing.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const PLAN = 'It runs your AI reviewer.';
  const QUIET_SECONDS = 600;
  const DECISIONS = {
    'Request changes': { text: 'Changes requested', tone: 'warn' },
    Approve: { text: 'Approved', tone: 'ok' },
    Comment: { text: 'Commented', tone: 'neutral' }
  };
  const FAILED_HELPER = {
    'host-error': 'The helper did not answer. Reload the extension.',
    'not-allowed': 'The helper does not allow that here.'
  };
  const cleaner = root.PRR ? root.PRR.clean : null;
  const clean = (value, max) => (cleaner ? cleaner(value, max) : String(value == null ? '' : value).slice(0, max ?? 200));
  const str = (value) => (typeof value === 'string' ? value : '');
  const first = (...values) => values.find((v) => v) ?? '';
  const noun = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const same = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();

  const CONTROLS = {
    review: { id: 'review', label: 'Review', aria: 'Start an AI review of this pull request', kind: 'default' },
    retry: { id: 'retry', label: 'Try again', aria: 'Try again: start an AI review of this pull request', kind: 'default' },
    rereview: { id: 'rereview', label: 'Re-review', aria: 'Re-start an AI review of this pull request', kind: 'default' },
    rereviewIcon: { id: 'rereview', label: 'Re-review', aria: 'Re-start an AI review of this pull request', kind: 'icon' },
    cancel: { id: 'cancel', label: 'Stop', aria: 'Stop the review', kind: 'default' },
    findings: { id: 'findings', label: 'Read findings', aria: 'Read the findings of this review', kind: 'default' }
  };

  function base(key, text, extra) {
    return Object.assign({ key, text, code: '', pill: null, control: null, second: null, reason: '', links: [], notes: [], unread: false }, extra ?? {});
  }

  function notes(info) {
    const out = [];
    const state = info ? info.state : '';
    const own = info ? info.own : false;
    if (state === 'MERGED') out.push('This pull request is merged. A review is still allowed.');
    if (state === 'CLOSED') out.push('This pull request is closed. A review is still allowed.');
    if (own) out.push('This is your pull request.');
    return out;
  }

  function links(review, input) {
    if (!review) return [];
    const pr = input.pr;
    const prefix = '/' + pr.owner + '/' + pr.repo + '/pull/' + pr.pr;
    const out = [];
    const count = input.pending ? input.pending.count : null;
    if (count > 0) out.push({ text: noun(count, 'pending comment', 'pending comments'), href: prefix + '/files' });
    if (Number.isInteger(review.rules)) out.push({ text: 'Checked ' + noun(review.rules, 'convention', 'conventions'), href: prefix + '/checks' });
    return out;
  }

  // The compare on GitHub from the commit the review was made on to the head now
  function changesLink(review, input, head) {
    if (!review.head_sha) return [];
    if (!head) return [];
    const pr = input.pr;
    return [{ text: 'See what changed', href: '/' + pr.owner + '/' + pr.repo + '/compare/' + review.head_sha + '...' + head }];
  }

  function failure(status) {
    if (status.state === 'host-missing') return base('no-helper', 'Run `./install` in the extension folder', { code: './install' });
    return base('unavailable', first(status.state === 'protocol' && root.PRR && root.PRR.contract ? root.PRR.contract.protocolWords(status) : '', FAILED_HELPER[status.state], clean(status.detail, 200), 'Something went wrong. Try again.'));
  }

  // A start counts only while no saved review is newer than it.
  function startedAfter(last, review) {
    if (!review) return true;
    return str(last.started_at) > str(review.created_at);
  }

  function lastOne(status, state, review) {
    const last = status.last;
    if (!last) return null;
    if (last.state !== state) return null;
    return startedAfter(last, review) ? last : null;
  }

  // A partial run saved this review itself, so the review is newer than the start: it is matched on the run's own times.
  function partOf(status, review) {
    const last = status.last;
    if (!last || last.state !== 'partial') return null;
    const made = str(review.created_at);
    if (made < str(last.started_at)) return null;
    return !last.finished_at || made <= str(last.finished_at) ? last : null;
  }

  function running(status) {
    if (status.running.quiet_seconds >= QUIET_SECONDS) return base('reviewing', 'Still running', { reason: 'No update for 10 minutes', control: CONTROLS.cancel });
    return base('reviewing', 'Reviewing… ' + clean(status.running.stage, 80), { control: CONTROLS.cancel });
  }

  function isStale(review, head) {
    if (review.matches_head === false) return true;
    if (!head) return false;
    if (!review.head_sha) return false;
    return review.head_sha !== head;
  }

  const comments_ = (n) => noun(n, 'comment was', 'comments were');

  // What adding the comments came to, in the words of the design: {text, reason}, or null when there is nothing to say
  // beyond an ordinary finished review.
  function outcome(comments, info) {
    const { state, reason, added, skipped, total } = comments;
    const left = Math.max(0, total - added - skipped);
    const say = (text, second) => ({ text, reason: second ?? '' });
    const some = added + ' of ' + comments_(total) + ' added';
    switch (reason) {
      case 'review-deleted': return say('Your pending review was deleted, so ' + comments_(left) + ' not added');
      case 'submitted': return say('You submitted your review', 'So ' + comments_(left) + ' not added');
      case 'closed': return say((info && info.state === 'MERGED' ? 'Merged' : 'Closed') + ', so no comments were added');
      case 'rate-limit': return say('GitHub asked us to slow down. ' + some);
      case 'busy': return say('Another review was adding comments, so none were added');
      case 'read-failed': return say('Could not read GitHub, so no comments were added');
      case 'code-changed': return say('New commits arrived during the review', noun(added, 'comment', 'comments') + ' added. ' + left + (left === 1 ? ' was not, because its code changed' : ' were not, because their code changed'));
      default: break;
    }
    if (state === 'partial' || state === 'failed') return say(some, 'GitHub refused ' + left);
    if (added > 0) return null;
    if (total === 0) return say('Reviewed', 'No problems found');
    return say('Reviewed', 'No new comments. ' + (total === 1 ? 'The 1 was' : 'All ' + total + ' were') + ' already here');
  }

  // "Adding comments, 5 of 14", while the helper is still at it.
  function finishing(comments) {
    const done = comments.added + comments.skipped + comments.failed;
    return base('adding', 'Finishing', { reason: 'Adding comments, ' + done + ' of ' + comments.total });
  }

  function ended(status, info, input) {
    const review = status.review;
    const failed = lastOne(status, 'failed', review);
    if (failed) {
      const copy = { id: 'copy', label: 'Copy details', aria: 'Copy the details of the failed review' };
      return base('failed', first(clean(failed.headline, 120), 'The review failed'), { reason: clean(failed.reason, 200), control: CONTROLS.retry, second: copy });
    }
    if (lastOne(status, 'no_review', review)) {
      const said = str(status.last.answer);
      return base('no-review', 'The AI review finished, but saved no review, so no comments were added.', { answer: said, control: said ? { id: 'answer', label: 'Read the answer', aria: 'Read the answer of the AI review', kind: 'default' } : null,
        second: { id: 'prompt', label: 'Edit prompt', aria: 'Edit the AI review prompt', kind: 'default' } });
    }
    if (lastOne(status, 'cancelled', review)) return base('cancelled', 'Review cancelled', { control: CONTROLS.review });
    if (!review) return base('not-reviewed', 'Not reviewed', { control: CONTROLS.review });
    const head = first(input.head, info ? info.head : '');
    const found = links(review, input);
    const comments = status.comments;
    const told = comments ? outcome(comments, info) : null;
    const unread = Boolean(input.pending && input.pending.unavailable);
    const stale = isStale(review, head);
    if (stale && !(comments && comments.reason === 'code-changed')) return base('new-commits', 'New commits since the review', { control: CONTROLS.rereview, links: changesLink(review, input, head).concat(found), unread });
    const missing = comments && (comments.state === 'partial' || comments.state === 'failed');
    const partial = partOf(status, review);
    if (partial && !(told && missing)) {
      return base('partial', first(clean(partial.headline, 120), 'Reviewed, but not every check ran'), { reason: clean(partial.reason, 200), control: CONTROLS.findings, second: CONTROLS.rereview, links: found, unread });
    }
    if (told) return base('result', told.text, { reason: told.reason, control: CONTROLS.findings, links: found, unread });
    return base('reviewed', 'Reviewed', { pill: DECISIONS[review.decision] ?? null, control: CONTROLS.rereviewIcon, links: found, unread });
  }

  function mismatch(info, pageUser) {
    if (!info) return false;
    if (!info.login) return false;
    if (!pageUser) return false;
    return !same(info.login, pageUser);
  }

  function infoOf(input) {
    const given = input.info;
    if (!given) return null;
    return given.ok === false ? null : given;
  }

  const AI = ['review', 'retry', 'rereview', 'rereview-icon'];

  function compute(input) {
    const status = input ? input.status : null;
    if (!status) return base('loading', 'Reading the state…');
    if (!status.ok) return failure(status);
    const info = infoOf(input);
    if (mismatch(info, input.pageUser)) {
      return base('login-mismatch', '`gh` is signed in as ' + info.login, { reason: 'Run `gh auth login` to sign in as the person using this page.' });
    }
    let view;
    const comments = status.comments;
    // Adding is the last part of a review, so it is said over the running stage.
    const adding = comments && (comments.state === 'adding' || (comments.state === 'waiting' && !status.running));
    const stopped = lastOne(status, 'failed', status.review) || lastOne(status, 'cancelled', status.review);
    if (adding && !stopped && !input.started) view = finishing(comments);
    else if (status.running) view = running(status);
    else if (input.started) view = base('reviewing', 'Reviewing… starting', { control: CONTROLS.cancel });
    else view = ended(status, info, input);
    view.notes = notes(info);
    // With no AI reviewer set up, nothing that needs one is offered.
    if (status.commands && status.commands !== 'ok') ['control', 'second'].forEach((slot) => { if (AI.includes(view[slot] && view[slot].id)) view[slot] = null; });
    return view;
  }

  function confirmLines(input, view) {
    const status = input.status ?? {};
    const info = infoOf(input);
    const state = info ? info.state : '';
    const own = info ? info.own : false;
    const lines = ['This starts your AI reviewer.'];
    const shut = state === 'MERGED' || state === 'CLOSED';
    if (shut) lines.push('This pull request is ' + state.toLowerCase() + '. The AI review will not add comments. You can read its findings here.');
    if (own) lines.push('This is your pull request. GitHub lets you submit only as Comment.');
    if (view.key === 'reviewed') lines.push('Nothing has changed since the last review.');
    if (!shut) lines.push('The findings are added to your pending review. Nothing is submitted.');
    return lines;
  }

  UI.reviewerState = { compute, confirmLines, mount() { return { update() {}, destroy() {} }; } };
})(self);
