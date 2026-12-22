// Сохранение файла. На телефоне — системное окно «Поделиться»
// («Сохранить в Файлы»), на компьютере — обычное скачивание.
export async function saveFile(win, name, text) {
  const file = new win.File([text], name, { type: 'application/json' });
  const nav = win.navigator;
  if (win.matchMedia('(pointer: coarse)').matches && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return true;
    } catch (e) {
      if (e.name === 'AbortError') return false;
    }
  }
  const link = win.document.createElement('a');
  link.href = win.URL.createObjectURL(file);
  link.download = name;
  link.click();
  win.setTimeout(() => win.URL.revokeObjectURL(link.href), 60000);
  return true;
}
