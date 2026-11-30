import { sankey } from 'd3-sankey'
import type { SankeyLink, SankeyNode } from 'd3-sankey'
import { ChartNoAxesCombined, Grip, Hash, Heading } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import type { ChartSettingsValues } from './ChartSettings'
import { formatAmount } from './model'
import type { Diagram, Flow, Node, Selection } from './model'

const colors = ['#5573e8', '#8b72da', '#3674d8', '#098e80', '#5a73d9', '#ba7637', '#a75d9d', '#4184a0']
const backgroundDotsKey = 'sankey-workbench:background-dots'
const stageHeadingsKey = 'sankey-workbench:stage-headings'
const nodeValuesKey = 'sankey-workbench:node-values'
const nodeWidth = 13
const nodeNameFontSize = 14
const nodeValueFontSize = 12
const nodeValueSeparator = '\u00a0·\u00a0'
const chartTopMargin = 78
const chartBottomMargin = 43
type ChartNode = Node & { layer?: number }
type ChartFlow = Omit<Flow, 'source' | 'target'>
type PositionedLink = SankeyLink<ChartNode, ChartFlow> & {
  source: SankeyNode<ChartNode, ChartFlow>
  target: SankeyNode<ChartNode, ChartFlow>
}

function nodeCaption(name: string) {
  return name.length > 19 ? `${name.slice(0, 18)}…` : name
}

function measureNodeLabels(nodes: SankeyNode<ChartNode, ChartFlow>[], layerCount: number, unit: string) {
  const context = document.createElement('canvas').getContext('2d')
  const fontFamily = getComputedStyle(document.documentElement).fontFamily
  const widths = Array<number>(layerCount).fill(0)
  for (const node of nodes) {
    const caption = nodeCaption(node.name)
    const value = nodeValueSeparator + formatAmount(node.value!, unit)
    let width = caption.length * nodeNameFontSize + value.length * nodeValueFontSize
    if (context) {
      context.font = `720 ${nodeNameFontSize}px ${fontFamily}`
      const captionWidth = context.measureText(caption).width
      context.font = `500 ${nodeValueFontSize}px ${fontFamily}`
      width = captionWidth + context.measureText(value).width
    }
    const layer = node.layer!
    widths[layer] = Math.max(widths[layer], width)
  }
  return widths
}

function layout(diagramNodes: Node[], diagramFlows: Flow[], availableWidth: number, labelUnit: string | undefined,
  spacing: number, heightPercent: number) {
  const connected = new Set(diagramFlows.flatMap(({ source, target }) => [source, target]))
  const nodes = diagramNodes.filter((node) => connected.has(node.id)).map((node) => ({ ...node }))
  const links = diagramFlows.map((flow) => ({ ...flow, value: flow.amount }))
  const calculate = sankey<ChartNode, ChartFlow>()
    .nodeId((node) => node.id)
    .nodeWidth(nodeWidth)
    .nodePadding(spacing)
    .nodeSort(null)
  const overview = calculate.iterations(0).extent([[0, 0], [1000, Math.max(460, nodes.length * 65)]])({ nodes, links })
  const layers = new Map<number, number>()
  for (const node of overview.nodes) {
    const layer = node.layer!
    layers.set(layer, (layers.get(layer) ?? 0) + 1)
  }
  let left = 85
  let right = 85
  let width = Math.max(availableWidth, (layers.size - 1) * 145 + 172)
  if (labelUnit !== undefined) {
    const labelWidths = measureNodeLabels(overview.nodes, layers.size, labelUnit)
    left = Math.max(left, Math.ceil(labelWidths[0] / 2) + 6)
    right = Math.max(right, Math.ceil(labelWidths[labelWidths.length - 1] / 2) + 6)
    let columnGap = 145
    for (let layer = 1; layer < labelWidths.length; layer += 1) {
      columnGap = Math.max(columnGap, (labelWidths[layer - 1] + labelWidths[layer]) / 2 + 12)
    }
    width = Math.max(width, Math.ceil(left + right + nodeWidth + (layers.size - 1) * columnGap))
  }
  const largestColumn = Math.max(...layers.values())
  const autoHeight = Math.max(376, 106 + largestColumn * 74)
  // Reserve drawable height in addition to the requested gaps, even at the shortest setting.
  const minimumHeight = chartTopMargin + chartBottomMargin + (largestColumn - 1) * spacing + largestColumn * 12
  const height = Math.max(Math.round(autoHeight * heightPercent / 100), minimumHeight)
  const graph = calculate.iterations(6).extent([[left, chartTopMargin], [width - right, height - chartBottomMargin]])({ nodes, links })
  // The layout resolves the endpoint IDs to positioned nodes.
  return { ...graph, links: graph.links as PositionedLink[], width, height, layerCount: layers.size }
}

