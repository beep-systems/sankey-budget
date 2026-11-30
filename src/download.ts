const svgNamespace = 'http://www.w3.org/2000/svg'
const textProperties = ['fill', 'stroke', 'stroke-width', 'stroke-linejoin', 'paint-order', 'font-family', 'font-size', 'font-weight']

export function downloadFile(blob: Blob, name: string, extension: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')}.${extension}`
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function makeSvg(source: SVGSVGElement, name: string) {
  const svg = source.cloneNode(true) as SVGSVGElement
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', name)
  const sourceText = source.querySelectorAll<SVGTextContentElement>('text, tspan')
  svg.querySelectorAll<SVGTextContentElement>('text, tspan').forEach((text, index) => {
    const style = getComputedStyle(sourceText[index])
    for (const property of textProperties) {
      text.style.setProperty(property, style.getPropertyValue(property))
    }
  })
  svg.querySelectorAll('.flow-hit').forEach((path) => path.remove())
  svg.querySelectorAll('[tabindex]').forEach((element) => {
    element.removeAttribute('tabindex')
    element.removeAttribute('role')
    element.removeAttribute('aria-pressed')
  })

  const canvasStyle = getComputedStyle(source.parentElement!)
  const background = document.createElementNS(svgNamespace, 'rect')
  background.setAttribute('width', '100%')
  background.setAttribute('height', '100%')
  background.setAttribute('fill', canvasStyle.backgroundColor)
  const defs = svg.querySelector('defs')!
  defs.after(background)

  if (canvasStyle.backgroundImage !== 'none') {
    const [width, height] = canvasStyle.backgroundSize.split(' ').map(parseFloat)
    const pattern = document.createElementNS(svgNamespace, 'pattern')
    pattern.id = 'background-dots'
    pattern.setAttribute('patternUnits', 'userSpaceOnUse')
    pattern.setAttribute('width', String(width))
    pattern.setAttribute('height', String(height))
    const dot = document.createElementNS(svgNamespace, 'circle')
    dot.setAttribute('cx', String(width / 2))
    dot.setAttribute('cy', String(height / 2))
    dot.setAttribute('r', '1')
    dot.setAttribute('fill', canvasStyle.getPropertyValue('--chart-dot').trim())
    pattern.append(dot)
    defs.append(pattern)

    const overlay = background.cloneNode() as SVGRectElement
    overlay.setAttribute('fill', 'url(#background-dots)')
    background.after(overlay)
  }

  // Imported labels can contain characters that XML 1.0 cannot represent.
  const markup = new XMLSerializer().serializeToString(svg).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '\ufffd')
  return new Blob([markup], { type: 'image/svg+xml;charset=utf-8' })
}

async function makePng(svg: Blob, width: number, height: number) {
  const url = URL.createObjectURL(svg)
  try {
    const image = new Image()
    image.src = url
    await image.decode()

    // Keep large diagrams within browser canvas limits while preserving the full image.
    const scale = Math.min(2, 4096 / width, 4096 / height)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.floor(width * scale))
    canvas.height = Math.max(1, Math.floor(height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The browser could not create a canvas.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob)
        else reject(new Error('The browser could not encode the PNG.'))
      }, 'image/png')
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function downloadDiagramImage(source: SVGSVGElement, name: string, format: 'png' | 'svg') {
  const svg = makeSvg(source, name)
  const image = format === 'png' ? await makePng(svg, source.width.baseVal.value, source.height.baseVal.value) : svg
  downloadFile(image, name, format)
}
