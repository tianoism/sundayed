import { formatName } from './formatName'

export type UniqueNameKind = 'volunteer' | 'structure' | 'tag'

export function duplicateNameMessage(kind: UniqueNameKind, rawName: string): string {
  const name = formatName(rawName)
  if (kind === 'volunteer') return `A volunteer named ${name} already exists. Add a last name, nickname or initial so you can tell them apart.`
  if (kind === 'structure') return `${name} is already used in your structure. Every ministry, branch and role needs its own name. Add a word to tell them apart, for example Photographer (Youth).`
  return `A tag named ${name} already exists.`
}

export function mapUniqueNameError(error: unknown, kind: UniqueNameKind, rawName: string): unknown {
  if (!error || typeof error !== 'object') return error
  const value = error as { code?: string; message?: string; details?: string; hint?: string }
  if (value.code !== '23505') return error
  const constraint = kind === 'volunteer' ? 'volunteers_church_name_key'
    : kind === 'structure' ? 'ministry_nodes_church_name_key'
    : 'tags_church_name_key'
  const text = `${value.message ?? ''} ${value.details ?? ''} ${value.hint ?? ''}`
  return text.includes(constraint) ? new Error(duplicateNameMessage(kind, rawName)) : error
}
