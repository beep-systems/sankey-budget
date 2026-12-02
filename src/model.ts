import { downloadFile } from './download'

export type Node = { id: string; name: string; note: string; color?: string }
export type Flow = { id: string; source: string; target: string; amount: number; note: string }
export type FlowStagePreference = { name?: string; collapsed?: boolean }
export type Diagram = {
  id: string; name: string; unit: string; nodes: Node[]; flows: Flow[]
  flowStages?: Record<number, FlowStagePreference>
  flowStageOrder?: number[]
}
export type Workspace = { version: 1; activeId: string; diagrams: Diagram[] }
export type Selection = { kind: 'node' | 'flow'; id: string }
export type FlowInput = { source: string; target: string; amount: string }

export const newId = () => crypto.randomUUID()
export const defaultUnit = '€'
export const currencySymbols: ReadonlyMap<string, string> = new Map(Intl.supportedValuesOf('currency').map((code) => {
  const symbol = new Intl.NumberFormat('en', { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol' })
    .formatToParts(0).find((part) => part.type === 'currency')?.value
  return [code, symbol ?? code] as const
}))

export function createDiagram(name: string): Diagram {
  return { id: newId(), name, unit: defaultUnit, nodes: [], flows: [] }
}

const sampleName = 'Sample budget'
const sampleNote = 'Rent and utilities.'
const sampleNodes = ['Salary', 'Budget', 'Side income', 'Housing', 'Expenses', 'Savings']
const sampleFlows = [
  [0, 1, 2400],
  [2, 1, 600],
  [1, 3, 1200],
  [1, 4, 1000],
  [1, 5, 800],
]

export function createWorkspace(): Workspace {
  const diagram = createDiagram(sampleName)
  sampleFlows.forEach(([source, target, amount], index) => {
    setFlow(diagram, `sample-${index}`, { source: sampleNodes[source], target: sampleNodes[target], amount: String(amount) })
  })
  diagram.flows[2].note = sampleNote
  return { version: 1, activeId: diagram.id, diagrams: [diagram] }
}

export function removeDiagram(workspace: Workspace, id: string): Workspace {
  const index = workspace.diagrams.findIndex((diagram) => diagram.id === id)
  if (index < 0) return workspace
  if (workspace.diagrams.length === 1) {
    const diagram = createDiagram('Untitled budget')
    return { version: 1, activeId: diagram.id, diagrams: [diagram] }
  }
  const diagrams = workspace.diagrams.filter((diagram) => diagram.id !== id)
  const activeId = workspace.activeId === id
    ? diagrams[Math.min(index, diagrams.length - 1)].id
    : workspace.activeId
  return { ...workspace, activeId, diagrams }
}

function translateOriginalSample(diagram: Diagram): Diagram {
  const originalNodes = ['Зарплата', 'Бюджет', 'Подработка', 'Жильё', 'Расходы', 'Накопления']
  const originalNote = 'Аренда и коммунальные услуги.'
  const flowsById = new Map(diagram.flows.map((flow) => [flow.id, flow]))
  const nodesById = new Map(diagram.nodes.map((node) => [node.id, node]))
  const names = new Set(diagram.nodes.map((node) => node.name))
  const translated = new Map<string, string>()
  let hasSampleFlow = false

  // Use the bundled flow IDs to recognize default labels even after users edit the example.
  sampleFlows.forEach(([source, target], index) => {
    const flow = flowsById.get(`sample-${index}`)
    if (!flow) return
    hasSampleFlow = true
    for (const [id, originalIndex] of [[flow.source, source], [flow.target, target]] as const) {
      const name = sampleNodes[originalIndex]
      if (nodesById.get(id)?.name === originalNodes[originalIndex] && !names.has(name)) {
        translated.set(id, name)
        names.add(name)
      }
    }
  })
  if (!hasSampleFlow) return diagram
  return {
    ...diagram,
    name: diagram.name === 'Пример бюджета' ? sampleName : diagram.name,
    nodes: diagram.nodes.map((node) => {
      const name = translated.get(node.id)
      return name ? { ...node, name } : node
    }),
    flows: diagram.flows.map((flow) => flow.id === 'sample-2' && flow.note === originalNote
      ? { ...flow, note: sampleNote } : flow),
  }
}

const whole = new Intl.NumberFormat('en-US')
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 2 })

export function displayUnit(unit: string) {
  return currencySymbols.get(unit) ?? unit
}

