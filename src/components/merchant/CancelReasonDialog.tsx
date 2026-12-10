import React, { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

// ---------------------------------------------------------------------------
// Justificativa obrigatória para recusa/cancelamento de pedido.
// Extraída da fila de pedidos do lojista para ser reaproveitada também no
// diálogo de detalhe (OrderDetailDialog).
// ---------------------------------------------------------------------------

export const CancelReasonDialog: React.FC<{
  open: boolean
  orderNumber: string
  busy?: boolean
  onClose: () => void
  onConfirm: (reason: string) => void
}> = ({ open, orderNumber, busy = false, onClose, onConfirm }) => {
  const [text, setText] = useState('')
  const [error, setError] = useState('')

  // Reabrir sempre com o campo limpo
  useEffect(() => {
    if (open) {
      setText('')
      setError('')
    }
  }, [open])

  const trimmed = text.trim()
  const canConfirm = trimmed.length > 0 && !busy

  const handleConfirm = () => {
    if (!trimmed) {
      setError('Informe a justificativa — o cancelamento exige motivo.')
      return
    }
    onConfirm(trimmed)
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-sm">Recusar/cancelar {orderNumber}</DialogTitle>
          <DialogDescription className="text-xs">
            A justificativa é obrigatória e fica registrada no histórico do pedido. O estoque dos
            itens é restaurado automaticamente.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="cancel-reason" className="text-xs">
            Justificativa
          </Label>
          <Textarea
            id="cancel-reason"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setError('')
            }}
            placeholder="Ex.: Produto em falta no estoque."
            rows={3}
            className="text-xs"
          />
          {error && <p className="text-[11px] text-red-600">{error}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" className="text-xs" onClick={onClose}>
            Voltar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            className="text-xs"
            disabled={!canConfirm}
            onClick={handleConfirm}
          >
            Confirmar cancelamento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default CancelReasonDialog
