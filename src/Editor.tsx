import { closestCenter, DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, useSensor, useSensors } from '@dnd-kit/core'
import type { CollisionDetection, KeyboardCoordinateGetter } from '@dnd-kit/core'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { ArrowRight, Braces, ChevronDown, GripVertical, List, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import PanelHeader from './PanelHeader'
import type { PanelControls } from './PanelHeader'
import { changeNodeColor, displayUnit, editFlow, flowStageName, formatAmount, getFlowStages, message, newId, orderFlowStages, pasteFlows, removeFlow, reorderFlow, reorderFlowStage, updateFlowStage } from './model'
import type { Diagram, Flow, FlowInput, FlowStagePreference, Node, Selection } from './model'

type Draft = { input: FlowInput; error?: string }

function useListSensors(coordinateGetter: KeyboardCoordinateGetter = sortableKeyboardCoordinates) {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  )
}

function listCollision(ids: readonly (string | number)[], contentRef: RefObject<HTMLDivElement | null>): CollisionDetection {
  return (args) => {
    const pointer = args.pointerCoordinates
    if (!pointer) return closestCenter(args)
    const content = contentRef.current?.getBoundingClientRect()
    const first = args.droppableRects.get(ids[0])
    const last = args.droppableRects.get(ids[ids.length - 1])
    if (!content || !first || !last || pointer.x < first.left || pointer.x > first.right ||
      pointer.y < Math.max(first.top, content.top) || pointer.y > Math.min(last.bottom, content.bottom)) return []

    const hits = pointerWithin(args)
    return hits.length ? hits : closestCenter(args)
  }
}

function TargetColor({ target, color, onChange }: {
  target: Node; color: string; onChange: (color?: string) => void
}) {
  const picker = useRef<HTMLInputElement>(null)
  const label = `Target node color: ${target.name}`
  return <div className="ribbon-color">
    <label className="ribbon-swatch" title={label} style={{ backgroundColor: color }}>
      <input ref={picker} type="color" aria-label={label} value={color}
        onChange={(event) => onChange(event.target.value)} />
    </label>
    {target.color && <button type="button" className="icon-button" title="Reset node color"
      aria-label={`Reset color for ${target.name}`} onClick={() => {
        picker.current?.focus()
        onChange()
      }}><RotateCcw size={15} aria-hidden="true" /></button>}
  </div>
}

function FlowRow({ id, index, input, error, unitLabel, active, autoFocus, reorderLabel, suggestionsId, onEdit, onRemove, colorControl, onLeave }: {
  id: string; index: number; input: FlowInput; error?: string; unitLabel: string; active: boolean
  autoFocus: boolean; reorderLabel?: string; suggestionsId: string
  onEdit: (input: FlowInput) => void; onRemove: () => void; colorControl?: ReactNode; onLeave: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled: { draggable: !reorderLabel, droppable: !reorderLabel } })
  const errorId = error ? `error-${id}` : undefined

  return <li ref={setNodeRef} className={`flow-card ${active ? 'is-active' : ''} ${isDragging ? 'is-dragging' : ''}`}
    style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) onLeave()
    }}>
    <div className="flow-route">
      <input id={`source-${id}`} aria-label={`Source of flow ${index + 1}`} aria-describedby={errorId}
        list={suggestionsId} autoComplete="off" autoFocus={autoFocus} placeholder="Source" value={input.source}
        onChange={(event) => onEdit({ ...input, source: event.target.value })} />
      <ArrowRight size={14} aria-hidden="true" />
      <input aria-label={`Target of flow ${index + 1}`} aria-describedby={errorId} list={suggestionsId}
        autoComplete="off" placeholder="Target" value={input.target}
        onChange={(event) => onEdit({ ...input, target: event.target.value })} />
    </div>
    <div className="flow-controls">
      {reorderLabel && <button type="button" ref={setActivatorNodeRef} className="icon-button flow-grip"
        {...attributes} {...listeners} aria-label={`Reorder flow ${index + 1}: ${reorderLabel}`} title="Reorder flow">
        <GripVertical size={16} aria-hidden="true" />
      </button>}
      <div className="amount-field">
        <input aria-label={`Amount of flow ${index + 1}`} aria-describedby={errorId}
          inputMode="decimal" placeholder="Amount" value={input.amount}
          onChange={(event) => onEdit({ ...input, amount: event.target.value })} />
        {unitLabel && <span title={unitLabel}>{unitLabel}</span>}
      </div>
      {colorControl}
      <button type="button" className="icon-button delete-flow" aria-label={`Delete flow ${index + 1}`}
        title="Delete flow" onClick={onRemove}><Trash2 size={16} /></button>
    </div>
    {error && <p className="field-error" id={errorId} role="alert">{error}</p>}
  </li>
}

