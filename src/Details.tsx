import { ArrowRight, Check, CircleHelp, ListTree, PenLine } from 'lucide-react'
import { useState } from 'react'
import PanelHeader from './PanelHeader'
import type { PanelControls } from './PanelHeader'
import { changeNote, formatAmount, formatShare, message, renameNode } from './model'
import type { Diagram, Flow, Node, Selection } from './model'

function Rename({ node, onRename }: { node: Node; onRename: (name: string) => void }) {
  const [name, setName] = useState(node.name)
  const [error, setError] = useState('')
  return <form className="rename-form" onSubmit={(event) => {
    event.preventDefault()
    try { onRename(name); setError('') } catch (failure) { setError(message(failure)) }
  }}>
    <label htmlFor="node-name">Node name</label>
    <div className="rename-fields">
      <input id="node-name" value={name} onChange={(event) => { setName(event.target.value); setError('') }} />
      <button className="button" type="submit" disabled={name.trim() === node.name}>Save</button>
    </div>
    {error && <p role="alert" className="field-error">{error}</p>}
  </form>
}

export default function Details({ diagram, selection, storageError, onSelect, onChange, collapsed, onToggle }: PanelControls & {
  diagram: Diagram; selection: Selection | null; storageError: string; onSelect: (selection: Selection) => void
  onChange: (diagram: Diagram) => void
}) {
  const nodes = new Map(diagram.nodes.map((node) => [node.id, node]))
  const node = selection?.kind === 'node' ? nodes.get(selection.id) : undefined
  const flow = selection?.kind === 'flow' ? diagram.flows.find((item) => item.id === selection.id) : undefined
  const selected = node ?? flow
  const format = (value: number) => formatAmount(value, diagram.unit)
  const incoming = node ? diagram.flows.filter((item) => item.target === node.id) : []
  const outgoing = diagram.flows.filter((item) => item.source === (node?.id ?? flow?.source))
  const total = (items: Flow[]) => items.reduce((sum, item) => sum + item.amount, 0)

  function connections(title: string, items: Flow[], direction: 'source' | 'target') {
    return <div className="connection-group">
      <h4>{title} <strong>{format(total(items))}</strong></h4>
      {items.length ? <ul>{items.map((item) => <li key={item.id}>
        <button type="button" onClick={() => onSelect({ kind: 'flow', id: item.id })}>
          <span>{nodes.get(item[direction])!.name}</span><span>{format(item.amount)}</span>
        </button>
      </li>)}</ul> : <p className="muted">No flows</p>}
    </div>
  }

  return <aside className={`panel details-panel${collapsed ? ' is-collapsed' : ''}`} aria-labelledby="details-heading">
    <PanelHeader id="details" title="Details" icon={ListTree} side="right" collapsed={collapsed} onToggle={onToggle}>
      {selected && <span className="kind-label">{node ? 'Node' : 'Flow'}</span>}
    </PanelHeader>
    <div id="details-body" className="details-body" hidden={collapsed}>
      {selected && selection ? <div className="details-content">
        {flow && <>
          <div className="detail-overview">
            <h3>{nodes.get(flow.source)!.name} <ArrowRight size={15} /> {nodes.get(flow.target)!.name}</h3>
            <div className="detail-amount">{format(flow.amount)}</div>
            <p><strong>{formatShare(flow.amount, total(outgoing))}</strong> of outgoing flow</p>
            <meter className="share-meter" aria-label="Share of outgoing flow" min={0} max={1}
              value={flow.amount / total(outgoing)} />
          </div>
          <dl className="endpoints">
            <div><dt>Source</dt><dd><button className="text-button" type="button"
              onClick={() => onSelect({ kind: 'node', id: flow.source })}>{nodes.get(flow.source)!.name}</button></dd></div>
            <div><dt>Target</dt><dd><button className="text-button" type="button"
              onClick={() => onSelect({ kind: 'node', id: flow.target })}>{nodes.get(flow.target)!.name}</button></dd></div>
          </dl>
        </>}
        {node && <>
          <Rename key={node.id} node={node} onRename={(name) => onChange(renameNode(diagram, node.id, name))} />
          {connections('Incoming', incoming, 'source')}
          {connections('Outgoing', outgoing, 'target')}
          {incoming.length > 0 && outgoing.length > 0 && <div className="balance">
            <span>Difference</span><strong>{format(total(incoming) - total(outgoing))}</strong>
          </div>}
        </>}
        <div className="notes">
          <label htmlFor="selection-note"><PenLine size={16} /> Note</label>
          <textarea key={`${selection.kind}-${selection.id}`} id="selection-note" rows={4} value={selected.note}
            placeholder="Add a note…" onChange={(event) => onChange(changeNote(diagram, selection, event.target.value))} />
        </div>
      </div> : <div className="details-empty">
        <CircleHelp size={21} />
        <p>Select a node or flow in the diagram.</p>
      </div>}
      <footer className="details-footer">
        {storageError ? <span className="storage-error" role="alert">{storageError}</span> :
          <span><Check size={15} aria-hidden="true" /> Changes saved in this browser</span>}
      </footer>
    </div>
  </aside>
}
