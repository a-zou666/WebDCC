import { useEffect, useRef, useState } from 'react';
import 'diff2html/bundles/css/diff2html.min.css';

/** Older native edits contain only @@ hunks. Add the known filename for the
 * renderer only; the stored patch remains the original native evidence. */
export function diffForDisplay(text: string, path: string): string {
  if (!/^@@(?: -\d|@)/m.test(text) || /^(?:diff --git |--- |\+\+\+ )/m.test(text)) return text;
  const name = path.replace(/[\r\n\t]/g, ' ');
  return `--- a/${name}\n+++ b/${name}\n${text}`;
}

export function DiffPreview({ fileId, path }: { fileId: string; path: string }): React.ReactElement {
  return <DiffContent key={JSON.stringify([fileId, path])} fileId={fileId} path={path} />;
}

function DiffContent({ fileId, path }: { fileId: string; path: string }): React.ReactElement {
  const [result, setResult] = useState<{ fileId: string; path: string; revision: number; raw: string; html?: string; error?: string; renderError?: string }>();
  const [rawView, setRawView] = useState(false);
  const [revision, setRevision] = useState(0);
  const rendered = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async (): Promise<void> => {
      try {
        const response = await fetch(`/files/${encodeURIComponent(fileId)}`, { credentials: 'same-origin', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const raw = await response.text();
        if (controller.signal.aborted) return;
        let html: string | undefined;
        let renderError: string | undefined;
        try {
          const diff = await import('diff2html');
          const files = diff.parse(diffForDisplay(raw, path));
          if (files.some(file => file.blocks.some(block => block.lines.length > 0))) html = diff.html(files, { drawFileList: false, matching: 'lines', outputFormat: 'line-by-line', diffMaxLineLength: Number.MAX_SAFE_INTEGER, renderNothingWhenEmpty: false });
        } catch (cause) { renderError = cause instanceof Error ? cause.message : String(cause); }
        if (!controller.signal.aborted) setResult({ fileId, path, revision, raw, html, renderError });
      } catch (failure) {
        if (!controller.signal.aborted) setResult({ fileId, path, revision, raw: '', error: failure instanceof Error ? failure.message : String(failure) });
      }
    };
    setRawView(false); void load();
    return () => controller.abort();
  }, [fileId, path, revision]);
  const current = result?.fileId === fileId && result.path === path && result.revision === revision ? result : undefined;
  useEffect(() => {
    rendered.current?.querySelectorAll<HTMLElement>('.d2h-code-wrapper').forEach(element => {
      element.tabIndex = 0; element.setAttribute('role', 'region'); element.setAttribute('aria-label', `${path} 差异代码`);
    });
    rendered.current?.querySelectorAll<HTMLElement>('.d2h-file-name').forEach(element => { element.title = element.textContent ?? ''; });
  }, [current?.html, rawView, path]);
  if (!current) return <div className="dock-notice" role="status">正在读取代码改动…</div>;
  if (current.error) return <div className="dock-notice" role="alert" style={{ overflowWrap: 'anywhere' }}>无法读取代码改动：{current.error} <button type="button" className="link-button" onClick={() => setRevision(value => value + 1)}>重新加载</button></div>;
  return <div className="diff-view" data-testid="diff-preview" role="region" tabIndex={0} aria-label={`${path} 的改动`} style={{ minWidth: 0, maxWidth: '100%' }}>
    {current.raw.trim() === '' ? <p className="muted">这条记录没有差异正文。</p> : <>
      {current.html ? <div className="diff-preview-toolbar"><button type="button" className="link-button" aria-pressed={rawView} onClick={() => setRawView(value => !value)}>{rawView ? '查看差异' : '查看原文'}</button></div>
        : <p className="muted" role={current.renderError ? 'status' : undefined}>{current.renderError ? `差异渲染失败，以下为原始内容：${current.renderError}` : '此记录未提供标准差异格式，以下为原始内容。'}</p>}
      {current.html && !rawView ? <div ref={rendered} style={{ maxWidth: '100%', overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: current.html }} /> : <pre className="diff-original" data-testid="diff-original" tabIndex={0} aria-label="差异原文">{current.raw}</pre>}
    </>}
  </div>;
}
