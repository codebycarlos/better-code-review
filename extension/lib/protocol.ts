// The message contract, version 3: one file for both sides. The service worker loads it with importScripts and the
// content scripts list it first in manifest.json. CONTRACT.md is the prose; tests/helper/contract.test.ts keeps the version in step.
declare var PRR_CONTRACT: Readonly<{
  protocolWords(reply?: { helper?: unknown; detail?: unknown } | null): string;
  speaks(v: unknown): boolean;
  ask(message: object, done: (reply: any) => void): void;
  allowed(): boolean;
  version: number;
  oldest: number;
  message: Readonly<Record<'LOAD' | 'ROW_OP' | 'OPEN_OPTIONS' | 'INBOX' | 'AI_RUNNING', string>>;
  op: Readonly<Record<'HELLO' | 'LIST_REVIEWS' | 'GET_REVIEW' | 'PR_SEEN' | 'PENDING_COMMENTS' | 'START_REVIEW' | 'CANCEL_REVIEW' | 'REVIEW_STATUS' | 'GITHUB_INFO' | 'PR_CHECKS' | 'PR_COMMENTS' | 'PR_FILES' | 'COMMENT_SAVE' | 'COMMENT_UPDATE' | 'REPLY_SEND' | 'REPLY_PENDING' | 'REVERT' | 'OPEN_LOGS' | 'SET_REVIEWS_FOLDER' | 'DELETE_DATA' | 'REPLY_DRAFTS' | 'REPLY_DRAFT_SAVE' | 'REPLY_FACTS' | 'CHANGES_CHECK' | 'FIND_CHECKOUTS' | 'SYNC_PUSH' | 'SYNC_PULL', string>>;
  state: readonly string[];
  OUTDATED: readonly string[];
  hostName: string;
  storeId: string;
  keyId: string;
}>;
(function (root: typeof globalThis) {
  'use strict';
  // The Chrome Web Store ID. Set it here once the listing exists: Preferences and the helper download both read it.
  const STORE_ID = '';
  // the ID the manifest's key gives, used until then
  const KEY_ID = 'emgjgenhgagdpbfoekonofheaoefokoj';
  const speaks = (v: unknown) => typeof v === 'number' && v >= root.PRR_CONTRACT.oldest && v <= root.PRR_CONTRACT.version;
  // Says which side to update. `helper` is the helper's contract number; without one, the helper is taken to be older.
  function protocolWords(reply?: { helper?: unknown; detail?: unknown } | null) {
    const said = /helper speaks contract (\d+)/.exec(String((reply && reply.detail) || ''));
    const helper = Number((reply && reply.helper) || (said && said[1]) || 0);
    return helper > root.PRR_CONTRACT.version
      ? 'Your helper is newer than this extension. Restart Chrome to update the extension, then reload this page.'
      : 'This needs a newer helper. To update it, open Preferences, then Helper.';
  }
  // Sends one message to the helper. A helper one contract behind refuses without doing anything and names its number,
  // so the message is sent again in that number. `done` reads chrome.runtime.lastError itself.
  function ask(message: object, done: (reply: any) => void) {
    const send = (v: number, then: (reply: any) => void) => root.chrome.runtime.sendNativeMessage('com.better_code_review.helper', Object.assign({}, message, { v }), then);
    const own = root.PRR_CONTRACT.version;
    send(own, (reply: any) => {
      if (!root.chrome.runtime.lastError && reply && reply.state === 'protocol' && reply.v !== own && speaks(reply.v)) send(reply.v, done);
      else done(reply);
    });
  }
  root.PRR_CONTRACT = Object.freeze({
    protocolWords,
    speaks,
    ask,
    allowed: () => Boolean(root.chrome.runtime.sendNativeMessage),   // absent until the permission is given
    version: 3,
    // The oldest contract still spoken. The store updates the extension before the helper, so a release that raises
    // `version` leaves this at the number before it (CONTRACT.md, Versions).
    oldest: 3,
    // Content script -> service worker (chrome.runtime.sendMessage).
    message: Object.freeze({ LOAD: 'review.load', ROW_OP: 'row.op', OPEN_OPTIONS: 'open.options', INBOX: 'inbox.read', AI_RUNNING: 'ai.running' }),
    // Service worker -> helper (chrome.runtime.sendNativeMessage).
    op: Object.freeze({ HELLO: 'hello', LIST_REVIEWS: 'list_reviews', GET_REVIEW: 'get_review', PR_SEEN: 'pr_seen', PENDING_COMMENTS: 'pending_comments',
                         START_REVIEW: 'start_review', CANCEL_REVIEW: 'cancel_review', REVIEW_STATUS: 'review_status', GITHUB_INFO: 'github_info',
                         PR_CHECKS: 'pr_checks',
                         PR_COMMENTS: 'pr_comments', PR_FILES: 'pr_files', COMMENT_SAVE: 'comment_save',
                         COMMENT_UPDATE: 'comment_update',
                         REPLY_SEND: 'reply_send', REPLY_PENDING: 'reply_pending', REVERT: 'revert', OPEN_LOGS: 'open_logs',
                         SET_REVIEWS_FOLDER: 'set_reviews_folder', DELETE_DATA: 'delete_data', REPLY_DRAFTS: 'reply_drafts', REPLY_DRAFT_SAVE: 'reply_draft_save', REPLY_FACTS: 'reply_facts', CHANGES_CHECK: 'since_check',
                         FIND_CHECKOUTS: 'find_checkouts',
                         SYNC_PUSH: 'sync.push', SYNC_PULL: 'sync.pull' }),
    // Every failed reply carries one of these in `state`.
    state: Object.freeze(['host-missing', 'host-error', 'no-review', 'review-missing', 'review-unreadable', 'bad-message', 'bad-op', 'protocol',
      'not-allowed', 'finding-missing', 'no-place', 'refused', 'head-moved', 'github', 'storage', 'storage-full']),
    // the helper is older than what was asked, so the same answer comes until it is updated
    OUTDATED: Object.freeze(['bad-op', 'protocol']),
    hostName: 'com.better_code_review.helper',
    storeId: STORE_ID,
    keyId: KEY_ID
  });
})(self);
