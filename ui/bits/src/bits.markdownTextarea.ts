import { Marked } from 'marked';

import { frag } from 'lib';
import { escapeHtml } from 'lib/common';
import { alert, info, spinnerHtml } from 'lib/view';
import { wireMarkdownImgResizers, naturalSize, markdownPicfitRegex } from 'lib/view/markdownImgResizer';
import { json as xhrJson, ValidationError } from 'lib/xhr';

function safeHref(raw: string): string | undefined {
  const href = raw.trim();
  if (/[\p{Cc}\s\\]/u.test(href)) return;
  if (href.startsWith('/')) return href.startsWith('//') ? undefined : href;
  const url = /^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?=[/?#]|$)/u.test(href) ? `https://${href}` : href;
  if (!/^https?:\/\/[^/?#]/i.test(url)) return;
  try {
    return new URL(url).href;
  } catch {
    return undefined;
  }
}

function previewRenderer(inlineImages: boolean): Marked {
  function link(href: string, label: string, title?: string | null) {
    const url = safeHref(href);
    if (!url) return label;
    return `<a href="${escapeHtml(url)}" rel="nofollow noreferrer"${tooltip(title)}>${label || escapeHtml(href)}</a>`;
  }
  function tooltip(title?: string | null) {
    return title ? ` title="${escapeHtml(title)}"` : '';
  }
  return new Marked({
    gfm: true,
    breaks: true,
    // Marked treats text inside raw HTML as already escaped. We show that HTML literally.
    walkTokens(token) {
      if (token.type === 'text') token.escaped = false;
    },
    renderer: {
      html: ({ text }) => escapeHtml(text),
      link({ href, tokens, title }) {
        return link(href, this.parser.parseInline(tokens), title);
      },
      image({ href, text, title }) {
        const alt = escapeHtml(text);
        if (!inlineImages) return link(href, alt, title);
        const url = safeHref(href);
        return url ? `<img src="${escapeHtml(url)}" alt="${alt}"${tooltip(title)}>` : alt;
      },
    },
  });
}

const previewMarkdown = previewRenderer(true);
const forumPreview = previewRenderer(false);

site.load.then(() => {
  for (const markdown of document.querySelectorAll<HTMLElement>('.markdown-textarea')) {
    wireMarkdownTextarea(markdown);
  }
});

function wireMarkdownTextarea(markdown: HTMLElement) {
  const textarea = markdown.querySelector<HTMLTextAreaElement>('textarea');
  if (!textarea) return;

  const previewTab = markdown.querySelector<HTMLButtonElement>('.preview')!;
  const writeTab = markdown.querySelector<HTMLButtonElement>('.write')!;
  const uploadBtn = markdown.querySelector<HTMLButtonElement>('.upload-image');
  const preview = markdown.querySelector<HTMLElement>('.comment-preview')!;

  previewTab.addEventListener('click', async () => {
    const moderated = !!markdown.closest('form[data-attachment-dest]');
    preview.innerHTML = await (moderated ? forumPreview : previewMarkdown).parse(textarea.value ?? '');
    preview.classList.remove('none');
    uploadBtn?.classList.add('none');
    writeTab.classList.remove('active');
    previewTab.classList.add('active');
    if (moderated) return;
    if (markdownPicfitRegex().test(textarea.value) && !localStorage.getItem('markdown.rtfm')) {
      await info(i18n.site.markdownResizeImageHint);
      localStorage.setItem('markdown.rtfm', '1');
    }
    await wireMarkdownImgResizers({
      root: preview,
      update: {
        markdown: (text?: string) => (text !== undefined ? (textarea.value = text) : textarea.value),
      },
      origin: markdown.dataset.imageDownloadOrigin!,
      designWidth: Number(markdown.dataset.imageDesignWidth),
    });
  });

  writeTab.addEventListener('click', () => {
    previewTab.classList.remove('active');
    writeTab.classList.add('active');
    preview.classList.add('none');
    uploadBtn?.classList.remove('none');
    preview.innerHTML = '';
    textarea.focus();
  });
  textarea.addEventListener('invalid', () => {
    if (previewTab.classList.contains('active')) writeTab.click();
  });
  if (!markdown.dataset.imageUploadUrl) return;

  uploadBtn?.addEventListener('click', () => {
    const input = frag<HTMLInputElement>('<input type="file" accept="image/*" multiple />');
    input.onchange = () => {
      if (!input.files) return;
      for (const file of input.files) uploadAndInsert(file);
    };
    input.click();
  });
  textarea.addEventListener('paste', (e: ClipboardEvent) => {
    if (!e.clipboardData) return;
    if (handleDataTransferItems(e.clipboardData.items)) e.preventDefault();
  });
  textarea.addEventListener('drop', (e: DragEvent) => {
    if (!e.dataTransfer) return;
    if (handleDataTransferItems(e.dataTransfer.items)) e.preventDefault();
  });
  textarea.addEventListener('dragover', e => e.preventDefault());

  const handleDataTransferItems = (items: DataTransferItemList) => {
    const images = [...items].filter(i => i.kind === 'file' && i.type.startsWith('image/'));
    if (images.length === 0) return false;
    for (const image of images) uploadAndInsert(image.getAsFile()!);
    return true;
  };

  const uploadAndInsert = async (image: File) => {
    try {
      const count =
        textarea.value?.match(markdownPicfitRegex(markdown.dataset.imageDownloadOrigin))?.length ?? 0;
      if (count >= Number(markdown.dataset.imageCountMax)) {
        throw i18n.site.markdownImageUploadLimit(markdown.dataset.imageCountMax!);
      }
      preview.innerHTML = `<div class="uploading"><span>${escapeHtml(i18n.site.markdownUploadingImage)}</span>${spinnerHtml()}</div>`;
      preview.classList.remove('none');
      const { width, height } = await naturalSize(image);
      const body = new FormData();
      body.append('context', markdown.dataset.imageContext ?? location.href);
      body.append('dim.width', String(width));
      body.append('dim.height', String(height));
      body.append('image', image);

      const { imageUrl } = await xhrJson(markdown.dataset.imageUploadUrl!, { method: 'POST', body });
      if (!imageUrl) throw '';

      const before = textarea.value.slice(0, textarea.selectionStart);
      const after = textarea.value.slice(textarea.selectionEnd);
      const maybeNewline = /\s$/.test(before) ? '' : '\n';

      textarea.value = `${before}${maybeNewline}![${image.name}](${imageUrl})\n${after}`;
      textarea.selectionStart = textarea.selectionEnd = textarea.value.length - after.length;
    } catch (e) {
      alert(e instanceof ValidationError ? e.message : i18n.site.markdownUploadFailed(String(e)));
    } finally {
      preview.classList.add('none');
      preview.innerHTML = '';
    }
  };
}
