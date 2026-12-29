// One queue for the "all" buttons: runs at most six of the tasks given to it at once, the rest in order.
declare var PRR_AI: { bulk<T>(task: () => T | PromiseLike<T>): Promise<T> };
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_AI) return;
  function limit(max: number) {
    let open = 0;
    const waiting: { task: () => unknown; done: (value: any) => void; fail: (error: unknown) => void }[] = [];
    const next = () => {
      if (open >= max || !waiting.length) return;
      const { task, done, fail } = waiting.shift()!;
      open++;
      Promise.resolve().then(task).then(done, fail).finally(() => { open--; next(); });
    };
    return <T>(task: () => T | PromiseLike<T>) => new Promise<T>((done, fail) => { waiting.push({ task, done, fail }); next(); });
  }
  root.PRR_AI = { bulk: limit(6) };
})(typeof self === 'undefined' ? globalThis : self);
