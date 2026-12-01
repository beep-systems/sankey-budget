import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import PanelHeader from './PanelHeader'
import type { PanelControls } from './PanelHeader'
import { currencySymbols, defaultUnit } from './model'

type RangeOption = { key: string; min: number; max: number; step: number; defaultValue: number }
export type ChartSettingsValues = { spacing: number; heightPercent: number; curviness: number }

const spacingOption = { key: 'sankey-workbench:node-spacing', min: 28, max: 100, step: 2, defaultValue: 54 }
const heightOption = { key: 'sankey-workbench:chart-height-percent', min: 70, max: 180, step: 5, defaultValue: 100 }
const curvinessOption = { key: 'sankey-workbench:curviness', min: 0, max: 100, step: 1, defaultValue: 50 }
const currencyNames = new Intl.DisplayNames('en', { type: 'currency' })
const currencies = new Map(Array.from(currencySymbols, ([code, symbol]) => {
  const label = symbol !== code ? `${code} (${symbol})` : code
  return [code === 'EUR' ? defaultUnit : code, `${label} — ${currencyNames.of(code)}`] as const
}))

function useChartRange({ key, min, max, step, defaultValue }: RangeOption): [number, (next: number) => void] {
  const [value, setValue] = useState(() => {
    try {
      const stored = localStorage.getItem(key)
      const number = Number(stored)
      return stored?.trim() && number >= min && number <= max && (number - min) % step === 0 ? number : defaultValue
    } catch {
      return defaultValue
    }
  })

  function update(next: number) {
    setValue(next)
    try {
      localStorage.setItem(key, String(next))
    } catch {
      // The slider still works when browser storage is blocked.
    }
  }

  return [value, update]
}

export function useChartSettings() {
  const [spacing, setSpacing] = useChartRange(spacingOption)
  const [heightPercent, setHeightPercent] = useChartRange(heightOption)
  const [curviness, setCurviness] = useChartRange(curvinessOption)
  return { spacing, setSpacing, heightPercent, setHeightPercent, curviness, setCurviness }
}

function SettingSlider({ label, option, value, valueLabel, valueText, onChange }: {
  label: string; option: RangeOption; value: number; valueLabel: string; valueText: string; onChange: (value: number) => void
}) {
  return <label className="chart-setting">
    <span>{label}</span><span className="chart-setting-value" aria-hidden="true">{valueLabel}</span>
    <input type="range" min={option.min} max={option.max} step={option.step}
      value={value} aria-valuetext={valueText} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
  </label>
}

export default function ChartSettings({ settings, renderedHeight, unit, onUnitChange, collapsed, onToggle }: PanelControls & {
  settings: ReturnType<typeof useChartSettings>; renderedHeight: number | undefined
  unit: string; onUnitChange: (unit: string) => void
}) {
  const { spacing, setSpacing, heightPercent, setHeightPercent, curviness, setCurviness } = settings
  const heightLabel = `${heightPercent}%`
  const curvinessLabel = `${curviness}%`

  return <section className={`panel settings-panel${collapsed ? ' is-collapsed' : ''}`} aria-labelledby="settings-heading">
    <PanelHeader id="settings" title="Settings" icon={SlidersHorizontal} side="right" collapsed={collapsed} onToggle={onToggle} />
    <div id="settings-body" className="chart-settings" hidden={collapsed}>
      <select className="currency-select" aria-label="Currency" value={unit}
        onChange={(event) => onUnitChange(event.target.value)}>
        {!currencies.has(unit) && <option value={unit}>{unit || 'No unit'}</option>}
        {Array.from(currencies, ([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <SettingSlider label="Spacing" option={spacingOption} value={spacing} onChange={setSpacing}
        valueLabel={`${spacing} px`} valueText={`${spacing} pixels`} />
      <SettingSlider label="Height" option={heightOption} value={heightPercent} onChange={setHeightPercent}
        valueLabel={renderedHeight === undefined ? heightLabel : `${heightLabel} · ${renderedHeight} px`}
        valueText={renderedHeight === undefined ? heightLabel : `${heightLabel}, ${renderedHeight} pixels`} />
      <SettingSlider label="Curviness" option={curvinessOption} value={curviness} onChange={setCurviness}
        valueLabel={curvinessLabel} valueText={curvinessLabel} />
    </div>
  </section>
}
