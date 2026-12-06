import { reactive } from 'vue'

export type DialogMode = 'confirm' | 'prompt' | 'alert'
export type DialogColor = 'primary' | 'success' | 'warning' | 'error' | 'info'

export interface DialogOptions {
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  color?: DialogColor
  icon?: string
  inputLabel?: string
  inputPlaceholder?: string
  defaultValue?: string
  suggestions?: string[]
  required?: boolean
}

interface InternalDialogState {
  open: boolean
  mode: DialogMode
  title: string
  message: string
  confirmText: string
  cancelText: string
  color: DialogColor
  icon: string
  inputLabel: string
  inputPlaceholder: string
  inputValue: string
  suggestions: string[]
  required: boolean
  errorText: string
}

export const appDialogState = reactive<InternalDialogState>({
  open: false,
  mode: 'confirm',
  title: 'Xác nhận thao tác',
  message: '',
  confirmText: 'Xác nhận',
  cancelText: 'Hủy bỏ',
  color: 'primary',
  icon: 'ri-question-line',
  inputLabel: 'Nhập thông tin',
  inputPlaceholder: '',
  inputValue: '',
  suggestions: [],
  required: false,
  errorText: '',
})

let resolver: ((val: any) => void) | null = null

function openDialog(mode: DialogMode, opts: DialogOptions): Promise<any> {
  if (resolver) {
    // Đóng hộp thoại cũ an toàn nếu bị gọi chồng
    const prev = resolver
    resolver = null
    prev(mode === 'prompt' ? null : false)
  }

  const defaultColor: DialogColor = mode === 'alert' ? 'error' : 'primary'
  const defaultIcon = mode === 'alert'
    ? 'ri-error-warning-line'
    : mode === 'prompt'
      ? 'ri-edit-box-line'
      : 'ri-question-line'

  appDialogState.mode = mode
  appDialogState.title = opts.title || (mode === 'alert' ? 'Thông báo' : 'Xác nhận thao tác')
  appDialogState.message = opts.message
  appDialogState.confirmText = opts.confirmText || (mode === 'alert' ? 'Đã hiểu' : 'Xác nhận')
  appDialogState.cancelText = opts.cancelText || 'Hủy bỏ'
  appDialogState.color = opts.color || defaultColor
  appDialogState.icon = opts.icon || defaultIcon
  appDialogState.inputLabel = opts.inputLabel || 'Lý do / Ghi chú'
  appDialogState.inputPlaceholder = opts.inputPlaceholder || 'Nhập nội dung...'
  appDialogState.inputValue = opts.defaultValue ?? ''
  appDialogState.suggestions = opts.suggestions || []
  appDialogState.required = !!opts.required
  appDialogState.errorText = ''
  appDialogState.open = true

  return new Promise((resolve) => {
    resolver = resolve
  })
}

export function resolveAppDialog(confirmed: boolean) {
  if (confirmed && appDialogState.mode === 'prompt' && appDialogState.required && !appDialogState.inputValue.trim()) {
    appDialogState.errorText = 'Vui lòng nhập nội dung trước khi xác nhận'
    return
  }

  const done = resolver
  resolver = null
  appDialogState.open = false

  if (!done) return
  if (appDialogState.mode === 'alert') return done(undefined)
  if (appDialogState.mode === 'prompt') return done(confirmed ? appDialogState.inputValue.trim() : null)
  return done(confirmed)
}

export function appConfirm(opts: string | DialogOptions): Promise<boolean> {
  return openDialog('confirm', typeof opts === 'string' ? { message: opts } : opts)
}

export function appPrompt(opts: string | DialogOptions): Promise<string | null> {
  return openDialog('prompt', typeof opts === 'string' ? { message: opts } : opts)
}

export function appAlert(opts: string | DialogOptions): Promise<void> {
  return openDialog('alert', typeof opts === 'string' ? { message: opts } : opts)
}

export function useAppDialog() {
  return {
    confirm: appConfirm,
    prompt: appPrompt,
    alert: appAlert,
  }
}
