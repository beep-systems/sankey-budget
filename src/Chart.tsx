import { sankey } from 'd3-sankey'
import type { SankeyLink, SankeyNode } from 'd3-sankey'
import { ChartNoAxesCombined, Grip, Hash, Heading, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, RefObject } from 'react'
import type { ChartSettingsValues } from './ChartSettings'
import { flowStageName, formatAmount, orderFlows } from './model'
import type { Diagram, Flow, Node, Selection } from './model'

const colors = ['#5573e8', '#8b72da', '#3674d8', '#098e80', '#5a73d9', '#ba7637', '#a75d9d', '#4184a0']
const backgroundDotsKey = 'sankey-workbench:background-dots'
const stageHeadingsKey = 'sankey-workbench:stage-headings'
const nodeValuesKey = 'sankey-workbench:node-values'
const nodeWidth = 13
const nodeNameFontSize = 14
const nodeValueFontSize = 12
const nodeValueSeparator = '\u00a0·\u00a0'
const stageFontSize = 13
const stageFontWeight = 650
const chartTopMargin = 78
const chartBottomMargin = 43
const minZoom = 50
const maxZoom = 300
const zoomStep = 25
const panThreshold = 5
type Point = { x: number; y: number }
type ZoomView = { percent: number; anchor?: { diagram: Point; viewport: Point } }
type ChartNode = Node & { layer?: number }
type ChartFlow = Omit<Flow, 'source' | 'target'>
type PositionedLink = SankeyLink<ChartNode, ChartFlow> & {
  source: SankeyNode<ChartNode, ChartFlow>
  target: SankeyNode<ChartNode, ChartFlow>
}

function nodeCaption(name: string) {
  return name.length > 19 ? `${name.slice(0, 18)}…` : name
}

function measureChartLabels(nodes: SankeyNode<ChartNode, ChartFlow>[], layerCount: number, unit: string | undefined,
  stageTitles: string[] | undefined) {
  const context = document.createElement('canvas').getContext('2d')
  const fontFamily = getComputedStyle(document.documentElement).fontFamily
  const widths = Array<number>(layerCount).fill(0)
  if (unit !== undefined) {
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
  }
  if (stageTitles) {
    if (context) context.font = `${stageFontWeight} ${stageFontSize}px ${fontFamily}`
    stageTitles.forEach((title, layer) => {
      widths[layer] = Math.max(widths[layer], context?.measureText(title).width ?? title.length * stageFontSize)
    })
  }
  return widths
}

