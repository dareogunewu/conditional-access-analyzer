// Writes a PowerPoint file from scratch: a ZIP of Open XML parts. No library, no network.
const Pptx = (() => {
  'use strict';
  const EMU = 12700, W = 960, H = 540; // Slide size in points
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  const TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  // Characters that XML 1.0 forbids are dropped, so an odd policy name cannot corrupt the file.
  const xml = text => String(text).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const e = points => Math.round(points * EMU);

  /** lines: [{ text, size, color, bold }] */
  function box(shape, id) {
    const { x, y, w, h, fill, line, lines = [], anchor = 't', pad = 0, title } = shape;
    const paint = fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : '<a:noFill/>';
    const edge = line ? `<a:ln w="9525"><a:solidFill><a:srgbClr val="${line}"/></a:solidFill></a:ln>` : '<a:ln><a:noFill/></a:ln>';
    const paragraphs = lines.map(l => `<a:p><a:pPr><a:spcAft><a:spcPts val="${(l.gap === undefined ? 3 : l.gap) * 100}"/></a:spcAft></a:pPr><a:r><a:rPr lang="en-US" sz="${l.size * 100}"${l.bold ? ' b="1"' : ''} dirty="0"><a:solidFill><a:srgbClr val="${l.color || '1B2A41'}"/></a:solidFill></a:rPr><a:t>${xml(l.text)}</a:t></a:r></a:p>`).join('') || '<a:p><a:endParaRPr lang="en-US"/></a:p>';
    return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${title ? 'Title' : 'Text'} ${id}"/><p:cNvSpPr/><p:nvPr>${title ? '<p:ph type="title"/>' : ''}</p:nvPr></p:nvSpPr>` +
      `<p:spPr><a:xfrm><a:off x="${e(x)}" y="${e(y)}"/><a:ext cx="${e(w)}" cy="${e(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${paint}${edge}</p:spPr>` +
      `<p:txBody><a:bodyPr wrap="square" lIns="${e(pad)}" tIns="${e(pad)}" rIns="${e(pad)}" bIns="${e(pad)}" anchor="${anchor}"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`;
  }

  const rels = items => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}${type}" Target="${target}"/>`).join('')}</Relationships>`;
  const theme = () => {
    const color = (name, value) => `<a:${name}><a:srgbClr val="${value}"/></a:${name}>`;
    const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', font = '<a:latin typeface="Segoe UI"/><a:ea typeface=""/><a:cs typeface=""/>';
    return `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Analyzer"><a:themeElements><a:clrScheme name="Analyzer">` +
      color('dk1', '1B2A41') + color('lt1', 'FFFFFF') + color('dk2', '0B1322') + color('lt2', 'F3F6FA') + color('accent1', '0E7C6B') + color('accent2', '2F6FD6') + color('accent3', 'B4690E') + color('accent4', 'C0392B') + color('accent5', '5B6B82') + color('accent6', '3FD0B4') + color('hlink', '2F6FD6') + color('folHlink', '5B6B82') +
      `</a:clrScheme><a:fontScheme name="Analyzer"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="Analyzer"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${`<a:ln w="9525">${fill}</a:ln>`.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  };

  /** slides: [{ background, shapes: [...] }]. Returns the file as bytes. */
  function write(slides) {
    const parts = {}, type = 'application/vnd.openxmlformats-officedocument.presentationml.';
    const numbers = slides.map((_, i) => i + 1);
    parts['[Content_Types].xml'] = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="${type}presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${type}slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${type}slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${numbers.map(n => `<Override PartName="/ppt/slides/slide${n}.xml" ContentType="${type}slide+xml"/>`).join('')}</Types>`;
    parts['_rels/.rels'] = rels([['officeDocument', 'ppt/presentation.xml']]);
    parts['ppt/presentation.xml'] = `${HEAD}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${numbers.map(n => `<p:sldId id="${255 + n}" r:id="rId${n + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${W * EMU}" cy="${H * EMU}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`;
    parts['ppt/_rels/presentation.xml.rels'] = rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ...numbers.map(n => ['slide', `slides/slide${n}.xml`]), ['theme', 'theme/theme1.xml']]);
    parts['ppt/theme/theme1.xml'] = theme();
    parts['ppt/slideMasters/slideMaster1.xml'] = `${HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>${TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;
    parts['ppt/slideMasters/_rels/slideMaster1.xml.rels'] = rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']]);
    parts['ppt/slideLayouts/slideLayout1.xml'] = `${HEAD}<p:sldLayout ${NS} type="titleOnly"><p:cSld name="Title only"><p:spTree>${TREE}${box({ x: 40, y: 24, w: 880, h: 40, title: true }, 2)}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
    parts['ppt/slideLayouts/_rels/slideLayout1.xml.rels'] = rels([['slideMaster', '../slideMasters/slideMaster1.xml']]);
    slides.forEach((slide, i) => {
      const background = slide.background ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${slide.background}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` : '';
      parts[`ppt/slides/slide${i + 1}.xml`] = `${HEAD}<p:sld ${NS}><p:cSld>${background}<p:spTree>${TREE}${slide.shapes.map((s, n) => box(s, n + 2)).join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
      parts[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels([['slideLayout', '../slideLayouts/slideLayout1.xml']]);
    });
    return zip(parts);
  }

  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (const b of bytes) crc = TABLE[(crc ^ b) & 255] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  /** Uncompressed ZIP. */
  function zip(files) {
    const encoder = new TextEncoder(), chunks = [], directory = [];
    let offset = 0;
    const record = (signature, fields) => {
      const bytes = new Uint8Array(4 + fields.reduce((n, [size]) => n + size, 0)), view = new DataView(bytes.buffer);
      view.setUint32(0, signature, true);
      let at = 4;
      for (const [size, value] of fields) { if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true); at += size; }
      return bytes;
    };
    for (const [name, text] of Object.entries(files)) {
      const path = encoder.encode(name), data = encoder.encode(text), crc = crc32(data);
      const common = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, data.length], [4, data.length], [2, path.length], [2, 0]];
      const local = record(0x04034B50, common);
      directory.push(record(0x02014B50, [[2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), path);
      chunks.push(local, path, data);
      offset += local.length + path.length + data.length;
    }
    const count = Object.keys(files).length, size = directory.reduce((n, c) => n + c.length, 0);
    const all = [...chunks, ...directory, record(0x06054B50, [[2, 0], [2, 0], [2, count], [2, count], [4, size], [4, offset], [2, 0]])];
    const out = new Uint8Array(all.reduce((n, c) => n + c.length, 0));
    let at = 0;
    for (const chunk of all) { out.set(chunk, at); at += chunk.length; }
    return out;
  }
  return { write };
})();
if (typeof module !== 'undefined') module.exports = Pptx;
