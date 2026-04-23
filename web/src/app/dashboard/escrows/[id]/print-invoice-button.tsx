import Link from "next/link";

interface PrintInvoiceButtonProps {
  escrowId: string;
  className?: string;
}

export function PrintInvoiceButton({ escrowId, className }: PrintInvoiceButtonProps) {
  return (
    <Link
      href={`/dashboard/escrows/${escrowId}/invoice`}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
    >
      Print Summary
    </Link>
  );
}
