import JSZip from 'jszip'

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function cssColorToHex(color: string): string {
  const m = color.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/)
  if (m) return [m[1], m[2], m[3]].map(n => parseInt(n).toString(16).padStart(2, '0')).join('').toUpperCase()
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.slice(1).toUpperCase()
  return '000000'
}

function walkInline(node: Node, rPr = ''): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = escXml(node.textContent ?? '')
    if (!text) return ''
    return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r>`
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  let add = ''
  if (tag === 'strong' || tag === 'b') add = '<w:b/><w:bCs/>'
  else if (tag === 'em' || tag === 'i') add = '<w:i/><w:iCs/>'
  else if (tag === 'u') add = '<w:u w:val="single"/>'
  else if (tag === 's') add = '<w:strike/>'
  else if (tag === 'code') add = '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/>'
  else if ((tag === 'span' || tag === 'a') && el.style?.color) add = `<w:color w:val="${cssColorToHex(el.style.color)}"/>`
  const newRPr = rPr + add
  return Array.from(el.childNodes).map(c => walkInline(c, newRPr)).join('')
}

function elToDocx(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase()
  const runs = () => Array.from(el.childNodes).map(c => walkInline(c)).join('')

  const hm = tag.match(/^h([1-6])$/)
  if (hm) return `<w:p><w:pPr><w:pStyle w:val="Heading${hm[1]}"/></w:pPr>${runs()}</w:p>`
  if (tag === 'p') return `<w:p>${runs()}</w:p>`
  if (tag === 'blockquote') return Array.from(el.children).map(c => elToDocx(c as HTMLElement)).join('') || `<w:p>${runs()}</w:p>`
  if (tag === 'pre') {
    const text = escXml((el.querySelector('code') ?? el).textContent ?? '')
    return `<w:p><w:pPr><w:pStyle w:val="CodeBlock"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`
  }
  if (tag === 'ul' || tag === 'ol') {
    const style = tag === 'ul' ? 'ListBullet' : 'ListNumber'
    return Array.from(el.children).filter(c => c.tagName.toLowerCase() === 'li').map(li => {
      const liRuns = Array.from(li.childNodes).map(c => walkInline(c)).join('')
      return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${liRuns}</w:p>`
    }).join('')
  }
  if (tag === 'table') {
    let xml = '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="single" w:sz="4"/><w:left w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/><w:right w:val="single" w:sz="4"/><w:insideH w:val="single" w:sz="4"/><w:insideV w:val="single" w:sz="4"/></w:tblBorders></w:tblPr>'
    for (const row of Array.from(el.querySelectorAll('tr'))) {
      xml += '<w:tr>'
      for (const cell of Array.from(row.querySelectorAll('th,td'))) {
        const bold = (cell as HTMLElement).tagName.toLowerCase() === 'th' ? '<w:b/>' : ''
        const cellRuns = Array.from(cell.childNodes).map(c => walkInline(c, bold)).join('')
        xml += `<w:tc><w:p>${cellRuns}</w:p></w:tc>`
      }
      xml += '</w:tr>'
    }
    xml += '</w:tbl>'
    return xml
  }
  // generic block: try to extract inline content
  const r = runs()
  return r ? `<w:p>${r}</w:p>` : ''
}

export async function htmlToDocx(html: string, docTitle = 'Document'): Promise<Blob> {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  let bodyXml = ''
  for (const child of Array.from(doc.body.children)) {
    bodyXml += elToDocx(child as HTMLElement)
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyXml}<w:sectPr><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body>
</w:document>`

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
  ${[1,2,3,4,5,6].map(i => {
    const sz = [48,36,28,26,24,22][i-1]
    return `<w:style w:type="paragraph" w:styleId="Heading${i}"><w:name w:val="heading ${i}"/><w:pPr><w:outlineLvl w:val="${i-1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr></w:style>`
  }).join('')}
  <w:style w:type="paragraph" w:styleId="ListBullet"><w:name w:val="List Bullet"/><w:pPr><w:ind w:left="720"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="ListNumber"><w:name w:val="List Number"/><w:pPr><w:ind w:left="720"/></w:pPr></w:style>
  <w:style w:type="paragraph" w:styleId="CodeBlock"><w:name w:val="Code Block"/><w:rPr><w:rFonts w:ascii="Courier New" w:hAnsi="Courier New"/><w:sz w:val="20"/></w:rPr></w:style>
</w:styles>`

  const zip = new JSZip()
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`)
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`)
  zip.file('word/document.xml', documentXml)
  zip.file('word/styles.xml', stylesXml)
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)

  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' })
}
