import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import {
  attachmentMetadata,
  detectAttachmentKind,
  MAX_FILE_BYTES,
  processUploadedFile,
  sanitizeFilename,
} from "../src/modules/chat/file.processor";

function jpegBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
    Buffer.alloc(32, 1),
  ]);
}

function pdfBuffer(): Buffer {
  return Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
}

describe("file validation", () => {
  it("classifies JPEG from magic bytes even when the client MIME is wrong", () => {
    const kind = detectAttachmentKind({
      originalname: "photo.bin",
      mimetype: "application/octet-stream",
      buffer: jpegBuffer(),
    });
    expect(kind).toEqual({ kind: "image", mimeType: "image/jpeg" });
  });

  it("classifies PDF from %PDF magic bytes", () => {
    const kind = detectAttachmentKind({
      originalname: "notes.txt",
      mimetype: "text/plain",
      buffer: pdfBuffer(),
    });
    expect(kind).toEqual({ kind: "pdf", mimeType: "application/pdf" });
  });

  it("rejects a claimed JPEG whose bytes are not an image", () => {
    const kind = detectAttachmentKind({
      originalname: "fake.jpg",
      mimetype: "image/jpeg",
      buffer: Buffer.from("this is not a jpeg file at all"),
    });
    expect(kind).toBeNull();
  });

  it("rejects a claimed PDF whose bytes are not a PDF", () => {
    const kind = detectAttachmentKind({
      originalname: "invoice.pdf",
      mimetype: "application/pdf",
      buffer: Buffer.from("MZ executable-looking content"),
    });
    expect(kind).toBeNull();
  });

  it("accepts UTF-8 text documents", () => {
    const kind = detectAttachmentKind({
      originalname: "notes.txt",
      mimetype: "application/octet-stream",
      buffer: Buffer.from("Revenue this quarter was 12000."),
    });
    expect(kind?.kind).toBe("text");
  });

  it("rejects binary executables even when named .txt", () => {
    const kind = detectAttachmentKind({
      originalname: "payload.txt",
      mimetype: "text/plain",
      buffer: Buffer.from([0x4d, 0x5a, 0x00, 0x00, 0x90, 0x00, 0xff, 0x00]),
    });
    expect(kind).toBeNull();
  });

  it("sanitizes path characters from filenames", () => {
    expect(sanitizeFilename("..\\..\\etc\\passwd")).toBe("passwd");
    expect(sanitizeFilename("/tmp/secret.pdf")).toBe("secret.pdf");
  });

  it("rejects files over the size limit", async () => {
    await expect(
      processUploadedFile({
        originalname: "huge.txt",
        mimetype: "text/plain",
        size: MAX_FILE_BYTES + 1,
        buffer: Buffer.from("ok"),
      })
    ).rejects.toThrow(/larger than 8MB/);
  });

  it("does not keep image bytes in persisted metadata", async () => {
    const processed = await processUploadedFile({
      originalname: "photo.jpg",
      mimetype: "image/gif",
      size: jpegBuffer().length,
      buffer: jpegBuffer(),
    });
    expect(processed.imageDataUrl?.startsWith("data:image/jpeg;base64,")).toBe(
      true
    );
    expect(attachmentMetadata([processed])).toEqual([
      {
        name: "photo.jpg",
        mimeType: "image/jpeg",
        size: jpegBuffer().length,
        kind: "image",
        extractedChars: undefined,
      },
    ]);
  });

  it("reads an Excel workbook into sheet text", async () => {
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([
      ["Item", "Amount"],
      ["Pen", 12],
    ]);
    XLSX.utils.book_append_sheet(book, sheet, "Sales");
    const buffer = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;

    const processed = await processUploadedFile({
      originalname: "books.xlsx",
      mimetype: "application/octet-stream",
      size: buffer.length,
      buffer,
    });

    expect(processed.kind).toBe("spreadsheet");
    expect(processed.extractedText).toContain("Sheet: Sales");
    expect(processed.extractedText).toContain("Pen,12");
  });

  it("reads a Word document into text", async () => {
    const buffer = zipStored([
      {
        name: "[Content_Types].xml",
        data: Buffer.from(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
          <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
            <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
            <Default Extension="xml" ContentType="application/xml"/>
            <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
          </Types>`
        ),
      },
      {
        name: "_rels/.rels",
        data: Buffer.from(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
          <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
            <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
          </Relationships>`
        ),
      },
      {
        name: "word/document.xml",
        data: Buffer.from(
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
          <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
            <w:body><w:p><w:r><w:t>Ledger total 42</w:t></w:r></w:p></w:body>
          </w:document>`
        ),
      },
    ]);

    const processed = await processUploadedFile({
      originalname: "note.docx",
      mimetype: "application/octet-stream",
      size: buffer.length,
      buffer,
    });

    expect(processed.kind).toBe("document");
    expect(processed.extractedText).toContain("Ledger total 42");
  });

  it("rejects a renamed executable presented as a spreadsheet", async () => {
    await expect(
      processUploadedFile({
        originalname: "books.xlsx",
        mimetype: "application/octet-stream",
        size: 8,
        buffer: Buffer.from([0x4d, 0x5a, 0x00, 0x00, 0x90, 0x00, 0xff, 0x00]),
      })
    ).rejects.toThrow(/not a supported/);
  });
});

function crc32(data: Buffer): number {
  let crc = ~0;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return ~crc >>> 0;
}

function zipStored(files: Array<{ name: string; data: Buffer }>): Buffer {
  const parts: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const name = Buffer.from(file.name);
    const crc = crc32(file.data);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);

    parts.push(local, file.data);
    centrals.push(central);
    offset += local.length + file.data.length;
  }

  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralDir, end]);
}
