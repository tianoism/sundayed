export type ScheduleImageColumn = {
  id: string
  date: string
  time: string | null
  title: string
  cells: Record<string, string>
}

export type ScheduleImageRow = {
  key: string
  label: string
}

export type ScheduleImageMinistry = {
  name: string
  rows: ScheduleImageRow[]
  branches: ScheduleImageBranch[]
}

export type ScheduleImageBranch = {
  name: string
  rows: ScheduleImageRow[]
}

export type ScheduleImageModel = {
  churchName: string
  monthTitle: string
  viewTitle: string
  partLabel: string | null
  events: ScheduleImageColumn[]
  ministries: ScheduleImageMinistry[]
  openSlots: number
}

const colors = {
  ink: '#263a2e',
  forest: '#254e3b',
  muted: '#627267',
  line: '#cbd6cb',
  band: '#dce8dd',
  stripe: '#f4f7f2',
  white: '#ffffff',
}

export async function waitForScheduleFonts() {
  if (!('fonts' in document)) return
  await document.fonts.load('600 14px "DM Sans Variable"')
  await document.fonts.load('500 30px "Playfair Display Variable"')
  await document.fonts.ready
}

// Preview, download, and clipboard exports all use this same coordinate-based renderer.
export function drawScheduleImage(canvas: HTMLCanvasElement, model: ScheduleImageModel, pixelRatio = 1) {
  const measure = canvas.getContext('2d')
  if (!measure) throw new Error('Your browser could not create a schedule image.')

  const eventCount = Math.max(1, model.events.length)
  const firstColumnWidth = 238
  const eventColumnWidth = eventCount === 1 ? 236 : 164
  const padX = 30
  const width = padX * 2 + firstColumnWidth + eventColumnWidth * eventCount
  const top = 24
  const titleAreaHeight = 119
  const headerHeight = 91
  const tableTop = top + titleAreaHeight
  let height = tableTop + headerHeight + 22

  measure.font = '600 12px "DM Sans Variable", sans-serif'
  const wrappedCells = new Map<string, string[]>()
  const rowHeights = new Map<string, number>()
  for (const ministry of model.ministries) {
    for (const row of [...ministry.rows, ...ministry.branches.flatMap((branch) => branch.rows)]) {
      let maxLines = 1
      for (const event of model.events) {
        const text = event.cells[row.key] || '—'
        const lines = wrapText(measure, text, eventColumnWidth - 22)
        wrappedCells.set(`${row.key}|${event.id}`, lines)
        maxLines = Math.max(maxLines, lines.length)
      }
      const heightForRow = Math.max(39, maxLines * 16 + 15)
      rowHeights.set(row.key, heightForRow)
      height += heightForRow
    }
    height += 31
    height += ministry.branches.length * 25
  }
  height += 55

  canvas.width = Math.ceil(width * pixelRatio)
  canvas.height = Math.ceil(height * pixelRatio)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Your browser could not draw the schedule image.')
  context.scale(pixelRatio, pixelRatio)
  context.fillStyle = colors.white
  context.fillRect(0, 0, width, height)
  context.strokeStyle = colors.line
  context.lineWidth = 1
  context.strokeRect(0.5, 0.5, width - 1, height - 1)

  context.fillStyle = colors.forest
  context.font = '600 12px "DM Sans Variable", sans-serif'
  context.fillText(model.churchName, padX, top + 12)
  context.fillStyle = colors.ink
  context.font = '500 30px "Playfair Display Variable", Georgia, serif'
  context.fillText('Volunteer Schedule', padX, top + 49)
  context.fillStyle = colors.muted
  context.font = '600 14px "DM Sans Variable", sans-serif'
  context.fillText(model.monthTitle, padX, top + 74)
  context.font = '400 11px "DM Sans Variable", sans-serif'
  const subtitle = model.partLabel ? `${model.viewTitle} · ${model.partLabel}` : model.viewTitle
  context.fillText(subtitle, padX, top + 96)

  const headerY = tableTop
  context.fillStyle = '#f0f4ee'
  context.fillRect(padX, headerY, width - padX * 2, headerHeight)
  context.strokeStyle = colors.line
  context.strokeRect(padX + 0.5, headerY + 0.5, width - padX * 2 - 1, headerHeight - 1)
  drawCellText(context, 'MINISTRY / BRANCH / ROLE', padX + 11, headerY + 19, firstColumnWidth - 20, {
    font: '700 10px "DM Sans Variable", sans-serif', color: colors.forest, lineHeight: 13, maxLines: 2,
  })
  model.events.forEach((event, index) => {
    const x = padX + firstColumnWidth + index * eventColumnWidth
    if (index > 0) drawLine(context, x, headerY, x, headerY + headerHeight)
    const dateText = formatEventDate(event.date)
    drawCellText(context, dateText, x + 10, headerY + 17, eventColumnWidth - 18, {
      font: '700 11px "DM Sans Variable", sans-serif', color: colors.forest, lineHeight: 14, maxLines: 2,
    })
    drawCellText(context, event.time ? formatEventTime(event.time) : 'All day', x + 10, headerY + 43, eventColumnWidth - 18, {
      font: '600 10px "DM Sans Variable", sans-serif', color: colors.muted, lineHeight: 13, maxLines: 1,
    })
    drawCellText(context, event.title, x + 10, headerY + 62, eventColumnWidth - 18, {
      font: '600 11px "DM Sans Variable", sans-serif', color: colors.ink, lineHeight: 14, maxLines: 2,
    })
  })

  let y = headerY + headerHeight
  let globalRowIndex = 0
  for (const ministry of model.ministries) {
    context.fillStyle = colors.band
    context.fillRect(padX, y, width - padX * 2, 31)
    drawLine(context, padX, y, width - padX, y)
    context.fillStyle = colors.forest
    context.font = '700 11px "DM Sans Variable", sans-serif'
    context.fillText(ministry.name, padX + 11, y + 20)
    y += 31

    const drawRows = (rows: ScheduleImageRow[], indent: number) => {
    for (const row of rows) {
      const rowHeight = rowHeights.get(row.key) ?? 39
      context.fillStyle = globalRowIndex % 2 ? colors.stripe : colors.white
      context.fillRect(padX, y, width - padX * 2, rowHeight)
      drawLine(context, padX, y + rowHeight, width - padX, y + rowHeight)
      drawCellText(context, row.label, padX + indent, y + rowHeight / 2, firstColumnWidth - indent - 10, {
        font: '500 11px "DM Sans Variable", sans-serif', color: colors.ink, lineHeight: 14, maxLines: 2, verticalAlign: 'middle',
      })
      model.events.forEach((event, eventIndex) => {
        const x = padX + firstColumnWidth + eventIndex * eventColumnWidth
        drawLine(context, x, y, x, y + rowHeight)
        const key = `${row.key}|${event.id}`
        const lines = wrappedCells.get(key) ?? ['—']
        drawCellLines(context, lines, x + 10, y + rowHeight / 2, eventColumnWidth - 18, {
          font: '600 11px "DM Sans Variable", sans-serif', color: event.cells[row.key] ? colors.ink : '#8b978d', lineHeight: 15, verticalAlign: 'middle',
        })
      })
      y += rowHeight
      globalRowIndex += 1
    }
    }

    drawRows(ministry.rows, 21)
    for (const branch of ministry.branches) {
      context.fillStyle = '#f2f5f1'
      context.fillRect(padX, y, width - padX * 2, 25)
      drawLine(context, padX, y, width - padX, y)
      context.fillStyle = colors.forest
      context.font = '600 10px "DM Sans Variable", sans-serif'
      context.fillText(branch.name, padX + 17, y + 17)
      y += 25
      drawRows(branch.rows, 31)
    }
  }

  const footerY = y + 19
  drawLine(context, padX, footerY - 8, width - padX, footerY - 8)
  context.fillStyle = colors.muted
  context.font = '400 9px "DM Sans Variable", sans-serif'
  context.fillText(`Generated on ${formatGeneratedDate()}`, padX + 1, footerY + 8)
  const openText = `${model.openSlots} open ${model.openSlots === 1 ? 'role' : 'roles'}`
  context.textAlign = 'right'
  context.fillText(openText, width - padX - 1, footerY + 8)
  context.textAlign = 'left'

  return { width, height }
}

