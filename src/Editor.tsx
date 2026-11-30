import { ArrowRight, Braces, ChevronDown, List, Plus, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { currencySymbols, defaultUnit, displayUnit, editFlow, message, newId, pasteFlows, removeFlow } from './model'
import type { Diagram, FlowInput, Selection } from './model'

type Draft = { input: FlowInput; error?: string }

const currencyNames = new Intl.DisplayNames('en', { type: 'currency' })
const currencies = new Map(Array.from(currencySymbols, ([code, symbol]) => {
  const label = symbol !== code ? `${code} (${symbol})` : code
  return [code === 'EUR' ? defaultUnit : code, `${label} — ${currencyNames.of(code)}`] as const
}))

export default function Editor({ diagram, selection, onSelect, onChange }: {
  diagram: Diagram; selection: Selection | null; onSelect: (selection: Selection) => void
  onChange: (diagram: Diagram) => void
}) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [newRows, setNewRows] = useState<string[]>([])
  const [pasteOpen, setPasteOpen] = useState(false)
  const [text, setText] = useState('')
  const [pasteError, setPasteError] = useState('')
  const suggestionsId = useId()
  const unitLabel = displayUnit(diagram.unit)
  const nodeNames = new Map(diagram.nodes.map((node) => [node.id, node.name]))
  const flowById = new Map(diagram.flows.map((flow) => [flow.id, flow]))
  const rowIds = [...flowById.keys(), ...newRows.filter((id) => !flowById.has(id))]

  function clearDraft(id: string) {
    setDrafts((previous) => {
      const remaining = { ...previous }
      delete remaining[id]
      return remaining
    })
  }

  function change(id: string, input: FlowInput) {
    try {
      const updated = editFlow(diagram, id, input)
      onChange(updated)
      setDrafts((previous) => ({ ...previous, [id]: { input } }))
      if (newRows.includes(id)) setNewRows((previous) => previous.filter((rowId) => rowId !== id))
    } catch (error) {
      setDrafts((previous) => ({ ...previous, [id]: { input, error: message(error) } }))
    }
  }

  function addRow() {
    const id = newId()
    setNewRows((previous) => [...previous, id])
    setDrafts((previous) => ({ ...previous, [id]: { input: { source: '', target: '', amount: '' } } }))
    requestAnimationFrame(() => document.getElementById(`source-${id}`)?.focus())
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

  return <section className="panel editor-panel" aria-labelledby="flows-heading">
    <div className="panel-header">
      <div className="heading-group">
        <span className="panel-icon"><List size={17} /></span>
        <h2 id="flows-heading">Flows</h2>
      </div>
      <span className="count" aria-label={`Flow count: ${diagram.flows.length}`}>{diagram.flows.length}</span>
    </div>
    <div className="editor-content">
      <select className="currency-select" aria-label="Currency" value={diagram.unit}
        onChange={(event) => onChange({ ...diagram, unit: event.target.value })}>
        {!currencies.has(diagram.unit) && <option value={diagram.unit}>{diagram.unit || 'No unit'}</option>}
        {Array.from(currencies, ([unit, label]) => <option key={unit} value={unit}>{label}</option>)}
      </select>
      <datalist id={suggestionsId}>{diagram.nodes.map((node) => <option value={node.name} key={node.id} />)}</datalist>
      <ol className="flow-rows">
        {rowIds.map((id, index) => {
          const flow = flowById.get(id)
          const draft = drafts[id]
          const input = draft?.input ?? {
            source: flow ? nodeNames.get(flow.source)! : '',
            target: flow ? nodeNames.get(flow.target)! : '',
            amount: flow ? String(flow.amount / 100) : '',
          }
          const active = selection?.kind === 'flow' && selection.id === id
          const errorId = draft?.error ? `error-${id}` : undefined
          return <li key={id} className={`flow-card ${active ? 'is-active' : ''}`}
            onBlur={(event) => {
              if (flow && draft && !draft.error && !event.currentTarget.contains(event.relatedTarget)) clearDraft(id)
            }}>
            <div className="flow-route">
              <input id={`source-${id}`} aria-label={`Source of flow ${index + 1}`} aria-describedby={errorId}
                list={suggestionsId} autoComplete="off" placeholder="Source" value={input.source}
                onChange={(event) => change(id, { ...input, source: event.target.value })} />
              <ArrowRight size={14} aria-hidden="true" />
              <input aria-label={`Target of flow ${index + 1}`} aria-describedby={errorId} list={suggestionsId}
                autoComplete="off" placeholder="Target" value={input.target}
                onChange={(event) => change(id, { ...input, target: event.target.value })} />
            </div>
            <div className="flow-controls">
              <div className="amount-field">
                <input aria-label={`Amount of flow ${index + 1}`} aria-describedby={errorId}
                  inputMode="decimal" placeholder="Amount" value={input.amount}
                  onChange={(event) => change(id, { ...input, amount: event.target.value })} />
                {unitLabel && <span title={unitLabel}>{unitLabel}</span>}
              </div>
              {flow && <button type="button" className="text-button" aria-pressed={active}
                onClick={() => onSelect({ kind: 'flow', id })}>Details</button>}
              <button type="button" className="icon-button delete-flow" aria-label={`Delete flow ${index + 1}`}
                title="Delete flow" onClick={() => removeRow(id)}><Trash2 size={16} /></button>
            </div>
            {draft?.error && <p className="field-error" id={errorId} role="alert">{draft.error}</p>}
          </li>
        })}
      </ol>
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
