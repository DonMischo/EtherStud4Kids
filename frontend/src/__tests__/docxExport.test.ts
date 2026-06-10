import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { htmlToDocx } from '../docxExport'

// Helpers

async function unzip(blob: Blob) {
  const buf = await blob.arrayBuffer()
  return JSZip.loadAsync(buf)
}

async function getXml(zip: JSZip, path: string) {
  const file = zip.file(path)
  if (!file) throw new Error(`${path} not found in ZIP`)
  return file.async('string')
}

describe('htmlToDocx', () => {
  it('returns a non-empty Blob', async () => {
    const blob = await htmlToDocx('<p>Hello</p>')
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBeGreaterThan(0)
  })

  it('produces a valid ZIP with required OOXML files', async () => {
    const blob = await htmlToDocx('<p>test</p>')
    const zip = await unzip(blob)
    expect(zip.file('[Content_Types].xml')).not.toBeNull()
    expect(zip.file('_rels/.rels')).not.toBeNull()
    expect(zip.file('word/document.xml')).not.toBeNull()
    expect(zip.file('word/styles.xml')).not.toBeNull()
    expect(zip.file('word/_rels/document.xml.rels')).not.toBeNull()
  })

  it('puts paragraph text into document.xml', async () => {
    const blob = await htmlToDocx('<p>Hello World</p>')
    const zip = await unzip(blob)
    const docXml = await getXml(zip, 'word/document.xml')
    expect(docXml).toContain('Hello World')
  })

  it('emits a Heading1 style for <h1>', async () => {
    const blob = await htmlToDocx('<h1>Chapter One</h1>')
    const zip = await unzip(blob)
    const docXml = await getXml(zip, 'word/document.xml')
    expect(docXml).toContain('Heading1')
    expect(docXml).toContain('Chapter One')
  })

  it('emits a Heading2 style for <h2>', async () => {
    const blob = await htmlToDocx('<h2>Section</h2>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('Heading2')
  })

  it('wraps bold text in <w:b/>', async () => {
    const blob = await htmlToDocx('<p><strong>bold</strong></p>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('<w:b/>')
    expect(docXml).toContain('bold')
  })

  it('wraps italic text in <w:i/>', async () => {
    const blob = await htmlToDocx('<p><em>italic</em></p>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('<w:i/>')
  })

  it('wraps underline in <w:u>', async () => {
    const blob = await htmlToDocx('<p><u>under</u></p>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('w:u')
  })

  it('emits ListBullet style for <ul>', async () => {
    const blob = await htmlToDocx('<ul><li>Item A</li><li>Item B</li></ul>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('ListBullet')
    expect(docXml).toContain('Item A')
    expect(docXml).toContain('Item B')
  })

  it('emits ListNumber style for <ol>', async () => {
    const blob = await htmlToDocx('<ol><li>First</li></ol>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('ListNumber')
  })

  it('emits table markup for <table>', async () => {
    const blob = await htmlToDocx('<table><tr><td>Cell</td></tr></table>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('<w:tbl>')
    expect(docXml).toContain('<w:tr>')
    expect(docXml).toContain('Cell')
  })

  it('emits Courier font for <pre>', async () => {
    const blob = await htmlToDocx('<pre><code>let x = 1;</code></pre>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('Courier New')
    expect(docXml).toContain('let x = 1;')
  })

  it('escapes XML special characters', async () => {
    const blob = await htmlToDocx('<p>5 &lt; 10 &amp; x &gt; 0</p>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    // Should not contain raw < or & inside text content
    // The XML parser will have already decoded the entities, then we re-escape
    expect(docXml).toContain('5 &lt; 10 &amp; x &gt; 0')
  })

  it('produces a Blob with OOXML MIME type', async () => {
    const blob = await htmlToDocx('<p>test</p>')
    expect(blob.type).toContain('openxmlformats-officedocument.wordprocessingml')
  })

  it('handles empty HTML without throwing', async () => {
    const blob = await htmlToDocx('')
    expect(blob.size).toBeGreaterThan(0)
  })

  it('handles deeply nested formatting', async () => {
    const blob = await htmlToDocx('<p><strong><em>bold-italic</em></strong></p>')
    const docXml = await getXml(await unzip(blob), 'word/document.xml')
    expect(docXml).toContain('<w:b/>')
    expect(docXml).toContain('<w:i/>')
    expect(docXml).toContain('bold-italic')
  })
})
