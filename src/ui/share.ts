/** Compartilha um arquivo (iPhone: salvar em Arquivos/iCloud Drive ou abrir no Calendário). Sem suporte, baixa o arquivo. */
export async function shareFile(blob: Blob, name: string, title: string): Promise<boolean> {
  const file = new File([blob], name, { type: blob.type });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}

/** Abre um arquivo .ics: no iPhone, o Safari mostra "Adicionar ao Calendário". */
export async function openCalendarFile(ics: string, name: string) {
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  // No app instalado no iPhone, baixar não abre o Calendário: usa o menu Compartilhar.
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  const file = new File([blob], name, { type: 'text/calendar' });
  if (standalone && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Avisos do Farol' }); return; } catch { /* cancelou: cai no download */ }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
