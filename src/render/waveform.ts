import * as d3 from 'd3';

const WINDOW_MS = 9000;
const CAP = 720;

interface Sample {
  t: number;
  v: number;
}

/** Bottom strip: recent mic amplitude as a chunky d3 area chart + pop ticks. */
export class Waveform {
  private samples: Sample[] = [];
  private popTimes: number[] = [];
  private path!: d3.Selection<SVGPathElement, unknown, null, undefined>;
  private area!: d3.Selection<SVGPathElement, unknown, null, undefined>;
  private ticks!: d3.Selection<SVGGElement, unknown, null, undefined>;
  private base!: d3.Selection<SVGLineElement, unknown, null, undefined>;
  private w = 0;
  private h = 0;

  constructor(private svg: SVGSVGElement) {
    this.svg.innerHTML = '';
    this.area = d3.select(this.svg).append('path').attr('fill', 'var(--accent)').attr('fill-opacity', 0.3).attr('stroke', 'none');
    this.path = d3.select(this.svg).append('path').attr('fill', 'none').attr('stroke', 'var(--accent)').attr('stroke-width', 2.5).attr('shape-rendering', 'crispEdges');
    this.ticks = d3.select(this.svg).append('g').attr('stroke', 'var(--accent)').attr('stroke-width', 2).attr('shape-rendering', 'crispEdges');
    this.base = d3
      .select(this.svg)
      .append('line')
      .attr('stroke', 'var(--line)')
      .attr('stroke-width', 1)
      .attr('shape-rendering', 'crispEdges');
  }

  push(peak: number, atMs: number): void {
    this.samples.push({ t: atMs, v: Math.min(1, peak) });
    if (this.samples.length > CAP) this.samples.splice(0, this.samples.length - CAP);
  }

  markPop(atMs: number): void {
    this.popTimes.push(atMs);
  }

  clear(): void {
    this.samples = [];
    this.popTimes = [];
  }

  draw(): void {
    const w = this.svg.clientWidth;
    const h = this.svg.clientHeight;
    if (!w || !h) return;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    const last = this.samples.length ? this.samples[this.samples.length - 1].t : 0;
    const x = d3.scaleLinear().domain([last - WINDOW_MS, last]).range([0, w]);
    const y = d3.scaleLinear().domain([0, 1]).range([h, 1]);

    this.base.attr('x1', 0).attr('x2', w).attr('y1', h - 0.5).attr('y2', h - 0.5);

    const line = d3.line<Sample>().x((d) => x(d.t)).y((d) => y(d.v)).curve(d3.curveStepAfter);
    const area = d3.area<Sample>().x((d) => x(d.t)).y1((d) => y(d.v)).y0(h).curve(d3.curveStepAfter);
    const pts = this.samples.filter((s) => s.t >= last - WINDOW_MS);
    this.path.attr('d', pts.length ? line(pts) : null);
    this.area.attr('d', pts.length ? area(pts) : null);

    const visible = this.popTimes.filter((t) => t >= last - WINDOW_MS);
    const sel = this.ticks.selectAll<SVGLineElement, number>('line').data(visible);
    sel.exit().remove();
    sel
      .enter()
      .append('line')
      .merge(sel)
      .attr('x1', (t) => x(t))
      .attr('x2', (t) => x(t))
      .attr('y1', h * 0.15)
      .attr('y2', h);
  }
}