function layout(diagramNodes: Node[], diagramFlows: Flow[], availableWidth: number, labelUnit: string | undefined,
  spacing: number, heightPercent: number, stagePreferences: Diagram['flowStages'] | false) {
  const nodeOrder = new Map<string, number>()
  for (const { source, target } of diagramFlows) {
    if (!nodeOrder.has(source)) nodeOrder.set(source, nodeOrder.size)
    if (!nodeOrder.has(target)) nodeOrder.set(target, nodeOrder.size)
  }
  const nodes = diagramNodes.filter((node) => nodeOrder.has(node.id)).map((node) => ({ ...node }))
  const links = diagramFlows.map((flow) => ({ ...flow, value: flow.amount }))
  const calculate = sankey<ChartNode, ChartFlow>()
    .nodeId((node) => node.id)
    .nodeWidth(nodeWidth)
    .nodePadding(spacing)
    .nodeSort((a, b) => nodeOrder.get(a.id)! - nodeOrder.get(b.id)!)
    .linkSort(null)
  const overview = calculate.iterations(0).extent([[0, 0], [1000, Math.max(460, nodes.length * 65)]])({ nodes, links })
  const layers = new Map<number, number>()
  for (const node of overview.nodes) {
    const layer = node.layer!
    layers.set(layer, (layers.get(layer) ?? 0) + 1)
  }
  const stageTitles = stagePreferences === false ? undefined : Array.from({ length: layers.size }, (_, layer) =>
    layer === layers.size - 1 ? 'Targets' : flowStageName(layer + 1, stagePreferences?.[layer + 1]),
  )
  let left = 85
  let right = 85
  let width = Math.max(availableWidth, (layers.size - 1) * 145 + 172)
  if (labelUnit !== undefined || stageTitles) {
    const labelWidths = measureChartLabels(overview.nodes, layers.size, labelUnit, stageTitles)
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
  return { ...graph, links: graph.links as PositionedLink[], width, height, stageTitles }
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

function useChartZoom(canvasRef: RefObject<HTMLDivElement | null>, svgRef: RefObject<SVGSVGElement | null>, enabled: boolean) {
  const [view, setView] = useState<ZoomView>({ percent: 100 })

  const changeZoom = useCallback((update: (percent: number) => number, pointer?: Point) => {
    const canvas = canvasRef.current
    const svg = svgRef.current
    if (!canvas || !svg) return

    const canvasBounds = canvas.getBoundingClientRect()
    const svgBounds = svg.getBoundingClientRect()
    if (svgBounds.width === 0 || svgBounds.height === 0) return

    const viewport = pointer
      ? { x: pointer.x - canvasBounds.left, y: pointer.y - canvasBounds.top }
      : { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }
    const diagram = {
      x: Math.max(0, Math.min(1, (canvasBounds.left + viewport.x - svgBounds.left) / svgBounds.width)),
      y: Math.max(0, Math.min(1, (canvasBounds.top + viewport.y - svgBounds.top) / svgBounds.height)),
    }

    setView((previous) => {
      const percent = Math.max(minZoom, Math.min(maxZoom, update(previous.percent)))
      return percent === previous.percent ? previous : { percent, anchor: { diagram, viewport } }
    })
  }, [canvasRef, svgRef])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const svg = svgRef.current
    if (!canvas || !svg || !view.anchor) return

    const { diagram, viewport } = view.anchor
    const canvasBounds = canvas.getBoundingClientRect()
    const svgBounds = svg.getBoundingClientRect()
    canvas.scrollLeft += svgBounds.left - canvasBounds.left + svgBounds.width * diagram.x - viewport.x
    canvas.scrollTop += svgBounds.top - canvasBounds.top + svgBounds.height * diagram.y - viewport.y
  }, [canvasRef, svgRef, view])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!enabled || !canvas) return

    const onWheel = (event: WheelEvent) => {
      const mode = event.deltaMode
      if (!event.ctrlKey || !event.deltaY) return
      event.preventDefault()
      const unit = mode === WheelEvent.DOM_DELTA_LINE ? 16
        : mode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1
      const factor = Math.exp(-event.deltaY * unit * 0.002)
      changeZoom((percent) => percent * factor, { x: event.clientX, y: event.clientY })
    }

    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [canvasRef, changeZoom, enabled])

  return { zoom: view.percent, changeZoom }
}

