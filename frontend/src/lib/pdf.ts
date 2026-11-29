import jsPDF from "jspdf";
import autoTable, { type CellDef } from "jspdf-autotable";
import type { Institution } from "../types/database";
import { hexToRgb } from "./utils";

export interface PdfItem {
  line1: string;
  line2: string;
  color: string;
}

interface PageOpts {
  institution: Institution;
  title: string;
  subtitle: string;
  getCell: (day: string, period: number) => PdfItem[];
  addPage?: boolean;
}

const mix = (
  rgb: [number, number, number],
  amt = 0.82,
): [number, number, number] =>
  rgb.map((v) => Math.round(v + (255 - v) * amt)) as [number, number, number];

export function newPdf() {
  return new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
}

export function addTimetablePage(doc: jsPDF, o: PageOpts) {
  const { institution: inst } = o;
  if (o.addPage) doc.addPage();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const periods = Array.from({ length: inst.periods_per_day }, (_, i) => i + 1);
  const timing = (p: number) => inst.period_timings?.find((t) => t.slot === p);

  // Brand header band
  doc.setFillColor(79, 70, 229);
  doc.rect(0, 0, W, 64, "F");
  doc.setFillColor(139, 92, 246);
  doc.rect(W * 0.62, 0, W * 0.38, 64, "F");
  doc.setTextColor(255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(inst.name, 40, 30);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.text(`${o.title}  •  ${o.subtitle}`, 40, 48);
  doc.setFontSize(9);
  doc.text("Generated with ClassCraft", W - 40, 30, { align: "right" });
  doc.text(new Date().toLocaleDateString(), W - 40, 48, { align: "right" });

  const head = [
    [
      "Day",
      ...periods.map((p) => {
        const t = timing(p);
        const name =
          t?.label || (inst.mode === "school" ? `P${p}` : `Slot ${p}`);
        return t ? `${name}\n${t.start} - ${t.end}` : name;
      }),
    ],
  ];

  const body: CellDef[][] = inst.working_days.map((day) => [
    {
      content: day,
      styles: { fontStyle: "bold", fillColor: [238, 241, 252] },
    } as CellDef,
    ...periods.map((p): CellDef => {
      const t = timing(p);
      if (t?.is_break) {
        return {
          content: (t.label || "BREAK").toUpperCase(),
          styles: {
            fillColor: [254, 243, 199],
            textColor: [146, 64, 14],
            fontStyle: "bold",
            fontSize: 7,
          },
        };
      }
      const items = o.getCell(day, p);
      if (items.length === 0)
        return { content: "—", styles: { textColor: [170, 175, 190] } };
      const content = items
        .map((i) => `${i.line1}\n${i.line2}`)
        .join("\n──────\n");
      if (items.length === 1) {
        return {
          content,
          styles: {
            fillColor: mix(hexToRgb(items[0].color)),
            textColor: [15, 23, 42],
          },
        };
      }
      return { content };
    }),
  ]);

  autoTable(doc, {
    head,
    body,
    startY: 82,
    theme: "grid",
    styles: {
      fontSize: 8,
      halign: "center",
      valign: "middle",
      cellPadding: 6,
      lineColor: [215, 220, 235],
      lineWidth: 0.6,
    },
    headStyles: { fillColor: [49, 46, 129], textColor: 255, fontSize: 8.5 },
    columnStyles: { 0: { cellWidth: 48 } },
    margin: { left: 40, right: 40, bottom: 70 },
  });

  doc.setFontSize(9.5);
  doc.setTextColor(70);
  doc.setDrawColor(150);
  doc.line(60, H - 50, 210, H - 50);
  doc.text("Timetable Coordinator", 60, H - 36);
  doc.line(W - 210, H - 50, W - 60, H - 50);
  doc.text(
    inst.mode === "school" ? "Principal" : "Head of Department",
    W - 210,
    H - 36,
  );
}
