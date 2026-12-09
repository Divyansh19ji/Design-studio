import * as Dialog from '@radix-ui/react-dialog';
import { HelpCircle, Keyboard, X } from 'lucide-react';
import { useState } from 'react';

const SHORTCUTS = [
  { keys: 'Space', desc: 'Play / Pause timeline' },
  { keys: 'S', desc: 'Split selected layer at playhead' },
  { keys: 'Delete / Backspace', desc: 'Delete selected layer(s)' },
  { keys: 'Ctrl / Cmd + Z', desc: 'Undo last edit or AI turn' },
  { keys: 'Ctrl / Cmd + Shift + Z', desc: 'Redo' },
  { keys: 'Ctrl / Cmd + D', desc: 'Duplicate selected layer' },
  { keys: 'Arrow Keys', desc: 'Nudge selected layer by 1px' },
  { keys: 'Shift + Arrow Keys', desc: 'Nudge selected layer by 10px' },
  { keys: 'Double-click Text', desc: 'Quick-edit text content' },
];

export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          title="Keyboard shortcuts"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 transition"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/60 z-50" />
        <Dialog.Content className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <Dialog.Title className="text-sm font-semibold flex items-center gap-2 text-slate-100">
              <Keyboard className="w-4 h-4 text-sky-400" />
              Keyboard Shortcuts
            </Dialog.Title>
            <Dialog.Close className="p-1 rounded hover:bg-slate-800 text-slate-400">
              <X className="w-4 h-4" />
            </Dialog.Close>
          </div>

          <div className="divide-y divide-slate-800">
            {SHORTCUTS.map((item) => (
              <div key={item.keys} className="py-2 flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-300">{item.desc}</span>
                <kbd className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-[11px] text-sky-300 shrink-0">
                  {item.keys}
                </kbd>
              </div>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