function useChartPan(canvasRef: RefObject<HTMLDivElement | null>, svgRef: RefObject<SVGSVGElement | null>, enabled: boolean) {
  useEffect(() => {
    const canvas = canvasRef.current
    const svg = svgRef.current
    if (!enabled || !canvas || !svg) return

    let gesture: { pointerId: number; point: Point; remainder: Point; dragging: boolean } | undefined
    let suppressClick = false
    const canPan = () => canvas.scrollWidth > canvas.clientWidth || canvas.scrollHeight > canvas.clientHeight

    const stop = () => {
      if (!gesture) return
      const { pointerId } = gesture
      gesture = undefined
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', stop)
      canvas.removeEventListener('lostpointercapture', end)
      canvas.removeAttribute('data-panning')
      if (canvas.hasPointerCapture(pointerId)) canvas.releasePointerCapture(pointerId)
    }

    const move = (event: PointerEvent) => {
      if (gesture?.pointerId !== event.pointerId) return
      if (!(event.buttons & 1)) {
        stop()
        return
      }

      const dx = event.clientX - gesture.point.x
      const dy = event.clientY - gesture.point.y
      if (!gesture.dragging) {
        if (Math.hypot(dx, dy) < panThreshold) return
        canvas.setPointerCapture(event.pointerId)
        gesture.dragging = true
        suppressClick = true
        canvas.setAttribute('data-panning', '')
      }

      const left = Math.max(0, Math.min(canvas.scrollWidth - canvas.clientWidth, canvas.scrollLeft - dx + gesture.remainder.x))
      const top = Math.max(0, Math.min(canvas.scrollHeight - canvas.clientHeight, canvas.scrollTop - dy + gesture.remainder.y))
      canvas.scrollLeft = left
      canvas.scrollTop = top
      // Carry fractional pointer movement that the scroll position rounded off.
      gesture.remainder = { x: left - canvas.scrollLeft, y: top - canvas.scrollTop }
      gesture.point = { x: event.clientX, y: event.clientY }
    }

    const end = (event: PointerEvent) => {
      if (gesture?.pointerId === event.pointerId) stop()
    }

    const start = (event: PointerEvent) => {
      if (gesture) return
      suppressClick = false
      if (event.pointerType !== 'mouse' || event.button !== 0 || !canPan()) return

      const bounds = canvas.getBoundingClientRect()
      if (event.clientX < bounds.left || event.clientX >= bounds.left + canvas.clientWidth ||
        event.clientY < bounds.top || event.clientY >= bounds.top + canvas.clientHeight) return

      gesture = {
        pointerId: event.pointerId,
        point: { x: event.clientX, y: event.clientY },
        remainder: { x: 0, y: 0 },
        dragging: false,
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
      window.addEventListener('blur', stop)
      canvas.addEventListener('lostpointercapture', end)
    }

    const guardClick = (event: MouseEvent) => {
      if (!suppressClick || !event.detail) return
      suppressClick = false
      event.preventDefault()
      event.stopPropagation()
    }

    const updatePannable = () => {
      const pannable = canPan()
      canvas.toggleAttribute('data-pannable', pannable)
      if (!pannable) stop()
    }
    const observer = new ResizeObserver(updatePannable)
    observer.observe(canvas)
    observer.observe(svg)
    updatePannable()
    canvas.addEventListener('pointerdown', start)
    canvas.addEventListener('click', guardClick, true)
    return () => {
      stop()
      observer.disconnect()
      canvas.removeAttribute('data-pannable')
      canvas.removeEventListener('pointerdown', start)
      canvas.removeEventListener('click', guardClick, true)
    }
  }, [canvasRef, svgRef, enabled])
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

  const { nodes, flows, flowStageOrder, unit } = diagram
  const orderedFlows = useMemo(() => orderFlows({ nodes, flows, flowStageOrder }), [nodes, flows, flowStageOrder])
  const labelUnit = unit.length > 12 ? `${unit.slice(0, 11)}…` : unit
  const stagePreferences = showStageHeadings ? diagram.flowStages : false
  const graph = useMemo(() => orderedFlows.length
    ? layout(nodes, orderedFlows, width, showNodeValues ? labelUnit : undefined, spacing, heightPercent, stagePreferences) : null,
    [nodes, orderedFlows, width, showNodeValues, labelUnit, spacing, heightPercent, stagePreferences])
  const { zoom, changeZoom } = useChartZoom(canvas, svgRef, !!graph)
  useChartPan(canvas, svgRef, !!graph)
  const zoomLabel = `${Math.round(zoom)}%`
  const canvasStyle = graph ? {
    '--chart-natural-height': `${graph.height}px`,
    '--chart-display-width': `${graph.width * zoom / 100}px`,
    '--chart-display-height': `${graph.height * zoom / 100}px`,
  } as CSSProperties : undefined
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
        <div className="chart-zoom" role="group" aria-label="Diagram zoom">
          <button type="button" className="button" aria-label="Zoom out" title="Zoom out"
            disabled={!graph || zoom <= minZoom} onClick={() => changeZoom((percent) => percent - zoomStep)}>
            <Minus size={16} aria-hidden="true" />
          </button>
          <button type="button" className="button chart-zoom-value" aria-label={`Reset zoom. Current zoom ${zoomLabel}`}
            title="Reset zoom to 100%" disabled={!graph} onClick={() => changeZoom(() => 100)}>{zoomLabel}</button>
          <button type="button" className="button" aria-label="Zoom in" title="Zoom in"
            disabled={!graph || zoom >= maxZoom} onClick={() => changeZoom((percent) => percent + zoomStep)}>
            <Plus size={16} aria-hidden="true" />
          </button>
          <span className="chart-zoom-status" role="status">{`Zoom ${zoomLabel}`}</span>
        </div>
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
    <div className={showBackgroundDots ? 'chart-canvas has-background-dots' : 'chart-canvas'} ref={canvas}
      style={canvasStyle} role="region" aria-label="Diagram viewport" tabIndex={graph ? 0 : undefined}>
      {graph ? <svg ref={svgRef} className="sankey" width={graph.width} height={graph.height}
        viewBox={`0 0 ${graph.width} ${graph.height}`} role="group" aria-label="Flow diagram">
        <defs>
          {graph.links.map((link, index) => <linearGradient id={`${gradientPrefix}-${index}`} key={link.id}
            gradientUnits="userSpaceOnUse" x1={link.source.x1} x2={link.target.x0} y1={0} y2={0}>
            <stop offset="0%" stopColor={colors[link.source.index! % colors.length]} />
            <stop offset="100%" stopColor={colors[link.target.index! % colors.length]} />
          </linearGradient>)}
        </defs>
        {graph.stageTitles && <g className="chart-stages" aria-hidden="true">
          {graph.stageTitles.map((title, layer) => {
            const node = graph.nodes.find((item) => item.layer === layer)!
            return <text key={layer} textAnchor="middle" fontSize={stageFontSize} fontWeight={stageFontWeight}
              x={(node.x0! + node.x1!) / 2} y={30}>{title}</text>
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
