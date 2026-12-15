import { useEffect, useRef } from 'react'

// Focus stays inside an open dialog and returns to the control that opened it.
export function useDialogAccessibility<T extends HTMLElement>(onClose: () => void) {
  const dialogRef = useRef<T | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const activeDialog = dialog
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    const getFocusable = () => [...activeDialog.querySelectorAll<HTMLElement>(focusableSelector)].filter((element) => element.offsetParent !== null)
    const first = getFocusable()[0]
    ;(first ?? activeDialog).focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = getFocusable()
      if (!items.length) { event.preventDefault(); activeDialog.focus(); return }
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === firstItem || !activeDialog.contains(document.activeElement))) {
        event.preventDefault(); lastItem.focus()
      } else if (!event.shiftKey && (document.activeElement === lastItem || !activeDialog.contains(document.activeElement))) {
        event.preventDefault(); firstItem.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (opener?.isConnected) opener.focus()
    }
  }, [])

  return dialogRef
}
