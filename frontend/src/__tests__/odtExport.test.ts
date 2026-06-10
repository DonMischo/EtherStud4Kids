import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { htmlToOdt } from '../odtExport'

async function unzip(blob: Blob) {
  const buf = await blob.arrayBuffer()
  return JSZip.loadAsync(buf)
}

async function getXml(zip: JSZip, path: string) {
  const file = zip.file(path)
  if (!file) throw new Error(`${path} not found in ZIP`)
  return file.async('string')
}

describe('htmlToOdt', () => {
  it('returns a non-empty Blob', async () => {
    const blob = await htmlToOdt('<p>Hello</p>')
    expect(blob).toBeInstanceOf(Blob)
    expect(blob.size).toBeGreaterThan(0)
  })

  it('produces a ZIP with required ODT files', async () => {
    const blob = await htmlToOdt('<p>test</p>')
    const zip = await unzip(blob)
    expect(zip.file('mimetype')).not.toBeNull()
    expect(zip.file('META-INF/manifest.xml')).not.toBeNull()
    expect(zip.file('content.xml')).not.toBeNull()
    expect(zip.file('styles.xml')).not.toBeNull()
  })

  it('mimetype file contains the correct MIME string', async () => {
    const blob = await htmlToOdt('<p>x</p>')
    const zip = await unzip(blob)
    const mime = await zip.file('mimetype')!.async('string')
    expect(mime).toBe('application/vnd.oasis.opendocument.text')
  })

  it('puts paragraph text into content.xml', async () => {
    const blob = await htmlToOdt('<p>Hello ODT</p>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('Hello ODT')
  })

  it('uses text:h for headings', async () => {
    const blob = await htmlToOdt('<h1>My Heading</h1>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('<text:h')
    expect(contentXml).toContain('My Heading')
  })

  it('sets outline-level="1" for h1', async () => {
    const blob = await htmlToOdt('<h1>Title</h1>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('text:outline-level="1"')
  })

  it('sets correct outline level for each heading level', async () => {
    for (let i = 1; i <= 6; i++) {
      const blob = await htmlToOdt(`<h${i}>H${i}</h${i}>`)
      const xml = await getXml(await unzip(blob), 'content.xml')
      expect(xml).toContain(`text:outline-level="${i}"`)
    }
  })

  it('wraps bold text in Bold style span', async () => {
    const blob = await htmlToOdt('<p><strong>bold</strong></p>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('text:style-name="Bold"')
    expect(contentXml).toContain('bold')
  })

  it('wraps italic text in Italic style span', async () => {
    const blob = await htmlToOdt('<p><em>italic</em></p>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('text:style-name="Italic"')
  })

  it('wraps underline in Underline style span', async () => {
    const blob = await htmlToOdt('<p><u>under</u></p>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('text:style-name="Underline"')
  })

  it('wraps code in Code style span', async () => {
    const blob = await htmlToOdt('<p><code>fn()</code></p>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('text:style-name="Code"')
  })

  it('emits text:list for <ul>', async () => {
    const blob = await htmlToOdt('<ul><li>Item A</li><li>Item B</li></ul>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('<text:list')
    expect(contentXml).toContain('Item A')
    expect(contentXml).toContain('Item B')
  })

  it('emits text:list for <ol>', async () => {
    const blob = await htmlToOdt('<ol><li>First</li></ol>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('<text:list')
    expect(contentXml).toContain('First')
  })

  it('emits table:table for <table>', async () => {
    const blob = await htmlToOdt('<table><tr><td>Cell</td></tr></table>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('<table:table>')
    expect(contentXml).toContain('<table:table-row>')
    expect(contentXml).toContain('Cell')
  })

  it('uses Preformatted style for <pre>', async () => {
    const blob = await htmlToOdt('<pre>code here</pre>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('Preformatted')
  })

  it('defines heading styles in styles.xml', async () => {
    const blob = await htmlToOdt('<p>x</p>')
    const stylesXml = await getXml(await unzip(blob), 'styles.xml')
    expect(stylesXml).toContain('Heading_20_1')
    expect(stylesXml).toContain('Heading_20_6')
  })

  it('defines Bold / Italic / Underline / Code auto-styles', async () => {
    const blob = await htmlToOdt('<p>x</p>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('style:name="Bold"')
    expect(contentXml).toContain('style:name="Italic"')
    expect(contentXml).toContain('style:name="Underline"')
    expect(contentXml).toContain('style:name="Code"')
  })

  it('escapes XML special characters in text', async () => {
    const blob = await htmlToOdt('<p>A &amp; B &lt; C</p>')
    const contentXml = await getXml(await unzip(blob), 'content.xml')
    expect(contentXml).toContain('A &amp; B &lt; C')
  })

  it('handles empty HTML without throwing', async () => {
    const blob = await htmlToOdt('')
    expect(blob.size).toBeGreaterThan(0)
  })
})
