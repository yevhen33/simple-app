const NAME_LENGTH = 8;

/** "holiday-photo.jpg" -> "holiday-...jpg", "cat.png" -> "cat.png" */
export function shortenFileName(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot + 1) : '';
  const separator = base.length > NAME_LENGTH ? '...' : '.';
  return ext ? base.slice(0, NAME_LENGTH) + separator + ext : base.slice(0, NAME_LENGTH);
}

function preventDefaults(e: Event): void {
  e.preventDefault();
  e.stopPropagation();
}

/** Turns a file input into a drop zone and previews the chosen image in the element before it. */
export function setupDropZone(fileInput: HTMLInputElement): void {
  const preview = fileInput.previousElementSibling;
  const caption = fileInput.nextElementSibling;

  const showPreview = (file: File | undefined) => {
    const img = preview?.querySelector('img');
    if (!file || !img) return;
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      if (typeof reader.result === 'string') img.src = reader.result;
    });
    reader.readAsDataURL(file);
  };

  for (const eventName of ['dragenter', 'dragleave', 'dragover', 'drop']) {
    fileInput.addEventListener(eventName, preventDefaults);
  }
  for (const eventName of ['dragenter', 'dragover']) {
    fileInput.addEventListener(eventName, () => preview?.classList.add('is-dragover'));
  }
  for (const eventName of ['dragleave', 'drop']) {
    fileInput.addEventListener(eventName, () => preview?.classList.remove('is-dragover'));
  }

  fileInput.addEventListener('drop', e => {
    const files = e.dataTransfer?.files;
    const file = files?.[0];
    if (!files || !file) return;
    fileInput.files = files;
    if (caption) caption.textContent = `You uploaded file ${shortenFileName(file.name)}`;
    showPreview(file);
  });

  fileInput.addEventListener('change', () => {
    if (caption) caption.textContent = 'File uploaded successfully';
    showPreview(fileInput.files?.[0]);
  });
}
