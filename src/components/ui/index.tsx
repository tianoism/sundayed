import { Children, cloneElement, forwardRef, isValidElement, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type LabelHTMLAttributes, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode, type Ref, type SelectHTMLAttributes } from 'react'
import { ArrowLeft, ArrowRight, ArrowUp, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, Ellipsis, Eye, EyeOff, GitBranch, Menu as MenuIcon, Pencil, RefreshCw, Search, Sparkles, TableProperties, Upload, UserRound, UsersRound, X, Check } from 'lucide-react'

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
type ButtonSize = 'small' | 'medium' | 'large'
type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'primary', size = 'medium', className = '', ...props }, ref) {
  return <button {...props} ref={ref} className={`ui-button ui-button-${variant} ui-button-${size} ${className}`} />
})

export function IconButton({ label, tooltip = label, className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tooltip?: string }) {
  return <button {...props} type={props.type ?? 'button'} aria-label={label} title={tooltip} className={`ui-icon-button ${className}`}>{children}</button>
}

export function Checkbox({ label, hint, indeterminate = false, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; hint?: ReactNode; indeterminate?: boolean }) {
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (inputRef.current) inputRef.current.indeterminate = indeterminate }, [indeterminate])
  return <label className={`ui-choice ${className}`}><input {...props} ref={inputRef} type="checkbox" /><span className="ui-choice-box" aria-hidden="true" /><span className="ui-choice-copy"><span>{label}</span>{hint && <small>{hint}</small>}</span></label>
}

export function Radio({ label, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return <label className={`ui-choice ${className}`}><input {...props} type="radio" /><span className="ui-choice-radio" aria-hidden="true" /><span className="ui-choice-copy">{label}</span></label>
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <span className={`ui-select-wrap ${className}`}><select {...props} className="ui-select">{props.children}</select><ChevronDown size={16} aria-hidden="true" /></span>
}

export function Combobox(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} role="combobox" aria-autocomplete={props['aria-autocomplete'] ?? 'list'} className={`ui-combobox ${props.className ?? ''}`} />
}

export function Menu({ label, trigger, children, className = '' }: { label: string; trigger: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  const wrapper = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLElement | null>(null)
  const menuId = useId()
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: globalThis.MouseEvent) => { if (!wrapper.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', closeOutside)
    wrapper.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    return () => document.removeEventListener('mousedown', closeOutside)
  }, [open])
  function close(restoreFocus: boolean) {
    setOpen(false)
    if (restoreFocus) requestAnimationFrame(() => triggerRef.current?.focus())
  }
  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = Array.from(wrapper.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])
    const current = items.indexOf(document.activeElement as HTMLElement)
    if (event.key === 'Escape') { event.preventDefault(); close(true) }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      items[(current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
    }
    if (event.key === 'Home') { event.preventDefault(); items[0]?.focus() }
    if (event.key === 'End') { event.preventDefault(); items.at(-1)?.focus() }
    if (event.key === 'Tab') close(false)
  }
  const button = isValidElement(trigger) ? cloneElement(trigger as ReactElement<{ ref?: Ref<HTMLElement>; 'aria-haspopup'?: string; 'aria-expanded'?: boolean; 'aria-controls'?: string; onClick?: () => void }>, {
    ref: triggerRef,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': menuId,
    onClick: () => setOpen((value) => !value),
  }) : trigger
  return <div className={`ui-menu ${className}`} ref={wrapper} onKeyDown={onKeyDown} aria-label={label}>
    {button}{open && <div className="ui-menu-list" id={menuId} role="menu" aria-label={label}>{Children.map(children, (child) => {
      if (!isValidElement(child)) return child
      const menuItem = child as ReactElement<{ role?: string; onClick?: (event: ReactMouseEvent) => void }>
      return cloneElement(menuItem, { role: 'menuitem', onClick: (event) => { menuItem.props.onClick?.(event); close(true) } })
    })}</div>}
  </div>
}

