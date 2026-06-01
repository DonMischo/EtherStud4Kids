const LATEX_ESCAPE: [RegExp, string][] = [
  [/\\/g, '\\textbackslash{}'],
  [/&/g, '\\&'],
  [/%/g, '\\%'],
  [/\$/g, '\\$'],
  [/#/g, '\\#'],
  [/_/g, '\\_'],
  [/\{/g, '\\{'],
  [/\}/g, '\\}'],
  [/~/g, '\\textasciitilde{}'],
  [/\^/g, '\\textasciicircum{}'],
]

function esc(text: string): string {
  return LATEX_ESCAPE.reduce((s, [re, rep]) => s.replace(re, rep), text)
}

function hexToLatexColor(hex: string): string {
  const m = hex.replace('#', '').match(/.{2}/g)
  if (!m || m.length < 3) return ''
  return m.slice(0, 3).map(h => (parseInt(h, 16) / 255).toFixed(3)).join(',')
}

function tableToLatex(table: Element): string {
  const rows = Array.from(table.querySelectorAll('tr'))
  if (!rows.length) return ''
  const colCount = Math.max(...rows.map(r => r.querySelectorAll('td,th').length))
  const colSpec = Array(colCount).fill('l').join(' | ')
  const rowTexts = rows.map((row, i) => {
    const cells = Array.from(row.querySelectorAll('td,th'))
    const line = cells.map(c => nodeToLatex(c)).join(' & ')
    const isHeader = i === 0 && row.querySelector('th')
    return isHeader ? `\\textbf{${line.replace(/ & /g, '} & \\textbf{')}}` : line
  })
  return `\n\\begin{tabular}{| ${colSpec} |}\n\\hline\n${rowTexts.join(' \\\\\n\\hline\n')} \\\\\n\\hline\n\\end{tabular}\n`
}

function nodeToLatex(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return esc(node.textContent ?? '')
  if (node.nodeType !== Node.ELEMENT_NODE) return ''

  const el = node as Element
  const tag = el.tagName.toLowerCase()
  const children = () => Array.from(el.childNodes).map(nodeToLatex).join('')

  switch (tag) {
    case 'h1': return `\n\\section*{${children()}}\n`
    case 'h2': return `\n\\subsection*{${children()}}\n`
    case 'h3': return `\n\\subsubsection*{${children()}}\n`
    case 'h4': case 'h5': case 'h6': return `\n\\paragraph{${children()}}\n`
    case 'p': {
      const align = el.getAttribute('style') ?? ''
      const inner = children()
      if (!inner.trim()) return '\n'
      if (align.includes('center')) return `\n\\begin{center}\n${inner}\n\\end{center}\n`
      if (align.includes('right')) return `\n\\begin{flushright}\n${inner}\n\\end{flushright}\n`
      if (align.includes('justify')) return `\n\\begin{justify}\n${inner}\n\\end{justify}\n`
      return `\n${inner}\n`
    }
    case 'strong': case 'b': return `\\textbf{${children()}}`
    case 'em': case 'i': return `\\textit{${children()}}`
    case 'u': return `\\underline{${children()}}`
    case 's': return `\\sout{${children()}}`
    case 'mark': return `\\colorbox{yellow!40}{${children()}}`
    case 'code': return `\\texttt{${esc(el.textContent ?? '')}}`
    case 'pre': return `\n\\begin{verbatim}\n${el.textContent ?? ''}\n\\end{verbatim}\n`
    case 'ul': return `\n\\begin{itemize}[noitemsep]\n${children()}\\end{itemize}\n`
    case 'ol': return `\n\\begin{enumerate}[noitemsep]\n${children()}\\end{enumerate}\n`
    case 'li': return `  \\item ${children()}\n`
    case 'blockquote': return `\n\\begin{quote}\n${children()}\\end{quote}\n`
    case 'hr': return `\n\\noindent\\rule{\\linewidth}{0.4pt}\n`
    case 'br': return '\\\\\n'
    case 'table': return tableToLatex(el)
    case 'thead': case 'tbody': case 'tfoot': case 'tr': case 'td': case 'th':
      return children()
    case 'span': {
      const style = el.getAttribute('style') ?? ''
      const colorMatch = style.match(/color:\s*(#[0-9a-fA-F]{3,6})/)
      if (colorMatch) {
        const rgb = hexToLatexColor(colorMatch[1])
        if (rgb) return `\\textcolor[rgb]{${rgb}}{${children()}}`
      }
      return children()
    }
    case 'img': return '' // base64 images not portable in .tex
    case 'a': {
      const href = el.getAttribute('href') ?? ''
      return href ? `\\href{${esc(href)}}{${children()}}` : children()
    }
    default: return children()
  }
}

export function htmlToLatex(html: string, roomCode: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const body = nodeToLatex(doc.body).trim()

  return `% LuaLaTeX document — compile with: lualatex document.tex
\\documentclass[12pt, a4paper]{article}

% — Engine & encoding —
\\usepackage{fontspec}
\\usepackage{microtype}

% — Fonts —
\\setmainfont{Linux Libertine O}[Ligatures=TeX]
\\setsansfont{Linux Biolinum O}[Ligatures=TeX]
\\setmonofont{Inconsolata}[Scale=0.9]

% — Layout —
\\usepackage[a4paper, top=2.5cm, bottom=2.5cm, left=3cm, right=3cm]{geometry}
\\usepackage{parskip}          % space between paragraphs, no indent
\\usepackage{setspace}
\\setstretch{1.15}

% — Typography extras —
\\usepackage[normalem]{ulem}   % \\sout for strikethrough
\\usepackage[dvipsnames,svgnames,x11names]{xcolor}
\\usepackage{enumitem}
\\usepackage{booktabs}
\\usepackage{tabularx}
\\usepackage{ragged2e}         % \\justify environment

% — Headings —
\\usepackage{titlesec}
\\titleformat{\\section}{\\Large\\bfseries\\sffamily}{}{0em}{}[\\vspace{-0.4em}\\hrule\\vspace{0.4em}]
\\titleformat{\\subsection}{\\large\\bfseries\\sffamily}{}{0em}{}
\\titleformat{\\subsubsection}{\\normalsize\\bfseries\\sffamily}{}{0em}{}

% — Links —
\\usepackage{hyperref}
\\hypersetup{
  colorlinks = true,
  linkcolor  = NavyBlue,
  urlcolor   = NavyBlue,
  pdfauthor  = {EtherStud4Kids},
  pdftitle   = {Room ${roomCode}},
}

\\begin{document}

${body}

\\end{document}
`
}
