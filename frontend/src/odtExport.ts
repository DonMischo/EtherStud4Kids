import JSZip from 'jszip'

function escXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function walkOdtInline(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return escXml(node.textContent ?? '')
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  const el = node as HTMLElement
  const tag = el.tagName.toLowerCase()
  const inner = Array.from(el.childNodes).map(walkOdtInline).join('')
  if (tag === 'strong' || tag === 'b') return `<text:span text:style-name="Bold">${inner}</text:span>`
  if (tag === 'em' || tag === 'i') return `<text:span text:style-name="Italic">${inner}</text:span>`
  if (tag === 'u') return `<text:span text:style-name="Underline">${inner}</text:span>`
  if (tag === 'code') return `<text:span text:style-name="Code">${inner}</text:span>`
  return inner
}

function elToOdt(el: HTMLElement): string {
  const tag = el.tagName.toLowerCase()
  const inner = () => Array.from(el.childNodes).map(walkOdtInline).join('')

  const hm = tag.match(/^h([1-6])$/)
  if (hm) return `<text:h text:style-name="Heading_20_${hm[1]}" text:outline-level="${hm[1]}">${inner()}</text:h>`
  if (tag === 'p') return `<text:p text:style-name="Text_20_Body">${inner()}</text:p>`
  if (tag === 'blockquote') return Array.from(el.children).map(c => elToOdt(c as HTMLElement)).join('') || `<text:p text:style-name="Text_20_Body">${inner()}</text:p>`
  if (tag === 'pre') {
    const text = escXml((el.querySelector('code') ?? el).textContent ?? '')
    return `<text:p text:style-name="Preformatted_20_Text">${text}</text:p>`
  }
  if (tag === 'ul') {
    return Array.from(el.children).filter(c => c.tagName.toLowerCase() === 'li').map(li => {
      const liInner = Array.from(li.childNodes).map(walkOdtInline).join('')
      return `<text:list text:style-name="List_20_Bullet"><text:list-item><text:p text:style-name="List_20_Bullet">${liInner}</text:p></text:list-item></text:list>`
    }).join('')
  }
  if (tag === 'ol') {
    return Array.from(el.children).filter(c => c.tagName.toLowerCase() === 'li').map(li => {
      const liInner = Array.from(li.childNodes).map(walkOdtInline).join('')
      return `<text:list text:style-name="List_20_Number"><text:list-item><text:p text:style-name="List_20_Number">${liInner}</text:p></text:list-item></text:list>`
    }).join('')
  }
  if (tag === 'table') {
    let xml = '<table:table>'
    for (const row of Array.from(el.querySelectorAll('tr'))) {
      xml += '<table:table-row>'
      for (const cell of Array.from(row.querySelectorAll('th,td'))) {
        const cellInner = Array.from(cell.childNodes).map(walkOdtInline).join('')
        xml += `<table:table-cell><text:p>${cellInner}</text:p></table:table-cell>`
      }
      xml += '</table:table-row>'
    }
    xml += '</table:table>'
    return xml
  }
  const r = inner()
  return r ? `<text:p text:style-name="Text_20_Body">${r}</text:p>` : ''
}

export async function htmlToOdt(html: string): Promise<Blob> {
  const parser = new DOMParser()
  const doc = parser.parseFromString(html, 'text/html')
  let content = ''
  for (const child of Array.from(doc.body.children)) {
    content += elToOdt(child as HTMLElement)
  }

  const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  office:version="1.2">
  <office:automatic-styles>
    <style:style style:name="Bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
    <style:style style:name="Italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
    <style:style style:name="Underline" style:family="text"><style:text-properties style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"/></style:style>
    <style:style style:name="Code" style:family="text"><style:text-properties style:font-name="Courier New"/></style:style>
  </office:automatic-styles>
  <office:body><office:text>${content}</office:text></office:body>
</office:document-content>`

  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  office:version="1.2">
  <office:styles>
    <style:style style:name="Text_20_Body" style:display-name="Text Body" style:family="paragraph"/>
    ${[1,2,3,4,5,6].map(i => {
      const sizes = [18,16,14,13,12,11]
      return `<style:style style:name="Heading_20_${i}" style:display-name="Heading ${i}" style:family="paragraph"><style:paragraph-properties fo:margin-top="0.4cm" fo:margin-bottom="0.2cm"/><style:text-properties fo:font-size="${sizes[i-1]}pt" fo:font-weight="bold"/></style:style>`
    }).join('')}
    <style:style style:name="Preformatted_20_Text" style:display-name="Preformatted Text" style:family="paragraph"><style:text-properties style:font-name="Courier New" fo:font-size="10pt"/></style:style>
    <style:style style:name="List_20_Bullet" style:display-name="List Bullet" style:family="paragraph"><style:paragraph-properties fo:margin-left="1cm"/></style:style>
    <style:style style:name="List_20_Number" style:display-name="List Number" style:family="paragraph"><style:paragraph-properties fo:margin-left="1cm"/></style:style>
  </office:styles>
</office:document-styles>`

  const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`

  const zip = new JSZip()
  // mimetype must be first and uncompressed per ODT spec
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' })
  zip.file('META-INF/manifest.xml', manifestXml)
  zip.file('content.xml', contentXml)
  zip.file('styles.xml', stylesXml)

  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.oasis.opendocument.text' })
}