function useDialogFocus(open: boolean, dialogRef: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const opener = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    if (!open) return
    opener.current = document.activeElement as HTMLElement
    const panel = dialogRef.current
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])') ?? [])
    const first = focusables()[0]
    if (first) first.focus()
    else panel?.focus()
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const items = focusables()
      if (!items.length) { event.preventDefault(); panel?.focus(); return }
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items.at(-1)?.focus() }
      else if (!event.shiftKey && document.activeElement === items.at(-1)) { event.preventDefault(); items[0]?.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); requestAnimationFrame(() => opener.current?.focus()) }
  }, [open, dialogRef])
}

export function Dialog({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null)
  useDialogFocus(true, ref, onClose)
  return <div className="ui-overlay" onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) onClose() }}><section ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`ui-dialog ${className}`}>{children}</section></div>
}

export function Panel({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLElement>(null)
  useDialogFocus(true, ref, onClose)
  return <div className="ui-overlay ui-panel-overlay" onMouseDown={(event: ReactMouseEvent<HTMLDivElement>) => { if (event.target === event.currentTarget) onClose() }}><aside ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`ui-panel ${className}`}>{children}</aside></div>
}

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; className?: string }) {
  return <span className={`ui-badge ui-badge-${tone} ${className}`}>{children}</span>
}

export function Chip({ children, className = '', ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={`ui-chip ${className}`}>{children}</span>
}

export function Card({ children, className = '', ...props }: HTMLAttributes<HTMLElement>) {
  return <section {...props} className={`ui-card ${className}`}>{children}</section>
}

export function ListRow({ children, className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`ui-list-row ${className}`}>{children}</div>
}

export function DataTable({ children, label, className = '' }: { children: ReactNode; label: string; className?: string }) {
  return <div className={`ui-data-table ${className}`} role="region" aria-label={label} tabIndex={0}>{children}</div>
}

export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return <span className="ui-tooltip-wrap">{children}<span role="tooltip" className="ui-tooltip">{label}</span></span>
}

export function Toast({ children, tone = 'success' }: { children: ReactNode; tone?: 'success' | 'warning' | 'danger' }) {
  return <div className={`ui-toast ui-toast-${tone}`} role="status" aria-live="polite">{children}</div>
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <section className="ui-empty-state"><h2>{title}</h2>{children && <p>{children}</p>}{action}</section>
}

export { default as LoadingIndicator } from '../LoadingIndicator'

export function DirectionalIcon({ direction = 'right', size = 18 }: { direction?: 'right' | 'left' | 'down' | 'previous' | 'next'; size?: number }) {
  const Icon = direction === 'left' ? ArrowLeft : direction === 'previous' ? ChevronLeft : direction === 'next' ? ChevronRight : direction === 'down' ? ChevronDown : ArrowRight
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />
}

const standardIcons = { sparkles: Sparkles, refresh: RefreshCw, download: Download, table: TableProperties, search: Search, users: UsersRound, sortUp: ArrowUp, upload: Upload, eye: Eye, eyeOff: EyeOff, close: X, ellipsis: Ellipsis, check: Check, moveUp: ChevronUp, moveDown: ChevronDown, edit: Pencil, schedule: CalendarDays, structure: GitBranch, person: UserRound, menu: MenuIcon, arrowRight: ArrowRight }
export function StandardIcon({ name, size = 18 }: { name: keyof typeof standardIcons; size?: number }) {
  const Icon = standardIcons[name]
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" />
}

export function FormField({ label, hint, error, htmlFor, children, className = '' }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; htmlFor?: string; children: ReactNode; className?: string } & Omit<LabelHTMLAttributes<HTMLLabelElement>, 'children'>) {
  const id = useId()
  const target = htmlFor ?? id
  return <div className={`ui-field ${className}`}><label htmlFor={target}>{label}</label>{isValidElement(children) ? cloneElement(children as ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }>, { id: (children.props as { id?: string }).id ?? target, 'aria-describedby': [hint ? `${target}-hint` : '', error ? `${target}-error` : ''].filter(Boolean).join(' ') || undefined, 'aria-invalid': Boolean(error) }) : children}{hint && <small id={`${target}-hint`}>{hint}</small>}{error && <small id={`${target}-error`} className="ui-field-error">{error}</small>}</div>
}

