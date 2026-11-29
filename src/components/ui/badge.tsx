import { cn } from "@/lib/cn";
import type { BookingStatus, ComplaintStatus, ProviderStatus } from "@/lib/mock/types";

const tones = {
  teal: "bg-teal-50 text-teal-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-danger-50 text-danger-700",
  gray: "bg-[#EEF2F4] text-ink-soft",
  navy: "bg-navy-900 text-white",
  green: "bg-[#E8F8EF] text-[#067647]",
} as const;

export function Badge({
  tone = "gray",
  children,
  className,
}: {
  tone?: keyof typeof tones;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-[12px] font-semibold leading-none", tones[tone], className)}>
      {children}
    </span>
  );
}

const bookingTone: Record<BookingStatus, keyof typeof tones> = {
  requested: "gray",
  quoted: "navy",
  confirmed: "teal",
  in_progress: "amber",
  awaiting_payment: "amber",
  completed: "green",
  cancelled: "red",
};

const bookingLabel: Record<BookingStatus, string> = {
  requested: "Requested",
  quoted: "Quoted",
  confirmed: "Confirmed",
  in_progress: "In progress",
  awaiting_payment: "Awaiting payment",
  completed: "Completed",
  cancelled: "Cancelled",
};

export function BookingBadge({ status }: { status: BookingStatus }) {
  return <Badge tone={bookingTone[status]}>{bookingLabel[status]}</Badge>;
}

const providerTone: Record<ProviderStatus, keyof typeof tones> = {
  pending: "amber",
  verified: "teal",
  suspended: "red",
};

const providerLabel: Record<ProviderStatus, string> = {
  pending: "Pending",
  verified: "Verified",
  suspended: "Suspended",
};

export function ProviderBadge({ status }: { status: ProviderStatus }) {
  return <Badge tone={providerTone[status]}>{providerLabel[status]}</Badge>;
}

const complaintTone: Record<ComplaintStatus, keyof typeof tones> = {
  open: "red",
  investigating: "amber",
  resolved: "teal",
  refunded: "navy",
};

export function ComplaintBadge({ status }: { status: ComplaintStatus }) {
  const label = status.charAt(0).toUpperCase() + status.slice(1);
  return <Badge tone={complaintTone[status]}>{label}</Badge>;
}

export function bookingLabelText(status: BookingStatus) {
  return bookingLabel[status];
}
