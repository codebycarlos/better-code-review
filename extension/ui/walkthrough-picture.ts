// The picture in the Summary: our own SVG, laid out by dagre (vendor/dagre). The list under it says the same in words.
interface PrrPicture { nodes: { id: string; label: string; changed?: boolean }[]; edges: { from: string; to: string; label?: string }[] }
interface PrrPicPoint { x: number; y: number }
interface PrrPicBox extends PrrPicPoint { width: number; height: number; changed?: boolean; lines: string[] }
interface PrrPicArrow { label?: string; x?: number; y?: number; anchor?: string; points?: PrrPicPoint[] }
interface PrrPicLayout { width: number; height: number; boxes: PrrPicBox[]; arrows: PrrPicArrow[] }
interface PrrDagreGraph {
  setGraph(label: object): void;
  setDefaultEdgeLabel(make: () => object): void;
  setNode(id: string, label: object): void;
  setEdge(from: string, to: string, label: object, name: string): void;
  graph(): { width: number; height: number };
  nodes(): string[];
  node(id: string): PrrPicBox;
  edges(): object[];
  edge(key: object): { points: PrrPicPoint[]; label?: string; x: number; y: number };
}
declare var dagre: { graphlib: { Graph: new (options?: { multigraph?: boolean }) => PrrDagreGraph }; layout(graph: PrrDagreGraph): void } | undefined;
type PrrWalkthroughPicture = (picture: PrrPicture) => { element: HTMLDivElement } | null;
interface PrrUi { walkthroughPicture: PrrWalkthroughPicture }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const NS = 'http://www.w3.org/2000/svg';
  const WIDE = 200, LINE = 16, CHARS = 26;

  function svg(tag: string, attrs?: Record<string, string | number> | null, text?: string) {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v as string));
    if (text) node.textContent = text;
    return node;
  }

  function wrap(label: string) {
    const lines = [''];
    label.split(/\s+/).flatMap((w) => w.match(new RegExp('.{1,' + CHARS + '}', 'g')) || []).forEach((word: string) => {
      const last = lines[lines.length - 1]!;
      const fits = last.length + word.length < CHARS;
      if (!last) lines[0] = word;
      else if (fits) lines[lines.length - 1] = last + ' ' + word;
      else lines.push(word);
    });
    return lines;
  }

  function words(picture: PrrPicture) {
    const name = (id: string) => picture.nodes.find((n) => n.id === id);
    const said = (n: PrrPicture['nodes'][number]) => n.label + (n.changed ? ' (changed)' : '');
    const arrows = picture.edges.map((e) => said(name(e.from)!) + (e.label ? ', ' + e.label + ', ' : ' goes to ') + (e.label ? 'to ' : '') + said(name(e.to)!) + '.');
    return arrows;
  }

  // a stop for the Tab key only while there is something to scroll to
  function scrollable(holder: HTMLElement) {
    const wide = holder.scrollWidth > holder.clientWidth;
    const named = { tabindex: '0', role: 'group', 'aria-label': 'Picture, scrolls sideways' };
    Object.entries(named).forEach(([k, v]) => (wide ? holder.setAttribute(k, v) : holder.removeAttribute(k)));
  }

  // in a narrow frame, one box to a row; an arrow that skips rows goes down a lane on the right
  function column(graph: PrrDagreGraph, picture: PrrPicture): PrrPicLayout {
    const at = (id: string) => graph.node(id);
    const order = graph.nodes().sort((a, b) => at(a).y - at(b).y || at(a).x - at(b).x);
    const row = (id: string) => order.indexOf(id);
    const boxes = new Map<string, PrrPicBox>(), arrows: PrrPicArrow[] = [], rows = new Map<PrrPicture['edges'][number], number>();
    let top = 0, lanes = 0;
    order.forEach((id) => {
      const into = picture.edges.filter((e) => e.to === id);
      const labelled = into.filter((e) => e.label);
      const gap = top ? 28 + LINE * labelled.length : 18;
      labelled.forEach((e, i) => {
        const next = row(e.from) === row(id) - 1;
        arrows.push({ label: e.label, x: next ? WIDE / 2 : WIDE - 4, y: top + 18 + LINE * i, anchor: next ? 'middle' : 'end' });
        if (!next) rows.set(e, top + 22 + LINE * i);
      });
      top += gap;
      boxes.set(id, Object.assign({}, at(id), { x: WIDE / 2, y: top + at(id).height / 2 }));
      top += at(id).height;
    });
    picture.edges.forEach((e) => {
      const from = boxes.get(e.from)!, to = boxes.get(e.to)!;
      if (row(e.to) === row(e.from) + 1) {
        arrows.push({ points: [{ x: WIDE / 2, y: from.y + from.height / 2 }, { x: WIDE / 2, y: to.y - to.height / 2 }] });
      } else {
        const lane = WIDE + 8 + 8 * lanes++;
        // a labelled one turns in under its words, so they are read as its own
        const turn = rows.get(e);
        const end = turn ? [{ x: lane, y: turn }, { x: WIDE / 2, y: turn }, { x: WIDE / 2, y: to.y - to.height / 2 }] : [{ x: lane, y: to.y }, { x: WIDE, y: to.y }];
        arrows.push({ points: [{ x: WIDE, y: from.y }, { x: lane, y: from.y }, ...end] });
      }
    });
    return { width: WIDE + (lanes ? 8 + 8 * lanes : 0), height: top + 8, boxes: order.map((id) => boxes.get(id)!), arrows };
  }

  function spread(graph: PrrDagreGraph): PrrPicLayout {
    const size = graph.graph();
    const arrows = graph.edges().map((key) => {
      const e = graph.edge(key);
      return { points: e.points, label: e.label, x: e.x, y: e.y + 4, anchor: 'middle' };
    });
    return { width: Math.ceil(size.width), height: Math.ceil(size.height), boxes: graph.nodes().map((id) => graph.node(id)), arrows };
  }

  function draw({ width, height, boxes, arrows }: PrrPicLayout, narrow: boolean) {
    // the column starts at x = 0, so its box edges need a pixel either side
    const edge = narrow ? 1 : 0;
    const art = svg('svg', { class: 'pic', viewBox: -edge + ' 0 ' + (width + 2 * edge) + ' ' + height, width: width + 2 * edge, height, role: 'img', 'aria-label': 'Picture of the change, described in the list below' });
    // never shrunk, so its 12px words stay 12px: a wide picture scrolls
    art.style.minWidth = width + 2 * edge + 'px';
    const marker = svg('marker', { id: 'tip', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto' });
    marker.append(svg('path', { d: 'M0 0L8 4L0 8z', class: 'tip' }));
    const defs = svg('defs');
    defs.append(marker);
    art.append(defs);
    arrows.filter((a) => a.points).forEach((a) => {
      const d = a.points!.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('');
      art.append(svg('path', { d, class: 'arrow', 'marker-end': 'url(#tip)' }));
    });
    boxes.forEach((n) => {
      const left = n.x - n.width / 2, top = n.y - n.height / 2;
      art.append(svg('rect', { x: left, y: top, width: n.width, height: n.height, rx: 6, class: n.changed ? 'node new' : 'node' }));
      if (n.changed) art.append(svg('text', { x: left + n.width, y: top - 4, class: 'flag', 'text-anchor': 'end' }, 'Changed'));
      n.lines.forEach((line, i) => art.append(svg('text', { x: n.x, y: top + 22 + i * LINE, class: 'name', 'text-anchor': 'middle' }, line)));
    });
    arrows.filter((a) => a.label).forEach((a) => {
      // a plate behind the words, so no arrow shows between them
      const wide = Math.ceil(a.label!.length * 6.2) + 6;
      art.append(svg('rect', { x: a.x! - (a.anchor === 'end' ? wide - 3 : wide / 2), y: a.y! - 12, width: wide, height: 16, class: 'back' }),
        svg('text', { x: a.x!, y: a.y!, class: 'on', 'text-anchor': a.anchor! }, a.label));
    });
    return art;
  }

  // {element} or null. A picture that cannot be laid out is not shown.
  UI.walkthroughPicture = function (picture: PrrPicture) {
    if (!root.dagre) return null;
    try {
      const graph = new root.dagre.graphlib.Graph({ multigraph: true });
      graph.setGraph({ rankdir: 'TB', nodesep: 28, ranksep: 44, marginx: 8, marginy: 18 });
      graph.setDefaultEdgeLabel(() => ({}));
      picture.nodes.forEach((n) => graph.setNode(n.id, { width: WIDE, height: 20 + LINE * wrap(n.label).length, lines: wrap(n.label), changed: n.changed }));
      picture.edges.forEach((e, i) => graph.setEdge(e.from, e.to, { label: e.label, width: e.label ? e.label.length * 6.5 + 8 : 0, height: e.label ? 16 : 0, labelpos: 'c' }, String(i)));
      root.dagre.layout(graph);
      const art = draw(spread(graph), false);
      const holder = document.createElement('div');
      holder.className = 'picture';
      const text = document.createElement('ul');
      text.className = 'hidden';
      words(picture).forEach((sentence) => { const li = document.createElement('li'); li.textContent = sentence; text.append(li); });
      holder.append(art);
      let narrow = false;
      new ResizeObserver(() => {
        const now = holder.clientWidth > 0 && holder.clientWidth < 480;
        if (now !== narrow) {
          narrow = now;
          holder.replaceChildren(draw(narrow ? column(graph, picture) : spread(graph), narrow));
        }
        scrollable(holder);
      }).observe(holder);
      const element = document.createElement('div');
      element.append(holder, text);
      return { element };
    } catch (e) { return null; }
  };
})(typeof self === 'undefined' ? globalThis : self);
