import './FormattedAIContent.css';

/**
 * Renders AI agent responses (markdown text, arrays, structured objects,
 * or embedded PubMed/tool-output payloads) in a clean, human-readable
 * clinical layout with zero raw code or JSON/Python dumps.
 */
export default function FormattedAIContent({
  value,
  emptyMessage = 'No information available.',
  variant = 'default', // 'default' | 'compact' | 'warning'
}) {
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  ) {
    return <p className="ai-fmt__empty">{emptyMessage}</p>;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return <p className="ai-fmt__empty">{emptyMessage}</p>;
    }

    // If the entire string is valid JSON, parse and render it cleanly
    if (
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
    ) {
      try {
        const parsed = JSON.parse(trimmed);
        return (
          <FormattedAIContent
            value={parsed}
            emptyMessage={emptyMessage}
            variant={variant}
          />
        );
      } catch {
        // Fall through to Python/text unwrapper
      }
    }

    // Check if the string contains Python tool-output repr like [{'type': 'text', 'text': '...'}]
    // or PubMed "--- Article 1 ---" blocks
    const normalized = unwrapEmbeddedToolText(trimmed);

    if (containsPubMedArticles(normalized)) {
      return (
        <div className={`ai-fmt ai-fmt--${variant}`}>
          {renderWithPubMedBlocks(normalized)}
        </div>
      );
    }

    return (
      <div className={`ai-fmt ai-fmt--${variant}`}>
        {renderMarkdownBlocks(normalized)}
      </div>
    );
  }

  if (Array.isArray(value)) {
    // Handle MCP-style array of { type: 'text', text: '...' }
    const isTextPayloadArray = value.every(
      (item) =>
        item &&
        typeof item === 'object' &&
        item.type === 'text' &&
        typeof item.text === 'string'
    );
    if (isTextPayloadArray) {
      const combined = value.map((item) => item.text).join('\n\n');
      return (
        <FormattedAIContent
          value={combined}
          emptyMessage={emptyMessage}
          variant={variant}
        />
      );
    }

    const allPrimitives = value.every(
      (item) => item === null || typeof item !== 'object'
    );

    if (allPrimitives) {
      return (
        <ul className={`ai-fmt__list ai-fmt--${variant}`}>
          {value.map((item, idx) => (
            <li key={idx} className="ai-fmt__list-item">
              <span className="ai-fmt__list-bullet" aria-hidden="true" />
              <div className="ai-fmt__list-body">
                {renderInline(cleanEscapes(String(item)))}
              </div>
            </li>
          ))}
        </ul>
      );
    }

    return (
      <div className={`ai-fmt__cards ai-fmt--${variant}`}>
        {value.map((item, idx) => (
          <StructuredCard key={idx} item={item} index={idx} />
        ))}
      </div>
    );
  }

  if (typeof value === 'object') {
    if (value.type === 'text' && typeof value.text === 'string') {
      return (
        <FormattedAIContent
          value={value.text}
          emptyMessage={emptyMessage}
          variant={variant}
        />
      );
    }

    return (
      <div className={`ai-fmt__object ai-fmt--${variant}`}>
        <StructuredObject obj={value} />
      </div>
    );
  }

  return (
    <div className={`ai-fmt ai-fmt--${variant}`}>
      <p>{String(value)}</p>
    </div>
  );
}

/* =========================================================
   Unwrap Python-style [{'type': 'text', 'text': '...'}]
   ========================================================= */

function unwrapEmbeddedToolText(raw) {
  // Replace any [{'type': 'text', 'text': '...'}] or {'type': 'text', 'text': '...'}
  // blocks embedded in the string with their unescaped text content.
  const pyListPattern =
    /\[\s*\{\s*['"]type['"]\s*:\s*['"]text['"]\s*,\s*['"]text['"]\s*:\s*(['"])([\s\S]*?)\1(?:\s*,\s*['"]id['"]\s*:\s*['"][^'"]*['"])?\s*\}\s*\]/g;

  let result = raw.replace(pyListPattern, (_, _quote, inner) => {
    return unescapePythonString(inner);
  });

  // Also handle a standalone {'type': 'text', 'text': '...'} without outer brackets
  const pyDictPattern =
    /\{\s*['"]type['"]\s*:\s*['"]text['"]\s*,\s*['"]text['"]\s*:\s*(['"])([\s\S]*?)\1(?:\s*,\s*['"]id['"]\s*:\s*['"][^'"]*['"])?\s*\}/g;

  result = result.replace(pyDictPattern, (_, _quote, inner) => {
    return unescapePythonString(inner);
  });

  return result;
}