function SortableFlowList({ flowIds, flowById, nodesById, unit, contentRef, onReorder, children }: {
  flowIds: string[]; flowById: Map<string, Flow>; nodesById: ReadonlyMap<string, Node>; unit: string
  contentRef: RefObject<HTMLDivElement | null>; onReorder: (id: string, overId: string) => void; children: ReactNode
}) {
  const [draggedFlow, setDraggedFlow] = useState<Flow>()
  const sortId = useId()
  const sensors = useListSensors()

  return <DndContext id={sortId} sensors={sensors} collisionDetection={listCollision(flowIds, contentRef)}
    onDragStart={({ active }) => setDraggedFlow(flowById.get(String(active.id)))}
    onDragEnd={({ active, over }) => {
      setDraggedFlow(undefined)
      if (over) onReorder(String(active.id), String(over.id))
    }}
    onDragCancel={() => setDraggedFlow(undefined)}
    accessibility={{
      screenReaderInstructions: {
        draggable: 'Press Space or Enter to pick up a flow. Use the up and down arrow keys to move it within the stage. Press Space or Enter to drop it, or Escape to cancel.',
      },
      announcements: {
        onDragStart({ active }) {
          return `Picked up flow ${flowIds.indexOf(String(active.id)) + 1} of ${flowIds.length}.`
        },
        onDragOver({ over }) {
          return over ? `Position ${flowIds.indexOf(String(over.id)) + 1} of ${flowIds.length}.` : undefined
        },
        onDragEnd({ over }) {
          return over ? `Flow placed at position ${flowIds.indexOf(String(over.id)) + 1}.` : 'Reordering cancelled.'
        },
        onDragCancel() {
          return 'Reordering cancelled.'
        },
      },
    }}>
    <SortableContext items={flowIds} strategy={verticalListSortingStrategy}>
      <ol className="flow-rows">{children}</ol>
    </SortableContext>
    {createPortal(<DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
      {draggedFlow && <div className="flow-card flow-drag-preview" aria-hidden="true">
        <div className="flow-route">
          <span>{nodesById.get(draggedFlow.source)?.name}</span>
          <ArrowRight size={14} />
          <span>{nodesById.get(draggedFlow.target)?.name}</span>
        </div>
        <div className="flow-controls">
          <GripVertical size={16} />
          <span>{formatAmount(draggedFlow.amount, unit)}</span>
        </div>
      </div>}
    </DragOverlay>, document.body)}
  </DndContext>
}

