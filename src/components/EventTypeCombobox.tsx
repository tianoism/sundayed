import { useId, useMemo, useState } from 'react'
import { buildEventTypeOptions, normalizeEventType, type EventTypeOption } from '../lib/eventTypes'

export default function EventTypeCombobox({ value, options, disabled, onChange }: {
  value: string
  options: EventTypeOption[]
  disabled: boolean
  onChange: (value: string) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const matches = useMemo(() => buildEventTypeOptions(options.flatMap((option) => Array.from({ length: option.count }, () => option.label)), value), [options, value])
  const normalizedValue = normalizeEventType(value)
  const hasExactMatch = options.some((option) => normalizeEventType(option.label).toLocaleLowerCase() === normalizedValue.toLocaleLowerCase())
  const choices = options.length === 0 ? [] : [...matches, ...(normalizedValue && !hasExactMatch ? [{ label: `Create “${normalizedValue}”`, value: normalizedValue, create: true }] : [])]
  const listId = `${id}-options`
  const activeChoice = open ? choices[activeIndex] : undefined

  function choose(label: string) {
    onChange(normalizeEventType(label))
    setOpen(false)
    setActiveIndex(0)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!choices.length) return
      event.preventDefault()
      const wasOpen = open
      setOpen(true)
      setActiveIndex((current) => !wasOpen
        ? event.key === 'ArrowDown' ? 0 : choices.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % choices.length : (current - 1 + choices.length) % choices.length)
    } else if (event.key === 'Enter' && open && activeChoice) {
      event.preventDefault()
      choose('value' in activeChoice ? activeChoice.value : activeChoice.label)
    } else if (event.key === 'Escape' && open) {
      event.preventDefault()
      setOpen(false)
    }
  }

  return <div className="event-type-combobox">
    <input
      id="event-type"
      role="combobox"
      aria-autocomplete="list"
      aria-expanded={open && choices.length > 0}
      aria-controls={listId}
      aria-activedescendant={activeChoice ? `${listId}-${activeIndex}` : undefined}
      autoComplete="off"
      value={value}
      onChange={(event) => { onChange(event.target.value); setActiveIndex(0); setOpen(true) }}
      onFocus={() => { if (choices.length) setOpen(true) }}
      onBlur={() => setOpen(false)}
      onKeyDown={handleKeyDown}
      maxLength={80}
      required
      disabled={disabled}
      aria-describedby="event-type-help"
    />
    {open && choices.length > 0 && <div id={listId} className="event-type-options" role="listbox" aria-label="Event types">
      {choices.map((choice, index) => {
        const isCreate = 'create' in choice
        const label = isCreate ? choice.label : choice.label
        const valueToUse = isCreate ? choice.value : choice.label
        return <div key={`${valueToUse}-${index}`} id={`${listId}-${index}`} role="option" aria-selected={index === activeIndex} className={`event-type-option ${index === activeIndex ? 'active' : ''}`} onMouseDown={(event) => event.preventDefault()} onClick={() => choose(valueToUse)}>
          {isCreate ? label : <><span>{label}</span><small>{choice.count}</small></>}
        </div>
      })}
    </div>}
    <div className="visually-hidden" role="status" aria-live="polite">{open && choices.length ? `${choices.length} event type suggestions available` : ''}</div>
  </div>
}