function unescapePythonString(str) {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '  ')
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

function cleanEscapes(str) {
  return str
    .replace(/^\\(?=[A-Za-z0-9])/, '')
    .replace(/\\n/g, '\n');
}

/* =========================================================
   PubMed Article Parser & Renderer
   ========================================================= */

function containsPubMedArticles(text) {
  return /---\s*Article\s+\d+\s*---/i.test(text);
}

function renderWithPubMedBlocks(text) {
  const firstArticleIdx = text.search(/---\s*Article\s+\d+\s*---/i);
  const preamble = text.slice(0, firstArticleIdx).trim();
  const articlesSection = text.slice(firstArticleIdx);

  // Clean up preamble: remove noisy raw "Query interpreted as: ..." boolean query lines
  const cleanedPreamble = preamble
    .split('\n')
    .filter((line) => !/^Query interpreted as:/i.test(line.trim()))
    .join('\n')
    .trim();

  // Split into individual articles
  const chunks = articlesSection
    .split(/(?=---\s*Article\s+\d+\s*---)/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const articles = chunks.map(parsePubMedArticle);

  return (
    <div className="ai-fmt__pubmed-wrap">
      {cleanedPreamble && (
        <div className="ai-fmt__pubmed-preamble">
          {renderMarkdownBlocks(cleanedPreamble)}
        </div>
      )}

      <div className="ai-fmt__cards">
        {articles.map((article, idx) => (
          <article key={idx} className="ai-fmt__card ai-fmt__article-card">
            <header className="ai-fmt__card-head">
              <div>
                <span className="ai-fmt__article-num mono">
                  ARTICLE {String(article.number || idx + 1).padStart(2, '0')}
                </span>
                <h5 className="ai-fmt__card-title">
                  {article.title || 'Untitled Research Article'}
                </h5>
              </div>
              {article.pmid && (
                <span className="ai-fmt__badge mono">PMID {article.pmid}</span>
              )}
            </header>

            <dl className="ai-fmt__meta-grid">
              {article.authors && (
                <div className="ai-fmt__meta-row">
                  <dt className="mono">AUTHORS</dt>
                  <dd>{article.authors}</dd>
                </div>
              )}
              {article.journal && (
                <div className="ai-fmt__meta-row">
                  <dt className="mono">JOURNAL</dt>
                  <dd>{article.journal}</dd>
                </div>
              )}
              {(article.electronicDate || article.printDate) && (
                <div className="ai-fmt__meta-row">
                  <dt className="mono">PUBLISHED</dt>
                  <dd>
                    {article.electronicDate && article.electronicDate !== 'N/A'
                      ? `${article.electronicDate} (Electronic)`
                      : article.printDate}
                  </dd>
                </div>
              )}
              {article.doi && (
                <div className="ai-fmt__meta-row">
                  <dt className="mono">DOI</dt>
                  <dd className="mono">{article.doi}</dd>
                </div>
              )}
            </dl>

            {article.abstract && (
              <div className="ai-fmt__article-abstract">
                <span className="ai-fmt__abstract-label mono">ABSTRACT</span>
                <p>{article.abstract}</p>
              </div>
            )}

            {article.url && (
              <div className="ai-fmt__card-foot">
                <a
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ai-fmt__ext-link mono"
                >
                  View on PubMed ↗
                </a>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}

function parsePubMedArticle(chunk) {
  const numMatch = chunk.match(/---\s*Article\s+(\d+)\s*---/i);
  const body = chunk.replace(/---\s*Article\s+\d+\s*---/i, '').trim();

  const lines = body.split('\n');
  const article = {
    number: numMatch ? numMatch[1] : null,
    pmid: '',
    title: '',
    authors: '',
    journal: '',
    printDate: '',
    electronicDate: '',
    doi: '',
    abstract: '',
    url: '',
  };

  let inAbstract = false;
  const abstractLines = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const fieldMatch = line.match(
      /^(PMID|Title|Authors|Journal|Print\/Journal date|Electronic date|DOI|PMC|Abstract|URL)\s*:\s*(.*)$/i
    );

    if (fieldMatch) {
      inAbstract = false;
      const key = fieldMatch[1].toLowerCase();
      const val = fieldMatch[2].trim();

      if (key === 'pmid') article.pmid = val;
      else if (key === 'title') article.title = val;
      else if (key === 'authors') article.authors = val;
      else if (key === 'journal') article.journal = val;
      else if (key === 'print/journal date') article.printDate = val;
      else if (key === 'electronic date') article.electronicDate = val;
      else if (key === 'doi') article.doi = val;
      else if (key === 'abstract') {
        inAbstract = true;
        if (val) abstractLines.push(val);
      } else if (key === 'url') {
        // Extract clean URL even if markdown [url](url) or trailing --- got attached
        const urlMatch = val.match(/https?:\/\/[^\s\]()]+/);
        if (urlMatch) {
          article.url = urlMatch[0].replace(/\\n.*$/, '').replace(/-+$/, '');
        }
      }
    } else if (inAbstract) {
      abstractLines.push(line);
    }
  }

  article.abstract = abstractLines.join(' ').trim();
  return article;
}

/* =========================================================
   Structured Object & Card Renderers
   ========================================================= */

function StructuredCard({ item, index }) {
  if (item === null || typeof item !== 'object') {
    return (
      <div className="ai-fmt__card">
        <div className="ai-fmt__card-body">{renderInline(String(item))}</div>
      </div>
    );
  }

  const title =
    item.name ||
    item.title ||
    item.hospital_name ||
    item.doctor_name ||
    item.clinic_name ||
    item.heading ||
    null;

  const subtitle =
    item.specialty ||
    item.specialization ||
    item.category ||
    item.type ||
    item.journal ||
    item.source ||
    null;

  const badge =
    item.rating !== undefined && item.rating !== null
      ? `★ ${item.rating}`
      : item.year || item.severity || item.status || null;

  const link = item.url || item.website || item.link || null;
  const description =
    item.description || item.summary || item.abstract || item.message || item.note || null;

  const skipKeys = new Set([
    'name',
    'title',
    'hospital_name',
    'doctor_name',
    'clinic_name',
    'heading',
    'specialty',
    'specialization',
    'category',
    'type',
    'journal',
    'source',
    'rating',
    'year',
    'severity',
    'status',
    'url',
    'website',
    'link',
    'description',
    'summary',
    'abstract',
    'message',
    'note',
    'id',
  ]);

  const remainingEntries = Object.entries(item).filter(
    ([key, val]) =>
      !skipKeys.has(key) &&
      val !== null &&
      val !== undefined &&
      val !== '' &&
      !(Array.isArray(val) && val.length === 0)
  );

  return (
    <article className="ai-fmt__card">
      {(title || subtitle || badge) && (
        <header className="ai-fmt__card-head">
          <div>
            {title && <h5 className="ai-fmt__card-title">{String(title)}</h5>}
            {!title && (
              <h5 className="ai-fmt__card-title">Result {index + 1}</h5>
            )}
            {subtitle && (
              <span className="ai-fmt__card-sub mono">{String(subtitle)}</span>
            )}
          </div>
          {badge && <span className="ai-fmt__badge mono">{String(badge)}</span>}
        </header>
      )}

      {description && (
        <div className="ai-fmt__card-desc">
          {renderMarkdownBlocks(String(description))}
        </div>
      )}

      {remainingEntries.length > 0 && (
        <dl className="ai-fmt__meta-grid">
          {remainingEntries.map(([key, val]) => (
            <div key={key} className="ai-fmt__meta-row">
              <dt className="mono">{humanizeKey(key)}</dt>
              <dd>
                {typeof val === 'object' ? (
                  <FormattedAIContent value={val} variant="compact" />
                ) : (
                  renderInline(String(val))
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {link && typeof link === 'string' && (
        <div className="ai-fmt__card-foot">
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="ai-fmt__ext-link mono"
          >
            Open source ↗
          </a>
        </div>
      )}
    </article>
  );
}

function StructuredObject({ obj }) {
  const entries = Object.entries(obj).filter(
    ([key, val]) =>
      key !== 'id' &&
      val !== null &&
      val !== undefined &&
      val !== '' &&
      !(Array.isArray(val) && val.length === 0)
  );

  if (entries.length === 0) {
    return <p className="ai-fmt__empty">No details provided.</p>;
  }

  return (
    <div className="ai-fmt__kv-list">
      {entries.map(([key, val]) => (
        <div key={key} className="ai-fmt__kv-item">
          <div className="ai-fmt__kv-key mono">{humanizeKey(key)}</div>
          <div className="ai-fmt__kv-val">
            {typeof val === 'object' ? (
              <FormattedAIContent value={val} variant="compact" />
            ) : (
              renderMarkdownBlocks(String(val))
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function humanizeKey(key) {
  return String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
    .toUpperCase();
}

/* =========================================================
   Lightweight Markdown Block + Inline Parser
   ========================================================= */

function renderMarkdownBlocks(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre key={`code-${i}`} className="ai-fmt__codeblock">
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Horizontal rule
    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="ai-fmt__hr" />);
      i++;
      continue;
    }

    // Headings (# .. ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const Tag = level === 1 ? 'h3' : level === 2 ? 'h4' : level === 3 ? 'h5' : 'h6';
      blocks.push(
        <Tag key={`h-${i}`} className={`ai-fmt__h ai-fmt__h--${level}`}>
          {renderInline(content)}
        </Tag>
      );
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote key={`bq-${i}`} className="ai-fmt__quote">
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // Markdown table (header | separator | rows)
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const headerCells = parseTableRow(lines[i]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tbl-${i}`} className="ai-fmt__table-wrap">
          <table className="ai-fmt__table">
            <thead>
              <tr>
                {headerCells.map((cell, ci) => (
                  <th key={ci}>{renderCellContent(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{renderCellContent(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list (-, *, •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="ai-fmt__list">
          {items.map((item, idx) => (
            <li key={idx} className="ai-fmt__list-item">
              <span className="ai-fmt__list-bullet" aria-hidden="true" />
              <div className="ai-fmt__list-body">{renderInline(item)}</div>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        const match = lines[i].trim().match(/^(\d+)[.)]\s+(.*)$/);
        if (match) {
          items.push({ num: match[1], text: match[2] });
        }
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="ai-fmt__olist">
          {items.map((item, idx) => (
            <li key={idx} className="ai-fmt__olist-item">
              <span className="ai-fmt__olist-num mono">{item.num.padStart(2, '0')}</span>
              <div className="ai-fmt__list-body">{renderInline(item.text)}</div>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // All-caps standalone section label (with or without trailing ':')
    if (
      /^[A-Z][A-Z0-9\s/&()-]{3,60}:?$/.test(trimmed) &&
      trimmed === trimmed.toUpperCase() &&
      /[A-Z]{3}/.test(trimmed)
    ) {
      blocks.push(
        <h5 key={`sec-${i}`} className="ai-fmt__h ai-fmt__h--3">
          {trimmed.replace(/:$/, '')}
        </h5>
      );
      i++;
      continue;
    }

    // Regular paragraph (collect consecutive non-special lines)
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('```') &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^([-*_])\1{2,}$/.test(lines[i].trim()) &&
      !(
        /^[A-Z][A-Z0-9\s/&()-]{3,60}:?$/.test(lines[i].trim()) &&
        lines[i].trim() === lines[i].trim().toUpperCase() &&
        /[A-Z]{3}/.test(lines[i].trim())
      )
    ) {
      paraLines.push(cleanEscapes(lines[i].trim()));
      i++;
    }

    blocks.push(
      <p key={`p-${i}`} className="ai-fmt__p">
        {renderInline(paraLines.join(' '))}
      </p>
    );
  }

  return blocks;
}

function parseTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function renderCellContent(cellText) {
  // Convert HTML <br> / <br/> tags inside table cells into real line breaks
  const segments = cellText.split(/<br\s*\/?>/gi);
  if (segments.length === 1) {
    return renderInline(cleanEscapes(cellText));
  }
  return segments.map((seg, idx) => (
    <span key={idx} className="ai-fmt__cell-line">
      {renderInline(cleanEscapes(seg.trim()))}
    </span>
  ));
}

function renderInline(text) {
  // Strip any stray <br> tags in inline prose too
  const normalized = text.replace(/<br\s*\/?>/gi, '\n');
  if (normalized.includes('\n')) {
    return normalized.split('\n').map((part, idx, arr) => (
      <span key={idx}>
        {renderInlineTokens(part)}
        {idx < arr.length - 1 && <br />}
      </span>
    ));
  }
  return renderInlineTokens(normalized);
}

function renderInlineTokens(text) {
  const pattern =
    /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|https?:\/\/[^\s<>()]+)/g;
  const parts = [];
  let lastIndex = 0;
  let match;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];

    if (token.startsWith('[') && token.includes('](')) {
      const m = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
      if (m) {
        parts.push(
          <a
            key={key++}
            href={m[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="ai-fmt__link"
          >
            {m[1]}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      const cleanUrl = token.replace(/[.,;:!?]+$/, '');
      const trailing = token.slice(cleanUrl.length);
      parts.push(
        <a
          key={key++}
          href={cleanUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="ai-fmt__link"
        >
          {cleanUrl}
        </a>
      );
      if (trailing) parts.push(trailing);
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key++} className="ai-fmt__code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="ai-fmt__strong">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else {
      parts.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}