function activate(event: KeyboardEvent<SVGGElement>, select: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    select()
  }
}

function flowPaths(link: PositionedLink, curviness: number) {
  const left = link.source.x1!
  const right = link.target.x0!
  const offset = (right - left) * curviness / 100
  const leftControl = left + offset
  const rightControl = right - offset
  const half = link.width! / 2
  const start = link.y0!
  const end = link.y1!
  const startTop = start - half
  const startBottom = start + half
  const endTop = end - half
  const endBottom = end + half
  return {
    center: `M${left},${start} C${leftControl},${start} ${rightControl},${end} ${right},${end}`,
    ribbon: `M${left},${startTop} C${leftControl},${startTop} ${rightControl},${endTop} ${right},${endTop}
      L${right},${endBottom} C${rightControl},${endBottom} ${leftControl},${startBottom} ${left},${startBottom} Z`,
  }
}

function useChartDisplayOption(key: string, defaultValue: boolean): [boolean, () => void] {
  const [enabled, setEnabled] = useState(() => {
    try {
      const stored = localStorage.getItem(key)
      return stored === 'on' || (stored !== 'off' && defaultValue)
    } catch {
      return defaultValue
    }
  })

  function toggle() {
    const next = !enabled
    setEnabled(next)
    try {
      localStorage.setItem(key, next ? 'on' : 'off')
    } catch {
      // The toggle still works when browser storage is blocked.
    }
  }

  return [enabled, toggle]
}

