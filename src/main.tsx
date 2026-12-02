import { ArrowDownToLine, ArrowUpFromLine, Check, ChevronDown, Moon, Pencil, Plus, Sun, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import Chart from './Chart'
import ChartSettings, { useChartSettings } from './ChartSettings'
import Details from './Details'
import { downloadDiagramImage } from './download'
import Editor from './Editor'
import { createDiagram, createWorkspace, downloadDiagram, importDiagram, message, readWorkspace, removeDiagram } from './model'
import type { Diagram, Selection, Workspace } from './model'

const storageKey = 'sankey-workbench:workspace'
const themeKey = 'sankey-workbench:theme'
const panelsKey = 'sankey-workbench:collapsed-panels'
const nodePalette = ['#5573e8', '#8b72da', '#3674d8', '#098e80', '#5a73d9', '#ba7637', '#a75d9d', '#4184a0']
const brandMark = new URL('./budget-mark.svg?no-inline', import.meta.url).href
type Theme = 'light' | 'dark'
type SidePanel = 'flows' | 'details' | 'settings'
type CollapsedPanels = Partial<Record<SidePanel, boolean>>

function loadCollapsedPanels(): CollapsedPanels {
  try {
    const saved: CollapsedPanels | null = JSON.parse(localStorage.getItem(panelsKey) ?? 'null')
    return { flows: saved?.flows === true, details: saved?.details === true, settings: saved?.settings === true }
  } catch {
    return {}
  }
}

function loadTheme(): Theme {
  try {
    return localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function loadWorkspace(): { workspace: Workspace; stored: string | null; error: string; unreadable: boolean } {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(storageKey)
    return { workspace: stored === null ? createWorkspace() : readWorkspace(stored), stored, error: '', unreadable: false }
  } catch {
    return {
      workspace: createWorkspace(), stored, unreadable: stored !== null,
      error: stored === null ? 'Browser storage is unavailable. You can still export your diagram.' :
        'Could not open the saved workspace. Export your diagram to keep your changes.',
    }
  }
}

function DiagramWorkspace({ diagram, storageError, onChange, chartRef, collapsedPanels, setPanelCollapsed }: {
  diagram: Diagram; storageError: string; onChange: (diagram: Diagram) => void
  chartRef: RefObject<SVGSVGElement | null>
  collapsedPanels: CollapsedPanels; setPanelCollapsed: (panel: SidePanel, collapsed: boolean) => void
}) {
  const [selection, setSelection] = useState<Selection | null>(() => diagram.flows.some((flow) => flow.id === 'sample-2')
    ? { kind: 'flow', id: 'sample-2' } : null)
  const activeSelection = selection && (selection.kind === 'node' ? diagram.nodes : diagram.flows)
    .some(({ id }) => id === selection.id) ? selection : null
  const [nameDraft, setNameDraft] = useState<string | null>(null)
  const settings = useChartSettings()
  const [renderedHeight, setRenderedHeight] = useState<number>()
  const nodeIds = new Set(diagram.flows.flatMap(({ source, target }) => [source, target]))
  const nodeColors = new Map(diagram.nodes.filter(({ id }) => nodeIds.has(id))
    .map(({ id, color }, index) => [id, color ?? nodePalette[index % nodePalette.length]]))
  const flowsCollapsed = collapsedPanels.flows === true
  const detailsCollapsed = collapsedPanels.details === true
  const settingsCollapsed = collapsedPanels.settings === true
  const rightCollapsed = detailsCollapsed && settingsCollapsed

  function showDetails(next: Selection) {
    setSelection(next)
    if (detailsCollapsed) return
    if (!window.matchMedia('(max-width: 1060px)').matches) return
    requestAnimationFrame(() => {
      const heading = document.getElementById('details-heading')
      if (heading && heading.getBoundingClientRect().bottom > window.innerHeight - 24) {
        heading.scrollIntoView({ block: 'start' })
      }
    })
  }

  return <>
    <div className="workspace-heading">
      <div className="project-heading">
        {nameDraft === null ? <div className="title-row">
          <h1>{diagram.name}</h1>
          <button type="button" className="icon-button rename-project" aria-label="Rename diagram"
            title="Rename diagram" onClick={() => setNameDraft(diagram.name)}><Pencil size={16} /></button>
        </div> : <form className="title-row rename-project-form" onSubmit={(event) => {
          event.preventDefault()
          if (nameDraft.trim()) { onChange({ ...diagram, name: nameDraft.trim() }); setNameDraft(null) }
        }} onKeyDown={(event) => { if (event.key === 'Escape') setNameDraft(null) }}>
          <input aria-label="Diagram name" value={nameDraft} autoFocus required
            onFocus={(event) => event.target.select()} onChange={(event) => setNameDraft(event.target.value)} />
          <button type="submit" className="icon-button" aria-label="Save diagram name"
            disabled={!nameDraft.trim()}><Check size={18} /></button>
        </form>}
        <p>{countLabel(nodeIds.size, 'node')} <span>·</span> {countLabel(diagram.flows.length, 'flow')}</p>
      </div>
    </div>
    {detailsCollapsed && storageError && <div className="banner" role="alert">{storageError}</div>}
    <div className={`workspace-grid${flowsCollapsed ? ' is-left-collapsed' : ''}${rightCollapsed ? ' is-right-collapsed' : ''}`}>
      <Editor diagram={diagram} nodeColors={nodeColors} selection={activeSelection} onChange={onChange}
        collapsed={flowsCollapsed} onToggle={() => setPanelCollapsed('flows', !flowsCollapsed)} />
      <Chart diagram={diagram} nodeColors={nodeColors} selection={activeSelection} onSelect={showDetails} svgRef={chartRef}
        settings={settings} onHeightChange={setRenderedHeight} />
      <div className="workspace-sidebar">
        <Details diagram={diagram} selection={activeSelection} storageError={storageError}
          onSelect={setSelection} onChange={onChange} collapsed={detailsCollapsed}
          onToggle={() => setPanelCollapsed('details', !detailsCollapsed)} />
        <ChartSettings settings={settings} renderedHeight={renderedHeight} unit={diagram.unit}
          onUnitChange={(unit) => onChange({ ...diagram, unit })} collapsed={settingsCollapsed}
          onToggle={() => setPanelCollapsed('settings', !settingsCollapsed)} />
      </div>
    </div>
  </>
}

function countLabel(count: number, noun: string) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function App() {
  const [theme, setTheme] = useState(loadTheme)
  const [collapsedPanels, setCollapsedPanels] = useState(loadCollapsedPanels)
  const [initial] = useState(loadWorkspace)
  const [workspace, setWorkspace] = useState(initial.workspace)
  const [storageError, setStorageError] = useState(initial.error)
  const [fileError, setFileError] = useState('')
  const [importing, setImporting] = useState(false)
  const [savingImage, setSavingImage] = useState(false)
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [deleting, setDeleting] = useState(false)
  const filePicker = useRef<HTMLInputElement>(null)
  const chartRef = useRef<SVGSVGElement>(null)
  const lastSaved = useRef(initial.stored)
  const diagram = workspace.diagrams.find((item) => item.id === workspace.activeId)!
  const isDark = theme === 'dark'
  const themeAction = isDark ? 'Switch to light theme' : 'Switch to dark theme'

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    try { localStorage.setItem(panelsKey, JSON.stringify(collapsedPanels)) } catch {
      // The current panel layout still works when browser storage is blocked.
    }
  }, [collapsedPanels])

  function setPanelCollapsed(panel: SidePanel, collapsed: boolean) {
    setCollapsedPanels((previous) => ({ ...previous, [panel]: collapsed }))
  }

  function toggleTheme() {
    const next = isDark ? 'light' : 'dark'
    setTheme(next)
    try {
      localStorage.setItem(themeKey, next)
    } catch {
      // The active theme is still available when browser storage is blocked.
    }
  }

  useEffect(() => {
    if (initial.unreadable) return
    try {
      if (localStorage.getItem(storageKey) !== lastSaved.current) {
        setStorageError('The workspace changed in another tab. Export this diagram to keep your changes.')
        return
      }
      const next = JSON.stringify(workspace)
      if (next !== lastSaved.current) localStorage.setItem(storageKey, next)
      lastSaved.current = next
      setStorageError('')
    } catch {
      setStorageError('Autosave is unavailable. You can still export your diagram.')
    }
  }, [initial.unreadable, workspace])

  function addDiagram(next: Diagram) {
    setWorkspace((previous) => ({ ...previous, activeId: next.id, diagrams: [...previous.diagrams, next] }))
  }

  async function upload(file: File) {
    setImporting(true)
    setFileError('')
    try {
      addDiagram(importDiagram(await file.text()))
    } catch (error) {
      setFileError(message(error))
    } finally {
      setImporting(false)
    }
  }

  async function saveImage(format: 'png' | 'svg') {
    if (!chartRef.current) return
    setSavingImage(true)
    setFileError('')
    try {
      await downloadDiagramImage(chartRef.current, diagram.name, format)
    } catch (error) {
      setFileError(`Could not save the ${format.toUpperCase()} image. ${message(error)}`)
    } finally {
      setSavingImage(false)
    }
  }

  return <>
    <header className="top-bar" id="top">
      <div className="top-bar-content">
        <a className="brand" href="#top">
          <img className="brand-mark" src={brandMark} width={39} height={39} alt="" />
          <span className="brand-name"><strong>Budget</strong><span>BeepSystems</span></span>
        </a>
        <div className="project-actions">
          <div className="project-picker">
            <select aria-label="Active diagram" value={workspace.activeId}
              onChange={(event) => {
                const activeId = event.target.value
                setWorkspace((previous) => ({ ...previous, activeId }))
              }}>
              {workspace.diagrams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </div>
          <button className="button primary" type="button" onClick={() => setCreating(true)}><Plus size={17} /> New</button>
          <button className="button danger" type="button" onClick={() => setDeleting(true)}><Trash2 size={17} /> Delete</button>
        </div>
        <div className="file-actions">
          <input type="file" ref={filePicker} accept=".json,application/json" hidden aria-label="Diagram file"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void upload(file)
            }} />
          <button className="button" type="button" aria-label="Save diagram as PNG"
            disabled={savingImage || !diagram.flows.length} onClick={() => void saveImage('png')}>PNG</button>
          <button className="button" type="button" aria-label="Save diagram as SVG"
            disabled={savingImage || !diagram.flows.length} onClick={() => void saveImage('svg')}>SVG</button>
          <button className="button json-action" type="button" disabled={importing} onClick={() => filePicker.current?.click()}>
            <ArrowUpFromLine size={16} /> Import
          </button>
          <button className="button json-action" type="button" onClick={() => downloadDiagram(diagram)}>
            <ArrowDownToLine size={16} /> Export
          </button>
          <button className="button theme-toggle" type="button" aria-label={themeAction} title={themeAction} onClick={toggleTheme}>
            {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </header>
    <main>
      {fileError && <div className="banner" role="alert"><span>{fileError}</span>
        <button type="button" className="text-button" onClick={() => setFileError('')}>Dismiss</button></div>}
      <DiagramWorkspace key={diagram.id} diagram={diagram} storageError={storageError} chartRef={chartRef}
        collapsedPanels={collapsedPanels} setPanelCollapsed={setPanelCollapsed} onChange={(updated) => {
          setWorkspace((previous) => ({
            ...previous, diagrams: previous.diagrams.map((item) => item.id === updated.id ? updated : item),
          }))
        }} />
    </main>
    {creating && <NewDiagram name={newName} onName={setNewName} onClose={() => { setCreating(false); setNewName('') }}
      onCreate={() => { addDiagram(createDiagram(newName.trim())); setCreating(false); setNewName('') }} />}
    {deleting && <DeleteDiagram name={diagram.name} last={workspace.diagrams.length === 1}
      onClose={() => setDeleting(false)}
      onDelete={() => { setWorkspace(previous => removeDiagram(previous, previous.activeId)); setDeleting(false) }} />}
  </>
}

