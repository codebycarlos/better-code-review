// The message contract, version 2: one file for both sides. The service worker loads it with importScripts and the
// content scripts list it first in manifest.json. CONTRACT.md is the prose; tests/helper/test-ext-manifest.py keeps them in step.
declare var PRR_CONTRACT: Readonly<{
  protocolWords(): string;
  version: number;
  message: Readonly<Record<'LOAD' | 'PART' | 'ROW_OP' | 'OPEN_OPTIONS' | 'INBOX' | 'AI_RUNNING', string>>;
  op: Readonly<Record<'HELLO' | 'LIST_REVIEWS' | 'GET_REVIEW' | 'GET_PART' | 'PR_SEEN' | 'PENDING_COMMENTS' | 'START_REVIEW' | 'CANCEL_REVIEW' | 'REVIEW_STATUS' | 'GITHUB_INFO' | 'PR_CHECKS' | 'PR_COMMENTS' | 'PR_FILES' | 'COMMENT_SAVE' | 'DELETE_AI' | 'COMMENT_UPDATE' | 'AI_START' | 'AI_RESULT' | 'AI_CANCEL' | 'REPLY_SEND' | 'REPLY_DRAFTS' | 'REPLY_DRAFT_SAVE' | 'REPLY_FACTS' | 'CHANGES_CHECK' | 'SETTINGS_READ' | 'SETTINGS_WRITE' | 'SETTINGS_OPEN', string>>;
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
  // One sentence for a contract mismatch that says what to do.
  function protocolWords() {
    return 'The extension and its helper are different versions. To update the helper, open Preferences, then Helper, in Better Code Review.';
  }
  root.PRR_CONTRACT = Object.freeze({
    protocolWords,
    version: 2,
    // Content script -> service worker (chrome.runtime.sendMessage).
    message: Object.freeze({ LOAD: 'review.load', PART: 'review.part', ROW_OP: 'row.op', OPEN_OPTIONS: 'open.options', INBOX: 'inbox.read', AI_RUNNING: 'ai.running' }),
    // Service worker -> helper (chrome.runtime.sendNativeMessage).
    op: Object.freeze({ HELLO: 'hello', LIST_REVIEWS: 'list_reviews', GET_REVIEW: 'get_review', GET_PART: 'get_part', PR_SEEN: 'pr_seen', PENDING_COMMENTS: 'pending_comments',
                         START_REVIEW: 'start_review', CANCEL_REVIEW: 'cancel_review', REVIEW_STATUS: 'review_status', GITHUB_INFO: 'github_info',
                         PR_CHECKS: 'pr_checks',
                         PR_COMMENTS: 'pr_comments', PR_FILES: 'pr_files', COMMENT_SAVE: 'comment_save', DELETE_AI: 'delete_ai',
                         COMMENT_UPDATE: 'comment_update', AI_START: 'ai_start', AI_RESULT: 'ai_result', AI_CANCEL: 'ai_cancel',
                         REPLY_SEND: 'reply_send', REPLY_DRAFTS: 'reply_drafts', REPLY_DRAFT_SAVE: 'reply_draft_save', REPLY_FACTS: 'reply_facts', CHANGES_CHECK: 'since_check',
                         SETTINGS_READ: 'settings_read', SETTINGS_WRITE: 'settings_write', SETTINGS_OPEN: 'settings_open' }),
    // Every failed reply carries one of these in `state`.
    state: Object.freeze(['host-missing', 'host-error', 'no-review', 'review-missing', 'review-unreadable', 'bad-message', 'bad-op', 'protocol',
      'not-allowed', 'finding-missing', 'no-place', 'refused', 'head-moved', 'github', 'storage', 'storage-full']),
    // the helper is older than what was asked, so the same answer comes until it is updated
    OUTDATED: Object.freeze(['bad-op', 'protocol']),
    hostName: 'com.ai_pr_review.helper',
    storeId: STORE_ID,
    keyId: KEY_ID
  });
})(self);