function SortableFlowStages({ stages, preferences, contentRef, onReorder, children }: {
  stages: number[]; preferences: Diagram['flowStages']; contentRef: RefObject<HTMLDivElement | null>
  onReorder: (stage: number, overStage: number) => void; children: ReactNode
}) {
  const [draggedStage, setDraggedStage] = useState<number>()
  const sortId = useId()
  const sensors = useListSensors((event, { active, context }) => {
    if (event.code !== 'ArrowUp' && event.code !== 'ArrowDown') return
    event.preventDefault()
    const current = stages.indexOf(Number(context.over?.id ?? active))
    const next = stages[current + (event.code === 'ArrowUp' ? -1 : 1)]
    const rect = context.droppableRects.get(next)
    if (!rect || !context.collisionRect) return
    // Align centers so one key press moves one slot even when expanded groups have different heights.
    return { x: rect.left, y: rect.top + (rect.height - context.collisionRect.height) / 2 }
  })
  const stageName = (id: number) => flowStageName(id, preferences?.[id])

  return <DndContext id={sortId} sensors={sensors} collisionDetection={listCollision(stages, contentRef)}
    onDragStart={({ active }) => setDraggedStage(Number(active.id))}
    onDragEnd={({ active, over }) => {
      setDraggedStage(undefined)
      if (over) onReorder(Number(active.id), Number(over.id))
    }}
    onDragCancel={() => setDraggedStage(undefined)}
    accessibility={{
      screenReaderInstructions: {
        draggable: 'Press Space or Enter to pick up a stage. Use the up and down arrow keys to move it. Press Space or Enter to drop it, or Escape to cancel.',
      },
      announcements: {
        onDragStart({ active }) {
          return `Picked up ${stageName(Number(active.id))}.`
        },
        onDragOver({ over }) {
          return over ? `Stage position ${stages.indexOf(Number(over.id)) + 1} of ${stages.length}.` : undefined
        },
        onDragEnd({ active, over }) {
          return over ? `${stageName(Number(active.id))} placed at position ${stages.indexOf(Number(over.id)) + 1}.` : 'Stage reordering cancelled.'
        },
        onDragCancel() {
          return 'Stage reordering cancelled.'
        },
      },
    }}>
    <SortableContext items={stages} strategy={verticalListSortingStrategy}>
      {children}
    </SortableContext>
    {createPortal(<DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
      {draggedStage !== undefined && <div className="flow-stage-header flow-stage-preview" aria-hidden="true">
        <GripVertical size={16} />
        <span className="flow-stage-title">{stageName(draggedStage)}</span>
      </div>}
    </DragOverlay>, document.body)}
  </DndContext>
}

function FlowStage({ stage, preference, count, active, sortable, onChange, children }: {
  stage: number; preference?: FlowStagePreference; count: number; active: boolean; sortable: boolean
  onChange: (patch: FlowStagePreference) => void; children: ReactNode
}) {
  const defaultName = flowStageName(stage)
  const name = flowStageName(stage, preference)
  const collapsed = preference?.collapsed === true
  const [draftName, setDraftName] = useState<string | null>(null)
  const renameButton = useRef<HTMLButtonElement>(null)
  const contentId = useId()
  const titleId = useId()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: stage, disabled: { draggable: !sortable, droppable: !sortable } })

  function closeRename() {
    setDraftName(null)
    renameButton.current?.focus()
  }

  return <section ref={setNodeRef} className={`flow-stage${isDragging ? ' is-dragging' : ''}`} aria-labelledby={titleId}
    style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}>
    <div className={`flow-stage-header${collapsed && active ? ' is-active' : ''}`}>
      {sortable && <button type="button" className="icon-button flow-grip" ref={setActivatorNodeRef}
        {...attributes} {...listeners} aria-label={`Reorder stage: ${name}`} title="Reorder stage">
        <GripVertical size={16} aria-hidden="true" />
      </button>}
      <h3>
        <button type="button" className="flow-stage-toggle" aria-expanded={!collapsed} aria-controls={contentId}
          onClick={() => onChange({ collapsed: !collapsed })}>
          <ChevronDown size={16} aria-hidden="true" />
          <span id={titleId} className="flow-stage-title" title={name}>{name}</span>
          <span className="count" aria-label={`${count} ${count === 1 ? 'flow' : 'flows'}`}>{count}</span>
        </button>
      </h3>
      <button type="button" className="icon-button" ref={renameButton} aria-label={`Rename ${name}`} title="Rename stage"
        aria-expanded={draftName !== null} onClick={() => setDraftName(draftName === null ? name : null)}>
        <Pencil size={15} aria-hidden="true" />
      </button>
    </div>
    {draftName !== null && <form className="flow-stage-rename" onSubmit={(event) => {
      event.preventDefault()
      const trimmed = draftName.trim()
      onChange({ name: trimmed === defaultName ? undefined : trimmed })
      closeRename()
    }}>
      <input aria-label="Stage name" placeholder={defaultName} value={draftName} autoFocus
        onFocus={(event) => event.target.select()} onChange={(event) => setDraftName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            closeRename()
          }
        }} />
      <button type="submit" className="text-button">Save</button>
    </form>}
    <div id={contentId} hidden={collapsed}>{!collapsed && children}</div>
  </section>
}

