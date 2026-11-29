import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { Download, Copy, Check, Printer } from "lucide-react";
import { Modal, toast } from "./ui";

interface QRCodeModalProps {
  title: string;
  url: string;
  onClose: () => void;
}

export default function QRCodeModal({ title, url, onClose }: QRCodeModalProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  /** Draws a branded, print-ready poster (title + QR + link) onto a canvas. */
  const buildPoster = () => {
    const qr = wrapRef.current?.querySelector("canvas");
    if (!qr) return null;
    const W = 720,
      H = 900;
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d")!;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, W, H);
    const grad = g.createLinearGradient(0, 0, W, 180);
    grad.addColorStop(0, "#4f46e5");
    grad.addColorStop(1, "#9333ea");
    g.fillStyle = grad;
    g.fillRect(0, 0, W, 170);
    g.fillStyle = "#fff";
    g.font = "bold 40px Arial";
    g.textAlign = "center";
    g.fillText("Scan for your Timetable", W / 2, 90);
    g.font = "22px Arial";
    g.globalAlpha = 0.85;
    g.fillText("Always up-to-date • No login needed", W / 2, 130);
    g.globalAlpha = 1;
    g.fillStyle = "#0f172a";
    g.font = "bold 32px Arial";
    const t = title.length > 38 ? title.slice(0, 36) + "…" : title;
    g.fillText(t, W / 2, 250);
    g.strokeStyle = "#e2e8f0";
    g.lineWidth = 3;
    g.strokeRect(110, 290, 500, 500);
    g.drawImage(qr, 130, 310, 460, 460);
    g.fillStyle = "#475569";
    g.font = "18px monospace";
    const shown = url.length > 56 ? url.slice(0, 54) + "…" : url;
    g.fillText(shown, W / 2, 840);
    g.fillStyle = "#94a3b8";
    g.font = "16px Arial";
    g.fillText("Made with ClassCraft", W / 2, 875);
    return c;
  };

  const handleDownload = () => {
    const c = buildPoster();
    if (!c) return;
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `${title.replace(/[^a-z0-9]+/gi, "_")}_QR.png`;
    a.click();
  };

  const handlePrint = () => {
    const c = buildPoster();
    if (!c) return;
    const w = window.open("", "_blank");
    if (!w) return toast("Pop-up blocked — allow pop-ups to print.", "error");
    w.document.write(
      `<html><head><title>${title}</title><style>@page{margin:0}body{margin:0;display:grid;place-items:center;height:100vh}img{max-width:100%;max-height:100vh}</style></head><body><img src="${c.toDataURL("image/png")}" onload="setTimeout(()=>{window.print();},200)"/></body></html>`,
    );
    w.document.close();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("Couldn't access clipboard.", "error");
    }
  };

  return (
    <Modal
      title="Printable QR code"
      subtitle={title}
      onClose={onClose}
      size="sm"
    >
      <div className="text-center space-y-4">
        <div
          ref={wrapRef}
          className="bg-white p-4 rounded-2xl inline-block shadow-[var(--shadow-md)] anim-fade-up"
        >
          <QRCodeCanvas value={url} size={210} level="H" />
        </div>
        <p className="text-xs text-muted break-all font-mono px-2">{url}</p>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={handleDownload} className="btn btn-primary">
            <Download className="w-4 h-4" /> Poster PNG
          </button>
          <button onClick={handlePrint} className="btn btn-soft">
            <Printer className="w-4 h-4" /> Print
          </button>
        </div>
        <button onClick={handleCopy} className="btn btn-ghost btn-sm w-full">
          {copied ? (
            <Check className="w-3.5 h-3.5 text-ok" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}{" "}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </Modal>
  );
}
