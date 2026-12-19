import type { MinistryNode } from './types'
import { structureLevel } from './structureLevel'

type Palette = {
  bg: string
  cardBg: string
  cardBorder: string
  text: string
  muted: string
  line: string
  pillBg: string
  pillText: string
}

const LIGHT_PALETTE: Palette = {
  bg: '#fafaf9',
  cardBg: '#ffffff',
  cardBorder: '#d4d4d8',
  text: '#18181b',
  muted: '#52525b',
  line: '#a1a1aa',
  pillBg: '#f4f4f5',
  pillText: '#3f3f46',
}

const DARK_PALETTE: Palette = {
  bg: '#121214',
  cardBg: '#18181b',
  cardBorder: '#3f3f46',
  text: '#f4f4f5',
  muted: '#c8c8d0',
  line: '#52525b',
  pillBg: '#27272a',
  pillText: '#e4e4e7',
}

type LayoutNode = {
  id: string
  title: string
  badge: string
  isVirtualRoot?: boolean
  stackChildrenVertically: boolean
  children: LayoutNode[]
  width: number
  height: number
  subtreeWidth: number
  x: number
  y: number
}

const NODE_WIDTH = 176
const NODE_HEIGHT = 60
const LEAF_WIDTH = 168
const LEAF_HEIGHT = 50
const H_GAP = 28
const V_GAP = 44
const LEAF_V_GAP = 10
const LEAF_INDENT = 18
const PADDING = 44
const HEADER_HEIGHT = 64
const SCALE = 2

function isDarkMode(): boolean {
  const root = document.documentElement
  return root.getAttribute('data-theme') === 'dark' || root.classList.contains('dark')
}

function bySort(first: MinistryNode, second: MinistryNode) {
  return first.sort_order - second.sort_order || first.name.localeCompare(second.name)
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'structure'
}

function buildTree(sectionName: string, nodes: MinistryNode[]): LayoutNode {
  const childrenByParent = new Map<string | null, MinistryNode[]>()
  for (const node of nodes) {
    const key = node.parent_id && nodes.some((item) => item.id === node.parent_id) ? node.parent_id : null
    const list = childrenByParent.get(key) ?? []
    list.push(node)
    childrenByParent.set(key, list)
  }
  for (const list of childrenByParent.values()) list.sort(bySort)

  function toLayout(node: MinistryNode): LayoutNode {
    const rawChildren = childrenByParent.get(node.id) ?? []
    const children = rawChildren.map(toLayout)
    const allChildrenAreLeaves = children.length > 0 && children.every((child) => child.children.length === 0)
    const badge = node.level_label?.trim() || structureLevel(node)
    const isLeaf = children.length === 0

    return {
      id: node.id,
      title: node.name,
      badge,
      stackChildrenVertically: allChildrenAreLeaves,
      children,
      width: isLeaf ? LEAF_WIDTH : NODE_WIDTH,
      height: isLeaf ? LEAF_HEIGHT : NODE_HEIGHT,
      subtreeWidth: isLeaf ? LEAF_WIDTH : NODE_WIDTH,
      x: 0,
      y: 0,
    }
  }

  return {
    id: '__section_root__',
    title: sectionName,
    badge: '',
    isVirtualRoot: true,
    stackChildrenVertically: false,
    children: (childrenByParent.get(null) ?? []).map(toLayout),
    width: 0,
    height: 0,
    subtreeWidth: 0,
    x: 0,
    y: 0,
  }
}

function measure(node: LayoutNode): number {
  if (node.children.length === 0) {
    node.subtreeWidth = node.width
    return node.subtreeWidth
  }

  if (node.stackChildrenVertically) {
    const maxChildWidth = node.children.reduce((max, child) => Math.max(max, measure(child)), 0)
    node.subtreeWidth = Math.max(node.width, LEAF_INDENT + maxChildWidth)
    return node.subtreeWidth
  }

  const childrenTotal =
    node.children.reduce((sum, child) => sum + measure(child), 0) +
    H_GAP * (node.children.length - 1)
  node.subtreeWidth = Math.max(node.width, childrenTotal)
  return node.subtreeWidth
}

function position(node: LayoutNode, centerX: number, topY: number): number {
  node.x = centerX - node.width / 2
  node.y = topY
  let maxBottom = topY + node.height

  if (node.children.length === 0) return maxBottom

  if (node.stackChildrenVertically) {
    const stackLeftX = node.x + LEAF_INDENT
    let cursorY = topY + node.height + 16
    for (const child of node.children) {
      child.x = stackLeftX
      child.y = cursorY
      maxBottom = Math.max(maxBottom, cursorY + child.height)
      cursorY += child.height + LEAF_V_GAP
    }
    return maxBottom
  }

  const childrenTotal =
    node.children.reduce((sum, child) => sum + child.subtreeWidth, 0) +
    H_GAP * (node.children.length - 1)
  let cursorX = centerX - childrenTotal / 2
  const childTopY = node.isVirtualRoot ? topY : topY + node.height + V_GAP

  for (const child of node.children) {
    const childCenterX = cursorX + child.subtreeWidth / 2
    maxBottom = Math.max(maxBottom, position(child, childCenterX, childTopY))
    cursorX += child.subtreeWidth + H_GAP
  }

  return maxBottom
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let trimmed = text
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1)
  }
  return `${trimmed}…`
}

