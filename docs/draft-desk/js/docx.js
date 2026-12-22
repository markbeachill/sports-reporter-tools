/* Draft Desk: "Download for Word". Turns the draft's plain Markdown into a small .docx
   (headings, paragraphs, bold, italic, bulleted and numbered lines, quotes, tables and
   footnotes). No libraries: a stored (uncompressed) ZIP with the few XML parts Word needs. No DOM, so it can be
   tested with Node. Loaded in the browser as window.DraftDeskDocx. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.DraftDeskDocx = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const xmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

  /* Inline **bold**, __bold__, *italic*, _italic_ into Word runs, and [^label] into a
     footnote reference when ctx (from bodyXml) knows the note. A backslash before a mark
     (\* \[ \|, as Markdown writers add) is dropped. */
  /* Inline Markdown to Word runs: bold, italics, <sup>/<sub> (superscript and subscript, also
     inside each other) and footnote marks [^label] when the draft has that note. */
  const INLINE = /(\*\*|__)(.+?)\1|(\*|_)(?!\s)(.+?)(?<!\s)\3|\[\^([^\]\s]+)\]|<(sup|sub)>(.+?)<\/\6>/gi;
  function pieces(text, ctx, fmt, out) {
    const re = new RegExp(INLINE.source, "gi");
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m[5] !== undefined && !(ctx && ctx.notes.has(m[5]))) continue;
      if (m.index > last) out.push(Object.assign({ t: text.slice(last, m.index) }, fmt));
      if (m[5] !== undefined) out.push({ note: ctx.ref(m[5]) });
      else if (m[2] !== undefined) pieces(m[2], ctx, Object.assign({}, fmt, { b: true }), out);
      else if (m[4] !== undefined) pieces(m[4], ctx, Object.assign({}, fmt, { i: true }), out);
      else pieces(m[7], ctx, Object.assign({}, fmt, { va: m[6].toLowerCase() === "sup" ? "superscript" : "subscript" }), out);
      last = re.lastIndex;
    }
    if (last < text.length) out.push(Object.assign({ t: text.slice(last) }, fmt));
    return out;
  }
  function runs(text, ctx) {
    return pieces(text, ctx, {}, [])
      .map((r) => {
        if (r.note) return `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${r.note}"/></w:r>`;
        const pr = (r.b ? "<w:b/>" : "") + (r.i ? "<w:i/>" : "") + (r.va ? `<w:vertAlign w:val="${r.va}"/>` : "");
        const t = r.t.replace(/\\([\\`*_{}[\]()#+\-.!|<>~^])/g, "$1");
        return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${xmlEsc(t)}</w:t></w:r>`;
      })
      .join("");
  }

  function para(text, style, ctx) {
    return `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}${runs(text, ctx)}</w:p>`;
  }

  // ---------------------------------------------------------------- tables
  const TABLE_LINE = /^\s*\|.*\|\s*$/;
  const DELIMITER = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
  /* The cells of one Markdown table row (pipes escaped as \| stay in the cell). */
  function cells(line) {
    const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    const out = [];
    let cur = "";
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === "\\" && inner[i + 1] === "|") { cur += "|"; i++; }
      else if (inner[i] === "|") { out.push(cur.trim()); cur = ""; }
      else cur += inner[i];
    }
    out.push(cur.trim());
    return out;
  }
  /* A Markdown table (header row, delimiter row, body rows) to a Word table with lines. */
  function tableXml(lines, ctx) {
    const rows = lines.filter((l, i) => !(i === 1 && DELIMITER.test(l))).map(cells);
    const width = Math.max(...rows.map((r) => r.length));
    const col = Math.floor(9026 / width); // the page's text width (A4, 1 inch margins) in twentieths of a point
    const border = (side) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`;
    const head = lines.length > 1 && DELIMITER.test(lines[1]);
    return (
      '<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>' +
      ["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("") +
      '</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
      "<w:tblGrid>" + `<w:gridCol w:w="${col}"/>`.repeat(width) + "</w:tblGrid>" +
      rows
        .map((r, i) => {
          const header = head && i === 0;
          return (
            `<w:tr>${header ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}` +
            Array.from({ length: width }, (_, k) => {
              const text = r[k] || "";
              return `<w:tc><w:tcPr><w:tcW w:w="${col}" w:type="dxa"/></w:tcPr>` +
                `<w:p><w:pPr><w:pStyle w:val="TableText"/></w:pPr>${runs(header && text ? `**${text.replace(/^\*\*(.*)\*\*$/, "$1")}**` : text, ctx)}</w:p></w:tc>`;
            }).join("") +
            "</w:tr>"
          );
        })
        .join("") +
      "</w:tbl><w:p/>"
    );
  }

  // ---------------------------------------------------------------- footnotes
  const NOTE_DEF = /^\[\^([^\]\s]+)\]:\s?(.*)$/;
  /* Footnotes in the draft: definitions ("[^1]: text", with indented lines after it) and each
     reference in order. Word numbers footnotes itself, 1, 2, 3 …, and gives every reference a
     footnote of its own, so a note referred to twice is written twice. */
  function footnotes(markdown) {
    const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
    const defs = new Map();
    const keep = [];
    for (let i = 0; i < lines.length; i++) {
      const m = NOTE_DEF.exec(lines[i]);
      if (!m) { keep.push(lines[i]); continue; }
      const text = [m[2]];
      while (i + 1 < lines.length && /^( {2,}|\t)\S/.test(lines[i + 1])) text.push(lines[++i].trim());
      defs.set(m[1], text.join(" ").trim());
    }
    const body = keep.join("\n");
    const refs = []; // the label of footnote 1, 2, 3 …
    const ref = (label) => refs.push(label);
    return { body, notes: defs, refs, ref };
  }

  /* Markdown lines to document.xml body paragraphs. Lines in one block join with a space. */
  function bodyXml(markdown, ctx) {
    ctx = ctx || footnotes(markdown);
    const lines = (ctx.body !== undefined ? ctx.body : String(markdown || "")).replace(/\r\n?/g, "\n").split("\n");
    const out = [];
    let buf = [];
    const flush = () => {
      if (buf.length) out.push(para(buf.join(" "), "", ctx));
      buf = [];
    };
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n].replace(/\s+$/, "");
      let m;
      if (!line.trim()) flush();
      else if (TABLE_LINE.test(line)) {
        flush();
        const table = [line];
        while (n + 1 < lines.length && TABLE_LINE.test(lines[n + 1])) table.push(lines[++n]);
        out.push(tableXml(table, ctx));
      } else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
        flush();
        out.push(para(m[2], "Heading" + m[1].length, ctx));
      } else if ((m = line.match(/^\s*[-*+]\s+(.*)$/))) {
        flush();
        out.push(para("• " + m[1], "ListPara", ctx));
      } else if ((m = line.match(/^\s*(\d+)[.)]\s+(.*)$/))) {
        flush();
        out.push(para(m[1] + ". " + m[2], "ListPara", ctx));
      } else if ((m = line.match(/^>\s?(.*)$/))) {
        flush();
        out.push(para(m[1], "Quote", ctx));
      } else buf.push(line.trim());
    }
    flush();
    // A note that nothing in the text refers to: keep its words, as a paragraph at the end.
    for (const [label, text] of ctx.notes) if (!ctx.refs.includes(label)) out.push(para(`Note ${label}: ${text}`, "", ctx));
    return out.join("") || "<w:p/>";
  }

  function footnotesXml(ctx) {
    const sep = (id, type, inner) => `<w:footnote w:type="${type}" w:id="${id}"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r>${inner}</w:r></w:p></w:footnote>`;
    let notes = "";
    for (const [i, label] of ctx.refs.entries()) {
      notes += `<w:footnote w:id="${i + 1}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr>` +
        '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>' +
        runs(ctx.notes.get(label) || "", null) + "</w:p></w:footnote>";
    }
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      sep(-1, "separator", "<w:separator/>") + sep(0, "continuationSeparator", "<w:continuationSeparator/>") + notes + "</w:footnotes>";
  }

  function documentXml(markdown, ctx) {
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      bodyXml(markdown, ctx) +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
      "</w:body></w:document>"
    );
  }

  const STYLES =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="24"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="30"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="ListPara"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/><w:ind w:left="360" w:hanging="360"/></w:pPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="TableText"><w:name w:val="Table Text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="40" w:after="40" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="22"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="20"/></w:rPr></w:style>' +
    '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720" w:right="720"/></w:pPr><w:rPr><w:i/></w:rPr></w:style>' +
    "</w:styles>";

  const CONTENT_TYPES =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' +
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    "</Types>";

  const ROOT_RELS =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
    "</Relationships>";

  const DOC_RELS =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
    "</Relationships>";

  const SETTINGS =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr></w:settings>';

  function coreXml(title) {
    const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${xmlEsc(title || "Draft")}</dc:title><dc:creator>Sports Reporter</dc:creator>` +
      `<dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified>` +
      "</cp:coreProperties>"
    );
  }

  // ---------------------------------------------------------------- stored ZIP
  let CRC_TABLE = null;
  function crc32(bytes) {
    if (!CRC_TABLE) {
      CRC_TABLE = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        CRC_TABLE[n] = c >>> 0;
      }
    }
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function zip(files) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;
    const u16 = (v) => [v & 0xff, (v >>> 8) & 0xff];
    const u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const local = [0x50, 0x4b, 0x03, 0x04, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
      parts.push(Uint8Array.from(local), name, data);
      central.push([0x50, 0x4b, 0x01, 0x02, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)], name);
      offset += local.length + name.length + data.length;
    }
    let cdSize = 0;
    for (const c of central) {
      const b = c instanceof Uint8Array ? c : Uint8Array.from(c);
      parts.push(b);
      cdSize += b.length;
    }
    parts.push(Uint8Array.from([0x50, 0x4b, 0x05, 0x06, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), ...u16(0)]));
    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  /* The .docx file's bytes for a draft. */
  function markdownToDocx(markdown, title) {
    const ctx = footnotes(markdown);
    const doc = documentXml(markdown, ctx); // first, so the notes are numbered in order
    return zip([
      { name: "[Content_Types].xml", data: CONTENT_TYPES },
      { name: "_rels/.rels", data: ROOT_RELS },
      { name: "docProps/core.xml", data: coreXml(title) },
      { name: "word/document.xml", data: doc },
      { name: "word/footnotes.xml", data: footnotesXml(ctx) },
      { name: "word/settings.xml", data: SETTINGS },
      { name: "word/_rels/document.xml.rels", data: DOC_RELS },
      { name: "word/styles.xml", data: STYLES },
    ]);
  }

  return { markdownToDocx, documentXml, bodyXml, footnotes, cells, crc32, zip };
});
