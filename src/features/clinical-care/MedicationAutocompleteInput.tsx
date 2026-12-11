import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { INPUT_CLASS } from '../../design-system/FormPrimitives.tsx'
import { searchLocalMedications } from '../../domain/medicationsCatalog.ts'
import { useMockStore } from '../../mocks/useMockStore.ts'
import {
  createPrescriptionClient,
  type MedicationCatalogItemDto,
} from '../../services/prescriptionClient.ts'

export interface MedicationAutocompleteInputProps {
  id: string
  name?: string
  value: string
  onChange: (nextValue: string) => void
  onSelectCatalogItem?: (item: MedicationCatalogItemDto) => void
  placeholder?: string
  disabled?: boolean
  required?: boolean
  maxLength?: number
  className?: string
}

export function MedicationAutocompleteInput({
  id,
  name,
  value,
  onChange,
  onSelectCatalogItem,
  placeholder = 'Escribe para buscar medicamento o ingresa uno libre',
  disabled = false,
  required = false,
  maxLength = 200,
  className = INPUT_CLASS,
}: MedicationAutocompleteInputProps) {
  const { authMode, prescriptionApiUrl } = useMockStore()
  const isLive = authMode === 'identity'
  const client = useMemo(() => createPrescriptionClient(prescriptionApiUrl), [prescriptionApiUrl])
  const listboxId = useId()

  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [remoteItems, setRemoteItems] = useState<MedicationCatalogItemDto[] | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const localMatches = useMemo(() => searchLocalMedications(value, 12), [value])
  const suggestions = isLive && remoteItems !== null ? remoteItems : localMatches

  useEffect(() => {
    if (!open || !isLive) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      client
        .searchMedications(value, 12)
        .then((res) => {
          if (!cancelled) {
            setRemoteItems(res.items)
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRemoteItems(null)
          }
        })
    }, 180)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [client, isLive, open, value])

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  function pickSuggestion(item: MedicationCatalogItemDto) {
    onChange(item.displayName)
    onSelectCatalogItem?.(item)
    setOpen(false)
    setActiveIndex(-1)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      setOpen(true)
      setActiveIndex(0)
      return
    }
    if (!open || suggestions.length === 0) return

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((idx) => (idx + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((idx) => (idx <= 0 ? suggestions.length - 1 : idx - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0 && activeIndex < suggestions.length) {
      event.preventDefault()
      pickSuggestion(suggestions[activeIndex])
    } else if (event.key === 'Escape') {
      setOpen(false)
      setActiveIndex(-1)
    }
  }

  const visibleSuggestions = open ? suggestions : []

  return (
    <div ref={containerRef} className="relative">
      <input
        id={id}
        name={name}
        type="text"
        role="combobox"
        aria-expanded={open && visibleSuggestions.length > 0}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={
          activeIndex >= 0 && visibleSuggestions[activeIndex]
            ? `${listboxId}-opt-${activeIndex}`
            : undefined
        }
        autoComplete="off"
        value={value}
        disabled={disabled}
        required={required}
        maxLength={maxLength}
        placeholder={placeholder}
        className={className}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          onChange(event.target.value)
          setOpen(true)
          setActiveIndex(-1)
        }}
        onKeyDown={handleKeyDown}
      />

      {open && visibleSuggestions.length > 0 ? (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-md border border-divider bg-surface py-1 shadow-lg"
        >
          {visibleSuggestions.map((item, idx) => {
            const isHighlighted = idx === activeIndex
            return (
              <li
                key={item.id}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={isHighlighted}
                onMouseDown={(event) => {
                  event.preventDefault()
                  pickSuggestion(item)
                }}
                onMouseEnter={() => setActiveIndex(idx)}
                className={`cursor-pointer px-3 py-2 text-xs ${
                  isHighlighted ? 'bg-clinical/10 text-ink' : 'text-ink hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{item.displayName}</span>
                  <span className="font-mono text-[11px] text-ink-muted">{item.code}</span>
                </div>
                <p className="mt-0.5 text-[11px] text-ink-muted">
                  {item.commercialName ? `${item.commercialName} · ` : ''}
                  {item.administrationRoute} · Sugerido: {item.suggestedDose}, {item.suggestedFrequency} ({item.suggestedDuration})
                </p>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