export function formatAmount(amount: number, unit: string) {
  const absolute = Math.abs(amount)
  const fraction = absolute % 100
  const decimal = fraction ? `.${String(fraction).padStart(2, '0')}` : ''
  return `${amount < 0 ? '−' : ''}${whole.format(Math.floor(absolute / 100))}${decimal}${unit ? `\u00a0${displayUnit(unit)}` : ''}`
}

export function formatShare(amount: number, total: number) {
  return percent.format(amount / total)
}

function parseAmount(text: string) {
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(text.trim())
  if (!match) throw new Error('Enter a positive amount with up to two decimal places.')
  const amount = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  if (amount === 0) throw new Error('The amount must be greater than zero.')
  if (!Number.isSafeInteger(amount)) throw new Error('The amount is too large.')
  return amount
}

function validateFlows(nodes: Node[], flows: Flow[]) {
  const edges = new Map(nodes.map(({ id }) => [id, { next: [] as string[], incoming: 0, stage: 1 }]))
  let total = 0
  for (const { source, target, amount } of flows) {
    const from = edges.get(source)
    const to = edges.get(target)
    if (!from || !to) throw new Error('A flow refers to a missing node.')
    if (source === target) throw new Error('Choose different nodes for the source and target.')
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Invalid flow amount.')
    total += amount
    if (!Number.isSafeInteger(total)) throw new Error('The total flow amount is too large.')
    from.next.push(target)
    to.incoming += 1
  }
  const ready = Array.from(edges).filter(([, edge]) => !edge.incoming).map(([id]) => id)
  for (let index = 0; index < ready.length; index += 1) {
    const source = edges.get(ready[index])!
    for (const target of source.next) {
      const edge = edges.get(target)!
      edge.stage = Math.max(edge.stage, source.stage + 1)
      edge.incoming -= 1
      if (!edge.incoming) ready.push(target)
    }
  }
  if (ready.length !== nodes.length) throw new Error('The flows form a cycle. Change the source or target of one of the flows.')
  return edges
}

export function getFlowStages({ nodes, flows }: Pick<Diagram, 'nodes' | 'flows'>) {
  const edges = validateFlows(nodes, flows)
  return new Map(flows.map(({ id, source }) => [id, edges.get(source)!.stage]))
}

export function orderFlowStages(stages: Iterable<number>, savedOrder: readonly number[] = []): number[] {
  const remaining = new Set(stages)
  const preferred = savedOrder.filter((stage) => remaining.delete(stage))
  return [...preferred, ...Array.from(remaining).sort((a, b) => a - b)]
}

export function orderFlows(diagram: Pick<Diagram, 'nodes' | 'flows' | 'flowStageOrder'>): Flow[] {
  const stages = getFlowStages(diagram)
  const byStage = new Map<number, Flow[]>()
  for (const flow of diagram.flows) {
    const stage = stages.get(flow.id)!
    const group = byStage.get(stage)
    if (group) group.push(flow)
    else byStage.set(stage, [flow])
  }
  return orderFlowStages(byStage.keys(), diagram.flowStageOrder).flatMap((stage) => byStage.get(stage)!)
}

export function reorderFlowStage(diagram: Diagram, stage: number, overStage: number): Diagram {
  if (stage === overStage) return diagram
  const stages = new Set(getFlowStages(diagram).values())
  if (!stages.has(stage) || !stages.has(overStage)) return diagram

  const visible = orderFlowStages(stages, diagram.flowStageOrder)
  const to = visible.indexOf(overStage)
  const fullOrder = new Set([...(diagram.flowStageOrder ?? []), ...visible])
  visible.splice(visible.indexOf(stage), 1)
  visible.splice(to, 0, stage)
  // Keep the slots of absent stages so they can return to their saved position.
  let index = 0
  const flowStageOrder = Array.from(fullOrder, (item) => stages.has(item) ? visible[index++] : item)
  return { ...diagram, flowStageOrder }
}

export function flowStageName(stage: number, preference?: FlowStagePreference) {
  return preference?.name ?? `Stage ${stage}`
}

export function updateFlowStage(diagram: Diagram, stage: number, patch: FlowStagePreference): Diagram {
  const flowStages = { ...diagram.flowStages }
  const preference = { ...flowStages[stage], ...patch }
  const name = preference.name?.trim()
  if (name || preference.collapsed) {
    flowStages[stage] = { name: name || undefined, collapsed: preference.collapsed || undefined }
  } else {
    delete flowStages[stage]
  }
  return { ...diagram, flowStages: Object.keys(flowStages).length ? flowStages : undefined }
}

