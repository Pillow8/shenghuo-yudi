export interface Modal {
  panel: HTMLElement;
  closed: boolean;
  close: (restoreFocus?: boolean) => void;
}

let activeModal: Modal | undefined;

export function closeActiveModal(restoreFocus = false): void {
  activeModal?.close(restoreFocus);
}

export function openModal(
  title: string,
  className = '',
  options: { opener?: HTMLElement; onClose?: () => void } = {},
): Modal {
  closeActiveModal();
  const trigger = options.opener ?? document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.className = `modal ${className}`;
  dialog.setAttribute('aria-labelledby', 'modal-title');
  const panel = document.createElement('section');
  panel.className = 'modal-panel';
  const header = document.createElement('header');
  header.className = 'modal-header';
  const heading = document.createElement('h2');
  heading.id = 'modal-title';
  heading.textContent = title;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'icon-button close-icon';
  close.setAttribute('aria-label', `关闭${title}`);
  header.append(heading, close);
  panel.append(header);
  dialog.append(panel);

  const hasNativeModal = typeof dialog.showModal === 'function';

  function onEscape(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.isComposing) return;
    event.preventDefault();
    modal.close();
  }

  const modal: Modal = {
    panel,
    closed: false,
    close(restoreFocus = true) {
      if (modal.closed) return;
      modal.closed = true;
      try {
        if (hasNativeModal && dialog.open && typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      } finally {
        document.removeEventListener('keydown', onEscape);
        dialog.remove();
        if (activeModal === modal) activeModal = undefined;
        document.documentElement.classList.remove('modal-open');
      }
      if (restoreFocus && trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
      options.onClose?.();
    },
  };

  let backdropPressed = false;
  dialog.addEventListener('pointerdown', (event) => { backdropPressed = event.target === dialog; });
  dialog.addEventListener('click', (event) => {
    if (backdropPressed && event.target === dialog) modal.close();
  });
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    modal.close();
  });
  document.addEventListener('keydown', onEscape);
  close.addEventListener('click', () => modal.close());

  document.body.append(dialog);
  activeModal = modal;
  try {
    if (hasNativeModal) {
      dialog.showModal();
    } else {
      dialog.classList.add('modal-fallback');
      dialog.setAttribute('open', '');
    }
    document.documentElement.classList.add('modal-open');
  } catch {
    modal.close(false);
  }
  return modal;
}
