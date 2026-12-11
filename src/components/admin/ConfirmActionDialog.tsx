import React from 'react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Loader2 } from 'lucide-react'

/**
 * Confirmação obrigatória de operações sensíveis da Central Borali
 * (aprovar, suspender, reativar). Nenhuma ação destrutiva é executada
 * direto no clique — sempre passa por este modal.
 */

export type ConfirmActionKind = 'approve' | 'suspend'

export interface ConfirmActionConfig {
  title: string
  description: string
  confirmLabel: string
  destructive?: boolean
}

interface ConfirmActionDialogProps {
  open: boolean
  config: ConfirmActionConfig | null
  busy?: boolean
  onConfirm: () => void
  onOpenChange: (open: boolean) => void
}

export const ConfirmActionDialog: React.FC<ConfirmActionDialogProps> = ({
  open,
  config,
  busy,
  onConfirm,
  onOpenChange,
}) => (
  <AlertDialog open={open} onOpenChange={onOpenChange}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{config?.title}</AlertDialogTitle>
        <AlertDialogDescription>{config?.description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
        <AlertDialogAction
          disabled={busy}
          onClick={(e) => {
            e.preventDefault()
            onConfirm()
          }}
          className={
            config?.destructive
              ? 'bg-amber-600 text-white hover:bg-amber-700 focus-visible:ring-amber-300'
              : undefined
          }
        >
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
          {busy ? 'Aplicando…' : config?.confirmLabel}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
)
