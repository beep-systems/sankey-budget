import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'

type RangeOption = { key: string; min: number; max: number; step: number; defaultValue: number }
export type ChartSettingsValues = { spacing: number; heightPercent: number; curviness: number }

const spacingOption = { key: 'sankey-workbench:node-spacing', min: 28, max: 100, step: 2, defaultValue: 54 }
const heightOption = { key: 'sankey-workbench:chart-height-percent', min: 70, max: 180, step: 5, defaultValue: 100 }
const curvinessOption = { key: 'sankey-workbench:curviness', min: 0, max: 100, step: 1, defaultValue: 50 }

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

export default function ChartSettings({ settings, renderedHeight }: {
  settings: ReturnType<typeof useChartSettings>; renderedHeight: number | undefined
}) {
  const { spacing, setSpacing, heightPercent, setHeightPercent, curviness, setCurviness } = settings
  const heightLabel = `${heightPercent}%`
  const curvinessLabel = `${curviness}%`

  return <section className="panel settings-panel" aria-labelledby="settings-heading">
    <div className="panel-header">
      <div className="heading-group">
        <span className="panel-icon"><SlidersHorizontal size={17} aria-hidden="true" /></span>
        <h2 id="settings-heading">Settings</h2>
      </div>
    </div>
    <div className="chart-settings">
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