export default function Chart({ diagram, selection, onSelect, svgRef, settings, onHeightChange }: {
  diagram: Diagram; selection: Selection | null; onSelect: (value: Selection) => void
  svgRef: RefObject<SVGSVGElement | null>; settings: ChartSettingsValues; onHeightChange: (height: number | undefined) => void
}) {
  const canvas = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(560)
  const [showBackgroundDots, toggleBackgroundDots] = useChartDisplayOption(backgroundDotsKey, true)
  const [showStageHeadings, toggleStageHeadings] = useChartDisplayOption(stageHeadingsKey, false)
  const [showNodeValues, toggleNodeValues] = useChartDisplayOption(nodeValuesKey, true)
  const { spacing, heightPercent, curviness } = settings
  const gradientPrefix = useId()
  useEffect(() => {
    const element = canvas.current!
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const { nodes, flows, unit } = diagram
  const labelUnit = unit.length > 12 ? `${unit.slice(0, 11)}…` : unit
  const graph = useMemo(() => flows.length
    ? layout(nodes, flows, width, showNodeValues ? labelUnit : undefined, spacing, heightPercent) : null,
    [nodes, flows, width, showNodeValues, labelUnit, spacing, heightPercent])
  const renderedHeight = graph?.height
  useLayoutEffect(() => onHeightChange(renderedHeight), [onHeightChange, renderedHeight])
  const selectedFlow = selection?.kind === 'flow' ? diagram.flows.find(({ id }) => id === selection.id) : undefined

  return <section className="panel chart-panel" aria-labelledby="diagram-heading">
    <div className="panel-header chart-header">
      <div className="heading-group">
        <span className="panel-icon"><ChartNoAxesCombined size={17} /></span>
        <h2 id="diagram-heading">Diagram</h2>
      </div>
      <div className="chart-actions">
        <button className="button" type="button" aria-label="Background dots"
          title="Background dots" aria-pressed={showBackgroundDots} onClick={toggleBackgroundDots}>
          <Grip size={16} aria-hidden="true" />
        </button>
        <button className="button" type="button" aria-label="Stage headings"
          title="Stage headings" aria-pressed={showStageHeadings} onClick={toggleStageHeadings}>
          <Heading size={16} aria-hidden="true" />
        </button>
        <button className="button" type="button" aria-label="Node values"
          title="Node values" aria-pressed={showNodeValues} onClick={toggleNodeValues}>
          <Hash size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
    <div className={showBackgroundDots ? 'chart-canvas has-background-dots' : 'chart-canvas'} ref={canvas}>
      {graph ? <svg ref={svgRef} className="sankey" width={graph.width} height={graph.height} role="group" aria-label="Flow diagram">
        <defs>
          {graph.links.map((link, index) => <linearGradient id={`${gradientPrefix}-${index}`} key={link.id}
            gradientUnits="userSpaceOnUse" x1={link.source.x1} x2={link.target.x0} y1={0} y2={0}>
            <stop offset="0%" stopColor={colors[link.source.index! % colors.length]} />
            <stop offset="100%" stopColor={colors[link.target.index! % colors.length]} />
          </linearGradient>)}
        </defs>
        {showStageHeadings && <g className="chart-stages" aria-hidden="true">
          {Array.from({ length: graph.layerCount }, (_, layer) => {
            const node = graph.nodes.find((item) => item.layer === layer)!
            const title = layer === 0 ? 'Sources' : layer === graph.layerCount - 1 ? 'Targets' : `Stage ${layer + 1}`
            return <text key={layer} textAnchor="middle" x={(node.x0! + node.x1!) / 2} y={30}>{title}</text>
          })}
        </g>}
        {graph.links.map((link, index) => {
          const current = { kind: 'flow', id: link.id } as const
          const selected = selection?.kind === 'flow' && selection.id === link.id
          const related = selection?.kind === 'node' && (selection.id === link.source.id || selection.id === link.target.id)
          const label = `${link.source.name} → ${link.target.name}, ${formatAmount(link.amount, diagram.unit)}`
          const paths = flowPaths(link, curviness)
          return <g key={link.id} className="chart-flow"
            role="button" tabIndex={0} aria-label={label} aria-pressed={selected}
            onClick={() => onSelect(current)} onKeyDown={(event) => activate(event, () => onSelect(current))}>
            <title>{label}</title>
            <path className="flow-hit" d={paths.center} strokeWidth={Math.max(link.width!, 12)} />
            <path className="flow-shape" d={paths.ribbon} fill={`url(#${gradientPrefix}-${index})`}
              opacity={selected ? .73 : related ? .49 : .28} />
          </g>
        })}
        {graph.nodes.map((node, index) => {
          const current = { kind: 'node', id: node.id } as const
          const selected = selection?.kind === 'node' && selection.id === node.id
          const related = selectedFlow?.source === node.id || selectedFlow?.target === node.id
          return <g key={node.id} className={`chart-node ${selected || related ? 'is-emphasized' : ''}`}
            role="button" tabIndex={0} aria-label={`Node ${node.name}`} aria-pressed={selected}
            onClick={() => onSelect(current)} onKeyDown={(event) => activate(event, () => onSelect(current))}>
            <title>{node.name} · {formatAmount(node.value!, diagram.unit)}</title>
            <rect className="node-mark" x={node.x0} y={node.y0} width={nodeWidth}
              height={Math.max(1, node.y1! - node.y0!)} rx={3} fill={colors[index % colors.length]} />
            <text textAnchor="middle" fontSize={nodeNameFontSize} x={(node.x0! + node.x1!) / 2} y={node.y0! - 11}>
              {nodeCaption(node.name)}
              {showNodeValues && <tspan className="node-value" fontSize={nodeValueFontSize} fontWeight={500}>
                {nodeValueSeparator}{formatAmount(node.value!, labelUnit)}
              </tspan>}
            </text>
          </g>
        })}
      </svg> : <div className="chart-empty">
        <span className="empty-icon"><ChartNoAxesCombined size={26} /></span>
        <h3>No flows yet</h3>
        <p>Enter a source, target, and amount to add a flow.</p>
      </div>}
    </div>
  </section>
}
