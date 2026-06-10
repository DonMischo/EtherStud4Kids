import { describe, it, expect } from 'vitest'
import { htmlToLatex } from '../latexExport'

describe('htmlToLatex', () => {
  it('wraps output in a valid LaTeX document skeleton', () => {
    const result = htmlToLatex('<p>Hello</p>', 'TEST01')
    expect(result).toContain('\\documentclass')
    expect(result).toContain('\\begin{document}')
    expect(result).toContain('\\end{document}')
  })

  it('inserts the room code into the PDF title', () => {
    const result = htmlToLatex('<p></p>', 'MYROOM')
    expect(result).toContain('pdftitle   = {Room MYROOM}')
  })

  // ---------------------------------------------------------------------------
  // Headings
  // ---------------------------------------------------------------------------

  it('converts h1 to \\section*', () => {
    expect(htmlToLatex('<h1>Title</h1>', 'X')).toContain('\\section*{Title}')
  })

  it('converts h2 to \\subsection*', () => {
    expect(htmlToLatex('<h2>Sub</h2>', 'X')).toContain('\\subsection*{Sub}')
  })

  it('converts h3 to \\subsubsection*', () => {
    expect(htmlToLatex('<h3>Deep</h3>', 'X')).toContain('\\subsubsection*{Deep}')
  })

  it('converts h4–h6 to \\paragraph', () => {
    expect(htmlToLatex('<h4>Para</h4>', 'X')).toContain('\\paragraph{Para}')
    expect(htmlToLatex('<h6>Para</h6>', 'X')).toContain('\\paragraph{Para}')
  })

  // ---------------------------------------------------------------------------
  // Inline formatting
  // ---------------------------------------------------------------------------

  it('converts <strong> to \\textbf', () => {
    expect(htmlToLatex('<p><strong>bold</strong></p>', 'X')).toContain('\\textbf{bold}')
  })

  it('converts <em> to \\textit', () => {
    expect(htmlToLatex('<p><em>italic</em></p>', 'X')).toContain('\\textit{italic}')
  })

  it('converts <u> to \\underline', () => {
    expect(htmlToLatex('<p><u>under</u></p>', 'X')).toContain('\\underline{under}')
  })

  it('converts <s> to \\sout', () => {
    expect(htmlToLatex('<p><s>struck</s></p>', 'X')).toContain('\\sout{struck}')
  })

  it('converts <code> to \\texttt', () => {
    expect(htmlToLatex('<p><code>fn()</code></p>', 'X')).toContain('\\texttt{fn()}')
  })

  it('converts <mark> to \\colorbox', () => {
    expect(htmlToLatex('<p><mark>hi</mark></p>', 'X')).toContain('\\colorbox{yellow!40}{hi}')
  })

  // ---------------------------------------------------------------------------
  // Special-character escaping
  // ---------------------------------------------------------------------------

  it('escapes & in text', () => {
    expect(htmlToLatex('<p>A &amp; B</p>', 'X')).toContain('A \\& B')
  })

  it('escapes % in text', () => {
    expect(htmlToLatex('<p>100%</p>', 'X')).toContain('100\\%')
  })

  it('escapes $ in text', () => {
    expect(htmlToLatex('<p>$5</p>', 'X')).toContain('\\$5')
  })

  it('escapes # in text', () => {
    expect(htmlToLatex('<p>#1</p>', 'X')).toContain('\\#1')
  })

  it('escapes _ in text', () => {
    expect(htmlToLatex('<p>a_b</p>', 'X')).toContain('a\\_b')
  })

  it('escapes { and } in text', () => {
    const result = htmlToLatex('<p>{x}</p>', 'X')
    expect(result).toContain('\\{x\\}')
  })

  // ---------------------------------------------------------------------------
  // Block elements
  // ---------------------------------------------------------------------------

  it('converts <pre> to verbatim', () => {
    const result = htmlToLatex('<pre><code>let x = 1;</code></pre>', 'X')
    expect(result).toContain('\\begin{verbatim}')
    expect(result).toContain('\\end{verbatim}')
  })

  it('converts <ul> to itemize', () => {
    const result = htmlToLatex('<ul><li>one</li><li>two</li></ul>', 'X')
    expect(result).toContain('\\begin{itemize}')
    expect(result).toContain('\\item one')
    expect(result).toContain('\\item two')
    expect(result).toContain('\\end{itemize}')
  })

  it('converts <ol> to enumerate', () => {
    const result = htmlToLatex('<ol><li>first</li></ol>', 'X')
    expect(result).toContain('\\begin{enumerate}')
    expect(result).toContain('\\item first')
  })

  it('converts <blockquote> to quote', () => {
    expect(htmlToLatex('<blockquote><p>quote</p></blockquote>', 'X')).toContain('\\begin{quote}')
  })

  it('converts <hr> to a horizontal rule', () => {
    expect(htmlToLatex('<hr>', 'X')).toContain('\\noindent\\rule')
  })

  it('converts <br> to newline command', () => {
    expect(htmlToLatex('<p>line1<br>line2</p>', 'X')).toContain('\\\\\n')
  })

  // ---------------------------------------------------------------------------
  // Coloured text
  // ---------------------------------------------------------------------------

  it('converts hex colour span to \\textcolor', () => {
    const result = htmlToLatex('<p><span style="color: #E63946">red</span></p>', 'X')
    expect(result).toContain('\\textcolor[rgb]')
    expect(result).toContain('red')
  })

  // ---------------------------------------------------------------------------
  // Links
  // ---------------------------------------------------------------------------

  it('converts <a href> to \\href', () => {
    const result = htmlToLatex('<p><a href="https://example.com">link</a></p>', 'X')
    expect(result).toContain('\\href{https://example.com}{link}')
  })

  it('renders anchor without href as plain text', () => {
    expect(htmlToLatex('<p><a>plain</a></p>', 'X')).toContain('plain')
  })

  // ---------------------------------------------------------------------------
  // Tables
  // ---------------------------------------------------------------------------

  it('converts a simple table to tabular', () => {
    const result = htmlToLatex(
      '<table><tr><th>Name</th><th>Age</th></tr><tr><td>Alice</td><td>30</td></tr></table>',
      'X'
    )
    expect(result).toContain('\\begin{tabular}')
    expect(result).toContain('\\hline')
    expect(result).toContain('\\end{tabular}')
    expect(result).toContain('Alice')
  })

  // ---------------------------------------------------------------------------
  // Edge cases
  // ---------------------------------------------------------------------------

  it('returns just the skeleton for empty HTML', () => {
    const result = htmlToLatex('', 'X')
    expect(result).toContain('\\begin{document}')
    expect(result).toContain('\\end{document}')
  })

  it('ignores <img> tags (not portable in .tex)', () => {
    const result = htmlToLatex('<p><img src="data:image/png,abc"></p>', 'X')
    // Should not contain data URI garbage in LaTeX output
    expect(result).not.toContain('data:image')
  })
})
