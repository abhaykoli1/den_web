import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import { formatCurrency } from '../lib/format'
import type { Member } from '../types'
import { TextInput } from './ui'

type MenuPlacement = {
  openAbove: boolean
  style: CSSProperties
}

export default function MemberPicker({ members, value, disabledIds, onChange, ariaLabel, emptyLabel = 'Guest', includeGuest = true }: {
  members: Member[]
  value: string | null
  disabledIds?: Set<string>
  onChange: (memberId: string | null) => void
  ariaLabel: string
  emptyLabel?: string
  includeGuest?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [menuPlacement, setMenuPlacement] = useState<MenuPlacement | null>(null)
  const pickerRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = members.find((member) => member.id === value)
  const matchingMembers = members.filter((member) =>
    `${member.name} ${member.phone ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()),
  )

  const calculateMenuPlacement = useCallback((): MenuPlacement | null => {
    const bounds = pickerRef.current?.getBoundingClientRect()
    if (!bounds) return null

    const mobile = window.matchMedia('(max-width: 900px)').matches
    const bottomInset = mobile ? 88 : 12
    const topInset = mobile ? 64 : 12
    const spaceBelow = window.innerHeight - bounds.bottom - bottomInset
    const spaceAbove = bounds.top - topInset
    const openAbove = spaceBelow < 250 && spaceAbove > spaceBelow
    const maxHeight = Math.max(100, Math.min(320, openAbove ? spaceAbove : spaceBelow))

    return {
      openAbove,
      style: {
        position: 'fixed',
        zIndex: 120,
        ...(openAbove
          ? { bottom: window.innerHeight - bounds.top + 4 }
          : { top: bounds.bottom + 4 }),
        left: bounds.left,
        width: bounds.width,
        maxHeight,
      },
    }
  }, [])

  const toggleOpen = () => {
    if (open) {
      setOpen(false)
      return
    }
    setMenuPlacement(calculateMenuPlacement())
    setOpen(true)
    setQuery('')
  }

  useEffect(() => {
    if (!open) return
    const reposition = () => setMenuPlacement(calculateMenuPlacement())
    const closeOnOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !pickerRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('resize', reposition)
    document.addEventListener('scroll', reposition, true)
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      window.removeEventListener('resize', reposition)
      document.removeEventListener('scroll', reposition, true)
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open, calculateMenuPlacement])

  return (
    <div className="member-picker" ref={pickerRef}>
      <button
        type="button"
        className="input member-picker-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
      >
        <span>{selected?.name ?? emptyLabel}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && menuPlacement && createPortal(
        <div
          ref={menuRef}
          className={`member-picker-menu${menuPlacement.openAbove ? ' open-above' : ''}`}
          style={menuPlacement.style}
        >
          <TextInput
            autoFocus
            className="member-picker-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name or phone"
            aria-label={`Search ${ariaLabel.toLowerCase()}`}
          />
          <div className="member-picker-options" role="listbox" aria-label={ariaLabel}>
            {includeGuest && (
              <button
                type="button"
                role="option"
                aria-selected={!value}
                className={`member-picker-option${!value ? ' selected' : ''}`}
                onClick={() => {
                  onChange(null)
                  setOpen(false)
                }}
              >
                Guest
              </button>
            )}
            {matchingMembers.map((member) => (
              <button
                key={member.id}
                type="button"
                role="option"
                aria-selected={value === member.id}
                className={`member-picker-option${value === member.id ? ' selected' : ''}`}
                disabled={disabledIds?.has(member.id)}
                onClick={() => {
                  onChange(member.id)
                  setOpen(false)
                }}
              >
                <span>{member.name}{member.phone ? ` · ${member.phone}` : ''}</span>
                {member.dueAmount > 0
                  ? <span className="money-red">Due {formatCurrency(member.dueAmount)}</span>
                  : member.walletBalance > 0
                    ? <span className="money-gold">Wallet {formatCurrency(member.walletBalance)}</span>
                    : null}
              </button>
            ))}
            {matchingMembers.length === 0 && <span className="muted small member-picker-empty">No players match this search.</span>}
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