// Apply a row to a working copy. Existing nodes are matched by their exact trimmed name.
function setFlow(diagram: Diagram, id: string, input: FlowInput) {
  const source = input.source.trim()
  const target = input.target.trim()
  if (!source || !target) throw new Error('Enter a source and a target.')
  const amount = parseAmount(input.amount)
  function nodeId(name: string) {
    const existing = diagram.nodes.find((node) => node.name === name)
    if (existing) return existing.id
    const id = newId()
    diagram.nodes.push({ id, name, note: '' })
    return id
  }
  const index = diagram.flows.findIndex((flow) => flow.id === id)
  const route = { source: nodeId(source), target: nodeId(target), amount }
  if (index < 0) diagram.flows.push({ id, ...route, note: '' })
  else diagram.flows[index] = { ...diagram.flows[index], ...route }
}

export function editFlow(diagram: Diagram, id: string, input: FlowInput) {
  const next = { ...diagram, nodes: [...diagram.nodes], flows: [...diagram.flows] }
  setFlow(next, id, input)
  validateFlows(next.nodes, next.flows)
  return discardUnusedNodes(next)
}

export function removeFlow(diagram: Diagram, id: string) {
  return discardUnusedNodes({ ...diagram, flows: diagram.flows.filter((flow) => flow.id !== id) })
}

function readColor(value: unknown): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Invalid color. Use #RRGGBB.')
  return value.toLowerCase()
}

export function changeNodeColor(diagram: Diagram, id: string, value: string | undefined): Diagram {
  const color = readColor(value)
  return { ...diagram, nodes: diagram.nodes.map((node) => node.id === id ? { ...node, color } : node) }
}

export function reorderFlow(diagram: Diagram, id: string, overId: string): Diagram {
  if (id === overId) return diagram
  const stages = getFlowStages(diagram)
  const stage = stages.get(id)
  if (stage === undefined || stage !== stages.get(overId)) return diagram

  const group = diagram.flows.filter((flow) => stages.get(flow.id) === stage)
  const from = group.findIndex((flow) => flow.id === id)
  const to = group.findIndex((flow) => flow.id === overId)
  const [flow] = group.splice(from, 1)
  group.splice(to, 0, flow)
  let index = 0
  const flows = diagram.flows.map((item) => stages.get(item.id) === stage ? group[index++] : item)
  return { ...diagram, flows }
}

function discardUnusedNodes(diagram: Diagram) {
  const connected = new Set(diagram.flows.flatMap(({ source, target }) => [source, target]))
  return { ...diagram, nodes: diagram.nodes.filter((node) => node.note || connected.has(node.id)) }
}

export function pasteFlows(diagram: Diagram, text: string) {
  const next = { ...diagram, nodes: [...diagram.nodes], flows: [...diagram.flows] }
  text.split(/\r?\n/).forEach((raw, index) => {
    const line = raw.trim()
    if (!line || line.startsWith('//')) return
    const match = /^([^\[\]]+)\[([^\[\]]+)\]([^\[\]]+)$/.exec(line)
    if (!match) throw new Error(`Line ${index + 1} must use the format “Source [Amount] Target”.`)
    try {
      setFlow(next, newId(), { source: match[1], amount: match[2], target: match[3] })
    } catch (error) {
      throw new Error(`Error on line ${index + 1}. ${message(error)}`)
    }
  })
  if (next.flows.length === diagram.flows.length) throw new Error('Enter at least one line with a flow.')
  validateFlows(next.nodes, next.flows)
  return next
}

export function renameNode(diagram: Diagram, id: string, name: string): Diagram {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Enter a node name.')
  if (diagram.nodes.some((node) => node.id !== id && node.name === trimmed)) {
    throw new Error('A node with that name already exists.')
  }
  return { ...diagram, nodes: diagram.nodes.map((node) => node.id === id ? { ...node, name: trimmed } : node) }
}

export function changeNote(diagram: Diagram, { kind, id }: Selection, note: string): Diagram {
  if (kind === 'node') {
    return { ...diagram, nodes: diagram.nodes.map((node) => node.id === id ? { ...node, note } : node) }
  }
  return { ...diagram, flows: diagram.flows.map((flow) => flow.id === id ? { ...flow, note } : flow) }
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'An unexpected error occurred.'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requiredString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value
}