export default function Editor({ diagram, nodeColors, selection, onChange, collapsed, onToggle }: PanelControls & {
  diagram: Diagram; selection: Selection | null; nodeColors: ReadonlyMap<string, string>
  onChange: (diagram: Diagram) => void
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [newRows, setNewRows] = useState<string[]>([])
  const [editing, setEditing] = useState<{ id: string; stage: number }>()
  const [pasteOpen, setPasteOpen] = useState(false)
  const [text, setText] = useState('')
  const [pasteError, setPasteError] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const suggestionsId = useId()
  const unitLabel = displayUnit(diagram.unit)
  const { nodes, flows } = diagram
  const stages = useMemo(() => getFlowStages({ nodes, flows }), [nodes, flows])
  const nodesById = new Map(nodes.map((node) => [node.id, node]))
  const flowById = new Map(flows.map((flow) => [flow.id, flow]))
  const pendingIds = new Set(newRows)
  const groups = new Map<number, string[]>()
  for (const { id } of flows) {
    if (pendingIds.has(id)) continue
    const stage = editing?.id === id ? editing.stage : stages.get(id)!
    const group = groups.get(stage)
    if (group) group.push(id)
    else groups.set(stage, [id])
  }
  const stageOrder = orderFlowStages(groups.keys(), diagram.flowStageOrder)
  const rowIds = [...stageOrder.flatMap((stage) => groups.get(stage)!), ...newRows]
  const flowIndexes = new Map(rowIds.map((id, index) => [id, index]))

  function reorder(id: string, overId: string) {
    const updated = reorderFlow(diagram, id, overId)
    if (updated !== diagram) onChange(updated)
  }

  function reorderStage(stage: number, overStage: number) {
    const updated = reorderFlowStage(diagram, stage, overStage)
    if (updated !== diagram) onChange(updated)
  }

  function clearDraft(id: string) {
    setDrafts((previous) => {
      const remaining = { ...previous }
      delete remaining[id]
      return remaining
    })
  }

  function change(id: string, input: FlowInput) {
    const stage = stages.get(id)
    if (stage !== undefined && !pendingIds.has(id)) {
      setEditing((previous) => previous?.id === id ? previous : { id, stage })
    }
    try {
      const updated = editFlow(diagram, id, input)
      onChange(updated)
      setDrafts((previous) => ({ ...previous, [id]: { input } }))
    } catch (error) {
      setDrafts((previous) => ({ ...previous, [id]: { input, error: message(error) } }))
    }
  }

  function leaveRow(id: string) {
    setEditing((previous) => previous?.id === id ? undefined : previous)
    if (!flowById.has(id)) return
    if (pendingIds.has(id)) setNewRows((previous) => previous.filter((rowId) => rowId !== id))
    if (drafts[id] && !drafts[id].error) clearDraft(id)
  }

  function renderRow(id: string, index: number, sortable: boolean) {
    const flow = flowById.get(id)
    const source = flow && nodesById.get(flow.source)
    const target = flow && nodesById.get(flow.target)
    const draft = drafts[id]
    const input = draft?.input ?? {
      source: source?.name ?? '',
      target: target?.name ?? '',
      amount: flow ? String(flow.amount / 100) : '',
    }
    const active = selection?.kind === 'flow' && selection.id === id
    const reorderLabel = source && target && sortable ? `${source.name} to ${target.name}` : undefined
    return <FlowRow key={id} id={id} index={index} input={input} error={draft?.error} unitLabel={unitLabel}
      active={active} autoFocus={!flow} reorderLabel={reorderLabel} suggestionsId={suggestionsId}
      onEdit={(updated) => change(id, updated)} onRemove={() => removeRow(id)}
      colorControl={target && <TargetColor target={target} color={nodeColors.get(target.id)!}
        onChange={(color) => onChange(changeNodeColor(diagram, target.id, color))} />} onLeave={() => leaveRow(id)} />
  }

  function addRow() {
    const id = newId()
    setNewRows((previous) => [...previous, id])
    setDrafts((previous) => ({ ...previous, [id]: { input: { source: '', target: '', amount: '' } } }))
  }

  function removeRow(id: string) {
    clearDraft(id)
    setNewRows((previous) => previous.filter((rowId) => rowId !== id))
    if (flowById.has(id)) onChange(removeFlow(diagram, id))
  }

  function addPastedFlows() {
    try {
      onChange(pasteFlows(diagram, text))
      setText('')
      setPasteError('')
      setPasteOpen(false)
    } catch (error) {
      setPasteError(message(error))
    }
  }

  return <section className={`panel editor-panel${collapsed ? ' is-collapsed' : ''}`} aria-labelledby="flows-heading">
    <PanelHeader id="flows" title="Flows" icon={List} side="left" collapsed={collapsed} onToggle={onToggle}>
      <span className="count" aria-label={`Flow count: ${diagram.flows.length}`}>{diagram.flows.length}</span>
    </PanelHeader>
    <div id="flows-body" className="editor-content" ref={contentRef} hidden={collapsed}>
      <datalist id={suggestionsId}>{diagram.nodes.map((node) => <option value={node.name} key={node.id} />)}</datalist>
      <SortableFlowStages stages={stageOrder} preferences={diagram.flowStages} contentRef={contentRef} onReorder={reorderStage}>
        {stageOrder.map((stage) => {
          const ids = groups.get(stage)!
          return <FlowStage key={stage} stage={stage} preference={diagram.flowStages?.[stage]} count={ids.length}
            sortable={stageOrder.length > 1} active={selection?.kind === 'flow' && ids.includes(selection.id)}
            onChange={(patch) => onChange(updateFlowStage(diagram, stage, patch))}>
            <SortableFlowList flowIds={ids} flowById={flowById} nodesById={nodesById} unit={diagram.unit}
              contentRef={contentRef} onReorder={reorder}>
              {ids.map((id) => renderRow(id, flowIndexes.get(id)!, ids.length > 1))}
            </SortableFlowList>
          </FlowStage>
        })}
      </SortableFlowStages>
      {newRows.length > 0 && <ol className="flow-rows">
        {newRows.map((id) => renderRow(id, flowIndexes.get(id)!, false))}
      </ol>}
      <button type="button" className="add-flow" onClick={addRow}><Plus size={17} aria-hidden="true" /> Add flow</button>
      <div className="paste-section">
        <button type="button" className="button paste-toggle" aria-expanded={pasteOpen}
          onClick={() => setPasteOpen(!pasteOpen)}>
          <Braces size={16} aria-hidden="true" /> Paste flows
          <ChevronDown className="paste-toggle-chevron" size={16} aria-hidden="true" />
        </button>
        {pasteOpen && <form className="paste-form" onSubmit={(event) => { event.preventDefault(); addPastedFlows() }}>
          <label htmlFor="paste-flows">Source [Amount] Target</label>
          <textarea id="paste-flows" rows={4} value={text} autoFocus
            onChange={(event) => { setText(event.target.value); setPasteError('') }} />
          {pasteError && <p className="field-error" role="alert">{pasteError}</p>}
          <button type="submit" className="add-flow"><Plus size={17} aria-hidden="true" /> Add flows</button>
        </form>}
      </div>
    </div>
  </section>
}
