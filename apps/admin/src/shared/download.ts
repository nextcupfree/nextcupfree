// Saves text the app made as a file: a Blob behind a temporary `<a download>` link.

export function saveTextFile(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // The click has started the download; the URL is no longer needed.
    URL.revokeObjectURL(url);
  }
}
