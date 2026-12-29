// GitHub's own Resolve and Unresolve button on one thread. The status dropdown (content/block.ts) stands in for it: a choice made
// there presses this button, and nothing else in the extension does. `card` is the thread as GitHub draws it.
interface PrrResolveChange {
  /** the thread's card as it is now: GitHub may draw it again */
  card: () => Element | null;
  /** true to resolve, false to unresolve */
  want: boolean;
  /** puts the keyboard back on our own control, and says whether it could */
  focus?: () => boolean;
}
interface PrrAnchorsResolve {
  WAIT_MS: number;
  /** what the page says of the thread, or null when GitHub offers no button on it */
  state(card: Element | null): { button: HTMLButtonElement; resolved: boolean } | null;
  /** hides GitHub's button while ours is there to use, and brings it back */
  cover(card: Element, covered: boolean): void;
  /** the same for many threads: all are read before any is changed, so the page is laid out once */
  coverAll(cards: [card: Element, covered: boolean][]): void;
  covered(button: Element): boolean;
  /** whether the page lays the button out, covered by us or not */
  there(button: Element): boolean;
  /** presses GitHub's button. True only once the page shows the change; GitHub's button stays covered either way */
  change(asked: PrrResolveChange): Promise<boolean>;
}
(function (PRR: Prr) {
  'use strict';
  const R = (PRR.anchors.resolve = { WAIT_MS: 8000 } as PrrAnchorsResolve);
  const COVERED = 'data-prr-covered', STEP_MS = 100;
  const COMPOSER = '[class*="composer__"], #react-issue-comment-composer';
  const nameOf = (b: Element) => ((b.getAttribute('aria-label') || '').trim() || (b.textContent || '').trim());

  R.covered = (button) => !!button.closest('[' + COVERED + ']');
  // one we cover is there when what holds it is
  const there = R.there = (b: Element) => {
    const cover = b.closest('[' + COVERED + ']');
    return (cover ? cover.parentElement! : b).getClientRects().length > 0;
  };
  const all = (card: Element) => Array.from(card.querySelectorAll('button')).filter((b) => PRR.anchors.header.resolveButton(b) === b);
  // the reply box's own button comes before an icon in the card's heading
  const pick = (buttons: HTMLButtonElement[]) => buttons.find((b) => b.closest(COMPOSER)) || buttons[0];

  R.state = (card) => {
    // one not on screen yet still counts: GitHub shows it later without a redraw, beside a Resolved of ours that was off
    const buttons = card ? all(card) : [];
    const button = pick(buttons.filter(there)) || pick(buttons);
    return button ? { button, resolved: /^unresolve/i.test(nameOf(button)) } : null;
  };

  R.cover = (card, covered) => R.coverAll([[card, covered]]);
  // In the reply box a wrapper holding nothing else goes too, or it leaves a gap beside our buttons
  const wrapped = (button: Element) => {
    let node = button;
    const composer = node.closest(COMPOSER);
    if (composer) while (node.parentElement !== composer && node.parentElement!.childElementCount === 1) node = node.parentElement!;
    return node;
  };
  // every one of GitHub's on the card: the reply box and the heading may each have one. Never from under the keyboard
  R.coverAll = (cards) => cards.map(([card, covered]) => [card, covered ? all(card).filter((b) => b !== document.activeElement).map(wrapped) : []] as const).forEach(([card, nodes]) => {
    card.querySelectorAll('[' + COVERED + ']').forEach((n) => { if (!nodes.includes(n)) n.removeAttribute(COVERED); });
    nodes.forEach((n) => { if (!n.hasAttribute(COVERED)) n.setAttribute(COVERED, ''); });
  });

  // The thread may fold away when it is resolved, taking our control with it, so what we say is on the page itself
  let said: { node: HTMLElement; say(words: string): void } | null = null;
  function speaker() {
    if (!said) said = self.PRRUI.kit.announcer();
    if (!said.node.isConnected) {
      said.node.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
      document.body.append(said.node);
    }
    return said;
  }

  function keepFocus(asked: PrrResolveChange) {
    const active = document.activeElement;
    // somewhere else by now: the person moved on
    if (active && active !== document.body && active.checkVisibility()) return;
    if (asked.focus && asked.focus()) return;
    // folded away: the nearest control still in view, which is the one that opens the thread again
    for (let at = asked.card(); at && at !== document.body; at = at.parentElement) {
      const next = Array.from(at.querySelectorAll<HTMLElement>('summary, button:not(:disabled), a[href]')).find((n) => n.checkVisibility());
      if (next) return next.focus({ preventScroll: true });
    }
  }

  const confirmed = (card: Element | null, want: boolean) => {
    if (!card) return false;
    // a folded thread hides its button, so here a hidden one counts
    const button = pick(all(card));
    if (button) return /^unresolve/i.test(nameOf(button)) === want;
    const marked = card.closest('[data-resolved]') || card.querySelector('[data-resolved]');
    return !!marked && marked.getAttribute('data-resolved') === String(want);
  };

  // the pull request the page shows
  const place = () => (/^(?:\/[^/]+){2}\/pull\/\d+/.exec(location.pathname) || [location.pathname])[0];
  const busy = new WeakSet<Element>();
  R.change = async (asked) => {
    const card = asked.card(), at = R.state(card);
    if (!card || !at || busy.has(card)) return false;
    const from = place();
    const say = speaker();
    if (at.resolved !== asked.want) {
      if (at.button.disabled) { say.say(asked.want ? 'Not resolved.' : 'Not unresolved.'); return false; }
      busy.add(card);
      try {
        at.button.click();
        const end = Date.now() + R.WAIT_MS;
        while (!confirmed(asked.card(), asked.want)) {
          // the person has left: nothing is said on another page about this one
          if (place() !== from) return false;
          if (Date.now() >= end) {
            const now = asked.card();
            if (!now || !now.isConnected) return false;
            keepFocus(asked);
            say.say(asked.want ? 'Not resolved.' : 'Not unresolved.');
            return false;
          }
          await new Promise((done) => setTimeout(done, STEP_MS));
        }
      } finally { busy.delete(card); }
    }
    keepFocus(asked);
    say.say(asked.want ? 'Conversation resolved.' : 'Conversation unresolved.');
    return true;
  };
})(self.PRR);
