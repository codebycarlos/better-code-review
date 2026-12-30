// Whether the connected agent can reword, what it is called, and the marked comments to reword. content/agent.ts runs the
// job and draws it. Nothing here writes to GitHub.
interface PrrAiFlags { improve: boolean }
type PrrAiTarget = string | { container?: Element; node_id?: string };
interface PrrAiResult { ok: boolean; state?: string; detail?: string; output?: { results: { key: string; text?: string; error?: string }[] } }
interface PrrAiJobReply extends PrrAiResult { job?: string; result?: PrrAiResult; ai?: { state: string; name?: string; jobs: string[] } }
interface Prr {
  ai: {
    flags(): PrrAiFlags;
    provider: { send(type: string, fields?: object): Promise<PrrAiJobReply>; pull(): { url: string; head_sha?: string } };
    marked(): number;
    improveAll(): Promise<void>;
    open(p: PrrAiTarget | null | undefined, kind: string): void;
    rewrite(node: string): void;
    refresh(context: PrrPageCtx): Promise<void>;
    reset(): void;
  };
}
(function (PRR) {
  'use strict';
  if (PRR.ai) return;
  const P = (PRR.ai = {} as Prr['ai']);
  const ASK_AGAIN_MS = 60000;

  let available: PrrAiFlags = { improve: false }, askedAt = 0, ctx: PrrPageCtx | null = null;
  const data = () => PRR.block.state().data;

  P.flags = () => ({ improve: !PRR.isOff() && available.improve });

  const send = async (type: string, fields?: object): Promise<PrrAiJobReply> => {
    try {
      return (await self.PRR_SWITCH.send(Object.assign({ v: PRR.contract.version, type: 'ai.' + type }, fields))) || { ok: false, state: 'host-error' };
    } catch (e) { return { ok: false, state: 'host-error' }; }
  };
  const pull = () => {
    const out: { url: string; head_sha?: string } = { url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr };
    const head = PRR.anchors.head();
    if (/^[0-9a-f]{40}$/.test(head)) out.head_sha = head;
    return out;
  };
  P.provider = { send, pull };

  const marked = () => (data() ? data()!.comments.filter((r) => r.pending && r.mine && self.PRR_TRACKING.stateOf(data()!, r).status === 'improve') : []);
  P.marked = () => marked().length;
  P.rewrite = (node: string) => { PRR.agent.start('reword', [node]); };
  // one job for all of them, up to the most one request holds at a time
  P.improveAll = async function () {
    const here = ctx, halts = PRR.agent.halts();
    await PRR.block.refresh();
    if (!here || !PRR.block.on(here)) return;
    const all = marked().map((r) => r.node_id);
    for (let done = 0; done < all.length && PRR.block.on(here) && PRR.agent.halts() === halts; done += 50) await PRR.agent.start('reword', all.slice(done, done + 50));
  };
  // `p` is a comment the page shows, as PRR.block.onPage() lists them, or its row or node id
  P.open = function (p: PrrAiTarget | null | undefined, kind: string) {
    const hit = p && (p as { container?: Element }).container ? PRR.block.hit((p as { container?: Element }).container!) : null;
    const node = hit ? hit.row.node_id : p && ((p as { node_id?: string }).node_id || p);
    if (typeof node === 'string' && kind === 'improve' && P.flags().improve) P.rewrite(node);
  };

  // Called with every drawing of the comments.
  P.refresh = async function (context: PrrPageCtx) {
    ctx = context;
    if (!data() || Date.now() - askedAt <= ASK_AGAIN_MS || (askedAt && document.hidden)) return;
    askedAt = Date.now();
    // only a definite answer takes a button away: a check that failed or timed out says nothing
    send('hello').then((r) => {
      const state = (r.ok ? r.ai && r.ai.state : r.state) || '';
      if (!['ready', 'none', 'permission'].includes(state)) return;
      const yes = state === 'ready' && r.ai!.jobs.includes('improve');
      const name = state === 'ready' ? r.ai!.name || '' : '';
      if (yes === available.improve && name === (PRR.agentName || '')) return;
      PRR.agentName = name;
      available.improve = yes;
      PRR.block.redraw();
    });
  };

  P.reset = function () { askedAt = 0; available = { improve: false }; };
})(self.PRR);