function drawCellText(context: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, style: { font: string; color: string; lineHeight: number; maxLines: number; verticalAlign?: 'middle' }) {
  context.font = style.font
  context.fillStyle = style.color
  let lines = wrapText(context, text, maxWidth).slice(0, style.maxLines)
  if (wrapText(context, text, maxWidth).length > style.maxLines && lines.length) lines[lines.length - 1] = ellipsize(context, lines[lines.length - 1], maxWidth)
  const startY = style.verticalAlign === 'middle' ? y - ((lines.length - 1) * style.lineHeight) / 2 + 4 : y
  lines.forEach((line, index) => context.fillText(line, x, startY + index * style.lineHeight))
}

function drawCellLines(context: CanvasRenderingContext2D, lines: string[], x: number, middleY: number, maxWidth: number, style: { font: string; color: string; lineHeight: number; verticalAlign: 'middle' }) {
  context.font = style.font
  context.fillStyle = style.color
  const startY = middleY - ((lines.length - 1) * style.lineHeight) / 2 + 4
  lines.forEach((line, index) => context.fillText(ellipsize(context, line, maxWidth), x, startY + index * style.lineHeight))
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(/\s+/).filter(Boolean)
  if (!words.length) return ['']
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word
    if (context.measureText(candidate).width <= maxWidth) {
      line = candidate
      continue
    }
    if (line) { lines.push(line); line = '' }
    if (context.measureText(word).width <= maxWidth) {
      line = word
    } else {
      const parts = splitLongWord(context, word, maxWidth)
      lines.push(...parts.slice(0, -1))
      line = parts[parts.length - 1] ?? word
    }
  }
  if (line) lines.push(line)
  return lines
}

function splitLongWord(context: CanvasRenderingContext2D, word: string, maxWidth: number) {
  const parts: string[] = []
  let current = ''
  for (const character of word) {
    if (current && context.measureText(current + character).width > maxWidth) {
      parts.push(current)
      current = character
    } else current += character
  }
  if (current) parts.push(current)
  return parts
}

function ellipsize(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  if (context.measureText(value).width <= maxWidth) return value
  let text = value
  while (text && context.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1)
  return text ? `${text}…` : '…'
}

function drawLine(context: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  context.strokeStyle = colors.line
  context.lineWidth = 1
  context.beginPath()
  context.moveTo(Math.round(x1) + 0.5, Math.round(y1) + 0.5)
  context.lineTo(Math.round(x2) + 0.5, Math.round(y2) + 0.5)
  context.stroke()
}

function dateParts(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return { year, month, day }
}

function formatEventDate(value: string) {
  const { year, month, day } = dateParts(value)
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(year, month - 1, day))
}

function formatEventTime(value: string) {
  const [hourText, minuteText = '00'] = value.split(':')
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const suffix = hour >= 12 ? 'PM' : 'AM'
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}`
}

function formatGeneratedDate() {
  const now = new Date()
  const day = String(now.getDate()).padStart(2, '0')
  const month = String(now.getMonth() + 1).padStart(2, '0')
  return `${month}/${day}/${now.getFullYear()}`
}

