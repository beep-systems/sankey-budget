import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

export type PanelControls = { collapsed: boolean; onToggle: () => void }

export default function PanelHeader({ id, title, icon: Icon, side, collapsed, onToggle, children }: PanelControls & {
  id: string; title: string; icon: LucideIcon; side: 'left' | 'right'; children?: ReactNode
}) {
  const Chevron = (side === 'left') !== collapsed ? ChevronLeft : ChevronRight
  const action = `${collapsed ? 'Expand' : 'Collapse'} ${title}`

  return <div className="panel-header collapsible-panel-header">
    <div className="heading-group">
      <span className="panel-icon"><Icon size={17} aria-hidden="true" /></span>
      <h2 id={`${id}-heading`}>{title}</h2>
    </div>
    <div className="panel-header-actions">
      {children && <div className="panel-header-badge">{children}</div>}
      <button type="button" className="icon-button panel-toggle" aria-label={action} title={action}
        aria-expanded={!collapsed} aria-controls={`${id}-body`} onClick={onToggle}>
        {collapsed && <>
          <span className="panel-icon"><Icon size={17} aria-hidden="true" /></span>
          <span className="panel-toggle-label">{title}</span>
        </>}
        {!collapsed && <Chevron size={17} aria-hidden="true" />}
      </button>
    </div>
  </div>
}
