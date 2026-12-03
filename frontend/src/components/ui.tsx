import { useRef, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight, SearchX, X } from 'lucide-react'
import * as Dialog from '@radix-ui/react-dialog'
import type { Patient } from '../data/domain'

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="section-label">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {action && <div className="heading-action">{action}</div>}
    </div>
  )
}

export function Panel({
  id,
  title,
  description,
  action,
  className = '',
  children,
}: {
  id?: string
  title?: string
  description?: string
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section id={id} className={`panel ${className}`}>
      {(title || action) && (
        <div className="panel-header">
          <div>
            {title && <h2>{title}</h2>}
            {description && (
              <p className="muted panel-description">{description}</p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function StatusBadge({ status }: { status: 'active' | 'review' }) {
  return (
    <span
      className={`badge ${status === 'active' ? 'badge-positive' : 'badge-review'}`}
    >
      <span className="status-dot" />
      {status === 'active' ? 'Actif' : 'À consulter'}
    </span>
  )
}

export function PatientAvatar({
  patient,
  small = false,
}: {
  patient: Patient
  small?: boolean
}) {
  return (
    <span
      className={`avatar patient-avatar ${small ? 'avatar-small' : ''}`}
      aria-hidden="true"
    >
      {patient.initials}
    </span>
  )
}

export function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
}: {
  label: string
  value: ReactNode
  detail?: string
  icon: LucideIcon
}) {
  return (
    <div className="metric-card">
      <div className="metric-top">
        <span>{label}</span>
        <span className="metric-icon">
          <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
        </span>
      </div>
      <div className="metric-value">{value}</div>
      {detail && <p className="metric-detail">{detail}</p>}
    </div>
  )
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="empty-state" role="status">
      <SearchX size={30} strokeWidth={1.5} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  )
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="segmented-control" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={value === option.value}
          className={value === option.value ? 'selected' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Drawer({
  title,
  subtitle,
  children,
  onClose,
}: {
  title: string
  subtitle?: string
  children: ReactNode
  onClose: () => void
}) {
  const opener = useRef(document.activeElement as HTMLElement | null)
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="drawer-overlay" />
        <Dialog.Content
          className="drawer"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            opener.current?.focus()
          }}
        >
          <div className="drawer-header">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>
                {subtitle ||
                  'Consultez les informations du dossier de suivi.'}
              </Dialog.Description>
            </div>
            <Dialog.Close
              className="icon-button"
              aria-label="Fermer le panneau"
            >
              <X size={22} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="drawer-body">{children}</div>
          <div className="drawer-footer">
              <span className="muted">LOOKi · Suivi professionnel</span>
            <Dialog.Close className="button button-secondary">
              Fermer
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function ExternalArrow() {
  return <ArrowUpRight size={16} aria-hidden="true" />
}