function NewDiagram({ name, onName, onCreate, onClose }: {
  name: string; onName: (name: string) => void; onCreate: () => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby="new-diagram-title" onCancel={onClose}>
    <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) onCreate() }}>
      <h2 id="new-diagram-title">New diagram</h2>
      <label htmlFor="new-name">Name</label>
      <input id="new-name" value={name} autoFocus required onChange={(event) => onName(event.target.value)} />
      <div className="dialog-actions">
        <button className="button" type="button" onClick={onClose}>Cancel</button>
        <button className="button primary" type="submit" disabled={!name.trim()}>Create</button>
      </div>
    </form>
  </dialog>
}

function DeleteDiagram({ name, last, onDelete, onClose }: {
  name: string; last: boolean; onDelete: () => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} aria-labelledby="delete-diagram-title" onCancel={onClose}>
    <form onSubmit={(event) => { event.preventDefault(); onDelete() }}>
      <h2 id="delete-diagram-title">Delete diagram</h2>
      <p>Delete “{name}”? This cannot be undone.{last && ' A new empty budget will replace it.'}</p>
      <div className="dialog-actions">
        <button className="button" type="button" autoFocus onClick={onClose}>Cancel</button>
        <button className="button danger" type="submit">Delete</button>
      </div>
    </form>
  </dialog>
}

createRoot(document.getElementById('root')!).render(<App />)
