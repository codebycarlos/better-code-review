// The picture in the Summary: our own SVG, laid out by dagre (vendor/dagre). The list under it says the same in words.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const NS = 'http://www.w3.org/2000/svg';
  const WIDE = 200, LINE = 16, CHARS = 26;

  function svg(tag, attrs, text) {
    const node = document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => node.setAttribute(k, v));
    if (text) node.textContent = text;
    return node;
  }

  function wrap(label) {
    const lines = [''];
    label.split(/\s+/).flatMap((w) => w.match(new RegExp('.{1,' + CHARS + '}', 'g')) || []).forEach((word) => {
      const last = lines[lines.length - 1];
      const fits = last.length + word.length < CHARS;
      if (!last) lines[0] = word;
      else if (fits) lines[lines.length - 1] = last + ' ' + word;
      else lines.push(word);
    });
    return lines;
  }

  function words(picture) {
    const name = (id) => picture.nodes.find((n) => n.id === id);
    const said = (n) => n.label + (n.changed ? ' (new)' : '');
    const arrows = picture.edges.map((e) => said(name(e.from)) + (e.label ? ', ' + e.label + ', ' : ' goes to ') + (e.label ? 'to ' : '') + said(name(e.to)) + '.');
    return arrows;
  }

  // {element} or null. A picture that cannot be laid out is not shown.
  UI.walkthroughPicture = function (picture) {
    if (!root.dagre) return null;
    try {
      const graph = new root.dagre.graphlib.Graph({ multigraph: true });
      graph.setGraph({ rankdir: 'TB', nodesep: 28, ranksep: 44, marginx: 8, marginy: 18 });
      graph.setDefaultEdgeLabel(() => ({}));
      picture.nodes.forEach((n) => graph.setNode(n.id, { width: WIDE, height: 20 + LINE * wrap(n.label).length, lines: wrap(n.label), changed: n.changed }));
      picture.edges.forEach((e, i) => graph.setEdge(e.from, e.to, { label: e.label, width: e.label ? e.label.length * 6.5 + 8 : 0, height: e.label ? 16 : 0, labelpos: 'c' }, String(i)));
      root.dagre.layout(graph);
      const size = graph.graph();
      const width = Math.ceil(size.width), height = Math.ceil(size.height);
      const art = svg('svg', { class: 'pic', viewBox: '0 0 ' + width + ' ' + height, width, height, role: 'img', 'aria-label': 'Picture of the change. ' + words(picture).join(' ') });
      // A wide picture shrinks only so far, then scrolls
      art.style.minWidth = Math.round(width * 0.7) + 'px';
      const marker = svg('marker', { id: 'tip', viewBox: '0 0 8 8', refX: 7, refY: 4, markerWidth: 7, markerHeight: 7, orient: 'auto' });
      marker.append(svg('path', { d: 'M0 0L8 4L0 8z', class: 'tip' }));
      const defs = svg('defs');
      defs.append(marker);
      art.append(defs);
      const labels = [];
      graph.edges().forEach((key) => {
        const edge = graph.edge(key);
        const d = edge.points.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('');
        art.append(svg('path', { d, class: 'arrow', 'marker-end': 'url(#tip)' }));
        if (edge.label) labels.push(svg('text', { x: edge.x, y: edge.y + 4, class: 'on', 'text-anchor': 'middle' }, edge.label));
      });
      graph.nodes().forEach((id) => {
        const n = graph.node(id);
        const left = n.x - n.width / 2, top = n.y - n.height / 2;
        art.append(svg('rect', { x: left, y: top, width: n.width, height: n.height, rx: 6, class: n.changed ? 'node new' : 'node' }));
        if (n.changed) art.append(svg('text', { x: left + n.width, y: top - 4, class: 'flag', 'text-anchor': 'end' }, 'New'));
        n.lines.forEach((line, i) => art.append(svg('text', { x: n.x, y: top + 22 + i * LINE, class: 'name', 'text-anchor': 'middle' }, line)));
      });
      art.append(...labels);
      const holder = document.createElement('div');
      holder.className = 'picture';
      holder.tabIndex = 0;
      holder.setAttribute('role', 'group');
      holder.setAttribute('aria-label', 'Picture, scrolls sideways when narrow');
      const text = document.createElement('ul');
      text.className = 'hidden';
      words(picture).forEach((sentence) => { const li = document.createElement('li'); li.textContent = sentence; text.append(li); });
      holder.append(art);
      const element = document.createElement('div');
      element.append(holder, text);
      return { element };
    } catch (e) { return null; }
  };
})(typeof self === 'undefined' ? globalThis : self);