function drawConnectors(ctx: CanvasRenderingContext2D, node: LayoutNode, palette: Palette) {
  if (node.children.length === 0) return

  ctx.strokeStyle = palette.line
  ctx.lineWidth = 1.5

  if (node.isVirtualRoot) {
    if (node.children.length > 1) {
      const topRailY = node.y - 20
      const firstX = node.children[0].x + node.children[0].width / 2
      const lastX = node.children[node.children.length - 1].x + node.children[node.children.length - 1].width / 2
      ctx.beginPath()
      ctx.moveTo(firstX, topRailY)
      ctx.lineTo(lastX, topRailY)
      ctx.stroke()

      for (const child of node.children) {
        const childX = child.x + child.width / 2
        ctx.beginPath()
        ctx.moveTo(childX, topRailY)
        ctx.lineTo(childX, child.y)
        ctx.stroke()
      }
    }
    for (const child of node.children) {
      drawConnectors(ctx, child, palette)
    }
    return
  }

  if (node.stackChildrenVertically) {
    const trunkX = node.x + LEAF_INDENT / 2
    const lastChild = node.children[node.children.length - 1]
    const lastMidY = lastChild.y + lastChild.height / 2

    ctx.beginPath()
    ctx.moveTo(trunkX, node.y + node.height)
    ctx.lineTo(trunkX, lastMidY)
    ctx.stroke()

    for (const child of node.children) {
      const midY = child.y + child.height / 2
      ctx.beginPath()
      ctx.moveTo(trunkX, midY)
      ctx.lineTo(child.x, midY)
      ctx.stroke()
    }
    return
  }

  const parentX = node.x + node.width / 2
  const parentBottom = node.y + node.height
  const midY = parentBottom + V_GAP / 2

  ctx.beginPath()
  ctx.moveTo(parentX, parentBottom)
  ctx.lineTo(parentX, midY)
  ctx.stroke()

  if (node.children.length > 1) {
    const firstX = node.children[0].x + node.children[0].width / 2
    const lastX = node.children[node.children.length - 1].x + node.children[node.children.length - 1].width / 2
    ctx.beginPath()
    ctx.moveTo(firstX, midY)
    ctx.lineTo(lastX, midY)
    ctx.stroke()
  }

  for (const child of node.children) {
    const childX = child.x + child.width / 2
    ctx.beginPath()
    ctx.moveTo(childX, midY)
    ctx.lineTo(childX, child.y)
    ctx.stroke()
    drawConnectors(ctx, child, palette)
  }
}

function drawNodes(ctx: CanvasRenderingContext2D, node: LayoutNode, palette: Palette) {
  if (!node.isVirtualRoot) {
    roundRect(ctx, node.x, node.y, node.width, node.height, 9)
    ctx.fillStyle = palette.cardBg
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = palette.cardBorder
    ctx.stroke()

    const centerX = node.x + node.width / 2

    ctx.fillStyle = palette.text
    ctx.font = '600 12.5px "DM Sans", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(
      truncateText(ctx, node.title, node.width - 18),
      centerX,
      node.y + (node.height <= LEAF_HEIGHT ? 19 : 22)
    )

    ctx.font = '500 9.5px "DM Sans", system-ui, sans-serif'
    const badgeText = truncateText(ctx, node.badge.toUpperCase(), node.width - 30)
    const pillW = ctx.measureText(badgeText).width + 12
    const pillH = 16
    const pillX = centerX - pillW / 2
    const pillY = node.y + node.height - pillH - 8

    roundRect(ctx, pillX, pillY, pillW, pillH, 8)
    ctx.fillStyle = palette.pillBg
    ctx.fill()
    ctx.fillStyle = palette.pillText
    ctx.fillText(badgeText, centerX, pillY + pillH / 2 + 0.5)
  }

  for (const child of node.children) {
    drawNodes(ctx, child, palette)
  }
}

export function renderStructureImage(options: {
  churchName?: string
  sectionName: string
  nodes: MinistryNode[]
}): { dataUrl: string; filename: string } {
  const { churchName, sectionName, nodes } = options
  const palette = isDarkMode() ? DARK_PALETTE : LIGHT_PALETTE

  const root = buildTree(sectionName, nodes)
  const totalTreeWidth = measure(root)
  const canvasWidth = Math.max(totalTreeWidth + PADDING * 2, 640)
  const bottomY = position(root, canvasWidth / 2, PADDING + HEADER_HEIGHT + 16)
  const canvasHeight = bottomY + PADDING

  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(canvasWidth * SCALE)
  canvas.height = Math.ceil(canvasHeight * SCALE)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not initialize image export.')

  ctx.scale(SCALE, SCALE)

  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, canvasWidth, canvasHeight)

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillStyle = palette.muted
  ctx.font = '600 11px "DM Sans", system-ui, sans-serif'
  ctx.fillText((churchName || 'SUNDAYED').toUpperCase(), canvasWidth / 2, PADDING - 6)

  ctx.fillStyle = palette.text
  ctx.font = '600 20px "DM Sans", system-ui, sans-serif'
  ctx.fillText(sectionName, canvasWidth / 2, PADDING + 12)

  drawConnectors(ctx, root, palette)
  drawNodes(ctx, root, palette)

  return {
    dataUrl: canvas.toDataURL('image/png'),
    filename: `${slugify(sectionName)}-structure.png`,
  }
}

export function downloadStructureImage(dataUrl: string, filename: string) {
  const link = document.createElement('a')
  link.download = filename
  link.href = dataUrl
  link.click()
}
