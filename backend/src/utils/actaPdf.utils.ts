import PDFDocument from "pdfkit";

//segmento de continuo de texto con banderas booleanas
interface TextRun {
    text: string;
    bold: boolean;
    italic: boolean;
    underline: boolean;
    strike: boolean;
    code: boolean;
    link?: string;
}

type AlignType = "left" | "center" | "right" | "justify";

function decodeEntities(str: string): string {
    return str
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&lt;/gi, "<")
        .replace(/&gt;/gi, ">")
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractAlign(attrs: string): AlignType {
    const match = attrs.match(/text-align\s*:\s*(left|center|right|justify)/i);
    return (match?.[1]?.toLowerCase() as AlignType) || "left";
}

function extractHref(attrs: string): string | undefined {
    const match = attrs.match(/href\s*=\s*["']([^"']+)["']/i);
    return match?.[1];
}

function stripTags(html: string): string {
    return decodeEntities(html.replace(/<[^>]+>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
}

function parseInlineRuns(html: string): TextRun[] {
    const runs: TextRun[] = [];
    const state = {
        bold: false,
        italic: false,
        underline: false,
        strike: false,
        code: false,
        linkStack: [] as (string | undefined)[],
    };

    //separar secuencialmente las etiquetas HTML del texto plano
    const tokenRegex = /(<\/?[a-z0-9]+(?:\s[^>]*)?>)|([^<]+)/gi;
    let match: RegExpExecArray | null;

    //Extrae la dirección URL del atributo href

    while ((match = tokenRegex.exec(html)) !== null) {
        if (match[2] !== undefined) {
            const text = decodeEntities(match[2]).replace(/\r?\n/g, " ");
            if (text) {
                runs.push({
                    text,
                    bold: state.bold,
                    italic: state.italic,
                    underline: state.underline,
                    strike: state.strike,
                    code: state.code,
                    link: state.linkStack[state.linkStack.length - 1],
                });
            }
            continue;
        }

        const tag = match[1];
        const isClosing = tag.startsWith("</");
        const tagNameMatch = tag.match(/^<\/?([a-z0-9]+)/i);
        const name = tagNameMatch?.[1]?.toLowerCase() || "";

        if (name === "br") {
            runs.push({
                text: "\n",
                bold: state.bold,
                italic: state.italic,
                underline: state.underline,
                strike: state.strike,
                code: state.code,
            });
            continue;
        }

        if (name === "strong" || name === "b") state.bold = !isClosing;
        else if (name === "em" || name === "i") state.italic = !isClosing;
        else if (name === "u") state.underline = !isClosing;
        else if (name === "s" || name === "del") state.strike = !isClosing;
        else if (name === "code") state.code = !isClosing;
        else if (name === "a") {
            if (isClosing) {
                state.linkStack.pop();
            } else {
                state.linkStack.push(extractHref(tag));
            }
        }
    }

    return runs;
}

//Determina la fuente tipográfica a utilizar en PDFKit
function fontForRun(run: TextRun): string {
    if (run.code) return "Courier";
    if (run.bold && run.italic) return "Times-BoldItalic";
    if (run.bold) return "Times-Bold";
    if (run.italic) return "Times-Italic";
    return "Times-Roman";
}
 //  recorre cada fragmento para plasmarlo físicamente en el documento
function renderRuns(
    doc: PDFKit.PDFDocument,
    runs: TextRun[],
    options: {
        x?: number;
        width?: number;
        fontSize: number;
        align?: AlignType;
        color?: string;
        lineGap?: number;
        forceBold?: boolean;
        forceItalic?: boolean;
    }
) {
    const cleanRuns = runs.filter((r) => r.text.length > 0);
    if (cleanRuns.length === 0) {
        doc.moveDown(0.5);
        return;
    }

    const startX = options.x ?? doc.page.margins.left;
    const width =
        options.width ??
        doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const baseColor = options.color ?? "#111111";
    const lineGap = options.lineGap ?? 3;

    doc.x = startX;
    doc.fontSize(options.fontSize);

    for (let i = 0; i < cleanRuns.length; i++) {
        const run = cleanRuns[i];
        const isLast = i === cleanRuns.length - 1;
        const effectiveRun: TextRun = {
            ...run,
            bold: options.forceBold || run.bold,
            italic: options.forceItalic || run.italic,
        };

        //aplica dinámicamente la fuente calculada a la instancia del documento 
        doc.font(fontForRun(effectiveRun));
        doc.fillColor(effectiveRun.link ? "#1d4ed8" : baseColor);

        doc.text(effectiveRun.text, isLast && i === 0 ? startX : undefined, undefined, {
            width,
            align: options.align ?? "left",
            lineGap,
            underline: effectiveRun.underline || Boolean(effectiveRun.link),
            strike: effectiveRun.strike,
            link: effectiveRun.link,
            continued: !isLast,
        });
    }

    doc.fillColor("#111111");
}

function renderTable(doc: PDFKit.PDFDocument, tableHtml: string) {
    const rowMatches = [...tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
    if (rowMatches.length === 0) return;

    const rows = rowMatches.map((m) => {
        const cells = [...m[1].matchAll(/<(th|td)[^>]*>([\s\S]*?)<\/\1>/gi)].map((c) => ({
            isHeader: c[1].toLowerCase() === "th",
            text: stripTags(c[2]),
        }));
        return cells;
    });

    const maxCols = Math.max(...rows.map((r) => r.length), 1);
    const startX = doc.page.margins.left;
    const usableWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const colWidth = usableWidth / maxCols;
    const cellPad = 5;

    doc.moveDown(0.4);

    for (const row of rows) {
        if (row.length === 0) continue;

        let rowHeight = 20;
        doc.fontSize(10.5);
        for (let c = 0; c < row.length; c++) {
            const cell = row[c];
            doc.font(cell.isHeader ? "Times-Bold" : "Times-Roman");
            // Mide la altura exacta que ocupará el texto según el ancho asignado a cada columna
            const h = doc.heightOfString(cell.text || " ", { width: colWidth - cellPad * 2 });
            rowHeight = Math.max(rowHeight, h + cellPad * 2);
        }

        const bottomLimit = doc.page.height - doc.page.margins.bottom - 15;
        if (doc.y + rowHeight > bottomLimit) {
            doc.addPage();
        }

        const y = doc.y;
        for (let c = 0; c < maxCols; c++) {
            const cell = row[c] || { isHeader: false, text: "" };
            const x = startX + c * colWidth;

            if (cell.isHeader) {
                doc.save();
                doc.rect(x, y, colWidth, rowHeight).fill("#eeeeee");
                doc.restore();
            }

            doc.rect(x, y, colWidth, rowHeight).strokeColor("#777777").lineWidth(0.6).stroke();

            doc
                .font(cell.isHeader ? "Times-Bold" : "Times-Roman")
                .fontSize(10.5)
                .fillColor("#111111")
                .text(cell.text, x + cellPad, y + cellPad, {
                    width: colWidth - cellPad * 2,
                    align: "left",
                });
        }

        doc.y = y + rowHeight;
    }

    doc.x = startX;
    doc.moveDown(0.6);
}

//Traductor html a pdfToolkit
function renderHtmlBlocks(doc: PDFKit.PDFDocument, html: string) {
    const cleaned = (html || "").replace(/\r?\n/g, " ").trim();
    if (!cleaned) return;

    const blockRegex =
        /<(h1|h2|h3|p|blockquote|pre|ul|ol|table)([^>]*)>([\s\S]*?)<\/\1>|<hr\s*\/?>/gi;

    let lastIndex = 0;
    let match: RegExpExecArray | null;

    const renderPlainSegment = (segment: string) => {
        const text = stripTags(segment);
        if (text) {
            renderRuns(doc, [{ text, bold: false, italic: false, underline: false, strike: false, code: false }], {
                fontSize: 11.5,
            });
            doc.moveDown(0.4);
        }
    };

    while ((match = blockRegex.exec(cleaned)) !== null) {
        if (match.index > lastIndex) {
            renderPlainSegment(cleaned.slice(lastIndex, match.index));
        }
        lastIndex = blockRegex.lastIndex;

        const fullTag = match[0].toLowerCase();
        if (fullTag.startsWith("<hr")) {
            const y = doc.y + 4;
            doc
                .moveTo(doc.page.margins.left, y)
                .lineTo(doc.page.width - doc.page.margins.right, y)
                .strokeColor("#999999")
                .lineWidth(0.8)
                .stroke();
            doc.y = y + 10;
            continue;
        }

        const tag = match[1].toLowerCase();
        const attrs = match[2] || "";
        const inner = match[3] || "";
        const align = extractAlign(attrs);

        if (tag === "h1") {
            renderRuns(doc, parseInlineRuns(inner), { fontSize: 18, align, forceBold: true });
            doc.moveDown(0.4);
        } else if (tag === "h2") {
            doc.moveDown(0.3);
            renderRuns(doc, parseInlineRuns(inner), { fontSize: 14, align, forceBold: true });
            doc.moveDown(0.3);
        } else if (tag === "h3") {
            doc.moveDown(0.2);
            renderRuns(doc, parseInlineRuns(inner), { fontSize: 12.5, align, forceBold: true });
            doc.moveDown(0.25);
        } else if (tag === "p") {
            renderRuns(doc, parseInlineRuns(inner), { fontSize: 11.5, align });
            doc.moveDown(0.4);
        } else if (tag === "blockquote") {
            const startY = doc.y;
            const indentX = doc.page.margins.left + 14;
            const width = doc.page.width - indentX - doc.page.margins.right;
            renderRuns(doc, parseInlineRuns(inner), {
                x: indentX,
                width,
                fontSize: 11,
                color: "#444444",
                forceItalic: true,
            });
            const endY = doc.y;
            doc
                .moveTo(doc.page.margins.left + 4, startY)
                .lineTo(doc.page.margins.left + 4, Math.max(endY - 2, startY + 12))
                .strokeColor("#bbbbbb")
                .lineWidth(2.5)
                .stroke();
            doc.x = doc.page.margins.left;
            doc.moveDown(0.5);
        } else if (tag === "pre") {
            const text = decodeEntities(inner.replace(/<[^>]+>/g, ""));
            doc
                .font("Courier")
                .fontSize(10)
                .fillColor("#222222")
                .text(text, doc.page.margins.left + 8, doc.y, {
                    width: doc.page.width - doc.page.margins.left - doc.page.margins.right - 16,
                });
            doc.fillColor("#111111");
            doc.x = doc.page.margins.left;
            doc.moveDown(0.5);
        } else if (tag === "ul" || tag === "ol") {
            const items = [...inner.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)];
            const listX = doc.page.margins.left + 18;
            const listWidth = doc.page.width - listX - doc.page.margins.right;
            items.forEach((item, idx) => {
                const bullet = tag === "ul" ? "•" : `${idx + 1}.`;
                const y = doc.y;
                doc
                    .font("Times-Roman")
                    .fontSize(11.5)
                    .fillColor("#111111")
                    .text(bullet, doc.page.margins.left + 4, y, { width: 14, continued: false });
                doc.y = y;
                const itemInner = item[1].replace(/<\/?p[^>]*>/gi, " ").trim();
                renderRuns(doc, parseInlineRuns(itemInner), {
                    x: listX,
                    width: listWidth,
                    fontSize: 11.5,
                });
                doc.moveDown(0.2);
            });
            doc.x = doc.page.margins.left;
            doc.moveDown(0.35);
        } else if (tag === "table") {
            renderTable(doc, inner);
        }
    }

    if (lastIndex < cleaned.length) {
        renderPlainSegment(cleaned.slice(lastIndex));
    }
}

export function generarActaPdfBuffer(
    reunion: { fecha_reunion?: any; descripcion?: string; carrera?: { nombre_carrera?: string } },
    contenidoHtml: string,
    fechaFormateada: string
): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
        try {
            const doc = new PDFDocument({
                size: "A4",
                margins: { top: 65, bottom: 65, left: 60, right: 60 },
                bufferPages: true,
            });

            const chunks: Buffer[] = [];
            doc.on("data", (chunk: Buffer) => chunks.push(chunk));
            doc.on("end", () => resolve(Buffer.concat(chunks)));
            doc.on("error", reject);

            // Encabezado
            doc.font("Times-Bold").fontSize(18).fillColor("#111111").text("ACTA DE REUNIÓN", {
                align: "center",
            });
            doc.moveDown(0.25);

            const carrera = reunion?.carrera?.nombre_carrera;
            if (carrera) {
                doc.font("Times-Roman").fontSize(11.5).text(String(carrera), { align: "center" });
                doc.moveDown(0.4);
            }

            doc.font("Times-Bold").fontSize(11.5).text("Fecha: ", { continued: true });
            doc.font("Times-Roman").text(fechaFormateada);
            doc.moveDown(0.2);

            doc.font("Times-Bold").fontSize(11.5).text("Asunto: ", { continued: true });
            doc.font("Times-Roman").text(String(reunion?.descripcion ?? ""));
            doc.moveDown(0.4);

            const hrY = doc.y;
            doc
                .moveTo(doc.page.margins.left, hrY)
                .lineTo(doc.page.width - doc.page.margins.right, hrY)
                .strokeColor("#999999")
                .lineWidth(0.8)
                .stroke();
            doc.y = hrY + 12;

            // Cuerpo HTML
            renderHtmlBlocks(doc, contenidoHtml);

            // Numeración de páginas en pie de página
            const range = doc.bufferedPageRange();
            for (let i = range.start; i < range.start + range.count; i++) {
                doc.switchToPage(i);
                const prevBottom = doc.page.margins.bottom;
                doc.page.margins.bottom = 0;
                doc
                    .font("Times-Roman")
                    .fontSize(9)
                    .fillColor("#666666")
                    .text(`${i + 1} / ${range.count}`, 0, doc.page.height - 38, {
                        align: "center",
                        width: doc.page.width,
                    });
                doc.page.margins.bottom = prevBottom;
            }

            doc.end();
        } catch (err) {
            reject(err);
        }
    });
}
