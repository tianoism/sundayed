import type { MinistryNode } from './types'
import { structureLevel } from './structureLevel'

export type StructureImageFields = {
  showChurchName: boolean
  showNodeName: boolean
  showLevelLabel: boolean
  showMembers: boolean
  showMemberRole: boolean
}

export type StructureImageMember = {
  name: string
  roleLabel?: string | null
}

export const DEFAULT_STRUCTURE_IMAGE_FIELDS: StructureImageFields = {
  showChurchName: true,
  showNodeName: true,
  showLevelLabel: true,
  showMembers: true,
  showMemberRole: false,
}

type Palette = {
  bg: string
  cardBg: string
  cardBorder: string
  text: string
  muted: string
  line: string
  pillBg: string
  pillText: string
  divider: string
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
  divider: '#e4e4e7',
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
  divider: '#2e2e33',
}

type LayoutNode = {
  id: string
  title: string
  badge: string
  memberLines: string[]
  isVirtualRoot?: boolean
  stackChildrenVertically: boolean
  children: LayoutNode[]
  width: number
  height: number
  subtreeWidth: number
  x: number
  y: number
}

const NODE_WIDTH = 188
const LEAF_WIDTH = 178
const H_GAP = 28
const V_GAP = 44
const LEAF_V_GAP = 10
const LEAF_INDENT = 18
const PADDING = 44
const SCALE = 2
const CARD_PAD_Y = 10
const TITLE_HEIGHT = 18
const BADGE_HEIGHT = 16
const MEMBER_LINE_HEIGHT = 15
const ROW_GAP = 6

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

function formatMemberLines(
  members: StructureImageMember[] | undefined,
  fields: StructureImageFields
): string[] {
  if (!fields.showMembers || !members?.length) return []
  return members.map((member) => {
    const role = member.roleLabel?.trim()
    if (fields.showMemberRole && role) return `${member.name} — ${role}`
    return member.name
  })
}

function computeNodeHeight(
  memberLines: string[],
  fields: StructureImageFields
): number {
  const blocks: number[] = []
  if (fields.showNodeName) blocks.push(TITLE_HEIGHT)
  if (fields.showLevelLabel) blocks.push(BADGE_HEIGHT)
  if (memberLines.length > 0) {
    blocks.push(memberLines.length * MEMBER_LINE_HEIGHT + 6)
  }

  if (blocks.length === 0) return 38

  const contentHeight =
    blocks.reduce((sum, h) => sum + h, 0) +
    ROW_GAP * Math.max(blocks.length - 1, 0)
  return CARD_PAD_Y * 2 + contentHeight
}

function buildTree(
  sectionName: string,
  nodes: MinistryNode[],
  membersByNodeId: Map<string, StructureImageMember[]>,
  fields: StructureImageFields
): LayoutNode {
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
    const memberLines = formatMemberLines(membersByNodeId.get(node.id), fields)
    const width = isLeaf ? LEAF_WIDTH : NODE_WIDTH
    const height = computeNodeHeight(memberLines, fields)

    return {
      id: node.id,
      title: node.name,
      badge,
      memberLines,
      stackChildrenVertically: allChildrenAreLeaves,
      children,
      width,
      height,
      subtreeWidth: width,
      x: 0,
      y: 0,
    }
  }

  return {
    id: '__section_root__',
    title: sectionName,
    badge: '',
    memberLines: [],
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

function drawNodes(
  ctx: CanvasRenderingContext2D,
  node: LayoutNode,
  palette: Palette,
  fields: StructureImageFields
) {
  if (!node.isVirtualRoot) {
    roundRect(ctx, node.x, node.y, node.width, node.height, 9)
    ctx.fillStyle = palette.cardBg
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = palette.cardBorder
    ctx.stroke()

    const centerX = node.x + node.width / 2
    let cursorY = node.y + CARD_PAD_Y
    let drewAbove = false

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    if (fields.showNodeName) {
      ctx.fillStyle = palette.text
      ctx.font = '600 12.5px "DM Sans", system-ui, sans-serif'
      ctx.fillText(
        truncateText(ctx, node.title, node.width - 18),
        centerX,
        cursorY + TITLE_HEIGHT / 2
      )
      cursorY += TITLE_HEIGHT
      drewAbove = true
    }

    if (fields.showLevelLabel) {
      if (drewAbove) cursorY += ROW_GAP
      ctx.font = '500 9.5px "DM Sans", system-ui, sans-serif'
      const badgeText = truncateText(ctx, node.badge.toUpperCase(), node.width - 30)
      const pillW = ctx.measureText(badgeText).width + 12
      const pillX = centerX - pillW / 2

      roundRect(ctx, pillX, cursorY, pillW, BADGE_HEIGHT, 8)
      ctx.fillStyle = palette.pillBg
      ctx.fill()
      ctx.fillStyle = palette.pillText
      ctx.fillText(badgeText, centerX, cursorY + BADGE_HEIGHT / 2 + 0.5)
      cursorY += BADGE_HEIGHT
      drewAbove = true
    }

    if (node.memberLines.length > 0) {
      if (drewAbove) {
        cursorY += ROW_GAP
        ctx.strokeStyle = palette.divider
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(node.x + 12, cursorY)
        ctx.lineTo(node.x + node.width - 12, cursorY)
        ctx.stroke()
        cursorY += 5
      } else {
        cursorY += 3
      }

      ctx.fillStyle = palette.muted
      ctx.font = '500 11px "DM Sans", system-ui, sans-serif'
      for (const line of node.memberLines) {
        ctx.fillText(
          truncateText(ctx, line, node.width - 20),
          centerX,
          cursorY + MEMBER_LINE_HEIGHT / 2
        )
        cursorY += MEMBER_LINE_HEIGHT
      }
    }
  }

  for (const child of node.children) {
    drawNodes(ctx, child, palette, fields)
  }
}

export function renderStructureImage(options: {
  churchName?: string
  sectionName: string
  nodes: MinistryNode[]
  membersByNodeId?: Map<string, StructureImageMember[]>
  fields?: Partial<StructureImageFields>
}): { dataUrl: string; filename: string } {
  const { churchName, sectionName, nodes } = options
  const membersByNodeId = options.membersByNodeId ?? new Map<string, StructureImageMember[]>()
  const fields: StructureImageFields = {
    ...DEFAULT_STRUCTURE_IMAGE_FIELDS,
    ...options.fields,
  }
  const palette = isDarkMode() ? DARK_PALETTE : LIGHT_PALETTE
  const headerHeight = fields.showChurchName ? 64 : 44

  const root = buildTree(sectionName, nodes, membersByNodeId, fields)
  const totalTreeWidth = measure(root)
  const canvasWidth = Math.max(totalTreeWidth + PADDING * 2, 640)
  const bottomY = position(root, canvasWidth / 2, PADDING + headerHeight + 16)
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
  if (fields.showChurchName) {
    ctx.fillStyle = palette.muted
    ctx.font = '600 11px "DM Sans", system-ui, sans-serif'
    ctx.fillText((churchName || 'SUNDAYED').toUpperCase(), canvasWidth / 2, PADDING - 6)

    ctx.fillStyle = palette.text
    ctx.font = '600 20px "DM Sans", system-ui, sans-serif'
    ctx.fillText(sectionName, canvasWidth / 2, PADDING + 12)
  } else {
    ctx.fillStyle = palette.text
    ctx.font = '600 20px "DM Sans", system-ui, sans-serif'
    ctx.fillText(sectionName, canvasWidth / 2, PADDING)
  }

  drawConnectors(ctx, root, palette)
  drawNodes(ctx, root, palette, fields)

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
