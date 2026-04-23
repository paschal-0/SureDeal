"use client";

import { useState } from "react";
import { Download, Printer } from "lucide-react";

interface DocumentPreviewActionsProps {
  exportTargetId: string;
  fileName: string;
}

export function DocumentPreviewActions({ exportTargetId, fileName }: DocumentPreviewActionsProps) {
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDownloadPdf = async () => {
    const target = document.getElementById(exportTargetId);
    if (!target || exporting) return;

    setError(null);
    setExporting(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import("html2canvas-pro"),
        import("jspdf"),
      ]);

      const canvas = await html2canvas(target, {
        scale: Math.max(2, window.devicePixelRatio || 1),
        useCORS: true,
        backgroundColor: "#ffffff",
      });

      const imageData = canvas.toDataURL("image/png");
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imageWidth = pageWidth;
      const imageHeight = (canvas.height * imageWidth) / canvas.width;

      let yOffset = 0;
      let heightLeft = imageHeight;
      pdf.addImage(imageData, "PNG", 0, yOffset, imageWidth, imageHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        yOffset = heightLeft - imageHeight;
        pdf.addPage();
        pdf.addImage(imageData, "PNG", 0, yOffset, imageWidth, imageHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(fileName);
    } catch (err) {
      console.error("Document export failed", err);
      setError("Download failed on this browser style profile. Use Print and Save as PDF.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3 print:hidden">
      <button
        type="button"
        onClick={() => void handleDownloadPdf()}
        disabled={exporting}
        className="inline-flex items-center gap-2 rounded-full border border-[#C4C9AF] bg-white px-5 py-3 text-sm font-semibold text-[#191C18] transition-colors hover:bg-[#F2F4ED]"
      >
        <Download className="h-4 w-4" />
        {exporting ? "Exporting..." : "Download PDF"}
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-5 py-3 text-sm font-semibold text-[#3B4D00] transition-transform hover:scale-[1.01]"
      >
        <Printer className="h-4 w-4" />
        Print
      </button>
      {error ? (
        <p className="w-full text-xs font-medium text-[#93000A]">{error}</p>
      ) : null}
    </div>
  );
}
