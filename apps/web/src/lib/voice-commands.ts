import type { NavigateFunction } from 'react-router-dom';

export const DESK_ROUTES: Record<string, string> = {
  overview: '/',
  home: '/',
  reception: '/reception',
  triage: '/triage',
  doctor: '/doctor',
  lab: '/lab',
  pharmacy: '/pharmacy',
  billing: '/billing',
  display: '/display',
  patients: '/patients',
};

export interface CommonCommandHandlers {
  onConfirm?: () => void;
  onCancel?: () => void;
  onUndo?: () => void;
  onNextPatient?: () => void;
  onApprove?: () => void;
  onPrint?: () => void;
  onRepeatRx?: () => void;
  onApplyTemplate?: (templateQuery: string) => void;
  onCustomCommand?: (cmd: string) => void;
}

/**
 * Shared handler for global & clinical desk voice commands:
 * "confirm", "register", "save vitals", "approve", "complete lab", "dispense all", "settle bill",
 * "print prescription", "repeat last prescription", "apply template <name>",
 * "cancel", "undo", "next patient", "go to <desk>".
 */
export function handleDeskVoiceCommand(
  cmd: string,
  navigate: NavigateFunction,
  handlers: CommonCommandHandlers,
): boolean {
  if (cmd === 'confirm' || cmd === 'register' || cmd === 'save vitals' || cmd === 'complete lab' || cmd === 'settle bill') {
    handlers.onConfirm?.();
    return true;
  }
  if (cmd === 'approve') {
    if (handlers.onApprove) handlers.onApprove();
    else handlers.onConfirm?.();
    return true;
  }
  if (cmd === 'print prescription') {
    handlers.onPrint?.();
    return true;
  }
  if (cmd === 'repeat last prescription') {
    handlers.onRepeatRx?.();
    return true;
  }
  if (cmd.startsWith('apply template:')) {
    const q = cmd.slice('apply template:'.length).trim();
    handlers.onApplyTemplate?.(q);
    return true;
  }
  if (cmd === 'cancel') {
    handlers.onCancel?.();
    return true;
  }
  if (cmd === 'undo') {
    handlers.onUndo?.();
    return true;
  }
  if (cmd === 'next patient') {
    handlers.onNextPatient?.();
    return true;
  }
  if (cmd.startsWith('go to ')) {
    const desk = cmd.replace('go to ', '').trim();
    const route = DESK_ROUTES[desk];
    if (route) {
      navigate(route);
      return true;
    }
  }
  if (handlers.onCustomCommand) {
    handlers.onCustomCommand(cmd);
    return true;
  }
  return false;
}