function readNode(value: unknown, legacyColors: ReadonlyMap<string, string>): Node {
  if (!isRecord(value) || !requiredString(value.id) || !requiredString(value.name) || typeof value.note !== 'string') {
    throw new Error('The file contains an invalid node.')
  }
  const color = readColor(value.color) ?? legacyColors.get(value.id)
  return { id: value.id, name: value.name, note: value.note, color }
}

function readFlow(value: unknown, legacyColors: Map<string, string>): Flow {
  if (!isRecord(value) || !requiredString(value.id) || !requiredString(value.source) ||
    !requiredString(value.target) || typeof value.amount !== 'number' || typeof value.note !== 'string') {
    throw new Error('The file contains an invalid flow.')
  }
  // Older exports stored a color per ribbon. The first colored incoming flow supplies the node default.
  const color = readColor(value.color)
  if (color && !legacyColors.has(value.target)) legacyColors.set(value.target, color)
  return { id: value.id, source: value.source, target: value.target, amount: value.amount, note: value.note }
}

function readFlowStagePreferences(value: unknown): Diagram['flowStages'] {
  if (!isRecord(value)) return undefined
  const preferences: NonNullable<Diagram['flowStages']> = {}
  for (const [key, entry] of Object.entries(value)) {
    const stage = Number(key)
    if (!Number.isSafeInteger(stage) || stage < 1 || String(stage) !== key || !isRecord(entry)) continue
    const name = typeof entry.name === 'string' ? entry.name.trim() : ''
    const collapsed = entry.collapsed === true
    if (name || collapsed) preferences[stage] = { name: name || undefined, collapsed: collapsed || undefined }
  }
  return Object.keys(preferences).length ? preferences : undefined
}

function readDiagram(value: unknown): Diagram {
  if (!isRecord(value) || !requiredString(value.id) || !requiredString(value.name) ||
    typeof value.unit !== 'string' || value.unit.trim() !== value.unit ||
    !Array.isArray(value.nodes) || !Array.isArray(value.flows)) {
    throw new Error('Invalid diagram structure.')
  }
  const legacyColors = new Map<string, string>()
  const flows = value.flows.map((flow) => readFlow(flow, legacyColors))
  const nodes = value.nodes.map((node) => readNode(node, legacyColors))
  if (new Set(nodes.map((node) => node.id)).size !== nodes.length ||
    new Set(nodes.map((node) => node.name)).size !== nodes.length ||
    new Set(flows.map((flow) => flow.id)).size !== flows.length) {
    throw new Error('The file contains duplicate IDs or node names.')
  }
  validateFlows(nodes, flows)
  const flowStages = readFlowStagePreferences(value.flowStages)
  const flowStageOrder = Array.isArray(value.flowStageOrder)
    ? [...new Set(value.flowStageOrder.filter((stage): stage is number => Number.isSafeInteger(stage) && stage > 0))]
    : undefined
  return {
    id: value.id, name: value.name, unit: value.unit, nodes, flows,
    ...(flowStages && { flowStages }), ...(flowStageOrder?.length && { flowStageOrder }),
  }
}

export function readWorkspace(text: string): Workspace {
  const value: unknown = JSON.parse(text)
  if (!isRecord(value) || value.version !== 1 || !requiredString(value.activeId) || !Array.isArray(value.diagrams)) {
    throw new Error('Unrecognized workspace format.')
  }
  const diagrams = value.diagrams.map(readDiagram)
  if (new Set(diagrams.map((diagram) => diagram.id)).size !== diagrams.length ||
    !diagrams.some((diagram) => diagram.id === value.activeId)) {
    throw new Error('Invalid diagram list in the saved workspace.')
  }
  return { version: 1, activeId: value.activeId, diagrams: diagrams.map(translateOriginalSample) }
}

export function importDiagram(text: string): Diagram {
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('The file contains invalid JSON.')
  }
  if (!isRecord(value) || value.version !== 1) throw new Error('Unsupported diagram file version.')
  return { ...readDiagram(value.diagram), id: newId() }
}

export function downloadDiagram(diagram: Diagram) {
  const blob = new Blob([JSON.stringify({ version: 1, diagram }, null, 2)], { type: 'application/json' })
  downloadFile(blob, diagram.name, 'json')
}
